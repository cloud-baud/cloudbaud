-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) — Security-Group Multi-App RBAC
-- Mode: ADDITIVE & IDEMPOTENT (zero custom tables; 4 canonical primitives only)
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- SECTION A: Upgrade udm.current_roles(p_app_slug) to resolve direct + security_group roles
-- ------------------------------------------------------------------------------
create or replace function udm.current_roles(p_app_slug text default 'cloudbaud')
returns text[] language sql stable security definer set search_path = udm, pg_temp as $$
  select coalesce(array_agg(distinct role_slug), '{}')
  from (
    -- 1. Direct per-app role assignment (account --has_role--> role)
    select r.slug as role_slug
    from udm.entities a
    join udm.relationships rel
      on rel.from_entity_id = a.id
     and rel.relationship_type = 'has_role'
     and rel.app_slug = p_app_slug
     and rel.is_active
    join udm.entities r
      on r.id = rel.to_entity_id
     and r.entity_type = 'role'
     and r.is_active
    where a.entity_type = 'account'
      and a.is_active
      and lower(a.data->>'email') = lower(coalesce(auth.jwt()->>'email', ''))

    union

    -- 2. Security-group inherited per-app role (account --member_of--> security_group --has_role--> role)
    select r.slug as role_slug
    from udm.entities a
    join udm.relationships m
      on m.from_entity_id = a.id
     and m.relationship_type = 'member_of'
     and m.is_active
    join udm.entities sg
      on sg.id = m.to_entity_id
     and sg.entity_type = 'security_group'
     and sg.app_slug = p_app_slug
     and sg.is_active
    join udm.relationships hr
      on hr.from_entity_id = sg.id
     and hr.relationship_type = 'has_role'
     and hr.app_slug = p_app_slug
     and hr.is_active
    join udm.entities r
      on r.id = hr.to_entity_id
     and r.entity_type = 'role'
     and r.is_active
    where a.entity_type = 'account'
      and a.is_active
      and lower(a.data->>'email') = lower(coalesce(auth.jwt()->>'email', ''))
  ) resolved;
$$;

grant execute on function udm.current_roles(text), udm.has_role(text, text) to anon, authenticated;

-- ------------------------------------------------------------------------------
-- SECTION B: Seed legalbench app entity + cloudbaud & legalbench security groups
-- ------------------------------------------------------------------------------
insert into udm.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'legalbench',
    'app',
    'legalbench',
    'LegalBench',
    'ACTIVE',
    true,
    '{"domain":"legalbench.in","app_slug":"legalbench","display_name":"LegalBench"}'::jsonb
  ),
  (
    'cloudbaud',
    'security_group',
    'sg_cloudbaud_app_admins',
    'CloudBaud App Admins',
    'ACTIVE',
    true,
    '{"app_slug":"cloudbaud","email_alias":"admin@cloudbaud.com","role":"app_admin","scope":"app","description":"App-wide administrators for CloudBaud"}'::jsonb
  ),
  (
    'cloudbaud',
    'security_group',
    'sg_cloudbaud_client_admins',
    'CloudBaud Client Admins',
    'ACTIVE',
    true,
    '{"app_slug":"cloudbaud","role":"client_admin","scope":"tenant","description":"Tenant-scoped administrators for CloudBaud workspaces"}'::jsonb
  ),
  (
    'legalbench',
    'security_group',
    'sg_legalbench_app_admins',
    'LegalBench App Admins',
    'ACTIVE',
    true,
    '{"app_slug":"legalbench","email_alias":"admin@legalbench.in","role":"app_admin","scope":"app","description":"App-wide administrators for LegalBench"}'::jsonb
  ),
  (
    'legalbench',
    'security_group',
    'sg_legalbench_client_admins',
    'LegalBench Client Admins',
    'ACTIVE',
    true,
    '{"app_slug":"legalbench","role":"client_admin","scope":"tenant","description":"Tenant-scoped administrators for LegalBench workspaces"}'::jsonb
  )
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data
  where udm.entities.name is distinct from excluded.name
     or udm.entities.status is distinct from 'ACTIVE'
     or udm.entities.is_active is distinct from true
     or udm.entities.data is distinct from excluded.data;

-- ------------------------------------------------------------------------------
-- SECTION C: Link security groups -> canonical synolic-hub roles & jishnu-nath -> app_admins
-- ------------------------------------------------------------------------------
insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  m.rel_app,
  sg.id,
  r.id,
  'has_role',
  jsonb_build_object('role', m.role_slug, 'group_slug', m.sg_slug, 'scope', m.scope),
  true
from (values
  ('cloudbaud',  'sg_cloudbaud_app_admins',    'app_admin',    'app'),
  ('cloudbaud',  'sg_cloudbaud_client_admins', 'client_admin', 'tenant'),
  ('legalbench', 'sg_legalbench_app_admins',   'app_admin',    'app'),
  ('legalbench', 'sg_legalbench_client_admins','client_admin', 'tenant')
) m(rel_app, sg_slug, role_slug, scope)
join udm.entities sg
  on sg.app_slug = m.rel_app
 and sg.entity_type = 'security_group'
 and sg.slug = m.sg_slug
 and sg.is_active = true
join udm.entities r
  on r.app_slug = 'synolic-hub'
 and r.entity_type = 'role'
 and r.slug = m.role_slug
 and r.is_active = true
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true
  where udm.relationships.metadata is distinct from excluded.metadata
     or udm.relationships.is_active is distinct from true;

insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  m.rel_app,
  a.id,
  sg.id,
  'member_of',
  jsonb_build_object('group_slug', m.sg_slug, 'granted_by', '033_cbdc_hub_security_groups_rbac'),
  true
from (values
  ('cloudbaud',  'sg_cloudbaud_app_admins'),
  ('legalbench', 'sg_legalbench_app_admins')
) m(rel_app, sg_slug)
join udm.entities a
  on a.app_slug = 'cloudbaud'
 and a.entity_type = 'account'
 and a.slug = 'jishnu-nath'
 and a.is_active = true
join udm.entities sg
  on sg.app_slug = m.rel_app
 and sg.entity_type = 'security_group'
 and sg.slug = m.sg_slug
 and sg.is_active = true
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true
  where udm.relationships.metadata is distinct from excluded.metadata
     or udm.relationships.is_active is distinct from true;

-- ------------------------------------------------------------------------------
-- SECTION D: Idempotent audit event
-- ------------------------------------------------------------------------------
insert into udm.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  a.id,
  'account',
  'jishnu-nath',
  'rbac.security_groups_enabled',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|hub|033_cbdc_hub_security_groups_rbac|v1'),
    'groups_seeded', jsonb_build_array(
      'sg_cloudbaud_app_admins',
      'sg_cloudbaud_client_admins',
      'sg_legalbench_app_admins',
      'sg_legalbench_client_admins'
    ),
    'member_account', 'jish.nath@cloudbaud.com'
  )
from udm.entities a
where a.app_slug = 'cloudbaud'
  and a.entity_type = 'account'
  and a.slug = 'jishnu-nath'
  and not exists (
    select 1 from udm.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|hub|033_cbdc_hub_security_groups_rbac|v1')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
