#!/usr/bin/env node
/**
 * Applies 033 (Hub security-group multi-app RBAC: upgrades udm.current_roles(p_app_slug)
 * via Management API, seeds legalbench app + security_group entities, links has_role &
 * member_of edges, and verifies live udm.current_roles output for jish.nath@cloudbaud.com).
 *
 * Pass --verify to run read-only verification only. Never prints secret values.
 * Usage: node supabase/scripts/apply-hub-security-groups-live.mjs [--verify]
 */
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const HUB_PROJECT_REF = 'mvyavzjzdinelcufpzek';
const OWNER_EMAIL = 'jish.nath@cloudbaud.com';
const OP_KEY = crypto
  .createHash('md5')
  .update('cloudbaud|hub|033_cbdc_hub_security_groups_rbac|v1')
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
const SUPABASE_PAT = env.CLOUDBAUD_SUPABASE_PAT || '';

if (!HUB_URL || !HUB_KEY || !SUPABASE_PAT) {
  console.error('Missing Hub URL, Hub service role key, or CLOUDBAUD_SUPABASE_PAT in .env');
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

async function hubRest(relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: HUB_KEY,
    'Accept-Profile': 'udm',
  };
  if (!HUB_KEY.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${HUB_KEY}`;
  }
  if (body !== undefined || method === 'PATCH' || method === 'POST') {
    headers['Content-Profile'] = 'udm';
    headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
  }
  const res = await fetch(`${HUB_URL}/rest/v1/${relPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${method} udm.${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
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

const CURRENT_ROLES_DDL = `
create or replace function udm.current_roles(p_app_slug text default 'cloudbaud')
returns text[] language sql stable security definer set search_path = udm, pg_temp as $$
  select coalesce(array_agg(distinct role_slug), '{}')
  from (
    select r.slug as role_slug
    from udm.entities a
    join udm.relationships rel
      on rel.from_entity_id = a.id
     and rel.relationship_type = 'has_role'
     and rel.app_slug = p_app_slug
     and rel.is_active
    join udm.entities r
      on r.id = rel.to_entity_id
     and r.entity_type = 'role'
     and r.is_active
    where a.entity_type = 'account'
      and a.is_active
      and lower(a.data->>'email') = lower(coalesce(auth.jwt()->>'email', ''))

    union

    select r.slug as role_slug
    from udm.entities a
    join udm.relationships m
      on m.from_entity_id = a.id
     and m.relationship_type = 'member_of'
     and m.is_active
    join udm.entities sg
      on sg.id = m.to_entity_id
     and sg.entity_type = 'security_group'
     and sg.app_slug = p_app_slug
     and sg.is_active
    join udm.relationships hr
      on hr.from_entity_id = sg.id
     and hr.relationship_type = 'has_role'
     and hr.app_slug = p_app_slug
     and hr.is_active
    join udm.entities r
      on r.id = hr.to_entity_id
     and r.entity_type = 'role'
     and r.is_active
    where a.entity_type = 'account'
      and a.is_active
      and lower(a.data->>'email') = lower(coalesce(auth.jwt()->>'email', ''))
  ) resolved;
$$;

grant execute on function udm.current_roles(text), udm.has_role(text, text) to anon, authenticated;
notify pgrst, 'reload schema';
`.trim();

const ENTITIES_TO_SEED = [
  {
    app_slug: 'legalbench',
    entity_type: 'app',
    slug: 'legalbench',
    name: 'LegalBench',
    data: { domain: 'legalbench.in', app_slug: 'legalbench', display_name: 'LegalBench' },
  },
  {
    app_slug: 'cloudbaud',
    entity_type: 'security_group',
    slug: 'sg_cloudbaud_app_admins',
    name: 'CloudBaud App Admins',
    data: {
      app_slug: 'cloudbaud',
      email_alias: 'admin@cloudbaud.com',
      role: 'app_admin',
      scope: 'app',
      description: 'App-wide administrators for CloudBaud',
    },
  },
  {
    app_slug: 'cloudbaud',
    entity_type: 'security_group',
    slug: 'sg_cloudbaud_client_admins',
    name: 'CloudBaud Client Admins',
    data: {
      app_slug: 'cloudbaud',
      role: 'client_admin',
      scope: 'tenant',
      description: 'Tenant-scoped administrators for CloudBaud workspaces',
    },
  },
  {
    app_slug: 'legalbench',
    entity_type: 'security_group',
    slug: 'sg_legalbench_app_admins',
    name: 'LegalBench App Admins',
    data: {
      app_slug: 'legalbench',
      email_alias: 'admin@legalbench.in',
      role: 'app_admin',
      scope: 'app',
      description: 'App-wide administrators for LegalBench',
    },
  },
  {
    app_slug: 'legalbench',
    entity_type: 'security_group',
    slug: 'sg_legalbench_client_admins',
    name: 'LegalBench Client Admins',
    data: {
      app_slug: 'legalbench',
      role: 'client_admin',
      scope: 'tenant',
      description: 'Tenant-scoped administrators for LegalBench workspaces',
    },
  },
];

async function verify() {
  const [apps, groups, sqlCheck] = await Promise.all([
    hubRest('entities?entity_type=eq.app&slug=in.(cloudbaud,legalbench)&select=id,app_slug,entity_type,slug,name,is_active'),
    hubRest('entities?entity_type=eq.security_group&select=id,app_slug,slug,name,is_active,data'),
    mgmtSql(`
      begin;
      set local request.jwt.claims = '{"email":"${OWNER_EMAIL}"}';
      select
        udm.current_roles('cloudbaud') as cloudbaud_roles,
        udm.current_roles('legalbench') as legalbench_roles,
        udm.current_roles('realwize') as realwize_roles;
      commit;
    `),
  ]);

  const roleRow = Array.isArray(sqlCheck)
    ? sqlCheck.find((r) => r && ('cloudbaud_roles' in r || 'legalbench_roles' in r)) || sqlCheck[sqlCheck.length - 1]
    : sqlCheck;

  console.log('Verification Summary (CBDC-HUB):');
  console.log(`- Apps (${(apps || []).length}):`, (apps || []).map((a) => `${a.app_slug}:${a.slug}(active=${a.is_active})`));
  console.log(`- Security Groups (${(groups || []).length}):`);
  for (const g of (groups || []).sort((a, b) => a.slug.localeCompare(b.slug))) {
    console.log(`  * ${g.app_slug}/${g.slug} | role=${g.data?.role} | scope=${g.data?.scope} | alias=${g.data?.email_alias || '-'} | active=${g.is_active}`);
  }
  console.log(`- udm.current_roles('${OWNER_EMAIL}'):`, roleRow);
}

async function apply() {
  await mgmtSql(CURRENT_ROLES_DDL);

  const existingEnts = await hubRest(
    'entities?entity_type=in.(app,security_group)&slug=in.(legalbench,sg_cloudbaud_app_admins,sg_cloudbaud_client_admins,sg_legalbench_app_admins,sg_legalbench_client_admins)&select=id,app_slug,entity_type,slug,name,status,is_active,data'
  );
  const entByKey = new Map((existingEnts || []).map((e) => [`${e.app_slug}|${e.entity_type}|${e.slug}`, e]));

  const entsToUpsert = [];
  for (const item of ENTITIES_TO_SEED) {
    const existing = entByKey.get(`${item.app_slug}|${item.entity_type}|${item.slug}`);
    if (
      !existing ||
      existing.name !== item.name ||
      existing.status !== 'ACTIVE' ||
      existing.is_active !== true ||
      stableStringify(existing.data || {}) !== stableStringify(item.data)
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
    hubRest('entities?entity_type=eq.security_group&is_active=eq.true&select=id,app_slug,slug'),
    hubRest('entities?app_slug=eq.synolic-hub&entity_type=eq.role&is_active=eq.true&slug=in.(app_admin,client_admin)&select=id,slug'),
    hubRest('entities?app_slug=eq.cloudbaud&entity_type=eq.account&slug=eq.jishnu-nath&is_active=eq.true&select=id,slug'),
  ]);

  const sgByKey = new Map((sgRows || []).map((s) => [`${s.app_slug}|${s.slug}`, s]));
  const roleBySlug = new Map((roleRows || []).map((r) => [r.slug, r]));
  const acct = (acctRows || [])[0];
  if (!acct?.id) throw new Error('Hub account cloudbaud/jishnu-nath not found.');

  const desiredRels = [];
  const roleMappings = [
    ['cloudbaud', 'sg_cloudbaud_app_admins', 'app_admin', 'app'],
    ['cloudbaud', 'sg_cloudbaud_client_admins', 'client_admin', 'tenant'],
    ['legalbench', 'sg_legalbench_app_admins', 'app_admin', 'app'],
    ['legalbench', 'sg_legalbench_client_admins', 'client_admin', 'tenant'],
  ];
  for (const [relApp, sgSlug, roleSlug, scope] of roleMappings) {
    const sg = sgByKey.get(`${relApp}|${sgSlug}`);
    const role = roleBySlug.get(roleSlug);
    if (!sg?.id || !role?.id) {
      throw new Error(`Missing security_group (${relApp}/${sgSlug}) or role (${roleSlug})`);
    }
    desiredRels.push({
      app_slug: relApp,
      from_entity_id: sg.id,
      to_entity_id: role.id,
      relationship_type: 'has_role',
      is_active: true,
      metadata: { role: roleSlug, group_slug: sgSlug, scope },
    });
  }

  for (const [relApp, sgSlug] of [
    ['cloudbaud', 'sg_cloudbaud_app_admins'],
    ['legalbench', 'sg_legalbench_app_admins'],
  ]) {
    const sg = sgByKey.get(`${relApp}|${sgSlug}`);
    if (!sg?.id) throw new Error(`Missing security_group (${relApp}/${sgSlug})`);
    desiredRels.push({
      app_slug: relApp,
      from_entity_id: acct.id,
      to_entity_id: sg.id,
      relationship_type: 'member_of',
      is_active: true,
      metadata: { group_slug: sgSlug, granted_by: '033_cbdc_hub_security_groups_rbac' },
    });
  }

  const existingRels = await hubRest(
    'relationships?relationship_type=in.(has_role,member_of)&select=id,app_slug,from_entity_id,to_entity_id,relationship_type,is_active,metadata'
  );
  const relByKey = new Map(
    (existingRels || []).map((r) => [`${r.app_slug}|${r.from_entity_id}|${r.to_entity_id}|${r.relationship_type}`, r])
  );

  const relsToUpsert = [];
  for (const rel of desiredRels) {
    const existing = relByKey.get(`${rel.app_slug}|${rel.from_entity_id}|${rel.to_entity_id}|${rel.relationship_type}`);
    if (
      !existing ||
      existing.is_active !== true ||
      stableStringify(existing.metadata || {}) !== stableStringify(rel.metadata)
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

  const existingEv = await hubRest(
    `events?app_slug=eq.cloudbaud&payload->>operation_key=eq.${OP_KEY}&select=id&limit=1`
  );
  if (!existingEv || existingEv.length === 0) {
    await hubRest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: 'cloudbaud',
        entity_id: acct.id,
        entity_type: 'account',
        entity_slug: 'jishnu-nath',
        event_type: 'rbac.security_groups_enabled',
        actor: OWNER_EMAIL,
        payload: {
          operation_key: OP_KEY,
          groups_seeded: [
            'sg_cloudbaud_app_admins',
            'sg_cloudbaud_client_admins',
            'sg_legalbench_app_admins',
            'sg_legalbench_client_admins',
          ],
          member_account: OWNER_EMAIL,
          timestamp: new Date().toISOString(),
        },
      },
    });
  }

  console.log(
    `Applied 033 Hub security groups (entitiesUpserted=${entsToUpsert.length}, relsUpserted=${relsToUpsert.length}).`
  );
}

if (VERIFY_ONLY) {
  await verify();
} else {
  await apply();
  await verify();
}
