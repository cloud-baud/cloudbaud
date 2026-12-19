-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Seed standard "Login Activity" L4 nav item under Settings -> Profile & Roles
-- Restricted strictly to app_admin and app_owner roles.
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 canonical primitives only)
-- ==============================================================================

begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
values (
  'cloudbaud',
  'nav_item',
  'l4_set_prof_login_activity',
  'Login Activity',
  'ACTIVE',
  true,
  '{
    "kind": "filter_nav_item",
    "nav_key": "l4_set_prof_login_activity",
    "slug": "login-activity",
    "label": "Login Activity",
    "level": 4,
    "rank": 40,
    "sort_order": 40,
    "parent_id": "settings_blade_profile",
    "landing_page": "/settings/profile/login-activity",
    "roles": ["app_admin", "app_owner"]
  }'::jsonb
)
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = coalesce(saas.entities.data, '{}'::jsonb) || excluded.data,
      updated_at = now()
  where saas.entities.name is distinct from excluded.name
     or saas.entities.status is distinct from 'ACTIVE'
     or saas.entities.is_active is distinct from true
     or (coalesce(saas.entities.data, '{}'::jsonb) || excluded.data) is distinct from saas.entities.data;

-- Mirror parent_id UUID column to settings_blade_profile
update saas.entities c
set parent_id = p.id,
    updated_at = now()
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug = 'l4_set_prof_login_activity'
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and p.slug = 'settings_blade_profile'
  and c.parent_id is distinct from p.id;

-- Upsert nav_contains relationship from settings_blade_profile -> l4_set_prof_login_activity
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'cloudbaud',
  f.id,
  t.id,
  'nav_contains',
  jsonb_build_object(
    'kind', 'nav_contains',
    'parent_nav_key', 'settings_blade_profile',
    'child_nav_key', 'l4_set_prof_login_activity',
    'level', 4,
    'app_domain', 'cloudbaud.com'
  ),
  true
from saas.entities f
join saas.entities t
  on t.app_slug = 'cloudbaud'
 and t.entity_type = 'nav_item'
 and t.slug = 'l4_set_prof_login_activity'
where f.app_slug = 'cloudbaud'
  and f.entity_type = 'nav_item'
  and f.slug = 'settings_blade_profile'
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true;

-- Idempotent append-only audit event
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'nav_item',
  'l4_set_prof_login_activity',
  'nav.settings_login_activity_seeded',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'nav_seed',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'parent_nav_key', 'settings_blade_profile',
    'nav_key', 'l4_set_prof_login_activity',
    'roles', jsonb_build_array('app_admin', 'app_owner'),
    'source', '048_cbdc_spoke_settings_login_activity_nav',
    'operation_key', 'cbdc-spoke:nav:l4_set_prof_login_activity:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:nav:l4_set_prof_login_activity:v1'
);

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
