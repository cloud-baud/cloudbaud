-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Option A: Sales, Marketing & CRM at L2
-- Mode: APPLY (additive & idempotent; reparents/renames in place, zero deletes)
-- Restructures L2 under hub_sales ('Sales & Marketing') into 3 sibling tabs:
--   1. Sales     (app_sales,     rank 10) -> Pipeline & Deals, Proposals & Demos, Forecast & Quotas
--   2. Marketing (app_marketing, rank 20) -> Campaigns, Content & SEO, Brand & Messaging, Growth & Funnel
--   3. CRM       (app_crm,       rank 30) -> Contacts, Accounts, Interactions & Outreach, Agents
-- All nodes carry roles: ["app_admin", "sys_admin", "client_admin"].
-- ==============================================================================

do $$
declare
  v_op_key text := md5('cloudbaud|spoke|018_cbdc_spoke_sales_marketing_crm_l2|v1');
begin
  -- 1. Upsert L2 / L3 / L4 nav_item entities under hub_sales
  insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
    -- L2 siblings under hub_sales
    ('cloudbaud', 'nav_item', 'app_sales',     'Sales',     'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_sales","slug":"sales","label":"Sales","level":2,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_sales","landing_page":"/sales-marketing/sales/pipeline"}'::jsonb),
    ('cloudbaud', 'nav_item', 'app_marketing', 'Marketing', 'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_marketing","slug":"marketing","label":"Marketing","level":2,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_sales","landing_page":"/sales-marketing/marketing/campaigns"}'::jsonb),
    ('cloudbaud', 'nav_item', 'app_crm',       'CRM',       'ACTIVE', true, '{"kind":"app_nav_item","nav_key":"app_crm","slug":"crm","label":"CRM","level":2,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"hub_sales","landing_page":"/sales-marketing/crm/contacts"}'::jsonb),

    -- Sales (app_sales) L3 + L4
    ('cloudbaud', 'nav_item', 'l3_sales_pipeline',      'Pipeline & Deals',  'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_sales_pipeline","slug":"pipeline","label":"Pipeline & Deals","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_sales","landing_page":"/sales-marketing/sales/pipeline"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_pipe_all',      'All Deals',         'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_pipe_all","slug":"all","label":"All Deals","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_pipeline","landing_page":"/sales-marketing/sales/pipeline"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_pipe_prospect', 'Prospect',          'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_pipe_prospect","slug":"prospect","label":"Prospect","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_pipeline","landing_page":"/sales-marketing/sales/pipeline/prospect"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_pipe_qualify',  'Qualify',           'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_pipe_qualify","slug":"qualify","label":"Qualify","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_pipeline","landing_page":"/sales-marketing/sales/pipeline/qualify"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_pipe_develop',  'Develop',           'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_pipe_develop","slug":"develop","label":"Develop","level":4,"rank":40,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_pipeline","landing_page":"/sales-marketing/sales/pipeline/develop"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_pipe_solution', 'Solution',          'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_pipe_solution","slug":"solution","label":"Solution","level":4,"rank":50,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_pipeline","landing_page":"/sales-marketing/sales/pipeline/solution"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_pipe_proof',    'Proof',             'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_pipe_proof","slug":"proof","label":"Proof","level":4,"rank":60,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_pipeline","landing_page":"/sales-marketing/sales/pipeline/proof"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_pipe_close',    'Close',             'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_pipe_close","slug":"close","label":"Close","level":4,"rank":70,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_pipeline","landing_page":"/sales-marketing/sales/pipeline/close"}'::jsonb),

    ('cloudbaud', 'nav_item', 'l3_sales_proposals',     'Proposals & Demos', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_sales_proposals","slug":"proposals","label":"Proposals & Demos","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_sales","landing_page":"/sales-marketing/sales/proposals"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_prop_all',      'All Proposals',     'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_prop_all","slug":"all","label":"All Proposals","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_proposals","landing_page":"/sales-marketing/sales/proposals"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_prop_drafts',   'Drafts',            'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_prop_drafts","slug":"drafts","label":"Drafts","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_proposals","landing_page":"/sales-marketing/sales/proposals/drafts"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_prop_demos',    'Demos',             'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_prop_demos","slug":"demos","label":"Demos","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_proposals","landing_page":"/sales-marketing/sales/proposals/demos"}'::jsonb),

    ('cloudbaud', 'nav_item', 'l3_sales_forecast',      'Forecast & Quotas', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_sales_forecast","slug":"forecast","label":"Forecast & Quotas","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_sales","landing_page":"/sales-marketing/sales/forecast"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_fc_quarter',    'Current Quarter',   'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_fc_quarter","slug":"quarter","label":"Current Quarter","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_forecast","landing_page":"/sales-marketing/sales/forecast/quarter"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_fc_annual',     'Annual Plan',       'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_fc_annual","slug":"annual","label":"Annual Plan","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_forecast","landing_page":"/sales-marketing/sales/forecast/annual"}'::jsonb),

    -- Marketing (app_marketing) L3 + L4
    ('cloudbaud', 'nav_item', 'l3_sales_campaigns',      'Campaigns',         'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_sales_campaigns","slug":"campaigns","label":"Campaigns","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_marketing","landing_page":"/sales-marketing/marketing/campaigns"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_camp_active',    'Active Campaigns',  'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_camp_active","slug":"active","label":"Active Campaigns","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_campaigns","landing_page":"/sales-marketing/marketing/campaigns/active"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_camp_drafts',    'Drafts',            'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_camp_drafts","slug":"drafts","label":"Drafts","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_campaigns","landing_page":"/sales-marketing/marketing/campaigns/drafts"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_sales_camp_analytics', 'Attribution & ROI', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_sales_camp_analytics","slug":"analytics","label":"Attribution & ROI","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_sales_campaigns","landing_page":"/sales-marketing/marketing/campaigns/analytics"}'::jsonb),

    ('cloudbaud', 'nav_item', 'l3_mkt_content',          'Content & SEO',     'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_mkt_content","slug":"content-seo","label":"Content & SEO","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_marketing","landing_page":"/sales-marketing/marketing/content-seo"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_mkt_content_all',      'All Content',       'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_mkt_content_all","slug":"all","label":"All Content","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_mkt_content","landing_page":"/sales-marketing/marketing/content-seo"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_mkt_content_seo',      'SEO Keywords',      'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_mkt_content_seo","slug":"seo","label":"SEO Keywords","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_mkt_content","landing_page":"/sales-marketing/marketing/content-seo/seo"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_mkt_content_launches', 'Product Launches',  'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_mkt_content_launches","slug":"launches","label":"Product Launches","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_mkt_content","landing_page":"/sales-marketing/marketing/content-seo/launches"}'::jsonb),

    ('cloudbaud', 'nav_item', 'l3_mkt_brand',             'Brand & Messaging',  'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_mkt_brand","slug":"brand","label":"Brand & Messaging","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_marketing","landing_page":"/sales-marketing/marketing/brand"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_mkt_brand_positioning', 'Positioning',        'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_mkt_brand_positioning","slug":"positioning","label":"Positioning","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_mkt_brand","landing_page":"/sales-marketing/marketing/brand/positioning"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_mkt_brand_assets',      'Collateral & Decks', 'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_mkt_brand_assets","slug":"assets","label":"Collateral & Decks","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_mkt_brand","landing_page":"/sales-marketing/marketing/brand/assets"}'::jsonb),

    ('cloudbaud', 'nav_item', 'l3_mkt_growth',             'Growth & Funnel',   'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_mkt_growth","slug":"growth","label":"Growth & Funnel","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_marketing","landing_page":"/sales-marketing/marketing/growth"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_mkt_growth_funnel',      'Funnel Analytics',  'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_mkt_growth_funnel","slug":"funnel","label":"Funnel Analytics","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_mkt_growth","landing_page":"/sales-marketing/marketing/growth/funnel"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_mkt_growth_experiments', 'Experiments',       'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_mkt_growth_experiments","slug":"experiments","label":"Experiments","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_mkt_growth","landing_page":"/sales-marketing/marketing/growth/experiments"}'::jsonb),

    -- CRM (app_crm) L3 + L4 (plus existing l3_sales_agents at rank 40)
    ('cloudbaud', 'nav_item', 'l3_crm_contacts',           'Contacts',                 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_crm_contacts","slug":"contacts","label":"Contacts","level":3,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_crm","landing_page":"/sales-marketing/crm/contacts"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_crm_contacts_all',       'All Contacts',             'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_crm_contacts_all","slug":"all","label":"All Contacts","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_crm_contacts","landing_page":"/sales-marketing/crm/contacts"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_crm_contacts_leads',     'Leads',                    'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_crm_contacts_leads","slug":"leads","label":"Leads","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_crm_contacts","landing_page":"/sales-marketing/crm/contacts/leads"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_crm_contacts_customers', 'Customers',                'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_crm_contacts_customers","slug":"customers","label":"Customers","level":4,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_crm_contacts","landing_page":"/sales-marketing/crm/contacts/customers"}'::jsonb),

    ('cloudbaud', 'nav_item', 'l3_crm_accounts',            'Accounts',                'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_crm_accounts","slug":"accounts","label":"Accounts","level":3,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_crm","landing_page":"/sales-marketing/crm/accounts"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_crm_accounts_all',        'All Accounts',            'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_crm_accounts_all","slug":"all","label":"All Accounts","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_crm_accounts","landing_page":"/sales-marketing/crm/accounts"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_crm_accounts_enterprise', 'Key Accounts',            'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_crm_accounts_enterprise","slug":"key-accounts","label":"Key Accounts","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_crm_accounts","landing_page":"/sales-marketing/crm/accounts/key-accounts"}'::jsonb),

    ('cloudbaud', 'nav_item', 'l3_crm_interactions',   'Interactions & Outreach', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_crm_interactions","slug":"interactions","label":"Interactions & Outreach","level":3,"rank":30,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_crm","landing_page":"/sales-marketing/crm/interactions"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_crm_int_recent',     'Recent Activity',         'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_crm_int_recent","slug":"recent","label":"Recent Activity","level":4,"rank":10,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_crm_interactions","landing_page":"/sales-marketing/crm/interactions/recent"}'::jsonb),
    ('cloudbaud', 'nav_item', 'l4_crm_int_followups',  'Follow-Ups',              'ACTIVE', true, '{"kind":"filter_nav_item","nav_key":"l4_crm_int_followups","slug":"follow-ups","label":"Follow-Ups","level":4,"rank":20,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"l3_crm_interactions","landing_page":"/sales-marketing/crm/interactions/follow-ups"}'::jsonb),

    ('cloudbaud', 'nav_item', 'l3_sales_agents', 'Agents', 'ACTIVE', true, '{"kind":"left_nav_item","nav_key":"l3_sales_agents","slug":"agents","label":"Agents","level":3,"rank":40,"roles":["app_admin","sys_admin","client_admin"],"parent_id":"app_crm","landing_page":"/agents/domain/sales-marketing"}'::jsonb)
  on conflict (app_slug, entity_type, slug) do update
    set name = excluded.name,
        status = 'ACTIVE',
        is_active = true,
        data = excluded.data;

  -- 2. Sync UUID parent_id column across the hub_sales subtree
  update saas.entities c
  set parent_id = p.id
  from saas.entities p
  where c.app_slug = 'cloudbaud'
    and c.entity_type = 'nav_item'
    and p.app_slug = 'cloudbaud'
    and p.entity_type = 'nav_item'
    and p.slug = c.data->>'parent_id'
    and c.slug in (
      'app_sales', 'app_marketing', 'app_crm',
      'l3_sales_pipeline', 'l4_sales_pipe_all', 'l4_sales_pipe_prospect', 'l4_sales_pipe_qualify', 'l4_sales_pipe_develop', 'l4_sales_pipe_solution', 'l4_sales_pipe_proof', 'l4_sales_pipe_close',
      'l3_sales_proposals', 'l4_sales_prop_all', 'l4_sales_prop_drafts', 'l4_sales_prop_demos',
      'l3_sales_forecast', 'l4_sales_fc_quarter', 'l4_sales_fc_annual',
      'l3_sales_campaigns', 'l4_sales_camp_active', 'l4_sales_camp_drafts', 'l4_sales_camp_analytics',
      'l3_mkt_content', 'l4_mkt_content_all', 'l4_mkt_content_seo', 'l4_mkt_content_launches',
      'l3_mkt_brand', 'l4_mkt_brand_positioning', 'l4_mkt_brand_assets',
      'l3_mkt_growth', 'l4_mkt_growth_funnel', 'l4_mkt_growth_experiments',
      'l3_crm_contacts', 'l4_crm_contacts_all', 'l4_crm_contacts_leads', 'l4_crm_contacts_customers',
      'l3_crm_accounts', 'l4_crm_accounts_all', 'l4_crm_accounts_enterprise',
      'l3_crm_interactions', 'l4_crm_int_recent', 'l4_crm_int_followups',
      'l3_sales_agents'
    )
    and c.parent_id is distinct from p.id;

  -- 3. Soft-deactivate stale nav_contains edges for reparented nodes
  update saas.relationships rel
  set is_active = false
  from saas.entities f, saas.entities t
  where rel.app_slug = 'cloudbaud'
    and rel.relationship_type = 'nav_contains'
    and rel.from_entity_id = f.id
    and rel.to_entity_id = t.id
    and f.app_slug = 'cloudbaud' and f.slug = 'app_crm'
    and t.app_slug = 'cloudbaud' and t.slug in ('l3_sales_pipeline', 'l3_sales_campaigns')
    and rel.is_active = true;

  -- 4. Upsert active nav_contains edges for the hub_sales subtree
  insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, is_active, metadata)
  select
    'cloudbaud',
    p.id,
    c.id,
    'nav_contains',
    true,
    jsonb_build_object(
      'kind', 'nav_contains',
      'parent_nav_key', p.slug,
      'child_nav_key', c.slug,
      'level', (c.data->'level')::int
    )
  from saas.entities c
  join saas.entities p on p.id = c.parent_id
  where c.app_slug = 'cloudbaud'
    and c.entity_type = 'nav_item'
    and c.slug in (
      'app_sales', 'app_marketing', 'app_crm',
      'l3_sales_pipeline', 'l4_sales_pipe_all', 'l4_sales_pipe_prospect', 'l4_sales_pipe_qualify', 'l4_sales_pipe_develop', 'l4_sales_pipe_solution', 'l4_sales_pipe_proof', 'l4_sales_pipe_close',
      'l3_sales_proposals', 'l4_sales_prop_all', 'l4_sales_prop_drafts', 'l4_sales_prop_demos',
      'l3_sales_forecast', 'l4_sales_fc_quarter', 'l4_sales_fc_annual',
      'l3_sales_campaigns', 'l4_sales_camp_active', 'l4_sales_camp_drafts', 'l4_sales_camp_analytics',
      'l3_mkt_content', 'l4_mkt_content_all', 'l4_mkt_content_seo', 'l4_mkt_content_launches',
      'l3_mkt_brand', 'l4_mkt_brand_positioning', 'l4_mkt_brand_assets',
      'l3_mkt_growth', 'l4_mkt_growth_funnel', 'l4_mkt_growth_experiments',
      'l3_crm_contacts', 'l4_crm_contacts_all', 'l4_crm_contacts_leads', 'l4_crm_contacts_customers',
      'l3_crm_accounts', 'l4_crm_accounts_all', 'l4_crm_accounts_enterprise',
      'l3_crm_interactions', 'l4_crm_int_recent', 'l4_crm_int_followups',
      'l3_sales_agents'
    )
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
    set is_active = true,
        metadata = excluded.metadata;

  -- 5. Idempotent append-only audit event
  insert into saas.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
  select
    'cloudbaud',
    'nav_item',
    'hub_sales',
    'nav.sales_marketing_option_a.applied',
    'admin@cloudbaud.com',
    jsonb_build_object(
      'operation_key', v_op_key,
      'l1_parent', 'hub_sales',
      'l2_tabs', jsonb_build_array('Sales', 'Marketing', 'CRM')
    )
  where not exists (
    select 1 from saas.events e
    where e.app_slug = 'cloudbaud' and e.payload->>'operation_key' = v_op_key
  );
end $$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
