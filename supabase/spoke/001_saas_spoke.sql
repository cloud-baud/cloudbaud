-- ==============================================================================
-- cbdc-spoke  (Supabase project: avmfveeyeuldzfzjfvuv, us-west-2)
-- Org: hizjmllwwhhrryjtsoij
-- Template: systemsdesign.pro/supabase/spoke/001_saas_spoke.sql (SDP canonical)
-- Mode: APPLY (additive, idempotent, never drops). Existing saas.* legacy tables
--   (e.g. saas.consulting_projects) are left untouched.
-- Role: business data plane. Schemas: saas (this file) + finance (002).
-- ONLY THE 4 PRIMITIVES EXIST per schema: entities, relationships, policies, events.
-- Access: service_role ONLY, through the server-side spoke-data proxy.
--   The proxy verifies the Hub (IdP) session and rejects admin@synolic.tech (sysadmin).
--   anon/authenticated get no grants, so the Spoke is unreachable from a browser.
-- ==============================================================================

create schema if not exists saas;

-- ------------------------------------------------------------------------------
-- The 4 Primitives (Spoke saas business plane)
-- ------------------------------------------------------------------------------
create table if not exists saas.entities (
  id          uuid primary key default gen_random_uuid(),
  app_slug    text not null default 'cloudbaud',
  entity_type text not null,
  slug        text not null,
  name        text,
  parent_id   uuid references saas.entities(id) on delete set null,
  status      text not null default 'ACTIVE',
  is_active   boolean not null default true,
  data        jsonb not null default '{}'::jsonb,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (app_slug, entity_type, slug)
);

create table if not exists saas.relationships (
  id                uuid primary key default gen_random_uuid(),
  app_slug          text not null default 'cloudbaud',
  from_entity_id    uuid not null references saas.entities(id) on delete cascade,
  to_entity_id      uuid not null references saas.entities(id) on delete cascade,
  relationship_type text not null,
  metadata          jsonb not null default '{}'::jsonb,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  unique (app_slug, from_entity_id, to_entity_id, relationship_type)
);

create table if not exists saas.policies (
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

create table if not exists saas.events (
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

create index if not exists idx_saas_entities_type on saas.entities (app_slug, entity_type);
create index if not exists idx_saas_rel_from      on saas.relationships (from_entity_id, relationship_type);
create index if not exists idx_saas_events_time   on saas.events (created_at desc);

create or replace function saas.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;

drop trigger if exists tr_saas_entities_touch on saas.entities;
drop trigger if exists tr_saas_policies_touch on saas.policies;
create trigger tr_saas_entities_touch before update on saas.entities for each row execute function saas.touch_updated_at();
create trigger tr_saas_policies_touch before update on saas.policies for each row execute function saas.touch_updated_at();

create or replace function saas.events_append_only() returns trigger
language plpgsql as $$ begin raise exception 'saas.events is append-only (% blocked)', tg_op; end; $$;
drop trigger if exists tr_saas_events_append_only on saas.events;
create trigger tr_saas_events_append_only before update or delete on saas.events
  for each row execute function saas.events_append_only();

-- ------------------------------------------------------------------------------
-- Lock down: RLS on, no anon/authenticated access. service_role bypasses RLS.
-- ------------------------------------------------------------------------------
alter table saas.entities      enable row level security;
alter table saas.relationships enable row level security;
alter table saas.policies      enable row level security;
alter table saas.events        enable row level security;

revoke all on saas.entities, saas.relationships, saas.policies, saas.events from anon, authenticated;

grant usage on schema saas to service_role;
grant all on saas.entities, saas.relationships, saas.policies, saas.events to service_role;
alter default privileges in schema saas grant all on tables to service_role;

-- ------------------------------------------------------------------------------
-- Spoke Storage: business documents. Private; served via proxy (signed URLs).
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('business-documents', 'business-documents', false)
on conflict (id) do nothing;

-- ------------------------------------------------------------------------------
-- Seed: app + household tenant, spoke policies, bootstrap event
-- ------------------------------------------------------------------------------
insert into saas.entities (entity_type, slug, name, data) values
  ('app', 'cloudbaud', 'CloudBaud', '{"domain":"cloudbaud.com","short_code":"cbdc","hub_db":"cbdc-hub","spoke_db":"cbdc-spoke","provisioning_mode":"apply"}'),
  ('household', 'nath-household', 'Nath Household', '{"tenant_mode":"SINGLE_TENANT","members":["jishnu-nath","deepika-nath","suhavi-nath"]}')
on conflict (app_slug, entity_type, slug) do nothing;

insert into saas.relationships (from_entity_id, to_entity_id, relationship_type, metadata)
select a.id, h.id, 'hosts_tenant', '{}'::jsonb
from saas.entities a, saas.entities h
where a.entity_type='app' and a.slug='cloudbaud' and h.entity_type='household' and h.slug='nath-household'
on conflict do nothing;

insert into saas.policies (policy_type, scope, rule) values
('break_glass_boundary', 'security_governance', '{
  "principal":"admin@synolic.tech","role":"sysadmin","can_see_business_data":false,
  "denied_schemas":["saas","finance"],"enforcement":"spoke_proxy_rejects_principal"
}'),
('schema_isolation_governance', 'database_architecture', '{
  "allow_public_schema":false,"allowed_schemas":["saas","finance"],"all_tables_are_business_data":true,
  "legacy_tables":"preserved_until_migrated (APPLY mode)"
}')
on conflict (app_slug, policy_type) do nothing;

-- Copy the full app_owner menu tree to client_admin in spoke nav mirror (additive, idempotent)
update saas.entities
set data = jsonb_set(
  data,
  '{roles}',
  (data->'roles') || '["client_admin"]'::jsonb,
  true
)
where app_slug = 'cloudbaud'
  and entity_type in ('nav_item', 'slot_item')
  and is_active
  and jsonb_typeof(data->'roles') = 'array'
  and (data->'roles') ? 'app_owner'
  and not ((data->'roles') ? 'client_admin');

insert into saas.events (event_type, actor, payload)
values ('spoke.bootstrap.applied', 'admin@cloudbaud.com',
        jsonb_build_object('schemas', jsonb_build_array('saas'), 'mode', 'apply',
                           'operation_key', encode(extensions.digest('cloudbaud|spoke|001_saas_spoke|v1','sha256'),'hex')));

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
