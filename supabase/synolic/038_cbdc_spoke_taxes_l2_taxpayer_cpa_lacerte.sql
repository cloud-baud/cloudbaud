-- Consolidate Finance -> Taxes (L2) to a single canonical L2 ("Taxes") with 3 lean L3 items:
--   1. Taxpayer Prep (Me)     (/finance/taxes/taxpayer)
--   2. David / Lacerte (CPA)  (/finance/taxes/cpa-lacerte)
--   3. 1040 Workbench         (/finance/taxes/workbench)
-- Soft-archives duplicate app_tax L2 subtree and legacy generic Taxes L3/L4 placeholders (never DELETE).
-- Re-parents all l4_tax_year_<YYYY> nodes under l3_fin_tax_workbench.
-- Policies: nav.source_is_primitives, preserve_existing_content, idempotency_must_be_synolic_level.

-- 1. Soft-archive duplicate app_tax L2 and its L3/L4 subtree + deactivate their nav_contains edges
update saas.entities
set is_active = false,
    status = 'ARCHIVED',
    updated_at = now()
where app_slug = 'cloudbaud'
  and entity_type = 'nav_item'
  and is_active = true
  and coalesce(nullif(data->>'nav_key', ''), slug) in (
    'app_tax',
    'l3_fin_tax_profiles', 'l3_fin_tax_returns', 'l3_fin_tax_notices',
    'l4_fin_tax_prof_all', 'l4_fin_tax_prof_us', 'l4_fin_tax_prof_in',
    'l4_fin_tax_ret_all', 'l4_fin_tax_ret_draft', 'l4_fin_tax_ret_filed',
    'l4_fin_tax_not_all', 'l4_fin_tax_not_open', 'l4_fin_tax_not_closed'
  );

-- 2. Soft-archive old generic L3/L4 placeholders under app_taxes
update saas.entities
set is_active = false,
    status = 'ARCHIVED',
    updated_at = now()
where app_slug = 'cloudbaud'
  and entity_type = 'nav_item'
  and is_active = true
  and coalesce(nullif(data->>'nav_key', ''), slug) in (
    'l3_fin_tax_filings', 'l3_fin_tax_estimates', 'l3_fin_tax_documents', 'l3_fin_tax_compliance',
    'l4_fin_tax_fil_all', 'l4_fin_tax_fil_fed', 'l4_fin_tax_fil_state', 'l4_fin_tax_fil_sales',
    'l4_fin_tax_fil_submitted', 'l4_fin_tax_fil_accepted',
    'l4_fin_tax_est_current', 'l4_fin_tax_est_upcoming', 'l4_fin_tax_est_paid',
    'l4_fin_tax_doc_all', 'l4_fin_tax_doc_1099', 'l4_fin_tax_doc_sources', 'l4_fin_tax_doc_k1', 'l4_fin_tax_doc_notices',
    'l4_fin_tax_comp_deadlines', 'l4_fin_tax_comp_nexus', 'l4_fin_tax_comp_audit'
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

-- 3. Update app_taxes L2 landing_page and roles
update saas.entities
set name = 'Taxes',
    status = 'ACTIVE',
    is_active = true,
    data = coalesce(data, '{}'::jsonb) || jsonb_build_object(
      'kind', 'app_nav_item',
      'nav_key', 'app_taxes',
      'slug', 'taxes',
      'label', 'Taxes',
      'level', 2,
      'rank', 30,
      'parent_id', 'hub_finance',
      'landing_page', '/finance/taxes/taxpayer',
      'roles', jsonb_build_array('app_admin', 'sys_admin', 'client_admin', 'accountant', 'cpa_external')
    ),
    updated_at = now()
where app_slug = 'cloudbaud'
  and entity_type = 'nav_item'
  and coalesce(nullif(data->>'nav_key', ''), slug) = 'app_taxes';

-- 4. Upsert the 3 lean L3 items + L4 filters under app_taxes
with specs(nav_key, label, route_slug, level, rank, parent_key, landing_page, kind) as (
  values
    ('l3_fin_tax_taxpayer',    'Taxpayer Prep (Me)',      'taxpayer',    3, 10, 'app_taxes',             '/finance/taxes/taxpayer',                        'left_nav_item'),
    ('l3_fin_tax_cpa_lacerte', 'David / Lacerte (CPA)',   'cpa-lacerte', 3, 20, 'app_taxes',             '/finance/taxes/cpa-lacerte',                     'left_nav_item'),
    ('l3_fin_tax_workbench',   '1040 Workbench',          'workbench',   3, 30, 'app_taxes',             '/finance/taxes/workbench',                       'left_nav_item'),

    ('l4_tax_tp_all',          'All Items',               'all',         4, 10, 'l3_fin_tax_taxpayer',   '/finance/taxes/taxpayer',                        'filter_nav_item'),
    ('l4_tax_tp_missing',      'Missing / To Upload',     'missing',     4, 20, 'l3_fin_tax_taxpayer',   '/finance/taxes/taxpayer?filter=missing',         'filter_nav_item'),
    ('l4_tax_tp_ready',        'Ready for David',         'ready',       4, 30, 'l3_fin_tax_taxpayer',   '/finance/taxes/taxpayer?filter=ready_for_cpa',   'filter_nav_item'),
    ('l4_tax_tp_action',       'Open Q&A / Sign-Off',     'signoff',     4, 40, 'l3_fin_tax_taxpayer',   '/finance/taxes/taxpayer?filter=needs_action',    'filter_nav_item'),

    ('l4_tax_cpa_all',         'All Lacerte Screens',     'all',         4, 10, 'l3_fin_tax_cpa_lacerte','/finance/taxes/cpa-lacerte',                     'filter_nav_item'),
    ('l4_tax_cpa_ready',       'Ready to Key In',         'ready-to-key',4, 20, 'l3_fin_tax_cpa_lacerte','/finance/taxes/cpa-lacerte?filter=ready_to_key', 'filter_nav_item'),
    ('l4_tax_cpa_entered',     'Entered in Lacerte',      'in-lacerte',  4, 30, 'l3_fin_tax_cpa_lacerte','/finance/taxes/cpa-lacerte?filter=entered_lacerte','filter_nav_item'),
    ('l4_tax_cpa_reconciled',  'Reconciled & E-File',     'reconciled',  4, 40, 'l3_fin_tax_cpa_lacerte','/finance/taxes/cpa-lacerte?filter=reconciled',   'filter_nav_item')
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

-- 5. Re-parent existing l4_tax_year_* nodes to l3_fin_tax_workbench
update saas.entities c
set parent_id = wb.id,
    status = 'ACTIVE',
    is_active = true,
    data = coalesce(c.data, '{}'::jsonb) || jsonb_build_object(
      'parent_id', 'l3_fin_tax_workbench',
      'roles', jsonb_build_array('app_admin', 'sys_admin', 'client_admin', 'accountant', 'cpa_external'),
      'landing_page', '/finance/taxes/workbench?year=' || coalesce(nullif(c.data->>'slug', ''), c.name)
    ),
    updated_at = now()
from saas.entities wb
where wb.app_slug = 'cloudbaud'
  and wb.entity_type = 'nav_item'
  and wb.slug = 'l3_fin_tax_workbench'
  and c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug like 'l4_tax_year_%'
  and c.is_active = true;

-- 6. Link parent_id UUIDs for all new L3/L4 nodes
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
    'l3_fin_tax_taxpayer', 'l3_fin_tax_cpa_lacerte', 'l3_fin_tax_workbench',
    'l4_tax_tp_all', 'l4_tax_tp_missing', 'l4_tax_tp_ready', 'l4_tax_tp_action',
    'l4_tax_cpa_all', 'l4_tax_cpa_ready', 'l4_tax_cpa_entered', 'l4_tax_cpa_reconciled'
  )
  and c.parent_id is distinct from p.id;

-- 7. Upsert nav_contains edges for the new Taxes L3/L4 subtree and year L4s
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
    'source', '038_cbdc_spoke_taxes_l2_taxpayer_cpa_lacerte'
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
      'l3_fin_tax_taxpayer', 'l3_fin_tax_cpa_lacerte', 'l3_fin_tax_workbench',
      'l4_tax_tp_all', 'l4_tax_tp_missing', 'l4_tax_tp_ready', 'l4_tax_tp_action',
      'l4_tax_cpa_all', 'l4_tax_cpa_ready', 'l4_tax_cpa_entered', 'l4_tax_cpa_reconciled'
    )
    or c.slug like 'l4_tax_year_%'
  )
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
set is_active = true,
    metadata = excluded.metadata;

-- 8. Append deterministic idempotent audit event to saas.events
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'nav_item',
  'app_taxes',
  'nav_seed.taxes_l2_taxpayer_cpa_lacerte_applied',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|038_cbdc_spoke_taxes_l2_taxpayer_cpa_lacerte|v1'),
    'l2_key', 'app_taxes',
    'l3_keys', jsonb_build_array('l3_fin_tax_taxpayer', 'l3_fin_tax_cpa_lacerte', 'l3_fin_tax_workbench')
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = md5('cloudbaud|spoke|038_cbdc_spoke_taxes_l2_taxpayer_cpa_lacerte|v1')
);
