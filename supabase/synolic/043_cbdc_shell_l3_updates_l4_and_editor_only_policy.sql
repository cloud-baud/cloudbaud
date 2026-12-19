-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policy: shell.l3_updates_l4_and_editor_only
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'synolic-hub',
  'shell.l3_updates_l4_and_editor_only',
  'shell',
  '{
    "description": "Clicking an L3 navigation item must never take over the full screen or swap L1/L2/L3 shell chrome; it must reveal/expand the L4 contextual filter pane and update only L4 and the center editor pane(s).",
    "standard": "l3_click_updates_l4_and_editor_only",
    "forbid_full_screen_takeover": true,
    "preserve_l1_l2_l3_chrome": true,
    "reveal_and_expand_l4_on_l3_click": true,
    "update_only_l4_and_editor_panes": true,
    "keep_home_l3_shortcuts_under_hub_home": true,
    "applies_to_all_apps": true,
    "applies_to_all_roles": true
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'shell.l3_updates_l4_and_editor_only',
  'shell',
  '{
    "description": "Clicking an L3 navigation item must never take over the full screen or swap L1/L2/L3 shell chrome; it must reveal/expand the L4 contextual filter pane and update only L4 and the center editor pane(s).",
    "app_domain": "cloudbaud.com",
    "standard": "l3_click_updates_l4_and_editor_only",
    "forbid_full_screen_takeover": true,
    "preserve_l1_l2_l3_chrome": true,
    "reveal_and_expand_l4_on_l3_click": true,
    "update_only_l4_and_editor_panes": true,
    "keep_home_l3_shortcuts_under_hub_home": true,
    "applies_to_all_apps": true,
    "applies_to_all_roles": true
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
  'policy.shell_l3_updates_l4_and_editor_only_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'shell.l3_updates_l4_and_editor_only',
    'source', '043_cbdc_shell_l3_updates_l4_and_editor_only_policy',
    'operation_key', 'cbdc-hub:policy:shell.l3_updates_l4_and_editor_only:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:shell.l3_updates_l4_and_editor_only:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'shell.l3_updates_l4_and_editor_only',
  'shell',
  '{
    "description": "Clicking an L3 navigation item must never take over the full screen or swap L1/L2/L3 shell chrome; it must reveal/expand the L4 contextual filter pane and update only L4 and the center editor pane(s).",
    "app_domain": "cloudbaud.com",
    "standard": "l3_click_updates_l4_and_editor_only",
    "forbid_full_screen_takeover": true,
    "preserve_l1_l2_l3_chrome": true,
    "reveal_and_expand_l4_on_l3_click": true,
    "update_only_l4_and_editor_panes": true,
    "keep_home_l3_shortcuts_under_hub_home": true,
    "applies_to_all_apps": true,
    "applies_to_all_roles": true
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
  'policy.shell_l3_updates_l4_and_editor_only_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'shell.l3_updates_l4_and_editor_only',
    'source', '043_cbdc_shell_l3_updates_l4_and_editor_only_policy',
    'operation_key', 'cbdc-spoke:policy:shell.l3_updates_l4_and_editor_only:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:policy:shell.l3_updates_l4_and_editor_only:v1'
);

commit;
