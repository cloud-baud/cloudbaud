-- =============================================================================
-- CBDC-SPOKE — Recruiter Alignment L4 Menus under Role Alignment & Bio
-- Additive-only idempotent upsert into saas.entities (nav_item) + saas.relationships (nav_contains).
-- =============================================================================

begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
values
    ('cloudbaud', 'nav_item', 'recruiter_app_alignment_l4_job_description', 'Job Description',    'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"recruiter_app_alignment_l4_job_description","slug":"job-description","label":"Job Description","level":4,"rank":10,"order":10,"sort_order":10,"icon":"file-text","roles":["recruiter"],"parent_id":"recruiter_app_alignment","href":"/apply/wtw-ai-architect?tab=alignment&section=job-description","landing_page":"/apply/wtw-ai-architect?tab=alignment&section=job-description"}'::jsonb),
    ('cloudbaud', 'nav_item', 'recruiter_app_alignment_l4_resume',          'Resume',             'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"recruiter_app_alignment_l4_resume","slug":"resume","label":"Resume","level":4,"rank":20,"order":20,"sort_order":20,"icon":"file-text","roles":["recruiter"],"parent_id":"recruiter_app_alignment","href":"/apply/wtw-ai-architect?tab=alignment&section=resume","landing_page":"/apply/wtw-ai-architect?tab=alignment&section=resume"}'::jsonb),
    ('cloudbaud', 'nav_item', 'recruiter_app_alignment_l4_snapshot',        'Alignment Snapshot', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"recruiter_app_alignment_l4_snapshot","slug":"snapshot","label":"Alignment Snapshot","level":4,"rank":30,"order":30,"sort_order":30,"icon":"target","roles":["recruiter"],"parent_id":"recruiter_app_alignment","href":"/apply/wtw-ai-architect?tab=alignment&section=snapshot","landing_page":"/apply/wtw-ai-architect?tab=alignment&section=snapshot"}'::jsonb)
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
  and c.slug in (
      'recruiter_app_alignment_l4_job_description',
      'recruiter_app_alignment_l4_resume',
      'recruiter_app_alignment_l4_snapshot'
  )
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
  and c.slug in (
      'recruiter_app_alignment_l4_job_description',
      'recruiter_app_alignment_l4_resume',
      'recruiter_app_alignment_l4_snapshot'
  )
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type)
do update set
    is_active = true,
    metadata = excluded.metadata;

commit;
