import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..', '..');

/**
 * Local/dev/test: load single repo-root `.env` file if present.
 * On Netlify (`NETLIFY=true`), skip files — use dashboard-injected env only.
 */
export function loadRootEnv(options = {}) {
  const { quiet = false } = options;
  if (process.env.NETLIFY === 'true') {
    if (!quiet) console.log('[env] NETLIFY=true — using process env only (no .env file).');
    return { path: null, source: 'netlify' };
  }
  const envFile = path.join(root, '.env');
  if (fs.existsSync(envFile)) {
    dotenv.config({ path: envFile });
    if (!quiet) console.log(`[env] Loaded ${envFile}`);
    return { path: envFile, source: 'env' };
  }
  if (!quiet) console.warn('[env] No .env at repo root.');
  return { path: null, source: 'none' };
}

export const repoRoot = root;
