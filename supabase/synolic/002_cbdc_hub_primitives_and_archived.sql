-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) — Synolic Step 2: 4 Primitives + pgvector + archived
-- Org: hizjmllwwhhrryjtsoij | Domain: cloudbaud.com | Mode: APPLY
-- Run ID: 2026-11-30-cloudbaud-apply-001
-- Impersonation: actor=admin@cloudbaud.com, by=synolic.factory, reason=apply_synolic_to_existing_app
-- Idempotency Key: 4ffaf4292a1f5a845e2d95231fff33df
-- NOTE: Existing legacy udm.* tables are preserved completely untouched.
-- ==============================================================================

create extension if not exists vector with schema extensions;

create schema if not exists udm;

-- ------------------------------------------------------------------------------
-- 1. The 4 Canonical Primitives (Hub udm control plane)
-- ------------------------------------------------------------------------------
create table if not exists udm.entities (
  id          uuid primary key default gen_random_uuid(),
  app_slug    text not null default 'cloudbaud',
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

alter table udm.entities add column if not exists embedding extensions.vector(1536);

create table if not exists udm.relationships (
  id                uuid primary key default gen_random_uuid(),
  app_slug          text not null default 'cloudbaud',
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
  app_slug    text not null default 'cloudbaud',
  policy_type text not null,
  scope       text not null,
  rule        jsonb not null default '{}'::jsonb,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (app_slug, policy_type)
);

alter table udm.policies add column if not exists embedding extensions.vector(1536);

create table if not exists udm.events (
  id          uuid primary key default gen_random_uuid(),
  app_slug    text not null default 'cloudbaud',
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

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'tr_udm_entities_touch' and tgrelid = 'udm.entities'::regclass) then
    create trigger tr_udm_entities_touch before update on udm.entities for each row execute function udm.touch_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'tr_udm_policies_touch' and tgrelid = 'udm.policies'::regclass) then
    create trigger tr_udm_policies_touch before update on udm.policies for each row execute function udm.touch_updated_at();
  end if;
end $$;

-- ------------------------------------------------------------------------------
-- 2. Role resolution helpers (roles are entities, linked via has_role)
-- ------------------------------------------------------------------------------
create or replace function udm.current_roles(p_app_slug text default 'cloudbaud')
returns text[] language sql stable security definer set search_path = udm, pg_temp as $$
  select coalesce(array_agg(distinct r.slug), '{}')
  from udm.entities a
  join udm.relationships rel on rel.from_entity_id = a.id
       and rel.relationship_type = 'has_role' and rel.is_active
  join udm.entities r on r.id = rel.to_entity_id and r.entity_type = 'role'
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
-- 3. RLS & Grants on ONLY the 4 primitive tables
-- ------------------------------------------------------------------------------
alter table udm.entities      enable row level security;
alter table udm.relationships enable row level security;
alter table udm.policies      enable row level security;
alter table udm.events        enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='udm' and tablename='entities' and policyname='udm_entities_read') then
    create policy udm_entities_read on udm.entities for select to anon, authenticated
      using (entity_type not in ('account') or lower(data->>'email') = lower(coalesce(auth.jwt()->>'email','')) or udm.has_role('app_owner') or udm.has_role('sysadmin'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='udm' and tablename='entities' and policyname='udm_entities_write') then
    create policy udm_entities_write on udm.entities for all to authenticated
      using (udm.has_role('app_owner') or udm.has_role('sysadmin'))
      with check (udm.has_role('app_owner') or udm.has_role('sysadmin'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='udm' and tablename='relationships' and policyname='udm_rel_read') then
    create policy udm_rel_read on udm.relationships for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='udm' and tablename='relationships' and policyname='udm_rel_write') then
    create policy udm_rel_write on udm.relationships for all to authenticated
      using (udm.has_role('app_owner') or udm.has_role('sysadmin'))
      with check (udm.has_role('app_owner') or udm.has_role('sysadmin'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='udm' and tablename='policies' and policyname='udm_policies_read') then
    create policy udm_policies_read on udm.policies for select to anon, authenticated using (is_active);
  end if;
  if not exists (select 1 from pg_policies where schemaname='udm' and tablename='policies' and policyname='udm_policies_write') then
    create policy udm_policies_write on udm.policies for all to authenticated
      using (udm.has_role('app_owner') or udm.has_role('sysadmin'))
      with check (udm.has_role('app_owner') or udm.has_role('sysadmin'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='udm' and tablename='events' and policyname='udm_events_insert') then
    create policy udm_events_insert on udm.events for insert to authenticated with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='udm' and tablename='events' and policyname='udm_events_read') then
    create policy udm_events_read on udm.events for select to authenticated
      using (udm.has_role('app_owner') or udm.has_role('sysadmin'));
  end if;
end $$;

grant usage on schema udm to anon, authenticated, service_role;
grant select on udm.entities, udm.policies to anon;
grant select, insert, update, delete on udm.entities, udm.relationships, udm.policies to authenticated;
grant select, insert on udm.events to authenticated;
grant all on table udm.entities, udm.relationships, udm.policies, udm.events to service_role;
grant execute on function udm.current_roles(text), udm.has_role(text, text) to anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. Create & lock empty archived holding schema (Synolic §10)
-- ------------------------------------------------------------------------------
create schema if not exists archived;
revoke create on schema archived from anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Additive-only Hub seed (app, common roles, accounts, relationships, policies, event)
-- ------------------------------------------------------------------------------
do $$
declare
  v_app       uuid;
  v_sys       uuid;
  v_owner     uuid;
  v_acc_sys   uuid;
  v_acc_owner uuid;
begin
  insert into udm.entities (app_slug, entity_type, slug, name, data)
  values (
    'cloudbaud', 'app', 'cloudbaud', 'CloudBaud',
    '{"domain":"cloudbaud.com","host_preview_port":3002,"mode":"apply","hub_db":"CBDC-HUB","spoke_db":"CBDC-SPOKE","hub_ref":"mvyavzjzdinelcufpzek","spoke_ref":"avmfveeyeuldzfzjfvuv","org_id":"hizjmllwwhhrryjtsoij"}'::jsonb
  )
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_app from udm.entities where app_slug = 'cloudbaud' and entity_type = 'app' and slug = 'cloudbaud' limit 1;

  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'role', 'sysadmin', 'Sysadmin', v_app,
     '{"scope":"common","is_common_role":true,"is_break_glass":true,"business_data":"deny","assignable_by":"platform","removable":false}'::jsonb),
    ('cloudbaud', 'role', 'app_owner', 'App Owner', v_app,
     '{"scope":"common","is_common_role":true,"is_break_glass":false,"business_data":"allow","owns_parameters":true,"assigns_roles":true,"defines_app_roles":true,"assignable_by":"platform","removable":false}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_sys   from udm.entities where app_slug = 'cloudbaud' and entity_type = 'role' and slug = 'sysadmin' limit 1;
  select id into v_owner from udm.entities where app_slug = 'cloudbaud' and entity_type = 'role' and slug = 'app_owner' limit 1;

  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'account', 'sysadmin-cloudbaud', 'Sysadmin (Break-Glass)', v_app,
     '{"email":"admin@synolic.tech","is_break_glass":true,"status":"dormant_standby"}'::jsonb),
    ('cloudbaud', 'account', 'owner-cloudbaud', 'CloudBaud Owner', v_app,
     '{"email":"admin@cloudbaud.com","is_break_glass":false}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_acc_sys   from udm.entities where app_slug = 'cloudbaud' and entity_type = 'account' and slug = 'sysadmin-cloudbaud' limit 1;
  select id into v_acc_owner from udm.entities where app_slug = 'cloudbaud' and entity_type = 'account' and slug = 'owner-cloudbaud' limit 1;

  insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata) values
    ('cloudbaud', v_app,       v_sys,   'defines_role', '{"role":"sysadmin","scope":"common","mandatory":true}'::jsonb),
    ('cloudbaud', v_app,       v_owner, 'defines_role', '{"role":"app_owner","scope":"common","mandatory":true}'::jsonb),
    ('cloudbaud', v_acc_sys,   v_sys,   'has_role',     '{"role":"sysadmin"}'::jsonb),
    ('cloudbaud', v_acc_owner, v_owner, 'has_role',     '{"role":"app_owner"}'::jsonb)
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;
end $$;

insert into udm.policies (app_slug, policy_type, scope, rule) values
('cloudbaud', 'supabase_org_topology', 'infrastructure_topology', '{
  "organization_model":"ONE_SUPABASE_ORG_PER_APP",
  "organization_id":"hizjmllwwhhrryjtsoij",
  "databases":{
    "hub":  {"name":"CBDC-HUB","ref":"mvyavzjzdinelcufpzek","acts_as_idp":true,"schemas":["udm"],"business_data":false},
    "spoke":{"name":"CBDC-SPOKE","ref":"avmfveeyeuldzfzjfvuv","acts_as_idp":false,"schemas":["saas"],"business_data":true}
  }
}'::jsonb),
('cloudbaud', 'archived_schema_locked', 'database_architecture', '{"value":true,"rule":"No new tables in archived. No writes to archived. No app reads from archived.","app_domain":"cloudbaud.com"}'::jsonb),
('cloudbaud', 'preserve_existing_content', 'provisioning', '{"value":true,"mode":"apply","rule":"Additive-only; never drop, delete, truncate, or overwrite existing content.","app_domain":"cloudbaud.com"}'::jsonb),
('cloudbaud', 'schema_isolation_governance', 'database_architecture', '{"allow_public_schema":false,"hub_allowed_schemas":["udm"],"spoke_allowed_schemas":["saas","finance"]}'::jsonb),
('cloudbaud', 'break_glass_boundary', 'security_governance', '{"principal":"admin@synolic.tech","role":"sysadmin","state":"dormant_standby","can_see_business_data":false,"allowed_databases":["CBDC-HUB"],"denied_databases":["CBDC-SPOKE"]}'::jsonb),
('cloudbaud', 'shell.avatar_menu', 'shell', '{"items":[{"key":"settings","label":"Settings","order":10,"action":"open_settings"},{"key":"portal","label":"Back to Portal","order":20,"action":"go_portal"},{"key":"sign_out","label":"Sign out","order":30,"action":"sign_out"}],"excluded_from":["left_nav","top_nav"]}'::jsonb),
('cloudbaud', 'nav.source_is_primitives', 'navigation', '{"value":"primitives","app_domain":"cloudbaud.com"}'::jsonb)
on conflict (app_slug, policy_type) do nothing;

insert into udm.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select 'cloudbaud', 'app', 'cloudbaud', 'provisioning_log', 'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'provisioning_log',
    'part', 'Part 2 — Supabase Hub',
    'step_no', '2.1',
    'step_name', 'hub_primitives_and_archived',
    'status', 'success',
    'run_id', '2026-11-30-cloudbaud-apply-001',
    'app_domain', 'cloudbaud.com',
    'idempotency_key', '4ffaf4292a1f5a845e2d95231fff33df',
    'impersonated_as', 'admin@cloudbaud.com',
    'impersonated_by', 'synolic.factory',
    'impersonation_reason', 'apply_synolic_to_existing_app',
    'schemas', jsonb_build_array('udm', 'archived')
  )
where not exists (
  select 1 from udm.events where payload->>'idempotency_key' = '4ffaf4292a1f5a845e2d95231fff33df'
);

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
