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

console.log('Executing Tax Columns Split Migration...');
console.log('Target:', supabaseUrl);

async function runMigration() {
  try {
    const sql = readFileSync('src/data/tax_columns_split_migration.sql', 'utf-8');

    console.log('Sending SQL to exec_sql RPC...');
    const { data, error } = await supabase.rpc('exec_sql', { sql_query: sql });

    if (error) {
      console.error('Error executing SQL migration:', error);
      process.exit(1);
    }

    console.log('SQL migration completed successfully!');
    console.log('Returned data:', data);
  } catch (err) {
    console.error('Migration script failed:', err);
    process.exit(1);
  }
}

runMigration();
