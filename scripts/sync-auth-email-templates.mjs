#!/usr/bin/env node
/**
 * Sync CloudBaud Supabase Hub Auth email templates from active Spoke theme_config.
 *
 * Usage:
 *   node scripts/sync-auth-email-templates.mjs --dry-run
 *   node scripts/sync-auth-email-templates.mjs --apply
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  loadActiveThemeConfig,
  renderAuthEmailTemplates,
  resolveEmailTheme,
  syncSupabaseAuthEmailTemplates,
} from '../netlify/functions/_emailTheme.js';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../.env');

function loadEnv(envPath) {
  const out = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    out[key] = val;
  }
  return out;
}

function loadAuditFn() {
  const candidate = path.resolve(
    __dirname,
    '../node_modules/synolic.core/05-factory/governance/synolic_governance/scripts/sync-auth-email-templates.cjs'
  );
  if (!fs.existsSync(candidate)) return null;
  try {
    const mod = require(candidate);
    return typeof mod?.auditAuthTemplateHtml === 'function' ? mod.auditAuthTemplateHtml : null;
  } catch {
    return null;
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply');

  const env = { ...loadEnv(ENV_PATH), ...process.env };
  const appSlug = String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
  const appDomain = String(env.APP_DOMAIN || env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase();
  const hubUrl = String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '').trim();
  const spokeUrl = String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim();
  const spokeKey = String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();
  const pat = String(env.CLOUDBAUD_SUPABASE_PAT || env.SUPABASE_ACCESS_TOKEN || '').trim();

  if (!spokeUrl || !spokeKey) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY.');
  }

  const themeConfig = await loadActiveThemeConfig({ spokeUrl, spokeKey }, appSlug);
  const emailTheme = resolveEmailTheme(themeConfig, { appDomain, appSlug });
  const rendered = renderAuthEmailTemplates(emailTheme);
  const auditFn = loadAuditFn();

  console.log(`=== CloudBaud Auth Email Template Sync (${apply ? 'APPLY' : 'DRY-RUN'}) ===`);
  console.log(`App: ${emailTheme.appName} (${emailTheme.domain})`);
  console.log(
    `Theme: preset=${emailTheme.preset} | headerBgHex=${emailTheme.headerBgHex} | accentHex=${emailTheme.accentHex} | ctaBgHex=${emailTheme.ctaBgHex} | ctaFgHex=${emailTheme.ctaFgHex} | linkHex=${emailTheme.linkHex}`
  );
  console.log(`Logo: ${emailTheme.darkHeaderLogoUrl}`);

  const legacyCyanHexes = ['#38bdf8', '#0284c7', '#0369a1', '#22d3ee'];
  let hasFailures = false;

  for (const [kind, html] of Object.entries(rendered.templates)) {
    const lower = html.toLowerCase();
    const cyanHits = legacyCyanHexes.filter((hex) => lower.includes(hex));
    const audit = auditFn ? auditFn(html, kind) : { status: 'SKIPPED', issues: [] };
    if (cyanHits.length > 0 || (audit.status !== 'PASSED' && audit.status !== 'SKIPPED')) {
      hasFailures = true;
    }
    console.log(
      `  - ${kind}: audit=${audit.status}${audit.issues.length ? ` (${audit.issues.join('; ')})` : ''} | legacyCyanHits=${cyanHits.length}`
    );
  }

  if (hasFailures) {
    throw new Error('Rendered auth templates failed audit or contain legacy cyan hex codes.');
  }

  if (!apply) {
    console.log('Dry-run completed. Re-run with --apply to patch Supabase Hub Auth config.');
    return;
  }

  const syncResult = await syncSupabaseAuthEmailTemplates({ hubUrl, pat, emailTheme });
  console.log('Sync Result:', JSON.stringify(syncResult, null, 2));
  if (!syncResult.synced) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('sync-auth-email-templates failed:', err?.message || err);
  process.exit(1);
});
