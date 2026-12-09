-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) — Additive Client Admin & Household/CPA Roles
-- Mode: APPLY (strictly additive, idempotent, zero DDL, preserve_existing_content)
-- Fixes missing L1 menu for jish.nath@cloudbaud.com by seeding the canonical
--   client_admin role, spouse_cofiler, cpa_external, their accounts, and has_role
--   edges in udm so udm.current_roles('cloudbaud') returns ['client_admin'].
-- ==============================================================================

do $$
declare
  v_app    uuid;
  v_op_key text := md5('cloudbaud|hub|016_cbdc_hub_client_admin_and_roles|v1');
begin
  select id into v_app
  from udm.entities
  where app_slug = 'cloudbaud' and entity_type = 'app' and slug = 'cloudbaud'
  limit 1;

  if v_app is null then
    raise exception 'cloudbaud app entity missing in udm.entities (run 002_cbdc_hub_primitives_and_archived.sql first)';
  end if;

  -- 1. Seed canonical client_admin + finance/tax app roles
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'role', 'client_admin', 'Client Admin', v_app,
     '{"scope":"tenant","is_staple":true,"business_data":"allow","can_manage_tenant_access":true,"inherits_menu_from":"app_owner","assignable_by":"app_owner"}'::jsonb),
    ('cloudbaud', 'role', 'spouse_cofiler', 'Spouse / Co-Filer', v_app,
     '{"scope":"app","business_data":"allow","domain":"finance","access":"granted_per_return","can_edit":true,"assignable_by":"app_owner"}'::jsonb),
    ('cloudbaud', 'role', 'cpa_external', 'CPA (External)', v_app,
     '{"scope":"app","business_data":"allow","domain":"finance","access":"granted_per_return","can_edit":false,"can_comment":true,"editable_fields":["amount_cpa"],"assignable_by":"app_owner"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  -- 2. Seed accounts (jish.nath@cloudbaud.com, deepika_nath@ymail.com, David Rumsey CPA)
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'account', 'jishnu-nath',         'Jishnu Nath',               v_app, '{"email":"jish.nath@cloudbaud.com","is_break_glass":false}'::jsonb),
    ('cloudbaud', 'account', 'deepika-nath',        'Deepika Nath',              v_app, '{"email":"deepika_nath@ymail.com","email_confirmed_by_owner":true}'::jsonb),
    ('cloudbaud', 'account', 'david-rumsey',        'David Rumsey CPA',          v_app, '{"email":"taxprep@davidrumseycpa.com","alt_emails":["davidr8415@gmail.com"]}'::jsonb),
    ('cloudbaud', 'account', 'david-rumsey-google', 'David Rumsey CPA (Google)', v_app, '{"email":"davidr8415@gmail.com","primary_account_slug":"david-rumsey"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  -- 3. Link app -[defines_role]-> role
  insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
  select 'cloudbaud', v_app, r.id, 'defines_role', jsonb_build_object('role', r.slug, 'scope', r.data->>'scope')
  from udm.entities r
  where r.app_slug = 'cloudbaud'
    and r.entity_type = 'role'
    and r.slug in ('client_admin', 'spouse_cofiler', 'cpa_external')
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;

  -- 4. Link account -[has_role]-> role
  insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
  select 'cloudbaud', a.id, r.id, 'has_role', jsonb_build_object('role', r.slug)
  from (values
    ('jishnu-nath',         'client_admin'),
    ('deepika-nath',        'spouse_cofiler'),
    ('david-rumsey',        'cpa_external'),
    ('david-rumsey-google', 'cpa_external')
  ) m(acct, role)
  join udm.entities a on a.app_slug = 'cloudbaud' and a.entity_type = 'account' and a.slug = m.acct
  join udm.entities r on r.app_slug = 'cloudbaud' and r.entity_type = 'role'    and r.slug = m.role
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;

  -- 5. Idempotent append-only audit event
  insert into udm.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
  select
    'cloudbaud',
    v_app,
    'app',
    'cloudbaud',
    'roles.client_admin.seeded',
    'admin@cloudbaud.com',
    jsonb_build_object(
      'operation_key', v_op_key,
      'client_admin_email', 'jish.nath@cloudbaud.com',
      'roles_seeded', jsonb_build_array('client_admin', 'spouse_cofiler', 'cpa_external')
    )
  where not exists (
    select 1 from udm.events e
    where e.app_slug = 'cloudbaud' and e.payload->>'operation_key' = v_op_key
  );
end $$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
