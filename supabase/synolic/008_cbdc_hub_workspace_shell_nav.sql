-- ==============================================================================
-- CBDC-HUB (mvyavzjzdinelcufpzek) — Synolic Step 2.7: Workspace Shell L1-L4 Nav
-- Mode: APPLY (additive only, idempotent on (app_slug, entity_type, slug))
-- Run ID: 2026-11-30-cloudbaud-apply-001
-- Impersonation: actor=admin@cloudbaud.com, by=synolic.factory, reason=apply_synolic_to_existing_app
-- Idempotency Key: bc3231f287faa67b80e4213ec987b966
-- ==============================================================================

do $$
declare
  v_l1_ops uuid;
  v_l1_fin uuid;
  v_l1_com uuid;
  v_l1_ppl uuid;
  v_l1_con uuid;

  v_l2_dash uuid;
  v_l2_teams uuid;
  v_l2_set uuid;
  v_l2_fin uuid;
  v_l2_inb uuid;
  v_l2_dir uuid;
  v_l2_tauth uuid;
  v_l2_con uuid;

  v_l3_overview uuid;
  v_l3_tax_years uuid;
  v_l3_inbox_folders uuid;
  v_l3_people_filter uuid;
  v_l3_nav_levels uuid;
begin
  -- ----------------------------------------------------------------------------
  -- Level 1: Workspace Shell Topbar Hubs (nav_group = 'shell_l1')
  -- ----------------------------------------------------------------------------
  insert into udm.entities (app_slug, entity_type, slug, name, data) values
    ('cloudbaud', 'nav_item', 'shell-l1-operations', 'Operations',
     '{"kind":"nav_item","nav_group":"shell_l1","level":1,"label":"Operations","href":"/collaboration","sort_order":10,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l1-finance', 'Finance',
     '{"kind":"nav_item","nav_group":"shell_l1","level":1,"label":"Finance","href":"/collaboration/finance","sort_order":20,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l1-comms', 'Communications',
     '{"kind":"nav_item","nav_group":"shell_l1","level":1,"label":"Communications","href":"/collaboration/inbox","sort_order":30,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l1-people', 'People & Access',
     '{"kind":"nav_item","nav_group":"shell_l1","level":1,"label":"People & Access","href":"/collaboration/directory","sort_order":40,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l1-consulting', 'Consulting',
     '{"kind":"nav_item","nav_group":"shell_l1","level":1,"label":"Consulting","href":"/collaboration/consulting","sort_order":50,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_l1_ops from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l1-operations' limit 1;
  select id into v_l1_fin from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l1-finance' limit 1;
  select id into v_l1_com from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l1-comms' limit 1;
  select id into v_l1_ppl from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l1-people' limit 1;
  select id into v_l1_con from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l1-consulting' limit 1;

  -- ----------------------------------------------------------------------------
  -- Level 2: Tier-2 Tabs & Left Rail Sections (nav_group = 'shell_l2')
  -- ----------------------------------------------------------------------------
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'nav_item', 'shell-l2-dashboard', 'Dashboard', v_l1_ops,
     '{"kind":"nav_item","nav_group":"shell_l2","level":2,"label":"Dashboard","href":"/collaboration","sort_order":10,"icon":"LayoutDashboard","roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l2-teams', 'Teams & Access', v_l1_ops,
     '{"kind":"nav_item","nav_group":"shell_l2","level":2,"label":"Teams & Access","href":"/collaboration/teams","sort_order":20,"icon":"Users","roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l2-settings', 'Settings', v_l1_ops,
     '{"kind":"nav_item","nav_group":"shell_l2","level":2,"label":"Settings","href":"/collaboration/settings/navigation","sort_order":30,"icon":"Settings","roles":["app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l2-tax-accounting', 'Tax & Accounting', v_l1_fin,
     '{"kind":"nav_item","nav_group":"shell_l2","level":2,"label":"Tax & Accounting","href":"/collaboration/finance","sort_order":10,"icon":"PieChart","roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l2-unified-inbox', 'Unified Inbox', v_l1_com,
     '{"kind":"nav_item","nav_group":"shell_l2","level":2,"label":"Unified Inbox","href":"/collaboration/inbox","sort_order":10,"icon":"MessageSquare","roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l2-directory', 'Directory', v_l1_ppl,
     '{"kind":"nav_item","nav_group":"shell_l2","level":2,"label":"Directory","href":"/collaboration/directory","sort_order":10,"icon":"Users","roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l2-teams-auth', 'Teams Authorization', v_l1_ppl,
     '{"kind":"nav_item","nav_group":"shell_l2","level":2,"label":"Teams Authorization","href":"/collaboration/teams","sort_order":20,"icon":"ShieldCheck","roles":["app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l2-consulting-hub', 'Consulting Hub', v_l1_con,
     '{"kind":"nav_item","nav_group":"shell_l2","level":2,"label":"Consulting Hub","href":"/collaboration/consulting","sort_order":10,"icon":"Rocket","roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_l2_dash  from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l2-dashboard' limit 1;
  select id into v_l2_teams from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l2-teams' limit 1;
  select id into v_l2_set   from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l2-settings' limit 1;
  select id into v_l2_fin   from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l2-tax-accounting' limit 1;
  select id into v_l2_inb   from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l2-unified-inbox' limit 1;
  select id into v_l2_dir   from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l2-directory' limit 1;
  select id into v_l2_tauth from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l2-teams-auth' limit 1;
  select id into v_l2_con   from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l2-consulting-hub' limit 1;

  -- ----------------------------------------------------------------------------
  -- Level 3: Sub-sections / Filter Groups (nav_group = 'shell_l3')
  -- ----------------------------------------------------------------------------
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'nav_item', 'shell-l3-overview', 'Overview', v_l2_dash,
     '{"kind":"nav_item","nav_group":"shell_l3","level":3,"label":"Overview","href":"/collaboration","sort_order":10,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l3-tax-years', 'Tax Years', v_l2_fin,
     '{"kind":"nav_item","nav_group":"shell_l3","level":3,"label":"Tax Years","href":"/collaboration/finance","sort_order":10,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l3-inbox-folders', 'Inbox Pipeline', v_l2_inb,
     '{"kind":"nav_item","nav_group":"shell_l3","level":3,"label":"Inbox Pipeline","href":"/collaboration/inbox","sort_order":10,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l3-people-filter', 'People Scope', v_l2_dir,
     '{"kind":"nav_item","nav_group":"shell_l3","level":3,"label":"People Scope","href":"/collaboration/directory","sort_order":10,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l3-nav-levels', 'Navigation Tree', v_l2_set,
     '{"kind":"nav_item","nav_group":"shell_l3","level":3,"label":"Navigation Tree","href":"/collaboration/settings/navigation","sort_order":10,"roles":["app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  select id into v_l3_overview      from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l3-overview' limit 1;
  select id into v_l3_tax_years     from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l3-tax-years' limit 1;
  select id into v_l3_inbox_folders from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l3-inbox-folders' limit 1;
  select id into v_l3_people_filter from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l3-people-filter' limit 1;
  select id into v_l3_nav_levels    from udm.entities where app_slug='cloudbaud' and entity_type='nav_item' and slug='shell-l3-nav-levels' limit 1;

  -- ----------------------------------------------------------------------------
  -- Level 4: Contextual Filter Pane Items (nav_group = 'shell_l4')
  -- ----------------------------------------------------------------------------
  insert into udm.entities (app_slug, entity_type, slug, name, parent_id, data) values
    ('cloudbaud', 'nav_item', 'shell-l4-overview-all', 'All Workspaces', v_l3_overview,
     '{"kind":"nav_item","nav_group":"shell_l4","level":4,"label":"All Workspaces","href":"/collaboration","sort_order":10,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l4-fin-all-years', 'All Years', v_l3_tax_years,
     '{"kind":"nav_item","nav_group":"shell_l4","level":4,"label":"All Years","href":"/collaboration/finance","sort_order":10,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l4-fin-2024', '2024', v_l3_tax_years,
     '{"kind":"nav_item","nav_group":"shell_l4","level":4,"label":"2024","href":"/collaboration/finance?year=2024","sort_order":20,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l4-fin-2023', '2023', v_l3_tax_years,
     '{"kind":"nav_item","nav_group":"shell_l4","level":4,"label":"2023","href":"/collaboration/finance?year=2023","sort_order":30,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l4-inbox-all', 'Inbox All', v_l3_inbox_folders,
     '{"kind":"nav_item","nav_group":"shell_l4","level":4,"label":"Inbox All","href":"/collaboration/inbox","sort_order":10,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l4-inbox-prospects', 'Prospects', v_l3_inbox_folders,
     '{"kind":"nav_item","nav_group":"shell_l4","level":4,"label":"Prospects","href":"/collaboration/inbox?folder=prospects","sort_order":20,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l4-people-active', 'Active People', v_l3_people_filter,
     '{"kind":"nav_item","nav_group":"shell_l4","level":4,"label":"Active People","href":"/collaboration/directory","sort_order":10,"roles":["app_owner","sysadmin","authenticated"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb),
    ('cloudbaud', 'nav_item', 'shell-l4-nav-hierarchy', 'L1-L4 Hierarchy', v_l3_nav_levels,
     '{"kind":"nav_item","nav_group":"shell_l4","level":4,"label":"L1-L4 Hierarchy","href":"/collaboration/settings/navigation","sort_order":10,"roles":["app_owner","sysadmin"],"is_placeholder":false,"app_domain":"cloudbaud.com"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do nothing;

  -- Mirror every parent_id link into udm.relationships (nav_contains)
  insert into udm.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata)
  select 'cloudbaud', child.parent_id, child.id, 'nav_contains',
    jsonb_build_object('kind','nav_contains','child_slug',child.slug,'level',child.data->'level','app_domain','cloudbaud.com')
  from udm.entities child
  where child.app_slug = 'cloudbaud'
    and child.entity_type = 'nav_item'
    and child.parent_id is not null
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do nothing;
end $$;

insert into udm.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
select 'cloudbaud', 'app', 'cloudbaud', 'provisioning_log', 'admin@cloudbaud.com',
  jsonb_build_object(
    'kind', 'provisioning_log',
    'part', 'Part 2 — Workspace Shell L1-L4 Nav',
    'step_no', '2.7',
    'step_name', 'workspace_shell_nav_seeded',
    'status', 'success',
    'run_id', '2026-11-30-cloudbaud-apply-001',
    'app_domain', 'cloudbaud.com',
    'idempotency_key', 'bc3231f287faa67b80e4213ec987b966',
    'impersonated_as', 'admin@cloudbaud.com',
    'impersonated_by', 'synolic.factory',
    'impersonation_reason', 'apply_synolic_to_existing_app'
  )
where not exists (
  select 1 from udm.events where payload->>'idempotency_key' = 'bc3231f287faa67b80e4213ec987b966'
);

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
