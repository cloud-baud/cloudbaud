// Pure ESM RAG retrieval helper for the Seattle Colleges Continuing Education Advisor bot.
// Zero Node-only imports so Netlify Functions (esbuild) and Vite SSR bundle it cleanly.

export const ADVISOR_QA_ENTITY_TYPE = 'advisor_qa';
export const ADVISOR_DOC_ENTITY_TYPE = 'advisor_doc';

export const BLOCKED_CHATBOT_AUDIENCES = new Set(['internal_c6951', 'internal_contract']);
export const BLOCKED_CONTRACT_ENTITY_TYPES = new Set([
  'contract',
  'partnership',
  'billing_schedule',
  'c6951_milestone',
  'weekly_status_report',
  'c6951_progress_report',
  'c6951_tuition_share',
  'c6951_outside_sale',
  'c6951_sprint',
  'c6951_sprint_item',
  'c6951_marketing_asset',
]);

export const CONTRACT_REFUSAL_REPLY =
  "I don't have information about commercial contracts or vendor agreements. I can help with Seattle Colleges Continuing Education programs, the 4 BYOC boot camp tracks, schedules, published tuition, WIOA/ETPL funding, registration policies, or student privacy and technical architecture.";

const RESTRICTED_CONTRACT_PATTERNS = [
  /\bc6951\b/i,
  /\b158,?230\b/,
  /\b78,?230\b/,
  /\b19,?557(?:\.50?)?\b/,
  /\b604077179\b/,
  /\bjasmine\s+jackson\b/i,
  /\brevenue\s*share\b/i,
  /\btuition[- ]share\b/i,
  /\b80\s*\/\s*20\b/,
  /\b80%\s*(?:contractor|cloudbaud)\b/i,
  /\b20%\s*(?:purchaser|seattle\s*colleges?)\b/i,
  /\boutside\s*sales\s*royalt/i,
  /\b(?:total|development\s*fee|revenue\s*share)\s*nte\b/i,
  /\bclient\s*services\s*contract\b/i,
  /\bnotice\s+to\s+proceed\b/i,
  /\bawaiting_ntp\b/i,
  /\bcloudbaud\b[\s\S]{0,140}\b(?:contract|agreement|sow|purchaser|contractor|seattle\s*colleges?|seattle\s*central|milestone|billing|fee|royalty|installment|nte)\b/i,
  /\b(?:contract|agreement|sow|purchaser|contractor|seattle\s*colleges?|seattle\s*central)\b[\s\S]{0,140}\bcloudbaud\b/i,
  /\bseattle\s*colleges?\b[\s\S]{0,80}\b(?:client\s*services\s*contract|vendor\s*contract|vendor\s*agreement|service\s*contract|contractor|purchaser|nte|billing\s*schedule|installment)\b/i,
  /\b(?:client\s*services\s*contract|vendor\s*contract|vendor\s*agreement|service\s*contract|contractor|purchaser|nte|billing\s*schedule|installment)\b[\s\S]{0,80}\bseattle\s*colleges?\b/i,
];

export function containsRestrictedContractInfo(text) {
  const s = String(text || '');
  if (!s) return false;
  return RESTRICTED_CONTRACT_PATTERNS.some((re) => re.test(s));
}

export function isContractQuery(text, { isScWorkspace = false } = {}) {
  const s = String(text || '');
  if (!s) return false;
  if (containsRestrictedContractInfo(s)) return true;
  if (
    isScWorkspace &&
    /\b(?:contract|vendor\s+agreement|commercial\s+agreement|statement\s+of\s+work|sow|nte|revenue\s+share|tuition\s+share|billing\s+schedule|notice\s+to\s+proceed|royalt(?:y|ies)|installments?|cloudbaud)\b/i.test(
      s
    )
  ) {
    return true;
  }
  return false;
}

export function isContractRestrictedRow(row) {
  if (!row) return false;
  const entityType = String(row?.entity_type || '').trim().toLowerCase();
  if (BLOCKED_CONTRACT_ENTITY_TYPES.has(entityType)) return true;
  const d = row?.data || {};
  const aud = String(d.audience || '').trim().toLowerCase();
  if (BLOCKED_CHATBOT_AUDIENCES.has(aud) || aud.startsWith('internal_')) return true;
  const blob = [
    row?.slug,
    row?.name,
    d.title,
    d.base_title,
    d.question,
    d.answer,
    d.content,
    d.summary,
    d.description,
    d.category,
    Array.isArray(d.keywords) ? d.keywords.join(' ') : '',
  ]
    .filter(Boolean)
    .join('\n');
  return containsRestrictedContractInfo(blob);
}

export function sanitizeContextText(text) {
  const raw = String(text || '');
  if (!raw) return '';
  return raw
    .split(/\r?\n/)
    .filter((line) => !containsRestrictedContractInfo(line))
    .join('\n')
    .replace(/\s*\(\s*C6951\s*\)/gi, '')
    .replace(/\bC6951\b/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'by', 'can', 'do', 'does',
  'for', 'from', 'get', 'has', 'have', 'how', 'i', 'in', 'is', 'it', 'its',
  'me', 'my', 'of', 'on', 'or', 'our', 'please', 'tell', 'that', 'the', 'their',
  'there', 'these', 'they', 'this', 'to', 'us', 'was', 'we', 'what', 'when',
  'where', 'which', 'who', 'will', 'with', 'would', 'you', 'your', 'about',
]);

const SYNONYM_RULES = [
  {
    pattern: /\b(unemployment|laid off|funding|grant|pay|financial|worksource|ita)\b/i,
    add: ['wioa', 'etpl', 'retraining', 'career', 'bridge'],
  },
  {
    pattern: /\b(privacy|pii|student data|compliance|security|protect)\b/i,
    add: ['ferpa', 'entra', 'azure', 'zero-custody'],
  },
  {
    pattern: /\b(cost|price|fee|tuition|voucher|discount)\b/i,
    add: ['tuition', 'all-in', 'voucher', 'capp', '8995'],
  },
  {
    pattern: /\b(register|enroll|signup|sign up|drop|refund|withdraw|cancel)\b/i,
    add: ['register', 'policies', 'continuing', 'education'],
  },
  {
    pattern: /\b(seattle technical|seatec|fabric|dp700|dp-700|labs|byoc)\b/i,
    add: ['seattle-technical', 'dp-700', 'byoc', 'bootcamp'],
  },
  {
    pattern: /\b(calendar|quarter|dates|start|schedule|location|campus|harvard)\b/i,
    add: ['calendar', 'schedule', 'cohort', 'harvard'],
  },
];

export function resolveAllowedAudiences({ audienceMode = 'workspace', isAdmin = false } = {}) {
  if (audienceMode === 'public_student') {
    return new Set(['public_student']);
  }
  // Commercial contract / internal_* tiers are unconditionally blocked from chatbot retrieval
  // for all users, including authenticated workspace members and admins.
  if (isAdmin || audienceMode === 'workspace') {
    return new Set(['public_student', 'staff_leadership']);
  }
  return new Set(['public_student']);
}

export function tokenizeQuery(text) {
  const raw = String(text || '').toLowerCase();
  const baseTokens = raw
    .replace(/[^a-z0-9\-+/.]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[./\-+]+|[./\-+]+$/g, ''))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

  const tokenSet = new Set(baseTokens);
  for (const rule of SYNONYM_RULES) {
    if (rule.pattern.test(raw)) {
      for (const extra of rule.add) {
        tokenSet.add(extra);
      }
    }
  }
  // Normalize hyphenated exam codes (e.g. dp-700 -> dp700)
  for (const t of Array.from(tokenSet)) {
    if (/^[a-z]{2,3}-\d{3}$/.test(t)) {
      tokenSet.add(t.replace('-', ''));
    }
  }
  return Array.from(tokenSet);
}

function countTokenHit(haystack, token) {
  if (!haystack || !token) return 0;
  return haystack.includes(token) ? 1 : 0;
}

function scoreEntry({ tokens, rawQuery, keywords, title, category, sourceDomain, body, priority = 0 }) {
  if (tokens.length === 0) return 0;
  const kwText = (Array.isArray(keywords) ? keywords : []).join(' ').toLowerCase();
  const titleText = String(title || '').toLowerCase();
  const catText = `${String(category || '')} ${String(sourceDomain || '')}`.toLowerCase();
  const bodyText = String(body || '').toLowerCase();

  let score = 0;
  let matchedCount = 0;
  for (const token of tokens) {
    const kwHit = countTokenHit(kwText, token);
    const titleHit = countTokenHit(titleText, token);
    const catHit = countTokenHit(catText, token);
    const bodyHit = countTokenHit(bodyText, token);
    if (kwHit || titleHit || catHit || bodyHit) {
      matchedCount += 1;
      score += kwHit * 5 + titleHit * 4 + catHit * 2.5 + bodyHit * 1.25;
    }
  }

  if (matchedCount === 0) return 0;

  // Boost exact phrase overlap for short queries
  const cleanPhrase = rawQuery.replace(/[^a-z0-9\s\-+]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleanPhrase.length >= 6 && cleanPhrase.length <= 60) {
    if (titleText.includes(cleanPhrase)) score += 6;
    else if (bodyText.includes(cleanPhrase)) score += 3;
  }

  // Slight boost for higher canonical priority on Q&As
  if (priority > 0) {
    score += Math.min(priority, 100) * 0.02;
  }
  return score;
}

function isAllowedRow(row, allowedAudiences) {
  if (isContractRestrictedRow(row)) return false;
  const aud = String(row?.data?.audience || 'staff_leadership').trim().toLowerCase();
  return allowedAudiences.has(aud);
}

export function retrieveAdvisorKnowledge({
  query,
  qaRows = [],
  docRows = [],
  allowedAudiences = new Set(['public_student']),
  maxQa = 3,
  maxDocs = 6,
  maxChars = 10500,
} = {}) {
  const rawQuery = String(query || '').toLowerCase().trim();
  const tokens = tokenizeQuery(rawQuery);

  const scoredQa = qaRows
    .filter((row) => isAllowedRow(row, allowedAudiences))
    .map((row) => {
      const d = row.data || {};
      const question = d.question || row.name || '';
      const answer = d.answer || '';
      const score = scoreEntry({
        tokens,
        rawQuery,
        keywords: d.keywords,
        title: question,
        category: d.category,
        sourceDomain: d.source_domain,
        body: answer,
        priority: Number(d.priority || 0),
      });
      return { row, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  const scoredDocs = docRows
    .filter((row) => isAllowedRow(row, allowedAudiences))
    .map((row) => {
      const d = row.data || {};
      const title = d.title || row.name || '';
      const content = d.content || '';
      const score = scoreEntry({
        tokens,
        rawQuery,
        keywords: d.keywords,
        title,
        category: d.category,
        sourceDomain: d.source_domain,
        body: content,
        priority: 0,
      });
      return { row, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  // Select top Q&As
  const matchedQa = scoredQa.slice(0, maxQa).map((x) => x.row);

  // Select top docs with source diversity (max 2 chunks per source_url on first pass)
  const matchedDocs = [];
  const urlCounts = new Map();
  const deferred = [];

  for (const item of scoredDocs) {
    if (matchedDocs.length >= maxDocs) break;
    const urlKey = String(item.row?.data?.source_url || item.row?.slug || '').toLowerCase();
    const count = urlCounts.get(urlKey) || 0;
    if (count < 2) {
      matchedDocs.push(item.row);
      urlCounts.set(urlKey, count + 1);
    } else {
      deferred.push(item.row);
    }
  }
  while (matchedDocs.length < maxDocs && deferred.length > 0) {
    matchedDocs.push(deferred.shift());
  }

  // Format contextBlock respecting maxChars
  const blocks = [];
  let totalChars = 0;

  const finalQa = [];
  for (const row of matchedQa) {
    const d = row.data || {};
    const domain = d.source_domain || 'bootcamp';
    const category = d.category || 'General';
    const question = d.question || row.name || '';
    const sourceUrl = d.source_url || '';
    const header = `### [Q&A | ${domain} | ${category}${sourceUrl ? ` | ${sourceUrl}` : ''}]\n**Q:** ${question}`;
    const body = `**A:** ${String(d.answer || '').trim()}`;
    const block = `${header}\n${body}`;
    if (totalChars + block.length > maxChars && blocks.length > 0) continue;
    blocks.push(block);
    totalChars += block.length + 2;
    finalQa.push(row);
  }

  const finalDocs = [];
  for (const row of matchedDocs) {
    const d = row.data || {};
    const domain = d.source_domain || 'bootcamp';
    const category = d.category || 'General';
    const title = d.title || row.name || '';
    const sourceUrl = d.source_url || '';
    const header = `### [${domain} | ${category} | ${title}${sourceUrl ? ` | ${sourceUrl}` : ''}]`;
    let content = String(d.content || '').trim();
    const remaining = maxChars - totalChars - header.length - 4;
    if (remaining < 200 && blocks.length > 0) break;
    if (content.length > remaining && remaining > 200) {
      content = `${content.slice(0, remaining)}...(truncated)`;
    }
    const block = `${header}\n${content}`;
    blocks.push(block);
    totalChars += block.length + 2;
    finalDocs.push(row);
  }

  // Deduplicated sources list (max 6)
  const seenSources = new Set();
  const sources = [];
  for (const [type, list] of [
    ['qa', finalQa],
    ['doc', finalDocs],
  ]) {
    for (const row of list) {
      if (sources.length >= 6) break;
      const d = row.data || {};
      const title = type === 'qa' ? d.question || row.name || '' : d.title || row.name || '';
      const sourceDomain = String(d.source_domain || 'bootcamp').trim();
      const sourceUrl = String(d.source_url || '').trim();
      const key = `${sourceDomain}|${sourceUrl || title}`.toLowerCase();
      if (seenSources.has(key)) continue;
      seenSources.add(key);
      sources.push({
        title: title.replace(/\s*\(Part \d+\/\d+\)\s*$/i, '').slice(0, 90),
        sourceDomain,
        sourceUrl,
        category: String(d.category || 'General').trim(),
        type,
      });
    }
  }

  return {
    matchedQa: finalQa,
    matchedDocs: finalDocs,
    sources,
    contextBlock: blocks.join('\n\n'),
  };
}
