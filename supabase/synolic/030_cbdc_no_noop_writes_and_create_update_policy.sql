-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Policy: data.no_noop_writes_and_create_update_semantics
-- Mode: ADDITIVE & IDEMPOTENT (safe on re-run)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'data.no_noop_writes_and_create_update_semantics',
  'data_integrity_governance',
  '{
    "description": "Never overwrite stored entity data, bump updated_at, or emit duplicate audit/CRM events when no substantive field changes exist. Explicitly differentiate create vs update vs unchanged across API responses, events, and timeline labels.",
    "app_domain": "cloudbaud.com",
    "forbid_noop_overwrites": true,
    "forbid_duplicate_events_on_unchanged": true,
    "forbid_blank_clobber_of_existing_fields": true,
    "ignore_volatile_heartbeat_fields_for_diff": ["last_seen_at"],
    "require_explicit_action_field": ["created", "updated", "unchanged", "archived"],
    "require_distinct_create_vs_update_events": {
      "crm_contact": ["recruiter.contact_created", "recruiter.contact_updated"],
      "generic_entity": ["<entity_type>.created", "<entity_type>.updated"]
    },
    "require_changed_fields_on_update": true,
    "require_frontend_dedupe_before_sync": true,
    "enforced_in": ["netlify/functions/entities.js", "src/portal/pages/RecruiterWorkspacePage.jsx"]
  }'::jsonb,
  true
)
on conflict (app_slug, policy_type) do update
  set scope = excluded.scope,
      rule = excluded.rule,
      is_active = true;

insert into udm.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'policy.no_noop_writes_policy_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'data.no_noop_writes_and_create_update_semantics',
    'source', '030_cbdc_no_noop_writes_and_create_update_policy',
    'operation_key', 'cbdc-hub:policy:data.no_noop_writes_and_create_update_semantics:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:policy:data.no_noop_writes_and_create_update_semantics:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

insert into saas.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'data.no_noop_writes_and_create_update_semantics',
  'data_integrity_governance',
  '{
    "description": "Never overwrite stored entity data, bump updated_at, or emit duplicate audit/CRM events when no substantive field changes exist. Explicitly differentiate create vs update vs unchanged across API responses, events, and timeline labels.",
    "app_domain": "cloudbaud.com",
    "forbid_noop_overwrites": true,
    "forbid_duplicate_events_on_unchanged": true,
    "forbid_blank_clobber_of_existing_fields": true,
    "ignore_volatile_heartbeat_fields_for_diff": ["last_seen_at"],
    "require_explicit_action_field": ["created", "updated", "unchanged", "archived"],
    "require_distinct_create_vs_update_events": {
      "crm_contact": ["recruiter.contact_created", "recruiter.contact_updated"],
      "generic_entity": ["<entity_type>.created", "<entity_type>.updated"]
    },
    "require_changed_fields_on_update": true,
    "require_frontend_dedupe_before_sync": true,
    "enforced_in": ["netlify/functions/entities.js", "src/portal/pages/RecruiterWorkspacePage.jsx"]
  }'::jsonb,
  true
)
on conflict (app_slug, policy_type) do update
  set scope = excluded.scope,
      rule = excluded.rule,
      is_active = true;

insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'app',
  'cloudbaud',
  'policy.no_noop_writes_policy_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'policy_type', 'data.no_noop_writes_and_create_update_semantics',
    'source', '030_cbdc_no_noop_writes_and_create_update_policy',
    'operation_key', 'cbdc-spoke:policy:data.no_noop_writes_and_create_update_semantics:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:policy:data.no_noop_writes_and_create_update_semantics:v1'
);

commit;
