-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Synolic Step 2: 4 Primitives + pgvector + archived
-- Mode: APPLY (additive only, preserve existing tables & data)
-- Run ID: 2026-11-30-cloudbaud-apply-001
-- Impersonation: actor=admin@cloudbaud.com, by=synolic.factory, reason=apply_synolic_to_existing_app
-- Idempotency Key: 912c12b53c482e044e490814ce2c6c74
-- NOTE: Legacy saas.* tables (allowed_access, consulting_projects, etc.) are preserved untouched.
--       RLS/grants below apply ONLY to the 4 canonical primitive tables.
-- ==============================================================================

create extension if not exists vector with schema extensions;

create schema if not exists saas;

-- ------------------------------------------------------------------------------
-- 1. The 4 Canonical Primitives (Spoke saas plane)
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

alter table saas.entities add column if not exists embedding extensions.vector(1536);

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

alter table saas.policies add column if not exists embedding extensions.vector(1536);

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

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'tr_saas_entities_touch' and tgrelid = 'saas.entities'::regclass) then
    create trigger tr_saas_entities_touch before update on saas.entities for each row execute function saas.touch_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'tr_saas_policies_touch' and tgrelid = 'saas.policies'::regclass) then
    create trigger tr_saas_policies_touch before update on saas.policies for each row execute function saas.touch_updated_at();
  end if;
end $$;

-- ------------------------------------------------------------------------------
-- 2. Lock down ONLY the 4 primitive tables (service_role proxy only; legacy saas.* untouched)
-- ------------------------------------------------------------------------------
alter table saas.entities      enable row level security;
alter table saas.relationships enable row level security;
alter table saas.policies      enable row level security;
alter table saas.events        enable row level security;

revoke all on table saas.entities, saas.relationships, saas.policies, saas.events from anon, authenticated;

grant usage on schema saas to service_role;
grant all on table saas.entities, saas.relationships, saas.policies, saas.events to service_role;

-- ------------------------------------------------------------------------------
-- 3. Create & lock empty archived holding schema (Synolic §10)
-- ------------------------------------------------------------------------------
create schema if not exists archived;
revoke create on schema archived from anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Additive-only baseline Spoke policies (never overwrite existing)
-- ------------------------------------------------------------------------------
insert into saas.policies (app_slug, policy_type, scope, rule) values
('cloudbaud', 'archived_schema_locked', 'database_architecture', '{"value":true,"rule":"No new tables in archived. No writes to archived. No app reads from archived.","app_domain":"cloudbaud.com"}'::jsonb),
('cloudbaud', 'preserve_existing_content', 'provisioning', '{"value":true,"mode":"apply","rule":"Additive-only; never drop, delete, truncate, or overwrite existing content.","app_domain":"cloudbaud.com"}'::jsonb),
('cloudbaud', 'schema_isolation_governance', 'database_architecture', '{"allow_public_schema":false,"allowed_schemas":["saas","finance"],"all_tables_are_business_data":true}'::jsonb),
('cloudbaud', 'break_glass_boundary', 'security_governance', '{"principal":"admin@synolic.tech","role":"sysadmin","can_see_business_data":false,"denied_schemas":["saas"],"enforcement":"spoke_proxy_rejects_principal"}'::jsonb),
('cloudbaud', 'nav.source_is_primitives', 'navigation', '{"value":"primitives","app_domain":"cloudbaud.com"}'::jsonb),
('cloudbaud', 'idempotency_must_be_synolic_level', 'provisioning', '{"formula":"sha256(run_id|app_domain|step_no|kind)[:32]","app_domain":"cloudbaud.com"}'::jsonb)
on conflict (app_slug, policy_type) do nothing;

-- ------------------------------------------------------------------------------
-- 5. Append-only idempotent provisioning_log event
-- ------------------------------------------------------------------------------
insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select 'cloudbaud', 'app', 'cloudbaud', 'provisioning_log', 'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'provisioning_log',
    'part', 'Part 2 — Supabase Spoke',
    'step_no', '2.2',
    'step_name', 'spoke_primitives_and_archived',
    'status', 'success',
    'run_id', '2026-11-30-cloudbaud-apply-001',
    'app_domain', 'cloudbaud.com',
    'idempotency_key', '912c12b53c482e044e490814ce2c6c74',
    'impersonated_as', 'admin@cloudbaud.com',
    'impersonated_by', 'synolic.factory',
    'impersonation_reason', 'apply_synolic_to_existing_app',
    'schemas', jsonb_build_array('saas', 'archived')
  )
where not exists (
  select 1 from saas.events where payload->>'idempotency_key' = '912c12b53c482e044e490814ce2c6c74'
);

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
