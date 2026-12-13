#!/usr/bin/env node
// Applies 032 (Backlog -> Weekly Status Reports L3/L4 nav + Sprint 0 Week 1 WSR seed)
// to live CBDC-SPOKE via PostgREST.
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
  if (!res.ok) throw new Error(`${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const ROLES = ['app_admin', 'sys_admin', 'client_admin', 'architect'];

const NAV_SPECS = [
  ['l3_backlog_wsr', 'Weekly Status Reports', 'wsr', 3, 25, 'app_backlog', '/engineering/backlog/wsr', 'left_nav_item'],
  ['l4_backlog_wsr_all', 'All WSRs', 'all', 4, 10, 'l3_backlog_wsr', '/engineering/backlog/wsr', 'filter_nav_item'],
];

const SEED_WSR_SLUG = 'wsr-sc-cont-education-sprint-0-week-1';

const SEED_WSR_DATA = {
  kind: 'weekly_status_report',
  workspace_slug: 'sc-cont-education',
  contract_number: 'C6951',
  sprint_label: 'Sprint 0',
  week_label: 'Week 1',
  period_start: '2026-12-07',
  period_end: '2026-12-15',
  period_note: 'Extended kickoff week',
  reporting_period: 'Sprint 0 – Week 1 | Mon, Dec 7 – Tue, Dec 15, 2026 (Extended kickoff week)',
  reporting_date: '2026-12-16',
  project_sponsor: 'Rachael St. Clair',
  sponsor_title: 'Director, Continuing Education — Seattle Colleges',
  prepared_by: 'Jishnu Nath | (425) 749-2101 | jish.nath@cloudbaud.com',
  program_site_url: 'https://seattle-technical.com',
  status: 'Draft',
  report_summary: [
    'Client Services Contract No. C6951 (Seattle Technical Phase 1 — Bring Your Own Context Cloud Academy) was executed on Dec 7, 2026 between Seattle Colleges and CloudBaud, LLC. This report provides weekly status reporting (WSR) across program setup, ETPL/WIOA alignment, curriculum engineering, and Milestone M1 readiness. All shared portals and program artifacts are linked from https://seattle-technical.com and the SC Cont Education collaboration workspace.',
    'Reporting Cadence Note: Weekly status reports are aligned to our Wednesday–Tuesday sprint cadence and issued on Wednesdays following period close. This initial Sprint 0 – Week 1 report covers the extended kickoff period (Mon, Dec 7 – Tue, Dec 15, 2026). Starting with Sprint 0 – Week 2 (Wed, Dec 16 – Tue, Dec 22, 2026), reports will follow the standard Wed–Tue sprint week.',
    'During Sprint 0 – Week 1, the team completed contract execution, stood up the dedicated SC Cont Education collaboration workspace and portal links, drafted ETPL eligibility profiles for all four boot camps, and structured Milestone M1 deliverables ahead of Notice to Proceed (NTP).',
  ].join('\n\n'),
  work_accomplished: [
    {
      title: 'Contract C6951 executed (Dec 7, 2026)',
      detail: 'Signed by Jasmine Jackson (Senior Buyer, Seattle Colleges) and Jishnu Nath (CTO, CloudBaud, LLC) via Adobe Acrobat Sign.',
    },
    {
      title: 'SC Cont Education workspace & orchestration portals configured',
      detail: 'Provisioned isolated workspace navigation, Executive & Operations views, and direct L2 links to seattle-technical.com, usjobs.site, and Seattle Central Continuing Ed.',
    },
    {
      title: 'ETPL eligibility criteria & 4 bootcamp track profiles drafted',
      detail: 'Prepared SOC/CIP alignment, all-in $8,995 pricing breakdowns, credential vouchers, and Career Bridge descriptions for Platforms Engineering, AI + Data, Full-Stack, and Cybersecurity.',
    },
    {
      title: 'Sprint 0 backlog & Wed–Tue sprint cadence established',
      detail: 'Structured Milestone M1–M5 work items, compliance checklist, and Weekly Status Report cadence aligned with Wednesday demos and reviews.',
    },
  ],
  next_week_targets: [
    {
      title: 'Notice to Proceed (NTP) alignment with Seattle Colleges',
      detail: 'Confirm NTP issuance criteria and formal kickoff gate before commencing billable Milestone M1 work.',
    },
    {
      title: 'ETPL & WIOA filing review with Rachael St. Clair',
      detail: 'Validate Career Bridge program descriptions, CompTIA Academic Partner (CAPP) voucher handling, and day-one student data intake requirements.',
    },
    {
      title: 'Milestone M1 architecture & cloud lab provisioning plan',
      detail: 'Finalize cloud sandbox topology, SeaTec LMS integration checklist, and College Executive Dashboard wireframes.',
    },
    {
      title: 'Instructor onboarding & Q1/Q2 2027 schedule prep',
      detail: 'Align 10-business-day Instructor Teaching Agreement SLA workflow and evening/hybrid classroom logistics (1716 Harvard Ave + Online).',
    },
  ],
  risks_bottlenecks: [
    {
      title: 'Notice to Proceed (NTP) gate prior to billable milestone work',
      detail: 'Contract C6951 restricts pre-NTP billing; Sprint 0 focuses strictly on planning, ETPL readiness, and environment prep until NTP is issued.',
    },
    {
      title: 'Late-December holiday schedule compression',
      detail: 'Coordinate stakeholder review windows early during Sprint 0 – Week 2 (Dec 16–22) ahead of campus winter break.',
    },
    {
      title: 'WIOA day-one student data portal readiness',
      detail: 'Noncredit registrations require manual Continuing Education upload (including SSNs and demographics) prior to the April 5, 2027 cohort start.',
    },
  ],
  conclusions_recommendations:
    'Sprint 0 – Week 1 established the contractual, workspace, and ETPL baseline for Seattle Technical Phase 1 on schedule. Recommend holding a brief Tuesday, Dec 15 checkpoint to confirm ETPL track priorities and lock Sprint 0 – Week 2 (Wed, Dec 16 – Tue, Dec 22) action items ahead of the holiday window.',
};

if (!VERIFY_ONLY) {
  const backlogRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.app_backlog&is_active=eq.true&select=id,slug`
  );
  const appBacklogId = backlogRows?.[0]?.id;
  if (!appBacklogId) throw new Error('Missing app_backlog nav_item in live CBDC-SPOKE saas.entities');

  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: NAV_SPECS.map(([key, label, slug, level, rank, parentKey, landing, kind]) => ({
      app_slug: APP_SLUG,
      entity_type: 'nav_item',
      slug: key,
      name: label,
      status: 'ACTIVE',
      is_active: true,
      parent_id: parentKey === 'app_backlog' ? appBacklogId : null,
      data: {
        kind,
        nav_key: key,
        slug,
        label,
        level,
        rank,
        roles: ROLES,
        parent_id: parentKey,
        landing_page: landing,
      },
    })),
  });

  const navSlugs = NAV_SPECS.map((s) => s[0]);
  const seededNav = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${navSlugs.map((s) => encodeURIComponent(s)).join(',')})&select=id,slug,parent_id`
  );
  const idBySlug = new Map(seededNav.map((r) => [r.slug, r.id]));
  idBySlug.set('app_backlog', appBacklogId);

  for (const [key, , , , , parentKey] of NAV_SPECS) {
    const id = idBySlug.get(key);
    const parentId = idBySlug.get(parentKey);
    const cur = seededNav.find((r) => r.slug === key);
    if (!id || !parentId) throw new Error(`Missing UUID for ${key} -> ${parentKey}`);
    if (cur.parent_id !== parentId) {
      await rest(`entities?id=eq.${encodeURIComponent(id)}&app_slug=eq.${APP_SLUG}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { parent_id: parentId },
      });
    }
  }

  await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: NAV_SPECS.map(([key, , , level, , parentKey]) => ({
      app_slug: APP_SLUG,
      from_entity_id: idBySlug.get(parentKey),
      to_entity_id: idBySlug.get(key),
      relationship_type: 'nav_contains',
      is_active: true,
      metadata: {
        kind: 'nav_contains',
        parent_nav_key: parentKey,
        child_nav_key: key,
        level,
        app_domain: 'cloudbaud.com',
      },
    })),
  });

  // Insert initial Sprint 0 - Week 1 WSR only if absent (preserve user edits on re-run)
  const existingWsr = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.weekly_status_report&slug=eq.${encodeURIComponent(SEED_WSR_SLUG)}&select=id&limit=1`
  );
  if (!existingWsr?.length) {
    await rest('entities', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_type: 'weekly_status_report',
        slug: SEED_WSR_SLUG,
        name: 'Sprint 0 – Week 1 (Dec 7 – Dec 15, 2026)',
        status: 'Draft',
        is_active: true,
        data: SEED_WSR_DATA,
      },
    });
  }

  const opKey = crypto
    .createHash('md5')
    .update('cloudbaud|spoke|032_cbdc_spoke_backlog_wsr_l3_nav_and_seed|v1')
    .digest('hex');
  const existingEv = await rest(`events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${opKey}&select=id&limit=1`);
  if (!existingEv?.length) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: idBySlug.get('l3_backlog_wsr'),
        entity_type: 'nav_item',
        entity_slug: 'l3_backlog_wsr',
        event_type: 'nav_seed.backlog_wsr_l3_and_seed_applied',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: opKey,
          l3_key: 'l3_backlog_wsr',
          l4_key: 'l4_backlog_wsr_all',
          seeded_wsr_slug: SEED_WSR_SLUG,
          workspace_slug: 'sc-cont-education',
        },
      },
    });
  }

  console.log('Applied Backlog -> Weekly Status Reports L3/L4 nav and Sprint 0 Week 1 WSR seed to live CBDC-SPOKE.');
}

// Verification
const navSlugs = NAV_SPECS.map((s) => s[0]);
const [navRows, wsrRows, evRows] = await Promise.all([
  rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${navSlugs.map((s) => encodeURIComponent(s)).join(',')})&is_active=eq.true&select=id,slug,name,parent_id,data`
  ),
  rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.weekly_status_report&slug=eq.${encodeURIComponent(SEED_WSR_SLUG)}&is_active=eq.true&select=id,slug,name,status,data`
  ),
  rest(
    `events?app_slug=eq.${APP_SLUG}&entity_slug=eq.l3_backlog_wsr&event_type=eq.nav_seed.backlog_wsr_l3_and_seed_applied&select=event_type,actor,payload,created_at`
  ),
]);

const nodeIds = navRows.map((r) => r.id);
const relRows = nodeIds.length
  ? await rest(
      `relationships?app_slug=eq.${APP_SLUG}&is_active=eq.true&relationship_type=eq.nav_contains&to_entity_id=in.(${nodeIds.join(',')})&select=from_entity_id,to_entity_id,metadata`
    )
  : [];

console.log('=== BACKLOG -> WSR NAV ===');
console.table(
  navRows.map((r) => ({
    slug: r.slug,
    level: r.data?.level,
    rank: r.data?.rank,
    parent_key: r.data?.parent_id,
    has_parent_uuid: Boolean(r.parent_id),
    landing_page: r.data?.landing_page,
  }))
);
console.log('=== SEEDED WSR ===', wsrRows?.[0] ? {
  slug: wsrRows[0].slug,
  name: wsrRows[0].name,
  status: wsrRows[0].status,
  workspace_slug: wsrRows[0].data?.workspace_slug,
  reporting_period: wsrRows[0].data?.reporting_period,
  reporting_date: wsrRows[0].data?.reporting_date,
} : null);
console.log('=== LIVE VERIFICATION SUMMARY ===', {
  nav_node_count: navRows.length,
  all_have_parent_uuid: navRows.every((r) => Boolean(r.parent_id)),
  nav_contains_rel_count: relRows.length,
  seeded_wsr_found: wsrRows.length === 1,
  audit_event_count: evRows.length,
});
