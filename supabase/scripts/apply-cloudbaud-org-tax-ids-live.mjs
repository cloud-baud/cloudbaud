#!/usr/bin/env node
// Applies 020 (CloudBaud, LLC Legal Entity & Company Tax IDs UBI/EIN) to live CBDC-SPOKE via PostgREST.
// Pass --verify to run read-only verification only. Never prints secret values.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';

function loadEnv() {
  const out = {};
  for (const line of fs.readFileSync(path.resolve(process.cwd(), '.env'), 'utf8').split(/\r?\n/)) {
    if (!/^[A-Z0-9_]+=/.test(line)) continue;
    const i = line.indexOf('=');
    out[line.slice(0, i)] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = loadEnv();
const SPOKE_URL = (env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';
if (!SPOKE_URL || !SPOKE_KEY) {
  console.error('Missing SPOKE env vars');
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
  if (!res.ok) throw new Error(`${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

function stripNulls(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== null && v !== undefined) out[k] = v;
  }
  return out;
}

function computeTaxIdStatus(data) {
  const hasUbi = Boolean(data?.ubi);
  const hasEin = Boolean(data?.ein);
  const isWa = String(data?.state_of_formation || '').toUpperCase() === 'WA';
  if (!hasUbi && !hasEin) return 'MISSING';
  if (hasEin && (!isWa || hasUbi)) return 'COMPLETE';
  return 'PARTIAL';
}

const CLOUDBAUD_ORG_DEFAULTS = {
  kind: 'self_legal_entity',
  is_primary_entity: true,
  is_key_account: true,
  legal_name: 'CloudBaud, LLC',
  entity_structure: 'LLC',
  state_of_formation: 'WA',
  ubi: '604077179',
  ein: null,
  tax_id_status: 'PARTIAL',
  w9_on_file: false,
  registered_address: '14255 Lake Hills Boulevard, Bellevue, WA 98007',
  phone: '425.749.2101',
  email: 'jish.nath@cloudbaud.com',
  website: 'https://cloudbaud.com',
  account_tier: 'self_entity',
};

const SEATTLE_COLLEGES_TAX_DEFAULTS = {
  legal_name: 'Seattle Colleges',
  entity_structure: 'Public Higher Education Institution',
  state_of_formation: 'WA',
  ubi: null,
  ein: null,
  tax_id_status: 'MISSING',
  w9_on_file: false,
};

const REL_SPECS = [
  ['app',          'cloudbaud',                                      'organization', 'org-cloudbaud-llc',    'operated_by',      { primary: true, legal_name: 'CloudBaud, LLC' }],
  ['organization', 'org-cloudbaud-llc',                              'contact',      'contact-jishnu-nath',  'has_contact',      { role: 'CTO & Authorized Representative' }],
  ['contract',     'contract-c6951-seattle-colleges',                'organization', 'org-cloudbaud-llc',    'contractor_party', { contract_number: 'C6951', wa_ubi: '604077179' }],
  ['contract',     'contract-c6951-seattle-colleges',                'organization', 'org-seattle-colleges', 'purchaser_party',  { contract_number: 'C6951' }],
  ['partnership',  'partnership-seattle-colleges-seattle-technical', 'organization', 'org-cloudbaud-llc',    'contractor_party', { contract_number: 'C6951' }],
];

if (!VERIFY_ONLY) {
  // Fetch existing organization records first so we merge additively without overwriting user-entered values
  const existingOrgs = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.organization&slug=in.(org-cloudbaud-llc,org-seattle-colleges)&select=id,slug,data`
  );
  const existingBySlug = new Map((existingOrgs || []).map((r) => [r.slug, r]));

  const existingCloudbaud = existingBySlug.get('org-cloudbaud-llc')?.data || {};
  const mergedCloudbaudData = {
    ...CLOUDBAUD_ORG_DEFAULTS,
    ...stripNulls(existingCloudbaud),
  };
  if (!mergedCloudbaudData.ubi) mergedCloudbaudData.ubi = '604077179';
  mergedCloudbaudData.tax_id_status = computeTaxIdStatus(mergedCloudbaudData);

  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: [
      {
        app_slug: APP_SLUG,
        entity_type: 'organization',
        slug: 'org-cloudbaud-llc',
        name: 'CloudBaud, LLC',
        status: 'ACTIVE',
        is_active: true,
        data: mergedCloudbaudData,
      },
      {
        app_slug: APP_SLUG,
        entity_type: 'contact',
        slug: 'contact-jishnu-nath',
        name: 'Jishnu Nath',
        status: 'ACTIVE',
        is_active: true,
        data: {
          full_name: 'Jishnu Nath',
          title: 'CTO',
          organization_slug: 'org-cloudbaud-llc',
          address: '14255 Lake Hills Boulevard, Bellevue, WA 98007',
          phone: '425.749.2101',
          email: 'jish.nath@cloudbaud.com',
          contract_role: 'Contractor’s Authorized Representative',
        },
      },
    ],
  });

  const existingSc = existingBySlug.get('org-seattle-colleges');
  if (existingSc) {
    const mergedScData = {
      ...SEATTLE_COLLEGES_TAX_DEFAULTS,
      ...(existingSc.data || {}),
    };
    mergedScData.tax_id_status = computeTaxIdStatus(mergedScData);
    await rest(`entities?id=eq.${encodeURIComponent(existingSc.id)}&app_slug=eq.${APP_SLUG}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: {
        data: mergedScData,
        updated_at: new Date().toISOString(),
      },
    });
  }

  const neededSlugs = [
    'cloudbaud',
    'org-cloudbaud-llc',
    'org-seattle-colleges',
    'contact-jishnu-nath',
    'contract-c6951-seattle-colleges',
    'partnership-seattle-colleges-seattle-technical',
  ];
  const rows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&slug=in.(${neededSlugs.map((s) => encodeURIComponent(s)).join(',')})&select=id,entity_type,slug`
  );
  const byKey = new Map(rows.map((r) => [`${r.entity_type}:${r.slug}`, r.id]));

  const relPayload = REL_SPECS.map(([ft, fs, tt, ts, relType, meta]) => {
    const fromId = byKey.get(`${ft}:${fs}`);
    const toId = byKey.get(`${tt}:${ts}`);
    if (!fromId || !toId) throw new Error(`Missing entity for rel ${ft}:${fs} -> ${tt}:${ts}`);
    return {
      app_slug: APP_SLUG,
      from_entity_id: fromId,
      to_entity_id: toId,
      relationship_type: relType,
      is_active: true,
      metadata: meta,
    };
  });

  await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: relPayload,
  });

  await rest('policies?on_conflict=app_slug,policy_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: {
      app_slug: APP_SLUG,
      policy_type: 'entity.organization_tax_id_schema',
      scope: 'finance_legal_crm',
      is_active: true,
      rule: {
        applies_to_entity_type: 'organization',
        fields: {
          legal_name: { type: 'string', required: true },
          entity_structure: {
            type: 'string',
            examples: [
              'LLC',
              'S-Corp',
              'C-Corp',
              'Sole Proprietorship',
              'Partnership',
              'Nonprofit',
              'Public Higher Education Institution',
              'Government Agency',
            ],
          },
          state_of_formation: { type: 'string', format: '2-letter US state code' },
          ubi: { type: 'string|null', format: '^[0-9]{9}$', label: 'WA State UBI', required_when_state: 'WA' },
          ein: {
            type: 'string|null',
            format: '^[0-9]{2}-[0-9]{7}$',
            label: 'Federal EIN',
            required_for_1099_and_federal_tax: true,
          },
          tax_id_status: { type: 'enum', values: ['COMPLETE', 'PARTIAL', 'MISSING'] },
          w9_on_file: { type: 'boolean' },
        },
        forbidden_fields: ['ssn', 'dob', 'personal_tin'],
        notes:
          'Business UBI/EIN identifiers are required on organization entities for contracts, 1099/W-9 compliance, and WA B&O / Federal tax prep. Personal SSNs and DOBs remain strictly prohibited.',
      },
    },
  });

  const opKey = crypto.createHash('md5').update('cloudbaud|spoke|020_cbdc_spoke_cloudbaud_llc_and_tax_ids|v1').digest('hex');
  const existingEv = await rest(`events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${opKey}&select=id&limit=1`);
  if (!existingEv?.length) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: byKey.get('organization:org-cloudbaud-llc'),
        entity_type: 'organization',
        entity_slug: 'org-cloudbaud-llc',
        event_type: 'organization.legal_entity_registered',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: opKey,
          legal_name: 'CloudBaud, LLC',
          wa_ubi: '604077179',
          ein_present: Boolean(mergedCloudbaudData.ein),
          tax_id_status: mergedCloudbaudData.tax_id_status,
          contract_reference: 'C6951',
        },
      },
    });
  }

  console.log('Applied 020 (CloudBaud, LLC & UBI/EIN tax IDs) to live CBDC-SPOKE.');
}

// Verification
const [orgRows, contactRows, polRows, evRows] = await Promise.all([
  rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.organization&is_active=eq.true&select=id,slug,name,status,data`
  ),
  rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.contact&slug=eq.contact-jishnu-nath&is_active=eq.true&select=id,slug,name,status,data`
  ),
  rest(
    `policies?app_slug=eq.${APP_SLUG}&policy_type=eq.entity.organization_tax_id_schema&select=policy_type,scope,is_active`
  ),
  rest(
    `events?app_slug=eq.${APP_SLUG}&entity_slug=eq.org-cloudbaud-llc&event_type=eq.organization.legal_entity_registered&select=event_type,actor,payload,created_at`
  ),
]);

const cloudbaudId = orgRows.find((r) => r.slug === 'org-cloudbaud-llc')?.id;
const relRows = cloudbaudId
  ? await rest(
      `relationships?app_slug=eq.${APP_SLUG}&is_active=eq.true&or=(from_entity_id.eq.${cloudbaudId},to_entity_id.eq.${cloudbaudId})&select=relationship_type,from_entity_id,to_entity_id,metadata`
    )
  : [];

const contractRows = await rest(
  `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.contract&slug=eq.contract-c6951-seattle-colleges&select=id`
);
const scOrgId = orgRows.find((r) => r.slug === 'org-seattle-colleges')?.id;
const purchaserRels =
  contractRows[0]?.id && scOrgId
    ? await rest(
        `relationships?app_slug=eq.${APP_SLUG}&is_active=eq.true&from_entity_id=eq.${contractRows[0].id}&to_entity_id=eq.${scOrgId}&relationship_type=eq.purchaser_party&select=relationship_type,metadata`
      )
    : [];

console.log('=== LIVE ORGANIZATIONS ===');
console.table(
  orgRows.map((r) => ({
    slug: r.slug,
    name: r.name,
    structure: r.data?.entity_structure || null,
    state: r.data?.state_of_formation || null,
    ubi: r.data?.ubi ?? null,
    ein: r.data?.ein ?? null,
    tax_id_status: r.data?.tax_id_status || null,
    w9_on_file: Boolean(r.data?.w9_on_file),
  }))
);
console.log('=== LIVE VERIFICATION SUMMARY ===', {
  organization_count: orgRows.length,
  jishnu_contact_present: contactRows.length === 1,
  cloudbaud_rel_count: relRows.length,
  purchaser_party_rel_present: purchaserRels.length === 1,
  policy_present: polRows.length === 1 && polRows[0].is_active,
  audit_event_count: evRows.length,
});
