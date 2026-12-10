import { createClient } from '@supabase/supabase-js';
import { loadRootEnv } from './loadRootEnv.js';

loadRootEnv();

const supabaseUrl = process.env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || process.env.VITE_SUPABASE_HUB_URL || '';
const supabaseKey =
  process.env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY ||
  process.env.CLOUDBAUD_SUPABASE_HUB_SECRET_KEY ||
  process.env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY ||
  '';
const email = process.env.TEST_USER_EMAIL || '';
const password = process.env.TEST_USER_PASSWORD || '';
const fullName = process.env.TEST_USER_NAME || 'Test User';

if (!supabaseUrl || !supabaseKey || !email || !password) {
  console.error(
    'Missing required env vars: VITE_CLOUDBAUD_SUPABASE_HUB_URL, CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY (or publishable key), TEST_USER_EMAIL, TEST_USER_PASSWORD.'
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function createTestUser() {
  console.log(`Attempting to sign up user: ${email}`);

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
      },
    },
  });

  if (error) {
    console.error('Error creating user:', error.message);
    return;
  }

  console.log('Sign up result:', data);

  if (data.user && data.user.identities && data.user.identities.length === 0) {
    console.log('User likely already exists.');
  } else if (data.user && !data.session) {
    console.log('User created successfully. Please check email for confirmation link if enabled.');
  } else if (data.session) {
    console.log('User created and logged in!');
  }
}

createTestUser();
