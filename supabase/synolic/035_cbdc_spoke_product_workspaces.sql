-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Product Workspaces (RealWize, Mergers360, NRIEssentials)
-- Provisions 3 isolated workspace entities under cloudbaud, links owner account
-- jish.nath@cloudbaud.com, and seeds each product's minimal isolated L1/L2 nav tree.
-- CloudBaud Home L2 tabs (031) remain untouched.
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- SECTION A: CloudBaud workspace entities + owner member_of relationships
-- ------------------------------------------------------------------------------
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'cloudbaud',
    'workspace',
    'realwize',
    'RealWize Workspace',
    'ACTIVE',
    true,
    '{
      "kind": "workspace",
      "slug": "realwize",
      "name": "RealWize Workspace",
      "status": "active",
      "nav_mode": "isolated",
      "target_app_slug": "realwize",
      "target_domain": "realwize.pro",
      "bot_name": "RealWize Assistant",
      "l3_label": "RealWize Workspace"
    }'::jsonb
  ),
  (
    'cloudbaud',
    'workspace',
    'mergers360',
    'Mergers360',
    'ACTIVE',
    true,
    '{
      "kind": "workspace",
      "slug": "mergers360",
      "name": "Mergers360",
      "status": "active",
      "nav_mode": "isolated",
      "target_app_slug": "mergers360",
      "target_domain": "mergers360.in",
      "bot_name": "Mergers360 Assistant",
      "l3_label": "Mergers360 Workspace"
    }'::jsonb
  ),
  (
    'cloudbaud',
    'workspace',
    'nriessentials',
    'NRIEssentials',
    'ACTIVE',
    true,
    '{
      "kind": "workspace",
      "slug": "nriessentials",
      "name": "NRIEssentials",
      "status": "active",
      "nav_mode": "isolated",
      "target_app_slug": "nriessentials",
      "target_domain": "nriessentials.com",
      "bot_name": "NRIEssentials Assistant",
      "l3_label": "NRIEssentials Workspace"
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

insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'cloudbaud',
  a.id,
  w.id,
  'member_of',
  '{"access":"owner","role":"app_admin"}'::jsonb,
  true
from saas.entities a
join saas.entities w
  on w.app_slug = 'cloudbaud'
 and w.entity_type = 'workspace'
 and w.slug in ('realwize', 'mergers360', 'nriessentials')
where a.app_slug = 'cloudbaud'
  and a.entity_type = 'account'
  and a.is_active = true
  and lower(coalesce(a.data->>'email', '')) = 'jish.nath@cloudbaud.com'
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true
  where saas.relationships.metadata is distinct from excluded.metadata
     or saas.relationships.is_active is distinct from true;

-- ------------------------------------------------------------------------------
-- SECTION B: Minimal isolated L1/L2 nav trees under each product's own app_slug
-- ------------------------------------------------------------------------------
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  -- RealWize (realwize.pro)
  ('realwize', 'nav_item', 'hub_home', 'Home', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"hub_home","slug":"/","label":"Home","level":1,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect","broker","investor","agent"],"parent_id":null,"landing_page":null}'::jsonb),
  ('realwize', 'nav_item', 'app_home_portal', 'RealWize Workspace', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_home_portal","slug":"home","label":"RealWize Workspace","level":2,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect","broker","investor","agent"],"parent_id":"hub_home","landing_page":null}'::jsonb),
  ('realwize', 'nav_item', 'l2_rw_portal_site', 'realwize.pro', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"l2_rw_portal_site","slug":"portal-realwize-site","label":"realwize.pro","level":2,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect","broker","investor","agent"],"parent_id":"hub_home","landing_page":"https://realwize.pro","external_url":"https://realwize.pro","open_in_new_tab":true,"pin_in_l2_all_domains":true,"portal_role":"RealWize Live Site"}'::jsonb),
  ('realwize', 'nav_item', 'rw_properties', 'Properties', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"rw_properties","slug":"properties","label":"Properties","level":1,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect","broker","investor","agent"],"parent_id":null,"landing_page":"/properties"}'::jsonb),
  ('realwize', 'nav_item', 'rw_deals', 'Deals', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"rw_deals","slug":"deals","label":"Deals","level":1,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect","broker","investor","agent"],"parent_id":null,"landing_page":"/deals"}'::jsonb),
  ('realwize', 'nav_item', 'rw_underwriting', 'Underwriting', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"rw_underwriting","slug":"underwriting","label":"Underwriting","level":1,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect","broker","investor","agent"],"parent_id":null,"landing_page":"/underwriting"}'::jsonb),
  ('realwize', 'nav_item', 'rw_market', 'Market Intel', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"rw_market","slug":"market","label":"Market Intel","level":1,"rank":50,"roles":["app_admin","sys_admin","client_admin","architect","broker","investor","agent"],"parent_id":null,"landing_page":"/market"}'::jsonb),
  ('realwize', 'nav_item', 'rw_portfolio', 'Portfolio', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"rw_portfolio","slug":"portfolio","label":"Portfolio","level":1,"rank":60,"roles":["app_admin","sys_admin","client_admin","architect","broker","investor","agent"],"parent_id":null,"landing_page":"/portfolio"}'::jsonb),

  -- Mergers360 (mergers360.in)
  ('mergers360', 'nav_item', 'hub_home', 'Home', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"hub_home","slug":"/","label":"Home","level":1,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect","advisor","buyer","seller"],"parent_id":null,"landing_page":null}'::jsonb),
  ('mergers360', 'nav_item', 'app_home_portal', 'Mergers360 Workspace', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_home_portal","slug":"home","label":"Mergers360 Workspace","level":2,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect","advisor","buyer","seller"],"parent_id":"hub_home","landing_page":null}'::jsonb),
  ('mergers360', 'nav_item', 'l2_m360_portal_site', 'mergers360.in', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"l2_m360_portal_site","slug":"portal-mergers360-site","label":"mergers360.in","level":2,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect","advisor","buyer","seller"],"parent_id":"hub_home","landing_page":"https://mergers360.in","external_url":"https://mergers360.in","open_in_new_tab":true,"pin_in_l2_all_domains":true,"portal_role":"Mergers360 Live Site"}'::jsonb),
  ('mergers360', 'nav_item', 'm360_deals', 'Deal Room', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"m360_deals","slug":"deals","label":"Deal Room","level":1,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect","advisor","buyer","seller"],"parent_id":null,"landing_page":"/deals"}'::jsonb),
  ('mergers360', 'nav_item', 'm360_targets', 'Targets', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"m360_targets","slug":"targets","label":"Targets","level":1,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect","advisor","buyer","seller"],"parent_id":null,"landing_page":"/targets"}'::jsonb),
  ('mergers360', 'nav_item', 'm360_diligence', 'Due Diligence', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"m360_diligence","slug":"diligence","label":"Due Diligence","level":1,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect","advisor","buyer","seller"],"parent_id":null,"landing_page":"/diligence"}'::jsonb),
  ('mergers360', 'nav_item', 'm360_valuation', 'Valuation', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"m360_valuation","slug":"valuation","label":"Valuation","level":1,"rank":50,"roles":["app_admin","sys_admin","client_admin","architect","advisor","buyer","seller"],"parent_id":null,"landing_page":"/valuation"}'::jsonb),
  ('mergers360', 'nav_item', 'm360_closing', 'Closing', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"m360_closing","slug":"closing","label":"Closing","level":1,"rank":60,"roles":["app_admin","sys_admin","client_admin","architect","advisor","buyer","seller"],"parent_id":null,"landing_page":"/closing"}'::jsonb),

  -- NRIEssentials (nriessentials.com)
  ('nriessentials', 'nav_item', 'hub_home', 'Home', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"hub_home","slug":"/","label":"Home","level":1,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect","advisor","member"],"parent_id":null,"landing_page":null}'::jsonb),
  ('nriessentials', 'nav_item', 'app_home_portal', 'NRIEssentials Workspace', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_home_portal","slug":"home","label":"NRIEssentials Workspace","level":2,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect","advisor","member"],"parent_id":"hub_home","landing_page":null}'::jsonb),
  ('nriessentials', 'nav_item', 'l2_nri_portal_site', 'nriessentials.com', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"l2_nri_portal_site","slug":"portal-nriessentials-site","label":"nriessentials.com","level":2,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect","advisor","member"],"parent_id":"hub_home","landing_page":"https://nriessentials.com","external_url":"https://nriessentials.com","open_in_new_tab":true,"pin_in_l2_all_domains":true,"portal_role":"NRIEssentials Live Site"}'::jsonb),
  ('nriessentials', 'nav_item', 'nri_services', 'Services', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"nri_services","slug":"services","label":"Services","level":1,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect","advisor","member"],"parent_id":null,"landing_page":"/services"}'::jsonb),
  ('nriessentials', 'nav_item', 'nri_property', 'Property & Legal', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"nri_property","slug":"property","label":"Property & Legal","level":1,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect","advisor","member"],"parent_id":null,"landing_page":"/property"}'::jsonb),
  ('nriessentials', 'nav_item', 'nri_tax', 'Tax & FEMA', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"nri_tax","slug":"tax-fema","label":"Tax & FEMA","level":1,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect","advisor","member"],"parent_id":null,"landing_page":"/tax-fema"}'::jsonb),
  ('nriessentials', 'nav_item', 'nri_family', 'Family Care', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"nri_family","slug":"family-care","label":"Family Care","level":1,"rank":50,"roles":["app_admin","sys_admin","client_admin","architect","advisor","member"],"parent_id":null,"landing_page":"/family-care"}'::jsonb),
  ('nriessentials', 'nav_item', 'nri_requests', 'Requests', 'ACTIVE', true, '{"kind":"hub_item","nav_key":"nri_requests","slug":"requests","label":"Requests","level":1,"rank":60,"roles":["app_admin","sys_admin","client_admin","architect","advisor","member"],"parent_id":null,"landing_page":"/requests"}'::jsonb)
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data
  where saas.entities.name is distinct from excluded.name
     or saas.entities.status is distinct from 'ACTIVE'
     or saas.entities.is_active is distinct from true
     or saas.entities.data is distinct from excluded.data;

-- Mirror parent_id UUID on each product's L2 items to that product's own hub_home UUID
update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug in ('realwize', 'mergers360', 'nriessentials')
  and c.entity_type = 'nav_item'
  and c.slug in ('app_home_portal', 'l2_rw_portal_site', 'l2_m360_portal_site', 'l2_nri_portal_site')
  and p.app_slug = c.app_slug
  and p.entity_type = 'nav_item'
  and p.slug = 'hub_home'
  and c.parent_id is distinct from p.id;

-- Upsert nav_contains relationships inside each product app_slug
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  f.app_slug,
  f.id,
  t.id,
  'nav_contains',
  jsonb_build_object(
    'kind', 'nav_contains',
    'parent_nav_key', 'hub_home',
    'child_nav_key', t.slug,
    'level', 2,
    'app_domain', case f.app_slug
      when 'realwize' then 'realwize.pro'
      when 'mergers360' then 'mergers360.in'
      else 'nriessentials.com'
    end
  ),
  true
from saas.entities f
join saas.entities t
  on t.app_slug = f.app_slug
 and t.entity_type = 'nav_item'
 and t.slug in ('app_home_portal', 'l2_rw_portal_site', 'l2_m360_portal_site', 'l2_nri_portal_site')
where f.app_slug in ('realwize', 'mergers360', 'nriessentials')
  and f.entity_type = 'nav_item'
  and f.slug = 'hub_home'
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true
  where saas.relationships.metadata is distinct from excluded.metadata
     or saas.relationships.is_active is distinct from true;

-- ------------------------------------------------------------------------------
-- SECTION C: Append idempotent audit event
-- ------------------------------------------------------------------------------
insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  w.id,
  'workspace',
  'realwize',
  'workspace.product_workspaces_provisioned',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|035_cbdc_spoke_product_workspaces|v1'),
    'workspaces', jsonb_build_array('realwize', 'mergers360', 'nriessentials'),
    'nav_mode', 'isolated'
  )
from saas.entities w
where w.app_slug = 'cloudbaud'
  and w.entity_type = 'workspace'
  and w.slug = 'realwize'
  and not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|spoke|035_cbdc_spoke_product_workspaces|v1')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
