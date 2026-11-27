import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { generateRegistrationOptions } from "https://esm.sh/@simplewebauthn/server@8.3.7?deno-std=0.168.0"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return new Response(JSON.stringify({ error: 'Not authenticated' }), { status: 401, headers: corsHeaders })

  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  // Get existing credentials to exclude
  const { data: creds } = await supabaseAdmin.schema('udm').from('webauthn_credentials').select('credential_id, transports').eq('user_id', user.id)

  const options = await generateRegistrationOptions({
    rpName: 'CloudBaud',
    rpID: Deno.env.get('RP_ID') || 'cloudbaud.com', // set RP_ID=localhost for dev
    userID: user.id,
    userName: user.email!,
    attestationType: 'none',
    excludeCredentials: (creds || []).map(c => ({
      id: c.credential_id,
      type: 'public-key' as const,
      transports: c.transports as any,
    })),
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
      authenticatorAttachment: 'platform', // prefers FaceID/TouchID
    },
  })

  // Save challenge
  await supabaseAdmin.schema('udm').from('webauthn_challenges').insert({
    user_id: user.id,
    challenge: options.challenge,
    type: 'register'
  })

  return new Response(JSON.stringify(options), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
})
