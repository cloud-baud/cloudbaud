-- Additive, idempotent seed of canonical 4-domain Finance L2/L3 nav_item primitives for CloudBaud:
--   - Billing & Invoices (Subscriptions, Invoices, Agents)
--   - Accounting & Ledger (Bookkeeping, General Ledger, Expenses, Reconciliation)
--   - Taxes (Tax Filings, Quarterly Estimates, Tax Documents, Compliance & Calendar)
--   - Investments (Portfolio & Holdings, Daily Briefing, Cash & Treasury, Performance & Allocation)
-- Policies: nav.default_finance_seed + nav.source_is_primitives + preserve_existing_content + idempotency_must_be_synolic_level
-- Safe to re-run: inserts only missing nav_item entities, updates NULL/stale UUID parent_id links,
-- inserts missing nav_contains edges in saas.relationships, and appends one idempotent saas.events record.

with desired_finance_nodes(nav_key, parent_id, name, route_slug, level, rank, landing_page, kind) as (
  values
    ('hub_finance',            null,              'Finance',                    'finance',        1, 30, null,                              'hub_item'),
    ('app_billing',            'hub_finance',     'Billing & Invoices',         'billing',        2, 10, '/finance/billing',                'app_nav_item'),
    ('l3_subscriptions',       'app_billing',     'Subscriptions',              'subscriptions',  3, 10, '/finance/billing/subscriptions',  'left_nav_item'),
    ('l3_invoices',            'app_billing',     'Invoices',                   'invoices',       3, 20, '/finance/billing/invoices',       'left_nav_item'),
    ('l3_fin_agents',          'app_billing',     'Agents',                     'agents',         3, 30, '/agents/domain/finance',          'left_nav_item'),
    ('app_accounting',         'hub_finance',     'Accounting & Ledger',        'accounting',     2, 20, '/finance/accounting',             'app_nav_item'),
    ('l3_fin_bookkeeping',     'app_accounting',  'Bookkeeping',                'bookkeeping',    3,  5, '/finance/accounting/bookkeeping', 'left_nav_item'),
    ('l3_fin_ledger',          'app_accounting',  'General Ledger',             'ledger',         3, 10, '/finance/accounting/ledger',      'left_nav_item'),
    ('l3_fin_expenses',        'app_accounting',  'Expenses',                   'expenses',       3, 20, '/finance/accounting/expenses',    'left_nav_item'),
    ('l3_fin_reconciliation',  'app_accounting',  'Reconciliation',             'reconciliation', 3, 30, '/finance/accounting/reconciliation','left_nav_item'),
    ('app_taxes',              'hub_finance',     'Taxes',                      'taxes',          2, 30, '/finance/taxes',                  'app_nav_item'),
    ('l3_fin_tax_filings',     'app_taxes',       'Tax Filings',                'filings',        3, 10, '/finance/taxes/filings',          'left_nav_item'),
    ('l3_fin_tax_estimates',   'app_taxes',       'Quarterly Estimates',        'estimates',      3, 20, '/finance/taxes/estimates',        'left_nav_item'),
    ('l3_fin_tax_documents',   'app_taxes',       'Tax Documents',              'documents',      3, 30, '/finance/taxes/documents',        'left_nav_item'),
    ('l3_fin_tax_compliance',  'app_taxes',       'Compliance & Calendar',      'compliance',     3, 40, '/finance/taxes/compliance',       'left_nav_item'),
    ('app_investments',        'hub_finance',     'Investments',                'investments',    2, 40, '/finance/investments',            'app_nav_item'),
    ('l3_fin_inv_portfolio',   'app_investments', 'Portfolio & Holdings',       'portfolio',      3, 10, '/finance/investments/portfolio',  'left_nav_item'),
    ('l3_fin_inv_briefing',    'app_investments', 'Daily Briefing',             'briefing',       3, 20, '/finance/investments/briefing',   'left_nav_item'),
    ('l3_fin_inv_treasury',    'app_investments', 'Cash & Treasury',            'treasury',       3, 30, '/finance/investments/treasury',   'left_nav_item'),
    ('l3_fin_inv_performance', 'app_investments', 'Performance & Allocation',   'performance',    3, 40, '/finance/investments/performance','left_nav_item')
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
from desired_finance_nodes d
where not exists (
  select 1
  from saas.entities e
  where e.app_slug = 'cloudbaud'
    and e.entity_type = 'nav_item'
    and (e.slug = d.nav_key or e.data->>'nav_key' = d.nav_key)
);

-- Link UUID parent_id column for Finance nav_item entities where missing or different
update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.is_active = true
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.is_active = true
  and (p.slug = c.data->>'parent_id' or p.data->>'nav_key' = c.data->>'parent_id')
  and coalesce(nullif(c.data->>'nav_key', ''), c.slug) in (
    'app_billing', 'l3_subscriptions', 'l3_invoices', 'l3_fin_agents',
    'app_accounting', 'l3_fin_bookkeeping', 'l3_fin_ledger', 'l3_fin_expenses', 'l3_fin_reconciliation',
    'app_taxes', 'l3_fin_tax_filings', 'l3_fin_tax_estimates', 'l3_fin_tax_documents', 'l3_fin_tax_compliance',
    'app_investments', 'l3_fin_inv_portfolio', 'l3_fin_inv_briefing', 'l3_fin_inv_treasury', 'l3_fin_inv_performance'
  )
  and c.parent_id is distinct from p.id;

-- Insert missing canonical nav_contains edges in saas.relationships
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
    'source', '011_cbdc_spoke_finance_nav_primitives'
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
  and coalesce(nullif(c.data->>'nav_key', ''), c.slug) in (
    'app_billing', 'l3_subscriptions', 'l3_invoices', 'l3_fin_agents',
    'app_accounting', 'l3_fin_bookkeeping', 'l3_fin_ledger', 'l3_fin_expenses', 'l3_fin_reconciliation',
    'app_taxes', 'l3_fin_tax_filings', 'l3_fin_tax_estimates', 'l3_fin_tax_documents', 'l3_fin_tax_compliance',
    'app_investments', 'l3_fin_inv_portfolio', 'l3_fin_inv_briefing', 'l3_fin_inv_treasury', 'l3_fin_inv_performance'
  )
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;

-- Append deterministic idempotent audit event to saas.events
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'nav_seed.finance_tree_applied',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'nav_seed',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy', 'nav.default_finance_seed',
    'source', '011_cbdc_spoke_finance_nav_primitives',
    'operation_key', 'nav_seed:cloudbaud:finance:v1',
    'attempt_key', 'nav_seed:cloudbaud:finance:v1:apply',
    'event_key', 'nav_seed:cloudbaud:finance:v1:event',
    'l2_keys', jsonb_build_array('app_billing', 'app_accounting', 'app_taxes', 'app_investments')
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'nav_seed:cloudbaud:finance:v1'
);
