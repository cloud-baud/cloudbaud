import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Download,
  DollarSign,
  FileSpreadsheet,
  Globe,
  Milestone,
  Plus,
  RefreshCw,
  Repeat,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { formatTimeWithZone } from 'synolic.core/footer';
import { useAuth } from '@/shared/contexts/AuthContext';
import {
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

const REVENUE_CATEGORIES = [
  'Development Installment ($19,557.50)',
  'Tuition Revenue Share (80%)',
  'ETPL / Workforce Funding',
  'Outside Curriculum Sale',
  'Other Revenue',
];

const EXPENSE_CATEGORIES = [
  'Software & Subscriptions',
  'Instructors & Mentors',
  'Classroom & Venue',
  'Marketing & Outreach',
  'ETPL & Compliance',
  'Operations & Admin',
];

const C6951_DEV_CAP = 78230;
const C6951_REV_SHARE_CAP = 80000;
const C6951_TOTAL_CAP = 158230;

function formatMoney(n) {
  const num = Number(n || 0);
  const abs = Math.abs(num).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-$${abs}` : `$${abs}`;
}

function monthKeyOf(dateStr) {
  const s = String(dateStr || '').trim();
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  return new Date().toISOString().slice(0, 7);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function downloadCsv(filename, header, rows) {
  const csv = [header, ...rows]
    .map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function resolveTabFromPath(pathname) {
  const p = String(pathname || '').toLowerCase();
  if (p.includes('/subscriptions')) return 'subscriptions';
  if (p.includes('/invoices')) return 'milestones';
  return 'overview';
}

export default function WorkspaceFinanceDashboard({ workspaceSlug: propWorkspaceSlug = '' } = {}) {
  const { workspaceSlug: urlWorkspaceSlug } = useParams();
  const location = useLocation();
  const { viewAs, effectiveRoles } = useAuth();
  const [workspaces, setWorkspaces] = useState([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState(
    () => String(propWorkspaceSlug || urlWorkspaceSlug || viewAs?.workspace || '').trim().toLowerCase()
  );
  const [entries, setEntries] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [milestones, setMilestones] = useState([]);
  const [tuitionClasses, setTuitionClasses] = useState([]);
  const [outsideSales, setOutsideSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [syncedAt, setSyncedAt] = useState(null);
  const [activeTab, setActiveTab] = useState(() => resolveTabFromPath(location.pathname));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setActiveTab(resolveTabFromPath(location.pathname));
  }, [location.pathname]);

  const [entryForm, setEntryForm] = useState({
    entry_type: 'revenue',
    amount: '',
    category: REVENUE_CATEGORIES[0],
    description: '',
    entry_date: todayIso(),
    status: 'paid',
  });

  const [subForm, setSubForm] = useState({
    name: '',
    amount: '',
    cadence: 'monthly',
    renewal_date: todayIso(),
    procured_by: 'Seattle Colleges (Purchaser)',
  });

  const [tuitionForm, setTuitionForm] = useState({
    class_title: '',
    quarter: '2027-Q2',
    tuition_collected: '',
    refunds: '0',
    instructor_costs: '',
  });

  const [saleForm, setSaleForm] = useState({
    buyer: '',
    description: '',
    gross_revenue: '',
    sale_date: todayIso(),
    quarter: '2027-Q2',
  });

  const activeWorkspaceSlug = String(
    propWorkspaceSlug || urlWorkspaceSlug || viewAs?.workspace || selectedWorkspace || workspaces[0]?.slug || ''
  ).trim().toLowerCase();
  const activeWorkspaceObj = useMemo(
    () => workspaces.find((w) => w.slug === activeWorkspaceSlug) || null,
    [workspaces, activeWorkspaceSlug]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const wsList = await listSpokeEntities('workspace', { limit: 100 });
      const cleanWs = Array.isArray(wsList) ? wsList : [];
      setWorkspaces(cleanWs);

      const targetWs = String(
        propWorkspaceSlug || urlWorkspaceSlug || viewAs?.workspace || selectedWorkspace || cleanWs[0]?.slug || ''
      ).trim().toLowerCase();
      if (!selectedWorkspace && targetWs) setSelectedWorkspace(targetWs);

      if (!targetWs) {
        setEntries([]);
        setSubscriptions([]);
        setMilestones([]);
        setTuitionClasses([]);
        setOutsideSales([]);
        return;
      }

      const filters = { workspace_slug: targetWs };
      const [entryRows, subRows, msRows, tuitionRows, saleRows] = await Promise.all([
        listSpokeEntities('workspace_finance_entry', { limit: 500, filters }),
        listSpokeEntities('workspace_subscription', { limit: 200, filters }),
        listSpokeEntities('c6951_milestone', { limit: 20, filters }),
        listSpokeEntities('c6951_tuition_share', { limit: 200, filters }),
        listSpokeEntities('c6951_outside_sale', { limit: 200, filters }),
      ]);
      setEntries(Array.isArray(entryRows) ? entryRows : []);
      setSubscriptions(Array.isArray(subRows) ? subRows : []);
      setMilestones(
        (Array.isArray(msRows) ? msRows : []).sort(
          (a, b) => Number(a.order || 99) - Number(b.order || 99)
        )
      );
      setTuitionClasses(Array.isArray(tuitionRows) ? tuitionRows : []);
      setOutsideSales(Array.isArray(saleRows) ? saleRows : []);
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setError(err?.message || 'Failed to load workspace finance data');
    } finally {
      setLoading(false);
    }
  }, [propWorkspaceSlug, urlWorkspaceSlug, viewAs?.workspace, selectedWorkspace]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const metrics = useMemo(() => {
    let totalRevenue = 0;
    let totalExpenses = 0;
    const byMonth = new Map();
    const expenseByCategory = new Map();

    for (const e of entries) {
      const amt = Number(e.amount || 0);
      if (!Number.isFinite(amt)) continue;
      const mk = monthKeyOf(e.entry_date || e.created_at);
      const bucket = byMonth.get(mk) || { month: mk, revenue: 0, expense: 0 };
      if (e.entry_type === 'revenue') {
        totalRevenue += amt;
        bucket.revenue += amt;
      } else {
        totalExpenses += amt;
        bucket.expense += amt;
        const cat = String(e.category || 'Operations & Admin');
        expenseByCategory.set(cat, (expenseByCategory.get(cat) || 0) + amt);
      }
      byMonth.set(mk, bucket);
    }

    const devAccepted = milestones
      .filter((m) => m.demo_accepted && m.report_submitted)
      .reduce((sum, m) => sum + Number(m.installment_amount || 0), 0);

    let tuitionGross = 0;
    let tuitionContractor80 = 0;
    let tuitionCollege20 = 0;
    for (const c of tuitionClasses) {
      const net = Math.max(
        0,
        Number(c.tuition_collected || 0) - Number(c.refunds || 0) - Number(c.instructor_costs || 0)
      );
      tuitionGross += Number(c.tuition_collected || 0);
      tuitionContractor80 += net * 0.8;
      tuitionCollege20 += net * 0.2;
    }
    const cappedContractor80 = Math.min(C6951_REV_SHARE_CAP, tuitionContractor80);

    const outsideGross = outsideSales.reduce((s, x) => s + Number(x.gross_revenue || 0), 0);
    const outsideRoyalty20 = outsideGross * 0.2;

    const activeSubs = subscriptions.filter((s) => (s.status || 'active') === 'active');
    const monthlyBurn = activeSubs.reduce(
      (s, x) => s + (x.cadence === 'annual' ? Number(x.amount || 0) / 12 : Number(x.amount || 0)),
      0
    );

    const contractEarned = devAccepted + cappedContractor80;
    const netProfit = totalRevenue - totalExpenses;
    const marginPct = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

    const monthlySeries = Array.from(byMonth.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6);
    const maxMonthlyVal = Math.max(1, ...monthlySeries.flatMap((m) => [m.revenue, m.expense]));
    const categoryBreakdown = Array.from(expenseByCategory.entries())
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);

    return {
      totalRevenue,
      totalExpenses,
      netProfit,
      marginPct,
      devAccepted,
      devRemaining: Math.max(0, C6951_DEV_CAP - devAccepted),
      tuitionGross,
      tuitionContractor80: cappedContractor80,
      tuitionCollege20,
      revShareRemaining: Math.max(0, C6951_REV_SHARE_CAP - cappedContractor80),
      contractEarned,
      contractRemaining: Math.max(0, C6951_TOTAL_CAP - contractEarned),
      outsideGross,
      outsideRoyalty20,
      monthlyBurn,
      activeSubCount: activeSubs.length,
      monthlySeries,
      maxMonthlyVal,
      categoryBreakdown,
    };
  }, [entries, milestones, tuitionClasses, outsideSales, subscriptions]);

  const handleToggleMilestone = async (m, field) => {
    try {
      await updateSpokeEntity(m.id, 'c6951_milestone', { [field]: !m[field] });
      await loadData();
    } catch (err) {
      setError(err?.message || 'Failed to update milestone');
    }
  };

  const handleAddEntry = async (e) => {
    e.preventDefault();
    const amt = Number(entryForm.amount);
    if (!activeWorkspaceSlug || !Number.isFinite(amt) || amt <= 0 || !entryForm.description.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await saveSpokeEntity(
        'workspace_finance_entry',
        {
          workspace_slug: activeWorkspaceSlug,
          entry_type: entryForm.entry_type,
          amount: amt,
          category: entryForm.category,
          description: entryForm.description.trim(),
          entry_date: entryForm.entry_date || todayIso(),
          status: entryForm.status,
        },
        { name: entryForm.description.trim() }
      );
      setEntryForm((p) => ({ ...p, amount: '', description: '' }));
      await loadData();
    } catch (err) {
      setError(err?.message || 'Failed to save entry');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTuitionClass = async (e) => {
    e.preventDefault();
    if (!activeWorkspaceSlug || !tuitionForm.class_title.trim()) return;
    const collected = Number(tuitionForm.tuition_collected || 0);
    const refunds = Number(tuitionForm.refunds || 0);
    const instCost = Number(tuitionForm.instructor_costs || 0);
    const net = Math.max(0, collected - refunds - instCost);
    setSaving(true);
    setError(null);
    try {
      await saveSpokeEntity(
        'c6951_tuition_share',
        {
          workspace_slug: activeWorkspaceSlug,
          contract_number: 'C6951',
          class_title: tuitionForm.class_title.trim(),
          quarter: tuitionForm.quarter,
          tuition_collected: collected,
          refunds,
          instructor_costs: instCost,
          net_base: net,
          cloudbaud_80: Number((net * 0.8).toFixed(2)),
          college_20: Number((net * 0.2).toFixed(2)),
        },
        { name: tuitionForm.class_title.trim() }
      );
      setTuitionForm((p) => ({ ...p, class_title: '', tuition_collected: '', refunds: '0', instructor_costs: '' }));
      await loadData();
    } catch (err) {
      setError(err?.message || 'Failed to save class tuition share');
    } finally {
      setSaving(false);
    }
  };

  const handleAddOutsideSale = async (e) => {
    e.preventDefault();
    const gross = Number(saleForm.gross_revenue || 0);
    if (!activeWorkspaceSlug || !saleForm.buyer.trim() || !Number.isFinite(gross) || gross <= 0) return;
    setSaving(true);
    setError(null);
    try {
      await saveSpokeEntity(
        'c6951_outside_sale',
        {
          workspace_slug: activeWorkspaceSlug,
          contract_number: 'C6951',
          buyer: saleForm.buyer.trim(),
          description: saleForm.description.trim() || 'Phase 1 curriculum / lab license',
          gross_revenue: gross,
          royalty_20: Number((gross * 0.2).toFixed(2)),
          sale_date: saleForm.sale_date || todayIso(),
          quarter: saleForm.quarter,
        },
        { name: `${saleForm.buyer.trim()} (${saleForm.quarter})` }
      );
      setSaleForm((p) => ({ ...p, buyer: '', description: '', gross_revenue: '' }));
      await loadData();
    } catch (err) {
      setError(err?.message || 'Failed to save outside sale');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubscription = async (e) => {
    e.preventDefault();
    const amt = Number(subForm.amount);
    if (!activeWorkspaceSlug || !subForm.name.trim() || !Number.isFinite(amt) || amt <= 0) return;
    setSaving(true);
    setError(null);
    try {
      await saveSpokeEntity(
        'workspace_subscription',
        {
          workspace_slug: activeWorkspaceSlug,
          name: subForm.name.trim(),
          amount: amt,
          cadence: subForm.cadence,
          renewal_date: subForm.renewal_date || todayIso(),
          procured_by: subForm.procured_by,
          status: 'active',
        },
        { name: subForm.name.trim() }
      );
      setSubForm((p) => ({ ...p, name: '', amount: '' }));
      await loadData();
    } catch (err) {
      setError(err?.message || 'Failed to save subscription');
    } finally {
      setSaving(false);
    }
  };

  const categoriesForType = entryForm.entry_type === 'revenue' ? REVENUE_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-primary)' }}>
      {/* Header */}
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Wallet className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                Program Finance · Contract C6951
              </h1>
              {activeWorkspaceObj && (
                <span
                  className="px-1.5 py-0.5 rounded text-xs font-mono"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {activeWorkspaceObj.name || activeWorkspaceObj.slug}
                </span>
              )}
            </div>
            <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              Workspace-scoped program ledger (isolated from CloudBaud corporate finance) · Cap $158,230 ($78,230 dev + $80,000 80/20 share)
              {syncedAt ? ` · synced ${formatTimeWithZone(syncedAt)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'milestones', label: `Dev Fee (${milestones.length.toLocaleString()})` },
            { id: 'tuition', label: `80/20 Tuition (${tuitionClasses.length.toLocaleString()})` },
            { id: 'royalties', label: `Outside Sales 20% (${outsideSales.length.toLocaleString()})` },
            { id: 'subscriptions', label: `Subscriptions (${subscriptions.length.toLocaleString()})` },
          ].map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="h-7 px-2.5 rounded border text-xs cursor-pointer whitespace-nowrap"
                style={
                  selected
                    ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                    : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }
                }
              >
                {tab.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="h-7 px-2.5 rounded border text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
        {error && (
          <div
            className="px-3 py-2 rounded border select-text"
            style={{ borderColor: 'var(--status-error)', color: 'var(--status-error)', background: 'var(--bg-surface)' }}
          >
            {error}
          </div>
        )}

        {/* Executive C6951 KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded border space-y-1.5" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between">
              <span style={{ color: 'var(--text-muted)' }}>C6951 Dev Fee ($78,230 cap)</span>
              <Milestone className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            </div>
            <div className="text-lg font-semibold font-mono" style={{ color: 'var(--text-primary)' }}>
              {formatMoney(metrics.devAccepted)}
            </div>
            <div style={{ color: 'var(--text-muted)' }}>
              Remaining {formatMoney(metrics.devRemaining)} · 4 × $19,557.50
            </div>
          </div>

          <div className="p-3.5 rounded border space-y-1.5" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between">
              <span style={{ color: 'var(--text-muted)' }}>80/20 Tuition Share ($80k cap)</span>
              <ArrowUpRight className="w-4 h-4" style={{ color: 'var(--status-ok)' }} />
            </div>
            <div className="text-lg font-semibold font-mono" style={{ color: 'var(--text-primary)' }}>
              {formatMoney(metrics.tuitionContractor80)}
            </div>
            <div style={{ color: 'var(--text-muted)' }}>
              College 20%: {formatMoney(metrics.tuitionCollege20)} · Rem {formatMoney(metrics.revShareRemaining)}
            </div>
          </div>

          <div className="p-3.5 rounded border space-y-1.5" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between">
              <span style={{ color: 'var(--text-muted)' }}>Outside Sales 20% Royalty</span>
              <Globe className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            </div>
            <div className="text-lg font-semibold font-mono" style={{ color: 'var(--text-primary)' }}>
              {formatMoney(metrics.outsideRoyalty20)}
            </div>
            <div style={{ color: 'var(--text-muted)' }}>
              20% of {formatMoney(metrics.outsideGross)} external sales (3-yr IP Sec. C)
            </div>
          </div>

          <div className="p-3.5 rounded border space-y-1.5" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between">
              <span style={{ color: 'var(--text-muted)' }}>Workspace Net / Subscriptions</span>
              <TrendingUp
                className="w-4 h-4"
                style={{ color: metrics.netProfit >= 0 ? 'var(--status-ok)' : 'var(--status-error)' }}
              />
            </div>
            <div
              className="text-lg font-semibold font-mono"
              style={{ color: metrics.netProfit >= 0 ? 'var(--status-ok)' : 'var(--status-error)' }}
            >
              {formatMoney(metrics.netProfit)}
            </div>
            <div style={{ color: 'var(--text-muted)' }}>
              Subs {formatMoney(metrics.monthlyBurn)}/mo ({metrics.activeSubCount.toLocaleString()} active)
            </div>
          </div>
        </div>

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* Contract Cap Progress Bar */}
            <div className="p-3.5 rounded border space-y-2" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Contract C6951 Compensation Cap Utilization
                </span>
                <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                  {formatMoney(metrics.contractEarned)} of {formatMoney(C6951_TOTAL_CAP)} (
                  {((metrics.contractEarned / C6951_TOTAL_CAP) * 100).toFixed(1)}%) · Remaining{' '}
                  {formatMoney(metrics.contractRemaining)}
                </span>
              </div>
              <div className="h-2.5 rounded overflow-hidden" style={{ background: 'var(--bg-elevated)' }}>
                <div
                  className="h-full rounded"
                  style={{
                    width: `${Math.min(100, Math.max(1, (metrics.contractEarned / C6951_TOTAL_CAP) * 100))}%`,
                    background: 'var(--accent)',
                  }}
                />
              </div>
            </div>

            {/* Monthly Cashflow + Category Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                <div className="px-3 py-2 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
                  <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Monthly Revenue vs Expenses
                  </span>
                  <div className="flex items-center gap-3" style={{ color: 'var(--text-muted)' }}>
                    <span className="flex items-center gap-1">
                      <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: 'var(--status-ok)' }} />
                      Revenue
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: 'var(--accent)' }} />
                      Expenses
                    </span>
                  </div>
                </div>
                <div className="p-4">
                  {metrics.monthlySeries.length === 0 ? (
                    <div className="py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                      Log revenue or expenses below to populate the monthly cashflow chart.
                    </div>
                  ) : (
                    <div className="flex items-end gap-4 h-36 pt-3">
                      {metrics.monthlySeries.map((m) => (
                        <div key={m.month} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <div className="w-full flex items-end justify-center gap-1.5 h-24">
                            <div
                              title={`Revenue (${m.month}): ${formatMoney(m.revenue)}`}
                              className="w-4 rounded-t"
                              style={{
                                height: `${m.revenue > 0 ? Math.max(5, Math.round((m.revenue / metrics.maxMonthlyVal) * 100)) : 2}%`,
                                background: 'var(--status-ok)',
                              }}
                            />
                            <div
                              title={`Expenses (${m.month}): ${formatMoney(m.expense)}`}
                              className="w-4 rounded-t"
                              style={{
                                height: `${m.expense > 0 ? Math.max(5, Math.round((m.expense / metrics.maxMonthlyVal) * 100)) : 2}%`,
                                background: 'var(--accent)',
                              }}
                            />
                          </div>
                          <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                            {m.month}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                  Expense Breakdown by Category
                </div>
                <div className="p-4 space-y-2">
                  {metrics.categoryBreakdown.length === 0 ? (
                    <div className="py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                      No expenses logged yet.
                    </div>
                  ) : (
                    metrics.categoryBreakdown.map((item) => {
                      const pct = metrics.totalExpenses > 0 ? (item.amount / metrics.totalExpenses) * 100 : 0;
                      return (
                        <div key={item.category} className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span style={{ color: 'var(--text-primary)' }}>{item.category}</span>
                            <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                              {formatMoney(item.amount)} ({pct.toFixed(0)}%)
                            </span>
                          </div>
                          <div className="h-2 rounded overflow-hidden" style={{ background: 'var(--bg-elevated)' }}>
                            <div className="h-full rounded" style={{ width: `${Math.max(2, pct)}%`, background: 'var(--accent)' }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Inline Log Revenue / Expense */}
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
                <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                  <DollarSign className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  Log Revenue or Expense
                </span>
                <button
                  type="button"
                  disabled={entries.length === 0}
                  onClick={() =>
                    downloadCsv(
                      `c6951-ledger-${todayIso()}.csv`,
                      ['Date', 'Type', 'Category', 'Description', 'Status', 'Amount'],
                      entries.map((e) => [e.entry_date, e.entry_type, e.category, e.description || e.name, e.status, e.amount])
                    )
                  }
                  className="h-6 px-2 rounded border text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <Download className="w-3 h-3" />
                  <span>Export CSV</span>
                </button>
              </div>
              <form onSubmit={handleAddEntry} className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 items-end">
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Type</span>
                  <select
                    value={entryForm.entry_type}
                    onChange={(e) => {
                      const next = e.target.value;
                      setEntryForm((p) => ({
                        ...p,
                        entry_type: next,
                        category: next === 'revenue' ? REVENUE_CATEGORIES[0] : EXPENSE_CATEGORIES[0],
                      }));
                    }}
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    <option value="revenue">Revenue</option>
                    <option value="expense">Expense</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Amount (USD)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={entryForm.amount}
                    onChange={(e) => setEntryForm((p) => ({ ...p, amount: e.target.value }))}
                    placeholder="0.00"
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Category</span>
                  <select
                    value={entryForm.category}
                    onChange={(e) => setEntryForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    {categoriesForType.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 lg:col-span-2">
                  <span style={{ color: 'var(--text-muted)' }}>Description</span>
                  <input
                    type="text"
                    required
                    value={entryForm.description}
                    onChange={(e) => setEntryForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="e.g. Installment 1, Marketing ad spend, Lab setup"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Date</span>
                  <input
                    type="date"
                    value={entryForm.entry_date}
                    onChange={(e) => setEntryForm((p) => ({ ...p, entry_date: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <button
                  type="submit"
                  disabled={saving || !activeWorkspaceSlug}
                  className="h-8 px-3 rounded border text-xs font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add entry</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* DEV FEE MILESTONES TAB */}
        {activeTab === 'milestones' && (
          <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="px-3 py-2 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                C6951 Development Fee Milestones ($78,230 cap · 4 × $19,557.50 · NTP → Mar 2027)
              </span>
              <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                Accepted: {formatMoney(metrics.devAccepted)}
              </span>
            </div>
            <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {milestones.map((m) => (
                <div key={m.id} className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="px-1.5 py-0.5 rounded font-mono font-semibold"
                        style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        {m.code}
                      </span>
                      <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {m.title || m.name}
                      </span>
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      Installment #{m.installment_number} ·{' '}
                      {Number(m.installment_amount || 0) > 0
                        ? formatMoney(m.installment_amount)
                        : 'Bundled with Installment #3'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleMilestone(m, 'demo_accepted')}
                      className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer"
                      style={
                        m.demo_accepted
                          ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                          : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
                      }
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Demo {m.demo_accepted ? 'Accepted' : 'Pending'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleMilestone(m, 'report_submitted')}
                      className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer"
                      style={
                        m.report_submitted
                          ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                          : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
                      }
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      <span>Report {m.report_submitted ? 'Submitted' : 'Pending'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 80/20 TUITION REVENUE SHARE TAB */}
        {activeTab === 'tuition' && (
          <div className="space-y-4">
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                Record Class Tuition &amp; 80/20 Split (C6951 Invoice Line-Item Format · $80,000 Cap)
              </div>
              <form onSubmit={handleAddTuitionClass} className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
                <label className="space-y-1 lg:col-span-2">
                  <span style={{ color: 'var(--text-muted)' }}>Class / Cohort Title</span>
                  <input
                    type="text"
                    required
                    value={tuitionForm.class_title}
                    onChange={(e) => setTuitionForm((p) => ({ ...p, class_title: e.target.value }))}
                    placeholder="e.g. Cloud Infrastructure Cohort 1 (Spring 2027)"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Tuition Collected</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={tuitionForm.tuition_collected}
                    onChange={(e) => setTuitionForm((p) => ({ ...p, tuition_collected: e.target.value }))}
                    placeholder="0.00"
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Refunds</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={tuitionForm.refunds}
                    onChange={(e) => setTuitionForm((p) => ({ ...p, refunds: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Instructor Costs</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={tuitionForm.instructor_costs}
                    onChange={(e) => setTuitionForm((p) => ({ ...p, instructor_costs: e.target.value }))}
                    placeholder="0.00"
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <button
                  type="submit"
                  disabled={saving || !activeWorkspaceSlug}
                  className="h-8 px-3 rounded border text-xs font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Calculate &amp; Save</span>
                </button>
              </form>
            </div>

            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                Per-Class 80/20 Breakdown ({tuitionClasses.length.toLocaleString()})
              </div>
              {tuitionClasses.length === 0 ? (
                <div className="px-3 py-4" style={{ color: 'var(--text-muted)' }}>
                  No cohort tuition entries yet. Target instructional launch is April 2027.
                </div>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {tuitionClasses.map((c) => (
                    <div key={c.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {c.class_title || c.name}
                      </span>
                      <div className="flex flex-wrap items-center gap-3 font-mono">
                        <span style={{ color: 'var(--text-muted)' }}>Tuition {formatMoney(c.tuition_collected)}</span>
                        <span style={{ color: 'var(--text-muted)' }}>Refunds {formatMoney(c.refunds)}</span>
                        <span style={{ color: 'var(--text-muted)' }}>Inst. {formatMoney(c.instructor_costs)}</span>
                        <span style={{ color: 'var(--status-ok)' }}>CloudBaud 80%: {formatMoney(c.cloudbaud_80)}</span>
                        <span style={{ color: 'var(--accent)' }}>College 20%: {formatMoney(c.college_20)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* OUTSIDE SALES 20% ROYALTY TAB (IP Section C) */}
        {activeTab === 'royalties' && (
          <div className="space-y-4">
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Outside Sales 20% Royalty Portal View (C6951 IP Section C · 3-Year Window)
                </span>
                <button
                  type="button"
                  disabled={outsideSales.length === 0}
                  onClick={() =>
                    downloadCsv(
                      `c6951-outside-sales-quarterly-${todayIso()}.csv`,
                      ['Quarter', 'Date', 'Buyer', 'Description', 'Gross Revenue', 'Seattle Colleges 20% Royalty'],
                      outsideSales.map((s) => [s.quarter, s.sale_date, s.buyer, s.description, s.gross_revenue, s.royalty_20])
                    )
                  }
                  className="h-6 px-2 rounded border text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <Download className="w-3 h-3" />
                  <span>Quarterly Summary CSV</span>
                </button>
              </div>
              <form onSubmit={handleAddOutsideSale} className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Buyer / Institution</span>
                  <input
                    type="text"
                    required
                    value={saleForm.buyer}
                    onChange={(e) => setSaleForm((p) => ({ ...p, buyer: e.target.value }))}
                    placeholder="e.g. External org / college"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1 lg:col-span-2">
                  <span style={{ color: 'var(--text-muted)' }}>Curriculum / Lab License</span>
                  <input
                    type="text"
                    value={saleForm.description}
                    onChange={(e) => setSaleForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Phase 1 curriculum & lab license"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Gross Revenue</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={saleForm.gross_revenue}
                    onChange={(e) => setSaleForm((p) => ({ ...p, gross_revenue: e.target.value }))}
                    placeholder="0.00"
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Quarter</span>
                  <input
                    type="text"
                    value={saleForm.quarter}
                    onChange={(e) => setSaleForm((p) => ({ ...p, quarter: e.target.value }))}
                    placeholder="2027-Q2"
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <button
                  type="submit"
                  disabled={saving || !activeWorkspaceSlug}
                  className="h-8 px-3 rounded border text-xs font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Sale</span>
                </button>
              </form>
            </div>

            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                Reported External Sales ({outsideSales.length.toLocaleString()})
              </div>
              {outsideSales.length === 0 ? (
                <div className="px-3 py-4" style={{ color: 'var(--text-muted)' }}>
                  No external curriculum/lab sales reported yet. Any future outside licensing automatically calculates 20% royalty here.
                </div>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {outsideSales.map((s) => (
                    <div key={s.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono" style={{ color: 'var(--text-muted)' }}>{s.quarter}</span>
                        <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>{s.buyer}</span>
                        <span className="truncate" style={{ color: 'var(--text-muted)' }}>{s.description}</span>
                      </div>
                      <div className="flex items-center gap-3 font-mono shrink-0">
                        <span style={{ color: 'var(--text-primary)' }}>Gross {formatMoney(s.gross_revenue)}</span>
                        <span style={{ color: 'var(--accent)' }}>20% Royalty: {formatMoney(s.royalty_20)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUBSCRIPTIONS TAB (Purchaser-Procured Clarity per C6951 Page 1-2) */}
        {activeTab === 'subscriptions' && (
          <div className="space-y-4">
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
                <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                  <CreditCard className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  Program Subscriptions &amp; Exam Vouchers
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  Per C6951: Seattle Colleges procures software, cloud services &amp; vouchers directly
                </span>
              </div>
              <form onSubmit={handleAddSubscription} className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
                <label className="space-y-1 lg:col-span-2">
                  <span style={{ color: 'var(--text-muted)' }}>Service / Voucher / Tool</span>
                  <input
                    type="text"
                    required
                    value={subForm.name}
                    onChange={(e) => setSubForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Microsoft Exam Vouchers, Cloud Lab Tenant, Zoom"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Amount (USD)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={subForm.amount}
                    onChange={(e) => setSubForm((p) => ({ ...p, amount: e.target.value }))}
                    placeholder="0.00"
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Cadence</span>
                  <select
                    value={subForm.cadence}
                    onChange={(e) => setSubForm((p) => ({ ...p, cadence: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    <option value="monthly">Monthly</option>
                    <option value="annual">Annual</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Renewal Date</span>
                  <input
                    type="date"
                    value={subForm.renewal_date}
                    onChange={(e) => setSubForm((p) => ({ ...p, renewal_date: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <button
                  type="submit"
                  disabled={saving || !activeWorkspaceSlug}
                  className="h-8 px-3 rounded border text-xs font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>
            </div>

            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                Tracked Subscriptions ({subscriptions.length.toLocaleString()})
              </div>
              {subscriptions.length === 0 ? (
                <div className="px-3 py-4" style={{ color: 'var(--text-muted)' }}>No subscriptions tracked yet.</div>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {subscriptions.map((sub) => {
                    const active = (sub.status || 'active') === 'active';
                    return (
                      <div key={sub.id} className="px-3 py-2 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>{sub.name}</span>
                          <span style={{ color: 'var(--text-muted)' }}>{sub.procured_by || 'Seattle Colleges'}</span>
                          <span className="font-mono" style={{ color: 'var(--text-muted)' }}>renews {sub.renewal_date || '—'}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {formatMoney(sub.amount)}/{sub.cadence === 'annual' ? 'yr' : 'mo'}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              await updateSpokeEntity(sub.id, 'workspace_subscription', { status: active ? 'paused' : 'active' });
                              await loadData();
                            }}
                            className="px-2 py-0.5 rounded border text-xs cursor-pointer"
                            style={{
                              borderColor: 'var(--border)',
                              background: 'var(--bg-elevated)',
                              color: active ? 'var(--status-ok)' : 'var(--text-muted)',
                            }}
                          >
                            {active ? 'Active' : 'Paused'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
