import React, { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FinanceWorkspace, createRestProxyFinanceRepository } from 'synolic.core/finance';
import { supabaseHub } from '@/shared/lib/supabase';
import { useAuth } from '@/shared/contexts/AuthContext';

export default function BharatBooksFinanceView({ defaultModule = 'accounting', defaultArea = 'journal' }) {
  const { workspaceSlug, module, area, filter } = useParams();
  const navigate = useNavigate();
  const { effectiveRoles } = useAuth();
  const isSysAdminOnly =
    Array.isArray(effectiveRoles) &&
    effectiveRoles.includes('sys_admin') &&
    !effectiveRoles.includes('app_admin');

  const getHeaders = useMemo(
    () => async () => {
      const { data } = await supabaseHub.auth.getSession();
      const token = data?.session?.access_token || '';
      return token ? { Authorization: `Bearer ${token}` } : {};
    },
    [],
  );

  const repository = useMemo(
    () =>
      createRestProxyFinanceRepository({
        proxyBaseUrl: '/api/finance',
        appSlug: 'cloudbaud',
        workspaceId: workspaceSlug || 'cloudbaud-main',
        companyDefaults: {
          name: 'CloudBaud India Books & Expenses',
          state: 'Maharashtra',
          stateCode: '27',
        },
        getHeaders,
      }),
    [workspaceSlug, getHeaders],
  );

  const basePath = workspaceSlug
    ? `/collaboration/${workspaceSlug}/finance`
    : '/collaboration/finance';

  return (
    <FinanceWorkspace
      repository={repository}
      appName="CloudBaud"
      jurisdiction="BOTH"
      moduleSlug={module || defaultModule}
      areaSlug={area || defaultArea}
      filterSlug={filter}
      readOnly={isSysAdminOnly}
      bankFeedEndpoint="/api/finance/bank-feeds"
      getBankFeedHeaders={getHeaders}
      onNavigate={(m, a) => navigate(`${basePath}/${m}/${a}`)}
    />
  );
}
