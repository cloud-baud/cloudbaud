#!/usr/bin/env node
/**
 * Applies 032 (LegalBench isolated workspace pilot: workspace entity under cloudbaud,
 * owner member_of link, and minimal LegalBench L1/L2 nav tree under app_slug='legalbench')
 * to live CBDC-SPOKE. CloudBaud Home L2 remains owned by 031.
 *
 * Pass --verify to run read-only verification only. Never prints secret values.
 * Usage: node supabase/scripts/apply-legalbench-workspace-pilot-live.mjs [--verify]
 */
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const CONTAINER_APP = 'cloudbaud';
const TARGET_APP = 'legalbench';
const WORKSPACE_SLUG = 'legalbench';
const OWNER_EMAIL = 'jish.nath@cloudbaud.com';
const OP_KEY = crypto
  .createHash('md5')
  .update('cloudbaud|spoke|032_cbdc_spoke_legalbench_workspace_pilot|v1')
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
const SPOKE_URL = (env.CLOUDBAUD_SUPABASE_SPOKE_URL || env.VITE_CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';
if (!SPOKE_URL || !SPOKE_KEY) {
  console.error('Missing CBDC Spoke URL or service role key in .env');
  process.exit(2);
}

async function rest(relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
    'Accept-Profile': 'saas',
  };
  if (body !== undefined || method === 'PATCH' || method === 'POST') {
    headers['Content-Profile'] = 'saas';
    headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
  }
  const res = await fetch(`${SPOKE_URL}/rest/v1/${relPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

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

const WORKSPACE_DATA = {
  kind: 'workspace',
  slug: WORKSPACE_SLUG,
  name: 'LegalBench',
  status: 'active',
  nav_mode: 'isolated',
  target_app_slug: TARGET_APP,
  target_domain: 'legalbench.in',
  bot_name: 'LegalBench Assistant',
  l3_label: 'LegalBench Workspace',
};

const LB_ROLES = ['app_admin', 'sys_admin', 'client_admin', 'architect', 'attorney', 'paralegal', 'legal_client'];

const LEGALBENCH_NAV_NODES = [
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
      roles: LB_ROLES,
      parent_id: null,
      landing_page: null,
    },
  },
  {
    slug: 'app_home_portal',
    name: 'LegalBench Workspace',
    data: {
      kind: 'app_nav_item',
      nav_key: 'app_home_portal',
      slug: 'home',
      label: 'LegalBench Workspace',
      level: 2,
      rank: 10,
      roles: LB_ROLES,
      parent_id: 'hub_home',
      landing_page: null,
    },
  },
  {
    slug: 'l2_lb_portal_site',
    name: 'legalbench.in',
    data: {
      kind: 'app_nav_item',
      nav_key: 'l2_lb_portal_site',
      slug: 'portal-legalbench-site',
      label: 'legalbench.in',
      level: 2,
      rank: 20,
      roles: LB_ROLES,
      parent_id: 'hub_home',
      landing_page: 'https://legalbench.in',
      external_url: 'https://legalbench.in',
      open_in_new_tab: true,
      pin_in_l2_all_domains: true,
      portal_role: 'LegalBench Live Site',
    },
  },
  {
    slug: 'lb_cases',
    name: 'Cases',
    data: {
      kind: 'hub_item',
      nav_key: 'lb_cases',
      slug: 'cases',
      label: 'Cases',
      level: 1,
      rank: 20,
      roles: LB_ROLES,
      parent_id: null,
      landing_page: '/cases',
    },
  },
  {
    slug: 'lb_clients',
    name: 'Clients',
    data: {
      kind: 'hub_item',
      nav_key: 'lb_clients',
      slug: 'clients',
      label: 'Clients',
      level: 1,
      rank: 30,
      roles: LB_ROLES,
      parent_id: null,
      landing_page: '/clients',
    },
  },
  {
    slug: 'lb_documents',
    name: 'Documents',
    data: {
      kind: 'hub_item',
      nav_key: 'lb_documents',
      slug: 'documents',
      label: 'Documents',
      level: 1,
      rank: 40,
      roles: LB_ROLES,
      parent_id: null,
      landing_page: '/documents',
    },
  },
  {
    slug: 'lb_research',
    name: 'AI Research',
    data: {
      kind: 'hub_item',
      nav_key: 'lb_research',
      slug: 'research',
      label: 'AI Research',
      level: 1,
      rank: 50,
      roles: LB_ROLES,
      parent_id: null,
      landing_page: '/research',
    },
  },
  {
    slug: 'lb_billing',
    name: 'Billing',
    data: {
      kind: 'hub_item',
      nav_key: 'lb_billing',
      slug: 'billing',
      label: 'Billing',
      level: 1,
      rank: 60,
      roles: LB_ROLES,
      parent_id: null,
      landing_page: '/billing',
    },
  },
];

async function verify() {
  const wsRows = await rest(
    `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.workspace&slug=eq.${WORKSPACE_SLUG}&select=id,slug,name,status,is_active,data`
  );
  const ws = wsRows?.[0] || null;

  const acctRows = await rest(
    `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.account&is_active=eq.true&select=id,slug,data`
  );
  const ownerAcct = (acctRows || []).find(
    (a) => String(a?.data?.email || '').trim().toLowerCase() === OWNER_EMAIL
  );
  let memberRel = null;
  if (ws && ownerAcct) {
    const mRows = await rest(
      `relationships?app_slug=eq.${CONTAINER_APP}&from_entity_id=eq.${encodeURIComponent(ownerAcct.id)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=eq.member_of&select=id,is_active,metadata`
    );
    memberRel = mRows?.[0] || null;
  }

  const lbNavRows = await rest(
    `entities?app_slug=eq.${TARGET_APP}&entity_type=eq.nav_item&select=id,slug,name,status,is_active,parent_id,data`
  );
  const lbSorted = (lbNavRows || []).sort(
    (a, b) => Number(a.data?.level ?? 1) - Number(b.data?.level ?? 1) || Number(a.data?.rank ?? 100) - Number(b.data?.rank ?? 100)
  );
  const lbHome = lbSorted.find((r) => r.slug === 'hub_home') || null;
  let lbRels = [];
  if (lbHome) {
    lbRels = await rest(
      `relationships?app_slug=eq.${TARGET_APP}&from_entity_id=eq.${encodeURIComponent(lbHome.id)}&relationship_type=eq.nav_contains&select=id,to_entity_id,is_active,metadata`
    );
  }

  console.log('Verification Summary:');
  console.log(
    '- Workspace (cloudbaud/legalbench):',
    ws
      ? {
          id: ws.id,
          slug: ws.slug,
          name: ws.name,
          is_active: ws.is_active,
          nav_mode: ws.data?.nav_mode,
          target_app_slug: ws.data?.target_app_slug,
          target_domain: ws.data?.target_domain,
        }
      : 'MISSING'
  );
  console.log(
    '- Owner account membership:',
    ownerAcct
      ? memberRel
        ? { account_id: ownerAcct.id, active: memberRel.is_active, metadata: memberRel.metadata }
        : 'ACCOUNT_FOUND_NO_RELATIONSHIP'
      : 'NO_OWNER_ACCOUNT_ROW'
  );
  console.log(`- LegalBench nav_items (${lbSorted.length}/${LEGALBENCH_NAV_NODES.length}):`);
  for (const item of lbSorted) {
    const isL2 = Number(item.data?.level) === 2;
    console.log(
      '  *',
      item.slug,
      '| L' + item.data?.level,
      '| label:',
      item.data?.label,
      '| rank:',
      item.data?.rank,
      '| landing_page:',
      item.data?.landing_page,
      ...(isL2 ? ['| parent_id_uuid_match:', item.parent_id === lbHome?.id] : []),
      '| active:',
      item.is_active
    );
  }
  console.log(`- LegalBench nav_contains relationships (${(lbRels || []).length}/2):`);
  for (const r of lbRels || []) {
    console.log('  *', r.metadata?.child_nav_key, '| active:', r.is_active);
  }
}

async function apply() {
  // Section A: Workspace entity under cloudbaud
  const existingWsRows = await rest(
    `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.workspace&slug=eq.${WORKSPACE_SLUG}&select=id,slug,name,status,is_active,data&limit=1`
  );
  const existingWs = existingWsRows?.[0] || null;
  const mergedWsData = {
    ...(existingWs?.data && typeof existingWs.data === 'object' ? existingWs.data : {}),
    ...WORKSPACE_DATA,
  };
  let wsChanged = false;
  if (
    !existingWs ||
    existingWs.name !== 'LegalBench' ||
    existingWs.status !== 'ACTIVE' ||
    existingWs.is_active !== true ||
    stableStringify(existingWs.data || {}) !== stableStringify(mergedWsData)
  ) {
    await rest('entities?on_conflict=app_slug,entity_type,slug', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: [
        {
          app_slug: CONTAINER_APP,
          entity_type: 'workspace',
          slug: WORKSPACE_SLUG,
          name: 'LegalBench',
          status: 'ACTIVE',
          is_active: true,
          data: mergedWsData,
        },
      ],
    });
    wsChanged = true;
  }

  const wsRows = await rest(
    `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.workspace&slug=eq.${WORKSPACE_SLUG}&select=id,slug&limit=1`
  );
  const ws = wsRows?.[0];
  if (!ws?.id) {
    throw new Error('Failed to resolve legalbench workspace entity after upsert.');
  }

  // Link owner account if present
  const acctRows = await rest(
    `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.account&is_active=eq.true&select=id,data`
  );
  const ownerAcct = (acctRows || []).find(
    (a) => String(a?.data?.email || '').trim().toLowerCase() === OWNER_EMAIL
  );
  let memberChanged = false;
  if (ownerAcct?.id) {
    const existingM = await rest(
      `relationships?app_slug=eq.${CONTAINER_APP}&from_entity_id=eq.${encodeURIComponent(ownerAcct.id)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=eq.member_of&select=id,is_active,metadata&limit=1`
    );
    const curM = existingM?.[0] || null;
    const expectedMeta = { access: 'owner', role: 'app_admin' };
    if (!curM || curM.is_active !== true || stableStringify(curM.metadata || {}) !== stableStringify(expectedMeta)) {
      await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: [
          {
            app_slug: CONTAINER_APP,
            from_entity_id: ownerAcct.id,
            to_entity_id: ws.id,
            relationship_type: 'member_of',
            is_active: true,
            metadata: expectedMeta,
          },
        ],
      });
      memberChanged = true;
    }
  }

  // Section B: Seed LegalBench nav_items under app_slug = 'legalbench'
  const existingLbRows = await rest(
    `entities?app_slug=eq.${TARGET_APP}&entity_type=eq.nav_item&select=id,slug,name,status,is_active,parent_id,data`
  );
  const lbBySlug = new Map((existingLbRows || []).map((r) => [r.slug, r]));
  const lbToUpsert = [];
  for (const node of LEGALBENCH_NAV_NODES) {
    const existing = lbBySlug.get(node.slug);
    const needsUpsert =
      !existing ||
      existing.name !== node.name ||
      existing.status !== 'ACTIVE' ||
      existing.is_active !== true ||
      stableStringify(existing.data || {}) !== stableStringify(node.data);
    if (needsUpsert) {
      lbToUpsert.push({
        app_slug: TARGET_APP,
        entity_type: 'nav_item',
        slug: node.slug,
        name: node.name,
        status: 'ACTIVE',
        is_active: true,
        data: node.data,
      });
    }
  }

  if (lbToUpsert.length > 0) {
    await rest('entities?on_conflict=app_slug,entity_type,slug', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: lbToUpsert,
    });
  }

  // Mirror parent_id UUID and upsert nav_contains relationships inside legalbench
  const postLbRows = await rest(
    `entities?app_slug=eq.${TARGET_APP}&entity_type=eq.nav_item&is_active=eq.true&slug=in.(hub_home,app_home_portal,l2_lb_portal_site)&select=id,slug,parent_id`
  );
  const postBySlug = new Map((postLbRows || []).map((r) => [r.slug, r]));
  const lbHome = postBySlug.get('hub_home');
  if (!lbHome?.id) {
    throw new Error('LegalBench hub_home not found after upsert.');
  }

  const l2Children = ['app_home_portal', 'l2_lb_portal_site']
    .map((s) => postBySlug.get(s))
    .filter(Boolean);

  for (const child of l2Children) {
    if (child.parent_id !== lbHome.id) {
      await rest(`entities?id=eq.${encodeURIComponent(child.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { parent_id: lbHome.id },
      });
    }
  }

  const existingLbRels =
    l2Children.length > 0
      ? await rest(
          `relationships?app_slug=eq.${TARGET_APP}&from_entity_id=eq.${encodeURIComponent(lbHome.id)}&relationship_type=eq.nav_contains&to_entity_id=in.(${l2Children.map((c) => c.id).join(',')})&select=id,to_entity_id,is_active,metadata`
        )
      : [];
  const lbRelByTo = new Map((existingLbRels || []).map((r) => [r.to_entity_id, r]));
  const lbRelsToUpsert = [];
  for (const child of l2Children) {
    const expectedMeta = {
      kind: 'nav_contains',
      parent_nav_key: 'hub_home',
      child_nav_key: child.slug,
      level: 2,
      app_domain: 'legalbench.in',
    };
    const existingRel = lbRelByTo.get(child.id);
    if (
      !existingRel ||
      existingRel.is_active !== true ||
      stableStringify(existingRel.metadata || {}) !== stableStringify(expectedMeta)
    ) {
      lbRelsToUpsert.push({
        app_slug: TARGET_APP,
        from_entity_id: lbHome.id,
        to_entity_id: child.id,
        relationship_type: 'nav_contains',
        is_active: true,
        metadata: expectedMeta,
      });
    }
  }
  if (lbRelsToUpsert.length > 0) {
    await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: lbRelsToUpsert,
    });
  }

  // Section C: Audit event
  const existingEvents = await rest(
    `events?app_slug=eq.${CONTAINER_APP}&payload->>operation_key=eq.${OP_KEY}&select=id&limit=1`
  );
  if (!existingEvents || existingEvents.length === 0) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: CONTAINER_APP,
        entity_id: ws.id,
        entity_type: 'workspace',
        entity_slug: WORKSPACE_SLUG,
        event_type: 'workspace.legalbench_isolated_nav_pilot_applied',
        actor: OWNER_EMAIL,
        payload: {
          operation_key: OP_KEY,
          nav_mode: 'isolated',
          target_app_slug: TARGET_APP,
          l1_items: ['lb_cases', 'lb_clients', 'lb_documents', 'lb_research', 'lb_billing'],
          timestamp: new Date().toISOString(),
        },
      },
    });
  }

  console.log(
    `Applied 032 LegalBench pilot (workspaceChanged=${wsChanged}, memberChanged=${memberChanged}, lbNavUpserted=${lbToUpsert.length}, lbRelsUpserted=${lbRelsToUpsert.length}).`
  );
}

if (VERIFY_ONLY) {
  await verify();
} else {
  await apply();
  await verify();
}
