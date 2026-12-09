-- ==============================================================================
-- cbdc-spoke · Federal Tax Prep 2D Agent Matrix (1 Orchestrator + 10 Year + 11 Form 1040 Item)
-- Policy: ai.agent_registry_and_control_plane + preserve_existing_content + stop_on_conflict
-- Mode: APPLY (strictly additive, idempotent, zero DDL, no public.* references)
-- Persists all 22 agents in saas.entities (entity_type = 'agent'), links them
--   via saas.relationships (owns_agent, orchestrates_agent), stores rules in
--   saas.policies + finance.policies, and appends an idempotent audit event in saas.events.
-- ==============================================================================

do $$
declare
  v_app_id  uuid;
  v_orch_id uuid;
  v_op_key  text := encode(extensions.digest('cloudbaud|spoke|004_finance_tax_agents|v1', 'sha256'), 'hex');
begin
  select id into v_app_id
  from saas.entities
  where app_slug = 'cloudbaud' and entity_type = 'app' and slug = 'cloudbaud'
  limit 1;

  if v_app_id is null then
    raise exception 'cloudbaud app entity missing in saas.entities (run 001_saas_spoke.sql first)';
  end if;

  -- ----------------------------------------------------------------------------
  -- 1. Department Orchestrator (1)
  -- ----------------------------------------------------------------------------
  insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
  values (
    'cloudbaud',
    'agent',
    'cbdc-federal-tax-orchestrator',
    'Federal Tax Prep Orchestrator',
    'ACTIVE',
    true,
    '{
      "agent_name": "Federal Tax Prep Orchestrator",
      "repo_name": "cloudbaud.com",
      "app_slug_ref": "cloudbaud",
      "domain": "Finance",
      "department": "Federal Taxes",
      "category": "Tax Orchestrator",
      "role_tier": "department_orchestrator",
      "scope_axis": "department",
      "runtime": "langgraph",
      "model_provider": "anthropic/google/ollama",
      "model_name": "policy-routed",
      "file_path": ".agent/agents/federal_tax_orchestrator.md",
      "status": "ACTIVE",
      "owner": "jish.nath@cloudbaud.com",
      "description": "Department-wide Federal Tax Prep Orchestrator coordinating vertical Tax-Year subagents (2017-2026) and horizontal Form 1040 Item subagents across carryforwards, documents, and CPA/spouse review.",
      "mcp_servers": ["synolic-hub", "supabase"],
      "guardrails": ["no_pii_ssn_dob", "human_approval_required", "append_only_events", "soft_archive_only"]
    }'::jsonb
  )
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_orch_id
  from saas.entities
  where app_slug = 'cloudbaud' and entity_type = 'agent' and slug = 'cbdc-federal-tax-orchestrator'
  limit 1;

  -- ----------------------------------------------------------------------------
  -- 2. Tax-Year Subagents (10, covering 2017-2026)
  -- ----------------------------------------------------------------------------
  with year_specs(tax_year, year_status, mfj_std_ded, nonemp_form, cap_gain_line, salt_cap, qbi_active, verify_irs_pub, notes) as (
    values
      (2017, 'REFERENCE',    12700, '1099-MISC Box 7', '13',         null::int, false, false, 'Pre-TCJA golden baseline return (David Rumsey CPA).'),
      (2018, 'READY',        24000, '1099-MISC Box 7', '13 (Sch 1)', 10000,     true,  false, 'First TCJA tax year; QBI 199A and $10k SALT cap introduced.'),
      (2019, 'ACTIVE_FOCUS', 24400, '1099-MISC Box 7', '6',          10000,     true,  false, 'Active 2019 MFJ return prep shared with Deepika (spouse) and David Rumsey (CPA).'),
      (2020, 'READY',        24800, '1099-NEC',        '7',          10000,     true,  false, '1099-NEC replaces 1099-MISC Box 7; Form 1040 capital gains moves to Line 7.'),
      (2021, 'READY',        25100, '1099-NEC',        '7',          10000,     true,  false, 'MFJ return year; verify recovery/child tax credit reconciliations if applicable.'),
      (2022, 'READY',        25900, '1099-NEC',        '7',          10000,     true,  false, 'Includes Olympic Court (CAD) and Cherry Crest rental reviews.'),
      (2023, 'READY',        27700, '1099-NEC',        '7',          10000,     true,  false, 'MFJ tax year 2023.'),
      (2024, 'READY',        29200, '1099-NEC',        '7',          10000,     true,  false, 'MFJ tax year 2024.'),
      (2025, 'READY',        30000, '1099-NEC',        '7',          40000,     true,  true,  'Verify enacted IRS Rev. Proc. / OBBBA standard deduction and SALT cap rules before filing.'),
      (2026, 'READY',        null::int, '1099-NEC',    '7',          40000,     true,  true,  'Current planning year; verify IRS inflation-adjusted thresholds prior to filing.')
  )
  insert into saas.entities (app_slug, entity_type, slug, name, parent_id, status, is_active, data)
  select
    'cloudbaud',
    'agent',
    'cbdc-tax-year-' || y.tax_year::text,
    'Federal Tax Year ' || y.tax_year::text || ' Subagent',
    v_orch_id,
    'ACTIVE',
    true,
    jsonb_build_object(
      'agent_name', 'Federal Tax Year ' || y.tax_year::text || ' Subagent',
      'repo_name', 'cloudbaud.com',
      'app_slug_ref', 'cloudbaud',
      'domain', 'Finance',
      'department', 'Federal Taxes',
      'category', 'Tax Year Subagent',
      'role_tier', 'year_subagent',
      'scope_axis', 'year',
      'runtime', 'langgraph',
      'model_provider', 'anthropic/google/ollama',
      'model_name', 'policy-routed',
      'file_path', '.agent/agents/tax_year_subagent.md',
      'status', 'ACTIVE',
      'owner', 'jish.nath@cloudbaud.com',
      'description', 'Vertical tax-year specialist owning Form 1040 assembly, year-specific IRS form/line rules, document completeness, and draft-vs-CPA variance for tax year ' || y.tax_year::text || '.',
      'mcp_servers', jsonb_build_array('synolic-hub', 'supabase'),
      'guardrails', jsonb_build_array('no_pii_ssn_dob', 'human_approval_required', 'append_only_events', 'soft_archive_only'),
      'tax_year', y.tax_year,
      'year_status', y.year_status,
      'irs_rules', jsonb_build_object(
        'mfj_standard_deduction', y.mfj_std_ded,
        'nonemployee_comp_form', y.nonemp_form,
        'capital_gains_1040_line', y.cap_gain_line,
        'salt_cap', y.salt_cap,
        'qbi_active', y.qbi_active,
        'verify_irs_pub', y.verify_irs_pub,
        'notes', y.notes
      )
    )
  from year_specs y
  on conflict (app_slug, entity_type, slug) do nothing;

  -- ----------------------------------------------------------------------------
  -- 3. Form 1040 Item Subagents (11, horizontal across all years)
  -- ----------------------------------------------------------------------------
  with item_specs(slug, name, item_key, forms, lines_2019, lines_2020_plus, tracks_carryforwards, properties, description) as (
    values
      (
        'cbdc-tax-1040-w2-wages',
        'Form 1040 · Wages & Salaries (W-2)',
        'w2_wages',
        '["1040"]'::jsonb,
        '["1"]'::jsonb,
        '["1a","1z"]'::jsonb,
        '[]'::jsonb,
        '[]'::jsonb,
        'Horizontal specialist across 2017-2026 for Form W-2 Box 1 taxable wages, employer reconciliation, and spouse/taxpayer wage attribution.'
      ),
      (
        'cbdc-tax-1040-interest-dividends',
        'Form 1040 · Interest & Dividends (Sch B)',
        'interest_dividends',
        '["1040","SCHB"]'::jsonb,
        '["2a","2b","3a","3b"]'::jsonb,
        '["2a","2b","3a","3b"]'::jsonb,
        '[]'::jsonb,
        '[]'::jsonb,
        'Horizontal specialist across 2017-2026 for taxable/tax-exempt interest, ordinary/qualified dividends, and Schedule B foreign account thresholds.'
      ),
      (
        'cbdc-tax-1040-retirement-ira',
        'Form 1040 · Retirement, SEP/Roth IRA & HSA',
        'retirement_ira',
        '["1040","SCH1","5498","8889"]'::jsonb,
        '["4a","4b","4c","4d"]'::jsonb,
        '["4a","4b","5a","5b"]'::jsonb,
        '["excess_ira_contribution"]'::jsonb,
        '[]'::jsonb,
        'Horizontal specialist across 2017-2026 for 1099-R distributions, Form 5498 SEP/Roth IRA contributions, and Form 8889 HSA deductions.'
      ),
      (
        'cbdc-tax-1040-capital-gains',
        'Form 1040 · Capital Gains & Losses (Sch D / 8949)',
        'capital_gains',
        '["1040","SCHD","8949"]'::jsonb,
        '["6"]'::jsonb,
        '["7"]'::jsonb,
        '["capital_loss_carryforward"]'::jsonb,
        '[]'::jsonb,
        'Horizontal specialist across 2017-2026 for Form 1099-B/8949 short/long-term basis, wash sales, and $3,000 capital loss carryforward continuity.'
      ),
      (
        'cbdc-tax-1040-business-sch-c',
        'Form 1040 · Business Income & Home Office (Sch C / 8829)',
        'business_sch_c',
        '["SCH1","SCHC","8829"]'::jsonb,
        '["SCH1-3"]'::jsonb,
        '["SCH1-3"]'::jsonb,
        '["home_office_8829_carryforward","business_depreciation_basis"]'::jsonb,
        '[]'::jsonb,
        'Horizontal specialist across 2017-2026 for CloudBaud LLC Schedule C gross receipts (1099-MISC/NEC), business expenses, and Form 8829 home office carryforwards.'
      ),
      (
        'cbdc-tax-1040-rentals-sch-e',
        'Form 1040 · Rental Real Estate (Sch E / 8582)',
        'rentals_sch_e',
        '["SCH1","SCHE","8582"]'::jsonb,
        '["SCH1-5"]'::jsonb,
        '["SCH1-5"]'::jsonb,
        '["passive_activity_loss_8582","rental_depreciation_basis"]'::jsonb,
        '["Cherry Crest","Olympic Court (CAD)"]'::jsonb,
        'Horizontal specialist across 2017-2026 for Schedule E properties (Cherry Crest, Olympic Court CAD FX conversion), Form 8582 passive losses, and depreciation schedules.'
      ),
      (
        'cbdc-tax-1040-adjustments-se',
        'Form 1040 · Adjustments, SE Tax & AGI (Sch 1 / Sch SE)',
        'adjustments_se',
        '["1040","SCH1","SCHSE"]'::jsonb,
        '["8a","8b"]'::jsonb,
        '["10","11"]'::jsonb,
        '[]'::jsonb,
        '[]'::jsonb,
        'Horizontal specialist across 2017-2026 for Schedule SE deductible half of self-employment tax, SEP/SIMPLE/HSA adjustments, and Form 1040 AGI continuity.'
      ),
      (
        'cbdc-tax-1040-deductions-sch-a',
        'Form 1040 · Deductions (Sch A vs Standard)',
        'deductions_sch_a',
        '["1040","SCHA"]'::jsonb,
        '["9"]'::jsonb,
        '["12"]'::jsonb,
        '["charitable_carryforward"]'::jsonb,
        '[]'::jsonb,
        'Horizontal specialist across 2017-2026 for Schedule A itemized (Form 1098 mortgage interest, SALT cap, property taxes, charity) vs MFJ standard deduction.'
      ),
      (
        'cbdc-tax-1040-qbi-8995',
        'Form 1040 · QBI Deduction (Form 8995)',
        'qbi_8995',
        '["1040","8995","8995-A"]'::jsonb,
        '["10"]'::jsonb,
        '["13"]'::jsonb,
        '["qbi_loss_carryforward"]'::jsonb,
        '[]'::jsonb,
        'Horizontal specialist across 2018-2026 for Section 199A Qualified Business Income deduction, taxable income limits, and QBI loss carryforwards.'
      ),
      (
        'cbdc-tax-1040-taxes-credits',
        'Form 1040 · Tax, NIIT, Addl Medicare & Credits',
        'taxes_credits',
        '["1040","SCH2","SCH3","8959","8960","1116"]'::jsonb,
        '["12a","13a","15","16"]'::jsonb,
        '["16","19","23","24"]'::jsonb,
        '["foreign_tax_credit_1116","amt_credit_8801"]'::jsonb,
        '[]'::jsonb,
        'Horizontal specialist across 2017-2026 for tax table/QDCG worksheet, Form 8959/8960 surtaxes, Child Tax Credit, and Form 1116 foreign tax credit carryovers.'
      ),
      (
        'cbdc-tax-1040-payments-refund',
        'Form 1040 · Withholding, Estimates & Refund/Due',
        'payments_refund',
        '["1040","1040-ES","1040-X"]'::jsonb,
        '["17","18d","19","20","23"]'::jsonb,
        '["25a","25d","26","34","37"]'::jsonb,
        '["prior_year_overpayment_applied"]'::jsonb,
        '[]'::jsonb,
        'Horizontal specialist across 2017-2026 for W-2/1099 federal withholding, 1040-ES estimated payments, prior-year overpayments applied, and 1040-X amended balances.'
      )
  )
  insert into saas.entities (app_slug, entity_type, slug, name, parent_id, status, is_active, data)
  select
    'cloudbaud',
    'agent',
    i.slug,
    i.name,
    v_orch_id,
    'ACTIVE',
    true,
    jsonb_build_object(
      'agent_name', i.name,
      'repo_name', 'cloudbaud.com',
      'app_slug_ref', 'cloudbaud',
      'domain', 'Finance',
      'department', 'Federal Taxes',
      'category', 'Form 1040 Item Subagent',
      'role_tier', 'item_subagent',
      'scope_axis', 'form_1040_item',
      'runtime', 'langgraph',
      'model_provider', 'anthropic/google/ollama',
      'model_name', 'policy-routed',
      'file_path', '.agent/agents/tax_1040_item_subagent.md',
      'status', 'ACTIVE',
      'owner', 'jish.nath@cloudbaud.com',
      'description', i.description,
      'mcp_servers', jsonb_build_array('synolic-hub', 'supabase'),
      'guardrails', jsonb_build_array('no_pii_ssn_dob', 'human_approval_required', 'append_only_events', 'soft_archive_only'),
      'item_key', i.item_key,
      'forms', i.forms,
      'lines_2019', i.lines_2019,
      'lines_2020_plus', i.lines_2020_plus,
      'tracks_carryforwards', i.tracks_carryforwards,
      'properties', i.properties
    )
  from item_specs i
  on conflict (app_slug, entity_type, slug) do nothing;

  -- ----------------------------------------------------------------------------
  -- 4. Relationships in saas.relationships
  -- ----------------------------------------------------------------------------
  -- app(cloudbaud) -[owns_agent]-> all 22 federal tax agents
  insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
  select
    'cloudbaud',
    v_app_id,
    a.id,
    'owns_agent',
    jsonb_build_object(
      'domain', 'Finance',
      'department', 'Federal Taxes',
      'role_tier', a.data->>'role_tier',
      'scope_axis', a.data->>'scope_axis'
    )
  from saas.entities a
  where a.app_slug = 'cloudbaud'
    and a.entity_type = 'agent'
    and (a.slug = 'cbdc-federal-tax-orchestrator' or a.slug like 'cbdc-tax-%')
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;

  -- orchestrator -[orchestrates_agent]-> all 10 year subagents + 11 Form 1040 item subagents
  insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
  select
    'cloudbaud',
    v_orch_id,
    a.id,
    'orchestrates_agent',
    case
      when a.data->>'role_tier' = 'year_subagent' then
        jsonb_build_object('axis', 'year', 'tax_year', (a.data->'tax_year'))
      else
        jsonb_build_object('axis', 'form_1040_item', 'item_key', a.data->>'item_key')
    end
  from saas.entities a
  where a.app_slug = 'cloudbaud'
    and a.entity_type = 'agent'
    and a.parent_id = v_orch_id
    and a.id <> v_orch_id
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;

  -- ----------------------------------------------------------------------------
  -- 5. Governance policies (saas.policies + finance.policies)
  -- ----------------------------------------------------------------------------
  insert into saas.policies (app_slug, policy_type, scope, rule)
  values (
    'cloudbaud',
    'ai.cbdc_federal_tax_orchestration',
    'finance_tax_agents',
    '{
      "orchestrator_slug": "cbdc-federal-tax-orchestrator",
      "matrix_axes": {
        "vertical": "year_subagent (2017-2026)",
        "horizontal": "item_subagent (11 Form 1040 domains)"
      },
      "carryforward_chain": [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026],
      "approval_matrix": {
        "amount_draft": ["owner", "spouse_cofiler"],
        "amount_cpa": ["cpa_external"],
        "comment": ["owner", "spouse_cofiler", "cpa_external"]
      },
      "checkpoint_storage": {
        "entity_type": "workflow_checkpoint",
        "table": "saas.entities",
        "events_table": "saas.events"
      },
      "pii_ban": ["ssn", "tin", "dob", "ein_personal"],
      "write_path": "spoke-data proxy (service_role) only"
    }'::jsonb
  )
  on conflict (app_slug, policy_type) do nothing;

  insert into finance.policies (app_slug, policy_type, scope, rule)
  values (
    'cloudbaud',
    'finance.tax_agent_matrix',
    'ai_orchestration',
    '{
      "orchestrator": "cbdc-federal-tax-orchestrator",
      "form_to_item_agent": {
        "1040":  ["cbdc-tax-1040-w2-wages", "cbdc-tax-1040-interest-dividends", "cbdc-tax-1040-retirement-ira", "cbdc-tax-1040-capital-gains", "cbdc-tax-1040-adjustments-se", "cbdc-tax-1040-deductions-sch-a", "cbdc-tax-1040-qbi-8995", "cbdc-tax-1040-taxes-credits", "cbdc-tax-1040-payments-refund"],
        "SCH1":  ["cbdc-tax-1040-retirement-ira", "cbdc-tax-1040-business-sch-c", "cbdc-tax-1040-rentals-sch-e", "cbdc-tax-1040-adjustments-se"],
        "SCH2":  ["cbdc-tax-1040-taxes-credits"],
        "SCH3":  ["cbdc-tax-1040-taxes-credits", "cbdc-tax-1040-payments-refund"],
        "SCHA":  ["cbdc-tax-1040-deductions-sch-a"],
        "SCHB":  ["cbdc-tax-1040-interest-dividends"],
        "SCHC":  ["cbdc-tax-1040-business-sch-c"],
        "8829":  ["cbdc-tax-1040-business-sch-c"],
        "SCHD":  ["cbdc-tax-1040-capital-gains"],
        "8949":  ["cbdc-tax-1040-capital-gains"],
        "SCHE":  ["cbdc-tax-1040-rentals-sch-e"],
        "8582":  ["cbdc-tax-1040-rentals-sch-e"],
        "SCHSE": ["cbdc-tax-1040-adjustments-se"],
        "8995":  ["cbdc-tax-1040-qbi-8995"],
        "8959":  ["cbdc-tax-1040-taxes-credits"],
        "8960":  ["cbdc-tax-1040-taxes-credits"],
        "1116":  ["cbdc-tax-1040-taxes-credits"],
        "5498":  ["cbdc-tax-1040-retirement-ira"],
        "8889":  ["cbdc-tax-1040-retirement-ira"]
      }
    }'::jsonb
  )
  on conflict (app_slug, policy_type) do nothing;

  -- ----------------------------------------------------------------------------
  -- 6. Idempotent append-only audit event (saas.events)
  -- ----------------------------------------------------------------------------
  insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
  select
    'cloudbaud',
    v_orch_id,
    'agent',
    'cbdc-federal-tax-orchestrator',
    'agents.federal_tax.seeded',
    'admin@cloudbaud.com',
    jsonb_build_object(
      'operation_key', v_op_key,
      'orchestrator_slug', 'cbdc-federal-tax-orchestrator',
      'year_subagents_count', 10,
      'item_subagents_count', 11,
      'total_agents', 22
    )
  where not exists (
    select 1
    from saas.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = v_op_key
  );
end $$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
