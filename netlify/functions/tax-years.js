// Server-side /api/tax-years endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Policies: only_four_primitives, security.api_routes_hub_auth_required,
// security.sysadmin_no_business_data, idempotency_must_be_synolic_level, events.immutable_append_only.

import crypto from 'crypto';

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
const APP_DOMAIN = String(process.env.APP_DOMAIN || process.env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase();
const ENTITY_TYPE = 'tax_year';
export const DEFAULT_TAX_YEARS = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || headers.get(name.toLowerCase()) || '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return Array.isArray(v) ? v[0] || '' : String(v || '');
  }
  return '';
}

function resolveEnv(env = process.env) {
  return {
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '')
      .trim()
      .replace(/\/$/, ''),
    hubKey: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '').trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
      .trim()
      .replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
  };
}

function spokeHeaders(spokeKey, write = false, prefer = 'return=representation') {
  return {
    apikey: spokeKey,
    Authorization: `Bearer ${spokeKey}`,
    'Accept-Profile': 'saas',
    ...(write
      ? {
          'Content-Profile': 'saas',
          'Content-Type': 'application/json',
          Prefer: prefer,
        }
      : {}),
  };
}

function sha256Hex(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

async function verifyHubCaller(headers, cfg) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }

  const userRes = await fetch(`${cfg.hubUrl}/auth/v1/user`, {
    headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: `Invalid or expired Hub session (HTTP ${userRes.status}).` };
  }
  const user = await userRes.json();
  const email = String(user?.email || '').trim().toLowerCase();
  if (!email) {
    return { ok: false, status: 401, error: 'Hub session user has no email.' };
  }

  let roles = [];
  try {
    const rpcRes = await fetch(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
      method: 'POST',
      headers: {
        apikey: cfg.hubKey,
        Authorization: `Bearer ${token}`,
        'Content-Profile': 'udm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_app_slug: APP_SLUG }),
    });
    if (rpcRes.ok) {
      const parsed = await rpcRes.json();
      if (Array.isArray(parsed)) {
        roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
      }
    }
  } catch {
    // Fall back below only if RPC returned nothing.
  }

  if (roles.length === 0) {
    if (email === `admin@${APP_DOMAIN}`) roles = ['app_admin'];
    else if (email === 'admin@synolic.tech') roles = ['sys_admin'];
  }

  return { ok: true, email, userId: user.id || null, roles };
}

function parseTaxYearFromRow(row) {
  const fromData = Number(row?.data?.year);
  if (Number.isInteger(fromData) && fromData >= 1990 && fromData <= 2100) return fromData;
  const slugMatch = String(row?.slug || '').match(/(\d{4})/);
  if (slugMatch) {
    const parsed = Number(slugMatch[1]);
    if (Number.isInteger(parsed) && parsed >= 1990 && parsed <= 2100) return parsed;
  }
  const fromName = Number(row?.name);
  if (Number.isInteger(fromName) && fromName >= 1990 && fromName <= 2100) return fromName;
  return null;
}

export function computeMergedYears(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const archivedYears = new Set();
  const activeYears = new Set();
  const recordByYear = new Map();

  for (const row of list) {
    const yr = parseTaxYearFromRow(row);
    if (!yr) continue;
    if (row.is_active === false || String(row.status || '').toUpperCase() === 'ARCHIVED') {
      archivedYears.add(yr);
    } else {
      activeYears.add(yr);
      recordByYear.set(yr, row);
    }
  }

  const yearSet = new Set();
  for (const defYr of DEFAULT_TAX_YEARS) {
    if (!archivedYears.has(defYr)) {
      yearSet.add(defYr);
    }
  }
  for (const actYr of activeYears) {
    yearSet.add(actYr);
  }

  const years = Array.from(yearSet).sort((a, b) => b - a);
  const records = years.map((yr) => {
    const existing = recordByYear.get(yr);
    if (existing) {
      return {
        id: existing.id || null,
        year: yr,
        slug: existing.slug,
        name: existing.name || String(yr),
        status: existing.status || 'ACTIVE',
        data: existing.data || { kind: ENTITY_TYPE, year: yr },
        updated_at: existing.updated_at || null,
        source: 'saas.entities',
      };
    }
    return {
      id: null,
      year: yr,
      slug: `tax-year-${yr}`,
      name: String(yr),
      status: 'ACTIVE',
      data: { kind: ENTITY_TYPE, year: yr, label: String(yr), filing_status: 'baseline' },
      updated_at: null,
      source: 'default',
    };
  });

  return { years, records };
}

async function fetchTaxYearRows(cfg) {
  const res = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${APP_SLUG}&entity_type=eq.${ENTITY_TYPE}&select=id,slug,name,status,is_active,data,updated_at`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(txt.slice(0, 200) || `HTTP ${res.status}`);
  }
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) ? rows : [];
}

async function appendSpokeTaxYearEvent(cfg, eventType, actor, entityId, entitySlug, payload) {
  await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_id: entityId || null,
      entity_type: ENTITY_TYPE,
      entity_slug: entitySlug || null,
      event_type: eventType,
      actor,
      payload: {
        kind: 'tax_year_audit',
        app_domain: APP_DOMAIN,
        ...payload,
        timestamp: new Date().toISOString(),
      },
    }),
  }).catch(() => {});
}

async function mirrorTaxYearNavItem(cfg, year, nowIso) {
  const taxRoles = ['app_admin', 'sys_admin', 'client_admin', 'accountant', 'cpa_external', 'spouse_cofiler'];
  try {
    // 1. Locate existing Finance -> By Year (1040) L3 nav_item first
    const lookupRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&or=(slug.eq.l3_fin_tax_by_year,data->>nav_key.eq.l3_fin_tax_by_year,slug.eq.l3_fin_tax_workbench,data->>nav_key.eq.l3_fin_tax_workbench,slug.eq.l3_fin_tax_filings,data->>nav_key.eq.l3_fin_tax_filings)&select=id,slug,data&limit=5`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    const l3Rows = lookupRes.ok ? await lookupRes.json().catch(() => []) : [];
    const l3List = Array.isArray(l3Rows) ? l3Rows : [];
    let l3Taxes =
      l3List.find((r) => r.slug === 'l3_fin_tax_by_year' || r.data?.nav_key === 'l3_fin_tax_by_year') ||
      l3List[0] ||
      null;

    if (!l3Taxes) {
      const parentLookupRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&or=(slug.eq.app_taxes,data->>nav_key.eq.app_taxes,slug.eq.app_accounting,data->>nav_key.eq.app_accounting,slug.eq.app_billing)&select=id,slug,data&limit=5`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const parentRows = parentLookupRes.ok ? await parentLookupRes.json().catch(() => []) : [];
      const parentList = Array.isArray(parentRows) ? parentRows : [];
      const l2Parent =
        parentList.find((r) => r.slug === 'app_taxes' || r.data?.nav_key === 'app_taxes') ||
        parentList[0] ||
        null;

      if (l2Parent) {
        const l2Key = String(l2Parent.data?.nav_key || l2Parent.slug);
        const l3Res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
          method: 'POST',
          headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
          body: JSON.stringify({
            app_slug: APP_SLUG,
            entity_type: 'nav_item',
            slug: 'l3_fin_tax_by_year',
            name: 'By Year',
            parent_id: l2Parent.id,
            status: 'ACTIVE',
            is_active: true,
            data: {
              kind: 'left_nav_item',
              nav_key: 'l3_fin_tax_by_year',
              slug: 'by-year',
              label: 'By Year',
              level: 3,
              rank: 30,
              roles: taxRoles,
              parent_id: l2Key,
              landing_page: '/finance/taxes/by-year',
            },
            updated_at: nowIso,
          }),
        });
        if (l3Res.ok) {
          const created = await l3Res.json().catch(() => []);
          l3Taxes = Array.isArray(created) ? created[0] || null : null;
          if (l3Taxes?.id && l2Parent.id) {
            await fetch(
              `${cfg.spokeUrl}/rest/v1/relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type`,
              {
                method: 'POST',
                headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=minimal'),
                body: JSON.stringify({
                  app_slug: APP_SLUG,
                  from_entity_id: l2Parent.id,
                  to_entity_id: l3Taxes.id,
                  relationship_type: 'nav_contains',
                  is_active: true,
                  metadata: {
                    kind: 'nav_contains',
                    parent_nav_key: l2Key,
                    child_nav_key: 'l3_fin_tax_by_year',
                    level: 3,
                    app_domain: APP_DOMAIN,
                  },
                }),
              }
            ).catch(() => {});
          }
        }
      }
    }

    if (!l3Taxes?.id) return null;

    const l3NavKey = String(l3Taxes.data?.nav_key || l3Taxes.slug);
    const l4Slug = `l4_tax_year_${year}`;
    const l4Res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
      body: JSON.stringify({
        app_slug: APP_SLUG,
        entity_type: 'nav_item',
        slug: l4Slug,
        name: String(year),
        parent_id: l3Taxes.id,
        status: 'ACTIVE',
        is_active: true,
        data: {
          kind: 'filter_nav_item',
          nav_key: l4Slug,
          slug: String(year),
          label: String(year),
          level: 4,
          rank: 3000 - Number(year),
          roles: taxRoles,
          parent_id: l3NavKey,
          landing_page: `/finance/taxes/by-year?years=${year}`,
        },
        updated_at: nowIso,
      }),
    });
    if (!l4Res.ok) return null;
    const l4Rows = await l4Res.json().catch(() => []);
    const l4Entity = Array.isArray(l4Rows) ? l4Rows[0] || null : null;

    if (l4Entity?.id && UUID_RE.test(String(l3Taxes.id)) && UUID_RE.test(String(l4Entity.id))) {
      await fetch(
        `${cfg.spokeUrl}/rest/v1/relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type`,
        {
          method: 'POST',
          headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=minimal'),
          body: JSON.stringify({
            app_slug: APP_SLUG,
            from_entity_id: l3Taxes.id,
            to_entity_id: l4Entity.id,
            relationship_type: 'nav_contains',
            is_active: true,
            metadata: {
              kind: 'nav_contains',
              parent_nav_key: l3NavKey,
              child_nav_key: l4Slug,
              level: 4,
              app_domain: APP_DOMAIN,
            },
          }),
        }
      ).catch(() => {});
    }

    return l4Entity;
  } catch {
    return null;
  }
}

async function archiveTaxYearNavItem(cfg, year, nowIso) {
  try {
    const l4Slug = `l4_tax_year_${year}`;
    const res = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.${encodeURIComponent(l4Slug)}`,
      {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({ is_active: false, status: 'ARCHIVED', updated_at: nowIso }),
      }
    );
    const rows = res.ok ? await res.json().catch(() => []) : [];
    const archived = Array.isArray(rows) ? rows[0] || null : null;
    if (archived?.id) {
      await fetch(
        `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${APP_SLUG}&to_entity_id=eq.${encodeURIComponent(
          archived.id
        )}&relationship_type=eq.nav_contains&is_active=eq.true`,
        {
          method: 'PATCH',
          headers: spokeHeaders(cfg.spokeKey, true),
          body: JSON.stringify({ is_active: false }),
        }
      ).catch(() => {});
    }
  } catch {
    // Non-fatal
  }
}

export async function handleTaxYearsRequest({ method, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  if (!cfg.hubUrl || !cfg.hubKey || !cfg.spokeUrl || !cfg.spokeKey) {
    return {
      status: 500,
      body: { ok: false, error: 'CloudBaud Hub or Spoke credentials are not configured on the server.' },
    };
  }

  const caller = await verifyHubCaller(headers, cfg);
  if (!caller.ok) {
    return { status: caller.status, body: { ok: false, error: caller.error } };
  }

  const upperMethod = String(method || 'GET').toUpperCase();

  const TAX_READ_ROLES = new Set(['app_admin', 'app_owner', 'accountant', 'cpa_external', 'spouse_cofiler', 'cfo']);
  const TAX_WRITE_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'finance_admin', 'spouse_cofiler']);
  const hasTaxRead = caller.roles.some((r) => TAX_READ_ROLES.has(r));
  const hasTaxWrite = caller.roles.some((r) => TAX_WRITE_ROLES.has(r));

  if (upperMethod === 'GET') {
    if (!hasTaxRead) {
      return { status: 403, body: { ok: false, error: 'Access denied.' } };
    }
    try {
      const rows = await fetchTaxYearRows(cfg);
      const { years, records } = computeMergedYears(rows);
      return {
        status: 200,
        body: {
          ok: true,
          source: 'saas.entities',
          app_slug: APP_SLUG,
          count: years.length,
          years,
          records,
        },
      };
    } catch (err) {
      return {
        status: 502,
        body: { ok: false, error: `Spoke tax_year read failed: ${err?.message || 'Unknown error'}` },
      };
    }
  }

  // Write operations (POST / PATCH): sys_admin break-glass is blocked from Spoke business mutations.
  if (caller.roles.includes('sys_admin') && !caller.roles.includes('app_admin')) {
    return {
      status: 403,
      body: {
        ok: false,
        code: 'break_glass_boundary',
        error: 'sys_admin break-glass identity cannot modify Spoke business data. Sign in as admin@cloudbaud.com.',
      },
    };
  }
  if (!hasTaxWrite) {
    return { status: 403, body: { ok: false, error: 'Access denied.' } };
  }

  const rawYear = Number(body?.year);
  if (!Number.isInteger(rawYear) || rawYear < 1990 || rawYear > 2100) {
    return {
      status: 400,
      body: { ok: false, error: 'A valid 4-digit tax year between 1990 and 2100 is required.' },
    };
  }

  const slug = `tax-year-${rawYear}`;
  const nowIso = new Date().toISOString();

  if (upperMethod === 'POST') {
    const operationKey = sha256Hex(`${APP_SLUG}|tax_year.upsert|${slug}`);
    const runId = `tax_year_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const attemptKey = sha256Hex(`${runId}|${operationKey}|1`);
    const eventKey = sha256Hex(`${runId}|${operationKey}|tax_year.created|1`);

    const entityData = {
      kind: ENTITY_TYPE,
      year: rawYear,
      label: String(rawYear),
      filing_status: String(body?.filing_status || 'in_progress'),
      assumptions: body?.assumptions && typeof body.assumptions === 'object' ? body.assumptions : null,
      notes: String(body?.notes || ''),
      operation_key: operationKey,
      app_domain: APP_DOMAIN,
    };

    const createRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
      body: JSON.stringify({
        app_slug: APP_SLUG,
        entity_type: ENTITY_TYPE,
        slug,
        name: String(rawYear),
        status: 'ACTIVE',
        is_active: true,
        data: entityData,
        updated_at: nowIso,
      }),
    });

    if (!createRes.ok) {
      const txt = await createRes.text().catch(() => '');
      return {
        status: createRes.status,
        body: { ok: false, error: `Tax year save failed: ${txt.slice(0, 200)}` },
      };
    }

    const savedRows = await createRes.json().catch(() => []);
    const savedRow = Array.isArray(savedRows) ? savedRows[0] || null : savedRows;

    await appendSpokeTaxYearEvent(cfg, 'tax_year.created', caller.email, savedRow?.id, slug, {
      operation_key: operationKey,
      attempt_key: attemptKey,
      event_key: eventKey,
      year: rawYear,
    });

    if (body?.syncNav !== false) {
      await mirrorTaxYearNavItem(cfg, rawYear, nowIso);
    }

    try {
      const allRows = await fetchTaxYearRows(cfg);
      const { years, records } = computeMergedYears(allRows);
      return {
        status: 200,
        body: {
          ok: true,
          source: 'saas.entities',
          year: rawYear,
          item: savedRow,
          years,
          records,
        },
      };
    } catch {
      return {
        status: 200,
        body: {
          ok: true,
          source: 'saas.entities',
          year: rawYear,
          item: savedRow,
          years: Array.from(new Set([rawYear, ...DEFAULT_TAX_YEARS])).sort((a, b) => b - a),
          records: [],
        },
      };
    }
  }

  if (upperMethod === 'PATCH') {
    const operationKey = sha256Hex(`${APP_SLUG}|tax_year.archive|${slug}`);
    const runId = `tax_year_archive_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const attemptKey = sha256Hex(`${runId}|${operationKey}|1`);
    const eventKey = sha256Hex(`${runId}|${operationKey}|tax_year.archived|1`);

    const archiveRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
      body: JSON.stringify({
        app_slug: APP_SLUG,
        entity_type: ENTITY_TYPE,
        slug,
        name: String(rawYear),
        status: 'ARCHIVED',
        is_active: false,
        data: {
          kind: ENTITY_TYPE,
          year: rawYear,
          label: String(rawYear),
          archived: true,
          operation_key: operationKey,
          app_domain: APP_DOMAIN,
        },
        updated_at: nowIso,
      }),
    });

    if (!archiveRes.ok) {
      const txt = await archiveRes.text().catch(() => '');
      return {
        status: archiveRes.status,
        body: { ok: false, error: `Tax year archive failed: ${txt.slice(0, 200)}` },
      };
    }

    const archivedRows = await archiveRes.json().catch(() => []);
    const archivedRow = Array.isArray(archivedRows) ? archivedRows[0] || null : archivedRows;

    await appendSpokeTaxYearEvent(cfg, 'tax_year.archived', caller.email, archivedRow?.id, slug, {
      operation_key: operationKey,
      attempt_key: attemptKey,
      event_key: eventKey,
      year: rawYear,
      archived: true,
    });

    await archiveTaxYearNavItem(cfg, rawYear, nowIso);

    try {
      const allRows = await fetchTaxYearRows(cfg);
      const { years, records } = computeMergedYears(allRows);
      return {
        status: 200,
        body: {
          ok: true,
          source: 'saas.entities',
          archivedYear: rawYear,
          item: archivedRow,
          years,
          records,
        },
      };
    } catch {
      return {
        status: 200,
        body: {
          ok: true,
          source: 'saas.entities',
          archivedYear: rawYear,
          item: archivedRow,
          years: DEFAULT_TAX_YEARS.filter((y) => y !== rawYear),
          records: [],
        },
      };
    }
  }

  return { status: 405, body: { ok: false, error: `Method ${upperMethod} not allowed.` } };
}

export default async (req) => {
  let body = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      body = await req.json();
    } catch {
      body = null;
    }
  }
  const result = await handleTaxYearsRequest({
    method: req.method,
    url: req.url,
    headers: req.headers,
    body,
    env: process.env,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
