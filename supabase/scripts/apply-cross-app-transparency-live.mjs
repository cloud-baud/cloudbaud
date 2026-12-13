#!/usr/bin/env node
/**
 * Applies 036 (workspace.cross_app_transparency policy on Hub + Spoke) and
 * 037 (161-D Kankulia cross-app mounted pilot workspaces: kankulia-161d-maintenance
 * [cloudbaud <-> realwize] and kankulia-161d-litigation [cloudbaud <-> legalbench])
 * to live CBDC-HUB and CBDC-SPOKE via PostgREST.
 *
 * Pass --verify to run read-only verification only. Never prints secret values.
 * Usage: node supabase/scripts/apply-cross-app-transparency-live.mjs [--verify]
 */
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const CONTAINER_APP = 'cloudbaud';
const HUB_REGISTRY_APP = 'synolic-hub';
const OWNER_EMAIL = 'jish.nath@cloudbaud.com';
const OFFICE_SLUG = 'office-cloudbaud-india-kolkata';
const POLICY_TYPE = 'workspace.cross_app_transparency';
const POLICY_SCOPE = 'cross_app_workspace_governance';

const HUB_POLICY_OP_KEY = 'cbdc-hub:policy:workspace.cross_app_transparency:v1';
const SPOKE_POLICY_OP_KEY = 'cbdc-spoke:policy:workspace.cross_app_transparency:v1';
const HUB_PILOT_OP_KEY = crypto
  .createHash('md5')
  .update('cloudbaud|hub|037_cbdc_kankulia_cross_app_workspaces_pilot|v1')
  .digest('hex');
const SPOKE_PILOT_OP_KEY = crypto
  .createHash('md5')
  .update('cloudbaud|spoke|037_cbdc_kankulia_cross_app_workspaces_pilot|v1')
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

if (!HUB_URL || !HUB_KEY || !SPOKE_URL || !SPOKE_KEY) {
  console.error('Missing Hub/Spoke URL or service role key in .env');
  process.exit(2);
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

const POLICY_RULE = {
  description:
    'A cross-app workspace has one canonical identity in Synolic Hub (workspace_uid) and one authoritative data_spoke, mounted transparently into all involved apps via Hub mounted_in edges and Hub member_of collaborator edges while preserving workspace.strict_boundary_isolation.',
  app_domain: 'cloudbaud.com',
  single_source_of_truth: true,
  forbid_cross_app_data_cloning: true,
  hub_registry_app_slug: 'synolic-hub',
  hub_workspace_entity_type: 'workspace',
  hub_mounting_relationship: 'mounted_in',
  hub_membership_relationship: 'member_of',
  spoke_asset_link_relationship: 'governs_asset',
  canonical_asset_urn_format: '<app_slug>:<entity_type>:<slug>',
  preserve_workspace_strict_boundary_isolation: true,
  require_explicit_allowed_apps_or_mount_match: true,
  item_visibility_levels: ['workspace_shared', 'org_internal'],
  enforced_in: [
    'netlify/functions/entities.js',
    'netlify/functions/nav.js',
    'src/components/layout/WorkspaceSwitcher.jsx',
    'src/components/layout/HomeL3Rail.jsx',
  ],
};

const PILOT_WORKSPACES = [
  {
    slug: 'kankulia-161d-maintenance',
    name: '161-D Kankulia — Maintenance',
    purpose: 'remodeling_and_monthly_maintenance',
    custodianAppSlug: 'realwize',
    targetDomain: 'realwize.pro',
    botName: 'RealWize Property Assistant',
    l3Label: '161-D Kankulia · Maintenance',
    mountedApps: [
      { app_slug: 'cloudbaud', domain: 'cloudbaud.com', mount_role: 'client_owner', lens: 'owner_ops' },
      { app_slug: 'realwize', domain: 'realwize.pro', mount_role: 'execution_app', lens: 'property_maintenance' },
    ],
    allowedApps: ['cloudbaud', 'realwize'],
  },
  {
    slug: 'kankulia-161d-litigation',
    name: '161-D Kankulia — Litigation',
    purpose: 'property_litigation',
    custodianAppSlug: 'legalbench',
    targetDomain: 'legalbench.in',
    botName: 'LegalBench Litigation Assistant',
    l3Label: '161-D Kankulia · Litigation',
    mountedApps: [
      { app_slug: 'cloudbaud', domain: 'cloudbaud.com', mount_role: 'client_owner', lens: 'client_overview' },
      { app_slug: 'legalbench', domain: 'legalbench.in', mount_role: 'execution_app', lens: 'litigation_case' },
    ],
    allowedApps: ['cloudbaud', 'legalbench'],
  },
];

function buildWorkspaceData(w) {
  return {
    kind: 'workspace',
    workspace_uid: `ws:${w.slug}`,
    slug: w.slug,
    name: w.name,
    workspace_kind: 'cross_app',
    status: 'active',
    owner_org_slug: 'org-cloudbaud-llc',
    owner_app_slug: CONTAINER_APP,
    custodian_app_slug: w.custodianAppSlug,
    target_app_slug: w.custodianAppSlug,
    target_domain: w.targetDomain,
    nav_mode: 'isolated',
    data_spoke: 'cbdc-spoke',
    subject_asset_refs: [`cloudbaud:office:${OFFICE_SLUG}`],
    mounted_apps: w.mountedApps,
    bot_name: w.botName,
    l3_label: w.l3Label,
  };
}

async function applyPolicies() {
  const [hubPolRows, spokePolRows] = await Promise.all([
    hubRest(`policies?app_slug=eq.${CONTAINER_APP}&policy_type=eq.${encodeURIComponent(POLICY_TYPE)}&select=id,scope,rule,is_active`),
    spokeRest(`policies?app_slug=eq.${CONTAINER_APP}&policy_type=eq.${encodeURIComponent(POLICY_TYPE)}&select=id,scope,rule,is_active`),
  ]);

  let hubPolWrites = 0;
  const hubPol = (hubPolRows || [])[0];
  if (!hubPol || hubPol.scope !== POLICY_SCOPE || hubPol.is_active !== true || stableStringify(hubPol.rule || {}) !== stableStringify(POLICY_RULE)) {
    await hubRest('policies?on_conflict=app_slug,policy_type', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        app_slug: CONTAINER_APP,
        policy_type: POLICY_TYPE,
        scope: POLICY_SCOPE,
        rule: POLICY_RULE,
        is_active: true,
      },
    });
    hubPolWrites = 1;
  }

  let spokePolWrites = 0;
  const spokePol = (spokePolRows || [])[0];
  if (!spokePol || spokePol.scope !== POLICY_SCOPE || spokePol.is_active !== true || stableStringify(spokePol.rule || {}) !== stableStringify(POLICY_RULE)) {
    await spokeRest('policies?on_conflict=app_slug,policy_type', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        app_slug: CONTAINER_APP,
        policy_type: POLICY_TYPE,
        scope: POLICY_SCOPE,
        rule: POLICY_RULE,
        is_active: true,
      },
    });
    spokePolWrites = 1;
  }

  const [hubEv, spokeEv] = await Promise.all([
    hubRest(`events?app_slug=eq.${CONTAINER_APP}&payload->>operation_key=eq.${encodeURIComponent(HUB_POLICY_OP_KEY)}&select=id&limit=1`),
    spokeRest(`events?app_slug=eq.${CONTAINER_APP}&payload->>operation_key=eq.${encodeURIComponent(SPOKE_POLICY_OP_KEY)}&select=id&limit=1`),
  ]);

  if (!hubEv || hubEv.length === 0) {
    await hubRest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: CONTAINER_APP,
        entity_type: 'app',
        entity_slug: CONTAINER_APP,
        event_type: 'policy.workspace_cross_app_transparency_enabled',
        actor: 'admin@cloudbaud.com',
        payload: {
          kind: 'policy_update',
          app_domain: 'cloudbaud.com',
          app_slug: CONTAINER_APP,
          policy_type: POLICY_TYPE,
          source: '036_cbdc_workspace_cross_app_transparency_policy',
          operation_key: HUB_POLICY_OP_KEY,
        },
      },
    });
  }

  if (!spokeEv || spokeEv.length === 0) {
    await spokeRest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: CONTAINER_APP,
        entity_type: 'app',
        entity_slug: CONTAINER_APP,
        event_type: 'policy.workspace_cross_app_transparency_enabled',
        actor: 'admin@cloudbaud.com',
        payload: {
          kind: 'policy_update',
          app_domain: 'cloudbaud.com',
          app_slug: CONTAINER_APP,
          policy_type: POLICY_TYPE,
          source: '036_cbdc_workspace_cross_app_transparency_policy',
          operation_key: SPOKE_POLICY_OP_KEY,
        },
      },
    });
  }

  console.log(`Applied 036 cross-app transparency policy (hubWrites=${hubPolWrites}, spokeWrites=${spokePolWrites}).`);
}

async function applyHubPilot() {
  const wsSlugs = PILOT_WORKSPACES.map((w) => w.slug);
  const existingWs = await hubRest(
    `entities?app_slug=eq.${HUB_REGISTRY_APP}&entity_type=eq.workspace&slug=in.(${wsSlugs.join(',')})&select=id,slug,name,status,is_active,data`
  );
  const bySlug = new Map((existingWs || []).map((w) => [w.slug, w]));

  const wsToUpsert = [];
  for (const w of PILOT_WORKSPACES) {
    const cur = bySlug.get(w.slug);
    const desiredData = {
      ...(cur?.data && typeof cur.data === 'object' ? cur.data : {}),
      ...buildWorkspaceData(w),
    };
    if (
      !cur ||
      cur.name !== w.name ||
      cur.status !== 'ACTIVE' ||
      cur.is_active !== true ||
      stableStringify(cur.data || {}) !== stableStringify(desiredData)
    ) {
      wsToUpsert.push({
        app_slug: HUB_REGISTRY_APP,
        entity_type: 'workspace',
        slug: w.slug,
        name: w.name,
        status: 'ACTIVE',
        is_active: true,
        data: desiredData,
      });
    }
  }
  if (wsToUpsert.length > 0) {
    await hubRest('entities?on_conflict=app_slug,entity_type,slug', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: wsToUpsert,
    });
  }

  const [postWsRows, appRows, acctRows] = await Promise.all([
    hubRest(`entities?app_slug=eq.${HUB_REGISTRY_APP}&entity_type=eq.workspace&slug=in.(${wsSlugs.join(',')})&is_active=eq.true&select=id,slug`),
    hubRest(`entities?entity_type=eq.app&slug=in.(cloudbaud,realwize,legalbench)&is_active=eq.true&select=id,app_slug,slug`),
    hubRest(`entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.account&slug=eq.jishnu-nath&is_active=eq.true&select=id,slug`),
  ]);

  const wsBySlug = new Map((postWsRows || []).map((w) => [w.slug, w]));
  const appBySlug = new Map((appRows || []).filter((a) => a.app_slug === a.slug).map((a) => [a.slug, a]));
  const ownerAcct = (acctRows || [])[0];
  if (!ownerAcct?.id) throw new Error('Hub account cloudbaud/jishnu-nath not found.');

  const desiredRels = [];
  for (const w of PILOT_WORKSPACES) {
    const wsEnt = wsBySlug.get(w.slug);
    if (!wsEnt?.id) throw new Error(`Missing Hub workspace ${w.slug}`);

    for (const m of w.mountedApps) {
      const appEnt = appBySlug.get(m.app_slug);
      if (!appEnt?.id) throw new Error(`Missing Hub app ${m.app_slug}`);
      desiredRels.push({
        app_slug: HUB_REGISTRY_APP,
        from_entity_id: wsEnt.id,
        to_entity_id: appEnt.id,
        relationship_type: 'mounted_in',
        is_active: true,
        metadata: {
          mount_role: m.mount_role,
          lens: m.lens,
          workspace_uid: `ws:${w.slug}`,
          target_app_slug: m.app_slug,
        },
      });
    }

    desiredRels.push({
      app_slug: HUB_REGISTRY_APP,
      from_entity_id: ownerAcct.id,
      to_entity_id: wsEnt.id,
      relationship_type: 'member_of',
      is_active: true,
      metadata: {
        access: 'owner',
        role: 'app_admin',
        workspace_role: 'owner',
        allowed_apps: w.allowedApps,
        invited_from_app: CONTAINER_APP,
        workspace_uid: `ws:${w.slug}`,
      },
    });
  }

  const existingRels = await hubRest(
    `relationships?app_slug=eq.${HUB_REGISTRY_APP}&relationship_type=in.(mounted_in,member_of)&select=id,app_slug,from_entity_id,to_entity_id,relationship_type,is_active,metadata`
  );
  const relByKey = new Map(
    (existingRels || []).map((r) => [`${r.app_slug}|${r.from_entity_id}|${r.to_entity_id}|${r.relationship_type}`, r])
  );
  const relsToUpsert = [];
  for (const rel of desiredRels) {
    const cur = relByKey.get(`${rel.app_slug}|${rel.from_entity_id}|${rel.to_entity_id}|${rel.relationship_type}`);
    if (!cur || cur.is_active !== true || stableStringify(cur.metadata || {}) !== stableStringify(rel.metadata)) {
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

  const existingEv = await hubRest(
    `events?app_slug=eq.${CONTAINER_APP}&payload->>operation_key=eq.${HUB_PILOT_OP_KEY}&select=id&limit=1`
  );
  if (!existingEv || existingEv.length === 0) {
    await hubRest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: CONTAINER_APP,
        entity_id: wsBySlug.get('kankulia-161d-maintenance')?.id || null,
        entity_type: 'workspace',
        entity_slug: 'kankulia-161d-maintenance',
        event_type: 'workspace.cross_app_pilot_provisioned',
        actor: OWNER_EMAIL,
        payload: {
          operation_key: HUB_PILOT_OP_KEY,
          workspaces: wsSlugs,
          subject_asset: `cloudbaud:office:${OFFICE_SLUG}`,
        },
      },
    });
  }

  console.log(`Applied 037 Hub cross-app pilot (workspaces=${wsToUpsert.length}, rels=${relsToUpsert.length}).`);
}

async function applySpokePilot() {
  const wsSlugs = PILOT_WORKSPACES.map((w) => w.slug);
  const existingWs = await spokeRest(
    `entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.workspace&slug=in.(${wsSlugs.join(',')})&select=id,slug,name,status,is_active,data`
  );
  const bySlug = new Map((existingWs || []).map((w) => [w.slug, w]));

  const wsToUpsert = [];
  for (const w of PILOT_WORKSPACES) {
    const cur = bySlug.get(w.slug);
    const desiredData = {
      ...(cur?.data && typeof cur.data === 'object' ? cur.data : {}),
      ...buildWorkspaceData(w),
    };
    if (
      !cur ||
      cur.name !== w.name ||
      cur.status !== 'ACTIVE' ||
      cur.is_active !== true ||
      stableStringify(cur.data || {}) !== stableStringify(desiredData)
    ) {
      wsToUpsert.push({
        app_slug: CONTAINER_APP,
        entity_type: 'workspace',
        slug: w.slug,
        name: w.name,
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

  const [postWsRows, acctRows, officeRows] = await Promise.all([
    spokeRest(`entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.workspace&slug=in.(${wsSlugs.join(',')})&is_active=eq.true&select=id,slug`),
    spokeRest(`entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.account&is_active=eq.true&select=id,data`),
    spokeRest(`entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.office&slug=eq.${OFFICE_SLUG}&is_active=eq.true&select=id,slug`),
  ]);

  const wsBySlug = new Map((postWsRows || []).map((w) => [w.slug, w]));
  const ownerAcct = (acctRows || []).find((a) => String(a?.data?.email || '').trim().toLowerCase() === OWNER_EMAIL);
  const officeEnt = (officeRows || [])[0];
  if (!ownerAcct?.id) throw new Error(`Spoke account ${OWNER_EMAIL} not found.`);
  if (!officeEnt?.id) throw new Error(`Spoke office ${OFFICE_SLUG} not found.`);

  const desiredRels = [];
  for (const w of PILOT_WORKSPACES) {
    const wsEnt = wsBySlug.get(w.slug);
    if (!wsEnt?.id) throw new Error(`Missing Spoke workspace ${w.slug}`);
    desiredRels.push(
      {
        app_slug: CONTAINER_APP,
        from_entity_id: ownerAcct.id,
        to_entity_id: wsEnt.id,
        relationship_type: 'member_of',
        is_active: true,
        metadata: {
          access: 'owner',
          role: 'app_admin',
          workspace_role: 'owner',
          allowed_apps: w.allowedApps,
          invited_from_app: CONTAINER_APP,
        },
      },
      {
        app_slug: CONTAINER_APP,
        from_entity_id: wsEnt.id,
        to_entity_id: officeEnt.id,
        relationship_type: 'governs_asset',
        is_active: true,
        metadata: {
          asset_urn: `cloudbaud:office:${OFFICE_SLUG}`,
          purpose: w.purpose,
          custodian_app_slug: w.custodianAppSlug,
        },
      }
    );
  }

  const wsIds = wsSlugs.map((s) => wsBySlug.get(s)?.id).filter(Boolean);
  const existingRels = await spokeRest(
    `relationships?app_slug=eq.${CONTAINER_APP}&relationship_type=in.(member_of,governs_asset)&or=(to_entity_id.in.(${wsIds.join(',')}),from_entity_id.in.(${wsIds.join(',')}))&select=id,app_slug,from_entity_id,to_entity_id,relationship_type,is_active,metadata`
  );
  const relByKey = new Map(
    (existingRels || []).map((r) => [`${r.app_slug}|${r.from_entity_id}|${r.to_entity_id}|${r.relationship_type}`, r])
  );
  const relsToUpsert = [];
  for (const rel of desiredRels) {
    const cur = relByKey.get(`${rel.app_slug}|${rel.from_entity_id}|${rel.to_entity_id}|${rel.relationship_type}`);
    if (!cur || cur.is_active !== true || stableStringify(cur.metadata || {}) !== stableStringify(rel.metadata)) {
      relsToUpsert.push(rel);
    }
  }
  if (relsToUpsert.length > 0) {
    await spokeRest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: relsToUpsert,
    });
  }

  const existingEv = await spokeRest(
    `events?app_slug=eq.${CONTAINER_APP}&payload->>operation_key=eq.${SPOKE_PILOT_OP_KEY}&select=id&limit=1`
  );
  if (!existingEv || existingEv.length === 0) {
    await spokeRest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: CONTAINER_APP,
        entity_id: wsBySlug.get('kankulia-161d-maintenance')?.id || null,
        entity_type: 'workspace',
        entity_slug: 'kankulia-161d-maintenance',
        event_type: 'workspace.cross_app_pilot_provisioned',
        actor: OWNER_EMAIL,
        payload: {
          operation_key: SPOKE_PILOT_OP_KEY,
          workspaces: wsSlugs,
          subject_asset: `cloudbaud:office:${OFFICE_SLUG}`,
        },
      },
    });
  }

  console.log(`Applied 037 Spoke cross-app pilot (workspaces=${wsToUpsert.length}, rels=${relsToUpsert.length}).`);
}

async function verify() {
  const wsSlugs = PILOT_WORKSPACES.map((w) => w.slug);
  const [hubPols, spokePols, hubWs, hubRels, spokeWs, spokeRels] = await Promise.all([
    hubRest(`policies?app_slug=eq.${CONTAINER_APP}&policy_type=eq.${encodeURIComponent(POLICY_TYPE)}&select=policy_type,scope,is_active`),
    spokeRest(`policies?app_slug=eq.${CONTAINER_APP}&policy_type=eq.${encodeURIComponent(POLICY_TYPE)}&select=policy_type,scope,is_active`),
    hubRest(`entities?app_slug=eq.${HUB_REGISTRY_APP}&entity_type=eq.workspace&slug=in.(${wsSlugs.join(',')})&select=id,slug,name,is_active,data`),
    hubRest(`relationships?app_slug=eq.${HUB_REGISTRY_APP}&relationship_type=in.(mounted_in,member_of)&is_active=eq.true&select=from_entity_id,to_entity_id,relationship_type,metadata`),
    spokeRest(`entities?app_slug=eq.${CONTAINER_APP}&entity_type=eq.workspace&slug=in.(${wsSlugs.join(',')})&select=id,slug,name,is_active,data`),
    spokeRest(`relationships?app_slug=eq.${CONTAINER_APP}&relationship_type=in.(member_of,governs_asset)&is_active=eq.true&select=from_entity_id,to_entity_id,relationship_type,metadata`),
  ]);

  console.log('Verification Summary:');
  console.log('- Hub policy:', hubPols?.[0] || 'MISSING');
  console.log('- Spoke policy:', spokePols?.[0] || 'MISSING');
  console.log(`- Hub synolic-hub workspaces (${(hubWs || []).length}/2):`);
  for (const w of (hubWs || []).sort((a, b) => a.slug.localeCompare(b.slug))) {
    const mounts = (hubRels || []).filter((r) => r.relationship_type === 'mounted_in' && r.from_entity_id === w.id);
    const members = (hubRels || []).filter((r) => r.relationship_type === 'member_of' && r.to_entity_id === w.id);
    console.log(
      `  * ${w.slug} ("${w.name}") | uid=${w.data?.workspace_uid} | custodian=${w.data?.custodian_app_slug} | mounts=${mounts.map((m) => m.metadata?.target_app_slug).join(',')} | hub_members=${members.length} | active=${w.is_active}`
    );
  }
  console.log(`- Spoke cloudbaud workspaces (${(spokeWs || []).length}/2):`);
  for (const w of (spokeWs || []).sort((a, b) => a.slug.localeCompare(b.slug))) {
    const members = (spokeRels || []).filter((r) => r.relationship_type === 'member_of' && r.to_entity_id === w.id);
    const assets = (spokeRels || []).filter((r) => r.relationship_type === 'governs_asset' && r.from_entity_id === w.id);
    console.log(
      `  * ${w.slug} ("${w.name}") | uid=${w.data?.workspace_uid} | kind=${w.data?.workspace_kind} | spoke_members=${members.length} | governs_asset=${assets.map((a) => a.metadata?.asset_urn).join(',')} | active=${w.is_active}`
    );
  }
}

if (VERIFY_ONLY) {
  await verify();
} else {
  await applyPolicies();
  await applyHubPilot();
  await applySpokePilot();
  await verify();
}
