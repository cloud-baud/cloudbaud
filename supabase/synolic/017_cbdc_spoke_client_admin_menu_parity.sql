-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Client Admin Full Menu-Tree Parity
-- Mode: APPLY (strictly additive, idempotent, zero DDL, preserve_existing_content)
-- Appends "client_admin" to data->'roles' on every active nav_item / slot_item
--   in saas.entities (app_slug = 'cloudbaud') visible to app_admin or app_owner
--   that does not already include client_admin.
-- ==============================================================================

do $$
declare
  v_updated int := 0;
  v_op_key  text := md5('cloudbaud|spoke|017_cbdc_spoke_client_admin_menu_parity|v1');
begin
  with updated_rows as (
    update saas.entities
    set data = jsonb_set(
      data,
      '{roles}',
      (data->'roles') || '["client_admin"]'::jsonb,
      true
    )
    where app_slug = 'cloudbaud'
      and entity_type in ('nav_item', 'slot_item')
      and is_active = true
      and jsonb_typeof(data->'roles') = 'array'
      and ((data->'roles') ? 'app_admin' or (data->'roles') ? 'app_owner')
      and not ((data->'roles') ? 'client_admin')
    returning id
  )
  select count(*) into v_updated from updated_rows;

  insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
  select
    'cloudbaud',
    'nav_item',
    'client_admin_menu_parity',
    'nav.client_admin_parity.applied',
    'admin@cloudbaud.com',
    jsonb_build_object(
      'operation_key', v_op_key,
      'updated_nav_items', v_updated,
      'mirrored_from', jsonb_build_array('app_owner', 'app_admin'),
      'target_role', 'client_admin'
    )
  where not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud' and e.payload->>'operation_key' = v_op_key
  );
end $$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
