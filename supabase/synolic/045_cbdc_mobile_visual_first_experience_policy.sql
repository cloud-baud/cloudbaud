-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policy: ui.mobile_visual_first_experience
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'synolic-hub',
  'ui.mobile_visual_first_experience',
  'ui',
  '{
    "policy_version": "1.0",
    "description": "Phone viewports (< 768px) must render visual-first app layouts (infographic cards, horizontal snap carousels, compact SVG KPI rings/gauges, and visual icon tiles; tap to drill down) rather than 1-column replicas of text-heavy desktop sections, terminal logs, or dense tables.",
    "compact_breakpoint_px": 768,
    "forbid_desktop_text_wall_replica": true,
    "prefer_visual_infographics_and_carousels": true,
    "prefer_svg_kpi_rings_over_text_blocks": true,
    "tap_to_drill_into_details": true,
    "forbid_modal_dialogs": true,
    "applies_to": ["public_portal", "collab_workspace"],
    "applies_to_all_apps": true,
    "source": "synolic.core"
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'ui.mobile_visual_first_experience',
  'ui',
  '{
    "policy_version": "1.0",
    "description": "Phone viewports (< 768px) must render visual-first app layouts (infographic cards, horizontal snap carousels, compact SVG KPI rings/gauges, and visual icon tiles; tap to drill down) rather than 1-column replicas of text-heavy desktop sections, terminal logs, or dense tables.",
    "app_domain": "cloudbaud.com",
    "compact_breakpoint_px": 768,
    "forbid_desktop_text_wall_replica": true,
    "prefer_visual_infographics_and_carousels": true,
    "prefer_svg_kpi_rings_over_text_blocks": true,
    "tap_to_drill_into_details": true,
    "forbid_modal_dialogs": true,
    "applies_to": ["public_portal", "collab_workspace"],
    "applies_to_all_apps": true,
    "source": "synolic.core"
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
  'policy.ui_mobile_visual_first_experience_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'ui.mobile_visual_first_experience',
    'source', '045_cbdc_mobile_visual_first_experience_policy',
    'operation_key', 'cbdc-hub:policy:ui.mobile_visual_first_experience:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:ui.mobile_visual_first_experience:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'ui.mobile_visual_first_experience',
  'ui',
  '{
    "policy_version": "1.0",
    "description": "Phone viewports (< 768px) must render visual-first app layouts (infographic cards, horizontal snap carousels, compact SVG KPI rings/gauges, and visual icon tiles; tap to drill down) rather than 1-column replicas of text-heavy desktop sections, terminal logs, or dense tables.",
    "app_domain": "cloudbaud.com",
    "compact_breakpoint_px": 768,
    "forbid_desktop_text_wall_replica": true,
    "prefer_visual_infographics_and_carousels": true,
    "prefer_svg_kpi_rings_over_text_blocks": true,
    "tap_to_drill_into_details": true,
    "forbid_modal_dialogs": true,
    "applies_to": ["public_portal", "collab_workspace"],
    "applies_to_all_apps": true,
    "source": "synolic.core"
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
  'policy.ui_mobile_visual_first_experience_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'ui.mobile_visual_first_experience',
    'source', '045_cbdc_mobile_visual_first_experience_policy',
    'operation_key', 'cbdc-spoke:policy:ui.mobile_visual_first_experience:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:policy:ui.mobile_visual_first_experience:v1'
);

commit;
