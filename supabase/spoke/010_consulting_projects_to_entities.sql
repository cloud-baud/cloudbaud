-- 010_consulting_projects_to_entities.sql  (CloudBaud Spoke, additive-only, idempotent)
-- Promotes legacy saas.consulting_projects rows into first-class Synolic primitives:
--   saas.entities (entity_type = 'consulting_project', slug = 'cp-<legacy id>', created_by = owner_id)
--   saas.relationships 'migrated_to' (legacy row mirror -> consulting_project) for lineage
--   saas.relationships 'has_close_doc' (consulting_project -> consulting_close_doc), when close docs exist
--   saas.events (append-only) with deterministic operation_key.
-- The legacy table is left untouched (never_drop_table); the app now reads/writes saas.entities only.

insert into saas.entities (entity_type, slug, name, created_by, is_active, status, data, created_at, updated_at)
select 'consulting_project',
       'cp-' || p.id,
       coalesce(nullif(p.title, ''), 'Untitled project'),
       p.owner_id,
       true,
       'ACTIVE',
       jsonb_strip_nulls(jsonb_build_object(
         'title', p.title, 'client', p.client, 'client_name', p.client_name,
         'status', p.status, 'progress', p.progress, 'stage', coalesce(p.stage, 'prospect'),
         'probability', p.probability, 'deal_value', p.deal_value,
         'expected_close_date', p.expected_close_date, 'close_reason', p.close_reason,
         'converted_to_engagement', p.converted_to_engagement,
         'owner_id', p.owner_id, 'legacy_id', p.id,
         '_source', jsonb_build_object('schema','saas','table','consulting_projects','id', p.id))),
       coalesce(p.created_at, now()),
       coalesce(p.updated_at, p.created_at, now())
from saas.consulting_projects p
on conflict (app_slug, entity_type, slug) do nothing;

insert into saas.entities (entity_type, slug, name, is_active, status, data, created_at)
select 'consulting_close_doc',
       'ccd-' || d.id,
       coalesce(d.file_name, d.doc_type, 'Close document'),
       true, 'ACTIVE',
       jsonb_strip_nulls(jsonb_build_object(
         'doc_type', d.doc_type, 'status', d.status, 'file_url', d.file_url, 'file_name', d.file_name,
         'uploaded_at', d.uploaded_at, 'approved_at', d.approved_at, 'notes', d.notes,
         'gdrive_file_id', d.gdrive_file_id, 'gdrive_webview_link', d.gdrive_webview_link,
         'gdrive_folder_id', d.gdrive_folder_id, 'legacy_opportunity_id', d.opportunity_id,
         '_source', jsonb_build_object('schema','saas','table','consulting_close_docs','id', d.id))),
       coalesce(d.created_at, now())
from saas.consulting_close_docs d
on conflict (app_slug, entity_type, slug) do nothing;

insert into saas.relationships (from_entity_id, to_entity_id, relationship_type, metadata)
select cp.id, cd.id, 'has_close_doc', jsonb_build_object('kind','has_close_doc','source','consulting_close_docs.opportunity_id')
from saas.entities cd
join saas.entities cp on cp.entity_type = 'consulting_project' and cp.slug = 'cp-' || (cd.data->>'legacy_opportunity_id')
where cd.entity_type = 'consulting_close_doc'
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;

insert into saas.relationships (from_entity_id, to_entity_id, relationship_type, metadata)
select r.id, cp.id, 'migrated_to', jsonb_build_object('kind','migrated_to','run_id','2026-12-08-cloudbaud-consulting-cutover')
from saas.entities r
join saas.entities cp on cp.entity_type = 'consulting_project' and cp.slug = 'cp-' || (r.data->>'source_id')
where r.entity_type = 'row' and r.data->>'source_schema' = 'saas' and r.data->>'source_table' = 'consulting_projects'
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;

insert into saas.events (entity_type, entity_slug, event_type, actor, payload)
select 'consulting_project', '*', 'consulting_project.migrated', 'synolic.factory', jsonb_build_object(
  'kind','migration', 'run_id','2026-12-08-cloudbaud-consulting-cutover', 'app_domain','cloudbaud.com',
  'source','saas.consulting_projects', 'target_entity_type','consulting_project',
  'entity_count', (select count(*) from saas.entities where entity_type = 'consulting_project'),
  'close_doc_count', (select count(*) from saas.entities where entity_type = 'consulting_close_doc'),
  'operation_key', md5('cloudbaud|CBDC-SPOKE|consulting_projects_to_entities'),
  'attempt_key', md5('cloudbaud|CBDC-SPOKE|consulting_projects_to_entities|' || clock_timestamp()::text),
  'event_key', md5('cloudbaud|CBDC-SPOKE|consulting_projects_to_entities|event|' || clock_timestamp()::text));

select slug, name, created_by, data->>'stage' stage, data->>'deal_value' deal_value
from saas.entities where entity_type = 'consulting_project' order by slug;
