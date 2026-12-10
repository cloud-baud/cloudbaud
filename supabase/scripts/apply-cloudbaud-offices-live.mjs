#!/usr/bin/env node
// Applies 022 (CloudBaud US HQ + CloudBaud India Office Kolkata) to live CBDC-SPOKE via PostgREST.
// Pass --verify to run read-only verification only. Never prints secret values.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';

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

const OFFICE_DEFS = [
  {
    entity_type: 'office',
    slug: 'office-cloudbaud-hq-bellevue',
    name: 'CloudBaud US Headquarters (Bellevue)',
    status: 'ACTIVE',
    is_active: true,
    data: {
      kind: 'office',
      organization_slug: 'org-cloudbaud-llc',
      office_code: 'hq-bellevue',
      label: 'CloudBaud US Headquarters',
      street: '14255 Lake Hills Boulevard',
      city: 'Bellevue',
      state: 'WA',
      postal_code: '98007',
      country: 'USA',
      full_address: '14255 Lake Hills Boulevard, Bellevue, WA 98007, USA',
      is_headquarters: true,
    },
  },
  {
    entity_type: 'office',
    slug: 'office-cloudbaud-india-kolkata',
    name: 'CloudBaud India Office (Kolkata)',
    status: 'ACTIVE',
    is_active: true,
    data: {
      kind: 'office',
      organization_slug: 'org-cloudbaud-llc',
      office_code: 'india-kolkata',
      label: 'CloudBaud India Office',
      street: '161-D Kankulia Road',
      city: 'Kolkata',
      state: 'WB',
      postal_code: '700029',
      country: 'INDIA',
      full_address: '161-D Kankulia Road, Kolkata 700029, WB, INDIA',
      is_headquarters: false,
    },
  },
];

const OFFICE_SUMMARIES = OFFICE_DEFS.map((o) => ({
  slug: o.slug,
  office_code: o.data.office_code,
  label: o.data.label,
  country: o.data.country,
  full_address: o.data.full_address,
  is_headquarters: o.data.is_headquarters,
}));

if (!VERIFY_ONLY) {
  const orgRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.organization&slug=eq.org-cloudbaud-llc&select=id,slug,data`
  );
  const orgRow = orgRows?.[0];
  if (!orgRow?.id) {
    throw new Error('Missing org-cloudbaud-llc in live CBDC-SPOKE saas.entities');
  }

  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: OFFICE_DEFS.map((o) => ({
      app_slug: APP_SLUG,
      parent_id: orgRow.id,
      ...o,
    })),
  });

  const mergedOrgData = {
    ...(orgRow.data || {}),
    offices: OFFICE_SUMMARIES,
  };
  await rest(`entities?id=eq.${encodeURIComponent(orgRow.id)}&app_slug=eq.${APP_SLUG}`, {
    method: 'PATCH',
    prefer: 'return=minimal',
    body: {
      data: mergedOrgData,
      updated_at: new Date().toISOString(),
    },
  });

  const seededOffices = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.office&slug=in.(office-cloudbaud-hq-bellevue,office-cloudbaud-india-kolkata)&select=id,slug,data`
  );
  const relPayload = seededOffices.map((o) => ({
    app_slug: APP_SLUG,
    from_entity_id: orgRow.id,
    to_entity_id: o.id,
    relationship_type: 'has_office',
    is_active: true,
    metadata: {
      office_code: o.data?.office_code || null,
      is_headquarters: Boolean(o.data?.is_headquarters),
      country: o.data?.country || null,
    },
  }));

  await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: relPayload,
  });

  const opKey = crypto
    .createHash('md5')
    .update('cloudbaud|spoke|022_cbdc_spoke_cloudbaud_offices|v1')
    .digest('hex');
  const existingEv = await rest(`events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${opKey}&select=id&limit=1`);
  const indiaOffice = seededOffices.find((o) => o.slug === 'office-cloudbaud-india-kolkata');
  if (!existingEv?.length) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: indiaOffice?.id || orgRow.id,
        entity_type: 'office',
        entity_slug: 'office-cloudbaud-india-kolkata',
        event_type: 'office.registered',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: opKey,
          organization_slug: 'org-cloudbaud-llc',
          offices: OFFICE_SUMMARIES.map((s) => s.full_address),
        },
      },
    });
  }
  console.log('Seeded CloudBaud US HQ and CloudBaud India Office into live CBDC-SPOKE.');
}

// Verification
const [orgCheck, officeRows, evRows] = await Promise.all([
  rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.organization&slug=eq.org-cloudbaud-llc&select=id,slug,name,data`
  ),
  rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.office&is_active=eq.true&select=id,slug,name,status,parent_id,data`
  ),
  rest(
    `events?app_slug=eq.${APP_SLUG}&entity_slug=eq.office-cloudbaud-india-kolkata&event_type=eq.office.registered&select=event_type,actor,payload,created_at`
  ),
]);

const orgId = orgCheck?.[0]?.id;
const relRows = orgId
  ? await rest(
      `relationships?app_slug=eq.${APP_SLUG}&is_active=eq.true&from_entity_id=eq.${orgId}&relationship_type=eq.has_office&select=relationship_type,to_entity_id,metadata`
    )
  : [];

console.log('=== LIVE OFFICES ===');
console.table(
  officeRows.map((r) => ({
    slug: r.slug,
    label: r.data?.label || r.name,
    country: r.data?.country,
    hq: Boolean(r.data?.is_headquarters),
    full_address: r.data?.full_address,
  }))
);
console.log('=== LIVE VERIFICATION SUMMARY ===', {
  office_count: officeRows.length,
  org_offices_summary_count: Array.isArray(orgCheck?.[0]?.data?.offices) ? orgCheck[0].data.offices.length : 0,
  has_office_rel_count: relRows.length,
  audit_event_count: evRows.length,
});
