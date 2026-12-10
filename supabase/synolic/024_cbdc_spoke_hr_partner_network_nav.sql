-- =============================================================================
-- CBDC-SPOKE — Partner Network L3 + L4 under Operations -> HR & People (ops_hr)
-- Additive-only idempotent upsert into saas.entities (nav_item) + saas.relationships (nav_contains).
-- =============================================================================

begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
values
    ('cloudbaud', 'nav_item', 'l3_ops_hr_partner_network', 'Partner Network',       'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_ops_hr_partner_network","slug":"partner-network","label":"Partner Network","level":3,"rank":45,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"ops_hr","landing_page":"/operations/hr/partner-network"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_ops_hr_pn_all',          'All Partners',          'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ops_hr_pn_all","slug":"all","label":"All Partners","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_ops_hr_partner_network","landing_page":"/operations/hr/partner-network"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_ops_hr_pn_orgs',         'Partner Organizations', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ops_hr_pn_orgs","slug":"organizations","label":"Partner Organizations","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_ops_hr_partner_network","landing_page":"/operations/hr/partner-network/organizations"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_ops_hr_pn_contacts',     'Partner Contacts',      'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_ops_hr_pn_contacts","slug":"contacts","label":"Partner Contacts","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_ops_hr_partner_network","landing_page":"/operations/hr/partner-network/contacts"}'::jsonb)
on conflict (app_slug, entity_type, slug)
do update set
    name = excluded.name,
    status = 'ACTIVE',
    is_active = true,
    data = excluded.data,
    updated_at = now();

update saas.entities c
set parent_id = p.id, updated_at = now()
from saas.entities p
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and p.app_slug = 'cloudbaud'
  and p.entity_type = 'nav_item'
  and c.slug in ('l3_ops_hr_partner_network', 'l4_ops_hr_pn_all', 'l4_ops_hr_pn_orgs', 'l4_ops_hr_pn_contacts')
  and p.slug = c.data->>'parent_id'
  and c.parent_id is distinct from p.id;

insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
    'cloudbaud',
    p.id,
    c.id,
    'nav_contains',
    jsonb_build_object(
        'kind', 'nav_contains',
        'parent_nav_key', p.slug,
        'child_nav_key', c.slug,
        'level', (c.data->>'level')::int
    ),
    true
from saas.entities c
join saas.entities p
  on p.app_slug = 'cloudbaud'
 and p.entity_type = 'nav_item'
 and p.slug = c.data->>'parent_id'
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug in ('l3_ops_hr_partner_network', 'l4_ops_hr_pn_all', 'l4_ops_hr_pn_orgs', 'l4_ops_hr_pn_contacts')
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type)
do update set
    is_active = true,
    metadata = excluded.metadata;

commit;
