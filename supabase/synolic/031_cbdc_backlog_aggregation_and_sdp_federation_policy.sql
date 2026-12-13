-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policy: backlog.aggregation_and_sdp_federation
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'backlog.aggregation_and_sdp_federation',
  'backlog_federation_governance',
  '{
    "description": "Aggregate tasks from everywhere on cloudbaud.com (root + all workspaces/sites), automatically bubble up created/updated tasks to SDP central backlog, and disclose child-app tasks back into CloudBaud parent backlog when app_owner is cbdc.",
    "app_domain": "cloudbaud.com",
    "parent_company_app_slug": "cloudbaud",
    "aggregate_all_site_workspaces_and_sites": true,
    "aggregated_entity_types": [
      "work_item",
      "backlog_item",
      "task",
      "c6951_sprint_item",
      "c6951_compliance_item",
      "c6951_logistics_item",
      "compliance_item",
      "marketing_item"
    ],
    "bubble_up_to_sdp_central_backlog": true,
    "disclose_to_parent_on_app_owner": ["cbdc", "cloudbaud", "cloudbaud.com", "cloudbaud-llc"],
    "preserve_workspace_strict_boundary_isolation": true,
    "enforce_no_noop_and_loop_prevention": true,
    "enforced_in": [
      "netlify/functions/backlog-federation.js",
      "netlify/functions/entities.js",
      "src/workspace/engineering/BacklogWorkspace.jsx"
    ]
  }'::jsonb,
  true
)
on conflict (app_slug, policy_type) do update
  set scope = excluded.scope,
      rule = excluded.rule,
      is_active = true;

insert into udm.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'policy.backlog_federation_policy_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'backlog.aggregation_and_sdp_federation',
    'source', '031_cbdc_backlog_aggregation_and_sdp_federation_policy',
    'operation_key', 'cbdc-hub:policy:backlog.aggregation_and_sdp_federation:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:backlog.aggregation_and_sdp_federation:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'backlog.aggregation_and_sdp_federation',
  'backlog_federation_governance',
  '{
    "description": "Aggregate tasks from everywhere on cloudbaud.com (root + all workspaces/sites), automatically bubble up created/updated tasks to SDP central backlog, and disclose child-app tasks back into CloudBaud parent backlog when app_owner is cbdc.",
    "app_domain": "cloudbaud.com",
    "parent_company_app_slug": "cloudbaud",
    "aggregate_all_site_workspaces_and_sites": true,
    "aggregated_entity_types": [
      "work_item",
      "backlog_item",
      "task",
      "c6951_sprint_item",
      "c6951_compliance_item",
      "c6951_logistics_item",
      "compliance_item",
      "marketing_item"
    ],
    "bubble_up_to_sdp_central_backlog": true,
    "disclose_to_parent_on_app_owner": ["cbdc", "cloudbaud", "cloudbaud.com", "cloudbaud-llc"],
    "preserve_workspace_strict_boundary_isolation": true,
    "enforce_no_noop_and_loop_prevention": true,
    "enforced_in": [
      "netlify/functions/backlog-federation.js",
      "netlify/functions/entities.js",
      "src/workspace/engineering/BacklogWorkspace.jsx"
    ]
  }'::jsonb,
  true
)
on conflict (app_slug, policy_type) do update
  set scope = excluded.scope,
      rule = excluded.rule,
      is_active = true;

insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'policy.backlog_federation_policy_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'backlog.aggregation_and_sdp_federation',
    'source', '031_cbdc_backlog_aggregation_and_sdp_federation_policy',
    'operation_key', 'cbdc-spoke:policy:backlog.aggregation_and_sdp_federation:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:policy:backlog.aggregation_and_sdp_federation:v1'
);

commit;
