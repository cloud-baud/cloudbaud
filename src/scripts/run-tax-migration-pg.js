import pg from 'pg';
import { readFileSync } from 'fs';
import { loadRootEnv } from './loadRootEnv.js';

loadRootEnv();

const connectionString =
  process.env.CLOUDBAUD_SUPABASE_SPOKE_DB_URL ||
  process.env.DIRECT_URL_PROD ||
  process.env.DIRECT_URL_TEST ||
  '';

if (!connectionString) {
  console.error('Missing CLOUDBAUD_SUPABASE_SPOKE_DB_URL or DIRECT_URL_* in .env');
  process.exit(1);
}

console.log('Executing Tax Columns Split Migration via pg client...');

const client = new pg.Client({
  connectionString,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  try {
    await client.connect();
    console.log('Connected to database successfully!');

    const sql = readFileSync('src/data/tax_columns_split_migration.sql', 'utf-8');
    console.log('Executing migration SQL...');

    await client.query(sql);
    console.log('Migration applied successfully via direct postgres connection!');
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
