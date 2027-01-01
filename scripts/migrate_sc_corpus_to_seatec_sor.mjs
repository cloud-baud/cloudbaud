#!/usr/bin/env node
/**
 * One-time idempotent migration: moves the Seattle Colleges Continuing Education
 * (`sc-cont-education` / `sc-bootcamp`) Advisor RAG corpus (`advisor_qa`, `advisor_doc`)
 * from CloudBaud Spoke into SeaTec Spoke (`app_slug = 'seattle-technical'`) as the
 * single authoritative System of Record (SOR), with zero cross-app cloning.
 *
 * Soft-archives migrated rows in CloudBaud Spoke (never DELETE FROM) and appends
 * idempotent audit events in both Spokes' `saas.events`.
 * Leaves non-SC workspaces (e.g. `great-learning`) completely untouched.
 *
 * Usage:
 *   node scripts/migrate_sc_corpus_to_seatec_sor.mjs --dry-run
 *   node scripts/migrate_sc_corpus_to_seatec_sor.mjs --apply
 */

import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { isContractRestrictedRow } from '../netlify/functions/_advisorKnowledge.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(ROOT, '.env'), quiet: true });
dotenv.config({ path: path.resolve(ROOT, '../seattle-technical-com/.env'), quiet: true, override: false });

const APPLY = process.argv.includes('--apply');
const SC_WORKSPACES = new Set(['sc-cont-education', 'sc-bootcamp']);
const CBDC_APP = 'cloudbaud';
const SEATEC_APP = 'seattle-technical';

const CBDC_URL = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
const CBDC_KEY = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();
const SEATEC_URL = String(process.env.SEATEC_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
const SEATEC_KEY = String(process.env.SEATEC_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

if (!CBDC_URL || !CBDC_KEY) {
  throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
}
if (!SEATEC_URL || !SEATEC_KEY) {
  throw new Error('Missing SEATEC_SUPABASE_SPOKE_URL or SEATEC_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
}

function headers(key, extra = {}) {
  return {
    apikey: key,
    ...(String(key).startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${key}` }),
    'Accept-Profile': 'saas',
    'Content-Profile': 'saas',
    'Content-Type': 'application/json',
    ...extra,
  };
}

function sha256Prefix32(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 32);
}

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text().catch(() => '');
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${url}: ${text.slice(0, 220)}`);
  }
  return text ? JSON.parse(text) : null;
}

async function main() {
  const sourceRows = await fetchJson(
    `${CBDC_URL}/rest/v1/entities?select=id,entity_type,slug,name,status,is_active,data,embedding&app_slug=eq.${CBDC_APP}&entity_type=in.(advisor_qa,advisor_doc)&is_active=eq.true&limit=500`,
    { headers: headers(CBDC_KEY) }
  );

  const scRows = [];
  let skippedContract = 0;
  let skippedOtherWs = 0;

  for (const row of Array.isArray(sourceRows) ? sourceRows : []) {
    const ws = String(row?.data?.workspace_slug || row?.data?.workspace || '').trim().toLowerCase();
    if (!SC_WORKSPACES.has(ws)) {
      skippedOtherWs += 1;
      continue;
    }
    if (isContractRestrictedRow(row)) {
      skippedContract += 1;
      continue;
    }
    scRows.push(row);
  }

  const qaCount = scRows.filter((r) => r.entity_type === 'advisor_qa').length;
  const docCount = scRows.filter((r) => r.entity_type === 'advisor_doc').length;
  console.log(`[migrate_sc_corpus] Found ${scRows.length} active SC CE corpus rows (${qaCount} advisor_qa, ${docCount} advisor_doc).`);
  console.log(`[migrate_sc_corpus] Skipped: ${skippedOtherWs} non-SC rows (e.g. great-learning), ${skippedContract} contract-restricted rows.`);

  if (!APPLY) {
    console.log('[migrate_sc_corpus] Dry run complete. Re-run with --apply to migrate to SeaTec Spoke (SOR).');
    return;
  }

  const nowIso = new Date().toISOString();
  const payloadRows = scRows.map((row) => ({
    app_slug: SEATEC_APP,
    entity_type: row.entity_type,
    slug: row.slug,
    name: row.name,
    status: 'active',
    is_active: true,
    ...(row.embedding !== null && row.embedding !== undefined ? { embedding: row.embedding } : {}),
    data: {
      ...(row.data || {}),
      workspace_slug: String(row.data?.workspace_slug || 'sc-cont-education').trim().toLowerCase(),
      authority_spoke: SEATEC_APP,
      sor_app_slug: SEATEC_APP,
      migrated_from_spoke: CBDC_APP,
      migrated_at: nowIso,
    },
  }));

  // Upsert in batches of 25 into SeaTec Spoke saas.entities
  let upserted = 0;
  for (let i = 0; i < payloadRows.length; i += 25) {
    const batch = payloadRows.slice(i, i + 25);
    const saved = await fetchJson(
      `${SEATEC_URL}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`,
      {
        method: 'POST',
        headers: headers(SEATEC_KEY, { Prefer: 'resolution=merge-duplicates,return=representation' }),
        body: JSON.stringify(batch),
      }
    );
    upserted += Array.isArray(saved) ? saved.length : batch.length;
  }
  console.log(`[migrate_sc_corpus] Upserted ${upserted} row(s) into SeaTec Spoke (${SEATEC_APP}).`);

  const opKey = sha256Prefix32(`synolic|migrate|sc-ce-corpus|${CBDC_APP}->${SEATEC_APP}|${scRows.length}`);
  await fetch(`${SEATEC_URL}/rest/v1/events`, {
    method: 'POST',
    headers: headers(SEATEC_KEY, { Prefer: 'return=minimal' }),
    body: JSON.stringify({
      app_slug: SEATEC_APP,
      entity_type: 'advisor_knowledge',
      entity_slug: 'sc-cont-education-corpus',
      event_type: 'ai.advisor.corpus_migrated_to_sor',
      actor: 'scripts/migrate_sc_corpus_to_seatec_sor.mjs',
      payload: {
        operation_key: opKey,
        from_spoke: CBDC_APP,
        to_spoke: SEATEC_APP,
        workspace_slug: 'sc-cont-education',
        qa_count: qaCount,
        doc_count: docCount,
        total: scRows.length,
        timestamp: nowIso,
      },
    }),
  });

  // Soft-archive migrated rows in CloudBaud Spoke (preserve_existing_content: never DELETE)
  let archived = 0;
  for (const row of scRows) {
    await fetchJson(`${CBDC_URL}/rest/v1/entities?id=eq.${encodeURIComponent(row.id)}`, {
      method: 'PATCH',
      headers: headers(CBDC_KEY, { Prefer: 'return=minimal' }),
      body: JSON.stringify({
        is_active: false,
        status: 'MIGRATED_TO_SEATEC_SOR',
        data: {
          ...(row.data || {}),
          authority_spoke: SEATEC_APP,
          sor_app_slug: SEATEC_APP,
          migrated_to_spoke: SEATEC_APP,
          migrated_at: nowIso,
        },
      }),
    });
    archived += 1;
  }
  console.log(`[migrate_sc_corpus] Soft-archived ${archived} row(s) in CloudBaud Spoke (status=MIGRATED_TO_SEATEC_SOR).`);

  // Record audit event in CloudBaud Spoke
  await fetch(`${CBDC_URL}/rest/v1/events`, {
    method: 'POST',
    headers: headers(CBDC_KEY, { Prefer: 'return=minimal' }),
    body: JSON.stringify({
      app_slug: CBDC_APP,
      entity_type: 'advisor_knowledge',
      entity_slug: 'sc-cont-education-corpus',
      event_type: 'ai.advisor.corpus_migrated_to_seatec_sor',
      actor: 'scripts/migrate_sc_corpus_to_seatec_sor.mjs',
      payload: {
        operation_key: opKey,
        from_spoke: CBDC_APP,
        to_spoke: SEATEC_APP,
        workspace_slug: 'sc-cont-education',
        qa_count: qaCount,
        doc_count: docCount,
        total: archived,
        timestamp: nowIso,
      },
    }),
  });

  // Annotate sc-cont-education workspace entity in CloudBaud Spoke additively
  const wsRows = await fetchJson(
    `${CBDC_URL}/rest/v1/entities?select=id,data&app_slug=eq.${CBDC_APP}&entity_type=eq.workspace&slug=eq.sc-cont-education&limit=1`,
    { headers: headers(CBDC_KEY) }
  );
  if (Array.isArray(wsRows) && wsRows[0]?.id) {
    await fetchJson(`${CBDC_URL}/rest/v1/entities?id=eq.${encodeURIComponent(wsRows[0].id)}`, {
      method: 'PATCH',
      headers: headers(CBDC_KEY, { Prefer: 'return=minimal' }),
      body: JSON.stringify({
        data: {
          ...(wsRows[0].data || {}),
          corpus_authority_spoke: SEATEC_APP,
          corpus_sor_app_slug: SEATEC_APP,
        },
      }),
    });
    console.log('[migrate_sc_corpus] Updated sc-cont-education workspace metadata with corpus_authority_spoke=seattle-technical.');
  }

  console.log('[migrate_sc_corpus] Migration complete.');
}

void main().catch((err) => {
  console.error('[migrate_sc_corpus] Error:', err?.message || err);
  process.exit(1);
});
