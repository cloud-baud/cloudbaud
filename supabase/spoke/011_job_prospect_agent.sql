-- ==============================================================================
-- cbdc-spoke · Inbox Pipeline Agent Fleet (1 Orchestrator + 6 Stage Agents)
-- Policy: ai.agent_registry_and_control_plane + preserve_existing_content + stop_on_conflict
-- Mode: APPLY (strictly additive, idempotent, zero DDL, no public.* references)
-- Persists all 7 agents in saas.entities (entity_type = 'agent'), links
--   cloudbaud -[owns_agent]-> * and cbdc-pipeline-orchestrator -[orchestrates_agent]-> [6 stage agents]
--   in saas.relationships, and appends an idempotent audit event in saas.events.
-- ==============================================================================

do $$
declare
  v_app_id  uuid;
  v_orch_id uuid;
  v_op_key  text := encode(extensions.digest('cloudbaud|spoke|011_job_prospect_agent|v2', 'sha256'), 'hex');
begin
  select id into v_app_id
  from saas.entities
  where app_slug = 'cloudbaud' and entity_type = 'app' and slug = 'cloudbaud'
  limit 1;

  if v_app_id is null then
    raise exception 'cloudbaud app entity missing in saas.entities (run 001_saas_spoke.sql first)';
  end if;

  -- 1. Pipeline Orchestrator
  insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
  values (
    'cloudbaud',
    'agent',
    'cbdc-pipeline-orchestrator',
    'Inbox Pipeline Orchestrator',
    'ACTIVE',
    true,
    '{
      "agent_name": "Inbox Pipeline Orchestrator",
      "agent_id": "all",
      "repo_name": "cloudbaud.com",
      "app_slug_ref": "cloudbaud",
      "domain": "Talent & Recruiting",
      "department": "Unified Inbox",
      "category": "Pipeline Orchestrator",
      "role_tier": "department_orchestrator",
      "scope_axis": "department",
      "runtime": "netlify_function",
      "model_provider": "gemini/ollama/rules",
      "model_name": "hybrid-routed",
      "endpoint": "/api/job-agent",
      "file_path": ".agent/agents/job_prospect_agent.md",
      "status": "ACTIVE",
      "owner": "jish.nath@cloudbaud.com",
      "description": "Runs down the Unified Inbox pipeline agent fleet (Rejected -> Proof -> Solution -> Develop -> Qualify -> Applied -> Prospects), proposing human-approved IMAP folder moves and Spoke job_prospect updates.",
      "guardrails": ["human_approval_required", "read_only_scan_preserves_unseen", "append_only_events", "idempotent_upserts"]
    }'::jsonb
  )
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_orch_id
  from saas.entities
  where app_slug = 'cloudbaud' and entity_type = 'agent' and slug = 'cbdc-pipeline-orchestrator'
  limit 1;

  -- 2. Six Namesake Stage Agents
  insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
  select
    'cloudbaud',
    'agent',
    a.slug,
    a.name,
    'ACTIVE',
    true,
    jsonb_build_object(
      'agent_name', a.name,
      'agent_id', a.agent_id,
      'repo_name', 'cloudbaud.com',
      'app_slug_ref', 'cloudbaud',
      'domain', 'Talent & Recruiting',
      'department', 'Unified Inbox',
      'category', 'Pipeline Stage Agent',
      'role_tier', 'domain_agent',
      'scope_axis', 'stage',
      'target_stage', a.target_stage,
      'runtime', 'netlify_function',
      'model_provider', 'gemini/ollama/rules',
      'model_name', 'hybrid-routed',
      'endpoint', '/api/job-agent',
      'file_path', '.agent/agents/job_prospect_agent.md',
      'status', 'ACTIVE',
      'owner', 'jish.nath@cloudbaud.com',
      'description', a.description,
      'guardrails', jsonb_build_array('human_approval_required', 'read_only_scan_preserves_unseen', 'append_only_events', 'idempotent_upserts')
    )
  from (values
    ('cbdc-agent-prospector', 'Prospector Agent', 'prospector', 'Prospects', 'Identifies genuine job, recruiter, staffing, or consulting/advisory opportunities (FTE, Contract, C2C, 1099, W2, Advisory) and moves them to Prospects.'),
    ('cbdc-agent-qualifier',  'Qualifier Agent',  'qualifier',  'Qualify',   'Identifies rate/comp/budget confirmations, RTR requests, BANT/timeline checks, and contract terms ready for Qualify.'),
    ('cbdc-agent-developer',  'Developer Agent',  'developer',  'Develop',   'Identifies client submissions, hiring manager reviews, discovery calls, and requirements deep-dives ready for Develop.'),
    ('cbdc-agent-solutioner', 'Solutioner Agent', 'solutioner', 'Solution',  'Identifies scheduled interviews, technical/architecture rounds, live demos, and tailored proposal reviews ready for Solution.'),
    ('cbdc-agent-prover',     'Prover Agent',     'prover',     'Proof',     'Identifies final-round feedback, reference/background checks, POC validations, offers, and SOW/MSA negotiations ready for Proof.'),
    ('cbdc-agent-applicant',  'Applicant Agent',  'applicant',  'Applied',   'Identifies direct application confirmations and ATS receipts (Workday, Greenhouse, Lever, Ashby, iCIMS, LinkedIn) and moves them to Applied.')
  ) as a(slug, name, agent_id, target_stage, description)
  on conflict (app_slug, entity_type, slug) do nothing;

  -- 3. Ownership edges: cloudbaud -[owns_agent]-> all 7 pipeline agents
  insert into saas.relationships (app_slug, from_entity_id, to_entity_id, rel_type, data)
  select
    'cloudbaud',
    v_app_id,
    e.id,
    'owns_agent',
    jsonb_build_object('source', '011_job_prospect_agent', 'domain', 'Talent & Recruiting')
  from saas.entities e
  where e.app_slug = 'cloudbaud'
    and e.entity_type = 'agent'
    and e.slug in (
      'cbdc-pipeline-orchestrator',
      'cbdc-agent-prospector',
      'cbdc-agent-qualifier',
      'cbdc-agent-developer',
      'cbdc-agent-solutioner',
      'cbdc-agent-prover',
      'cbdc-agent-applicant'
    )
  on conflict (from_entity_id, to_entity_id, rel_type) do nothing;

  -- 4. Orchestration edges: cbdc-pipeline-orchestrator -[orchestrates_agent]-> 6 stage agents
  if v_orch_id is not null then
    insert into saas.relationships (app_slug, from_entity_id, to_entity_id, rel_type, data)
    select
      'cloudbaud',
      v_orch_id,
      e.id,
      'orchestrates_agent',
      jsonb_build_object('target_stage', e.data->>'target_stage')
    from saas.entities e
    where e.app_slug = 'cloudbaud'
      and e.entity_type = 'agent'
      and e.slug in (
        'cbdc-agent-prospector',
        'cbdc-agent-qualifier',
        'cbdc-agent-developer',
        'cbdc-agent-solutioner',
        'cbdc-agent-prover',
        'cbdc-agent-applicant'
      )
    on conflict (from_entity_id, to_entity_id, rel_type) do nothing;
  end if;

  -- 5. Audit event
  insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
  values (
    'cloudbaud',
    v_orch_id,
    'agent',
    'cbdc-pipeline-orchestrator',
    'agents.inbox_pipeline_fleet.seeded',
    'system',
    jsonb_build_object(
      'kind', 'agent_seed',
      'operation_key', left(v_op_key, 32),
      'migration', '011_job_prospect_agent.sql',
      'total_agents', 7
    )
  );
end $$;
