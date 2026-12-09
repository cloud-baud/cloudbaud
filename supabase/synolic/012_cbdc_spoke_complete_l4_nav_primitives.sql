-- Additive, idempotent seed of complete canonical Level 4 (filter_nav_item) primitives for CloudBaud
-- plus full parent_id UUID and nav_contains relationship backfill across the entire menu tree.
-- Policies: nav.l4_filter_pane_binding + nav.default_finance_seed + nav.default_business_operations_seed +
--           nav.source_is_primitives + preserve_existing_content + idempotency_must_be_synolic_level

-- 1. Insert missing L4 filter_nav_item rows for every active Level 3 parent in cloudbaud
with desired_l4(nav_key, parent_id, name, route_slug, rank, landing_page) as (
  values
    -- Home Workspace (L3 -> L4)
    ('l4_home_dash',            'l3_home_overview',       'Executive Summary',      'summary',           10, '/home/overview/summary'),
    ('l4_home_quickstart',      'l3_home_overview',       'Quickstart',             'quickstart',        20, '/home/overview/quickstart'),
    ('l4_home_pinned',          'l3_home_overview',       'Pinned Items',           'pinned',            30, '/home/overview/pinned'),
    ('l4_home_act_all',         'l3_home_activity',       'All Activity',           'all',               10, '/home/activity/all'),
    ('l4_home_act_mentions',    'l3_home_activity',       'Mentions',               'mentions',          20, '/home/activity/mentions'),
    ('l4_home_act_alerts',      'l3_home_activity',       'Alerts',                 'alerts',            30, '/home/activity/alerts'),
    ('l4_home_tasks_all',       'l3_home_tasks',          'All Tasks',              'all',               10, '/home/tasks/all'),
    ('l4_home_tasks_open',      'l3_home_tasks',          'Open',                   'open',              20, '/home/tasks/open'),
    ('l4_home_tasks_assigned',  'l3_home_tasks',          'Assigned to Me',         'assigned',          30, '/home/tasks/assigned'),
    ('l4_home_tasks_completed', 'l3_home_tasks',          'Completed',              'completed',         40, '/home/tasks/completed'),

    -- Engineering Workspace (app_cloudbaud) & Infrastructure & SRE (app_infra)
    ('l4_dash_overview',        'l3_dashboard',           'Overview',               'overview',          10, '/engineering/cloudbaud/dashboard/overview'),
    ('l4_dash_metrics',         'l3_dashboard',           'Metrics',                'metrics',           20, '/engineering/cloudbaud/dashboard/metrics'),
    ('l4_dash_activity',        'l3_dashboard',           'Recent Activity',        'recent-activity',   30, '/engineering/cloudbaud/dashboard/recent-activity'),
    ('l4_srv_active',           'l3_services',            'Active Services',        'active',            10, '/engineering/cloudbaud/services/active'),
    ('l4_srv_deployments',      'l3_services',            'Cloud Deployments',      'deployments',       20, '/engineering/cloudbaud/services/deployments'),
    ('l4_srv_apigateway',       'l3_services',            'API Gateways',           'gateways',          30, '/engineering/cloudbaud/services/gateways'),
    ('l4_docs_specs',           'l3_documents',           'System Specs',           'specs',             10, '/engineering/cloudbaud/documents/specs'),
    ('l4_docs_blueprints',      'l3_documents',           'Architecture Blueprints','blueprints',        20, '/engineering/cloudbaud/documents/blueprints'),
    ('l4_docs_guidelines',      'l3_documents',           'Design Guidelines',      'guidelines',        30, '/engineering/cloudbaud/documents/guidelines'),
    ('l4_infra_obs_metrics',    'l3_infra_obs',           'Metrics',                'metrics',           10, '/infra-ops/observability/metrics'),
    ('l4_infra_obs_logs',       'l3_infra_obs',           'Logs',                   'logs',              20, '/infra-ops/observability/logs'),
    ('l4_infra_obs_traces',     'l3_infra_obs',           'Traces',                 'traces',            30, '/infra-ops/observability/traces'),
    ('l4_infra_inc_active',     'l3_infra_incidents',     'Active Incidents',       'active',            10, '/infra-ops/incidents/active'),
    ('l4_infra_inc_resolved',   'l3_infra_incidents',     'Resolved',               'resolved',          20, '/infra-ops/incidents/resolved'),
    ('l4_infra_inc_postmortems','l3_infra_incidents',     'Postmortems',            'postmortems',       30, '/infra-ops/incidents/postmortems'),
    ('l4_infra_rb_all',         'l3_infra_runbooks',      'All Runbooks',           'all',               10, '/infra-ops/runbooks/all'),
    ('l4_infra_rb_oncall',      'l3_infra_runbooks',      'On-Call',                'on-call',           20, '/infra-ops/runbooks/on-call'),
    ('l4_infra_rb_dr',          'l3_infra_runbooks',      'Disaster Recovery',      'disaster-recovery', 30, '/infra-ops/runbooks/disaster-recovery'),
    ('l4_infra_ai_all',         'l3_infra_ops_ai',        'All Agents',             'all',               10, '/agents/scope/infra-ops'),
    ('l4_infra_ai_runs',        'l3_infra_ops_ai',        'Recent Runs',            'runs',              20, '/agents/scope/infra-ops/runs'),
    ('l4_infra_ai_policies',    'l3_infra_ops_ai',        'Guardrails',             'policies',          30, '/agents/scope/infra-ops/policies'),

    -- Finance (ALL 15 L3s across Billing & Invoices, Accounting & Ledger, Taxes, Investments)
    ('l4_fin_sub_all',          'l3_subscriptions',       'All Plans',              'all',               10, '/finance/billing/subscriptions'),
    ('l4_fin_sub_active',       'l3_subscriptions',       'Active',                 'active',            20, '/finance/billing/subscriptions/active'),
    ('l4_fin_sub_trials',       'l3_subscriptions',       'Trials & Renewals',      'trials',            30, '/finance/billing/subscriptions/trials'),
    ('l4_fin_sub_churned',      'l3_subscriptions',       'Canceled',               'canceled',          40, '/finance/billing/subscriptions/canceled'),
    ('l4_fin_inv_all',          'l3_invoices',            'All Invoices',           'all',               10, '/finance/billing/invoices'),
    ('l4_fin_inv_open',         'l3_invoices',            'Open & Due',             'open',              20, '/finance/billing/invoices/open'),
    ('l4_fin_inv_paid',         'l3_invoices',            'Paid',                   'paid',              30, '/finance/billing/invoices/paid'),
    ('l4_fin_inv_overdue',      'l3_invoices',            'Overdue',                'overdue',           40, '/finance/billing/invoices/overdue'),
    ('l4_fin_agents_all',       'l3_fin_agents',          'All Finance Agents',     'all',               10, '/agents/domain/finance'),
    ('l4_fin_agents_runs',      'l3_fin_agents',          'Recent Runs',            'runs',              20, '/agents/domain/finance/runs'),
    ('l4_fin_agents_approvals', 'l3_fin_agents',          'Pending Approvals',      'approvals',         30, '/agents/domain/finance/approvals'),
    ('l4_fin_bk_all',           'l3_fin_bookkeeping',     'All Transactions',       'all',               10, '/finance/accounting/bookkeeping'),
    ('l4_fin_bk_uncategorized', 'l3_fin_bookkeeping',     'Uncategorized',          'uncategorized',     20, '/finance/accounting/bookkeeping/uncategorized'),
    ('l4_fin_bk_journal',       'l3_fin_bookkeeping',     'Journal Entries',        'journal',           30, '/finance/accounting/bookkeeping/journal'),
    ('l4_fin_bk_receipts',      'l3_fin_bookkeeping',     'Receipts & Docs',        'receipts',          40, '/finance/accounting/bookkeeping/receipts'),
    ('l4_fin_gl_coa',           'l3_fin_ledger',          'Chart of Accounts',      'chart-of-accounts', 10, '/finance/accounting/ledger/chart-of-accounts'),
    ('l4_fin_gl_trial',         'l3_fin_ledger',          'Trial Balance',          'trial-balance',     20, '/finance/accounting/ledger/trial-balance'),
    ('l4_fin_gl_pl',            'l3_fin_ledger',          'Profit & Loss',          'profit-loss',       30, '/finance/accounting/ledger/profit-loss'),
    ('l4_fin_gl_bs',            'l3_fin_ledger',          'Balance Sheet',          'balance-sheet',     40, '/finance/accounting/ledger/balance-sheet'),
    ('l4_fin_exp_all',          'l3_fin_expenses',        'All Expenses',           'all',               10, '/finance/accounting/expenses'),
    ('l4_fin_exp_pending',      'l3_fin_expenses',        'Pending Approval',       'pending',           20, '/finance/accounting/expenses/pending'),
    ('l4_fin_exp_vendors',      'l3_fin_expenses',        'By Vendor',              'vendors',           30, '/finance/accounting/expenses/vendors'),
    ('l4_fin_exp_reimburse',    'l3_fin_expenses',        'Reimbursements',         'reimbursements',    40, '/finance/accounting/expenses/reimbursements'),
    ('l4_fin_rec_bank',         'l3_fin_reconciliation',  'Bank Feeds',             'bank-feeds',        10, '/finance/accounting/reconciliation/bank-feeds'),
    ('l4_fin_rec_unmatched',    'l3_fin_reconciliation',  'Unmatched',              'unmatched',         20, '/finance/accounting/reconciliation/unmatched'),
    ('l4_fin_rec_closed',       'l3_fin_reconciliation',  'Closed Periods',         'closed-periods',    30, '/finance/accounting/reconciliation/closed-periods'),
    ('l4_fin_tax_fil_all',      'l3_fin_tax_filings',     'All Filings',            'all',               10, '/finance/taxes/filings'),
    ('l4_fin_tax_fil_fed',      'l3_fin_tax_filings',     'Federal',                'federal',           20, '/finance/taxes/filings/federal'),
    ('l4_fin_tax_fil_state',    'l3_fin_tax_filings',     'State & Local',          'state-local',       30, '/finance/taxes/filings/state-local'),
    ('l4_fin_tax_fil_sales',    'l3_fin_tax_filings',     'Sales & VAT',            'sales-vat',         40, '/finance/taxes/filings/sales-vat'),
    ('l4_fin_tax_est_current',  'l3_fin_tax_estimates',   'Current Year',           'current-year',      10, '/finance/taxes/estimates/current-year'),
    ('l4_fin_tax_est_upcoming', 'l3_fin_tax_estimates',   'Upcoming Due',           'upcoming',          20, '/finance/taxes/estimates/upcoming'),
    ('l4_fin_tax_est_paid',     'l3_fin_tax_estimates',   'Paid Vouchers',          'paid',              30, '/finance/taxes/estimates/paid'),
    ('l4_fin_tax_doc_all',      'l3_fin_tax_documents',   'All Documents',          'all',               10, '/finance/taxes/documents'),
    ('l4_fin_tax_doc_1099',     'l3_fin_tax_documents',   'W-2 & 1099s',            'w2-1099',           20, '/finance/taxes/documents/w2-1099'),
    ('l4_fin_tax_doc_k1',       'l3_fin_tax_documents',   'K-1 & Schedules',        'k1-schedules',      30, '/finance/taxes/documents/k1-schedules'),
    ('l4_fin_tax_doc_notices',  'l3_fin_tax_documents',   'Notices & Letters',      'notices',           40, '/finance/taxes/documents/notices'),
    ('l4_fin_tax_comp_deadlines','l3_fin_tax_compliance', 'Deadlines',              'deadlines',         10, '/finance/taxes/compliance/deadlines'),
    ('l4_fin_tax_comp_nexus',   'l3_fin_tax_compliance',  'Jurisdictions',          'jurisdictions',     20, '/finance/taxes/compliance/jurisdictions'),
    ('l4_fin_tax_comp_audit',   'l3_fin_tax_compliance',  'Audit Readiness',        'audit-ready',       30, '/finance/taxes/compliance/audit-ready'),
    ('l4_fin_inv_port_all',     'l3_fin_inv_portfolio',   'All Holdings',           'all',               10, '/finance/investments/portfolio'),
    ('l4_fin_inv_port_equities','l3_fin_inv_portfolio',   'Equities & ETFs',        'equities',          20, '/finance/investments/portfolio/equities'),
    ('l4_fin_inv_port_fixed',   'l3_fin_inv_portfolio',   'Fixed Income',           'fixed-income',      30, '/finance/investments/portfolio/fixed-income'),
    ('l4_fin_inv_port_private', 'l3_fin_inv_portfolio',   'Alternatives',           'alternatives',      40, '/finance/investments/portfolio/alternatives'),
    ('l4_fin_inv_brief_today',  'l3_fin_inv_briefing',    'Today',                  'today',             10, '/finance/investments/briefing/today'),
    ('l4_fin_inv_brief_watchlist','l3_fin_inv_briefing',  'Watchlist',              'watchlist',         20, '/finance/investments/briefing/watchlist'),
    ('l4_fin_inv_brief_alerts', 'l3_fin_inv_briefing',    'Market Alerts',          'alerts',            30, '/finance/investments/briefing/alerts'),
    ('l4_fin_inv_tr_cash',      'l3_fin_inv_treasury',    'Cash Accounts',          'cash-accounts',     10, '/finance/investments/treasury/cash-accounts'),
    ('l4_fin_inv_tr_tbills',    'l3_fin_inv_treasury',    'T-Bills & MMF',          'treasuries',        20, '/finance/investments/treasury/treasuries'),
    ('l4_fin_inv_tr_yield',     'l3_fin_inv_treasury',    'Yield & Maturity',       'yield-ladder',      30, '/finance/investments/treasury/yield-ladder'),
    ('l4_fin_inv_perf_returns', 'l3_fin_inv_performance', 'Returns & Benchmarks',   'returns',           10, '/finance/investments/performance/returns'),
    ('l4_fin_inv_perf_alloc',   'l3_fin_inv_performance', 'Asset Allocation',       'allocation',        20, '/finance/investments/performance/allocation'),
    ('l4_fin_inv_perf_taxlots', 'l3_fin_inv_performance', 'Tax Lots & Gains',       'tax-lots',          30, '/finance/investments/performance/tax-lots'),

    -- Sales & Marketing (ALL 3 L3s)
    ('l4_sales_pipe_all',       'l3_sales_pipeline',      'All Deals',              'all',               10, '/sales-marketing/growth-crm/pipeline'),
    ('l4_sales_pipe_open',      'l3_sales_pipeline',      'Open Pipeline',          'open',              20, '/sales-marketing/growth-crm/pipeline/open'),
    ('l4_sales_pipe_won',       'l3_sales_pipeline',      'Closed Won',             'closed-won',        30, '/sales-marketing/growth-crm/pipeline/closed-won'),
    ('l4_sales_pipe_forecast',  'l3_sales_pipeline',      'Forecast',               'forecast',          40, '/sales-marketing/growth-crm/pipeline/forecast'),
    ('l4_sales_camp_active',    'l3_sales_campaigns',     'Active Campaigns',       'active',            10, '/sales-marketing/growth-crm/campaigns/active'),
    ('l4_sales_camp_drafts',    'l3_sales_campaigns',     'Drafts',                 'drafts',            20, '/sales-marketing/growth-crm/campaigns/drafts'),
    ('l4_sales_camp_analytics', 'l3_sales_campaigns',     'Attribution & ROI',      'analytics',         30, '/sales-marketing/growth-crm/campaigns/analytics'),
    ('l4_sales_agents_all',     'l3_sales_agents',        'All Sales Agents',       'all',               10, '/agents/domain/sales-marketing'),
    ('l4_sales_agents_runs',    'l3_sales_agents',        'Recent Runs',            'runs',              20, '/agents/domain/sales-marketing/runs'),
    ('l4_sales_agents_outreach','l3_sales_agents',        'Outreach Queue',         'outreach',          30, '/agents/domain/sales-marketing/outreach'),

    -- Operations (ALL 25 L3s across 6 L2 domains)
    ('l4_ops_hr_dir_all',       'l3_ops_hr_directory',    'All People',             'all',               10, '/operations/hr/directory/all'),
    ('l4_ops_hr_dir_active',    'l3_ops_hr_directory',    'Active',                 'active',            20, '/operations/hr/directory/active'),
    ('l4_ops_hr_dir_org',       'l3_ops_hr_directory',    'Org Chart',              'org-chart',         30, '/operations/hr/directory/org-chart'),
    ('l4_ops_hr_rec_open',      'l3_ops_hr_recruiting',   'Open Roles',             'open-roles',        10, '/operations/hr/recruiting/open-roles'),
    ('l4_ops_hr_rec_candidates','l3_ops_hr_recruiting',   'Candidates',             'candidates',        20, '/operations/hr/recruiting/candidates'),
    ('l4_ops_hr_rec_offers',    'l3_ops_hr_recruiting',   'Offers',                 'offers',            30, '/operations/hr/recruiting/offers'),
    ('l4_ops_hr_onb_active',    'l3_ops_hr_onboarding',   'In Progress',            'in-progress',       10, '/operations/hr/onboarding/in-progress'),
    ('l4_ops_hr_onb_upcoming',  'l3_ops_hr_onboarding',   'Upcoming Starts',        'upcoming',          20, '/operations/hr/onboarding/upcoming'),
    ('l4_ops_hr_onb_completed', 'l3_ops_hr_onboarding',   'Completed',              'completed',         30, '/operations/hr/onboarding/completed'),
    ('l4_ops_hr_pay_runs',      'l3_ops_hr_payroll',      'Pay Runs',               'pay-runs',          10, '/operations/hr/payroll/pay-runs'),
    ('l4_ops_hr_pay_benefits',  'l3_ops_hr_payroll',      'Benefits',               'benefits',          20, '/operations/hr/payroll/benefits'),
    ('l4_ops_hr_pay_filings',   'l3_ops_hr_payroll',      'Payroll Filings',        'tax-filings',       30, '/operations/hr/payroll/tax-filings'),
    ('l4_ops_agents_all',       'l3_ops_agents',          'All Operations Agents',  'all',               10, '/agents/domain/operations'),
    ('l4_ops_agents_runs',      'l3_ops_agents',          'Recent Runs',            'runs',              20, '/agents/domain/operations/runs'),
    ('l4_ops_agents_approvals', 'l3_ops_agents',          'Approvals',              'approvals',         30, '/agents/domain/operations/approvals'),
    ('l4_ops_leg_con_active',   'l3_ops_legal_contracts', 'Active',                 'active',            10, '/operations/legal/contracts/active'),
    ('l4_ops_leg_con_review',   'l3_ops_legal_contracts', 'In Review',              'in-review',         20, '/operations/legal/contracts/in-review'),
    ('l4_ops_leg_con_renewals', 'l3_ops_legal_contracts', 'Renewals',               'renewals',          30, '/operations/legal/contracts/renewals'),
    ('l4_ops_leg_comp_controls','l3_ops_legal_compliance','Controls',               'controls',          10, '/operations/legal/compliance/controls'),
    ('l4_ops_leg_comp_audits',  'l3_ops_legal_compliance','Audits',                 'audits',            20, '/operations/legal/compliance/audits'),
    ('l4_ops_leg_comp_evidence','l3_ops_legal_compliance','Evidence',               'evidence',          30, '/operations/legal/compliance/evidence'),
    ('l4_ops_leg_gov_board',    'l3_ops_legal_governance','Board Minutes',          'board-minutes',     10, '/operations/legal/governance/board-minutes'),
    ('l4_ops_leg_gov_entities', 'l3_ops_legal_governance','Corporate Entities',     'entities',          20, '/operations/legal/governance/entities'),
    ('l4_ops_leg_gov_policies', 'l3_ops_legal_governance','Policies',               'policies',          30, '/operations/legal/governance/policies'),
    ('l4_ops_leg_ip_trademarks','l3_ops_legal_ip',        'Trademarks',             'trademarks',        10, '/operations/legal/ip/trademarks'),
    ('l4_ops_leg_ip_patents',   'l3_ops_legal_ip',        'Patents',                'patents',           20, '/operations/legal/ip/patents'),
    ('l4_ops_leg_ip_licenses',  'l3_ops_legal_ip',        'Licenses',               'licenses',          30, '/operations/legal/ip/licenses'),
    ('l4_ops_log_ship_transit', 'l3_ops_log_shipments',   'In Transit',             'in-transit',        10, '/operations/logistics/shipments/in-transit'),
    ('l4_ops_log_ship_pending', 'l3_ops_log_shipments',   'Pending Pickup',         'pending',           20, '/operations/logistics/shipments/pending'),
    ('l4_ops_log_ship_exceptions','l3_ops_log_shipments', 'Exceptions',             'exceptions',        30, '/operations/logistics/shipments/exceptions'),
    ('l4_ops_log_car_active',   'l3_ops_log_carriers',    'Active Carriers',        'active',            10, '/operations/logistics/carriers/active'),
    ('l4_ops_log_car_rates',    'l3_ops_log_carriers',    'Rate Cards',             'rates',             20, '/operations/logistics/carriers/rates'),
    ('l4_ops_log_car_sla',      'l3_ops_log_carriers',    'SLA Performance',        'sla',               30, '/operations/logistics/carriers/sla'),
    ('l4_ops_log_wh_sites',     'l3_ops_log_warehousing', 'Sites',                  'sites',             10, '/operations/logistics/warehousing/sites'),
    ('l4_ops_log_wh_inbound',   'l3_ops_log_warehousing', 'Inbound',                'inbound',           20, '/operations/logistics/warehousing/inbound'),
    ('l4_ops_log_wh_outbound',  'l3_ops_log_warehousing', 'Outbound',               'outbound',          30, '/operations/logistics/warehousing/outbound'),
    ('l4_ops_log_rt_active',    'l3_ops_log_routing',     'Active Routes',          'active-routes',     10, '/operations/logistics/routing/active-routes'),
    ('l4_ops_log_rt_fleet',     'l3_ops_log_routing',     'Fleet Status',           'fleet',             20, '/operations/logistics/routing/fleet'),
    ('l4_ops_log_rt_dispatch',  'l3_ops_log_routing',     'Dispatch Queue',         'dispatch',          30, '/operations/logistics/routing/dispatch'),
    ('l4_ops_sc_plan_forecast', 'l3_ops_sc_planning',     'Forecast',               'forecast',          10, '/operations/supply-chain/planning/forecast'),
    ('l4_ops_sc_plan_scenarios','l3_ops_sc_planning',     'Scenarios',              'scenarios',         20, '/operations/supply-chain/planning/scenarios'),
    ('l4_ops_sc_plan_capacity', 'l3_ops_sc_planning',     'Capacity',               'capacity',          30, '/operations/supply-chain/planning/capacity'),
    ('l4_ops_sc_sup_approved',  'l3_ops_sc_suppliers',    'Approved',               'approved',          10, '/operations/supply-chain/suppliers/approved'),
    ('l4_ops_sc_sup_onboarding','l3_ops_sc_suppliers',    'Onboarding',             'onboarding',        20, '/operations/supply-chain/suppliers/onboarding'),
    ('l4_ops_sc_sup_scorecards','l3_ops_sc_suppliers',    'Scorecards',             'scorecards',        30, '/operations/supply-chain/suppliers/scorecards'),
    ('l4_ops_sc_ful_open',      'l3_ops_sc_fulfillment',  'Open Orders',            'open-orders',       10, '/operations/supply-chain/fulfillment/open-orders'),
    ('l4_ops_sc_ful_backorders','l3_ops_sc_fulfillment',  'Backorders',             'backorders',        20, '/operations/supply-chain/fulfillment/backorders'),
    ('l4_ops_sc_ful_shipped',   'l3_ops_sc_fulfillment',  'Shipped',                'shipped',           30, '/operations/supply-chain/fulfillment/shipped'),
    ('l4_ops_sc_risk_alerts',   'l3_ops_sc_risk',         'Risk Alerts',            'alerts',            10, '/operations/supply-chain/risk/alerts'),
    ('l4_ops_sc_risk_tiers',    'l3_ops_sc_risk',         'Single-Source',          'single-source',     20, '/operations/supply-chain/risk/single-source'),
    ('l4_ops_sc_risk_mitigation','l3_ops_sc_risk',        'Mitigation Plans',       'mitigation',        30, '/operations/supply-chain/risk/mitigation'),
    ('l4_ops_inv_stk_all',      'l3_ops_inv_stock',       'All Stock',              'all',               10, '/operations/inventory/stock/all'),
    ('l4_ops_inv_stk_low',      'l3_ops_inv_stock',       'Low Stock',              'low-stock',         20, '/operations/inventory/stock/low-stock'),
    ('l4_ops_inv_stk_oos',      'l3_ops_inv_stock',       'Out of Stock',           'out-of-stock',      30, '/operations/inventory/stock/out-of-stock'),
    ('l4_ops_inv_sku_active',   'l3_ops_inv_skus',        'Active SKUs',            'active',            10, '/operations/inventory/skus/active'),
    ('l4_ops_inv_sku_bundles',  'l3_ops_inv_skus',        'Bundles & Kits',         'bundles',           20, '/operations/inventory/skus/bundles'),
    ('l4_ops_inv_sku_archived', 'l3_ops_inv_skus',        'Archived',               'archived',          30, '/operations/inventory/skus/archived'),
    ('l4_ops_inv_tr_open',      'l3_ops_inv_transfers',   'Open Transfers',         'open',              10, '/operations/inventory/transfers/open'),
    ('l4_ops_inv_tr_transit',   'l3_ops_inv_transfers',   'In Transit',             'in-transit',        20, '/operations/inventory/transfers/in-transit'),
    ('l4_ops_inv_tr_received',  'l3_ops_inv_transfers',   'Received',               'received',          30, '/operations/inventory/transfers/received'),
    ('l4_ops_inv_cnt_scheduled','l3_ops_inv_counts',      'Scheduled',              'scheduled',         10, '/operations/inventory/cycle-counts/scheduled'),
    ('l4_ops_inv_cnt_variance', 'l3_ops_inv_counts',      'Variances',              'variances',         20, '/operations/inventory/cycle-counts/variances'),
    ('l4_ops_inv_cnt_completed','l3_ops_inv_counts',      'Completed',              'completed',         30, '/operations/inventory/cycle-counts/completed'),
    ('l4_ops_proc_po_open',     'l3_ops_proc_po',         'Open POs',               'open',              10, '/operations/procurement/purchase-orders/open'),
    ('l4_ops_proc_po_approval', 'l3_ops_proc_po',         'Pending Approval',       'pending-approval',  20, '/operations/procurement/purchase-orders/pending-approval'),
    ('l4_ops_proc_po_closed',   'l3_ops_proc_po',         'Closed',                 'closed',            30, '/operations/procurement/purchase-orders/closed'),
    ('l4_ops_proc_ven_active',  'l3_ops_proc_vendors',    'Active Vendors',         'active',            10, '/operations/procurement/vendors/active'),
    ('l4_ops_proc_ven_preferred','l3_ops_proc_vendors',   'Preferred',              'preferred',         20, '/operations/procurement/vendors/preferred'),
    ('l4_ops_proc_ven_contracts','l3_ops_proc_vendors',   'Agreements',             'contracts',         30, '/operations/procurement/vendors/contracts'),
    ('l4_ops_proc_rfq_open',    'l3_ops_proc_rfq',        'Open RFQs',              'open-bids',         10, '/operations/procurement/rfq/open-bids'),
    ('l4_ops_proc_rfq_eval',    'l3_ops_proc_rfq',        'Evaluating',             'evaluating',        20, '/operations/procurement/rfq/evaluating'),
    ('l4_ops_proc_rfq_awarded', 'l3_ops_proc_rfq',        'Awarded',                'awarded',           30, '/operations/procurement/rfq/awarded'),
    ('l4_ops_proc_rec_expected','l3_ops_proc_receiving',  'Expected Deliveries',    'expected',          10, '/operations/procurement/receiving/expected'),
    ('l4_ops_proc_rec_inspected','l3_ops_proc_receiving', 'Inspected',              'inspected',         20, '/operations/procurement/receiving/inspected'),
    ('l4_ops_proc_rec_discrepancies','l3_ops_proc_receiving','Discrepancies',       'discrepancies',     30, '/operations/procurement/receiving/discrepancies')
)
insert into saas.entities (app_slug, entity_type, slug, name, parent_id, status, is_active, data)
select
  'cloudbaud',
  'nav_item',
  d.nav_key,
  d.name,
  p.id,
  'ACTIVE',
  true,
  jsonb_build_object(
    'kind', 'filter_nav_item',
    'nav_key', d.nav_key,
    'slug', d.route_slug,
    'label', d.name,
    'level', 4,
    'rank', d.rank,
    'roles', coalesce(p.data->'roles', jsonb_build_array('app_admin', 'sys_admin', 'client_admin', 'architect')),
    'parent_id', d.parent_id,
    'landing_page', d.landing_page
  )
from desired_l4 d
join saas.entities p
  on p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.is_active = true
  and (p.data->>'level')::int = 3
  and coalesce(nullif(p.data->>'nav_key', ''), p.slug) = d.parent_id
where not exists (
  select 1
  from saas.entities e
  where e.app_slug = 'cloudbaud'
    and e.entity_type = 'nav_item'
    and (e.slug = d.nav_key or e.data->>'nav_key' = d.nav_key)
);

-- 2. Dynamic L4 filter items for any scoped Engineering app AI L3 (e.g. l3_cloudbaud_ai)
with app_ai_l3 as (
  select
    p.id as parent_uuid,
    coalesce(nullif(p.data->>'nav_key', ''), p.slug) as parent_key,
    coalesce(nullif(p.data->>'landing_page', ''), '/agents/scope/cloudbaud') as base_lp,
    coalesce(p.data->'roles', jsonb_build_array('app_admin', 'sys_admin', 'architect')) as roles
  from saas.entities p
  where p.app_slug = 'cloudbaud'
    and p.entity_type = 'nav_item'
    and p.is_active = true
    and (p.data->>'level')::int = 3
    and p.slug ~ '^l3_.*_ai$'
    and coalesce(nullif(p.data->>'nav_key', ''), p.slug) <> 'l3_infra_ops_ai'
),
ai_l4_templates(suffix, name, route_slug, rank, path_tail) as (
  values
    ('all',   'All Agents',  'all',   10, ''),
    ('runs',  'Recent Runs', 'runs',  20, '/runs'),
    ('tools', 'MCP & Tools', 'tools', 30, '/tools')
)
insert into saas.entities (app_slug, entity_type, slug, name, parent_id, status, is_active, data)
select
  'cloudbaud',
  'nav_item',
  replace(a.parent_key, 'l3_', 'l4_') || '_' || t.suffix,
  t.name,
  a.parent_uuid,
  'ACTIVE',
  true,
  jsonb_build_object(
    'kind', 'filter_nav_item',
    'nav_key', replace(a.parent_key, 'l3_', 'l4_') || '_' || t.suffix,
    'slug', t.route_slug,
    'label', t.name,
    'level', 4,
    'rank', t.rank,
    'roles', a.roles,
    'parent_id', a.parent_key,
    'landing_page', a.base_lp || t.path_tail
  )
from app_ai_l3 a
cross join ai_l4_templates t
where not exists (
  select 1
  from saas.entities e
  where e.app_slug = 'cloudbaud'
    and e.entity_type = 'nav_item'
    and (e.slug = replace(a.parent_key, 'l3_', 'l4_') || '_' || t.suffix
      or e.data->>'nav_key' = replace(a.parent_key, 'l3_', 'l4_') || '_' || t.suffix)
);

-- 3. Backfill parent_id UUID column across ALL active hierarchical CloudBaud nav_item entities
update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.is_active = true
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.is_active = true
  and c.data->>'parent_id' is not null
  and coalesce(nullif(p.data->>'nav_key', ''), p.slug) = c.data->>'parent_id'
  and c.parent_id is distinct from p.id;

-- 4. Backfill ALL missing nav_contains edges in saas.relationships for cloudbaud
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
    'source', '012_cbdc_spoke_complete_l4_nav_primitives'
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
  and c.data->>'parent_id' is not null
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;

-- 5. Append deterministic idempotent audit event to saas.events
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'nav_seed.l4_tree_completed',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'nav_seed',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy', 'nav.l4_filter_pane_binding',
    'source', '012_cbdc_spoke_complete_l4_nav_primitives',
    'operation_key', 'nav_seed:cloudbaud:l4_complete:v1',
    'attempt_key', 'nav_seed:cloudbaud:l4_complete:v1:apply',
    'event_key', 'nav_seed:cloudbaud:l4_complete:v1:event'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'nav_seed:cloudbaud:l4_complete:v1'
);
