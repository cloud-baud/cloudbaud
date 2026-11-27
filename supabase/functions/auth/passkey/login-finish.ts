import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { verifyAuthenticationResponse } from "https://esm.sh/@simplewebauthn/server@8.3.7?deno-std=0.168.0"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function base64urlToUint8Array(base64url: string) {
  const padding = '='.repeat((4 - base64url.length % 4) % 4)
  const base64 = (base64url + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const arr = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i)
  return arr
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const body = await req.json()

  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  // Get challenge by credential
  const credentialID = body.id
  const { data: cred } = await supabaseAdmin.schema('udm').from('webauthn_credentials').select('*').eq('credential_id', credentialID).single()
  if (!cred) return new Response(JSON.stringify({ error: 'Credential not found' }), { status: 404, headers: corsHeaders })

  const { data: challengeRow } = await supabaseAdmin
    .schema('udm').from('webauthn_challenges')
    .select('*')
    .eq('user_id', cred.user_id)
    .eq('type', 'auth')
    .order('created_at', { ascending: false })
    .limit(1)
    .single()

  if (!challengeRow) return new Response(JSON.stringify({ error: 'No challenge' }), { status: 400, headers: corsHeaders })

  const rpID = Deno.env.get('RP_ID') || 'cloudbaud.com'
  const origin = Deno.env.get('ORIGIN') || `https://${rpID}`

  let verification
  try {
    verification = await verifyAuthenticationResponse({
      response: body,
      expectedChallenge: challengeRow.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      authenticator: {
        credentialID: base64urlToUint8Array(cred.credential_id),
        credentialPublicKey: base64urlToUint8Array(cred.public_key),
        counter: Number(cred.counter),
      }
    })
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 400, headers: corsHeaders })
  }

  if (verification.verified) {
    // Update counter
    await supabaseAdmin.schema('udm').from('webauthn_credentials').update({ counter: verification.authenticationInfo.newCounter }).eq('id', cred.id)
    await supabaseAdmin.schema('udm').from('webauthn_challenges').delete().eq('id', challengeRow.id)

    // Create Supabase session via magiclink generation
    const { data: userData } = await supabaseAdmin.auth.admin.getUserById(cred.user_id)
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
