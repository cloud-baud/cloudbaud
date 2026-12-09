-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) — Align Finance & Real Estate Governance Policies
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- Policies: nav.source_is_primitives, nav.default_finance_seed, nav.l4_filter_pane_binding,
--           finance.asset_classification, preserve_existing_content,
--           idempotency_must_be_synolic_level, events.immutable_append_only
-- ==============================================================================

begin;

-- 1. Upsert aligned Finance & Real Estate policies in udm.policies for cloudbaud
insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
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

-- 2. Append deterministic idempotent audit event to udm.events
insert into udm.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'policy.finance_real_estate_updated',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'placement', 'option_a_under_investments',
    'policies_updated', jsonb_build_array('nav.default_finance_seed', 'nav.l4_filter_pane_binding', 'finance.asset_classification'),
    'source', '015_cbdc_hub_finance_real_estate_policies',
    'run_id', '2026-12-03-cloudbaud-investments-re',
    'operation_key', '86f9bb01c28ff43f1f98a88dcd69410b',
    'attempt_key', '5684fe260255e00e88e85fc14ab9d4a9',
    'event_key', '02a1c9909daf5bc439b1f2243c679511'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = '86f9bb01c28ff43f1f98a88dcd69410b'
);

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
