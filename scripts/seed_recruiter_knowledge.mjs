#!/usr/bin/env node
/**
 * Additive Spoke seeder for CloudBaud Recruiter Assistant knowledge base.
 * Syncs `docs/recruiter-knowledge.json` (and optional `--from-resume <file.txt|file.md>`)
 * into CloudBaud Spoke `saas.entities` (`entity_type = 'recruiter_qa'` & `'recruiter_doc'`)
 * and records an append-only audit event in `saas.events`.
 *
 * Usage:
 *   node scripts/seed_recruiter_knowledge.mjs --dry-run
 *   node scripts/seed_recruiter_knowledge.mjs --apply
 *   node scripts/seed_recruiter_knowledge.mjs --apply --from-resume ./docs/resume.md --role wtw-ai-architect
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

dotenv.config({ path: path.join(ROOT, '.env') });

const args = process.argv.slice(2);
const applyMode = args.includes('--apply');
const dryRun = !applyMode;

function getFlagValue(flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? String(args[idx + 1]).trim() : '';
}

const knowledgePath = path.resolve(ROOT, getFlagValue('--file') || 'docs/recruiter-knowledge.json');
const resumePath = getFlagValue('--from-resume') ? path.resolve(ROOT, getFlagValue('--from-resume')) : '';
const resumeRoleSlug = getFlagValue('--role').toLowerCase();

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
const SPOKE_URL = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
const SPOKE_KEY = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

function spokeHeaders(extra = {}) {
  return {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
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

function buildRows() {
  const raw = JSON.parse(fs.readFileSync(knowledgePath, 'utf8'));
  const rows = [];

  for (const qa of Array.isArray(raw.qa) ? raw.qa : []) {
    if (!qa?.slug || !qa?.question || !qa?.answer) continue;
    rows.push({
      app_slug: APP_SLUG,
      entity_type: 'recruiter_qa',
      slug: String(qa.slug).trim().toLowerCase(),
      name: String(qa.question).trim(),
      status: 'active',
      is_active: true,
      data: {
        question: String(qa.question).trim(),
        answer: String(qa.answer).trim(),
        keywords: Array.isArray(qa.keywords) ? qa.keywords : [],
        category: String(qa.category || 'General').trim(),
        role_slugs: Array.isArray(qa.role_slugs) ? qa.role_slugs.map((s) => String(s).toLowerCase()) : [],
        priority: typeof qa.priority === 'number' ? qa.priority : 0,
      },
    });
  }

  for (const doc of Array.isArray(raw.docs) ? raw.docs : []) {
    if (!doc?.slug || !doc?.content) continue;
    rows.push({
      app_slug: APP_SLUG,
      entity_type: 'recruiter_doc',
      slug: String(doc.slug).trim().toLowerCase(),
      name: String(doc.title || doc.slug).trim(),
      status: 'active',
      is_active: true,
      data: {
        title: String(doc.title || doc.slug).trim(),
        category: String(doc.category || 'Resume').trim(),
        content: String(doc.content).trim(),
        keywords: Array.isArray(doc.keywords) ? doc.keywords : [],
        role_slugs: Array.isArray(doc.role_slugs) ? doc.role_slugs.map((s) => String(s).toLowerCase()) : [],
      },
    });
  }

  for (const rp of Array.isArray(raw.rate_policies) ? raw.rate_policies : []) {
    if (!rp?.slug) continue;
    rows.push({
      app_slug: APP_SLUG,
      entity_type: 'recruiter_rate_policy',
      slug: String(rp.slug).trim().toLowerCase(),
      name: String(rp.name || rp.slug).trim(),
      status: 'active',
      is_active: true,
      data: {
        currency: String(rp.currency || 'USD').toUpperCase(),
        target_rate: Number(rp.target_rate || 140),
        target_range_high: Number(rp.target_range_high || 155),
        preferred_min: Number(rp.preferred_min || 125),
        hard_floor: Number(rp.hard_floor || 115),
        w2_discount_pct: Number(rp.w2_discount_pct ?? 12),
        tradeoffs: Array.isArray(rp.tradeoffs) ? rp.tradeoffs : [],
        role_slugs: Array.isArray(rp.role_slugs) ? rp.role_slugs.map((s) => String(s).toLowerCase()) : [],
        category: 'Rate Policy (Server-Only)',
      },
    });
  }

  if (resumePath) {
    const text = fs.readFileSync(resumePath, 'utf8').trim();
    const baseName = path.basename(resumePath);
    const slug = `recruiter-doc-resume-${slugify(resumeRoleSlug || baseName)}`;
    rows.push({
      app_slug: APP_SLUG,
      entity_type: 'recruiter_doc',
      slug,
      name: `Resume (${baseName})`,
      status: 'active',
      is_active: true,
      data: {
        title: `Resume — ${baseName}`,
        category: 'Resume',
        content: text,
        keywords: ['resume', 'experience', 'skills', 'education', 'career'],
        role_slugs: resumeRoleSlug ? [resumeRoleSlug] : [],
        source_filename: baseName,
      },
    });
  }

  return rows;
}

async function upsertEntity(row) {
  const checkUrl = `${SPOKE_URL}/rest/v1/entities?select=id&app_slug=eq.${encodeURIComponent(
    row.app_slug
  )}&entity_type=eq.${encodeURIComponent(row.entity_type)}&slug=eq.${encodeURIComponent(row.slug)}&limit=1`;
  const checkRes = await fetch(checkUrl, { headers: spokeHeaders() });
  if (!checkRes.ok) {
    throw new Error(`Lookup failed for ${row.entity_type}:${row.slug} (HTTP ${checkRes.status})`);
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
      throw new Error(`Update failed for ${row.entity_type}:${row.slug} (HTTP ${patchRes.status})`);
    }
    return 'updated';
  }

  const insertRes = await fetch(`${SPOKE_URL}/rest/v1/entities`, {
    method: 'POST',
    headers: spokeHeaders({ Prefer: 'return=minimal' }),
    body: JSON.stringify(row),
  });
  if (!insertRes.ok) {
    throw new Error(`Insert failed for ${row.entity_type}:${row.slug} (HTTP ${insertRes.status})`);
  }
  return 'inserted';
}

async function main() {
  const rows = buildRows();
  console.log(`[seed_recruiter_knowledge] Loaded ${rows.length} knowledge item(s) for app "${APP_SLUG}".`);
  for (const r of rows) {
    console.log(`  - ${r.entity_type}:${r.slug} (${r.data.category})`);
  }

  if (dryRun) {
    console.log('[seed_recruiter_knowledge] Dry-run complete. Re-run with --apply to upsert into Spoke saas.entities.');
    return;
  }

  if (!SPOKE_URL || !SPOKE_KEY) {
    console.error('[seed_recruiter_knowledge] Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env.');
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
      entity_type: 'recruiter_knowledge',
      entity_slug: 'recruiter-knowledge-seed',
      event_type: 'ai.recruiter.knowledge_seeded',
      actor: 'seed_recruiter_knowledge.mjs',
      payload: {
        operation_key: `seed_recruiter_knowledge:${APP_SLUG}:${opHash}`,
        inserted,
        updated,
        total: rows.length,
      },
    }),
  }).catch(() => {});

  console.log(`[seed_recruiter_knowledge] Synced to Spoke saas.entities: ${inserted} inserted, ${updated} updated.`);
}

void main().catch((err) => {
  console.error('[seed_recruiter_knowledge] Error:', err?.message || err);
  process.exit(1);
});
