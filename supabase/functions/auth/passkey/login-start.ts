import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { verifyRegistrationResponse } from "https://esm.sh/@simplewebauthn/server@8.3.7?deno-std=0.168.0"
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

  const body = await req.json()
  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  // Get latest challenge
  const { data: challengeRow } = await supabaseAdmin
    .schema('udm').from('webauthn_challenges')
    .select('*')
    .eq('user_id', user.id)
    .eq('type', 'register')
    .order('created_at', { ascending: false })
    .limit(1)
    .single()

  if (!challengeRow) return new Response(JSON.stringify({ error: 'No challenge' }), { status: 400, headers: corsHeaders })

  const rpID = Deno.env.get('RP_ID') || 'cloudbaud.com'
  const origin = Deno.env.get('ORIGIN') || `https://${rpID}`

  let verification
  try {
    verification = await verifyRegistrationResponse({
      response: body,
      expectedChallenge: challengeRow.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    })
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 400, headers: corsHeaders })
  }

  if (verification.verified && verification.registrationInfo) {
    const { credentialID, credentialPublicKey, counter } = verification.registrationInfo
    await supabaseAdmin.schema('udm').from('webauthn_credentials').insert({
      user_id: user.id,
      credential_id: credentialID,
      public_key: Buffer.from(credentialPublicKey).toString('base64url'),
      counter,
      transports: body.response.transports,
      device_name: body.deviceName || 'Passkey'
    })
    await supabaseAdmin.schema('udm').from('webauthn_challenges').delete().eq('id', challengeRow.id)

    return new Response(JSON.stringify({ verified: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }

  return new Response(JSON.stringify({ verified: false }), { status: 400, headers: corsHeaders })
})
