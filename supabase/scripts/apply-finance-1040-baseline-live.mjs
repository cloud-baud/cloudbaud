#!/usr/bin/env node
// Seeds the lean Form 1040 baseline (policies, person, tax_subject, us_2017..2026 tax_pack,
// return-2017..2026 tax_return, has_access + files_jointly relationships, audit event)
// into live CBDC-SPOKE `finance.*` primitives. Pass --verify for read-only verification.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const CLOUDBAUD_WS_ID = '3b632c8c-849a-463f-88f6-1e9cceb050c9';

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

async function finRest(relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
    'Accept-Profile': 'finance',
  };
  if (body !== undefined || method === 'PATCH' || method === 'POST') {
    headers['Content-Profile'] = 'finance';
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

const US_FORM_KEYS = [
  '1040',
  'Schedule 1',
  'Schedule 2',
  'Schedule 3',
  'Schedule A',
  'Schedule B',
  'Schedule C',
  'Schedule D',
  'Schedule E',
  'Schedule SE',
  'Form 8829',
  'Form 8949',
  'Form 8582',
  'Form 4562',
  'Form 8995',
  'Form 8959',
  'Form 8960',
  'Form 8889',
  'Form 8812',
  'Form 1116',
  'Form 8833',
  'Form 8938',
  'FinCEN 114',
  'Form 1040-ES',
  'W-2',
  '1099-INT',
  '1099-DIV',
  '1099-B',
  '1099-NEC',
  '1099-MISC',
  '1099-R',
  '1098',
  '5498',
  'K-1',
];

const US_TAX_YEARS = [
  {
    year: 2017,
    status: 'REFERENCE',
    workflow_stage: 'irs_accepted',
    irs_rules: {
      mfj_standard_deduction: 12700,
      salt_cap: null,
      qbi_active: false,
      nonemployee_comp_form: '1099-MISC Box 7',
      capital_gains_1040_line: '13',
      verify_irs_pub: false,
      cad_usd_fx_rate: null,
    },
  },
  {
    year: 2018,
    status: 'IN_PROGRESS',
    workflow_stage: 'gather_documents',
    irs_rules: {
      mfj_standard_deduction: 24000,
      salt_cap: 10000,
      qbi_active: true,
      nonemployee_comp_form: '1099-MISC Box 7',
      capital_gains_1040_line: '13 (Sch 1)',
      verify_irs_pub: false,
      cad_usd_fx_rate: null,
    },
  },
  {
    year: 2019,
    status: 'ACTIVE_FOCUS',
    workflow_stage: 'gather_documents',
    irs_rules: {
      mfj_standard_deduction: 24400,
      salt_cap: 10000,
      qbi_active: true,
      nonemployee_comp_form: '1099-MISC Box 7',
      capital_gains_1040_line: '6',
      verify_irs_pub: false,
      cad_usd_fx_rate: null,
    },
  },
  {
    year: 2020,
    status: 'IN_PROGRESS',
    workflow_stage: 'gather_documents',
    irs_rules: {
      mfj_standard_deduction: 24800,
      salt_cap: 10000,
      qbi_active: true,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      verify_irs_pub: false,
      cad_usd_fx_rate: null,
    },
  },
  {
    year: 2021,
    status: 'IN_PROGRESS',
    workflow_stage: 'gather_documents',
    irs_rules: {
      mfj_standard_deduction: 25100,
      salt_cap: 10000,
      qbi_active: true,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      verify_irs_pub: false,
      cad_usd_fx_rate: null,
    },
  },
  {
    year: 2022,
    status: 'IN_PROGRESS',
    workflow_stage: 'cpa_review',
    irs_rules: {
      mfj_standard_deduction: 25900,
      salt_cap: 10000,
      qbi_active: true,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      verify_irs_pub: false,
      cad_usd_fx_rate: 0.798008,
    },
  },
  {
    year: 2023,
    status: 'IN_PROGRESS',
    workflow_stage: 'gather_documents',
    irs_rules: {
      mfj_standard_deduction: 27700,
      salt_cap: 10000,
      qbi_active: true,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      verify_irs_pub: false,
      cad_usd_fx_rate: 0.769107,
    },
  },
  {
    year: 2024,
    status: 'IN_PROGRESS',
    workflow_stage: 'gather_documents',
    irs_rules: {
      mfj_standard_deduction: 29200,
      salt_cap: 10000,
      qbi_active: true,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      verify_irs_pub: false,
      cad_usd_fx_rate: 0.741166,
    },
  },
  {
    year: 2025,
    status: 'IN_PROGRESS',
    workflow_stage: 'gather_documents',
    irs_rules: {
      mfj_standard_deduction: 30000,
      salt_cap: 40000,
      qbi_active: true,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      verify_irs_pub: true,
      cad_usd_fx_rate: null,
    },
  },
  {
    year: 2026,
    status: 'IN_PROGRESS',
    workflow_stage: 'planning',
    irs_rules: {
      mfj_standard_deduction: null,
      salt_cap: 40000,
      qbi_active: true,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      verify_irs_pub: true,
      cad_usd_fx_rate: null,
    },
  },
];

const POLICIES = [
  {
    app_slug: APP_SLUG,
    workspace_id: CLOUDBAUD_WS_ID,
    policy_type: 'finance.ontology',
    scope: 'own_workspace',
    rule: {
      entity_types: {
        person: {
          key_fields: ['hub_account_slug', 'email', 'role_in_household'],
          forbidden_fields: ['ssn', 'tin', 'dob', 'routing_number', 'account_number'],
        },
        tax_subject: {
          key_fields: ['kind', 'schedules', 'country', 'currency', 'depreciation_years'],
        },
        tax_return: {
          key_fields: ['tax_year', 'filing_status', 'jurisdiction', 'filing_type', 'workflow_stage', 'irs_rules'],
        },
        tax_line: {
          key_fields: ['tax_year', 'form_code', 'line_no', 'lacerte_screen', 'label', 'amount_draft', 'amount_cpa'],
        },
        tax_document: {
          key_fields: ['tax_year', 'doc_type', 'doc_kind', 'payer', 'bucket', 'storage_path', 'file_name'],
        },
        tax_carryforward: {
          key_fields: ['kind', 'from_year', 'to_year', 'amount'],
        },
        tax_checklist_state: {
          key_fields: ['scope', 'tax_year', 'perm_state', 'annual_state', 'cpa_state'],
        },
        tax_review_thread: {
          key_fields: ['thread_key', 'targetType', 'targetId', 'year', 'status', 'comments'],
        },
        tax_year_lifecycle: {
          key_fields: ['year', 'active_stage', 'checklist', 'is_locked'],
        },
        tax_assumptions: {
          key_fields: ['matrix'],
        },
      },
      relationship_types: {
        has_access: { from: 'person', to: 'tax_return', metadata: ['role', 'can_edit', 'can_comment', 'editable_fields', 'can_grant'] },
        files_jointly: { from: 'person', to: 'tax_return', metadata: ['filer_role'] },
        return_has_document: { from: 'tax_return', to: 'tax_document' },
        line_supported_by: { from: 'tax_line', to: 'tax_document' },
        carries_to: { from: 'tax_carryforward', to: 'tax_return' },
      },
    },
  },
  {
    app_slug: APP_SLUG,
    workspace_id: CLOUDBAUD_WS_ID,
    policy_type: 'finance.access_matrix',
    scope: 'own_workspace',
    rule: {
      resolution: 'hub_jwt.email -> finance.person.data.email -> has_access(active) -> tax_return',
      roles: {
        owner: { read: true, write: true, comment: true, grant: true },
        spouse_cofiler: { read: true, write: true, comment: true, grant: false },
        cpa_external: { read: true, write: false, comment: true, editable_fields: ['amount_cpa'], grant: false },
      },
      deny: ['admin@synolic.tech'],
      enforced_by: 'netlify/functions/finance.js',
    },
  },
];

const PEOPLE = [
  {
    slug: 'jishnu-nath',
    name: 'Jishnu Nath',
    data: {
      hub_account_slug: 'jishnu-nath',
      email: 'jish.nath@cloudbaud.com',
      role_in_household: 'primary_taxpayer',
    },
  },
  {
    slug: 'deepika-nath',
    name: 'Deepika Nath',
    data: {
      hub_account_slug: 'deepika-nath',
      email: 'deepika_nath@ymail.com',
      role_in_household: 'spouse_cofiler',
      email_confirmed_by_owner: true,
    },
  },
  {
    slug: 'suhavi-nath',
    name: 'Suhavi Nath',
    data: {
      role_in_household: 'dependent',
      login: false,
    },
  },
  {
    slug: 'david-rumsey',
    name: 'David Rumsey CPA',
    data: {
      hub_account_slug: 'david-rumsey',
      email: 'taxprep@davidrumseycpa.com',
      alt_emails: ['davidr8415@gmail.com'],
      role_in_household: 'cpa_external',
      software: 'Intuit Lacerte',
    },
  },
];

const TAX_SUBJECTS = [
  {
    slug: 'biz-cloudbaud-llc',
    name: 'CloudBaud LLC',
    data: {
      kind: 'business',
      schedule: 'SCHC',
      schedules: ['SCHC'],
      currency: 'USD',
      country: 'US',
      active_participation: true,
    },
  },
  {
    slug: 'biz-comfort-foods',
    name: 'Comfort Foods (dba Robertos Pizza)',
    data: {
      kind: 'business',
      schedule: 'SCHC',
      schedules: ['SCHC'],
      currency: 'USD',
      country: 'US',
      active_participation: true,
    },
  },
  {
    slug: 'prop-olympic-court',
    name: 'Olympic Court (Canada)',
    data: {
      kind: 'rental_property',
      schedule: 'SCHE',
      schedules: ['SCHE', '8582', '1116', '8833'],
      country: 'CA',
      currency: 'CAD',
      depreciation_years: 27.5,
      requires_fbar_check: true,
      treaty_form: '8833',
    },
  },
  {
    slug: 'prop-cherry-crest',
    name: 'Cherry Crest (12517 NE 23rd Pl, Bellevue)',
    data: {
      kind: 'rental_property',
      schedule: 'SCHE',
      schedules: ['SCHE', '8582', '4562'],
      country: 'US',
      currency: 'USD',
      depreciation_years: 27.5,
    },
  },
  {
    slug: 'prop-woodridge',
    name: 'Woodridge Rental',
    data: {
      kind: 'rental_property',
      schedule: 'SCHE',
      schedules: ['SCHE', '8582', '4562'],
      country: 'US',
      currency: 'USD',
      depreciation_years: 27.5,
    },
  },
  {
    slug: 'prop-primary-residence',
    name: 'Primary Residence (2455 130th Ave SE)',
    data: {
      kind: 'primary_residence',
      schedules: ['SCHA', '8829'],
      country: 'US',
      currency: 'USD',
    },
  },
];

async function upsertEntity({ appSlug, workspaceId, entityType, slug, name, status = 'ACTIVE', data }) {
  const wsFilter = workspaceId ? `workspace_id=eq.${encodeURIComponent(workspaceId)}` : 'workspace_id=is.null';
  const existing = await finRest(
    `entities?app_slug=eq.${encodeURIComponent(appSlug)}&${wsFilter}&entity_type=eq.${encodeURIComponent(entityType)}&slug=eq.${encodeURIComponent(slug)}&select=id,slug,name,status&limit=1`
  );
  const nowIso = new Date().toISOString();
  if (existing?.[0]?.id) {
    const updated = await finRest(`entities?id=eq.${encodeURIComponent(existing[0].id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: { name, status, is_active: true, data, updated_at: nowIso },
    });
    return updated?.[0] || existing[0];
  }
  const inserted = await finRest('entities', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      app_slug: appSlug,
      workspace_id: workspaceId,
      entity_type: entityType,
      slug,
      name,
      status,
      is_active: true,
      version: '1.0',
      data,
    },
  });
  return inserted?.[0];
}

async function upsertPolicy(pol) {
  const wsFilter = pol.workspace_id
    ? `workspace_id=eq.${encodeURIComponent(pol.workspace_id)}`
    : 'workspace_id=is.null';
  const existing = await finRest(
    `policies?app_slug=eq.${encodeURIComponent(pol.app_slug)}&${wsFilter}&policy_type=eq.${encodeURIComponent(pol.policy_type)}&select=id&limit=1`
  );
  const nowIso = new Date().toISOString();
  if (existing?.[0]?.id) {
    await finRest(`policies?id=eq.${encodeURIComponent(existing[0].id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { scope: pol.scope, rule: pol.rule, is_active: true, updated_at: nowIso },
    });
    return existing[0].id;
  }
  const inserted = await finRest('policies', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      app_slug: pol.app_slug,
      workspace_id: pol.workspace_id,
      policy_type: pol.policy_type,
      scope: pol.scope,
      rule: pol.rule,
      is_active: true,
    },
  });
  return inserted?.[0]?.id;
}

async function upsertRelationship({ fromId, toId, relType, metadata }) {
  const existing = await finRest(
    `relationships?app_slug=eq.${APP_SLUG}&workspace_id=eq.${CLOUDBAUD_WS_ID}&from_entity_id=eq.${encodeURIComponent(fromId)}&to_entity_id=eq.${encodeURIComponent(toId)}&relationship_type=eq.${encodeURIComponent(relType)}&select=id&limit=1`
  );
  if (existing?.[0]?.id) {
    await finRest(`relationships?id=eq.${encodeURIComponent(existing[0].id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { metadata, is_active: true },
    });
    return existing[0].id;
  }
  const inserted = await finRest('relationships', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      app_slug: APP_SLUG,
      workspace_id: CLOUDBAUD_WS_ID,
      from_entity_id: fromId,
      to_entity_id: toId,
      relationship_type: relType,
      metadata,
      is_active: true,
    },
  });
  return inserted?.[0]?.id;
}

if (!VERIFY_ONLY) {
  // 1. Policies
  for (const pol of POLICIES) {
    await upsertPolicy(pol);
  }

  // 2. Person records
  const personIds = {};
  for (const p of PEOPLE) {
    const row = await upsertEntity({
      appSlug: APP_SLUG,
      workspaceId: CLOUDBAUD_WS_ID,
      entityType: 'person',
      slug: p.slug,
      name: p.name,
      data: p.data,
    });
    personIds[p.slug] = row.id;
  }

  // 3. Tax subjects
  for (const subj of TAX_SUBJECTS) {
    await upsertEntity({
      appSlug: APP_SLUG,
      workspaceId: CLOUDBAUD_WS_ID,
      entityType: 'tax_subject',
      slug: subj.slug,
      name: subj.name,
      data: subj.data,
    });
  }

  // 4. Tax returns (return-2017..return-2026) carrying form_keys + irs_rules, plus relationships
  const returnIds = {};
  for (const y of US_TAX_YEARS) {
    const slug = `return-${y.year}`;
    const row = await upsertEntity({
      appSlug: APP_SLUG,
      workspaceId: CLOUDBAUD_WS_ID,
      entityType: 'tax_return',
      slug,
      name: `${y.year} Federal Return (MFJ)`,
      status: y.status,
      data: {
        tax_year: y.year,
        jurisdiction: 'US-FED',
        state: 'WA',
        filing_status: 'MFJ',
        filing_type: y.year === 2019 ? 'late_or_amended_tbd' : 'original',
        digital_assets_answered: null,
        preparer_slug: 'david-rumsey',
        preparer_software: 'Intuit Lacerte',
        workflow_stage: y.workflow_stage,
        form_8879_signed: false,
        irs_mef_accepted_at: null,
        form_keys: US_FORM_KEYS,
        irs_rules: y.irs_rules,
      },
    });
    returnIds[y.year] = row.id;

    // 6. has_access (3) + files_jointly (2) per return
    await upsertRelationship({
      fromId: personIds['jishnu-nath'],
      toId: row.id,
      relType: 'has_access',
      metadata: { role: 'owner', can_edit: true, can_comment: true, can_grant: true },
    });
    await upsertRelationship({
      fromId: personIds['deepika-nath'],
      toId: row.id,
      relType: 'has_access',
      metadata: { role: 'spouse_cofiler', can_edit: true, can_comment: true, can_grant: false },
    });
    await upsertRelationship({
      fromId: personIds['david-rumsey'],
      toId: row.id,
      relType: 'has_access',
      metadata: {
        role: 'cpa_external',
        can_edit: false,
        can_comment: true,
        editable_fields: ['amount_cpa'],
        can_grant: false,
      },
    });
    await upsertRelationship({
      fromId: personIds['jishnu-nath'],
      toId: row.id,
      relType: 'files_jointly',
      metadata: { filer_role: 'primary' },
    });
    await upsertRelationship({
      fromId: personIds['deepika-nath'],
      toId: row.id,
      relType: 'files_jointly',
      metadata: { filer_role: 'spouse' },
    });
  }

  // 7. Audit event
  const opKey = crypto.createHash('sha256').update('cloudbaud|finance|006_finance_1040_baseline|v1').digest('hex');
  const existingEv = await finRest(
    `events?app_slug=eq.${APP_SLUG}&operation_key=eq.${opKey}&select=id&limit=1`
  );
  if (!existingEv?.length) {
    await finRest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        workspace_id: CLOUDBAUD_WS_ID,
        entity_type: 'tax_return',
        entity_slug: 'return-2017..2026',
        event_type: 'finance.1040_baseline_seeded',
        actor: 'jish.nath@cloudbaud.com',
        operation_key: opKey,
        attempt_key: crypto.createHash('sha256').update(`${opKey}|attempt1`).digest('hex'),
        event_key: crypto.createHash('sha256').update(`${opKey}|event1`).digest('hex'),
        payload: {
          people_count: PEOPLE.length,
          tax_subject_count: TAX_SUBJECTS.length,
          tax_return_count: US_TAX_YEARS.length,
          relationship_count: US_TAX_YEARS.length * 5,
        },
      },
    });
  }

  console.log('Seeded Form 1040 baseline into live CBDC-SPOKE finance.* schema.');
}

// Verification
const [peopleRows, subjectRows, returnRows, packRows, relRows, polRows, evRows] = await Promise.all([
  finRest(`entities?app_slug=eq.${APP_SLUG}&workspace_id=eq.${CLOUDBAUD_WS_ID}&entity_type=eq.person&is_active=eq.true&select=slug,name,data`),
  finRest(`entities?app_slug=eq.${APP_SLUG}&workspace_id=eq.${CLOUDBAUD_WS_ID}&entity_type=eq.tax_subject&is_active=eq.true&select=slug,name,data`),
  finRest(`entities?app_slug=eq.${APP_SLUG}&workspace_id=eq.${CLOUDBAUD_WS_ID}&entity_type=eq.tax_return&is_active=eq.true&select=slug,name,status,data`),
  finRest(`entities?app_slug=eq.default&workspace_id=is.null&entity_type=eq.tax_pack&slug=like.us_*&is_active=eq.true&select=slug,name,data`),
  finRest(`relationships?app_slug=eq.${APP_SLUG}&workspace_id=eq.${CLOUDBAUD_WS_ID}&is_active=eq.true&relationship_type=in.(has_access,files_jointly)&select=relationship_type`),
  finRest(`policies?app_slug=eq.${APP_SLUG}&workspace_id=eq.${CLOUDBAUD_WS_ID}&is_active=eq.true&select=policy_type`),
  finRest(`events?app_slug=eq.${APP_SLUG}&event_type=eq.finance.1040_baseline_seeded&select=event_type,actor,created_at`),
]);

const relCounts = {};
for (const r of relRows || []) {
  relCounts[r.relationship_type] = (relCounts[r.relationship_type] || 0) + 1;
}

const returnsWithRulesAndFormsCount = (returnRows || []).filter(
  (r) => Array.isArray(r.data?.form_keys) && r.data.form_keys.length > 0 && r.data?.irs_rules
).length;

console.log('=== FINANCE 1040 BASELINE VERIFICATION ===', {
  person_count: peopleRows?.length || 0,
  tax_subject_count: subjectRows?.length || 0,
  tax_return_count: returnRows?.length || 0,
  returns_with_rules_and_forms_count: returnsWithRulesAndFormsCount,
  us_tax_pack_count: packRows?.length || 0,
  relationships: relCounts,
  relationship_total: relRows?.length || 0,
  cloudbaud_policies: (polRows || []).map((p) => p.policy_type),
  audit_event_count: evRows?.length || 0,
});
