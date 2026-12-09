-- ==============================================================================
-- cbdc-spoke · finance schema  (Supabase project: avmfveeyeuldzfzjfvuv)
-- Template: same 4-primitive DDL as SDP saas spoke, applied to the approved
--   custom business schema `finance` (db.multi_custom_schemas).
-- Mode: APPLY (additive, idempotent, never drops).
-- Holds ALL tax / accounting business data. No other tables.
-- Access: service_role ONLY via spoke-data proxy. Per-return access is decided by
--   finance.relationships (person -[has_access]-> tax_return), resolved from the
--   caller's Hub JWT email.
-- ==============================================================================

create schema if not exists finance;

-- ------------------------------------------------------------------------------
-- The 4 Primitives (finance business plane)
-- ------------------------------------------------------------------------------
create table if not exists finance.entities (
  id          uuid primary key default gen_random_uuid(),
  app_slug    text not null default 'cloudbaud',
  entity_type text not null,
  slug        text not null,
  name        text,
  parent_id   uuid references finance.entities(id) on delete set null,
  status      text not null default 'ACTIVE',
  is_active   boolean not null default true,
  data        jsonb not null default '{}'::jsonb,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (app_slug, entity_type, slug)
);

create table if not exists finance.relationships (
  id                uuid primary key default gen_random_uuid(),
  app_slug          text not null default 'cloudbaud',
  from_entity_id    uuid not null references finance.entities(id) on delete cascade,
  to_entity_id      uuid not null references finance.entities(id) on delete cascade,
  relationship_type text not null,
  metadata          jsonb not null default '{}'::jsonb,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  unique (app_slug, from_entity_id, to_entity_id, relationship_type)
);

create table if not exists finance.policies (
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

create table if not exists finance.events (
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

create index if not exists idx_finance_entities_type on finance.entities (app_slug, entity_type);
create index if not exists idx_finance_entities_year on finance.entities ((data->>'tax_year')) where data ? 'tax_year';
create index if not exists idx_finance_rel_from      on finance.relationships (from_entity_id, relationship_type);
create index if not exists idx_finance_rel_to        on finance.relationships (to_entity_id, relationship_type);
create index if not exists idx_finance_events_entity on finance.events (entity_id, created_at desc);
create index if not exists idx_finance_events_time   on finance.events (created_at desc);

create or replace function finance.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;

drop trigger if exists tr_finance_entities_touch on finance.entities;
drop trigger if exists tr_finance_policies_touch on finance.policies;
create trigger tr_finance_entities_touch before update on finance.entities for each row execute function finance.touch_updated_at();
create trigger tr_finance_policies_touch before update on finance.policies for each row execute function finance.touch_updated_at();

create or replace function finance.events_append_only() returns trigger
language plpgsql as $$ begin raise exception 'finance.events is append-only (% blocked)', tg_op; end; $$;
drop trigger if exists tr_finance_events_append_only on finance.events;
create trigger tr_finance_events_append_only before update or delete on finance.events
  for each row execute function finance.events_append_only();

-- Audit trail: every entity change is recorded in append-only finance.events
create or replace function finance.log_entity_event() returns trigger
language plpgsql as $$
begin
  insert into finance.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
  values (new.app_slug, new.id, new.entity_type, new.slug,
          case when tg_op = 'INSERT' then 'entity.created' else 'entity.updated' end,
          coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'email',
                   nullif(current_setting('app.actor', true), ''), current_user),
          case when tg_op = 'INSERT' then jsonb_build_object('data', new.data)
               else jsonb_build_object('old', old.data, 'new', new.data, 'old_status', old.status, 'new_status', new.status) end);
  return new;
end; $$;
drop trigger if exists tr_finance_entity_event_log on finance.entities;
create trigger tr_finance_entity_event_log after insert or update on finance.entities
  for each row execute function finance.log_entity_event();

-- Soft-archive only: hard deletes of entities are blocked (preserve_existing_content)
create or replace function finance.block_entity_delete() returns trigger
language plpgsql as $$ begin raise exception 'finance.entities: hard delete blocked; set is_active=false, status=''ARCHIVED'''; end; $$;
drop trigger if exists tr_finance_entities_no_delete on finance.entities;
create trigger tr_finance_entities_no_delete before delete on finance.entities
  for each row execute function finance.block_entity_delete();

-- ------------------------------------------------------------------------------
-- Lock down: RLS on, no anon/authenticated access. service_role bypasses RLS.
-- ------------------------------------------------------------------------------
alter table finance.entities      enable row level security;
alter table finance.relationships enable row level security;
alter table finance.policies      enable row level security;
alter table finance.events        enable row level security;

revoke all on finance.entities, finance.relationships, finance.policies, finance.events from anon, authenticated;
grant usage on schema finance to service_role;
grant all on finance.entities, finance.relationships, finance.policies, finance.events to service_role;
alter default privileges in schema finance grant all on tables to service_role;

-- ------------------------------------------------------------------------------
-- Private bucket for tax documents (W-2, 1099, 1098, 5498, returns)
-- Path convention: finance-documents/<tax_year>/<document_slug>/<filename>
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('finance-documents', 'finance-documents', false)
on conflict (id) do nothing;

-- ------------------------------------------------------------------------------
-- Ontology policies (entity / relationship type catalog + access matrix)
-- ------------------------------------------------------------------------------
insert into finance.policies (policy_type, scope, rule) values
('finance.ontology', 'database_primitives', '{
  "entity_types": {
    "person":        {"key_fields":["hub_account_slug","email","role_in_household"], "forbidden_fields":["ssn","tin","dob"]},
    "tax_return":    {"key_fields":["tax_year","filing_status","jurisdiction","workflow_stage"]},
    "tax_form":      {"key_fields":["tax_year","form_code","title"]},
    "tax_line":      {"key_fields":["tax_year","form_code","line_no","label","amount_draft","amount_cpa"]},
    "tax_document":  {"key_fields":["tax_year","doc_kind","payer","storage_bucket","storage_path","sha256","amount","withholding"]},
    "coa_account":   {"key_fields":["code","section","sort_order"]},
    "carryforward":  {"key_fields":["kind","from_year","to_year","amount"]},
    "assumption":    {"key_fields":["tax_year","key","value","rationale"]},
    "comment":       {"key_fields":["author_email","body","anchor"]}
  },
  "relationship_types": {
    "has_access":        {"from":"person","to":"tax_return","metadata":["role","can_edit","can_comment","editable_fields","granted_by","expires_at"]},
    "return_has_form":   {"from":"tax_return","to":"tax_form"},
    "form_has_line":     {"from":"tax_form","to":"tax_line"},
    "line_supported_by": {"from":"tax_line","to":"tax_document"},
    "return_has_document":{"from":"tax_return","to":"tax_document"},
    "account_maps_to":   {"from":"coa_account","to":"tax_line"},
    "files_jointly":     {"from":"person","to":"tax_return","metadata":["filer_role"]},
    "carries_to":        {"from":"carryforward","to":"tax_return"},
    "comments_on":       {"from":"comment","to":"*"}
  },
  "event_types": ["entity.created","entity.updated","line.value_changed","document.uploaded","comment.added","review.signed_off","access.granted","access.revoked"]
}'),
('finance.access_matrix', 'security_governance', '{
  "resolution": "hub_jwt.email -> finance.person.data.email -> has_access(active, not expired) -> tax_return",
  "roles": {
    "owner":          {"read":true,"write":true,"grant":true},
    "spouse_cofiler": {"read":true,"write":true,"grant":false},
    "cpa_external":   {"read":true,"write":false,"comment":true,"editable_fields":["amount_cpa"],"grant":false}
  },
  "deny": ["admin@synolic.tech"],
  "enforced_by": "spoke-data edge function (service_role)"
}')
on conflict (app_slug, policy_type) do nothing;

insert into finance.events (event_type, actor, payload)
values ('spoke.finance.bootstrap.applied', 'admin@cloudbaud.com',
        jsonb_build_object('schemas', jsonb_build_array('finance'), 'mode', 'apply',
                           'operation_key', encode(extensions.digest('cloudbaud|spoke|002_finance_spoke|v1','sha256'),'hex')));

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
