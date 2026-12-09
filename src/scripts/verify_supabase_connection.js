import { createClient } from '@supabase/supabase-js';
import { loadRootEnv } from './loadRootEnv.js';

loadRootEnv();

const supabaseUrl =
  process.env.CLOUDBAUD_SUPABASE_SPOKE_URL ||
  process.env.VITE_CLOUDBAUD_SUPABASE_HUB_URL ||
  '';
const supabaseKey =
  process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY ||
  process.env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY ||
  '';

if (!supabaseUrl || !supabaseKey) {
  console.error(
    'Missing CLOUDBAUD_SUPABASE_SPOKE_URL/CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY (or Hub equivalents) in .env'
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function verifyConnection() {
  console.log('Verifying connection to Supabase...');
  try {
    const { error } = await supabase
      .schema('saas')
      .from('entities')
      .select('id', { count: 'exact', head: true });

    if (error) {
      console.error('Connection failed:', error.message);
      process.exit(1);
    }
    console.log('Successfully connected to Supabase saas.entities!');
  } catch (err) {
    console.error('Unexpected error:', err);
    process.exit(1);
  }
}

verifyConnection();
