import React, { useCallback } from 'react';
import { FdeWorkbench } from 'synolic.core/blueprints';
import { supabaseHub } from '@/shared/lib/supabase';

export default function FdeDemoView({ workspaceSlug }) {
  const getAuthHeaders = useCallback(async () => {
    const { data } = await supabaseHub.auth.getSession();
    const token = data?.session?.access_token;
    return {
      'X-Synolic-Workspace': workspaceSlug,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [workspaceSlug]);
  return <FdeWorkbench getAuthHeaders={getAuthHeaders} />;
}
