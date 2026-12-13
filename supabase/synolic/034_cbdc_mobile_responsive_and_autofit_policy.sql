-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policies:
--   1. shell.mobile_responsive_from_screen_primitive
--   2. ui.mobile_auto_fit_subsections
--   3. ui.mobile_device_preview
--   4. ui.mobile_concise_copy_budget
-- Screen Primitive (CBDC-SPOKE saas.entities):
--   - entity_type = 'screen', slug = 'component-mobile-shell'
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run, zero DDL)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'shell.mobile_responsive_from_screen_primitive',
  'shell',
  '{
    "description": "Mobile and compact (<1024px) workspace shells hydrate compact slide-over drawers for L3, L4, and the right assistant pane, a scrollable top L1 strip (36px portrait / 30px landscape), compact landscape chrome (42px Tier 1, 32px Tier 2), 100dvh height, viewport-fit=cover, and zero horizontal overflow from saas.entities (entity_type = screen, slug = component-mobile-shell).",
    "app_domain": "cloudbaud.com",
    "screen_entity_type": "screen",
    "screen_slug": "component-mobile-shell",
    "compact_max_width_px": 1023,
    "landscape_max_height_px": 500,
    "show_top_l1_bar": true,
    "portrait_heights_px": { "tier1": 52, "mobile_l1": 36, "tier2": 40, "logo": 28 },
    "landscape_heights_px": { "tier1": 42, "mobile_l1": 30, "tier2": 32, "logo": 24 },
    "use_slide_over_drawers_on_compact": true,
    "viewport_fit_cover": true,
    "forbid_horizontal_overflow": true,
    "promoted_from": "synolic-hub"
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'ui.mobile_auto_fit_subsections',
  'ui',
  '{
    "description": "Mobile portrait and landscape sub-sections that would otherwise clip, overflow, or truncate key lines must scale cleanly using AutoFitSection imported strictly from synolic.core/blueprints (factory.components_from_synolic_only), alongside ResizeObserver auto-fit scaling for wide document previews.",
    "app_domain": "cloudbaud.com",
    "blueprint_component": "AutoFitSection",
    "import_path": "synolic.core/blueprints",
    "require_synolic_core_import": true,
    "default_min_scale": 0.5,
    "fit_height_on_compact_sections": true,
    "auto_fit_document_previews": true,
    "promoted_from": "synolic-hub"
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'ui.mobile_device_preview',
  'ui',
  '{
    "description": "Consuming apps expose a multi-device mobile preview (/mobile-preview.html) supporting Samsung Galaxy (S24 360x800, S24 Ultra 412x915) and iPhone (iPhone 16 390x844, iPhone 16 Pro Max 430x932) presets with Portrait/Landscape rotation and Auto-Fit stage scaling hydrated dynamically from saas.entities (component-mobile-shell).",
    "app_domain": "cloudbaud.com",
    "preview_route": "/mobile-preview.html",
    "screen_slug": "component-mobile-shell",
    "supported_families": ["samsung", "iphone"],
    "default_presets": [
      { "id": "s24", "name": "Galaxy S24", "width_px": 360, "height_px": 800, "kind": "samsung" },
      { "id": "s24u", "name": "Galaxy S24 Ultra", "width_px": 412, "height_px": 915, "kind": "samsung" },
      { "id": "iphone16", "name": "iPhone 16", "width_px": 390, "height_px": 844, "kind": "iphone" },
      { "id": "iphone16pm", "name": "iPhone 16 Pro Max", "width_px": 430, "height_px": 932, "kind": "iphone" }
    ],
    "require_rotate_and_auto_fit": true,
    "promoted_from": "synolic-hub"
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'ui.mobile_concise_copy_budget',
  'ui',
  '{
    "description": "Mobile viewports (<=639px portrait or <=500px landscape height) must keep headlines and section intros concise (<=2 lines, CTAs/nav 1 line) by authoring compact mobile copy variants (headline_mobile, subtitle_mobile, summary_mobile) rendered via ResponsiveCopy imported from synolic.core/blueprints, preferring authored mobile wording over CSS ellipsis truncation, with inline expandable More/Less for detailed copy.",
    "app_domain": "cloudbaud.com",
    "blueprint_component": "ResponsiveCopy",
    "import_path": "synolic.core/blueprints",
    "screen_slug": "component-mobile-shell",
    "mobile_max_width_px": 639,
    "landscape_max_height_px": 500,
    "max_hero_headline_lines": 2,
    "max_section_headline_lines": 2,
    "max_subtitle_lines": 2,
    "max_cta_label_lines": 1,
    "prefer_authored_mobile_copy_over_truncation": true,
    "allow_expandable_detail": true,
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
  'policy.mobile_responsive_blueprint_promoted',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_types', jsonb_build_array(
      'shell.mobile_responsive_from_screen_primitive',
      'ui.mobile_auto_fit_subsections',
      'ui.mobile_device_preview',
      'ui.mobile_concise_copy_budget'
    ),
    'source', '034_cbdc_mobile_responsive_and_autofit_policy',
    'operation_key', 'cbdc-hub:policy:mobile_responsive_and_autofit:v2'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:mobile_responsive_and_autofit:v2'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'shell.mobile_responsive_from_screen_primitive',
  'shell',
  '{
    "description": "Mobile and compact (<1024px) workspace shells hydrate compact slide-over drawers for L3, L4, and the right assistant pane, a scrollable top L1 strip (36px portrait / 30px landscape), compact landscape chrome (42px Tier 1, 32px Tier 2), 100dvh height, viewport-fit=cover, and zero horizontal overflow from saas.entities (entity_type = screen, slug = component-mobile-shell).",
    "app_domain": "cloudbaud.com",
    "screen_entity_type": "screen",
    "screen_slug": "component-mobile-shell",
    "compact_max_width_px": 1023,
    "landscape_max_height_px": 500,
    "show_top_l1_bar": true,
    "portrait_heights_px": { "tier1": 52, "mobile_l1": 36, "tier2": 40, "logo": 28 },
    "landscape_heights_px": { "tier1": 42, "mobile_l1": 30, "tier2": 32, "logo": 24 },
    "use_slide_over_drawers_on_compact": true,
    "viewport_fit_cover": true,
    "forbid_horizontal_overflow": true,
    "promoted_from": "synolic-hub"
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'ui.mobile_auto_fit_subsections',
  'ui',
  '{
    "description": "Mobile portrait and landscape sub-sections that would otherwise clip, overflow, or truncate key lines must scale cleanly using AutoFitSection imported strictly from synolic.core/blueprints (factory.components_from_synolic_only), alongside ResizeObserver auto-fit scaling for wide document previews.",
    "app_domain": "cloudbaud.com",
    "blueprint_component": "AutoFitSection",
    "import_path": "synolic.core/blueprints",
    "require_synolic_core_import": true,
    "default_min_scale": 0.5,
    "fit_height_on_compact_sections": true,
    "auto_fit_document_previews": true,
    "promoted_from": "synolic-hub"
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'ui.mobile_device_preview',
  'ui',
  '{
    "description": "Consuming apps expose a multi-device mobile preview (/mobile-preview.html) supporting Samsung Galaxy (S24 360x800, S24 Ultra 412x915) and iPhone (iPhone 16 390x844, iPhone 16 Pro Max 430x932) presets with Portrait/Landscape rotation and Auto-Fit stage scaling hydrated dynamically from saas.entities (component-mobile-shell).",
    "app_domain": "cloudbaud.com",
    "preview_route": "/mobile-preview.html",
    "screen_slug": "component-mobile-shell",
    "supported_families": ["samsung", "iphone"],
    "default_presets": [
      { "id": "s24", "name": "Galaxy S24", "width_px": 360, "height_px": 800, "kind": "samsung" },
      { "id": "s24u", "name": "Galaxy S24 Ultra", "width_px": 412, "height_px": 915, "kind": "samsung" },
      { "id": "iphone16", "name": "iPhone 16", "width_px": 390, "height_px": 844, "kind": "iphone" },
      { "id": "iphone16pm", "name": "iPhone 16 Pro Max", "width_px": 430, "height_px": 932, "kind": "iphone" }
    ],
    "require_rotate_and_auto_fit": true,
    "promoted_from": "synolic-hub"
  }'::jsonb,
  true
),
(
  'cloudbaud',
  'ui.mobile_concise_copy_budget',
  'ui',
  '{
    "description": "Mobile viewports (<=639px portrait or <=500px landscape height) must keep headlines and section intros concise (<=2 lines, CTAs/nav 1 line) by authoring compact mobile copy variants (headline_mobile, subtitle_mobile, summary_mobile) rendered via ResponsiveCopy imported from synolic.core/blueprints, preferring authored mobile wording over CSS ellipsis truncation, with inline expandable More/Less for detailed copy.",
    "app_domain": "cloudbaud.com",
    "blueprint_component": "ResponsiveCopy",
    "import_path": "synolic.core/blueprints",
    "screen_slug": "component-mobile-shell",
    "mobile_max_width_px": 639,
    "landscape_max_height_px": 500,
    "max_hero_headline_lines": 2,
    "max_section_headline_lines": 2,
    "max_subtitle_lines": 2,
    "max_cta_label_lines": 1,
    "prefer_authored_mobile_copy_over_truncation": true,
    "allow_expandable_detail": true,
    "promoted_from": "synolic-hub"
  }'::jsonb,
  true
)
on conflict (app_slug, policy_type) do update
  set scope = excluded.scope,
      rule = excluded.rule,
      is_active = true;

-- Screens-as-Data: canonical mobile shell & device preview screen primitive
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
(
  'cloudbaud',
  'screen',
  'component-mobile-shell',
  'Mobile Responsive Shell & Device Preview',
  'ACTIVE',
  true,
  '{
    "version": "v1",
    "screenSlug": "component-mobile-shell",
    "kind": "screen",
    "publicRead": true,
    "compactMaxWidthPx": 1023,
    "landscapeMaxHeightPx": 500,
    "showTopL1Bar": true,
    "portrait": {
      "tier1HeightPx": 52,
      "mobileL1HeightPx": 36,
      "tier2HeightPx": 40,
      "logoSizePx": 28
    },
    "landscape": {
      "tier1HeightPx": 42,
      "mobileL1HeightPx": 30,
      "tier2HeightPx": 32,
      "logoSizePx": 24
    },
    "autoFit": {
      "enabled": true,
      "minScalePortrait": 0.5,
      "minScaleLandscape": 0.5,
      "minContentWidthTerminalPx": 420,
      "coverLetterWidthPx": 740
    },
    "copyBudget": {
      "mobileMaxWidthPx": 639,
      "landscapeMaxHeightPx": 500,
      "maxHeroHeadlineLines": 2,
      "maxSectionHeadlineLines": 2,
      "maxSubtitleLines": 2,
      "maxCtaLabelLines": 1
    },
    "devicePresets": [
      { "id": "s24", "name": "Galaxy S24", "widthPx": 360, "heightPx": 800, "kind": "samsung" },
      { "id": "s24u", "name": "Galaxy S24 Ultra", "widthPx": 412, "heightPx": 915, "kind": "samsung" },
      { "id": "iphone16", "name": "iPhone 16", "widthPx": 390, "heightPx": 844, "kind": "iphone" },
      { "id": "iphone16pm", "name": "iPhone 16 Pro Max", "widthPx": 430, "heightPx": 932, "kind": "iphone" }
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
  'component-mobile-shell',
  'screen.mobile_shell_seeded',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'screen_seed',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'screen_slug', 'component-mobile-shell',
    'policy_types', jsonb_build_array(
      'shell.mobile_responsive_from_screen_primitive',
      'ui.mobile_auto_fit_subsections',
      'ui.mobile_device_preview',
      'ui.mobile_concise_copy_budget'
    ),
    'source', '034_cbdc_mobile_responsive_and_autofit_policy',
    'operation_key', 'cbdc-spoke:screen:component-mobile-shell:v2'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:screen:component-mobile-shell:v2'
);

commit;
