import { supabaseHUB } from '@/shared/lib/supabase'

const SPOKE_URL = import.meta.env.VITE_SUPABASE_SPOKE_URL
const SPOKE_FUNCTIONS_URL = `${SPOKE_URL}/functions/v1`

export async function getPrivateData(table) {
  const { data: { session } } = await supabaseHUB.auth.getSession()
  if (!session) throw new Error('No session')
  
  const res = await fetch(`${SPOKE_FUNCTIONS_URL}/spoke-data?table=${table}`, {
    headers: { Authorization: `Bearer ${session.access_token}` }
  })
  if (!res.ok) throw new Error('Unauthorized')
  return res.json()
}