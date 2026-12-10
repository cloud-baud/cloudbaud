#!/usr/bin/env node
// Applies 018 (Option A: Sales, Marketing, CRM at L2 under hub_sales) to live CBDC-SPOKE via PostgREST.
// Pass --verify to run read-only verification only. Never prints secret values.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const ROLES = ['app_admin', 'sys_admin', 'client_admin'];

function loadEnv() {
  const out = {};
  for (const line of fs.readFileSync(path.resolve(process.cwd(), '.env'), 'utf8').split(/\r?\n/)) {
    if (!/^[A-Z0-9_]+=/.test(line)) continue;
    const i = line.indexOf('=');
    out[line.slice(0, i)] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = loadEnv();
const SPOKE_URL = (env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';
if (!SPOKE_URL || !SPOKE_KEY) {
  console.error('Missing SPOKE env vars');
  process.exit(2);
}

async function rest(relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
    'Accept-Profile': 'saas',
  };
  if (body !== undefined || method === 'PATCH' || method === 'POST') {
    headers['Content-Profile'] = 'saas';
    headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
  }
  const res = await fetch(`${SPOKE_URL}/rest/v1/${relPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const node = (slug, label, routeSlug, level, rank, parent_id, landing_page) => ({
  slug,
  name: label,
  data: {
    kind: level === 2 ? 'app_nav_item' : level === 3 ? 'left_nav_item' : 'filter_nav_item',
    nav_key: slug,
    slug: routeSlug,
    label,
    level,
    rank,
    roles: ROLES,
    parent_id,
    landing_page,
  },
});

const OPTION_A_NODES = [
  // L2 under hub_sales
  node('app_sales',     'Sales',     'sales',     2, 10, 'hub_sales', '/sales-marketing/sales/pipeline'),
  node('app_marketing', 'Marketing', 'marketing', 2, 20, 'hub_sales', '/sales-marketing/marketing/campaigns'),
  node('app_crm',       'CRM',       'crm',       2, 30, 'hub_sales', '/sales-marketing/crm/contacts'),

  // Sales (app_sales) L3 + L4
  node('l3_sales_pipeline',      'Pipeline & Deals',  'pipeline',   3, 10, 'app_sales',         '/sales-marketing/sales/pipeline'),
  node('l4_sales_pipe_all',      'All Deals',         'all',        4, 10, 'l3_sales_pipeline', '/sales-marketing/sales/pipeline'),
  node('l4_sales_pipe_prospect', 'Prospect',          'prospect',   4, 20, 'l3_sales_pipeline', '/sales-marketing/sales/pipeline/prospect'),
  node('l4_sales_pipe_qualify',  'Qualify',           'qualify',    4, 30, 'l3_sales_pipeline', '/sales-marketing/sales/pipeline/qualify'),
  node('l4_sales_pipe_develop',  'Develop',           'develop',    4, 40, 'l3_sales_pipeline', '/sales-marketing/sales/pipeline/develop'),
  node('l4_sales_pipe_solution', 'Solution',          'solution',   4, 50, 'l3_sales_pipeline', '/sales-marketing/sales/pipeline/solution'),
  node('l4_sales_pipe_proof',    'Proof',             'proof',      4, 60, 'l3_sales_pipeline', '/sales-marketing/sales/pipeline/proof'),
  node('l4_sales_pipe_close',    'Close',             'close',      4, 70, 'l3_sales_pipeline', '/sales-marketing/sales/pipeline/close'),

  node('l3_sales_proposals',     'Proposals & Demos', 'proposals',  3, 20, 'app_sales',          '/sales-marketing/sales/proposals'),
  node('l4_sales_prop_all',      'All Proposals',     'all',        4, 10, 'l3_sales_proposals', '/sales-marketing/sales/proposals'),
  node('l4_sales_prop_drafts',   'Drafts',            'drafts',     4, 20, 'l3_sales_proposals', '/sales-marketing/sales/proposals/drafts'),
  node('l4_sales_prop_demos',    'Demos',             'demos',      4, 30, 'l3_sales_proposals', '/sales-marketing/sales/proposals/demos'),

  node('l3_sales_forecast',      'Forecast & Quotas', 'forecast',   3, 30, 'app_sales',         '/sales-marketing/sales/forecast'),
  node('l4_sales_fc_quarter',    'Current Quarter',   'quarter',    4, 10, 'l3_sales_forecast', '/sales-marketing/sales/forecast/quarter'),
  node('l4_sales_fc_annual',     'Annual Plan',       'annual',     4, 20, 'l3_sales_forecast', '/sales-marketing/sales/forecast/annual'),

  // Marketing (app_marketing) L3 + L4
  node('l3_sales_campaigns',      'Campaigns',         'campaigns',   3, 10, 'app_marketing',      '/sales-marketing/marketing/campaigns'),
  node('l4_sales_camp_active',    'Active Campaigns',  'active',      4, 10, 'l3_sales_campaigns', '/sales-marketing/marketing/campaigns/active'),
  node('l4_sales_camp_drafts',    'Drafts',            'drafts',      4, 20, 'l3_sales_campaigns', '/sales-marketing/marketing/campaigns/drafts'),
  node('l4_sales_camp_analytics', 'Attribution & ROI', 'analytics',   4, 30, 'l3_sales_campaigns', '/sales-marketing/marketing/campaigns/analytics'),

  node('l3_mkt_content',          'Content & SEO',     'content-seo', 3, 20, 'app_marketing',  '/sales-marketing/marketing/content-seo'),
  node('l4_mkt_content_all',      'All Content',       'all',         4, 10, 'l3_mkt_content', '/sales-marketing/marketing/content-seo'),
  node('l4_mkt_content_seo',      'SEO Keywords',      'seo',         4, 20, 'l3_mkt_content', '/sales-marketing/marketing/content-seo/seo'),
  node('l4_mkt_content_launches', 'Product Launches',  'launches',    4, 30, 'l3_mkt_content', '/sales-marketing/marketing/content-seo/launches'),

  node('l3_mkt_brand',             'Brand & Messaging',  'brand',       3, 30, 'app_marketing', '/sales-marketing/marketing/brand'),
  node('l4_mkt_brand_positioning', 'Positioning',        'positioning', 4, 10, 'l3_mkt_brand',  '/sales-marketing/marketing/brand/positioning'),
  node('l4_mkt_brand_assets',      'Collateral & Decks', 'assets',      4, 20, 'l3_mkt_brand',  '/sales-marketing/marketing/brand/assets'),

  node('l3_mkt_growth',             'Growth & Funnel',  'growth',      3, 40, 'app_marketing', '/sales-marketing/marketing/growth'),
  node('l4_mkt_growth_funnel',      'Funnel Analytics', 'funnel',      4, 10, 'l3_mkt_growth', '/sales-marketing/marketing/growth/funnel'),
  node('l4_mkt_growth_experiments', 'Experiments',      'experiments', 4, 20, 'l3_mkt_growth', '/sales-marketing/marketing/growth/experiments'),

  // CRM (app_crm) L3 + L4
  node('l3_crm_contacts',           'Contacts',     'contacts',  3, 10, 'app_crm',         '/sales-marketing/crm/contacts'),
  node('l4_crm_contacts_all',       'All Contacts', 'all',       4, 10, 'l3_crm_contacts', '/sales-marketing/crm/contacts'),
  node('l4_crm_contacts_leads',     'Leads',        'leads',     4, 20, 'l3_crm_contacts', '/sales-marketing/crm/contacts/leads'),
  node('l4_crm_contacts_customers', 'Customers',    'customers', 4, 30, 'l3_crm_contacts', '/sales-marketing/crm/contacts/customers'),

  node('l3_crm_accounts',            'Accounts',     'accounts',     3, 20, 'app_crm',         '/sales-marketing/crm/accounts'),
  node('l4_crm_accounts_all',        'All Accounts', 'all',          4, 10, 'l3_crm_accounts', '/sales-marketing/crm/accounts'),
  node('l4_crm_accounts_enterprise', 'Key Accounts', 'key-accounts', 4, 20, 'l3_crm_accounts', '/sales-marketing/crm/accounts/key-accounts'),

  node('l3_crm_interactions',  'Interactions & Outreach', 'interactions', 3, 30, 'app_crm',             '/sales-marketing/crm/interactions'),
  node('l4_crm_int_recent',    'Recent Activity',         'recent',       4, 10, 'l3_crm_interactions', '/sales-marketing/crm/interactions/recent'),
  node('l4_crm_int_followups', 'Follow-Ups',              'follow-ups',   4, 20, 'l3_crm_interactions', '/sales-marketing/crm/interactions/follow-ups'),

  node('l3_sales_agents', 'Agents', 'agents', 3, 40, 'app_crm', '/agents/domain/sales-marketing'),
];

if (!VERIFY_ONLY) {
  // 1. Upsert entities
  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: OPTION_A_NODES.map((n) => ({
      app_slug: APP_SLUG,
      entity_type: 'nav_item',
      slug: n.slug,
      name: n.name,
      status: 'ACTIVE',
      is_active: true,
      data: n.data,
    })),
  });

  // 2. Fetch all nav_items to resolve UUID parent_id
  const allNav = await rest(`entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&select=id,slug,parent_id,data`);
  const bySlug = new Map(allNav.map((r) => [r.slug, r]));

  for (const n of OPTION_A_NODES) {
    const child = bySlug.get(n.slug);
    const parent = bySlug.get(n.data.parent_id);
    if (child && parent && child.parent_id !== parent.id) {
      await rest(`entities?id=eq.${encodeURIComponent(child.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { parent_id: parent.id },
      });
    }
  }

  // 3. Soft-deactivate stale nav_contains edges for reparented L3 nodes and retired Pipeline L4 nodes
  const appCrm = bySlug.get('app_crm');
  for (const moved of ['l3_sales_pipeline', 'l3_sales_campaigns']) {
    const child = bySlug.get(moved);
    if (appCrm && child) {
      await rest(
        `relationships?app_slug=eq.${APP_SLUG}&from_entity_id=eq.${encodeURIComponent(appCrm.id)}&to_entity_id=eq.${encodeURIComponent(child.id)}&relationship_type=eq.nav_contains`,
        { method: 'PATCH', prefer: 'return=minimal', body: { is_active: false } }
      );
    }
  }
  const l3Pipe = bySlug.get('l3_sales_pipeline');
  for (const retiredSlug of ['l4_sales_pipe_open', 'l4_sales_pipe_won', 'l4_sales_pipe_forecast']) {
    const retired = bySlug.get(retiredSlug);
    if (retired) {
      await rest(`entities?id=eq.${encodeURIComponent(retired.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { is_active: false, status: 'ARCHIVED' },
      });
      if (l3Pipe) {
        await rest(
          `relationships?app_slug=eq.${APP_SLUG}&from_entity_id=eq.${encodeURIComponent(l3Pipe.id)}&to_entity_id=eq.${encodeURIComponent(retired.id)}&relationship_type=eq.nav_contains`,
          { method: 'PATCH', prefer: 'return=minimal', body: { is_active: false } }
        );
      }
    }
  }

  // 4. Upsert active nav_contains relationships
  const relRows = [];
  for (const n of OPTION_A_NODES) {
    const child = bySlug.get(n.slug);
    const parent = bySlug.get(n.data.parent_id);
    if (child && parent) {
      relRows.push({
        app_slug: APP_SLUG,
        from_entity_id: parent.id,
        to_entity_id: child.id,
        relationship_type: 'nav_contains',
        is_active: true,
        metadata: { kind: 'nav_contains', parent_nav_key: parent.slug, child_nav_key: child.slug, level: n.data.level },
      });
    }
  }
  await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: relRows,
  });

  // 5. Idempotent audit event
  const opKey = crypto.createHash('md5').update('cloudbaud|spoke|018_cbdc_spoke_sales_marketing_crm_l2|v1').digest('hex');
  const existingEv = await rest(`events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${opKey}&select=id&limit=1`);
  if (!existingEv?.length) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_type: 'nav_item',
        entity_slug: 'hub_sales',
        event_type: 'nav.sales_marketing_option_a.applied',
        actor: 'admin@cloudbaud.com',
        payload: { operation_key: opKey, l1_parent: 'hub_sales', l2_tabs: ['Sales', 'Marketing', 'CRM'], node_count: OPTION_A_NODES.length },
      },
    });
  }
  console.log(`Applied 018 Option A to CBDC-SPOKE (${OPTION_A_NODES.length} nodes).`);
}

// Verification: query live nav tree and simulate /api/nav for client_admin
const navRows = await rest(`entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=id,slug,name,parent_id,data`);
const sortFn = (a, b) => Number(a.data?.level ?? 1) - Number(b.data?.level ?? 1)
  || Number(a.data?.rank ?? 100) - Number(b.data?.rank ?? 100)
  || String(a.data?.label || a.name).localeCompare(String(b.data?.label || b.name));
const sorted = [...navRows].sort(sortFn);

const byNavKey = new Map(sorted.map((r) => [String(r.data?.nav_key || r.slug), r]));
const childrenOf = (parentKey) => sorted.filter((r) => (r.data?.parent_id || null) === parentKey);

const l2 = childrenOf('hub_sales');
console.log('=== L2 under hub_sales (Sales & Marketing) ===');
for (const tab of l2) {
  const l3 = childrenOf(tab.slug);
  console.log(`L2 [${tab.data?.rank}] ${tab.data?.label} (${tab.slug}) -> roles=${JSON.stringify(tab.data?.roles)}`);
  for (const blade of l3) {
    const l4 = childrenOf(blade.slug).map((f) => f.data?.label);
    console.log(`   L3 [${blade.data?.rank}] ${blade.data?.label} (${blade.slug}) -> L4: ${JSON.stringify(l4)}`);
  }
}

const ownerOrAdmin = sorted.filter((r) => Array.isArray(r.data?.roles) && (r.data.roles.includes('app_admin') || r.data.roles.includes('app_owner')));
const missingClientAdmin = ownerOrAdmin.filter((r) => !r.data.roles.includes('client_admin')).map((r) => r.slug);
console.log('=== PARITY SUMMARY ===', {
  total_active_nav: sorted.length,
  l2_count_under_hub_sales: l2.length,
  hub_sales_present: byNavKey.has('hub_sales'),
  missing_for_client_admin: missingClientAdmin,
});
