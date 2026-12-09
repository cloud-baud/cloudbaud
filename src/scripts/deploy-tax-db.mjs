import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { loadRootEnv } from './loadRootEnv.js';

loadRootEnv();

const supabaseUrl = process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '';
const supabaseServiceKey = process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

console.log('Deploying Tax Database...');
console.log('Target:', supabaseUrl);

async function deploySQL(filePath, description) {
  console.log(`\nExecuting ${description}...`);
  const sql = readFileSync(filePath, 'utf-8');

  const { error } = await supabase.rpc('exec_sql', { sql_query: sql });

  if (error) {
    console.error(`Error in ${description}:`, error);
    return false;
  }

  console.log(`${description} completed`);
  return true;
}

async function main() {
  try {
    await deploySQL('src/data/tax_deploy_multi_schema.sql', 'Schema Deployment');
    await deploySQL('src/data/tax_rpc_helpers.sql', 'RPC Functions');
    await deploySQL('src/data/seed_2017_data.sql', '2017 Data Seeding');

    console.log('\nDeployment Complete!');
  } catch (err) {
    console.error('Deployment failed:', err);
    process.exit(1);
  }
}

main();
