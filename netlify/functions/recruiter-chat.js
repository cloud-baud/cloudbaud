// Server-side /api/ai/recruiter-chat endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware).
// Supports two modes:
//   1. Public unlisted recruiter room (?roleSlug=... or body.roleSlug): strictly reads the
//      public `job_application` entity for that roleSlug from Spoke `saas.entities` (zero private data),
//      answers deterministic role/alignment/contact queries instantly, and uses native Ollama Qwen
//      for open-ended recruiter Q&A grounded in that role.
//   2. Authenticated CloudBaud workspace (Hub JWT Bearer required): executes deterministic-first
//      Spoke queries + Ollama Qwen tool-calling via `runRecruiterChatbotLoop` (synolic.core/ai).
//
// Policies: ai.recruiter_chatbot_blueprint, settings.ai_studio_from_synolic_core,
// only_four_primitives, canonical_plural_primitives, db.no_public_schema,
// security.api_routes_hub_auth_required, events.immutable_append_only.

import {
  AI_SETTINGS_ENTITY_SLUG,
  AI_SETTINGS_ENTITY_TYPE,
  RECRUITER_DOC_ENTITY_TYPE,
  RECRUITER_QA_ENTITY_TYPE,
  RECRUITER_RATE_OFFER_EVENT_TYPE,
  RECRUITER_RATE_POLICY_ENTITY_TYPE,
  createDefaultAiSettingsConfig,
  detectUserCountryFromHeaders,
  evaluateRateNegotiation,
  filterKnowledgeForRole,
  formatRecruiterRagContextBlock,
  matchDeterministicRecruiterQa,
  mergeAiSettingsConfig,
  normalizeRatePolicyEntity,
  normalizeRecruiterDocEntity,
  normalizeRecruiterQaEntity,
  resolveCapabilityRuntime,
  resolveDefaultBotName,
  resolveEffectiveBotName,
  resolveRatePolicyForRole,
  retrieveRecruiterRagChunks,
  runOllamaChat,
  runRecruiterChatbotLoop,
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

export function resolveEnv(env = process.env) {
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

const RECRUITER_ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);

export async function verifyHubCaller(headers, cfg, appSlug = APP_SLUG) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }
  if (!cfg.hubUrl || !cfg.hubKey) {
    return { ok: false, status: 503, error: 'Hub auth is not configured on this server.' };
  }

  const [userRes, rpcRes] = await Promise.all([
    fetch(`${cfg.hubUrl}/auth/v1/user`, {
      headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
    }),
    fetch(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
      method: 'POST',
      headers: {
        apikey: cfg.hubKey,
        Authorization: `Bearer ${token}`,
        'Content-Profile': 'udm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_app_slug: appSlug }),
    }).catch(() => null),
  ]);
  if (!userRes.ok) {
    return { ok: false, status: 401, error: `Invalid or expired Hub session (HTTP ${userRes.status}).` };
  }
  const user = await userRes.json();
  const email = String(user?.email || '').trim().toLowerCase();
  if (!email) {
    return { ok: false, status: 401, error: 'Hub session user has no email.' };
  }
  let roles = [];
  if (rpcRes && rpcRes.ok) {
    try {
      const parsed = await rpcRes.json();
      if (Array.isArray(parsed)) {
        roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
      }
    } catch {}
  }
  if (roles.length === 0) {
    if (email === `admin@${APP_DOMAIN}` || (appSlug === 'cloudbaud' && email === 'jish.nath@cloudbaud.com')) {
      roles = ['app_admin'];
    } else if (email === 'admin@synolic.tech') {
      roles = ['sys_admin'];
    }
  }
  const isAdmin = roles.some((r) => RECRUITER_ADMIN_ROLES.has(r));
  return { ok: true, email, userId: user.id || null, roles, isAdmin };
}

export async function isMemberOfWorkspace(cfg, appSlug, caller, wsSlug) {
  if (!cfg.spokeUrl || !cfg.spokeKey || !wsSlug || (!caller?.email && !caller?.userId)) return false;
  try {
    const [acctRes, wsRes] = await Promise.all([
      fetch(`${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.account&is_active=eq.true&select=id,data`, {
        headers: spokeHeaders(cfg.spokeKey),
      }),
      fetch(`${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id&limit=1`, {
        headers: spokeHeaders(cfg.spokeKey),
      }),
    ]);
    if (!acctRes.ok || !wsRes.ok) return false;
    const accts = (await acctRes.json()) || [];
    const acct = accts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === caller.email ||
        (caller.userId && String(a?.data?.user_id || '') === String(caller.userId))
    );
    const ws = ((await wsRes.json()) || [])[0] || null;
    if (!acct?.id || !ws?.id) return false;
    const relRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=eq.member_of&is_active=eq.true&select=id&limit=1`,
      { headers: spokeHeaders(cfg.spokeKey) }
    );
    if (!relRes.ok) return false;
    const rels = (await relRes.json()) || [];
    return Array.isArray(rels) && rels.length > 0;
  } catch {
    return false;
  }
}

export async function loadAppAiConfig(cfg, appSlug, botGeoOpts = { domain: APP_DOMAIN }) {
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

async function fetchPublicJobApplication(cfg, appSlug, roleSlug) {
  if (!cfg.spokeUrl || !cfg.spokeKey || !roleSlug) return null;
  try {
    const url = `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,status,data,updated_at&app_slug=eq.${encodeURIComponent(
      appSlug
    )}&entity_type=eq.job_application&slug=eq.${encodeURIComponent(roleSlug)}&is_active=eq.true&limit=1`;
    const res = await fetch(url, { headers: spokeHeaders(cfg.spokeKey), cache: 'no-store' });
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  } catch {
    return null;
  }
}

async function fetchPublicRecruiterKnowledge(cfg, appSlug, roleSlug) {
  if (!cfg.spokeUrl || !cfg.spokeKey) {
    return { qaItems: [], docItems: [], ratePolicy: null };
  }
  const fetchType = async (entityType) => {
    try {
      const url = `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,status,data,updated_at&app_slug=eq.${encodeURIComponent(
        appSlug
      )}&entity_type=eq.${encodeURIComponent(entityType)}&is_active=eq.true&order=updated_at.desc&limit=100`;
      const res = await fetch(url, { headers: spokeHeaders(cfg.spokeKey), cache: 'no-store' });
      if (!res.ok) return [];
      const rows = await res.json();
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  };

  const [rawQa, rawDocs, rawRates] = await Promise.all([
    fetchType(RECRUITER_QA_ENTITY_TYPE),
    fetchType(RECRUITER_DOC_ENTITY_TYPE),
    fetchType(RECRUITER_RATE_POLICY_ENTITY_TYPE),
  ]);

  return {
    qaItems: filterKnowledgeForRole(rawQa.map(normalizeRecruiterQaEntity), roleSlug),
    docItems: filterKnowledgeForRole(rawDocs.map(normalizeRecruiterDocEntity), roleSlug),
    ratePolicy: resolveRatePolicyForRole(rawRates.map(normalizeRatePolicyEntity), roleSlug),
  };
}

async function appendAuditEvent(cfg, appSlug, entitySlug, actor, payload, eventType = 'ai.recruiter.query') {
  if (!cfg.spokeUrl || !cfg.spokeKey) return;
  await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, { Prefer: 'return=minimal' }),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_type: 'recruiter_chatbot',
      entity_slug: entitySlug || 'recruiter-chat-widget',
      event_type: eventType,
      actor: actor || 'recruiter-visitor',
      payload: {
        ...payload,
        source: 'cloudbaud.com/api/ai/recruiter-chat',
      },
    }),
  }).catch(() => {});
}

function tryDeterministicPublicRoleQuery(query, roleRow) {
  const q = String(query || '').trim().toLowerCase();
  const data = roleRow?.data && typeof roleRow.data === 'object' ? roleRow.data : {};
  const roleTitle = data.roleTitle || data.title || roleRow?.name || 'this role';
  const company = data.company || 'your team';

  // Never intercept analytical / open-ended synthesis questions
  if (/\b(why|compare|explain|how\s+does|walk\s+me\s+through|deep\s+dive|challenge|project)\b/i.test(q)) {
    return null;
  }

  // 1. Role alignment / architecture strengths / highlights summary
  if (/\b(alignment|summary|highlights|overview|fit\s+summary|qualifications|strengths|architecture\s+strengths|metrics)\b/i.test(q)) {
    const highlights = Array.isArray(data.highlights)
      ? data.highlights
      : Array.isArray(data.alignments)
        ? data.alignments
        : [];
    const metrics = Array.isArray(data.quickMetrics) ? data.quickMetrics : [];

    const metricLine =
      metrics.length > 0
        ? `Key metrics: ${metrics.map((m) => `${m.label}: ${m.value}${m.sub ? ` (${m.sub})` : ''}`).join(' · ')}`
        : '';

    const bullets = highlights
      .slice(0, 6)
      .map((h) => {
        if (typeof h === 'string') return `- ${h}`;
        const label = h?.area || h?.requirement || h?.title || 'Strength';
        const detail = h?.detail || h?.proof || h?.match || h?.description || h?.evidence || '';
        return `- ${label}${detail ? `: ${detail}` : ''}`;
      })
      .filter(Boolean);

    const lines = [
      `${roleTitle} (${company}${data.department ? ` · ${data.department}` : ''}) — Role Alignment & Strengths:`,
      data.headline || data.executiveSummary || data.summary || '',
      metricLine,
      ...bullets,
    ].filter(Boolean);

    if (lines.length > 1) {
      return {
        reply: lines.join('\n'),
        toolsUsed: ['get_job_application_alignment'],
      };
    }
  }

  // 2. Contact / scheduling / availability / location / work auth / resume link
  if (/\b(contact|email|phone|schedule|call|availability|calendar|resume|pdf|linkedin|github|location|citizen|visa|work\s+auth)\b/i.test(q)) {
    const faqList = Array.isArray(data.faq) ? data.faq : [];
    const availFaq = faqList.find((f) => /\b(availab|start|notice|relocat|remote|hybrid|location|work\s+auth|citizen|visa)\b/i.test(`${f?.q || ''} ${f?.a || ''}`));

    const lines = [`Availability & direct contact for Jishnu Nath (${roleTitle} · ${company}):`];
    lines.push(`- Location & Work Auth: ${data.location || 'Bellevue, WA 98007 (Pacific Time)'} · ${data.workAuthorization || data.visaStatus || 'US Citizen (no sponsorship required)'}`);
    if (data.availability) {
      lines.push(`- Availability: ${data.availability}`);
    } else if (availFaq?.a) {
      lines.push(`- Availability: ${availFaq.a}`);
    } else {
      lines.push('- Availability: Available for 15, 30, or 45-minute intro & architecture calls on Pacific Time (typically responds within a few hours).');
    }
    lines.push(`- Email: ${data.email || data.contactEmail || 'jish.nath@cloudbaud.com'}`);
    lines.push(`- Phone: ${data.phone || '+1 (425) 749-2101'}`);
    lines.push(`- LinkedIn: ${data.linkedin || 'https://www.linkedin.com/in/jishnunath'}`);
    lines.push(`- GitHub: ${data.github || 'https://github.com/jishnunath'}`);
    if (data.resumeUrl) lines.push(`- Resume PDF: ${data.resumeUrl}`);
    lines.push('- Use the "Schedule Call" tab to request a calendar invite or "Q&A & Notes" to message Jishnu directly.');
    return {
      reply: lines.join('\n'),
      toolsUsed: ['get_candidate_contact_info'],
    };
  }

  return null;
}

export async function handleRecruiterChatRequest({
  method = 'GET',
  url = '',
  headers = {},
  body = null,
  env = process.env,
  userCountry = null,
}) {
  const cfg = resolveEnv(env);
  const parsedUrl = new URL(url || '/api/ai/recruiter-chat', `https://${APP_DOMAIN}`);
  const appSlug = String(body?.appSlug || parsedUrl.searchParams.get('appSlug') || APP_SLUG).trim().toLowerCase() || APP_SLUG;
  const rawRoleSlug = String(body?.roleSlug || parsedUrl.searchParams.get('roleSlug') || '').trim().toLowerCase();
  const roleSlug = rawRoleSlug.split('?')[0].trim();

  const resolvedCountry =
    userCountry ||
    (!detectUserCountryFromHeaders(headers) ? parsedUrl.searchParams.get('userCountry') : null) ||
    undefined;
  const botGeoOpts = { domain: APP_DOMAIN, headers, userCountry: resolvedCountry };

  const config = await loadAppAiConfig(cfg, appSlug, botGeoOpts);
  const defaultBotName = resolveEffectiveBotName(appSlug, config.capabilities.chat.botName, botGeoOpts);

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
        botName: roleSlug ? 'Recruiter Assistant' : defaultBotName,
        model,
        provider,
        mode: roleSlug ? 'public_role_room' : 'workspace',
      },
    };
  }

  if (method !== 'POST') {
    return { status: 405, body: { ok: false, error: 'Method not allowed' } };
  }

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

  const latestUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';

  // ── MODE 1: Public unlisted recruiter room (/apply/:roleSlug) ──
  if (roleSlug) {
    // Enforce 042_cbdc_strict_entity_and_job_workspace_isolation_policy:
    // Authenticated callers who are neither admins, recruiters, nor members of this job workspace get 403.
    const authHeader = getHeader(headers, 'authorization');
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      const caller = await verifyHubCaller(headers, cfg, appSlug);
      if (caller.ok && !caller.isAdmin && !caller.roles.includes('recruiter')) {
        const isMem = await isMemberOfWorkspace(cfg, appSlug, caller, roleSlug);
        if (!isMem) {
          return { status: 403, body: { ok: false, error: 'Access denied.' } };
        }
      }
    }
    const [roleRow, knowledge] = await Promise.all([
      fetchPublicJobApplication(cfg, appSlug, roleSlug),
      fetchPublicRecruiterKnowledge(cfg, appSlug, roleSlug),
    ]);
    if (!roleRow) {
      return {
        status: 404,
        body: { ok: false, error: `Recruiter workspace "${roleSlug}" was not found.` },
      };
    }

    const roleData = roleRow.data && typeof roleRow.data === 'object' ? roleRow.data : {};
    const recruiterBotName = String(roleData.bot_name || '').trim() || 'Recruiter Assistant';

    // 1a-0. Deterministic server-side C2C rate negotiation (hard_floor never touches LLM)
    if (knowledge.ratePolicy) {
      const rateEval = evaluateRateNegotiation(latestUserMsg, knowledge.ratePolicy, {
        candidateName: 'Jishnu',
        roleTitle: roleData.roleTitle || roleData.title || roleRow.name,
        company: roleData.company,
      });
      if (rateEval.matched && rateEval.reply) {
        await appendAuditEvent(
          cfg,
          appSlug,
          roleSlug,
          'recruiter-visitor',
          {
            mode: 'public_role_room',
            execution_mode: 'deterministic',
            ...rateEval.auditPayload,
          },
          RECRUITER_RATE_OFFER_EVENT_TYPE
        );
        return {
          status: 200,
          body: {
            ok: true,
            botName: recruiterBotName,
            model: 'deterministic',
            provider: 'synolic_primitives',
            executionMode: 'deterministic',
            reply: rateEval.reply,
            toolsUsed: [`rate_negotiator:${rateEval.decision}`],
          },
        };
      }
    }

    // Include role-authored `roleData.faq` entries alongside Spoke `recruiter_qa`
    const inlineRoleFaq = (Array.isArray(roleData.faq) ? roleData.faq : [])
      .filter((f) => f && f.q && f.a)
      .map((f, idx) =>
        normalizeRecruiterQaEntity({
          id: `role-faq-${idx}`,
          slug: `${roleSlug}-faq-${idx + 1}`,
          name: f.q,
          data: {
            question: f.q,
            answer: f.a,
            category: 'Role FAQ',
            priority: 12,
          },
        })
      );
    const mergedQaItems = [...inlineRoleFaq, ...knowledge.qaItems];

    // 1a. Curated deterministic Q&A match first (approved answers, 0 LLM tokens)
    const qaHit = matchDeterministicRecruiterQa(latestUserMsg, mergedQaItems);
    if (qaHit) {
      await appendAuditEvent(cfg, appSlug, roleSlug, 'recruiter-visitor', {
        mode: 'public_role_room',
        execution_mode: 'deterministic',
        tools_used: ['recruiter_qa_match'],
        matched_sources: [qaHit.entry.slug],
        had_knowledge_hit: true,
      });
      return {
        status: 200,
        body: {
          ok: true,
          botName: recruiterBotName,
          model: 'deterministic',
          provider: 'synolic_primitives',
          executionMode: 'deterministic',
          reply: qaHit.entry.answer,
          toolsUsed: [`knowledge:${qaHit.entry.slug}`],
        },
      };
    }

    // 1b. Deterministic role-card shortcut (alignment summary / contact & scheduling)
    const deterministic = tryDeterministicPublicRoleQuery(latestUserMsg, roleRow);
    if (deterministic) {
      await appendAuditEvent(cfg, appSlug, roleSlug, 'recruiter-visitor', {
        mode: 'public_role_room',
        execution_mode: 'deterministic',
        tools_used: deterministic.toolsUsed,
        had_knowledge_hit: true,
      });
      return {
        status: 200,
        body: {
          ok: true,
          botName: recruiterBotName,
          model: 'deterministic',
          provider: 'synolic_primitives',
          executionMode: 'deterministic',
          reply: deterministic.reply,
          toolsUsed: deterministic.toolsUsed,
        },
      };
    }

    // 1c. Hybrid RAG over Spoke `recruiter_doc` (resume/case studies) + `recruiter_qa` + role FAQ
    const ragChunks = await retrieveRecruiterRagChunks(
      latestUserMsg,
      knowledge.docItems,
      mergedQaItems,
      {
        topK: 5,
        useEmbeddings: config.capabilities.rag?.enabled !== false,
        aiConfig: config,
        env,
      }
    );
    const ragContextBlock = formatRecruiterRagContextBlock(ragChunks);

    // 1d. Qwen (Ollama) synthesis grounded strictly in this public job_application + RAG excerpts
    const safeRoleContext = JSON.stringify(
      {
        slug: roleRow.slug,
        name: roleRow.name,
        roleTitle: roleData.roleTitle || roleData.title,
        company: roleData.company,
        department: roleData.department,
        headline: roleData.headline,
        location: roleData.location || 'Bellevue, WA 98007 (Pacific Time)',
        workAuthorization: roleData.workAuthorization || 'US Citizen',
        email: roleData.email || 'jish.nath@cloudbaud.com',
        phone: roleData.phone || '+1 (425) 749-2101',
        linkedin: roleData.linkedin || 'https://www.linkedin.com/in/jishnunath',
        github: roleData.github || 'https://github.com/jishnunath',
        availability: roleData.availability,
        executiveSummary: roleData.executiveSummary || roleData.summary,
        quickMetrics: roleData.quickMetrics,
        highlights: roleData.highlights,
        alignments: roleData.alignments,
        faq: roleData.faq,
        skills: roleData.skills,
        experience: roleData.experience,
        resumeFilename: roleData.resumeFilename,
      },
      null,
      2
    ).slice(0, 12000);

    const systemPrompt = [
      `You are ${recruiterBotName}, Jishnu Nath's recruiter assistant on CloudBaud.com for the "${roleData.roleTitle || roleRow.name}" application (${roleData.company || roleSlug}).`,
      'Answer the recruiter concisely, accurately, and professionally using ONLY the verified public role context and candidate knowledge excerpts below.',
      'STRICT BOUNDARY: Never discuss, speculate about, or reveal any internal sales pipeline, CRM deals, other job applications, other employers/clients being interviewed with, or internal CloudBaud business data.',
      'Never fabricate metrics, employers, or private details not present in the context. If a specific detail is not listed, invite the recruiter to leave a quick note in the "Q&A & Notes" tab or book a call in the "Schedule Call" tab.',
      '',
      'VERIFIED ROLE & CANDIDATE CONTEXT:',
      safeRoleContext,
      ragContextBlock ? `\n${ragContextBlock}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const runtime = resolveCapabilityRuntime(config, 'chat', env);
      const res = await runOllamaChat(
        config,
        {
          messages: [{ role: 'system', content: systemPrompt }, ...messages.filter((m) => m.role !== 'system')],
          numCtx: 8192,
        },
        env
      );
      const reply = String(res?.message?.content ?? res?.choices?.[0]?.message?.content ?? res?.response ?? '').trim();
      const matchedSources = ragChunks.map((c) => c.slug);
      await appendAuditEvent(cfg, appSlug, roleSlug, 'recruiter-visitor', {
        mode: 'public_role_room',
        execution_mode: 'llm',
        model: String(res?.model || runtime.model),
        matched_sources: matchedSources,
        had_knowledge_hit: matchedSources.length > 0,
      });
      return {
        status: 200,
        body: {
          ok: true,
          botName: recruiterBotName,
          model: String(res?.model || runtime.model),
          provider: runtime.provider,
          executionMode: 'llm',
          toolsUsed: matchedSources.length > 0 ? matchedSources.slice(0, 3).map((s) => `rag:${s}`) : undefined,
          reply: reply || 'I could not generate a response right now. Please use the Q&A & Notes tab to reach Jishnu directly.',
        },
      };
    } catch (err) {
      return {
        status: 502,
        body: {
          ok: false,
          error:
            err?.message ||
            'AI assistant is currently offline. You can still ask for the role alignment summary or contact details, or leave a note in the Q&A & Notes tab.',
        },
      };
    }
  }

  // ── MODE 2: Authenticated Internal Workspace (strictly blocked for recruiter role / View As recruiter) ──
  const viewAsRole = getHeader(headers, 'x-synolic-view-as-role').trim().toLowerCase();
  if (viewAsRole === 'recruiter') {
    return {
      status: 403,
      body: { ok: false, error: 'Recruiter assistant is strictly scoped to a single role workspace (roleSlug required).' },
    };
  }
  const auth = await verifyHubCaller(headers, cfg, appSlug);
  if (!auth.ok) {
    return { status: auth.status, body: { ok: false, error: auth.error } };
  }
  if (!auth.isAdmin) {
    return { status: 403, body: { ok: false, error: 'Access denied.' } };
  }

  try {
    const loopResult = await runRecruiterChatbotLoop(
      config,
      messages,
      {
        appSlug,
        spokeUrl: cfg.spokeUrl,
        spokeKey: cfg.spokeKey,
        actorEmail: auth.email,
        botName: defaultBotName,
        entityTypes: {
          candidate: 'candidate',
          job: 'job_application',
        },
      },
      env,
      { numCtx: 8192, maxSteps: 5 }
    );

    return {
      status: 200,
      body: {
        ok: true,
        botName: defaultBotName,
        model: loopResult.model,
        provider: loopResult.provider,
        executionMode: loopResult.executionMode,
        reply: loopResult.reply,
        toolsUsed: loopResult.toolsUsed,
        candidates: loopResult.candidates,
        jobs: loopResult.jobs,
        matches: loopResult.matches,
        summary: loopResult.summary,
      },
    };
  } catch (err) {
    return {
      status: 502,
      body: { ok: false, error: err?.message || 'Recruiter chatbot failed.' },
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
  const result = await handleRecruiterChatRequest({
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
