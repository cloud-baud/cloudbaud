#!/usr/bin/env node
// Applies 019 (Seattle Colleges Partnership — Contract No. C6951) to live CBDC-SPOKE via PostgREST.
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

const ENTITIES = [
  {
    entity_type: 'organization', slug: 'org-seattle-colleges', name: 'Seattle Colleges', status: 'ACTIVE',
    data: {
      kind: 'partner_institution',
      institution: 'Seattle Colleges',
      division: 'Seattle Central College — Continuing Education',
      admin_address: '1500 Harvard Avenue, Seattle, WA 98122-3803',
      campus_address: '1701 Broadway, Seattle, WA 98122',
      business_portal_url: 'https://www.seattlecolleges.edu/business',
      account_tier: 'key_account',
      is_key_account: true,
      wioa_reporting_owner: 'Seattle Colleges',
    },
  },
  {
    entity_type: 'contact', slug: 'contact-rachael-stclair', name: 'Rachael St. Clair', status: 'ACTIVE',
    data: {
      full_name: 'Rachael St. Clair',
      title: 'Director, Continuing Education',
      organization_slug: 'org-seattle-colleges',
      campus: 'Seattle Central College',
      address: '1701 Broadway, Seattle, WA 98122',
      phone: '(206) 934-5449',
      email: 'Rachael.stclair@seattlecolleges.edu',
      contract_role: 'Project Manager & Billing Contact',
    },
  },
  {
    entity_type: 'contact', slug: 'contact-jasmine-jackson', name: 'Jasmine Jackson', status: 'ACTIVE',
    data: {
      full_name: 'Jasmine Jackson',
      title: 'Senior Buyer',
      organization_slug: 'org-seattle-colleges',
      address: '1500 Harvard Avenue, Seattle, WA 98122-3803',
      email: 'jasmine.jackson2@seattlecolleges.edu',
      contract_role: 'Contract Administrator & Authorized Signatory',
    },
  },
  {
    entity_type: 'partnership', slug: 'partnership-seattle-colleges-seattle-technical', name: 'Seattle Colleges · Seattle Technical (BYOC Cloud Academy)', status: 'ACTIVE',
    data: {
      program_name: 'Seattle Technical: Seattle’s Bring Your Own Context Cloud Academy',
      phase: 'Phase 1',
      platform_domain: 'seattle-technical.com',
      program_type: 'Noncredit Workforce Training',
      boot_camps: ['Full-Stack Development', 'AI + Data', 'Cloud Infrastructure', 'Cybersecurity'],
      industry_contexts: ['Finance', 'Information Technology', 'Healthcare', 'Hospitality', 'Legal'],
      contractor_legal_name: 'CloudBaud, LLC',
      contractor_address: '14255 Lake Hills Boulevard, Bellevue, WA 98007',
      contractor_phone: '425.749.2101',
      contractor_email: 'jish.nath@cloudbaud.com',
      contractor_wa_ubi: '604077179',
      sprint_cadence: '2-week sprints (Wednesday through Tuesday)',
      reporting_cadence: 'Monthly progress reports',
      instructor_teaching_agreement_sla_business_days: 10,
      target_launch_month: '2027-04',
      completion_deadline: '2027-06-30',
    },
  },
  {
    entity_type: 'contract', slug: 'contract-c6951-seattle-colleges', name: 'Client Services Contract No. C6951 — Seattle Colleges (Phase 1)', status: 'SIGNED',
    data: {
      contract_number: 'C6951',
      document_title: 'CloudBaud_Phase1_C6951',
      purchaser: 'Seattle Colleges',
      contractor: 'CloudBaud, LLC',
      signed_at: '2026-12-07T21:37:18Z',
      signed_local_date: '2026-12-07',
      adobe_sign_transaction_id: 'CBJCHBCAABAA1EKDtV15Lx5GzCV0h1A4OAiO49jJKfuv',
      signatories: {
        contractor: { name: 'Jishnu Nath', title: 'CTO', email: 'jish.nath@cloudbaud.com', signed_at: '2026-12-07T21:37:18Z' },
        purchaser: { name: 'Jasmine Jackson', title: 'Senior Buyer', email: 'jasmine.jackson2@seattlecolleges.edu', signed_date: '2026-12-07' },
      },
      total_nte_usd: 158230.00,
      development_fee_nte_usd: 78230.00,
      revenue_share_nte_usd: 80000.00,
      revenue_share_contractor_pct: 80,
      revenue_share_purchaser_pct: 20,
      payment_terms: 'Net 30 calendar days; monthly invoice (2 copies) to Project Manager; 12-month claim cutoff',
      period_of_performance: { commences: 'Notice to Proceed (NTP)', target_launch: '2027-04', completion_no_later_than: '2027-06-30' },
      ip_and_royalties: {
        cloudbaud_retained: ['seattle-technical.com platform', 'operations platform', 'pre-existing materials', 'customization layer', 'LMS access at no additional fee'],
        purchaser_license: 'Perpetual internal Continuing Education use of Phase 1 curriculum/labs/marketing; no external redistribution',
        outside_sales_royalty_to_purchaser_pct: 20,
        outside_sales_royalty_years: 3,
        outside_sales_reporting: 'Finance view in CloudBaud portal + quarterly summary',
        continued_use_without_contractor_royalty_to_cbdc_pct: 20,
        continued_use_royalty_years: 3,
      },
      student_data_compliance: 'FERPA; all student data owned by Seattle Colleges; WIOA reporting handled by Purchaser',
    },
  },
  {
    entity_type: 'deal', slug: 'deal-seattle-colleges-c6951-phase1', name: 'Seattle Colleges — Seattle Technical Phase 1 (C6951)', status: 'CLOSED_WON',
    data: {
      account_slug: 'org-seattle-colleges',
      contract_number: 'C6951',
      stage: 'closed-won',
      value_usd: 158230.00,
      dev_fee_usd: 78230.00,
      rev_share_cap_usd: 80000.00,
      close_date: '2026-12-07',
      owner_email: 'jish.nath@cloudbaud.com',
      nav_path: '/sales-marketing/sales/pipeline/closed-won',
    },
  },
  { entity_type: 'milestone', slug: 'milestone-c6951-m1', name: 'C6951 M1 · Planning, Architecture, Env Setup & College Executive Dashboard', status: 'AWAITING_NTP', data: { contract_number: 'C6951', sequence: 1, gate: 'Notice to Proceed (NTP)', deliverables: ['Program planning & architecture', 'Cloud environment setup', 'College Executive Dashboard'] } },
  { entity_type: 'milestone', slug: 'milestone-c6951-m2', name: 'C6951 M2 · Platform Engineering Boot Camp & Finance, Marketing & IT Labs', status: 'AWAITING_NTP', data: { contract_number: 'C6951', sequence: 2, deliverables: ['Platform Engineering / Cloud Infrastructure boot camp', 'Finance industry lab', 'Marketing industry lab', 'IT industry lab'] } },
  { entity_type: 'milestone', slug: 'milestone-c6951-m3', name: 'C6951 M3 · Data Track (AI + Data)', status: 'AWAITING_NTP', data: { contract_number: 'C6951', sequence: 3, deliverables: ['AI + Data boot camp curriculum & labs'] } },
  { entity_type: 'milestone', slug: 'milestone-c6951-m4', name: 'C6951 M4 · Full-Stack Track', status: 'AWAITING_NTP', data: { contract_number: 'C6951', sequence: 4, deliverables: ['Full-Stack Development boot camp curriculum & labs'] } },
  { entity_type: 'milestone', slug: 'milestone-c6951-m5', name: 'C6951 M5 · Security Track (Cybersecurity)', status: 'AWAITING_NTP', data: { contract_number: 'C6951', sequence: 5, deliverables: ['Cybersecurity boot camp curriculum & labs'] } },
  {
    entity_type: 'billing_schedule', slug: 'billing-c6951-dev-fee', name: 'C6951 · Development Fee Schedule ($78,230)', status: 'AWAITING_NTP',
    data: {
      contract_number: 'C6951',
      stream: 'development_fee',
      total_cap_usd: 78230.00,
      max_installments: 4,
      installment_amount_usd: 19557.50,
      window: 'Notice to Proceed through March 2027',
      billing_trigger: 'Purchaser acceptance of monthly sprint demonstrations, progress report, and milestones; no pre-NTP billing',
    },
  },
  {
    entity_type: 'billing_schedule', slug: 'billing-c6951-rev-share', name: 'C6951 · Tuition Revenue Share (80/20, NTE $80,000)', status: 'PENDING_LAUNCH',
    data: {
      contract_number: 'C6951',
      stream: 'tuition_revenue_share',
      total_cap_usd: 80000.00,
      contractor_share_pct: 80,
      purchaser_share_pct: 20,
      basis: 'Net tuition collected per class after Purchaser instructor costs and refunds',
      target_launch: '2027-04',
      completion_deadline: '2027-06-30',
      covers: ['Contractor instruction', 'Career support', 'Post-certification support'],
    },
  },
];

const REL_SPECS = [
  ['app',          'cloudbaud',                                      'partnership',      'partnership-seattle-colleges-seattle-technical', 'has_partnership',      { contract_number: 'C6951' }],
  ['partnership',  'partnership-seattle-colleges-seattle-technical', 'organization',     'org-seattle-colleges',                           'with_partner',         { role: 'Purchaser' }],
  ['partnership',  'partnership-seattle-colleges-seattle-technical', 'contract',         'contract-c6951-seattle-colleges',                'governed_by',          { contract_number: 'C6951' }],
  ['partnership',  'partnership-seattle-colleges-seattle-technical', 'deal',             'deal-seattle-colleges-c6951-phase1',             'originated_from_deal', { value_usd: 158230 }],
  ['deal',         'deal-seattle-colleges-c6951-phase1',             'organization',     'org-seattle-colleges',                           'for_account',          { stage: 'closed-won' }],
  ['organization', 'org-seattle-colleges',                           'contact',          'contact-rachael-stclair',                      'has_contact',          { role: 'Project Manager & Billing Contact' }],
  ['organization', 'org-seattle-colleges',                           'contact',          'contact-jasmine-jackson',                      'has_contact',          { role: 'Contract Administrator & Authorized Signatory' }],
  ['contract',     'contract-c6951-seattle-colleges',                'milestone',        'milestone-c6951-m1',                             'has_milestone',        { sequence: 1 }],
  ['contract',     'contract-c6951-seattle-colleges',                'milestone',        'milestone-c6951-m2',                             'has_milestone',        { sequence: 2 }],
  ['contract',     'contract-c6951-seattle-colleges',                'milestone',        'milestone-c6951-m3',                             'has_milestone',        { sequence: 3 }],
  ['contract',     'contract-c6951-seattle-colleges',                'milestone',        'milestone-c6951-m4',                             'has_milestone',        { sequence: 4 }],
  ['contract',     'contract-c6951-seattle-colleges',                'milestone',        'milestone-c6951-m5',                             'has_milestone',        { sequence: 5 }],
  ['contract',     'contract-c6951-seattle-colleges',                'billing_schedule', 'billing-c6951-dev-fee',                          'has_billing_schedule', { stream: 'development_fee' }],
  ['contract',     'contract-c6951-seattle-colleges',                'billing_schedule', 'billing-c6951-rev-share',                        'has_billing_schedule', { stream: 'tuition_revenue_share' }],
];

if (!VERIFY_ONLY) {
  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: ENTITIES.map((e) => ({ app_slug: APP_SLUG, is_active: true, ...e })),
  });

  const slugs = ['cloudbaud', ...ENTITIES.map((e) => e.slug)];
  const rows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&slug=in.(${slugs.map((s) => encodeURIComponent(s)).join(',')})&select=id,entity_type,slug`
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
      policy_type: 'contract.c6951_seattle_colleges_governance',
      scope: 'legal_finance_compliance',
      is_active: true,
      rule: {
        contract_number: 'C6951',
        ntp_required_before_billable_work: true,
        monthly_invoicing_max_once_per_month: true,
        payment_terms_days: 30,
        claim_cutoff_months: 12,
        ferpa_student_data_owned_by: 'Seattle Colleges',
        external_portfolio_hosting_requires_purchaser_and_student_consent: true,
        outside_sales_royalty: { rate_pct: 20, term_years: 3, portal_finance_view_required: true, quarterly_summary_required: true },
        continued_use_without_contractor_royalty: { rate_pct: 20, term_years: 3, after_instructor_costs: true },
      },
    },
  });

  const opKey = crypto.createHash('md5').update('cloudbaud|spoke|019_cbdc_spoke_seattle_colleges_c6951|v1').digest('hex');
  const existingEv = await rest(`events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${opKey}&select=id&limit=1`);
  if (!existingEv?.length) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: byKey.get('contract:contract-c6951-seattle-colleges'),
        entity_type: 'contract',
        entity_slug: 'contract-c6951-seattle-colleges',
        event_type: 'partnership.contract_executed',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: opKey,
          contract_number: 'C6951',
          partner: 'Seattle Colleges',
          program: 'Seattle Technical (Phase 1)',
          total_nte_usd: 158230.00,
          signed_at: '2026-12-07T21:37:18Z',
          adobe_sign_transaction_id: 'CBJCHBCAABAA1EKDtV15Lx5GzCV0h1A4OAiO49jJKfuv',
        },
      },
    });
  }
  console.log('Seeded Seattle Colleges C6951 partnership into live CBDC-SPOKE.');
}

// Verification
const slugs = ENTITIES.map((e) => e.slug);
const [entRows, polRows, evRows] = await Promise.all([
  rest(`entities?app_slug=eq.${APP_SLUG}&slug=in.(${slugs.map((s) => encodeURIComponent(s)).join(',')})&is_active=eq.true&select=id,entity_type,slug,name,status`),
  rest(`policies?app_slug=eq.${APP_SLUG}&policy_type=eq.contract.c6951_seattle_colleges_governance&select=policy_type,scope,is_active`),
  rest(`events?app_slug=eq.${APP_SLUG}&entity_slug=eq.contract-c6951-seattle-colleges&event_type=eq.partnership.contract_executed&select=event_type,actor,payload,created_at`),
]);
const entIds = entRows.map((r) => r.id);
const relRows = await rest(
  `relationships?app_slug=eq.${APP_SLUG}&is_active=eq.true&to_entity_id=in.(${entIds.join(',')})&select=relationship_type,from_entity_id,to_entity_id,metadata`
);

console.log('=== LIVE ENTITIES ===');
console.table(entRows.map((r) => ({ entity_type: r.entity_type, slug: r.slug, status: r.status, name: r.name })));
console.log('=== LIVE VERIFICATION SUMMARY ===', {
  entities_count: entRows.length,
  relationships_count: relRows.length,
  policy_present: polRows.length === 1 && polRows[0].is_active,
  audit_event_count: evRows.length,
  total_nte_usd: evRows[0]?.payload?.total_nte_usd,
});
