-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Home L2 Workspace Tabs
-- Adds RealWize Workspace, Mergers360, LegalBench, NRIEssentials, Seattle-Tech,
-- Rudraja under hub_home, and Seattle-Tech under hub_engineering
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

begin;

-- 1. Upsert internal L2 nav_item entities under hub_home & hub_engineering (Home-only visibility)
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'cloudbaud',
    'nav_item',
    'app_home_realwize',
    'RealWize Workspace',
    'ACTIVE',
    true,
    '{
      "kind": "app_nav_item",
      "nav_key": "app_home_realwize",
      "slug": "realwize",
      "label": "RealWize Workspace",
      "level": 2,
      "rank": 20,
      "l2_align": "right",
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "hub_home",
      "landing_page": "/home/realwize",
      "home_only": true,
      "hidden_in_workspaces": ["sc-cont-education", "sc-bootcamp", "wtw-ai-architect"]
    }'::jsonb
  ),
  (
    'cloudbaud',
    'nav_item',
    'app_home_mergers360',
    'Mergers360',
    'ACTIVE',
    true,
    '{
      "kind": "app_nav_item",
      "nav_key": "app_home_mergers360",
      "slug": "mergers360",
      "label": "Mergers360",
      "level": 2,
      "rank": 30,
      "l2_align": "right",
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "hub_home",
      "landing_page": "/home/mergers360",
      "home_only": true,
      "hidden_in_workspaces": ["sc-cont-education", "sc-bootcamp", "wtw-ai-architect"]
    }'::jsonb
  ),
  (
    'cloudbaud',
    'nav_item',
    'app_home_legalbench',
    'LegalBench',
    'ACTIVE',
    true,
    '{
      "kind": "app_nav_item",
      "nav_key": "app_home_legalbench",
      "slug": "legalbench",
      "label": "LegalBench",
      "level": 2,
      "rank": 40,
      "l2_align": "right",
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "hub_home",
      "landing_page": "/home/legalbench",
      "home_only": true,
      "hidden_in_workspaces": ["sc-cont-education", "sc-bootcamp", "wtw-ai-architect"]
    }'::jsonb
  ),
  (
    'cloudbaud',
    'nav_item',
    'app_home_nriessentials',
    'NRIEssentials',
    'ACTIVE',
    true,
    '{
      "kind": "app_nav_item",
      "nav_key": "app_home_nriessentials",
      "slug": "nriessentials",
      "label": "NRIEssentials",
      "level": 2,
      "rank": 50,
      "l2_align": "right",
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "hub_home",
      "landing_page": "/home/nriessentials",
      "home_only": true,
      "hidden_in_workspaces": ["sc-cont-education", "sc-bootcamp", "wtw-ai-architect"]
    }'::jsonb
  ),
  (
    'cloudbaud',
    'nav_item',
    'app_home_seattle_tech',
    'Seattle-Tech',
    'ACTIVE',
    true,
    '{
      "kind": "app_nav_item",
      "nav_key": "app_home_seattle_tech",
      "slug": "seattle-tech",
      "label": "Seattle-Tech",
      "level": 2,
      "rank": 55,
      "l2_align": "right",
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "hub_home",
      "landing_page": "/home/seattle-tech",
      "home_only": true,
      "app_group": "business",
      "hidden_in_workspaces": ["sc-cont-education", "sc-bootcamp", "wtw-ai-architect"]
    }'::jsonb
  ),
  (
    'cloudbaud',
    'nav_item',
    'app_home_rb',
    'Rudraja',
    'ACTIVE',
    true,
    '{
      "kind": "app_nav_item",
      "nav_key": "app_home_rb",
      "slug": "rb",
      "label": "Rudraja",
      "level": 2,
      "rank": 90,
      "l2_align": "right",
      "app_group": "individual",
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "hub_home",
      "landing_page": "/home/rb",
      "home_only": true,
      "hidden_in_workspaces": ["sc-cont-education", "sc-bootcamp", "wtw-ai-architect"]
    }'::jsonb
  ),
  (
    'cloudbaud',
    'nav_item',
    'app_eng_seattle_tech',
    'Seattle-Tech',
    'ACTIVE',
    true,
    '{
      "kind": "app_nav_item",
      "nav_key": "app_eng_seattle_tech",
      "slug": "seattle-tech",
      "label": "Seattle-Tech",
      "level": 2,
      "rank": 40,
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "hub_engineering",
      "landing_page": "/engineering/seattle-tech",
      "home_only": true,
      "app_group": "business",
      "hidden_in_workspaces": ["sc-cont-education", "sc-bootcamp", "wtw-ai-architect"]
    }'::jsonb
  )
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data
  where saas.entities.name is distinct from excluded.name
     or saas.entities.status is distinct from 'ACTIVE'
     or saas.entities.is_active is distinct from true
     or saas.entities.data is distinct from excluded.data;

-- 2. Mirror parent_id UUID column on saas.entities to hub_home and hub_engineering
update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug in (
    'app_home_realwize',
    'app_home_mergers360',
    'app_home_legalbench',
    'app_home_nriessentials',
    'app_home_seattle_tech',
    'app_home_rb'
  )
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.slug = 'hub_home'
  and c.parent_id is distinct from p.id;

update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug = 'app_eng_seattle_tech'
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.slug = 'hub_engineering'
  and c.parent_id is distinct from p.id;

-- 3. Upsert nav_contains relationships from hub_home and hub_engineering to each L2 item
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'cloudbaud',
  f.id,
  t.id,
  'nav_contains',
  jsonb_build_object(
    'kind', 'nav_contains',
    'parent_nav_key', f.slug,
    'child_nav_key', t.slug,
    'level', 2,
    'app_domain', 'cloudbaud.com'
  ),
  true
from saas.entities f
join saas.entities t
  on t.app_slug = 'cloudbaud'
 and t.entity_type = 'nav_item'
where f.app_slug = 'cloudbaud'
  and f.entity_type = 'nav_item'
  and (
    (f.slug = 'hub_home' and t.slug in (
      'app_home_realwize',
      'app_home_mergers360',
      'app_home_legalbench',
      'app_home_nriessentials',
      'app_home_seattle_tech',
      'app_home_rb'
    ))
    or (f.slug = 'hub_engineering' and t.slug = 'app_eng_seattle_tech')
  )
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true
  where saas.relationships.metadata is distinct from excluded.metadata
     or saas.relationships.is_active is distinct from true;

-- 4. Append idempotent audit event
insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  p.id,
  'nav_item',
  'hub_home',
  'nav_seed.home_l2_workspaces_applied',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|031_cbdc_spoke_home_l2_workspaces|v3'),
    'parent_nav_keys', jsonb_build_array('hub_home', 'hub_engineering'),
    'items', jsonb_build_array(
      'app_home_realwize',
      'app_home_mergers360',
      'app_home_legalbench',
      'app_home_nriessentials',
      'app_home_seattle_tech',
      'app_home_rb',
      'app_eng_seattle_tech'
    )
  )
from saas.entities p
where p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.slug = 'hub_home'
  and not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|spoke|031_cbdc_spoke_home_l2_workspaces|v3')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
