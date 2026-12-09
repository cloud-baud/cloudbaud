import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { loadRootEnv } from './loadRootEnv.js';

loadRootEnv();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const supabaseUrl = process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '';
const supabaseServiceKey = process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

async function deploySchema() {
  try {
    console.log('Deploying Tax Database Schema...');
    console.log(`Target: ${supabaseUrl}`);

    const sqlPath = join(__dirname, '..', 'data', 'tax_deploy_master.sql');
    const sql = readFileSync(sqlPath, 'utf-8');

    console.log('SQL file loaded, executing via REST API...');

    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/exec`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseServiceKey,
        Authorization: `Bearer ${supabaseServiceKey}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ query: sql }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.log(`REST API response: ${response.status} - ${errorText}`);
      console.log(`SQL file location: ${sqlPath}`);
      return;
    }

    console.log('Tax schema deployed successfully!');
  } catch (err) {
    console.error('Error deploying schema:', err);
    process.exit(1);
  }
}

deploySchema();
