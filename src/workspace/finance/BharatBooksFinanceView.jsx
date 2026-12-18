import React, { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FinanceWorkspace, createRestProxyFinanceRepository } from 'synolic.core/finance';
import { supabaseHub } from '@/shared/lib/supabase';
import { useAuth } from '@/shared/contexts/AuthContext';

function resolveAreaAlias(area, filter, defaultArea) {
  const a = String(area || '').toLowerCase();
  const f = String(filter || '').toLowerCase();
  if (a === 'ledger') {
    if (['trial-balance', 'profit-loss', 'balance-sheet'].includes(f)) {
      return 'close';
    }
    return 'chart';
  }
  if (a === 'reconciliation') return 'bank';
  if (a === 'bookkeeping') return 'journal';
  return area || defaultArea;
}

const INDIA_WORKSPACE_RE = /(^|[-_])(india|bharat|in|pvt|llp)($|[-_])/i;

export default function BharatBooksFinanceView({
  defaultModule = 'accounting',
  defaultArea = 'journal',
  forceIndiaBooks = false,
}) {
  const { workspaceSlug, module, area, filter } = useParams();
  const resolvedArea = resolveAreaAlias(area, filter, defaultArea);
  const navigate = useNavigate();
  const { effectiveRoles } = useAuth();
  const isSysAdminOnly =
    Array.isArray(effectiveRoles) &&
    effectiveRoles.includes('sys_admin') &&
    !effectiveRoles.includes('app_admin');

  const isIndiaContext =
    Boolean(forceIndiaBooks) || INDIA_WORKSPACE_RE.test(String(workspaceSlug || ''));
  const scopedWorkspaceId =
    workspaceSlug || (isIndiaContext ? 'cloudbaud-india' : 'cloudbaud-main');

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
        workspaceId: scopedWorkspaceId,
        companyDefaults: {
          name: isIndiaContext
            ? 'CloudBaud India (Synolic.in Books)'
            : 'CloudBaud India Books & Expenses',
          state: 'Maharashtra',
          stateCode: '27',
        },
        getHeaders,
      }),
    [scopedWorkspaceId, isIndiaContext, getHeaders],
  );

  const basePath = workspaceSlug
    ? `/collaboration/${workspaceSlug}/finance`
    : '/collaboration/finance';

  return (
    <FinanceWorkspace
      repository={repository}
      appName={isIndiaContext ? 'CloudBaud India · Synolic.in Books' : 'CloudBaud'}
      jurisdiction={isIndiaContext ? 'IN' : 'BOTH'}
      moduleSlug={module || defaultModule}
      areaSlug={resolvedArea}
      filterSlug={filter}
      readOnly={isSysAdminOnly}
      bankFeedEndpoint="/api/finance/bank-feeds"
      getBankFeedHeaders={getHeaders}
      onNavigate={(m, a) => navigate(`${basePath}/${m}/${a}`)}
    />
  );
}
