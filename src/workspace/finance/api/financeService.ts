import { supabase } from '@/supabase/supabase'

export async function getMyOrgId() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.id) return ''
  const { data } = await supabase.schema('saas').from('memberships').select('org_id').eq('user_id', user.id).single()
  return (data?.org_id || '') as string
}

export async function getChartOfAccounts() {
  const org_id = await getMyOrgId()
  const { data, error } = await supabase
    .schema('finance')
    .from('chart_of_accounts')
    .select('*')
    .eq('org_id', org_id)
    .order('sort_order')
  if (error) throw error
  return data // 27 rows
}