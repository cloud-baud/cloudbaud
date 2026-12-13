#!/usr/bin/env node
/**
 * Applies 034 (Hub apps + security_groups for realwize, mergers360, nriessentials)
 * and 035 (Spoke isolated workspace entities, owner member_of links, and minimal
 * L1/L2 nav trees under each product's app_slug) to live CBDC-HUB and CBDC-SPOKE.
 *
 * Pass --verify to run read-only verification only. Never prints secret values.
 * Usage: node supabase/scripts/apply-product-workspaces-live.mjs [--verify]
 */
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const HUB_PROJECT_REF = 'mvyavzjzdinelcufpzek';
const CONTAINER_APP = 'cloudbaud';
const OWNER_EMAIL = 'jish.nath@cloudbaud.com';
const HUB_OP_KEY = crypto
  .createHash('md5')
  .update('cloudbaud|hub|034_cbdc_hub_product_security_groups|v1')
  .digest('hex');
const SPOKE_OP_KEY = crypto
  .createHash('md5')
  .update('cloudbaud|spoke|035_cbdc_spoke_product_workspaces|v1')
  .digest('hex');

function loadEnv(envPath) {
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = loadEnv(path.resolve(process.cwd(), '.env'));
const HUB_URL = (env.CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '').replace(/\/$/, '');
const HUB_KEY = env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || env.SUPABASE_HUB_SERVICE_ROLE_KEY || '';
const SPOKE_URL = (env.CLOUDBAUD_SUPABASE_SPOKE_URL || env.VITE_CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';
const SUPABASE_PAT = env.CLOUDBAUD_SUPABASE_PAT || '';

if (!HUB_URL || !HUB_KEY || !SPOKE_URL || !SPOKE_KEY || !SUPABASE_PAT) {
  console.error('Missing Hub/Spoke URL, service role key, or CLOUDBAUD_SUPABASE_PAT in .env');
  process.exit(2);
}

async function mgmtSql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${HUB_PROJECT_REF}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${SUPABASE_PAT}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Management SQL -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

async function restCall(baseUrl, key, schema, relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: key,
    'Accept-Profile': schema,
  };
  if (!key.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  if (body !== undefined || method === 'PATCH' || method === 'POST') {
    headers['Content-Profile'] = schema;
    headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
  }
  const res = await fetch(`${baseUrl}/rest/v1/${relPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${method} ${schema}.${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

const hubRest = (relPath, opts) => restCall(HUB_URL, HUB_KEY, 'udm', relPath, opts);
const spokeRest = (relPath, opts) => restCall(SPOKE_URL, SPOKE_KEY, 'saas', relPath, opts);

function stableStringify(val) {
  if (Array.isArray(val)) return `[${val.map(stableStringify).join(',')}]`;
  if (val && typeof val === 'object') {
    return `{${Object.keys(val)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(val[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(val);
}

const PRODUCTS = [
  {
    slug: 'realwize',
    appName: 'RealWize',
    workspaceName: 'RealWize Workspace',
    l3Label: 'RealWize Workspace',
    domain: 'realwize.pro',
    botName: 'RealWize Assistant',
    portalSlug: 'l2_rw_portal_site',
    roles: ['app_admin', 'sys_admin', 'client_admin', 'architect', 'broker', 'investor', 'agent'],
    l1Tabs: [
      { slug: 'rw_properties', label: 'Properties', pathSlug: 'properties', rank: 20, landing: '/properties' },
      { slug: 'rw_deals', label: 'Deals', pathSlug: 'deals', rank: 30, landing: '/deals' },
      { slug: 'rw_underwriting', label: 'Underwriting', pathSlug: 'underwriting', rank: 40, landing: '/underwriting' },
      { slug: 'rw_market', label: 'Market Intel', pathSlug: 'market', rank: 50, landing: '/market' },
      { slug: 'rw_portfolio', label: 'Portfolio', pathSlug: 'portfolio', rank: 60, landing: '/portfolio' },
    ],
  },
  {
    slug: 'mergers360',
    appName: 'Mergers360',
    workspaceName: 'Mergers360',
    l3Label: 'Mergers360 Workspace',
    domain: 'mergers360.in',
    botName: 'Mergers360 Assistant',
    portalSlug: 'l2_m360_portal_site',
    roles: ['app_admin', 'sys_admin', 'client_admin', 'architect', 'advisor', 'buyer', 'seller'],
    l1Tabs: [
      { slug: 'm360_deals', label: 'Deal Room', pathSlug: 'deals', rank: 20, landing: '/deals' },
      { slug: 'm360_targets', label: 'Targets', pathSlug: 'targets', rank: 30, landing: '/targets' },
      { slug: 'm360_diligence', label: 'Due Diligence', pathSlug: 'diligence', rank: 40, landing: '/diligence' },
      { slug: 'm360_valuation', label: 'Valuation', pathSlug: 'valuation', rank: 50, landing: '/valuation' },
      { slug: 'm360_closing', label: 'Closing', pathSlug: 'closing', rank: 60, landing: '/closing' },
    ],
  },
  {
    slug: 'nriessentials',
    appName: 'NRIEssentials',
    workspaceName: 'NRIEssentials',
    l3Label: 'NRIEssentials Workspace',
    domain: 'nriessentials.com',
    botName: 'NRIEssentials Assistant',
    portalSlug: 'l2_nri_portal_site',
    roles: ['app_admin', 'sys_admin', 'client_admin', 'architect', 'advisor', 'member'],
    l1Tabs: [
      { slug: 'nri_services', label: 'Services', pathSlug: 'services', rank: 20, landing: '/services' },
      { slug: 'nri_property', label: 'Property & Legal', pathSlug: 'property', rank: 30, landing: '/property' },
      { slug: 'nri_tax', label: 'Tax & FEMA', pathSlug: 'tax-fema', rank: 40, landing: '/tax-fema' },
      { slug: 'nri_family', label: 'Family Care', pathSlug: 'family-care', rank: 50, landing: '/family-care' },
      { slug: 'nri_requests', label: 'Requests', pathSlug: 'requests', rank: 60, landing: '/requests' },
    ],
  },
];

function buildNavNodesForProduct(p) {
  return [
    {
      slug: 'hub_home',
      name: 'Home',
      data: {
        kind: 'hub_item',
        nav_key: 'hub_home',
        slug: '/',
        label: 'Home',
        level: 1,
        rank: 10,
        roles: p.roles,
        parent_id: null,
        landing_page: null,
      },
    },
    {
      slug: 'app_home_portal',
      name: p.l3Label,
      data: {
        kind: 'app_nav_item',
        nav_key: 'app_home_portal',
        slug: 'home',
        label: p.l3Label,
        level: 2,
        rank: 10,
        roles: p.roles,
        parent_id: 'hub_home',
        landing_page: null,
      },
    },
    {
      slug: p.portalSlug,
      name: p.domain,
      data: {
        kind: 'app_nav_item',
        nav_key: p.portalSlug,
        slug: `portal-${p.slug}-site`,
        label: p.domain,
        level: 2,
        rank: 20,
        roles: p.roles,
        parent_id: 'hub_home',
        landing_page: `https://${p.domain}`,
        external_url: `https://${p.domain}`,
        open_in_new_tab: true,
        pin_in_l2_all_domains: true,
        portal_role: `${p.appName} Live Site`,
      },
    },
    ...p.l1Tabs.map((t) => ({
      slug: t.slug,
      name: t.label,
      data: {
        kind: 'hub_item',
        nav_key: t.slug,
        slug: t.pathSlug,
        label: t.label,
        level: 1,
        rank: t.rank,
        roles: p.roles,
        parent_id: null,
        landing_page: t.landing,
      },
    })),
  ];
}

async function applyHub() {
  const hubEntities = [];
  for (const p of PRODUCTS) {
    hubEntities.push(
      {
        app_slug: p.slug,
        entity_type: 'app',
        slug: p.slug,
        name: p.appName,
        data: { domain: p.domain, app_slug: p.slug, display_name: p.appName },
      },
      {
        app_slug: p.slug,
        entity_type: 'security_group',
        slug: `sg_${p.slug}_app_admins`,
        name: `${p.appName} App Admins`,
        data: {
          app_slug: p.slug,
          email_alias: `admin@${p.domain}`,
          role: 'app_admin',
          scope: 'app',
          description: `App-wide administrators for ${p.appName}`,
        },
      },
      {
        app_slug: p.slug,
        entity_type: 'security_group',
        slug: `sg_${p.slug}_client_admins`,
        name: `${p.appName} Client Admins`,
        data: {
          app_slug: p.slug,
          role: 'client_admin',
          scope: 'tenant',
          description: `Tenant-scoped administrators for ${p.appName} workspaces`,
        },
      }
    );
  }

  const appFilter = PRODUCTS.map((p) => p.slug).join(',');
  const existingHub = await hubRest(
    `entities?app_slug=in.(${appFilter})&entity_type=in.(app,security_group)&select=id,app_slug,entity_type,slug,name,status,is_active,data`
  );
  const byKey = new Map((existingHub || []).map((e) => [`${e.app_slug}|${e.entity_type}|${e.slug}`, e]));

  const entsToUpsert = [];
  for (const item of hubEntities) {
    const cur = byKey.get(`${item.app_slug}|${item.entity_type}|${item.slug}`);
    if (
      !cur ||
      cur.name !== item.name ||
      cur.status !== 'ACTIVE' ||
      cur.is_active !== true ||
      stableStringify(cur.data || {}) !== stableStringify(item.data)
    ) {
      entsToUpsert.push({
        app_slug: item.app_slug,
        entity_type: item.entity_type,
        slug: item.slug,
        name: item.name,
        status: 'ACTIVE',
        is_active: true,
        data: item.data,
      });
    }
  }
  if (entsToUpsert.length > 0) {
    await hubRest('entities?on_conflict=app_slug,entity_type,slug', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: entsToUpsert,
    });
  }

  const [sgRows, roleRows, acctRows] = await Promise.all([
    hubRest(`entities?app_slug=in.(${appFilter})&entity_type=eq.security_group&is_active=eq.true&select=id,app_slug,slug`),
    hubRest('entities?app_slug=eq.synolic-hub&entity_type=eq.role&is_active=eq.true&slug=in.(app_admin,client_admin)&select=id,slug'),
    hubRest('entities?app_slug=eq.cloudbaud&entity_type=eq.account&slug=eq.jishnu-nath&is_active=eq.true&select=id,slug'),
  ]);

  const sgByKey = new Map((sgRows || []).map((s) => [`${s.app_slug}|${s.slug}`, s]));
  const roleBySlug = new Map((roleRows || []).map((r) => [r.slug, r]));
  const acct = (acctRows || [])[0];
  if (!acct?.id) throw new Error('Hub account cloudbaud/jishnu-nath not found.');

  const desiredRels = [];
  for (const p of PRODUCTS) {
    const sgApp = sgByKey.get(`${p.slug}|sg_${p.slug}_app_admins`);
    const sgClient = sgByKey.get(`${p.slug}|sg_${p.slug}_client_admins`);
    const rApp = roleBySlug.get('app_admin');
    const rClient = roleBySlug.get('client_admin');
    if (!sgApp?.id || !sgClient?.id || !rApp?.id || !rClient?.id) {
      throw new Error(`Missing Hub group or role for ${p.slug}`);
    }
    desiredRels.push(
      {
        app_slug: p.slug,
        from_entity_id: sgApp.id,
        to_entity_id: rApp.id,
        relationship_type: 'has_role',
        is_active: true,
        metadata: { role: 'app_admin', group_slug: `sg_${p.slug}_app_admins`, scope: 'app' },
      },
      {
        app_slug: p.slug,
        from_entity_id: sgClient.id,
        to_entity_id: rClient.id,
        relationship_type: 'has_role',
        is_active: true,
        metadata: { role: 'client_admin', group_slug: `sg_${p.slug}_client_admins`, scope: 'tenant' },
      },
      {
        app_slug: p.slug,
        from_entity_id: acct.id,
        to_entity_id: sgApp.id,
        relationship_type: 'member_of',
        is_active: true,
        metadata: { group_slug: `sg_${p.slug}_app_admins`, granted_by: '034_cbdc_hub_product_security_groups' },
      }
    );
  }

  const existingRels = await hubRest(
    `relationships?app_slug=in.(${appFilter})&relationship_type=in.(has_role,member_of)&select=id,app_slug,from_entity_id,to_entity_id,relationship_type,is_active,metadata`
  );
  const relByKey = new Map(
    (existingRels || []).map((r) => [`${r.app_slug}|${r.from_entity_id}|${r.to_entity_id}|${r.relationship_type}`, r])
  );
  const relsToUpsert = [];
  for (const rel of desiredRels) {
    const cur = relByKey.get(`${rel.app_slug}|${rel.from_entity_id}|${rel.to_entity_id}|${rel.relationship_type}`);
    if (
      !cur ||
      cur.is_active !== true ||
      stableStringify(cur.metadata || {}) !== stableStringify(rel.metadata)
    ) {
      relsToUpsert.push(rel);
    }
  }
  if (relsToUpsert.length > 0) {
    await hubRest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: relsToUpsert,
    });
  }

  const existingHubEv = await hubRest(
    `events?app_slug=eq.cloudbaud&payload->>operation_key=eq.${HUB_OP_KEY}&select=id&limit=1`
  );
  if (!existingHubEv || existingHubEv.length === 0) {
    await hubRest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: 'cloudbaud',
        entity_id: acct.id,
        entity_type: 'account',
        entity_slug: 'jishnu-nath',
        event_type: 'rbac.product_security_groups_enabled',
        actor: OWNER_EMAIL,
        payload: {
          operation_key: HUB_OP_KEY,
          apps_seeded: PRODUCTS.map((p) => p.slug),
          member_account: OWNER_EMAIL,
          timestamp: new Date().toISOString(),
        },
      },
    });
  }

  console.log(`Applied 034 Hub product security groups (entities=${entsToUpsert.length}, rels=${relsToUpsert.length}).`);
}

async function applySpoke() {
  const wsSlugs = PRODUCTS.map((p) => p.slug);
  const existingWsRows = await spokeRest(
    `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.workspace&slug=in.(${wsSlugs.join(',')})&select=id,slug,name,status,is_active,data`
  );
  const existingWsBySlug = new Map((existingWsRows || []).map((w) => [w.slug, w]));

  const wsToUpsert = [];
  for (const p of PRODUCTS) {
    const cur = existingWsBySlug.get(p.slug);
    const desiredData = {
      ...(cur?.data && typeof cur.data === 'object' ? cur.data : {}),
      kind: 'workspace',
      slug: p.slug,
      name: p.workspaceName,
      status: 'active',
      nav_mode: 'isolated',
      target_app_slug: p.slug,
      target_domain: p.domain,
      bot_name: p.botName,
      l3_label: p.l3Label,
    };
    if (
      !cur ||
      cur.name !== p.workspaceName ||
      cur.status !== 'ACTIVE' ||
      cur.is_active !== true ||
      stableStringify(cur.data || {}) !== stableStringify(desiredData)
    ) {
      wsToUpsert.push({
        app_slug: CONTAINER_APP,
        entity_type: 'workspace',
        slug: p.slug,
        name: p.workspaceName,
        status: 'ACTIVE',
        is_active: true,
        data: desiredData,
      });
    }
  }
  if (wsToUpsert.length > 0) {
    await spokeRest('entities?on_conflict=app_slug,entity_type,slug', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: wsToUpsert,
    });
  }

  const postWsRows = await spokeRest(
    `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.workspace&slug=in.(${wsSlugs.join(',')})&select=id,slug`
  );
  const wsBySlug = new Map((postWsRows || []).map((w) => [w.slug, w]));

  const acctRows = await spokeRest(
    `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.account&is_active=eq.true&select=id,data`
  );
  const ownerAcct = (acctRows || []).find(
    (a) => String(a?.data?.email || '').trim().toLowerCase() === OWNER_EMAIL
  );
  let memberRelsUpserted = 0;
  if (ownerAcct?.id) {
    const wsIds = wsSlugs.map((s) => wsBySlug.get(s)?.id).filter(Boolean);
    const existingM = await spokeRest(
      `relationships?app_slug=eq.${CONTAINER_APP}&from_entity_id=eq.${encodeURIComponent(ownerAcct.id)}&to_entity_id=in.(${wsIds.join(',')})&relationship_type=eq.member_of&select=id,to_entity_id,is_active,metadata`
    );
    const mByWsId = new Map((existingM || []).map((r) => [r.to_entity_id, r]));
    const expectedMeta = { access: 'owner', role: 'app_admin' };
    const mToUpsert = [];
    for (const wsId of wsIds) {
      const cur = mByWsId.get(wsId);
      if (!cur || cur.is_active !== true || stableStringify(cur.metadata || {}) !== stableStringify(expectedMeta)) {
        mToUpsert.push({
          app_slug: CONTAINER_APP,
          from_entity_id: ownerAcct.id,
          to_entity_id: wsId,
          relationship_type: 'member_of',
          is_active: true,
          metadata: expectedMeta,
        });
      }
    }
    if (mToUpsert.length > 0) {
      await spokeRest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: mToUpsert,
      });
      memberRelsUpserted = mToUpsert.length;
    }
  }

  let totalNavUpserted = 0;
  let totalRelsUpserted = 0;

  for (const p of PRODUCTS) {
    const nodes = buildNavNodesForProduct(p);
    const existingNav = await spokeRest(
      `entities?app_slug=eq.${p.slug}&entity_type=eq.nav_item&select=id,slug,name,status,is_active,parent_id,data`
    );
    const navBySlug = new Map((existingNav || []).map((r) => [r.slug, r]));
    const navToUpsert = [];
    for (const node of nodes) {
      const cur = navBySlug.get(node.slug);
      if (
        !cur ||
        cur.name !== node.name ||
        cur.status !== 'ACTIVE' ||
        cur.is_active !== true ||
        stableStringify(cur.data || {}) !== stableStringify(node.data)
      ) {
        navToUpsert.push({
          app_slug: p.slug,
          entity_type: 'nav_item',
          slug: node.slug,
          name: node.name,
          status: 'ACTIVE',
          is_active: true,
          data: node.data,
        });
      }
    }
    if (navToUpsert.length > 0) {
      await spokeRest('entities?on_conflict=app_slug,entity_type,slug', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: navToUpsert,
      });
      totalNavUpserted += navToUpsert.length;
    }

    const postNav = await spokeRest(
      `entities?app_slug=eq.${p.slug}&entity_type=eq.nav_item&is_active=eq.true&slug=in.(hub_home,app_home_portal,${p.portalSlug})&select=id,slug,parent_id`
    );
    const postBySlug = new Map((postNav || []).map((r) => [r.slug, r]));
    const productHome = postBySlug.get('hub_home');
    if (!productHome?.id) throw new Error(`${p.slug}/hub_home missing after upsert.`);

    const l2Children = ['app_home_portal', p.portalSlug].map((s) => postBySlug.get(s)).filter(Boolean);
    for (const child of l2Children) {
      if (child.parent_id !== productHome.id) {
        await spokeRest(`entities?id=eq.${encodeURIComponent(child.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { parent_id: productHome.id },
        });
      }
    }

    const existingRels = await spokeRest(
      `relationships?app_slug=eq.${p.slug}&from_entity_id=eq.${encodeURIComponent(productHome.id)}&relationship_type=eq.nav_contains&to_entity_id=in.(${l2Children.map((c) => c.id).join(',')})&select=id,to_entity_id,is_active,metadata`
    );
    const relByTo = new Map((existingRels || []).map((r) => [r.to_entity_id, r]));
    const relsToUpsert = [];
    for (const child of l2Children) {
      const expectedMeta = {
        kind: 'nav_contains',
        parent_nav_key: 'hub_home',
        child_nav_key: child.slug,
        level: 2,
        app_domain: p.domain,
      };
      const cur = relByTo.get(child.id);
      if (!cur || cur.is_active !== true || stableStringify(cur.metadata || {}) !== stableStringify(expectedMeta)) {
        relsToUpsert.push({
          app_slug: p.slug,
          from_entity_id: productHome.id,
          to_entity_id: child.id,
          relationship_type: 'nav_contains',
          is_active: true,
          metadata: expectedMeta,
        });
      }
    }
    if (relsToUpsert.length > 0) {
      await spokeRest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: relsToUpsert,
      });
      totalRelsUpserted += relsToUpsert.length;
    }
  }

  const firstWsId = wsBySlug.get('realwize')?.id || null;
  const existingEv = await spokeRest(
    `events?app_slug=eq.${CONTAINER_APP}&payload->>operation_key=eq.${SPOKE_OP_KEY}&select=id&limit=1`
  );
  if (!existingEv || existingEv.length === 0) {
    await spokeRest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: CONTAINER_APP,
        entity_id: firstWsId,
        entity_type: 'workspace',
        entity_slug: 'realwize',
        event_type: 'workspace.product_workspaces_provisioned',
        actor: OWNER_EMAIL,
        payload: {
          operation_key: SPOKE_OP_KEY,
          workspaces: wsSlugs,
          nav_mode: 'isolated',
          timestamp: new Date().toISOString(),
        },
      },
    });
  }

  console.log(
    `Applied 035 Spoke product workspaces (ws=${wsToUpsert.length}, memberRels=${memberRelsUpserted}, nav=${totalNavUpserted}, navRels=${totalRelsUpserted}).`
  );
}

async function verify() {
  const allProductSlugs = ['legalbench', ...PRODUCTS.map((p) => p.slug)];

  const [sqlCheck, wsRows, acctRows] = await Promise.all([
    mgmtSql(`
      begin;
      set local request.jwt.claims = '{"email":"${OWNER_EMAIL}"}';
      select
        udm.current_roles('cloudbaud') as cloudbaud,
        udm.current_roles('legalbench') as legalbench,
        udm.current_roles('realwize') as realwize,
        udm.current_roles('mergers360') as mergers360,
        udm.current_roles('nriessentials') as nriessentials,
        udm.current_roles('ungranted_app') as ungranted_app;
      commit;
    `),
    spokeRest(
      `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.workspace&slug=in.(${allProductSlugs.join(',')})&select=id,slug,name,is_active,data`
    ),
    spokeRest(
      `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.account&is_active=eq.true&select=id,data`
    ),
  ]);

  const roleRow = Array.isArray(sqlCheck)
    ? sqlCheck.find((r) => r && 'cloudbaud' in r) || sqlCheck[sqlCheck.length - 1]
    : sqlCheck;

  const ownerAcct = (acctRows || []).find(
    (a) => String(a?.data?.email || '').trim().toLowerCase() === OWNER_EMAIL
  );
  const wsIds = (wsRows || []).map((w) => w.id);
  const memberRels =
    ownerAcct?.id && wsIds.length > 0
      ? await spokeRest(
          `relationships?app_slug=eq.${CONTAINER_APP}&from_entity_id=eq.${encodeURIComponent(ownerAcct.id)}&to_entity_id=in.(${wsIds.join(',')})&relationship_type=eq.member_of&select=to_entity_id,is_active,metadata`
        )
      : [];
  const memberByWsId = new Map((memberRels || []).map((r) => [r.to_entity_id, r]));

  console.log('Verification Summary:');
  console.log(`- Hub udm.current_roles('${OWNER_EMAIL}'):`, roleRow);
  console.log(`- Spoke isolated product workspaces (${(wsRows || []).length}/4):`);
  for (const w of (wsRows || []).sort((a, b) => a.slug.localeCompare(b.slug))) {
    const m = memberByWsId.get(w.id);
    const navRows = await spokeRest(
      `entities?app_slug=eq.${w.slug}&entity_type=eq.nav_item&is_active=eq.true&select=id,slug,parent_id,data`
    );
    const home = (navRows || []).find((n) => n.slug === 'hub_home');
    const relRows = home?.id
      ? await spokeRest(
          `relationships?app_slug=eq.${w.slug}&from_entity_id=eq.${encodeURIComponent(home.id)}&relationship_type=eq.nav_contains&is_active=eq.true&select=id`
        )
      : [];
    const l1Labels = (navRows || [])
      .filter((n) => Number(n.data?.level) === 1 && n.slug !== 'hub_home')
      .sort((a, b) => Number(a.data?.rank ?? 100) - Number(b.data?.rank ?? 100))
      .map((n) => n.data?.label);
    console.log(
      `  * ${w.slug} ("${w.name}") | nav_mode=${w.data?.nav_mode} | target_app=${w.data?.target_app_slug} | active=${w.is_active} | owner_member=${Boolean(m?.is_active)} | nav=${(navRows || []).length}/8 | nav_rels=${(relRows || []).length}/2 | L1=[${l1Labels.join(', ')}]`
    );
  }
}

if (VERIFY_ONLY) {
  await verify();
} else {
  await applyHub();
  await applySpoke();
  await verify();
}
