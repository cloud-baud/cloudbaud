-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Pilot: 161-D Kankulia Cross-App Mounted Workspaces
--   1) kankulia-161d-maintenance (cloudbaud <-> realwize)
--   2) kankulia-161d-litigation  (cloudbaud <-> legalbench)
-- Both reference canonical asset cloudbaud:office:office-cloudbaud-india-kolkata.
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm) — Canonical Hub workspaces, mounted_in, member_of
-- ------------------------------------------------------------------------------
begin;

insert into udm.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'synolic-hub',
    'workspace',
    'kankulia-161d-maintenance',
    '161-D Kankulia — Maintenance',
    'ACTIVE',
    true,
    '{
      "kind": "workspace",
      "workspace_uid": "ws:kankulia-161d-maintenance",
      "slug": "kankulia-161d-maintenance",
      "name": "161-D Kankulia — Maintenance",
      "workspace_kind": "cross_app",
      "status": "active",
      "owner_org_slug": "org-cloudbaud-llc",
      "owner_app_slug": "cloudbaud",
      "custodian_app_slug": "realwize",
      "target_app_slug": "realwize",
      "target_domain": "realwize.pro",
      "nav_mode": "isolated",
      "data_spoke": "cbdc-spoke",
      "subject_asset_refs": ["cloudbaud:office:office-cloudbaud-india-kolkata"],
      "mounted_apps": [
        {"app_slug": "cloudbaud", "domain": "cloudbaud.com", "mount_role": "client_owner", "lens": "owner_ops"},
        {"app_slug": "realwize", "domain": "realwize.pro", "mount_role": "execution_app", "lens": "property_maintenance"}
      ],
      "bot_name": "RealWize Property Assistant",
      "l3_label": "161-D Kankulia · Maintenance"
    }'::jsonb
  ),
  (
    'synolic-hub',
    'workspace',
    'kankulia-161d-litigation',
    '161-D Kankulia — Litigation',
    'ACTIVE',
    true,
    '{
      "kind": "workspace",
      "workspace_uid": "ws:kankulia-161d-litigation",
      "slug": "kankulia-161d-litigation",
      "name": "161-D Kankulia — Litigation",
      "workspace_kind": "cross_app",
      "status": "active",
      "owner_org_slug": "org-cloudbaud-llc",
      "owner_app_slug": "cloudbaud",
      "custodian_app_slug": "legalbench",
      "target_app_slug": "legalbench",
      "target_domain": "legalbench.in",
      "nav_mode": "isolated",
      "data_spoke": "cbdc-spoke",
      "subject_asset_refs": ["cloudbaud:office:office-cloudbaud-india-kolkata"],
      "mounted_apps": [
        {"app_slug": "cloudbaud", "domain": "cloudbaud.com", "mount_role": "client_owner", "lens": "client_overview"},
        {"app_slug": "legalbench", "domain": "legalbench.in", "mount_role": "execution_app", "lens": "litigation_case"}
      ],
      "bot_name": "LegalBench Litigation Assistant",
      "l3_label": "161-D Kankulia · Litigation"
    }'::jsonb
  )
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = coalesce(udm.entities.data, '{}'::jsonb) || excluded.data
  where udm.entities.name is distinct from excluded.name
     or udm.entities.status is distinct from 'ACTIVE'
     or udm.entities.is_active is distinct from true
     or (coalesce(udm.entities.data, '{}'::jsonb) || excluded.data) is distinct from udm.entities.data;

-- Mount each workspace simultaneously into its involved apps (mounted_in)
insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'synolic-hub',
  ws.id,
  app.id,
  'mounted_in',
  m.meta,
  true
from (values
  (
    'kankulia-161d-maintenance',
    'cloudbaud',
    '{"mount_role":"client_owner","lens":"owner_ops","workspace_uid":"ws:kankulia-161d-maintenance","target_app_slug":"cloudbaud"}'::jsonb
  ),
  (
    'kankulia-161d-maintenance',
    'realwize',
    '{"mount_role":"execution_app","lens":"property_maintenance","workspace_uid":"ws:kankulia-161d-maintenance","target_app_slug":"realwize"}'::jsonb
  ),
  (
    'kankulia-161d-litigation',
    'cloudbaud',
    '{"mount_role":"client_owner","lens":"client_overview","workspace_uid":"ws:kankulia-161d-litigation","target_app_slug":"cloudbaud"}'::jsonb
  ),
  (
    'kankulia-161d-litigation',
    'legalbench',
    '{"mount_role":"execution_app","lens":"litigation_case","workspace_uid":"ws:kankulia-161d-litigation","target_app_slug":"legalbench"}'::jsonb
  )
) m(ws_slug, app_slug, meta)
join udm.entities ws
  on ws.app_slug = 'synolic-hub'
 and ws.entity_type = 'workspace'
 and ws.slug = m.ws_slug
 and ws.is_active = true
join udm.entities app
  on app.app_slug = m.app_slug
 and app.entity_type = 'app'
 and app.slug = m.app_slug
 and app.is_active = true
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true
  where udm.relationships.metadata is distinct from excluded.metadata
     or udm.relationships.is_active is distinct from true;

-- Canonical Hub collaborator membership edges (account --member_of--> workspace)
insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'synolic-hub',
  a.id,
  ws.id,
  'member_of',
  m.meta,
  true
from (values
  (
    'kankulia-161d-maintenance',
    '{"access":"owner","role":"app_admin","workspace_role":"owner","allowed_apps":["cloudbaud","realwize"],"invited_from_app":"cloudbaud","workspace_uid":"ws:kankulia-161d-maintenance"}'::jsonb
  ),
  (
    'kankulia-161d-litigation',
    '{"access":"owner","role":"app_admin","workspace_role":"owner","allowed_apps":["cloudbaud","legalbench"],"invited_from_app":"cloudbaud","workspace_uid":"ws:kankulia-161d-litigation"}'::jsonb
  )
) m(ws_slug, meta)
join udm.entities a
  on a.app_slug = 'cloudbaud'
 and a.entity_type = 'account'
 and a.slug = 'jishnu-nath'
 and a.is_active = true
join udm.entities ws
  on ws.app_slug = 'synolic-hub'
 and ws.entity_type = 'workspace'
 and ws.slug = m.ws_slug
 and ws.is_active = true
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true
  where udm.relationships.metadata is distinct from excluded.metadata
     or udm.relationships.is_active is distinct from true;

insert into udm.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  ws.id,
  'workspace',
  'kankulia-161d-maintenance',
  'workspace.cross_app_pilot_provisioned',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|hub|037_cbdc_kankulia_cross_app_workspaces_pilot|v1'),
    'workspaces', jsonb_build_array('kankulia-161d-maintenance', 'kankulia-161d-litigation'),
    'subject_asset', 'cloudbaud:office:office-cloudbaud-india-kolkata'
  )
from udm.entities ws
where ws.app_slug = 'synolic-hub'
  and ws.entity_type = 'workspace'
  and ws.slug = 'kankulia-161d-maintenance'
  and not exists (
    select 1 from udm.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|hub|037_cbdc_kankulia_cross_app_workspaces_pilot|v1')
  );

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas) — Spoke workspace projections & governs_asset
-- ------------------------------------------------------------------------------
begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'cloudbaud',
    'workspace',
    'kankulia-161d-maintenance',
    '161-D Kankulia — Maintenance',
    'ACTIVE',
    true,
    '{
      "kind": "workspace",
      "workspace_uid": "ws:kankulia-161d-maintenance",
      "slug": "kankulia-161d-maintenance",
      "name": "161-D Kankulia — Maintenance",
      "workspace_kind": "cross_app",
      "status": "active",
      "owner_org_slug": "org-cloudbaud-llc",
      "owner_app_slug": "cloudbaud",
      "custodian_app_slug": "realwize",
      "target_app_slug": "realwize",
      "target_domain": "realwize.pro",
      "nav_mode": "isolated",
      "data_spoke": "cbdc-spoke",
      "subject_asset_refs": ["cloudbaud:office:office-cloudbaud-india-kolkata"],
      "mounted_apps": [
        {"app_slug": "cloudbaud", "domain": "cloudbaud.com", "mount_role": "client_owner", "lens": "owner_ops"},
        {"app_slug": "realwize", "domain": "realwize.pro", "mount_role": "execution_app", "lens": "property_maintenance"}
      ],
      "bot_name": "RealWize Property Assistant",
      "l3_label": "161-D Kankulia · Maintenance"
    }'::jsonb
  ),
  (
    'cloudbaud',
    'workspace',
    'kankulia-161d-litigation',
    '161-D Kankulia — Litigation',
    'ACTIVE',
    true,
    '{
      "kind": "workspace",
      "workspace_uid": "ws:kankulia-161d-litigation",
      "slug": "kankulia-161d-litigation",
      "name": "161-D Kankulia — Litigation",
      "workspace_kind": "cross_app",
      "status": "active",
      "owner_org_slug": "org-cloudbaud-llc",
      "owner_app_slug": "cloudbaud",
      "custodian_app_slug": "legalbench",
      "target_app_slug": "legalbench",
      "target_domain": "legalbench.in",
      "nav_mode": "isolated",
      "data_spoke": "cbdc-spoke",
      "subject_asset_refs": ["cloudbaud:office:office-cloudbaud-india-kolkata"],
      "mounted_apps": [
        {"app_slug": "cloudbaud", "domain": "cloudbaud.com", "mount_role": "client_owner", "lens": "client_overview"},
        {"app_slug": "legalbench", "domain": "legalbench.in", "mount_role": "execution_app", "lens": "litigation_case"}
      ],
      "bot_name": "LegalBench Litigation Assistant",
      "l3_label": "161-D Kankulia · Litigation"
    }'::jsonb
  )
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = coalesce(saas.entities.data, '{}'::jsonb) || excluded.data
  where saas.entities.name is distinct from excluded.name
     or saas.entities.status is distinct from 'ACTIVE'
     or saas.entities.is_active is distinct from true
     or (coalesce(saas.entities.data, '{}'::jsonb) || excluded.data) is distinct from saas.entities.data;

-- Spoke member_of edges for owner account
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'cloudbaud',
  a.id,
  w.id,
  'member_of',
  m.meta,
  true
from (values
  (
    'kankulia-161d-maintenance',
    '{"access":"owner","role":"app_admin","workspace_role":"owner","allowed_apps":["cloudbaud","realwize"],"invited_from_app":"cloudbaud"}'::jsonb
  ),
  (
    'kankulia-161d-litigation',
    '{"access":"owner","role":"app_admin","workspace_role":"owner","allowed_apps":["cloudbaud","legalbench"],"invited_from_app":"cloudbaud"}'::jsonb
  )
) m(ws_slug, meta)
join saas.entities a
  on a.app_slug = 'cloudbaud'
 and a.entity_type = 'account'
 and a.is_active = true
 and lower(coalesce(a.data->>'email', '')) = 'jish.nath@cloudbaud.com'
join saas.entities w
  on w.app_slug = 'cloudbaud'
 and w.entity_type = 'workspace'
 and w.slug = m.ws_slug
 and w.is_active = true
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true
  where saas.relationships.metadata is distinct from excluded.metadata
     or saas.relationships.is_active is distinct from true;

-- Spoke governs_asset edges pointing both workspaces to the exact same canonical Kolkata office
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'cloudbaud',
  w.id,
  o.id,
  'governs_asset',
  m.meta,
  true
from (values
  (
    'kankulia-161d-maintenance',
    '{"asset_urn":"cloudbaud:office:office-cloudbaud-india-kolkata","purpose":"remodeling_and_monthly_maintenance","custodian_app_slug":"realwize"}'::jsonb
  ),
  (
    'kankulia-161d-litigation',
    '{"asset_urn":"cloudbaud:office:office-cloudbaud-india-kolkata","purpose":"property_litigation","custodian_app_slug":"legalbench"}'::jsonb
  )
) m(ws_slug, meta)
join saas.entities w
  on w.app_slug = 'cloudbaud'
 and w.entity_type = 'workspace'
 and w.slug = m.ws_slug
 and w.is_active = true
join saas.entities o
  on o.app_slug = 'cloudbaud'
 and o.entity_type = 'office'
 and o.slug = 'office-cloudbaud-india-kolkata'
 and o.is_active = true
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true
  where saas.relationships.metadata is distinct from excluded.metadata
     or saas.relationships.is_active is distinct from true;

insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  w.id,
  'workspace',
  'kankulia-161d-maintenance',
  'workspace.cross_app_pilot_provisioned',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|037_cbdc_kankulia_cross_app_workspaces_pilot|v1'),
    'workspaces', jsonb_build_array('kankulia-161d-maintenance', 'kankulia-161d-litigation'),
    'subject_asset', 'cloudbaud:office:office-cloudbaud-india-kolkata'
  )
from saas.entities w
where w.app_slug = 'cloudbaud'
  and w.entity_type = 'workspace'
  and w.slug = 'kankulia-161d-maintenance'
  and not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|spoke|037_cbdc_kankulia_cross_app_workspaces_pilot|v1')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
