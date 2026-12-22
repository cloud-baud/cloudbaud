/* global process */
// Server-side /api/job-agent endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware).
// Implements CloudBaud's Inbox Pipeline Agent Fleet:
//   - Pipeline Orchestrator (`cbdc-pipeline-orchestrator`, agent_id = 'all')
//   - Prospector Agent (`cbdc-agent-prospector`, agent_id = 'prospector') -> Prospects
//   - Qualifier Agent  (`cbdc-agent-qualifier`,  agent_id = 'qualifier')  -> Qualify
//   - Developer Agent  (`cbdc-agent-developer`,  agent_id = 'developer')  -> Develop
//   - Solutioner Agent (`cbdc-agent-solutioner`, agent_id = 'solutioner') -> Solution
//   - Prover Agent     (`cbdc-agent-prover`,     agent_id = 'prover')     -> Proof
//   - Applicant Agent  (`cbdc-agent-applicant`,  agent_id = 'applicant')  -> Applied
//
// Capabilities:
//   GET  /api/job-agent                    -> full agent roster & runtime status (Gemini / Ollama / rules)
//   POST /api/job-agent { action:'scan' }  -> read-only multi-folder scan (never marks \Seen), hybrid AI classification
//   POST /api/job-agent { action:'apply' } -> human-approved Hostinger IMAP moves + Spoke email_triage + job_prospect
//
// Hybrid classification cascade:
//   Gemini Flash (when GEMINI_API_KEY/GOOGLE_AI_API_KEY set) -> Local Ollama -> deterministic rules fallback.

import crypto from 'crypto';
import {
  getHostingerMessagesMultiFolderBatch,
  listHostingerMessagesMultiFolder,
  loadHostingerConnectorConfig,
  moveHostingerMessagesToNamedFolder,
  resolveMailboxCredentials,
} from './_hostingerMailClient.js';

const ORCHESTRATOR_SLUG = 'cbdc-pipeline-orchestrator';
const ORCHESTRATOR_NAME = 'Inbox Pipeline Orchestrator';
const RESEND_API = 'https://api.resend.com';
const TRIAGE_TYPE = 'email_triage';
const PROSPECT_TYPE = 'job_prospect';
const AGENT_TYPE = 'agent';
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);

export const PIPELINE_AGENTS = [
  {
    id: 'all',
    slug: ORCHESTRATOR_SLUG,
    name: ORCHESTRATOR_NAME,
    shortLabel: 'All Pipeline',
    targetStage: null,
    roleTier: 'department_orchestrator',
    sourceFolders: ['INBOX', 'Prospects', 'Qualify', 'Develop', 'Solution', 'Proof'],
    sourceStages: ['Inbox', 'Prospects', 'Qualify', 'Develop', 'Solution', 'Proof'],
    description:
      'Runs down the full pipeline list (Rejected -> Proof -> Solution -> Develop -> Qualify -> Applied -> Prospects) and skips no-op moves.',
  },
  {
    id: 'prospector',
    slug: 'cbdc-agent-prospector',
    name: 'Prospector Agent',
    shortLabel: 'Prospector',
    targetStage: 'Prospects',
    roleTier: 'domain_agent',
    sourceFolders: ['INBOX'],
    sourceStages: ['Inbox'],
    description:
      'Identifies genuine job, recruiter, staffing, or consulting/advisory opportunities (FTE, Contract, C2C, 1099, W2, Advisory) and moves them to Prospects.',
  },
  {
    id: 'qualifier',
    slug: 'cbdc-agent-qualifier',
    name: 'Qualifier Agent',
    shortLabel: 'Qualifier',
    targetStage: 'Qualify',
    roleTier: 'domain_agent',
    sourceFolders: ['Prospects', 'INBOX'],
    sourceStages: ['Prospects', 'Inbox'],
    description:
      'Identifies rate/comp/budget confirmations, RTR requests, BANT/timeline checks, and contract terms ready for Qualify.',
  },
  {
    id: 'developer',
    slug: 'cbdc-agent-developer',
    name: 'Developer Agent',
    shortLabel: 'Developer',
    targetStage: 'Develop',
    roleTier: 'domain_agent',
    sourceFolders: ['Qualify', 'INBOX'],
    sourceStages: ['Qualify', 'Inbox'],
    description:
      'Identifies client submissions, hiring manager reviews, discovery calls, and requirements deep-dives ready for Develop.',
  },
  {
    id: 'solutioner',
    slug: 'cbdc-agent-solutioner',
    name: 'Solutioner Agent',
    shortLabel: 'Solutioner',
    targetStage: 'Solution',
    roleTier: 'domain_agent',
    sourceFolders: ['Develop', 'INBOX'],
    sourceStages: ['Develop', 'Inbox'],
    description:
      'Identifies scheduled interviews, technical/architecture rounds, live demos, and tailored proposal reviews ready for Solution.',
  },
  {
    id: 'prover',
    slug: 'cbdc-agent-prover',
    name: 'Prover Agent',
    shortLabel: 'Prover',
    targetStage: 'Proof',
    roleTier: 'domain_agent',
    sourceFolders: ['Solution', 'INBOX'],
    sourceStages: ['Solution', 'Inbox'],
    description:
      'Identifies final-round feedback, reference/background checks, POC validations, offers, and SOW/MSA negotiations ready for Proof.',
  },
  {
    id: 'applicant',
    slug: 'cbdc-agent-applicant',
    name: 'Applicant Agent',
    shortLabel: 'Applicant',
    targetStage: 'Applied',
    roleTier: 'domain_agent',
    sourceFolders: ['INBOX', 'Prospects'],
    sourceStages: ['Inbox', 'Prospects'],
    description:
      'Identifies direct application confirmations and ATS receipts (Workday, Greenhouse, Lever, Ashby, iCIMS, LinkedIn) and moves them to Applied.',
  },
];

const AGENTS_BY_ID = new Map(PIPELINE_AGENTS.map((a) => [a.id, a]));
const AGENT_ID_BY_STAGE = {
  Prospects: 'prospector',
  Qualify: 'qualifier',
  Develop: 'developer',
  Solution: 'solutioner',
  Proof: 'prover',
  Applied: 'applicant',
};

const VALID_STAGES = new Set([
  'Prospects',
  'Qualify',
  'Develop',
  'Solution',
  'Proof',
  'Applied',
  'Inbox',
  'General',
  'Rejected',
]);
const PIPELINE_STAGES = new Set(['Prospects', 'Qualify', 'Develop', 'Solution', 'Proof', 'Applied']);
const MOVEABLE_IMAP_STAGES = new Set(['Prospects', 'Qualify', 'Develop', 'Solution', 'Proof', 'Applied', 'Rejected']);
const VALID_ENGAGEMENT_TYPES = new Set(['FTE', 'Contract', 'C2C', '1099', 'W2', 'Advisory', 'Unknown']);
const VALID_WORK_MODES = new Set(['Remote', 'Hybrid', 'Onsite', 'Unknown']);

// Stage detection regexes
const DIGEST_SENDER_RE =
  /(jobalerts-noreply@linkedin\.com|alert@indeed\.com|noreply@glassdoor\.com|@ziprecruiter\.com|@dice\.com|@monster\.com|no-?reply.*(newsletter|digest|promo|billing|invoice|security|receipt|marketing))/i;
const DIGEST_SUBJECT_RE =
  /(job\s*alert|jobs\s+for\s+you|daily\s+digest|weekly\s+digest|new\s+jobs\s+matching|recommended\s+jobs|top\s+jobs|invoice|receipt|payment\s+confirmation|verification\s+code|security\s+alert|one-?time\s+password|password\s+reset|newsletter|unsubscribe)/i;
const REJECTION_RE =
  /(unfortunately|we\s+(have\s+)?decided\s+to\s+move\s+forward\s+with\s+other\s+candidates|not\s+moving\s+forward|position\s+has\s+been\s+filled|we\s+will\s+not\s+be\s+proceeding|thank\s+you\s+for\s+your\s+interest.{0,80}(however|unfortunately|other\s+candidates)|regret\s+to\s+inform|application\s+status.{0,40}not\s+selected)/i;

const PROOF_RE =
  /\b(offer\s+letter|verbal\s+offer|formal\s+offer|extending\s+an\s+offer|reference\s+check|provide\s+references|background\s+check|msa|sow\s+review|statement\s+of\s+work\s+sign|contract\s+execution|final\s+round\s+feedback|post[- ]?interview|pilot\s+results|poc\s+validation|onboarding\s+paperwork)\b/i;

const SOLUTION_BODY_RE =
  /\b(interview\s+(invite|invitation|scheduled|confirmation|confirmed|slot|availability|panel)|technical\s+(screen|interview|round|assessment)|architecture\s+(round|review|interview)|hiring\s+manager\s+interview|panel\s+interview|schedule\s+(an?|your)\s+interview|calendar\s+invite|zoom\.us|teams\.microsoft\.com|meet\.google\.com|calendly\.com).{0,220}(interview|role|position|panel|hiring|technical|demo|proposal)/is;
const SOLUTION_SUBJECT_RE =
  /\b(interview|technical\s+screen|panel\s+round|architecture\s+round|demo\s+invitation|proposal\s+review)\b/i;

const DEVELOP_RE =
  /\b(submitted\s+(your\s+)?(profile|resume|candidacy)|client\s+submission|forwarded\s+your\s+resume|hiring\s+manager\s+(review|wants\s+to|liked|intro)|discovery\s+(call|session|workshop)|requirements\s+(deep[- ]?dive|review)|shortlisted\s+by\s+the\s+client|recruiter\s+workspace|alignment\s+matrix)\b/i;

const QUALIFY_RE =
  /\b(right\s+to\s+represent|\brtr\b|rate\s+confirm(ation|ed)?|confirm\s+(your\s+)?(rate|availability|hourly)|agreed\s+rate|budget\s+approved|compensation\s+(range|alignment|confirmed)|bant|meddic|bill\s+rate|pay\s+rate|confirming\s+(c2c|1099|w2|fte)\s+terms|ready\s+to\s+submit\s+at)\b/i;

const APPLIED_RE =
  /\b(thank\s+you\s+for\s+applying|thanks\s+for\s+applying|application\s+(received|submitted|confirmation)|we\s+(have\s+)?received\s+your\s+application|your\s+application\s+(to|for|at)\b|successfully\s+applied)\b/i;
const ATS_SENDER_RE =
  /(@myworkday\.com|@greenhouse\.io|@lever\.co|@ashbyhq\.com|@icims\.com|@smartrecruiters\.com|jobs-noreply@linkedin\.com)/i;

const JOB_OPPORTUNITY_RE =
  /\b(job|role|position|opportunity|opening|hiring|recruiter|recruiting|talent\s+acquisition|staffing|headhunter|interview|candidate|submitted|submission|resume|cv|architect|engineer|consultant|advisor|director|vp|principal|staff\s+|lead\s+|manager|consulting\s+engagement|sow|rfp|statement\s+of\s+work)\b/i;
const OUTREACH_SIGNAL_RE =
  /\b(reaching\s+out|reached\s+out|saw\s+your\s+(profile|background|resume|linkedin)|came\s+across\s+your|are\s+you\s+(available|open|interested)|interested\s+in\s+(this|a|discussing)|let'?s\s+(connect|chat|talk|schedule)|quick\s+call|rate\s+expectation|hourly\s+rate|compensation|salary\s+range|duration\s*:|location\s*:|client\s*:|end\s+client|direct\s+client|full[- ]?time|fte|c2c|corp[- ]?to[- ]?corp|1099|w2|contract|advisory)\b/i;

function buildSystemPromptForAgent(agentId = 'all') {
  const agent = AGENTS_BY_ID.get(agentId) || AGENTS_BY_ID.get('all');
  const focusBlock =
    agent.id === 'all'
      ? `You are executing the full CloudBaud Inbox Pipeline Agent Fleet.
Evaluate each email (taking its current_folder into account) in strict precedence order:
1. "Rejected" — explicit rejection / not moving forward / position filled.
2. "Proof" (Prover Agent) — final-round feedback, reference/background checks, POC/pilot validation, verbal or written offer, MSA/SOW/contract negotiation.
3. "Solution" (Solutioner Agent) — scheduled interview, technical/architecture round, panel interview, live demo/proposal review, interview invite.
4. "Develop" (Developer Agent) — client submission confirmed, hiring manager review/intro, discovery call, requirements deep-dive, shortlisted.
5. "Qualify" (Qualifier Agent) — RTR (Right to Represent), rate/comp/budget confirmed, BANT/timeline, bill/pay rate confirmation, ready to submit.
6. "Applied" (Applicant Agent) — direct application confirmation / ATS receipt ("thank you for applying", "application received").
7. "Prospects" (Prospector Agent) — genuine job, recruiter outreach, staffing inquiry, or consulting/advisory opportunity (FTE, Contract, C2C, 1099, W2, Advisory).
8. "Inbox" — automated job-board digests (LinkedIn Job Alerts, Indeed Daily Digest, Glassdoor/Dice/ZipRecruiter blasts), newsletters, marketing, invoices, receipts, security alerts, OTP codes, non-job mail.`
      : `You are executing the **${agent.name}** (\`${agent.slug}\`).
Target namesake folder: **${agent.targetStage}**.
Mission: ${agent.description}
- If the email is an explicit rejection, set recommended_stage = "Rejected".
- If the email matches ${agent.name}'s criteria for **${agent.targetStage}**, set recommended_stage = "${agent.targetStage}" and agent_id = "${agent.id}".
- Otherwise keep it in its current_folder stage (or "Inbox" if current_folder is INBOX).`;

  return `${focusBlock}

Return ONLY valid JSON with shape:
{
  "results": [
    {
      "id": "<exact input id>",
      "folder": "<exact input folder>",
      "agent_id": "prospector" | "qualifier" | "developer" | "solutioner" | "prover" | "applicant" | "all",
      "is_prospect": true | false,
      "recommended_stage": "Prospects" | "Qualify" | "Develop" | "Solution" | "Proof" | "Applied" | "Inbox" | "Rejected",
      "confidence": 0-100,
      "fit_score": 0-100,
      "company": "<company or staffing firm name, or Unknown>",
      "role": "<job/engagement title, or empty string>",
      "engagement_type": "FTE" | "Contract" | "C2C" | "1099" | "W2" | "Advisory" | "Unknown",
      "work_mode": "Remote" | "Hybrid" | "Onsite" | "Unknown",
      "rate_or_comp": "<extracted rate/salary or empty string>",
      "reason": "<concise 1-sentence rationale>"
    }
  ]
}
Include exactly one result per input email with the exact matching id and folder.`;
}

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
    appSlug: String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase(),
    appDomain: String(env.APP_DOMAIN || env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase(),
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '').trim().replace(/\/$/, ''),
    hubKey: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '').trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
    resendKey: String(env.RESEND_API_KEY || '').trim(),
    geminiKey: String(env.GEMINI_API_KEY || env.GOOGLE_AI_API_KEY || '').trim(),
    geminiModel: String(env.GEMINI_MODEL || 'gemini-flash-latest').trim() || 'gemini-flash-latest',
    ollamaBaseUrl: String(env.OLLAMA_BASE_URL || env.VITE_OLLAMA_BASE_URL || 'http://127.0.0.1:11434')
      .trim()
      .replace(/\/$/, ''),
    ollamaModel: String(env.OLLAMA_MODEL || 'qwen2.5:7b').trim() || 'qwen2.5:7b',
  };
}

function spokeHeaders(spokeKey, write = false, prefer = 'return=representation') {
  const headers = {
    apikey: spokeKey,
    'Accept-Profile': 'saas',
  };
  if (!String(spokeKey || '').startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${spokeKey}`;
  }
  if (write) {
    headers['Content-Profile'] = 'saas';
    headers['Content-Type'] = 'application/json';
    headers.Prefer = prefer;
  }
  return headers;
}

function sha256Hex(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

function sanitizeSlugPart(raw) {
  return (
    String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'default'
  );
}

function bareEmail(raw) {
  const s = String(raw || '').trim();
  const match = s.match(/<([^>]+)>/);
  return (match ? match[1] : s).trim().toLowerCase();
}

function senderName(raw) {
  const s = String(raw || '').trim();
  const match = s.match(/^([^<]+)</);
  if (match) return match[1].replace(/^["']|["']$/g, '').trim();
  return '';
}

function htmlToPlainText(html = '') {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeFolderToStage(folderRaw = 'INBOX') {
  const clean = String(folderRaw || 'INBOX').trim();
  const parts = clean.split(/[./]/);
  const tail = String(parts[parts.length - 1] || clean).trim().toLowerCase();
  if (tail === 'inbox' || tail === 'general') return 'Inbox';
  if (tail === 'prospects' || tail === 'prospect') return 'Prospects';
  if (tail === 'qualify') return 'Qualify';
  if (tail === 'develop') return 'Develop';
  if (tail === 'solution') return 'Solution';
  if (tail === 'proof') return 'Proof';
  if (tail === 'applied') return 'Applied';
  if (tail === 'rejected') return 'Rejected';
  return 'Inbox';
}

function stageTimestamps(stage, now = new Date().toISOString()) {
  if (stage === 'Qualify') return { qualified_at: now, price_agreed_at: now };
  if (stage === 'Develop') return { developed_at: now };
  if (stage === 'Solution') return { solution_at: now, interview_scheduled_at: now };
  if (stage === 'Proof') return { proof_at: now, interview_conducted_at: now };
  if (stage === 'Applied') return { applied_at: now };
  if (stage === 'Rejected') return { rejected_at: now };
  return {};
}

function agentMetaForStage(stage, fallbackAgentId = 'all') {
  const mappedId = AGENT_ID_BY_STAGE[stage];
  if (mappedId && AGENTS_BY_ID.has(mappedId)) return AGENTS_BY_ID.get(mappedId);
  return AGENTS_BY_ID.get(fallbackAgentId) || AGENTS_BY_ID.get('all');
}

async function verifyHubCaller(headers, cfg) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };

  const res = await fetch(`${cfg.hubUrl}/auth/v1/user`, {
    headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { ok: false, status: 401, error: `Invalid or expired Hub session (HTTP ${res.status}).` };
  const user = await res.json();
  const email = String(user?.email || '').trim().toLowerCase();
  if (!email) return { ok: false, status: 401, error: 'Hub session user has no email.' };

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
      body: JSON.stringify({ p_app_slug: cfg.appSlug }),
    });
    if (rpcRes.ok) {
      const parsed = await rpcRes.json();
      if (Array.isArray(parsed)) roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
    }
  } catch {
    /* fallback below */
  }

  if (roles.length === 0) {
    if (email === `admin@${cfg.appDomain}`) roles = ['app_admin'];
    else if (email === 'admin@synolic.tech') roles = ['sys_admin'];
  }

  const viewAsRole = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
  const realIsAdmin = roles.some((r) => ADMIN_ROLES.has(r));
  const isAdmin = viewAsRole ? realIsAdmin && ADMIN_ROLES.has(viewAsRole) : realIsAdmin;

  return { ok: true, userId: user.id || null, email, roles, isAdmin };
}

async function upsertSpokeEntity(cfg, { entity_type, slug, name, data, created_by = null }) {
  if (!cfg.spokeUrl || !cfg.spokeKey) {
    throw new Error('CloudBaud Spoke credentials are not configured on the server.');
  }
  const existingQs = `select=id,data&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.${encodeURIComponent(entity_type)}&slug=eq.${encodeURIComponent(slug)}&limit=1`;
  let existingData = {};
  try {
    const getRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${existingQs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (getRes.ok) {
      const rows = await getRes.json();
      if (rows?.[0]?.data && typeof rows[0].data === 'object') {
        existingData = rows[0].data;
      }
    }
  } catch {
    /* proceed with fresh data */
  }

  const mergedData = { ...existingData, ...(data || {}) };
  const rowPayload = {
    app_slug: cfg.appSlug,
    entity_type,
    slug,
    name: String(name || slug).slice(0, 500),
    is_active: true,
    data: mergedData,
    updated_at: new Date().toISOString(),
    ...(created_by ? { created_by } : {}),
  };

  const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
    body: JSON.stringify(rowPayload),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Spoke upsert ${entity_type}/${slug} failed (HTTP ${res.status}): ${txt.slice(0, 200)}`);
  }
  const rows = await res.json();
  return rows?.[0] || null;
}

async function fetchSpokeEntityBySlug(cfg, entity_type, slug) {
  if (!cfg.spokeUrl || !cfg.spokeKey) return null;
  try {
    const qs = `select=id,slug,name,data&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.${encodeURIComponent(entity_type)}&slug=eq.${encodeURIComponent(slug)}&limit=1`;
    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (!res.ok) return null;
    const rows = await res.json();
    return rows?.[0] || null;
  } catch {
    return null;
  }
}

async function appendSpokeEvent(cfg, { entityId = null, entityType, entitySlug, eventType, actor, payload = {} }) {
  if (!cfg.spokeUrl || !cfg.spokeKey) return;
  try {
    const runId = new Date().toISOString();
    const operationKey = sha256Hex(`synolic|operation|v1|${cfg.appDomain}|${entityType}|${eventType}|${entitySlug}`).slice(0, 32);
    const attemptKey = sha256Hex(`synolic|attempt|v1|${runId}|${operationKey}|1`).slice(0, 32);
    const eventKey = sha256Hex(`synolic|event|v1|${runId}|${operationKey}|${eventType}|1`).slice(0, 32);

    await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
      body: JSON.stringify({
        app_slug: cfg.appSlug,
        entity_id: entityId,
        entity_type: entityType,
        entity_slug: entitySlug,
        event_type: eventType,
        actor: actor || ORCHESTRATOR_SLUG,
        payload: {
          kind: 'agent_audit',
          agent_slug: entitySlug,
          app_domain: cfg.appDomain,
          operation_key: operationKey,
          attempt_key: attemptKey,
          event_key: eventKey,
          timestamp: runId,
          ...payload,
        },
      }),
    });
  } catch {
    // Non-fatal audit append
  }
}

let fleetRegisteredOnce = false;
async function ensurePipelineFleetRegistered(cfg, ownerEmail) {
  if (fleetRegisteredOnce || !cfg.spokeUrl || !cfg.spokeKey) return;
  try {
    const slugList = PIPELINE_AGENTS.map((a) => `"${a.slug}"`).join(',');
    const qs = `select=slug&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.${AGENT_TYPE}&slug=in.(${encodeURIComponent(slugList)})`;
    const check = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    const existingSlugs = new Set();
    if (check.ok) {
      const rows = await check.json();
      for (const r of rows || []) existingSlugs.add(r.slug);
    }

    for (const agent of PIPELINE_AGENTS) {
      if (existingSlugs.has(agent.slug)) continue;
      await upsertSpokeEntity(cfg, {
        entity_type: AGENT_TYPE,
        slug: agent.slug,
        name: agent.name,
        data: {
          agent_name: agent.name,
          agent_id: agent.id,
          repo_name: 'cloudbaud.com',
          app_slug_ref: cfg.appSlug,
          domain: 'Talent & Recruiting',
          department: 'Unified Inbox',
          category: agent.id === 'all' ? 'Pipeline Orchestrator' : 'Pipeline Stage Agent',
          role_tier: agent.roleTier,
          target_stage: agent.targetStage,
          source_folders: agent.sourceFolders,
          runtime: 'netlify_function',
          model_provider: 'gemini/ollama/rules',
          model_name: 'hybrid-routed',
          file_path: '.agent/agents/job_prospect_agent.md',
          endpoint: '/api/job-agent',
          status: 'ACTIVE',
          owner: ownerEmail || 'jish.nath@cloudbaud.com',
          description: agent.description,
          guardrails: [
            'human_approval_required',
            'read_only_scan_preserves_unseen',
            'append_only_events',
            'idempotent_upserts',
          ],
        },
      });
    }
    fleetRegisteredOnce = true;
  } catch {
    // Best effort only
  }
}

async function loadExistingTriageMap(cfg) {
  const map = new Map();
  if (!cfg.spokeUrl || !cfg.spokeKey) return map;
  try {
    const qs = `select=data&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.${TRIAGE_TYPE}&is_active=eq.true&limit=1000`;
    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (!res.ok) return map;
    const rows = await res.json();
    for (const row of rows || []) {
      const d = row?.data;
      if (!d || typeof d !== 'object') continue;
      if (d.triage_key) map.set(String(d.triage_key), d);
      if (d.provider === 'hostinger' && d.email_id) {
        const mb = d.mailbox || 'default';
        const fld = d.folder || 'INBOX';
        map.set(`hostinger:${mb}:${fld}:${d.email_id}`, d);
        if (fld.toUpperCase() === 'INBOX') {
          map.set(`hostinger:${mb}:${d.email_id}`, d);
        }
      } else if (d.email_id && !d.provider) {
        map.set(String(d.email_id), d);
      }
    }
  } catch {
    /* ignore */
  }
  return map;
}

// ---------------------------------------------------------------- extraction & rules

function extractEngagementType(text = '') {
  if (/\b(c2c|corp[- ]?to[- ]?corp|corp2corp)\b/i.test(text)) return 'C2C';
  if (/\b1099\b/i.test(text)) return '1099';
  if (/\bw-?2\b/i.test(text)) return 'W2';
  if (/\b(advisory|fractional|retainer)\b/i.test(text)) return 'Advisory';
  if (/\b(contract|contractor|sow|consulting\s+engagement|hourly\s+rate)\b/i.test(text)) return 'Contract';
  if (/\b(full[- ]?time|fte|permanent|direct\s+hire|salaried|base\s+salary)\b/i.test(text)) return 'FTE';
  return 'Unknown';
}

function extractWorkMode(text = '') {
  if (/\b(fully\s+remote|100%\s*remote|remote[- ]?first|work\s+from\s+home|wfh|\bremote\b)\b/i.test(text)) {
    return /\bhybrid\b/i.test(text) ? 'Hybrid' : 'Remote';
  }
  if (/\bhybrid\b/i.test(text)) return 'Hybrid';
  if (/\b(on[- ]?site|onsite|in[- ]?office|in[- ]?person)\b/i.test(text)) return 'Onsite';
  return 'Unknown';
}

function extractRateOrComp(text = '') {
  const m = String(text).match(/\$\s*\d{2,3}(?:,\d{3})*(?:\s*[-–to]+\s*\$?\d{2,3}(?:,\d{3})*)?(?:\s*(?:\/|\s*per\s*)?(?:hr|hour|hourly|yr|year|annual|k)\b)?/i);
  return m ? m[0].replace(/\s+/g, ' ').trim().slice(0, 60) : '';
}

function extractCompanyGuess(fromRaw = '', subject = '') {
  const sName = senderName(fromRaw);
  const email = bareEmail(fromRaw);
  const domain = email.split('@')[1] || '';
  const genericDomains = /^(gmail|yahoo|outlook|hotmail|icloud|protonmail|aol)\.com$/i;
  if (domain && !genericDomains.test(domain)) {
    const base = domain.split('.')[0];
    if (base && base.length >= 2) {
      return base.charAt(0).toUpperCase() + base.slice(1);
    }
  }
  const subjPart = String(subject).split(/[-–|•]/)[0]?.trim();
  if (subjPart && subjPart.length >= 2 && subjPart.length <= 50 && !/^(re|fwd):/i.test(subjPart)) {
    return subjPart;
  }
  return sName || 'Unknown';
}

function extractRoleGuess(subject = '') {
  return String(subject || '')
    .replace(/^(re|fwd|fw)\s*:\s*/gi, '')
    .trim()
    .slice(0, 120);
}

function computeFitScore(combined, work_mode, rate_or_comp, engagement_type, base = 55) {
  let fit = base;
  if (/(architect|principal|staff|director|vp|head of|lead|ai|genai|llm|data|cloud|azure|fabric|databricks|platform)/i.test(combined)) {
    fit += 22;
  }
  if (work_mode === 'Remote') fit += 10;
  if (rate_or_comp) fit += 8;
  if (engagement_type !== 'Unknown') fit += 5;
  return Math.min(98, fit);
}

export function classifyEmailForAgentByRules(email = {}, agentId = 'all') {
  const activeAgent = AGENTS_BY_ID.get(agentId) || AGENTS_BY_ID.get('all');
  const from = String(email.from || '');
  const subject = String(email.subject || '');
  const body = String(email.text || email.body || email.snippet || '');
  const folder = String(email.folder || 'INBOX').trim() || 'INBOX';
  const currentStage = String(email.current_stage || normalizeFolderToStage(folder));
  const fromAddr = bareEmail(from);
  const combined = `${subject}\n${body}`;

  const company = extractCompanyGuess(from, subject);
  const role = extractRoleGuess(subject);
  const engagement_type = extractEngagementType(combined);
  const work_mode = extractWorkMode(combined);
  const rate_or_comp = extractRateOrComp(combined);
  const fit = computeFitScore(combined, work_mode, rate_or_comp, engagement_type);

  const buildResult = ({
    recommended_stage,
    resolved_agent_id,
    confidence,
    fit_score = fit,
    roleValue = role,
    engagementValue = engagement_type,
    workModeValue = work_mode,
    rateValue = rate_or_comp,
    reason,
  }) => {
    const agentObj = AGENTS_BY_ID.get(resolved_agent_id) || agentMetaForStage(recommended_stage, activeAgent.id);
    const shouldMove =
      recommended_stage !== 'Inbox' &&
      recommended_stage.toLowerCase() !== currentStage.toLowerCase();
    const isProspect = PIPELINE_STAGES.has(recommended_stage);
    return {
      id: String(email.id || ''),
      folder,
      current_stage: currentStage,
      agent_id: agentObj.id,
      agent_name: agentObj.name,
      agent_slug: agentObj.slug,
      is_prospect: isProspect,
      should_move: shouldMove,
      recommended_stage,
      confidence,
      fit_score: isProspect ? fit_score : 0,
      company,
      role: isProspect || recommended_stage === 'Rejected' ? roleValue : '',
      engagement_type: isProspect || recommended_stage === 'Rejected' ? engagementValue : 'Unknown',
      work_mode: isProspect || recommended_stage === 'Rejected' ? workModeValue : 'Unknown',
      rate_or_comp: isProspect || recommended_stage === 'Rejected' ? rateValue : '',
      reason,
    };
  };

  // 1. Automated digests, invoices, security alerts, newsletters (never pipeline opportunities)
  if (DIGEST_SENDER_RE.test(fromAddr) || (DIGEST_SUBJECT_RE.test(subject) && !APPLIED_RE.test(combined))) {
    return buildResult({
      recommended_stage: currentStage === 'Inbox' ? 'Inbox' : currentStage,
      resolved_agent_id: activeAgent.id === 'all' ? 'prospector' : activeAgent.id,
      confidence: 88,
      fit_score: 0,
      roleValue: '',
      engagementValue: 'Unknown',
      workModeValue: 'Unknown',
      rateValue: '',
      reason: 'Filtered out automated job alert, digest, receipt, or newsletter.',
    });
  }

  // 2. Explicit rejections (always detected across all agents)
  if (REJECTION_RE.test(combined)) {
    return buildResult({
      recommended_stage: 'Rejected',
      resolved_agent_id: activeAgent.id === 'all' ? 'all' : activeAgent.id,
      confidence: 87,
      fit_score: 0,
      reason: 'Detected application status rejection notice.',
    });
  }

  // Stage predicates
  const matchProof = PROOF_RE.test(combined);
  const matchSolution = SOLUTION_BODY_RE.test(combined) || SOLUTION_SUBJECT_RE.test(subject);
  const matchDevelop = DEVELOP_RE.test(combined);
  const matchQualify = QUALIFY_RE.test(combined);
  const matchApplied = APPLIED_RE.test(combined) || (ATS_SENDER_RE.test(fromAddr) && /\bapplication\b/i.test(combined));
  const hasJobTerm = JOB_OPPORTUNITY_RE.test(combined);
  const hasOutreach = OUTREACH_SIGNAL_RE.test(combined);
  const isPersonalOrDirect = !/no-?reply|donotreply|notifications?@/i.test(fromAddr);
  const matchProspect =
    (hasJobTerm && hasOutreach && isPersonalOrDirect) ||
    (JOB_OPPORTUNITY_RE.test(subject) && isPersonalOrDirect && (engagement_type !== 'Unknown' || Boolean(rate_or_comp)));

  const detailsSuffix = [
    engagement_type !== 'Unknown' ? engagement_type : '',
    work_mode !== 'Unknown' ? work_mode : '',
    rate_or_comp || '',
  ]
    .filter(Boolean)
    .join(', ');

  if (activeAgent.id === 'prover' || (activeAgent.id === 'all' && matchProof)) {
    if (matchProof) {
      return buildResult({
        recommended_stage: 'Proof',
        resolved_agent_id: 'prover',
        confidence: 88,
        fit_score: Math.max(fit, 85),
        reason: `Prover match: final-round, reference/background check, POC, offer, or SOW/MSA signal${detailsSuffix ? ` (${detailsSuffix})` : ''}.`,
      });
    }
  }

  if (activeAgent.id === 'solutioner' || (activeAgent.id === 'all' && matchSolution)) {
    if (matchSolution) {
      return buildResult({
        recommended_stage: 'Solution',
        resolved_agent_id: 'solutioner',
        confidence: 86,
        fit_score: Math.max(fit, 80),
        reason: `Solutioner match: scheduled interview, technical round, panel, or demo invite${detailsSuffix ? ` (${detailsSuffix})` : ''}.`,
      });
    }
  }

  if (activeAgent.id === 'developer' || (activeAgent.id === 'all' && matchDevelop)) {
    if (matchDevelop) {
      return buildResult({
        recommended_stage: 'Develop',
        resolved_agent_id: 'developer',
        confidence: 83,
        fit_score: Math.max(fit, 75),
        reason: `Developer match: client submission, hiring manager review, or discovery session${detailsSuffix ? ` (${detailsSuffix})` : ''}.`,
      });
    }
  }

  if (activeAgent.id === 'qualifier' || (activeAgent.id === 'all' && matchQualify)) {
    if (matchQualify) {
      return buildResult({
        recommended_stage: 'Qualify',
        resolved_agent_id: 'qualifier',
        confidence: 84,
        fit_score: Math.max(fit, 72),
        reason: `Qualifier match: RTR, rate/compensation confirmation, or BANT/term alignment${detailsSuffix ? ` (${detailsSuffix})` : ''}.`,
      });
    }
  }

  if (activeAgent.id === 'applicant' || (activeAgent.id === 'all' && matchApplied)) {
    if (matchApplied) {
      return buildResult({
        recommended_stage: 'Applied',
        resolved_agent_id: 'applicant',
        confidence: 89,
        fit_score: Math.max(fit, 65),
        reason: 'Applicant match: direct job application confirmation or ATS receipt.',
      });
    }
  }

  if (activeAgent.id === 'prospector' || (activeAgent.id === 'all' && matchProspect)) {
    if (matchProspect) {
      return buildResult({
        recommended_stage: 'Prospects',
        resolved_agent_id: 'prospector',
        confidence: Math.min(90, 68 + (hasOutreach ? 12 : 0) + (rate_or_comp ? 6 : 0)),
        reason: `Prospector match: direct job/recruiter outreach${detailsSuffix ? ` (${detailsSuffix})` : ''}.`,
      });
    }
  }

  // No match for active agent: stay in current folder with should_move = false
  return buildResult({
    recommended_stage: currentStage,
    resolved_agent_id: activeAgent.id === 'all' ? 'prospector' : activeAgent.id,
    confidence: 62,
    reason:
      activeAgent.id === 'all'
        ? 'No pipeline stage transition signals detected.'
        : `No ${activeAgent.targetStage} transition signals detected; keep in ${currentStage}.`,
  });
}

// Backward-compatible export used by existing smoke checks/callers
export function classifyEmailByRules(email = {}) {
  return classifyEmailForAgentByRules(email, 'prospector');
}

function clampScore(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function parseJsonObjectFromText(rawText = '') {
  const clean = String(rawText || '').trim();
  if (!clean) return null;
  try {
    return JSON.parse(clean);
  } catch {
    const fenced = clean.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch {
        /* continue */
      }
    }
    const start = clean.indexOf('{');
    const end = clean.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(clean.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function sanitizeResult(raw, fallback, agentId = 'all') {
  const r = raw && typeof raw === 'object' ? raw : {};
  const activeAgent = AGENTS_BY_ID.get(agentId) || AGENTS_BY_ID.get('all');
  const currentStage = fallback.current_stage || 'Inbox';

  let stage = String(r.recommended_stage || '').trim();
  if (!VALID_STAGES.has(stage)) {
    stage = fallback.recommended_stage || currentStage;
  }
  if (stage === 'General') stage = 'Inbox';

  // If running a specific stage agent, disallow jumping to an unrelated pipeline stage (allow Rejected or stay).
  if (activeAgent.id !== 'all' && stage !== activeAgent.targetStage && stage !== 'Rejected' && stage !== currentStage) {
    stage = currentStage;
  }

  const isProspect = PIPELINE_STAGES.has(stage);
  const shouldMove = stage !== 'Inbox' && stage.toLowerCase() !== currentStage.toLowerCase();

  let resolvedAgentId = String(r.agent_id || '').trim().toLowerCase();
  if (!AGENTS_BY_ID.has(resolvedAgentId) || (resolvedAgentId === 'all' && AGENT_ID_BY_STAGE[stage])) {
    resolvedAgentId = AGENT_ID_BY_STAGE[stage] || fallback.agent_id || activeAgent.id;
  }
  if (activeAgent.id !== 'all') {
    resolvedAgentId = activeAgent.id;
  }
  const agentObj = AGENTS_BY_ID.get(resolvedAgentId) || activeAgent;

  const engagementType = VALID_ENGAGEMENT_TYPES.has(String(r.engagement_type || '').trim())
    ? String(r.engagement_type).trim()
    : fallback.engagement_type;
  const workMode = VALID_WORK_MODES.has(String(r.work_mode || '').trim())
    ? String(r.work_mode).trim()
    : fallback.work_mode;

  return {
    id: String(fallback.id),
    folder: fallback.folder,
    current_stage: currentStage,
    agent_id: agentObj.id,
    agent_name: agentObj.name,
    agent_slug: agentObj.slug,
    is_prospect: isProspect,
    should_move: shouldMove,
    recommended_stage: stage,
    confidence: clampScore(r.confidence, fallback.confidence),
    fit_score: clampScore(r.fit_score, isProspect ? fallback.fit_score : 0),
    company: String(r.company || fallback.company || 'Unknown').trim().slice(0, 120),
    role: String(r.role !== undefined && r.role !== null ? r.role : fallback.role || '').trim().slice(0, 180),
    engagement_type: engagementType,
    work_mode: workMode,
    rate_or_comp: String(r.rate_or_comp || fallback.rate_or_comp || '').trim().slice(0, 80),
    reason: String(r.reason || fallback.reason || '').trim().slice(0, 260),
  };
}

function buildUserPromptForBatch(batch) {
  const payload = batch.map((e) => ({
    id: String(e.id),
    folder: e.folder || 'INBOX',
    current_stage: e.current_stage || normalizeFolderToStage(e.folder),
    from: String(e.from || '').slice(0, 160),
    subject: String(e.subject || '').slice(0, 240),
    date: e.created_at || '',
    body: String(e.text || e.snippet || '').slice(0, 2200),
  }));
  return `Classify these ${payload.length} emails:\n${JSON.stringify(payload, null, 2)}`;
}

async function classifyBatchWithGemini(batch, { apiKey, model, systemPrompt }) {
  const candidates = [String(model || 'gemini-flash-latest').trim() || 'gemini-flash-latest'];
  for (const fallback of ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-lite-latest']) {
    if (!candidates.includes(fallback)) candidates.push(fallback);
  }

  const userPrompt = buildUserPromptForBatch(batch);
  let lastError = null;

  for (let i = 0; i < candidates.length; i++) {
    const targetModel = candidates[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      targetModel
    )}:generateContent`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 2600,
          responseMimeType: 'application/json',
        },
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      lastError = new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 180)}`);
      if ((res.status === 404 || res.status === 503) && i < candidates.length - 1) continue;
      throw lastError;
    }

    const json = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('').trim()
      : '';
    const parsed = parseJsonObjectFromText(text);
    const results = Array.isArray(parsed?.results) ? parsed.results : Array.isArray(parsed) ? parsed : null;
    if (!results) throw new Error('Gemini did not return valid classification JSON.');
    return { results, model: targetModel };
  }

  throw lastError || new Error('Gemini classification failed.');
}

async function classifyBatchWithOllama(batch, { baseUrl, model, systemPrompt }) {
  const userPrompt = buildUserPromptForBatch(batch);
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      format: 'json',
      options: { temperature: 0.1 },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) {
    throw new Error(`Ollama HTTP ${res.status}`);
  }
  const json = await res.json();
  const parsed = parseJsonObjectFromText(json?.message?.content || '');
  const results = Array.isArray(parsed?.results) ? parsed.results : Array.isArray(parsed) ? parsed : null;
  if (!results) throw new Error('Ollama did not return valid classification JSON.');
  return { results, model };
}

async function classifyEmailsHybrid(emails, cfg, agentId = 'all') {
  const systemPrompt = buildSystemPromptForAgent(agentId);
  const out = [];
  let engine = 'rules';
  let activeModel = 'deterministic-rules-v1';
  let fallbackUsed = false;

  const batchSize = 6;
  for (let i = 0; i < emails.length; i += batchSize) {
    const batch = emails.slice(i, i + batchSize);
    const fallbacksByKey = new Map(
      batch.map((e) => [`${e.folder || 'INBOX'}:${e.id}`, classifyEmailForAgentByRules(e, agentId)])
    );
    let batchResults = null;

    if (cfg.geminiKey) {
      try {
        const res = await classifyBatchWithGemini(batch, {
          apiKey: cfg.geminiKey,
          model: cfg.geminiModel,
          systemPrompt,
        });
        batchResults = res.results;
        engine = 'gemini';
        activeModel = res.model;
      } catch {
        fallbackUsed = true;
      }
    }

    if (!batchResults && cfg.ollamaBaseUrl) {
      try {
        const res = await classifyBatchWithOllama(batch, {
          baseUrl: cfg.ollamaBaseUrl,
          model: cfg.ollamaModel,
          systemPrompt,
        });
        batchResults = res.results;
        engine = 'ollama';
        activeModel = res.model;
        if (cfg.geminiKey) fallbackUsed = true;
      } catch {
        fallbackUsed = true;
      }
    }

    if (!batchResults) {
      if (engine !== 'gemini' && engine !== 'ollama') {
        engine = 'rules';
        activeModel = 'deterministic-rules-v1';
      }
      fallbackUsed = true;
      for (const e of batch) {
        out.push(fallbacksByKey.get(`${e.folder || 'INBOX'}:${e.id}`));
      }
      continue;
    }

    const byKey = new Map();
    const byId = new Map();
    for (const r of batchResults) {
      if (!r || typeof r !== 'object') continue;
      if (r.folder) byKey.set(`${r.folder}:${r.id}`, r);
      byId.set(String(r.id || ''), r);
    }
    for (const e of batch) {
      const k = `${e.folder || 'INBOX'}:${e.id}`;
      const fb = fallbacksByKey.get(k);
      const hit = byKey.get(k) || byId.get(String(e.id));
      out.push(sanitizeResult(hit, fb, agentId));
    }
  }

  return { results: out, engine, model: activeModel, fallbackUsed };
}

// ---------------------------------------------------------------- resend helper

async function resendFetch(cfg, path) {
  const res = await fetch(`${RESEND_API}${path}`, {
    headers: { Authorization: `Bearer ${cfg.resendKey}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Resend ${path} failed (HTTP ${res.status}): ${txt.slice(0, 160)}`);
  }
  return res.json();
}

// ---------------------------------------------------------------- HITL qualifying email & resume drafting

function sanitizeRecruiterCopy(text = '') {
  return String(text || '')
    .replace(/\b(?:tailored|customized|custom)\s+(2-page\s+|executive\s+)?resume\b/gi, (_, mod = '') =>
      mod ? `${mod.trim()} resume` : 'resume'
    )
    .replace(/\btailor(?:ed|ing)?\s+(?:my\s+)?resume\b/gi, 'my 2-page resume')
    .replace(/\b(?:tailored|customized)\s+(?:for|to)\s+(?:this|the|your)\s+role\b/gi, 'aligned with this role')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function sanitizeFilenamePart(raw = '') {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
}

function buildSuggestedResumeFilename(profile = {}, roleTitle = '', company = '') {
  const namePart = sanitizeFilenamePart(profile?.full_name || profile?.name || 'Candidate') || 'Candidate';
  const rolePart = sanitizeFilenamePart(roleTitle || 'Executive_Architect');
  const companyPart = sanitizeFilenamePart(company && company !== 'Unknown' ? company : '');
  const parts = [namePart, rolePart, companyPart].filter(Boolean);
  return `${parts.join('_').slice(0, 66)}.pdf`;
}

function extractMatchingKeywords(text = '') {
  const catalog = [
    'Enterprise Architecture',
    'AI & GenAI Platforms',
    'Agentic AI',
    'RAG & LLM Orchestration',
    'Azure OpenAI',
    'Microsoft Fabric',
    'Databricks',
    'Azure Data & Cloud',
    'Snowflake',
    'Data Governance',
    'Zero-Trust Security',
    'HIPAA / Regulated Compliance',
    'DevSecOps & CI/CD',
    'Kubernetes / AKS',
    'API & Microservices',
    'Python & TypeScript',
    'Copilot Studio',
    'Azure AI Foundry',
    'MCP / Tool Calling',
    'Cloud FinOps & Reliability',
  ];
  const hay = String(text || '').toLowerCase();
  const matched = [];
  for (const term of catalog) {
    const tokens = term
      .toLowerCase()
      .replace(/[&/(),]+/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !['and', 'the', 'for'].includes(t));
    if (tokens.some((tok) => hay.includes(tok))) {
      matched.push(term);
    }
  }
  const defaults = [
    'Enterprise Architecture',
    'AI & GenAI Platforms',
    'Azure Data & Cloud',
    'Microsoft Fabric',
    'Data Governance',
    'API & Microservices',
    'DevSecOps & CI/CD',
    'Zero-Trust Security',
    'Python & TypeScript',
    'Cloud FinOps & Reliability',
  ];
  for (const d of defaults) {
    if (!matched.includes(d)) matched.push(d);
    if (matched.length >= 12) break;
  }
  return matched.slice(0, 12);
}

function extractFactualContextFromApplications(existingApplications = []) {
  const highlights = [];
  const experience = [];
  const education = [];
  const seenExp = new Set();
  const seenEdu = new Set();
  const seenHl = new Set();

  for (const row of Array.isArray(existingApplications) ? existingApplications : []) {
    const d = row?.data && typeof row.data === 'object' ? row.data : row || {};
    if (Array.isArray(d.highlights)) {
      for (const h of d.highlights) {
        const text =
          typeof h === 'string'
            ? h.trim()
            : [h?.area, h?.detail].filter(Boolean).join(': ').trim();
        if (text && !seenHl.has(text)) {
          seenHl.add(text);
          highlights.push(sanitizeRecruiterCopy(text));
        }
      }
    }
    if (Array.isArray(d.experience)) {
      for (const exp of d.experience) {
        if (!exp || typeof exp !== 'object') continue;
        const key = `${exp.company || ''}|${exp.title || ''}|${exp.period || ''}`.toLowerCase();
        if (!exp.company && !exp.title) continue;
        if (seenExp.has(key)) continue;
        seenExp.add(key);
        experience.push({
          company: String(exp.company || '').trim(),
          title: String(exp.title || '').trim(),
          period: String(exp.period || '').trim(),
          location: String(exp.location || '').trim(),
          bullets: (Array.isArray(exp.bullets) ? exp.bullets : [])
            .map((b) => sanitizeRecruiterCopy(String(b || '').trim()))
            .filter(Boolean)
            .slice(0, 5),
        });
      }
    }
    const eduList = d.education_and_certs || d.certifications || d.education || [];
    if (Array.isArray(eduList)) {
      for (const item of eduList) {
        const txt =
          typeof item === 'string'
            ? item.trim()
            : [item?.degree || item?.name, item?.institution || item?.issuer, item?.year]
                .filter(Boolean)
                .join(' — ')
                .trim();
        if (txt && !seenEdu.has(txt)) {
          seenEdu.add(txt);
          education.push(txt);
        }
      }
    }
  }
  return { highlights, experience, education };
}

export function buildQualifyingDraftFallback({ email = {}, profile = {}, existingApplications = [] }) {
  const fromRaw = String(email.from || '');
  const replyToArr = Array.isArray(email.reply_to) ? email.reply_to : [];
  const recruiterEmail = bareEmail(replyToArr[0] || fromRaw);
  const recruiterName = senderName(fromRaw) || '';
  const rawSubject = String(email.subject || '').trim();
  const body = String(email.text || email.body || email.snippet || '');
  const company = String(email.company || '').trim() || extractCompanyGuess(fromRaw, rawSubject);
  const roleTitle = String(email.role || '').trim() || extractRoleGuess(rawSubject) || 'Principal Architect';
  const subject = rawSubject
    ? /^re:/i.test(rawSubject)
      ? rawSubject
      : `Re: ${rawSubject}`
    : `${profile?.full_name || 'Candidate'} — ${roleTitle}${company && company !== 'Unknown' ? ` (${company})` : ''}`;

  const workMode = extractWorkMode(`${rawSubject}\n${body}`);
  const rateOrComp = extractRateOrComp(`${rawSubject}\n${body}`);
  const engagementType = extractEngagementType(`${rawSubject}\n${body}`);
  const competencies = extractMatchingKeywords(`${rawSubject}\n${body}`);
  const appCtx = extractFactualContextFromApplications(existingApplications);

  const companyPhrase = company && company !== 'Unknown' ? ` at ${company}` : '';
  const detailNotes = [
    engagementType !== 'Unknown' ? `${engagementType} engagement` : '',
    workMode !== 'Unknown' ? `${workMode}` : '',
    rateOrComp ? `stated range ${rateOrComp}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const opening = sanitizeRecruiterCopy(
    `Thank you for reaching out regarding the ${roleTitle} opportunity${companyPhrase}. I am interested in learning more and have attached my 2-page Executive Resume for your review.`
  );
  const alignment = sanitizeRecruiterCopy(
    `My background centers on ${competencies.slice(0, 4).join(', ')} — partnering with platform, data, security, and engineering leaders to move complex enterprise and AI initiatives cleanly into production.`
  );
  const closingParts = [];
  if (detailNotes) {
    closingParts.push(`I noted the opportunity details (${detailNotes}) and would be glad to confirm alignment on scope, timeline, and rate expectations.`);
  } else {
    closingParts.push('I would be happy to confirm scope, timeline, work arrangement, and compensation expectations during a brief call.');
  }
  closingParts.push('Please let me know a couple of times that work well for you this week.');
  const closing = sanitizeRecruiterCopy(closingParts.join(' '));

  const profileHeadline = String(
    profile?.headline_title || profile?.headline || 'Principal Enterprise, Data & AI Architect'
  ).trim();
  const profileSummary = String(
    profile?.summary ||
      profile?.executive_summary ||
      profile?.bio ||
      `Senior technology leader specializing in ${competencies.slice(0, 5).join(', ')}. Proven track record guiding regulated enterprises, higher-education institutions, and high-growth product teams from architecture blueprint to production-grade delivery.`
  ).trim();

  const defaultHighlights =
    appCtx.highlights.length > 0
      ? appCtx.highlights.slice(0, 4)
      : [
          `Architected and delivered enterprise platforms spanning ${competencies.slice(0, 3).join(', ')} with strong governance and operational reliability.`,
          'Led cross-functional modernization programs translating executive priorities into phased roadmaps, secure cloud foundations, and measurable delivery velocity.',
          'Built production AI/GenAI assistants, structured RAG pipelines, and human-in-the-loop agentic workflows with auditability and role-based access control.',
        ];

  const experience =
    appCtx.experience.length > 0
      ? appCtx.experience.slice(0, 4)
      : [
          {
            company: 'CloudBaud',
            title: profileHeadline,
            period: '2023 - Present',
            location: 'Seattle, WA (Remote)',
            bullets: [
              'Designed multi-tenant SaaS architectures, enterprise data platforms, and production AI/agentic automation workflows.',
              'Delivered cloud, data, and AI modernization advisory across regulated enterprise and public-sector engagements.',
              'Implemented governance-first security controls, RBAC isolation, and append-only auditability across production systems.',
            ],
          },
        ];

  const educationAndCerts =
    appCtx.education.length > 0
      ? appCtx.education.slice(0, 6)
      : [
          'Detailed employer history, degrees, and certifications available on request — edit in Resume Content before sending.',
        ];

  return {
    recruiter_name: recruiterName,
    recruiter_email: recruiterEmail,
    company: company === 'Unknown' ? '' : company,
    role_title: roleTitle,
    subject,
    cover_letter_body: [opening, alignment, closing].join('\n\n'),
    suggested_resume_filename: buildSuggestedResumeFilename(profile, roleTitle, company),
    resume_draft: {
      headline: sanitizeRecruiterCopy(`${profileHeadline}`),
      executive_summary: sanitizeRecruiterCopy(profileSummary),
      core_competencies: competencies,
      key_highlights: defaultHighlights.map(sanitizeRecruiterCopy),
      experience: experience.map((exp) => ({
        company: sanitizeRecruiterCopy(exp.company),
        title: sanitizeRecruiterCopy(exp.title),
        period: sanitizeRecruiterCopy(exp.period),
        location: sanitizeRecruiterCopy(exp.location),
        bullets: (exp.bullets || []).map(sanitizeRecruiterCopy),
      })),
      education_and_certs: educationAndCerts.map(sanitizeRecruiterCopy),
    },
  };
}

function buildQualifyingDraftSystemPrompt() {
  return `You are the CloudBaud Qualifier Agent helping prepare a Human-in-the-Loop Qualifying Email response to a recruiter or hiring manager.

Strict factual & copy rules:
1. NEVER invent employers, dates, degrees, or certifications that are not present in the provided candidate_profile or existing_applications.
2. NEVER use the words "tailored", "tailor", "customized", or "custom" in reference to the resume. Always call it "Resume", "2-page resume", or "Executive Resume".
3. Keep the cover letter warm, concise, executive, and directly aligned with the email's role and priorities (3 short paragraphs separated by blank lines; NO greeting "Dear ..." and NO sign-off "Warm regards..." because the HTML template adds those automatically).
4. Prioritize real competencies and factual highlights from candidate_profile and existing_applications that match the target role.

Return ONLY valid JSON with this exact shape:
{
  "recruiter_name": "<name or empty string>",
  "company": "<company or empty string>",
  "role_title": "<role title>",
  "subject": "<reply subject starting with Re: if replying>",
  "cover_letter_body": "<3 concise paragraphs separated by \\n\\n>",
  "resume_draft": {
    "headline": "<executive headline>",
    "executive_summary": "<3-4 concise sentences>",
    "core_competencies": ["<8 to 12 short competency tags>"],
    "key_highlights": ["<3 to 4 crisp impact bullets>"],
    "experience": [
      {
        "company": "<factual company>",
        "title": "<factual title>",
        "period": "<factual period>",
        "location": "<factual location>",
        "bullets": ["<2 to 4 factual bullets>"]
      }
    ],
    "education_and_certs": ["<factual items only>"]
  }
}`;
}

function mergeSanitizedDraft(raw, fallback) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const rd = r.resume_draft && typeof r.resume_draft === 'object' ? r.resume_draft : {};
  const fbRd = fallback.resume_draft;

  const cleanList = (arr, fbArr, max = 12) => {
    if (!Array.isArray(arr)) return fbArr;
    const cleaned = arr.map((x) => sanitizeRecruiterCopy(String(x || '').trim())).filter(Boolean).slice(0, max);
    return cleaned.length > 0 ? cleaned : fbArr;
  };

  const cleanExperience = Array.isArray(rd.experience) && rd.experience.length > 0
    ? rd.experience
        .filter((e) => e && typeof e === 'object' && (e.company || e.title))
        .slice(0, 6)
        .map((e) => ({
          company: sanitizeRecruiterCopy(String(e.company || '').trim()),
          title: sanitizeRecruiterCopy(String(e.title || '').trim()),
          period: sanitizeRecruiterCopy(String(e.period || '').trim()),
          location: sanitizeRecruiterCopy(String(e.location || '').trim()),
          bullets: cleanList(e.bullets, [], 5),
        }))
    : fbRd.experience;

  return {
    recruiter_name: String(r.recruiter_name || fallback.recruiter_name || '').trim(),
    recruiter_email: fallback.recruiter_email,
    company: String(r.company !== undefined ? r.company : fallback.company || '').trim(),
    role_title: String(r.role_title || fallback.role_title || '').trim(),
    subject: sanitizeRecruiterCopy(String(r.subject || fallback.subject || '').trim()),
    cover_letter_body: sanitizeRecruiterCopy(String(r.cover_letter_body || fallback.cover_letter_body || '').trim()),
    suggested_resume_filename: fallback.suggested_resume_filename,
    resume_draft: {
      headline: sanitizeRecruiterCopy(String(rd.headline || fbRd.headline || '').trim()),
      executive_summary: sanitizeRecruiterCopy(String(rd.executive_summary || fbRd.executive_summary || '').trim()),
      core_competencies: cleanList(rd.core_competencies, fbRd.core_competencies, 12),
      key_highlights: cleanList(rd.key_highlights, fbRd.key_highlights, 5),
      experience: cleanExperience.length > 0 ? cleanExperience : fbRd.experience,
      education_and_certs: cleanList(rd.education_and_certs, fbRd.education_and_certs, 8),
    },
  };
}

async function generateQualifyingDraftHybrid({ email, profile, existingApplications, cfg }) {
  const fallback = buildQualifyingDraftFallback({ email, profile, existingApplications });
  const systemPrompt = buildQualifyingDraftSystemPrompt();
  const appFacts = extractFactualContextFromApplications(existingApplications);
  const userPrompt = JSON.stringify(
    {
      target_email: {
        from: String(email.from || '').slice(0, 200),
        subject: String(email.subject || '').slice(0, 240),
        body: String(email.text || email.body || email.snippet || '').slice(0, 5000),
      },
      candidate_profile: {
        full_name: profile?.full_name || profile?.name || '',
        headline_title: profile?.headline_title || profile?.headline || '',
        email: profile?.email || '',
        phone_display: profile?.phone_display || '',
        summary: profile?.summary || profile?.bio || '',
        location: [profile?.address_line1, profile?.address_line2].filter(Boolean).join(', '),
      },
      existing_applications_facts: {
        highlights: appFacts.highlights.slice(0, 8),
        experience: appFacts.experience.slice(0, 5),
        education_and_certs: appFacts.education.slice(0, 6),
      },
    },
    null,
    2
  );

  let engine = 'rules';
  let activeModel = 'deterministic-draft-v1';
  let fallbackUsed = false;

  if (cfg.geminiKey) {
    const candidates = [String(cfg.geminiModel || 'gemini-flash-latest').trim() || 'gemini-flash-latest'];
    for (const fb of ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-lite-latest']) {
      if (!candidates.includes(fb)) candidates.push(fb);
    }
    for (let i = 0; i < candidates.length; i++) {
      try {
        const targetModel = candidates[i];
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          targetModel
        )}:generateContent`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.geminiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.25,
              maxOutputTokens: 2600,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(25000),
        });
        if (!res.ok) {
          if ((res.status === 404 || res.status === 503) && i < candidates.length - 1) continue;
          throw new Error(`Gemini HTTP ${res.status}`);
        }
        const json = await res.json();
        const parts = json?.candidates?.[0]?.content?.parts;
        const text = Array.isArray(parts)
          ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('').trim()
          : '';
        const parsed = parseJsonObjectFromText(text);
        if (parsed) {
          return {
            draft: mergeSanitizedDraft(parsed, fallback),
            engine: 'gemini',
            model: targetModel,
            fallbackUsed: false,
          };
        }
        throw new Error('Invalid Gemini JSON');
      } catch {
        fallbackUsed = true;
      }
    }
  }

  if (cfg.ollamaBaseUrl) {
    try {
      const res = await fetch(`${cfg.ollamaBaseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: cfg.ollamaModel,
          stream: false,
          format: 'json',
          options: { temperature: 0.25 },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        const json = await res.json();
        const parsed = parseJsonObjectFromText(json?.message?.content || '');
        if (parsed) {
          return {
            draft: mergeSanitizedDraft(parsed, fallback),
            engine: 'ollama',
            model: cfg.ollamaModel,
            fallbackUsed: Boolean(cfg.geminiKey),
          };
        }
      }
      fallbackUsed = true;
    } catch {
      fallbackUsed = true;
    }
  }

  return { draft: fallback, engine, model: activeModel, fallbackUsed };
}

async function loadSpokeEntitiesByType(cfg, entityType, limit = 15) {
  if (!cfg.spokeUrl || !cfg.spokeKey) return [];
  try {
    const qs = `select=id,slug,name,data&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.${encodeURIComponent(entityType)}&is_active=eq.true&limit=${limit}`;
    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (!res.ok) return [];
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- handler

export async function handleJobAgentRequest({ method, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  if (!cfg.hubUrl || !cfg.hubKey) {
    return { status: 500, body: { ok: false, error: 'Hub credentials are not configured on the server.' } };
  }

  const caller = await verifyHubCaller(headers, cfg);
  if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
  if (!caller.isAdmin) {
    return { status: 403, body: { ok: false, error: 'Admin access required for Pipeline Agents.' } };
  }

  const upper = String(method || 'GET').toUpperCase();
  const input = body && typeof body === 'object' ? body : {};

  if (upper === 'GET') {
    return {
      status: 200,
      body: {
        ok: true,
        agent: AGENTS_BY_ID.get('all'),
        agents: PIPELINE_AGENTS,
        runtime: {
          geminiConfigured: Boolean(cfg.geminiKey),
          geminiModel: cfg.geminiModel,
          ollamaBaseUrl: cfg.ollamaBaseUrl,
          ollamaModel: cfg.ollamaModel,
        },
      },
    };
  }

  if (upper !== 'POST') {
    return { status: 405, body: { ok: false, error: `Method ${upper} not allowed.` } };
  }

  const action = String(input.action || '').trim().toLowerCase();
  const provider = String(input.provider || 'hostinger').trim().toLowerCase();
  const requestedAgentId = String(input.agent_id || 'all').trim().toLowerCase();
  const activeAgent = AGENTS_BY_ID.get(requestedAgentId) || AGENTS_BY_ID.get('all');

  try {
    await ensurePipelineFleetRegistered(cfg, caller.email);

    if (action === 'scan') {
      const limit = Math.min(Math.max(Number(input.limit) || 20, 1), 25);
      const includeAlreadyTriaged = Boolean(input.includeAlreadyTriaged);
      const requestedIds = Array.isArray(input.ids)
        ? input.ids.map((x) => String(x || '').trim()).filter(Boolean)
        : null;

      const triageMap = await loadExistingTriageMap(cfg);
      let candidates = [];
      let skippedCount = 0;
      let mailboxUsed = '';
      let foldersScanned = [];

      if (provider === 'hostinger') {
        const connectorCfg = await loadHostingerConnectorConfig(env);
        const creds = resolveMailboxCredentials(env, connectorCfg, input.mailbox || '');
        mailboxUsed = creds.email;

        const targetFolders = input.folder
          ? [String(input.folder).trim()]
          : activeAgent.sourceFolders;

        const listRes = await listHostingerMessagesMultiFolder(creds, {
          folderNames: targetFolders,
          limitPerFolder: Math.max(limit * 2, 30),
        });
        foldersScanned = listRes.foldersScanned || targetFolders;

        const selectedByFolder = new Map();
        let totalPicked = 0;
        for (const msg of listRes.emails || []) {
          if (requestedIds?.length && !requestedIds.includes(String(msg.id))) continue;

          const fld = msg.folder || 'INBOX';
          const fldStage = msg.pipeline_folder_stage || normalizeFolderToStage(fld);
          const folderKey = `hostinger:${mailboxUsed}:${fld}:${msg.id}`;
          const legacyKey = `hostinger:${mailboxUsed}:${msg.id}`;
          const existing =
            triageMap.get(folderKey) || (fld.toUpperCase() === 'INBOX' ? triageMap.get(legacyKey) : null);

          if (!requestedIds?.length && !includeAlreadyTriaged && existing) {
            const alreadyInTarget =
              activeAgent.targetStage &&
              String(existing.pipeline_stage || '').toLowerCase() === activeAgent.targetStage.toLowerCase();
            const sameAgent =
              existing.triaged_by === activeAgent.slug &&
              activeAgent.id !== 'all';
            const lockedInInbox =
              activeAgent.id === 'prospector' &&
              fldStage === 'Inbox' &&
              String(existing.pipeline_stage || '') === 'Inbox' &&
              existing.triaged_by === activeAgent.slug;
            const rejectedOrDone = String(existing.pipeline_stage || '') === 'Rejected';

            if (alreadyInTarget || sameAgent || lockedInInbox || rejectedOrDone) {
              skippedCount += 1;
              continue;
            }
          }

          if (!selectedByFolder.has(fld)) selectedByFolder.set(fld, []);
          selectedByFolder.get(fld).push(String(msg.id));
          totalPicked += 1;
          if (totalPicked >= limit) break;
        }

        const folderGroups = Array.from(selectedByFolder.entries()).map(([folder, ids]) => ({ folder, ids }));
        if (folderGroups.length > 0) {
          const downloaded = await getHostingerMessagesMultiFolderBatch(creds, {
            folderGroups,
            maxBodyChars: 2600,
          });
          candidates = downloaded.map((m) => {
            const fld = m.folder || 'INBOX';
            const folderKey = `hostinger:${mailboxUsed}:${fld}:${m.id}`;
            const legacyKey = `hostinger:${mailboxUsed}:${m.id}`;
            const existing =
              triageMap.get(folderKey) || (fld.toUpperCase() === 'INBOX' ? triageMap.get(legacyKey) : null);
            return {
              ...m,
              current_stage: existing?.pipeline_stage || normalizeFolderToStage(fld),
              already_triaged: Boolean(existing),
            };
          });
        }
      } else if (provider === 'resend') {
        if (!cfg.resendKey) {
          return { status: 500, body: { ok: false, error: 'RESEND_API_KEY is not configured on the server.' } };
        }
        const accountFilter = String(input.account || '').trim().toLowerCase();
        const listJson = await resendFetch(cfg, `/emails/receiving?limit=${Math.min(100, Math.max(limit * 3, 40))}`);
        const rows = Array.isArray(listJson?.data) ? listJson.data : [];
        const allowedStages = new Set(activeAgent.sourceStages.map((s) => s.toLowerCase()));
        const picked = [];

        for (const m of rows) {
          if (requestedIds?.length && !requestedIds.includes(String(m.id))) continue;
          if (accountFilter && accountFilter !== 'all') {
            const toList = (Array.isArray(m.to) ? m.to : [m.to]).map(bareEmail);
            if (!toList.includes(accountFilter)) continue;
          }
          const existing = triageMap.get(String(m.id)) || null;
          const currentStage = existing?.pipeline_stage || 'Inbox';

          if (!requestedIds?.length && !includeAlreadyTriaged) {
            if (!allowedStages.has(currentStage.toLowerCase()) && activeAgent.id !== 'all') {
              skippedCount += 1;
              continue;
            }
            if (currentStage === 'Rejected') {
              skippedCount += 1;
              continue;
            }
            if (existing && activeAgent.id !== 'all' && existing.triaged_by === activeAgent.slug) {
              skippedCount += 1;
              continue;
            }
          }
          picked.push({ id: String(m.id), current_stage: currentStage, already_triaged: Boolean(existing) });
          if (picked.length >= limit) break;
        }

        for (const item of picked) {
          try {
            const full = await resendFetch(cfg, `/emails/receiving/${encodeURIComponent(item.id)}`);
            const rawText = full.text ? String(full.text).trim() : htmlToPlainText(full.html || '');
            candidates.push({
              id: String(full.id || item.id),
              folder: item.current_stage === 'Inbox' ? 'INBOX' : item.current_stage,
              current_stage: item.current_stage,
              already_triaged: item.already_triaged,
              from: full.from || '',
              to: Array.isArray(full.to) ? full.to : full.to ? [full.to] : [],
              subject: full.subject || '(no subject)',
              created_at: full.created_at || null,
              message_id: full.message_id || null,
              text: rawText.slice(0, 2600),
              snippet: rawText.slice(0, 280),
            });
          } catch {
            // Skip unreadable message
          }
        }
        foldersScanned = activeAgent.sourceStages;
      } else {
        return { status: 400, body: { ok: false, error: `Unsupported provider: ${provider}` } };
      }

      if (candidates.length === 0) {
        return {
          status: 200,
          body: {
            ok: true,
            agent: activeAgent,
            agents: PIPELINE_AGENTS,
            agent_id: activeAgent.id,
            provider,
            mailbox: mailboxUsed || null,
            foldersScanned,
            engine: cfg.geminiKey ? 'gemini' : 'rules',
            model: cfg.geminiKey ? cfg.geminiModel : 'deterministic-rules-v1',
            fallbackUsed: false,
            scannedCount: 0,
            skippedCount,
            skippedTriagedCount: skippedCount,
            actionableCount: 0,
            prospectCount: 0,
            countsByStage: {},
            proposals: [],
          },
        };
      }

      const classified = await classifyEmailsHybrid(candidates, cfg, activeAgent.id);
      const clsByKey = new Map(classified.results.map((r) => [`${r.folder || 'INBOX'}:${r.id}`, r]));

      const countsByStage = {};
      const proposals = candidates.map((m) => {
        const k = `${m.folder || 'INBOX'}:${m.id}`;
        const cls = clsByKey.get(k) || classifyEmailForAgentByRules(m, activeAgent.id);
        if (cls.should_move) {
          countsByStage[cls.recommended_stage] = (countsByStage[cls.recommended_stage] || 0) + 1;
        }
        return {
          id: String(m.id),
          folder: m.folder || 'INBOX',
          from: m.from || '',
          to: m.to || [],
          subject: m.subject || '(no subject)',
          created_at: m.created_at || null,
          message_id: m.message_id || null,
          snippet: m.snippet || '',
          agent_id: cls.agent_id,
          agent_name: cls.agent_name,
          agent_slug: cls.agent_slug,
          is_prospect: cls.is_prospect,
          should_move: cls.should_move,
          recommended_stage: cls.recommended_stage,
          confidence: cls.confidence,
          fit_score: cls.fit_score,
          company: cls.company,
          role: cls.role,
          engagement_type: cls.engagement_type,
          work_mode: cls.work_mode,
          rate_or_comp: cls.rate_or_comp,
          reason: cls.reason,
          already_triaged: Boolean(m.already_triaged),
          current_stage: m.current_stage || cls.current_stage || 'Inbox',
        };
      });

      const actionableCount = proposals.filter((p) => p.should_move).length;
      const prospectCount = proposals.filter((p) => p.is_prospect).length;

      await appendSpokeEvent(cfg, {
        entityType: AGENT_TYPE,
        entitySlug: activeAgent.slug,
        eventType: 'pipeline_agent.scan_completed',
        actor: caller.email,
        payload: {
          agent_id: activeAgent.id,
          provider,
          mailbox: mailboxUsed || null,
          folders_scanned: foldersScanned,
          engine: classified.engine,
          model: classified.model,
          fallback_used: classified.fallbackUsed,
          scanned_count: proposals.length,
          skipped_count: skippedCount,
          actionable_count: actionableCount,
          counts_by_stage: countsByStage,
        },
      });

      return {
        status: 200,
        body: {
          ok: true,
          agent: activeAgent,
          agents: PIPELINE_AGENTS,
          agent_id: activeAgent.id,
          provider,
          mailbox: mailboxUsed || null,
          foldersScanned,
          engine: classified.engine,
          model: classified.model,
          fallbackUsed: classified.fallbackUsed,
          scannedCount: proposals.length,
          skippedCount,
          skippedTriagedCount: skippedCount,
          actionableCount,
          prospectCount,
          countsByStage,
          proposals,
        },
      };
    }

    if (action === 'apply') {
      const decisions = Array.isArray(input.decisions) ? input.decisions : [];
      if (!decisions.length) {
        return { status: 400, body: { ok: false, error: 'At least one decision is required.' } };
      }

      const now = new Date().toISOString();
      const applied = [];
      const errors = [];
      const movedByStage = {};
      let imapMovedCount = 0;
      let prospectsUpdatedCount = 0;

      let hostingerCreds = null;
      let mailboxUsed = String(input.mailbox || '').trim().toLowerCase();
      if (provider === 'hostinger') {
        const connectorCfg = await loadHostingerConnectorConfig(env);
        hostingerCreds = resolveMailboxCredentials(env, connectorCfg, mailboxUsed);
        mailboxUsed = hostingerCreds.email;
      }

      // 1. Group and perform Hostinger IMAP physical folder moves first so we capture new UIDs.
      const moveMetaByKey = new Map();
      if (provider === 'hostinger' && hostingerCreds) {
        const groups = new Map();
        for (const d of decisions) {
          const targetStage = String(d.target_stage || d.recommended_stage || 'Inbox').trim();
          const shouldMove = d.move_imap_folder !== false && MOVEABLE_IMAP_STAGES.has(targetStage);
          if (!shouldMove) continue;
          const srcFolder = String(d.folder || 'INBOX').trim() || 'INBOX';
          const uid = String(d.id || '').trim();
          if (!/^\d{1,12}$/.test(uid)) continue;
          const gKey = `${srcFolder}||${targetStage}`;
          if (!groups.has(gKey)) groups.set(gKey, { srcFolder, targetStage, ids: [] });
          groups.get(gKey).ids.push(uid);
        }

        for (const g of groups.values()) {
          try {
            const mv = await moveHostingerMessagesToNamedFolder(hostingerCreds, {
              ids: g.ids,
              type: 'inbox',
              folder: g.srcFolder,
              targetFolderName: g.targetStage,
            });
            for (const oldUid of g.ids) {
              const newUid = mv.uidMap?.[String(oldUid)] || String(oldUid);
              moveMetaByKey.set(`${g.srcFolder}:${oldUid}`, {
                effectiveFolder: mv.destination || g.targetStage,
                effectiveUid: newUid,
                moved: !mv.alreadyInFolder,
              });
              if (!mv.alreadyInFolder) imapMovedCount += 1;
            }
          } catch (err) {
            errors.push({
              stage: g.targetStage,
              sourceFolder: g.srcFolder,
              ids: g.ids,
              error: `IMAP move to "${g.targetStage}" failed: ${err?.message || 'unknown error'}`,
            });
          }
        }
      }

      // 2. Persist Spoke email_triage + job_prospect entities for each approved decision.
      for (const d of decisions) {
        const rawId = String(d.id || '').trim();
        if (!rawId) continue;
        const srcFolder = String(d.folder || 'INBOX').trim() || 'INBOX';
        const targetStage = VALID_STAGES.has(String(d.target_stage || '').trim())
          ? String(d.target_stage).trim()
          : 'Prospects';
        const normalizedStage = targetStage === 'General' ? 'Inbox' : targetStage;
        const rowAgent = agentMetaForStage(normalizedStage, d.agent_id || activeAgent.id);

        const mvInfo = moveMetaByKey.get(`${srcFolder}:${rawId}`) || null;
        const effectiveFolder = mvInfo?.effectiveFolder || srcFolder;
        const effectiveUid = mvInfo?.effectiveUid || rawId;

        try {
          const triageKey =
            provider === 'hostinger'
              ? `hostinger:${mailboxUsed || 'default'}:${effectiveFolder}:${effectiveUid}`
              : String(effectiveUid);
          const triageSlug =
            provider === 'hostinger'
              ? `email-hostinger-${sanitizeSlugPart(mailboxUsed || 'default')}-${sanitizeSlugPart(effectiveFolder)}-${sanitizeSlugPart(effectiveUid)}`
              : `email-${sanitizeSlugPart(effectiveUid)}`;

          const engagementType = VALID_ENGAGEMENT_TYPES.has(String(d.engagement_type || '').trim())
            ? String(d.engagement_type).trim()
            : 'Unknown';
          const workMode = VALID_WORK_MODES.has(String(d.work_mode || '').trim())
            ? String(d.work_mode).trim()
            : 'Unknown';
          const fitScore = clampScore(d.fit_score, 0);
          const confidence = clampScore(d.confidence, 0);

          await upsertSpokeEntity(cfg, {
            entity_type: TRIAGE_TYPE,
            slug: triageSlug,
            name: String(d.subject || rawId).slice(0, 500),
            data: {
              email_id: effectiveUid,
              source_email_id: rawId,
              folder: effectiveFolder,
              provider,
              mailbox: mailboxUsed || null,
              triage_key: triageKey,
              message_id: d.message_id || null,
              pipeline_stage: normalizedStage,
              company: String(d.company || '').trim() || null,
              role: String(d.role || '').trim() || null,
              contract_type: engagementType !== 'Unknown' ? engagementType : null,
              engagement_type: engagementType,
              work_mode: workMode,
              rate: String(d.rate_or_comp || '').trim() || null,
              fit_score: fitScore,
              confidence,
              agent_id: rowAgent.id,
              agent_reason: String(d.reason || '').slice(0, 500),
              triaged_by: d.agent_slug || rowAgent.slug,
              approved_by: caller.email,
              approved_at: now,
            },
          });

          const stableHash = sha256Hex(d.message_id || `${provider}:${mailboxUsed}:${rawId}`).slice(0, 16);
          const prospectSlug = `job-${stableHash}`;
          let savedProspectSlug = null;
          let referenceId = null;

          if (d.create_job_prospect !== false && PIPELINE_STAGES.has(normalizedStage)) {
            referenceId = `CB-JOB-${now.slice(0, 10).replace(/-/g, '')}-${stableHash.slice(0, 6).toUpperCase()}`;
            savedProspectSlug = prospectSlug;

            await upsertSpokeEntity(cfg, {
              entity_type: PROSPECT_TYPE,
              slug: prospectSlug,
              name: String(d.role || d.subject || referenceId).slice(0, 500),
              created_by: caller.userId || null,
              data: {
                owner_id: caller.userId || null,
                owner_email: caller.email,
                reference_id: referenceId,
                thread_id: effectiveUid,
                message_id: d.message_id || null,
                source_provider: provider,
                source_mailbox: mailboxUsed || null,
                source_folder: effectiveFolder,
                source_email_id: effectiveUid,
                subject: String(d.subject || '').slice(0, 500),
                body_excerpt: String(d.snippet || '').slice(0, 2000),
                sender_email: bareEmail(d.from || ''),
                sender_name: senderName(d.from || '') || null,
                company: String(d.company || 'Unknown').slice(0, 120),
                role: String(d.role || d.subject || '').slice(0, 200),
                contract_type: engagementType !== 'Unknown' ? engagementType : 'Unknown',
                engagement_type: engagementType,
                work_mode: workMode,
                rate: String(d.rate_or_comp || 'Market').slice(0, 80),
                location: workMode !== 'Unknown' ? workMode : 'Unspecified',
                fit_score: fitScore,
                confidence,
                agent_id: rowAgent.id,
                agent_reason: String(d.reason || '').slice(0, 500),
                is_prospect: true,
                folder: normalizedStage,
                pipeline_stage: normalizedStage,
                status: normalizedStage.toLowerCase(),
                ...stageTimestamps(normalizedStage, now),
                triaged_by: d.agent_slug || rowAgent.slug,
                approved_by: caller.email,
                approved_at: now,
              },
            });
            prospectsUpdatedCount += 1;
          } else if (normalizedStage === 'Rejected') {
            // Update an existing job_prospect if one already exists; do not invent new prospects for unrelated rejections.
            const existingProspect = await fetchSpokeEntityBySlug(cfg, PROSPECT_TYPE, prospectSlug);
            if (existingProspect?.id) {
              savedProspectSlug = prospectSlug;
              referenceId = existingProspect.data?.reference_id || null;
              await upsertSpokeEntity(cfg, {
                entity_type: PROSPECT_TYPE,
                slug: prospectSlug,
                name: existingProspect.name || String(d.role || d.subject || prospectSlug).slice(0, 500),
                data: {
                  folder: 'Rejected',
                  pipeline_stage: 'Rejected',
                  status: 'rejected',
                  ...stageTimestamps('Rejected', now),
                  triaged_by: d.agent_slug || rowAgent.slug,
                  approved_by: caller.email,
                  approved_at: now,
                },
              });
              prospectsUpdatedCount += 1;
            }
          }

          movedByStage[normalizedStage] = (movedByStage[normalizedStage] || 0) + 1;
          applied.push({
            id: rawId,
            effective_id: effectiveUid,
            source_folder: srcFolder,
            effective_folder: effectiveFolder,
            imap_moved: Boolean(mvInfo?.moved),
            target_stage: normalizedStage,
            agent_id: rowAgent.id,
            agent_slug: d.agent_slug || rowAgent.slug,
            prospect_slug: savedProspectSlug,
            reference_id: referenceId,
          });
        } catch (err) {
          errors.push({
            id: rawId,
            sourceFolder: srcFolder,
            stage: normalizedStage,
            error: err?.message || 'Persistence failed',
          });
        }
      }

      await appendSpokeEvent(cfg, {
        entityType: AGENT_TYPE,
        entitySlug: activeAgent.slug,
        eventType: 'pipeline_agent.apply_completed',
        actor: caller.email,
        payload: {
          agent_id: activeAgent.id,
          provider,
          mailbox: mailboxUsed || null,
          applied_count: applied.length,
          imap_moved_count: imapMovedCount,
          prospects_created_count: prospectsUpdatedCount,
          moved_by_stage: movedByStage,
          error_count: errors.length,
        },
      });

      return {
        status: 200,
        body: {
          ok: true,
          applied,
          errors,
          summary: {
            appliedCount: applied.length,
            imapMovedCount,
            prospectsCreatedCount: prospectsUpdatedCount,
            movedByStage,
            errorCount: errors.length,
          },
        },
      };
    }

    if (action === 'draft_qualifying') {
      const email = input.email && typeof input.email === 'object' ? input.email : {};
      let profile = input.profile && typeof input.profile === 'object' ? input.profile : null;
      const existingApplications = await loadSpokeEntitiesByType(cfg, 'job_application', 20);
      if (!profile || (!profile.full_name && !profile.name)) {
        const profiles = await loadSpokeEntitiesByType(cfg, 'candidate_profile', 5);
        const firstData = profiles[0]?.data;
        if (firstData && typeof firstData === 'object') {
          profile = { ...(profile || {}), ...firstData };
        }
      }

      const generated = await generateQualifyingDraftHybrid({
        email,
        profile: profile || {},
        existingApplications,
        cfg,
      });

      await appendSpokeEvent(cfg, {
        entityType: AGENT_TYPE,
        entitySlug: 'cbdc-agent-qualifier',
        eventType: 'qualifier_agent.draft_generated',
        actor: caller.email,
        payload: {
          engine: generated.engine,
          model: generated.model,
          fallback_used: generated.fallbackUsed,
          role_title: generated.draft?.role_title || '',
          company: generated.draft?.company || '',
          source_subject: String(email.subject || '').slice(0, 160),
        },
      });

      return {
        status: 200,
        body: {
          ok: true,
          agent: AGENTS_BY_ID.get('qualifier'),
          engine: generated.engine,
          model: generated.model,
          fallbackUsed: generated.fallbackUsed,
          draft: generated.draft,
        },
      };
    }

    return { status: 400, body: { ok: false, error: `Unknown job-agent action: ${action}` } };
  } catch (err) {
    return {
      status: err?.status && err.status < 500 ? err.status : 502,
      body: { ok: false, error: err?.message || 'Pipeline Agent request failed.' },
    };
  }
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
  const result = await handleJobAgentRequest({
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
