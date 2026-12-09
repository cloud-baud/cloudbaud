-- Additive Synolic screen primitive for CloudBaud Tier 1 Topbar & SearchBox
-- Policy: ui.screens_are_data, shell.searchbox_from_screen_primitive, preserve_existing_content

insert into saas.entities (
  app_slug,
  entity_type,
  slug,
  name,
  status,
  is_active,
  data
)
select
  'cloudbaud',
  'screen',
  'component-topbar-brand',
  'Topbar Brand & Search Bar',
  'active',
  true,
  '{
    "id": "component-topbar-brand",
    "kind": "component",
    "name": "Topbar Brand & Search Bar",
    "route": "/collaboration/settings/navigation",
    "gridSize": 16,
    "controls": [
      {
        "id": "tb_box",
        "kind": "container",
        "label": "Topbar Container",
        "x": 16,
        "y": 16,
        "w": 784,
        "h": 112,
        "z": 1,
        "props": {}
      },
      {
        "id": "tb_brand",
        "kind": "heading",
        "label": "Brand Wordmark",
        "x": 32,
        "y": 24,
        "w": 208,
        "h": 48,
        "z": 2,
        "props": { "text": "CloudBaud" }
      },
      {
        "id": "tb_search",
        "kind": "text_input",
        "label": "Quick Search",
        "x": 16,
        "y": 160,
        "w": 436,
        "h": 32,
        "z": 2,
        "props": {
          "visible": true,
          "paddingX": 8,
          "placeholder": "Search...",
          "marginLeftPx": 4,
          "borderRadiusPx": 6
        }
      }
    ]
  }'::jsonb
where not exists (
  select 1
  from saas.entities
  where app_slug = 'cloudbaud'
    and entity_type = 'screen'
    and slug = 'component-topbar-brand'
);
