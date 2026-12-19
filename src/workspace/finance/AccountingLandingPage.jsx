import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  CheckCircle2,
  CreditCard,
  IndianRupee,
  FileSpreadsheet,
  GitCompareArrows,
  Landmark,
  Layers,
  Plus,
  Receipt,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  balanceMap,
  balanceSheet,
  createBankFeedClient,
  createRestProxyFinanceRepository,
  inferAccountType,
  profitAndLoss,
  sumByGroup,
  trialBalance,
} from 'synolic.core/finance';
import { formatTimeWithZone, publishFooterStatus } from 'synolic.core/footer';
import {
  NAV_UPDATED_EVENT,
  detectWorkspaceFromPath,
  readNavContext,
} from '@/shared/lib/synolicPrimitives';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { supabaseHub } from '@/shared/lib/supabase';
import { useAuth } from '@/shared/contexts/AuthContext';
import { getChartOfAccounts } from './api/taxService';
import { useViewAs } from './ViewAsContext';
import './AccountingLandingPage.css';

const DEFAULT_ACCOUNTING_MODULES = [
  {
    key: 'l3_fin_bookkeeping',
    slug: 'bookkeeping',
    label: 'Bookkeeping',
    description: 'Day-to-day vouchers, journal entries, receipts & uncategorized items',
    hrefSuffix: '/accounting/bookkeeping',
    icon: BookOpen,
    filters: [
      { key: 'all', label: 'All Transactions', hrefSuffix: '/accounting/bookkeeping' },
      { key: 'uncategorized', label: 'Uncategorized', hrefSuffix: '/accounting/bookkeeping/uncategorized' },
      { key: 'journal', label: 'Journal Entries', hrefSuffix: '/accounting/bookkeeping/journal' },
      { key: 'receipts', label: 'Receipts & Docs', hrefSuffix: '/accounting/bookkeeping/receipts' },
    ],
  },
  {
    key: 'l3_fin_ledger',
    slug: 'ledger',
    label: 'General Ledger',
    description: 'Chart of accounts, trial balance, profit & loss and balance sheet',
    hrefSuffix: '/accounting/ledger',
    icon: Scale,
    filters: [
      { key: 'chart-of-accounts', label: 'Chart of Accounts', hrefSuffix: '/accounting/ledger/chart-of-accounts' },
      { key: 'trial-balance', label: 'Trial Balance', hrefSuffix: '/accounting/ledger/trial-balance' },
      { key: 'profit-loss', label: 'Profit & Loss', hrefSuffix: '/accounting/ledger/profit-loss' },
      { key: 'balance-sheet', label: 'Balance Sheet', hrefSuffix: '/accounting/ledger/balance-sheet' },
    ],
  },
  {
    key: 'l3_fin_expenses',
    slug: 'expenses',
    label: 'Expenses',
    description: 'Vendor bills, pending approvals, reimbursements & GST expenses',
    hrefSuffix: '/accounting/expenses',
    icon: Receipt,
    filters: [
      { key: 'all', label: 'All Expenses', hrefSuffix: '/accounting/expenses' },
      { key: 'pending', label: 'Pending Approval', hrefSuffix: '/accounting/expenses/pending' },
      { key: 'vendors', label: 'By Vendor', hrefSuffix: '/accounting/expenses/vendors' },
      { key: 'reimbursements', label: 'Reimbursements', hrefSuffix: '/accounting/expenses/reimbursements' },
    ],
  },
  {
    key: 'l3_fin_reconciliation',
    slug: 'reconciliation',
    label: 'Reconciliation',
    description: 'Live bank feeds, unmatched statement lines & period close status',
    hrefSuffix: '/accounting/reconciliation',
    icon: GitCompareArrows,
    filters: [
      { key: 'bank-feeds', label: 'Bank Feeds', hrefSuffix: '/accounting/reconciliation/bank-feeds' },
      { key: 'unmatched', label: 'Unmatched', hrefSuffix: '/accounting/reconciliation/unmatched' },
      { key: 'closed-periods', label: 'Closed Periods', hrefSuffix: '/accounting/reconciliation/closed-periods' },
    ],
  },
];

const VOUCHER_FILTERS = ['All', 'Expense', 'Sales', 'Journal', 'Payment', 'Receipt'];

const ACCOUNT_CLASSES = [
  { key: 'asset', label: 'Assets', colorVar: 'rgb(var(--tw-status-ok))' },
  { key: 'liability', label: 'Liabilities', colorVar: 'rgb(var(--tw-status-warn))' },
  { key: 'equity', label: 'Equity', colorVar: 'rgb(var(--tw-status-info))' },
  { key: 'income', label: 'Income', colorVar: 'var(--accent)' },
  { key: 'expense', label: 'Expenses', colorVar: 'rgb(var(--tw-status-error))' },
];

function formatCurrency(amount, currency = 'USD', { compact = false } = {}) {
  const num = Number(amount || 0);
  const safe = Number.isFinite(num) ? num : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const symbol = currency === 'INR' ? '₹' : '$';
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';

  if (compact && abs >= 1000) {
    if (currency === 'INR') {
      if (abs >= 10_000_000) return `${sign}${symbol}${(abs / 10_000_000).toFixed(1)}Cr`;
      if (abs >= 100_000) return `${sign}${symbol}${(abs / 100_000).toFixed(1)}L`;
      return `${sign}${symbol}${(abs / 1000).toFixed(1)}K`;
    }
    if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(1)}M`;
    return `${sign}${symbol}${(abs / 1000).toFixed(1)}K`;
  }

  const hasFraction = Math.abs(abs - Math.round(abs)) >= 0.005;
  const formatted = abs.toLocaleString(locale, {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  });
  return `${sign}${symbol}${formatted}`;
}

function buildRecentMonths() {
  const now = new Date();
  const list = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    list.push({
      key,
      shortLabel: d.toLocaleDateString(undefined, { month: 'short' }),
      fullLabel: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      income: 0,
      expense: 0,
    });
  }
  return list;
}

function monthKeyFromDate(raw) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function voucherTotalAmount(voucher) {
  if (!voucher) return 0;
  if (voucher.totals?.grandTotal != null && Number.isFinite(Number(voucher.totals.grandTotal))) {
    return Number(voucher.totals.grandTotal);
  }
  const entries = Array.isArray(voucher.entries) ? voucher.entries : [];
  return entries.reduce((sum, e) => sum + Number(e?.debit || 0), 0);
}

function syncStatusBadge(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'active') return { label: 'Active', cls: 'al-tag-ok' };
  if (s === 'login_required') return { label: 'Sign in needed', cls: 'al-tag-warn' };
  if (s === 'error') return { label: 'Sync error', cls: 'al-tag-error' };
  return { label: s || 'Disconnected', cls: 'al-tag-muted' };
}

export default function AccountingLandingPage() {
  const { workspaceSlug } = useParams();
  const { effectiveRoles } = useAuth();
  const { viewAs } = useViewAs();

  const detectedWorkspace = workspaceSlug || detectWorkspaceFromPath();
  const activeWorkspace = String(detectedWorkspace || viewAs?.workspace || '').trim();
  const basePath = detectedWorkspace
    ? `/collaboration/${detectedWorkspace}/finance`
    : '/collaboration/finance';

  const isIndiaWorkspace = /(^|[-_])(india|bharat|in|pvt|llp)($|[-_])/i.test(activeWorkspace);
  const isSysAdminOnly =
    Array.isArray(effectiveRoles) &&
    effectiveRoles.includes('sys_admin') &&
    !effectiveRoles.includes('app_admin');

  const [currencyOverride, setCurrencyOverride] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncingFeeds, setSyncingFeeds] = useState(false);
  const [error, setError] = useState('');
  const [booksResult, setBooksResult] = useState(null);
  const [bankStatus, setBankStatus] = useState(null);
  const [bankLines, setBankLines] = useState([]);
  const [universalCoa, setUniversalCoa] = useState([]);
  const [workspaceEntries, setWorkspaceEntries] = useState([]);
  const [navItems, setNavItems] = useState([]);
  const [lastSyncedAt, setLastSyncedAt] = useState(() => new Date());

  const [voucherTypeFilter, setVoucherTypeFilter] = useState('All');
  const [voucherQuery, setVoucherQuery] = useState('');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState(5);

  const getHeaders = useMemo(
    () => async () => {
      try {
        const { data } = await supabaseHub.auth.getSession();
        const token = data?.session?.access_token || '';
        return token ? { Authorization: `Bearer ${token}` } : {};
      } catch {
        return {};
      }
    },
    []
  );

  const repository = useMemo(
    () =>
      createRestProxyFinanceRepository({
        proxyBaseUrl: '/api/finance',
        appSlug: 'cloudbaud',
        workspaceId: detectedWorkspace || 'cloudbaud-main',
        companyDefaults: {
          name: isIndiaWorkspace ? 'CloudBaud India Books & Expenses' : 'CloudBaud Accounting & Ledger',
          state: 'Maharashtra',
          stateCode: '27',
        },
        getHeaders,
      }),
    [detectedWorkspace, isIndiaWorkspace, getHeaders]
  );

  const bankFeedClient = useMemo(
    () =>
      createBankFeedClient({
        endpoint: '/api/finance/bank-feeds',
        getAuthHeaders: getHeaders,
        defaultWorkspaceId: repository.workspaceId,
      }),
    [getHeaders, repository.workspaceId]
  );

  const loadDashboard = useCallback(
    async ({ forceRefresh = false } = {}) => {
      setLoading(true);
      setError('');
      try {
        const [booksRes, feedStatus, feedLines, coaRows, wsEntryRows, navRes] = await Promise.all([
          repository.loadBooks(),
          bankFeedClient.getStatus(repository.workspaceId).catch(() => null),
          bankFeedClient.getFeed({ workspaceId: repository.workspaceId }).catch(() => []),
          getChartOfAccounts().catch(() => []),
          listSpokeEntities('workspace_finance_entry', { limit: 300, forceRefresh }).catch(() => []),
          readNavContext({ workspaceSlug: detectedWorkspace || null, forceRefresh }).catch(() => null),
        ]);

        setBooksResult(booksRes || null);
        setBankStatus(feedStatus || null);
        setBankLines(Array.isArray(feedLines) ? feedLines : []);
        setUniversalCoa(Array.isArray(coaRows) ? coaRows : []);
        setWorkspaceEntries(Array.isArray(wsEntryRows) ? wsEntryRows : []);
        setNavItems(Array.isArray(navRes?.items) ? navRes.items : []);

        const now = new Date();
        setLastSyncedAt(now);
        const ledgerCount = booksRes?.books?.ledgers?.length || 0;
        const voucherCount = booksRes?.books?.vouchers?.length || 0;
        const lineCount = Array.isArray(feedLines) ? feedLines.length : 0;
        publishFooterStatus({
          state: 'synced',
          source: 'Accounting & Ledger',
          message: `Loaded ${ledgerCount.toLocaleString()} accounts, ${voucherCount.toLocaleString()} vouchers, ${lineCount.toLocaleString()} bank lines`,
          timestamp: formatTimeWithZone(now),
        });
      } catch (err) {
        const msg = err?.message || 'Unable to load Accounting & Ledger data.';
        setError(msg);
        publishFooterStatus({
          state: 'error',
          source: 'Accounting & Ledger',
          message: msg,
        });
      } finally {
        setLoading(false);
      }
    },
    [repository, bankFeedClient, detectedWorkspace]
  );

  useEffect(() => {
    void loadDashboard();
    const handleNavUpdate = () => {
      void loadDashboard({ forceRefresh: true });
    };
    window.addEventListener(NAV_UPDATED_EVENT, handleNavUpdate);
    return () => window.removeEventListener(NAV_UPDATED_EVENT, handleNavUpdate);
  }, [loadDashboard]);

  const books = booksResult?.books || null;
  const currency = currencyOverride || (isIndiaWorkspace || books?.company?.gstin ? 'INR' : 'USD');

  const metrics = useMemo(() => {
    const ledgers = books?.ledgers || [];
    const vouchers = books?.vouchers || [];
    const bal = balanceMap(ledgers, vouchers);
    const tb = trialBalance(ledgers, vouchers);
    const pl = profitAndLoss(ledgers, vouchers);
    const bs = balanceSheet(ledgers, vouchers);

    const cashAndBank = sumByGroup(ledgers, bal, ['Cash-in-hand', 'Bank Accounts']);
    const arTotal = sumByGroup(ledgers, bal, ['Sundry Debtors']);
    const apTotal = -sumByGroup(ledgers, bal, ['Sundry Creditors']);

    const linkedAccounts = Array.isArray(bankStatus?.accounts) ? bankStatus.accounts : [];
    const linkedBankBalance = linkedAccounts.reduce(
      (sum, acct) => sum + (Number.isFinite(Number(acct?.balanceCurrent)) ? Number(acct.balanceCurrent) : 0),
      0
    );
    const hasLinkedBalances = linkedAccounts.some((acct) => acct?.balanceCurrent != null);

    const ledgerById = new Map(ledgers.map((l) => [l.id, l]));
    const classStats = new Map(
      ACCOUNT_CLASSES.map((c) => [c.key, { ...c, count: 0, balance: 0 }])
    );

    for (const ledger of ledgers) {
      const cls = inferAccountType(ledger.group, ledger.name);
      const bucket = classStats.get(cls);
      if (!bucket) continue;
      bucket.count += 1;
      const rawBal = bal.get(ledger.id) || 0;
      const signedNatural =
        cls === 'liability' || cls === 'equity' || cls === 'income' ? -rawBal : rawBal;
      bucket.balance += Math.abs(signedNatural);
    }

    const accountMix = Array.from(classStats.values());
    const maxMixBalance = Math.max(1, ...accountMix.map((m) => m.balance));

    const monthBuckets = buildRecentMonths();
    const bucketMap = new Map(monthBuckets.map((m) => [m.key, m]));
    let voucherTrendHits = 0;

    for (const v of vouchers) {
      if (String(v?.status || 'posted').toLowerCase() === 'reversed') continue;
      const mk = monthKeyFromDate(v.date);
      const bucket = mk ? bucketMap.get(mk) : null;
      if (!bucket) continue;

      for (const entry of v.entries || []) {
        const ledger = ledgerById.get(entry.ledgerId);
        if (!ledger) continue;
        const cls = inferAccountType(ledger.group, ledger.name);
        if (cls === 'income') {
          const delta = Number(entry.credit || 0) - Number(entry.debit || 0);
          if (delta !== 0) {
            bucket.income += Math.max(0, delta);
            voucherTrendHits += 1;
          }
        } else if (cls === 'expense') {
          const delta = Number(entry.debit || 0) - Number(entry.credit || 0);
          if (delta !== 0) {
            bucket.expense += Math.max(0, delta);
            voucherTrendHits += 1;
          }
        }
      }
    }

    let trendSource = 'No posted transactions yet';
    if (voucherTrendHits > 0) {
      trendSource = 'Spoke ledger';
    } else if (workspaceEntries.length > 0) {
      let wsHits = 0;
      for (const entry of workspaceEntries) {
        const amt = Number(entry?.amount || 0);
        if (!Number.isFinite(amt) || amt <= 0) continue;
        const mk = monthKeyFromDate(entry.entry_date || entry.created_at);
        const bucket = mk ? bucketMap.get(mk) : null;
        if (!bucket) continue;
        if (String(entry.entry_type || '').toLowerCase() === 'revenue') {
          bucket.income += amt;
        } else {
          bucket.expense += amt;
        }
        wsHits += 1;
      }
      if (wsHits > 0) trendSource = 'Workspace finance entries';
    }

    const activeLines = bankLines.filter((line) => !line?.bankRemoved);
    const needsReviewLines = activeLines.filter((line) => line.reviewStatus === 'needs_review');
    const postedLines = activeLines.filter((line) => line.reviewStatus === 'posted');
    const excludedLines = activeLines.filter((line) => line.reviewStatus === 'excluded');
    const reviewDenominator = postedLines.length + needsReviewLines.length;
    const reconciliationPct =
      reviewDenominator > 0 ? Math.round((postedLines.length / reviewDenominator) * 100) : 0;

    const postedVoucherCount = vouchers.filter(
      (v) => String(v?.status || 'posted').toLowerCase() !== 'reversed'
    ).length;

    const marginPct = pl.totalIncome > 0 ? (pl.netProfit / pl.totalIncome) * 100 : 0;
    const hasPostings = tb.rows.length > 0 || vouchers.length > 0;
    const isBalanced = Math.abs(tb.difference) < 0.01;

    return {
      ledgers,
      vouchers,
      postedVoucherCount,
      tb,
      pl,
      bs,
      marginPct,
      hasPostings,
      isBalanced,
      cashAndBank,
      arTotal,
      apTotal,
      linkedAccounts,
      linkedBankBalance,
      hasLinkedBalances,
      accountMix,
      maxMixBalance,
      monthlySeries: monthBuckets,
      trendSource,
      activeLines,
      needsReviewLines,
      postedLines,
      excludedLines,
      reconciliationPct,
    };
  }, [books, bankStatus, bankLines, workspaceEntries]);

  const filteredVouchers = useMemo(() => {
    const q = voucherQuery.trim().toLowerCase();
    return [...metrics.vouchers]
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .filter((v) => {
        if (voucherTypeFilter !== 'All' && String(v.type || '') !== voucherTypeFilter) {
          return false;
        }
        if (!q) return true;
        const hay = [v.number, v.type, v.partyName, v.narration, v.refNo]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 8);
  }, [metrics.vouchers, voucherTypeFilter, voucherQuery]);

  const accountingModules = useMemo(() => {
    const accountingL2 = navItems.find(
      (n) =>
        Number(n.level) === 2 &&
        (n.nav_key === 'app_accounting' || String(n.slug || '').toLowerCase() === 'accounting')
    );
    const l2Keys = new Set(
      [accountingL2?.nav_key, accountingL2?.id, 'app_accounting'].filter(Boolean)
    );
    const liveL3s = navItems
      .filter((n) => Number(n.level) === 3 && l2Keys.has(n.parent_id))
      .sort((a, b) => Number(a.rank ?? 999) - Number(b.rank ?? 999));

    const liveByKey = new Map();
    for (const l3 of liveL3s) {
      const k = l3.nav_key || String(l3.slug || '').toLowerCase();
      liveByKey.set(k, l3);
      if (l3.slug) liveByKey.set(String(l3.slug).toLowerCase(), l3);
    }

    return DEFAULT_ACCOUNTING_MODULES.map((mod) => {
      const matchedL3 = liveByKey.get(mod.key) || liveByKey.get(mod.slug);
      const l3Keys = matchedL3
        ? new Set([matchedL3.nav_key, matchedL3.id].filter(Boolean))
        : new Set([mod.key]);
      const liveL4s = navItems
        .filter((n) => Number(n.level) === 4 && l3Keys.has(n.parent_id))
        .sort((a, b) => Number(a.rank ?? 999) - Number(b.rank ?? 999));

      const filters =
        liveL4s.length > 0
          ? liveL4s.map((f) => ({
              key: f.nav_key || f.id || f.slug,
              label: f.label || f.name,
              href: f.href || `${basePath}${mod.hrefSuffix}/${f.slug || ''}`,
            }))
          : mod.filters.map((f) => ({
              key: f.key,
              label: f.label,
              href: `${basePath}${f.hrefSuffix}`,
            }));

      return {
        ...mod,
        label: matchedL3?.label || mod.label,
        href: matchedL3?.href || `${basePath}${mod.hrefSuffix}`,
        filters,
      };
    });
  }, [navItems, basePath]);

  const handleSyncFeeds = async () => {
    const connections = bankStatus?.connections || [];
    if (syncingFeeds || isSysAdminOnly || connections.length === 0) return;
    setSyncingFeeds(true);
    setError('');
    try {
      const res = await bankFeedClient.sync({ workspaceId: repository.workspaceId });
      if (res?.errors?.length) {
        setError(res.errors.map((e) => e.message).join(' · '));
      }
      await loadDashboard({ forceRefresh: true });
    } catch (err) {
      setError(err?.message || 'Bank feed sync failed.');
    } finally {
      setSyncingFeeds(false);
    }
  };

  const connections = bankStatus?.connections || [];
  const activePoint =
    metrics.monthlySeries[hoveredMonthIdx] || metrics.monthlySeries[metrics.monthlySeries.length - 1];
  const maxChartVal = Math.max(
    currency === 'INR' ? 10000 : 1000,
    ...metrics.monthlySeries.flatMap((m) => [m.income, m.expense])
  );
  const activeNet = (activePoint?.income || 0) - (activePoint?.expense || 0);
  const chartTop = 14;
  const chartHeight = 128;
  const baselineY = chartTop + chartHeight;
  const leftPad = 56;
  const groupWidth = 66;

  const coaCount = metrics.ledgers.length > 0 ? metrics.ledgers.length : universalCoa.length;

  return (
    <div
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
      style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
    >
      {/* Top Command Strip */}
      <div
        className="px-4 py-2.5 border-b al-hairline flex flex-wrap items-center justify-between gap-2.5 shrink-0"
        style={{ background: 'var(--bg-surface)' }}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Landmark className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            <h1
              className="text-base font-semibold tracking-tight truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              Accounting &amp; Ledger
            </h1>
          </div>

          <span className="px-2 py-0.5 rounded-full text-xs font-medium al-tag-muted truncate max-w-[240px]">
            {books?.company?.name || 'CloudBaud Books'}
            {books?.company?.fy ? ` · FY ${books.company.fy}` : ''}
          </span>

          <span
            className={`px-2 py-0.5 rounded-full text-xs font-medium inline-flex items-center gap-1 ${
              !metrics.hasPostings
                ? 'al-tag-muted'
                : metrics.isBalanced
                  ? 'al-tag-ok'
                  : 'al-tag-error'
            }`}
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>
              {!metrics.hasPostings
                ? 'No postings yet'
                : metrics.isBalanced
                  ? 'Trial balance matched'
                  : `Out of balance (${formatCurrency(metrics.tb.difference, currency)})`}
            </span>
          </span>

          {booksResult ? (
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                booksResult.source === 'spoke-finance' ? 'al-tag-ok' : 'al-tag-warn'
              }`}
            >
              {booksResult.source === 'spoke-finance' ? 'Spoke DB' : 'Local Fallback'}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            className="inline-flex rounded-md p-0.5 border al-hairline"
            style={{ background: 'var(--bg-primary)' }}
            role="group"
            aria-label="Display currency"
          >
            {['USD', 'INR'].map((code) => {
              const active = currency === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCurrencyOverride(code)}
                  className="px-2 py-0.5 rounded text-xs font-medium cursor-pointer transition-colors"
                  style={
                    active
                      ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {code}
                </button>
              );
            })}
          </div>

          <span className="text-xs font-mono hidden lg:inline" style={{ color: 'var(--text-muted)' }}>
            Synced {formatTimeWithZone(lastSyncedAt)}
          </span>

          <button
            type="button"
            onClick={() => void loadDashboard({ forceRefresh: true })}
            disabled={loading}
            className="al-ghost-btn h-7 px-2.5 rounded-md text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <Link
            to={`${basePath}/accounting/reconciliation`}
            className="al-ghost-btn h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Bank feeds</span>
          </Link>

          <Link
            to={`${basePath}/accounting/expenses`}
            className="al-ghost-btn h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Record expense</span>
          </Link>
          <Link
            to={`${basePath}/synolic-in`}
            className="h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <IndianRupee className="w-3.5 h-3.5" />
            <span>CloudBaud India (Synolic.in)</span>
          </Link>

          <Link
            to={`${basePath}/accounting/journal`}
            className="h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 hover:opacity-90"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Post voucher</span>
          </Link>
        </div>
      </div>

      {error || booksResult?.notice ? (
        <div
          className="px-4 py-2 border-b al-hairline text-xs flex items-center justify-between gap-2 shrink-0 al-tag-warn"
          role="status"
        >
          <span>{error || booksResult?.notice}</span>
          {error ? (
            <button type="button" onClick={() => setError('')} className="underline cursor-pointer">
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Container-Responsive Dashboard Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 al-canvas">
        <div className="max-w-6xl mx-auto space-y-5">
          {/* Row 1: 4 Executive KPI Cards */}
          <section className="al-kpi-grid" aria-label="Accounting key metrics">
            <Link
              to={`${basePath}/accounting/reconciliation`}
              className="al-surface-hover rounded-xl p-4 flex flex-col justify-between gap-2 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                  Cash &amp; Bank Position
                </span>
                <Wallet className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
              </div>
              <div
                className="text-2xl font-semibold tracking-tight tabular-nums"
                style={{ color: 'var(--text-primary)' }}
              >
                {loading && !books ? '—' : formatCurrency(metrics.cashAndBank, currency)}
              </div>
              <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {metrics.hasLinkedBalances
                  ? `${metrics.linkedAccounts.length} linked bank accounts (${formatCurrency(metrics.linkedBankBalance, currency)})`
                  : `${connections.length} bank feed${connections.length === 1 ? '' : 's'} connected`}
              </div>
            </Link>

            <Link
              to={`${basePath}/accounting/ledger/profit-loss`}
              className="al-surface-hover rounded-xl p-4 flex flex-col justify-between gap-2 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                  Net Income (YTD)
                </span>
                {metrics.pl.netProfit >= 0 ? (
                  <ArrowUpRight className="w-4 h-4 shrink-0" style={{ color: 'rgb(var(--tw-status-ok))' }} />
                ) : (
                  <ArrowDownRight className="w-4 h-4 shrink-0" style={{ color: 'rgb(var(--tw-status-warn))' }} />
                )}
              </div>
              <div
                className="text-2xl font-semibold tracking-tight tabular-nums"
                style={{ color: 'var(--text-primary)' }}
              >
                {loading && !books ? '—' : formatCurrency(metrics.pl.netProfit, currency)}
              </div>
              <div className="text-xs truncate tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Income {formatCurrency(metrics.pl.totalIncome, currency, { compact: true })} · Expenses{' '}
                {formatCurrency(metrics.pl.totalExpenses, currency, { compact: true })}
              </div>
            </Link>

            <Link
              to={`${basePath}/accounting/ar`}
              className="al-surface-hover rounded-xl p-4 flex flex-col justify-between gap-2 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                  Receivables &amp; Payables
                </span>
                <FileSpreadsheet className="w-4 h-4 shrink-0" style={{ color: 'rgb(var(--tw-status-info))' }} />
              </div>
              <div
                className="text-2xl font-semibold tracking-tight tabular-nums"
                style={{ color: 'var(--text-primary)' }}
              >
                {loading && !books ? '—' : formatCurrency(metrics.arTotal, currency)}
              </div>
              <div className="text-xs truncate tabular-nums" style={{ color: 'var(--text-muted)' }}>
                AR {formatCurrency(metrics.arTotal, currency, { compact: true })} · AP{' '}
                {formatCurrency(metrics.apTotal, currency, { compact: true })}
              </div>
            </Link>

            <Link
              to={`${basePath}/accounting/ledger/chart-of-accounts`}
              className="al-surface-hover rounded-xl p-4 flex flex-col justify-between gap-2 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                  Ledger &amp; Reco Health
                </span>
                <Scale className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
              </div>
              <div
                className="text-2xl font-semibold tracking-tight tabular-nums"
                style={{ color: 'var(--text-primary)' }}
              >
                {loading && !books ? '—' : coaCount.toLocaleString()}
              </div>
              <div className="text-xs truncate tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {metrics.postedVoucherCount.toLocaleString()} posted vouchers ·{' '}
                {metrics.needsReviewLines.length.toLocaleString()} unmatched bank lines
              </div>
            </Link>
          </section>

          {/* Row 2: Visual Analytics Row (7fr / 5fr) */}
          <section className="al-analytics-grid items-stretch">
            {/* Left (7fr): 6-Month Income vs Expense Trend */}
            <div className="al-surface rounded-xl p-4 flex flex-col justify-between gap-3 min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Income vs. Expense · {metrics.trendSource}
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1 mt-1">
                    <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {activePoint?.fullLabel}
                    </span>
                    <span className="text-xs tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      Income <strong>{formatCurrency(activePoint?.income || 0, currency)}</strong>
                    </span>
                    <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      Expense{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {formatCurrency(activePoint?.expense || 0, currency)}
                      </strong>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium tabular-nums ${
                        activeNet >= 0 ? 'al-tag-ok' : 'al-tag-warn'
                      }`}
                    >
                      Net {activeNet >= 0 ? '+' : ''}
                      {formatCurrency(activeNet, currency)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: 'var(--accent)' }} />
                    Income
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ background: 'rgb(var(--tw-status-info))' }}
                    />
                    Expense
                  </span>
                </div>
              </div>

              <div className="w-full overflow-x-auto">
                <svg viewBox="0 0 468 174" className="w-full h-44" role="img" aria-label="6-month income vs expense trend">
                  {[
                    { label: formatCurrency(maxChartVal, currency, { compact: true }), y: chartTop },
                    {
                      label: formatCurrency(maxChartVal / 2, currency, { compact: true }),
                      y: chartTop + chartHeight / 2,
                    },
                    { label: currency === 'INR' ? '₹0' : '$0', y: baselineY },
                  ].map((g) => (
                    <g key={g.y}>
                      <text x="2" y={g.y + 4} fill="var(--text-muted)" fontSize={11} className="tabular-nums">
                        {g.label}
                      </text>
                      <line
                        x1={leftPad}
                        y1={g.y}
                        x2={460}
                        y2={g.y}
                        stroke="var(--border)"
                        strokeOpacity={0.5}
                        strokeWidth={1}
                        strokeDasharray={g.y === baselineY ? undefined : '3 3'}
                      />
                    </g>
                  ))}

                  {metrics.monthlySeries.map((pt, idx) => {
                    const gx = leftPad + 12 + idx * groupWidth;
                    const incH = Math.max(
                      pt.income > 0 ? 4 : 0,
                      Math.round((pt.income / maxChartVal) * chartHeight)
                    );
                    const expH = Math.max(
                      pt.expense > 0 ? 4 : 0,
                      Math.round((pt.expense / maxChartVal) * chartHeight)
                    );
                    const isSelected = hoveredMonthIdx === idx;
                    return (
                      <g
                        key={pt.key}
                        onMouseEnter={() => setHoveredMonthIdx(idx)}
                        onClick={() => setHoveredMonthIdx(idx)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={gx - 8}
                          y={chartTop}
                          width={groupWidth - 8}
                          height={chartHeight + 24}
                          rx={6}
                          fill="var(--text-primary)"
                          fillOpacity={isSelected ? 0.045 : 0}
                        />
                        <rect
                          x={gx}
                          y={baselineY - incH}
                          width={18}
                          height={incH}
                          rx={4}
                          fill="var(--accent)"
                          fillOpacity={isSelected ? 1 : 0.85}
                        />
                        <rect
                          x={gx + 22}
                          y={baselineY - expH}
                          width={18}
                          height={expH}
                          rx={4}
                          fill="rgb(var(--tw-status-info))"
                          fillOpacity={isSelected ? 1 : 0.85}
                        />
                        <text
                          x={gx + 20}
                          y={baselineY + 18}
                          textAnchor="middle"
                          fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                          fontWeight={isSelected ? 600 : 400}
                          fontSize={11}
                        >
                          {pt.shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Right (5fr): Chart of Accounts & Trial Balance Integrity */}
            <div className="al-surface rounded-xl p-4 flex flex-col justify-between gap-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Account Mix &amp; Trial Balance
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {coaCount.toLocaleString()} accounts across 5 ledger classes
                  </p>
                </div>
                <Link
                  to={`${basePath}/accounting/ledger/chart-of-accounts`}
                  className="text-xs font-medium hover:underline shrink-0"
                  style={{ color: 'var(--accent)' }}
                >
                  View COA →
                </Link>
              </div>

              <div className="space-y-2.5">
                {metrics.accountMix.map((item) => {
                  const pct =
                    item.balance > 0
                      ? Math.max(4, Math.round((item.balance / metrics.maxMixBalance) * 100))
                      : 0;
                  return (
                    <div key={item.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                          {item.label}{' '}
                          <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                            ({item.count.toLocaleString()})
                          </span>
                        </span>
                        <span className="tabular-nums shrink-0" style={{ color: 'var(--text-primary)' }}>
                          {formatCurrency(item.balance, currency)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full al-progress-track overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, background: item.colorVar }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t al-hairline space-y-2">
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>Total debits</div>
                    <div className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {formatCurrency(metrics.tb.totalDebit, currency)}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>Total credits</div>
                    <div className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {formatCurrency(metrics.tb.totalCredit, currency)}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>Difference</div>
                    <div
                      className="font-semibold tabular-nums"
                      style={{
                        color: metrics.isBalanced
                          ? 'rgb(var(--tw-status-ok))'
                          : 'rgb(var(--tw-status-error))',
                      }}
                    >
                      {formatCurrency(metrics.tb.difference, currency)}
                    </div>
                  </div>
                </div>
                <Link
                  to={`${basePath}/accounting/close`}
                  className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  <span>Open Financial Statements</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </section>

          {/* Row 3: Operational Workqueues */}
          <section className="al-workqueue-grid items-start">
            {/* Left: Recent Journal Entries & Vouchers */}
            <div className="al-surface rounded-xl p-4 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Recent Journal Entries &amp; Vouchers
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {metrics.vouchers.length.toLocaleString()} total postings in Spoke ledger
                  </p>
                </div>
                <Link
                  to={`${basePath}/accounting/journal`}
                  className="text-xs font-medium hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  + New voucher
                </Link>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 overflow-x-auto whitespace-nowrap">
                  {VOUCHER_FILTERS.map((type) => {
                    const active = voucherTypeFilter === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setVoucherTypeFilter(type)}
                        className="px-2 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors"
                        style={
                          active
                            ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                            : { color: 'var(--text-muted)' }
                        }
                      >
                        {type}
                      </button>
                    );
                  })}
                </div>

                <div className="relative flex-1 min-w-[160px] max-w-[220px]">
                  <Search
                    className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    type="text"
                    value={voucherQuery}
                    onChange={(e) => setVoucherQuery(e.target.value)}
                    placeholder="Filter number or party..."
                    aria-label="Filter journal entries"
                    className="w-full h-7 pl-7 pr-2 rounded-md border text-xs"
                    style={{
                      background: 'var(--bg-primary)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>

              {filteredVouchers.length > 0 ? (
                <div>
                  {filteredVouchers.map((v) => {
                    const reversed = String(v.status || 'posted').toLowerCase() === 'reversed';
                    const amt = voucherTotalAmount(v);
                    return (
                      <div
                        key={v.id}
                        className="al-row-divider al-row-hover py-2.5 px-2 rounded-md flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="text-xs font-mono shrink-0"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {v.date || '—'}
                            </span>
                            <span
                              className="text-xs font-medium truncate"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {v.number || 'Draft'}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-xs font-medium al-tag-accent shrink-0">
                              {v.type || 'Journal'}
                            </span>
                          </div>
                          <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                            {v.partyName || v.narration || 'General ledger entry'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                              reversed ? 'al-tag-warn' : 'al-tag-ok'
                            }`}
                          >
                            {reversed ? 'Reversed' : 'Posted'}
                          </span>
                          <span
                            className="text-xs font-semibold tabular-nums"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {formatCurrency(amt, currency)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-6 px-3 text-center space-y-3 border border-dashed al-hairline rounded-lg">
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {metrics.vouchers.length === 0
                      ? 'No journal vouchers posted in Spoke finance yet.'
                      : 'No vouchers match the current filter.'}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Link
                      to={`${basePath}/accounting/journal`}
                      className="px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1"
                      style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Post first voucher</span>
                    </Link>
                    <Link
                      to={`${basePath}/accounting/tally`}
                      className="al-ghost-btn px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Import Tally XML</span>
                    </Link>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t al-hairline flex items-center justify-between text-xs">
                <Link
                  to={`${basePath}/accounting/bookkeeping`}
                  className="font-medium hover:underline inline-flex items-center gap-1"
                  style={{ color: 'var(--accent)' }}
                >
                  <span>Open full journal &amp; bookkeeping</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to={`${basePath}/accounting/expenses`}
                  className="hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Expenses view
                </Link>
              </div>
            </div>

            {/* Right: Bank Feeds & Reconciliation Queue */}
            <div className="al-surface rounded-xl p-4 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Bank Feeds &amp; Reconciliation Queue
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {connections.length.toLocaleString()} connected institution
                    {connections.length === 1 ? '' : 's'} ·{' '}
                    {metrics.needsReviewLines.length.toLocaleString()} unmatched
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSyncFeeds()}
                  disabled={syncingFeeds || isSysAdminOnly || connections.length === 0}
                  className="al-ghost-btn h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingFeeds ? 'animate-spin' : ''}`} />
                  <span>{syncingFeeds ? 'Syncing...' : 'Sync feeds'}</span>
                </button>
              </div>

              {/* Reconciliation Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: 'var(--text-muted)' }}>Statement line matching</span>
                  <span className="font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {metrics.postedLines.length.toLocaleString()} matched ·{' '}
                    {metrics.needsReviewLines.length.toLocaleString()} to review (
                    {metrics.reconciliationPct.toLocaleString()}%)
                  </span>
                </div>
                <div className="h-1.5 rounded-full al-progress-track overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${metrics.reconciliationPct}%`,
                      background: 'rgb(var(--tw-status-ok))',
                    }}
                  />
                </div>
              </div>

              {/* Connected Accounts Mini-List */}
              {metrics.linkedAccounts.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Linked bank accounts
                  </div>
                  <div className="rounded-lg border al-hairline divide-y divide-[var(--border)]/40">
                    {metrics.linkedAccounts.slice(0, 3).map((acct) => {
                      const conn = connections.find((c) => c.id === acct.connectionId);
                      const badge = syncStatusBadge(conn?.syncStatus || 'active');
                      return (
                        <div
                          key={acct.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Building2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                            <div className="min-w-0">
                              <div className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                                {acct.institutionName} · {acct.name}
                                {acct.mask ? ` ••••${acct.mask}` : ''}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                              {acct.balanceCurrent != null
                                ? formatCurrency(acct.balanceCurrent, acct.currency || currency)
                                : '—'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Unmatched Lines Queue */}
              {metrics.needsReviewLines.length > 0 ? (
                <div>
                  <div className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                    Lines awaiting review
                  </div>
                  {metrics.needsReviewLines.slice(0, 5).map((line) => (
                    <div
                      key={line.id}
                      className="al-row-divider al-row-hover py-2 px-2 rounded-md flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                            {line.date}
                          </span>
                          <span className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                            {line.merchantName || line.name}
                          </span>
                        </div>
                        <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                          Suggested: {line.suggestedCategory || line.suggestedGroup || 'Uncategorized'}
                        </div>
                      </div>
                      <span
                        className="text-xs font-semibold tabular-nums shrink-0"
                        style={{
                          color:
                            Number(line.amount) >= 0
                              ? 'rgb(var(--tw-status-ok))'
                              : 'var(--text-primary)',
                        }}
                      >
                        {Number(line.amount) >= 0 ? '+' : ''}
                        {formatCurrency(line.amount, line.currency || currency)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-5 px-3 text-center space-y-2.5 border border-dashed al-hairline rounded-lg">
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {connections.length === 0
                      ? 'No live bank feeds connected yet. Link a Plaid feed or import a statement CSV.'
                      : 'All synced bank statement lines are reconciled.'}
                  </div>
                  <Link
                    to={`${basePath}/accounting/reconciliation`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    <span>
                      {connections.length === 0
                        ? 'Connect bank or import statement'
                        : 'Open Bank Reconciliation'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}

              <div className="pt-2 border-t al-hairline flex items-center justify-between text-xs">
                <Link
                  to={`${basePath}/accounting/reconciliation`}
                  className="font-medium hover:underline inline-flex items-center gap-1"
                  style={{ color: 'var(--accent)' }}
                >
                  <span>Review &amp; match in Reconciliation</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {metrics.excludedLines.length.toLocaleString()} excluded
                </span>
              </div>
            </div>
          </section>

          {/* Row 4: Accounting & Ledger Modules Directory */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Layers className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Accounting &amp; Ledger Workbenches
                </h2>
              </div>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Quick navigation to all L3 modules and L4 filters
              </span>
            </div>

            <div className="al-modules-grid">
              {accountingModules.map((mod) => {
                const Icon = mod.icon;
                return (
                  <div key={mod.key} className="al-surface rounded-xl p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <Link
                        to={mod.href}
                        className="flex items-center justify-between gap-2 group"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                            style={{ background: 'var(--bg-secondary)' }}
                          >
                            <Icon className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                          </div>
                          <span
                            className="text-sm font-semibold truncate group-hover:underline"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {mod.label}
                          </span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                      </Link>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {mod.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-2 border-t al-hairline">
                      {mod.filters.map((f) => (
                        <Link
                          key={f.key}
                          to={f.href}
                          className="al-ghost-btn px-2 py-0.5 rounded-md text-xs font-medium"
                        >
                          {f.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Utility Strip for Specialized Views */}
            <div className="al-surface rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Specialized tools
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { label: 'AR Ageing', path: `${basePath}/accounting/ar` },
                  { label: 'AP Ageing', path: `${basePath}/accounting/ap` },
                  { label: 'Statements & Close', path: `${basePath}/accounting/close` },
                  { label: 'Tally XML Import', path: `${basePath}/accounting/tally` },
                  { label: 'CA AI Skills', path: `${basePath}/accounting/agents`, icon: Sparkles },
                  { label: 'Standalone COA', path: `${basePath}/standalone/accounting` },
                ].map((tool) => {
                  const ToolIcon = tool.icon;
                  return (
                    <Link
                      key={tool.path}
                      to={tool.path}
                      className="al-ghost-btn px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      {ToolIcon ? <ToolIcon className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} /> : null}
                      <span>{tool.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
