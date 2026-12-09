-- ==============================================================================
-- cbdc-hub  (Supabase project: mvyavzjzdinelcufpzek, us-west-1)
-- Org: hizjmllwwhhrryjtsoij
-- Template: systemsdesign.pro/supabase/hub/001_udm_hub.sql (SDP canonical)
-- Mode: APPLY (additive, idempotent, never drops). Existing public.* untouched.
-- Role: IdP + configuration / shell control plane.
-- Schema: udm ONLY. The public schema is never used.
-- ONLY THE 4 PRIMITIVES EXIST: entities, relationships, policies, events.
-- Zero business (tax) data lives here.
-- app_slug = 'cloudbaud'   short_code = 'cbdc'
-- ==============================================================================

create schema if not exists udm;

-- ------------------------------------------------------------------------------
-- The 4 Primitives (Hub udm control plane)
-- ------------------------------------------------------------------------------
create table if not exists udm.entities (
  id          uuid primary key default gen_random_uuid(),
  app_slug    text not null,
  entity_type text not null,
  slug        text not null,
  name        text,
  parent_id   uuid references udm.entities(id) on delete set null,
  status      text not null default 'ACTIVE',
  is_active   boolean not null default true,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (app_slug, entity_type, slug)
);

create table if not exists udm.relationships (
  id                uuid primary key default gen_random_uuid(),
  app_slug          text not null,
  from_entity_id    uuid not null references udm.entities(id) on delete cascade,
  to_entity_id      uuid not null references udm.entities(id) on delete cascade,
  relationship_type text not null,
  metadata          jsonb not null default '{}'::jsonb,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  unique (app_slug, from_entity_id, to_entity_id, relationship_type)
);

create table if not exists udm.policies (
  id          uuid primary key default gen_random_uuid(),
  app_slug    text not null,
  policy_type text not null,
  scope       text not null,
  rule        jsonb not null default '{}'::jsonb,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (app_slug, policy_type)
);

create table if not exists udm.events (
  id          uuid primary key default gen_random_uuid(),
  app_slug    text not null,
  entity_id   uuid,
  entity_type text,
  entity_slug text,
  event_type  text not null,
  actor       text,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists idx_udm_entities_type on udm.entities (app_slug, entity_type);
create index if not exists idx_udm_entities_slot on udm.entities ((data->>'slot')) where entity_type = 'slot_item';
create index if not exists idx_udm_rel_from      on udm.relationships (from_entity_id, relationship_type);
create index if not exists idx_udm_events_time   on udm.events (created_at desc);

create or replace function udm.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;

drop trigger if exists tr_udm_entities_touch on udm.entities;
drop trigger if exists tr_udm_policies_touch on udm.policies;
create trigger tr_udm_entities_touch before update on udm.entities for each row execute function udm.touch_updated_at();
create trigger tr_udm_policies_touch before update on udm.policies for each row execute function udm.touch_updated_at();

-- Events are append-only (events.immutable_append_only)
create or replace function udm.events_append_only() returns trigger
language plpgsql as $$ begin raise exception 'udm.events is append-only (% blocked)', tg_op; end; $$;
drop trigger if exists tr_udm_events_append_only on udm.events;
create trigger tr_udm_events_append_only before update or delete on udm.events
  for each row execute function udm.events_append_only();

-- ------------------------------------------------------------------------------
-- Role resolution helpers (roles are entities, linked via has_role)
-- ------------------------------------------------------------------------------
create or replace function udm.current_roles(p_app_slug text default 'cloudbaud')
returns text[] language sql stable security definer set search_path = udm, pg_temp as $$
  select coalesce(array_agg(distinct r.slug), '{}')
  from udm.entities a
  join udm.relationships rel on rel.from_entity_id = a.id
       and rel.relationship_type = 'has_role' and rel.is_active
  join udm.entities r on r.id = rel.to_entity_id and r.entity_type = 'role' and r.is_active
  where a.app_slug = p_app_slug
    and a.entity_type = 'account'
    and a.is_active
    and lower(a.data->>'email') = lower(coalesce(auth.jwt()->>'email', ''));
$$;

create or replace function udm.has_role(p_role text, p_app_slug text default 'cloudbaud')
returns boolean language sql stable as $$
  select p_role = any (udm.current_roles(p_app_slug));
$$;

-- ------------------------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------------------------
alter table udm.entities      enable row level security;
alter table udm.relationships enable row level security;
alter table udm.policies      enable row level security;
alter table udm.events        enable row level security;

drop policy if exists udm_entities_read  on udm.entities;
drop policy if exists udm_entities_write on udm.entities;
create policy udm_entities_read  on udm.entities for select to anon, authenticated
  using (entity_type not in ('account') or lower(data->>'email') = lower(coalesce(auth.jwt()->>'email','')) or udm.has_role('app_owner') or udm.has_role('sysadmin'));
create policy udm_entities_write on udm.entities for all to authenticated
  using (udm.has_role('app_owner') or udm.has_role('sysadmin'))
  with check (udm.has_role('app_owner') or udm.has_role('sysadmin'));

drop policy if exists udm_rel_read  on udm.relationships;
drop policy if exists udm_rel_write on udm.relationships;
create policy udm_rel_read  on udm.relationships for select to authenticated using (true);
create policy udm_rel_write on udm.relationships for all to authenticated
  using (udm.has_role('app_owner') or udm.has_role('sysadmin'))
  with check (udm.has_role('app_owner') or udm.has_role('sysadmin'));

drop policy if exists udm_policies_read  on udm.policies;
drop policy if exists udm_policies_write on udm.policies;
create policy udm_policies_read  on udm.policies for select to anon, authenticated using (is_active);
create policy udm_policies_write on udm.policies for all to authenticated
  using (udm.has_role('app_owner') or udm.has_role('sysadmin'))
  with check (udm.has_role('app_owner') or udm.has_role('sysadmin'));

drop policy if exists udm_events_insert on udm.events;
drop policy if exists udm_events_read   on udm.events;
create policy udm_events_insert on udm.events for insert to authenticated with check (true);
create policy udm_events_read   on udm.events for select to authenticated
  using (udm.has_role('app_owner') or udm.has_role('sysadmin'));

-- ------------------------------------------------------------------------------
-- Grants
-- ------------------------------------------------------------------------------
grant usage on schema udm to anon, authenticated, service_role;
grant select on udm.entities, udm.policies to anon;
grant select, insert, update, delete on udm.entities, udm.relationships, udm.policies to authenticated;
grant select, insert on udm.events to authenticated;
grant all on all tables in schema udm to service_role;
grant execute on function udm.current_roles(text), udm.has_role(text, text) to anon, authenticated;

-- ------------------------------------------------------------------------------
-- Seed: app, roles (2 common + 2 app roles), accounts, has_role, nav slots
-- ------------------------------------------------------------------------------
do $$
declare
  v_app uuid; v_fin uuid;
begin
  insert into udm.entities (app_slug, entity_type, slug, name, data)
  values ('cloudbaud', 'app', 'cloudbaud', 'CloudBaud',
          '{"domain":"cloudbaud.com","short_code":"cbdc","template_owner":"synolic.core","provisioning_mode":"apply","hub_db":"cbdc-hub","spoke_db":"cbdc-spoke"}')
  on conflict (app_slug, entity_type, slug) do update set name = excluded.name, data = udm.entities.data || excluded.data
  returning id into v_app;

  -- Common roles (mandatory) + CloudBaud staple/app roles
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'role', 'sysadmin',  'Sysadmin',  v_app,
     '{"scope":"common","is_common_role":true,"is_break_glass":true,"business_data":"deny","assignable_by":"platform","removable":false}'),
    ('cloudbaud', 'role', 'app_owner', 'App Owner', v_app,
     '{"scope":"common","is_common_role":true,"is_break_glass":false,"business_data":"allow","owns_parameters":true,"assigns_roles":true,"defines_app_roles":true,"assignable_by":"platform","removable":false}'),
    ('cloudbaud', 'role', 'client_admin', 'Client Admin', v_app,
     '{"scope":"tenant","is_staple":true,"business_data":"allow","can_manage_tenant_access":true,"assignable_by":"app_owner"}'),
    ('cloudbaud', 'role', 'spouse_cofiler', 'Spouse / Co-Filer', v_app,
     '{"scope":"app","business_data":"allow","domain":"finance","access":"granted_per_return","can_edit":true,"assignable_by":"app_owner"}'),
    ('cloudbaud', 'role', 'cpa_external', 'CPA (External)', v_app,
     '{"scope":"app","business_data":"allow","domain":"finance","access":"granted_per_return","can_edit":false,"can_comment":true,"editable_fields":["amount_cpa"],"assignable_by":"app_owner"}')
  on conflict (app_slug, entity_type, slug) do nothing;   -- stop_on_conflict: never overwrite existing role definitions

  -- Accounts (identity = auth email). Business data access is granted per return in cbdc-spoke finance.
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'account', 'sysadmin-cloudbaud', 'Sysadmin (Break-Glass)', v_app, '{"email":"admin@synolic.tech","is_break_glass":true,"status":"dormant_standby"}'),
    ('cloudbaud', 'account', 'owner-cloudbaud',    'CloudBaud Owner',        v_app, '{"email":"admin@cloudbaud.com","is_break_glass":false}'),
    ('cloudbaud', 'account', 'jishnu-nath',        'Jishnu Nath',            v_app, '{"email":"jish.nath@cloudbaud.com"}'),
    ('cloudbaud', 'account', 'deepika-nath',       'Deepika Nath',           v_app, '{"email":"deepika_nath@ymail.com","email_confirmed_by_owner":true}'),
    ('cloudbaud', 'account', 'david-rumsey',       'David Rumsey CPA',       v_app, '{"email":"taxprep@davidrumseycpa.com","alt_emails":["davidr8415@gmail.com"]}'),
    ('cloudbaud', 'account', 'david-rumsey-google','David Rumsey CPA (Google)', v_app, '{"email":"davidr8415@gmail.com","primary_account_slug":"david-rumsey"}')
  on conflict (app_slug, entity_type, slug) do nothing;

  insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
  select 'cloudbaud', v_app, r.id, 'defines_role', jsonb_build_object('role', r.slug, 'scope', r.data->>'scope')
  from udm.entities r where r.app_slug = 'cloudbaud' and r.entity_type = 'role'
  on conflict do nothing;

  insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
  select 'cloudbaud', a.id, r.id, 'has_role', jsonb_build_object('role', r.slug)
  from (values ('sysadmin-cloudbaud','sysadmin'), ('owner-cloudbaud','app_owner'), ('jishnu-nath','client_admin'),
               ('deepika-nath','spouse_cofiler'), ('david-rumsey','cpa_external'), ('david-rumsey-google','cpa_external')) m(acct, role)
  join udm.entities a on a.app_slug='cloudbaud' and a.entity_type='account' and a.slug=m.acct
  join udm.entities r on r.app_slug='cloudbaud' and r.entity_type='role'    and r.slug=m.role
  on conflict do nothing;

  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'parameter', 'brand.app_name', 'brand.app_name', v_app,
     '{"key":"brand.app_name","slot":"hub_site_collection","kind":"branding","value":"CloudBaud"}')
  on conflict (app_slug, entity_type, slug) do nothing;

  -- Hub global slot items (L1): client_admin inherits the full app_owner menu tree
  insert into udm.entities (app_slug, entity_type, slug, name, data) values
    ('cloudbaud','slot_item','hg-finance',         'Finance',           '{"slot":"hub_global","href":"/finance","sort_order":10,"roles":["app_owner","client_admin","spouse_cofiler","cpa_external"],"business_data":false}'),
    ('cloudbaud','slot_item','hg-sales-marketing', 'Sales & Marketing', '{"slot":"hub_global","href":"/sales-marketing","sort_order":20,"roles":["app_owner","client_admin"],"business_data":false}'),
    ('cloudbaud','slot_item','hg-operations',      'Operations',        '{"slot":"hub_global","href":"/operations","sort_order":30,"roles":["app_owner","client_admin"],"business_data":false}'),
    ('cloudbaud','slot_item','hg-engineering',     'Engineering',       '{"slot":"hub_global","href":"/workspace","sort_order":40,"roles":["app_owner","client_admin"],"business_data":false}')
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_fin from udm.entities where app_slug='cloudbaud' and entity_type='slot_item' and slug='hg-finance';

  -- App global slot item (L2) under Finance
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud','slot_item','ag-taxes', 'Taxes', v_fin, '{"slot":"app_global","href":"/finance/taxes","sort_order":10,"roles":["app_owner","client_admin","spouse_cofiler","cpa_external"],"business_data":false}')
  on conflict (app_slug, entity_type, slug) do nothing;

  -- Copy the full app_owner menu tree to client_admin across any existing slot_item/nav_item rows (additive, idempotent)
  update udm.entities
  set data = jsonb_set(
    data,
    '{roles}',
    (data->'roles') || '["client_admin"]'::jsonb,
    true
  )
  where app_slug = 'cloudbaud'
    and entity_type in ('slot_item', 'nav_item')
    and is_active
    and jsonb_typeof(data->'roles') = 'array'
    and (data->'roles') ? 'app_owner'
    and not ((data->'roles') ? 'client_admin');

  insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
  select 'cloudbaud', p.id, c.id, 'nav_contains', jsonb_build_object('sort_order', c.data->'sort_order')
  from udm.entities c join udm.entities p on p.id = c.parent_id
  where c.app_slug='cloudbaud' and c.entity_type='slot_item'
  on conflict do nothing;

  insert into udm.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
  values ('cloudbaud', v_app, 'app', 'cloudbaud', 'hub.bootstrap.applied', 'admin@cloudbaud.com',
          jsonb_build_object('schema','udm','mode','apply','common_roles',jsonb_build_array('sysadmin','app_owner'),
                             'app_roles',jsonb_build_array('client_admin','spouse_cofiler','cpa_external'),
                             'operation_key', encode(extensions.digest('cloudbaud|hub|001_udm_hub|v1','sha256'),'hex')));
end $$;

-- Platform policies
insert into udm.policies (app_slug, policy_type, scope, rule) values
('cloudbaud', 'supabase_org_topology', 'infrastructure_topology', '{
  "organization_model":"ONE_SUPABASE_ORG_PER_APP",
  "organization_id":"hizjmllwwhhrryjtsoij",
  "databases":{
    "hub":  {"name":"cbdc-hub","ref":"mvyavzjzdinelcufpzek","region":"us-west-1","acts_as_idp":true,"schemas":["udm"],"business_data":false},
    "spoke":{"name":"cbdc-spoke","ref":"avmfveeyeuldzfzjfvuv","region":"us-west-2","acts_as_idp":false,"schemas":["saas","finance"],"business_data":true}
  },
  "cli":{"org_pat_optional":true}
}'),
('cloudbaud', 'schema_isolation_governance', 'database_architecture', '{
  "allow_public_schema":false,
  "hub_allowed_schemas":["udm"],
  "spoke_allowed_schemas":["saas","finance"],
  "spoke_all_tables_are_business_data":true,
  "legacy_public_tables":"preserved_until_migrated (APPLY mode)"
}'),
('cloudbaud', 'break_glass_boundary', 'security_governance', '{
  "principal":"admin@synolic.tech","role":"sysadmin","state":"dormant_standby","can_see_business_data":false,
  "allowed_databases":["cbdc-hub"],"denied_databases":["cbdc-spoke"],"denied_schemas":["saas","finance"],
  "enforcement":"spoke_proxy_rejects_principal","audit_logging":"immutable_mandatory"
}'),
('cloudbaud', 'env_and_secret_governance', 'environment_and_deployment', '{
  "hub":  {"vite_prefix":true,"key":"publishable","vars":["VITE_CLOUDBAUD_SUPABASE_HUB_URL","VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY"],"browser_exposed":true},
  "spoke":{"vite_prefix":false,"key":"service_role","vars":["CLOUDBAUD_SUPABASE_SPOKE_URL","CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY"],"browser_exposed":false,"access":"server_proxy_only"},
  "org_pat":{"optional":true,"var":"CLOUDBAUD_SUPABASE_PAT"},
  "gitignore_must_include":[".env",".env.*"]
}'),
('cloudbaud', 'role_resolution', 'shell_slots', '{
  "common_roles":["sysadmin","app_owner"],
  "app_roles":["client_admin","spouse_cofiler","cpa_external"],
  "menu_tree_parity":{"client_admin":"inherits_from_app_owner"},
  "source":{"identity":"auth.email","account":{"entity_type":"account","match":"data.email"},"relationship":"has_role","role":{"entity_type":"role","key":"slug"}},
  "business_data_access":{"db":"cbdc-spoke","schema":"finance","relationship":"has_access","resolved_by":"spoke-data proxy"},
  "slot_item_entity_type":"slot_item"
}')
on conflict (app_slug, policy_type) do nothing;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
