// Seed typed Synolic entities into CloudBaud Spoke saas.entities from legacy tables (Hub + Spoke).
// Additive only: ON CONFLICT (app_slug, entity_type, slug) DO NOTHING. Legacy tables untouched.
// Usage: node cb-seed-typed.cjs [--dry]
const fs = require('fs');
const env = {};
for (const line of fs.readFileSync('D:/repos/cloudbaud.com/.env', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
}
const refOf = u => new URL(u).hostname.split('.')[0];
const REF = { hub: refOf(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL), spoke: refOf(env.CLOUDBAUD_SUPABASE_SPOKE_URL) };
const DRY = process.argv.includes('--dry');
const RUN_ID = '2026-12-08-cloudbaud-typed-entities';

async function q(db, sql) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF[db]}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${env.CLOUDBAUD_SUPABASE_PAT || env.CBDC_SUPABASE_PAT}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${db} ${r.status}: ${t.slice(0, 600)}`);
  return JSON.parse(t);
}

// src(schema.table) -> lineage json fragment
const src = (sch, tbl, idExpr) => `jsonb_build_object('schema','${sch}','table','${tbl}','id',${idExpr},'run_id','${RUN_ID}')`;

// Each mapping: db, type, sql returning slug, name, data(jsonb), created_at, created_by(uuid|null), is_active
const M = [
  // ---------- public catalog (Spoke) ----------
  { db: 'spoke', type: 'industry', sql: `select 'ind-'||lower(coalesce(slug,id::text)) slug, name, to_jsonb(t)-'id' || jsonb_build_object('_source', ${src('public','industries','t.id')}) data, created_at, null::uuid created_by, coalesce(is_active,true) is_active from public.industries t` },
  { db: 'spoke', type: 'geo_country', sql: `select lower(code_alpha2) slug, name_common name, to_jsonb(t) || jsonb_build_object('_source', ${src('public','geo_countries','t.code_alpha2')}) data, created_at, null::uuid created_by, coalesce(is_active,true) is_active from public.geo_countries t` },
  { db: 'spoke', type: 'geo_region', sql: `select 'gr-'||id slug, name, to_jsonb(t)-'id' || jsonb_build_object('_source', ${src('public','geo_regions','t.id')}) data, now() created_at, null::uuid created_by, true is_active from public.geo_regions t` },
  { db: 'spoke', type: 'jurisdiction', sql: `select lower(code) slug, name, to_jsonb(t) || jsonb_build_object('_source', ${src('public','jurisdictions','t.code')}) data, created_at, null::uuid created_by, coalesce(is_active,true) is_active from public.jurisdictions t` },
  { db: 'spoke', type: 'naics_code', sql: `select naics_code slug, description name, to_jsonb(t) || jsonb_build_object('_source', ${src('public','naics_codes','t.naics_code')}) data, now() created_at, null::uuid created_by, true is_active from public.naics_codes t` },
  // ---------- org / identity mirrors (Spoke) ----------
  { db: 'spoke', type: 'organization', sql: `select 'org-'||id slug, name, to_jsonb(t)-'id' || jsonb_build_object('_source', ${src('saas','organizations','t.id')}) data, created_at, null::uuid created_by, true is_active from saas.organizations t` },
  { db: 'spoke', type: 'org_membership', sql: `select 'mem-'||org_id||'-'||user_id slug, role name, to_jsonb(t) || jsonb_build_object('owner_id', user_id, '_source', ${src('saas','memberships',"t.org_id||':'||t.user_id")}) data, now() created_at, user_id created_by, true is_active from saas.memberships t` },
  { db: 'spoke', type: 'allowed_access', sql: `select lower(email_pattern) slug, coalesce(description, email_pattern) name, to_jsonb(t)-'id' || jsonb_build_object('email', lower(email_pattern), '_source', ${src('saas','allowed_access','t.id')}) data, created_at, null::uuid created_by, coalesce(is_active,true) is_active from saas.allowed_access t` },
  { db: 'hub', type: 'allowed_access', sql: `select lower(email_pattern) slug, coalesce(full_name, description, email_pattern) name, to_jsonb(t)-'id' || jsonb_build_object('email', lower(email_pattern), '_source', ${src('udm','allowed_access','t.id')}) data, created_at, null::uuid created_by, coalesce(is_active,true) is_active from udm.allowed_access t` },
  { db: 'hub', type: 'allowed_access_category', sql: `select lower(name) slug, coalesce(label,name) name, to_jsonb(t) || jsonb_build_object('_source', ${src('udm','allowed_access_categories','t.name')}) data, now() created_at, null::uuid created_by, true is_active from udm.allowed_access_categories t` },
  { db: 'hub', type: 'profile', sql: `select 'profile-'||id slug, full_name name, to_jsonb(t)-'id' || jsonb_build_object('user_id', t.id, 'owner_id', t.id, '_source', ${src('udm','profiles','t.id')}) data, created_at, null::uuid created_by, true is_active from udm.profiles t` },
  // ---------- portal content (Hub -> Spoke) ----------
  { db: 'hub', type: 'portal_nav_item', sql: `select 'pnav-'||id slug, label name, to_jsonb(t)-'id' || jsonb_build_object('_source', ${src('public','site_navigation','t.id')}) data, created_at, null::uuid created_by, coalesce(is_active,true) is_active from public.site_navigation t` },
  { db: 'hub', type: 'industry', sql: `select 'ind-'||lower(coalesce(slug,id::text)) slug, name, to_jsonb(t)-'id' || jsonb_build_object('_source', ${src('public','industries','t.id')}) data, created_at, null::uuid created_by, coalesce(is_active,true) is_active from public.industries t` },
  { db: 'hub', type: 'assessment_template', sql: `select lower(coalesce(slug,id::text)) slug, title name, to_jsonb(t)-'id' || jsonb_build_object('_source', ${src('public','assessment_templates','t.id')}) data, created_at, null::uuid created_by, coalesce(is_active,true) is_active from public.assessment_templates t` },
  { db: 'hub', type: 'competency', sql: `select lower(coalesce(slug,id::text)) slug, title name, to_jsonb(t)-'id' || jsonb_build_object('_source', ${src('public','competencies','t.id')}) data, created_at, null::uuid created_by, coalesce(is_active,true) is_active from public.competencies t` },
  // ---------- app / config catalog (Hub -> Spoke) ----------
  { db: 'hub', type: 'cmdb_application', sql: `select lower(regexp_replace(coalesce(nullif(app_id,''), name, id::text), '[^a-zA-Z0-9._-]+', '-', 'g')) slug, name, to_jsonb(t)-'id' || jsonb_build_object('_source', ${src('public','cmdb_applications','t.id')}) data, created_at, null::uuid created_by, true is_active from public.cmdb_applications t` },
  { db: 'hub', type: 'app_catalog_item', sql: `select 'app-'||app_id slug, name, to_jsonb(t) || jsonb_build_object('_source', ${src('public','app_catalog','t.app_id')}) data, created_at, null::uuid created_by, true is_active from public.app_catalog t` },
  { db: 'hub', type: 'demo_persona', sql: `select 'persona-'||persona_id slug, name, to_jsonb(t) || jsonb_build_object('_source', ${src('public','demo_personas','t.persona_id')}) data, created_at, null::uuid created_by, true is_active from public.demo_personas t` },
  { db: 'hub', type: 'feature_flag', sql: `select lower(feature_name) slug, feature_name name, to_jsonb(t) || jsonb_build_object('_source', ${src('public','feature_flags','t.flag_id')}) data, created_at, null::uuid created_by, true is_active from public.feature_flags t` },
  { db: 'hub', type: 'branding', sql: `select 'branding-'||branding_id slug, 'Branding' name, to_jsonb(t) || jsonb_build_object('_source', ${src('public','branding','t.branding_id')}) data, created_at, null::uuid created_by, true is_active from public.branding t` },
  // ---------- finance / tax (owner-scoped) ----------
  { db: 'spoke', type: 'coa_account', sql: `select 'coa-'||id slug, name, to_jsonb(t)-'id' || jsonb_build_object('owner_id', user_id, '_source', ${src('finance','chart_of_accounts','t.id')}) data, created_at, user_id created_by, true is_active from finance.chart_of_accounts t` },
  { db: 'hub', type: 'coa_template', sql: `select 'coat-'||id slug, name, to_jsonb(t)-'id' || jsonb_build_object('_source', ${src('finance','canonical_coa','t.id')}) data, created_at, null::uuid created_by, true is_active from finance.canonical_coa t` },
  { db: 'hub', type: 'business_entity', sql: `select 'biz-'||id slug, name, to_jsonb(t)-'id' || jsonb_build_object('owner_id', user_id, '_source', ${src('public','business_entities','t.id')}) data, created_at, user_id created_by, true is_active from public.business_entities t` },
  { db: 'hub', type: 'tax_input_category', sql: `select 'tic-'||id slug, name, to_jsonb(t)-'id' || jsonb_build_object('owner_id', user_id, '_source', ${src('public','client_input_categories','t.id')}) data, created_at, user_id created_by, true is_active from public.client_input_categories t` },
  { db: 'hub', type: 'tax_input_value', sql: [2017,2018,2019,2020,2021,2022,2023,2024].map(y =>
      `select 'tiv-${y}-'||id slug, '${y} input' name, to_jsonb(t)-'id' || jsonb_build_object('tax_year', ${y}, 'owner_id', user_id, '_source', ${src(`tax_${y}`,'client_input_values','t.id')}) data, updated_at created_at, user_id created_by, true is_active from tax_${y}.client_input_values t`).join(' union all ') },
  // ---------- communications (Hub -> Spoke), same slug scheme as resend-inbound ----------
  { db: 'hub', type: 'communication', batch: 150, sql: `select 'comm-'||left(regexp_replace(coalesce(nullif(message_id,''), id::text), '[^a-zA-Z0-9._-]+', '-', 'g'), 100) slug, coalesce(subject,'(no subject)') name, (to_jsonb(t)-'id') || jsonb_build_object('kind','communication','_source', ${src('udm','communications_inbox','t.id')}) data, coalesce(received_at, created_at) created_at, null::uuid created_by, true is_active from udm.communications_inbox t` },
];

function tag() { return 'seed' + Math.random().toString(36).slice(2, 10); }

async function insertBatch(type, rows) {
  const t = tag();
  const json = JSON.stringify(rows);
  if (json.includes(`$${t}$`)) throw new Error('tag collision');
  const sql = `insert into saas.entities (entity_type, slug, name, data, created_at, updated_at, created_by, is_active)
    select '${type}', x.slug, x.name, x.data, coalesce(x.created_at, now()), coalesce(x.created_at, now()), x.created_by, coalesce(x.is_active, true)
    from jsonb_to_recordset($${t}$${json}$${t}$::jsonb) as x(slug text, name text, data jsonb, created_at timestamptz, created_by uuid, is_active boolean)
    where x.slug is not null
    on conflict (app_slug, entity_type, slug) do nothing returning 1 as ok`;
  const res = await q('spoke', sql);
  return res.length;
}

(async () => {
  const summary = {};
  for (const m of M) {
    const rows = await q(m.db, m.sql);
    // de-dupe slugs within the batch (first wins)
    const seen = new Set(); const uniq = rows.filter(r => r.slug && !seen.has(r.slug) && seen.add(r.slug));
    let added = 0;
    if (!DRY) {
      const size = m.batch || 500;
      for (let i = 0; i < uniq.length; i += size) added += await insertBatch(m.type, uniq.slice(i, i + size));
    }
    const key = `${m.type}<-${m.db}`;
    summary[key] = { source_rows: rows.length, added };
    console.log(key.padEnd(40), 'source', String(rows.length).padStart(5), 'added', String(added).padStart(5));
  }
  if (!DRY) {
    const s = JSON.stringify(summary).replace(/'/g, "''");
    await q('spoke', `insert into saas.events (entity_type, entity_slug, event_type, actor, payload) values ('entity','*','mapping_log','synolic.factory',
      jsonb_build_object('kind','mapping_log','action','typed_entities_seeded','run_id','${RUN_ID}','app_domain','cloudbaud.com','summary','${s}'::jsonb,
        'operation_key', md5('cloudbaud|CBDC-SPOKE|typed_entities_seeded'),
        'attempt_key', md5('cloudbaud|CBDC-SPOKE|typed_entities_seeded|' || clock_timestamp()::text),
        'event_key', md5('cloudbaud|CBDC-SPOKE|typed_entities_seeded|event|' || clock_timestamp()::text)))`);
  }
})().catch(e => { console.error(e.message); process.exit(1); });
