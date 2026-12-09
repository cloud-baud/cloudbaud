-- ==============================================================================
-- cbdc-spoke · Bank Statement Subagent + 12 Schedule-Based Form 1040 Matrix
-- Policy: ai.agent_registry_and_control_plane + preserve_existing_content + stop_on_conflict
-- Mode: APPLY (strictly additive, idempotent, zero DDL, no public.* references)
-- Adds:
--   1. Upstream `cbdc-acct-bank-statements` (`BANK_STMT`) under Accounting & Ledger
--   2. Split `cbdc-tax-1040-credits` (`SCH_3`) alongside `cbdc-tax-1040-taxes-credits` (`SCH_2`)
--   3. Canonical `schedule_token` metadata across all 12 IRS Schedule subagents
--   4. `owns_agent`, `orchestrates_agent`, and `feeds_agent` edges in saas.relationships
--   5. Updated policies in saas.policies + finance.policies and audit event in saas.events
-- ==============================================================================

do $$
declare
  v_app_id   uuid;
  v_orch_id  uuid;
  v_bank_id  uuid;
  v_op_key   text := encode(extensions.digest('cloudbaud|spoke|005_finance_bank_and_schedule_agents|v1', 'sha256'), 'hex');
begin
  select id into v_app_id
  from saas.entities
  where app_slug = 'cloudbaud' and entity_type = 'app' and slug = 'cloudbaud'
  limit 1;

  if v_app_id is null then
    raise exception 'cloudbaud app entity missing in saas.entities (run 001_saas_spoke.sql first)';
  end if;

  select id into v_orch_id
  from saas.entities
  where app_slug = 'cloudbaud' and entity_type = 'agent' and slug = 'cbdc-federal-tax-orchestrator'
  limit 1;

  -- ----------------------------------------------------------------------------
  -- 1. Upstream Shared Bank Statement & Reconciliation Subagent (Accounting & Ledger)
  -- ----------------------------------------------------------------------------
  insert into saas.entities (app_slug, entity_type, slug, name, parent_id, status, is_active, data)
  values (
    'cloudbaud',
    'agent',
    'cbdc-acct-bank-statements',
    'Accounting · Bank Statements & Reconciliation',
    v_app_id,
    'ACTIVE',
    true,
    '{
      "agent_name": "Accounting · Bank Statements & Reconciliation",
      "repo_name": "cloudbaud.com",
      "app_slug_ref": "cloudbaud",
      "domain": "Finance",
      "department": "Accounting & Ledger",
      "category": "Bank Statement & Reconciliation Subagent",
      "role_tier": "ingestion_subagent",
      "scope_axis": "bank_statements",
      "schedule_token": "BANK_STMT",
      "runtime": "langgraph",
      "model_provider": "anthropic/google/ollama",
      "model_name": "policy-routed",
      "file_path": ".agent/agents/bank_statement_subagent.md",
      "status": "ACTIVE",
      "owner": "jish.nath@cloudbaud.com",
      "description": "Shared Accounting & Ledger subagent that parses raw bank and credit-card statements from Google Drive once, reconciles opening/closing balances deterministically, and outputs normalized transactions tagged with Chart of Accounts and IRS schedule tokens for Bookkeeping and downstream Tax subagents.",
      "feeds_agents": [
        "cbdc-tax-1040-business-sch-c",
        "cbdc-tax-1040-rentals-sch-e",
        "cbdc-tax-1040-deductions-sch-a",
        "cbdc-tax-1040-interest-dividends",
        "cbdc-tax-1040-payments-refund",
        "cbdc-federal-tax-orchestrator"
      ],
      "mcp_servers": ["synolic-hub", "supabase"],
      "guardrails": ["no_pii_ssn_dob", "no_full_account_numbers", "human_approval_required", "append_only_events", "soft_archive_only"]
    }'::jsonb
  )
  on conflict (app_slug, entity_type, slug) do update set
    name = excluded.name,
    is_active = true,
    status = 'ACTIVE',
    data = coalesce(saas.entities.data, '{}'::jsonb) || excluded.data,
    updated_at = now();

  select id into v_bank_id
  from saas.entities
  where app_slug = 'cloudbaud' and entity_type = 'agent' and slug = 'cbdc-acct-bank-statements'
  limit 1;

  -- ----------------------------------------------------------------------------
  -- 2. Split 12th Horizontal Credits Subagent (`cbdc-tax-1040-credits`, token `SCH_3`)
  -- ----------------------------------------------------------------------------
  insert into saas.entities (app_slug, entity_type, slug, name, parent_id, status, is_active, data)
  values (
    'cloudbaud',
    'agent',
    'cbdc-tax-1040-credits',
    'Form 1040 · Credits (Nonrefundable & Refundable)',
    v_orch_id,
    'ACTIVE',
    true,
    '{
      "agent_name": "Form 1040 · Credits (Nonrefundable & Refundable)",
      "repo_name": "cloudbaud.com",
      "app_slug_ref": "cloudbaud",
      "domain": "Finance",
      "department": "Federal Taxes",
      "category": "Form 1040 Item Subagent",
      "role_tier": "item_subagent",
      "scope_axis": "form_1040_item",
      "schedule_token": "SCH_3",
      "runtime": "langgraph",
      "model_provider": "anthropic/google/ollama",
      "model_name": "policy-routed",
      "file_path": ".agent/agents/tax_1040_item_subagent.md",
      "status": "ACTIVE",
      "owner": "jish.nath@cloudbaud.com",
      "description": "Horizontal specialist across 2017-2026 for Schedule 3, Schedule 8812 Child Tax Credit, Form 8863 education credits, Form 8839 adoption credit, and Form 1116 foreign tax credit carryforwards.",
      "mcp_servers": ["synolic-hub", "supabase"],
      "guardrails": ["no_pii_ssn_dob", "human_approval_required", "append_only_events", "soft_archive_only"],
      "item_key": "tax_credits",
      "forms": ["1040", "SCH3", "8812", "8863", "8839", "1116"],
      "lines_2019": ["13a", "13b", "18a", "18b", "18c"],
      "lines_2020_plus": ["19", "20", "27", "28", "29", "30", "31"],
      "tracks_carryforwards": ["foreign_tax_credit_1116", "adoption_credit_8839"],
      "properties": []
    }'::jsonb
  )
  on conflict (app_slug, entity_type, slug) do update set
    name = excluded.name,
    is_active = true,
    status = 'ACTIVE',
    data = coalesce(saas.entities.data, '{}'::jsonb) || excluded.data,
    updated_at = now();

  -- ----------------------------------------------------------------------------
  -- 3. Attach canonical `schedule_token` and schedule line metadata to existing 11 item subagents
  -- ----------------------------------------------------------------------------
  with token_updates(slug, name, schedule_token, item_key, forms, lines_2019, lines_2020_plus, tracks_carryforwards, properties) as (
    values
      ('cbdc-tax-1040-w2-wages', 'Form 1040 · Wages & Earned Income (W-2 / 8919)', 'F1040_W2', 'w2_wages', '["1040","8919"]'::jsonb, '["1"]'::jsonb, '["1a","1b","1c","1d","1e","1f","1g","1h","1i"]'::jsonb, '[]'::jsonb, '[]'::jsonb),
      ('cbdc-tax-1040-interest-dividends', 'Form 1040 · Interest & Dividends (Sch B)', 'SCH_B', 'interest_dividends', '["1040","SCHB"]'::jsonb, '["2a","2b","3a","3b"]'::jsonb, '["2a","2b","3a","3b"]'::jsonb, '[]'::jsonb, '[]'::jsonb),
      ('cbdc-tax-1040-retirement-ira', 'Form 1040 · Retirement, IRA, Pensions & SS', 'F1099R', 'retirement_ira', '["1040","SCH1","5498","8889","SSA-1099"]'::jsonb, '["4a","4b","4c","4d","5a","5b"]'::jsonb, '["4a","4b","5a","5b","6a","6b","6c"]'::jsonb, '["excess_ira_contribution"]'::jsonb, '[]'::jsonb),
      ('cbdc-tax-1040-capital-gains', 'Form 1040 · Capital Gains & Losses (Sch D / 8949)', 'SCH_D', 'capital_gains', '["1040","SCHD","8949"]'::jsonb, '["6"]'::jsonb, '["7"]'::jsonb, '["capital_loss_carryforward"]'::jsonb, '[]'::jsonb),
      ('cbdc-tax-1040-business-sch-c', 'Form 1040 · Business Income & Home Office (Sch C / 8829)', 'SCH_C', 'business_sch_c', '["SCH1","SCHC","8829"]'::jsonb, '["SCH1-3"]'::jsonb, '["SCH1-3"]'::jsonb, '["home_office_8829_carryforward","business_depreciation_basis"]'::jsonb, '[]'::jsonb),
      ('cbdc-tax-1040-rentals-sch-e', 'Form 1040 · Rental Real Estate (Sch E / 8582)', 'SCH_E', 'rentals_sch_e', '["SCH1","SCHE","8582"]'::jsonb, '["SCH1-5"]'::jsonb, '["SCH1-5"]'::jsonb, '["passive_activity_loss_8582","rental_depreciation_basis"]'::jsonb, '["Cherry Crest","Olympic Court (CAD)","Woodridge"]'::jsonb),
      ('cbdc-tax-1040-adjustments-se', 'Form 1040 · Adjustments, SE Tax & AGI (Sch 1 / Sch SE)', 'SCH_1_SE', 'adjustments_se', '["1040","SCH1","SCHSE"]'::jsonb, '["8a","8b"]'::jsonb, '["10","23 (SE)"]'::jsonb, '[]'::jsonb, '[]'::jsonb),
      ('cbdc-tax-1040-deductions-sch-a', 'Form 1040 · Deductions (Sch A vs Standard)', 'SCH_A', 'deductions_sch_a', '["1040","SCHA"]'::jsonb, '["9"]'::jsonb, '["12"]'::jsonb, '["charitable_carryforward"]'::jsonb, '[]'::jsonb),
      ('cbdc-tax-1040-qbi-8995', 'Form 1040 · QBI Deduction (Form 8995)', 'F8995', 'qbi_8995', '["1040","8995","8995-A"]'::jsonb, '["10"]'::jsonb, '["13"]'::jsonb, '["qbi_loss_carryforward"]'::jsonb, '[]'::jsonb),
      ('cbdc-tax-1040-taxes-credits', 'Form 1040 · Income Tax & Other Taxes (Sch 2 / 8959 / 8960)', 'SCH_2', 'taxes_other', '["1040","SCH2","8959","8960"]'::jsonb, '["12a","15"]'::jsonb, '["16","17","23"]'::jsonb, '["amt_credit_8801"]'::jsonb, '[]'::jsonb),
      ('cbdc-tax-1040-payments-refund', 'Form 1040 · Withholding, Estimates & Refund/Due', 'F1040_PAY', 'payments_refund', '["1040","1040-ES","1040-X"]'::jsonb, '["17","18d","19","20","21a","22","24"]'::jsonb, '["25a","25b","25c","26","35","36","38"]'::jsonb, '["prior_year_overpayment_applied"]'::jsonb, '[]'::jsonb)
  )
  update saas.entities e
  set
    name = u.name,
    is_active = true,
    status = 'ACTIVE',
    data = coalesce(e.data, '{}'::jsonb) || jsonb_build_object(
      'agent_name', u.name,
      'schedule_token', u.schedule_token,
      'item_key', u.item_key,
      'forms', u.forms,
      'lines_2019', u.lines_2019,
      'lines_2020_plus', u.lines_2020_plus,
      'tracks_carryforwards', u.tracks_carryforwards,
      'properties', u.properties
    ),
    updated_at = now()
  from token_updates u
  where e.app_slug = 'cloudbaud'
    and e.entity_type = 'agent'
    and e.slug = u.slug;

  -- ----------------------------------------------------------------------------
  -- 4. Relationships: owns_agent, orchestrates_agent, feeds_agent
  -- ----------------------------------------------------------------------------
  insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
  select
    'cloudbaud',
    v_app_id,
    a.id,
    'owns_agent',
    jsonb_build_object(
      'domain', coalesce(a.data->>'domain', 'Finance'),
      'department', coalesce(a.data->>'department', 'Finance'),
      'role_tier', a.data->>'role_tier',
      'scope_axis', a.data->>'scope_axis',
      'schedule_token', a.data->>'schedule_token'
    )
  from saas.entities a
  where a.app_slug = 'cloudbaud'
    and a.entity_type = 'agent'
    and a.slug in ('cbdc-acct-bank-statements', 'cbdc-tax-1040-credits')
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;

  if v_orch_id is not null then
    insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
    select
      'cloudbaud',
      v_orch_id,
      a.id,
      'orchestrates_agent',
      jsonb_build_object(
        'axis', 'form_1040_item',
        'item_key', a.data->>'item_key',
        'schedule_token', a.data->>'schedule_token'
      )
    from saas.entities a
    where a.app_slug = 'cloudbaud'
      and a.entity_type = 'agent'
      and a.slug = 'cbdc-tax-1040-credits'
    on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;
  end if;

  if v_bank_id is not null then
    insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
    select
      'cloudbaud',
      v_bank_id,
      target.id,
      'feeds_agent',
      jsonb_build_object(
        'source_token', 'BANK_STMT',
        'target_token', target.data->>'schedule_token'
      )
    from saas.entities target
    where target.app_slug = 'cloudbaud'
      and target.entity_type = 'agent'
      and target.slug in (
        'cbdc-tax-1040-business-sch-c',
        'cbdc-tax-1040-rentals-sch-e',
        'cbdc-tax-1040-deductions-sch-a',
        'cbdc-tax-1040-interest-dividends',
        'cbdc-tax-1040-payments-refund',
        'cbdc-federal-tax-orchestrator'
      )
    on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;
  end if;

  -- ----------------------------------------------------------------------------
  -- 5. Update orchestration & matrix policies (saas.policies + finance.policies)
  -- ----------------------------------------------------------------------------
  insert into saas.policies (app_slug, policy_type, scope, rule)
  values (
    'cloudbaud',
    'ai.cbdc_federal_tax_orchestration',
    'finance_tax_agents',
    '{
      "orchestrator_slug": "cbdc-federal-tax-orchestrator",
      "upstream_bank_statement_slug": "cbdc-acct-bank-statements",
      "matrix_axes": {
        "upstream": "cbdc-acct-bank-statements (Accounting & Ledger, token BANK_STMT)",
        "vertical": "year_subagent (2017-2026, deterministic totals)",
        "horizontal": "item_subagent (12 IRS schedule domains)"
      },
      "deterministic_total_lines": ["1z", "9", "11", "14", "15", "18", "21", "22", "24", "25d", "32", "33", "34", "37"],
      "canonical_schedule_tokens": ["BANK_STMT", "F1040_W2", "SCH_B", "F1099R", "SCH_D", "SCH_C", "SCH_E", "SCH_1_SE", "SCH_A", "F8995", "SCH_2", "SCH_3", "F1040_PAY"],
      "total_agents": 24,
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
      "pii_ban": ["ssn", "tin", "dob", "ein_personal", "full_bank_account_number"],
      "write_path": "spoke-data proxy (service_role) only"
    }'::jsonb
  )
  on conflict (app_slug, policy_type) do update set
    rule = excluded.rule,
    is_active = true,
    updated_at = now();

  insert into finance.policies (app_slug, policy_type, scope, rule)
  values (
    'cloudbaud',
    'finance.tax_agent_matrix',
    'ai_orchestration',
    '{
      "orchestrator": "cbdc-federal-tax-orchestrator",
      "upstream_ingestion": "cbdc-acct-bank-statements",
      "deterministic_total_lines": ["1z", "9", "11", "14", "15", "18", "21", "22", "24", "25d", "32", "33", "34", "37"],
      "form_to_item_agent": {
        "BANK":  ["cbdc-acct-bank-statements"],
        "1040":  ["cbdc-tax-1040-w2-wages", "cbdc-tax-1040-interest-dividends", "cbdc-tax-1040-retirement-ira", "cbdc-tax-1040-capital-gains", "cbdc-tax-1040-adjustments-se", "cbdc-tax-1040-deductions-sch-a", "cbdc-tax-1040-qbi-8995", "cbdc-tax-1040-taxes-credits", "cbdc-tax-1040-credits", "cbdc-tax-1040-payments-refund"],
        "8919":  ["cbdc-tax-1040-w2-wages"],
        "SCH1":  ["cbdc-tax-1040-retirement-ira", "cbdc-tax-1040-business-sch-c", "cbdc-tax-1040-rentals-sch-e", "cbdc-tax-1040-adjustments-se"],
        "SCH2":  ["cbdc-tax-1040-taxes-credits"],
        "SCH3":  ["cbdc-tax-1040-credits"],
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
        "8812":  ["cbdc-tax-1040-credits"],
        "8863":  ["cbdc-tax-1040-credits"],
        "8839":  ["cbdc-tax-1040-credits"],
        "1116":  ["cbdc-tax-1040-credits"],
        "5498":  ["cbdc-tax-1040-retirement-ira"],
        "8889":  ["cbdc-tax-1040-retirement-ira"],
        "SSA-1099": ["cbdc-tax-1040-retirement-ira"],
        "1040-ES": ["cbdc-tax-1040-payments-refund"],
        "1040-X":  ["cbdc-tax-1040-payments-refund"]
      }
    }'::jsonb
  )
  on conflict (app_slug, policy_type) do update set
    rule = excluded.rule,
    is_active = true,
    updated_at = now();

  -- ----------------------------------------------------------------------------
  -- 6. Idempotent append-only audit event (saas.events)
  -- ----------------------------------------------------------------------------
  insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
  select
    'cloudbaud',
    coalesce(v_bank_id, v_orch_id),
    'agent',
    'cbdc-acct-bank-statements',
    'agents.finance_bank_and_schedules.upgraded',
    'admin@cloudbaud.com',
    jsonb_build_object(
      'operation_key', v_op_key,
      'bank_statement_slug', 'cbdc-acct-bank-statements',
      'orchestrator_slug', 'cbdc-federal-tax-orchestrator',
      'year_subagents_count', 10,
      'schedule_subagents_count', 12,
      'total_agents', 24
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
