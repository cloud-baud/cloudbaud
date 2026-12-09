-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Seed Tax Year Primitives (2017–2025)
-- Mode: ADDITIVE & IDEMPOTENT (on conflict do nothing, never overwrites edits)
-- Policy: only_four_primitives, idempotency_must_be_synolic_level, events.immutable_append_only
-- Operation Key: 7b4e9c12a304f8d21b60c45e8f31029a
-- ==============================================================================

begin;

-- 1. Seed default tax_year entities into saas.entities
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  ('cloudbaud', 'tax_year', 'tax-year-2025', '2025', 'ACTIVE', true, '{"kind":"tax_year","year":2025,"label":"2025","filing_status":"in_progress","app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'tax_year', 'tax-year-2024', '2024', 'ACTIVE', true, '{"kind":"tax_year","year":2024,"label":"2024","filing_status":"in_progress","app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'tax_year', 'tax-year-2023', '2023', 'ACTIVE', true, '{"kind":"tax_year","year":2023,"label":"2023","filing_status":"filed","app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'tax_year', 'tax-year-2022', '2022', 'ACTIVE', true, '{"kind":"tax_year","year":2022,"label":"2022","filing_status":"filed","app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'tax_year', 'tax-year-2021', '2021', 'ACTIVE', true, '{"kind":"tax_year","year":2021,"label":"2021","filing_status":"filed","app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'tax_year', 'tax-year-2020', '2020', 'ACTIVE', true, '{"kind":"tax_year","year":2020,"label":"2020","filing_status":"filed","app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'tax_year', 'tax-year-2019', '2019', 'ACTIVE', true, '{"kind":"tax_year","year":2019,"label":"2019","filing_status":"filed","app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'tax_year', 'tax-year-2018', '2018', 'ACTIVE', true, '{"kind":"tax_year","year":2018,"label":"2018","filing_status":"filed","app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'tax_year', 'tax-year-2017', '2017', 'ACTIVE', true, '{"kind":"tax_year","year":2017,"label":"2017","filing_status":"filed","app_domain":"cloudbaud.com"}'::jsonb)
on conflict (app_slug, entity_type, slug) do nothing;

-- 2. Append idempotent audit event to saas.events
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select 'cloudbaud', 'tax_year', 'tax-year-2017-2025', 'tax_year.seeded_defaults', 'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'tax_year_seed',
    'app_domain', 'cloudbaud.com',
    'years', '[2025,2024,2023,2022,2021,2020,2019,2018,2017]'::jsonb,
    'run_id', '2026-12-02-cloudbaud-tax-years-seed',
    'operation_key', '7b4e9c12a304f8d21b60c45e8f31029a',
    'attempt_key', 'c4f92017e3a845b18290df135b8a4e61',
    'event_key', '91d3b5470a284e6cb471f0e28c5d9217'
  )
where not exists (
  select 1 from saas.events where payload->>'event_key' = '91d3b5470a284e6cb471f0e28c5d9217'
);

commit;
