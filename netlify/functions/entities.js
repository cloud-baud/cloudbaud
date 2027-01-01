// Server-side /api/entities endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Policies: only_four_primitives, canonical_plural_primitives, db.no_public_schema,
// security.api_routes_hub_auth_required, preserve_existing_content, events.immutable_append_only,
// idempotency_must_be_synolic_level, workspace.strict_boundary_isolation,
// workspace.cross_app_transparency, data.no_noop_writes_and_create_update_semantics,
// data.owner_scoped_profile_persistence.

import crypto from 'crypto';
import { validateEntityWrite } from 'synolic.core/schemas';
import {
  TASK_ENTITY_TYPES,
  TASK_ENTITY_TYPE_LIST,
  bubbleTaskToSdp,
  isTaskUnassigned,
  matchesTaskAssignee,
  normalizeAggregatedTaskRow,
  normalizeTaskStatus,
  stampTaskProvenance,
} from './backlog-federation.js';
import { loadActiveThemeConfig, resolveEmailTheme } from './_emailTheme.js';
import {
  listConfiguredHostingerMailboxes,
  resolveMailboxCredentials,
  searchHostingerEnvelopesByTerms,
  sendTransactionalHostingerEmail,
} from './_hostingerMailClient.js';
import { DEFAULT_OWNER_NAME, resolveWorkspaceOwner } from './_workspaceOwner.js';

const INVITE_SUGGESTIONS_CACHE = new Map();
const INVITE_SUGGESTIONS_TTL_MS = 60_000;
const AUTOMATED_EMAIL_RE = /^(no-?reply|noreply|notifications?|calendar-notification|newsletters?|updates|mailer-daemon|postmaster|donotreply|auto|bounce|alerts|digest|billing-noreply)@|(@|\.)(cloudbaud\.com|synolic\.tech|google\.com|googlegroups\.com|calendar\.google\.com|accounts\.google\.com|notifications\.google\.com|github\.com|netlify\.com|supabase\.io|supabase\.co|resend\.dev|linkedin\.com|meetup\.com|coursera\.org|maven\.com|substack\.com|beehiiv\.com|tldrnewsletter\.com|mailchimp\.com|sendgrid\.net)$/i;

function isAutomatedOrInternalEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) return true;
  if (AUTOMATED_EMAIL_RE.test(clean)) return true;
  const local = clean.split('@')[0] || '';
  return /(no-?reply|noreply|mailer-daemon|calendar-notification|notifications?)/i.test(local);
}

function buildCompetitorPatterns(wsSlug, wsData = {}) {
  const raw = [];
  if (Array.isArray(wsData?.competitor_exclusions)) {
    for (const item of wsData.competitor_exclusions) {
      const s = String(item || '').trim().toLowerCase();
      if (s) raw.push(s);
    }
  }
  const slugLower = String(wsSlug || '').trim().toLowerCase();
  if (slugLower === 'great-learning') {
    raw.push('seattlecolleges.edu', 'seattle-central', 'seattle central', 'seattle-colleges', 'seattle colleges', 'seattle-technical', 'seattle technical', 'sc-cont-education', 'sc-bootcamp');
  } else if (slugLower.startsWith('sc-')) {
    raw.push('mygreatlearning.com', 'greatlearning', 'great-learning', 'great learning');
  }
  const unique = [...new Set(raw)];
  return unique.map((tok) => new RegExp(tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
}

function matchesAnyPattern(text, patterns) {
  const s = String(text || '');
  return patterns.some((re) => re.test(s));
}

function buildWorkspaceSearchTokens(wsSlug, wsName, wsData = {}) {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'workspace', 'program', 'engineering', 'project', 'cont',
    'education', 'inc', 'llc', 'com', 'org', 'net', 'hub', 'app', 'client',
    'great', 'learning', 'agentic', 'mentorship', 'mentor', 'certificate', 'training', 'academy',
  ]);
  const tokens = new Set();
  const imapTerms = new Set();
  const cleanSlug = String(wsSlug || '').trim().toLowerCase();
  const cleanName = String(wsName || '').trim();
  const nameLower = cleanName.toLowerCase();

  if (cleanName.length >= 4) {
    imapTerms.add(cleanName);
    const compacted = nameLower.replace(/[^a-z0-9]+/g, '');
    if (compacted.length >= 5) {
      imapTerms.add(compacted);
      tokens.add(compacted);
    }
  }
  if (cleanSlug.length >= 4) {
    const spaced = cleanSlug.replace(/[-_]+/g, ' ').trim();
    if (spaced.length >= 4) imapTerms.add(spaced);
    const compactedSlug = cleanSlug.replace(/[-_]+/g, '');
    if (compactedSlug.length >= 5) tokens.add(compactedSlug);
  }
  for (const src of [cleanSlug, nameLower, String(wsData?.program_name || '').toLowerCase()]) {
    for (const part of src.split(/[^a-z0-9]+/)) {
      if (part.length >= 4 && !stop.has(part)) tokens.add(part);
    }
  }
  // Put most specific (compacted multi-word) IMAP term first
  const orderedImapTerms = [...imapTerms].sort((a, b) => {
    const aCompact = !a.includes(' ');
    const bCompact = !b.includes(' ');
    if (aCompact !== bCompact) return aCompact ? -1 : 1;
    return b.length - a.length;
  }).slice(0, 3);

  return { tokens: [...tokens], imapTerms: orderedImapTerms };
}

function guessNameFromEmail(email) {
  const local = String(email || '').split('@')[0] || '';
  return local
    .replace(/[._+-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase()) || email;
}

async function rankInviteCandidatesWithGemini({ wsSlug, wsName, wsData, candidates, env }) {
  const apiKey = String(env?.GEMINI_API_KEY || env?.GOOGLE_AI_API_KEY || '').trim();
  if (!apiKey || !Array.isArray(candidates) || candidates.length === 0) {
    return { engine: 'heuristic', ranked: null };
  }
  const allowMap = new Map(candidates.map((c) => [c.email.toLowerCase(), c]));
  const prompt = [
    'You rank likely external/partner collaborators to invite into a specific CloudBaud workspace.',
    'STRICT RULE: Only return emails that appear verbatim in the candidate JSON list below. Never invent emails.',
    `Workspace slug: ${wsSlug}`,
    `Workspace name: ${wsName}`,
    wsData?.program_name ? `Program: ${wsData.program_name}` : '',
    wsData?.description ? `Description: ${wsData.description}` : '',
    `Candidates: ${JSON.stringify(candidates.map((c) => ({
      email: c.email,
      name: c.name,
      company: c.company,
      role: c.role,
      sources: c.sources,
      email_count: c.email_count,
      latest_subject: c.latest_subject,
      score: c.score,
    })))}`,
    'Return strictly a JSON array (max 5 items) sorted best-first, where each element has:',
    '{ "email": string, "name": string, "suggested_role": "viewer"|"member"|"editor", "confidence": number (0..1), "reason": string (<= 110 chars, factual) }',
  ].filter(Boolean).join('\n');

  try {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 600,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) return { engine: 'heuristic', ranked: null };
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.suggestions) ? parsed.suggestions : null;
    if (!Array.isArray(list) || list.length === 0) return { engine: 'heuristic', ranked: null };

    const valid = [];
    const seen = new Set();
    for (const item of list) {
      const em = String(item?.email || '').trim().toLowerCase();
      if (!em || seen.has(em) || !allowMap.has(em)) continue;
      seen.add(em);
      const base = allowMap.get(em);
      const roleVal = ['viewer', 'member', 'editor'].includes(String(item?.suggested_role || '').toLowerCase())
        ? String(item.suggested_role).toLowerCase()
        : base.suggested_role || 'viewer';
      valid.push({
        email: base.email,
        name: String(item?.name || base.name || '').trim() || base.name,
        company: base.company || '',
        sources: base.sources || [],
        email_count: base.email_count || 0,
        latest_subject: base.latest_subject || '',
        last_seen_at: base.last_seen_at || null,
        suggested_role: roleVal,
        confidence: Math.min(1, Math.max(0, Number(item?.confidence) || 0.8)),
        reason: String(item?.reason || base.reason || '').trim().slice(0, 140),
      });
    }
    if (valid.length === 0) return { engine: 'heuristic', ranked: null };
    return { engine: 'gemini', ranked: valid.slice(0, 5) };
  } catch {
    return { engine: 'heuristic', ranked: null };
  }
}

export async function computeWorkspaceInviteSuggestions(
  cfg,
  { appSlug, wsSlug, ws, excludeEmails = new Set(), env = process.env, skipCache = false }
) {
  const normalizedWs = String(wsSlug || '').trim().toLowerCase();
  const cacheKey = `${appSlug}:${normalizedWs}`;
  if (!skipCache) {
    const cached = INVITE_SUGGESTIONS_CACHE.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return {
        engine: cached.engine,
        suggestions: cached.suggestions.filter((s) => !excludeEmails.has(s.email.toLowerCase())),
      };
    }
  }

  const wsData = ws?.data || {};
  const wsName = String(ws?.name || wsData?.name || normalizedWs).trim();
  const competitorPatterns = buildCompetitorPatterns(normalizedWs, wsData);
  const { tokens, imapTerms } = buildWorkspaceSearchTokens(normalizedWs, wsName, wsData);

  const isExcluded = (email, textBlob = '') => {
    const em = String(email || '').trim().toLowerCase();
    if (!em || excludeEmails.has(em) || isAutomatedOrInternalEmail(em)) return true;
    if (matchesAnyPattern(em, competitorPatterns)) return true;
    if (textBlob && matchesAnyPattern(textBlob, competitorPatterns)) return true;
    return false;
  };

  const candidates = new Map();
  const upsertCand = (email, patch = {}) => {
    const em = String(email || '').trim().toLowerCase();
    if (isExcluded(em, `${patch.company || ''} ${patch.name || ''}`)) return;
    let cur = candidates.get(em);
    if (!cur) {
      cur = {
        email: em,
        name: String(patch.name || '').trim() || guessNameFromEmail(em),
        company: String(patch.company || '').trim(),
        role: String(patch.role || '').trim(),
        sources: [],
        email_count: 0,
        latest_subject: '',
        last_seen_at: null,
        score: 0,
        reasons: [],
      };
      candidates.set(em, cur);
    }
    if (patch.name && (cur.name === guessNameFromEmail(em) || patch.name.length > cur.name.length)) {
      cur.name = String(patch.name).trim();
    }
    if (patch.company && !cur.company) cur.company = String(patch.company).trim();
    if (patch.role && !cur.role) cur.role = String(patch.role).trim();
    if (patch.source && !cur.sources.includes(patch.source)) cur.sources.push(patch.source);
    if (typeof patch.emailCountAdd === 'number' && patch.emailCountAdd > 0) {
      cur.email_count += patch.emailCountAdd;
    }
    if (patch.latest_subject && !cur.latest_subject) cur.latest_subject = String(patch.latest_subject).trim();
    if (patch.last_seen_at) {
      const nextMs = new Date(patch.last_seen_at).getTime();
      const curMs = cur.last_seen_at ? new Date(cur.last_seen_at).getTime() : 0;
      if (Number.isFinite(nextMs) && nextMs >= curMs) {
        cur.last_seen_at = patch.last_seen_at;
        if (patch.latest_subject) cur.latest_subject = String(patch.latest_subject).trim();
      }
    }
    if (typeof patch.scoreAdd === 'number') cur.score += patch.scoreAdd;
    if (patch.reason && !cur.reasons.includes(patch.reason)) cur.reasons.push(patch.reason);
  };

  // Run all 3 candidate sources in parallel (non-blocking)
  const contactsPromise = fetch(
    `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.contact&is_active=eq.true&select=slug,name,data&limit=100`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  ).then((r) => (r.ok ? r.json() : [])).catch(() => []);

  const commsPromise = fetch(
    `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.communication&is_active=eq.true&order=created_at.desc&select=name,created_at,data&limit=250`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  ).then((r) => (r.ok ? r.json() : [])).catch(() => []);

  const imapPromise = (async () => {
    try {
      const mbInfo = await listConfiguredHostingerMailboxes(env);
      const boxes = Array.isArray(mbInfo?.mailboxes) ? mbInfo.mailboxes : [];
      if (boxes.length === 0 || imapTerms.length === 0) return [];
      const preferred =
        boxes.find((b) => String(b?.email || '').toLowerCase() === 'jish.nath@cloudbaud.com') ||
        boxes.find((b) => b?.isDefault) ||
        boxes[0];
      if (!preferred?.email || !preferred?.hasPassword) return [];
      const creds = await resolveMailboxCredentials(env, preferred.email);
      return await searchHostingerEnvelopesByTerms(creds, { terms: imapTerms, limit: 25, timeoutMs: 4500 });
    } catch {
      return [];
    }
  })();

  const [contacts, comms, imapEnvelopes] = await Promise.all([contactsPromise, commsPromise, imapPromise]);

  // A. Spoke CRM contacts
  for (const c of Array.isArray(contacts) ? contacts : []) {
    const d = c?.data || {};
    const email = String(d.email || '').trim().toLowerCase();
    if (!email) continue;
    const contactWs = String(d.workspace_slug || '').trim().toLowerCase();
    const hay = `${email} ${d.full_name || c.name || ''} ${d.company || ''} ${d.organization_slug || ''} ${d.role || ''}`.toLowerCase();
    const directWsMatch = Boolean(contactWs && contactWs === normalizedWs);
    const tokenMatch = tokens.some((t) => hay.includes(t));
    if (!directWsMatch && !tokenMatch) continue;
    upsertCand(email, {
      name: d.full_name || c.name,
      company: d.company || '',
      role: d.role || d.contract_role || '',
      source: 'CRM Contact',
      emailCountAdd: Number(d.email_count || 0),
      latest_subject: d.latest_subject || '',
      last_seen_at: d.last_seen_at || null,
      scoreAdd: directWsMatch ? 60 : 35,
      reason: directWsMatch
        ? `Linked CRM contact for ${wsName}`
        : `CRM contact matching ${wsName}`,
    });
  }

  // B. Spoke communications (recent 250)
  for (const comm of Array.isArray(comms) ? comms : []) {
    const d = comm?.data || {};
    const subject = String(d.subject || comm.name || '').trim();
    const hay = `${subject} ${d.from_email || ''} ${d.from_name || ''} ${d.text_body || ''}`.toLowerCase();
    const matched = tokens.some((t) => hay.includes(t));
    if (!matched) continue;
    const participants = [
      { address: d.from_email, name: d.from_name },
      ...(Array.isArray(d.to_emails) ? d.to_emails.map((e) => (typeof e === 'string' ? { address: e } : e)) : []),
      ...(Array.isArray(d.cc_emails) ? d.cc_emails.map((e) => (typeof e === 'string' ? { address: e } : e)) : []),
    ];
    for (const p of participants) {
      const addr = String(p?.address || '').trim().toLowerCase();
      if (!addr || isExcluded(addr, `${p?.name || ''} ${subject}`)) continue;
      const domainMatch = tokens.some((t) => addr.split('@')[1]?.includes(t));
      upsertCand(addr, {
        name: p?.name || '',
        source: 'Inbox History',
        emailCountAdd: 1,
        latest_subject: subject,
        last_seen_at: d.received_at || d.created_at || comm.created_at || null,
        scoreAdd: domainMatch ? 22 : 8,
        reason: domainMatch ? `Email thread matching ${wsName}` : `Mentioned in thread: ${subject.slice(0, 60)}`,
      });
    }
  }

  // C. Live Hostinger IMAP envelopes
  for (const envMsg of Array.isArray(imapEnvelopes) ? imapEnvelopes : []) {
    const subject = String(envMsg?.subject || '').trim();
    const participants = [
      ...(Array.isArray(envMsg?.from) ? envMsg.from : []),
      ...(Array.isArray(envMsg?.to) ? envMsg.to : []),
      ...(Array.isArray(envMsg?.cc) ? envMsg.cc : []),
    ];
    for (const p of participants) {
      const addr = String(p?.address || '').trim().toLowerCase();
      if (!addr || isExcluded(addr, `${p?.name || ''} ${subject}`)) continue;
      const domain = addr.split('@')[1] || '';
      const domainMatch = tokens.some((t) => domain.includes(t));
      const subjMatch = tokens.some((t) => subject.toLowerCase().includes(t));
      if (!domainMatch && !subjMatch) continue;
      upsertCand(addr, {
        name: p?.name || '',
        company: domainMatch ? wsName : '',
        source: 'Hostinger IMAP',
        emailCountAdd: 1,
        latest_subject: subject,
        last_seen_at: envMsg.date || null,
        scoreAdd: (domainMatch ? 18 : 6) + (subjMatch ? 8 : 0),
        reason: domainMatch ? `Email contact at ${domain}` : `Recent thread: ${subject.slice(0, 60)}`,
      });
    }
  }

  const scoredList = [...candidates.values()]
    .map((c) => {
      const countBonus = Math.min(c.email_count * 2, 30);
      const totalScore = c.score + countBonus;
      const suggested_role = 'viewer';
      const defaultReason =
        c.email_count > 0
          ? `${c.company ? `${c.company} · ` : ''}${c.email_count} email${c.email_count === 1 ? '' : 's'}${c.latest_subject ? ` · "${c.latest_subject.slice(0, 52)}"` : ''}`
          : c.reasons[0] || `Matched ${wsName}`;
      return {
        ...c,
        score: totalScore,
        suggested_role,
        confidence: Math.min(0.98, Math.max(0.45, totalScore / 100)),
        reason: defaultReason.slice(0, 140),
      };
    })
    .filter((c) => c.score >= 30)
    .sort((a, b) => b.score - a.score || b.email_count - a.email_count)
    .slice(0, 8);

  const aiRank = await rankInviteCandidatesWithGemini({
    wsSlug: normalizedWs,
    wsName,
    wsData,
    candidates: scoredList,
    env,
  });

  const finalSuggestions = (aiRank.ranked || scoredList.slice(0, 5)).map((s) => ({
    email: s.email,
    name: s.name,
    company: s.company || '',
    sources: s.sources || [],
    email_count: s.email_count || 0,
    latest_subject: s.latest_subject || '',
    last_seen_at: s.last_seen_at || null,
    suggested_role: s.suggested_role || 'viewer',
    confidence: s.confidence ?? 0.8,
    reason: s.reason || '',
  }));

  INVITE_SUGGESTIONS_CACHE.set(cacheKey, {
    engine: aiRank.engine,
    suggestions: finalSuggestions,
    expiresAt: Date.now() + INVITE_SUGGESTIONS_TTL_MS,
  });

  return { engine: aiRank.engine, suggestions: finalSuggestions };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELD_RE = /^[a-z_][a-z0-9_]{0,63}$/;

// ── Entity type access registry ──────────────────────────────────────────────
// public_read : anonymous portal visitors may list/get (catalog content; writes are admin-only).
// owner       : rows scoped to data.owner_id === caller (admins may target ?owner_id=).
// admin       : app_admin / sys_admin only (legacy row mirrors, schema metadata).
// (anything else): shared workspace data for any authenticated Hub user (existing behaviour).
const PUBLIC_READ_ENTITY_TYPES = new Set([
  'booking_availability',
  'calendar_busy_slot',
  'industry',
  'portal_nav_item',
  'assessment_template',
  'competency',
  'competency_demo',
  'geo_country',
  'geo_region',
  'jurisdiction',
  'naics_code',
  'candidate_profile',
]);
const PUBLIC_READ_SCREEN_SLUGS = new Set([
  'component-topbar-brand',
  'component-mobile-shell',
  'component-tier2-l2-bar',
]);
const PUBLIC_WRITE_ENTITY_TYPES = new Set(['calendar_event']);
const PUBLIC_EVENT_TYPES = new Set([
  'portal.demo_interaction',
  'portal.assessment_submitted',
  'portal.discovery_submitted',
]);
const OWNER_SCOPED_ENTITY_TYPES = new Set([
  'coa_account',
  'business_entity',
  'tax_input_category',
  'tax_input_value',
  'tax_entry',
  'tax_line',
  'tax_carryforward',
  'tax_state',
  'tax_document',
  'tax_review_thread',
  'tax_year_lifecycle',
  'tax_assumptions',
  'consulting_project',
  'consulting_close_doc',
  'org_membership',
  'assessment',
  'job_prospect',
  'profile',
]);
const ADMIN_ONLY_ENTITY_TYPES = new Set([
  'row',
  'table',
  'column',
  'workflow_checkpoint',
  'allowed_access',
  'entitlement',
  'account',
  'email_account',
  'channel_secret',
  'channel_config',
  'communication',
  'ai_profile',
  'tax_year',
  'drive_document_link',
  'agent',
  'deal',
  'contact',
  'organization',
  'partnership',
  'contract',
  'billing_schedule',
  'milestone',
  'nav_item',
  'list',
  'grid_view',
  'email_triage',
  'channel_connector',
  'hostinger_mail_admin',
  'recruiter_qa',
  'recruiter_doc',
  'recruiter_rate_policy',
  'candidate',
]);
const SHELL_METADATA_ENTITY_TYPES = new Set([
  'app',
  'theme_config',
  'screen',
]);
const WORKSPACE_SCOPED_ENTITY_TYPES = new Set([
  'alignment_comment',
  'recruiter_note',
  'workspace_document',
  'workspace_message',
  'advisor_doc',
  'advisor_qa',
  'invite',
  'workspace_invite',
  'member_invite',
  'sprint',
  'backlog_item',
  'compliance_item',
  'marketing_item',
  'report',
  'weekly_status_report',
  'bootcamp_track',
  'c6951_milestone',
  'c6951_sprint',
  'c6951_sprint_item',
  'c6951_progress_report',
  'c6951_compliance_item',
  'c6951_logistics_item',
  'c6951_marketing_asset',
  'c6951_tuition_share',
  'c6951_outside_sale',
  'workspace_finance_entry',
  'workspace_subscription',
  'work_item',
  'task',
  'epic',
]);
const APP_ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

const isAppAdmin = (caller) => Boolean(caller?.roles?.some((r) => APP_ADMIN_ROLES.has(r)));
const isAdmin = isAppAdmin;

const TARGET_CACHE_TTL_MS = 45_000;
const TARGET_CACHE_MAX = 200;
const targetAppRoleCache = new Map();
const workspaceEntityCache = new Map();

function getCacheVal(map, key) {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    map.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCacheVal(map, key, value, ttlMs = TARGET_CACHE_TTL_MS) {
  const now = Date.now();
  if (map.size >= TARGET_CACHE_MAX) {
    for (const [k, v] of map.entries()) {
      if (now >= v.expiresAt) map.delete(k);
    }
    while (map.size >= TARGET_CACHE_MAX) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  }
  map.set(key, { value, expiresAt: now + ttlMs });
}

function extractBearerToken(headers) {
  const auth = getHeader(headers, 'authorization');
  return auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
}

function isIsolatedWorkspace(ws) {
  const mode = String(ws?.data?.nav_mode || '').trim().toLowerCase();
  return mode === 'isolated' || mode === 'app_owned';
}

async function fetchTargetAppRoles(cfg, token, targetAppSlug) {
  const cleanApp = String(targetAppSlug || '').trim().toLowerCase();
  if (!token || !cleanApp || !SLUG_RE.test(cleanApp)) return [];
  const cacheKey = crypto.createHash('sha256').update(`${token}|${cleanApp}`).digest('hex');
  const cached = getCacheVal(targetAppRoleCache, cacheKey);
  if (cached !== undefined) return cached;
  try {
    const rpcRes = await fetch(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
      method: 'POST',
      headers: {
        apikey: cfg.hubKey,
        Authorization: `Bearer ${token}`,
        'Content-Profile': 'udm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_app_slug: cleanApp }),
    });
    if (!rpcRes.ok) return [];
    const parsed = await rpcRes.json().catch(() => null);
    const roles = Array.isArray(parsed)
      ? [...new Set(parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean))]
      : [];
    // Zero fallback: never infer app_admin/sys_admin for a target app when Hub returns [].
    setCacheVal(targetAppRoleCache, cacheKey, roles);
    return roles;
  } catch {
    return [];
  }
}

async function fetchWorkspaceBySlug(cfg, appSlug, wsSlug) {
  const cleanSlug = String(wsSlug || '').trim().toLowerCase();
  if (!cleanSlug || !SLUG_RE.test(cleanSlug)) return null;
  const cacheKey = `${appSlug}|${cleanSlug}`;
  const cached = getCacheVal(workspaceEntityCache, cacheKey);
  if (cached !== undefined) return cached;
  try {
    const res = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(cleanSlug)}&is_active=eq.true&select=id,slug,name,data&limit=1`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) || [];
    const ws = rows[0] || null;
    setCacheVal(workspaceEntityCache, cacheKey, ws);
    return ws;
  } catch {
    return null;
  }
}

async function resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, ws) {
  const wsSlug = String(ws?.slug || '').trim().toLowerCase();
  const targetAppSlug = String(ws?.data?.target_app_slug || wsSlug).trim().toLowerCase();
  const targetAppRoles = await fetchTargetAppRoles(cfg, extractBearerToken(headers), targetAppSlug);
  const memberRoles = membership?.rolesBySlug?.get(wsSlug) || [];
  const isolatedRoles = [...new Set([...targetAppRoles, ...memberRoles])];
  const isTargetAppAdmin = isolatedRoles.some((r) => APP_ADMIN_ROLES.has(r));
  const isTargetClientAdmin = !isTargetAppAdmin && isolatedRoles.includes('client_admin');
  return {
    hasAccess: isolatedRoles.length > 0,
    isolatedRoles,
    isTargetAdmin: isTargetAppAdmin,
    isTargetAppAdmin,
    isTargetClientAdmin,
    targetAppSlug,
    memberAccess: membership?.accessBySlug?.get(wsSlug) || null,
  };
}

/**
 * Resolves cross-app workspace memberships from Synolic Hub (udm.relationships member_of -> synolic-hub workspace).
 */
async function fetchHubMemberWorkspaces(cfg, appSlug, caller) {
  const empty = { all: [], owned: [], accessBySlug: new Map(), rolesBySlug: new Map() };
  if (!cfg.hubUrl || !cfg.hubServiceKey || !caller?.email) return empty;
  try {
    const h = hubServiceHeaders(cfg.hubServiceKey, false);
    const acctRes = await fetch(
      `${cfg.hubUrl}/rest/v1/entities?entity_type=eq.account&is_active=eq.true&select=id,slug,data`,
      { headers: h }
    );
    if (!acctRes.ok) return empty;
    const accounts = (await acctRes.json()) || [];
    const acct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === caller.email ||
        (caller.userId && String(a?.data?.user_id || '') === String(caller.userId))
    );
    if (!acct?.id) return empty;

    const [relRes, wsRes] = await Promise.all([
      fetch(
        `${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.synolic-hub&from_entity_id=eq.${encodeURIComponent(acct.id)}&relationship_type=eq.member_of&is_active=eq.true&select=to_entity_id,metadata`,
        { headers: h }
      ),
      fetch(
        `${cfg.hubUrl}/rest/v1/entities?app_slug=eq.synolic-hub&entity_type=eq.workspace&is_active=eq.true&select=id,slug,data`,
        { headers: h }
      ),
    ]);
    if (!relRes.ok || !wsRes.ok) return empty;
    const rels = (await relRes.json()) || [];
    const workspaces = (await wsRes.json()) || [];
    const wsById = new Map(workspaces.map((w) => [w.id, w]));

    const all = [];
    const owned = [];
    const accessBySlug = new Map();
    const rolesBySlug = new Map();
    const cleanApp = String(appSlug || '').trim().toLowerCase();

    for (const r of rels) {
      const ws = wsById.get(r?.to_entity_id);
      const slug = String(ws?.slug || '').trim().toLowerCase();
      if (!slug) continue;

      const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
      const allowedApps = Array.isArray(meta.allowed_apps)
        ? meta.allowed_apps.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
        : [];
      const mountedApps = Array.isArray(ws?.data?.mounted_apps)
        ? ws.data.mounted_apps.map((m) => String(m?.app_slug || m || '').trim().toLowerCase()).filter(Boolean)
        : [];
      const targetApp = String(ws?.data?.target_app_slug || '').trim().toLowerCase();

      const appMatches =
        allowedApps.length > 0
          ? allowedApps.includes(cleanApp) || (targetApp && allowedApps.includes(targetApp))
          : mountedApps.length === 0 || mountedApps.includes(cleanApp);
      if (!appMatches) continue;

      if (!all.includes(slug)) all.push(slug);
      const access = String(meta.access || 'member').trim().toLowerCase();
      if (accessBySlug.get(slug) !== 'owner') {
        accessBySlug.set(slug, access);
      }
      if (access === 'owner' && !owned.includes(slug)) owned.push(slug);

      const list = rolesBySlug.get(slug) || [];
      if (typeof meta.role === 'string') {
        const clean = meta.role.trim().toLowerCase();
        if (clean && SLUG_RE.test(clean) && !list.includes(clean)) list.push(clean);
      }
      if (Array.isArray(meta.roles)) {
        for (const item of meta.roles) {
          const clean = String(item || '').trim().toLowerCase();
          if (clean && SLUG_RE.test(clean) && !list.includes(clean)) list.push(clean);
        }
      }
      rolesBySlug.set(slug, list);
    }

    return { all, owned, accessBySlug, rolesBySlug };
  } catch {
    return empty;
  }
}

/**
 * Resolves workspace memberships for a caller via Spoke saas.relationships + Hub udm.relationships (member_of -> workspace).
 * Returns { all: string[], owned: string[], accessBySlug: Map<string, string>, rolesBySlug: Map<string, string[]> }.
 */
async function resolveSpokeMemberWorkspaces(
  cfg,
  appSlug,
  caller,
  appDomain = resolveAppIdentity().appDomain,
  { readOnly = false } = {}
) {
  const empty = { all: [], owned: [], accessBySlug: new Map(), rolesBySlug: new Map() };
  if (!caller?.email && !caller?.userId) return empty;
  try {
    const acctRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.account&is_active=eq.true&select=id,slug,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!acctRes.ok) return empty;
    const accounts = (await acctRes.json()) || [];
    const acct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === caller.email ||
        (caller.userId && String(a?.data?.user_id || '') === String(caller.userId))
    );
    if (!acct?.id) return empty;

    const relRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=id,to_entity_id,relationship_type,metadata`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!relRes.ok) return empty;
    const rawRels = (await relRes.json()) || [];
    const memberWsIds = new Set(
      rawRels.filter((r) => r?.relationship_type === 'member_of' && r?.to_entity_id).map((r) => r.to_entity_id)
    );
    const rels = rawRels.filter((r) => r?.relationship_type === 'member_of');

    // Auto-claim active, non-expired invited_to edges via canonical promoteInviteToMember
    // so Spoke invites, relationships, Hub memberships, and audit events stay atomic.
    // Skip when readOnly (e.g. View As preview) so inspecting an invited person never mutates state.
    if (!readOnly && caller?.email) {
      const nowMs = Date.now();
      const eligibleInvites = rawRels.filter((r) => {
        if (r?.relationship_type !== 'invited_to' || !r?.to_entity_id || memberWsIds.has(r.to_entity_id)) {
          return false;
        }
        const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
        const invStatus = String(meta.status || '').trim().toLowerCase();
        if (invStatus === 'revoked' || invStatus === 'expired') return false;
        const expiresAtMs = meta.expires_at ? Date.parse(meta.expires_at) : NaN;
        if (Number.isFinite(expiresAtMs) && expiresAtMs < nowMs) return false;
        return true;
      });

      if (eligibleInvites.length > 0) {
        const targetWsIds = [...new Set(eligibleInvites.map((r) => r.to_entity_id).filter(Boolean))];
        const [targetWsRes, targetInvRes] = await Promise.all([
          fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&is_active=eq.true&id=in.(${targetWsIds.join(',')})&select=id,slug,name,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null),
          fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&is_active=eq.true&or=(data->>email.ilike.${encodeURIComponent(caller.email)},data->>invitee_email.ilike.${encodeURIComponent(caller.email)})&select=id,slug,name,status,created_at,updated_at,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null),
        ]);
        const targetWorkspaces = targetWsRes?.ok ? ((await targetWsRes.json()) || []) : [];
        const wsById = new Map(targetWorkspaces.map((w) => [w.id, w]));
        const matchingInvites = targetInvRes?.ok ? ((await targetInvRes.json()) || []) : [];

        for (const r of eligibleInvites) {
          if (memberWsIds.has(r.to_entity_id)) continue;
          const wsRow = wsById.get(r.to_entity_id);
          if (!wsRow?.id) continue;
          const wsSlug = String(wsRow.slug || '').trim().toLowerCase();
          const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
          const inviteRow =
            matchingInvites.find((inv) => meta.invite_id && inv.id === meta.invite_id) ||
            matchingInvites.find(
              (inv) =>
                String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase() === wsSlug &&
                String(inv.status || '').trim().toUpperCase() !== 'REVOKED'
            ) ||
            null;
          try {
            const { accepted_at, role } = await promoteInviteToMember(cfg, appSlug, appDomain, {
              inviteRow,
              wsRow,
              caller,
              fallbackRole: meta.role || 'member',
            });
            rels.push({
              to_entity_id: wsRow.id,
              relationship_type: 'member_of',
              metadata: {
                ...meta,
                access: role === 'owner' ? 'owner' : 'member',
                role,
                accepted_at,
                auto_claimed_on_login: true,
              },
            });
            memberWsIds.add(wsRow.id);
          } catch {
            // Non-blocking per-workspace auto-claim failure
          }
        }
      }
    }
    const accessById = new Map();
    const rolesById = new Map();
    for (const r of rels) {
      if (!r?.to_entity_id) continue;
      const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
      const access = String(meta.access || 'member').trim().toLowerCase();
      if (accessById.get(r.to_entity_id) !== 'owner') {
        accessById.set(r.to_entity_id, access);
      }
      const list = rolesById.get(r.to_entity_id) || [];
      if (typeof meta.role === 'string') {
        const clean = meta.role.trim().toLowerCase();
        if (clean && SLUG_RE.test(clean) && !list.includes(clean)) list.push(clean);
      }
      if (Array.isArray(meta.roles)) {
        for (const item of meta.roles) {
          const clean = String(item || '').trim().toLowerCase();
          if (clean && SLUG_RE.test(clean) && !list.includes(clean)) list.push(clean);
        }
      }
      rolesById.set(r.to_entity_id, list);
    }
    const wsIds = [...accessById.keys()];
    if (!wsIds.length) return empty;

    const wsRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&is_active=eq.true&id=in.(${wsIds.join(',')})&select=id,slug`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!wsRes.ok) return empty;
    const workspaces = (await wsRes.json()) || [];
    const all = [];
    const owned = [];
    const accessBySlug = new Map();
    const rolesBySlug = new Map();
    for (const w of workspaces) {
      const slug = String(w.slug || '').trim().toLowerCase();
      if (!slug) continue;
      const access = accessById.get(w.id) || 'member';
      all.push(slug);
      accessBySlug.set(slug, access);
      rolesBySlug.set(slug, rolesById.get(w.id) || []);
      if (access === 'owner') owned.push(slug);
    }
    return { all, owned, accessBySlug, rolesBySlug };
  } catch {
    return empty;
  }
}

async function resolveMemberWorkspaces(
  cfg,
  appSlug,
  caller,
  appDomain = resolveAppIdentity().appDomain,
  { readOnly = false } = {}
) {
  const [spokeMem, hubMem] = await Promise.all([
    resolveSpokeMemberWorkspaces(cfg, appSlug, caller, appDomain, { readOnly }),
    fetchHubMemberWorkspaces(cfg, appSlug, caller),
  ]);
  const all = [...new Set([...(spokeMem.all || []), ...(hubMem.all || [])])];
  const owned = [...new Set([...(spokeMem.owned || []), ...(hubMem.owned || [])])];
  const accessBySlug = new Map(spokeMem.accessBySlug);
  for (const [slug, acc] of hubMem.accessBySlug.entries()) {
    if (accessBySlug.get(slug) !== 'owner') accessBySlug.set(slug, acc);
  }
  const rolesBySlug = new Map(spokeMem.rolesBySlug);
  for (const [slug, rList] of hubMem.rolesBySlug.entries()) {
    rolesBySlug.set(slug, [...new Set([...(rolesBySlug.get(slug) || []), ...(rList || [])])]);
  }
  return { all, owned, accessBySlug, rolesBySlug };
}

function resolveViewAs(headers, caller, membership, { isolatedAccess = null } = {}) {
  const role = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
  const rawWs = String(getHeader(headers, 'x-synolic-view-as-workspace') || '').trim().toLowerCase();
  const rawEmail = String(getHeader(headers, 'x-synolic-view-as-email') || '').trim().toLowerCase();
  const rawName = String(getHeader(headers, 'x-synolic-view-as-name') || '').trim().slice(0, 160);
  if (!role || !SLUG_RE.test(role)) return null;
  const workspace = rawWs && SLUG_RE.test(rawWs) ? rawWs : null;
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : null;
  const name = rawName || null;
  const personMeta = {
    ...(email ? { email } : {}),
    ...(name ? { name } : {}),
  };

  if (isolatedAccess) {
    const { wsSlug, isTargetAdmin, memberAccess } = isolatedAccess;
    if (isTargetAdmin && (!workspace || workspace === wsSlug)) {
      return { active: true, role, workspace: workspace || wsSlug, scope: 'admin', ...personMeta };
    }
    if (memberAccess === 'owner' && !ADMIN_ROLES.has(role) && (!workspace || workspace === wsSlug)) {
      return { active: true, role, workspace: workspace || wsSlug, scope: 'workspace_owner', ...personMeta };
    }
    return null;
  }

  if (isAdmin(caller)) {
    return { active: true, role, workspace, scope: 'admin', ...personMeta };
  }
  // Workspace owners may View As non-admin roles strictly within a workspace they own.
  if (!workspace || ADMIN_ROLES.has(role)) return null;
  if (!membership?.owned?.includes(workspace)) return null;
  return { active: true, role, workspace, scope: 'workspace_owner', ...personMeta };
}

/**
 * Enforces strict single-workspace boundary isolation (workspace.strict_boundary_isolation).
 * Verifies workspace slug, X-Synolic-Workspace header consistency, Hub authentication,
 * workspace membership, and View As workspace lock.
 */
async function authorizeWorkspaceAccess(
  cfg,
  appSlug,
  appDomain,
  headers,
  rawWsSlug,
  { allowPublicJobWorkspace = false } = {}
) {
  const wsSlug = String(rawWsSlug || '').trim().toLowerCase();
  if (!wsSlug || !SLUG_RE.test(wsSlug)) {
    return { ok: false, status: 400, error: 'Valid workspace query parameter is required.' };
  }

  const headerWs = String(getHeader(headers, 'x-synolic-workspace') || '').trim().toLowerCase();
  if (headerWs && (!SLUG_RE.test(headerWs) || headerWs !== wsSlug)) {
    return {
      ok: false,
      status: 403,
      error: 'Workspace boundary violation: request header workspace does not match target workspace.',
    };
  }

  const [wsRes, jobAppRes] = await Promise.all([
    fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=1&select=id,slug,name,created_at,updated_at,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    ),
    allowPublicJobWorkspace
      ? fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.job_application&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=1&select=id,slug,name,created_at,updated_at,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        )
      : Promise.resolve(null),
  ]);

  if (!wsRes.ok) {
    return { ok: false, status: wsRes.status, error: 'Workspace lookup failed.' };
  }
  const ws = ((await wsRes.json()) || [])[0] || null;
  const jobApp = jobAppRes && jobAppRes.ok ? ((await jobAppRes.json()) || [])[0] || null : null;
  const isPublicJobWs = Boolean(
    allowPublicJobWorkspace &&
      (String(ws?.data?.workspace_kind || '').toLowerCase() === 'job_application' || jobApp)
  );

  const hasAuthHeader = Boolean(getHeader(headers, 'authorization'));
  const isolated = isIsolatedWorkspace(ws);
  let caller = null;
  let membership = null;
  let viewAs = null;
  let effectiveIsAdmin = false;
  let isolatedRoles = null;

  if (hasAuthHeader || !isPublicJobWs) {
    const authRes = await verifyHubCaller(headers, cfg, appSlug, appDomain);
    if (!authRes.ok) {
      if (!isPublicJobWs) {
        return { ok: false, status: authRes.status, error: authRes.error };
      }
    } else {
      caller = authRes;
      const needsMembership =
        isolated || !isAdmin(caller) || Boolean(getHeader(headers, 'x-synolic-view-as-role'));
      membership = needsMembership ? await resolveMemberWorkspaces(cfg, appSlug, caller) : null;
      if (isolated) {
        const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, ws);
        if (!iso.hasAccess) {
          return {
            ok: false,
            status: 403,
            error: 'Access denied.',
          };
        }
        isolatedRoles = iso.isolatedRoles;
        viewAs = resolveViewAs(headers, caller, membership, {
          isolatedAccess: {
            wsSlug,
            isTargetAdmin: iso.isTargetAdmin,
            memberAccess: iso.memberAccess,
          },
        });
        effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : iso.isTargetAdmin;
      } else {
        viewAs = resolveViewAs(headers, caller, membership);
        effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : isAdmin(caller);
      }
    }
  }

  if (viewAs?.workspace && viewAs.workspace !== wsSlug) {
    return {
      ok: false,
      status: 403,
      error: 'Workspace boundary violation: active View As session is locked to a different workspace.',
    };
  }

  if (isPublicJobWs && caller) {
    const allowedJobCaller =
      effectiveIsAdmin ||
      caller.roles?.includes('recruiter') ||
      viewAs?.role === 'recruiter' ||
      membership?.all?.includes(wsSlug);
    if (!allowedJobCaller) {
      return {
        ok: false,
        status: 403,
        error: 'Access denied: this recruiter workspace is restricted.',
      };
    }
  }

  if (!isolated && !isPublicJobWs && !effectiveIsAdmin && !membership?.all?.includes(wsSlug)) {
    return {
      ok: false,
      status: 403,
      error: 'Access denied.',
    };
  }

  const isWorkspaceMember = Boolean(
    caller && (isolated ? Boolean(isolatedRoles?.length) : (isAdmin(caller) || membership?.all?.includes(wsSlug)))
  );
  const includePrivate = Boolean(caller && isWorkspaceMember && (!viewAs || ADMIN_ROLES.has(viewAs.role)));

  return {
    ok: true,
    wsSlug,
    ws,
    jobApp,
    isPublicJobWs,
    caller,
    membership,
    viewAs,
    effectiveIsAdmin,
    includePrivate,
    isolatedRoles,
  };
}

/**
 * Ensures the authenticated creator of a workspace has an account entity in saas.entities
 * and an active `member_of` (access: owner) edge in saas.relationships.
 */
async function ensureWorkspaceOwnerMembership(cfg, appSlug, caller, workspaceRow) {
  if (!caller?.email || !workspaceRow?.id) return;
  try {
    const acctSlug = `acct-${String(caller.email).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
    const acctRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`,
      {
        method: 'POST',
        headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
        body: JSON.stringify({
          app_slug: appSlug,
          entity_type: 'account',
          slug: acctSlug,
          name: caller.email,
          is_active: true,
          data: { email: caller.email, user_id: caller.userId || null },
        }),
      }
    );
    if (!acctRes.ok) return;
    const acctRows = await acctRes.json();
    const acctId = acctRows?.[0]?.id;
    if (!acctId) return;

    await fetch(`${cfg.spokeUrl}/rest/v1/relationships`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true, 'resolution=ignore-duplicates,return=minimal'),
      body: JSON.stringify({
        app_slug: appSlug,
        from_entity_id: acctId,
        to_entity_id: workspaceRow.id,
        relationship_type: 'member_of',
        is_active: true,
        metadata: { access: 'owner', created_by: caller.email },
      }),
    });
  } catch {
    // Non-blocking membership link
  }
}

const INVITE_ROLE_ALLOWLIST = new Set(['member', 'viewer', 'editor', 'admin']);
const INVITE_TOKEN_RE = /^[a-z0-9_-]{16,128}$/i;

const FINANCE_DIRECT_SCOPE_SLUG = 'finance';
const FINANCE_INVITE_ROLE_ALLOWLIST = new Set(['spouse_cofiler', 'cpa_external', 'accountant', 'finance_admin']);
const FINANCE_READ_ROLES = new Set(['spouse_cofiler', 'cpa_external', 'accountant', 'finance_admin', 'cfo']);
const FINANCE_WRITE_ROLES = new Set(['spouse_cofiler', 'finance_admin']);
const PROTECTED_HUB_ROLE_SLUGS = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin', 'client_admin']);

function isDirectFinanceScope(slug) {
  return String(slug || '').trim().toLowerCase() === FINANCE_DIRECT_SCOPE_SLUG;
}

function humanizeInviteRole(role) {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'spouse_cofiler') return 'Spouse / Co-Filer';
  if (r === 'cpa_external') return 'External CPA';
  if (r === 'finance_admin') return 'Finance Admin';
  if (r === 'accountant') return 'Accountant';
  if (r === 'cfo') return 'CFO';
  if (!r) return 'Member';
  return r
    .split(/[_-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

function isFinanceReader(caller, viewAs = null) {
  const roles = viewAs?.role
    ? [String(viewAs.role).trim().toLowerCase()]
    : Array.isArray(caller?.roles)
      ? caller.roles.map((r) => String(r || '').trim().toLowerCase())
      : [];
  return roles.some((r) => FINANCE_READ_ROLES.has(r) || APP_ADMIN_ROLES.has(r));
}

function isFinanceWriter(caller, viewAs = null) {
  const roles = viewAs?.role
    ? [String(viewAs.role).trim().toLowerCase()]
    : Array.isArray(caller?.roles)
      ? caller.roles.map((r) => String(r || '').trim().toLowerCase())
      : [];
  return roles.some((r) => FINANCE_WRITE_ROLES.has(r) || APP_ADMIN_ROLES.has(r));
}

function isNonAdminViewAsHeader(headers, caller) {
  const rawRole = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
  if (!rawRole) return false;
  return Boolean(isAdmin(caller) && !APP_ADMIN_ROLES.has(rawRole));
}

async function syncHubAppRole(
  cfg,
  appSlug,
  { email, userId = null, name = '', role = null, active = true, actor = 'admin@cloudbaud.com', metadata = {} }
) {
  if (!cfg.hubUrl || !cfg.hubServiceKey || !email) {
    return { ok: false, skipped: true, reason: 'Hub service key or email missing.' };
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanRole = role ? String(role).trim().toLowerCase() : null;
  if (!active && cleanRole && PROTECTED_HUB_ROLE_SLUGS.has(cleanRole)) {
    return { ok: false, skipped: true, reason: 'Protected admin role cannot be revoked here.' };
  }

  const hRead = hubServiceHeaders(cfg.hubServiceKey, false);
  const hWrite = hubServiceHeaders(cfg.hubServiceKey, true, 'return=minimal');
  const hUpsert = hubServiceHeaders(cfg.hubServiceKey, true, 'resolution=merge-duplicates,return=representation');

  try {
    const acctRes = await fetch(
      `${cfg.hubUrl}/rest/v1/entities?entity_type=eq.account&is_active=eq.true&select=id,app_slug,slug,name,data&limit=500`,
      { headers: hRead }
    );
    const accounts = acctRes.ok ? ((await acctRes.json()) || []) : [];
    let hubAcct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === cleanEmail ||
        (userId && String(a?.data?.user_id || '') === String(userId))
    );
    if (!hubAcct?.id && active) {
      const createRes = await fetch(`${cfg.hubUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
        method: 'POST',
        headers: hUpsert,
        body: JSON.stringify({
          app_slug: appSlug,
          entity_type: 'account',
          slug: normalizeEmailAccountSlug(cleanEmail),
          name: String(name || cleanEmail).trim(),
          status: 'ACTIVE',
          is_active: true,
          data: { email: cleanEmail, ...(userId ? { user_id: userId } : {}) },
        }),
      });
      if (createRes.ok) {
        hubAcct = ((await createRes.json()) || [])[0] || null;
      }
    }
    if (!hubAcct?.id) {
      return { ok: !active, skipped: true, reason: 'Hub account not found.' };
    }

    const roleRowsRes = await fetch(
      `${cfg.hubUrl}/rest/v1/entities?entity_type=eq.role&app_slug=in.(${encodeURIComponent(appSlug)},synolic-hub)&is_active=eq.true&select=id,app_slug,slug,name`,
      { headers: hRead }
    );
    const roleRows = roleRowsRes.ok ? ((await roleRowsRes.json()) || []) : [];

    const findRoleRow = (slug) =>
      roleRows.find((r) => r.app_slug === appSlug && r.slug === slug) ||
      roleRows.find((r) => r.app_slug === 'synolic-hub' && r.slug === slug) ||
      null;

    if (active) {
      if (!cleanRole || !FINANCE_INVITE_ROLE_ALLOWLIST.has(cleanRole)) {
        return { ok: false, error: `Unsupported Finance role: ${cleanRole || 'empty'}` };
      }
      const roleRow = findRoleRow(cleanRole);
      if (!roleRow?.id) {
        return { ok: false, error: `Hub role entity not found for ${cleanRole}.` };
      }
      const findRelRes = await fetch(
        `${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(hubAcct.id)}&to_entity_id=eq.${encodeURIComponent(roleRow.id)}&relationship_type=eq.has_role&limit=1&select=id,metadata`,
        { headers: hRead }
      );
      const existingRel = findRelRes.ok ? ((await findRelRes.json()) || [])[0] || null : null;
      if (existingRel?.id) {
        const patchRes = await fetch(
          `${cfg.hubUrl}/rest/v1/relationships?id=eq.${encodeURIComponent(existingRel.id)}`,
          {
            method: 'PATCH',
            headers: hWrite,
            body: JSON.stringify({
              is_active: true,
              metadata: { ...(existingRel.metadata || {}), ...(metadata || {}), role: cleanRole },
            }),
          }
        );
        if (!patchRes.ok) {
          return { ok: false, error: `Failed to reactivate Hub role ${cleanRole}.` };
        }
      } else {
        const insRes = await fetch(`${cfg.hubUrl}/rest/v1/relationships`, {
          method: 'POST',
          headers: hubServiceHeaders(cfg.hubServiceKey, true, 'resolution=ignore-duplicates,return=minimal'),
          body: JSON.stringify({
            app_slug: appSlug,
            from_entity_id: hubAcct.id,
            to_entity_id: roleRow.id,
            relationship_type: 'has_role',
            is_active: true,
            metadata: { ...(metadata || {}), role: cleanRole },
          }),
        });
        if (!insRes.ok) {
          return { ok: false, error: `Failed to grant Hub role ${cleanRole}.` };
        }
      }
      await fetch(`${cfg.hubUrl}/rest/v1/events`, {
        method: 'POST',
        headers: hWrite,
        body: JSON.stringify({
          app_slug: appSlug,
          entity_id: hubAcct.id,
          entity_type: 'account',
          entity_slug: hubAcct.slug || normalizeEmailAccountSlug(cleanEmail),
          event_type: 'finance_l1.role_granted',
          actor: actor || cleanEmail,
          payload: { email: cleanEmail, role: cleanRole, scope: 'finance_l1', ...(metadata || {}) },
        }),
      }).catch(() => {});
      return { ok: true, role: cleanRole };
    }

    // Revoke: never deactivate protected admin roles
    const targetRoleSlugs = cleanRole
      ? [cleanRole].filter((r) => FINANCE_INVITE_ROLE_ALLOWLIST.has(r) && !PROTECTED_HUB_ROLE_SLUGS.has(r))
      : [...FINANCE_INVITE_ROLE_ALLOWLIST];
    const targetRoleIds = new Set(
      roleRows
        .filter((r) => targetRoleSlugs.includes(String(r.slug || '').toLowerCase()) && !PROTECTED_HUB_ROLE_SLUGS.has(String(r.slug || '').toLowerCase()))
        .map((r) => r.id)
    );
    const revokedRoles = [];
    if (targetRoleIds.size > 0) {
      const relRes = await fetch(
        `${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(hubAcct.id)}&relationship_type=eq.has_role&is_active=eq.true&select=id,to_entity_id`,
        { headers: hRead }
      );
      const rels = relRes.ok ? ((await relRes.json()) || []) : [];
      for (const rel of rels) {
        if (!targetRoleIds.has(rel.to_entity_id)) continue;
        const rRow = roleRows.find((r) => r.id === rel.to_entity_id);
        await fetch(`${cfg.hubUrl}/rest/v1/relationships?id=eq.${encodeURIComponent(rel.id)}`, {
          method: 'PATCH',
          headers: hWrite,
          body: JSON.stringify({ is_active: false }),
        }).catch(() => {});
        if (rRow?.slug) revokedRoles.push(rRow.slug);
      }
    }
    if (revokedRoles.length > 0) {
      await fetch(`${cfg.hubUrl}/rest/v1/events`, {
        method: 'POST',
        headers: hWrite,
        body: JSON.stringify({
          app_slug: appSlug,
          entity_id: hubAcct.id,
          entity_type: 'account',
          entity_slug: hubAcct.slug || normalizeEmailAccountSlug(cleanEmail),
          event_type: 'finance_l1.role_revoked',
          actor: actor || 'admin@cloudbaud.com',
          payload: { email: cleanEmail, revoked_roles: revokedRoles, scope: 'finance_l1' },
        }),
      }).catch(() => {});
    }
    return { ok: true, revoked_roles: revokedRoles };
  } catch (err) {
    return { ok: false, error: err?.message || 'Hub role sync failed.' };
  }
}

async function findHubAuthUserByEmail(cfg, email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cfg.hubUrl || !cfg.hubServiceKey || !cleanEmail) return null;
  try {
    const authRes = await fetch(`${cfg.hubUrl}/auth/v1/admin/users?page=1&per_page=200`, {
      headers: {
        apikey: cfg.hubServiceKey,
        Authorization: `Bearer ${cfg.hubServiceKey}`,
      },
    });
    if (!authRes.ok) return null;
    const json = await authRes.json().catch(() => ({}));
    const users = Array.isArray(json?.users) ? json.users : [];
    const match = users.find((u) => String(u?.email || '').trim().toLowerCase() === cleanEmail);
    if (!match) return null;
    return {
      id: match.id || null,
      email: String(match.email || '').trim().toLowerCase(),
      last_sign_in_at: match.last_sign_in_at || null,
      email_confirmed_at: match.email_confirmed_at || null,
      invited_at: match.invited_at || null,
    };
  } catch {
    return null;
  }
}

async function fetchHubFinanceRoleMembers(cfg, appSlug) {
  if (!cfg.hubUrl || !cfg.hubServiceKey) return [];
  try {
    const hRead = hubServiceHeaders(cfg.hubServiceKey, false);
    const [acctRes, roleRes, relRes] = await Promise.all([
      fetch(`${cfg.hubUrl}/rest/v1/entities?entity_type=eq.account&is_active=eq.true&select=id,slug,name,data&limit=500`, { headers: hRead }),
      fetch(`${cfg.hubUrl}/rest/v1/entities?entity_type=eq.role&app_slug=in.(${encodeURIComponent(appSlug)},synolic-hub)&is_active=eq.true&select=id,app_slug,slug,name&limit=200`, { headers: hRead }),
      fetch(`${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&relationship_type=eq.has_role&is_active=eq.true&select=id,from_entity_id,to_entity_id,metadata,created_at&limit=1000`, { headers: hRead }),
    ]);
    if (!acctRes.ok || !roleRes.ok || !relRes.ok) return [];
    const accounts = (await acctRes.json()) || [];
    const roles = (await roleRes.json()) || [];
    const rels = (await relRes.json()) || [];
    const acctById = new Map(accounts.map((a) => [a.id, a]));
    const roleById = new Map(roles.map((r) => [r.id, r]));

    const results = [];
    for (const rel of rels) {
      const acct = acctById.get(rel.from_entity_id);
      const roleRow = roleById.get(rel.to_entity_id);
      if (!acct || !roleRow) continue;
      const roleSlug = String(roleRow.slug || '').trim().toLowerCase();
      const email = String(acct.data?.email || '').trim().toLowerCase();
      if (!email) continue;
      const isOwner = roleSlug === 'app_admin' || roleSlug === 'app_owner';
      const isFinanceRole = FINANCE_INVITE_ROLE_ALLOWLIST.has(roleSlug);
      if (!isOwner && !isFinanceRole) continue;
      results.push({
        account_id: acct.id,
        email,
        name: String(acct.data?.full_name || acct.name || email).trim(),
        role: roleSlug,
        access: isOwner ? 'owner' : 'member',
        invite_status: isOwner ? 'owner' : 'accepted',
        invited_by: rel.metadata?.invited_by || null,
        invited_at: rel.metadata?.invited_at || null,
        accepted_at: rel.metadata?.accepted_at || rel.created_at || null,
      });
    }
    return results;
  } catch {
    return [];
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function maskEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  const at = clean.indexOf('@');
  if (at <= 0) return clean ? '***' : '';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

function resolveSafeOrigin(rawOrigin, appDomain) {
  const candidate = String(rawOrigin || '').trim().replace(/\/+$/, '');
  if (
    /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(candidate) ||
    /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(candidate)
  ) {
    return candidate;
  }
  return `https://${appDomain}`;
}

function canManageWorkspace(authz) {
  if (!authz?.caller) return false;
  if (authz.viewAs) return APP_ADMIN_ROLES.has(authz.viewAs.role);
  return Boolean(
    authz.effectiveIsAdmin ||
      isAdmin(authz.caller) ||
      authz.membership?.owned?.includes(authz.wsSlug) ||
      authz.membership?.accessBySlug?.get(authz.wsSlug) === 'owner'
  );
}

function normalizeEmailAccountSlug(email) {
  return `acct-${String(email || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
}

async function ensureSpokeAccount(cfg, appSlug, { email, name = '', userId = null }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return null;
  const acctSlug = normalizeEmailAccountSlug(cleanEmail);
  const exRes = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.account&slug=eq.${encodeURIComponent(acctSlug)}&limit=1&select=id,slug,name,status,is_active,data`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  ).catch(() => null);
  const existing = exRes && exRes.ok ? ((await exRes.json()) || [])[0] || null : null;

  const mergedData = {
    ...(existing?.data || {}),
    email: cleanEmail,
    ...(name ? { full_name: String(name).trim() } : {}),
    ...(userId ? { user_id: userId } : {}),
  };
  const nextName = String(name || existing?.name || cleanEmail).trim();

  const res = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`,
    {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
      body: JSON.stringify({
        app_slug: appSlug,
        entity_type: 'account',
        slug: acctSlug,
        name: nextName,
        status: existing?.status || 'ACTIVE',
        is_active: true,
        data: mergedData,
      }),
    }
  );
  if (!res.ok) return existing;
  const rows = await res.json().catch(() => []);
  return rows?.[0] || existing;
}

async function upsertSpokeRelationship(cfg, appSlug, { fromEntityId, toEntityId, relationshipType, metadata }) {
  const findRes = await fetch(
    `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(fromEntityId)}&to_entity_id=eq.${encodeURIComponent(toEntityId)}&relationship_type=eq.${encodeURIComponent(relationshipType)}&limit=1&select=id,is_active,metadata`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  ).catch(() => null);
  const existing = findRes && findRes.ok ? ((await findRes.json()) || [])[0] || null : null;
  if (existing?.id) {
    await fetch(
      `${cfg.spokeUrl}/rest/v1/relationships?id=eq.${encodeURIComponent(existing.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
      {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
        body: JSON.stringify({
          is_active: true,
          metadata: { ...(existing.metadata || {}), ...(metadata || {}) },
        }),
      }
    ).catch(() => {});
    return;
  }
  await fetch(`${cfg.spokeUrl}/rest/v1/relationships`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true, 'resolution=ignore-duplicates,return=minimal'),
    body: JSON.stringify({
      app_slug: appSlug,
      from_entity_id: fromEntityId,
      to_entity_id: toEntityId,
      relationship_type: relationshipType,
      is_active: true,
      metadata: metadata || {},
    }),
  }).catch(() => {});
}

async function syncHubWorkspaceMembership(
  cfg,
  { wsSlug, email, userId = null, name = '', relationshipType, metadata = {}, deactivateType = null }
) {
  if (!cfg.hubUrl || !cfg.hubServiceKey || !wsSlug || !email) return;
  try {
    const cleanEmail = String(email).trim().toLowerCase();
    const hRead = hubServiceHeaders(cfg.hubServiceKey, false);
    const hWrite = hubServiceHeaders(cfg.hubServiceKey, true, 'return=minimal');
    const [hubWsRes, hubAcctRes] = await Promise.all([
      fetch(
        `${cfg.hubUrl}/rest/v1/entities?app_slug=eq.synolic-hub&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id&limit=1`,
        { headers: hRead }
      ),
      fetch(
        `${cfg.hubUrl}/rest/v1/entities?entity_type=eq.account&is_active=eq.true&select=id,slug,data`,
        { headers: hRead }
      ),
    ]);
    const hubWs = hubWsRes.ok ? ((await hubWsRes.json()) || [])[0] : null;
    if (!hubWs?.id) return;

    const accounts = hubAcctRes.ok ? ((await hubAcctRes.json()) || []) : [];
    let hubAcct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === cleanEmail ||
        (userId && String(a?.data?.user_id || '') === String(userId))
    );
    if (!hubAcct?.id) {
      const acctRes = await fetch(
        `${cfg.hubUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`,
        {
          method: 'POST',
          headers: hubServiceHeaders(cfg.hubServiceKey, true, 'resolution=merge-duplicates,return=representation'),
          body: JSON.stringify({
            app_slug: 'synolic-hub',
            entity_type: 'account',
            slug: normalizeEmailAccountSlug(cleanEmail),
            name: String(name || cleanEmail).trim(),
            status: 'ACTIVE',
            is_active: true,
            data: { email: cleanEmail, ...(userId ? { user_id: userId } : {}) },
          }),
        }
      );
      if (acctRes.ok) {
        hubAcct = ((await acctRes.json()) || [])[0] || null;
      }
    }
    if (!hubAcct?.id) return;

    if (deactivateType) {
      await fetch(
        `${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.synolic-hub&from_entity_id=eq.${encodeURIComponent(hubAcct.id)}&to_entity_id=eq.${encodeURIComponent(hubWs.id)}&relationship_type=eq.${encodeURIComponent(deactivateType)}&is_active=eq.true`,
        {
          method: 'PATCH',
          headers: hWrite,
          body: JSON.stringify({ is_active: false }),
        }
      ).catch(() => {});
    }

    if (relationshipType) {
      const findRelRes = await fetch(
        `${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.synolic-hub&from_entity_id=eq.${encodeURIComponent(hubAcct.id)}&to_entity_id=eq.${encodeURIComponent(hubWs.id)}&relationship_type=eq.${encodeURIComponent(relationshipType)}&limit=1&select=id,metadata`,
        { headers: hRead }
      ).catch(() => null);
      const exRel = findRelRes && findRelRes.ok ? ((await findRelRes.json()) || [])[0] || null : null;
      if (exRel?.id) {
        await fetch(
          `${cfg.hubUrl}/rest/v1/relationships?id=eq.${encodeURIComponent(exRel.id)}`,
          {
            method: 'PATCH',
            headers: hWrite,
            body: JSON.stringify({
              is_active: true,
              metadata: { ...(exRel.metadata || {}), ...metadata },
            }),
          }
        ).catch(() => {});
      } else {
        await fetch(`${cfg.hubUrl}/rest/v1/relationships`, {
          method: 'POST',
          headers: hubServiceHeaders(cfg.hubServiceKey, true, 'resolution=ignore-duplicates,return=minimal'),
          body: JSON.stringify({
            app_slug: 'synolic-hub',
            from_entity_id: hubAcct.id,
            to_entity_id: hubWs.id,
            relationship_type: relationshipType,
            is_active: true,
            metadata,
          }),
        }).catch(() => {});
      }
    }
  } catch {
    // Non-blocking Hub sync
  }
}

async function ensureHubAuthUser(
  cfg,
  { email, name = '', appSlug = 'cloudbaud', workspaceSlug = '', role = 'member' }
) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cfg.hubUrl || !cfg.hubServiceKey || !cleanEmail) {
    return { ok: false, skipped: true, reason: 'Missing Hub auth admin configuration' };
  }
  try {
    const authHeaders = {
      apikey: cfg.hubServiceKey,
      'Content-Type': 'application/json',
    };
    if (!String(cfg.hubServiceKey || '').startsWith('sb_secret_')) {
      authHeaders.Authorization = `Bearer ${cfg.hubServiceKey}`;
    }
    const res = await fetch(`${cfg.hubUrl}/auth/v1/admin/users`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        email: cleanEmail,
        email_confirm: true,
        user_metadata: {
          ...(name ? { full_name: String(name).trim() } : {}),
          invited_app: appSlug,
          ...(workspaceSlug ? { invited_workspace: workspaceSlug } : {}),
          invited_role: role,
        },
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      return { ok: true, created: true, userId: body?.id || body?.user?.id || null };
    }
    const msg = String(body?.msg || body?.message || body?.error_description || body?.error || '').toLowerCase();
    const code = String(body?.error_code || body?.code || '').toLowerCase();
    if (
      res.status === 422 ||
      code === 'email_exists' ||
      msg.includes('already been registered') ||
      msg.includes('already exists')
    ) {
      return { ok: true, created: false, alreadyExists: true, userId: null };
    }
    return { ok: false, status: res.status, error: body?.msg || body?.message || `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: err?.message || 'Hub auth user provisioning failed' };
  }
}

function buildWorkspaceInviteEmailHtml({
  inviteeName,
  workspaceName,
  role,
  inviterEmail,
  inviteUrl,
  expiryLabel,
  appDomain,
  emailTheme,
}) {
  const theme = emailTheme || resolveEmailTheme(null, { appDomain });
  const normalizedDomain = theme.domain;
  const logoUrl = theme.cardLogoUrl;
  const appName = theme.appName || 'CloudBaud';
  const ctaBg = escapeHtml(theme.ctaBgHex);
  const ctaFg = escapeHtml(theme.ctaFgHex);
  const linkHex = escapeHtml(theme.linkHex);
  const darkAccentHex = escapeHtml(theme.darkAccentHex);
  const darkBgHex = escapeHtml(theme.headerBgHex);

  const safeWsName = escapeHtml(workspaceName || 'Workspace');
  const safeRole = escapeHtml(role || 'member');
  const safeInviter = escapeHtml(inviterEmail || `team@${normalizedDomain}`);
  const safeInvitee = escapeHtml(inviteeName || 'there');
  const safeUrl = escapeHtml(inviteUrl);
  const safeExpiry = escapeHtml(expiryLabel || '14 days');
  const safeDomain = escapeHtml(normalizedDomain);
  const safeLogoUrl = escapeHtml(logoUrl);
  const safeAppName = escapeHtml(appName);
  const safeShortCode = escapeHtml(appName.slice(0, 2).toUpperCase() || 'CB');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>Workspace Invitation — ${safeWsName}</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; }
    .em-btn-a, .em-btn-a:link, .em-btn-a:visited, .em-btn-a span { color: ${ctaFg} !important; text-decoration: none !important; }
    .em-strong, .em-strong:link, .em-strong:visited { color: #0f172a !important; text-decoration: none !important; }
    .em-link, .em-link:visited { color: ${linkHex} !important; }
    @media (prefers-color-scheme: dark) {
      .em-bg { background-color: ${darkBgHex} !important; }
      .em-card { background-color: #111827 !important; border-color: #1e293b !important; }
      .em-divider { border-top-color: #1e293b !important; }
      .em-brand, .em-heading, .em-strong, .em-strong:link, .em-strong:visited { color: #f8fafc !important; }
      .em-text { color: #cbd5e1 !important; }
      .em-muted { color: #94a3b8 !important; }
      .em-eyebrow, .em-link, .em-link:visited { color: ${darkAccentHex} !important; }
      .em-url-box { background-color: ${darkBgHex} !important; border-color: #1e293b !important; }
      .em-btn-td, .em-btn-a { background-color: ${ctaBg} !important; border-color: ${ctaBg} !important; }
    }
    [data-ogsc] .em-brand, [data-ogsc] .em-heading, [data-ogsc] .em-strong { color: #f8fafc !important; }
    [data-ogsc] .em-text { color: #cbd5e1 !important; }
    [data-ogsc] .em-muted { color: #94a3b8 !important; }
    [data-ogsc] .em-eyebrow, [data-ogsc] .em-link { color: ${darkAccentHex} !important; }
    [data-ogsb] .em-bg { background-color: ${darkBgHex} !important; }
    [data-ogsb] .em-card { background-color: #111827 !important; border-color: #1e293b !important; }
    [data-ogsb] .em-url-box { background-color: ${darkBgHex} !important; border-color: #1e293b !important; }
    [data-ogsb] .em-btn-td, [data-ogsb] .em-btn-a { background-color: ${ctaBg} !important; border-color: ${ctaBg} !important; }
  </style>
</head>
<body class="em-bg" style="margin:0; padding:0; background-color:#f1f5f9; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing:antialiased;">
  <span style="display:none; max-height:0; overflow:hidden; opacity:0; mso-hide:all;">${safeInviter} invited you to collaborate in ${safeWsName} on ${safeAppName}.</span>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="em-bg" style="background-color:#f1f5f9;">
    <tr>
      <td align="center" style="padding:36px 16px;">
        <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" class="em-card" style="width:100%; max-width:560px; background-color:#ffffff; border:1px solid #e2e8f0; border-radius:12px; border-collapse:separate;">
          <tr>
            <td style="padding:32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="66" valign="middle" style="padding-right:12px;">
                    <img src="${safeLogoUrl}" alt="${safeShortCode}" width="54" height="34" style="display:block; border:0; outline:none; text-decoration:none; border-radius:8px;" />
                  </td>
                  <td valign="middle">
                    <div class="em-brand" style="font-size:18px; font-weight:700; line-height:1.2; letter-spacing:-0.02em; color:#0f172a;">${safeAppName}</div>
                    <div class="em-eyebrow" style="font-size:11px; font-weight:700; line-height:1.3; letter-spacing:0.08em; text-transform:uppercase; color:${linkHex}; margin-top:2px;">Workspace Invitation</div>
                  </td>
                </tr>
              </table>

              <div class="em-divider" style="border-top:1px solid #e2e8f0; margin:20px 0 24px;"></div>

              <h1 class="em-heading" style="font-size:22px; font-weight:700; line-height:1.3; color:#0f172a; margin:0 0 14px;">
                You're invited to ${safeWsName}
              </h1>

              <p class="em-text" style="font-size:15px; line-height:1.6; color:#334155; margin:0 0 14px;">
                Hi ${safeInvitee},
              </p>

              <p class="em-text" style="font-size:15px; line-height:1.6; color:#334155; margin:0 0 8px;">
                <a href="mailto:${safeInviter}" class="em-strong" style="color:#0f172a; font-weight:600; text-decoration:none;">${safeInviter}</a> invited you to collaborate in the <strong class="em-strong" style="color:#0f172a;">${safeWsName}</strong> workspace as a <strong class="em-strong" style="color:#0f172a;">${safeRole}</strong>.
              </p>

              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0;">
                <tr>
                  <td align="center" bgcolor="${ctaBg}" class="em-btn-td" style="background-color:${ctaBg}; border-radius:8px;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="em-btn-a" style="display:inline-block; background-color:${ctaBg}; border:1px solid ${ctaBg}; border-radius:8px; color:${ctaFg}; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size:15px; font-weight:600; line-height:1.2; text-decoration:none; padding:13px 26px;"><span style="color:${ctaFg}; text-decoration:none;">Accept Workspace Invitation</span></a>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td class="em-url-box" style="background-color:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:14px 16px;">
                    <div class="em-muted" style="font-size:12px; line-height:1.5; color:#64748b; margin-bottom:4px;">
                      Or copy and paste this link into your browser:
                    </div>
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="em-link" style="font-size:12px; line-height:1.5; color:${linkHex}; word-break:break-all; text-decoration:underline;">${safeUrl}</a>
                  </td>
                </tr>
              </table>

              <p class="em-muted" style="font-size:12px; line-height:1.5; color:#64748b; margin:18px 0 0;">
                This invitation expires on ${safeExpiry}.
              </p>
            </td>
          </tr>
        </table>

        <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:560px;">
          <tr>
            <td align="center" class="em-muted" style="padding:16px 12px 0; font-size:12px; line-height:1.5; color:#64748b;">
              Sent by ${safeAppName} &middot; ${safeDomain}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendWorkspaceFeedbackNotification(
  cfg,
  appDomain,
  { workspaceSlug, senderName, senderEmail, messageType, content, meta, appSlug = 'cloudbaud', notifyTo }
) {
  const toEmail = String(notifyTo || 'jish.nath@cloudbaud.com').trim().toLowerCase();
  if (!toEmail || toEmail === String(senderEmail || '').trim().toLowerCase()) {
    return { sent: false, skipped: true };
  }

  const activeThemeConfig = await loadActiveThemeConfig(cfg, appSlug).catch(() => null);
  const emailTheme = resolveEmailTheme(activeThemeConfig, { appDomain, appSlug });
  const normalizedDomain = emailTheme.domain;
  const appName = emailTheme.appName || 'CloudBaud';
  const ctaBg = escapeHtml(emailTheme.ctaBgHex);
  const ctaFg = escapeHtml(emailTheme.ctaFgHex);
  const linkHex = escapeHtml(emailTheme.linkHex);
  const darkAccentHex = escapeHtml(emailTheme.darkAccentHex);
  const darkBgHex = escapeHtml(emailTheme.headerBgHex);

  const wsSlug = String(workspaceSlug || 'sc-cont-education').trim();
  const wsUrl = `https://${normalizedDomain}/collaboration/${encodeURIComponent(wsSlug)}`;
  const rating = meta?.rating === 'up' ? 'up' : meta?.rating === 'down' ? 'down' : null;
  const ratingLabel = rating === 'up' ? 'Helpful' : rating === 'down' ? 'Needs tweak' : null;
  const isFeedback = messageType === 'advisor_feedback';
  const heading = isFeedback ? 'New Advisor Feedback in Team Chat' : 'New Workspace Chat Message';
  const subjectPrefix = ratingLabel ? `${ratingLabel} — ` : '';
  const subject = `[${wsSlug}] ${subjectPrefix}New message from ${senderName || senderEmail || 'Member'}`;

  const safeWsSlug = escapeHtml(wsSlug);
  const safeSender = escapeHtml(senderName || senderEmail || 'Member');
  const safeSenderEmail = escapeHtml(senderEmail || '');
  const safeBody = escapeHtml(meta?.note || content || '');
  const safeQuestion = escapeHtml(meta?.question || '');
  const safeAnswer = escapeHtml(meta?.answerExcerpt || '');
  const safeUrl = escapeHtml(wsUrl);
  const safeLogoUrl = escapeHtml(emailTheme.cardLogoUrl);
  const safeAppName = escapeHtml(appName);
  const safeDomain = escapeHtml(normalizedDomain);

  const badgeBg = rating === 'up' ? '#ecfdf5' : rating === 'down' ? '#fffbeb' : '#f1f5f9';
  const badgeFg = rating === 'up' ? '#047857' : rating === 'down' ? '#b45309' : '#334155';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>${escapeHtml(subject)}</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    .em-btn-a, .em-btn-a:link, .em-btn-a:visited, .em-btn-a span { color: ${ctaFg} !important; text-decoration: none !important; }
    @media (prefers-color-scheme: dark) {
      .em-bg { background-color: ${darkBgHex} !important; }
      .em-card { background-color: #111827 !important; border-color: #1e293b !important; }
      .em-brand, .em-heading { color: #f8fafc !important; }
      .em-text { color: #cbd5e1 !important; }
      .em-muted { color: #94a3b8 !important; }
      .em-box { background-color: ${darkBgHex} !important; border-color: #1e293b !important; }
      .em-eyebrow { color: ${darkAccentHex} !important; }
    }
  </style>
</head>
<body class="em-bg" style="margin:0; padding:0; background-color:#f1f5f9; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="em-bg" style="background-color:#f1f5f9;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" class="em-card" style="width:100%; max-width:560px; background-color:#ffffff; border:1px solid #e2e8f0; border-radius:12px; border-collapse:separate;">
          <tr>
            <td style="padding:28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="64" valign="middle" style="padding-right:12px;">
                    <img src="${safeLogoUrl}" alt="CB" width="54" height="34" style="display:block; border:0; border-radius:8px;" />
                  </td>
                  <td valign="middle">
                    <div class="em-brand" style="font-size:17px; font-weight:700; color:#0f172a;">${safeAppName}</div>
                    <div class="em-eyebrow" style="font-size:11px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:${linkHex};">${safeWsSlug}</div>
                  </td>
                </tr>
              </table>

              <div style="border-top:1px solid #e2e8f0; margin:18px 0 20px;"></div>

              <h1 class="em-heading" style="font-size:19px; font-weight:700; color:#0f172a; margin:0 0 10px;">${escapeHtml(heading)}</h1>
              <p class="em-muted" style="font-size:13px; color:#64748b; margin:0 0 14px;">
                From <strong class="em-brand" style="color:#0f172a;">${safeSender}</strong>${safeSenderEmail ? ` (${safeSenderEmail})` : ''}
                ${ratingLabel ? ` &nbsp;&middot;&nbsp; <span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; background:${badgeBg}; color:${badgeFg};">${escapeHtml(ratingLabel)}</span>` : ''}
              </p>

              <div class="em-box em-text" style="padding:14px 16px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; font-size:14px; line-height:1.55; color:#0f172a; white-space:pre-wrap; margin-bottom:14px;">${safeBody}</div>

              ${safeQuestion || safeAnswer ? `
              <div class="em-box em-muted" style="padding:12px 14px; background:#f8fafc; border-left:3px solid ${linkHex}; border-radius:6px; font-size:12px; line-height:1.5; color:#475569; margin-bottom:16px;">
                ${safeQuestion ? `<div style="margin-bottom:6px;"><strong>Q:</strong> ${safeQuestion}</div>` : ''}
                ${safeAnswer ? `<div><strong>Advisor:</strong> ${safeAnswer}</div>` : ''}
              </div>` : ''}

              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 6px;">
                <tr>
                  <td align="center" bgcolor="${ctaBg}" style="background-color:${ctaBg}; border-radius:8px;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="em-btn-a" style="display:inline-block; background-color:${ctaBg}; border:1px solid ${ctaBg}; border-radius:8px; color:${ctaFg}; font-size:14px; font-weight:600; text-decoration:none; padding:11px 22px;"><span style="color:${ctaFg}; text-decoration:none;">Open Workspace &amp; Reply</span></a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:560px;">
          <tr>
            <td align="center" class="em-muted" style="padding:14px 12px 0; font-size:12px; color:#64748b;">
              Sent by ${safeAppName} &middot; ${safeDomain}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `${heading} (${wsSlug})`,
    `From: ${senderName || senderEmail || 'Member'}${senderEmail ? ` <${senderEmail}>` : ''}`,
    ratingLabel ? `Rating: ${ratingLabel}` : '',
    '',
    meta?.note || content || '',
    meta?.question ? `\nQ: ${meta.question}` : '',
    meta?.answerExcerpt ? `Advisor: ${meta.answerExcerpt}` : '',
    '',
    `Open workspace: ${wsUrl}`,
  ].filter(Boolean).join('\n');

  const hostingerRes = await sendTransactionalHostingerEmail(cfg.rawEnv || process.env, {
    to: toEmail,
    replyTo: senderEmail || undefined,
    fromName: `${appName} Team`,
    subject,
    html,
    text,
  });
  if (hostingerRes.configured) {
    return {
      sent: hostingerRes.sent,
      id: hostingerRes.id || null,
      provider: 'hostinger',
      ...(hostingerRes.error ? { error: hostingerRes.error } : {}),
    };
  }

  if (!cfg.resendKey) {
    return {
      sent: false,
      error: 'Email SMTP is not configured on the server (set HOSTINGER_EMAIL_USER and HOSTINGER_EMAIL_PASSWORD).',
    };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${appName} Team <team@${normalizedDomain}>`,
        to: [toEmail],
        ...(senderEmail ? { reply_to: senderEmail } : {}),
        subject,
        html,
        text,
      }),
      signal: AbortSignal.timeout(4000),
    });
    const json = await res.json().catch(() => ({}));
    return res.ok ? { sent: true, id: json?.id || null, provider: 'resend' } : { sent: false, error: json?.message || `HTTP ${res.status}` };
  } catch (err) {
    return { sent: false, error: err?.message || 'Feedback email alert failed' };
  }
}

async function sendWorkspaceInviteEmail(
  cfg,
  appDomain,
  { to, inviteeName, workspaceName, role, inviterEmail, inviteUrl, expiresAt, appSlug = 'cloudbaud' }
) {
  const activeThemeConfig = await loadActiveThemeConfig(cfg, appSlug);
  const emailTheme = resolveEmailTheme(activeThemeConfig, { appDomain, appSlug });
  const expiryLabel = expiresAt ? new Date(expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '14 days';
  const html = buildWorkspaceInviteEmailHtml({
    inviteeName: inviteeName || to,
    workspaceName,
    role,
    inviterEmail,
    inviteUrl,
    expiryLabel,
    appDomain,
    emailTheme,
  });

  const subject = `Invitation to collaborate in ${workspaceName || `${emailTheme.appName} Workspace`}`;
  const text = [
    `You're invited to ${workspaceName || 'Workspace'} on ${emailTheme.appName}`,
    '',
    `${inviterEmail || `team@${emailTheme.domain}`} invited you to collaborate in ${workspaceName || 'Workspace'} as ${role || 'member'}.`,
    '',
    `Accept invitation: ${inviteUrl}`,
    `Expires: ${expiryLabel}`,
  ].join('\n');

  const replyTo = inviterEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(inviterEmail).trim())
    ? String(inviterEmail).trim()
    : undefined;

  const hostingerRes = await sendTransactionalHostingerEmail(cfg.rawEnv || process.env, {
    to,
    replyTo,
    fromName: `${emailTheme.appName} Team`,
    subject,
    html,
    text,
  });
  if (hostingerRes.configured) {
    return {
      sent: hostingerRes.sent,
      id: hostingerRes.id || null,
      provider: 'hostinger',
      ...(hostingerRes.error ? { error: hostingerRes.error } : {}),
    };
  }

  if (!cfg.resendKey) {
    return {
      sent: false,
      error: 'Email SMTP is not configured on the server (set HOSTINGER_EMAIL_USER and HOSTINGER_EMAIL_PASSWORD).',
    };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${emailTheme.appName} Team <team@${emailTheme.domain}>`,
        to: [to],
        ...(replyTo ? { reply_to: replyTo } : {}),
        subject,
        html,
        text,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { sent: false, error: json?.message || json?.error || `Email API HTTP ${res.status}` };
    }
    return { sent: true, id: json?.id || null, provider: 'resend' };
  } catch (err) {
    return { sent: false, error: err?.message || 'Failed to send invite email.' };
  }
}

async function promoteInviteToMember(cfg, appSlug, appDomain, { inviteRow = null, wsRow, caller, fallbackRole = 'member' }) {
  const wsSlug = String(wsRow?.slug || inviteRow?.data?.workspace_slug || '').trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const role = String(inviteRow?.data?.role || fallbackRole || 'member').trim().toLowerCase();
  const access = role === 'owner' ? 'owner' : 'member';
  const acct = await ensureSpokeAccount(cfg, appSlug, {
    email: caller.email,
    name: inviteRow?.data?.name || '',
    userId: caller.userId || null,
  });
  if (!acct?.id || !wsRow?.id) {
    throw new Error('Could not resolve workspace or account for membership promotion.');
  }

  await fetch(
    `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&to_entity_id=eq.${encodeURIComponent(wsRow.id)}&relationship_type=eq.invited_to&is_active=eq.true`,
    {
      method: 'PATCH',
      headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
      body: JSON.stringify({ is_active: false }),
    }
  ).catch(() => {});

  const memberMeta = {
    access,
    role,
    email: caller.email,
    invited_by: inviteRow?.data?.invited_by || null,
    invited_at: inviteRow?.data?.invited_at || inviteRow?.created_at || null,
    accepted_at: nowIso,
    accepted_by: caller.email,
  };

  await upsertSpokeRelationship(cfg, appSlug, {
    fromEntityId: acct.id,
    toEntityId: wsRow.id,
    relationshipType: 'member_of',
    metadata: memberMeta,
  });

  // Atomically mark inviteRow and any sibling pending invite rows for (wsSlug, caller.email) as ACCEPTED
  const invitesToAccept = new Map();
  if (inviteRow?.id) {
    invitesToAccept.set(inviteRow.id, inviteRow);
  }
  if (wsSlug && caller.email) {
    const wsInvRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id,status,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    ).catch(() => null);
    if (wsInvRes?.ok) {
      const wsInvRows = (await wsInvRes.json()) || [];
      for (const row of wsInvRows) {
        if (!row?.id) continue;
        const rowEmail = String(row.data?.email || row.data?.invitee_email || '').trim().toLowerCase();
        const upperStatus = String(row.status || '').trim().toUpperCase();
        if (rowEmail !== caller.email) continue;
        if (upperStatus === 'REVOKED') continue;
        if (upperStatus === 'ACCEPTED' && row.data?.accepted_at) continue;
        if (!invitesToAccept.has(row.id)) {
          invitesToAccept.set(row.id, row);
        }
      }
    }
  }

  for (const row of invitesToAccept.values()) {
    await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(row.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
      {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
        body: JSON.stringify({
          status: 'ACCEPTED',
          is_active: true,
          updated_at: nowIso,
          data: {
            ...(row.data || {}),
            accepted_at: nowIso,
            accepted_by: caller.email,
            accepted_user_id: caller.userId || null,
          },
        }),
      }
    ).catch(() => {});
  }

  await syncHubWorkspaceMembership(cfg, {
    wsSlug,
    email: caller.email,
    userId: caller.userId || null,
    name: inviteRow?.data?.name || caller.email,
    relationshipType: 'member_of',
    deactivateType: 'invited_to',
    metadata: memberMeta,
  });

  await appendSpokeEvent(cfg, appSlug, appDomain, {
    entityId: inviteRow?.id || wsRow.id,
    entityType: 'workspace_invite',
    entitySlug: wsSlug,
    eventType: 'workspace_invite.accepted',
    actor: caller.email,
    payload: {
      workspace_slug: wsSlug,
      email: caller.email,
      role,
      accepted_at: nowIso,
      invite_id: inviteRow?.id || null,
    },
  });

  return { accepted_at: nowIso, role };
}

async function promoteFinanceL1Invite(cfg, appSlug, appDomain, { inviteRow = null, caller, fallbackRole = 'spouse_cofiler' }) {
  const nowIso = new Date().toISOString();
  const rawRole = String(inviteRow?.data?.role || fallbackRole || 'spouse_cofiler').trim().toLowerCase();
  const role = FINANCE_INVITE_ROLE_ALLOWLIST.has(rawRole) ? rawRole : 'spouse_cofiler';

  await ensureSpokeAccount(cfg, appSlug, {
    email: caller.email,
    name: inviteRow?.data?.name || '',
    userId: caller.userId || null,
  });

  const roleSync = await syncHubAppRole(cfg, appSlug, {
    email: caller.email,
    userId: caller.userId || null,
    name: inviteRow?.data?.name || caller.email,
    role,
    active: true,
    actor: caller.email,
    metadata: {
      role,
      scope: 'finance_l1',
      invited_by: inviteRow?.data?.invited_by || null,
      invited_at: inviteRow?.data?.invited_at || inviteRow?.created_at || null,
      accepted_at: nowIso,
      invite_id: inviteRow?.id || null,
    },
  });
  if (!roleSync.ok) {
    throw new Error(roleSync.error || `Failed to grant Finance role (${role}).`);
  }

  // Atomically mark inviteRow and any sibling pending finance invite rows for caller.email as ACCEPTED
  const invitesToAccept = new Map();
  if (inviteRow?.id) invitesToAccept.set(inviteRow.id, inviteRow);
  if (caller.email) {
    const finInvRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&data->>workspace_slug=eq.${FINANCE_DIRECT_SCOPE_SLUG}&is_active=eq.true&select=id,status,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    ).catch(() => null);
    if (finInvRes?.ok) {
      for (const row of (await finInvRes.json()) || []) {
        if (!row?.id) continue;
        const rowEmail = String(row.data?.email || row.data?.invitee_email || '').trim().toLowerCase();
        const upperStatus = String(row.status || '').trim().toUpperCase();
        if (rowEmail !== caller.email) continue;
        if (upperStatus === 'REVOKED') continue;
        if (upperStatus === 'ACCEPTED' && row.data?.accepted_at) continue;
        if (!invitesToAccept.has(row.id)) invitesToAccept.set(row.id, row);
      }
    }
  }

  for (const row of invitesToAccept.values()) {
    await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(row.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
      {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
        body: JSON.stringify({
          status: 'ACCEPTED',
          is_active: true,
          updated_at: nowIso,
          data: {
            ...(row.data || {}),
            accepted_at: nowIso,
            accepted_by: caller.email,
            accepted_user_id: caller.userId || null,
          },
        }),
      }
    ).catch(() => {});
  }

  await appendSpokeEvent(cfg, appSlug, appDomain, {
    entityId: inviteRow?.id || null,
    entityType: 'workspace_invite',
    entitySlug: FINANCE_DIRECT_SCOPE_SLUG,
    eventType: 'workspace_invite.accepted',
    actor: caller.email,
    payload: {
      workspace_slug: FINANCE_DIRECT_SCOPE_SLUG,
      invite_scope: 'finance_l1',
      email: caller.email,
      role,
      accepted_at: nowIso,
      invite_id: inviteRow?.id || null,
    },
  });

  return { accepted_at: nowIso, role };
}

// Whose rows an owner-scoped request targets. Non-admins can only ever target themselves.
function resolveOwnerId(caller, requested) {
  const req = String(requested || '').trim();
  if (req && UUID_RE.test(req) && isAdmin(caller)) return req;
  return caller?.userId || null;
}

function accessDenied(message = 'Not allowed for this entity type.') {
  return { status: 403, body: { ok: false, error: message } };
}

function resolveAppIdentity(env = process.env) {
  return {
    appSlug: String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase(),
    appDomain: String(env.APP_DOMAIN || env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase(),
  };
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
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '')
      .trim()
      .replace(/\/$/, ''),
    hubKey: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '').trim(),
    hubServiceKey: String(env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || env.SUPABASE_HUB_SERVICE_ROLE_KEY || '').trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
      .trim()
      .replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
    seatecApiUrl: String(env.SEATEC_API_URL || 'https://seattle-technical.com')
      .trim()
      .replace(/\/$/, ''),
    seatecCorpusToken: String(env.SEATEC_CORPUS_API_TOKEN || '').trim(),
    resendKey: String(env.RESEND_API_KEY || '').trim(),
    rawEnv: env,
  };
}

const SEATEC_CORPUS_WORKSPACES = new Set(['sc-cont-education', 'sc-bootcamp']);
const SEATEC_CORPUS_ENTITY_TYPES = new Set(['advisor_doc', 'advisor_qa']);

function isSeatecCorpusRequest(entityType, workspaceSlug) {
  return (
    SEATEC_CORPUS_ENTITY_TYPES.has(String(entityType || '').trim().toLowerCase()) &&
    SEATEC_CORPUS_WORKSPACES.has(String(workspaceSlug || '').trim().toLowerCase())
  );
}

function seatecCorpusHeaders(cfg, actorEmail = '') {
  return {
    'Content-Type': 'application/json',
    'X-Seatec-Corpus-Token': cfg.seatecCorpusToken || '',
    ...(actorEmail ? { 'X-Synolic-Actor': actorEmail } : {}),
  };
}

function hubServiceHeaders(hubServiceKey, write = false, prefer = 'return=representation') {
  const headers = {
    apikey: hubServiceKey,
    'Accept-Profile': 'udm',
  };
  if (!String(hubServiceKey || '').startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${hubServiceKey}`;
  }
  if (write) {
    headers['Content-Profile'] = 'udm';
    headers['Content-Type'] = 'application/json';
    headers.Prefer = prefer;
  }
  return headers;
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

function sha256Prefix32(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 32);
}

function stableStringify(value) {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v === undefined ? null : v)).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

function computeChangedFields(prevObj, nextObj, { ignoreKeys = new Set() } = {}) {
  const a = prevObj && typeof prevObj === 'object' ? prevObj : {};
  const b = nextObj && typeof nextObj === 'object' ? nextObj : {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const changed = [];
  for (const k of [...keys].sort()) {
    if (ignoreKeys.has(k)) continue;
    if (stableStringify(a[k]) !== stableStringify(b[k])) {
      changed.push(k);
    }
  }
  return changed;
}

const HUB_CALLER_CACHE_TTL_MS = 45_000;
const HUB_CALLER_CACHE_MAX = 200;
const hubCallerCache = new Map();

async function verifyHubCaller(headers, cfg, appSlug, appDomain) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }

  const cacheKey = crypto.createHash('sha256').update(`${token}|${appSlug}|${appDomain}`).digest('hex');
  const now = Date.now();
  const cached = hubCallerCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }
  if (cached) hubCallerCache.delete(cacheKey);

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
      // Fallback below only if RPC returned nothing
    }
  }

  if (roles.length === 0) {
    if (email === `admin@${appDomain}` || (appSlug === 'cloudbaud' && email === 'jish.nath@cloudbaud.com')) {
      roles = ['app_admin'];
    } else if (email === 'admin@synolic.tech') {
      roles = ['sys_admin'];
    }
  }

  const fullName = String(user?.user_metadata?.full_name || user?.user_metadata?.name || '').trim() || null;
  const caller = { ok: true, email, userId: user.id || null, roles, fullName };
  if (hubCallerCache.size >= HUB_CALLER_CACHE_MAX) {
    for (const [k, v] of hubCallerCache.entries()) {
      if (now >= v.expiresAt) hubCallerCache.delete(k);
    }
    while (hubCallerCache.size >= HUB_CALLER_CACHE_MAX) {
      const oldestKey = hubCallerCache.keys().next().value;
      if (oldestKey === undefined) break;
      hubCallerCache.delete(oldestKey);
    }
  }
  hubCallerCache.set(cacheKey, { value: caller, expiresAt: now + HUB_CALLER_CACHE_TTL_MS });
  return caller;
}

async function resolveCallerTaskIdentity(cfg, appSlug, caller, viewAs = null) {
  const emailSet = new Set();
  const nameSet = new Set();

  const addToken = (set, raw) => {
    const clean = String(raw || '').trim().toLowerCase();
    if (clean.length >= 3) set.add(clean);
  };

  const isImpersonatingPerson = Boolean(viewAs?.active && (viewAs.email || viewAs.name));
  let resolvedUserId = null;
  let emailLower = '';

  if (isImpersonatingPerson) {
    addToken(emailSet, viewAs.email);
    addToken(nameSet, viewAs.name);
    emailLower = String(viewAs.email || '').trim().toLowerCase();
  } else {
    addToken(emailSet, caller?.email);
    addToken(nameSet, caller?.fullName);
    resolvedUserId = String(caller?.userId || '').trim().toLowerCase() || null;
    emailLower = String(caller?.email || '').trim().toLowerCase();
  }

  const ingestRows = (rows) => {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      const rowEmail = String(row?.data?.email || row?.data?.invitee_email || '').trim().toLowerCase();
      const rowUid = String(row?.data?.user_id || row?.data?.accepted_user_id || '').trim().toLowerCase();
      const rowNameLower = String(row?.name || '').trim().toLowerCase();
      const matches =
        (emailLower && rowEmail === emailLower) ||
        (resolvedUserId && rowUid && rowUid === resolvedUserId) ||
        (isImpersonatingPerson && !emailLower && nameSet.size > 0 && rowNameLower && nameSet.has(rowNameLower));
      if (!matches) continue;

      if (!resolvedUserId && rowUid && UUID_RE.test(rowUid)) {
        resolvedUserId = rowUid;
      }

      addToken(emailSet, rowEmail);
      addToken(nameSet, row?.name);
      addToken(nameSet, row?.data?.full_name);
      addToken(nameSet, row?.data?.display_name);
      addToken(nameSet, row?.data?.name);

      const rawSlug = String(row?.slug || '').trim().toLowerCase();
      if (
        rawSlug &&
        !rawSlug.startsWith('acct-') &&
        !rawSlug.startsWith('owner-') &&
        !rawSlug.startsWith('sysadmin-') &&
        !rawSlug.startsWith('contact-') &&
        !rawSlug.startsWith('ws-inv-')
      ) {
        addToken(nameSet, rawSlug.replace(/-/g, ' '));
      }
    }
  };

  const fetches = [
    fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(account,contact,workspace_invite)&is_active=eq.true&select=entity_type,slug,name,data&limit=500`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    )
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
  ];

  if (cfg.hubUrl && cfg.hubServiceKey) {
    fetches.push(
      fetch(
        `${cfg.hubUrl}/rest/v1/entities?entity_type=eq.account&is_active=eq.true&select=slug,name,data&limit=200`,
        { headers: hubServiceHeaders(cfg.hubServiceKey, false) }
      )
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => [])
    );
  }

  const results = await Promise.all(fetches);
  for (const list of results) ingestRows(list);

  return {
    email: (isImpersonatingPerson ? viewAs.email : caller?.email) || [...emailSet][0] || null,
    emails: [...emailSet],
    userId: resolvedUserId,
    names: [...nameSet],
    isViewAs: isImpersonatingPerson,
  };
}

async function appendSpokeEvent(cfg, appSlug, appDomain, { entityId, entityType, entitySlug, eventType, actor, payload }) {
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const operationKey = sha256Prefix32(`synolic|operation|v1|${appDomain}|${entityType}|${eventType}|${entitySlug || entityId || 'list'}`);
  const attemptKey = sha256Prefix32(`synolic|attempt|v1|${runId}|${operationKey}|1`);
  const eventKey = sha256Prefix32(`synolic|event|v1|${runId}|${operationKey}|${eventType}|1`);

  await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_id: entityId || null,
      entity_type: entityType || 'entity',
      entity_slug: entitySlug || null,
      event_type: eventType,
      actor: actor || 'system',
      payload: {
        kind: payload?.kind || 'entity_audit',
        app_domain: appDomain,
        operation_key: operationKey,
        attempt_key: attemptKey,
        event_key: eventKey,
        ...payload,
        timestamp: new Date().toISOString(),
      },
    }),
  }).catch(() => {});
}

function buildSlug(entityType, rawSlug, rawName) {
  const candidate = String(rawSlug || rawName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (candidate) return candidate.slice(0, 120);
  return `${entityType}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function normalizeOrganizationTaxIds(data) {
  const out = data && typeof data === 'object' ? { ...data } : {};
  for (const key of ['ssn', 'dob', 'personal_tin']) {
    if (key in out && out[key] !== undefined && out[key] !== null && String(out[key]).trim() !== '') {
      return {
        ok: false,
        error: 'Personal SSN/DOB fields are prohibited on organization records; use business UBI and/or EIN.',
      };
    }
  }

  if ('ubi' in out) {
    if (out.ubi === null || out.ubi === undefined || String(out.ubi).trim() === '') {
      out.ubi = null;
    } else {
      const digits = String(out.ubi).replace(/[\s-]+/g, '');
      if (!/^\d{9}$/.test(digits)) {
        return {
          ok: false,
          error: 'WA UBI must be exactly 9 digits (e.g. 604077179 or 604-077-179).',
        };
      }
      out.ubi = digits;
    }
  }

  if ('ein' in out) {
    if (out.ein === null || out.ein === undefined || String(out.ein).trim() === '') {
      out.ein = null;
    } else {
      const digits = String(out.ein).replace(/[\s-]+/g, '');
      if (!/^\d{9}$/.test(digits)) {
        return {
          ok: false,
          error: 'Federal EIN must be 9 digits (XX-XXXXXXX).',
        };
      }
      out.ein = `${digits.slice(0, 2)}-${digits.slice(2)}`;
    }
  }

  if ('state_of_formation' in out) {
    if (out.state_of_formation === null || out.state_of_formation === undefined || String(out.state_of_formation).trim() === '') {
      out.state_of_formation = null;
    } else {
      out.state_of_formation = String(out.state_of_formation).trim().toUpperCase();
    }
  }

  if ('w9_on_file' in out) {
    out.w9_on_file = Boolean(out.w9_on_file);
  }

  const hasUbi = Boolean(out.ubi);
  const hasEin = Boolean(out.ein);
  const isWa = String(out.state_of_formation || '').toUpperCase() === 'WA';
  if (!hasUbi && !hasEin) {
    out.tax_id_status = 'MISSING';
  } else if (hasEin && (!isWa || hasUbi)) {
    out.tax_id_status = 'COMPLETE';
  } else {
    out.tax_id_status = 'PARTIAL';
  }

  return { ok: true, data: out };
}

function normalizePersonNameServer(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[.,]+/g, '')
    .replace(/\s+/g, ' ');
}

function resolveTaskWorkspaceSlugServer(row, rawWorkspaces = []) {
  const rd = row?.data && typeof row.data === 'object' ? row.data : {};
  const explicit = String(rd.workspace_slug || rd.source_workspace_slug || '').trim().toLowerCase();
  if (explicit && SLUG_RE.test(explicit)) return explicit;

  const slugSet = new Set();
  const compactToSlug = new Map();
  for (const ws of Array.isArray(rawWorkspaces) ? rawWorkspaces : []) {
    const s = String(ws?.slug || '').trim().toLowerCase();
    if (!s) continue;
    slugSet.add(s);
    const compactSlug = s.replace(/[^a-z0-9]/g, '');
    if (compactSlug && !compactToSlug.has(compactSlug)) compactToSlug.set(compactSlug, s);
    const nameCompact = String(ws?.name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (nameCompact && !compactToSlug.has(nameCompact)) compactToSlug.set(nameCompact, s);
    const targetApp = String(ws?.data?.target_app_slug || ws?.target_app_slug || '').trim().toLowerCase();
    if (targetApp) {
      const targetCompact = targetApp.replace(/[^a-z0-9]/g, '');
      if (targetCompact && !compactToSlug.has(targetCompact)) compactToSlug.set(targetCompact, s);
    }
  }

  const rowSlug = String(row?.slug || '').trim();
  const xrefMatch = rowSlug.match(/^xref-([a-z0-9-]+?)-(?:task|item|work|bug)/i);
  if (xrefMatch) {
    const raw = String(xrefMatch[1] || '').toLowerCase();
    if (slugSet.has(raw)) return raw;
    const compact = raw.replace(/[^a-z0-9]/g, '');
    if (compactToSlug.has(compact)) return compactToSlug.get(compact);
  }

  const rawTitle = String(row?.name || rd.title || '').trim();
  const bracketMatch = rawTitle.match(/^\[([^\]]+)\]/);
  if (bracketMatch) {
    const compactTag = String(bracketMatch[1] || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (compactTag && compactToSlug.has(compactTag)) {
      return compactToSlug.get(compactTag);
    }
  }

  const sourceApp = String(rd.source_app_slug || row?.app_slug || '').trim().toLowerCase();
  if (sourceApp && sourceApp !== 'cloudbaud') {
    if (slugSet.has(sourceApp)) return sourceApp;
    const compactApp = sourceApp.replace(/[^a-z0-9]/g, '');
    if (compactToSlug.has(compactApp)) return compactToSlug.get(compactApp);
  }

  return null;
}

async function fetchHubAppRoleAssignees(cfg, targetAppSlug) {
  if (!cfg.hubUrl || !cfg.hubServiceKey || !targetAppSlug) return [];
  try {
    const hRead = hubServiceHeaders(cfg.hubServiceKey, false);
    const [acctRes, roleRes, relRes] = await Promise.all([
      fetch(`${cfg.hubUrl}/rest/v1/entities?entity_type=eq.account&is_active=eq.true&select=id,slug,name,data&limit=500`, { headers: hRead }),
      fetch(`${cfg.hubUrl}/rest/v1/entities?entity_type=eq.role&app_slug=in.(${encodeURIComponent(targetAppSlug)},synolic-hub)&is_active=eq.true&select=id,app_slug,slug,name&limit=200`, { headers: hRead }),
      fetch(`${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(targetAppSlug)}&relationship_type=eq.has_role&is_active=eq.true&select=from_entity_id,to_entity_id,metadata&limit=1000`, { headers: hRead }),
    ]);
    if (!acctRes.ok || !roleRes.ok || !relRes.ok) return [];
    const accounts = (await acctRes.json()) || [];
    const roles = (await roleRes.json()) || [];
    const rels = (await relRes.json()) || [];
    const acctById = new Map(accounts.map((a) => [a.id, a]));
    const roleById = new Map(roles.map((r) => [r.id, r]));
    const out = [];
    for (const rel of rels) {
      const acct = acctById.get(rel.from_entity_id);
      const roleRow = roleById.get(rel.to_entity_id);
      if (!acct || !roleRow) continue;
      const email = String(acct.data?.email || '').trim().toLowerCase();
      if (!email) continue;
      const roleSlug = String(roleRow.slug || '').trim().toLowerCase();
      const isOwner = roleSlug === 'app_admin' || roleSlug === 'app_owner';
      out.push({
        id: acct.id,
        email,
        name: String(acct.data?.full_name || acct.data?.display_name || acct.name || email).trim(),
        role: roleSlug,
        invite_status: isOwner ? 'owner' : 'accepted',
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function loadAllowedAssigneesForWorkspace(cfg, appSlug, appDomain, wsSlug, rawWorkspaces = null) {
  const cleanWs = wsSlug ? String(wsSlug).trim().toLowerCase() : null;
  let wsList = Array.isArray(rawWorkspaces) ? rawWorkspaces : null;
  if (!wsList && cleanWs) {
    const res = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,data&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&is_active=eq.true&limit=200`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    ).catch(() => null);
    wsList = res && res.ok ? ((await res.json()) || []) : [];
  }

  const ws = cleanWs ? (wsList || []).find((w) => String(w?.slug || '').trim().toLowerCase() === cleanWs) || null : null;
  const statusRank = { owner: 4, accepted: 3, pending: 2, invited: 2, expired: 1 };
  const byEmail = new Map();

  const upsert = (cand) => {
    const email = String(cand?.email || '').trim().toLowerCase();
    if (!email) return;
    const rawName = String(cand?.name || email).trim();
    const status = String(cand?.invite_status || 'accepted').trim().toLowerCase();
    if (status === 'revoked') return;
    const role = String(cand?.role || '').trim().toLowerCase();
    const existing = byEmail.get(email);
    if (!existing) {
      byEmail.set(email, { id: cand?.id || email, email, name: rawName, role, invite_status: status });
      return;
    }
    const exRank = statusRank[existing.invite_status] || 0;
    const candRank = statusRank[status] || 0;
    const betterName =
      rawName && !rawName.includes('@') && (existing.name.includes('@') || rawName.length > existing.name.length)
        ? rawName
        : existing.name;
    byEmail.set(email, {
      id: existing.id || cand?.id || email,
      email,
      name: betterName,
      role: candRank > exRank ? role || existing.role : existing.role || role,
      invite_status: candRank > exRank ? status : existing.invite_status,
    });
  };

  // Canonical app owners are always valid assignees.
  upsert({ email: `admin@${appDomain}`, name: 'App Admin', role: 'app_admin', invite_status: 'owner' });
  if (appSlug === 'cloudbaud') {
    upsert({ email: 'jish.nath@cloudbaud.com', name: 'Jishnu Nath', role: 'app_admin', invite_status: 'owner' });
  }

  if (!cleanWs) {
    // CloudBaud Root tasks: strictly CloudBaud app Hub role holders.
    const rootHolders = await fetchHubAppRoleAssignees(cfg, appSlug);
    for (const h of rootHolders) upsert(h);
    const items = [...byEmail.values()].sort((a, b) => a.name.localeCompare(b.name));
    return { workspace: null, workspaceName: 'CloudBaud Root', items };
  }

  const targetAppSlug = String(ws?.data?.target_app_slug || '').trim().toLowerCase();
  const hubReadPromise =
    cfg.hubUrl && cfg.hubServiceKey
      ? (async () => {
          const h = hubServiceHeaders(cfg.hubServiceKey, false);
          const hubWsRes = await fetch(
            `${cfg.hubUrl}/rest/v1/entities?app_slug=eq.synolic-hub&entity_type=eq.workspace&slug=eq.${encodeURIComponent(cleanWs)}&is_active=eq.true&select=id&limit=1`,
            { headers: h }
          ).catch(() => null);
          const hubWs = hubWsRes && hubWsRes.ok ? ((await hubWsRes.json()) || [])[0] : null;
          if (!hubWs?.id) return [];
          const hubRelRes = await fetch(
            `${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.synolic-hub&to_entity_id=eq.${encodeURIComponent(hubWs.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=from_entity_id,relationship_type,metadata&limit=500`,
            { headers: h }
          ).catch(() => null);
          const hubRels = hubRelRes && hubRelRes.ok ? ((await hubRelRes.json()) || []) : [];
          const ids = [...new Set(hubRels.map((r) => r.from_entity_id).filter(Boolean))];
          if (ids.length === 0) return [];
          const entRes = await fetch(
            `${cfg.hubUrl}/rest/v1/entities?id=in.(${ids.join(',')})&is_active=eq.true&select=id,name,data`,
            { headers: h }
          ).catch(() => null);
          const entById = new Map((entRes && entRes.ok ? ((await entRes.json()) || []) : []).map((e) => [e.id, e]));
          return hubRels.map((rel) => {
            const ent = entById.get(rel.from_entity_id);
            const email = String(ent?.data?.email || rel.metadata?.email || '').trim().toLowerCase();
            const access = String(rel.metadata?.access || (rel.relationship_type === 'invited_to' ? 'invited' : 'member')).toLowerCase();
            const role = String(rel.metadata?.role || access).toLowerCase();
            return {
              id: ent?.id || rel.from_entity_id,
              email,
              name: String(ent?.data?.full_name || ent?.data?.display_name || ent?.name || email).trim(),
              role,
              invite_status: access === 'owner' ? 'owner' : rel.relationship_type === 'member_of' ? 'accepted' : 'pending',
            };
          });
        })()
      : Promise.resolve([]);

  const spokeRelPromise = ws?.id
    ? (async () => {
        const relRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=from_entity_id,relationship_type,metadata&limit=500`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ).catch(() => null);
        const rels = relRes && relRes.ok ? ((await relRes.json()) || []) : [];
        const ids = [...new Set(rels.map((r) => r.from_entity_id).filter(Boolean))];
        const entById = new Map();
        if (ids.length > 0) {
          const entRes = await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&id=in.(${ids.join(',')})&is_active=eq.true&select=id,name,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null);
          if (entRes && entRes.ok) {
            for (const e of (await entRes.json()) || []) entById.set(e.id, e);
          }
        }
        return rels.map((rel) => {
          const ent = entById.get(rel.from_entity_id);
          const email = String(ent?.data?.email || rel.metadata?.email || '').trim().toLowerCase();
          const access = String(rel.metadata?.access || (rel.relationship_type === 'invited_to' ? 'invited' : 'member')).toLowerCase();
          const role = String(rel.metadata?.role || ent?.data?.role || access).toLowerCase();
          return {
            id: ent?.id || rel.from_entity_id,
            email,
            name: String(ent?.data?.full_name || ent?.data?.display_name || ent?.name || email).trim(),
            role,
            invite_status: access === 'owner' ? 'owner' : rel.relationship_type === 'member_of' ? 'accepted' : 'pending',
          };
        });
      })()
    : Promise.resolve([]);

  const invitePromise = fetch(
    `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(invite,workspace_invite,member_invite)&data->>workspace_slug=eq.${encodeURIComponent(cleanWs)}&is_active=eq.true&select=id,name,status,data&limit=300`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  )
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);

  const targetAppRolesPromise =
    targetAppSlug && SLUG_RE.test(targetAppSlug)
      ? fetchHubAppRoleAssignees(cfg, targetAppSlug)
      : Promise.resolve([]);

  const [spokeMembers, hubMembers, inviteRows, targetRoleMembers] = await Promise.all([
    spokeRelPromise,
    hubReadPromise,
    invitePromise,
    targetAppRolesPromise,
  ]);

  for (const m of spokeMembers) upsert(m);
  for (const m of hubMembers) upsert(m);
  for (const m of targetRoleMembers) upsert(m);
  for (const inv of Array.isArray(inviteRows) ? inviteRows : []) {
    const upperStatus = String(inv?.status || '').trim().toUpperCase();
    if (upperStatus === 'REVOKED') continue;
    const email = String(inv?.data?.email || inv?.data?.invitee_email || '').trim().toLowerCase();
    if (!email) continue;
    const status = upperStatus === 'ACCEPTED' || inv?.data?.accepted_at ? 'accepted' : 'pending';
    upsert({
      id: inv.id,
      email,
      name: String(inv?.data?.name || inv?.name || email).trim(),
      role: String(inv?.data?.role || 'member').trim().toLowerCase(),
      invite_status: status,
    });
  }

  const items = [...byEmail.values()].sort((a, b) => a.name.localeCompare(b.name));
  return {
    workspace: cleanWs,
    workspaceName: ws?.name || cleanWs,
    items,
  };
}

async function validateTaskAssigneeInWorkspace({ cfg, appSlug, appDomain, taskRow, incomingData }) {
  const rawAssignee = incomingData?.assignee;
  const rawEmail = incomingData?.assignee_email;
  const cleanEmail = rawEmail ? String(rawEmail).trim().toLowerCase() : '';
  const cleanName = rawAssignee ? String(rawAssignee).trim() : '';

  if ((!cleanEmail && !cleanName) || cleanName.toLowerCase() === 'unassigned') {
    return { ok: true, cleared: true };
  }

  const wsRes = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,data&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&is_active=eq.true&limit=200`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  ).catch(() => null);
  const rawWorkspaces = wsRes && wsRes.ok ? ((await wsRes.json()) || []) : [];

  const taskWsSlug = resolveTaskWorkspaceSlugServer(taskRow, rawWorkspaces);
  const allowed = await loadAllowedAssigneesForWorkspace(cfg, appSlug, appDomain, taskWsSlug, rawWorkspaces);

  const normCandidate = normalizePersonNameServer(cleanName);
  const matched =
    (cleanEmail && allowed.items.find((p) => p.email === cleanEmail)) ||
    allowed.items.find(
      (p) =>
        (cleanName && p.email === cleanName.toLowerCase()) ||
        (normCandidate && normalizePersonNameServer(p.name) === normCandidate)
    ) ||
    null;

  if (!matched) {
    return {
      ok: false,
      status: 422,
      code: 'ASSIGNEE_NOT_IN_WORKSPACE',
      error: `Assignee must belong to workspace "${allowed.workspaceName}". Invite them to "${allowed.workspaceName}" first.`,
    };
  }

  return {
    ok: true,
    canonicalAssignee: matched.name || matched.email,
    canonicalEmail: matched.email || null,
    workspace: allowed.workspace,
    workspaceName: allowed.workspaceName,
  };
}

export async function handleEntitiesRequest({ method, url, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  const { appSlug, appDomain } = resolveAppIdentity(env);
  if (!cfg.hubUrl || !cfg.hubKey || !cfg.spokeUrl || !cfg.spokeKey) {
    return { status: 500, body: { ok: false, error: 'Hub or Spoke credentials are not configured on the server.' } };
  }

  const parsedUrl = new URL(url || '/api/entities', 'http://localhost');
  const upperMethod = String(method || 'GET').toUpperCase();

  if (upperMethod === 'GET') {
    const kind = String(parsedUrl.searchParams.get('kind') || 'entities').trim().toLowerCase();

    if (kind === 'events') {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };

      const eventType = String(parsedUrl.searchParams.get('event_type') || '').trim();
      const wsParam = String(
        parsedUrl.searchParams.get('workspace') || getHeader(headers, 'x-synolic-workspace') || ''
      ).trim().toLowerCase();
      const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit') || 100), 1), 500);
      const callerIsAdmin = isAdmin(caller);

      if (!callerIsAdmin) {
        if (!wsParam || !SLUG_RE.test(wsParam)) {
          return { status: 403, body: { ok: false, error: 'Access denied.' } };
        }
        const authz = await authorizeWorkspaceAccess(cfg, appSlug, appDomain, headers, wsParam, {
          allowPublicJobWorkspace: false,
        });
        if (!authz.ok) {
          return { status: 403, body: { ok: false, error: 'Access denied.' } };
        }
      }

      let qs = `select=id,app_slug,entity_id,entity_type,entity_slug,event_type,actor,payload,created_at&app_slug=eq.${encodeURIComponent(appSlug)}&order=created_at.desc&limit=${limit}`;
      if (eventType) qs += `&event_type=eq.${encodeURIComponent(eventType)}`;
      if (!callerIsAdmin && wsParam) {
        qs += `&payload->>workspace_slug=eq.${encodeURIComponent(wsParam)}`;
      }

      const res = await fetch(`${cfg.spokeUrl}/rest/v1/events?${qs}`, {
        headers: spokeHeaders(cfg.spokeKey, false),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return { status: res.status, body: { ok: false, error: `Events read failed: ${txt.slice(0, 200)}` } };
      }
      const rawItems = (await res.json()) || [];
      const items = callerIsAdmin
        ? rawItems
        : rawItems.filter((ev) => String(ev?.payload?.workspace_slug || '').trim().toLowerCase() === wsParam);
      return { status: 200, body: { ok: true, items } };
    }

    if (kind === 'workspace_members') {
      const requestedScope = String(parsedUrl.searchParams.get('workspace') || '').trim().toLowerCase();
      if (isDirectFinanceScope(requestedScope)) {
        const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
        if (!caller.ok) {
          return { status: caller.status, body: { ok: false, error: caller.error } };
        }
        if (!isAdmin(caller) || isNonAdminViewAsHeader(headers, caller)) {
          return accessDenied('Only app administrators can manage direct Finance access.');
        }
        const [hubMembers, invRes] = await Promise.all([
          fetchHubFinanceRoleMembers(cfg, appSlug),
          fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(invite,workspace_invite,member_invite)&data->>workspace_slug=eq.${FINANCE_DIRECT_SCOPE_SLUG}&is_active=eq.true&select=id,slug,name,status,created_at,updated_at,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null),
        ]);
        const inviteRows = invRes && invRes.ok ? ((await invRes.json()) || []) : [];

        const rank = { owner: 4, accepted: 3, pending: 2, expired: 1 };
        const byEmail = new Map();
        const mergeFinMember = (cand, { preferUnacceptedInvite = false } = {}) => {
          const key = String(cand.email || '').trim().toLowerCase();
          if (!key) return;
          const ex = byEmail.get(key);
          const unacceptedOverridesPreseededRole =
            preferUnacceptedInvite &&
            ex &&
            ex.invite_status === 'accepted' &&
            !ex.accepted_from_invite &&
            (cand.invite_status === 'pending' || cand.invite_status === 'expired');
          if (!ex || unacceptedOverridesPreseededRole || (rank[cand.invite_status] || 0) > (rank[ex.invite_status] || 0)) {
            byEmail.set(key, { ...(ex || {}), ...cand });
          } else {
            if (cand.invite_id && !ex.invite_id) ex.invite_id = cand.invite_id;
            if (cand.invited_by && !ex.invited_by) ex.invited_by = cand.invited_by;
            if (cand.invited_at && !ex.invited_at) ex.invited_at = cand.invited_at;
            if (cand.accepted_at && !ex.accepted_at) ex.accepted_at = cand.accepted_at;
            if (cand.expires_at && !ex.expires_at) ex.expires_at = cand.expires_at;
          }
        };

        for (const m of hubMembers) {
          mergeFinMember({
            id: m.account_id || m.email,
            name: m.name,
            email: m.email,
            role: m.role,
            access: m.access,
            invite_status: m.invite_status,
            invited_by: m.invited_by,
            invited_at: m.invited_at,
            accepted_at: m.accepted_at,
            invite_scope: 'finance_l1',
          });
        }

        for (const inv of inviteRows) {
          const email = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
          if (!email) continue;
          const upperStatus = String(inv.status || '').trim().toUpperCase();
          const expiresAt = inv.data?.expires_at || null;
          const acceptedAt = inv.data?.accepted_at || null;
          let inviteStatus = 'pending';
          if (acceptedAt || upperStatus === 'ACCEPTED') {
            inviteStatus = 'accepted';
          } else if (expiresAt && Number.isFinite(new Date(expiresAt).getTime()) && new Date(expiresAt).getTime() < Date.now()) {
            inviteStatus = 'expired';
          }
          const token = String(inv.data?.token || '').trim();
          mergeFinMember(
            {
              id: inv.id,
              invite_id: inv.id,
              name: String(inv.data?.name || inv.name || email).trim(),
              email,
              role: String(inv.data?.role || 'spouse_cofiler').trim().toLowerCase(),
              access: inviteStatus === 'accepted' ? 'member' : 'invited',
              invite_status: inviteStatus,
              accepted_from_invite: inviteStatus === 'accepted',
              invited_by: inv.data?.invited_by || null,
              invited_at: inv.data?.invited_at || inv.created_at || null,
              accepted_at: acceptedAt,
              expires_at: expiresAt,
              invite_scope: 'finance_l1',
              email_sent: inv.data?.email_sent,
              last_reminded_at: inv.data?.last_reminded_at || null,
              ...(token && (inviteStatus === 'pending' || inviteStatus === 'expired')
                ? { invite_path: `/workspace-invite/${token}` }
                : {}),
            },
            { preferUnacceptedInvite: inviteStatus === 'pending' || inviteStatus === 'expired' }
          );
        }

        const sortOrder = { owner: 0, accepted: 1, pending: 2, expired: 3 };
        const cleanedItems = [...byEmail.values()].sort((a, b) => {
          const diff = (sortOrder[a.invite_status] ?? 9) - (sortOrder[b.invite_status] ?? 9);
          if (diff !== 0) return diff;
          return String(a.name || '').localeCompare(String(b.name || ''));
        });
        const summary = cleanedItems.reduce(
          (acc, item) => {
            acc.total += 1;
            if (item.invite_status === 'owner') acc.owners += 1;
            else if (item.invite_status === 'accepted') acc.accepted += 1;
            else if (item.invite_status === 'expired') acc.expired += 1;
            else acc.pending += 1;
            return acc;
          },
          { total: 0, owners: 0, accepted: 0, pending: 0, expired: 0 }
        );

        return {
          status: 200,
          body: {
            ok: true,
            workspace: FINANCE_DIRECT_SCOPE_SLUG,
            workspaceName: 'Finance',
            canManage: true,
            summary,
            items: cleanedItems,
          },
        };
      }

      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        parsedUrl.searchParams.get('workspace'),
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug, ws, includePrivate: includeEmail } = authz;
      const canManage = Boolean(includeEmail && canManageWorkspace(authz));
      if (!ws?.id) {
        return {
          status: 200,
          body: {
            ok: true,
            workspace: wsSlug,
            workspaceName: wsSlug,
            canManage,
            summary: { total: 0, owners: 0, accepted: 0, pending: 0, expired: 0 },
            items: [],
          },
        };
      }

      const [relRes, invRes] = await Promise.all([
        fetch(
          `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=from_entity_id,relationship_type,metadata,created_at`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ),
        fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(invite,workspace_invite,member_invite)&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id,slug,name,status,created_at,updated_at,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ),
      ]);
      const rels = relRes.ok ? ((await relRes.json()) || []) : [];
      const inviteRows = invRes.ok ? ((await invRes.json()) || []) : [];

      const inviteByEmail = new Map();
      for (const inv of inviteRows) {
        const invWs = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
        if (invWs && invWs !== wsSlug) continue;
        const email = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
        if (!email) continue;
        const prev = inviteByEmail.get(email);
        const prevTime = prev ? new Date(prev.updated_at || prev.created_at || 0).getTime() : 0;
        const nextTime = new Date(inv.updated_at || inv.created_at || 0).getTime();
        if (!prev || nextTime >= prevTime) {
          inviteByEmail.set(email, inv);
        }
      }

      const memberIds = [...new Set(rels.map((r) => r.from_entity_id).filter(Boolean))];
      const entityById = new Map();
      if (memberIds.length > 0) {
        const entRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&id=in.(${memberIds.join(',')})&is_active=eq.true&select=id,entity_type,slug,name,status,created_at,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        );
        if (entRes.ok) {
          for (const e of (await entRes.json()) || []) entityById.set(e.id, e);
        }
      }

      const computeInviteStatus = ({ access, role, relType, status, expiresAt, acceptedAt }) => {
        if (access === 'owner' || role === 'owner') return 'owner';
        const upperStatus = String(status || '').trim().toUpperCase();
        if (relType === 'member_of' || acceptedAt || upperStatus === 'ACCEPTED' || upperStatus === 'ACTIVE') {
          return 'accepted';
        }
        if (expiresAt) {
          const expMs = new Date(expiresAt).getTime();
          if (Number.isFinite(expMs) && expMs < Date.now()) {
            return 'expired';
          }
        }
        return 'pending';
      };

      const items = [];
      const itemByKey = new Map();

      const mergeOrPushMember = (candidate) => {
        const key = candidate._dedupeKey;
        if (!key) return;
        const existing = itemByKey.get(key);
        if (!existing) {
          itemByKey.set(key, candidate);
          items.push(candidate);
          return;
        }
        const rank = { owner: 4, accepted: 3, pending: 2, expired: 1 };
        const exRank = rank[existing.invite_status] || 0;
        const candRank = rank[candidate.invite_status] || 0;
        if (candRank > exRank) {
          Object.assign(existing, {
            ...candidate,
            allowed_apps: candidate.allowed_apps || existing.allowed_apps,
            invited_from_app: candidate.invited_from_app || existing.invited_from_app,
            invited_by: candidate.invited_by || existing.invited_by,
            invited_at: candidate.invited_at || existing.invited_at,
            accepted_at: candidate.accepted_at || existing.accepted_at,
            expires_at: candidate.expires_at || existing.expires_at,
            invite_id: candidate.invite_id || existing.invite_id,
            invite_path: candidate.invite_path || existing.invite_path,
            email_sent: candidate.email_sent ?? existing.email_sent,
            last_reminded_at: candidate.last_reminded_at || existing.last_reminded_at,
          });
        } else {
          if (candidate.allowed_apps && !existing.allowed_apps) existing.allowed_apps = candidate.allowed_apps;
          if (candidate.invited_from_app && !existing.invited_from_app) existing.invited_from_app = candidate.invited_from_app;
          if (candidate.invited_by && !existing.invited_by) existing.invited_by = candidate.invited_by;
          if (candidate.invited_at && !existing.invited_at) existing.invited_at = candidate.invited_at;
          if (candidate.accepted_at && !existing.accepted_at) existing.accepted_at = candidate.accepted_at;
          if (candidate.expires_at && !existing.expires_at) existing.expires_at = candidate.expires_at;
          if (candidate.invite_id && !existing.invite_id) existing.invite_id = candidate.invite_id;
          if (candidate.invite_path && !existing.invite_path) existing.invite_path = candidate.invite_path;
          if (existing.email_sent === undefined && candidate.email_sent !== undefined) existing.email_sent = candidate.email_sent;
          if (candidate.last_reminded_at && !existing.last_reminded_at) existing.last_reminded_at = candidate.last_reminded_at;
        }
      };

      // Sort Spoke relationships so member_of (and owner) are processed before invited_to
      const sortedRels = [...rels].sort((a, b) => {
        const score = (r) => (r.metadata?.access === 'owner' ? 0 : r.relationship_type === 'member_of' ? 1 : 2);
        return score(a) - score(b);
      });

      for (const rel of sortedRels) {
        const ent = entityById.get(rel.from_entity_id);
        const email = String(ent?.data?.email || rel.metadata?.email || '').trim().toLowerCase();
        const inv = email ? inviteByEmail.get(email) : null;
        const rawName = String(ent?.data?.full_name || ent?.data?.display_name || inv?.data?.name || ent?.name || email || '').trim();
        const displayName =
          !includeEmail && rawName.includes('@')
            ? rawName.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
            : rawName || 'Workspace Member';
        const dedupeKey = email || ent?.id || rel.from_entity_id;
        if (!dedupeKey) continue;
        const access = String(rel.metadata?.access || (rel.relationship_type === 'invited_to' ? 'invited' : 'member')).toLowerCase();
        const role = String(rel.metadata?.role || inv?.data?.role || ent?.data?.role || access).toLowerCase();
        const allowedApps = Array.isArray(rel.metadata?.allowed_apps) ? rel.metadata.allowed_apps : undefined;
        const invitedFromApp = rel.metadata?.invited_from_app || undefined;
        const invitedAt = rel.metadata?.invited_at || inv?.data?.invited_at || inv?.created_at || rel.created_at || null;
        const acceptedAt =
          rel.metadata?.accepted_at ||
          inv?.data?.accepted_at ||
          (rel.relationship_type === 'member_of' && access !== 'owner' ? rel.created_at || ent?.created_at || null : null);
        const expiresAt = rel.metadata?.expires_at || inv?.data?.expires_at || null;
        const inviteStatus = computeInviteStatus({
          access,
          role,
          relType: rel.relationship_type,
          status: rel.relationship_type === 'invited_to' ? 'INVITED' : ent?.status || 'ACTIVE',
          expiresAt,
          acceptedAt,
        });
        const invToken = inv?.data?.token || '';
        mergeOrPushMember({
          _dedupeKey: dedupeKey,
          id: ent?.id || rel.from_entity_id,
          name: displayName,
          email: includeEmail ? email : undefined,
          access,
          role,
          status: inviteStatus === 'owner' || inviteStatus === 'accepted' ? 'ACTIVE' : inviteStatus === 'expired' ? 'EXPIRED' : 'INVITED',
          invite_status: inviteStatus,
          ...(allowedApps ? { allowed_apps: allowedApps } : {}),
          ...(invitedFromApp ? { invited_from_app: invitedFromApp } : {}),
          ...(includeEmail && (rel.metadata?.invited_by || inv?.data?.invited_by)
            ? { invited_by: String(rel.metadata?.invited_by || inv?.data?.invited_by) }
            : {}),
          ...(includeEmail && invitedAt ? { invited_at: invitedAt } : {}),
          ...(includeEmail && acceptedAt ? { accepted_at: acceptedAt } : {}),
          ...(includeEmail && expiresAt && inviteStatus !== 'accepted' && inviteStatus !== 'owner' ? { expires_at: expiresAt } : {}),
          ...(includeEmail && inv?.data?.email_sent !== undefined ? { email_sent: Boolean(inv.data.email_sent) } : {}),
          ...(includeEmail && inv?.data?.last_reminded_at ? { last_reminded_at: inv.data.last_reminded_at } : {}),
          ...(canManage && inv?.id ? { invite_id: inv.id } : {}),
          ...(canManage && invToken && (inviteStatus === 'pending' || inviteStatus === 'expired')
            ? { invite_path: `/workspace-invite/${invToken}` }
            : {}),
        });
      }

      // Merge canonical Hub workspace collaborators (synolic-hub workspace member_of / invited_to)
      if (cfg.hubUrl && cfg.hubServiceKey) {
        try {
          const h = hubServiceHeaders(cfg.hubServiceKey, false);
          const hubWsRes = await fetch(
            `${cfg.hubUrl}/rest/v1/entities?app_slug=eq.synolic-hub&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id&limit=1`,
            { headers: h }
          );
          const hubWs = hubWsRes.ok ? ((await hubWsRes.json()) || [])[0] : null;
          if (hubWs?.id) {
            const hubRelRes = await fetch(
              `${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.synolic-hub&to_entity_id=eq.${encodeURIComponent(hubWs.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=from_entity_id,relationship_type,metadata,created_at`,
              { headers: h }
            );
            const hubRels = hubRelRes.ok ? ((await hubRelRes.json()) || []) : [];
            const hubMemberIds = [...new Set(hubRels.map((r) => r.from_entity_id).filter(Boolean))];
            const hubEntById = new Map();
            if (hubMemberIds.length > 0) {
              const hubEntRes = await fetch(
                `${cfg.hubUrl}/rest/v1/entities?id=in.(${hubMemberIds.join(',')})&is_active=eq.true&select=id,entity_type,slug,name,status,created_at,data`,
                { headers: h }
              );
              if (hubEntRes.ok) {
                for (const e of (await hubEntRes.json()) || []) hubEntById.set(e.id, e);
              }
            }
            const sortedHubRels = [...hubRels].sort((a, b) => {
              const score = (r) => (r.metadata?.access === 'owner' ? 0 : r.relationship_type === 'member_of' ? 1 : 2);
              return score(a) - score(b);
            });
            for (const rel of sortedHubRels) {
              const ent = hubEntById.get(rel.from_entity_id);
              const email = String(ent?.data?.email || rel.metadata?.email || '').trim().toLowerCase();
              const dedupeKey = email || ent?.id || rel.from_entity_id;
              if (!dedupeKey) continue;
              const inv = email ? inviteByEmail.get(email) : null;
              const rawName = String(ent?.data?.full_name || ent?.data?.display_name || inv?.data?.name || ent?.name || email || '').trim();
              const displayName =
                !includeEmail && rawName.includes('@')
                  ? rawName.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
                  : rawName || 'Workspace Member';
              const access = String(rel.metadata?.access || (rel.relationship_type === 'invited_to' ? 'invited' : 'member')).toLowerCase();
              const role = String(rel.metadata?.workspace_role || rel.metadata?.role || inv?.data?.role || ent?.data?.role || access).toLowerCase();
              const allowedApps = Array.isArray(rel.metadata?.allowed_apps) ? rel.metadata.allowed_apps : undefined;
              const invitedFromApp = rel.metadata?.invited_from_app || undefined;
              const invitedAt = rel.metadata?.invited_at || inv?.data?.invited_at || inv?.created_at || rel.created_at || null;
              const acceptedAt =
                rel.metadata?.accepted_at ||
                inv?.data?.accepted_at ||
                (rel.relationship_type === 'member_of' && access !== 'owner' ? rel.created_at || ent?.created_at || null : null);
              const expiresAt = rel.metadata?.expires_at || inv?.data?.expires_at || null;
              const inviteStatus = computeInviteStatus({
                access,
                role,
                relType: rel.relationship_type,
                status: rel.relationship_type === 'invited_to' ? 'INVITED' : ent?.status || 'ACTIVE',
                expiresAt,
                acceptedAt,
              });
              const invToken = inv?.data?.token || '';
              mergeOrPushMember({
                _dedupeKey: dedupeKey,
                id: ent?.id || rel.from_entity_id,
                name: displayName,
                email: includeEmail ? email : undefined,
                access,
                role,
                status: inviteStatus === 'owner' || inviteStatus === 'accepted' ? 'ACTIVE' : inviteStatus === 'expired' ? 'EXPIRED' : 'INVITED',
                invite_status: inviteStatus,
                ...(allowedApps ? { allowed_apps: allowedApps } : {}),
                ...(invitedFromApp ? { invited_from_app: invitedFromApp } : {}),
                ...(includeEmail && (rel.metadata?.invited_by || inv?.data?.invited_by)
                  ? { invited_by: String(rel.metadata?.invited_by || inv?.data?.invited_by) }
                  : {}),
                ...(includeEmail && invitedAt ? { invited_at: invitedAt } : {}),
                ...(includeEmail && acceptedAt ? { accepted_at: acceptedAt } : {}),
                ...(includeEmail && expiresAt && inviteStatus !== 'accepted' && inviteStatus !== 'owner' ? { expires_at: expiresAt } : {}),
                ...(includeEmail && inv?.data?.email_sent !== undefined ? { email_sent: Boolean(inv.data.email_sent) } : {}),
                ...(includeEmail && inv?.data?.last_reminded_at ? { last_reminded_at: inv.data.last_reminded_at } : {}),
                ...(canManage && inv?.id ? { invite_id: inv.id } : {}),
                ...(canManage && invToken && (inviteStatus === 'pending' || inviteStatus === 'expired')
                  ? { invite_path: `/workspace-invite/${invToken}` }
                  : {}),
              });
            }
          }
        } catch {
          // Non-blocking Hub collaborator merge
        }
      }

      // Include invite entities scoped to this workspace slug (both pending/expired and accepted)
      for (const inv of inviteRows) {
        const invWs = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
        if (invWs !== wsSlug) continue;
        const email = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
        const dedupeKey = email || inv.id;
        const rawName = String(inv.data?.name || inv.name || email || 'Invited Collaborator').trim();
        const role = String(inv.data?.role || 'collaborator').toLowerCase();
        const acceptedAt = inv.data?.accepted_at || null;
        const expiresAt = inv.data?.expires_at || null;
        const inviteStatus = computeInviteStatus({
          access: acceptedAt || String(inv.status || '').toUpperCase() === 'ACCEPTED' ? 'member' : 'invited',
          role,
          relType: acceptedAt || String(inv.status || '').toUpperCase() === 'ACCEPTED' ? 'member_of' : 'invited_to',
          status: inv.status || 'INVITED',
          expiresAt,
          acceptedAt,
        });
        const invToken = inv.data?.token || '';
        mergeOrPushMember({
          _dedupeKey: dedupeKey,
          id: inv.id,
          name: !includeEmail && rawName.includes('@') ? rawName.split('@')[0] : rawName,
          email: includeEmail ? email : undefined,
          access: inviteStatus === 'accepted' ? 'member' : 'invited',
          role,
          status: inviteStatus === 'accepted' ? 'ACTIVE' : inviteStatus === 'expired' ? 'EXPIRED' : 'INVITED',
          invite_status: inviteStatus,
          ...(includeEmail && inv.data?.invited_by ? { invited_by: String(inv.data.invited_by) } : {}),
          ...(includeEmail && (inv.data?.invited_at || inv.created_at) ? { invited_at: inv.data?.invited_at || inv.created_at } : {}),
          ...(includeEmail && acceptedAt ? { accepted_at: acceptedAt } : {}),
          ...(includeEmail && expiresAt && inviteStatus !== 'accepted' ? { expires_at: expiresAt } : {}),
          ...(includeEmail && inv.data?.email_sent !== undefined ? { email_sent: Boolean(inv.data.email_sent) } : {}),
          ...(includeEmail && inv.data?.last_reminded_at ? { last_reminded_at: inv.data.last_reminded_at } : {}),
          ...(canManage ? { invite_id: inv.id } : {}),
          ...(canManage && invToken && (inviteStatus === 'pending' || inviteStatus === 'expired')
            ? { invite_path: `/workspace-invite/${invToken}` }
            : {}),
        });
      }

      const sortOrder = { owner: 0, accepted: 1, pending: 2, expired: 3 };
      const cleanedItems = items
        .map((item) => {
          const copy = { ...item };
          delete copy._dedupeKey;
          return copy;
        })
        .sort((a, b) => {
          const diff = (sortOrder[a.invite_status] ?? 9) - (sortOrder[b.invite_status] ?? 9);
          if (diff !== 0) return diff;
          return String(a.name || '').localeCompare(String(b.name || ''));
        });

      // Non-managers (editors, members, viewers, recruiters, etc.) may only see active members (never pending/expired invites).
      const visibleItems = canManage
        ? cleanedItems
        : cleanedItems.filter(
            (item) => item.invite_status === 'owner' || item.invite_status === 'accepted'
          );

      const summary = visibleItems.reduce(
        (acc, item) => {
          acc.total += 1;
          if (item.invite_status === 'owner') acc.owners += 1;
          else if (item.invite_status === 'accepted') acc.accepted += 1;
          else if (item.invite_status === 'expired') acc.expired += 1;
          else acc.pending += 1;
          return acc;
        },
        { total: 0, owners: 0, accepted: 0, pending: 0, expired: 0 }
      );

      return {
        status: 200,
        body: {
          ok: true,
          workspace: wsSlug,
          workspaceName: ws.name || wsSlug,
          canManage,
          summary,
          items: visibleItems,
        },
      };
    }

    if (kind === 'task_assignees') {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) {
        return { status: caller.status, body: { ok: false, error: caller.error } };
      }
      const rawWsParam = String(parsedUrl.searchParams.get('workspace') || '').trim().toLowerCase();
      const targetWs = rawWsParam && rawWsParam !== 'root' ? rawWsParam : null;
      if (targetWs && !SLUG_RE.test(targetWs)) {
        return { status: 400, body: { ok: false, error: 'Invalid workspace slug.' } };
      }

      if (!isAdmin(caller)) {
        if (targetWs) {
          const authz = await authorizeWorkspaceAccess(cfg, appSlug, appDomain, headers, targetWs);
          if (!authz.ok) {
            return { status: authz.status, body: { ok: false, error: authz.error } };
          }
        } else {
          return {
            status: 200,
            body: {
              ok: true,
              workspace: null,
              workspaceName: 'CloudBaud Root',
              items: [
                {
                  id: caller.userId || caller.email,
                  email: caller.email,
                  name: caller.email,
                  role: (caller.roles && caller.roles[0]) || 'member',
                  invite_status: 'accepted',
                },
              ],
            },
          };
        }
      }

      const result = await loadAllowedAssigneesForWorkspace(cfg, appSlug, appDomain, targetWs);
      return {
        status: 200,
        body: {
          ok: true,
          workspace: result.workspace,
          workspaceName: result.workspaceName,
          items: result.items,
        },
      };
    }

    if (kind === 'workspace_invite_suggestions') {
      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        parsedUrl.searchParams.get('workspace'),
        { allowPublicJobWorkspace: false }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug, ws, includePrivate: includeEmail } = authz;
      const canManage = Boolean(includeEmail && canManageWorkspace(authz));
      if (!canManage) {
        return accessDenied('Managing workspace invitations is required to view suggested invitees.');
      }
      if (!ws?.id) {
        return { status: 200, body: { ok: true, workspace: wsSlug, engine: 'heuristic', suggestions: [] } };
      }

      // Exclude anyone already a member or already invited to this workspace
      const [relRes, invRes] = await Promise.all([
        fetch(
          `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=from_entity_id,metadata`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ),
        fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(invite,workspace_invite,member_invite)&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ),
      ]);
      const excludeEmails = new Set();
      if (authz.caller?.email) excludeEmails.add(authz.caller.email.toLowerCase());
      const rels = relRes.ok ? ((await relRes.json()) || []) : [];
      const invs = invRes.ok ? ((await invRes.json()) || []) : [];
      for (const inv of invs) {
        const em = String(inv?.data?.email || inv?.data?.invitee_email || '').trim().toLowerCase();
        if (em) excludeEmails.add(em);
      }
      const memberIds = [...new Set(rels.map((r) => r.from_entity_id).filter(Boolean))];
      for (const r of rels) {
        const em = String(r?.metadata?.email || '').trim().toLowerCase();
        if (em) excludeEmails.add(em);
      }
      if (memberIds.length > 0) {
        const entRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&id=in.(${memberIds.join(',')})&is_active=eq.true&select=data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        );
        if (entRes.ok) {
          for (const e of (await entRes.json()) || []) {
            const em = String(e?.data?.email || '').trim().toLowerCase();
            if (em) excludeEmails.add(em);
          }
        }
      }

      const skipCache = parsedUrl.searchParams.get('refresh') === '1';
      const { engine, suggestions } = await computeWorkspaceInviteSuggestions(cfg, {
        appSlug,
        wsSlug,
        ws,
        excludeEmails,
        env,
        skipCache,
      });

      return {
        status: 200,
        body: {
          ok: true,
          workspace: wsSlug,
          engine,
          suggestions,
        },
      };
    }

    if (kind === 'workspace_invite_lookup') {
      const token = String(parsedUrl.searchParams.get('token') || '').trim();
      if (!token || !INVITE_TOKEN_RE.test(token)) {
        return { status: 400, body: { ok: false, code: 'INVALID_TOKEN', error: 'Valid invitation token is required.' } };
      }

      const invRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&data->>token=eq.${encodeURIComponent(token)}&limit=1&select=id,slug,name,status,is_active,created_at,updated_at,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      if (!invRes.ok) {
        return { status: invRes.status, body: { ok: false, error: 'Failed to load invitation.' } };
      }
      const inv = ((await invRes.json()) || [])[0] || null;
      if (!inv) {
        return { status: 404, body: { ok: false, code: 'NOT_FOUND', error: 'Invitation link not found or invalid.' } };
      }

      let caller = null;
      if (getHeader(headers, 'authorization')) {
        const authRes = await verifyHubCaller(headers, cfg, appSlug, appDomain);
        if (authRes.ok) caller = authRes;
      }

      const inviteEmail = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
      const wsSlug = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
      const upperStatus = String(inv.status || '').trim().toUpperCase();
      const expiresAt = inv.data?.expires_at || null;
      const acceptedAt = inv.data?.accepted_at || null;

      let inviteStatus = 'pending';
      if (inv.is_active === false || upperStatus === 'REVOKED') {
        inviteStatus = 'revoked';
      } else if (upperStatus === 'ACCEPTED' || acceptedAt) {
        inviteStatus = 'accepted';
      } else if (expiresAt && Number.isFinite(new Date(expiresAt).getTime()) && new Date(expiresAt).getTime() < Date.now()) {
        inviteStatus = 'expired';
      }

      if (inviteStatus === 'pending' && inviteEmail) {
        await ensureHubAuthUser(cfg, {
          email: inviteEmail,
          name: inv.data?.name || inv.name || '',
          appSlug,
          workspaceSlug: wsSlug,
          role: inv.data?.role || 'member',
        });
      }

      const emailMatches = caller?.email && inviteEmail ? caller.email === inviteEmail : null;
      const showEmail = Boolean(caller && (emailMatches || isAdmin(caller)));

      return {
        status: 200,
        body: {
          ok: true,
          invite: {
            id: inv.id,
            workspace_slug: wsSlug,
            workspace_name: String(inv.data?.workspace_name || wsSlug),
            workspace_route: String(inv.data?.workspace_route || (wsSlug ? `/collaboration/${wsSlug}` : '/collaboration')),
            role: String(inv.data?.role || 'member'),
            status: String(inv.status || 'INVITED'),
            invite_status: inviteStatus,
            invited_by: inv.data?.invited_by || null,
            invited_at: inv.data?.invited_at || inv.created_at || null,
            expires_at: expiresAt,
            accepted_at: acceptedAt,
            invite_scope: inv.data?.invite_scope || null,
            masked_email: maskEmail(inviteEmail),
            invitee_email: showEmail ? inviteEmail : undefined,
            email_matches: emailMatches,
            signed_in_email: caller?.email || null,
          },
        },
      };
    }

    if (kind === 'workspace_availability') {
      const wsSlug = String(parsedUrl.searchParams.get('workspace') || '').trim().toLowerCase();
      if (!wsSlug || !SLUG_RE.test(wsSlug)) {
        return { status: 400, body: { ok: false, error: 'Valid workspace query parameter is required.' } };
      }

      // Enforce workspace access boundary: allow anonymous booking availability ONLY for
      // explicit public job_application workspaces; authenticated non-admins must hold access.
      const availAuthz = await authorizeWorkspaceAccess(cfg, appSlug, appDomain, headers, wsSlug, {
        allowPublicJobWorkspace: true,
      });
      if (!availAuthz.ok) {
        return { status: 403, body: { ok: false, error: 'Access denied.' } };
      }

      const DEFAULT_RULES = {
        timezone: 'America/Los_Angeles',
        working_days: [1, 2, 3, 4, 5],
        start_hour: 9,
        end_hour: 17,
        slot_increment_minutes: 30,
        buffer_minutes: 0,
        min_notice_hours: 2,
        window_days: 21,
        durations_minutes: [15, 30, 45],
      };

      // 1. Resolve workspace owner via saas.relationships (member_of, access = 'owner')
      const owner = await resolveWorkspaceOwner(cfg, appSlug, wsSlug);
      const { ownerEmail, ownerAccountId } = owner;
      let { ownerName } = owner;

      // 2. Load owner's booking_availability rules from saas.entities
      const availRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.booking_availability&is_active=eq.true&limit=100&select=id,slug,name,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const availRows = availRes.ok ? ((await availRes.json()) || []) : [];
      const matchedAvail =
        availRows.find((row) => String(row.data?.owner_email || '').trim().toLowerCase() === ownerEmail) ||
        availRows.find((row) => ownerAccountId && String(row.data?.owner_id || '') === String(ownerAccountId)) ||
        availRows[0] ||
        null;

      const rules = {
        ...DEFAULT_RULES,
        ...(matchedAvail?.data || {}),
      };
      if (matchedAvail?.data?.owner_name && ownerName === DEFAULT_OWNER_NAME) {
        ownerName = String(matchedAvail.data.owner_name).trim();
      }

      // 3. Load sanitized busy slots (only start_time & end_time, never private titles/notes)
      const nowMs = Date.now() - 24 * 60 * 60 * 1000;
      const busyRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(calendar_busy_slot,calendar_event)&is_active=eq.true&limit=500&select=entity_type,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const busyRows = busyRes.ok ? ((await busyRes.json()) || []) : [];
      const busySlots = [];
      for (const row of busyRows) {
        const d = row.data || {};
        if (!d.start_time || !d.end_time) continue;
        const endMs = new Date(d.end_time).getTime();
        if (!Number.isFinite(endMs) || endMs < nowMs) continue;
        const rowOwner = String(d.owner_email || d.host_email || '').trim().toLowerCase();
        const rowUser = String(d.user_email || '').trim().toLowerCase();
        const rowWs = String(d.workspace_slug || '').trim().toLowerCase();
        const matchesOwner =
          !rowOwner ||
          rowOwner === ownerEmail ||
          rowUser === ownerEmail ||
          (rowWs && rowWs === wsSlug);
        if (!matchesOwner) continue;
        busySlots.push({
          start_time: d.start_time,
          end_time: d.end_time,
        });
      }

      return {
        status: 200,
        body: {
          ok: true,
          workspace: wsSlug,
          owner: {
            name: ownerName,
            email: ownerEmail,
          },
          availability: {
            id: matchedAvail?.id || null,
            timezone: String(rules.timezone || 'America/Los_Angeles'),
            working_days: Array.isArray(rules.working_days) ? rules.working_days : DEFAULT_RULES.working_days,
            start_hour: Number.isFinite(Number(rules.start_hour)) ? Number(rules.start_hour) : 9,
            end_hour: Number.isFinite(Number(rules.end_hour)) ? Number(rules.end_hour) : 17,
            slot_increment_minutes: Number.isFinite(Number(rules.slot_increment_minutes))
              ? Number(rules.slot_increment_minutes)
              : 30,
            buffer_minutes: Number.isFinite(Number(rules.buffer_minutes)) ? Number(rules.buffer_minutes) : 0,
            min_notice_hours: Number.isFinite(Number(rules.min_notice_hours)) ? Number(rules.min_notice_hours) : 2,
            window_days: Number.isFinite(Number(rules.window_days)) ? Number(rules.window_days) : 21,
            durations_minutes: Array.isArray(rules.durations_minutes)
              ? rules.durations_minutes
              : DEFAULT_RULES.durations_minutes,
          },
          busySlots,
        },
      };
    }

    if (kind === 'alignment_comments') {
      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        parsedUrl.searchParams.get('workspace'),
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug, includePrivate } = authz;

      const cRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.alignment_comment&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&order=created_at.asc&limit=300&select=id,slug,name,created_at,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const rows = cRes.ok ? ((await cRes.json()) || []) : [];
      const items = rows.map((r) => ({
        id: r.id,
        requirementId: String(r.data?.requirement_id || ''),
        requirementTitle: String(r.data?.requirement_title || ''),
        authorName: String(r.data?.author_name || 'Reviewer'),
        authorEmail: includePrivate && r.data?.author_email ? String(r.data.author_email) : undefined,
        comment: String(r.data?.comment || ''),
        createdAt: r.created_at,
      }));
      return { status: 200, body: { ok: true, workspace: wsSlug, items } };
    }

    if (kind === 'workspace_timeline') {
      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        parsedUrl.searchParams.get('workspace'),
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug, ws, jobApp: authzJobApp, includePrivate } = authz;

      const safeJson = async (url) => {
        const res = await fetch(url, { headers: spokeHeaders(cfg.spokeKey, false) });
        if (!res.ok) return [];
        const data = await res.json().catch(() => []);
        return Array.isArray(data) ? data : [];
      };

      const [rels, invites, contactRows, eventRows, bookingRows, noteRows] = await Promise.all([
        ws?.id
          ? safeJson(
              `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=from_entity_id,relationship_type,metadata,created_at`
            )
          : Promise.resolve([]),
        safeJson(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(invite,workspace_invite,member_invite)&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id,slug,name,status,created_at,data`
        ),
        safeJson(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.contact&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=100&select=id,slug,name,status,created_at,data`
        ),
        safeJson(
          `${cfg.spokeUrl}/rest/v1/events?app_slug=eq.${encodeURIComponent(appSlug)}&entity_slug=eq.${encodeURIComponent(wsSlug)}&order=created_at.desc&limit=50&select=id,entity_type,entity_slug,event_type,actor,payload,created_at`
        ),
        safeJson(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.calendar_event&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&order=created_at.desc&limit=30&select=id,slug,name,status,created_at,data`
        ),
        safeJson(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.recruiter_note&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&order=created_at.desc&limit=30&select=id,slug,name,status,created_at,data`
        ),
      ]);

      const jobApp = authzJobApp || null;
      const memberIds = [...new Set(rels.map((r) => r.from_entity_id).filter(Boolean))];
      const entityById = new Map();
      if (memberIds.length > 0) {
        const entRows = await safeJson(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&id=in.(${memberIds.join(',')})&is_active=eq.true&select=id,entity_type,slug,name,status,created_at,data`
        );
        for (const e of entRows) entityById.set(e.id, e);
      }

      const maskDisplayName = (raw, fallback) => {
        const s = String(raw || '').trim();
        if (!s) return fallback;
        if (!includePrivate && s.includes('@')) {
          return s.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        }
        return s;
      };

      const contacts = [];
      const seenContacts = new Set();
      const pushContact = ({ id, name, email, roleLabel, status, joinedAt }) => {
        const key = email ? email.toLowerCase() : String(id || name || '').toLowerCase();
        if (!key || seenContacts.has(key)) return;
        seenContacts.add(key);
        contacts.push({
          id,
          name: maskDisplayName(name, 'Stakeholder'),
          roleLabel,
          status,
          email: includePrivate && email ? email : undefined,
          joinedAt: joinedAt || null,
        });
      };

      for (const rel of rels) {
        const ent = entityById.get(rel.from_entity_id);
        const email = String(ent?.data?.email || rel.metadata?.email || '').trim().toLowerCase();
        const rawName = String(ent?.data?.full_name || ent?.data?.display_name || ent?.name || email || '').trim();
        const access = String(rel.metadata?.access || (rel.relationship_type === 'invited_to' ? 'invited' : 'member')).toLowerCase();
        const roleLabel =
          access === 'owner'
            ? 'Candidate / Owner'
            : rel.relationship_type === 'invited_to' || access === 'invited'
            ? 'Invited Collaborator'
            : 'Workspace Collaborator';
        pushContact({
          id: ent?.id || rel.from_entity_id,
          name: rawName,
          email,
          roleLabel,
          status: rel.relationship_type === 'invited_to' ? 'Invited' : 'Active',
          joinedAt: rel.created_at || ent?.created_at,
        });
      }

      for (const inv of invites) {
        const invWs = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
        if (invWs !== wsSlug) continue;
        const email = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
        const rawName = String(inv.data?.name || inv.name || email || 'Invited Collaborator').trim();
        pushContact({
          id: inv.id,
          name: rawName,
          email,
          roleLabel: 'Invited Collaborator',
          status: String(inv.status || 'INVITED').toUpperCase() === 'ACTIVE' ? 'Active' : 'Invited',
          joinedAt: inv.created_at,
        });
      }

      for (const c of contactRows) {
        const cWs = String(c.data?.workspace_slug || c.data?.workspace || '').trim().toLowerCase();
        if (cWs !== wsSlug) continue;
        const email = String(c.data?.email || '').trim().toLowerCase();
        const roleLabel = String(c.data?.title || c.data?.role || 'Hiring Partner').trim();
        pushContact({
          id: c.id,
          name: c.name || c.data?.full_name || email,
          email,
          roleLabel,
          status: 'Active',
          joinedAt: c.created_at,
        });
      }

      const EVENT_LABELS = {
        'job_application.jd_uploaded': { title: 'Client job description uploaded', category: 'Materials' },
        'job_application.alignment_matrix_updated': { title: 'Requirement alignment matrix updated', category: 'Alignment' },
        'job_application.faq_updated': { title: 'Role FAQ updated', category: 'Q&A' },
        'job_application.cover_letter_updated': { title: 'Cover letter prepared', category: 'Cover Letter' },
        'job_application.created': { title: 'Application materials published', category: 'Workspace' },
        'job_application.updated': { title: 'Application materials updated', category: 'Workspace' },
        'workspace.created': { title: 'Application workspace initialized', category: 'Workspace' },
        'workspace.updated': { title: 'Workspace configuration updated', category: 'Workspace' },
        'recruiter.contact_created': { title: 'Contact added to CRM', category: 'Stakeholders' },
        'recruiter.contact_updated': { title: 'Contact updated in CRM', category: 'Stakeholders' },
        'recruiter.contact_recorded': { title: 'Contact recorded in CRM', category: 'Stakeholders' },
        'recruiter.invite_sent': { title: 'Cover letter & resume email sent', category: 'Communication' },
        'invite.sent': { title: 'Stakeholder invited to workspace', category: 'Stakeholders' },
        'workspace_invite.accepted': { title: 'Workspace invitation accepted', category: 'Stakeholders' },
        'workspace_invite.revoked': { title: 'Workspace invitation revoked', category: 'Stakeholders' },
        'workspace_invite.resent': { title: 'Workspace invitation resent', category: 'Stakeholders' },
        'recruiter.note_submitted': { title: 'Question or note shared', category: 'Communication' },
        'calendar.booking_created': { title: 'Interview session scheduled', category: 'Schedule' },
        'alignment.comment_added': { title: 'Comment added on alignment requirement', category: 'Alignment' },
        'resume.downloaded': { title: 'Resume PDF downloaded', category: 'Materials' },
      };

      const activities = [];
      const seenActivities = new Set();
      const pushActivity = ({ id, title, detail, category, timestamp }) => {
        if (!timestamp) return;
        const key = String(id || `${title}:${timestamp}`);
        if (seenActivities.has(key)) return;
        seenActivities.add(key);
        activities.push({ id: key, title, detail: detail || '', category: category || 'Activity', timestamp });
      };

      const TIMELINE_ENTITY_TYPES = new Set([
        'job_application',
        'workspace',
        'alignment_comment',
        'calendar_event',
        'recruiter_note',
        'invite',
        'workspace_invite',
        'member_invite',
        'contact',
      ]);

      const seenLegacyContactRecorded = new Set();
      for (const ev of eventRows) {
        if (ev.entity_type && !TIMELINE_ENTITY_TYPES.has(String(ev.entity_type).toLowerCase())) continue;
        if (ev.payload?.workspace_slug && String(ev.payload.workspace_slug).trim().toLowerCase() !== wsSlug) continue;
        if (String(ev.entity_slug || '').trim().toLowerCase() !== wsSlug) continue;
        const mapped = EVENT_LABELS[ev.event_type];
        if (!mapped) continue;
        let detail = '';
        if (ev.event_type === 'job_application.jd_uploaded' && ev.payload?.filename) {
          detail = String(ev.payload.filename);
        } else if (ev.event_type === 'job_application.alignment_matrix_updated' && Number.isFinite(Number(ev.payload?.total))) {
          detail = `${Number(ev.payload.total).toLocaleString()} qualifications mapped`;
        } else if (ev.event_type === 'recruiter.contact_updated') {
          const cName = ev.payload?.contact_name ? String(ev.payload.contact_name) : '';
          const changedList = Array.isArray(ev.payload?.changed_fields)
            ? ev.payload.changed_fields.map(String).filter(Boolean)
            : [];
          if (cName && changedList.length > 0) {
            detail = `${cName} (${changedList.join(', ')})`;
          } else {
            detail = cName || changedList.join(', ');
          }
        } else if (ev.payload?.contact_name) {
          detail = String(ev.payload.contact_name);
        } else if (ev.payload?.recipient_name) {
          detail = String(ev.payload.recipient_name);
        } else if (ev.payload?.requirement_title) {
          detail = String(ev.payload.requirement_title).slice(0, 90);
        } else if (ev.payload?.topic) {
          detail = String(ev.payload.topic);
        } else if (ev.payload?.detail) {
          detail = String(ev.payload.detail).slice(0, 120);
        }
        if (ev.event_type === 'recruiter.contact_recorded') {
          const legacyKey = String(ev.payload?.contact_name || detail || ev.id).trim().toLowerCase();
          if (seenLegacyContactRecorded.has(legacyKey)) continue;
          seenLegacyContactRecorded.add(legacyKey);
        }
        pushActivity({
          id: `evt-${ev.id}`,
          title: mapped.title,
          detail,
          category: mapped.category,
          timestamp: ev.created_at,
        });
      }

      for (const b of bookingRows) {
        const startTime = b.data?.start_time || b.created_at;
        pushActivity({
          id: `book-${b.id}`,
          title: 'Interview session scheduled',
          detail: b.data?.duration_minutes ? `${b.data.duration_minutes} min session` : '',
          category: 'Schedule',
          timestamp: startTime,
        });
      }

      for (const n of noteRows) {
        pushActivity({
          id: `note-${n.id}`,
          title: 'Note or question submitted',
          detail: n.data?.topic ? `Topic: ${String(n.data.topic)}` : '',
          category: 'Communication',
          timestamp: n.created_at,
        });
      }

      if (jobApp?.created_at && !activities.some((a) => a.title.includes('published') || a.title.includes('initialized'))) {
        pushActivity({
          id: `init-${jobApp.id}`,
          title: 'Application workspace initialized',
          detail: jobApp.name || '',
          category: 'Workspace',
          timestamp: jobApp.created_at,
        });
      }

      activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      const hasJdOrMatrix = Boolean(
        jobApp?.data?.jobDescription ||
          (Array.isArray(jobApp?.data?.alignmentMatrix) && jobApp.data.alignmentMatrix.length > 0)
      );
      const jdTs =
        jobApp?.data?.jobDescriptionUploadedAt ||
        activities.find((a) => a.category === 'Materials' || a.category === 'Alignment')?.timestamp ||
        jobApp?.updated_at ||
        null;

      const hasOutreach = contacts.length > 1 || noteRows.length > 0 || invites.some((i) => String(i.data?.workspace_slug || '').toLowerCase() === wsSlug);
      const outreachTs =
        activities.find((a) => a.category === 'Stakeholders' || a.category === 'Communication')?.timestamp ||
        contacts.find((c) => c.roleLabel !== 'Candidate / Owner')?.joinedAt ||
        null;

      const latestBooking = bookingRows[0] || null;
      const bookingStartMs = latestBooking?.data?.start_time ? new Date(latestBooking.data.start_time).getTime() : 0;
      const bookingStatus = latestBooking
        ? bookingStartMs > Date.now()
          ? 'Scheduled'
          : 'Completed'
        : 'Upcoming';

      const milestones = jobApp
        ? [
            {
              id: 'workspace_ready',
              title: 'Workspace & Resume Published',
              status: 'Completed',
              timestamp: jobApp?.created_at || ws?.created_at || null,
              detail: jobApp?.data?.resumeFilename
                ? `Published ${jobApp.data.resumeFilename}`
                : 'Workspace shell and executive resume published.',
            },
            {
              id: 'alignment_complete',
              title: 'Role Description & Alignment Mapped',
              status: hasJdOrMatrix ? 'Completed' : 'In Progress',
              timestamp: hasJdOrMatrix ? jdTs : null,
              detail:
                Array.isArray(jobApp?.data?.alignmentMatrix) && jobApp.data.alignmentMatrix.length > 0
                  ? `${jobApp.data.alignmentMatrix.length.toLocaleString()} JD qualifications mapped to verified experience.`
                  : 'Client job description parsed and aligned.',
            },
            {
              id: 'stakeholder_outreach',
              title: 'Stakeholder Outreach & Q&A',
              status: hasOutreach ? 'Completed' : 'In Progress',
              timestamp: outreachTs,
              detail: `${contacts.length.toLocaleString()} workspace ${contacts.length === 1 ? 'contact' : 'contacts'} connected; FAQ & Q&A active.`,
            },
            {
              id: 'initial_screen',
              title: 'Introductory Call & Technical Discovery',
              status: bookingStatus,
              timestamp: latestBooking?.data?.start_time || latestBooking?.created_at || null,
              detail: latestBooking
                ? 'Discovery call confirmed on calendar.'
                : 'Open calendar availability ready to coordinate in Schedule Interview.',
            },
            {
              id: 'architecture_review',
              title: 'Architecture Deep-Dive & Panel',
              status: 'Upcoming',
              timestamp: null,
              detail: 'Hands-on architecture walkthrough, code/governance examples, and stakeholder Q&A.',
            },
          ]
        : [
            {
              id: 'workspace_ready',
              title: 'Workspace Initialized',
              status: ws ? 'Completed' : 'In Progress',
              timestamp: ws?.created_at || null,
              detail: ws?.name ? `Workspace "${ws.name}" active.` : 'Workspace boundary active.',
            },
            {
              id: 'stakeholder_outreach',
              title: 'Collaborators Connected',
              status: hasOutreach ? 'Completed' : 'In Progress',
              timestamp: outreachTs,
              detail: `${contacts.length.toLocaleString()} workspace ${contacts.length === 1 ? 'member' : 'members'} connected.`,
            },
            {
              id: 'initial_screen',
              title: 'Scheduled Sessions',
              status: bookingStatus,
              timestamp: latestBooking?.data?.start_time || latestBooking?.created_at || null,
              detail: latestBooking
                ? 'Session confirmed on workspace calendar.'
                : 'No upcoming sessions scheduled in this workspace.',
            },
          ];

      return {
        status: 200,
        body: {
          ok: true,
          workspace: wsSlug,
          contacts,
          milestones,
          activities,
        },
      };
    }

    if (kind === 'aggregated_backlog') {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };

      const headerWsRaw = String(getHeader(headers, 'x-synolic-workspace') || '').trim().toLowerCase();
      const queryWsRaw = String(
        parsedUrl.searchParams.get('workspace') || parsedUrl.searchParams.get('filter.workspace_slug') || ''
      )
        .trim()
        .toLowerCase();
      if (headerWsRaw && queryWsRaw && SLUG_RE.test(headerWsRaw) && SLUG_RE.test(queryWsRaw) && headerWsRaw !== queryWsRaw) {
        return accessDenied('Workspace boundary mismatch between request header and query parameter.');
      }
      const requestedWs =
        queryWsRaw && SLUG_RE.test(queryWsRaw)
          ? queryWsRaw
          : headerWsRaw && SLUG_RE.test(headerWsRaw)
            ? headerWsRaw
            : null;
      const assigneeFilterRaw = String(parsedUrl.searchParams.get('assignee') || '').trim().toLowerCase();
      const filterAssignedToMe = assigneeFilterRaw === 'me';
      const filterUnassigned = assigneeFilterRaw === 'unassigned';

      const membership = await resolveMemberWorkspaces(cfg, appSlug, caller);
      let viewAs = resolveViewAs(headers, caller, membership);
      let effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : isAdmin(caller);

      if (viewAs?.workspace && requestedWs && viewAs.workspace !== requestedWs) {
        return accessDenied('Workspace boundary violation: active View As session is locked to a different workspace.');
      }

      const effectiveWorkspaceScope = requestedWs || viewAs?.workspace || null;
      let allowedWorkspaces = effectiveIsAdmin
        ? null
        : viewAs
          ? (viewAs.workspace ? [viewAs.workspace] : [])
          : (membership?.all || []);

      let scopedTargetApp = null;
      let scopedIsIsolated = false;
      if (effectiveWorkspaceScope) {
        const scopedWs = await fetchWorkspaceBySlug(cfg, appSlug, effectiveWorkspaceScope);
        if (isIsolatedWorkspace(scopedWs)) {
          const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, scopedWs);
          if (!iso.hasAccess) {
            return accessDenied(
              `Access denied: no role granted for isolated workspace "${effectiveWorkspaceScope}" (${iso.targetAppSlug}).`
            );
          }
          scopedIsIsolated = true;
          scopedTargetApp = iso.targetAppSlug || null;
          viewAs = resolveViewAs(headers, caller, membership, {
            isolatedAccess: {
              wsSlug: effectiveWorkspaceScope,
              isTargetAdmin: iso.isTargetAdmin,
              memberAccess: iso.memberAccess,
            },
          });
          effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : iso.isTargetAdmin;
          allowedWorkspaces = effectiveIsAdmin ? null : [effectiveWorkspaceScope];
        } else if (!effectiveIsAdmin && !allowedWorkspaces.includes(effectiveWorkspaceScope)) {
          return accessDenied(`Access denied for workspace "${effectiveWorkspaceScope}".`);
        }
      }

      const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit') || 1000), 1), 2000);
      const typesFilter = `(${TASK_ENTITY_TYPE_LIST.join(',')})`;

      const [wsListRes, hubMetaRes, callerIdentity] = await Promise.all([
        fetch(
          `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,data&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&is_active=eq.true&order=name.asc&limit=200`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ),
        cfg.hubUrl && cfg.hubServiceKey
          ? fetch(
              `${cfg.hubUrl}/rest/v1/entities?select=app_slug,entity_type,slug,name,data&entity_type=in.(app,workspace)&is_active=eq.true&limit=200`,
              { headers: hubServiceHeaders(cfg.hubServiceKey, false) }
            )
              .then((r) => (r.ok ? r.json() : []))
              .catch(() => [])
          : Promise.resolve([]),
        resolveCallerTaskIdentity(cfg, appSlug, caller, viewAs),
      ]);

      if (!effectiveIsAdmin && viewAs && !viewAs.workspace && viewAs.email) {
        const impersonatedMembership = await resolveMemberWorkspaces(
          cfg,
          appSlug,
          { email: viewAs.email, userId: callerIdentity.userId },
          appDomain,
          { readOnly: true }
        );
        allowedWorkspaces = impersonatedMembership.all || [];
      }

      const rawWorkspaces = wsListRes.ok ? ((await wsListRes.json()) || []) : [];

      const appNameBySlug = new Map([[appSlug, appSlug === 'cloudbaud' ? 'CloudBaud' : appSlug]]);
      const appDomainBySlug = new Map([[appSlug, appDomain]]);
      const hubWsManifestBySlug = new Map();
      for (const hRow of Array.isArray(hubMetaRes) ? hubMetaRes : []) {
        const hSlug = String(hRow?.slug || '').trim().toLowerCase();
        if (!hSlug) continue;
        if (hRow.entity_type === 'app') {
          if (hRow.name) appNameBySlug.set(hSlug, hRow.name);
          const dom = String(hRow.data?.domain || hRow.data?.target_domain || '').trim().toLowerCase();
          if (dom) appDomainBySlug.set(hSlug, dom);
        } else if (hRow.entity_type === 'workspace' && hRow.app_slug === 'synolic-hub') {
          hubWsManifestBySlug.set(hSlug, hRow);
        }
      }

      const deniedIsolatedSlugs = new Set();
      const accessibleIsolatedSlugs = new Set();
      const allowedProductAppSlugs = new Set();
      const productWorkspaceSlugs = new Set();

      await Promise.all(
        rawWorkspaces
          .filter((w) => isIsolatedWorkspace(w))
          .map(async (w) => {
            const wSlug = String(w.slug || '').trim().toLowerCase();
            if (!wSlug) return;
            const targetApp = String(w.data?.target_app_slug || wSlug).trim().toLowerCase();
            const targetDom = String(w.data?.target_domain || '').trim().toLowerCase();
            if (targetApp && !appNameBySlug.has(targetApp) && w.name) {
              appNameBySlug.set(targetApp, w.name.replace(/\s+Workspace$/i, '').trim() || w.name);
            }
            if (targetApp && targetDom && !appDomainBySlug.has(targetApp)) {
              appDomainBySlug.set(targetApp, targetDom);
            }
            const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, w);
            if (!iso.hasAccess) {
              deniedIsolatedSlugs.add(wSlug);
              return;
            }
            accessibleIsolatedSlugs.add(wSlug);
            if (iso.targetAppSlug && SLUG_RE.test(iso.targetAppSlug)) {
              allowedProductAppSlugs.add(iso.targetAppSlug);
            }
            if (String(w.data?.workspace_kind || '').trim().toLowerCase() !== 'cross_app') {
              productWorkspaceSlugs.add(wSlug);
            }
          })
      );

      let queryAppSlugs;
      if (effectiveWorkspaceScope) {
        queryAppSlugs = scopedIsIsolated && scopedTargetApp
          ? [...new Set([appSlug, scopedTargetApp])].filter((s) => SLUG_RE.test(s))
          : [appSlug];
      } else {
        queryAppSlugs = [...new Set([appSlug, ...allowedProductAppSlugs])].filter((s) => SLUG_RE.test(s));
      }

      const appFilter =
        queryAppSlugs.length === 1
          ? `app_slug=eq.${encodeURIComponent(queryAppSlugs[0])}`
          : `app_slug=in.(${queryAppSlugs.map((s) => encodeURIComponent(s)).join(',')})`;

      const taskRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?select=id,app_slug,entity_type,slug,name,parent_id,status,is_active,data,created_at,updated_at&${appFilter}&entity_type=in.${encodeURIComponent(typesFilter)}&is_active=eq.true&order=created_at.desc&limit=${limit}`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );

      if (!taskRes.ok) {
        const txt = await taskRes.text().catch(() => '');
        return { status: taskRes.status, body: { ok: false, error: `Aggregated backlog read failed: ${txt.slice(0, 200)}` } };
      }

      const rawTasks = (await taskRes.json()) || [];

      const workspaceNameBySlug = new Map();
      const wsAllowedSet = allowedWorkspaces
        ? new Set([...allowedWorkspaces, ...(!effectiveWorkspaceScope ? accessibleIsolatedSlugs : [])])
        : null;
      const workspaceList = [];
      const productsMap = new Map([
        [appSlug, { slug: appSlug, name: appNameBySlug.get(appSlug) || appSlug, domain: appDomainBySlug.get(appSlug) || appDomain, is_parent: true }],
      ]);

      for (const wsRow of rawWorkspaces) {
        const wsSlug = String(wsRow.slug || '').trim().toLowerCase();
        if (!wsSlug || deniedIsolatedSlugs.has(wsSlug)) continue;
        const hubManifest = hubWsManifestBySlug.get(wsSlug)?.data || {};
        const targetApp = String(wsRow.data?.target_app_slug || hubManifest.target_app_slug || '').trim().toLowerCase() || null;
        const targetDomain = String(wsRow.data?.target_domain || hubManifest.target_domain || '').trim().toLowerCase() || null;
        const isProduct = isIsolatedWorkspace(wsRow) && String(wsRow.data?.workspace_kind || '').trim().toLowerCase() !== 'cross_app';
        workspaceNameBySlug.set(wsSlug, wsRow.name || wsSlug);
        if (!wsAllowedSet || wsAllowedSet.has(wsSlug)) {
          workspaceList.push({
            id: wsRow.id,
            slug: wsSlug,
            name: wsRow.name || wsSlug,
            workspace_kind: wsRow.data?.workspace_kind || null,
            is_product: isProduct,
            target_app_slug: targetApp,
            target_domain: targetDomain,
          });
          if (targetApp && !productsMap.has(targetApp)) {
            productsMap.set(targetApp, {
              slug: targetApp,
              name: appNameBySlug.get(targetApp) || targetApp,
              domain: targetDomain || appDomainBySlug.get(targetApp) || null,
              is_parent: targetApp === appSlug,
            });
          }
        }
      }

      const scopedNormalized = rawTasks
        .map((row) =>
          normalizeAggregatedTaskRow(row, {
            appSlug,
            appDomain,
            workspaceNameBySlug,
            appNameBySlug,
            appDomainBySlug,
            productWorkspaceSlugs,
          })
        )
        .filter((row) => {
          const rowWs = row.data?.source_workspace_slug || null;
          const origin = row.data?.origin_layer;
          if (rowWs && deniedIsolatedSlugs.has(rowWs)) return false;
          if (effectiveWorkspaceScope) {
            if (origin === 'sdp_disclosed') return false;
            if (scopedIsIsolated) {
              return rowWs === effectiveWorkspaceScope || (!rowWs && row.app_slug === scopedTargetApp);
            }
            return rowWs === effectiveWorkspaceScope;
          }
          if (!effectiveIsAdmin && wsAllowedSet) {
            if (origin === 'sdp_disclosed') return false;
            if (row.app_slug !== appSlug && allowedProductAppSlugs.has(row.app_slug)) {
              return !rowWs || wsAllowedSet.has(rowWs);
            }
            return Boolean(rowWs) && wsAllowedSet.has(rowWs);
          }
          return true;
        });

      // Deduplicate by canonical_task_key, preferring native non-sdp_disclosed rows
      const dedupByKey = new Map();
      for (const row of scopedNormalized) {
        const key = row.data?.canonical_task_key || `${row.app_slug}|${row.entity_type}|${row.id}`;
        const existing = dedupByKey.get(key);
        if (!existing) {
          dedupByKey.set(key, row);
        } else {
          const existingIsDisclosed = existing.data?.origin_layer === 'sdp_disclosed';
          const curIsDisclosed = row.data?.origin_layer === 'sdp_disclosed';
          if (existingIsDisclosed && !curIsDisclosed) {
            dedupByKey.set(key, row);
          }
        }
      }

      const allScoped = [...dedupByKey.values()];
      const unassignedCount = allScoped.filter((row) => isTaskUnassigned(row)).length;
      let normalized = allScoped;
      if (filterAssignedToMe) {
        normalized = normalized.filter((row) => matchesTaskAssignee(row, callerIdentity));
      } else if (filterUnassigned) {
        normalized = normalized.filter((row) => isTaskUnassigned(row));
      }

      for (const item of normalized) {
        const appKey = String(item.data?.source_app_slug || item.app_slug || appSlug).trim().toLowerCase();
        if (appKey && !productsMap.has(appKey)) {
          productsMap.set(appKey, {
            slug: appKey,
            name: item.data?.source_app_name || appNameBySlug.get(appKey) || appKey,
            domain: item.data?.source_app_domain || appDomainBySlug.get(appKey) || null,
            is_parent: appKey === appSlug,
          });
        }
      }

      const appCounts = {};
      const wsCounts = {};
      const byStatus = { ready: 0, in_progress: 0, blocked: 0, done: 0 };
      const summary = {
        total: normalized.length,
        unassigned: unassignedCount,
        local: 0,
        workspace: 0,
        product: 0,
        sdpDisclosed: 0,
        syncedSdp: 0,
        pendingSdpSync: 0,
        failedSdpSync: 0,
        byStatus,
      };

      for (const item of normalized) {
        const d = item.data || {};
        if (d.origin_layer === 'sdp_disclosed') summary.sdpDisclosed += 1;
        else if (d.origin_layer === 'product') summary.product += 1;
        else if (d.origin_layer === 'workspace') summary.workspace += 1;
        else summary.local += 1;

        const normStatus = normalizeTaskStatus(d.item_status || d.status || item.status);
        byStatus[normStatus] = (byStatus[normStatus] || 0) + 1;

        const syncSt = d.federation?.sdp_sync_status;
        if (syncSt === 'synced') summary.syncedSdp += 1;
        else if (syncSt === 'failed') summary.failedSdpSync += 1;
        else if (d.origin_layer !== 'sdp_disclosed') summary.pendingSdpSync += 1;

        const appKey = d.source_app_slug || appSlug;
        appCounts[appKey] = (appCounts[appKey] || 0) + 1;
        if (d.source_workspace_slug) {
          wsCounts[d.source_workspace_slug] = (wsCounts[d.source_workspace_slug] || 0) + 1;
        }
      }

      const products = [...productsMap.values()].sort((a, b) => {
        if (a.is_parent !== b.is_parent) return a.is_parent ? -1 : 1;
        return String(a.name || a.slug).localeCompare(String(b.name || b.slug));
      });

      return {
        status: 200,
        body: {
          ok: true,
          scope: effectiveWorkspaceScope ? 'workspace' : 'parent_aggregated',
          workspace: effectiveWorkspaceScope,
          assignee: filterAssignedToMe ? 'me' : (filterUnassigned ? 'unassigned' : 'all'),
          callerIdentity,
          ...(viewAs ? { viewAs } : {}),
          items: normalized,
          workspaces: workspaceList,
          products,
          summary: {
            ...summary,
            apps: appCounts,
            workspaces: wsCounts,
          },
          caller: caller.email,
        },
      };
    }

    const entityType = String(parsedUrl.searchParams.get('entity_type') || '').trim();
    if (!entityType) {
      return { status: 400, body: { ok: false, error: 'entity_type query parameter is required.' } };
    }

    const headerWsRaw = String(getHeader(headers, 'x-synolic-workspace') || '').trim().toLowerCase();
    const queryWsRaw = String(
      parsedUrl.searchParams.get('workspace') || parsedUrl.searchParams.get('filter.workspace_slug') || ''
    )
      .trim()
      .toLowerCase();
    if (headerWsRaw && queryWsRaw && SLUG_RE.test(headerWsRaw) && SLUG_RE.test(queryWsRaw) && headerWsRaw !== queryWsRaw) {
      return accessDenied('Workspace boundary mismatch between request header and query parameter.');
    }
    const requestedWs =
      queryWsRaw && SLUG_RE.test(queryWsRaw)
        ? queryWsRaw
        : headerWsRaw && SLUG_RE.test(headerWsRaw)
          ? headerWsRaw
          : null;

    const requestedSlug = String(parsedUrl.searchParams.get('slug') || '').trim();
    let isPublicRead =
      PUBLIC_READ_ENTITY_TYPES.has(entityType) ||
      (entityType === 'screen' && PUBLIC_READ_SCREEN_SLUGS.has(requestedSlug));
    let caller = null;
    let viewAs = null;
    let effectiveIsAdmin = false;
    let allowedWorkspaces = null;
    let membership = null;

    if (entityType === 'job_application') {
      const hasValidSlug = Boolean(requestedSlug && SLUG_RE.test(requestedSlug));
      if (!hasValidSlug) {
        caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
        if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
        if (!isAdmin(caller)) {
          return accessDenied('Listing job application workspaces is restricted to administrators.');
        }
        effectiveIsAdmin = true;
      } else if (extractBearerToken(headers)) {
        caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
        if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
        membership = await resolveMemberWorkspaces(cfg, appSlug, caller);
        viewAs = resolveViewAs(headers, caller, membership);
        effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : isAdmin(caller);
        const allowedJobRead =
          effectiveIsAdmin ||
          caller.roles?.includes('recruiter') ||
          viewAs?.role === 'recruiter' ||
          membership?.all?.includes(requestedSlug.toLowerCase());
        if (!allowedJobRead) {
          return accessDenied('Access denied.');
        }
      } else {
        // Anonymous direct-link access for external recruiters on /apply/<slug>
        isPublicRead = true;
      }
    } else if (!isPublicRead) {
      caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      const needsMembership = entityType === 'workspace' || !isAdmin(caller) || Boolean(requestedWs);
      membership = needsMembership ? await resolveMemberWorkspaces(cfg, appSlug, caller) : null;
      viewAs = resolveViewAs(headers, caller, membership);
      effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : isAdmin(caller);

      if (entityType !== 'workspace' && requestedWs) {
        const ws = await fetchWorkspaceBySlug(cfg, appSlug, requestedWs);
        if (isIsolatedWorkspace(ws)) {
          const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, ws);
          if (!iso.hasAccess) {
            return accessDenied('Access denied.');
          }
          viewAs = resolveViewAs(headers, caller, membership, {
            isolatedAccess: {
              wsSlug: requestedWs,
              isTargetAdmin: iso.isTargetAdmin,
              memberAccess: iso.memberAccess,
            },
          });
          effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : iso.isTargetAdmin;
          allowedWorkspaces = effectiveIsAdmin ? null : [requestedWs];
        }
      }

      if (ADMIN_ONLY_ENTITY_TYPES.has(entityType) && !effectiveIsAdmin) {
        const allowFinanceDriveRead =
          entityType === 'drive_document_link' && isFinanceReader(caller, viewAs);
        if (!allowFinanceDriveRead) return accessDenied();
      }
      if (viewAs?.workspace && requestedWs && viewAs.workspace !== requestedWs) {
        return accessDenied('Workspace boundary violation: active View As session is locked to a different workspace.');
      }
      if (!effectiveIsAdmin && allowedWorkspaces === null) {
        if (viewAs && !viewAs.workspace && viewAs.email) {
          const impersonatedMembership = await resolveMemberWorkspaces(
            cfg,
            appSlug,
            { email: viewAs.email },
            appDomain,
            { readOnly: true }
          );
          allowedWorkspaces = impersonatedMembership.all || [];
        } else {
          allowedWorkspaces = viewAs
            ? (viewAs.workspace ? [viewAs.workspace] : [])
            : (membership?.all || []);
        }
        if (requestedWs && !allowedWorkspaces.includes(requestedWs)) {
          return accessDenied('Access denied.');
        }
      }
    }

    const queryType = entityType === 'calendar_busy_slot' ? 'calendar_event' : entityType;
    const id = String(parsedUrl.searchParams.get('id') || '').trim();
    const slug = String(parsedUrl.searchParams.get('slug') || '').trim();
    const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit') || 200), 1), 5000);

    if (isSeatecCorpusRequest(entityType, requestedWs)) {
      if (!cfg.seatecApiUrl || !cfg.seatecCorpusToken) {
        return {
          status: 503,
          body: { ok: false, error: 'SeaTec Corpus API (SEATEC_API_URL / SEATEC_CORPUS_API_TOKEN) is not configured.' },
        };
      }
      const apiParams = new URLSearchParams({
        workspace: requestedWs,
        entity_type: entityType,
        limit: String(limit),
      });
      if (id && UUID_RE.test(id)) apiParams.set('id', id);
      if (slug) apiParams.set('slug', slug);
      const apiRes = await fetch(`${cfg.seatecApiUrl}/api/ce-corpus?${apiParams.toString()}`, {
        headers: seatecCorpusHeaders(cfg, caller?.email || ''),
      });
      const apiJson = await apiRes.json().catch(() => ({ ok: false, error: `SeaTec Corpus API error (HTTP ${apiRes.status})` }));
      if (!apiRes.ok || apiJson?.ok === false) {
        return { status: apiRes.status, body: { ok: false, error: apiJson?.error || 'SeaTec Corpus API read failed.' } };
      }
      return {
        status: 200,
        body: { ok: true, items: apiJson.items || [], authoritySpoke: 'seattle-technical' },
      };
    }

    let qs = `select=id,app_slug,entity_type,slug,name,parent_id,status,is_active,data,created_at,updated_at&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${encodeURIComponent(queryType)}&is_active=eq.true&order=created_at.desc&limit=${limit}`;
    if (id && UUID_RE.test(id)) qs += `&id=eq.${encodeURIComponent(id)}`;
    if (slug) qs += `&slug=eq.${encodeURIComponent(slug)}`;
    const parentFilter = String(parsedUrl.searchParams.get('parent_id') || '').trim();
    if (parentFilter && UUID_RE.test(parentFilter)) qs += `&parent_id=eq.${encodeURIComponent(parentFilter)}`;

    // Data field filters: ?filter.<field>=<value>  ->  data->>field = value
    let hasWorkspaceSlugFilter = false;
    for (const [key, value] of parsedUrl.searchParams.entries()) {
      if (!key.startsWith('filter.')) continue;
      const field = key.slice(7);
      if (!FIELD_RE.test(field) || field === 'owner_id') continue;
      if (field === 'workspace_slug') hasWorkspaceSlugFilter = true;
      qs += `&data->>${field}=eq.${encodeURIComponent(value)}`;
    }
    if (requestedWs && WORKSPACE_SCOPED_ENTITY_TYPES.has(entityType) && !hasWorkspaceSlugFilter) {
      qs += `&data->>workspace_slug=eq.${encodeURIComponent(requestedWs)}`;
    }

    if (OWNER_SCOPED_ENTITY_TYPES.has(entityType)) {
      if (entityType === 'profile') {
        const ownerId =
          viewAs && !effectiveIsAdmin
            ? caller?.userId || null
            : resolveOwnerId(caller, parsedUrl.searchParams.get('owner_id'));
        if (!ownerId) return accessDenied('Owner-scoped entity type requires a Hub user id.');
        const encodedOwnerId = encodeURIComponent(ownerId);
        qs += `&or=(data->>owner_id.eq.${encodedOwnerId},data->>user_id.eq.${encodedOwnerId})`;
      } else if (viewAs && !effectiveIsAdmin) {
        // When previewing a non-admin role/workspace, never leak the admin's private owner-scoped rows;
        // only return rows explicitly tagged to the previewed workspace.
        if (!allowedWorkspaces || allowedWorkspaces.length === 0) {
          return { status: 200, body: { ok: true, items: [], caller: caller?.email || null, viewAs } };
        }
        qs += `&data->>workspace_slug=eq.${encodeURIComponent(allowedWorkspaces[0])}`;
      } else {
        const ownerId = resolveOwnerId(caller, parsedUrl.searchParams.get('owner_id'));
        if (!ownerId) return accessDenied('Owner-scoped entity type requires a Hub user id.');
        qs += `&data->>owner_id=eq.${encodeURIComponent(ownerId)}`;
      }
    }

    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { status: res.status, body: { ok: false, error: `Entities read failed: ${txt.slice(0, 200)}` } };
    }

    let items = (await res.json()) || [];
    if (entityType === 'workspace' && !isPublicRead) {
      let hubWsBySlug = new Map();
      if (cfg.hubUrl && cfg.hubServiceKey) {
        try {
          const hubWsRes = await fetch(
            `${cfg.hubUrl}/rest/v1/entities?app_slug=eq.synolic-hub&entity_type=eq.workspace&is_active=eq.true&select=slug,data&limit=200`,
            { headers: hubServiceHeaders(cfg.hubServiceKey, false) }
          );
          if (hubWsRes.ok) {
            for (const hw of (await hubWsRes.json()) || []) {
              const s = String(hw?.slug || '').trim().toLowerCase();
              if (s) hubWsBySlug.set(s, hw);
            }
          }
        } catch {
          // Non-blocking Hub workspace manifest enrichment
        }
      }
      const wsSet = !effectiveIsAdmin && Array.isArray(allowedWorkspaces) ? new Set(allowedWorkspaces) : null;
      const evaluated = await Promise.all(
        items.map(async (row) => {
          const wsSlug = String(row.slug || '').trim().toLowerCase();
          const hubManifest = hubWsBySlug.get(wsSlug)?.data || {};
          const mergedData = {
            ...(row.data || {}),
            ...(!row.data?.workspace_uid && hubManifest.workspace_uid ? { workspace_uid: hubManifest.workspace_uid } : {}),
            ...(!row.data?.mounted_apps && hubManifest.mounted_apps ? { mounted_apps: hubManifest.mounted_apps } : {}),
            ...(!row.data?.subject_asset_refs && hubManifest.subject_asset_refs ? { subject_asset_refs: hubManifest.subject_asset_refs } : {}),
            ...(!row.data?.custodian_app_slug && hubManifest.custodian_app_slug ? { custodian_app_slug: hubManifest.custodian_app_slug } : {}),
          };
          if (isIsolatedWorkspace(row)) {
            const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, row);
            if (!iso.hasAccess) return null;
            return {
              ...row,
              data: {
                ...mergedData,
                caller_access: iso.memberAccess || (iso.isTargetAppAdmin ? 'owner' : iso.isTargetClientAdmin ? 'tenant_admin' : 'member'),
                caller_roles: iso.isolatedRoles,
              },
            };
          }
          if (wsSet && !wsSet.has(wsSlug)) return null;
          const callerAccess = isAdmin(caller)
            ? 'owner'
            : (membership?.accessBySlug?.get(wsSlug) || 'member');
          return { ...row, data: { ...mergedData, caller_access: callerAccess } };
        })
      );
      items = evaluated.filter(Boolean);
    } else if (!isPublicRead && !effectiveIsAdmin && Array.isArray(allowedWorkspaces)) {
      if (!SHELL_METADATA_ENTITY_TYPES.has(entityType) && !OWNER_SCOPED_ENTITY_TYPES.has(entityType)) {
        const wsSet = new Set(allowedWorkspaces);
        items = items.filter((row) => {
          const rowWs = row?.data?.workspace_slug ? String(row.data.workspace_slug).trim().toLowerCase() : null;
          return Boolean(rowWs) && (requestedWs ? rowWs === requestedWs : wsSet.has(rowWs));
        });
      }
    }
    if (entityType === 'calendar_busy_slot') {
      items = items.map((row) => ({
        id: row.id,
        entity_type: 'calendar_busy_slot',
        data: {
          start_time: row?.data?.start_time || null,
          end_time: row?.data?.end_time || null,
        },
      }));
    }

    return { status: 200, body: { ok: true, items, caller: caller?.email || null } };
  }

  if (upperMethod === 'POST') {
    const input = body && typeof body === 'object' ? body : {};

    if (input.kind === 'event') {
      const eventType = String(input.event_type || '').trim();
      if (!eventType) {
        return { status: 400, body: { ok: false, error: 'event_type is required.' } };
      }
      // Anonymous portal telemetry / submissions: append-only events on an allow-list.
      let actor = 'public';
      const isPublicEvent = PUBLIC_EVENT_TYPES.has(eventType);
      if (getHeader(headers, 'authorization') || !isPublicEvent) {
        const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
        if (caller.ok) actor = caller.email;
        else if (!isPublicEvent) return { status: caller.status, body: { ok: false, error: caller.error } };
      }

      const entityType = String(input.entity_type || 'event').trim();
      const entitySlug = input.entity_slug ? String(input.entity_slug).trim() : null;
      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: UUID_RE.test(String(input.entity_id || '')) ? input.entity_id : null,
        entityType,
        entitySlug,
        eventType,
        actor,
        payload: input.payload && typeof input.payload === 'object' ? input.payload : {},
      });
      return { status: 200, body: { ok: true } };
    }

    const upsertRecruiterCrmContact = async ({ workspaceSlug, wsRow, fullName, email, company, source, actor }) => {
      const cleanName = String(fullName || '').trim().replace(/\s+/g, ' ').slice(0, 120);
      const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 160);
      if (!cleanName && !cleanEmail) {
        return { contact: null, action: 'skipped', changed: false, changedFields: [] };
      }
      if (cleanEmail === 'jish.nath@cloudbaud.com') {
        return { contact: null, action: 'skipped', changed: false, changedFields: [] };
      }

      const splitNameParts = (nameStr) => {
        const tokens = String(nameStr || '').split(' ').filter(Boolean);
        const honorifics = new Set(['dr', 'mr', 'ms', 'mrs', 'mx', 'prof']);
        const parts =
          tokens.length > 1 && honorifics.has(tokens[0].replace(/\./g, '').toLowerCase())
            ? tokens.slice(1)
            : tokens;
        return {
          firstName: parts[0] || '',
          lastName: parts.length > 1 ? parts.slice(1).join(' ') : '',
        };
      };

      const derivedDisplayName =
        cleanName ||
        cleanEmail
          .split('@')[0]
          .replace(/[._-]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());

      const slugSeed = cleanEmail
        ? `${workspaceSlug}-${cleanEmail.replace(/@/g, '-').replace(/[^a-z0-9-]+/g, '-')}`
        : `${workspaceSlug}-${derivedDisplayName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      const contactSlug = `contact-${slugSeed}`.replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 120);
      const nowIso = new Date().toISOString();

      const existingRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.contact&data->>workspace_slug=eq.${encodeURIComponent(workspaceSlug)}&is_active=eq.true&select=id,slug,name,data&limit=200`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const existingRows = existingRes.ok ? ((await existingRes.json()) || []) : [];
      const existing = existingRows.find(
        (r) =>
          (cleanEmail && String(r.data?.email || '').trim().toLowerCase() === cleanEmail) ||
          r.slug === contactSlug
      );

      if (existing?.id) {
        const existingData = existing.data && typeof existing.data === 'object' ? existing.data : {};
        const nextDisplayName =
          cleanName ||
          String(existing.name || existingData.full_name || derivedDisplayName).trim() ||
          derivedDisplayName;
        const parsed = splitNameParts(nextDisplayName);
        const nextFirstName = parsed.firstName || existingData.first_name || '';
        const nextLastName = parsed.lastName || existingData.last_name || '';
        const nextCompany = company
          ? String(company).trim().slice(0, 120)
          : String(existingData.company || '').trim().slice(0, 120);

        const candidateData = {
          ...existingData,
          full_name: nextDisplayName,
          ...(nextFirstName ? { first_name: nextFirstName } : {}),
          ...(nextLastName ? { last_name: nextLastName } : {}),
          ...(cleanEmail ? { email: cleanEmail } : {}),
          ...(nextCompany ? { company: nextCompany } : {}),
          workspace_slug: workspaceSlug,
          role: existingData.role || 'Recruiter',
          source: existingData.source || source || 'Recruiter Workspace',
        };

        const changedFields = computeChangedFields(existingData, candidateData, {
          ignoreKeys: new Set(['last_seen_at']),
        });
        if (nextDisplayName !== String(existing.name || '') && !changedFields.includes('name')) {
          changedFields.push('name');
        }
        changedFields.sort();

        if (changedFields.length === 0) {
          return {
            contact: existing,
            action: 'unchanged',
            changed: false,
            changedFields: [],
          };
        }

        let savedContact = existing;
        const patchRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}`,
          {
            method: 'PATCH',
            headers: spokeHeaders(cfg.spokeKey, true),
            body: JSON.stringify({
              name: nextDisplayName,
              data: { ...candidateData, last_seen_at: nowIso },
              updated_at: nowIso,
            }),
          }
        );
        if (patchRes.ok) {
          savedContact = ((await patchRes.json()) || [])[0] || existing;
        }

        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entityId: savedContact?.id || existing.id,
          entityType: 'job_application',
          entitySlug: workspaceSlug,
          eventType: 'recruiter.contact_updated',
          actor: actor || cleanEmail || 'workspace',
          payload: {
            workspace_slug: workspaceSlug,
            action: 'updated',
            contact_name: nextDisplayName,
            first_name: nextFirstName,
            changed_fields: changedFields,
            source: candidateData.source,
          },
        });

        return {
          contact: savedContact,
          action: 'updated',
          changed: true,
          changedFields,
        };
      }

      const { firstName, lastName } = splitNameParts(derivedDisplayName);
      const cleanCompany = company ? String(company).trim().slice(0, 120) : '';
      const createdData = {
        full_name: derivedDisplayName,
        ...(firstName ? { first_name: firstName } : {}),
        ...(lastName ? { last_name: lastName } : {}),
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanCompany ? { company: cleanCompany } : {}),
        workspace_slug: workspaceSlug,
        role: 'Recruiter',
        source: source || 'Recruiter Workspace',
        last_seen_at: nowIso,
      };

      let savedContact = null;
      const insRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities`, {
        method: 'POST',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({
          app_slug: appSlug,
          entity_type: 'contact',
          slug: contactSlug,
          name: derivedDisplayName,
          status: 'ACTIVE',
          is_active: true,
          data: createdData,
        }),
      });
      if (insRes.ok) {
        savedContact = ((await insRes.json()) || [])[0] || null;
      }

      if (savedContact?.id && wsRow?.id) {
        await fetch(
          `${cfg.spokeUrl}/rest/v1/relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type`,
          {
            method: 'POST',
            headers: {
              ...spokeHeaders(cfg.spokeKey, false),
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify([
              {
                app_slug: appSlug,
                from_entity_id: savedContact.id,
                to_entity_id: wsRow.id,
                relationship_type: 'member_of',
                is_active: true,
                metadata: {
                  access: 'collaborator',
                  role: 'Recruiter',
                  ...(cleanEmail ? { email: cleanEmail } : {}),
                },
              },
            ]),
          }
        ).catch(() => {});
      }

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: savedContact?.id || null,
        entityType: 'job_application',
        entitySlug: workspaceSlug,
        eventType: 'recruiter.contact_created',
        actor: actor || cleanEmail || 'workspace',
        payload: {
          workspace_slug: workspaceSlug,
          action: 'created',
          contact_name: derivedDisplayName,
          first_name: firstName,
          source: createdData.source,
          operation_key: `recruiter-contact:${workspaceSlug}:${contactSlug}`,
        },
      });

      return {
        contact: savedContact,
        action: 'created',
        changed: true,
        changedFields: Object.keys(createdData).sort(),
      };
    };

    if (input.kind === 'upsert_recruiter_contact') {
      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        input.workspace_slug,
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug: workspaceSlug, ws: wsRow, caller } = authz;
      const actor = caller?.email || 'recruiter_workspace';

      const result = await upsertRecruiterCrmContact({
        workspaceSlug,
        wsRow,
        fullName: input.full_name || input.name,
        email: input.email,
        company: input.company,
        source: input.source,
        actor,
      });
      return {
        status: 200,
        body: {
          ok: true,
          contact: result.contact,
          action: result.action,
          changed: result.changed,
          changedFields: result.changedFields,
        },
      };
    }

    if (input.kind === 'workspace_invite_create') {
      if (isDirectFinanceScope(input.workspace_slug)) {
        const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
        if (!caller.ok) {
          return { status: caller.status, body: { ok: false, error: caller.error } };
        }
        if (!isAdmin(caller) || isNonAdminViewAsHeader(headers, caller)) {
          return accessDenied('Only app administrators can send direct Finance invitations.');
        }

        const email = String(input.email || '').trim().toLowerCase();
        if (!isValidEmail(email)) {
          return { status: 400, body: { ok: false, error: 'Valid email address is required.' } };
        }
        const rawName = String(input.name || '').trim().slice(0, 120);
        const rawRole = String(input.role || 'spouse_cofiler').trim().toLowerCase();
        const role = FINANCE_INVITE_ROLE_ALLOWLIST.has(rawRole) ? rawRole : 'spouse_cofiler';
        const sendEmail = input.send_email !== false;
        const safeOrigin = resolveSafeOrigin(input.origin || getHeader(headers, 'origin'), appDomain);

        // Check if email already holds this active Finance role in Hub
        const [existingMembers, authUser, existingInvRes] = await Promise.all([
          fetchHubFinanceRoleMembers(cfg, appSlug),
          findHubAuthUserByEmail(cfg, email),
          fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&data->>workspace_slug=eq.${FINANCE_DIRECT_SCOPE_SLUG}&data->>email=eq.${encodeURIComponent(email)}&status=eq.ACCEPTED&is_active=eq.true&limit=1&select=id,status,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null),
        ]);
        const alreadyHasRole = existingMembers.some(
          (m) => m.email === email && (m.role === role || m.invite_status === 'owner')
        );
        const existingAcceptedInv =
          existingInvRes && existingInvRes.ok ? ((await existingInvRes.json()) || [])[0] || null : null;
        const hasActivatedAccount = Boolean(
          authUser && (authUser.last_sign_in_at || existingAcceptedInv?.id)
        );
        if (alreadyHasRole && input.force_resend !== true && hasActivatedAccount) {
          return {
            status: 200,
            body: {
              ok: true,
              already_member: true,
              message: `${email} already has active Finance (${humanizeInviteRole(role)}) access.`,
            },
          };
        }

        const token = crypto.randomBytes(32).toString('hex');
        const nowIso = new Date().toISOString();
        const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
        const emailSlugPart = email.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
        const invSlug = `ws-inv-finance-${emailSlugPart}`;
        const invitePath = `/workspace-invite/${token}`;
        const inviteUrl = `${safeOrigin}${invitePath}`;

        const inviteData = {
          kind: 'workspace_invite',
          invite_scope: 'finance_l1',
          workspace_slug: FINANCE_DIRECT_SCOPE_SLUG,
          workspace_name: 'Finance',
          workspace_route: '/collaboration/finance',
          email,
          name: rawName || email.split('@')[0],
          role,
          token,
          invited_by: caller.email,
          invited_at: nowIso,
          expires_at: expiresAt,
          accepted_at: null,
          email_sent: false,
        };

        const upsertRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`,
          {
            method: 'POST',
            headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
            body: JSON.stringify({
              app_slug: appSlug,
              entity_type: 'workspace_invite',
              slug: invSlug,
              name: rawName || email,
              parent_id: null,
              status: 'INVITED',
              is_active: true,
              data: inviteData,
              updated_at: nowIso,
            }),
          }
        );
        if (!upsertRes.ok) {
          const txt = await upsertRes.text().catch(() => '');
          return { status: upsertRes.status, body: { ok: false, error: `Failed to save invitation: ${txt.slice(0, 200)}` } };
        }
        const savedInvite = ((await upsertRes.json()) || [])[0] || null;

        const authProvision = await ensureHubAuthUser(cfg, {
          email,
          name: rawName,
          appSlug,
          workspaceSlug: FINANCE_DIRECT_SCOPE_SLUG,
          role,
        });
        await ensureSpokeAccount(cfg, appSlug, {
          email,
          name: rawName,
          userId: authProvision.userId || null,
        });

        let emailSent = false;
        let emailError = null;
        if (sendEmail) {
          const mailRes = await sendWorkspaceInviteEmail(cfg, appDomain, {
            to: email,
            inviteeName: rawName,
            workspaceName: 'CloudBaud Finance',
            role: humanizeInviteRole(role),
            inviterEmail: caller.email,
            inviteUrl,
            expiresAt,
            appSlug,
          });
          emailSent = Boolean(mailRes.sent);
          emailError = mailRes.error || null;

          if (savedInvite?.id) {
            await fetch(
              `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(savedInvite.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
              {
                method: 'PATCH',
                headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
                body: JSON.stringify({
                  data: {
                    ...inviteData,
                    email_sent: emailSent,
                    ...(mailRes.id ? { resend_email_id: mailRes.id } : {}),
                    ...(emailError ? { email_error: emailError } : {}),
                  },
                  updated_at: new Date().toISOString(),
                }),
              }
            ).catch(() => {});
          }
        }

        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entityId: savedInvite?.id || null,
          entityType: 'workspace_invite',
          entitySlug: FINANCE_DIRECT_SCOPE_SLUG,
          eventType: 'invite.sent',
          actor: caller.email,
          payload: {
            workspace_slug: FINANCE_DIRECT_SCOPE_SLUG,
            invite_scope: 'finance_l1',
            email,
            role,
            email_sent: emailSent,
            hub_auth_provisioned: Boolean(authProvision.ok),
            invited_at: nowIso,
          },
        });

        return {
          status: 200,
          body: {
            ok: true,
            invite: savedInvite,
            invite_path: invitePath,
            email_sent: emailSent,
            email_error: emailError,
            hub_auth_provisioned: Boolean(authProvision.ok),
          },
        };
      }

      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        input.workspace_slug,
        { allowPublicJobWorkspace: false }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      if (!canManageWorkspace(authz)) {
        return accessDenied('Only workspace owners or administrators can invite members.');
      }
      const { wsSlug, ws, caller } = authz;
      if (!ws?.id) {
        return { status: 404, body: { ok: false, error: 'Workspace not found.' } };
      }

      const email = String(input.email || '').trim().toLowerCase();
      if (!isValidEmail(email)) {
        return { status: 400, body: { ok: false, error: 'Valid email address is required.' } };
      }
      const rawName = String(input.name || '').trim().slice(0, 120);
      const rawRole = String(input.role || 'member').trim().toLowerCase();
      const role = INVITE_ROLE_ALLOWLIST.has(rawRole) ? rawRole : 'member';
      const sendEmail = input.send_email !== false;
      const safeOrigin = resolveSafeOrigin(input.origin || getHeader(headers, 'origin'), appDomain);

      // Check if email already has an active member_of edge on this workspace
      const acctSlug = normalizeEmailAccountSlug(email);
      const acctRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.account&slug=eq.${encodeURIComponent(acctSlug)}&is_active=eq.true&limit=1&select=id`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      ).catch(() => null);
      const existingAcct = acctRes && acctRes.ok ? ((await acctRes.json()) || [])[0] || null : null;
      if (existingAcct?.id) {
        const memRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(existingAcct.id)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=eq.member_of&is_active=eq.true&limit=1&select=id`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ).catch(() => null);
        const existingMem = memRes && memRes.ok ? ((await memRes.json()) || [])[0] || null : null;
        if (existingMem?.id) {
          return {
            status: 200,
            body: {
              ok: true,
              already_member: true,
              message: `${email} is already an active member of this workspace.`,
            },
          };
        }
      }

      const token = crypto.randomBytes(32).toString('hex');
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
      const workspaceRoute = String(
        ws.data?.route ||
          (String(ws.data?.workspace_kind || '').toLowerCase() === 'job_application'
            ? `/apply/${wsSlug}`
            : `/collaboration/${wsSlug}`)
      );
      const emailSlugPart = email.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
      const invSlug = `ws-inv-${wsSlug}-${emailSlugPart}`;
      const invitePath = `/workspace-invite/${token}`;
      const inviteUrl = `${safeOrigin}${invitePath}`;

      const inviteData = {
        kind: 'workspace_invite',
        workspace_slug: wsSlug,
        workspace_name: ws.name || wsSlug,
        workspace_route: workspaceRoute,
        email,
        name: rawName || email.split('@')[0],
        role,
        token,
        invited_by: caller.email,
        invited_at: nowIso,
        expires_at: expiresAt,
        accepted_at: null,
        email_sent: false,
      };

      const upsertRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`,
        {
          method: 'POST',
          headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
          body: JSON.stringify({
            app_slug: appSlug,
            entity_type: 'workspace_invite',
            slug: invSlug,
            name: rawName || email,
            parent_id: ws.id,
            status: 'INVITED',
            is_active: true,
            data: inviteData,
            updated_at: nowIso,
          }),
        }
      );
      if (!upsertRes.ok) {
        const txt = await upsertRes.text().catch(() => '');
        return { status: upsertRes.status, body: { ok: false, error: `Failed to save invitation: ${txt.slice(0, 200)}` } };
      }
      const savedInvite = ((await upsertRes.json()) || [])[0] || null;

      const authProvision = await ensureHubAuthUser(cfg, {
        email,
        name: rawName,
        appSlug,
        workspaceSlug: wsSlug,
        role,
      });

      const acct = await ensureSpokeAccount(cfg, appSlug, {
        email,
        name: rawName,
        userId: authProvision.userId || null,
      });
      if (acct?.id) {
        const invMeta = {
          access: 'invited',
          role,
          email,
          invited_by: caller.email,
          invited_at: nowIso,
          expires_at: expiresAt,
          invite_id: savedInvite?.id || null,
        };
        await upsertSpokeRelationship(cfg, appSlug, {
          fromEntityId: acct.id,
          toEntityId: ws.id,
          relationshipType: 'invited_to',
          metadata: invMeta,
        });
        await syncHubWorkspaceMembership(cfg, {
          wsSlug,
          email,
          userId: authProvision.userId || null,
          name: rawName || email,
          relationshipType: 'invited_to',
          metadata: invMeta,
        });
      }

      let emailSent = false;
      let emailError = null;
      if (sendEmail) {
        const mailRes = await sendWorkspaceInviteEmail(cfg, appDomain, {
          to: email,
          inviteeName: rawName,
          workspaceName: ws.name || wsSlug,
          role,
          inviterEmail: caller.email,
          inviteUrl,
          expiresAt,
          appSlug,
        });
        emailSent = Boolean(mailRes.sent);
        emailError = mailRes.error || null;

        if (savedInvite?.id) {
          await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(savedInvite.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
            {
              method: 'PATCH',
              headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
              body: JSON.stringify({
                data: {
                  ...inviteData,
                  email_sent: emailSent,
                  ...(mailRes.id ? { resend_email_id: mailRes.id } : {}),
                  ...(emailError ? { email_error: emailError } : {}),
                },
                updated_at: new Date().toISOString(),
              }),
            }
          ).catch(() => {});
        }
      }

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: savedInvite?.id || ws.id,
        entityType: 'workspace_invite',
        entitySlug: wsSlug,
        eventType: 'invite.sent',
        actor: caller.email,
        payload: {
          workspace_slug: wsSlug,
          email,
          role,
          email_sent: emailSent,
          hub_auth_provisioned: Boolean(authProvision.ok),
          invited_at: nowIso,
        },
      });

      return {
        status: 200,
        body: {
          ok: true,
          invite: savedInvite,
          invite_path: invitePath,
          email_sent: emailSent,
          email_error: emailError,
          hub_auth_provisioned: Boolean(authProvision.ok),
        },
      };
    }

    if (input.kind === 'workspace_invite_accept') {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) {
        return { status: caller.status, body: { ok: false, error: caller.error } };
      }

      const token = String(input.token || '').trim();
      if (token) {
        if (!INVITE_TOKEN_RE.test(token)) {
          return { status: 400, body: { ok: false, code: 'INVALID_TOKEN', error: 'Invalid invitation token.' } };
        }
        const invRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&data->>token=eq.${encodeURIComponent(token)}&limit=1&select=id,slug,name,status,is_active,created_at,updated_at,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        );
        if (!invRes.ok) {
          return { status: invRes.status, body: { ok: false, error: 'Failed to look up invitation.' } };
        }
        const inv = ((await invRes.json()) || [])[0] || null;
        if (!inv) {
          return { status: 404, body: { ok: false, code: 'NOT_FOUND', error: 'Invitation link not found or invalid.' } };
        }
        const upperStatus = String(inv.status || '').trim().toUpperCase();
        if (inv.is_active === false || upperStatus === 'REVOKED') {
          return { status: 410, body: { ok: false, code: 'REVOKED', error: 'This invitation has been revoked.' } };
        }
        const wsSlug = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
        const wsRoute = String(inv.data?.workspace_route || (wsSlug ? `/collaboration/${wsSlug}` : '/collaboration'));
        const wsName = String(inv.data?.workspace_name || wsSlug);

        if (upperStatus === 'ACCEPTED' || inv.data?.accepted_at) {
          const inviteEmail = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
          if (inviteEmail && caller.email !== inviteEmail && !isAdmin(caller)) {
            return {
              status: 403,
              body: {
                ok: false,
                code: 'EMAIL_MISMATCH',
                error: 'This invitation was already claimed by a different account.',
                masked_email: maskEmail(inviteEmail),
              },
            };
          }
          return {
            status: 200,
            body: {
              ok: true,
              already_accepted: true,
              workspace_slug: wsSlug,
              workspace_name: wsName,
              workspace_route: wsRoute,
              accepted_at: inv.data?.accepted_at || inv.updated_at || null,
            },
          };
        }

        const expiresAt = inv.data?.expires_at || null;
        if (expiresAt && Number.isFinite(new Date(expiresAt).getTime()) && new Date(expiresAt).getTime() < Date.now()) {
          return { status: 410, body: { ok: false, code: 'EXPIRED', error: 'This invitation has expired. Ask a workspace owner to resend it.' } };
        }

        const inviteEmail = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
        if (inviteEmail && caller.email !== inviteEmail) {
          return {
            status: 403,
            body: {
              ok: false,
              code: 'EMAIL_MISMATCH',
              error: `This invitation was sent to ${maskEmail(inviteEmail)}, not ${caller.email}.`,
              masked_email: maskEmail(inviteEmail),
            },
          };
        }

        if (isDirectFinanceScope(wsSlug) || inv.data?.invite_scope === 'finance_l1') {
          const { accepted_at, role } = await promoteFinanceL1Invite(cfg, appSlug, appDomain, {
            inviteRow: inv,
            caller,
          });
          return {
            status: 200,
            body: {
              ok: true,
              accepted: true,
              workspace_slug: FINANCE_DIRECT_SCOPE_SLUG,
              workspace_name: 'Finance',
              workspace_route: '/collaboration/finance',
              role,
              accepted_at,
            },
          };
        }

        const wsRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=1&select=id,slug,name,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        );
        const wsRow = wsRes.ok ? ((await wsRes.json()) || [])[0] || null : null;
        if (!wsRow?.id) {
          return { status: 404, body: { ok: false, error: 'Target workspace no longer exists.' } };
        }

        const { accepted_at } = await promoteInviteToMember(cfg, appSlug, appDomain, {
          inviteRow: inv,
          wsRow,
          caller,
        });

        return {
          status: 200,
          body: {
            ok: true,
            accepted: true,
            workspace_slug: wsSlug,
            workspace_name: wsRow.name || wsName,
            workspace_route: wsRoute,
            accepted_at,
          },
        };
      }

      // Mode C: silent auto-claim of all pending invites/invited_to edges for signed-in caller
      if (input.claim_all === true || !input.workspace_slug) {
        const nowMs = Date.now();
        const acctSlug = normalizeEmailAccountSlug(caller.email);
        const [invAllRes, acctRes] = await Promise.all([
          fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&is_active=eq.true&or=(data->>email.ilike.${encodeURIComponent(caller.email)},data->>invitee_email.ilike.${encodeURIComponent(caller.email)})&select=id,slug,name,status,created_at,updated_at,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null),
          fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.account&slug=eq.${encodeURIComponent(acctSlug)}&is_active=eq.true&limit=1&select=id`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null),
        ]);

        const allInvRows = invAllRes?.ok ? ((await invAllRes.json()) || []) : [];
        const pendingInvRows = allInvRows.filter((inv) => {
          const st = String(inv.status || '').trim().toUpperCase();
          if (st === 'ACCEPTED' || st === 'REVOKED' || inv.data?.accepted_at) return false;
          const exp = inv.data?.expires_at ? Date.parse(inv.data.expires_at) : NaN;
          return !Number.isFinite(exp) || exp >= nowMs;
        });

        const acct = acctRes?.ok ? ((await acctRes.json()) || [])[0] || null : null;
        let pendingRels = [];
        if (acct?.id) {
          const relAllRes = await fetch(
            `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&relationship_type=eq.invited_to&is_active=eq.true&select=id,to_entity_id,metadata`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null);
          const relAll = relAllRes?.ok ? ((await relAllRes.json()) || []) : [];
          pendingRels = relAll.filter((r) => {
            if (!r?.to_entity_id) return false;
            const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
            const st = String(meta.status || '').trim().toLowerCase();
            if (st === 'revoked' || st === 'expired') return false;
            const exp = meta.expires_at ? Date.parse(meta.expires_at) : NaN;
            return !Number.isFinite(exp) || exp >= nowMs;
          });
        }

        const wsSlugsFromInv = [
          ...new Set(
            pendingInvRows
              .map((inv) => String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase())
              .filter((s) => s && SLUG_RE.test(s))
          ),
        ];
        const wsIdsFromRels = [...new Set(pendingRels.map((r) => r.to_entity_id).filter(Boolean))];

        const [wsBySlugRes, wsByIdRes] = await Promise.all([
          wsSlugsFromInv.length > 0
            ? fetch(
                `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&is_active=eq.true&slug=in.(${wsSlugsFromInv.map(encodeURIComponent).join(',')})&select=id,slug,name,data`,
                { headers: spokeHeaders(cfg.spokeKey, false) }
              ).catch(() => null)
            : Promise.resolve(null),
          wsIdsFromRels.length > 0
            ? fetch(
                `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&is_active=eq.true&id=in.(${wsIdsFromRels.join(',')})&select=id,slug,name,data`,
                { headers: spokeHeaders(cfg.spokeKey, false) }
              ).catch(() => null)
            : Promise.resolve(null),
        ]);

        const wsBySlug = new Map();
        for (const w of [
          ...(wsBySlugRes?.ok ? ((await wsBySlugRes.json()) || []) : []),
          ...(wsByIdRes?.ok ? ((await wsByIdRes.json()) || []) : []),
        ]) {
          const slug = String(w?.slug || '').trim().toLowerCase();
          if (w?.id && slug) wsBySlug.set(slug, w);
        }

        const claimTargets = new Map();
        for (const inv of pendingInvRows) {
          const slug = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
          const wsRow = wsBySlug.get(slug);
          if (wsRow && !claimTargets.has(slug)) {
            claimTargets.set(slug, { wsRow, inviteRow: inv, fallbackRole: inv.data?.role || 'member' });
          }
        }
        for (const rel of pendingRels) {
          const wsRow = [...wsBySlug.values()].find((w) => w.id === rel.to_entity_id);
          if (!wsRow) continue;
          const slug = String(wsRow.slug || '').trim().toLowerCase();
          if (!claimTargets.has(slug)) {
            claimTargets.set(slug, {
              wsRow,
              inviteRow: null,
              fallbackRole: rel.metadata?.role || 'member',
            });
          }
        }

        const claimed = [];
        let financeAccessGranted = false;
        const pendingFinanceInvRows = pendingInvRows.filter((inv) => {
          const slug = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
          return isDirectFinanceScope(slug) || inv.data?.invite_scope === 'finance_l1';
        });
        for (const inv of pendingFinanceInvRows) {
          try {
            await promoteFinanceL1Invite(cfg, appSlug, appDomain, { inviteRow: inv, caller });
            financeAccessGranted = true;
            if (!claimed.includes(FINANCE_DIRECT_SCOPE_SLUG)) {
              claimed.push(FINANCE_DIRECT_SCOPE_SLUG);
            }
          } catch {
            // Non-blocking finance invite claim failure
          }
        }

        for (const [slug, target] of claimTargets.entries()) {
          try {
            await promoteInviteToMember(cfg, appSlug, appDomain, {
              inviteRow: target.inviteRow,
              wsRow: target.wsRow,
              caller,
              fallbackRole: target.fallbackRole,
            });
            claimed.push(slug);
          } catch {
            // Non-blocking per-workspace claim failure
          }
        }

        return {
          status: 200,
          body: {
            ok: true,
            accepted: claimed.length > 0,
            claimed_workspaces: claimed,
            ...(financeAccessGranted ? { finance_access_granted: true } : {}),
          },
        };
      }

      // Mode B: silent auto-claim by workspace_slug when signed-in invitee opens the workspace directly
      const wsSlug = String(input.workspace_slug || '').trim().toLowerCase();
      if (!wsSlug || !SLUG_RE.test(wsSlug)) {
        return { status: 400, body: { ok: false, error: 'token or valid workspace_slug is required.' } };
      }

      const [wsRes, invRes] = await Promise.all([
        fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=1&select=id,slug,name,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ),
        fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id,slug,name,status,created_at,updated_at,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ),
      ]);
      const wsRow = wsRes.ok ? ((await wsRes.json()) || [])[0] || null : null;
      if (!wsRow?.id) {
        return { status: 200, body: { ok: true, accepted: false } };
      }

      const inviteRows = invRes.ok ? ((await invRes.json()) || []) : [];
      const matchingInvite = inviteRows.find((inv) => {
        const invEmail = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
        const st = String(inv.status || '').trim().toUpperCase();
        const exp = inv.data?.expires_at ? new Date(inv.data.expires_at).getTime() : Infinity;
        return invEmail === caller.email && st !== 'ACCEPTED' && !inv.data?.accepted_at && (!Number.isFinite(exp) || exp >= Date.now());
      });

      if (matchingInvite) {
        const { accepted_at } = await promoteInviteToMember(cfg, appSlug, appDomain, {
          inviteRow: matchingInvite,
          wsRow,
          caller,
        });
        return {
          status: 200,
          body: { ok: true, accepted: true, workspace_slug: wsSlug, accepted_at },
        };
      }

      // Also check for legacy invited_to relationship without a workspace_invite entity
      const acctSlug = normalizeEmailAccountSlug(caller.email);
      const acctRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.account&slug=eq.${encodeURIComponent(acctSlug)}&is_active=eq.true&limit=1&select=id`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      ).catch(() => null);
      const acct = acctRes && acctRes.ok ? ((await acctRes.json()) || [])[0] || null : null;
      if (acct?.id) {
        const relRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&to_entity_id=eq.${encodeURIComponent(wsRow.id)}&relationship_type=eq.invited_to&is_active=eq.true&limit=1&select=id,metadata`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ).catch(() => null);
        const rel = relRes && relRes.ok ? ((await relRes.json()) || [])[0] || null : null;
        if (rel?.id) {
          const { accepted_at } = await promoteInviteToMember(cfg, appSlug, appDomain, {
            inviteRow: null,
            wsRow,
            caller,
            fallbackRole: rel.metadata?.role || 'member',
          });
          return {
            status: 200,
            body: { ok: true, accepted: true, workspace_slug: wsSlug, accepted_at },
          };
        }
      }

      return { status: 200, body: { ok: true, accepted: false } };
    }

    if (input.kind === 'workspace_invite_revoke') {
      if (isDirectFinanceScope(input.workspace_slug)) {
        const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
        if (!caller.ok) {
          return { status: caller.status, body: { ok: false, error: caller.error } };
        }
        if (!isAdmin(caller) || isNonAdminViewAsHeader(headers, caller)) {
          return accessDenied('Only app administrators can revoke direct Finance access.');
        }
        const inviteId = String(input.invite_id || '').trim();
        let targetEmail = String(input.email || '').trim().toLowerCase();
        const nowIso = new Date().toISOString();

        if (inviteId && UUID_RE.test(inviteId)) {
          const invRes = await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(inviteId)}&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&limit=1&select=id,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null);
          const inv = invRes && invRes.ok ? ((await invRes.json()) || [])[0] || null : null;
          if (inv) {
            const invWs = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
            if (invWs && !isDirectFinanceScope(invWs)) {
              return accessDenied('Invitation does not belong to Finance.');
            }
            if (!targetEmail) {
              targetEmail = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
            }
            await fetch(
              `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(inv.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
              {
                method: 'PATCH',
                headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
                body: JSON.stringify({
                  is_active: false,
                  status: 'REVOKED',
                  updated_at: nowIso,
                  data: { ...(inv.data || {}), revoked_at: nowIso, revoked_by: caller.email },
                }),
              }
            ).catch(() => {});
          }
        }
        if (targetEmail) {
          const invRes = await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&data->>workspace_slug=eq.${FINANCE_DIRECT_SCOPE_SLUG}&is_active=eq.true&select=id,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null);
          const rows = invRes && invRes.ok ? ((await invRes.json()) || []) : [];
          for (const inv of rows) {
            const invEmail = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
            if (invEmail !== targetEmail) continue;
            await fetch(
              `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(inv.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
              {
                method: 'PATCH',
                headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
                body: JSON.stringify({
                  is_active: false,
                  status: 'REVOKED',
                  updated_at: nowIso,
                  data: { ...(inv.data || {}), revoked_at: nowIso, revoked_by: caller.email },
                }),
              }
            ).catch(() => {});
          }
          await syncHubAppRole(cfg, appSlug, {
            email: targetEmail,
            role: input.role || null,
            active: false,
            actor: caller.email,
          });
        }

        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entityId: UUID_RE.test(inviteId) ? inviteId : null,
          entityType: 'workspace_invite',
          entitySlug: FINANCE_DIRECT_SCOPE_SLUG,
          eventType: 'workspace_invite.revoked',
          actor: caller.email,
          payload: {
            workspace_slug: FINANCE_DIRECT_SCOPE_SLUG,
            invite_scope: 'finance_l1',
            email: targetEmail || null,
            role: input.role || null,
            revoked_at: nowIso,
          },
        });

        return { status: 200, body: { ok: true, revoked: true } };
      }

      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        input.workspace_slug,
        { allowPublicJobWorkspace: false }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      if (!canManageWorkspace(authz)) {
        return accessDenied('Only workspace owners or administrators can revoke invitations.');
      }
      const { wsSlug, ws, caller } = authz;
      const inviteId = String(input.invite_id || '').trim();
      let targetEmail = String(input.email || '').trim().toLowerCase();
      const nowIso = new Date().toISOString();

      if (inviteId && UUID_RE.test(inviteId)) {
        const invRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(inviteId)}&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&limit=1&select=id,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ).catch(() => null);
        const inv = invRes && invRes.ok ? ((await invRes.json()) || [])[0] || null : null;
        if (inv) {
          const invWs = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
          if (invWs && invWs !== wsSlug) {
            return accessDenied('Invitation does not belong to this workspace.');
          }
          if (!targetEmail) {
            targetEmail = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
          }
          await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(inv.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
            {
              method: 'PATCH',
              headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
              body: JSON.stringify({
                is_active: false,
                status: 'REVOKED',
                updated_at: nowIso,
                data: {
                  ...(inv.data || {}),
                  revoked_at: nowIso,
                  revoked_by: caller.email,
                },
              }),
            }
          ).catch(() => {});
        }
      } else if (targetEmail) {
        const invRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ).catch(() => null);
        const rows = invRes && invRes.ok ? ((await invRes.json()) || []) : [];
        for (const inv of rows) {
          const invEmail = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
          if (invEmail !== targetEmail) continue;
          await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(inv.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
            {
              method: 'PATCH',
              headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
              body: JSON.stringify({
                is_active: false,
                status: 'REVOKED',
                updated_at: nowIso,
                data: {
                  ...(inv.data || {}),
                  revoked_at: nowIso,
                  revoked_by: caller.email,
                },
              }),
            }
          ).catch(() => {});
        }
      }

      if (targetEmail && ws?.id) {
        const acctSlug = normalizeEmailAccountSlug(targetEmail);
        const acctRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.account&slug=eq.${encodeURIComponent(acctSlug)}&limit=1&select=id`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ).catch(() => null);
        const acct = acctRes && acctRes.ok ? ((await acctRes.json()) || [])[0] || null : null;
        if (acct?.id) {
          await fetch(
            `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=eq.invited_to&is_active=eq.true`,
            {
              method: 'PATCH',
              headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
              body: JSON.stringify({ is_active: false }),
            }
          ).catch(() => {});
        }
        await syncHubWorkspaceMembership(cfg, {
          wsSlug,
          email: targetEmail,
          relationshipType: null,
          deactivateType: 'invited_to',
        });
      }

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: (UUID_RE.test(inviteId) ? inviteId : ws?.id) || null,
        entityType: 'workspace_invite',
        entitySlug: wsSlug,
        eventType: 'workspace_invite.revoked',
        actor: caller.email,
        payload: {
          workspace_slug: wsSlug,
          email: targetEmail || null,
          revoked_at: nowIso,
        },
      });

      return { status: 200, body: { ok: true, revoked: true } };
    }

    if (input.kind === 'workspace_invite_resend') {
      if (isDirectFinanceScope(input.workspace_slug)) {
        const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
        if (!caller.ok) {
          return { status: caller.status, body: { ok: false, error: caller.error } };
        }
        if (!isAdmin(caller) || isNonAdminViewAsHeader(headers, caller)) {
          return accessDenied('Only app administrators can resend Finance invitations.');
        }
        const inviteId = String(input.invite_id || '').trim();
        const targetEmail = String(input.email || '').trim().toLowerCase();

        let inv = null;
        if (inviteId && UUID_RE.test(inviteId)) {
          const invRes = await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(inviteId)}&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&is_active=eq.true&limit=1&select=id,slug,name,status,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null);
          inv = invRes && invRes.ok ? ((await invRes.json()) || [])[0] || null : null;
        } else if (targetEmail) {
          const invRes = await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&data->>workspace_slug=eq.${FINANCE_DIRECT_SCOPE_SLUG}&is_active=eq.true&select=id,slug,name,status,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          ).catch(() => null);
          const rows = invRes && invRes.ok ? ((await invRes.json()) || []) : [];
          inv = rows.find((r) => String(r.data?.email || r.data?.invitee_email || '').trim().toLowerCase() === targetEmail) || null;
        }
        if (!inv) {
          return { status: 404, body: { ok: false, error: 'Pending Finance invitation not found.' } };
        }
        const invWs = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
        if (invWs && !isDirectFinanceScope(invWs)) {
          return accessDenied('Invitation does not belong to Finance.');
        }
        if (String(inv.status || '').toUpperCase() === 'ACCEPTED' || inv.data?.accepted_at) {
          return { status: 400, body: { ok: false, error: 'This invitation has already been accepted.' } };
        }

        const email = String(inv.data?.email || inv.data?.invitee_email || targetEmail).trim().toLowerCase();
        const role = String(inv.data?.role || 'spouse_cofiler').trim().toLowerCase();
        const token = String(inv.data?.token || '') || crypto.randomBytes(32).toString('hex');
        const nowIso = new Date().toISOString();
        const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
        const invitePath = `/workspace-invite/${token}`;
        const safeOrigin = resolveSafeOrigin(input.origin || getHeader(headers, 'origin'), appDomain);
        const inviteUrl = `${safeOrigin}${invitePath}`;

        await ensureHubAuthUser(cfg, {
          email,
          name: inv.data?.name || inv.name || '',
          appSlug,
          workspaceSlug: FINANCE_DIRECT_SCOPE_SLUG,
          role,
        });

        const mailRes = await sendWorkspaceInviteEmail(cfg, appDomain, {
          to: email,
          inviteeName: inv.data?.name || inv.name || '',
          workspaceName: 'CloudBaud Finance',
          role: humanizeInviteRole(role),
          inviterEmail: caller.email,
          inviteUrl,
          expiresAt,
          appSlug,
        });

        await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(inv.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
          {
            method: 'PATCH',
            headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
            body: JSON.stringify({
              status: 'INVITED',
              updated_at: nowIso,
              data: {
                ...(inv.data || {}),
                token,
                expires_at: expiresAt,
                last_reminded_at: nowIso,
                reminded_by: caller.email,
                email_sent: Boolean(mailRes.sent),
                ...(mailRes.id ? { resend_email_id: mailRes.id } : {}),
                ...(mailRes.error ? { email_error: mailRes.error } : {}),
              },
            }),
          }
        ).catch(() => {});

        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entityId: inv.id,
          entityType: 'workspace_invite',
          entitySlug: FINANCE_DIRECT_SCOPE_SLUG,
          eventType: 'workspace_invite.resent',
          actor: caller.email,
          payload: {
            workspace_slug: FINANCE_DIRECT_SCOPE_SLUG,
            invite_scope: 'finance_l1',
            email,
            email_sent: Boolean(mailRes.sent),
            expires_at: expiresAt,
            resent_at: nowIso,
          },
        });

        return {
          status: 200,
          body: {
            ok: true,
            invite_path: invitePath,
            email_sent: Boolean(mailRes.sent),
            email_error: mailRes.error || null,
            expires_at: expiresAt,
          },
        };
      }

      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        input.workspace_slug,
        { allowPublicJobWorkspace: false }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      if (!canManageWorkspace(authz)) {
        return accessDenied('Only workspace owners or administrators can resend invitations.');
      }
      const { wsSlug, ws, caller } = authz;
      const inviteId = String(input.invite_id || '').trim();
      const targetEmail = String(input.email || '').trim().toLowerCase();

      let inv = null;
      if (inviteId && UUID_RE.test(inviteId)) {
        const invRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(inviteId)}&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&is_active=eq.true&limit=1&select=id,slug,name,status,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ).catch(() => null);
        inv = invRes && invRes.ok ? ((await invRes.json()) || [])[0] || null : null;
      } else if (targetEmail) {
        const invRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(workspace_invite,invite,member_invite)&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id,slug,name,status,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ).catch(() => null);
        const rows = invRes && invRes.ok ? ((await invRes.json()) || []) : [];
        inv = rows.find((r) => String(r.data?.email || r.data?.invitee_email || '').trim().toLowerCase() === targetEmail) || null;
      }

      if (!inv) {
        return { status: 404, body: { ok: false, error: 'Pending invitation not found.' } };
      }
      const invWs = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
      if (invWs && invWs !== wsSlug) {
        return accessDenied('Invitation does not belong to this workspace.');
      }
      if (String(inv.status || '').toUpperCase() === 'ACCEPTED' || inv.data?.accepted_at) {
        return { status: 400, body: { ok: false, error: 'This invitation has already been accepted.' } };
      }

      const email = String(inv.data?.email || inv.data?.invitee_email || targetEmail).trim().toLowerCase();
      const token = String(inv.data?.token || '') || crypto.randomBytes(32).toString('hex');
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
      const invitePath = `/workspace-invite/${token}`;
      const safeOrigin = resolveSafeOrigin(input.origin || getHeader(headers, 'origin'), appDomain);
      const inviteUrl = `${safeOrigin}${invitePath}`;

      await ensureHubAuthUser(cfg, {
        email,
        name: inv.data?.name || inv.name || '',
        appSlug,
        workspaceSlug: wsSlug,
        role: inv.data?.role || 'member',
      });

      const mailRes = await sendWorkspaceInviteEmail(cfg, appDomain, {
        to: email,
        inviteeName: inv.data?.name || inv.name || '',
        workspaceName: ws?.name || inv.data?.workspace_name || wsSlug,
        role: inv.data?.role || 'member',
        inviterEmail: caller.email,
        inviteUrl,
        expiresAt,
        appSlug,
      });

      await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(inv.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
        {
          method: 'PATCH',
          headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
          body: JSON.stringify({
            status: 'INVITED',
            updated_at: nowIso,
            data: {
              ...(inv.data || {}),
              token,
              expires_at: expiresAt,
              last_reminded_at: nowIso,
              reminded_by: caller.email,
              email_sent: Boolean(mailRes.sent),
              ...(mailRes.id ? { resend_email_id: mailRes.id } : {}),
              ...(mailRes.error ? { email_error: mailRes.error } : {}),
            },
          }),
        }
      ).catch(() => {});

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: inv.id,
        entityType: 'workspace_invite',
        entitySlug: wsSlug,
        eventType: 'workspace_invite.resent',
        actor: caller.email,
        payload: {
          workspace_slug: wsSlug,
          email,
          email_sent: Boolean(mailRes.sent),
          expires_at: expiresAt,
          resent_at: nowIso,
        },
      });

      return {
        status: 200,
        body: {
          ok: true,
          invite_path: invitePath,
          email_sent: Boolean(mailRes.sent),
          email_error: mailRes.error || null,
          expires_at: expiresAt,
        },
      };
    }

    if (input.kind === 'record_workspace_activity') {
      const eventType = String(input.event_type || '').trim();
      const ALLOWED_TIMELINE_EVENTS = new Set([
        'recruiter.invite_sent',
        'recruiter.note_submitted',
        'calendar.booking_created',
        'job_application.cover_letter_updated',
        'resume.downloaded',
      ]);
      if (!ALLOWED_TIMELINE_EVENTS.has(eventType)) {
        return { status: 400, body: { ok: false, error: 'Valid allowlisted event_type is required.' } };
      }
      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        input.workspace_slug,
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug: workspaceSlug, ws: wsRow, caller } = authz;
      const actor = caller?.email || 'public';

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: wsRow?.id || null,
        entityType: 'job_application',
        entitySlug: workspaceSlug,
        eventType,
        actor,
        payload: {
          ...(input.payload && typeof input.payload === 'object' ? input.payload : {}),
          workspace_slug: workspaceSlug,
        },
      });
      return { status: 200, body: { ok: true } };
    }

    if (input.kind === 'alignment_comment') {
      const requirementId = String(input.requirement_id || '').trim().slice(0, 120);
      const requirementTitle = String(input.requirement_title || '').trim().slice(0, 240);
      const comment = String(input.comment || '').trim().slice(0, 2000);
      const authorName = String(input.author_name || '').trim().slice(0, 120);
      const authorEmail = String(input.author_email || '').trim().toLowerCase().slice(0, 160);
      const company = String(input.company || '').trim().slice(0, 120);
      if (!requirementId || !comment) {
        return { status: 400, body: { ok: false, error: 'workspace_slug, requirement_id, and comment are required.' } };
      }

      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        input.workspace_slug,
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug: workspaceSlug, ws: wsRow, caller } = authz;

      const displayAuthor = authorName || caller?.email || 'Reviewer';
      const slug = `ac-${workspaceSlug}-${requirementId}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`
        .replace(/[^a-z0-9-]+/gi, '-')
        .toLowerCase()
        .slice(0, 96);

      const insRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities`, {
        method: 'POST',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({
          app_slug: appSlug,
          entity_type: 'alignment_comment',
          slug,
          name: `${displayAuthor} on ${requirementTitle || requirementId}`.slice(0, 120),
          status: 'ACTIVE',
          is_active: true,
          data: {
            workspace_slug: workspaceSlug,
            requirement_id: requirementId,
            requirement_title: requirementTitle,
            author_name: displayAuthor,
            ...(authorEmail ? { author_email: authorEmail } : {}),
            comment,
          },
        }),
      });
      if (!insRes.ok) {
        const txt = await insRes.text().catch(() => '');
        return { status: insRes.status, body: { ok: false, error: `Failed to save comment: ${txt.slice(0, 180)}` } };
      }
      const created = ((await insRes.json()) || [])[0];

      if (authorName || authorEmail) {
        await upsertRecruiterCrmContact({
          workspaceSlug,
          wsRow,
          fullName: authorName,
          email: authorEmail,
          company,
          source: 'Alignment Snapshot Comment',
          actor: caller?.email || authorEmail || displayAuthor,
        });
      }

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: created?.id || null,
        entityType: 'job_application',
        entitySlug: workspaceSlug,
        eventType: 'alignment.comment_added',
        actor: caller?.email || authorEmail || displayAuthor,
        payload: {
          workspace_slug: workspaceSlug,
          requirement_id: requirementId,
          requirement_title: requirementTitle,
          contact_name: displayAuthor,
        },
      });

      return {
        status: 200,
        body: {
          ok: true,
          item: {
            id: created.id,
            requirementId,
            requirementTitle,
            authorName: displayAuthor,
            comment,
            createdAt: created.created_at,
          },
        },
      };
    }

    if (input.kind === 'upload_jd') {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      if (!isAdmin(caller)) return accessDenied('Admin access required to upload job descriptions.');

      const entityId = String(input.entity_id || '').trim();
      const roleSlug = String(input.role_slug || '').trim().toLowerCase();
      if (!UUID_RE.test(entityId)) {
        return { status: 400, body: { ok: false, error: 'Valid entity_id UUID is required.' } };
      }
      if (!SLUG_RE.test(roleSlug)) {
        return { status: 400, body: { ok: false, error: 'Valid role_slug is required.' } };
      }

      const rawFilename = String(input.filename || 'job-description.pdf').trim();
      const cleanedFilename = rawFilename.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 120);
      const safeFilename = cleanedFilename || 'job-description.pdf';

      const ALLOWED_JD_MIME_TYPES = new Set([
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/msword',
        'text/plain',
        'text/markdown',
        'text/html',
        'application/rtf',
        'text/rtf',
        'image/png',
        'image/jpeg',
        'image/webp',
        'application/octet-stream',
      ]);
      const rawContentType = String(input.content_type || 'application/octet-stream').split(';')[0].trim().toLowerCase();
      const contentType = ALLOWED_JD_MIME_TYPES.has(rawContentType) ? rawContentType : '';
      if (!contentType) {
        return { status: 400, body: { ok: false, error: `Unsupported file type: ${rawContentType || 'unknown'}` } };
      }

      const base64Payload = String(input.content_base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
      if (!base64Payload) {
        return { status: 400, body: { ok: false, error: 'File payload is required.' } };
      }
      const fileBuffer = Buffer.from(base64Payload, 'base64');
      const MAX_JD_BYTES = Math.floor(4.5 * 1024 * 1024);
      if (!fileBuffer.length) {
        return { status: 400, body: { ok: false, error: 'Uploaded file is empty.' } };
      }
      if (fileBuffer.length > MAX_JD_BYTES) {
        return { status: 413, body: { ok: false, error: 'Job description file exceeds 4.5 MB limit.' } };
      }

      const extractedText = typeof input.extracted_text === 'string' ? input.extracted_text.trim() : '';
      const extractedHtml = typeof input.extracted_html === 'string' ? input.extracted_html.trim() : '';
      const sourceFormat = typeof input.source_format === 'string' ? input.source_format.trim().toLowerCase() : '';
      const fontFamily =
        typeof input.font_family === 'string'
          ? input.font_family.replace(/[^a-zA-Z0-9 -]/g, '').trim().slice(0, 60)
          : '';
      const jobDescriptionUrl = typeof input.job_description_url === 'string' ? input.job_description_url.trim() : undefined;

      const filterQs = `id=eq.${encodeURIComponent(entityId)}&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.job_application`;
      const existingRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?select=id,entity_type,slug,name,data&${filterQs}`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      if (!existingRes.ok) {
        const txt = await existingRes.text().catch(() => '');
        return { status: existingRes.status, body: { ok: false, error: `Failed to load job_application: ${txt.slice(0, 200)}` } };
      }
      const existing = ((await existingRes.json()) || [])[0] || null;
      if (!existing) {
        return { status: 404, body: { ok: false, error: 'Job application entity not found.' } };
      }

      // Idempotently ensure the Spoke Storage bucket exists
      const bucketRes = await fetch(`${cfg.spokeUrl}/storage/v1/bucket`, {
        method: 'POST',
        headers: {
          apikey: cfg.spokeKey,
          Authorization: `Bearer ${cfg.spokeKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id: 'job-descriptions', name: 'job-descriptions', public: true }),
      });
      if (!bucketRes.ok && bucketRes.status !== 409) {
        const bucketTxt = await bucketRes.text().catch(() => '');
        if (!/already\s*exists|duplicate/i.test(bucketTxt)) {
          return {
            status: bucketRes.status,
            body: { ok: false, error: `Storage bucket setup failed: ${bucketTxt.slice(0, 200)}` },
          };
        }
      }

      const storagePath = `${appSlug}/${roleSlug}/${Date.now()}-${safeFilename}`;
      const uploadRes = await fetch(`${cfg.spokeUrl}/storage/v1/object/job-descriptions/${storagePath}`, {
        method: 'POST',
        headers: {
          apikey: cfg.spokeKey,
          Authorization: `Bearer ${cfg.spokeKey}`,
          'Content-Type': contentType,
          'x-upsert': 'true',
        },
        body: fileBuffer,
      });
      if (!uploadRes.ok) {
        const uploadTxt = await uploadRes.text().catch(() => '');
        return {
          status: uploadRes.status,
          body: { ok: false, error: `Storage upload failed: ${uploadTxt.slice(0, 200)}` },
        };
      }

      const fileUrl = `${cfg.spokeUrl}/storage/v1/object/public/job-descriptions/${storagePath}`;
      const uploadedAtIso = new Date().toISOString();
      const mergedData = {
        ...(existing.data || {}),
        jobDescriptionFileUrl: fileUrl,
        jobDescriptionFilename: safeFilename,
        jobDescriptionMimeType: contentType,
        jobDescriptionStoragePath: storagePath,
        jobDescriptionUploadedAt: uploadedAtIso,
        ...(extractedText ? { jobDescription: extractedText } : {}),
        ...(extractedHtml ? { jobDescriptionHtml: extractedHtml } : {}),
        ...(sourceFormat ? { jobDescriptionFormat: sourceFormat } : {}),
        ...(fontFamily ? { jobDescriptionFontFamily: fontFamily } : {}),
        ...(jobDescriptionUrl !== undefined ? { jobDescriptionUrl } : {}),
      };

      const patchRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${filterQs}`, {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({
          data: mergedData,
          updated_at: uploadedAtIso,
        }),
      });
      if (!patchRes.ok) {
        const patchTxt = await patchRes.text().catch(() => '');
        return { status: patchRes.status, body: { ok: false, error: `Entity update failed: ${patchTxt.slice(0, 200)}` } };
      }
      const updated = ((await patchRes.json()) || [])[0] || null;

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId,
        entityType: 'job_application',
        entitySlug: existing.slug,
        eventType: 'job_application.jd_uploaded',
        actor: caller.email,
        payload: {
          filename: safeFilename,
          content_type: contentType,
          size_bytes: fileBuffer.length,
          storage_path: storagePath,
          extracted_chars: extractedText.length,
        },
      });

      return {
        status: 200,
        body: { ok: true, item: updated, fileUrl, filename: safeFilename },
      };
    }

    const entityType = String(input.entity_type || '').trim();
    if (!entityType) {
      return { status: 400, body: { ok: false, error: 'entity_type is required.' } };
    }

    const isPublicWrite = Boolean(input.publicSubmission) && PUBLIC_WRITE_ENTITY_TYPES.has(entityType);
    let actor = String(input?.data?.email || input?.data?.user_email || 'public').trim().toLowerCase();
    let userId = null;
    let caller = null;
    if (!isPublicWrite) {
      caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      if (ADMIN_ONLY_ENTITY_TYPES.has(entityType) && !isAdmin(caller)) {
        const allowFinanceDriveWrite =
          entityType === 'drive_document_link' && isFinanceWriter(caller);
        if (!allowFinanceDriveWrite) return accessDenied();
      }
      if ((entityType === 'job_application' || PUBLIC_READ_ENTITY_TYPES.has(entityType)) && !isAdmin(caller)) {
        return accessDenied('Catalog content is admin-managed.');
      }
      actor = caller.email;
      userId = caller.userId;
    }

    const dataObj = input.data && typeof input.data === 'object' ? { ...input.data } : {};
    if (!isPublicWrite && !isAdmin(caller)) {
      if (SHELL_METADATA_ENTITY_TYPES.has(entityType) || entityType === 'workspace') {
        return accessDenied();
      }
      if (!OWNER_SCOPED_ENTITY_TYPES.has(entityType)) {
        const allowFinanceDriveWrite =
          entityType === 'drive_document_link' && isFinanceWriter(caller);
        if (!allowFinanceDriveWrite) {
          const membership = await resolveMemberWorkspaces(cfg, appSlug, caller);
          const targetWs = String(
            dataObj.workspace_slug || getHeader(headers, 'x-synolic-workspace') || ''
          )
            .trim()
            .toLowerCase();
          if (!targetWs || !SLUG_RE.test(targetWs) || !membership.all.includes(targetWs)) {
            return accessDenied('Workspace membership is required to create or update this resource.');
          }
          dataObj.workspace_slug = targetWs;
        }
      }
    }
    if (userId && !dataObj.user_id) dataObj.user_id = userId;

    let ownerId = null;
    if (OWNER_SCOPED_ENTITY_TYPES.has(entityType)) {
      ownerId = resolveOwnerId(caller, input.owner_id || dataObj.owner_id);
      if (!ownerId) return accessDenied('Owner-scoped entity type requires a Hub user id.');
      dataObj.owner_id = ownerId;
    }

    // Owner-scoped slugs are namespaced per owner so users can never collide with or overwrite each other.
    const baseSlug = buildSlug(entityType, input.slug, input.name || dataObj.name || dataObj.title || dataObj.email);
    const slug =
      ownerId &&
      !baseSlug.startsWith(`u-${ownerId}-`) &&
      !(entityType === 'profile' && baseSlug === `profile-${ownerId}`)
        ? `u-${ownerId}-${baseSlug}`.slice(0, 160)
        : baseSlug;

    const postWs = String(dataObj.workspace_slug || getHeader(headers, 'x-synolic-workspace') || '').trim().toLowerCase();
    if (isSeatecCorpusRequest(entityType, postWs)) {
      if (!cfg.seatecApiUrl || !cfg.seatecCorpusToken) {
        return {
          status: 503,
          body: { ok: false, error: 'SeaTec Corpus API (SEATEC_API_URL / SEATEC_CORPUS_API_TOKEN) is not configured.' },
        };
      }
      const apiRes = await fetch(`${cfg.seatecApiUrl}/api/ce-corpus`, {
        method: 'POST',
        headers: seatecCorpusHeaders(cfg, actor),
        body: JSON.stringify({
          action: 'upsert_entity',
          entity_type: entityType,
          slug,
          name: String(input.name || dataObj.name || dataObj.title || dataObj.question || slug).trim(),
          workspace_slug: postWs,
          data: dataObj,
        }),
      });
      const apiJson = await apiRes.json().catch(() => ({ ok: false, error: `SeaTec Corpus API error (HTTP ${apiRes.status})` }));
      return { status: apiRes.status, body: apiJson };
    }
    const targetCfg = cfg;
    const writeAppSlug = appSlug;

    const exRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,parent_id,status,is_active,data&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${encodeURIComponent(entityType)}&slug=eq.${encodeURIComponent(slug)}&limit=1`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    const existing = exRes.ok ? (await exRes.json())?.[0] || null : null;
    if (ownerId && existing?.data?.owner_id && existing.data.owner_id !== ownerId) {
      return accessDenied('Slug belongs to another owner.');
    }

    const mergedData = existing ? { ...(existing.data || {}), ...dataObj } : dataObj;
    const name = String(input.name || mergedData.name || mergedData.title || existing?.name || slug).trim();
    const parentId = UUID_RE.test(String(input.parent_id || '')) ? input.parent_id : null;

    let finalData = {
      kind: entityType,
      ...mergedData,
    };
    if (TASK_ENTITY_TYPES.has(entityType)) {
      finalData = stampTaskProvenance({ entityType, slug, data: finalData, appSlug, appDomain });
      if (finalData.assignee || finalData.assignee_email) {
        const assigneeCheck = await validateTaskAssigneeInWorkspace({
          cfg,
          appSlug,
          appDomain,
          taskRow: { slug, name, app_slug: appSlug, entity_type: entityType, data: finalData },
          incomingData: finalData,
        });
        if (!assigneeCheck.ok) {
          return {
            status: assigneeCheck.status,
            body: { ok: false, code: assigneeCheck.code, error: assigneeCheck.error },
          };
        }
        if (!assigneeCheck.cleared) {
          finalData.assignee = assigneeCheck.canonicalAssignee;
          finalData.assignee_email = assigneeCheck.canonicalEmail;
        }
      }
    }
    if (entityType === 'organization') {
      const norm = normalizeOrganizationTaxIds(finalData);
      if (!norm.ok) {
        return { status: 400, body: { ok: false, error: norm.error } };
      }
      finalData = norm.data;
    }

    const schemaCheck = validateEntityWrite(entityType, finalData, {
      operation: existing?.id ? 'update' : 'create',
    });
    if (!schemaCheck.ok) {
      return {
        status: schemaCheck.status,
        body: {
          ok: false,
          code: schemaCheck.code,
          error: schemaCheck.error,
          issues: schemaCheck.issues,
        },
      };
    }

    if (existing?.id) {
      const nextParentId = parentId ?? existing.parent_id ?? null;
      const changedFields = computeChangedFields(existing.data || {}, finalData);
      if (name !== String(existing.name || '') && !changedFields.includes('name')) {
        changedFields.push('name');
      }
      if ((nextParentId || null) !== (existing.parent_id || null) && !changedFields.includes('parent_id')) {
        changedFields.push('parent_id');
      }
      if (existing.is_active !== true && !changedFields.includes('is_active')) {
        changedFields.push('is_active');
      }
      changedFields.sort();

      if (changedFields.length === 0) {
        return {
          status: 200,
          body: { ok: true, item: existing, action: 'unchanged', changed: false, changedFields: [] },
        };
      }

      const patchPayload = {
        name,
        is_active: true,
        data: finalData,
        updated_at: new Date().toISOString(),
        ...(parentId ? { parent_id: parentId } : {}),
      };
      const patchRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}&app_slug=eq.${encodeURIComponent(writeAppSlug)}`,
        {
          method: 'PATCH',
          headers: spokeHeaders(cfg.spokeKey, true),
          body: JSON.stringify(patchPayload),
        }
      );
      if (!patchRes.ok) {
        const txt = await patchRes.text().catch(() => '');
        return { status: patchRes.status, body: { ok: false, error: `Entity update failed: ${txt.slice(0, 200)}` } };
      }
      const rows = await patchRes.json();
      const saved = rows?.[0] || null;

      if (entityType === 'workspace' && caller && saved?.id) {
        await ensureWorkspaceOwnerMembership(cfg, appSlug, caller, saved);
      }

      await appendSpokeEvent(targetCfg, writeAppSlug, appDomain, {
        entityId: saved?.id || existing.id,
        entityType,
        entitySlug: saved?.slug || slug,
        eventType: `${entityType}.updated`,
        actor,
        payload: {
          slug: saved?.slug || slug,
          action: 'updated',
          updatedKeys: changedFields,
          publicSubmission: isPublicWrite,
        },
      });

      let sdpSync = null;
      if (TASK_ENTITY_TYPES.has(entityType) && saved?.id) {
        sdpSync = await bubbleTaskToSdp({ cfg, env, appSlug, appDomain, taskRow: saved, actor });
      }

      return {
        status: 200,
        body: { ok: true, item: saved, action: 'updated', changed: true, changedFields, ...(sdpSync ? { sdpSync } : {}) },
      };
    }

    const payloadRow = {
      app_slug: writeAppSlug,
      entity_type: entityType,
      slug,
      name,
      ...(parentId ? { parent_id: parentId } : {}),
      ...(ownerId ? { created_by: ownerId } : {}),
      is_active: true,
      data: finalData,
    };

    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify(payloadRow),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { status: res.status, body: { ok: false, error: `Entity create failed: ${txt.slice(0, 200)}` } };
    }
    const rows = await res.json();
    const saved = rows?.[0] || null;

    if (entityType === 'workspace' && caller && saved?.id) {
      await ensureWorkspaceOwnerMembership(cfg, appSlug, caller, saved);
    }

    if (
      entityType === 'workspace_message' &&
      caller &&
      !isAdmin(caller) &&
      finalData.message_type !== 'advisor_reply'
    ) {
      try {
        await sendWorkspaceFeedbackNotification(cfg, appDomain, {
          workspaceSlug: finalData.workspace_slug || 'sc-cont-education',
          senderName: finalData.sender_name || caller.email,
          senderEmail: caller.email,
          messageType: finalData.message_type || 'text',
          content: finalData.content || '',
          meta: finalData.meta || null,
          appSlug,
          notifyTo: String(env.FEEDBACK_NOTIFY_EMAIL || 'jish.nath@cloudbaud.com').trim(),
        });
      } catch {
        // Never block or fail Team Chat POST on email notification errors
      }
    }

    await appendSpokeEvent(targetCfg, writeAppSlug, appDomain, {
      entityId: saved?.id || null,
      entityType,
      entitySlug: saved?.slug || slug,
      eventType: `${entityType}.created`,
      actor,
      payload: { slug: saved?.slug || slug, action: 'created', publicSubmission: isPublicWrite },
    });

    let sdpSync = null;
    if (TASK_ENTITY_TYPES.has(entityType) && saved?.id) {
      sdpSync = await bubbleTaskToSdp({ cfg, env, appSlug, appDomain, taskRow: saved, actor });
    }

    return {
      status: 200,
      body: { ok: true, item: saved, action: 'created', changed: true, ...(sdpSync ? { sdpSync } : {}) },
    };
  }

  if (upperMethod === 'PATCH') {
    const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
    if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };

    const input = body && typeof body === 'object' ? body : {};
    const id = String(input.id || '').trim();
    const entityType = String(input.entity_type || '').trim();
    if (!UUID_RE.test(id)) {
      return { status: 400, body: { ok: false, error: 'Valid entity id UUID is required.' } };
    }

    const action = String(input.action || 'update').trim().toLowerCase();
    const rawTargetAppSlug = String(input.app_slug || '').trim().toLowerCase();
    const patchWs = String(input.workspace_slug || getHeader(headers, 'x-synolic-workspace') || '').trim().toLowerCase();
    if (isSeatecCorpusRequest(entityType, patchWs)) {
      if (!cfg.seatecApiUrl || !cfg.seatecCorpusToken) {
        return {
          status: 503,
          body: { ok: false, error: 'SeaTec Corpus API (SEATEC_API_URL / SEATEC_CORPUS_API_TOKEN) is not configured.' },
        };
      }
      const apiRes = await fetch(`${cfg.seatecApiUrl}/api/ce-corpus`, {
        method: 'PATCH',
        headers: seatecCorpusHeaders(cfg, caller.email),
        body: JSON.stringify({
          id,
          entity_type: entityType,
          action,
          name: input.name,
          status: input.status,
          data: input.data,
          workspace_slug: patchWs,
        }),
      });
      const apiJson = await apiRes.json().catch(() => ({ ok: false, error: `SeaTec Corpus API error (HTTP ${apiRes.status})` }));
      return { status: apiRes.status, body: apiJson };
    }
    const isCrossAppTaskPatch = Boolean(rawTargetAppSlug && rawTargetAppSlug !== appSlug);
    if (isCrossAppTaskPatch && !SLUG_RE.test(rawTargetAppSlug)) {
      return { status: 400, body: { ok: false, error: 'Invalid app_slug.' } };
    }
    const targetAppSlug = isCrossAppTaskPatch ? rawTargetAppSlug : appSlug;
    const patchCfg = cfg;
    let filterQs = `id=eq.${encodeURIComponent(id)}&app_slug=eq.${encodeURIComponent(targetAppSlug)}`;
    if (entityType) filterQs += `&entity_type=eq.${encodeURIComponent(entityType)}`;

    // Access check against the stored row (the entity_type in the body is not trusted).
    const guardRes = await fetch(`${patchCfg.spokeUrl}/rest/v1/entities?select=id,app_slug,entity_type,slug,name,status,is_active,data&${filterQs}`, {
      headers: spokeHeaders(patchCfg.spokeKey, false),
    });
    if (!guardRes.ok) {
      return { status: guardRes.status, body: { ok: false, error: 'Failed to load existing entity before update.' } };
    }
    const guardRow = (await guardRes.json())?.[0] || null;
    if (!guardRow) return { status: 404, body: { ok: false, error: 'Entity not found.' } };
    if (isCrossAppTaskPatch) {
      if (!TASK_ENTITY_TYPES.has(guardRow.entity_type)) {
        return accessDenied('Cross-app PATCH is restricted to task entities.');
      }
      const membership = await resolveMemberWorkspaces(cfg, appSlug, caller);
      const rowWsSlug = String(guardRow.data?.workspace_slug || guardRow.data?.source_workspace_slug || '').trim().toLowerCase();
      let authorized = false;
      if (rowWsSlug) {
        const matchedWs = await fetchWorkspaceBySlug(cfg, appSlug, rowWsSlug);
        if (matchedWs && isIsolatedWorkspace(matchedWs)) {
          const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, matchedWs);
          authorized = Boolean(iso.hasAccess);
        }
      }
      if (!authorized) {
        const targetRoles = await fetchTargetAppRoles(cfg, extractBearerToken(headers), targetAppSlug);
        authorized = targetRoles.length > 0;
      }
      if (!authorized) {
        return accessDenied('Access denied for cross-app task update.');
      }
    }
    if (
      !isCrossAppTaskPatch &&
      (ADMIN_ONLY_ENTITY_TYPES.has(guardRow.entity_type) ||
        PUBLIC_READ_ENTITY_TYPES.has(guardRow.entity_type) ||
        guardRow.entity_type === 'job_application' ||
        SHELL_METADATA_ENTITY_TYPES.has(guardRow.entity_type)) &&
      !isAdmin(caller)
    ) {
      const allowFinanceDriveWrite =
        guardRow.entity_type === 'drive_document_link' && isFinanceWriter(caller);
      if (!allowFinanceDriveWrite) return accessDenied();
    }
    if (!isCrossAppTaskPatch && OWNER_SCOPED_ENTITY_TYPES.has(guardRow.entity_type) && !isAdmin(caller)) {
      const guardOwnerId =
        guardRow.entity_type === 'profile'
          ? guardRow.data?.owner_id || guardRow.data?.user_id
          : guardRow.data?.owner_id;
      if (guardOwnerId !== caller.userId) {
        return { status: 404, body: { ok: false, error: 'Entity not found.' } };
      }
    }
    if (!isCrossAppTaskPatch && !isAdmin(caller) && !OWNER_SCOPED_ENTITY_TYPES.has(guardRow.entity_type)) {
      const allowFinanceDriveWrite =
        guardRow.entity_type === 'drive_document_link' && isFinanceWriter(caller);
      if (!allowFinanceDriveWrite) {
        const membership = await resolveMemberWorkspaces(cfg, appSlug, caller);
        if (guardRow.entity_type === 'workspace') {
          const wsSlug = String(guardRow.slug || '').trim().toLowerCase();
          if (membership.accessBySlug.get(wsSlug) !== 'owner') {
            return accessDenied('Only workspace owners or administrators can update workspace settings.');
          }
        } else {
          const rowWs = guardRow.data?.workspace_slug
            ? String(guardRow.data.workspace_slug).trim().toLowerCase()
            : '';
          if (!rowWs || !membership.all.includes(rowWs)) {
            return accessDenied('Access denied: resource does not belong to an authorized workspace.');
          }
        }
      }
    }

    if (action === 'archive') {
      if (guardRow.is_active === false && String(guardRow.status || '').toUpperCase() === 'ARCHIVED') {
        return {
          status: 200,
          body: { ok: true, item: guardRow, action: 'unchanged', changed: false, changedFields: [] },
        };
      }
      const res = await fetch(`${patchCfg.spokeUrl}/rest/v1/entities?${filterQs}`, {
        method: 'PATCH',
        headers: spokeHeaders(patchCfg.spokeKey, true),
        body: JSON.stringify({ is_active: false, status: 'ARCHIVED', updated_at: new Date().toISOString() }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return { status: res.status, body: { ok: false, error: `Entity archive failed: ${txt.slice(0, 200)}` } };
      }
      const rows = await res.json();
      const archived = rows?.[0] || null;
      await appendSpokeEvent(patchCfg, targetAppSlug, appDomain, {
        entityId: id,
        entityType: archived?.entity_type || guardRow.entity_type || entityType || 'entity',
        entitySlug: archived?.slug || guardRow.slug || null,
        eventType: `${archived?.entity_type || guardRow.entity_type || entityType || 'entity'}.archived`,
        actor: caller.email,
        payload: { archived: true },
      });
      return { status: 200, body: { ok: true, item: archived, action: 'archived', changed: true } };
    }

    const existing = guardRow;
    const updates = input.data && typeof input.data === 'object' ? { ...input.data } : {};
    delete updates.owner_id; // ownership is immutable through the API
    let mergedData = { ...(existing.data || {}), ...updates };
    if (TASK_ENTITY_TYPES.has(existing.entity_type)) {
      mergedData = stampTaskProvenance({
        entityType: existing.entity_type,
        slug: existing.slug,
        data: mergedData,
        appSlug: targetAppSlug,
        appDomain,
      });
      if ('assignee' in updates || 'assignee_email' in updates) {
        const assigneeCheck = await validateTaskAssigneeInWorkspace({
          cfg,
          appSlug,
          appDomain,
          taskRow: {
            id: existing.id,
            slug: existing.slug,
            name: existing.name,
            app_slug: targetAppSlug,
            entity_type: existing.entity_type,
            data: mergedData,
          },
          incomingData: updates,
        });
        if (!assigneeCheck.ok) {
          return {
            status: assigneeCheck.status,
            body: { ok: false, code: assigneeCheck.code, error: assigneeCheck.error },
          };
        }
        if (assigneeCheck.cleared) {
          mergedData.assignee = null;
          mergedData.assignee_email = null;
        } else {
          mergedData.assignee = assigneeCheck.canonicalAssignee;
          mergedData.assignee_email = assigneeCheck.canonicalEmail;
        }
      }
    }
    if (existing.entity_type === 'organization') {
      const norm = normalizeOrganizationTaxIds(mergedData);
      if (!norm.ok) {
        return { status: 400, body: { ok: false, error: norm.error } };
      }
      mergedData = norm.data;
    }
    const patchSchemaCheck = validateEntityWrite(existing.entity_type, mergedData, {
      operation: 'update',
    });
    if (!patchSchemaCheck.ok) {
      return {
        status: patchSchemaCheck.status,
        body: {
          ok: false,
          code: patchSchemaCheck.code,
          error: patchSchemaCheck.error,
          issues: patchSchemaCheck.issues,
        },
      };
    }
    const nextName = String(input.name || updates.name || updates.title || existing.name || existing.slug).trim();

    const changedFields = computeChangedFields(existing.data || {}, mergedData);
    if (nextName !== String(existing.name || '') && !changedFields.includes('name')) {
      changedFields.push('name');
    }
    changedFields.sort();

    if (changedFields.length === 0) {
      return {
        status: 200,
        body: { ok: true, item: existing, action: 'unchanged', changed: false, changedFields: [] },
      };
    }

    const patchRes = await fetch(`${patchCfg.spokeUrl}/rest/v1/entities?${filterQs}`, {
      method: 'PATCH',
      headers: spokeHeaders(patchCfg.spokeKey, true),
      body: JSON.stringify({
        name: nextName,
        ...(input.status ? { status: String(input.status).trim() } : {}),
        data: mergedData,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!patchRes.ok) {
      const txt = await patchRes.text().catch(() => '');
      return { status: patchRes.status, body: { ok: false, error: `Entity update failed: ${txt.slice(0, 200)}` } };
    }
    const updatedRows = await patchRes.json();
    const updated = updatedRows?.[0] || null;

    await appendSpokeEvent(patchCfg, targetAppSlug, appDomain, {
      entityId: id,
      entityType: existing.entity_type,
      entitySlug: existing.slug,
      eventType: `${existing.entity_type}.updated`,
      actor: caller.email,
      payload: { action: 'updated', updatedKeys: changedFields },
    });

    let sdpSync = null;
    if (TASK_ENTITY_TYPES.has(existing.entity_type) && updated?.id) {
      sdpSync = await bubbleTaskToSdp({ cfg, env, appSlug: targetAppSlug, appDomain, taskRow: updated, actor: caller.email });
    }

    return {
      status: 200,
      body: { ok: true, item: updated, action: 'updated', changed: true, changedFields, ...(sdpSync ? { sdpSync } : {}) },
    };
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
  const result = await handleEntitiesRequest({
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
