-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) — Soft-Archive Non-Standard Hub Nav Items
-- Mode: ADDITIVE / SOFT-ARCHIVE ONLY (never DELETE)
-- Policy: preserve_existing_content, nav.source_is_primitives, auth.role_l1_template
-- Operation Key: 24adc91786c8b46f816f9db445a8c0a3
-- ==============================================================================

begin;

with archived_entities as (
  update udm.entities
     set is_active = false,
         status = 'ARCHIVED'
   where app_slug = 'cloudbaud'
     and entity_type = 'nav_item'
     and is_active = true
  returning id, slug
),
archived_rels as (
  update udm.relationships
     set is_active = false
   where app_slug = 'cloudbaud'
     and relationship_type = 'nav_contains'
     and is_active = true
  returning id
)
insert into udm.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select 'cloudbaud', 'app', 'cloudbaud', 'nav_migration.archived_legacy_hub_nav', 'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'nav_migration',
    'app_domain', 'cloudbaud.com',
    'archived_entity_count', (select count(*)::int from archived_entities),
    'archived_rel_count', (select count(*)::int from archived_rels),
    'target_canonical_store', 'cbdc_spoke.saas.entities',
    'run_id', '2026-12-01-cloudbaud-nav-standardize',
    'operation_key', '24adc91786c8b46f816f9db445a8c0a3',
    'attempt_key', '651990906760816a3260d513466891b2',
    'event_key', '7162981344fc44de0663021095bf4a32',
    'impersonated_as', 'admin@cloudbaud.com',
    'impersonated_by', 'synolic.factory',
    'impersonation_reason', 'standardize_cloudbaud_nav_tree'
  )
where not exists (
  select 1 from udm.events where payload->>'event_key' = '7162981344fc44de0663021095bf4a32'
);

commit;
