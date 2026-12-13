-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — LegalBench Isolated Workspace Pilot
-- Provisions the 'legalbench' workspace (nav_mode: isolated, target_app_slug: legalbench),
-- links owner account jish.nath@cloudbaud.com, and seeds LegalBench's own minimal
-- L1/L2 nav tree (app_slug = 'legalbench'). CloudBaud Home L2 remains owned by 031.
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- SECTION A: CloudBaud workspace entity ('legalbench') + owner member_of link
-- ------------------------------------------------------------------------------
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data)
values (
  'cloudbaud',
  'workspace',
  'legalbench',
  'LegalBench',
  'ACTIVE',
  true,
  '{
    "kind": "workspace",
    "slug": "legalbench",
    "name": "LegalBench",
    "status": "active",
    "nav_mode": "isolated",
    "target_app_slug": "legalbench",
    "target_domain": "legalbench.in",
    "bot_name": "LegalBench Assistant",
    "l3_label": "LegalBench Workspace"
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
 and w.slug = 'legalbench'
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
-- SECTION B: Minimal LegalBench L1/L2 nav tree (app_slug = 'legalbench')
-- ------------------------------------------------------------------------------
insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'legalbench',
    'nav_item',
    'hub_home',
    'Home',
    'ACTIVE',
    true,
    '{"kind":"hub_item","nav_key":"hub_home","slug":"/","label":"Home","level":1,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect","attorney","paralegal","legal_client"],"parent_id":null,"landing_page":null}'::jsonb
  ),
  (
    'legalbench',
    'nav_item',
    'app_home_portal',
    'LegalBench Workspace',
    'ACTIVE',
    true,
    '{"kind":"app_nav_item","nav_key":"app_home_portal","slug":"home","label":"LegalBench Workspace","level":2,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect","attorney","paralegal","legal_client"],"parent_id":"hub_home","landing_page":null}'::jsonb
  ),
  (
    'legalbench',
    'nav_item',
    'l2_lb_portal_site',
    'legalbench.in',
    'ACTIVE',
    true,
    '{"kind":"app_nav_item","nav_key":"l2_lb_portal_site","slug":"portal-legalbench-site","label":"legalbench.in","level":2,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect","attorney","paralegal","legal_client"],"parent_id":"hub_home","landing_page":"https://legalbench.in","external_url":"https://legalbench.in","open_in_new_tab":true,"pin_in_l2_all_domains":true,"portal_role":"LegalBench Live Site"}'::jsonb
  ),
  (
    'legalbench',
    'nav_item',
    'lb_cases',
    'Cases',
    'ACTIVE',
    true,
    '{"kind":"hub_item","nav_key":"lb_cases","slug":"cases","label":"Cases","level":1,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect","attorney","paralegal","legal_client"],"parent_id":null,"landing_page":"/cases"}'::jsonb
  ),
  (
    'legalbench',
    'nav_item',
    'lb_clients',
    'Clients',
    'ACTIVE',
    true,
    '{"kind":"hub_item","nav_key":"lb_clients","slug":"clients","label":"Clients","level":1,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect","attorney","paralegal","legal_client"],"parent_id":null,"landing_page":"/clients"}'::jsonb
  ),
  (
    'legalbench',
    'nav_item',
    'lb_documents',
    'Documents',
    'ACTIVE',
    true,
    '{"kind":"hub_item","nav_key":"lb_documents","slug":"documents","label":"Documents","level":1,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect","attorney","paralegal","legal_client"],"parent_id":null,"landing_page":"/documents"}'::jsonb
  ),
  (
    'legalbench',
    'nav_item',
    'lb_research',
    'AI Research',
    'ACTIVE',
    true,
    '{"kind":"hub_item","nav_key":"lb_research","slug":"research","label":"AI Research","level":1,"rank":50,"roles":["app_admin","sys_admin","client_admin","architect","attorney","paralegal","legal_client"],"parent_id":null,"landing_page":"/research"}'::jsonb
  ),
  (
    'legalbench',
    'nav_item',
    'lb_billing',
    'Billing',
    'ACTIVE',
    true,
    '{"kind":"hub_item","nav_key":"lb_billing","slug":"billing","label":"Billing","level":1,"rank":60,"roles":["app_admin","sys_admin","client_admin","architect","attorney","paralegal","legal_client"],"parent_id":null,"landing_page":"/billing"}'::jsonb
  )
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data
  where saas.entities.name is distinct from excluded.name
     or saas.entities.status is distinct from 'ACTIVE'
     or saas.entities.is_active is distinct from true
     or saas.entities.data is distinct from excluded.data;

-- Mirror parent_id UUID on legalbench L2 nav items to legalbench's hub_home UUID
update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'legalbench'
  and c.entity_type = 'nav_item'
  and c.slug in ('app_home_portal', 'l2_lb_portal_site')
  and p.app_slug = 'legalbench'
  and p.entity_type = 'nav_item'
  and p.slug = 'hub_home'
  and c.parent_id is distinct from p.id;

-- Upsert nav_contains relationships inside legalbench
insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
select
  'legalbench',
  f.id,
  t.id,
  'nav_contains',
  jsonb_build_object(
    'kind', 'nav_contains',
    'parent_nav_key', 'hub_home',
    'child_nav_key', t.slug,
    'level', 2,
    'app_domain', 'legalbench.in'
  ),
  true
from saas.entities f
join saas.entities t
  on t.app_slug = 'legalbench'
 and t.entity_type = 'nav_item'
 and t.slug in ('app_home_portal', 'l2_lb_portal_site')
where f.app_slug = 'legalbench'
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
  'legalbench',
  'workspace.legalbench_isolated_nav_pilot_applied',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|032_cbdc_spoke_legalbench_workspace_pilot|v1'),
    'nav_mode', 'isolated',
    'target_app_slug', 'legalbench',
    'l1_items', jsonb_build_array('lb_cases', 'lb_clients', 'lb_documents', 'lb_research', 'lb_billing')
  )
from saas.entities w
where w.app_slug = 'cloudbaud'
  and w.entity_type = 'workspace'
  and w.slug = 'legalbench'
  and not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|spoke|032_cbdc_spoke_legalbench_workspace_pilot|v1')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
