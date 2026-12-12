-- =============================================================================
-- CBDC-SPOKE — Move Cover Letter into L4 under Role Alignment & Bio (above Resume)
-- Additive-only upsert of recruiter_app_alignment_l4_cover_letter + soft-archive
-- of redundant L3 recruiter_app_cover_letter and its old L4 children.
-- =============================================================================

begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
values
    ('cloudbaud', 'nav_item', 'recruiter_app_alignment_l4_cover_letter', 'Cover Letter', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"recruiter_app_alignment_l4_cover_letter","slug":"cover-letter","label":"Cover Letter","level":4,"rank":15,"order":15,"sort_order":15,"icon":"mail","roles":["recruiter"],"parent_id":"recruiter_app_alignment","href":"/apply/wtw-ai-architect?tab=alignment&section=cover-letter","landing_page":"/apply/wtw-ai-architect?tab=alignment&section=cover-letter"}'::jsonb)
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
  and c.slug = 'recruiter_app_alignment_l4_cover_letter'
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
  and c.slug = 'recruiter_app_alignment_l4_cover_letter'
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type)
do update set
    is_active = true,
    metadata = excluded.metadata;

-- Soft-archive redundant L3 Cover Letter node and its old L4 children
update saas.entities
set is_active = false, status = 'INACTIVE', updated_at = now()
where app_slug = 'cloudbaud'
  and entity_type = 'nav_item'
  and slug in (
      'recruiter_app_cover_letter',
      'recruiter_app_cover_letter_l4_picture',
      'recruiter_app_cover_letter_l4_contacts',
      'recruiter_app_cover_letter_l4_body'
  );

update saas.relationships r
set is_active = false
from saas.entities e
where r.app_slug = 'cloudbaud'
  and r.relationship_type = 'nav_contains'
  and (r.from_entity_id = e.id or r.to_entity_id = e.id)
  and e.app_slug = 'cloudbaud'
  and e.entity_type = 'nav_item'
  and e.slug in (
      'recruiter_app_cover_letter',
      'recruiter_app_cover_letter_l4_picture',
      'recruiter_app_cover_letter_l4_contacts',
      'recruiter_app_cover_letter_l4_body'
  );

commit;
