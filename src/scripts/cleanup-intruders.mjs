/* global process */
// Report (and optionally disable) recent Hub auth users whose email is not covered by the allowlist.
// Allowlist source: Spoke saas.entities (entity_type = 'allowed_access'; data.email_pattern / data.email / slug).
// Default is a dry report. `--apply` soft-disables (bans) offending users instead of deleting them, and writes an
// append-only saas.events row per action. Never prints secret values.
// Env: CLOUDBAUD_SUPABASE_SPOKE_URL + CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY (allowlist + events),
//      VITE_CLOUDBAUD_SUPABASE_HUB_URL + CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY (Hub auth admin API only).
import { createClient } from '@supabase/supabase-js';
import { loadRootEnv } from './loadRootEnv.js';
import { requireSpokeConfig, listSpokeEntities, appendSpokeEvent } from './spokeEntitiesRest.js';

loadRootEnv({ quiet: true });

const APPLY = process.argv.includes('--apply');
const cfg = requireSpokeConfig();
const hubUrl = String(process.env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || '').trim();
const hubSecret = String(process.env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || process.env.CLOUDBAUD_SUPABASE_HUB_SECRET_KEY || '').trim();

if (!hubUrl || !hubSecret) {
  console.error('Missing VITE_CLOUDBAUD_SUPABASE_HUB_URL and/or CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY (values are never printed).');
  process.exit(1);
}

const hub = createClient(hubUrl, hubSecret, { auth: { persistSession: false } });

console.log('Reading allowlist from saas.entities (entity_type = allowed_access)...');
const rows = await listSpokeEntities(cfg, 'allowed_access');
const patterns = rows
  .map((r) => String(r.data?.email_pattern || r.data?.email || r.slug || '').trim().toLowerCase())
  .filter(Boolean);

console.log(`Active patterns: ${patterns.length.toLocaleString()}`);
patterns.forEach((p) => console.log(` - ${p}`));

function matchesPattern(email, pattern) {
  const e = email.toLowerCase().trim();
  const p = pattern.toLowerCase().trim();
  if (!p) return false;
  if (p.includes('*')) {
    const regex = '^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$';
    return new RegExp(regex).test(e);
  }
  if (p.startsWith('@')) return e.endsWith(p);
  return e === p;
}

const isAllowed = (email) => patterns.some((p) => matchesPattern(email, p));

const { data: usersData, error: usersError } = await hub.auth.admin.listUsers();
if (usersError) {
  console.error('listUsers error:', usersError.message);
  process.exit(1);
}
const users = usersData?.users || [];

const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
const recent = users.filter((u) => new Date(u.created_at) > sevenDaysAgo);
console.log(`Total users: ${users.length.toLocaleString()}, recent 7d: ${recent.length.toLocaleString()}`);

const intruders = recent.filter((u) => u.email && !isAllowed(u.email));
console.log(`Found ${intruders.length.toLocaleString()} users outside the allowlist:`);
intruders.forEach((u) => console.log(` - ${u.email} | ${u.created_at} | ${u.id}`));

if (intruders.length === 0) {
  console.log('Nothing to do.');
  process.exit(0);
}

if (!APPLY) {
  console.log('Dry run only. Re-run with --apply to soft-disable (ban) these users. No users are ever deleted.');
  process.exit(0);
}

for (const u of intruders) {
  const { error } = await hub.auth.admin.updateUserById(u.id, { ban_duration: '876000h' });
  if (error) {
    console.error(`  FAILED to disable ${u.email}: ${error.message}`);
    continue;
  }
  console.log(`  Disabled ${u.email}`);
  await appendSpokeEvent(cfg, {
    entityType: 'allowed_access',
    entitySlug: String(u.email).toLowerCase(),
    eventType: 'allowed_access.intruder_disabled',
    actor: 'script:cleanup-intruders',
    payload: { user_id: u.id, email: String(u.email).toLowerCase(), created_at: u.created_at, action: 'ban' },
  });
}

console.log('Cleanup complete. Consider disabling open signups in Supabase Auth configuration.');
