-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Canonical Synolic L1-L4 Navigation Tree
-- Generated directly from SDP buildDefaultProvisionedNavTree('CloudBaud', 'cloudbaud')
-- Nodes: 86 (L1: 5, L2: 13, L3: 49, L4: 19)
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- Operation Key: 49b0552298326796a6fbcf44e70afd09
-- ==============================================================================

begin;

-- 1. Upsert all canonical nav_item entities into saas.entities
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  ('cloudbaud', 'nav_item', 'hub_home', 'Home', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"hub_home","slug":"/","label":"Home","level":1,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":null,"landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'app_home_portal', 'Home Workspace', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_home_portal","slug":"home","label":"Home Workspace","level":2,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"hub_home","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_home_overview', 'Overview', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_home_overview","slug":"overview","label":"Overview","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_home_portal","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_home_activity', 'Activity', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_home_activity","slug":"activity","label":"Activity","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_home_portal","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_home_tasks', 'Tasks', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_home_tasks","slug":"tasks","label":"Tasks","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_home_portal","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'hub_engineering', 'Engineering', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"hub_engineering","slug":"engineering","label":"Engineering","level":1,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":null,"landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'app_cloudbaud', 'CloudBaud', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_cloudbaud","slug":"cloudbaud","label":"CloudBaud","level":2,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"hub_engineering","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_dashboard', 'Dashboard', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_dashboard","slug":"dashboard","label":"Dashboard","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_cloudbaud","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_services', 'Services', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_services","slug":"services","label":"Services","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_cloudbaud","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_documents', 'Documents', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_documents","slug":"documents","label":"Documents","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_cloudbaud","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_cloudbaud_ai', 'AI', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_cloudbaud_ai","slug":"ai","label":"AI","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_cloudbaud","landing_page":"/agents/scope/cloudbaud"}'::jsonb),
  ('cloudbaud', 'nav_item', 'app_infra', 'Infrastructure & SRE', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_infra","slug":"infra-ops","label":"Infrastructure & SRE","level":2,"rank":20,"roles":["app_admin","sys_admin","architect"],"parent_id":"hub_engineering","landing_page":"/infrastructure"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_infra_obs', 'Observability', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_infra_obs","slug":"observability","label":"Observability","level":3,"rank":10,"roles":["app_admin","sys_admin","architect"],"parent_id":"app_infra","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_infra_incidents', 'Incident Response', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_infra_incidents","slug":"incidents","label":"Incident Response","level":3,"rank":20,"roles":["app_admin","sys_admin","architect"],"parent_id":"app_infra","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_infra_runbooks', 'Runbooks', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_infra_runbooks","slug":"runbooks","label":"Runbooks","level":3,"rank":30,"roles":["app_admin","sys_admin","architect"],"parent_id":"app_infra","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_infra_audit', 'Audit', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_infra_audit","slug":"audit","label":"Audit","level":3,"rank":40,"roles":["app_admin","sys_admin","architect"],"parent_id":"app_infra","landing_page":"/infra-ops/audit"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_audit_all', 'All', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_audit_all","slug":"all","label":"All","level":4,"rank":10,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_infra_audit","landing_page":"/infra-ops/audit"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_audit_theme', 'Theme', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_audit_theme","slug":"theme","label":"Theme","level":4,"rank":20,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_infra_audit","landing_page":"/infra-ops/audit/theme"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_audit_typography', 'Typography', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_audit_typography","slug":"typography","label":"Typography","level":4,"rank":30,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_infra_audit","landing_page":"/infra-ops/audit/typography"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_audit_layout', 'Layout', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_audit_layout","slug":"layout","label":"Layout","level":4,"rank":40,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_infra_audit","landing_page":"/infra-ops/audit/layout"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_audit_modals', 'Modals & UX', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_audit_modals","slug":"modals-ux","label":"Modals & UX","level":4,"rank":50,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_infra_audit","landing_page":"/infra-ops/audit/modals-ux"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_audit_nav', 'Nav & Blueprints', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_audit_nav","slug":"nav-blueprints","label":"Nav & Blueprints","level":4,"rank":60,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_infra_audit","landing_page":"/infra-ops/audit/nav-blueprints"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_infra_ops_ai', 'AI', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_infra_ops_ai","slug":"ai","label":"AI","level":3,"rank":50,"roles":["app_admin","sys_admin","architect"],"parent_id":"app_infra","landing_page":"/agents/scope/infra-ops"}'::jsonb),
  ('cloudbaud', 'nav_item', 'app_ai_agents', 'AI & Agents', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_ai_agents","slug":"ai-agents","label":"AI & Agents","level":2,"rank":30,"roles":["app_admin","sys_admin","architect"],"parent_id":"hub_engineering","landing_page":"/agents/registry"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ai_registry', 'Agent Registry', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ai_registry","slug":"registry","label":"Agent Registry","level":3,"rank":10,"roles":["app_admin","sys_admin","architect"],"parent_id":"app_ai_agents","landing_page":"/agents/registry"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_reg_all', 'All Agents', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_reg_all","slug":"all","label":"All Agents","level":4,"rank":10,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_registry","landing_page":"/agents/registry"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_reg_exec', 'Executive & Governance', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_reg_exec","slug":"executive","label":"Executive & Governance","level":4,"rank":20,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_registry","landing_page":"/agents/registry/executive"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_reg_apps', 'App Agents', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_reg_apps","slug":"app-agents","label":"App Agents","level":4,"rank":30,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_registry","landing_page":"/agents/registry/app-agents"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_reg_workflows', 'Workflow & Automation', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_reg_workflows","slug":"workflows","label":"Workflow & Automation","level":4,"rank":40,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_registry","landing_page":"/agents/registry/workflows"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ai_runs', 'Orchestration & Runs', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ai_runs","slug":"runs","label":"Orchestration & Runs","level":3,"rank":20,"roles":["app_admin","sys_admin","architect"],"parent_id":"app_ai_agents","landing_page":"/agents/runs"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_runs_all', 'All Runs', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_runs_all","slug":"all","label":"All Runs","level":4,"rank":10,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_runs","landing_page":"/agents/runs"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_runs_checkpoints', 'LangGraph Checkpoints', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_runs_checkpoints","slug":"checkpoints","label":"LangGraph Checkpoints","level":4,"rank":20,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_runs","landing_page":"/agents/runs/checkpoints"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_runs_events', 'Agent Events', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_runs_events","slug":"events","label":"Agent Events","level":4,"rank":30,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_runs","landing_page":"/agents/runs/events"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ai_models', 'Models & MCP', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ai_models","slug":"models-mcp","label":"Models & MCP","level":3,"rank":30,"roles":["app_admin","sys_admin","architect"],"parent_id":"app_ai_agents","landing_page":"/agents/models-mcp"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_models_all', 'All Providers', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_models_all","slug":"all","label":"All Providers","level":4,"rank":10,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_models","landing_page":"/agents/models-mcp"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_models_llm', 'LLM Models', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_models_llm","slug":"llms","label":"LLM Models","level":4,"rank":20,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_models","landing_page":"/agents/models-mcp/llms"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_models_mcp', 'MCP Servers', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_models_mcp","slug":"mcp","label":"MCP Servers","level":4,"rank":30,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_models","landing_page":"/agents/models-mcp/mcp"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ai_guardrails', 'Guardrails & Evals', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ai_guardrails","slug":"guardrails","label":"Guardrails & Evals","level":3,"rank":40,"roles":["app_admin","sys_admin","architect"],"parent_id":"app_ai_agents","landing_page":"/agents/guardrails"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_guard_all', 'All Policies', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_guard_all","slug":"all","label":"All Policies","level":4,"rank":10,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_guardrails","landing_page":"/agents/guardrails"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_guard_enforcer', 'Enforcer Policies', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_guard_enforcer","slug":"enforcer","label":"Enforcer Policies","level":4,"rank":20,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_guardrails","landing_page":"/agents/guardrails/enforcer"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_ai_guard_security', 'Security & Identity', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ai_guard_security","slug":"security","label":"Security & Identity","level":4,"rank":30,"roles":["app_admin","sys_admin","architect"],"parent_id":"l3_ai_guardrails","landing_page":"/agents/guardrails/security"}'::jsonb),
  ('cloudbaud', 'nav_item', 'hub_finance', 'Finance', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"hub_finance","slug":"finance","label":"Finance","level":1,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":null,"landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'app_billing', 'Billing & Invoices', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_billing","slug":"billing","label":"Billing & Invoices","level":2,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_finance","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_subscriptions', 'Subscriptions', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_subscriptions","slug":"subscriptions","label":"Subscriptions","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_billing","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_invoices', 'Invoices', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_invoices","slug":"invoices","label":"Invoices","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_billing","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_fin_agents', 'Agents', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_fin_agents","slug":"agents","label":"Agents","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_billing","landing_page":"/agents/domain/finance"}'::jsonb),
  ('cloudbaud', 'nav_item', 'app_accounting', 'Accounting & Ledger', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_accounting","slug":"accounting","label":"Accounting & Ledger","level":2,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_finance","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_fin_ledger', 'General Ledger', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_fin_ledger","slug":"ledger","label":"General Ledger","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_accounting","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_fin_expenses', 'Expenses', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_fin_expenses","slug":"expenses","label":"Expenses","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_accounting","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'hub_sales', 'Sales & Marketing', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"hub_sales","slug":"sales-marketing","label":"Sales & Marketing","level":1,"rank":40,"roles":["app_admin","sys_admin"],"parent_id":null,"landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'app_crm', 'Growth & CRM', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_crm","slug":"growth-crm","label":"Growth & CRM","level":2,"rank":10,"roles":["app_admin","sys_admin"],"parent_id":"hub_sales","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_sales_pipeline', 'Pipeline & Deals', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_sales_pipeline","slug":"pipeline","label":"Pipeline & Deals","level":3,"rank":10,"roles":["app_admin","sys_admin"],"parent_id":"app_crm","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_sales_campaigns', 'Campaigns', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_sales_campaigns","slug":"campaigns","label":"Campaigns","level":3,"rank":20,"roles":["app_admin","sys_admin"],"parent_id":"app_crm","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_sales_agents', 'Agents', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_sales_agents","slug":"agents","label":"Agents","level":3,"rank":30,"roles":["app_admin","sys_admin"],"parent_id":"app_crm","landing_page":"/agents/domain/sales-marketing"}'::jsonb),
  ('cloudbaud', 'nav_item', 'hub_operations', 'Operations', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"hub_operations","slug":"operations","label":"Operations","level":1,"rank":50,"roles":["app_admin","sys_admin","client_admin"],"parent_id":null,"landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'ops_hr', 'HR & People', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"ops_hr","slug":"hr","label":"HR & People","level":2,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_operations","landing_page":"/operations/hr"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_hr_directory', 'Employee Directory', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_hr_directory","slug":"directory","label":"Employee Directory","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_hr","landing_page":"/operations/hr/directory"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_hr_recruiting', 'Recruiting & Hiring', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_hr_recruiting","slug":"recruiting","label":"Recruiting & Hiring","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_hr","landing_page":"/operations/hr/recruiting"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_hr_onboarding', 'Onboarding', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_hr_onboarding","slug":"onboarding","label":"Onboarding","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_hr","landing_page":"/operations/hr/onboarding"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_hr_payroll', 'Payroll & Benefits', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_hr_payroll","slug":"payroll","label":"Payroll & Benefits","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_hr","landing_page":"/operations/hr/payroll"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_agents', 'Agents', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_agents","slug":"agents","label":"Agents","level":3,"rank":50,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_hr","landing_page":"/agents/domain/operations"}'::jsonb),
  ('cloudbaud', 'nav_item', 'ops_legal', 'Legal & Compliance', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"ops_legal","slug":"legal","label":"Legal & Compliance","level":2,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_operations","landing_page":"/operations/legal"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_legal_contracts', 'Contracts & NDAs', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_legal_contracts","slug":"contracts","label":"Contracts & NDAs","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_legal","landing_page":"/operations/legal/contracts"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_legal_compliance', 'Compliance & Audits', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_legal_compliance","slug":"compliance","label":"Compliance & Audits","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_legal","landing_page":"/operations/legal/compliance"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_legal_governance', 'Corporate Governance', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_legal_governance","slug":"governance","label":"Corporate Governance","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_legal","landing_page":"/operations/legal/governance"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_legal_ip', 'Intellectual Property', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_legal_ip","slug":"ip","label":"Intellectual Property","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_legal","landing_page":"/operations/legal/ip"}'::jsonb),
  ('cloudbaud', 'nav_item', 'ops_logistics', 'Logistics', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"ops_logistics","slug":"logistics","label":"Logistics","level":2,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_operations","landing_page":"/operations/logistics"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_log_shipments', 'Shipments', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_log_shipments","slug":"shipments","label":"Shipments","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_logistics","landing_page":"/operations/logistics/shipments"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_log_carriers', 'Carriers & Freight', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_log_carriers","slug":"carriers","label":"Carriers & Freight","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_logistics","landing_page":"/operations/logistics/carriers"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_log_warehousing', 'Warehousing', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_log_warehousing","slug":"warehousing","label":"Warehousing","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_logistics","landing_page":"/operations/logistics/warehousing"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_log_routing', 'Fleet & Routing', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_log_routing","slug":"routing","label":"Fleet & Routing","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_logistics","landing_page":"/operations/logistics/routing"}'::jsonb),
  ('cloudbaud', 'nav_item', 'ops_supply_chain', 'Supply Chain', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"ops_supply_chain","slug":"supply-chain","label":"Supply Chain","level":2,"rank":40,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_operations","landing_page":"/operations/supply-chain"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_sc_planning', 'Demand Planning', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_sc_planning","slug":"planning","label":"Demand Planning","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_supply_chain","landing_page":"/operations/supply-chain/planning"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_sc_suppliers', 'Suppliers', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_sc_suppliers","slug":"suppliers","label":"Suppliers","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_supply_chain","landing_page":"/operations/supply-chain/suppliers"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_sc_fulfillment', 'Order Fulfillment', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_sc_fulfillment","slug":"fulfillment","label":"Order Fulfillment","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_supply_chain","landing_page":"/operations/supply-chain/fulfillment"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_sc_risk', 'Risk & Resilience', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_sc_risk","slug":"risk","label":"Risk & Resilience","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_supply_chain","landing_page":"/operations/supply-chain/risk"}'::jsonb),
  ('cloudbaud', 'nav_item', 'ops_inventory', 'Inventory Management', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"ops_inventory","slug":"inventory","label":"Inventory Management","level":2,"rank":50,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_operations","landing_page":"/operations/inventory"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_inv_stock', 'Stock Levels', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_inv_stock","slug":"stock","label":"Stock Levels","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_inventory","landing_page":"/operations/inventory/stock"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_inv_skus', 'SKUs & Catalog', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_inv_skus","slug":"skus","label":"SKUs & Catalog","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_inventory","landing_page":"/operations/inventory/skus"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_inv_transfers', 'Stock Transfers', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_inv_transfers","slug":"transfers","label":"Stock Transfers","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_inventory","landing_page":"/operations/inventory/transfers"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_inv_counts', 'Cycle Counts', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_inv_counts","slug":"cycle-counts","label":"Cycle Counts","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_inventory","landing_page":"/operations/inventory/cycle-counts"}'::jsonb),
  ('cloudbaud', 'nav_item', 'ops_procurement', 'Procurement', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"ops_procurement","slug":"procurement","label":"Procurement","level":2,"rank":60,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_operations","landing_page":"/operations/procurement"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_proc_po', 'Purchase Orders', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_proc_po","slug":"purchase-orders","label":"Purchase Orders","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_procurement","landing_page":"/operations/procurement/purchase-orders"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_proc_vendors', 'Vendors', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_proc_vendors","slug":"vendors","label":"Vendors","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_procurement","landing_page":"/operations/procurement/vendors"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_proc_rfq', 'RFQs & Bids', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_proc_rfq","slug":"rfq","label":"RFQs & Bids","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_procurement","landing_page":"/operations/procurement/rfq"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l3_ops_proc_receiving', 'Receiving', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_proc_receiving","slug":"receiving","label":"Receiving","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_procurement","landing_page":"/operations/procurement/receiving"}'::jsonb)
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data;

-- 2. Mirror parent_id UUID column on saas.entities for graph integrity
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_home_portal' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_home' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_home_overview' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_home_portal' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_home_activity' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_home_portal' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_home_tasks' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_home_portal' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_cloudbaud' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_engineering' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_dashboard' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_cloudbaud' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_services' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_cloudbaud' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_documents' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_cloudbaud' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_cloudbaud_ai' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_cloudbaud' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_infra' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_engineering' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_infra_obs' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_infra' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_infra_incidents' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_infra' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_infra_runbooks' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_infra' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_infra_audit' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_infra' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_all' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_theme' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_typography' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_layout' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_modals' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_nav' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_infra_ops_ai' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_infra' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_ai_agents' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_engineering' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ai_registry' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_ai_agents' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_reg_all' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_registry' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_reg_exec' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_registry' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_reg_apps' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_registry' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_reg_workflows' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_registry' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ai_runs' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_ai_agents' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_runs_all' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_runs' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_runs_checkpoints' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_runs' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_runs_events' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_runs' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ai_models' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_ai_agents' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_models_all' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_models' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_models_llm' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_models' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_models_mcp' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_models' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ai_guardrails' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_ai_agents' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_guard_all' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_guardrails' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_guard_enforcer' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_guardrails' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_guard_security' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_guardrails' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_billing' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_finance' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_subscriptions' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_billing' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_invoices' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_billing' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_fin_agents' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_billing' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_accounting' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_finance' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_fin_ledger' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_accounting' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_fin_expenses' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_accounting' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_crm' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_sales' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_sales_pipeline' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_crm' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_sales_campaigns' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_crm' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_sales_agents' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_crm' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_hr' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_hr_directory' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_hr' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_hr_recruiting' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_hr' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_hr_onboarding' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_hr' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_hr_payroll' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_hr' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_agents' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_hr' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_legal' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_legal_contracts' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_legal' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_legal_compliance' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_legal' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_legal_governance' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_legal' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_legal_ip' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_legal' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_logistics' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_log_shipments' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_logistics' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_log_carriers' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_logistics' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_log_warehousing' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_logistics' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_log_routing' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_logistics' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_supply_chain' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_sc_planning' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_supply_chain' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_sc_suppliers' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_supply_chain' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_sc_fulfillment' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_supply_chain' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_sc_risk' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_supply_chain' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_inventory' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_inv_stock' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_inventory' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_inv_skus' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_inventory' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_inv_transfers' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_inventory' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_inv_counts' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_inventory' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_procurement' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_proc_po' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_procurement' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_proc_vendors' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_procurement' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_proc_rfq' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_procurement' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_proc_receiving' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_procurement' and c.parent_id is distinct from p.id;

-- 3. Upsert nav_contains edges into saas.relationships
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_home","child_nav_key":"app_home_portal","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_home_portal'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_home'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_home_portal","child_nav_key":"l3_home_overview","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_home_overview'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_home_portal'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_home_portal","child_nav_key":"l3_home_activity","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_home_activity'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_home_portal'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_home_portal","child_nav_key":"l3_home_tasks","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_home_tasks'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_home_portal'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_engineering","child_nav_key":"app_cloudbaud","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_cloudbaud'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_engineering'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_cloudbaud","child_nav_key":"l3_dashboard","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_dashboard'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_cloudbaud'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_cloudbaud","child_nav_key":"l3_services","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_services'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_cloudbaud'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_cloudbaud","child_nav_key":"l3_documents","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_documents'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_cloudbaud'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_cloudbaud","child_nav_key":"l3_cloudbaud_ai","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_cloudbaud_ai'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_cloudbaud'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_engineering","child_nav_key":"app_infra","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_infra'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_engineering'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_infra","child_nav_key":"l3_infra_obs","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_infra_obs'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_infra'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_infra","child_nav_key":"l3_infra_incidents","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_infra_incidents'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_infra'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_infra","child_nav_key":"l3_infra_runbooks","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_infra_runbooks'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_infra'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_infra","child_nav_key":"l3_infra_audit","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_infra_audit'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_infra'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_infra_audit","child_nav_key":"l4_audit_all","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_all'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_infra_audit","child_nav_key":"l4_audit_theme","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_theme'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_infra_audit","child_nav_key":"l4_audit_typography","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_typography'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_infra_audit","child_nav_key":"l4_audit_layout","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_layout'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_infra_audit","child_nav_key":"l4_audit_modals","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_modals'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_infra_audit","child_nav_key":"l4_audit_nav","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_audit_nav'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_infra_audit'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_infra","child_nav_key":"l3_infra_ops_ai","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_infra_ops_ai'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_infra'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_engineering","child_nav_key":"app_ai_agents","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_ai_agents'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_engineering'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_ai_agents","child_nav_key":"l3_ai_registry","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ai_registry'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_ai_agents'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_registry","child_nav_key":"l4_ai_reg_all","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_reg_all'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_registry'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_registry","child_nav_key":"l4_ai_reg_exec","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_reg_exec'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_registry'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_registry","child_nav_key":"l4_ai_reg_apps","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_reg_apps'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_registry'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_registry","child_nav_key":"l4_ai_reg_workflows","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_reg_workflows'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_registry'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_ai_agents","child_nav_key":"l3_ai_runs","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ai_runs'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_ai_agents'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_runs","child_nav_key":"l4_ai_runs_all","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_runs_all'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_runs'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_runs","child_nav_key":"l4_ai_runs_checkpoints","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_runs_checkpoints'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_runs'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_runs","child_nav_key":"l4_ai_runs_events","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_runs_events'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_runs'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_ai_agents","child_nav_key":"l3_ai_models","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ai_models'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_ai_agents'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_models","child_nav_key":"l4_ai_models_all","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_models_all'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_models'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_models","child_nav_key":"l4_ai_models_llm","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_models_llm'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_models'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_models","child_nav_key":"l4_ai_models_mcp","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_models_mcp'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_models'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_ai_agents","child_nav_key":"l3_ai_guardrails","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ai_guardrails'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_ai_agents'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_guardrails","child_nav_key":"l4_ai_guard_all","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_guard_all'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_guardrails'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_guardrails","child_nav_key":"l4_ai_guard_enforcer","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_guard_enforcer'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_guardrails'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"l3_ai_guardrails","child_nav_key":"l4_ai_guard_security","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_ai_guard_security'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'l3_ai_guardrails'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_finance","child_nav_key":"app_billing","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_billing'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_finance'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_billing","child_nav_key":"l3_subscriptions","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_subscriptions'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_billing'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_billing","child_nav_key":"l3_invoices","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_invoices'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_billing'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_billing","child_nav_key":"l3_fin_agents","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_fin_agents'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_billing'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_finance","child_nav_key":"app_accounting","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_accounting'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_finance'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_accounting","child_nav_key":"l3_fin_ledger","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_fin_ledger'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_accounting'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_accounting","child_nav_key":"l3_fin_expenses","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_fin_expenses'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_accounting'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_sales","child_nav_key":"app_crm","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_crm'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_sales'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_crm","child_nav_key":"l3_sales_pipeline","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_sales_pipeline'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_crm'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_crm","child_nav_key":"l3_sales_campaigns","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_sales_campaigns'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_crm'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"app_crm","child_nav_key":"l3_sales_agents","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_sales_agents'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_crm'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_operations","child_nav_key":"ops_hr","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_hr'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_hr","child_nav_key":"l3_ops_hr_directory","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_hr_directory'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_hr'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_hr","child_nav_key":"l3_ops_hr_recruiting","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_hr_recruiting'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_hr'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_hr","child_nav_key":"l3_ops_hr_onboarding","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_hr_onboarding'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_hr'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_hr","child_nav_key":"l3_ops_hr_payroll","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_hr_payroll'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_hr'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_hr","child_nav_key":"l3_ops_agents","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_agents'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_hr'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_operations","child_nav_key":"ops_legal","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_legal'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_legal","child_nav_key":"l3_ops_legal_contracts","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_legal_contracts'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_legal'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_legal","child_nav_key":"l3_ops_legal_compliance","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_legal_compliance'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_legal'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_legal","child_nav_key":"l3_ops_legal_governance","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_legal_governance'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_legal'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_legal","child_nav_key":"l3_ops_legal_ip","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_legal_ip'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_legal'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_operations","child_nav_key":"ops_logistics","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_logistics'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_logistics","child_nav_key":"l3_ops_log_shipments","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_log_shipments'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_logistics'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_logistics","child_nav_key":"l3_ops_log_carriers","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_log_carriers'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_logistics'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_logistics","child_nav_key":"l3_ops_log_warehousing","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_log_warehousing'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_logistics'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_logistics","child_nav_key":"l3_ops_log_routing","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_log_routing'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_logistics'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_operations","child_nav_key":"ops_supply_chain","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_supply_chain'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_supply_chain","child_nav_key":"l3_ops_sc_planning","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_sc_planning'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_supply_chain'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_supply_chain","child_nav_key":"l3_ops_sc_suppliers","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_sc_suppliers'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_supply_chain'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_supply_chain","child_nav_key":"l3_ops_sc_fulfillment","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_sc_fulfillment'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_supply_chain'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_supply_chain","child_nav_key":"l3_ops_sc_risk","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_sc_risk'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_supply_chain'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_operations","child_nav_key":"ops_inventory","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_inventory'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_inventory","child_nav_key":"l3_ops_inv_stock","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_inv_stock'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_inventory'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_inventory","child_nav_key":"l3_ops_inv_skus","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_inv_skus'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_inventory'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_inventory","child_nav_key":"l3_ops_inv_transfers","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_inv_transfers'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_inventory'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_inventory","child_nav_key":"l3_ops_inv_counts","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_inv_counts'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_inventory'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_operations","child_nav_key":"ops_procurement","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'ops_procurement'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_operations'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_procurement","child_nav_key":"l3_ops_proc_po","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_proc_po'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_procurement'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_procurement","child_nav_key":"l3_ops_proc_vendors","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_proc_vendors'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_procurement'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_procurement","child_nav_key":"l3_ops_proc_rfq","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_proc_rfq'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_procurement'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"ops_procurement","child_nav_key":"l3_ops_proc_receiving","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l3_ops_proc_receiving'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'ops_procurement'
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true;

-- 4. Append idempotent audit event to saas.events
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select 'cloudbaud', 'app', 'cloudbaud', 'nav_seed.canonical_tree_applied', 'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'nav_seed',
    'app_domain', 'cloudbaud.com',
    'source', 'buildDefaultProvisionedNavTree',
    'node_count', 86,
    'l1_keys', '["hub_home","hub_engineering","hub_finance","hub_sales","hub_operations"]'::jsonb,
    'run_id', '2026-12-01-cloudbaud-nav-standardize',
    'operation_key', '49b0552298326796a6fbcf44e70afd09',
    'attempt_key', '0ca0f406165a13ec66b31d1419b0342b',
    'event_key', '5a9f8ccb104a39ed111ccdaa6d82c9c2',
    'impersonated_as', 'admin@cloudbaud.com',
    'impersonated_by', 'synolic.factory',
    'impersonation_reason', 'standardize_cloudbaud_nav_tree'
  )
where not exists (
  select 1 from saas.events where payload->>'event_key' = '5a9f8ccb104a39ed111ccdaa6d82c9c2'
);

commit;
