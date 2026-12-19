-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policy: data.owner_scoped_profile_persistence + security.strict_entity_and_job_workspace_isolation update
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'synolic-hub',
  'data.owner_scoped_profile_persistence',
  'security_governance',
  '{
    "policy_version": "1.0",
    "description": "Owner-scoped user profile entities (including Spoke-stored inline avatars) must persist both owner_id and user_id (plus created_by), backfill existing rows whenever an entity type is promoted to owner-scoped, match owner_id OR user_id on profile reads and patches, stay scoped to caller.userId during View As (never overridden by workspace_slug), and use user-ID-scoped localStorage cache keys cleared on sign-out.",
    "require_owner_id_and_user_id_on_profile_writes": true,
    "require_created_by_on_owner_scoped_writes": true,
    "require_owner_id_backfill_when_promoting_to_owner_scoped": true,
    "require_owner_id_or_user_id_fallback_on_profile_reads_and_patches": true,
    "exempt_profile_from_view_as_workspace_slug_filter": true,
    "scope_profile_reads_to_caller_during_view_as": true,
    "require_user_id_scoped_browser_profile_cache_keys": true,
    "forbid_unscoped_global_avatar_cache_keys": true,
    "clear_cached_profile_storage_on_sign_out": true,
    "forbid_inline_data_url_avatars_in_hub_jwt_metadata": true,
    "spoke_avatar_storage_tag": "spoke_entity",
    "profile_slug_pattern": "profile-<hub_user_id>",
    "profile_standard_fields": ["full_name", "nickname", "pronouns", "avatar_url", "owner_id", "user_id"],
    "enforced_in": [
      "netlify/functions/entities.js",
      "src/workspace/settings/CloudBaudSettingsPage.jsx",
      "src/components/layout/SynolicWorkspaceShell.jsx",
      "src/shared/contexts/AuthContext.jsx"
    ],
    "applies_to_all_apps": true,
    "source": "synolic.core"
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'data.owner_scoped_profile_persistence',
  'security_governance',
  '{
    "policy_version": "1.0",
    "description": "Owner-scoped user profile entities (including Spoke-stored inline avatars) must persist both owner_id and user_id (plus created_by), backfill existing rows whenever an entity type is promoted to owner-scoped, match owner_id OR user_id on profile reads and patches, stay scoped to caller.userId during View As (never overridden by workspace_slug), and use user-ID-scoped localStorage cache keys cleared on sign-out.",
    "app_domain": "cloudbaud.com",
    "require_owner_id_and_user_id_on_profile_writes": true,
    "require_created_by_on_owner_scoped_writes": true,
    "require_owner_id_backfill_when_promoting_to_owner_scoped": true,
    "require_owner_id_or_user_id_fallback_on_profile_reads_and_patches": true,
    "exempt_profile_from_view_as_workspace_slug_filter": true,
    "scope_profile_reads_to_caller_during_view_as": true,
    "require_user_id_scoped_browser_profile_cache_keys": true,
    "forbid_unscoped_global_avatar_cache_keys": true,
    "clear_cached_profile_storage_on_sign_out": true,
    "forbid_inline_data_url_avatars_in_hub_jwt_metadata": true,
    "spoke_avatar_storage_tag": "spoke_entity",
    "profile_slug_pattern": "profile-<hub_user_id>",
    "profile_standard_fields": ["full_name", "nickname", "pronouns", "avatar_url", "owner_id", "user_id"],
    "enforced_in": [
      "netlify/functions/entities.js",
      "src/workspace/settings/CloudBaudSettingsPage.jsx",
      "src/components/layout/SynolicWorkspaceShell.jsx",
      "src/shared/contexts/AuthContext.jsx"
    ],
    "applies_to_all_apps": true,
    "source": "synolic.core"
  }'::jsonb,
  true
),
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
    "profile_standard_fields": ["full_name", "nickname", "pronouns", "avatar_url", "owner_id", "user_id"],
    "require_owner_id_backfill_on_owner_scoped_promotion": true,
    "require_profile_owner_id_or_user_id_read_patch_fallback": true,
    "exempt_profile_from_view_as_workspace_slug_override": true,
    "require_user_scoped_profile_local_storage_cache": true,
    "forbid_unscoped_entity_reads_for_non_admins": true,
    "forbid_job_application_listing_for_non_admins": true,
    "block_authenticated_non_member_access_to_job_workspaces": true,
    "redirect_non_admin_from_home_workspace_to_assigned_workspace": true,
    "forbid_src_asset_paths_in_theme_config": true,
    "restrict_ai_screen_copilot_mutations_to_admins": true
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
  'policy.owner_scoped_profile_integrity_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'data.owner_scoped_profile_persistence',
    'also_updated_policy', 'security.strict_entity_and_job_workspace_isolation',
    'source', '046_cbdc_owner_scoped_profile_integrity_policy',
    'operation_key', 'cbdc-hub:policy:data.owner_scoped_profile_persistence:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:data.owner_scoped_profile_persistence:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'data.owner_scoped_profile_persistence',
  'security_governance',
  '{
    "policy_version": "1.0",
    "description": "Owner-scoped user profile entities (including Spoke-stored inline avatars) must persist both owner_id and user_id (plus created_by), backfill existing rows whenever an entity type is promoted to owner-scoped, match owner_id OR user_id on profile reads and patches, stay scoped to caller.userId during View As (never overridden by workspace_slug), and use user-ID-scoped localStorage cache keys cleared on sign-out.",
    "app_domain": "cloudbaud.com",
    "require_owner_id_and_user_id_on_profile_writes": true,
    "require_created_by_on_owner_scoped_writes": true,
    "require_owner_id_backfill_when_promoting_to_owner_scoped": true,
    "require_owner_id_or_user_id_fallback_on_profile_reads_and_patches": true,
    "exempt_profile_from_view_as_workspace_slug_filter": true,
    "scope_profile_reads_to_caller_during_view_as": true,
    "require_user_id_scoped_browser_profile_cache_keys": true,
    "forbid_unscoped_global_avatar_cache_keys": true,
    "clear_cached_profile_storage_on_sign_out": true,
    "forbid_inline_data_url_avatars_in_hub_jwt_metadata": true,
    "spoke_avatar_storage_tag": "spoke_entity",
    "profile_slug_pattern": "profile-<hub_user_id>",
    "profile_standard_fields": ["full_name", "nickname", "pronouns", "avatar_url", "owner_id", "user_id"],
    "enforced_in": [
      "netlify/functions/entities.js",
      "src/workspace/settings/CloudBaudSettingsPage.jsx",
      "src/components/layout/SynolicWorkspaceShell.jsx",
      "src/shared/contexts/AuthContext.jsx"
    ],
    "applies_to_all_apps": true,
    "source": "synolic.core"
  }'::jsonb,
  true
),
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
    "profile_standard_fields": ["full_name", "nickname", "pronouns", "avatar_url", "owner_id", "user_id"],
    "require_owner_id_backfill_on_owner_scoped_promotion": true,
    "require_profile_owner_id_or_user_id_read_patch_fallback": true,
    "exempt_profile_from_view_as_workspace_slug_override": true,
    "require_user_scoped_profile_local_storage_cache": true,
    "forbid_unscoped_entity_reads_for_non_admins": true,
    "forbid_job_application_listing_for_non_admins": true,
    "block_authenticated_non_member_access_to_job_workspaces": true,
    "redirect_non_admin_from_home_workspace_to_assigned_workspace": true,
    "forbid_src_asset_paths_in_theme_config": true,
    "restrict_ai_screen_copilot_mutations_to_admins": true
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
  'policy.owner_scoped_profile_integrity_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'data.owner_scoped_profile_persistence',
    'also_updated_policy', 'security.strict_entity_and_job_workspace_isolation',
    'source', '046_cbdc_owner_scoped_profile_integrity_policy',
    'operation_key', 'cbdc-spoke:policy:data.owner_scoped_profile_persistence:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:policy:data.owner_scoped_profile_persistence:v1'
);

commit;
