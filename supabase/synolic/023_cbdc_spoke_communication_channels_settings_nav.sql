-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Settings -> Integrations -> Communication Channels
-- Adds L2 category (settings_cat_integrations), L3 blade (settings_blade_channels)
-- and L4 filters (Email, SMS, WhatsApp, Slack, Telegram).
-- Connector rows themselves are written at runtime by /api/channels as
-- saas.entities (entity_type = 'channel_connector'); secrets stay in server env.
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

begin;

insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
  (
    'cloudbaud', 'nav_item', 'settings_cat_integrations', 'Integrations', 'ACTIVE', true,
    '{"kind":"app_nav_item","nav_key":"settings_cat_integrations","slug":"integrations","label":"Integrations","level":2,"rank":25,"roles":["app_admin","sys_admin"],"parent_id":"hub_settings","landing_page":null}'::jsonb
  ),
  (
    'cloudbaud', 'nav_item', 'settings_blade_channels', 'Communication Channels', 'ACTIVE', true,
    '{"kind":"left_nav_item","nav_key":"settings_blade_channels","slug":"channels","label":"Communication Channels","level":3,"rank":10,"roles":["app_admin","sys_admin"],"parent_id":"settings_cat_integrations","landing_page":"/settings/channels"}'::jsonb
  ),
  (
    'cloudbaud', 'nav_item', 'l4_set_chan_email', 'Email', 'ACTIVE', true,
    '{"kind":"filter_nav_item","nav_key":"l4_set_chan_email","slug":"email","label":"Email","level":4,"rank":10,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_channels","landing_page":null}'::jsonb
  ),
  (
    'cloudbaud', 'nav_item', 'l4_set_chan_sms', 'SMS', 'ACTIVE', true,
    '{"kind":"filter_nav_item","nav_key":"l4_set_chan_sms","slug":"sms","label":"SMS","level":4,"rank":20,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_channels","landing_page":null}'::jsonb
  ),
  (
    'cloudbaud', 'nav_item', 'l4_set_chan_whatsapp', 'WhatsApp', 'ACTIVE', true,
    '{"kind":"filter_nav_item","nav_key":"l4_set_chan_whatsapp","slug":"whatsapp","label":"WhatsApp","level":4,"rank":30,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_channels","landing_page":null}'::jsonb
  ),
  (
    'cloudbaud', 'nav_item', 'l4_set_chan_slack', 'Slack', 'ACTIVE', true,
    '{"kind":"filter_nav_item","nav_key":"l4_set_chan_slack","slug":"slack","label":"Slack","level":4,"rank":40,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_channels","landing_page":null}'::jsonb
  ),
  (
    'cloudbaud', 'nav_item', 'l4_set_chan_telegram', 'Telegram', 'ACTIVE', true,
    '{"kind":"filter_nav_item","nav_key":"l4_set_chan_telegram","slug":"telegram","label":"Telegram","level":4,"rank":50,"roles":["app_admin","sys_admin"],"parent_id":"settings_blade_channels","landing_page":null}'::jsonb
  )
on conflict (app_slug, entity_type, slug) do update
  set name = excluded.name,
      status = 'ACTIVE',
      is_active = true,
      data = excluded.data;

-- parent_id wiring (L2 -> hub_settings, L3 -> L2, L4 -> L3)
update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_cat_integrations'
  and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'hub_settings'
  and c.parent_id is distinct from p.id;

update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.slug = 'settings_blade_channels'
  and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_cat_integrations'
  and c.parent_id is distinct from p.id;

update saas.entities c
set parent_id = p.id
from saas.entities p
where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item'
  and c.slug in ('l4_set_chan_email', 'l4_set_chan_sms', 'l4_set_chan_whatsapp', 'l4_set_chan_slack', 'l4_set_chan_telegram')
  and p.app_slug = 'cloudbaud' and p.entity_type = 'nav_item' and p.slug = 'settings_blade_channels'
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
    ('hub_settings',              'settings_cat_integrations', 2),
    ('settings_cat_integrations', 'settings_blade_channels',   3),
    ('settings_blade_channels',   'l4_set_chan_email',         4),
    ('settings_blade_channels',   'l4_set_chan_sms',           4),
    ('settings_blade_channels',   'l4_set_chan_whatsapp',      4),
    ('settings_blade_channels',   'l4_set_chan_slack',         4),
    ('settings_blade_channels',   'l4_set_chan_telegram',      4)
  ) r(parent_key, child_key, lvl)
  join saas.entities f on f.app_slug = 'cloudbaud' and f.entity_type = 'nav_item' and f.slug = r.parent_key
  join saas.entities t on t.app_slug = 'cloudbaud' and t.entity_type = 'nav_item' and t.slug = r.child_key
on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
  set metadata = excluded.metadata,
      is_active = true;

insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
select
  'cloudbaud',
  c.id,
  'nav_item',
  'settings_blade_channels',
  'nav_seed.communication_channels_blade_applied',
  'jish.nath@cloudbaud.com',
  jsonb_build_object(
    'operation_key', md5('cloudbaud|spoke|023_cbdc_spoke_communication_channels_settings_nav|v1'),
    'node_count', 7,
    'parent_key', 'hub_settings',
    'blade_slug', 'channels'
  )
from saas.entities c
where c.app_slug = 'cloudbaud'
  and c.entity_type = 'nav_item'
  and c.slug = 'settings_blade_channels'
  and not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud'
      and e.payload->>'operation_key' = md5('cloudbaud|spoke|023_cbdc_spoke_communication_channels_settings_nav|v1')
  );

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
