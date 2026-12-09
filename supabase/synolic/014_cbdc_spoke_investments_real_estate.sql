-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Real Estate under Finance -> Investments (Option A)
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- Policies: nav.source_is_primitives, nav.default_finance_seed, nav.l4_filter_pane_binding,
--           finance.asset_classification, preserve_existing_content,
--           idempotency_must_be_synolic_level, events.immutable_append_only
-- ==============================================================================

begin;

-- 1. Insert missing Real Estate L3 and L4 nav_item primitives into saas.entities
with desired_nodes(nav_key, parent_id, name, route_slug, level, rank, landing_page, kind) as (
  values
    ('l3_fin_inv_real_estate',    'app_investments',       'Real Estate',         'real-estate', 3, 50, '/finance/investments/real-estate',            'left_nav_item'),
    ('l4_fin_inv_re_all',         'l3_fin_inv_real_estate','All Properties',      'all',         4, 10, '/finance/investments/real-estate',            'filter_nav_item'),
    ('l4_fin_inv_re_rentals',     'l3_fin_inv_real_estate','Rental Properties',   'rentals',     4, 20, '/finance/investments/real-estate/rentals',    'filter_nav_item'),
    ('l4_fin_inv_re_mortgages',   'l3_fin_inv_real_estate','Mortgages & Debt',    'mortgages',   4, 30, '/finance/investments/real-estate/mortgages',  'filter_nav_item'),
    ('l4_fin_inv_re_valuations',  'l3_fin_inv_real_estate','Valuations & Equity', 'valuations',  4, 40, '/finance/investments/real-estate/valuations', 'filter_nav_item'),
    ('l4_fin_inv_port_real_estate','l3_fin_inv_portfolio', 'Real Estate',         'real-estate', 4, 35, '/finance/investments/portfolio/real-estate',  'filter_nav_item')
)
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
select
  'cloudbaud',
  'nav_item',
  d.nav_key,
  d.name,
  'ACTIVE',
  true,
  jsonb_build_object(
    'kind', d.kind,
    'nav_key', d.nav_key,
    'slug', d.route_slug,
    'label', d.name,
    'level', d.level,
    'rank', d.rank,
    'roles', jsonb_build_array('app_admin', 'sys_admin', 'client_admin'),
    'parent_id', d.parent_id,
    'landing_page', d.landing_page
  )
from desired_nodes d
where not exists (
  select 1
  from saas.entities e
  where e.app_slug = 'cloudbaud'
    and e.entity_type = 'nav_item'
    and (e.slug = d.nav_key or e.data->>'nav_key' = d.nav_key)
);

-- 2. Backfill parent_id UUID column on saas.entities for the new Real Estate nav_items
update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.is_active = true
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.is_active = true
  and coalesce(nullif(p.data->>'nav_key', ''), p.slug) = c.data->>'parent_id'
  and coalesce(nullif(c.data->>'nav_key', ''), c.slug) in (
    'l3_fin_inv_real_estate',
    'l4_fin_inv_re_all',
    'l4_fin_inv_re_rentals',
    'l4_fin_inv_re_mortgages',
    'l4_fin_inv_re_valuations',
    'l4_fin_inv_port_real_estate'
  )
  and c.parent_id is distinct from p.id;

-- 3. Insert missing nav_contains edges in saas.relationships for the new Real Estate nav_items
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'cloudbaud',
  p.id,
  c.id,
  'nav_contains',
  jsonb_build_object(
    'kind', 'nav_contains',
    'parent_key', c.data->>'parent_id',
    'child_key', coalesce(nullif(c.data->>'nav_key', ''), c.slug),
    'level', (c.data->>'level')::int,
    'app_domain', 'cloudbaud.com',
    'source', '014_cbdc_spoke_investments_real_estate'
  ),
  true
from saas.entities c
join saas.entities p
  on p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.is_active = true
  and coalesce(nullif(p.data->>'nav_key', ''), p.slug) = c.data->>'parent_id'
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.is_active = true
  and coalesce(nullif(c.data->>'nav_key', ''), c.slug) in (
    'l3_fin_inv_real_estate',
    'l4_fin_inv_re_all',
    'l4_fin_inv_re_rentals',
    'l4_fin_inv_re_mortgages',
    'l4_fin_inv_re_valuations',
    'l4_fin_inv_port_real_estate'
  )
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;

-- 4. Upsert Finance & Navigation governance policies in saas.policies
insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'nav.default_finance_seed',
  'provisioning',
  '{
    "description": "Finance L1-L4 menu tree in Spoke saas.entities (nav_item) and saas.relationships (nav_contains) with four L2 domains (Billing & Invoices, Accounting & Ledger, Taxes, Investments) where Real Estate is classified under Finance -> Investments (Option A) with zero hardcoded UI menus.",
    "app_domain": "cloudbaud.com",
    "finance_domains": ["Billing & Invoices", "Accounting & Ledger", "Taxes", "Investments"],
    "accounting_l3_items": ["Bookkeeping", "General Ledger", "Expenses", "Reconciliation"],
    "taxes_l3_items": ["Tax Filings", "Quarterly Estimates", "Tax Documents", "Compliance & Calendar"],
    "investments_l3_items": ["Portfolio & Holdings", "Daily Briefing", "Cash & Treasury", "Performance & Allocation", "Real Estate"],
    "portfolio_l4_items": ["All Holdings", "Equities & ETFs", "Fixed Income", "Real Estate", "Alternatives"],
    "real_estate_l4_items": ["All Properties", "Rental Properties", "Mortgages & Debt", "Valuations & Equity"],
    "real_estate_placement": "option_a_under_investments",
    "hydrated_from": "saas.entities(entity_type=nav_item)",
    "forbid_hardcoded_ui_nav": true
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'nav.l4_filter_pane_binding',
  'navigation',
  '{
    "description": "Every active L3 nav_item must seed canonical L4 filter_nav_item children in Spoke saas.entities paired with nav_contains edges in saas.relationships, hydrated strictly from Supabase with zero hardcoded UI menus.",
    "app_domain": "cloudbaud.com",
    "require_l4_for_all_l3": true,
    "hydrated_from": "saas.entities(entity_type=nav_item)",
    "relationship_type": "nav_contains",
    "forbid_hardcoded_ui_nav": true,
    "forbid_custom_l4_bypass_sidebar": true,
    "required_data_fields": ["kind", "nav_key", "level", "rank", "parent_id", "landing_page"]
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'finance.asset_classification',
  'finance_governance',
  '{
    "description": "Real estate (income/rental properties and personal real assets) is classified as an investment/real asset class under Finance -> Investments (app_investments), hydrated strictly from Supabase primitives with zero hardcoded menus or property arrays, with tax reporting links to Finance -> Taxes.",
    "app_domain": "cloudbaud.com",
    "real_estate_parent_domain": "hub_finance",
    "real_estate_parent_app": "app_investments",
    "real_estate_l3_nav_key": "l3_fin_inv_real_estate",
    "real_estate_portfolio_l4_nav_key": "l4_fin_inv_port_real_estate",
    "asset_subtypes": {
      "rental_property": {"classification": "investment_income_asset", "tax_schedule": "Schedule E"},
      "primary_residence": {"classification": "personal_real_asset", "tax_schedule": "Schedule A"}
    },
    "data_source": "supabase_primitives_only",
    "forbid_hardcoded_ui_nav": true,
    "forbid_hardcoded_properties": true
  }'::jsonb,
  true
)
on conflict (app_slug, policy_type) do update
  set scope = excluded.scope,
      rule = excluded.rule,
      is_active = true;

-- 5. Append deterministic idempotent audit event to saas.events
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'nav_seed.investments_real_estate_applied',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'nav_seed',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'placement', 'option_a_under_investments',
    'policies_updated', jsonb_build_array('nav.default_finance_seed', 'nav.l4_filter_pane_binding', 'finance.asset_classification'),
    'nav_keys', jsonb_build_array(
      'l3_fin_inv_real_estate',
      'l4_fin_inv_re_all',
      'l4_fin_inv_re_rentals',
      'l4_fin_inv_re_mortgages',
      'l4_fin_inv_re_valuations',
      'l4_fin_inv_port_real_estate'
    ),
    'source', '014_cbdc_spoke_investments_real_estate',
    'run_id', '2026-12-03-cloudbaud-investments-re',
    'operation_key', '1ec44b19bf5bbb92d7659893a80d6512',
    'attempt_key', '2583604f942b35c4040059dbb354f215',
    'event_key', 'd32d43b1b5d98b3c9819b5564e014ad0'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = '1ec44b19bf5bbb92d7659893a80d6512'
);

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
