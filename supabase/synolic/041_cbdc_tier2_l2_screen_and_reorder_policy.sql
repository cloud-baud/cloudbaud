-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policies:
--   1. shell.tier2_clean_l2_bar
--   2. nav.runtime_mouse_reorder
-- Screen Primitive (CBDC-SPOKE saas.entities):
--   - entity_type = 'screen', slug = 'component-tier2-l2-bar'
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run, zero DDL)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'shell.tier2_clean_l2_bar',
  'shell',
  '{
    "description": "40px Tier 2 domain sub-header renders only clean, flat horizontal L2 underline tabs (h-full, border-b-2, transparent background, rounded-none; never pill/chip boxes) — zero redundant breadcrumbs, zero duplicated Settings blades, and zero pane toggles — hydrated dynamically from saas.entities (entity_type = screen, slug = component-tier2-l2-bar). Native (internal) L2 menu items stay on the left, all external site links (is_external / external_url) align to the right-hand side behind a subtle vertical divider, alongside optional data-driven l2_align: right native items and mouse pointer drag reordering.",
    "app_domain": "cloudbaud.com",
    "screen_entity_type": "screen",
    "screen_slug": "component-tier2-l2-bar",
    "height_px": 40,
    "tab_style": "underline",
    "forbid_pill_l2_items": true,
    "native_items_align": "left",
    "external_site_links_align": "right",
    "l2_align_field": "l2_align",
    "allow_data_driven_l2_right_align": true,
    "forbid_breadcrumbs_in_tier2": true,
    "forbid_auth_buttons_in_tier2": true,
    "forbid_pane_toggles_in_tier2": true,
    "forbid_hardcoded_l2_align_slugs": true,
    "forbid_settings_blade_duplication_in_tier2": true,
    "promoted_from": "synolic-hub"
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'nav.runtime_mouse_reorder',
  'nav',
  '{
    "description": "Every L1-L4 menu item rendered in runtime workspace chrome supports direct mouse drag-and-drop reordering. Tier 2 L2 tabs hydrate all pointer-drag rules, allowed roles, thresholds, and visual cues from saas.entities (entity_type = screen, slug = component-tier2-l2-bar) with zero hardcoded UI configuration, persisting rank and l2_align to Spoke saas.entities and saas.events.",
    "app_domain": "cloudbaud.com",
    "screen_entity_type": "screen",
    "screen_slug": "component-tier2-l2-bar",
    "control_id": "t2_l2_nav",
    "max_depth": 4,
    "axes": {
      "vertical_up_down": ["L3_left_rail", "L4_filter_pane", "settings_left_rail"],
      "horizontal_left_right": ["L1_topbar", "L2_sub_header"]
    },
    "persist_targets": ["saas.entities", "saas.relationships", "saas.events"],
    "protected_roots": ["hub_home", "hub_settings"],
    "settings_boundary_isolation": true,
    "promoted_from": "synolic-hub"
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
  'policy.tier2_l2_screen_and_reorder_applied',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'screen_slug', 'component-tier2-l2-bar',
    'policy_types', jsonb_build_array(
      'shell.tier2_clean_l2_bar',
      'nav.runtime_mouse_reorder'
    ),
    'source', '041_cbdc_tier2_l2_screen_and_reorder_policy',
    'operation_key', 'cbdc-hub:policy:tier2_l2_screen_and_reorder:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:tier2_l2_screen_and_reorder:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'shell.tier2_clean_l2_bar',
  'shell',
  '{
    "description": "40px Tier 2 domain sub-header renders only clean, flat horizontal L2 underline tabs (h-full, border-b-2, transparent background, rounded-none; never pill/chip boxes) — zero redundant breadcrumbs, zero duplicated Settings blades, and zero pane toggles — hydrated dynamically from saas.entities (entity_type = screen, slug = component-tier2-l2-bar). Native (internal) L2 menu items stay on the left, all external site links (is_external / external_url) align to the right-hand side behind a subtle vertical divider, alongside optional data-driven l2_align: right native items and mouse pointer drag reordering.",
    "app_domain": "cloudbaud.com",
    "screen_entity_type": "screen",
    "screen_slug": "component-tier2-l2-bar",
    "height_px": 40,
    "tab_style": "underline",
    "forbid_pill_l2_items": true,
    "native_items_align": "left",
    "external_site_links_align": "right",
    "l2_align_field": "l2_align",
    "allow_data_driven_l2_right_align": true,
    "forbid_breadcrumbs_in_tier2": true,
    "forbid_auth_buttons_in_tier2": true,
    "forbid_pane_toggles_in_tier2": true,
    "forbid_hardcoded_l2_align_slugs": true,
    "forbid_settings_blade_duplication_in_tier2": true,
    "promoted_from": "synolic-hub"
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'nav.runtime_mouse_reorder',
  'nav',
  '{
    "description": "Every L1-L4 menu item rendered in runtime workspace chrome supports direct mouse drag-and-drop reordering. Tier 2 L2 tabs hydrate all pointer-drag rules, allowed roles, thresholds, and visual cues from saas.entities (entity_type = screen, slug = component-tier2-l2-bar) with zero hardcoded UI configuration, persisting rank and l2_align to Spoke saas.entities and saas.events.",
    "app_domain": "cloudbaud.com",
    "screen_entity_type": "screen",
    "screen_slug": "component-tier2-l2-bar",
    "control_id": "t2_l2_nav",
    "max_depth": 4,
    "axes": {
      "vertical_up_down": ["L3_left_rail", "L4_filter_pane", "settings_left_rail"],
      "horizontal_left_right": ["L1_topbar", "L2_sub_header"]
    },
    "persist_targets": ["saas.entities", "saas.relationships", "saas.events"],
    "protected_roots": ["hub_home", "hub_settings"],
    "settings_boundary_isolation": true,
    "promoted_from": "synolic-hub"
  }'::jsonb,
  true
)
on conflict (app_slug, policy_type) do update
  set scope = excluded.scope,
      rule = excluded.rule,
      is_active = true;

-- Screens-as-Data: canonical Tier 2 L2 Navigation Bar screen primitive
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
(
  'cloudbaud',
  'screen',
  'component-tier2-l2-bar',
  'Tier 2 L2 Navigation Bar',
  'ACTIVE',
  true,
  '{
    "id": "component-tier2-l2-bar",
    "version": "v1",
    "screenSlug": "component-tier2-l2-bar",
    "kind": "screen",
    "name": "Tier 2 L2 Navigation Bar",
    "publicRead": true,
    "heightPx": 40,
    "controls": [
      {
        "id": "t2_l2_nav",
        "kind": "nav_bar",
        "label": "L2 Domain Tabs",
        "props": {
          "axis": "horizontal",
          "tabStyle": "underline",
          "forbidPillItems": true,
          "reorderEnabled": true,
          "reorderMode": "pointer",
          "allowedRoles": ["app_admin", "app_owner"],
          "allowCrossAlign": true,
          "allowExternalPortals": true,
          "externalPortalsAlign": "right",
          "allowIsolatedWorkspaces": true,
          "allowCompactDesktop": true,
          "allowSettingsL2": true,
          "showGripHandle": true,
          "showDropIndicator": true,
          "showDragGhost": true,
          "dragThresholdPx": 5,
          "autoScrollEdgePx": 36,
          "autoScrollStepPx": 10,
          "rightZoneThresholdPx": 24,
          "clickSuppressMs": 300,
          "indicatorWidthPx": 2.5,
          "indicatorInsetYPx": 5,
          "reorderTooltip": "Drag left/right with mouse to reorder",
          "settingsCategoryReorderTooltip": "Drag up/down to reorder category"
        }
      }
    ]
  }'::jsonb
)
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data;

insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'screen',
  'component-tier2-l2-bar',
  'screen.tier2_l2_bar_seeded',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'screen_seed',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'screen_slug', 'component-tier2-l2-bar',
    'policy_types', jsonb_build_array(
      'shell.tier2_clean_l2_bar',
      'nav.runtime_mouse_reorder'
    ),
    'source', '041_cbdc_tier2_l2_screen_and_reorder_policy',
    'operation_key', 'cbdc-spoke:screen:component-tier2-l2-bar:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:screen:component-tier2-l2-bar:v1'
);

commit;
