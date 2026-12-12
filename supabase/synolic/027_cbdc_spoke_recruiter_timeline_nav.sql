-- =============================================================================
-- CBDC-SPOKE — Recruiter Engagement Timeline L3 Menu under Application
-- Additive-only idempotent upsert into saas.entities (nav_item) + saas.relationships (nav_contains).
-- =============================================================================

begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
values
    ('cloudbaud', 'nav_item', 'recruiter_app_timeline', 'Engagement Timeline', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"recruiter_app_timeline","slug":"application-timeline","label":"Engagement Timeline","level":3,"rank":40,"order":40,"sort_order":40,"icon":"clock","section":"Application","roles":["recruiter"],"parent_id":"hub_home","href":"/apply/wtw-ai-architect?tab=timeline","landing_page":"/apply/wtw-ai-architect?tab=timeline"}'::jsonb)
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
  and c.slug = 'recruiter_app_timeline'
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
  and c.slug = 'recruiter_app_timeline'
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type)
do update set
    is_active = true,
    metadata = excluded.metadata;

commit;
