-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) & CBDC-SPOKE (avmfveeyeuldzfzjfvuv)
-- Direct Finance-only L1 access for spouse_cofiler (no separate Finance workspace)
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 canonical primitives only)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION 1: CBDC-HUB (schema: udm)
-- ------------------------------------------------------------------------------
begin;

insert into udm.entities (app_slug, entity_type, slug, name, parent_id, status, is_active, data)
select
  'cloudbaud',
  'role',
  'spouse_cofiler',
  'Spouse / Co-Filer',
  a.id,
  'ACTIVE',
  true,
  '{
    "scope": "app",
    "business_data": "allow",
    "domain": "finance",
    "access": "direct_finance_l1",
    "l1_only": true,
    "can_edit": true,
    "assignable_by": "app_owner"
  }'::jsonb
from udm.entities a
where a.app_slug = 'cloudbaud'
  and a.entity_type = 'app'
  and a.slug = 'cloudbaud'
  and a.is_active = true
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      parent_id = coalesce(excluded.parent_id, udm.entities.parent_id),
      status = 'ACTIVE',
      is_active = true,
      data = coalesce(udm.entities.data, '{}'::jsonb) || excluded.data
  where udm.entities.name is distinct from excluded.name
     or udm.entities.status is distinct from 'ACTIVE'
     or udm.entities.is_active is distinct from true
     or (coalesce(udm.entities.data, '{}'::jsonb) || excluded.data) is distinct from udm.entities.data;

insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
(
  'cloudbaud',
  'role_l1_template::spouse_cofiler',
  'navigation',
  '{
    "role": "spouse_cofiler",
    "l1_labels": ["Finance"],
    "l1_nav_keys": ["hub_finance"],
    "finance_only_l1": true,
    "forbid_home_l1": true,
    "source": "044_cbdc_finance_spouse_cofiler_access"
  }'::jsonb,
  true
)
on conflict (app_slug, policy_type) do update
  set scope = excluded.scope,
      rule = excluded.rule,
      is_active = true
  where udm.policies.scope is distinct from excluded.scope
     or udm.policies.rule is distinct from excluded.rule
     or udm.policies.is_active is distinct from true;

insert into udm.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'role',
  'spouse_cofiler',
  'finance.spouse_cofiler_direct_l1_enabled',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'policy_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'role', 'spouse_cofiler',
    'policy_type', 'role_l1_template::spouse_cofiler',
    'source', '044_cbdc_finance_spouse_cofiler_access',
    'operation_key', 'cbdc-hub:finance:spouse_cofiler_direct_l1:v1'
  )
where not exists (
  select 1
  from udm.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-hub:finance:spouse_cofiler_direct_l1:v1'
);

commit;

-- ------------------------------------------------------------------------------
-- SECTION 2: CBDC-SPOKE (schema: saas)
-- ------------------------------------------------------------------------------
begin;

with recursive fin_tree as (
  select id, slug
  from saas.entities
  where app_slug = 'cloudbaud'
    and entity_type = 'nav_item'
    and is_active = true
    and slug = 'hub_finance'
  union
  select c.id, c.slug
  from saas.entities c
  join fin_tree p
    on c.parent_id = p.id
    or c.data->>'parent_id' = p.slug
  where c.app_slug = 'cloudbaud'
    and c.entity_type = 'nav_item'
    and c.is_active = true
)
update saas.entities e
set data = jsonb_set(
      coalesce(e.data, '{}'::jsonb),
      '{roles}',
      coalesce(e.data->'roles', '[]'::jsonb) || '["spouse_cofiler"]'::jsonb,
      true
    ),
    updated_at = now()
from fin_tree ft
where e.id = ft.id
  and not (coalesce(e.data->'roles', '[]'::jsonb) ? 'spouse_cofiler');

insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  'nav_item',
  'hub_finance',
  'nav.finance_spouse_cofiler_roles_granted',
  'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'nav_rbac_update',
    'app_domain', 'cloudbaud.com',
    'app_slug', 'cloudbaud',
    'role', 'spouse_cofiler',
    'anchor_nav_key', 'hub_finance',
    'source', '044_cbdc_finance_spouse_cofiler_access',
    'operation_key', 'cbdc-spoke:finance:spouse_cofiler_direct_l1:v1'
  )
where not exists (
  select 1
  from saas.events
  where app_slug = 'cloudbaud'
    and payload->>'operation_key' = 'cbdc-spoke:finance:spouse_cofiler_direct_l1:v1'
);

commit;
