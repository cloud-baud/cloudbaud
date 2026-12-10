import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { verifyRegistrationResponse } from "https://esm.sh/@simplewebauthn/server@8.3.7?deno-std=0.168.0"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0"
import {
  APP_SLUG, CHALLENGE_TYPE, CREDENTIAL_TYPE,
  appendEvent, bytesToBase64url, consumeChallenge, credentialSlug, hub,
} from "./_primitives.ts"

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

  // Get latest active, unexpired register challenge (udm.entities)
  const { data: challengeRow } = await hub(supabaseAdmin).from('entities')
    .select('*')
    .eq('entity_type', CHALLENGE_TYPE)
    .eq('is_active', true)
    .eq('data->>user_id', user.id)
    .eq('data->>type', 'register')
    .gt('data->>expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!challengeRow) return new Response(JSON.stringify({ error: 'No challenge' }), { status: 400, headers: corsHeaders })

  const rpID = Deno.env.get('RP_ID') || 'cloudbaud.com'
  const origin = Deno.env.get('ORIGIN') || `https://${rpID}`

  let verification
  try {
    verification = await verifyRegistrationResponse({
      response: body,
      expectedChallenge: challengeRow.data.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    })
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 400, headers: corsHeaders })
  }

  if (verification.verified && verification.registrationInfo) {
    const { credentialID, credentialPublicKey, counter } = verification.registrationInfo
    const credentialId = typeof credentialID === 'string' ? credentialID : bytesToBase64url(credentialID)
    const slug = credentialSlug(credentialId)
    const { data: credRow, error } = await hub(supabaseAdmin).from('entities').upsert({
      app_slug: APP_SLUG,
      entity_type: CREDENTIAL_TYPE,
      slug,
      name: body.deviceName || 'Passkey',
      status: 'ACTIVE',
      is_active: true,
      data: {
        user_id: user.id,
        owner_id: user.id,
        credential_id: credentialId,
        public_key: bytesToBase64url(credentialPublicKey),
        counter,
        transports: body.response?.transports ?? null,
        device_name: body.deviceName || 'Passkey',
      },
      updated_at: new Date().toISOString(),
    }, { onConflict: 'app_slug,entity_type,slug' }).select('*').single()
    if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: corsHeaders })

    await appendEvent(supabaseAdmin, credRow, 'credential.registered', user.id, { device_name: body.deviceName || 'Passkey' })
    await consumeChallenge(supabaseAdmin, challengeRow, user.id)

    return new Response(JSON.stringify({ verified: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }

  return new Response(JSON.stringify({ verified: false }), { status: 400, headers: corsHeaders })
})
