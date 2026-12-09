-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Settings -> Company Profile Blade Nav Nodes
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'cloudbaud', 'nav_item', 'settings_blade_company', 'Company Profile', 'ACTIVE', true,
    '{"kind":"left_nav_item","nav_key":"settings_blade_company","slug":"company","label":"Company Profile","level":3,"rank":15,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_cat_general","landing_page":"/settings/company"}'::jsonb
  ),
  (
    'cloudbaud', 'nav_item', 'l4_set_comp_profile', 'Legal Entity', 'ACTIVE', true,
    '{"kind":"filter_nav_item","nav_key":"l4_set_comp_profile","slug":"legal-entity","label":"Legal Entity","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_company","landing_page":null}'::jsonb
  ),
  (
    'cloudbaud', 'nav_item', 'l4_set_comp_tax', 'Tax IDs (UBI & EIN)', 'ACTIVE', true,
    '{"kind":"filter_nav_item","nav_key":"l4_set_comp_tax","slug":"tax-ids","label":"Tax IDs (UBI & EIN)","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_company","landing_page":null}'::jsonb
  ),
  (
    'cloudbaud', 'nav_item', 'l4_set_comp_officers', 'Officers & Signatories', 'ACTIVE', true,
    '{"kind":"filter_nav_item","nav_key":"l4_set_comp_officers","slug":"officers","label":"Officers & Signatories","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_company","landing_page":null}'::jsonb
  ),
  (
    'cloudbaud', 'nav_item', 'l4_set_comp_entities', 'All Owned Entities', 'ACTIVE', true,
    '{"kind":"filter_nav_item","nav_key":"l4_set_comp_entities","slug":"owned-entities","label":"All Owned Entities","level":4,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"settings_blade_company","landing_page":null}'::jsonb
  )
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data;

update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_company'
  and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_general'
  and c.parent_id is distinct from p.id;

update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item'
  and c.slug in ('l4_set_comp_profile', 'l4_set_comp_tax', 'l4_set_comp_officers', 'l4_set_comp_entities')
  and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_company'
  and c.parent_id is distinct from p.id;

insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
  select 'cloudbaud', f.id, t.id, 'nav_contains',
    jsonb_build_object(
      'kind', 'nav_contains',
      'parent_nav_key', r.parent_key,
      'child_nav_key', r.child_key,
      'level', r.lvl,
      'app_domain', 'cloudbaud.com'
    ),
    true
  from (values
    ('settings_cat_general',   'settings_blade_company', 3),
    ('settings_blade_company', 'l4_set_comp_profile',    4),
    ('settings_blade_company', 'l4_set_comp_tax',        4),
    ('settings_blade_company', 'l4_set_comp_officers',   4),
    ('settings_blade_company', 'l4_set_comp_entities',   4)
  ) r(parent_key, child_key, lvl)
  join saas.entities f on f.app_slug = 'cloudbaud' and f.entity_type = 'nav_item' and f.slug = r.parent_key
  join saas.entities t on t.app_slug = 'cloudbaud' and t.entity_type = 'nav_item' and t.slug = r.child_key
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true;

insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  c.id,
  'nav_item',
  'settings_blade_company',
  'nav_seed.company_profile_blade_applied',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|021_cbdc_spoke_company_profile_settings_nav|v1'),
    'node_count', 5,
    'parent_key', 'settings_cat_general',
    'blade_slug', 'company'
  )
from saas.entities c
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug = 'settings_blade_company'
  and not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|spoke|021_cbdc_spoke_company_profile_settings_nav|v1')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
