import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { verifyAuthenticationResponse } from "https://esm.sh/@simplewebauthn/server@8.3.7?deno-std=0.168.0"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0"
import {
  CHALLENGE_TYPE, appendEvent, base64urlToUint8Array, consumeChallenge, findCredential, hub,
} from "./_primitives.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function challengeFromClientData(body: any): string | null {
  try {
    const json = new TextDecoder().decode(base64urlToUint8Array(body?.response?.clientDataJSON || ''))
    return JSON.parse(json)?.challenge ?? null
  } catch {
    return null
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const body = await req.json()

  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  // Resolve credential (udm.entities, entity_type webauthn_credential)
  const credentialID = body.id
  const credRow = credentialID ? await findCredential(supabaseAdmin, credentialID) : null
  if (!credRow) return new Response(JSON.stringify({ error: 'Credential not found' }), { status: 404, headers: corsHeaders })
  const cred = credRow.data || {}

  // Resolve the active, unexpired auth challenge: prefer exact match on the
  // challenge echoed in clientDataJSON; fall back to latest challenge for the user.
  const nowIso = new Date().toISOString()
  const base = () => hub(supabaseAdmin).from('entities')
    .select('*')
    .eq('entity_type', CHALLENGE_TYPE)
    .eq('is_active', true)
    .eq('data->>type', 'auth')
    .gt('data->>expires_at', nowIso)
  let challengeRow: any = null
  const echoed = challengeFromClientData(body)
  if (echoed) {
    const { data } = await base().eq('data->>challenge', echoed).limit(1).maybeSingle()
    challengeRow = data
  }
  if (!challengeRow) {
    const { data } = await base().eq('data->>user_id', cred.user_id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    challengeRow = data
  }
  if (challengeRow?.data?.user_id && challengeRow.data.user_id !== cred.user_id) challengeRow = null

  if (!challengeRow) return new Response(JSON.stringify({ error: 'No challenge' }), { status: 400, headers: corsHeaders })

  const rpID = Deno.env.get('RP_ID') || 'cloudbaud.com'
  const origin = Deno.env.get('ORIGIN') || `https://${rpID}`

  let verification
  try {
    verification = await verifyAuthenticationResponse({
      response: body,
      expectedChallenge: challengeRow.data.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      authenticator: {
        credentialID: base64urlToUint8Array(cred.credential_id),
        credentialPublicKey: base64urlToUint8Array(cred.public_key),
        counter: Number(cred.counter || 0),
      }
    })
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 400, headers: corsHeaders })
  }

  if (verification.verified) {
    // Update counter (merge into entity data) + consume challenge (soft-archive)
    const newCounter = verification.authenticationInfo.newCounter
    await hub(supabaseAdmin).from('entities')
      .update({ data: { ...cred, counter: newCounter, last_used_at: nowIso }, updated_at: new Date().toISOString() })
      .eq('id', credRow.id)
    await appendEvent(supabaseAdmin, credRow, 'credential.used', cred.user_id, { counter: newCounter })
    await consumeChallenge(supabaseAdmin, challengeRow, cred.user_id)

    // Create Supabase session via magiclink generation
    const { data: userData } = await supabaseAdmin.auth.admin.getUserById(cred.user_id)
    if (!userData?.user?.email) return new Response(JSON.stringify({ error: 'User not found' }), { status: 404, headers: corsHeaders })
    const { data: linkData, error } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email: userData.user.email!,
    })
    if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: corsHeaders })

    return new Response(JSON.stringify({
      verified: true,
      hashed_token: linkData.properties.hashed_token,
      email: userData.user.email
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }

  return new Response(JSON.stringify({ verified: false }), { status: 400, headers: corsHeaders })
})
