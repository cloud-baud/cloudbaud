-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) — Product Apps & Security Groups
-- Provisions realwize, mergers360, nriessentials apps, security_groups,
-- has_role edges to synolic-hub roles, and jishnu-nath member_of edges.
-- Mode: ADDITIVE & IDEMPOTENT (zero custom tables; 4 canonical primitives only)
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- SECTION A: Seed app entities (realwize, mergers360, nriessentials)
-- ------------------------------------------------------------------------------
insert into udm.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'realwize',
    'app',
    'realwize',
    'RealWize',
    'ACTIVE',
    true,
    '{"domain":"realwize.pro","app_slug":"realwize","display_name":"RealWize"}'::jsonb
  ),
  (
    'mergers360',
    'app',
    'mergers360',
    'Mergers360',
    'ACTIVE',
    true,
    '{"domain":"mergers360.in","app_slug":"mergers360","display_name":"Mergers360"}'::jsonb
  ),
  (
    'nriessentials',
    'app',
    'nriessentials',
    'NRIEssentials',
    'ACTIVE',
    true,
    '{"domain":"nriessentials.com","app_slug":"nriessentials","display_name":"NRIEssentials"}'::jsonb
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
-- SECTION B: Seed app_admins + client_admins security_groups per product
-- ------------------------------------------------------------------------------
insert into udm.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'realwize',
    'security_group',
    'sg_realwize_app_admins',
    'RealWize App Admins',
    'ACTIVE',
    true,
    '{"app_slug":"realwize","email_alias":"admin@realwize.pro","role":"app_admin","scope":"app","description":"App-wide administrators for RealWize"}'::jsonb
  ),
  (
    'realwize',
    'security_group',
    'sg_realwize_client_admins',
    'RealWize Client Admins',
    'ACTIVE',
    true,
    '{"app_slug":"realwize","role":"client_admin","scope":"tenant","description":"Tenant-scoped administrators for RealWize workspaces"}'::jsonb
  ),
  (
    'mergers360',
    'security_group',
    'sg_mergers360_app_admins',
    'Mergers360 App Admins',
    'ACTIVE',
    true,
    '{"app_slug":"mergers360","email_alias":"admin@mergers360.in","role":"app_admin","scope":"app","description":"App-wide administrators for Mergers360"}'::jsonb
  ),
  (
    'mergers360',
    'security_group',
    'sg_mergers360_client_admins',
    'Mergers360 Client Admins',
    'ACTIVE',
    true,
    '{"app_slug":"mergers360","role":"client_admin","scope":"tenant","description":"Tenant-scoped administrators for Mergers360 workspaces"}'::jsonb
  ),
  (
    'nriessentials',
    'security_group',
    'sg_nriessentials_app_admins',
    'NRIEssentials App Admins',
    'ACTIVE',
    true,
    '{"app_slug":"nriessentials","email_alias":"admin@nriessentials.com","role":"app_admin","scope":"app","description":"App-wide administrators for NRIEssentials"}'::jsonb
  ),
  (
    'nriessentials',
    'security_group',
    'sg_nriessentials_client_admins',
    'NRIEssentials Client Admins',
    'ACTIVE',
    true,
    '{"app_slug":"nriessentials","role":"client_admin","scope":"tenant","description":"Tenant-scoped administrators for NRIEssentials workspaces"}'::jsonb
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
-- SECTION C: Link security groups -> canonical synolic-hub roles & jishnu-nath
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
  ('realwize',      'sg_realwize_app_admins',         'app_admin',    'app'),
  ('realwize',      'sg_realwize_client_admins',      'client_admin', 'tenant'),
  ('mergers360',    'sg_mergers360_app_admins',       'app_admin',    'app'),
  ('mergers360',    'sg_mergers360_client_admins',    'client_admin', 'tenant'),
  ('nriessentials', 'sg_nriessentials_app_admins',    'app_admin',    'app'),
  ('nriessentials', 'sg_nriessentials_client_admins', 'client_admin', 'tenant')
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
  jsonb_build_object('group_slug', m.sg_slug, 'granted_by', '034_cbdc_hub_product_security_groups'),
  true
from (values
  ('realwize',      'sg_realwize_app_admins'),
  ('mergers360',    'sg_mergers360_app_admins'),
  ('nriessentials', 'sg_nriessentials_app_admins')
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
  'rbac.product_security_groups_enabled',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|hub|034_cbdc_hub_product_security_groups|v1'),
    'apps_seeded', jsonb_build_array('realwize', 'mergers360', 'nriessentials'),
    'member_account', 'jish.nath@cloudbaud.com'
  )
from udm.entities a
where a.app_slug = 'cloudbaud'
  and a.entity_type = 'account'
  and a.slug = 'jishnu-nath'
  and not exists (
    select 1 from udm.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|hub|034_cbdc_hub_product_security_groups|v1')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
