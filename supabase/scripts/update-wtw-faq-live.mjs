#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(envPath) {
  const raw = fs.readFileSync(envPath, 'utf8');
  const map = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map[key] = val;
  }
  return map;
}

const UPDATED_FAQ = [
  {
    q: 'Work authorization & location?',
    a: 'US Citizen based in Bellevue, WA (Pacific Time). Open to remote, hybrid, and travel as needed.',
  },
  {
    q: 'Balance between architecture, code review, and low-code enablement?',
    a: 'Hands-on technical architect fluent in Python, C#/.NET, React/TypeScript, and Terraform/Bicep at code-review and rapid-prototyping depth, paired with 15+ years leading M365/Power Platform governance and multi-vendor teams.',
  },
  {
    q: 'Availability for an initial recruiter screen?',
    a: 'Live availability is synced with Pacific Time calendar slots — pick a preferred window in Schedule Interview or send a message in Notes.',
    kind: 'live_availability',
  },
];

async function main() {
  const repoRoot = path.resolve(import.meta.dirname, '..', '..');
  const envPath = path.join(repoRoot, '.env');
  if (!fs.existsSync(envPath)) {
    throw new Error(`Missing .env at ${envPath}`);
  }
  const env = loadEnvFile(envPath);
  const spokeUrl = env.CLOUDBAUD_SUPABASE_SPOKE_URL;
  const serviceKey = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY;
  if (!spokeUrl || !serviceKey) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }

  const readRes = await fetch(
    `${spokeUrl}/rest/v1/entities?app_slug=eq.cloudbaud&entity_type=eq.job_application&slug=eq.wtw-ai-architect&select=id,slug,name,data`,
    {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Accept-Profile': 'saas',
      },
    }
  );
  if (!readRes.ok) {
    throw new Error(`Failed reading wtw-ai-architect entity: ${readRes.status} ${await readRes.text()}`);
  }
  const rows = await readRes.json();
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('wtw-ai-architect job_application entity not found in saas.entities');
  }

  const row = rows[0];
  const existingData = row.data && typeof row.data === 'object' ? row.data : {};
  const mergedData = {
    ...existingData,
    faq: UPDATED_FAQ,
  };
  const nowIso = new Date().toISOString();

  const patchRes = await fetch(
    `${spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(row.id)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Accept-Profile': 'saas',
        'Content-Profile': 'saas',
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        data: mergedData,
        updated_at: nowIso,
      }),
    }
  );
  if (!patchRes.ok) {
    throw new Error(`Failed patching faq: ${patchRes.status} ${await patchRes.text()}`);
  }
  const updatedRows = await patchRes.json();
  const savedFaq = updatedRows[0]?.data?.faq || [];

  const eventRes = await fetch(`${spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Accept-Profile': 'saas',
      'Content-Profile': 'saas',
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      app_slug: 'cloudbaud',
      entity_id: row.id,
      entity_type: 'job_application',
      entity_slug: 'wtw-ai-architect',
      event_type: 'job_application.faq_updated',
      actor: 'update-wtw-faq-live.mjs',
      payload: {
        operation_key: 'update-wtw-faq:cloudbaud:wtw-ai-architect:v1',
        faq_count: savedFaq.length,
        updated_at: nowIso,
      },
    }),
  });
  if (!eventRes.ok) {
    throw new Error(`Failed appending audit event: ${eventRes.status} ${await eventRes.text()}`);
  }

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        entitySlug: row.slug,
        entityId: row.id,
        faqCount: savedFaq.length,
        eventLogged: true,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
