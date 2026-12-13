-- Separate Filing (single-year 2-panel Form + PDF editor) from Viewing/Analyzing (By Year multi-select):
--   L2 app_taxes -> /finance/taxes/filing
--   L3s:
--     1. Checklist (/finance/taxes/checklist)   -> L4: All Items, My Action, With CPA, Reconciled
--     2. Filing    (/finance/taxes/filing)      -> L4: Income, Deductions, Tax & Credits, Payments, Refund / Owe, All Sections
--     3. By Year   (/finance/taxes/by-year)     -> L4: 2026 .. 2017 (/finance/taxes/by-year?years=<year>)
-- Soft-archives l3_fin_tax_multi_year and l4_tax_my_*.

-- 1. Soft-archive l3_fin_tax_multi_year, l3_fin_tax_by_year & l4_tax_my_*
update saas.entities
set is_active = false,
    status = 'ARCHIVED',
    updated_at = now()
where app_slug = 'cloudbaud'
  and entity_type = 'nav_item'
  and is_active = true
  and coalesce(nullif(data->>'nav_key', ''), slug) in (
    'l3_fin_tax_multi_year', 'l3_fin_tax_by_year',
    'l4_tax_my_all', 'l4_tax_my_income', 'l4_tax_my_deductions', 'l4_tax_my_tax_credits',
    'l4_tax_my_payments', 'l4_tax_my_refund_owe', 'l4_tax_my_carryforwards'
  );

update saas.relationships r
set is_active = false
from saas.entities e
where r.app_slug = 'cloudbaud'
  and r.relationship_type = 'nav_contains'
  and r.is_active = true
  and (r.to_entity_id = e.id or r.from_entity_id = e.id)
  and e.app_slug = 'cloudbaud'
  and e.entity_type = 'nav_item'
  and e.is_active = false;

-- 2. Update app_taxes L2 landing_page -> /finance/taxes/filing
update saas.entities
set data = coalesce(data, '{}'::jsonb) || jsonb_build_object(
      'landing_page', '/finance/taxes/filing',
      'roles', jsonb_build_array('app_admin', 'sys_admin', 'client_admin', 'accountant', 'cpa_external')
    ),
    updated_at = now()
where app_slug = 'cloudbaud'
  and entity_type = 'nav_item'
  and coalesce(nullif(data->>'nav_key', ''), slug) = 'app_taxes';

-- 3. Upsert tax-year-2026 entity
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
values (
  'cloudbaud',
  'tax_year',
  'tax-year-2026',
  '2026',
  'ACTIVE',
  true,
  jsonb_build_object(
    'kind', 'tax_year',
    'year', 2026,
    'label', '2026',
    'status', 'ACTIVE',
    'app_domain', 'cloudbaud.com',
    'filing_status', 'baseline'
  )
)
on conflict (app_slug, entity_type, slug) do update
set name = excluded.name,
    status = 'ACTIVE',
    is_active = true,
    data = excluded.data,
    updated_at = now();

-- 4. Upsert L3 & L4 nav items (Checklist, Filing, By Year + 2026..2017 years)
with specs(nav_key, label, route_slug, level, rank, parent_key, landing_page, kind) as (
  values
    ('l3_fin_tax_checklist',   'Checklist',     'checklist',   3, 10,  'app_taxes',            '/finance/taxes/checklist',                   'left_nav_item'),
    ('l3_fin_tax_filing',      'Filing',        'filing',      3, 20,  'app_taxes',            '/finance/taxes/filing',                      'left_nav_item'),

    ('l4_tax_chk_all',         'All Items',     'all',         4, 10,  'l3_fin_tax_checklist', '/finance/taxes/checklist',                   'filter_nav_item'),
    ('l4_tax_chk_taxpayer',    'My Action',     'taxpayer',    4, 20,  'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=taxpayer',   'filter_nav_item'),
    ('l4_tax_chk_cpa',         'With CPA',      'cpa',         4, 30,  'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=cpa',        'filter_nav_item'),
    ('l4_tax_chk_reconciled',  'Reconciled',    'reconciled',  4, 40,  'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=reconciled', 'filter_nav_item'),

    ('l4_tax_fil_income',      'Income',        'income',      4, 10,  'l3_fin_tax_filing',    '/finance/taxes/filing?section=income',       'filter_nav_item'),
    ('l4_tax_fil_deductions',  'Deductions',    'deductions',  4, 20,  'l3_fin_tax_filing',    '/finance/taxes/filing?section=deductions',   'filter_nav_item'),
    ('l4_tax_fil_tax_credits', 'Tax & Credits', 'tax-credits', 4, 30,  'l3_fin_tax_filing',    '/finance/taxes/filing?section=tax_credits',  'filter_nav_item'),
    ('l4_tax_fil_payments',    'Payments',      'payments',    4, 40,  'l3_fin_tax_filing',    '/finance/taxes/filing?section=payments',     'filter_nav_item'),
    ('l4_tax_fil_refund_owe',  'Refund / Owe',  'refund-owe',  4, 50,  'l3_fin_tax_filing',    '/finance/taxes/filing?section=refund_owe',   'filter_nav_item'),
    ('l4_tax_fil_all',         'All Sections',  'all',         4, 60,  'l3_fin_tax_filing',    '/finance/taxes/filing?section=all',          'filter_nav_item'),

    ('l4_tax_year_2026',       '2026',          '2026',        4, 974, 'app_taxes',            '/finance/taxes/by-year?years=2026',          'filter_nav_item')
)
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
select
  'cloudbaud',
  'nav_item',
  s.nav_key,
  s.label,
  'ACTIVE',
  true,
  jsonb_build_object(
    'kind', s.kind,
    'nav_key', s.nav_key,
    'slug', s.route_slug,
    'label', s.label,
    'level', s.level,
    'rank', s.rank,
    'roles', jsonb_build_array('app_admin', 'sys_admin', 'client_admin', 'accountant', 'cpa_external'),
    'parent_id', s.parent_key,
    'landing_page', s.landing_page
  )
from specs s
on conflict (app_slug, entity_type, slug) do update
set name = excluded.name,
    status = 'ACTIVE',
    is_active = true,
    data = excluded.data,
    updated_at = now();

-- 5. Parent all l4_tax_year_* under app_taxes with descending sort rank and ?years=<yr>
update saas.entities c
set parent_id = appx.id,
    status = 'ACTIVE',
    is_active = true,
    data = coalesce(c.data, '{}'::jsonb) || jsonb_build_object(
      'parent_id', 'app_taxes',
      'roles', jsonb_build_array('app_admin', 'sys_admin', 'client_admin', 'accountant', 'cpa_external'),
      'rank', 3000 - (coalesce(nullif(c.data->>'slug', ''), c.name))::int,
      'landing_page', '/finance/taxes/by-year?years=' || coalesce(nullif(c.data->>'slug', ''), c.name)
    ),
    updated_at = now()
from saas.entities appx
where appx.app_slug = 'cloudbaud'
  and appx.entity_type = 'nav_item'
  and appx.slug = 'app_taxes'
  and c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug like 'l4_tax_year_%'
  and c.is_active = true;

-- 6. Link parent_id UUIDs
update saas.entities c
set parent_id = p.id,
    updated_at = now()
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.is_active = true
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.is_active = true
  and (p.slug = c.data->>'parent_id' or p.data->>'nav_key' = c.data->>'parent_id')
  and c.slug in (
    'l3_fin_tax_checklist', 'l3_fin_tax_filing',
    'l4_tax_chk_all', 'l4_tax_chk_taxpayer', 'l4_tax_chk_cpa', 'l4_tax_chk_reconciled',
    'l4_tax_fil_income', 'l4_tax_fil_deductions', 'l4_tax_fil_tax_credits',
    'l4_tax_fil_payments', 'l4_tax_fil_refund_owe', 'l4_tax_fil_all',
    'l4_tax_year_2026'
  )
  and c.parent_id is distinct from p.id;

-- 7. Upsert nav_contains relationships
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'cloudbaud',
  p.id,
  c.id,
  'nav_contains',
  jsonb_build_object(
    'kind', 'nav_contains',
    'parent_nav_key', c.data->>'parent_id',
    'child_nav_key', coalesce(nullif(c.data->>'nav_key', ''), c.slug),
    'level', (c.data->>'level')::int,
    'app_domain', 'cloudbaud.com',
    'source', '040_cbdc_spoke_taxes_filing_and_analyze'
  ),
  true
from saas.entities c
join saas.entities p
  on p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.is_active = true
  and (p.slug = c.data->>'parent_id' or p.data->>'nav_key' = c.data->>'parent_id')
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.is_active = true
  and (
    c.slug in (
      'l3_fin_tax_checklist', 'l3_fin_tax_filing',
      'l4_tax_chk_all', 'l4_tax_chk_taxpayer', 'l4_tax_chk_cpa', 'l4_tax_chk_reconciled',
      'l4_tax_fil_income', 'l4_tax_fil_deductions', 'l4_tax_fil_tax_credits',
      'l4_tax_fil_payments', 'l4_tax_fil_refund_owe', 'l4_tax_fil_all'
    )
    or c.slug like 'l4_tax_year_%'
  )
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
set is_active = true,
    metadata = excluded.metadata;

-- 8. Append deterministic audit event
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'nav_item',
  'app_taxes',
  'nav_seed.taxes_filing_and_analyze_applied',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|040_cbdc_spoke_taxes_filing_and_analyze|v1'),
    'l2_key', 'app_taxes',
    'l3_keys', jsonb_build_array('l3_fin_tax_checklist', 'l3_fin_tax_filing', 'l3_fin_tax_by_year')
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = md5('cloudbaud|spoke|040_cbdc_spoke_taxes_filing_and_analyze|v1')
);
