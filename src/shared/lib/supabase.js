// src/shared/lib/supabase.js - Hub only + magic link
import { createClient } from '@supabase/supabase-js';

const HUB_URL = import.meta.env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || import.meta.env.VITE_SUPABASE_HUB_URL || '';
const HUB_KEY = import.meta.env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '';

if (!HUB_URL || !HUB_KEY) {
  console.warn('[supabase] Missing VITE_CLOUDBAUD_SUPABASE_HUB_URL / VITE_SUPABASE_HUB_URL or publishable key in .env');
}

if (typeof window !== 'undefined' && import.meta.env.DEV) {
  try {
    const devBootId = typeof __SYNOLIC_DEV_BOOT_ID__ !== 'undefined' ? __SYNOLIC_DEV_BOOT_ID__ : '';
    if (devBootId && window.localStorage.getItem('synolic_dev_boot_id_cloudbaud') !== devBootId) {
      for (const key of Object.keys(window.localStorage)) {
        if (key === 'sb-cloudbaud-hub' || /^sb-.*-auth-token/.test(key)) {
          window.localStorage.removeItem(key);
        }
      }
      window.localStorage.setItem('synolic_dev_boot_id_cloudbaud', devBootId);
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

export const supabaseHub = createClient(HUB_URL || 'https://placeholder.supabase.co', HUB_KEY || 'missing-publishable-key', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'sb-cloudbaud-hub' }
});


// Compat exports so vite scan passes
export const supabase = supabaseHub;
export const supabaseAuth = supabaseHub;
export const supabaseHUB = supabaseHub;
export const supabaseSpoke = supabaseHub;
export const getSpokeAsUser = async () => {
  const { data: { session } } = await supabaseHub.auth.getSession();
  return session ? supabaseHub : null;
};

// Magic link helper
export const sendMagicLink = async (email) => {
  return await supabaseHub.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin + '/collaboration/consulting' }
  });
};

// For future: Hub Edge Function -> cloudbaud-spoke saas/finance
export async function callSpoke(op, table, data = {}) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('no session')

  const { data: res, error } = await supabase.functions.invoke('spoke-data', {
    body: { op, table, ...data }
  })
  if (error) throw error
  return res
}

export default supabaseHub;
