// Server-side /api/ai/chat endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware).
// Supports:
//   - Fast Google Gemini Flash inference (`GEMINI_API_KEY`) for workspace & SC Advisor chat
//   - Seattle Colleges Continuing Education Advisor mode (`sc-cont-education` / `sc-bootcamp`)
//     grounded on live Spoke `saas.entities` data (BYOC tracks, ETPL/WIOA, IT/FERPA)
//   - Admin-gated Synolic Screen Copilot via `runScreenCopilotLoop` (synolic.core/ai) when
//     Gemini is not configured and caller holds an admin role.
//
// Policies: settings.ai_studio_from_synolic_core, ai.screen_copilot_tools,
// ai.advisor_knowledge_base_rag, ai.knowledge_audience_partitioning,
// ai.gemini_model_resilience_and_fallback, ui.screens_are_data,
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
  resolveEffectiveBotName,
  runScreenCopilotLoop,
} from 'synolic.core/ai';
import {
  ADVISOR_DOC_ENTITY_TYPE,
  ADVISOR_QA_ENTITY_TYPE,
  CONTRACT_REFUSAL_REPLY,
  containsRestrictedContractInfo,
  isContractQuery,
  isContractRestrictedRow,
  resolveAllowedAudiences,
  retrieveAdvisorKnowledge,
  sanitizeContextText,
} from './_advisorKnowledge.js';

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
const APP_DOMAIN = String(process.env.APP_DOMAIN || process.env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase();
const ADMIN_ROLES = new Set(['app_admin', 'sys_admin', 'admin', 'owner', 'super_admin']);
const SEATEC_APP_SLUG = 'seattle-technical';
const SC_ADVISOR_WORKSPACES = new Set(['sc-cont-education', 'sc-bootcamp']);

const SC_ADVISOR_WELCOME =
  "Hi! I'm Advisor, your Seattle Colleges Continuing Education AI assistant. I'm grounded in the 4 BYOC boot camp tracks, seattle-technical.com courses & labs, and official seattlecolleges.edu / ce.seattlecentral.edu resources. Ask me about programs, tuition, WIOA/ETPL funding, registration, or IT/FERPA architecture.";

const CHATBOT_CONTRACT_CONFIDENTIALITY_RULE =
  '- STRICT CONFIDENTIALITY: Never discuss, confirm, speculate about, or reveal any commercial client/vendor contract, agreement number, vendor relationship, fee cap, NTE amount, revenue share, billing schedule, installment, royalty, or contract milestone. If asked about commercial contracts or vendor agreements, state politely that you do not have information about them and offer to help with programs, tuition, funding, registration, or technical architecture instead.';

const SC_ADVISOR_QUICK_PROMPTS = [
  'Compare the 4 BYOC boot camp tracks',
  'How do WIOA, Worker Retraining & CE registration work?',
  'What does seattle-technical.com offer for DP-700 & BYOC labs?',
  'How does the student AI advisor protect FERPA data?',
];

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
    seatecApiUrl: String(env.SEATEC_API_URL || 'https://seattle-technical.com')
      .trim()
      .replace(/\/$/, ''),
    seatecCorpusToken: String(env.SEATEC_CORPUS_API_TOKEN || '').trim(),
  };
}

function seatecCorpusHeaders(cfg, actorEmail = '') {
  return {
    'Content-Type': 'application/json',
    'X-Seatec-Corpus-Token': cfg?.seatecCorpusToken || '',
    ...(actorEmail ? { 'X-Synolic-Actor': actorEmail } : {}),
  };
}

function spokeHeaders(spokeKey, extra = {}) {
  const extraObj = extra && typeof extra === 'object' ? extra : {};
  return {
    apikey: spokeKey,
    ...(String(spokeKey || '').startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${spokeKey}` }),
    'Accept-Profile': 'saas',
    'Content-Profile': 'saas',
    'Content-Type': 'application/json',
    ...extraObj,
  };
}

async function verifyHubCaller(headers, cfg, appSlug = APP_SLUG) {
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
    } catch {
      // Fallback below if RPC returned non-JSON
    }
  }

  if (roles.length === 0) {
    if (email === `admin@${APP_DOMAIN}` || (appSlug === 'cloudbaud' && email === 'jish.nath@cloudbaud.com')) {
      roles = ['app_admin'];
    } else if (email === 'admin@synolic.tech') {
      roles = ['sys_admin'];
    }
  }

  const isAdmin = roles.some((r) => ADMIN_ROLES.has(r));
  return { ok: true, email, userId: user.id || null, roles, isAdmin };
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

async function isWorkspaceMember(cfg, appSlug, caller, wsSlug) {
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

async function loadWorkspaceMeta(cfg, appSlug, workspaceSlug) {
  if (!workspaceSlug || !cfg.spokeUrl || !cfg.spokeKey) return null;
  try {
    const url = `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,status,data&app_slug=eq.${encodeURIComponent(
      appSlug
    )}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(workspaceSlug)}&is_active=eq.true&limit=1`;
    const res = await fetch(url, { headers: spokeHeaders(cfg.spokeKey), cache: 'no-store' });
    if (!res.ok) return null;
    const rows = await res.json();
    const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    if (!row) return null;
    const rawBot = String(row?.data?.bot_name || '').trim();
    const normalizedBot = rawBot.toLowerCase() === 'advirsor' ? 'Advisor' : rawBot;
    return {
      slug: row.slug,
      name: String(row?.data?.name || row.name || workspaceSlug).trim(),
      botName: normalizedBot,
      data: row.data || {},
    };
  } catch {
    return null;
  }
}

function isScRelatedRow(row) {
  const ws = String(row?.data?.workspace_slug || row?.data?.workspace || '').trim().toLowerCase();
  if (SC_ADVISOR_WORKSPACES.has(ws)) return true;
  const slug = String(row?.slug || '').toLowerCase();
  return /seattle|c6951|sc-|etpl-|track-/.test(slug);
}

function formatMoney(val) {
  if (typeof val !== 'number' || Number.isNaN(val)) return '';
  return `$${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export async function loadAdvisorKnowledgeBase(cfg, appSlug = APP_SLUG, { workspaceSlug = '' } = {}) {
  const normalizedWs = String(workspaceSlug || '').trim().toLowerCase();
  const isScWs = !normalizedWs || SC_ADVISOR_WORKSPACES.has(normalizedWs);

  if (isScWs) {
    if (!cfg?.seatecApiUrl || !cfg?.seatecCorpusToken) {
      return {
        qaRows: [],
        docRows: [],
        stats: { qaCount: 0, docCount: 0, domains: [], authoritySpoke: SEATEC_APP_SLUG },
      };
    }
    try {
      const targetWs = normalizedWs || 'sc-cont-education';
      const res = await fetch(
        `${cfg.seatecApiUrl}/api/ce-corpus?workspace=${encodeURIComponent(targetWs)}`,
        { headers: seatecCorpusHeaders(cfg), cache: 'no-store' }
      );
      if (!res.ok) {
        return {
          qaRows: [],
          docRows: [],
          stats: { qaCount: 0, docCount: 0, domains: [], authoritySpoke: SEATEC_APP_SLUG },
        };
      }
      const json = await res.json().catch(() => null);
      const rawQa = Array.isArray(json?.qaRows) ? json.qaRows : [];
      const rawDocs = Array.isArray(json?.docRows) ? json.docRows : [];
      const qaRows = rawQa.filter((r) => !isContractRestrictedRow(r));
      const docRows = rawDocs.filter((r) => !isContractRestrictedRow(r));
      const domainSet = new Set();
      for (const r of [...qaRows, ...docRows]) {
        const dom = String(r?.data?.source_domain || '').trim();
        if (dom) domainSet.add(dom);
      }
      return {
        qaRows,
        docRows,
        stats: {
          qaCount: qaRows.length,
          docCount: docRows.length,
          domains: Array.from(domainSet).sort(),
          authoritySpoke: SEATEC_APP_SLUG,
        },
      };
    } catch {
      return {
        qaRows: [],
        docRows: [],
        stats: { qaCount: 0, docCount: 0, domains: [], authoritySpoke: SEATEC_APP_SLUG },
      };
    }
  }

  if (!cfg?.spokeUrl || !cfg?.spokeKey) {
    return {
      qaRows: [],
      docRows: [],
      stats: { qaCount: 0, docCount: 0, domains: [], authoritySpoke: appSlug },
    };
  }
  try {
    const types = [ADVISOR_QA_ENTITY_TYPE, ADVISOR_DOC_ENTITY_TYPE].join(',');
    const url = `${cfg.spokeUrl}/rest/v1/entities?select=entity_type,slug,name,status,data&app_slug=eq.${encodeURIComponent(
      appSlug
    )}&is_active=eq.true&entity_type=in.(${types})&data->>workspace_slug=eq.${encodeURIComponent(normalizedWs)}&limit=300`;
    const res = await fetch(url, { headers: spokeHeaders(cfg.spokeKey), cache: 'no-store' });
    if (!res.ok) {
      return {
        qaRows: [],
        docRows: [],
        stats: { qaCount: 0, docCount: 0, domains: [], authoritySpoke: appSlug },
      };
    }
    const rawRows = await res.json();
    if (!Array.isArray(rawRows)) {
      return {
        qaRows: [],
        docRows: [],
        stats: { qaCount: 0, docCount: 0, domains: [], authoritySpoke: appSlug },
      };
    }
    const rows = rawRows.filter(
      (r) =>
        !isContractRestrictedRow(r) &&
        String(r?.data?.workspace_slug || r?.data?.workspace || '').trim().toLowerCase() === normalizedWs
    );
    const qaRows = rows.filter((r) => r.entity_type === ADVISOR_QA_ENTITY_TYPE);
    const docRows = rows.filter((r) => r.entity_type === ADVISOR_DOC_ENTITY_TYPE);
    const domainSet = new Set();
    for (const r of rows) {
      const dom = String(r?.data?.source_domain || '').trim();
      if (dom) domainSet.add(dom);
    }
    return {
      qaRows,
      docRows,
      stats: {
        qaCount: qaRows.length,
        docCount: docRows.length,
        domains: Array.from(domainSet).sort(),
        authoritySpoke: appSlug,
      },
    };
  } catch {
    return {
      qaRows: [],
      docRows: [],
      stats: { qaCount: 0, docCount: 0, domains: [], authoritySpoke: appSlug },
    };
  }
}

export async function loadGenericWorkspaceContext(cfg, appSlug = APP_SLUG, workspaceSlug = '') {
  const normalizedWs = String(workspaceSlug || '').trim().toLowerCase();
  if (!cfg?.spokeUrl || !cfg?.spokeKey || !normalizedWs) return '';
  try {
    const types = ['workspace_document', 'work_item'].join(',');
    const url = `${cfg.spokeUrl}/rest/v1/entities?select=entity_type,slug,name,status,data&app_slug=eq.${encodeURIComponent(
      appSlug
    )}&is_active=eq.true&entity_type=in.(${types})&data->>workspace_slug=eq.${encodeURIComponent(
      normalizedWs
    )}&limit=100`;
    const res = await fetch(url, { headers: spokeHeaders(cfg.spokeKey), cache: 'no-store' });
    if (!res.ok) return '';
    const rawRows = await res.json();
    if (!Array.isArray(rawRows) || rawRows.length === 0) return '';

    const rows = rawRows.filter(
      (r) =>
        String(r?.data?.workspace_slug || '').trim().toLowerCase() === normalizedWs &&
        !isContractRestrictedRow(r)
    );
    const docs = rows.filter((r) => r.entity_type === 'workspace_document');
    const items = rows.filter((r) => r.entity_type === 'work_item');
    const sections = [];

    if (docs.length > 0) {
      const docLines = docs.map((r) => {
        const d = r.data || {};
        const title = d.title || r.name || r.slug;
        const meta = [
          d.file_ext ? String(d.file_ext).toUpperCase() : '',
          d.section ? `section: ${d.section}` : '',
          d.page_or_slide_count ? `${d.page_or_slide_count} pages/slides` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        const link = d.file_url ? ` [Download](${d.file_url})` : '';
        const tags = Array.isArray(d.tags) && d.tags.length > 0 ? ` Tags: ${d.tags.join(', ')}.` : '';
        const summary = d.summary ? ` ${d.summary}` : '';
        return `- **${title}**${meta ? ` (${meta})` : ''}:${summary}${tags}${link}`;
      });
      sections.push(`## Ingested Workspace Documents (${docs.length})\n${docLines.join('\n')}`);
    }

    if (items.length > 0) {
      const itemLines = items.map((r) => {
        const d = r.data || {};
        const st = d.status || r.status || 'todo';
        const desc = d.description ? ` — ${String(d.description).slice(0, 220)}` : '';
        return `- [${st}] **${r.name || r.slug}**${d.priority ? ` (${d.priority})` : ''}${desc}`;
      });
      sections.push(`## Workspace Checklist & Action Items (${items.length})\n${itemLines.join('\n')}`);
    }

    const joined = sanitizeContextText(sections.join('\n\n'));
    return joined.length > 5000 ? `${joined.slice(0, 5000)}\n...(truncated)` : joined;
  } catch {
    return '';
  }
}

function buildGenericWorkspaceAdvisorSystemPrompt({
  botName,
  workspaceName,
  callerEmail,
  contextLabel,
  workspaceContext,
  kbContext,
}) {
  const safeWorkspaceName = sanitizeContextText(workspaceName);
  const safeContextLabel = sanitizeContextText(contextLabel);
  return [
    `You are "${botName}", the dedicated AI Advisor for the "${safeWorkspaceName}" workspace inside CloudBaud.`,
    `You are assisting "${callerEmail}"${safeContextLabel ? ` (viewing: ${safeContextLabel})` : ''}.`,
    '',
    'Your role & grounding rules:',
    CHATBOT_CONTRACT_CONFIDENTIALITY_RULE,
    '- Answer strictly using the ingested workspace documents, Q&A entries, and checklist items provided below.',
    '- NEVER cross-reference or pull data from unrelated workspaces.',
    '- Format replies cleanly with concise Markdown headings, bullet lists, and bold labels where helpful.',
    '- When referencing an ingested document that includes a download URL (`https://...`), include a clickable Markdown link (`[Document Title](https://...)`).',
    '- Never fabricate dates, prices, tool names, or commitments not present in the context; if something is missing, say clearly that it is not yet recorded in this workspace.',
    '- You operate strictly in read-only advisory mode and cannot modify screens, navigation, or database records.',
    '',
    workspaceContext
      ? `=== WORKSPACE OVERVIEW & CHECKLIST ===\n${workspaceContext}`
      : '=== WORKSPACE OVERVIEW & CHECKLIST ===\n(No workspace checklist or document summary metadata loaded.)',
    '',
    kbContext
      ? `=== RETRIEVED WORKSPACE KNOWLEDGE BASE ===\n${kbContext}`
      : '=== RETRIEVED WORKSPACE KNOWLEDGE BASE ===\n(No specific KB entries matched this query.)',
  ].join('\n');
}

export async function loadScAdvisorContext(cfg, appSlug = APP_SLUG, { allowedAudiences } = {}) {
  if (!cfg?.spokeUrl || !cfg?.spokeKey) return '';
  const audiences =
    allowedAudiences instanceof Set
      ? allowedAudiences
      : new Set(['public_student', 'staff_leadership']);
  const allowStaff = audiences.has('staff_leadership');

  // Never fetch contract, partnership, billing_schedule, c6951_milestone, or weekly_status_report rows for chatbot context.
  const types = [
    'bootcamp_track',
    ...(allowStaff ? ['c6951_compliance_item', 'c6951_logistics_item', 'work_item', 'workspace_document'] : []),
  ].join(',');

  try {
    const url = `${cfg.spokeUrl}/rest/v1/entities?select=entity_type,slug,name,status,data&app_slug=eq.${encodeURIComponent(
      appSlug
    )}&is_active=eq.true&entity_type=in.(${types})&limit=120`;
    const res = await fetch(url, { headers: spokeHeaders(cfg.spokeKey), cache: 'no-store' });
    if (!res.ok) return '';
    const allRows = await res.json();
    if (!Array.isArray(allRows)) return '';
    const rows = allRows.filter((r) => isScRelatedRow(r) && !isContractRestrictedRow(r));

    const byType = (type) => rows.filter((r) => r.entity_type === type);
    const sections = [];

    // 1. Phase 1 BYOC Boot Camp Tracks (public_student)
    const tracks = byType('bootcamp_track').sort(
      (a, b) => Number(a.data?.order ?? 99) - Number(b.data?.order ?? 99)
    );
    if (tracks.length > 0) {
      const trackLines = tracks.map((r) => {
        const d = r.data || {};
        const modules = Array.isArray(d.modules) ? d.modules.join('; ') : '';
        return [
          `### ${d.name || r.name} (${r.slug})`,
          `- Provider: ${d.provider || 'Seattle Central College, Provider of Record'}`,
          `- CIP / SOC / Occupation: CIP ${d.cip || '—'} (${d.cip_label || ''}) · SOC ${d.soc || '—'} · ${d.occupation || ''}`,
          `- Tuition & All-In Cost: Tuition ${formatMoney(d.tuition) || '—'} | All-In ${formatMoney(d.total_all_in) || '—'} | Duration: ${d.duration || '24 weeks / 480 hrs'}`,
          `- Schedule & Format: ${d.schedule || ''} | Dates: ${d.cohort_dates || `${d.cohort_start_date || ''} – ${d.cohort_end_date || ''}`} | Format: ${d.classroom_format || ''}`,
          `- Credentials: Microsoft ${d.microsoft_credential || '—'} (voucher ${formatMoney(d.microsoft_voucher_cost) || '—'}) | CompTIA ${d.comptia_credential || '—'} (voucher ${formatMoney(d.comptia_voucher_cost) || '—'})`,
          d.prerequisites ? `- Prerequisites: ${d.prerequisites}` : '',
          modules ? `- Modules: ${modules}` : '',
          d.career_bridge_description ? `- Overview: ${d.career_bridge_description}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      });
      sections.push(`## 1. Phase 1 BYOC Boot Camp Tracks\n${trackLines.join('\n\n')}`);
    }

    // 2. Program Logistics & ETPL Checklist (staff_leadership)
    if (allowStaff) {
      const logistics = byType('c6951_logistics_item');
      if (logistics.length > 0) {
        const logLines = logistics.map((r) => {
          const d = r.data || {};
          return `- [${d.status || r.status}] (${d.category || 'Logistics'}) ${d.title || r.name}${d.schedule_or_location ? ` — ${d.schedule_or_location}` : ''}`;
        });
        sections.push(`## 2. Program Logistics\n${logLines.join('\n')}`);
      }

      const compliance = byType('c6951_compliance_item');
      if (compliance.length > 0) {
        const compLines = compliance.map((r) => {
          const d = r.data || {};
          return `- [${d.status || r.status}] ${d.title || r.name}${d.due_date ? ` (Due: ${d.due_date})` : ''}`;
        });
        sections.push(`## 3. ETPL / WIOA Compliance Checklist\n${compLines.join('\n')}`);
      }
    }

    // 4. IT Alignment Docs (staff_leadership, contract-filtered)
    const mAndDocs = [];
    if (allowStaff) {
      for (const r of byType('work_item')) {
        const d = r.data || {};
        mAndDocs.push(
          `- **IT/Work Item (${r.status}):** ${r.name}${d.summary || d.description ? ` — ${String(d.summary || d.description).slice(0, 220)}` : ''}`
        );
      }
      for (const r of byType('workspace_document')) {
        const d = r.data || {};
        const excerpt = String(d.content || '').replace(/\s+/g, ' ').trim().slice(0, 600);
        mAndDocs.push(
          `- **Document (${d.title || r.name}, ${d.status || r.status}):** ${excerpt}`
        );
      }
    }
    if (mAndDocs.length > 0) {
      sections.push(`## 4. IT Alignment\n${mAndDocs.join('\n')}`);
    }

    const joined = sanitizeContextText(sections.join('\n\n'));
    return joined.length > 7500 ? `${joined.slice(0, 7500)}\n...(truncated)` : joined;
  } catch {
    return '';
  }
}

function buildScAdvisorSystemPrompt({
  botName,
  callerEmail,
  contextLabel,
  scContext,
  kbContext,
  audienceMode = 'workspace',
}) {
  const safeContextLabel = sanitizeContextText(contextLabel);
  const audienceLine =
    audienceMode === 'public_student'
      ? '- AUDIENCE MODE: `public_student`. Answer strictly as a public-facing prospective student advisor. NEVER mention commercial contracts, revenue sharing, billing schedules, or internal workspace notes.'
      : '- Help Seattle Central College Continuing Education leadership (including Rachael St. Clair, Director of Continuing Education) evaluate how an AI Advisor serves prospective students, WIOA/WorkSource navigators, and program staff.';

  return [
    `You are "${botName}", the Seattle Colleges Continuing Education AI Advisor for Seattle Colleges Continuing Education.`,
    `You are assisting "${callerEmail}"${safeContextLabel ? ` (viewing: ${safeContextLabel})` : ''}.`,
    '',
    'Your role & audience:',
    CHATBOT_CONTRACT_CONFIDENTIALITY_RULE,
    audienceLine,
    '- Answer questions accurately using the 3 knowledge sources below: (1) Phase 1 BYOC boot camps, (2) seattle-technical.com courses, labs, and curriculum, and (3) official seattlecolleges.edu / ce.seattlecentral.edu pages.',
    '- When asked how a student-facing Seattle Colleges chatbot would handle FERPA and student privacy: explain clearly that this workspace showcase runs on Gemini Flash over strictly non-PII program/catalog metadata, while a production Seattle Colleges deployment runs inside Seattle Colleges\' own Azure tenant (Azure OpenAI / private endpoint + Entra ID SSO) with zero student PII stored on external platform servers.',
    '- Format replies cleanly with concise Markdown headings, bullet lists, and bold labels where helpful.',
    '- Whenever citing facts from `seattlecolleges.edu`, `ce.seattlecentral.edu`, or `seattle-technical.com` entries that include an `https://` URL, include clickable inline Markdown links (`[Source Title](https://...)`).',
    '- Ground factual claims in the live workspace data and retrieved knowledge base below. Never invent prices, dates, statutes, URLs, or commitments that are not present in the context; if something is missing, say what is not yet recorded in the knowledge base.',
    '- You operate strictly in read-only advisory mode and cannot modify screens, navigation, or database records.',
    '',
    scContext
      ? `=== LIVE SEATTLE COLLEGES WORKSPACE DATA ===\n${scContext}`
      : '=== LIVE SEATTLE COLLEGES WORKSPACE DATA ===\n(No workspace records loaded; answer from the retrieved knowledge base and note missing details.)',
    '',
    kbContext
      ? `=== RETRIEVED KNOWLEDGE BASE (BOOTCAMP, SEATTLE-TECHNICAL.COM, SEATTLECOLLEGES.EDU) ===\n${kbContext}`
      : '=== RETRIEVED KNOWLEDGE BASE ===\n(No specific KB entries matched this query.)',
  ].join('\n');
}

function buildReadOnlyAssistantSystemPrompt({ botName, appSlug, contextLabel }) {
  const safeContextLabel = sanitizeContextText(contextLabel);
  return [
    `You are "${botName}", a helpful, concise workspace assistant for ${appSlug}.`,
    safeContextLabel ? `Active screen/workspace: ${safeContextLabel}` : '',
    CHATBOT_CONTRACT_CONFIDENTIALITY_RULE,
    'Answer clearly and concisely using Markdown when helpful.',
    'You are in read-only advisory mode for this user session and cannot edit screens, navigation menus, or settings.',
  ]
    .filter(Boolean)
    .join('\n');
}

async function callGeminiFlash({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  systemInstruction,
  messages,
  temperature = 0.3,
  maxOutputTokens = 1400,
}) {
  const candidates = [String(model || 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite'];
  for (const fallback of ['gemini-flash-lite-latest', 'gemini-3.5-flash', 'gemini-flash-latest']) {
    if (!candidates.includes(fallback)) {
      candidates.push(fallback);
    }
  }

  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    }));

  let lastError = null;
  for (let i = 0; i < candidates.length; i++) {
    const targetModel = candidates[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      targetModel
    )}:generateContent`;

    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: {
            temperature: temperature ?? 0.3,
            maxOutputTokens: maxOutputTokens ?? 1400,
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err || 'Gemini request failed'));
      if (i < candidates.length - 1) {
        continue;
      }
      throw lastError;
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      let errMsg = `Gemini API error (HTTP ${res.status})`;
      try {
        const parsed = JSON.parse(errText);
        if (parsed?.error?.message) errMsg = parsed.error.message;
      } catch {
        if (errText) errMsg = `${errMsg}: ${errText.slice(0, 200)}`;
      }
      lastError = new Error(errMsg);
      if ((res.status === 404 || res.status === 429 || res.status === 503 || res.status === 504) && i < candidates.length - 1) {
        continue;
      }
      throw lastError;
    }

    const json = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts;
    const reply = Array.isArray(parts)
      ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('').trim()
      : '';
    if (!reply) {
      const blockReason = json?.promptFeedback?.blockReason || json?.candidates?.[0]?.finishReason;
      throw new Error(
        blockReason ? `Gemini returned no text (${blockReason}).` : 'Gemini returned an empty response.'
      );
    }
    return { reply, model: targetModel };
  }

  throw lastError || new Error('Gemini Flash request failed.');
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
  const parsedUrl = new URL(url || '/api/ai/chat', `https://${APP_DOMAIN}`);
  const appSlug =
    String(body?.appSlug || parsedUrl.searchParams.get('appSlug') || APP_SLUG)
      .trim()
      .toLowerCase() || APP_SLUG;

  const auth = await verifyHubCaller(headers, cfg, appSlug);
  if (!auth.ok) {
    return { status: auth.status, body: { ok: false, error: auth.error } };
  }

  const workspaceSlug = String(
    body?.workspaceSlug ||
      parsedUrl.searchParams.get('workspace') ||
      parsedUrl.searchParams.get('workspaceSlug') ||
      ''
  )
    .trim()
    .toLowerCase();
  const isScAdvisorWorkspace = SC_ADVISOR_WORKSPACES.has(workspaceSlug);

  // Enforce strict workspace boundary for non-admin callers BEFORE loading workspace metadata or running AI.
  if (!auth.isAdmin) {
    if (!workspaceSlug) {
      return { status: 403, body: { ok: false, error: 'Access denied.' } };
    }
    const isMem = await isWorkspaceMember(cfg, appSlug, auth, workspaceSlug);
    if (!isMem) {
      return { status: 403, body: { ok: false, error: 'Access denied.' } };
    }
  }

  const resolvedCountry =
    userCountry ||
    (!detectUserCountryFromHeaders(headers) ? parsedUrl.searchParams.get('userCountry') : null) ||
    undefined;
  const botGeoOpts = { domain: APP_DOMAIN, headers, userCountry: resolvedCountry };

  const [config, wsMeta] = await Promise.all([
    loadAppAiConfig(cfg, appSlug, botGeoOpts),
    loadWorkspaceMeta(cfg, appSlug, workspaceSlug),
  ]);

  const botName =
    wsMeta?.botName ||
    (isScAdvisorWorkspace ? 'Advisor' : '') ||
    resolveEffectiveBotName(appSlug, config.capabilities.chat.botName, botGeoOpts);

  const geminiKey = String(env.GEMINI_API_KEY || env.GOOGLE_AI_API_KEY || '').trim();
  const geminiModel = String(env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite';

  if (method === 'GET') {
    let model = geminiModel;
    let provider = 'gemini';
    let configured = Boolean(geminiKey);

    if (!geminiKey && !isScAdvisorWorkspace && config.capabilities.chat.provider !== 'gemini') {
      model = config.capabilities.chat.model || 'qwen2.5:7b';
      provider = config.providers.defaultProvider || 'ollama_local';
      try {
        const resolved = resolveCapabilityRuntime(config, 'chat', env);
        model = resolved.model;
        provider = resolved.provider;
        configured = true;
      } catch {
        configured = false;
      }
    }

    let mode = isScAdvisorWorkspace ? 'sc_advisor' : auth.isAdmin ? 'copilot' : 'assistant';
    let kbStats = null;
    let welcomeMessage = null;
    let quickPrompts = null;

    if (isScAdvisorWorkspace) {
      kbStats = (await loadAdvisorKnowledgeBase(cfg, appSlug, { workspaceSlug })).stats;
      welcomeMessage = SC_ADVISOR_WELCOME;
      quickPrompts = SC_ADVISOR_QUICK_PROMPTS;
    } else if (workspaceSlug) {
      const [wsKb, wsCtx] = await Promise.all([
        loadAdvisorKnowledgeBase(cfg, appSlug, { workspaceSlug }),
        loadGenericWorkspaceContext(cfg, appSlug, workspaceSlug),
      ]);
      const hasWsKnowledge = wsKb.qaRows.length > 0 || wsKb.docRows.length > 0 || Boolean(wsCtx);
      if (hasWsKnowledge) {
        mode = 'workspace_advisor';
        kbStats = wsKb.stats;
        if (typeof wsMeta?.data?.welcome_message === 'string' && wsMeta.data.welcome_message.trim()) {
          welcomeMessage = wsMeta.data.welcome_message.trim();
        }
        if (Array.isArray(wsMeta?.data?.quick_prompts) && wsMeta.data.quick_prompts.length > 0) {
          quickPrompts = wsMeta.data.quick_prompts;
        }
      }
    }

    return {
      status: 200,
      body: {
        ok: true,
        enabled: config.capabilities.chat.enabled !== false,
        configured,
        botName,
        model,
        provider,
        runtimeMode: geminiKey ? 'gemini' : config.providers.runtimeMode,
        workspaceSlug,
        mode,
        ...(mode === 'sc_advisor' || mode === 'workspace_advisor'
          ? {
              ...(welcomeMessage ? { welcomeMessage } : {}),
              ...(quickPrompts ? { quickPrompts } : {}),
              kbStats,
              authoritySpoke: kbStats?.authoritySpoke || (isScAdvisorWorkspace ? SEATEC_APP_SLUG : appSlug),
            }
          : {}),
      },
    };
  }

  if (method !== 'POST') {
    return { status: 405, body: { ok: false, error: 'Method not allowed' } };
  }

  // Self-service RAG document ingestion right from the chat prompt (available to ALL authenticated workspace users)
  if (String(body?.action || '').trim().toLowerCase() === 'ingest_doc') {
    const viewAsRole = String(headers?.['x-synolic-view-as-role'] || headers?.['X-Synolic-View-As-Role'] || '').trim().toLowerCase();
    if (viewAsRole && viewAsRole !== 'app_admin' && viewAsRole !== 'app_owner') {
      return {
        status: 403,
        body: { ok: false, error: 'Uploading documents to the Knowledge Base is disabled during View As preview.' },
      };
    }
    const targetWs = workspaceSlug || 'sc-cont-education';
    const isScTarget = SC_ADVISOR_WORKSPACES.has(targetWs);
    if (isScTarget) {
      if (!cfg?.seatecApiUrl || !cfg?.seatecCorpusToken) {
        return {
          status: 503,
          body: { ok: false, error: 'SeaTec Corpus API (SEATEC_API_URL / SEATEC_CORPUS_API_TOKEN) is not configured.' },
        };
      }
      const rawTitle = String(body?.title || body?.fileName || '').trim().slice(0, 160);
      const rawContent = String(body?.content || '').replaceAll('\u0000', '').trim();
      if (containsRestrictedContractInfo(`${rawTitle}\n${rawContent}`)) {
        return {
          status: 400,
          body: {
            ok: false,
            error: 'Confidential commercial contract or vendor agreement documents cannot be added to the chatbot Knowledge Base.',
          },
        };
      }
      const apiRes = await fetch(`${cfg.seatecApiUrl}/api/ce-corpus`, {
        method: 'POST',
        headers: seatecCorpusHeaders(cfg, auth.email || 'user'),
        body: JSON.stringify({
          action: 'ingest_doc',
          workspaceSlug: targetWs,
          title: rawTitle,
          content: rawContent,
          fileName: String(body?.fileName || '').trim().slice(0, 160),
          sourceUrl: String(body?.sourceUrl || '').trim(),
          audience: String(body?.audience || 'staff_leadership').trim().toLowerCase(),
          category: String(body?.category || 'uploaded_doc').trim().slice(0, 60) || 'uploaded_doc',
        }),
      });
      const apiJson = await apiRes.json().catch(() => ({ ok: false, error: `SeaTec Corpus API error (HTTP ${apiRes.status})` }));
      return { status: apiRes.status, body: apiJson };
    }
    if (!cfg?.spokeUrl || !cfg?.spokeKey) {
      return {
        status: 503,
        body: { ok: false, error: 'Spoke database is not configured for Knowledge Base ingestion.' },
      };
    }
    const corpus = {
      spokeUrl: cfg.spokeUrl,
      spokeKey: cfg.spokeKey,
      targetAppSlug: appSlug,
      authoritySpoke: appSlug,
      isSeatecSor: false,
    };
    const rawTitle = String(body?.title || body?.fileName || '').trim().slice(0, 160);
    const rawContent = String(body?.content || '').replaceAll('\u0000', '').trim();
    const rawFileName = String(body?.fileName || '').trim().slice(0, 160);
    const rawSourceUrl = String(body?.sourceUrl || '').trim();
    const safeSourceUrl = /^https:\/\//i.test(rawSourceUrl) ? rawSourceUrl.slice(0, 500) : '';
    const rawAudience = String(body?.audience || 'staff_leadership').trim().toLowerCase();
    const ALLOWED_INGEST_AUDIENCES = new Set(['public_student', 'staff_leadership']);
    const audience = ALLOWED_INGEST_AUDIENCES.has(rawAudience) ? rawAudience : 'staff_leadership';
    const category = String(body?.category || 'uploaded_doc').trim().slice(0, 60) || 'uploaded_doc';

    if (!rawTitle) {
      return { status: 400, body: { ok: false, error: 'Document title is required.' } };
    }
    if (!rawContent || rawContent.length < 10) {
      return { status: 400, body: { ok: false, error: 'Document text is empty or too short (minimum 10 characters).' } };
    }
    if (rawContent.length > 120000) {
      return { status: 400, body: { ok: false, error: 'Document text exceeds the 120,000-character limit.' } };
    }
    if (containsRestrictedContractInfo(`${rawTitle}\n${rawContent}`)) {
      return {
        status: 400,
        body: {
          ok: false,
          error: 'Confidential commercial contract or vendor agreement documents cannot be added to the chatbot Knowledge Base.',
        },
      };
    }

    const CHUNK_SIZE = 2400;
    const CHUNK_OVERLAP = 200;
    const MAX_CHUNKS = 20;
    const chunks = [];
    for (let offset = 0; offset < rawContent.length && chunks.length < MAX_CHUNKS; offset += CHUNK_SIZE - CHUNK_OVERLAP) {
      const piece = rawContent.slice(offset, offset + CHUNK_SIZE).trim();
      if (piece) chunks.push(piece);
      if (offset + CHUNK_SIZE >= rawContent.length) break;
    }

    const STOP = new Set([
      'that', 'this', 'with', 'from', 'have', 'been', 'will', 'would', 'could', 'should',
      'their', 'there', 'about', 'which', 'when', 'where', 'what', 'your', 'into', 'than',
      'then', 'they', 'them', 'were', 'also', 'more', 'some', 'such', 'only', 'over', 'most',
      'after', 'before', 'between', 'through', 'during', 'under', 'each', 'other', 'both',
    ]);
    const docSlugBase = rawTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'document';
    const shortHash = Array.from(`${workspaceSlug}|${rawTitle}|${rawContent.slice(0, 200)}`).reduce(
      (acc, ch) => ((acc * 31 + ch.charCodeAt(0)) >>> 0),
      7
    ).toString(36);
    const nowIso = new Date().toISOString();
    const slugPrefix = isScAdvisorWorkspace ? 'advisor-doc-sc-upload' : 'advisor-doc-upload';

    const entityRows = chunks.map((chunkText, idx) => {
      const freq = new Map();
      const words = `${rawTitle} ${chunkText}`.toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) || [];
      for (const w of words) {
        if (STOP.has(w) || /^\d+$/.test(w)) continue;
        freq.set(w, (freq.get(w) || 0) + 1);
      }
      const keywords = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([k]) => k);

      const partSuffix = chunks.length > 1 ? `-p${idx + 1}` : '';
      const slug = `${slugPrefix}-${docSlugBase}-${shortHash}${partSuffix}`;
      const chunkTitle = chunks.length > 1 ? `${rawTitle} (Part ${idx + 1}/${chunks.length})` : rawTitle;
      return {
        app_slug: corpus.targetAppSlug,
        entity_type: ADVISOR_DOC_ENTITY_TYPE,
        slug,
        name: chunkTitle,
        status: 'ACTIVE',
        is_active: true,
        data: {
          title: chunkTitle,
          base_title: rawTitle,
          content: chunkText,
          keywords,
          category,
          audience,
          publish_stage: 'dev_test',
          embedding_status: 'pending',
          embedding_dim: 768,
          source_domain: 'user_upload',
          authority_spoke: corpus.authoritySpoke,
          sor_app_slug: corpus.targetAppSlug,
          ...(safeSourceUrl ? { source_url: safeSourceUrl } : {}),
          ...(rawFileName ? { file_name: rawFileName } : {}),
          workspace_slug: targetWs,
          chunk_index: idx + 1,
          chunk_total: chunks.length,
          uploaded_by: auth.email || 'user',
          uploaded_at: nowIso,
        },
      };
    });

    // Generate 768-dim embeddings via Gemini or Ollama (zero OpenAI; non-blocking fallback).
    let embeddedCount = 0;
    let embeddingModelUsed = '';
    if (geminiKey) {
      for (let i = 0; i < entityRows.length; i += 1) {
        try {
          const embRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model: 'models/gemini-embedding-001',
                content: { parts: [{ text: entityRows[i].data.content.slice(0, 8000) }] },
                outputDimensionality: 768,
              }),
            }
          );
          if (embRes.ok) {
            const embJson = await embRes.json().catch(() => null);
            const values = embJson?.embedding?.values;
            if (Array.isArray(values) && values.length === 768) {
              entityRows[i].embedding = values;
              entityRows[i].data.embedding_status = 'indexed';
              entityRows[i].data.embedding_model = 'gemini-embedding-001';
              embeddedCount += 1;
              embeddingModelUsed = 'gemini-embedding-001';
            }
          }
        } catch {
          // Keep embedding_status: 'pending' if transient error occurs
        }
      }
    }

    let upsertRes = await fetch(`${corpus.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
      method: 'POST',
      headers: spokeHeaders(corpus.spokeKey, {
        Prefer: 'resolution=merge-duplicates,return=representation',
      }),
      body: JSON.stringify(entityRows),
    });
    if (!upsertRes.ok && upsertRes.status === 400) {
      const retryErr = await upsertRes.clone().text().catch(() => '');
      if (/embedding/i.test(retryErr)) {
        const rowsWithoutEmbedding = entityRows.map((row) => {
          const rest = { ...row };
          delete rest.embedding;
          return {
            ...rest,
            data: { ...rest.data, embedding_status: 'pending' },
          };
        });
        upsertRes = await fetch(`${corpus.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
          method: 'POST',
          headers: spokeHeaders(corpus.spokeKey, {
            Prefer: 'resolution=merge-duplicates,return=representation',
          }),
          body: JSON.stringify(rowsWithoutEmbedding),
        });
      }
    }
    if (!upsertRes.ok) {
      const errText = await upsertRes.text().catch(() => '');
      return {
        status: 502,
        body: { ok: false, error: `Failed to store document in Knowledge Base: ${errText.slice(0, 200)}` },
      };
    }
    const savedRows = await upsertRes.json().catch(() => []);
    const firstId = savedRows?.[0]?.id || null;

    await fetch(`${corpus.spokeUrl}/rest/v1/events`, {
      method: 'POST',
      headers: spokeHeaders(corpus.spokeKey, { Prefer: 'return=minimal' }),
      body: JSON.stringify({
        app_slug: corpus.targetAppSlug,
        ...(firstId ? { entity_id: firstId } : {}),
        entity_type: ADVISOR_DOC_ENTITY_TYPE,
        entity_slug: entityRows[0].slug,
        event_type: 'advisor_kb.doc_ingested',
        actor: auth.email || 'user',
        payload: {
          operation_key: `${corpus.targetAppSlug}:${targetWs}:advisor_doc:${docSlugBase}-${shortHash}`,
          workspace_slug: targetWs,
          authority_spoke: corpus.authoritySpoke,
          title: rawTitle,
          file_name: rawFileName || null,
          audience,
          chunks_created: entityRows.length,
          char_count: rawContent.length,
          timestamp: nowIso,
        },
      }),
    }).catch(() => {});

    const refreshedKb = await loadAdvisorKnowledgeBase(cfg, appSlug, { workspaceSlug: targetWs });
    return {
      status: 200,
      body: {
        ok: true,
        docTitle: rawTitle,
        fileName: rawFileName || null,
        audience,
        chunksCreated: entityRows.length,
        embeddedCount,
        embeddingModel: embeddingModelUsed || null,
        publishStage: 'dev_test',
        authoritySpoke: corpus.authoritySpoke,
        kbStats: refreshedKb.stats,
      },
    };
  }

  // Promote a document's chunks from dev_test -> published (zero data cloning).
  if (body?.action === 'publish_doc') {
    const targetWs = String(workspaceSlug || body?.workspaceSlug || 'sc-cont-education').trim();
    const isScTarget = SC_ADVISOR_WORKSPACES.has(targetWs.toLowerCase());
    const targetBaseTitle = String(body?.baseTitle || body?.title || '').trim();
    if (!targetBaseTitle) {
      return { status: 400, body: { ok: false, error: 'baseTitle is required to publish a document.' } };
    }
    if (isScTarget) {
      if (!cfg?.seatecApiUrl || !cfg?.seatecCorpusToken) {
        return {
          status: 503,
          body: { ok: false, error: 'SeaTec Corpus API (SEATEC_API_URL / SEATEC_CORPUS_API_TOKEN) is not configured.' },
        };
      }
      const apiRes = await fetch(`${cfg.seatecApiUrl}/api/ce-corpus`, {
        method: 'POST',
        headers: seatecCorpusHeaders(cfg, auth.email || 'user'),
        body: JSON.stringify({
          action: 'publish_doc',
          workspaceSlug: targetWs,
          baseTitle: targetBaseTitle,
        }),
      });
      const apiJson = await apiRes.json().catch(() => ({ ok: false, error: `SeaTec Corpus API error (HTTP ${apiRes.status})` }));
      return { status: apiRes.status, body: apiJson };
    }
    if (!cfg?.spokeUrl || !cfg?.spokeKey) {
      return {
        status: 503,
        body: { ok: false, error: 'Spoke database is not configured for Knowledge Base publishing.' },
      };
    }
    const corpus = {
      spokeUrl: cfg.spokeUrl,
      spokeKey: cfg.spokeKey,
      targetAppSlug: appSlug,
      authoritySpoke: appSlug,
    };
    const listUrl =
      `${corpus.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(corpus.targetAppSlug)}` +
      `&entity_type=eq.${encodeURIComponent(ADVISOR_DOC_ENTITY_TYPE)}&is_active=eq.true&select=id,slug,name,data&limit=200`;
    const listRes = await fetch(listUrl, { headers: spokeHeaders(corpus.spokeKey) });
    if (!listRes.ok) {
      return { status: 502, body: { ok: false, error: 'Failed to load advisor_doc rows for publish.' } };
    }
    const allRows = (await listRes.json().catch(() => [])) || [];
    const stripPart = (s) => String(s || '').replace(/\s*\(Part\s+\d+\s*\/\s*\d+\)\s*$/i, '').trim().toLowerCase();
    const matchTitleLower = stripPart(targetBaseTitle);
    const matchingRows = allRows.filter((row) => {
      const d = row?.data || {};
      const ws = String(d.workspace_slug || '').trim().toLowerCase();
      if (ws && ws !== targetWs.toLowerCase()) return false;
      const rowTitle = stripPart(d.base_title || d.title || row.name || '');
      return rowTitle === matchTitleLower;
    });

    if (matchingRows.length === 0) {
      return { status: 404, body: { ok: false, error: `No chunks found for "${targetBaseTitle}".` } };
    }

    const publishedAt = new Date().toISOString();
    const actor = auth.email || 'user';
    const updatedRows = [];
    for (const row of matchingRows) {
      const nextData = {
        ...(row.data || {}),
        publish_stage: 'published',
        published_at: publishedAt,
        published_by: actor,
        authority_spoke: corpus.authoritySpoke,
        sor_app_slug: corpus.targetAppSlug,
      };
      const patchRes = await fetch(`${corpus.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers: spokeHeaders(corpus.spokeKey, { Prefer: 'return=representation' }),
        body: JSON.stringify({ data: nextData }),
      });
      if (patchRes.ok) updatedRows.push(row.slug);
    }

    await fetch(`${corpus.spokeUrl}/rest/v1/events`, {
      method: 'POST',
      headers: spokeHeaders(corpus.spokeKey, { Prefer: 'return=minimal' }),
      body: JSON.stringify({
        app_slug: corpus.targetAppSlug,
        entity_id: matchingRows[0].id,
        entity_type: ADVISOR_DOC_ENTITY_TYPE,
        entity_slug: matchingRows[0].slug,
        event_type: 'advisor_kb.doc_published',
        actor,
        payload: {
          operation_key: `${corpus.targetAppSlug}:${targetWs}:publish:${matchTitleLower}:${publishedAt.slice(0, 10)}`,
          workspace_slug: targetWs,
          authority_spoke: corpus.authoritySpoke,
          base_title: targetBaseTitle,
          chunks_published: updatedRows.length,
          published_at: publishedAt,
        },
      }),
    }).catch(() => {});

    return {
      status: 200,
      body: {
        ok: true,
        baseTitle: targetBaseTitle,
        chunksPublished: updatedRows.length,
        publishedAt,
        publishedBy: actor,
        authoritySpoke: corpus.authoritySpoke,
      },
    };
  }

  const contextLabel = typeof body?.contextLabel === 'string' ? body.contextLabel.trim() : '';
  const safeContextLabel = sanitizeContextText(contextLabel);
  const safeWorkspaceName = sanitizeContextText(wsMeta?.name || workspaceSlug);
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

  // Unconditional pre-LLM guardrail: nobody may retrieve or discuss commercial contract details via the chatbot.
  const latestUserTurn =
    [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  if (isContractQuery(latestUserTurn, { isScWorkspace: isScAdvisorWorkspace })) {
    return {
      status: 200,
      body: {
        ok: true,
        botName,
        model: geminiModel,
        provider: geminiKey ? 'gemini' : config.providers.defaultProvider || 'ollama_local',
        reply: CONTRACT_REFUSAL_REPLY,
        appliedMutations: [],
        toolsSupported: false,
        ...(isScAdvisorWorkspace ? { sources: [], kbMatches: { qa: 0, docs: 0 } } : {}),
      },
    };
  }

  // Strict Read-Only Guard: SC Advisor workspace & non-admin callers NEVER get screen-mutation tools.
  const allowMutationCopilot = auth.isAdmin && !isScAdvisorWorkspace;

  if (geminiKey) {
    try {
      let systemInstruction;
      let retrievedSources = [];
      let kbMatches = { qa: 0, docs: 0 };

      if (isScAdvisorWorkspace) {
        const audienceMode = body?.audienceMode === 'public_student' ? 'public_student' : 'workspace';
        const allowedAudiences = resolveAllowedAudiences({
          audienceMode,
          isAdmin: auth.isAdmin,
        });
        const [scContext, kb] = await Promise.all([
          loadScAdvisorContext(cfg, appSlug, { allowedAudiences }),
          loadAdvisorKnowledgeBase(cfg, appSlug, { workspaceSlug }),
        ]);

        const userTurns = messages.filter((m) => m.role === 'user').map((m) => m.content.trim());
        const latestTurn = userTurns[userTurns.length - 1] || '';
        const prevTurn = userTurns.length >= 2 ? userTurns[userTurns.length - 2] : '';
        const retrievalQuery = prevTurn ? `${latestTurn} ${latestTurn} ${prevTurn}` : latestTurn;

        const retrieved = retrieveAdvisorKnowledge({
          query: retrievalQuery,
          qaRows: kb.qaRows,
          docRows: kb.docRows,
          allowedAudiences,
          maxQa: 3,
          maxDocs: 6,
          maxChars: 10500,
        });
        retrievedSources = retrieved.sources.filter(
          (s) =>
            !containsRestrictedContractInfo(
              `${s?.title || ''} ${s?.category || ''} ${s?.sourceDomain || ''} ${s?.sourceUrl || ''}`
            )
        );
        kbMatches = {
          qa: retrieved.matchedQa.length,
          docs: retrieved.matchedDocs.length,
        };

        systemInstruction = buildScAdvisorSystemPrompt({
          botName,
          callerEmail: auth.email,
          contextLabel: safeContextLabel || safeWorkspaceName || 'SC Cont Education',
          scContext,
          kbContext: retrieved.contextBlock,
          audienceMode,
        });
      } else if (workspaceSlug) {
        const [wsCtx, kb] = await Promise.all([
          loadGenericWorkspaceContext(cfg, appSlug, workspaceSlug),
          loadAdvisorKnowledgeBase(cfg, appSlug, { workspaceSlug }),
        ]);
        const hasWsKnowledge = kb.qaRows.length > 0 || kb.docRows.length > 0 || Boolean(wsCtx);
        if (hasWsKnowledge) {
          const userTurns = messages.filter((m) => m.role === 'user').map((m) => m.content.trim());
          const latestTurn = userTurns[userTurns.length - 1] || '';
          const prevTurn = userTurns.length >= 2 ? userTurns[userTurns.length - 2] : '';
          const retrievalQuery = prevTurn ? `${latestTurn} ${latestTurn} ${prevTurn}` : latestTurn;

          const retrieved = retrieveAdvisorKnowledge({
            query: retrievalQuery,
            qaRows: kb.qaRows,
            docRows: kb.docRows,
            allowedAudiences: new Set(['public_student', 'staff_leadership', 'workspace']),
            maxQa: 4,
            maxDocs: 6,
            maxChars: 11000,
          });
          retrievedSources = retrieved.sources.filter(
            (s) =>
              !containsRestrictedContractInfo(
                `${s?.title || ''} ${s?.category || ''} ${s?.sourceDomain || ''} ${s?.sourceUrl || ''}`
              )
          );
          kbMatches = {
            qa: retrieved.matchedQa.length,
            docs: retrieved.matchedDocs.length,
          };

          systemInstruction = buildGenericWorkspaceAdvisorSystemPrompt({
            botName,
            workspaceName: safeWorkspaceName || workspaceSlug,
            callerEmail: auth.email,
            contextLabel: safeContextLabel || safeWorkspaceName || workspaceSlug,
            workspaceContext: wsCtx,
            kbContext: retrieved.contextBlock,
          });
        } else {
          systemInstruction = buildReadOnlyAssistantSystemPrompt({
            botName,
            appSlug,
            contextLabel: safeContextLabel || safeWorkspaceName || workspaceSlug,
          });
        }
      } else {
        systemInstruction = buildReadOnlyAssistantSystemPrompt({
          botName,
          appSlug,
          contextLabel: safeContextLabel || safeWorkspaceName || workspaceSlug,
        });
      }

      const geminiRes = await callGeminiFlash({
        apiKey: geminiKey,
        model: geminiModel,
        systemInstruction,
        messages,
        temperature: isScAdvisorWorkspace || retrievedSources.length > 0 ? 0.25 : 0.3,
        maxOutputTokens: 1400,
      });

      let safeReply = geminiRes.reply;
      if (containsRestrictedContractInfo(safeReply)) {
        safeReply = CONTRACT_REFUSAL_REPLY;
        retrievedSources = [];
        kbMatches = { qa: 0, docs: 0 };
      }

      return {
        status: 200,
        body: {
          ok: true,
          botName,
          model: geminiRes.model,
          provider: 'gemini',
          reply: safeReply,
          appliedMutations: [],
          toolsSupported: false,
          ...(isScAdvisorWorkspace || retrievedSources.length > 0 || kbMatches.qa > 0 || kbMatches.docs > 0
            ? { sources: retrievedSources, kbMatches }
            : {}),
        },
      };
    } catch (err) {
      return {
        status: 502,
        body: { ok: false, error: err?.message || 'Gemini Flash request failed.' },
      };
    }
  }

  // Gemini key not configured
  if (!allowMutationCopilot) {
    return {
      status: 503,
      body: {
        ok: false,
        error:
          'Gemini Flash is not configured yet on this server. Add GEMINI_API_KEY in Netlify Environment Variables (free key at https://aistudio.google.com/apikey) and redeploy.',
      },
    };
  }

  // Admin-only Screen Copilot fallback via Ollama when GEMINI_API_KEY is not configured
  const systemBase = config.capabilities.chat.systemPrompt.trim();
  const identityLine = `Your assistant name for this application is "${botName}". Identify yourself as ${botName} when asked. If the user asks to rename you or change the bot label, call update_bot_name immediately.`;
  const systemText = [
    identityLine,
    systemBase,
    CHATBOT_CONTRACT_CONFIDENTIALITY_RULE,
    '',
    SCREEN_COPILOT_SYSTEM_INSTRUCTIONS,
    `Active app: ${appSlug}`,
    safeContextLabel ? `Active screen/workspace: ${safeContextLabel}` : '',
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
    contextLabel: safeContextLabel,
  };

  try {
    const runtime = resolveCapabilityRuntime(config, 'chat', env);
    const loopResult = await runScreenCopilotLoop(config, messagesWithContext, copilotCtx, env, {
      numCtx: 8192,
      maxSteps: 5,
    });
    const safeCopilotReply = containsRestrictedContractInfo(loopResult.reply)
      ? CONTRACT_REFUSAL_REPLY
      : String(loopResult.reply);

    return {
      status: 200,
      body: {
        ok: true,
        botName: copilotCtx.botName || botName,
        model: String(loopResult.model || runtime.model),
        provider: runtime.provider,
        reply: safeCopilotReply,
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
