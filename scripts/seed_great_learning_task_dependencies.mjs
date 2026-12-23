#!/usr/bin/env node
/**
 * Idempotent script to wire sequential task dependencies for Great Learning (`great-learning`)
 * matching the 5-stage Mentor Journey timeline:
 *   DEMO -> REVIEW -> ONBOARDING -> PREPAREDNESS -> 1st Cohort
 *
 * Preserves all 5 existing `work_item` entities (no deletes/renames) by:
 *   1. Patching each `work_item`'s `data` with `stage_order`, `stage_key`, `stage_label`,
 *      `timeline_phases`, `depends_on` (slugs), and `blocks` (slugs).
 *   2. Upserting `saas.relationships` rows with `relationship_type = 'depends_on'`
 *      (`from_entity_id` depends on `to_entity_id`).
 *
 * Usage:
 *   node scripts/seed_great_learning_task_dependencies.mjs --dry-run
 *   node scripts/seed_great_learning_task_dependencies.mjs --apply
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const applyMode = process.argv.includes('--apply');
const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud')
  .trim()
  .toLowerCase();
const SPOKE_URL = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
  .trim()
  .replace(/\/$/, '');
const SPOKE_KEY = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();
const WORKSPACE_SLUG = 'great-learning';

if (!SPOKE_URL || !SPOKE_KEY) {
  throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
}

function headers(extra = {}) {
  return {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
    'Accept-Profile': 'saas',
    'Content-Profile': 'saas',
    'Content-Type': 'application/json',
    ...extra,
  };
}

/**
 * Dependency graph aligned to the 5-stage GL Mentor Journey:
 *   1. DEMO (3 parallel prep tasks for the 35-45 min demo session)
 *   2. REVIEW + 3. ONBOARDING (review by team -> contract signing & onboarding formalities)
 *   4. PREPAREDNESS + 5. 1st Cohort (sequential training plan -> 1st cohort alignment)
 */
const TASK_PLAN = [
  {
    slug: 'gl-demo-step-1-2-intro-and-deck',
    stage_order: 1,
    stage_key: 'demo',
    stage_label: 'DEMO',
    timeline_phases: ['DEMO'],
    depends_on: [],
    blocks: ['gl-mentor-review-and-contract'],
  },
  {
    slug: 'gl-demo-step-3-code-walkthrough',
    stage_order: 1,
    stage_key: 'demo',
    stage_label: 'DEMO',
    timeline_phases: ['DEMO'],
    depends_on: [],
    blocks: ['gl-mentor-review-and-contract'],
  },
  {
    slug: 'gl-demo-step-4-qa-prep',
    stage_order: 1,
    stage_key: 'demo',
    stage_label: 'DEMO',
    timeline_phases: ['DEMO'],
    depends_on: [],
    blocks: ['gl-mentor-review-and-contract'],
  },
  {
    slug: 'gl-mentor-review-and-contract',
    stage_order: 2,
    stage_key: 'review_onboarding',
    stage_label: 'REVIEW → ONBOARDING',
    timeline_phases: ['REVIEW', 'ONBOARDING'],
    depends_on: [
      'gl-demo-step-1-2-intro-and-deck',
      'gl-demo-step-3-code-walkthrough',
      'gl-demo-step-4-qa-prep',
    ],
    blocks: ['gl-mentor-preparedness-first-cohort'],
  },
  {
    slug: 'gl-mentor-preparedness-first-cohort',
    stage_order: 3,
    stage_key: 'preparedness_cohort',
    stage_label: 'PREPAREDNESS → 1st Cohort',
    timeline_phases: ['PREPAREDNESS', '1st Cohort'],
    depends_on: ['gl-mentor-review-and-contract'],
    blocks: [],
  },
];

async function fetchGlWorkItems() {
  const res = await fetch(
    `${SPOKE_URL}/rest/v1/entities?select=id,slug,name,status,data&app_slug=eq.${encodeURIComponent(
      APP_SLUG
    )}&entity_type=eq.work_item`,
    { headers: headers() }
  );
  if (!res.ok) {
    throw new Error(`Fetch work_items failed (${res.status}): ${await res.text()}`);
  }
  const rows = await res.json();
  return rows.filter((r) => r?.data?.workspace_slug === WORKSPACE_SLUG);
}

async function patchEntityData(row, patch) {
  const nextData = { ...(row.data || {}), ...patch };
  if (!applyMode) {
    console.log(`[dry-run] PATCH entities/${row.slug}:`, JSON.stringify(patch));
    return;
  }
  const res = await fetch(
    `${SPOKE_URL}/rest/v1/entities?id=eq.${encodeURIComponent(row.id)}`,
    {
      method: 'PATCH',
      headers: headers({ Prefer: 'return=minimal' }),
      body: JSON.stringify({ data: nextData }),
    }
  );
  if (!res.ok) {
    throw new Error(`PATCH ${row.slug} failed (${res.status}): ${await res.text()}`);
  }
  console.log(`[applied] PATCH entities/${row.slug}`);
}

async function upsertDependsOnRelationship(fromRow, toRow) {
  const metadata = {
    kind: 'depends_on',
    workspace_slug: WORKSPACE_SLUG,
    from_slug: fromRow.slug,
    to_slug: toRow.slug,
    source: 'great-learning-mentor-journey-timeline',
  };
  if (!applyMode) {
    console.log(`[dry-run] UPSERT relationship depends_on: ${fromRow.slug} -> ${toRow.slug}`);
    return;
  }
  const res = await fetch(
    `${SPOKE_URL}/rest/v1/relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type`,
    {
      method: 'POST',
      headers: headers({ Prefer: 'resolution=merge-duplicates,return=representation' }),
      body: JSON.stringify([
        {
          app_slug: APP_SLUG,
          from_entity_id: fromRow.id,
          to_entity_id: toRow.id,
          relationship_type: 'depends_on',
          metadata,
          is_active: true,
        },
      ]),
    }
  );
  if (!res.ok) {
    throw new Error(
      `UPSERT relationship ${fromRow.slug} -> ${toRow.slug} failed (${res.status}): ${await res.text()}`
    );
  }
  console.log(`[applied] UPSERT relationship depends_on: ${fromRow.slug} -> ${toRow.slug}`);
}

async function main() {
  console.log(`Mode: ${applyMode ? 'APPLY' : 'DRY-RUN'} | App: ${APP_SLUG} | Workspace: ${WORKSPACE_SLUG}`);
  const items = await fetchGlWorkItems();
  const bySlug = new Map(items.map((r) => [r.slug, r]));

  for (const spec of TASK_PLAN) {
    const row = bySlug.get(spec.slug);
    if (!row) {
      throw new Error(`Missing expected work_item slug: ${spec.slug}`);
    }
    await patchEntityData(row, {
      stage_order: spec.stage_order,
      stage_key: spec.stage_key,
      stage_label: spec.stage_label,
      timeline_phases: spec.timeline_phases,
      depends_on: spec.depends_on,
      blocks: spec.blocks,
    });
  }

  for (const spec of TASK_PLAN) {
    const fromRow = bySlug.get(spec.slug);
    for (const depSlug of spec.depends_on) {
      const toRow = bySlug.get(depSlug);
      if (!toRow) {
        throw new Error(`Missing dependency target slug: ${depSlug}`);
      }
      await upsertDependsOnRelationship(fromRow, toRow);
    }
  }

  console.log('Done.');
}

main().catch((err) => {
  console.error('[ERROR]', err?.message || err);
  process.exit(1);
});
