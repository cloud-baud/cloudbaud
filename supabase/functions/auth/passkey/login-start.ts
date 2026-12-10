import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { generateAuthenticationOptions } from "https://esm.sh/@simplewebauthn/server@8.3.7?deno-std=0.168.0"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0"
import { issueChallenge } from "./_primitives.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Unauthenticated: issues a discoverable-credential (usernameless) authentication
// challenge. Optional body { email } is recorded on the challenge for audit only.
// login-finish resolves the user from the asserted credential and matches this
// challenge by value.
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  let body: any = {}
  try { body = await req.json() } catch { body = {} }

  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  const options = await generateAuthenticationOptions({
    rpID: Deno.env.get('RP_ID') || 'cloudbaud.com', // set RP_ID=localhost for dev
    userVerification: 'preferred',
    allowCredentials: [],
  })

  try {
    await issueChallenge(supabaseAdmin, {
      userId: null,
      email: typeof body?.email === 'string' ? body.email.trim().toLowerCase() : null,
      challenge: options.challenge,
      type: 'auth',
    })
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: corsHeaders })
  }

  return new Response(JSON.stringify(options), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
})
