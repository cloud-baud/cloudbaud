-- Consolidate Finance -> Taxes (L2) into 3 unified L3 items (zero Lacerte mentions, single workflow Checklist):
--   1. Checklist       (/finance/taxes/checklist)   -> L4: All Items, My Action, With CPA, Reconciled
--   2. By Year (1040)  (/finance/taxes/by-year)     -> L4: 2025 .. 2017 (re-parented from l3_fin_tax_workbench)
--   3. Multi-Year      (/finance/taxes/multi-year)  -> L4: All 1040 Lines, Income, Deductions, Tax & Credits, Payments, Refund / Owe, Carryforwards
-- Soft-archives l3_fin_tax_taxpayer, l3_fin_tax_cpa_lacerte, l3_fin_tax_workbench, l4_tax_tp_*, l4_tax_cpa_*.

-- 1. Soft-archive previous L3/L4s
update saas.entities
set is_active = false,
    status = 'ARCHIVED',
    updated_at = now()
where app_slug = 'cloudbaud'
  and entity_type = 'nav_item'
  and is_active = true
  and coalesce(nullif(data->>'nav_key', ''), slug) in (
    'l3_fin_tax_taxpayer', 'l3_fin_tax_cpa_lacerte', 'l3_fin_tax_workbench',
    'l4_tax_tp_all', 'l4_tax_tp_missing', 'l4_tax_tp_ready', 'l4_tax_tp_action',
    'l4_tax_cpa_all', 'l4_tax_cpa_ready', 'l4_tax_cpa_entered', 'l4_tax_cpa_reconciled'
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

-- 2. Update app_taxes L2 landing_page -> /finance/taxes/checklist
update saas.entities
set data = coalesce(data, '{}'::jsonb) || jsonb_build_object(
      'landing_page', '/finance/taxes/checklist',
      'roles', jsonb_build_array('app_admin', 'sys_admin', 'client_admin', 'accountant', 'cpa_external')
    ),
    updated_at = now()
where app_slug = 'cloudbaud'
  and entity_type = 'nav_item'
  and coalesce(nullif(data->>'nav_key', ''), slug) = 'app_taxes';

-- 3. Upsert the 3 unified L3s + L4 filters
with specs(nav_key, label, route_slug, level, rank, parent_key, landing_page, kind) as (
  values
    ('l3_fin_tax_checklist',   'Checklist',       'checklist',   3, 10, 'app_taxes',            '/finance/taxes/checklist',                        'left_nav_item'),
    ('l3_fin_tax_by_year',     'By Year (1040)',  'by-year',     3, 20, 'app_taxes',            '/finance/taxes/by-year',                          'left_nav_item'),
    ('l3_fin_tax_multi_year',  'Multi-Year',      'multi-year',  3, 30, 'app_taxes',            '/finance/taxes/multi-year',                       'left_nav_item'),

    ('l4_tax_chk_all',         'All Items',       'all',         4, 10, 'l3_fin_tax_checklist', '/finance/taxes/checklist',                        'filter_nav_item'),
    ('l4_tax_chk_taxpayer',    'My Action',       'taxpayer',    4, 20, 'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=taxpayer',        'filter_nav_item'),
    ('l4_tax_chk_cpa',         'With CPA',        'cpa',         4, 30, 'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=cpa',             'filter_nav_item'),
    ('l4_tax_chk_reconciled',  'Reconciled',      'reconciled',  4, 40, 'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=reconciled',      'filter_nav_item'),

    ('l4_tax_my_all',          'All 1040 Lines',  'all',         4, 10, 'l3_fin_tax_multi_year','/finance/taxes/multi-year',                       'filter_nav_item'),
    ('l4_tax_my_income',       'Income',          'income',      4, 20, 'l3_fin_tax_multi_year','/finance/taxes/multi-year?section=income',        'filter_nav_item'),
    ('l4_tax_my_deductions',   'Deductions',      'deductions',  4, 30, 'l3_fin_tax_multi_year','/finance/taxes/multi-year?section=deductions',    'filter_nav_item'),
    ('l4_tax_my_tax_credits',  'Tax & Credits',   'tax-credits', 4, 40, 'l3_fin_tax_multi_year','/finance/taxes/multi-year?section=tax_credits',   'filter_nav_item'),
    ('l4_tax_my_payments',     'Payments',        'payments',    4, 50, 'l3_fin_tax_multi_year','/finance/taxes/multi-year?section=payments',      'filter_nav_item'),
    ('l4_tax_my_refund_owe',   'Refund / Owe',    'refund-owe',  4, 60, 'l3_fin_tax_multi_year','/finance/taxes/multi-year?section=refund_owe',    'filter_nav_item'),
    ('l4_tax_my_carryforwards','Carryforwards',   'carryforwards',4,70, 'l3_fin_tax_multi_year','/finance/taxes/multi-year?section=carryforwards', 'filter_nav_item')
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

-- 4. Re-parent l4_tax_year_* to l3_fin_tax_by_year
update saas.entities c
set parent_id = byr.id,
    status = 'ACTIVE',
    is_active = true,
    data = coalesce(c.data, '{}'::jsonb) || jsonb_build_object(
      'parent_id', 'l3_fin_tax_by_year',
      'roles', jsonb_build_array('app_admin', 'sys_admin', 'client_admin', 'accountant', 'cpa_external'),
      'landing_page', '/finance/taxes/by-year?year=' || coalesce(nullif(c.data->>'slug', ''), c.name)
    ),
    updated_at = now()
from saas.entities byr
where byr.app_slug = 'cloudbaud'
  and byr.entity_type = 'nav_item'
  and byr.slug = 'l3_fin_tax_by_year'
  and c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug like 'l4_tax_year_%'
  and c.is_active = true;

-- 5. Link parent_id UUIDs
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
    'l3_fin_tax_checklist', 'l3_fin_tax_by_year', 'l3_fin_tax_multi_year',
    'l4_tax_chk_all', 'l4_tax_chk_taxpayer', 'l4_tax_chk_cpa', 'l4_tax_chk_reconciled',
    'l4_tax_my_all', 'l4_tax_my_income', 'l4_tax_my_deductions', 'l4_tax_my_tax_credits',
    'l4_tax_my_payments', 'l4_tax_my_refund_owe', 'l4_tax_my_carryforwards'
  )
  and c.parent_id is distinct from p.id;

-- 6. Upsert nav_contains relationships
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
    'source', '039_cbdc_spoke_taxes_unified_3l3'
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
      'l3_fin_tax_checklist', 'l3_fin_tax_by_year', 'l3_fin_tax_multi_year',
      'l4_tax_chk_all', 'l4_tax_chk_taxpayer', 'l4_tax_chk_cpa', 'l4_tax_chk_reconciled',
      'l4_tax_my_all', 'l4_tax_my_income', 'l4_tax_my_deductions', 'l4_tax_my_tax_credits',
      'l4_tax_my_payments', 'l4_tax_my_refund_owe', 'l4_tax_my_carryforwards'
    )
    or c.slug like 'l4_tax_year_%'
  )
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
set is_active = true,
    metadata = excluded.metadata;

-- 7. Append deterministic audit event
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'nav_item',
  'app_taxes',
  'nav_seed.taxes_unified_3l3_applied',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|039_cbdc_spoke_taxes_unified_3l3|v1'),
    'l2_key', 'app_taxes',
    'l3_keys', jsonb_build_array('l3_fin_tax_checklist', 'l3_fin_tax_by_year', 'l3_fin_tax_multi_year')
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = md5('cloudbaud|spoke|039_cbdc_spoke_taxes_unified_3l3|v1')
);
