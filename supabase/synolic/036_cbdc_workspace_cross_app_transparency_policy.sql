-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policy: workspace.cross_app_transparency
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'workspace.cross_app_transparency',
  'cross_app_workspace_governance',
  '{
    "description": "A cross-app workspace has one canonical identity in Synolic Hub (workspace_uid) and one authoritative data_spoke, mounted transparently into all involved apps via Hub mounted_in edges and Hub member_of collaborator edges while preserving workspace.strict_boundary_isolation.",
    "app_domain": "cloudbaud.com",
    "single_source_of_truth": true,
    "forbid_cross_app_data_cloning": true,
    "hub_registry_app_slug": "synolic-hub",
    "hub_workspace_entity_type": "workspace",
    "hub_mounting_relationship": "mounted_in",
    "hub_membership_relationship": "member_of",
    "spoke_asset_link_relationship": "governs_asset",
    "canonical_asset_urn_format": "<app_slug>:<entity_type>:<slug>",
    "preserve_workspace_strict_boundary_isolation": true,
    "require_explicit_allowed_apps_or_mount_match": true,
    "item_visibility_levels": ["workspace_shared", "org_internal"],
    "enforced_in": [
      "netlify/functions/entities.js",
      "netlify/functions/nav.js",
      "src/components/layout/WorkspaceSwitcher.jsx",
      "src/components/layout/HomeL3Rail.jsx"
    ]
  }'::jsonb,
  true
)
on conflict (app_slug, policy_type) do update
  set scope = excluded.scope,
      rule = excluded.rule,
      is_active = true
  where udm.policies.scope is distinct from excluded.scope
     or udm.policies.rule is distinct from excluded.rule
     or udm.policies.is_active is distinct from true;

insert into udm.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'policy.workspace_cross_app_transparency_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'workspace.cross_app_transparency',
    'source', '036_cbdc_workspace_cross_app_transparency_policy',
    'operation_key', 'cbdc-hub:policy:workspace.cross_app_transparency:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:workspace.cross_app_transparency:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'workspace.cross_app_transparency',
  'cross_app_workspace_governance',
  '{
    "description": "A cross-app workspace has one canonical identity in Synolic Hub (workspace_uid) and one authoritative data_spoke, mounted transparently into all involved apps via Hub mounted_in edges and Hub member_of collaborator edges while preserving workspace.strict_boundary_isolation.",
    "app_domain": "cloudbaud.com",
    "single_source_of_truth": true,
    "forbid_cross_app_data_cloning": true,
    "hub_registry_app_slug": "synolic-hub",
    "hub_workspace_entity_type": "workspace",
    "hub_mounting_relationship": "mounted_in",
    "hub_membership_relationship": "member_of",
    "spoke_asset_link_relationship": "governs_asset",
    "canonical_asset_urn_format": "<app_slug>:<entity_type>:<slug>",
    "preserve_workspace_strict_boundary_isolation": true,
    "require_explicit_allowed_apps_or_mount_match": true,
    "item_visibility_levels": ["workspace_shared", "org_internal"],
    "enforced_in": [
      "netlify/functions/entities.js",
      "netlify/functions/nav.js",
      "src/components/layout/WorkspaceSwitcher.jsx",
      "src/components/layout/HomeL3Rail.jsx"
    ]
  }'::jsonb,
  true
)
on conflict (app_slug, policy_type) do update
  set scope = excluded.scope,
      rule = excluded.rule,
      is_active = true
  where saas.policies.scope is distinct from excluded.scope
     or saas.policies.rule is distinct from excluded.rule
     or saas.policies.is_active is distinct from true;

insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'policy.workspace_cross_app_transparency_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'workspace.cross_app_transparency',
    'source', '036_cbdc_workspace_cross_app_transparency_policy',
    'operation_key', 'cbdc-spoke:policy:workspace.cross_app_transparency:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:policy:workspace.cross_app_transparency:v1'
);

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
