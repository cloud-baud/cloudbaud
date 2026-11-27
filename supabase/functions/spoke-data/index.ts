import "@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from '@supabase/supabase-js'

declare const Deno: any

// CORS: Allow your frontend (localhost:5173 / cloudbaud.com) to call this function.
// Without this, browser blocks it as "Failed to fetch"
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req) => {
  // 1. PREFLIGHT: Browser sends OPTIONS first to ask "can I call you?"
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    // 2. GET JWT: Frontend sends `Authorization: Bearer <hub_access_token>` from magic link session
    const hubToken = req.headers.get('Authorization')?.replace('Bearer ','')
    if (!hubToken) throw new Error('Missing Authorization - not logged in')

    // 3. VALIDATE WITH HUB: Ask Hub auth "is this token real? who is this?"
    const HUB_URL = Deno.env.get('SUPABASE_URL')! // auto-injected Hub URL
    const HUB_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')! // auto-injected Hub anon key

    const hubRes = await fetch(`${HUB_URL}/auth/v1/user`, {
      headers: { apikey: HUB_ANON_KEY, Authorization: `Bearer ${hubToken}` }
    })
    if (!hubRes.ok) {
      const t = await hubRes.text()
      throw new Error(`Hub auth failed: ${hubRes.status} ${t}`)
    }
    const hubUser = await hubRes.json() // { id, email } -> id = owner_id to filter by

    // 4. READ SPOKE SECRETS: Set via `supabase secrets set`, NOT in frontend .env
    const SPOKE_URL = Deno.env.get('CLOUDBAUD_SUPABASE_SPOKE_URL') || Deno.env.get('CLOUDBAUD_SPOKE_URL')
    const SPOKE_SERVICE_ROLE = Deno.env.get('CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY') || Deno.env.get('CLOUDBAUD_SPOKE_SERVICE_ROLE')
    if (!SPOKE_URL || !SPOKE_SERVICE_ROLE) throw new Error(`Missing secrets: URL=${!!SPOKE_URL} SERVICE_ROLE=${!!SPOKE_SERVICE_ROLE}`)

    // 5. CONNECT TO SPOKE: service_role bypasses RLS, so we enforce security manually
    const spoke = createClient(SPOKE_URL, SPOKE_SERVICE_ROLE, { auth: { persistSession: false }})

    // 6. QUERY: Only return rows where owner_id = logged-in Hub user id
    // stage must be one of ['prospect','qualify','develop','solution','proof','close'] per your check constraint
    const { data, error } = await spoke.schema('saas').from('consulting_projects').select('*').eq('owner_id', hubUser.id)
    if (error) throw error

    // 7. RETURN: Send { data: [...] } to frontend
    return new Response(JSON.stringify({ data }), { 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  } catch (e) {
    // 8. ERROR: Always return CORS headers, otherwise browser shows opaque "Failed to fetch"
    console.error(e)
    return new Response(JSON.stringify({ error: String(e.message || e) }), { 
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
