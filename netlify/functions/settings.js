// Sanitized server-side /api/settings endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Policies: settings.shell_housing, settings.blades_order, security.server_side_pat_only,
// security.never_read_env_secrets_in_ide, security.api_routes_hub_auth_required,
// security.sysadmin_no_business_data, infra.credential_status_enum.

import { resolveDefaultBotName } from 'synolic.core/ai';

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
const APP_DOMAIN = String(process.env.APP_DOMAIN || process.env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase();

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || headers.get(name.toLowerCase()) || '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return Array.isArray(v) ? v[0] || '' : String(v || '');
  }
  return '';
}

function extractRef(url) {
  const m = String(url || '').match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return m ? m[1] : '';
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
  } catch {}

  if (roles.length === 0) {
    if (email === `admin@${APP_DOMAIN}`) roles = ['app_admin'];
    else if (email === 'admin@synolic.tech') roles = ['sys_admin'];
  }

  return { ok: true, email, userId: user.id || null, roles, token, userMeta: user.user_metadata || {} };
}

async function queryPrimitiveTable(baseUrl, apiKey, authToken, schema, table, { select, order = 'created_at.desc', limit = 15, extraQuery = '' }) {
  try {
    const qs = `select=${encodeURIComponent(select)}&order=${encodeURIComponent(order)}&limit=${limit}${extraQuery}`;
    const res = await fetch(`${baseUrl}/rest/v1/${table}?${qs}`, {
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${authToken}`,
        'Accept-Profile': schema,
        Prefer: 'count=exact',
      },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, count: 0, rows: [], error: `HTTP ${res.status}: ${txt.slice(0, 120)}` };
    }
    const cr = res.headers.get('content-range') || '';
    const m = cr.match(/\/(\d+|\*)$/);
    const rows = (await res.json()) || [];
    const count = m && m[1] !== '*' ? Number(m[1]) : Array.isArray(rows) ? rows.length : 0;
    return { ok: true, count, rows: Array.isArray(rows) ? rows : [] };
  } catch (err) {
    return { ok: false, count: 0, rows: [], error: err?.message || 'Query error' };
  }
}

const CANONICAL_ENV_KEYS = [
  { key: 'VITE_CLOUDBAUD_SUPABASE_HUB_URL', group: 'Hub Keys', publicSafe: true },
  { key: 'VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY', group: 'Hub Keys', publicSafe: true },
  { key: 'CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY', group: 'Hub Keys', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_HUB_DB_PASSWORD', group: 'Hub Keys', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_SPOKE_URL', group: 'Spoke Proxy', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_SPOKE_PUBLISHABLE_KEY', group: 'Spoke Proxy', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY', group: 'Spoke Proxy', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_SPOKE_DB_PASSWORD', group: 'Spoke Proxy', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_PAT', group: 'Application Identity', publicSafe: false },
  { key: 'RESEND_API_KEY', group: 'Application Identity', publicSafe: false },
  { key: 'HOSTINGER_API_TOKEN', group: 'Application Identity', publicSafe: false },
  { key: 'HOSTINGER_EMAIL_PASSWORD', group: 'Application Identity', publicSafe: false },
  { key: 'GITHUB_TOKEN', group: 'Application Identity', publicSafe: false },
  { key: 'NETLIFY_AUTH_TOKEN', group: 'Application Identity', publicSafe: false },
];

export async function handleSettingsRequest({ method, headers, env = process.env, userCountry = null }) {
  const cfg = resolveEnv(env);
  if (!cfg.hubUrl || !cfg.hubKey) {
    return { status: 500, body: { ok: false, error: 'CloudBaud Hub credentials are not configured on the server.' } };
  }

  if (String(method || 'GET').toUpperCase() !== 'GET') {
    return { status: 405, body: { ok: false, error: 'GET only.' } };
  }

  const caller = await verifyHubCaller(headers, cfg);
  if (!caller.ok) {
    return { status: caller.status, body: { ok: false, error: caller.error } };
  }

  const isSysAdmin = caller.roles.includes('sys_admin') || caller.roles.includes('sysadmin');
  const isAppAdmin = caller.roles.includes('app_admin') || caller.roles.includes('app_owner') || caller.roles.includes('client_admin');
  const isAdmin = isSysAdmin || isAppAdmin;
  const breakGlassBlockedFromSpoke = isSysAdmin && !isAppAdmin;

  const [rolesRes, hubPoliciesRes] = await Promise.all([
    queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'entities', {
      select: 'id,app_slug,slug,name,status,is_active,data',
      order: 'slug.asc',
      limit: 50,
      extraQuery: `&entity_type=eq.role&is_active=eq.true&app_slug=in.(synolic-hub,${APP_SLUG})`,
    }),
    queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'policies', {
      select: 'id,policy_type,scope,rule,updated_at',
      order: 'policy_type.asc',
      limit: 50,
      extraQuery: `&app_slug=eq.${APP_SLUG}&is_active=eq.true`,
    }),
  ]);

  let primitives = null;
  if (isAdmin) {
    const [udmEntities, udmRelationships, udmPolicies, udmEvents] = await Promise.all([
      queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'entities', {
        select: 'id,app_slug,entity_type,slug,name,is_active,created_at',
        limit: 12,
      }),
      queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'relationships', {
        select: 'id,app_slug,from_entity_id,to_entity_id,relationship_type,is_active,created_at',
        limit: 12,
      }),
      queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'policies', {
        select: 'id,app_slug,policy_type,scope,is_active,updated_at',
        order: 'updated_at.desc',
        limit: 12,
      }),
      queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'events', {
        select: 'id,app_slug,entity_type,entity_slug,event_type,actor,created_at',
        limit: 12,
      }),
    ]);

    let spoke = null;
    if (breakGlassBlockedFromSpoke) {
      spoke = { blocked: true, reason: 'break_glass_boundary blocks sys_admin from reading Spoke business data.' };
    } else if (cfg.spokeUrl && cfg.spokeKey) {
      const [saasEntities, saasRelationships, saasPolicies, saasEvents] = await Promise.all([
        queryPrimitiveTable(cfg.spokeUrl, cfg.spokeKey, cfg.spokeKey, 'saas', 'entities', {
          select: 'id,app_slug,entity_type,slug,name,is_active,created_at',
          limit: 12,
        }),
        queryPrimitiveTable(cfg.spokeUrl, cfg.spokeKey, cfg.spokeKey, 'saas', 'relationships', {
          select: 'id,app_slug,from_entity_id,to_entity_id,relationship_type,is_active,created_at',
          limit: 12,
        }),
        queryPrimitiveTable(cfg.spokeUrl, cfg.spokeKey, cfg.spokeKey, 'saas', 'policies', {
          select: 'id,app_slug,policy_type,scope,is_active,updated_at',
          order: 'updated_at.desc',
          limit: 12,
        }),
        queryPrimitiveTable(cfg.spokeUrl, cfg.spokeKey, cfg.spokeKey, 'saas', 'events', {
          select: 'id,app_slug,entity_type,entity_slug,event_type,actor,created_at',
          limit: 12,
        }),
      ]);
      spoke = {
        blocked: false,
        entities: saasEntities,
        relationships: saasRelationships,
        policies: saasPolicies,
        events: saasEvents,
      };
    }

    primitives = {
      hub: {
        entities: udmEntities,
        relationships: udmRelationships,
        policies: udmPolicies,
        events: udmEvents,
      },
      spoke,
    };
  }

  // Sanitized presence check ONLY (NEVER read, return, or log secret values)
  const envStatus = isAdmin
    ? CANONICAL_ENV_KEYS.map((item) => ({
        key: item.key,
        group: item.group,
        publicSafe: item.publicSafe,
        status: env[item.key] && String(env[item.key]).trim() ? 'PASSED' : 'MISSING',
      }))
    : [];

  const hubRef = extractRef(cfg.hubUrl);
  const spokeRef = extractRef(cfg.spokeUrl);

  return {
    status: 200,
    body: {
      ok: true,
      checkedAt: new Date().toISOString(),
      user: {
        email: caller.email,
        userId: caller.userId,
        fullName: caller.userMeta?.full_name || null,
        roles: caller.roles,
        isAdmin,
        isAppAdmin,
        isSysAdmin,
      },
      app: {
        slug: APP_SLUG,
        domain: APP_DOMAIN,
        hubRef,
        spokeRef,
      },
      rolesCatalog: (() => {
        const bySlug = new Map();
        for (const row of rolesRes.rows || []) {
          const slug = String(row?.slug || '').trim().toLowerCase();
          if (!slug) continue;
          const existing = bySlug.get(slug);
          // Prefer canonical synolic-hub staple role over legacy app-scoped duplicates
          if (!existing || (row.app_slug === 'synolic-hub' && existing.app_slug !== 'synolic-hub')) {
            bySlug.set(slug, row);
          }
        }
        return Array.from(bySlug.values()).sort((a, b) => String(a.slug || '').localeCompare(String(b.slug || '')));
      })(),
      policies: hubPoliciesRes.rows,
      primitives,
      envStatus,
      storage: {
        buckets: (() => {
          const policyBuckets = new Set();
          for (const p of hubPoliciesRes.rows || []) {
            const scope = String(p.scope || '').toLowerCase();
            const pType = String(p.policy_type || '').toLowerCase();
            if ((scope.includes('storage') || pType.includes('bucket') || pType.includes('storage')) && Array.isArray(p.rule?.buckets)) {
              for (const b of p.rule.buckets) {
                const s = String(b || '').trim();
                if (s) policyBuckets.add(s);
              }
            }
          }
          if (policyBuckets.size > 0) return Array.from(policyBuckets);
          return String(env.STORAGE_BUCKETS || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        })(),
        schemas: [
          { name: 'udm', plane: 'Hub (IdP & Control)', isolated: true, pgvector: '0.8.0' },
          { name: 'saas', plane: 'Spoke (App Primitives)', isolated: true, pgvector: '0.8.0' },
          { name: 'finance', plane: 'Business Schema', isolated: true, pgvector: 'N/A' },
          { name: 'archived', plane: 'Locked Holding Schema', isolated: true, pgvector: 'Locked' },
        ],
        replication: 'Single-primary Supabase Hub + Spoke with server-side service-role proxy',
        backups: 'Supabase PITR + .synolic-snapshots local pre-apply snapshot',
      },
      llm: {
        defaultProvider: `${resolveDefaultBotName(APP_SLUG, { domain: APP_DOMAIN, headers, userCountry })} AI (Local Ollama / Workspace Copilot)`,
        defaultTemperature: 0.2,
        maxTokens: 4096,
        toolsEnabled: ['nav_context', 'workspace_chat', 'finance_tax_docs'],
        aiPolicies: (hubPoliciesRes.rows || []).filter(
          (p) => String(p.scope || '').includes('ai') || String(p.policy_type || '').includes('ai') || String(p.policy_type || '').includes('pgvector')
        ),
      },
      cli: isAdmin
        ? {
            patKey: 'CLOUDBAUD_SUPABASE_PAT',
            patStatus: env.CLOUDBAUD_SUPABASE_PAT && String(env.CLOUDBAUD_SUPABASE_PAT).trim() ? 'PASSED' : 'MISSING',
            commands: [
              { label: 'Enforce SDP + Synolic.Core', command: 'npm run enforce' },
              { label: 'Audit CloudBaud against Synolic rules', command: 'node ../Synolic.Core/05-factory/governance/synolic_governance/scripts/synolic-enforcer.cjs --app .' },
              { label: 'Verify Hub / Spoke link', command: `npx supabase projects list` },
            ],
          }
        : null,
    },
  };
}

export default async (req, context) => {
  const result = await handleSettingsRequest({
    method: req.method,
    headers: req.headers,
    env: process.env,
    userCountry: context?.geo?.country?.code || null,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
