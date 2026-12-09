-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) — Synolic Step 2.6: 4-Level Navigation Primitives
-- Mode: APPLY (additive only, idempotent on (app_slug, entity_type, slug))
-- Run ID: 2026-11-30-cloudbaud-apply-001
-- Impersonation: actor=admin@cloudbaud.com, by=synolic.factory, reason=apply_synolic_to_existing_app
-- Idempotency Key: 1d13ec4cb0fc04ea25373fbf416d120d
-- ==============================================================================

-- 1. In-DB copy of active public.site_navigation rows into udm.entities (nav_group = 'portal')
insert into udm.entities (app_slug, entity_type, slug, name, data)
select
  'cloudbaud',
  'nav_item',
  'portal-' || t.id::text,
  t.label,
  jsonb_build_object(
    'kind', 'nav_item',
    'nav_group', 'portal',
    'level', 1,
    'label', t.label,
    'href', t.path,
    'sort_order', coalesce(t.order_index, 100),
    'icon', t.icon,
    'roles', jsonb_build_array('anon', 'authenticated', 'app_owner', 'sysadmin'),
    'is_placeholder', false,
    'source_schema', 'public',
    'source_table', 'site_navigation',
    'source_id', t.id::text,
    'app_domain', 'cloudbaud.com',
    'run_id', '2026-11-30-cloudbaud-apply-001'
  )
from public.site_navigation t
where coalesce(t.is_active, true) = true
on conflict (app_slug, entity_type, slug) do nothing;

-- 2. Collaboration L1 nav items (nav_group = 'collaboration')
insert into udm.entities (app_slug, entity_type, slug, name, data) values
  ('cloudbaud', 'nav_item', 'collab-products', 'Products', '{"kind":"nav_item","nav_group":"collaboration","level":1,"label":"Products","href":"/collaboration/products","sort_order":10,"roles":["authenticated","app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'nav_item', 'collab-consulting', 'Consulting', '{"kind":"nav_item","nav_group":"collaboration","level":1,"label":"Consulting","href":"/collaboration/consulting","sort_order":20,"roles":["authenticated","app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'nav_item', 'collab-teaching', 'Teaching', '{"kind":"nav_item","nav_group":"collaboration","level":1,"label":"Teaching","href":"/collaboration/teaching","sort_order":30,"roles":["authenticated","app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'nav_item', 'collab-real-estate', 'Real Estate', '{"kind":"nav_item","nav_group":"collaboration","level":1,"label":"Real Estate","href":"/collaboration/real-estate","sort_order":40,"roles":["authenticated","app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
  ('cloudbaud', 'nav_item', 'collab-investments', 'Investments', '{"kind":"nav_item","nav_group":"collaboration","level":1,"label":"Investments","href":"/collaboration/investments","sort_order":50,"roles":["authenticated","app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb)
on conflict (app_slug, entity_type, slug) do nothing;

-- 3. Full 4-level app_owner workspace tree + placeholder 4-level nodes for other roles (Synolic §3.8)
do $$
declare
  v_l1 uuid;
  v_l2_fin uuid;
  v_l2_col uuid;
  v_l2_it  uuid;
  v_l2_set uuid;
  v_l3_tax uuid;
  v_l3_acc uuid;
  v_l3_nav uuid;
  v_ph_l1 uuid;
  v_ph_l2 uuid;
  v_ph_l3 uuid;
begin
  -- L1
  insert into udm.entities (app_slug, entity_type, slug, name, data)
  values ('cloudbaud', 'nav_item', 'ws-l1-workspace', 'CloudBaud Workspace', '{"kind":"nav_item","nav_group":"workspace","level":1,"label":"CloudBaud Workspace","href":"/workspace","sort_order":10,"roles":["app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;
  select id into v_l1 from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ws-l1-workspace' limit 1;

  -- L2
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'nav_item', 'ws-l2-finance', 'Finance', v_l1, '{"kind":"nav_item","nav_group":"workspace","level":2,"label":"Finance","href":"/workspace/finance","sort_order":10,"roles":["app_owner"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'ws-l2-collaboration', 'Collaboration', v_l1, '{"kind":"nav_item","nav_group":"workspace","level":2,"label":"Collaboration","href":"/collaboration","sort_order":20,"roles":["app_owner"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'ws-l2-it-cmdb', 'IT & CMDB', v_l1, '{"kind":"nav_item","nav_group":"workspace","level":2,"label":"IT & CMDB","href":"/workspace/it","sort_order":30,"roles":["app_owner"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'ws-l2-settings', 'Settings', v_l1, '{"kind":"nav_item","nav_group":"workspace","level":2,"label":"Settings","href":"/workspace/settings","sort_order":40,"roles":["app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_l2_fin from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ws-l2-finance' limit 1;
  select id into v_l2_col from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ws-l2-collaboration' limit 1;
  select id into v_l2_it  from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ws-l2-it-cmdb' limit 1;
  select id into v_l2_set from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ws-l2-settings' limit 1;

  -- L3
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'nav_item', 'ws-l3-tax-years', 'Tax Years', v_l2_fin, '{"kind":"nav_item","nav_group":"workspace","level":3,"label":"Tax Years","href":"/workspace/finance/tax","sort_order":10,"roles":["app_owner"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'ws-l3-accounting', 'Accounting & COA', v_l2_fin, '{"kind":"nav_item","nav_group":"workspace","level":3,"label":"Accounting & COA","href":"/workspace/finance/accounting","sort_order":20,"roles":["app_owner"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'ws-l3-nav-settings', 'Navigation Settings', v_l2_set, '{"kind":"nav_item","nav_group":"workspace","level":3,"label":"Navigation Settings","href":"/workspace/settings/navigation","sort_order":10,"roles":["app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_l3_tax from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ws-l3-tax-years' limit 1;
  select id into v_l3_acc from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ws-l3-accounting' limit 1;
  select id into v_l3_nav from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ws-l3-nav-settings' limit 1;

  -- L4
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'nav_item', 'ws-l4-all-records', 'All Records', v_l3_tax, '{"kind":"nav_item","nav_group":"workspace","level":4,"label":"All Records","href":"/workspace/finance/tax?filter=all","sort_order":10,"roles":["app_owner"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'ws-l4-active-items', 'Active Items', v_l3_acc, '{"kind":"nav_item","nav_group":"workspace","level":4,"label":"Active Items","href":"/workspace/finance/accounting?filter=active","sort_order":20,"roles":["app_owner"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  -- Placeholder 4-level tree for non-admin roles (built by app_owner after login)
  insert into udm.entities (app_slug, entity_type, slug, name, data)
  values ('cloudbaud', 'nav_item', 'ph-l1-member', 'Coming soon — ask your admin', '{"kind":"nav_item","nav_group":"workspace","level":1,"label":"Coming soon — ask your admin","href":"/workspace","sort_order":90,"roles":["member","viewer"],"is_placeholder":true,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;
  select id into v_ph_l1 from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ph-l1-member' limit 1;

  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data)
  values ('cloudbaud', 'nav_item', 'ph-l2-member', 'No menu yet — admin will build this tree', v_ph_l1, '{"kind":"nav_item","nav_group":"workspace","level":2,"label":"No menu yet — admin will build this tree","href":"/workspace","sort_order":90,"roles":["member","viewer"],"is_placeholder":true,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;
  select id into v_ph_l2 from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ph-l2-member' limit 1;

  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data)
  values ('cloudbaud', 'nav_item', 'ph-l3-member', 'Coming soon — ask your admin', v_ph_l2, '{"kind":"nav_item","nav_group":"workspace","level":3,"label":"Coming soon — ask your admin","href":"/workspace","sort_order":90,"roles":["member","viewer"],"is_placeholder":true,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;
  select id into v_ph_l3 from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='ph-l3-member' limit 1;

  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data)
  values ('cloudbaud', 'nav_item', 'ph-l4-member', 'Coming soon — ask your admin', v_ph_l3, '{"kind":"nav_item","nav_group":"workspace","level":4,"label":"Coming soon — ask your admin","href":"/workspace","sort_order":90,"roles":["member","viewer"],"is_placeholder":true,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  -- Mirror all parent_id links into udm.relationships (relationship_type = 'nav_contains')
  insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
  select 'cloudbaud', child.parent_id, child.id, 'nav_contains',
    jsonb_build_object('kind','nav_contains','child_slug',child.slug,'level',child.data->'level','app_domain','cloudbaud.com')
  from udm.entities child
  where child.app_slug = 'cloudbaud'
    and child.entity_type = 'nav_item'
    and child.parent_id is not null
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;
end $$;

-- 4. Navigation policy + append-only provisioning_log event
insert into udm.policies (app_slug, policy_type, scope, rule)
values (
  'cloudbaud',
  'nav_tree::cloudbaud',
  'navigation',
  '{"source":"udm.entities","entity_type":"nav_item","relationship_type":"nav_contains","groups":["portal","collaboration","workspace"],"levels":[1,2,3,4],"app_domain":"cloudbaud.com"}'::jsonb
)
on conflict (app_slug, policy_type) do nothing;

insert into udm.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select 'cloudbaud', 'app', 'cloudbaud', 'provisioning_log', 'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'provisioning_log',
    'part', 'Part 2 — Hub Navigation Primitives',
    'step_no', '2.6',
    'step_name', 'hub_nav_primitives_seeded',
    'status', 'success',
    'run_id', '2026-11-30-cloudbaud-apply-001',
    'app_domain', 'cloudbaud.com',
    'idempotency_key', '1d13ec4cb0fc04ea25373fbf416d120d',
    'impersonated_as', 'admin@cloudbaud.com',
    'impersonated_by', 'synolic.factory',
    'impersonation_reason', 'apply_synolic_to_existing_app'
  )
where not exists (
  select 1 from udm.events where payload->>'idempotency_key' = '1d13ec4cb0fc04ea25373fbf416d120d'
);

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
