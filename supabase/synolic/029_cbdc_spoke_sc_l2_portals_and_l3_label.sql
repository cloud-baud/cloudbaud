-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — SC Cont Education L3 Label & L2 Portals
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

begin;

-- 1. Preserve workspace name ('SC Cont Education') while adding L3-only label
update saas.entities
set data = coalesce(data, '{}'::jsonb) || '{"l3_label": "Collaboration Workspace"}'::jsonb
where app_slug = 'cloudbaud'
  and entity_type = 'workspace'
  and slug = 'sc-cont-education';

-- 2. Upsert 3 L2 orchestration portal nav_item entities under hub_home
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'cloudbaud',
    'nav_item',
    'l2_sc_portal_seattle_technical',
    'seattle-technical.com',
    'ACTIVE',
    true,
    '{
      "kind": "app_nav_item",
      "nav_key": "l2_sc_portal_seattle_technical",
      "slug": "portal-seattle-technical",
      "label": "seattle-technical.com",
      "level": 2,
      "rank": 20,
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "hub_home",
      "landing_page": "https://seattle-technical.com",
      "external_url": "https://seattle-technical.com",
      "open_in_new_tab": true,
      "pin_in_l2_all_domains": true,
      "portal_role": "SeaTec LMS & Student Labs",
      "visible_in_workspaces": ["sc-cont-education", "sc-bootcamp"]
    }'::jsonb
  ),
  (
    'cloudbaud',
    'nav_item',
    'l2_sc_portal_usjobs',
    'usjobs.site',
    'ACTIVE',
    true,
    '{
      "kind": "app_nav_item",
      "nav_key": "l2_sc_portal_usjobs",
      "slug": "portal-usjobs",
      "label": "usjobs.site",
      "level": 2,
      "rank": 30,
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "hub_home",
      "landing_page": "https://usjobs.site",
      "external_url": "https://usjobs.site",
      "open_in_new_tab": true,
      "pin_in_l2_all_domains": true,
      "portal_role": "Student Portfolios & Application Tracking",
      "visible_in_workspaces": ["sc-cont-education", "sc-bootcamp"]
    }'::jsonb
  ),
  (
    'cloudbaud',
    'nav_item',
    'l2_sc_portal_scc_ce',
    'Seattle Central Continuing Ed',
    'ACTIVE',
    true,
    '{
      "kind": "app_nav_item",
      "nav_key": "l2_sc_portal_scc_ce",
      "slug": "portal-scc-ce",
      "label": "Seattle Central Continuing Ed",
      "level": 2,
      "rank": 40,
      "roles": ["app_admin", "sys_admin", "client_admin", "architect"],
      "parent_id": "hub_home",
      "landing_page": "https://ce.seattlecentral.edu/",
      "external_url": "https://ce.seattlecentral.edu/",
      "open_in_new_tab": true,
      "pin_in_l2_all_domains": true,
      "portal_role": "Seattle Central College Continuing Education",
      "visible_in_workspaces": ["sc-cont-education", "sc-bootcamp"]
    }'::jsonb
  )
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data;

-- 3. Mirror parent_id UUID column on saas.entities to hub_home
update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug in (
    'l2_sc_portal_seattle_technical',
    'l2_sc_portal_usjobs',
    'l2_sc_portal_scc_ce'
  )
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.slug = 'hub_home'
  and c.parent_id is distinct from p.id;

-- 4. Upsert nav_contains relationships from hub_home to each L2 portal item
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'cloudbaud',
  f.id,
  t.id,
  'nav_contains',
  jsonb_build_object(
    'kind', 'nav_contains',
    'parent_nav_key', 'hub_home',
    'child_nav_key', t.slug,
    'level', 2,
    'app_domain', 'cloudbaud.com'
  ),
  true
from saas.entities f
join saas.entities t
  on t.app_slug = 'cloudbaud'
 and t.entity_type = 'nav_item'
 and t.slug in (
   'l2_sc_portal_seattle_technical',
   'l2_sc_portal_usjobs',
   'l2_sc_portal_scc_ce'
 )
where f.app_slug = 'cloudbaud'
  and f.entity_type = 'nav_item'
  and f.slug = 'hub_home'
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true;

-- 5. Append idempotent audit event
insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  w.id,
  'workspace',
  'sc-cont-education',
  'nav_seed.sc_l2_portals_and_l3_label_applied',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|029_cbdc_spoke_sc_l2_portals_and_l3_label|v1'),
    'l3_label', 'Collaboration Workspace',
    'portals', jsonb_build_array(
      'l2_sc_portal_seattle_technical',
      'l2_sc_portal_usjobs',
      'l2_sc_portal_scc_ce'
    )
  )
from saas.entities w
where w.app_slug = 'cloudbaud'
  and w.entity_type = 'workspace'
  and w.slug = 'sc-cont-education'
  and not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|spoke|029_cbdc_spoke_sc_l2_portals_and_l3_label|v1')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
