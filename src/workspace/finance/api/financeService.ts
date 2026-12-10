import { supabase } from '@/supabase/supabase'
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient'

// Backed by Synolic Spoke primitives: org_membership (owner-scoped) + coa_account (owner-scoped).
export async function getMyOrgId() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.id) return ''
  const rows = await listSpokeEntities('org_membership', { limit: 50 })
  const mine = rows.find((r: any) => r.user_id === user.id) || rows[0]
  return (mine?.org_id || '') as string
}

export async function getChartOfAccounts() {
  const rows = await listSpokeEntities('coa_account', { limit: 5000 })
  return [...rows].sort((a: any, b: any) => Number(a.sort_order ?? 9999) - Number(b.sort_order ?? 9999))
}
