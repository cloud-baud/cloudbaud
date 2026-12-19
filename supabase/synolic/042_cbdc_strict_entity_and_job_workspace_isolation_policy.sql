-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policy: security.strict_entity_and_job_workspace_isolation + workspace.strict_boundary_isolation update
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'security.strict_entity_and_job_workspace_isolation',
  'security_governance',
  '{
    "description": "Strict fail-closed isolation for admin-only entities, unscoped workspace reads, and private recruiter/job workspaces (e.g. WTW) across Hub, Spoke proxy, and SPA shell.",
    "app_domain": "cloudbaud.com",
    "admin_only_entity_types": [
      "row", "table", "column", "workflow_checkpoint", "allowed_access", "entitlement",
      "account", "email_account", "channel_secret", "channel_config",
      "communication", "ai_profile", "tax_year", "drive_document_link", "agent",
      "deal", "contact", "organization", "partnership", "contract", "billing_schedule", "milestone"
    ],
    "owner_scoped_entity_types": ["profile"],
    "profile_standard_fields": ["full_name", "nickname", "pronouns", "avatar_url"],
    "forbid_unscoped_entity_reads_for_non_admins": true,
    "forbid_job_application_listing_for_non_admins": true,
    "block_authenticated_non_member_access_to_job_workspaces": true,
    "redirect_non_admin_from_home_workspace_to_assigned_workspace": true,
    "forbid_src_asset_paths_in_theme_config": true,
    "restrict_ai_screen_copilot_mutations_to_admins": true
  }'::jsonb,
  true
),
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
    "forbid_unscoped_entity_reads_for_non_admins": true,
    "forbid_job_application_listing_for_non_admins": true,
    "block_authenticated_non_member_access_to_job_workspaces": true,
    "redirect_non_admin_from_home_workspace_to_assigned_workspace": true,
    "forbid_src_asset_paths_in_theme_config": true,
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
  'policy.strict_entity_and_job_workspace_isolation_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'security.strict_entity_and_job_workspace_isolation',
    'source', '042_cbdc_strict_entity_and_job_workspace_isolation_policy',
    'operation_key', 'cbdc-hub:policy:security.strict_entity_and_job_workspace_isolation:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:security.strict_entity_and_job_workspace_isolation:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'security.strict_entity_and_job_workspace_isolation',
  'security_governance',
  '{
    "description": "Strict fail-closed isolation for admin-only entities, unscoped workspace reads, and private recruiter/job workspaces (e.g. WTW) across Hub, Spoke proxy, and SPA shell.",
    "app_domain": "cloudbaud.com",
    "admin_only_entity_types": [
      "row", "table", "column", "workflow_checkpoint", "allowed_access", "entitlement",
      "account", "email_account", "channel_secret", "channel_config",
      "communication", "ai_profile", "tax_year", "drive_document_link", "agent",
      "deal", "contact", "organization", "partnership", "contract", "billing_schedule", "milestone"
    ],
    "owner_scoped_entity_types": ["profile"],
    "profile_standard_fields": ["full_name", "nickname", "pronouns", "avatar_url"],
    "forbid_unscoped_entity_reads_for_non_admins": true,
    "forbid_job_application_listing_for_non_admins": true,
    "block_authenticated_non_member_access_to_job_workspaces": true,
    "redirect_non_admin_from_home_workspace_to_assigned_workspace": true,
    "forbid_src_asset_paths_in_theme_config": true,
    "restrict_ai_screen_copilot_mutations_to_admins": true
  }'::jsonb,
  true
),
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
    "forbid_unscoped_entity_reads_for_non_admins": true,
    "forbid_job_application_listing_for_non_admins": true,
    "block_authenticated_non_member_access_to_job_workspaces": true,
    "redirect_non_admin_from_home_workspace_to_assigned_workspace": true,
    "forbid_src_asset_paths_in_theme_config": true,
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
  'policy.strict_entity_and_job_workspace_isolation_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'security.strict_entity_and_job_workspace_isolation',
    'source', '042_cbdc_strict_entity_and_job_workspace_isolation_policy',
    'operation_key', 'cbdc-spoke:policy:security.strict_entity_and_job_workspace_isolation:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:policy:security.strict_entity_and_job_workspace_isolation:v1'
);

commit;
