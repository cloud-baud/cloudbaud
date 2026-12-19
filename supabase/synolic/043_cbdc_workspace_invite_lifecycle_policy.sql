-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policy: workspace.invite_acceptance_and_lifecycle
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'workspace.invite_acceptance_and_lifecycle',
  'security_governance',
  '{
    "description": "End-to-end workspace invitation lifecycle governance ensuring return paths survive cross-tab/cross-device magic links without query strings in RedirectTo, matching invitees auto-accept cleanly, and Spoke invite entities, relationships, Hub memberships, and audit events are promoted atomically with zero manual database overrides.",
    "app_domain": "cloudbaud.com",
    "preserve_invite_return_path_across_tabs_and_devices": true,
    "forbid_query_string_in_magic_link_redirect_to": true,
    "magic_link_invite_redirect_pattern": "/auth/confirm/workspace-invite/:token",
    "auth_redirector_must_not_intercept_auth_confirm_or_drop_next": true,
    "auto_accept_matching_invite_on_authenticated_return": true,
    "require_atomic_promotion_across_spoke_invite_relationship_hub_and_event": true,
    "forbid_partial_relationship_only_auto_claim": true,
    "auto_claim_pending_invites_on_authenticated_shell_entry": true,
    "forbid_manual_db_override_for_pending_invites": true,
    "enforced_in": [
      "src/shared/lib/postLoginRedirect.js",
      "src/App.jsx",
      "src/portal/pages/auth/LoginPage.jsx",
      "src/portal/pages/auth/AuthConfirmPage.jsx",
      "src/components/auth/AuthRedirector.jsx",
      "src/pages/WorkspaceInviteAcceptPage.jsx",
      "src/components/layout/SynolicWorkspaceShell.jsx",
      "netlify/functions/entities.js"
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
  'policy.workspace_invite_lifecycle_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'workspace.invite_acceptance_and_lifecycle',
    'source', '043_cbdc_workspace_invite_lifecycle_policy',
    'operation_key', 'cbdc-hub:policy:workspace.invite_acceptance_and_lifecycle:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:workspace.invite_acceptance_and_lifecycle:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'workspace.invite_acceptance_and_lifecycle',
  'security_governance',
  '{
    "description": "End-to-end workspace invitation lifecycle governance ensuring return paths survive cross-tab/cross-device magic links without query strings in RedirectTo, matching invitees auto-accept cleanly, and Spoke invite entities, relationships, Hub memberships, and audit events are promoted atomically with zero manual database overrides.",
    "app_domain": "cloudbaud.com",
    "preserve_invite_return_path_across_tabs_and_devices": true,
    "forbid_query_string_in_magic_link_redirect_to": true,
    "magic_link_invite_redirect_pattern": "/auth/confirm/workspace-invite/:token",
    "auth_redirector_must_not_intercept_auth_confirm_or_drop_next": true,
    "auto_accept_matching_invite_on_authenticated_return": true,
    "require_atomic_promotion_across_spoke_invite_relationship_hub_and_event": true,
    "forbid_partial_relationship_only_auto_claim": true,
    "auto_claim_pending_invites_on_authenticated_shell_entry": true,
    "forbid_manual_db_override_for_pending_invites": true,
    "enforced_in": [
      "src/shared/lib/postLoginRedirect.js",
      "src/App.jsx",
      "src/portal/pages/auth/LoginPage.jsx",
      "src/portal/pages/auth/AuthConfirmPage.jsx",
      "src/components/auth/AuthRedirector.jsx",
      "src/pages/WorkspaceInviteAcceptPage.jsx",
      "src/components/layout/SynolicWorkspaceShell.jsx",
      "netlify/functions/entities.js"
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
  'policy.workspace_invite_lifecycle_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'workspace.invite_acceptance_and_lifecycle',
    'source', '043_cbdc_workspace_invite_lifecycle_policy',
    'operation_key', 'cbdc-spoke:policy:workspace.invite_acceptance_and_lifecycle:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:policy:workspace.invite_acceptance_and_lifecycle:v1'
);

commit;
