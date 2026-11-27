// src/shared/lib/supabase.js - Hub only + magic link
import { createClient } from '@supabase/supabase-js';

const HUB_URL = import.meta.env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || import.meta.env.VITE_SUPABASE_HUB_URL || 'https://mvyavzjzdinelcufpzek.supabase.co';
const HUB_KEY = import.meta.env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '';

export const supabaseHub = createClient(HUB_URL, HUB_KEY, {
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
