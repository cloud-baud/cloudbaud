-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policy: workspace.strict_boundary_isolation
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'workspace.strict_boundary_isolation',
  'security_governance',
  '{
    "description": "Every workspace is a strict security boundary. Even when a user (including app_admin or client_admin) has access to multiple workspaces, data from Workspace A must never blend into or render inside Workspace B.",
    "app_domain": "cloudbaud.com",
    "allow_cross_workspace_blending": false,
    "applies_to_all_roles_including_admins": true,
    "forbid_fuzzy_company_matching": true,
    "forbid_unscoped_fallback_rows": true,
    "forbid_hardcoded_default_workspace_slug": true,
    "require_spa_state_reset_and_keying_on_workspace_switch": true,
    "require_explicit_workspace_membership_or_public_job_ws": true,
    "enforce_view_as_single_workspace_lock": true,
    "spoke_rls_enforcement_note": "Spoke saas.* tables are accessed via service_role through Netlify proxy; proxy and UI shell must strictly enforce single-workspace boundary isolation."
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
  'policy.workspace_boundary_isolation_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'workspace.strict_boundary_isolation',
    'source', '029_cbdc_workspace_strict_boundary_isolation_policy',
    'operation_key', 'cbdc-hub:policy:workspace.strict_boundary_isolation:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:workspace.strict_boundary_isolation:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'workspace.strict_boundary_isolation',
  'security_governance',
  '{
    "description": "Every workspace is a strict security boundary. Even when a user (including app_admin or client_admin) has access to multiple workspaces, data from Workspace A must never blend into or render inside Workspace B.",
    "app_domain": "cloudbaud.com",
    "allow_cross_workspace_blending": false,
    "applies_to_all_roles_including_admins": true,
    "forbid_fuzzy_company_matching": true,
    "forbid_unscoped_fallback_rows": true,
    "forbid_hardcoded_default_workspace_slug": true,
    "require_spa_state_reset_and_keying_on_workspace_switch": true,
    "require_explicit_workspace_membership_or_public_job_ws": true,
    "enforce_view_as_single_workspace_lock": true,
    "spoke_rls_enforcement_note": "Spoke saas.* tables are accessed via service_role through Netlify proxy; proxy and UI shell must strictly enforce single-workspace boundary isolation."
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
  'policy.workspace_boundary_isolation_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'workspace.strict_boundary_isolation',
    'source', '029_cbdc_workspace_strict_boundary_isolation_policy',
    'operation_key', 'cbdc-spoke:policy:workspace.strict_boundary_isolation:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:policy:workspace.strict_boundary_isolation:v1'
);

commit;
