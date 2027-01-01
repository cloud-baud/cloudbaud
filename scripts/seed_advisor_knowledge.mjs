#!/usr/bin/env node
/**
 * Additive Spoke seeder for Seattle Colleges Continuing Education Advisor KB.
 * Syncs `docs/advisor-knowledge.json` (canonical Q&As + baseline bootcamp docs),
 * sibling `seattle-technical-com` repo files, and curated official `seattlecolleges.edu`
 * / `ce.seattlecentral.edu` pages into CloudBaud Spoke `saas.entities`
 * (`entity_type = 'advisor_qa'` & `'advisor_doc'`), and appends an audit event in
 * `saas.events`.
 *
 * Usage:
 *   node scripts/seed_advisor_knowledge.mjs --dry-run
 *   node scripts/seed_advisor_knowledge.mjs --apply
 *   node scripts/seed_advisor_knowledge.mjs --dry-run --skip-web
 *   node scripts/seed_advisor_knowledge.mjs --apply --seatec-dir ../seattle-technical-com
 *
 * Policies: only_four_primitives, canonical_plural_primitives, db.no_public_schema,
 * preserve_existing_content, events.immutable_append_only, idempotency_must_be_synolic_level.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Load SeaTec DB credentials strictly from seattle-technical-com/.env (zero SeaTec DB keys in cloudbaud.com/.env).
dotenv.config({ path: path.resolve(ROOT, '../seattle-technical-com/.env'), override: false });

const args = process.argv.slice(2);
const applyMode = args.includes('--apply');
const dryRun = !applyMode;
const skipWeb = args.includes('--skip-web');

function getFlagValue(flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? String(args[idx + 1]).trim() : '';
}

const manifestPath = path.resolve(ROOT, getFlagValue('--file') || 'docs/advisor-knowledge.json');
const seatecDir = path.resolve(ROOT, getFlagValue('--seatec-dir') || '../seattle-technical-com');

const APP_SLUG = 'seattle-technical';
const SPOKE_URL = String(process.env.SEATEC_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
const SPOKE_KEY = String(process.env.SEATEC_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();
const DEFAULT_WORKSPACE = 'sc-cont-education';

function spokeHeaders(extra = {}) {
  return {
    apikey: SPOKE_KEY,
    ...(String(SPOKE_KEY).startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${SPOKE_KEY}` }),
    'Accept-Profile': 'saas',
    'Content-Profile': 'saas',
    'Content-Type': 'application/json',
    ...extra,
  };
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function decodeHtmlEntities(str) {
  const named = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&apos;': "'",
    '&#39;': "'",
    '&nbsp;': ' ',
    '&rsquo;': "'",
    '&lsquo;': "'",
    '&rdquo;': '"',
    '&ldquo;': '"',
    '&ndash;': '–',
    '&mdash;': '—',
    '&hellip;': '...',
    '&copy;': '©',
    '&reg;': '®',
  };
  return String(str || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#([0-9]+);/g, (_, num) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&[a-zA-Z0-9#]+;/g, (entity) => named[entity.toLowerCase()] ?? entity);
}

function htmlToCleanText(html) {
  let raw = String(html || '');
  // Strip comments and non-content elements
  raw = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|template)[\s\S]*?<\/\1>/gi, ' ');

  // Prefer <main> or <article> if substantial
  const mainMatch = raw.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const articleMatch = raw.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  let scoped = raw;
  if (mainMatch && mainMatch[1].replace(/<[^>]+>/g, ' ').trim().length > 200) {
    scoped = mainMatch[1];
  } else if (articleMatch && articleMatch[1].replace(/<[^>]+>/g, ' ').trim().length > 200) {
    scoped = articleMatch[1];
  } else {
    const bodyMatch = raw.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch) scoped = bodyMatch[1];
  }

  // Strip navigation chrome inside scoped HTML
  scoped = scoped.replace(/<(nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, ' ');

  // Preserve basic structure as newlines
  scoped = scoped
    .replace(/<h([1-6])[^>]*>/gi, '\n\n')
    .replace(/<\/h[1-6]>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|section|article|blockquote|ul|ol|table)>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ');

  const decoded = decodeHtmlEntities(scoped);
  const lines = decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').replace(/^\|\s*|\s*\|$/g, '').trim())
    .filter((line) => line.length > 0 && line !== '-' && line !== '|');

  // Deduplicate adjacent identical boilerplate lines
  const deduped = [];
  for (const line of lines) {
    if (deduped.length > 0 && deduped[deduped.length - 1] === line) continue;
    deduped.push(line);
  }
  return deduped.join('\n').trim();
}

function chunkText(text, { maxChunkChars = 2000, overlapChars = 150, maxChunks = 4 } = {}) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if (clean.length <= maxChunkChars) return [clean];

  const chunks = [];
  let cursor = 0;
  while (cursor < clean.length && chunks.length < maxChunks) {
    const targetEnd = Math.min(cursor + maxChunkChars, clean.length);
    let end = targetEnd;
    if (targetEnd < clean.length) {
      const slice = clean.slice(cursor, targetEnd);
      const paraBreak = slice.lastIndexOf('\n\n');
      const lineBreak = slice.lastIndexOf('\n');
      const sentBreak = slice.lastIndexOf('. ');
      if (paraBreak > maxChunkChars * 0.55) {
        end = cursor + paraBreak + 2;
      } else if (lineBreak > maxChunkChars * 0.55) {
        end = cursor + lineBreak + 1;
      } else if (sentBreak > maxChunkChars * 0.55) {
        end = cursor + sentBreak + 2;
      }
    }
    const piece = clean.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    cursor = Math.max(end - overlapChars, cursor + 1);
  }
  return chunks;
}

function stripBalancedProperty(source, propName) {
  const pattern = new RegExp(`${propName}\\s*:\\s*\\{`, 'g');
  let out = source;
  let match;
  while ((match = pattern.exec(out)) !== null) {
    const startIdx = match.index;
    const braceStart = out.indexOf('{', startIdx);
    let depth = 0;
    let i = braceStart;
    for (; i < out.length; i += 1) {
      const ch = out[i];
      if (ch === '"' || ch === "'" || ch === '`') {
        const quote = ch;
        i += 1;
        while (i < out.length) {
          if (out[i] === '\\') {
            i += 2;
            continue;
          }
          if (out[i] === quote) break;
          i += 1;
        }
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    if (depth === 0) {
      let endIdx = i + 1;
      if (out[endIdx] === ',') endIdx += 1;
      out = out.slice(0, startIdx) + out.slice(endIdx);
      pattern.lastIndex = startIdx;
    } else {
      break;
    }
  }
  return out;
}

function readStringField(block, field) {
  const re = new RegExp(`(?:^|[,{\\s])${field}\\s*:\\s*(?:'([^']*)'|"([^"]*)"|\`([^\`]*)\`)`);
  const m = block.match(re);
  if (!m) return '';
  return String(m[1] ?? m[2] ?? m[3] ?? '').replace(/\\'/g, "'").replace(/\\"/g, '"').trim();
}

function readNumberField(block, field) {
  const re = new RegExp(`(?:^|[,{\\s])${field}\\s*:\\s*(\\d+(?:\\.\\d+)?)`);
  const m = block.match(re);
  return m ? m[1] : '';
}

function readStringArrayField(block, field) {
  const re = new RegExp(`(?:^|[,{\\s])${field}\\s*:\\s*\\[([\\s\\S]*?)\\]`);
  const m = block.match(re);
  if (!m) return [];
  const items = [];
  const itemRe = /'([^']*)'|"([^"]*)"/g;
  let im;
  while ((im = itemRe.exec(m[1])) !== null) {
    items.push(String(im[1] ?? im[2] ?? '').trim());
  }
  return items.filter(Boolean);
}

function extractTsBootcamps(source) {
  const parts = source.split(/\{\s*id:\s*'/).slice(1);
  if (parts.length === 0) return '';
  const blocks = parts.map((chunk) => {
    const idMatch = chunk.match(/^([^']+)'/);
    const id = idMatch ? idMatch[1] : '';
    const title = readStringField(chunk, 'title');
    const badge = readStringField(chunk, 'badge');
    const category = readStringField(chunk, 'category');
    const duration = readStringField(chunk, 'duration');
    const format = readStringField(chunk, 'format');
    const tagline = readStringField(chunk, 'tagline');
    const certs = readStringArrayField(chunk, 'certifications');
    const tools = readStringArrayField(chunk, 'tools');
    const outcomes = readStringArrayField(chunk, 'outcomes');
    return [
      `## ${title || id} (\`${id}\`)`,
      badge ? `- **Badge:** ${badge} | **Category:** ${category}` : '',
      `- **Duration:** ${duration || '—'} | **Format:** ${format || '—'}`,
      tagline ? `- **Overview:** ${tagline}` : '',
      certs.length ? `- **Certifications:** ${certs.join(', ')}` : '',
      tools.length ? `- **Tools & Stack:** ${tools.join(', ')}` : '',
      outcomes.length ? `- **Target Roles:** ${outcomes.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  });
  return `# Seattle Technical Flagship Bootcamps (seattle-technical.com)\n\n${blocks.join('\n\n')}`;
}

function extractTsCourses(source) {
  const withoutQuiz = stripBalancedProperty(source, 'quizData');
  const markerRe = /\n\s*\{\s*\n\s*id:\s*['"]([^'"]+)['"]/g;
  const indices = [];
  let m;
  while ((m = markerRe.exec(withoutQuiz)) !== null) {
    indices.push({ idx: m.index, id: m[1] });
  }
  const sections = [];
  for (let i = 0; i < indices.length; i += 1) {
    const start = indices[i].idx;
    const end = i + 1 < indices.length ? indices[i + 1].idx : withoutQuiz.length;
    const block = withoutQuiz.slice(start, end);
    const id = indices[i].id;
    const title = readStringField(block, 'title');
    if (!title) continue;
    const instructor = readStringField(block, 'instructor');
    const price = readNumberField(block, 'price');
    const duration = readStringField(block, 'duration');
    const level = readStringField(block, 'level');
    const category = readStringField(block, 'category');
    const description = readStringField(block, 'description');
    const modules = readStringArrayField(block, 'modules');
    const weights = [];
    const wRe = /section:\s*['"]([^'"]+)['"]\s*,\s*weight:\s*['"]([^'"]+)['"]/g;
    let wm;
    while ((wm = wRe.exec(block)) !== null) {
      weights.push(`${wm[1]} (${wm[2]})`);
    }
    sections.push(
      [
        `## ${title} (\`${id}\`)`,
        `- **Category:** ${category || '—'} | **Level:** ${level || '—'} | **Duration:** ${duration || '—'}${price ? ` | **Listed Price:** $${price}` : ''}`,
        instructor ? `- **Provider / Instructor:** ${instructor}` : '',
        description ? `- **Description:** ${description}` : '',
        modules.length ? `- **Modules:** ${modules.join('; ')}` : '',
        weights.length ? `- **Exam Weights:** ${weights.join('; ')}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
  }
  return `# Seattle Technical Course Catalog (seattle-technical.com)\n\n${sections.join('\n\n')}`;
}

function extractTsCurriculums(source) {
  const entryRe = /\n\s*"([^"]+)":\s*\{/g;
  const indices = [];
  let m;
  while ((m = entryRe.exec(source)) !== null) {
    indices.push({ idx: m.index, key: m[1] });
  }
  const sections = [];
  for (let i = 0; i < indices.length; i += 1) {
    const start = indices[i].idx;
    const end = i + 1 < indices.length ? indices[i + 1].idx : source.length;
    const block = source.slice(start, end);
    const description = readStringField(block, 'description');
    const learningPoints = readStringArrayField(block, 'learningPoints').slice(0, 6);
    const requirements = readStringArrayField(block, 'requirements').slice(0, 4);
    const sectionTitles = [];
    const secRe = /\{\s*title:\s*"([^"]+)"\s*,\s*lectures:/g;
    let sm;
    while ((sm = secRe.exec(block)) !== null) {
      sectionTitles.push(sm[1]);
    }
    if (!description && sectionTitles.length === 0) continue;
    sections.push(
      [
        `## Curriculum Track \`${indices[i].key}\``,
        description ? `- **Summary:** ${description}` : '',
        requirements.length ? `- **Requirements:** ${requirements.join('; ')}` : '',
        learningPoints.length ? `- **Key Learning Outcomes:** ${learningPoints.join('; ')}` : '',
        sectionTitles.length ? `- **Modules/Sections:** ${sectionTitles.join('; ')}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
  }
  return `# Seattle Technical Detailed Curriculums (seattle-technical.com)\n\n${sections.join('\n\n')}`;
}

function extractTsAzureCerts(source) {
  const certRe = /\n\s*\{\s*\n\s*code:\s*"([^"]+)"/g;
  const indices = [];
  let m;
  while ((m = certRe.exec(source)) !== null) {
    indices.push({ idx: m.index, code: m[1] });
  }
  const blocks = [];
  for (let i = 0; i < indices.length; i += 1) {
    const start = indices[i].idx;
    const end = i + 1 < indices.length ? indices[i + 1].idx : source.length;
    const block = source.slice(start, end);
    const title = readStringField(block, 'title');
    const level = readStringField(block, 'level');
    const date = readStringField(block, 'date');
    const status = readStringField(block, 'status');
    const note = readStringField(block, 'note');
    const studyHref = readStringField(block, 'studyHref');
    const prerequisites = readStringArrayField(block, 'prerequisites').slice(0, 5);
    const domains = [];
    const domRe = /weight:\s*"([^"]+)"\s*,\s*name:\s*"([^"]+)"/g;
    let dm;
    while ((dm = domRe.exec(block)) !== null) {
      domains.push(`${dm[2]} (${dm[1]})`);
    }
    const objTitles = [];
    const objRe = /id:\s*"(\d+\.\d+)"\s*,\s*title:\s*"([^"]+)"/g;
    let om;
    while ((om = objRe.exec(block)) !== null) {
      objTitles.push(`${om[1]} ${om[2]}`);
    }
    blocks.push(
      [
        `## ${indices[i].code}: ${title} (${level}, ${status})`,
        date ? `- **Updated:** ${date}${note ? ` · ${note}` : ''}` : '',
        studyHref ? `- **Microsoft Study Guide:** ${studyHref}` : '',
        domains.length ? `- **Exam Domains:** ${domains.join('; ')}` : '',
        objTitles.length ? `- **Key Objectives:** ${objTitles.slice(0, 10).join('; ')}` : '',
        prerequisites.length ? `- **Prerequisites:** ${prerequisites.join('; ')}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
  }
  return `# Seattle Technical Azure Certification Guides (seattle-technical.com)\n\n${blocks.join('\n\n')}`;
}

function makeDocRowsFromText({
  slugPrefix,
  title,
  text,
  category,
  audience,
  sourceDomain,
  sourceUrl,
  keywords,
  trackSlugs = [],
  maxChunks = 3,
  syncedAt,
}) {
  const chunks = chunkText(text, { maxChunkChars: 2000, overlapChars: 150, maxChunks });
  return chunks.map((content, idx) => {
    const suffix = chunks.length === 1 ? '' : `-p${idx + 1}`;
    const slug = `advisor-doc-${slugify(slugPrefix)}${suffix}`;
    const chunkTitle = chunks.length === 1 ? title : `${title} (Part ${idx + 1}/${chunks.length})`;
    return {
      app_slug: APP_SLUG,
      entity_type: 'advisor_doc',
      slug,
      name: chunkTitle,
      status: 'active',
      is_active: true,
      data: {
        workspace_slug: DEFAULT_WORKSPACE,
        authority_spoke: APP_SLUG,
        sor_app_slug: APP_SLUG,
        title: chunkTitle,
        category: String(category || 'General').trim(),
        audience: String(audience || 'staff_leadership').trim(),
        source_domain: String(sourceDomain || 'bootcamp').trim(),
        source_url: String(sourceUrl || '').trim(),
        keywords: Array.isArray(keywords) ? keywords : [],
        track_slugs: Array.isArray(trackSlugs) ? trackSlugs : [],
        content,
        chunk_index: idx + 1,
        chunk_count: chunks.length,
        synced_at: syncedAt,
      },
    };
  });
}

async function fetchWebSource(src, syncedAt) {
  const res = await fetch(src.url, {
    headers: {
      'User-Agent': 'CloudBaud-Advisor-KB-Sync/1.0 (+https://cloudbaud.com)',
      Accept: 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const html = await res.text();
  const cleanText = htmlToCleanText(html);
  if (cleanText.length < 120) {
    throw new Error(`Extracted text too short (${cleanText.length} chars)`);
  }
  return makeDocRowsFromText({
    slugPrefix: src.slug_prefix,
    title: src.title,
    text: cleanText,
    category: src.category,
    audience: src.audience || 'public_student',
    sourceDomain: src.source_domain || 'seattlecolleges.edu',
    sourceUrl: res.url || src.url,
    keywords: src.keywords || [],
    maxChunks: src.max_chunks || 3,
    syncedAt,
  });
}

function loadSeatecSource(src, syncedAt) {
  const filePath = path.join(seatecDir, src.path);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing file: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  let text = '';
  switch (src.type) {
    case 'ts_bootcamps':
      text = extractTsBootcamps(raw);
      break;
    case 'ts_courses':
      text = extractTsCourses(raw);
      break;
    case 'ts_curriculums':
      text = extractTsCurriculums(raw);
      break;
    case 'ts_azure_certs':
      text = extractTsAzureCerts(raw);
      break;
    case 'markdown':
    default:
      text = raw.trim();
      break;
  }
  if (text.length < 80) {
    throw new Error(`Extracted text too short (${text.length} chars)`);
  }
  return makeDocRowsFromText({
    slugPrefix: src.slug_prefix,
    title: src.title,
    text,
    category: src.category,
    audience: src.audience || 'public_student',
    sourceDomain: src.source_domain || 'seattle-technical.com',
    sourceUrl: src.source_url || 'https://seattle-technical.com/',
    keywords: src.keywords || [],
    maxChunks: src.max_chunks || 3,
    syncedAt,
  });
}

async function buildRows() {
  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const syncedAt = new Date().toISOString();
  const rows = [];
  const warnings = [];

  // 1. Canonical Q&As
  for (const qa of Array.isArray(raw.qa) ? raw.qa : []) {
    if (!qa?.slug || !qa?.question || !qa?.answer) continue;
    rows.push({
      app_slug: APP_SLUG,
      entity_type: 'advisor_qa',
      slug: String(qa.slug).trim().toLowerCase(),
      name: String(qa.question).trim(),
      status: 'active',
      is_active: true,
      data: {
        workspace_slug: DEFAULT_WORKSPACE,
        authority_spoke: APP_SLUG,
        sor_app_slug: APP_SLUG,
        question: String(qa.question).trim(),
        answer: String(qa.answer).trim(),
        keywords: Array.isArray(qa.keywords) ? qa.keywords : [],
        category: String(qa.category || 'General').trim(),
        audience: String(qa.audience || 'staff_leadership').trim(),
        source_domain: String(qa.source_domain || 'bootcamp').trim(),
        source_url: String(qa.source_url || '').trim(),
        track_slugs: Array.isArray(qa.track_slugs) ? qa.track_slugs.map((s) => String(s).toLowerCase()) : [],
        priority: typeof qa.priority === 'number' ? qa.priority : 0,
        synced_at: syncedAt,
      },
    });
  }

  // 2. Curated baseline bootcamp docs
  for (const doc of Array.isArray(raw.docs) ? raw.docs : []) {
    if (!doc?.slug || !doc?.content) continue;
    rows.push({
      app_slug: APP_SLUG,
      entity_type: 'advisor_doc',
      slug: String(doc.slug).trim().toLowerCase(),
      name: String(doc.title || doc.slug).trim(),
      status: 'active',
      is_active: true,
      data: {
        workspace_slug: DEFAULT_WORKSPACE,
        authority_spoke: APP_SLUG,
        sor_app_slug: APP_SLUG,
        title: String(doc.title || doc.slug).trim(),
        category: String(doc.category || 'Bootcamp').trim(),
        audience: String(doc.audience || 'staff_leadership').trim(),
        source_domain: String(doc.source_domain || 'bootcamp').trim(),
        source_url: String(doc.source_url || '').trim(),
        keywords: Array.isArray(doc.keywords) ? doc.keywords : [],
        track_slugs: Array.isArray(doc.track_slugs) ? doc.track_slugs.map((s) => String(s).toLowerCase()) : [],
        content: String(doc.content).trim(),
        chunk_index: 1,
        chunk_count: 1,
        synced_at: syncedAt,
      },
    });
  }

  // 3. Sibling seattle-technical-com repo sources
  if (!fs.existsSync(seatecDir)) {
    warnings.push(`seattle-technical-com repo not found at ${seatecDir}; skipping local seatec ingestion.`);
  } else {
    for (const src of Array.isArray(raw.seatec_sources) ? raw.seatec_sources : []) {
      try {
        const docRows = loadSeatecSource(src, syncedAt);
        rows.push(...docRows);
      } catch (err) {
        warnings.push(`seatec source ${src.path}: ${err?.message || err}`);
      }
    }
  }

  // 4. Official seattlecolleges.edu / ce.seattlecentral.edu allowlist
  if (skipWeb) {
    console.log('[seed_advisor_knowledge] --skip-web passed; skipping official web fetch.');
  } else {
    for (const src of Array.isArray(raw.web_sources) ? raw.web_sources : []) {
      try {
        const webRows = await fetchWebSource(src, syncedAt);
        rows.push(...webRows);
        console.log(`  [web OK] ${src.slug_prefix}: ${webRows.length} chunk(s) from ${src.url}`);
      } catch (err) {
        warnings.push(`web source ${src.url}: ${err?.message || err}`);
        console.warn(`  [web WARN] ${src.slug_prefix}: ${err?.message || err}`);
      }
    }
  }

  return { rows, warnings };
}

async function upsertEntity(row) {
  const checkUrl = `${SPOKE_URL}/rest/v1/entities?select=id&app_slug=eq.${encodeURIComponent(
    row.app_slug
  )}&entity_type=eq.${encodeURIComponent(row.entity_type)}&slug=eq.${encodeURIComponent(row.slug)}&limit=1`;
  const checkRes = await fetch(checkUrl, { headers: spokeHeaders() });
  if (!checkRes.ok) {
    const errText = await checkRes.text().catch(() => '');
    throw new Error(`Lookup failed for ${row.entity_type}:${row.slug} (HTTP ${checkRes.status}): ${errText.slice(0, 180)}`);
  }
  const existing = await checkRes.json();
  if (Array.isArray(existing) && existing.length > 0) {
    const id = existing[0].id;
    const patchRes = await fetch(`${SPOKE_URL}/rest/v1/entities?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: spokeHeaders({ Prefer: 'return=minimal' }),
      body: JSON.stringify({
        name: row.name,
        status: row.status,
        is_active: true,
        data: row.data,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!patchRes.ok) {
      const errText = await patchRes.text().catch(() => '');
      throw new Error(`Update failed for ${row.entity_type}:${row.slug} (HTTP ${patchRes.status}): ${errText.slice(0, 180)}`);
    }
    return 'updated';
  }

  const insertRes = await fetch(`${SPOKE_URL}/rest/v1/entities`, {
    method: 'POST',
    headers: spokeHeaders({ Prefer: 'return=minimal' }),
    body: JSON.stringify(row),
  });
  if (!insertRes.ok) {
    const errText = await insertRes.text().catch(() => '');
    throw new Error(`Insert failed for ${row.entity_type}:${row.slug} (HTTP ${insertRes.status}): ${errText.slice(0, 180)}`);
  }
  return 'inserted';
}

async function main() {
  const { rows, warnings } = await buildRows();
  const countsByType = {};
  const countsByDomain = {};
  const countsByAudience = {};
  for (const r of rows) {
    countsByType[r.entity_type] = (countsByType[r.entity_type] || 0) + 1;
    const dom = r.data.source_domain || 'unknown';
    countsByDomain[dom] = (countsByDomain[dom] || 0) + 1;
    const aud = r.data.audience || 'unknown';
    countsByAudience[aud] = (countsByAudience[aud] || 0) + 1;
  }

  console.log(`\n[seed_advisor_knowledge] Prepared ${rows.length} knowledge item(s) for app "${APP_SLUG}".`);
  console.log('  By type:    ', JSON.stringify(countsByType));
  console.log('  By domain:  ', JSON.stringify(countsByDomain));
  console.log('  By audience:', JSON.stringify(countsByAudience));
  if (warnings.length > 0) {
    console.warn(`  Warnings (${warnings.length}):`);
    for (const w of warnings) console.warn(`    - ${w}`);
  }
  for (const r of rows) {
    const size = r.entity_type === 'advisor_qa' ? r.data.answer.length : r.data.content.length;
    console.log(`  - ${r.entity_type}:${r.slug} [${r.data.source_domain} | ${r.data.audience}] (${size} chars)`);
  }

  if (dryRun) {
    console.log('\n[seed_advisor_knowledge] Dry-run complete. Re-run with --apply to upsert into Spoke saas.entities.');
    return;
  }

  if (!SPOKE_URL || !SPOKE_KEY) {
    console.error('[seed_advisor_knowledge] Missing SEATEC_SUPABASE_SPOKE_URL or SEATEC_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env.');
    process.exit(1);
  }

  let inserted = 0;
  let updated = 0;
  for (const row of rows) {
    const action = await upsertEntity(row);
    if (action === 'inserted') inserted += 1;
    else updated += 1;
  }

  const opHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(rows.map((r) => `${r.entity_type}:${r.slug}`)))
    .digest('hex')
    .slice(0, 16);

  await fetch(`${SPOKE_URL}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders({ Prefer: 'return=minimal' }),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_type: 'advisor_knowledge',
      entity_slug: 'advisor-knowledge-seed',
      event_type: 'ai.advisor.knowledge_seeded',
      actor: 'seed_advisor_knowledge.mjs',
      payload: {
        operation_key: `seed_advisor_knowledge:${APP_SLUG}:${opHash}`,
        inserted,
        updated,
        total: rows.length,
        counts_by_type: countsByType,
        counts_by_domain: countsByDomain,
        counts_by_audience: countsByAudience,
        warnings_count: warnings.length,
      },
    }),
  }).catch(() => {});

  console.log(`\n[seed_advisor_knowledge] Synced to Spoke saas.entities: ${inserted} inserted, ${updated} updated.`);
}

void main().catch((err) => {
  console.error('[seed_advisor_knowledge] Error:', err?.message || err);
  process.exit(1);
});
