-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Canonical Synolic Settings Subtree (hub_settings)
-- Generated directly from SDP DEFAULT_SETTINGS_MENU_NODE (defaultSettingsNav.ts)
-- Nodes: 41 (L1: 1, L2: 3, L3: 8, L4: 29)
-- Policies: settings.shell_housing, settings.blades_order, nav.l4_filter_pane_binding
-- Mode: ADDITIVE & IDEMPOTENT
-- Operation Key: 24ac13605cdab2aab0d0578278d5d5ab
-- ==============================================================================

begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  ('cloudbaud', 'nav_item', 'hub_settings', 'Settings Menu', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"hub_settings","slug":"settings","label":"Settings Menu","level":1,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":null,"landing_page":"/settings"}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_cat_general', 'General', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"settings_cat_general","slug":"general","label":"General","level":2,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"hub_settings","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_blade_profile', 'Profile & Roles', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"settings_blade_profile","slug":"profile","label":"Profile & Roles","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_cat_general","landing_page":"/settings/profile"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_prof_account', 'Account Info', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_prof_account","slug":"account-info","label":"Account Info","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_profile","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_prof_creds', 'Credentials', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_prof_creds","slug":"credentials","label":"Credentials","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_profile","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_prof_session', 'Session History', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_prof_session","slug":"session-history","label":"Session History","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_profile","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_blade_theme', 'Theme & Branding', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"settings_blade_theme","slug":"theme","label":"Theme & Branding","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_cat_general","landing_page":"/settings/theme"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_theme_all', 'All Studio', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_theme_all","slug":"all","label":"All Studio","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_theme","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_theme_brand', 'Brand Identity', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_theme_brand","slug":"branding","label":"Brand Identity","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_theme","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_theme_color', 'Color & Theme', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_theme_color","slug":"colors","label":"Color & Theme","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_theme","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_theme_typo', 'Typography', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_theme_typo","slug":"typography","label":"Typography","level":4,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_theme","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_theme_layout', 'Layout & Shell', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_theme_layout","slug":"layout","label":"Layout & Shell","level":4,"rank":50,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_theme","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_cat_shell', 'Shell', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"settings_cat_shell","slug":"shell","label":"Shell","level":2,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"hub_settings","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_blade_navigation', 'Navigation Builder', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"settings_blade_navigation","slug":"navigation","label":"Navigation Builder","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_cat_shell","landing_page":"/settings/navigation"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_nav_all', 'All Menus', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_nav_all","slug":"all","label":"All Menus","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_navigation","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_nav_app', 'App Menu', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_nav_app","slug":"app-menu","label":"App Menu","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_navigation","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_nav_settings', 'Settings Menu', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_nav_settings","slug":"settings-menu","label":"Settings Menu","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_navigation","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_cat_admin', 'Admin', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"settings_cat_admin","slug":"admin","label":"Admin","level":2,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"hub_settings","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_blade_primitives', 'Primitives (Core)', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"settings_blade_primitives","slug":"primitives","label":"Primitives (Core)","level":3,"rank":10,"roles":["app_admin","sys_admin"],"parent_id":"settings_cat_admin","landing_page":"/settings/primitives"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_prim_entities', 'Entities', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_prim_entities","slug":"entities","label":"Entities","level":4,"rank":10,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_primitives","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_prim_rels', 'Relationships', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_prim_rels","slug":"relationships","label":"Relationships","level":4,"rank":20,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_primitives","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_prim_pols', 'Policies', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_prim_pols","slug":"policies","label":"Policies","level":4,"rank":30,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_primitives","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_prim_events', 'Events', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_prim_events","slug":"events","label":"Events","level":4,"rank":40,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_primitives","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_blade_env', 'Environment (.env)', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"settings_blade_env","slug":"env","label":"Environment (.env)","level":3,"rank":20,"roles":["app_admin","sys_admin"],"parent_id":"settings_cat_admin","landing_page":"/settings/env"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_env_hub', 'Hub Keys', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_env_hub","slug":"hub-keys","label":"Hub Keys","level":4,"rank":10,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_env","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_env_spoke', 'Spoke Proxy', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_env_spoke","slug":"spoke-proxy","label":"Spoke Proxy","level":4,"rank":20,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_env","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_env_app', 'Application Identity', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_env_app","slug":"application-identity","label":"Application Identity","level":4,"rank":30,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_env","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_blade_llm', 'LLM & Bots', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"settings_blade_llm","slug":"llm","label":"LLM & Bots","level":3,"rank":30,"roles":["app_admin","sys_admin"],"parent_id":"settings_cat_admin","landing_page":"/settings/llm"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_llm_appearance', 'Appearance & Messaging', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_llm_appearance","slug":"appearance","label":"Appearance & Messaging","level":4,"rank":5,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_llm","landing_page":"/settings/llm/appearance"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_llm_model', 'Gemini Model', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_llm_model","slug":"gemini-model","label":"Gemini Model","level":4,"rank":10,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_llm","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_llm_temp', 'Temperature', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_llm_temp","slug":"temperature","label":"Temperature","level":4,"rank":20,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_llm","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_llm_tokens', 'Token Limits', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_llm_tokens","slug":"token-limits","label":"Token Limits","level":4,"rank":30,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_llm","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_llm_tools', 'Tools', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_llm_tools","slug":"tools","label":"Tools","level":4,"rank":40,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_llm","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_blade_storage', 'Storage & DB', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"settings_blade_storage","slug":"storage","label":"Storage & DB","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_cat_admin","landing_page":"/settings/storage"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_stor_buckets', 'Buckets', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_stor_buckets","slug":"buckets","label":"Buckets","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_storage","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_stor_schemas', 'Schemas', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_stor_schemas","slug":"schemas","label":"Schemas","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_storage","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_stor_rep', 'Replication', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_stor_rep","slug":"replication","label":"Replication","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_storage","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_stor_backups', 'Backups', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_stor_backups","slug":"backups","label":"Backups","level":4,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_storage","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'settings_blade_cli', 'CLI Connect', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"settings_blade_cli","slug":"cli","label":"CLI Connect","level":3,"rank":50,"roles":["app_admin","sys_admin"],"parent_id":"settings_cat_admin","landing_page":"/settings/cli"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_cli_tokens', 'Access Tokens', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_cli_tokens","slug":"access-tokens","label":"Access Tokens","level":4,"rank":10,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_cli","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_cli_keys', 'API Keys', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_cli_keys","slug":"api-keys","label":"API Keys","level":4,"rank":20,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_cli","landing_page":null}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_set_cli_scripts', 'Provisioning Scripts', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_set_cli_scripts","slug":"provisioning-scripts","label":"Provisioning Scripts","level":4,"rank":30,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_cli","landing_page":null}'::jsonb)
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data;

update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_cat_general' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_settings' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_profile' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_general' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prof_account' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_profile' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prof_creds' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_profile' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prof_session' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_profile' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_theme' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_general' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_theme_all' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_theme' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_theme_brand' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_theme' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_theme_color' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_theme' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_theme_typo' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_theme' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_theme_layout' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_theme' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_cat_shell' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_settings' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_navigation' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_shell' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_nav_all' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_navigation' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_nav_app' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_navigation' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_nav_settings' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_navigation' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_cat_admin' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_settings' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_primitives' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_admin' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prim_entities' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_primitives' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prim_rels' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_primitives' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prim_pols' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_primitives' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prim_events' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_primitives' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_env' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_admin' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_env_hub' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_env' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_env_spoke' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_env' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_env_app' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_env' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_llm' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_admin' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_llm_model' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_llm' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_llm_temp' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_llm' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_llm_tokens' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_llm' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_llm_tools' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_llm' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_storage' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_admin' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_stor_buckets' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_storage' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_stor_schemas' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_storage' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_stor_rep' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_storage' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_stor_backups' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_storage' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_cli' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_admin' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_cli_tokens' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_cli' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_cli_keys' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_cli' and c.parent_id is distinct from p.id;
update saas.entities c set parent_id = p.id from saas.entities p where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_cli_scripts' and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_cli' and c.parent_id is distinct from p.id;

insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_settings","child_nav_key":"settings_cat_general","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_cat_general'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_settings'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_cat_general","child_nav_key":"settings_blade_profile","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_profile'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_general'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_profile","child_nav_key":"l4_set_prof_account","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prof_account'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_profile'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_profile","child_nav_key":"l4_set_prof_creds","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prof_creds'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_profile'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_profile","child_nav_key":"l4_set_prof_session","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prof_session'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_profile'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_cat_general","child_nav_key":"settings_blade_theme","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_theme'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_general'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_theme","child_nav_key":"l4_set_theme_all","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_theme_all'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_theme'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_theme","child_nav_key":"l4_set_theme_brand","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_theme_brand'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_theme'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_theme","child_nav_key":"l4_set_theme_color","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_theme_color'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_theme'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_theme","child_nav_key":"l4_set_theme_typo","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_theme_typo'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_theme'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_theme","child_nav_key":"l4_set_theme_layout","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_theme_layout'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_theme'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_settings","child_nav_key":"settings_cat_shell","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_cat_shell'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_settings'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_cat_shell","child_nav_key":"settings_blade_navigation","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_navigation'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_shell'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_navigation","child_nav_key":"l4_set_nav_all","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_nav_all'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_navigation'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_navigation","child_nav_key":"l4_set_nav_app","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_nav_app'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_navigation'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_navigation","child_nav_key":"l4_set_nav_settings","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_nav_settings'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_navigation'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"hub_settings","child_nav_key":"settings_cat_admin","level":2,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_cat_admin'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_settings'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_cat_admin","child_nav_key":"settings_blade_primitives","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_primitives'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_admin'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_primitives","child_nav_key":"l4_set_prim_entities","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prim_entities'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_primitives'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_primitives","child_nav_key":"l4_set_prim_rels","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prim_rels'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_primitives'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_primitives","child_nav_key":"l4_set_prim_pols","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prim_pols'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_primitives'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_primitives","child_nav_key":"l4_set_prim_events","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_prim_events'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_primitives'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_cat_admin","child_nav_key":"settings_blade_env","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_env'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_admin'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_env","child_nav_key":"l4_set_env_hub","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_env_hub'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_env'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_env","child_nav_key":"l4_set_env_spoke","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_env_spoke'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_env'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_env","child_nav_key":"l4_set_env_app","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_env_app'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_env'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_cat_admin","child_nav_key":"settings_blade_llm","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_llm'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_admin'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_llm","child_nav_key":"l4_set_llm_model","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_llm_model'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_llm'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_llm","child_nav_key":"l4_set_llm_temp","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_llm_temp'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_llm'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_llm","child_nav_key":"l4_set_llm_tokens","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_llm_tokens'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_llm'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_llm","child_nav_key":"l4_set_llm_tools","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_llm_tools'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_llm'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_cat_admin","child_nav_key":"settings_blade_storage","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_storage'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_admin'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_storage","child_nav_key":"l4_set_stor_buckets","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_stor_buckets'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_storage'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_storage","child_nav_key":"l4_set_stor_schemas","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_stor_schemas'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_storage'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_storage","child_nav_key":"l4_set_stor_rep","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_stor_rep'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_storage'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_storage","child_nav_key":"l4_set_stor_backups","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_stor_backups'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_storage'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_cat_admin","child_nav_key":"settings_blade_cli","level":3,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_cli'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_admin'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_cli","child_nav_key":"l4_set_cli_tokens","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_cli_tokens'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_cli'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_cli","child_nav_key":"l4_set_cli_keys","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_cli_keys'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_cli'
  union all
  select 'cloudbaud', p.id, c.id, 'nav_contains', '{"kind":"nav_contains","parent_nav_key":"settings_blade_cli","child_nav_key":"l4_set_cli_scripts","level":4,"app_domain":"cloudbaud.com"}'::jsonb, true
  from saas.entities p
  join saas.entities c on c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'l4_set_cli_scripts'
  where p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_cli'
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true;

insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select 'cloudbaud', 'app', 'cloudbaud', 'nav_seed.settings_menu_applied', 'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'nav_seed',
    'app_domain', 'cloudbaud.com',
    'source', 'DEFAULT_SETTINGS_MENU_NODE',
    'node_count', 41,
    'settings_root', 'hub_settings',
    'run_id', '2026-12-02-cloudbaud-settings-nav',
    'operation_key', '24ac13605cdab2aab0d0578278d5d5ab',
    'attempt_key', 'a7f838716b0613874fafc56eb305660a',
    'event_key', 'e0e663efe122846f02bdb008afcb5031',
    'impersonated_as', 'admin@cloudbaud.com',
    'impersonated_by', 'synolic.factory',
    'impersonation_reason', 'seed_settings_blades_subtree'
  )
where not exists (
  select 1 from saas.events where payload->>'event_key' = 'e0e663efe122846f02bdb008afcb5031'
);

commit;
