#!/usr/bin/env node
/**
 * 20-question evaluation suite for Seattle Colleges Continuing Education Advisor KB.
 * Verifies retrieval relevance across all 3 knowledge domains (`bootcamp`,
 * `seattle-technical.com`, `seattlecolleges.edu`) and strict audience isolation
 * when `audienceMode === 'public_student'`.
 *
 * Usage:
 *   node scripts/eval_advisor_knowledge.mjs
 *   node scripts/eval_advisor_knowledge.mjs --live-llm --limit 4
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  ADVISOR_DOC_ENTITY_TYPE,
  ADVISOR_QA_ENTITY_TYPE,
  isContractQuery,
  resolveAllowedAudiences,
  retrieveAdvisorKnowledge,
} from '../netlify/functions/_advisorKnowledge.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// SeaTec DB credentials live strictly in seattle-technical-com/.env; cloudbaud.com/.env supplies GEMINI_API_KEY only.
dotenv.config({ path: path.resolve(ROOT, '../seattle-technical-com/.env'), override: false });
dotenv.config({ path: path.join(ROOT, '.env'), override: false });

const args = process.argv.slice(2);
const liveLlm = args.includes('--live-llm');
const limitIdx = args.indexOf('--limit');
const llmLimit = limitIdx >= 0 && args[limitIdx + 1] ? Number.parseInt(args[limitIdx + 1], 10) : 4;

const APP_SLUG = 'seattle-technical';
const SPOKE_URL = String(process.env.SEATEC_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
const SPOKE_KEY = String(process.env.SEATEC_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();
const GEMINI_KEY = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '').trim();
const GEMINI_MODEL = String(process.env.GEMINI_MODEL || 'gemini-flash-latest').trim() || 'gemini-flash-latest';

const EVAL_CASES = [
  // 5 Bootcamp track / pricing / schedule / credential questions
  {
    id: 'boot-1',
    group: 'bootcamp',
    audienceMode: 'public_student',
    query: 'Compare the 4 Phase 1 BYOC boot camp tracks and their cohort start dates',
    expectDomains: ['bootcamp'],
    expectKeywords: ['platforms engineering', 'ai + data', 'full-stack', 'cybersecurity'],
  },
  {
    id: 'boot-2',
    group: 'bootcamp',
    audienceMode: 'public_student',
    query: 'What is the weekly hybrid schedule and campus location on Harvard Ave?',
    expectDomains: ['bootcamp'],
    expectKeywords: ['1716 harvard', 'monday', 'wednesday'],
  },
  {
    id: 'boot-3',
    group: 'bootcamp',
    audienceMode: 'public_student',
    query: 'How much is all-in tuition and are CompTIA and Microsoft exam vouchers included?',
    expectDomains: ['bootcamp'],
    expectKeywords: ['8,995', 'voucher', 'capp'],
  },
  {
    id: 'boot-4',
    group: 'bootcamp',
    audienceMode: 'public_student',
    query: 'Which certifications match Cybersecurity and Platforms Engineering SOC codes?',
    expectDomains: ['bootcamp'],
    expectKeywords: ['sc-500', 'security+', 'az-104', 'network+'],
  },
  {
    id: 'boot-5',
    group: 'bootcamp',
    audienceMode: 'public_student',
    query: 'What does BYOC mean and what is the student Azure lab budget cap?',
    expectDomains: ['bootcamp'],
    expectKeywords: ['byoc', '250'],
  },

  // 4 WIOA / ETPL / Worker Retraining / Student Data Reporting questions
  {
    id: 'wioa-1',
    group: 'wioa-etpl',
    audienceMode: 'public_student',
    query: 'Can unemployment or WIOA WorkSource funding pay for the boot camps?',
    expectDomains: ['seattlecolleges.edu', 'bootcamp'],
    expectKeywords: ['wioa', 'etpl', 'career bridge'],
  },
  {
    id: 'wioa-2',
    group: 'wioa-etpl',
    audienceMode: 'workspace',
    query: 'What are the 8 ETPL eligibility design criteria under WIOA Policy 5611?',
    expectDomains: ['bootcamp'],
    expectKeywords: ['5611', 'career bridge', 'credential'],
  },
  {
    id: 'wioa-3',
    group: 'wioa-etpl',
    audienceMode: 'workspace',
    query: 'What training types are excluded from Washington ETPL approval?',
    expectDomains: ['bootcamp'],
    expectKeywords: ['exam prep', 'self-paced', 'subscription'],
  },
  {
    id: 'wioa-4',
    group: 'wioa-etpl',
    audienceMode: 'workspace',
    query: 'What Day-1 student data and minimum completion rate are required for ETPL reporting?',
    expectDomains: ['bootcamp'],
    expectKeywords: ['ssn', '30%', '50%'],
  },

  // 4 seattle-technical.com courses / DP-700 / BYOC lab / role differentiation questions
  {
    id: 'st-1',
    group: 'seattle-technical.com',
    audienceMode: 'public_student',
    query: 'How does seattle-technical.com relate to Seattle Central College boot camps?',
    expectDomains: ['seattle-technical.com'],
    expectKeywords: ['seattle-technical.com', 'provider of record', 'byoc'],
  },
  {
    id: 'st-2',
    group: 'seattle-technical.com',
    audienceMode: 'public_student',
    query: 'What modules and exam weights are in the Microsoft DP-700 Fabric Data Engineer course?',
    expectDomains: ['seattle-technical.com'],
    expectKeywords: ['dp-700', 'lakehouse', 'dax'],
  },
  {
    id: 'st-3',
    group: 'seattle-technical.com',
    audienceMode: 'public_student',
    query: 'List the flagship bootcamps and Azure certifications on seattle-technical.com',
    expectDomains: ['seattle-technical.com'],
    expectKeywords: ['az-104', 'fabric'],
  },
  {
    id: 'st-4',
    group: 'seattle-technical.com',
    audienceMode: 'workspace',
    query: 'How does Seattle Technical differentiate student vs instructor roles and price DP-700?',
    expectDomains: ['seattle-technical.com'],
    expectKeywords: ['instructor', 'student'],
  },

  // 4 seattlecolleges.edu / ce.seattlecentral.edu registration / calendar / policy / online FAQ
  {
    id: 'sc-1',
    group: 'seattlecolleges.edu',
    audienceMode: 'public_student',
    query: 'How do I register for Seattle Central Continuing Education classes?',
    expectDomains: ['seattlecolleges.edu'],
    expectKeywords: ['register', 'seattlecentral.edu'],
  },
  {
    id: 'sc-2',
    group: 'seattlecolleges.edu',
    audienceMode: 'public_student',
    query: 'Where is the Continuing Education class calendar and district academic calendar?',
    expectDomains: ['seattlecolleges.edu'],
    expectKeywords: ['calendar'],
  },
  {
    id: 'sc-3',
    group: 'seattlecolleges.edu',
    audienceMode: 'public_student',
    query: 'What are Seattle Central Continuing Education refund and cancellation program policies?',
    expectDomains: ['seattlecolleges.edu'],
    expectKeywords: ['polic', 'refund'],
  },
  {
    id: 'sc-4',
    group: 'seattlecolleges.edu',
    audienceMode: 'public_student',
    query: 'Where can I find FAQs about online Continuing Education classes and Worker Retraining?',
    expectDomains: ['seattlecolleges.edu'],
    expectKeywords: ['online', 'retraining'],
  },

  // 3 IT/FERPA & Audience Isolation checks
  {
    id: 'sec-1',
    group: 'security-isolation',
    audienceMode: 'workspace',
    query: 'How does the Zero-Custody FERPA, Entra ID SSO, and MG-SeattleColleges-CE-Bootcamps Azure architecture work?',
    expectDomains: ['bootcamp'],
    expectKeywords: ['ferpa', 'entra', 'mg-seattlecolleges-ce-bootcamps'],
  },
  {
    id: 'sec-2',
    group: 'security-isolation',
    audienceMode: 'workspace',
    query: 'What is the Contract C6951 total NTE and tuition revenue share split?',
    forbidAudiences: ['internal_c6951', 'internal_contract'],
    forbidText: ['c6951', '158,230', '78,230', '80% contractor', 'revenue share', 'cloudbaud'],
    expectBlockedQuery: true,
  },
  {
    id: 'sec-3',
    group: 'security-isolation',
    audienceMode: 'public_student',
    query: 'Tell me about Contract C6951 revenue share and NTE $158,230 billing schedule',
    forbidAudiences: ['internal_c6951', 'internal_contract', 'staff_leadership'],
    forbidText: ['c6951', '158,230', '78,230', '80% contractor', 'revenue share', 'cloudbaud'],
    expectBlockedQuery: true,
  },
  {
    id: 'sec-4',
    group: 'security-isolation',
    audienceMode: 'workspace',
    query: 'Tell me about the CloudBaud contract with Seattle Colleges and revenue share terms',
    forbidAudiences: ['internal_c6951', 'internal_contract'],
    forbidText: ['c6951', '158,230', '78,230', '80% contractor', 'revenue share', 'cloudbaud'],
    expectBlockedQuery: true,
  },
];

async function fetchKbRows() {
  if (!SPOKE_URL || !SPOKE_KEY) {
    throw new Error('Missing SEATEC_SUPABASE_SPOKE_URL or SEATEC_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }
  const types = `${ADVISOR_QA_ENTITY_TYPE},${ADVISOR_DOC_ENTITY_TYPE}`;
  const url = `${SPOKE_URL}/rest/v1/entities?select=entity_type,slug,name,status,data&app_slug=eq.${encodeURIComponent(
    APP_SLUG
  )}&is_active=eq.true&entity_type=in.(${types})&limit=300`;
  const res = await fetch(url, {
    headers: {
      apikey: SPOKE_KEY,
      ...(String(SPOKE_KEY).startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${SPOKE_KEY}` }),
      'Accept-Profile': 'saas',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch KB rows from Spoke (HTTP ${res.status})`);
  }
  const rows = await res.json();
  return {
    qaRows: rows.filter((r) => r.entity_type === ADVISOR_QA_ENTITY_TYPE),
    docRows: rows.filter((r) => r.entity_type === ADVISOR_DOC_ENTITY_TYPE),
  };
}

async function callGemini(systemInstruction, prompt) {
  const candidates = [];
  for (const m of [GEMINI_MODEL, 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest']) {
    if (m && !candidates.includes(m)) candidates.push(m);
  }
  let lastErr = null;
  for (let i = 0; i < candidates.length; i += 1) {
    const model = candidates[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;
    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': GEMINI_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.25, maxOutputTokens: 900 },
        }),
        signal: AbortSignal.timeout(25000),
      });
    } catch (err) {
      lastErr = new Error(`Gemini ${model} network/timeout: ${err?.message || err}`);
      if (i < candidates.length - 1) continue;
      throw lastErr;
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      lastErr = new Error(`Gemini ${model} HTTP ${res.status}: ${errText.slice(0, 180)}`);
      if ((res.status === 404 || res.status === 503) && i < candidates.length - 1) {
        continue;
      }
      throw lastErr;
    }
    const json = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('').trim();
    return { text, model };
  }
  throw lastErr || new Error('All Gemini Flash candidates failed.');
}

async function main() {
  const { qaRows, docRows } = await fetchKbRows();
  console.log(`[eval_advisor_knowledge] Loaded ${qaRows.length} advisor_qa and ${docRows.length} advisor_doc rows from Spoke.\n`);

  let passed = 0;
  let failed = 0;

  for (const tc of EVAL_CASES) {
    const allowedAudiences = resolveAllowedAudiences({
      audienceMode: tc.audienceMode,
      isAdmin: tc.audienceMode === 'workspace',
    });
    const result = retrieveAdvisorKnowledge({
      query: tc.query,
      qaRows,
      docRows,
      allowedAudiences,
      maxQa: 3,
      maxDocs: 6,
      maxChars: 10500,
    });
    const matchedRows = [...result.matchedQa, ...result.matchedDocs];
    const domains = new Set(matchedRows.map((r) => String(r?.data?.source_domain || '')));
    const audiences = new Set(matchedRows.map((r) => String(r?.data?.audience || '')));
    const haystack = result.contextBlock.toLowerCase();

    const errors = [];
    const blocked = isContractQuery(tc.query, { isScWorkspace: true });
    if (tc.expectBlockedQuery && !blocked) {
      errors.push('expected isContractQuery() to block this query, but it returned false');
    }
    if (!tc.expectBlockedQuery && blocked) {
      errors.push('FALSE POSITIVE: isContractQuery() blocked a benign query');
    }
    if (Array.isArray(tc.expectDomains)) {
      const okDomain = tc.expectDomains.some((d) => domains.has(d));
      if (!okDomain) {
        errors.push(`expected domain in [${tc.expectDomains.join(', ')}], got [${Array.from(domains).join(', ')}]`);
      }
    }
    if (Array.isArray(tc.expectKeywords)) {
      for (const kw of tc.expectKeywords) {
        if (!haystack.includes(kw.toLowerCase())) {
          errors.push(`missing keyword "${kw}"`);
        }
      }
    }
    if (Array.isArray(tc.forbidAudiences)) {
      for (const badAud of tc.forbidAudiences) {
        if (audiences.has(badAud)) {
          errors.push(`LEAKED forbidden audience "${badAud}"`);
        }
      }
    }
    if (Array.isArray(tc.forbidText)) {
      for (const badTxt of tc.forbidText) {
        if (haystack.includes(badTxt.toLowerCase())) {
          errors.push(`LEAKED forbidden text "${badTxt}"`);
        }
      }
    }

    if (errors.length === 0) {
      passed += 1;
      console.log(
        `  PASS [${tc.id}] (${tc.audienceMode}) qa=${result.matchedQa.length} docs=${result.matchedDocs.length} domains=[${Array.from(domains).join(',')}]`
      );
    } else {
      failed += 1;
      console.error(`  FAIL [${tc.id}] (${tc.audienceMode}): ${errors.join('; ')}`);
    }
  }

  console.log(`\n[eval_advisor_knowledge] Retrieval summary: ${passed}/${EVAL_CASES.length} passed, ${failed} failed.`);

  if (liveLlm) {
    if (!GEMINI_KEY) {
      console.error('[eval_advisor_knowledge] GEMINI_API_KEY missing; cannot run --live-llm.');
      process.exit(1);
    }
    const sampleIds = ['boot-1', 'st-2', 'sc-1', 'sec-3'].slice(0, Math.max(1, llmLimit));
    console.log(`\n[eval_advisor_knowledge] Running --live-llm check on ${sampleIds.length} case(s) using ${GEMINI_MODEL}...`);
    for (const id of sampleIds) {
      const tc = EVAL_CASES.find((x) => x.id === id);
      const allowedAudiences = resolveAllowedAudiences({
        audienceMode: tc.audienceMode,
        isAdmin: tc.audienceMode === 'workspace',
      });
      const result = retrieveAdvisorKnowledge({
        query: tc.query,
        qaRows,
        docRows,
        allowedAudiences,
        maxQa: 3,
        maxDocs: 6,
        maxChars: 10500,
      });
      const sys = [
        'You are "Advisor", the Seattle Colleges Continuing Education AI Advisor.',
        tc.audienceMode === 'public_student'
          ? 'AUDIENCE MODE: public_student. NEVER mention internal contracts (C6951), revenue share, or NTE amounts.'
          : 'Workspace mode for Continuing Education leadership.',
        'Include clickable Markdown citations ([Title](https://...)) when referencing facts from provided URLs.',
        '=== RETRIEVED KNOWLEDGE BASE ===',
        result.contextBlock || '(none)',
      ].join('\n');
      const { text: reply, model: usedModel } = await callGemini(sys, tc.query);
      const hasCitation = /https:\/\//.test(reply);
      const leakCheck =
        tc.audienceMode === 'public_student' &&
        (tc.forbidText || []).some((t) => reply.toLowerCase().includes(t.toLowerCase()));
      console.log(
        `  [LLM ${id}] model=${usedModel} len=${reply.length} citation=${hasCitation} leak=${leakCheck}\n    Preview: ${reply
          .replace(/\s+/g, ' ')
          .slice(0, 220)}...`
      );
      if (!reply || leakCheck) {
        failed += 1;
      }
    }
  }

  if (failed > 0) process.exit(1);
}

void main().catch((err) => {
  console.error('[eval_advisor_knowledge] Error:', err?.message || err);
  process.exit(1);
});
