#!/usr/bin/env node
/**
 * Idempotent CRM seeder for Great Learning (`great-learning`).
 * Upserts:
 *   - organization: `org-great-learning` (Great Learning, mygreatlearning.com)
 *   - contact: `contact-prabhjyot-m-mygreatlearning-com` (Prabhjyot Singh Malhotra)
 *
 * Usage:
 *   node scripts/seed_great_learning_contacts.mjs
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud')
  .trim()
  .toLowerCase();
const SPOKE_URL = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
  .trim()
  .replace(/\/$/, '');
const SPOKE_KEY = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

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

async function upsertEntity({ entity_type, slug, name, status = 'ACTIVE', data }) {
  const findRes = await fetch(
    `${SPOKE_URL}/rest/v1/entities?select=id,slug,name,data&app_slug=eq.${encodeURIComponent(
      APP_SLUG
    )}&entity_type=eq.${encodeURIComponent(entity_type)}&slug=eq.${encodeURIComponent(slug)}&limit=1`,
    { headers: headers() }
  );
  if (!findRes.ok) {
    throw new Error(`Lookup ${entity_type}/${slug} failed (${findRes.status}): ${await findRes.text()}`);
  }
  const existing = await findRes.json();
  if (Array.isArray(existing) && existing.length > 0) {
    const row = existing[0];
    const patchRes = await fetch(
      `${SPOKE_URL}/rest/v1/entities?id=eq.${encodeURIComponent(row.id)}`,
      {
        method: 'PATCH',
        headers: headers({ Prefer: 'return=representation' }),
        body: JSON.stringify({
          name,
          status,
          is_active: true,
          data: { ...(row.data || {}), ...data },
        }),
      }
    );
    if (!patchRes.ok) {
      throw new Error(`Patch ${entity_type}/${slug} failed (${patchRes.status}): ${await patchRes.text()}`);
    }
    const patched = await patchRes.json();
    return { action: 'updated', row: Array.isArray(patched) ? patched[0] : patched };
  }

  const insRes = await fetch(`${SPOKE_URL}/rest/v1/entities`, {
    method: 'POST',
    headers: headers({ Prefer: 'return=representation' }),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_type,
      slug,
      name,
      status,
      is_active: true,
      data,
    }),
  });
  if (!insRes.ok) {
    throw new Error(`Insert ${entity_type}/${slug} failed (${insRes.status}): ${await insRes.text()}`);
  }
  const inserted = await insRes.json();
  return { action: 'inserted', row: Array.isArray(inserted) ? inserted[0] : inserted };
}

async function main() {
  const orgRes = await upsertEntity({
    entity_type: 'organization',
    slug: 'org-great-learning',
    name: 'Great Learning',
    data: {
      legal_name: 'Great Learning',
      domain: 'mygreatlearning.com',
      kind: 'partner_institution',
      workspace_slug: 'great-learning',
      program_name: 'JHU-AI Engineering & Agentic AI Mentorship',
    },
  });
  console.log(`[organization] ${orgRes.action}: ${orgRes.row.slug} (id=${orgRes.row.id})`);

  const contactRes = await upsertEntity({
    entity_type: 'contact',
    slug: 'contact-prabhjyot-m-mygreatlearning-com',
    name: 'Prabhjyot Singh Malhotra',
    data: {
      full_name: 'Prabhjyot Singh Malhotra',
      first_name: 'Prabhjyot',
      last_name: 'Malhotra',
      email: 'prabhjyot.m@mygreatlearning.com',
      company: 'Great Learning',
      organization_slug: 'org-great-learning',
      role: 'Mentor Recruitment & Academic Partnerships',
      workspace_slug: 'great-learning',
      source: 'Hostinger IMAP (Great Learning Mentorship)',
      email_count: 17,
      latest_subject: 'Appointment booked: Demo Session with Prabhjyot (Jishnu Nath)',
      last_seen_at: '2026-12-14T06:29:49.000Z',
    },
  });
  console.log(`[contact] ${contactRes.action}: ${contactRes.row.slug} (id=${contactRes.row.id})`);
}

main().catch((err) => {
  console.error('[ERROR]', err?.message || err);
  process.exit(1);
});
