-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Engineering -> Backlog (L2/L3/L4 Nav Tree)
-- Nodes: 19 (L2: 1, L3: 4, L4: 14)
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  ('cloudbaud', 'nav_item', 'app_backlog', 'Backlog', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_backlog","slug":"backlog","label":"Backlog","level":2,"rank":15,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"hub_engineering","landing_page":"/engineering/backlog"}'::jsonb),

  ('cloudbaud', 'nav_item', 'l3_backlog_items', 'Work Items', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_backlog_items","slug":"items","label":"Work Items","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_backlog","landing_page":"/engineering/backlog/items"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_items_all', 'All Items', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_items_all","slug":"all","label":"All Items","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_items","landing_page":"/engineering/backlog/items"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_items_ready', 'Ready', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_items_ready","slug":"ready","label":"Ready","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_items","landing_page":"/engineering/backlog/items/ready"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_items_in_progress', 'In Progress', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_items_in_progress","slug":"in-progress","label":"In Progress","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_items","landing_page":"/engineering/backlog/items/in-progress"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_items_blocked', 'Blocked', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_items_blocked","slug":"blocked","label":"Blocked","level":4,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_items","landing_page":"/engineering/backlog/items/blocked"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_items_done', 'Done', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_items_done","slug":"done","label":"Done","level":4,"rank":50,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_items","landing_page":"/engineering/backlog/items/done"}'::jsonb),

  ('cloudbaud', 'nav_item', 'l3_backlog_sprints', 'Sprints', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_backlog_sprints","slug":"sprints","label":"Sprints","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_backlog","landing_page":"/engineering/backlog/sprints"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_sprints_active', 'Active Sprint', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_sprints_active","slug":"active","label":"Active Sprint","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_sprints","landing_page":"/engineering/backlog/sprints/active"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_sprints_upcoming', 'Upcoming', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_sprints_upcoming","slug":"upcoming","label":"Upcoming","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_sprints","landing_page":"/engineering/backlog/sprints/upcoming"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_sprints_completed', 'Completed', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_sprints_completed","slug":"completed","label":"Completed","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_sprints","landing_page":"/engineering/backlog/sprints/completed"}'::jsonb),

  ('cloudbaud', 'nav_item', 'l3_backlog_epics', 'Epics & Milestones', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_backlog_epics","slug":"epics","label":"Epics & Milestones","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_backlog","landing_page":"/engineering/backlog/epics"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_epics_all', 'All Epics', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_epics_all","slug":"all","label":"All Epics","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_epics","landing_page":"/engineering/backlog/epics"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_epics_active', 'Active', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_epics_active","slug":"active","label":"Active","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_epics","landing_page":"/engineering/backlog/epics/active"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_epics_completed', 'Completed', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_epics_completed","slug":"completed","label":"Completed","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_epics","landing_page":"/engineering/backlog/epics/completed"}'::jsonb),

  ('cloudbaud', 'nav_item', 'l3_backlog_bugs', 'Bugs & Issues', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_backlog_bugs","slug":"bugs","label":"Bugs & Issues","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"app_backlog","landing_page":"/engineering/backlog/bugs"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_bugs_open', 'Open', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_bugs_open","slug":"open","label":"Open","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_bugs","landing_page":"/engineering/backlog/bugs/open"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_bugs_critical', 'Critical', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_bugs_critical","slug":"critical","label":"Critical","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_bugs","landing_page":"/engineering/backlog/bugs/critical"}'::jsonb),
  ('cloudbaud', 'nav_item', 'l4_backlog_bugs_resolved', 'Resolved', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_backlog_bugs_resolved","slug":"resolved","label":"Resolved","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin","architect"],"parent_id":"l3_backlog_bugs","landing_page":"/engineering/backlog/bugs/resolved"}'::jsonb)
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data;

update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'app_backlog'
  and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_engineering'
  and c.parent_id is distinct from p.id;

update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item'
  and c.slug in ('l3_backlog_items', 'l3_backlog_sprints', 'l3_backlog_epics', 'l3_backlog_bugs')
  and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'app_backlog'
  and c.parent_id is distinct from p.id;

update saas.entities c
set parent_id = p.id
from (values
  ('l4_backlog_items_all',         'l3_backlog_items'),
  ('l4_backlog_items_ready',       'l3_backlog_items'),
  ('l4_backlog_items_in_progress', 'l3_backlog_items'),
  ('l4_backlog_items_blocked',     'l3_backlog_items'),
  ('l4_backlog_items_done',        'l3_backlog_items'),
  ('l4_backlog_sprints_active',    'l3_backlog_sprints'),
  ('l4_backlog_sprints_upcoming',  'l3_backlog_sprints'),
  ('l4_backlog_sprints_completed', 'l3_backlog_sprints'),
  ('l4_backlog_epics_all',         'l3_backlog_epics'),
  ('l4_backlog_epics_active',      'l3_backlog_epics'),
  ('l4_backlog_epics_completed',   'l3_backlog_epics'),
  ('l4_backlog_bugs_open',         'l3_backlog_bugs'),
  ('l4_backlog_bugs_critical',     'l3_backlog_bugs'),
  ('l4_backlog_bugs_resolved',     'l3_backlog_bugs')
) r(child_slug, parent_slug)
join saas.entities p on p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = r.parent_slug
where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = r.child_slug
  and c.parent_id is distinct from p.id;

insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, metadata, is_active)
  select 'cloudbaud', f.id, t.id, 'nav_contains',
    jsonb_build_object(
      'kind', 'nav_contains',
      'parent_nav_key', r.parent_key,
      'child_nav_key', r.child_key,
      'level', r.lvl,
      'app_domain', 'cloudbaud.com'
    ),
    true
  from (values
    ('hub_engineering',    'app_backlog',                  2),
    ('app_backlog',        'l3_backlog_items',             3),
    ('app_backlog',        'l3_backlog_sprints',           3),
    ('app_backlog',        'l3_backlog_epics',             3),
    ('app_backlog',        'l3_backlog_bugs',              3),
    ('l3_backlog_items',   'l4_backlog_items_all',         4),
    ('l3_backlog_items',   'l4_backlog_items_ready',       4),
    ('l3_backlog_items',   'l4_backlog_items_in_progress', 4),
    ('l3_backlog_items',   'l4_backlog_items_blocked',     4),
    ('l3_backlog_items',   'l4_backlog_items_done',        4),
    ('l3_backlog_sprints', 'l4_backlog_sprints_active',    4),
    ('l3_backlog_sprints', 'l4_backlog_sprints_upcoming',  4),
    ('l3_backlog_sprints', 'l4_backlog_sprints_completed', 4),
    ('l3_backlog_epics',   'l4_backlog_epics_all',         4),
    ('l3_backlog_epics',   'l4_backlog_epics_active',      4),
    ('l3_backlog_epics',   'l4_backlog_epics_completed',   4),
    ('l3_backlog_bugs',    'l4_backlog_bugs_open',         4),
    ('l3_backlog_bugs',    'l4_backlog_bugs_critical',     4),
    ('l3_backlog_bugs',    'l4_backlog_bugs_resolved',     4)
  ) r(parent_key, child_key, lvl)
  join saas.entities f on f.app_slug = 'cloudbaud' and f.entity_type = 'nav_item' and f.slug = r.parent_key
  join saas.entities t on t.app_slug = 'cloudbaud' and t.entity_type = 'nav_item' and t.slug = r.child_key
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true;

insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  b.id,
  'nav_item',
  'app_backlog',
  'nav_seed.engineering_backlog_l2_applied',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|023_cbdc_spoke_engineering_backlog_l2|v1'),
    'node_count', 19,
    'parent_key', 'hub_engineering',
    'l2_key', 'app_backlog'
  )
from saas.entities b
where b.app_slug = 'cloudbaud'
  and b.entity_type = 'nav_item'
  and b.slug = 'app_backlog'
  and not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|spoke|023_cbdc_spoke_engineering_backlog_l2|v1')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
