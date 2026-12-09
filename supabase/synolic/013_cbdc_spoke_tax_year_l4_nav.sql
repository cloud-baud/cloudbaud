-- Additive, idempotent seed of user's Tax Years (2025..2017) into CloudBaud Spoke
-- as both entity_type = 'tax_year' and Level 4 nav_item children under Tax Filings (l3_fin_tax_filings),
-- soft-archiving the 4 generic placeholder L4 filters under l3_fin_tax_filings.
-- Policies: nav.l4_filter_pane_binding + preserve_existing_content + idempotency_must_be_synolic_level

-- 1. Seed tax_year entities (2025..2017) if missing
with tax_years(yr) as (
  values (2025), (2024), (2023), (2022), (2021), (2020), (2019), (2018), (2017)
)
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
select
  'cloudbaud',
  'tax_year',
  'tax-year-' || t.yr,
  t.yr::text,
  'ACTIVE',
  true,
  jsonb_build_object(
    'kind', 'tax_year',
    'year', t.yr,
    'label', t.yr::text,
    'filing_status', 'baseline',
    'app_domain', 'cloudbaud.com'
  )
from tax_years t
where not exists (
  select 1
  from saas.entities e
  where e.app_slug = 'cloudbaud'
    and e.entity_type = 'tax_year'
    and (e.slug = 'tax-year-' || t.yr or (e.data->>'year')::int = t.yr)
);

-- 2. Soft-archive the 4 generic placeholder L4 filters under l3_fin_tax_filings (never DELETE)
update saas.entities
set is_active = false,
    status = 'ARCHIVED',
    updated_at = now()
where app_slug = 'cloudbaud'
  and entity_type = 'nav_item'
  and slug in ('l4_fin_tax_fil_all', 'l4_fin_tax_fil_fed', 'l4_fin_tax_fil_state', 'l4_fin_tax_fil_sales')
  and is_active = true;

update saas.relationships r
set is_active = false
from saas.entities c
where r.app_slug = 'cloudbaud'
  and r.relationship_type = 'nav_contains'
  and r.to_entity_id = c.id
  and c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug in ('l4_fin_tax_fil_all', 'l4_fin_tax_fil_fed', 'l4_fin_tax_fil_state', 'l4_fin_tax_fil_sales')
  and r.is_active = true;

-- 3. Insert L4 nav_item entities (l4_tax_year_2025 .. l4_tax_year_2017) under l3_fin_tax_filings
with tax_years(yr) as (
  values (2025), (2024), (2023), (2022), (2021), (2020), (2019), (2018), (2017)
)
insert into saas.entities (app_slug, entity_type, slug, name, parent_id, status, is_active, data)
select
  'cloudbaud',
  'nav_item',
  'l4_tax_year_' || t.yr,
  t.yr::text,
  p.id,
  'ACTIVE',
  true,
  jsonb_build_object(
    'kind', 'filter_nav_item',
    'nav_key', 'l4_tax_year_' || t.yr,
    'slug', t.yr::text,
    'label', t.yr::text,
    'level', 4,
    'rank', 3000 - t.yr,
    'roles', jsonb_build_array('app_admin', 'sys_admin', 'client_admin'),
    'parent_id', coalesce(nullif(p.data->>'nav_key', ''), p.slug),
    'landing_page', '/finance/taxes/filings?year=' || t.yr
  )
from tax_years t
join saas.entities p
  on p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.is_active = true
  and (p.slug = 'l3_fin_tax_filings' or p.data->>'nav_key' = 'l3_fin_tax_filings')
where not exists (
  select 1
  from saas.entities e
  where e.app_slug = 'cloudbaud'
    and e.entity_type = 'nav_item'
    and (e.slug = 'l4_tax_year_' || t.yr or e.data->>'nav_key' = 'l4_tax_year_' || t.yr)
);

-- 4. Link nav_contains relationships from l3_fin_tax_filings -> l4_tax_year_<yr>
with tax_years(yr) as (
  values (2025), (2024), (2023), (2022), (2021), (2020), (2019), (2018), (2017)
)
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'cloudbaud',
  p.id,
  c.id,
  'nav_contains',
  jsonb_build_object(
    'kind', 'nav_contains',
    'parent_key', coalesce(nullif(p.data->>'nav_key', ''), p.slug),
    'child_key', 'l4_tax_year_' || t.yr,
    'level', 4,
    'app_domain', 'cloudbaud.com',
    'source', '013_cbdc_spoke_tax_year_l4_nav'
  ),
  true
from tax_years t
join saas.entities p
  on p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.is_active = true
  and (p.slug = 'l3_fin_tax_filings' or p.data->>'nav_key' = 'l3_fin_tax_filings')
join saas.entities c
  on c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.is_active = true
  and c.slug = 'l4_tax_year_' || t.yr
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set is_active = true,
      metadata = excluded.metadata;

-- 5. Append deterministic idempotent audit event to saas.events
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'nav_seed.tax_years_l4_applied',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'nav_seed',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy', 'nav.l4_filter_pane_binding',
    'source', '013_cbdc_spoke_tax_year_l4_nav',
    'operation_key', 'nav_seed:cloudbaud:tax_years_l4:v1',
    'attempt_key', 'nav_seed:cloudbaud:tax_years_l4:v1:apply',
    'event_key', 'nav_seed:cloudbaud:tax_years_l4:v1:event',
    'years', jsonb_build_array(2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017)
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'nav_seed:cloudbaud:tax_years_l4:v1'
);
