import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { generateRegistrationOptions } from "https://esm.sh/@simplewebauthn/server@8.3.7?deno-std=0.168.0"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0"
import { CREDENTIAL_TYPE, base64urlToUint8Array, hub, issueChallenge } from "./_primitives.ts"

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

  // Get existing credentials to exclude (udm.entities, entity_type webauthn_credential)
  const { data: creds } = await hub(supabaseAdmin).from('entities')
    .select('data')
    .eq('entity_type', CREDENTIAL_TYPE)
    .eq('is_active', true)
    .eq('data->>user_id', user.id)

  const options = await generateRegistrationOptions({
    rpName: 'CloudBaud',
    rpID: Deno.env.get('RP_ID') || 'cloudbaud.com', // set RP_ID=localhost for dev
    userID: user.id,
    userName: user.email!,
    attestationType: 'none',
    excludeCredentials: (creds || [])
      .filter((c: any) => c?.data?.credential_id)
      .map((c: any) => ({
        id: base64urlToUint8Array(c.data.credential_id),
        type: 'public-key' as const,
        transports: c.data.transports as any,
      })),
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
      authenticatorAttachment: 'platform', // prefers FaceID/TouchID
    },
  })

  // Save challenge as a udm.entities row (+ challenge.issued event)
  try {
    await issueChallenge(supabaseAdmin, {
      userId: user.id,
      email: user.email ?? null,
      challenge: options.challenge,
      type: 'register',
    })
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: corsHeaders })
  }

  return new Response(JSON.stringify(options), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
})
