// Server-side /api/ai/chat endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware).
// Powers the Lovable-style Synolic Screen Copilot via `runScreenCopilotLoop` (synolic.core/ai):
// Qwen calls live tools (`list_screens`, `get_screen`, `update_screen`, `update_nav_item`,
// `update_list_columns`, `update_theme_config`, `update_bot_name`) against CloudBaud Spoke
// `saas.entities` with append-only `saas.events` audit trails and live UI refresh.
//
// Policies: settings.ai_studio_from_synolic_core, ai.screen_copilot_tools, ui.screens_are_data,
// only_four_primitives, canonical_plural_primitives, db.no_public_schema,
// security.api_routes_hub_auth_required, break_glass_boundary.

import {
  AI_SETTINGS_ENTITY_SLUG,
  AI_SETTINGS_ENTITY_TYPE,
  SCREEN_COPILOT_SYSTEM_INSTRUCTIONS,
  createDefaultAiSettingsConfig,
  detectUserCountryFromHeaders,
  mergeAiSettingsConfig,
  resolveCapabilityRuntime,
  resolveDefaultBotName,
  resolveEffectiveBotName,
  runScreenCopilotLoop,
} from 'synolic.core/ai';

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

function resolveEnv(env = process.env) {
  return {
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '')
      .trim()
      .replace(/\/$/, ''),
    hubKey: String(
      env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || ''
    ).trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
      .trim()
      .replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
  };
}

function spokeHeaders(spokeKey, extra = {}) {
  return {
    apikey: spokeKey,
    Authorization: `Bearer ${spokeKey}`,
    'Accept-Profile': 'saas',
    'Content-Profile': 'saas',
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function verifyHubCaller(headers, cfg) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }
  if (!cfg.hubUrl || !cfg.hubKey) {
    return { ok: false, status: 503, error: 'Hub auth is not configured on this server.' };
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
  return { ok: true, email, userId: user.id || null };
}

async function loadAppAiConfig(cfg, appSlug, botGeoOpts = {}) {
  const appDefault = createDefaultAiSettingsConfig(appSlug, botGeoOpts);
  if (!cfg.spokeUrl || !cfg.spokeKey) return appDefault;
  try {
    const url = `${cfg.spokeUrl}/rest/v1/entities?select=data&app_slug=eq.${encodeURIComponent(
      appSlug
    )}&entity_type=eq.${encodeURIComponent(AI_SETTINGS_ENTITY_TYPE)}&slug=eq.${encodeURIComponent(
      AI_SETTINGS_ENTITY_SLUG
    )}&is_active=eq.true&limit=1`;
    const res = await fetch(url, { headers: spokeHeaders(cfg.spokeKey), cache: 'no-store' });
    if (!res.ok) return appDefault;
    const rows = await res.json();
    const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    return mergeAiSettingsConfig(row?.data || null, appDefault);
  } catch {
    return appDefault;
  }
}

export async function handleAiChatRequest({
  method = 'GET',
  url = '',
  headers = {},
  body = null,
  env = process.env,
  userCountry = null,
}) {
  const cfg = resolveEnv(env);
  const auth = await verifyHubCaller(headers, cfg);
  if (!auth.ok) {
    return { status: auth.status, body: { ok: false, error: auth.error } };
  }

  const parsedUrl = new URL(url || '/api/ai/chat', `https://${APP_DOMAIN}`);
  const appSlug =
    String(body?.appSlug || parsedUrl.searchParams.get('appSlug') || APP_SLUG)
      .trim()
      .toLowerCase() || APP_SLUG;

  const resolvedCountry =
    userCountry ||
    (!detectUserCountryFromHeaders(headers) ? parsedUrl.searchParams.get('userCountry') : null) ||
    undefined;
  const botGeoOpts = { domain: APP_DOMAIN, headers, userCountry: resolvedCountry };

  const config = await loadAppAiConfig(cfg, appSlug, botGeoOpts);
  const botName = resolveEffectiveBotName(appSlug, config.capabilities.chat.botName, botGeoOpts);

  if (method === 'GET') {
    let model = config.capabilities.chat.model || 'qwen2.5:7b';
    let provider = config.providers.defaultProvider || 'ollama_local';
    try {
      const resolved = resolveCapabilityRuntime(config, 'chat', env);
      model = resolved.model;
      provider = resolved.provider;
    } catch {
      // Keep default display metadata if Ollama runtime env is not active
    }
    return {
      status: 200,
      body: {
        ok: true,
        enabled: config.capabilities.chat.enabled !== false,
        botName,
        model,
        provider,
        runtimeMode: config.providers.runtimeMode,
      },
    };
  }

  if (method !== 'POST') {
    return { status: 405, body: { ok: false, error: 'Method not allowed' } };
  }

  const contextLabel = typeof body?.contextLabel === 'string' ? body.contextLabel.trim() : '';
  const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
  const messages = rawMessages
    .filter((m) => m && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({
      role: m.role === 'assistant' || m.role === 'system' ? m.role : 'user',
      content: String(m.content),
    }));

  if (messages.length === 0) {
    return { status: 400, body: { ok: false, error: 'At least one chat message is required.' } };
  }

  const systemBase = config.capabilities.chat.systemPrompt.trim();
  const identityLine = `Your assistant name for this application is "${botName}". Identify yourself as ${botName} when asked. If the user asks to rename you or change the bot label, call update_bot_name immediately.`;
  const systemText = [
    identityLine,
    systemBase,
    '',
    SCREEN_COPILOT_SYSTEM_INSTRUCTIONS,
    `Active app: ${appSlug}`,
    contextLabel ? `Active screen/workspace: ${contextLabel}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const messagesWithContext = [
    { role: 'system', content: systemText },
    ...messages.filter((m) => m.role !== 'system'),
  ];

  const copilotCtx = {
    appSlug,
    spokeUrl: cfg.spokeUrl,
    spokeKey: cfg.spokeKey,
    actorEmail: auth.email,
    botName,
    contextLabel,
  };

  try {
    const runtime = resolveCapabilityRuntime(config, 'chat', env);
    const loopResult = await runScreenCopilotLoop(config, messagesWithContext, copilotCtx, env, {
      numCtx: 8192,
      maxSteps: 5,
    });

    return {
      status: 200,
      body: {
        ok: true,
        botName: copilotCtx.botName || botName,
        model: String(loopResult.model || runtime.model),
        provider: runtime.provider,
        reply: String(loopResult.reply),
        appliedMutations: loopResult.appliedMutations,
        toolsSupported: loopResult.toolsSupported,
      },
    };
  } catch (err) {
    return {
      status: 502,
      body: { ok: false, error: err?.message || 'Synolic Screen Copilot failed.' },
    };
  }
}

export default async function handler(req, context) {
  let body = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      body = await req.json();
    } catch {
      body = null;
    }
  }
  const result = await handleAiChatRequest({
    method: req.method,
    url: req.url,
    headers: req.headers,
    body,
    env: process.env,
    userCountry: context?.geo?.country?.code || null,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}
