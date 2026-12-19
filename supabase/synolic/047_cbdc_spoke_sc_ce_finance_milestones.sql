-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Seed isolated Contract C6951 Finance milestones for workspace: sc-cont-education
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 canonical primitives only)
-- Does NOT touch sc-bootcamp rows or CloudBaud corporate finance.* schema.
-- ==============================================================================

begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
values
  (
    'cloudbaud',
    'c6951_milestone',
    'sc-ce-c6951-m1-foundation-dashboard',
    'M1: Planning, Architecture, Environment & College Executive Dashboard',
    'ACTIVE',
    true,
    '{
      "code": "M1",
      "order": 1,
      "title": "Planning, architecture, environment setup & college executive dashboard",
      "status": "in_progress",
      "demo_accepted": false,
      "workspace_slug": "sc-cont-education",
      "report_submitted": false,
      "installment_amount": 19557.5,
      "installment_number": 1
    }'::jsonb
  ),
  (
    'cloudbaud',
    'c6951_milestone',
    'sc-ce-c6951-m2-platform-eng-labs',
    'M2: Platform Engineering Boot Camp + Finance, Marketing & IT Labs',
    'ACTIVE',
    true,
    '{
      "code": "M2",
      "order": 2,
      "title": "Platform engineering boot camp and finance, marketing and IT labs",
      "status": "planned",
      "demo_accepted": false,
      "workspace_slug": "sc-cont-education",
      "report_submitted": false,
      "installment_amount": 19557.5,
      "installment_number": 2
    }'::jsonb
  ),
  (
    'cloudbaud',
    'c6951_milestone',
    'sc-ce-c6951-m3-data-track',
    'M3: AI + Data Track',
    'ACTIVE',
    true,
    '{
      "code": "M3",
      "order": 3,
      "title": "AI + Data boot camp curriculum and industry-context labs",
      "status": "planned",
      "demo_accepted": false,
      "workspace_slug": "sc-cont-education",
      "report_submitted": false,
      "installment_amount": 19557.5,
      "installment_number": 3
    }'::jsonb
  ),
  (
    'cloudbaud',
    'c6951_milestone',
    'sc-ce-c6951-m4-fullstack-track',
    'M4: Full-Stack Development Track',
    'ACTIVE',
    true,
    '{
      "code": "M4",
      "order": 4,
      "title": "Full-Stack Development boot camp curriculum and labs",
      "status": "planned",
      "demo_accepted": false,
      "workspace_slug": "sc-cont-education",
      "report_submitted": false,
      "installment_amount": 0,
      "installment_number": 3
    }'::jsonb
  ),
  (
    'cloudbaud',
    'c6951_milestone',
    'sc-ce-c6951-m5-security-track',
    'M5: Cybersecurity Track',
    'ACTIVE',
    true,
    '{
      "code": "M5",
      "order": 5,
      "title": "Cybersecurity boot camp curriculum, labs and final Phase 1 delivery",
      "status": "planned",
      "demo_accepted": false,
      "workspace_slug": "sc-cont-education",
      "report_submitted": false,
      "installment_amount": 19557.5,
      "installment_number": 4
    }'::jsonb
  )
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = coalesce(saas.entities.data, '{}'::jsonb) || excluded.data,
      updated_at = now()
  where saas.entities.name is distinct from excluded.name
     or saas.entities.status is distinct from 'ACTIVE'
     or saas.entities.is_active is distinct from true
     or (coalesce(saas.entities.data, '{}'::jsonb) || excluded.data) is distinct from saas.entities.data;

insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'workspace',
  'sc-cont-education',
  'finance.sc_ce_c6951_milestones_seeded',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'seed_data',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'workspace_slug', 'sc-cont-education',
    'entity_type', 'c6951_milestone',
    'count', 5,
    'source', '047_cbdc_spoke_sc_ce_finance_milestones',
    'operation_key', 'cbdc-spoke:sc-cont-education:c6951_milestones:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:sc-cont-education:c6951_milestones:v1'
);

commit;
