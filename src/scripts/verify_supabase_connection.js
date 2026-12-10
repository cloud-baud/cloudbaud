/* global process */
// Verify read access to CloudBaud Spoke saas.entities (Synolic primitives) via REST.
// Never prints secret values.
import { loadRootEnv } from './loadRootEnv.js';
import { requireSpokeConfig } from './spokeEntitiesRest.js';

loadRootEnv();
const cfg = requireSpokeConfig();

async function verifyConnection() {
  console.log('Verifying connection to Spoke saas.entities...');
  try {
    const res = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?select=id&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&limit=1`,
      {
        headers: {
          apikey: cfg.spokeKey,
          Authorization: `Bearer ${cfg.spokeKey}`,
          'Accept-Profile': 'saas',
          Prefer: 'count=exact',
        },
      }
    );
    if (!res.ok) {
      console.error(`Connection failed: HTTP ${res.status}`);
      process.exit(1);
    }
    const range = res.headers.get('content-range') || '';
    const total = Number(range.split('/')[1]);
    const totalLabel = Number.isFinite(total) ? total.toLocaleString() : 'unknown';
    console.log(`PASSED: connected to saas.entities (${totalLabel} rows for app_slug=${cfg.appSlug}).`);
  } catch (err) {
    console.error('ERROR:', String(err?.message || err));
    process.exit(1);
  }
}

verifyConnection();
