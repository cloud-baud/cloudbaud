-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Backlog -> Weekly Status Reports (L3 + L4)
-- + Initial Sprint 0 - Week 1 WSR Seed (sc-cont-education / Contract C6951)
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

begin;

-- 1. Upsert L3 nav_item (l3_backlog_wsr) & canonical L4 fallback (l4_backlog_wsr_all)
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'cloudbaud',
    'nav_item',
    'l3_backlog_wsr',
    'Weekly Status Reports',
    'ACTIVE',
    true,
    '{
      "kind": "left_nav_item",
      "nav_key": "l3_backlog_wsr",
      "slug": "wsr",
      "label": "Weekly Status Reports",
      "level": 3,
      "rank": 25,
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "app_backlog",
      "landing_page": "/engineering/backlog/wsr"
    }'::jsonb
  ),
  (
    'cloudbaud',
    'nav_item',
    'l4_backlog_wsr_all',
    'All WSRs',
    'ACTIVE',
    true,
    '{
      "kind": "filter_nav_item",
      "nav_key": "l4_backlog_wsr_all",
      "slug": "all",
      "label": "All WSRs",
      "level": 4,
      "rank": 10,
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "l3_backlog_wsr",
      "landing_page": "/engineering/backlog/wsr"
    }'::jsonb
  )
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data;

-- 2. Mirror parent_id UUID column on saas.entities
update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug = 'l3_backlog_wsr'
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.slug = 'app_backlog'
  and c.parent_id is distinct from p.id;

update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug = 'l4_backlog_wsr_all'
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.slug = 'l3_backlog_wsr'
  and c.parent_id is distinct from p.id;

-- 3. Upsert nav_contains relationships
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'cloudbaud',
  f.id,
  t.id,
  'nav_contains',
  jsonb_build_object(
    'kind', 'nav_contains',
    'parent_nav_key', r.parent_key,
    'child_nav_key', r.child_key,
    'level', r.lvl,
    'app_domain', 'cloudbaud.com'
  ),
  true
from (values
  ('app_backlog',    'l3_backlog_wsr',     3),
  ('l3_backlog_wsr', 'l4_backlog_wsr_all', 4)
) r(parent_key, child_key, lvl)
join saas.entities f on f.app_slug = 'cloudbaud' and f.entity_type = 'nav_item' and f.slug = r.parent_key
join saas.entities t on t.app_slug = 'cloudbaud' and t.entity_type = 'nav_item' and t.slug = r.child_key
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true;

-- 4. Seed initial Sprint 0 - Week 1 WSR for SC Cont Education (C6951)
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'cloudbaud',
    'weekly_status_report',
    'wsr-sc-cont-education-sprint-0-week-1',
    'Sprint 0 – Week 1 (Dec 7 – Dec 15, 2026)',
    'Draft',
    true,
    '{
      "kind": "weekly_status_report",
      "workspace_slug": "sc-cont-education",
      "contract_number": "C6951",
      "sprint_label": "Sprint 0",
      "week_label": "Week 1",
      "period_start": "2026-12-07",
      "period_end": "2026-12-15",
      "period_note": "Extended kickoff week",
      "reporting_period": "Sprint 0 – Week 1 | Mon, Dec 7 – Tue, Dec 15, 2026 (Extended kickoff week)",
      "reporting_date": "2026-12-16",
      "project_sponsor": "Rachael St. Clair",
      "sponsor_title": "Director, Continuing Education — Seattle Colleges",
      "prepared_by": "Jishnu Nath | (425) 749-2101 | jish.nath@cloudbaud.com",
      "program_site_url": "https://seattle-technical.com",
      "status": "Draft",
      "report_summary": "Client Services Contract No. C6951 (Seattle Technical Phase 1 — Bring Your Own Context Cloud Academy) was executed on Dec 7, 2026 between Seattle Colleges and CloudBaud, LLC. This report provides weekly status reporting (WSR) across program setup, ETPL/WIOA alignment, curriculum engineering, and Milestone M1 readiness. All shared portals and program artifacts are linked from https://seattle-technical.com and the SC Cont Education collaboration workspace.\n\nReporting Cadence Note: Weekly status reports are aligned to our Wednesday–Tuesday sprint cadence and issued on Wednesdays following period close. This initial Sprint 0 – Week 1 report covers the extended kickoff period (Mon, Dec 7 – Tue, Dec 15, 2026). Starting with Sprint 0 – Week 2 (Wed, Dec 16 – Tue, Dec 22, 2026), reports will follow the standard Wed–Tue sprint week.\n\nDuring Sprint 0 – Week 1, the team completed contract execution, stood up the dedicated SC Cont Education collaboration workspace and portal links, drafted ETPL eligibility profiles for all four boot camps, and structured Milestone M1 deliverables ahead of Notice to Proceed (NTP).",
      "work_accomplished": [
        {
          "title": "Contract C6951 executed (Dec 7, 2026)",
          "detail": "Signed by Jasmine Jackson (Senior Buyer, Seattle Colleges) and Jishnu Nath (CTO, CloudBaud, LLC) via Adobe Acrobat Sign."
        },
        {
          "title": "SC Cont Education workspace & orchestration portals configured",
          "detail": "Provisioned isolated workspace navigation, Executive & Operations views, and direct L2 links to seattle-technical.com, usjobs.site, and Seattle Central Continuing Ed."
        },
        {
          "title": "ETPL eligibility criteria & 4 bootcamp track profiles drafted",
          "detail": "Prepared SOC/CIP alignment, all-in $8,995 pricing breakdowns, credential vouchers, and Career Bridge descriptions for Platforms Engineering, AI + Data, Full-Stack, and Cybersecurity."
        },
        {
          "title": "Sprint 0 backlog & Wed–Tue sprint cadence established",
          "detail": "Structured Milestone M1–M5 work items, compliance checklist, and Weekly Status Report cadence aligned with Wednesday demos and reviews."
        }
      ],
      "next_week_targets": [
        {
          "title": "Notice to Proceed (NTP) alignment with Seattle Colleges",
          "detail": "Confirm NTP issuance criteria and formal kickoff gate before commencing billable Milestone M1 work."
        },
        {
          "title": "ETPL & WIOA filing review with Rachael St. Clair",
          "detail": "Validate Career Bridge program descriptions, CompTIA Academic Partner (CAPP) voucher handling, and day-one student data intake requirements."
        },
        {
          "title": "Milestone M1 architecture & cloud lab provisioning plan",
          "detail": "Finalize cloud sandbox topology, SeaTec LMS integration checklist, and College Executive Dashboard wireframes."
        },
        {
          "title": "Instructor onboarding & Q1/Q2 2027 schedule prep",
          "detail": "Align 10-business-day Instructor Teaching Agreement SLA workflow and evening/hybrid classroom logistics (1716 Harvard Ave + Online)."
        }
      ],
      "risks_bottlenecks": [
        {
          "title": "Notice to Proceed (NTP) gate prior to billable milestone work",
          "detail": "Contract C6951 restricts pre-NTP billing; Sprint 0 focuses strictly on planning, ETPL readiness, and environment prep until NTP is issued."
        },
        {
          "title": "Late-December holiday schedule compression",
          "detail": "Coordinate stakeholder review windows early during Sprint 0 – Week 2 (Dec 16–22) ahead of campus winter break."
        },
        {
          "title": "WIOA day-one student data portal readiness",
          "detail": "Noncredit registrations require manual Continuing Education upload (including SSNs and demographics) prior to the April 5, 2027 cohort start."
        }
      ],
      "conclusions_recommendations": "Sprint 0 – Week 1 established the contractual, workspace, and ETPL baseline for Seattle Technical Phase 1 on schedule. Recommend holding a brief Tuesday, Dec 15 checkpoint to confirm ETPL track priorities and lock Sprint 0 – Week 2 (Wed, Dec 16 – Tue, Dec 22) action items ahead of the holiday window."
    }'::jsonb
  )
on conflict (app_slug, entity_type, slug) do nothing;

-- 5. Append deterministic idempotent audit event
insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  n.id,
  'nav_item',
  'l3_backlog_wsr',
  'nav_seed.backlog_wsr_l3_and_seed_applied',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|032_cbdc_spoke_backlog_wsr_l3_nav_and_seed|v1'),
    'l3_key', 'l3_backlog_wsr',
    'l4_key', 'l4_backlog_wsr_all',
    'seeded_wsr_slug', 'wsr-sc-cont-education-sprint-0-week-1',
    'workspace_slug', 'sc-cont-education'
  )
from saas.entities n
where n.app_slug = 'cloudbaud'
  and n.entity_type = 'nav_item'
  and n.slug = 'l3_backlog_wsr'
  and not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|spoke|032_cbdc_spoke_backlog_wsr_l3_nav_and_seed|v1')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
