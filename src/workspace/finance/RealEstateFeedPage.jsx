import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  Calendar,
  DollarSign,
  ExternalLink,
  Home,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  TrendingUp,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabaseHub } from '@/shared/lib/supabase';
import { useAuth } from '@/shared/contexts/AuthContext';

const WRITE_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'finance_admin', 'spouse_cofiler']);

function fmtUsd(value, fallback = '—') {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(n);
}

function fmtMoney(value, currency = 'USD', fallback = '—') {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return fmtUsd(value, fallback);
  }
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function normalizeTab(filter, defaultTab) {
  const f = String(filter || defaultTab || 'all').trim().toLowerCase();
  if (f === 'rentals' || f === 'expenses' || f === 'schedule-e') return 'rentals';
  if (f === 'capital-gains' || f === 'sales' || f === 'dispositions') return 'capital-gains';
  if (f === 'mortgages' || f === 'valuations') return 'mortgages';
  return 'properties';
}

function statusPillStyle(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'SOLD' || s === 'CLOSED') {
    return {
      backgroundColor: 'color-mix(in srgb, var(--status-ok) 15%, transparent)',
      borderColor: 'color-mix(in srgb, var(--status-ok) 35%, transparent)',
      color: 'var(--status-ok)',
    };
  }
  if (s === 'PENDING_SALE' || s === 'LISTED' || s === 'UNDER_CONTRACT') {
    return {
      backgroundColor: 'color-mix(in srgb, var(--status-warn) 15%, transparent)',
      borderColor: 'color-mix(in srgb, var(--status-warn) 35%, transparent)',
      color: 'var(--status-warn)',
    };
  }
  return {
    backgroundColor: 'var(--accent-soft)',
    borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
    color: 'var(--accent)',
  };
}

function buildEmptyDisposition(prop) {
  const d = prop?.data || {};
  const existing = d.sale_disposition || {};
  const currency = existing.currency || d.currency || (d.country === 'Canada' ? 'CAD' : 'USD');
  return {
    property_slug: d.property_slug || '',
    property_name: d.property_name || prop?.name || '',
    status: existing.status || 'SOLD',
    country: existing.country || d.country || 'USA',
    currency,
    tax_year: existing.tax_year ?? '',
    purchase_date: existing.purchase_date || '',
    sale_date: existing.sale_date || '',
    purchase_price_native: existing.purchase_price_native ?? '',
    fx_rate_purchase: existing.fx_rate_purchase ?? (currency === 'USD' ? 1 : ''),
    purchase_price_usd: existing.purchase_price_usd ?? '',
    capital_improvements_usd: existing.capital_improvements_usd ?? 0,
    accumulated_depreciation_usd: existing.accumulated_depreciation_usd ?? 0,
    sale_price_native: existing.sale_price_native ?? '',
    fx_rate_sale: existing.fx_rate_sale ?? (currency === 'USD' ? 1 : ''),
    sale_price_usd: existing.sale_price_usd ?? '',
    selling_expenses_usd: existing.selling_expenses_usd ?? 0,
    foreign_tax_paid_usd: existing.foreign_tax_paid_usd ?? 0,
    notes: existing.notes || '',
  };
}

export default function RealEstateFeedPage({ defaultTab = 'properties' }) {
  const { workspaceSlug, filter } = useParams();
  const navigate = useNavigate();
  const { effectiveRoles } = useAuth();
  const canWrite = (effectiveRoles || []).some((r) => WRITE_ROLES.has(String(r || '').toLowerCase()));

  const activeTab = normalizeTab(filter, defaultTab);
  const basePath = workspaceSlug
    ? `/collaboration/${workspaceSlug}/finance/investments/real-estate`
    : '/collaboration/finance/investments/real-estate';

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [feed, setFeed] = useState(null);

  // Filters for Rental Income & Expenses tab
  const [selectedProperty, setSelectedProperty] = useState('all');
  const [selectedYear, setSelectedYear] = useState('all');
  const [txTypeFilter, setTxTypeFilter] = useState('all');

  // Disposition / Capital Gain Editor modal
  const [editingDisp, setEditingDisp] = useState(null);
  const [savingDisp, setSavingDisp] = useState(false);
  const [newSalePropSlug, setNewSalePropSlug] = useState('');

  const getToken = useCallback(async () => {
    const { data } = await supabaseHub.auth.getSession();
    return data?.session?.access_token || '';
  }, []);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required to load Real Estate feed.');
      const res = await fetch('/api/finance/realwize-feed', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.message || json.error || `Failed to load RealWize feed (HTTP ${res.status})`);
      }
      setFeed(json);
    } catch (err) {
      setError(err?.message || 'Unable to load Real Estate feed.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await fetch('/api/finance/realwize-feed', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'sync' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.message || json.error || `Sync failed (HTTP ${res.status})`);
      }
      setFeed(json);
      const c = json.syncCounts || {};
      toast.success(
        `Synced from RealWize: ${c.properties ?? 0} properties, ${c.schedule_e_years ?? 0} Schedule E rows, ${c.expenses ?? 0} transactions.`
      );
    } catch (err) {
      toast.error(err?.message || 'Failed to sync from RealWize');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveDisposition = async (e) => {
    e.preventDefault();
    if (!editingDisp?.property_slug) return;
    setSavingDisp(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await fetch('/api/finance/realwize-feed', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'upsert_disposition',
          ...editingDisp,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.message || json.error || 'Failed to save property sale details.');
      }
      setFeed(json);
      setEditingDisp(null);
      toast.success(`Saved capital gain / sale record for ${editingDisp.property_name || editingDisp.property_slug}.`);
    } catch (err) {
      toast.error(err?.message || 'Could not save disposition');
    } finally {
      setSavingDisp(false);
    }
  };

  const properties = feed?.properties || [];
  const scheduleE = feed?.scheduleE || [];
  const expenses = feed?.expenses || [];
  const capitalGains = feed?.capitalGains || [];
  const summary = feed?.summary || {};

  const availableYears = useMemo(() => {
    const yrs = new Set();
    for (const r of scheduleE) if (r.data?.tax_year) yrs.add(Number(r.data.tax_year));
    for (const t of expenses) if (t.data?.tax_year) yrs.add(Number(t.data.tax_year));
    return [...yrs].sort((a, b) => b - a);
  }, [scheduleE, expenses]);

  const filteredScheduleE = useMemo(
    () =>
      scheduleE.filter((r) => {
        if (selectedProperty !== 'all' && r.data?.property_slug !== selectedProperty) return false;
        if (selectedYear !== 'all' && Number(r.data?.tax_year) !== Number(selectedYear)) return false;
        return true;
      }),
    [scheduleE, selectedProperty, selectedYear]
  );

  const filteredExpenses = useMemo(
    () =>
      expenses.filter((t) => {
        if (selectedProperty !== 'all' && t.data?.property_slug !== selectedProperty) return false;
        if (selectedYear !== 'all' && Number(t.data?.tax_year) !== Number(selectedYear)) return false;
        if (txTypeFilter !== 'all' && String(t.data?.tx_type || '').toLowerCase() !== txTypeFilter) return false;
        return true;
      }),
    [expenses, selectedProperty, selectedYear, txTypeFilter]
  );

  const tabs = [
    { key: 'properties', label: 'Properties', route: basePath, count: properties.length },
    { key: 'rentals', label: 'Rental Income & Expenses', route: `${basePath}/rentals`, count: expenses.length },
    { key: 'capital-gains', label: 'Capital Gains & Sales', route: `${basePath}/capital-gains`, count: capitalGains.length },
    { key: 'mortgages', label: 'Mortgages & Valuations', route: `${basePath}/mortgages`, count: properties.length },
  ];

  const openDispositionForProperty = (prop) => {
    const pSlug = prop?.data?.property_slug || '';
    const existingCg = capitalGains.find((c) => c.data?.property_slug === pSlug);
    if (existingCg) {
      setEditingDisp({
        property_slug: pSlug,
        property_name: existingCg.data?.property_name || prop.name,
        status: existingCg.data?.status || 'SOLD',
        country: existingCg.data?.country || prop.data?.country || 'USA',
        currency: existingCg.data?.currency || prop.data?.currency || 'USD',
        tax_year: existingCg.data?.tax_year ?? '',
        purchase_date: existingCg.data?.purchase_date || '',
        sale_date: existingCg.data?.sale_date || '',
        purchase_price_native: existingCg.data?.purchase_price_native ?? '',
        fx_rate_purchase: existingCg.data?.fx_rate_purchase ?? (existingCg.data?.currency === 'USD' ? 1 : ''),
        purchase_price_usd: existingCg.data?.purchase_price_usd ?? '',
        capital_improvements_usd: existingCg.data?.capital_improvements_usd ?? 0,
        accumulated_depreciation_usd: existingCg.data?.accumulated_depreciation_usd ?? 0,
        sale_price_native: existingCg.data?.sale_price_native ?? '',
        fx_rate_sale: existingCg.data?.fx_rate_sale ?? (existingCg.data?.currency === 'USD' ? 1 : ''),
        sale_price_usd: existingCg.data?.sale_price_usd ?? '',
        selling_expenses_usd: existingCg.data?.selling_expenses_usd ?? 0,
        foreign_tax_paid_usd: existingCg.data?.foreign_tax_paid_usd ?? 0,
        notes: existingCg.data?.notes || '',
      });
    } else {
      setEditingDisp(buildEmptyDisposition(prop));
    }
  };

  return (
    <div
      className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5"
      style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Building2 className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} />
            <h1 className="text-lg sm:text-xl font-bold tracking-tight">Real Estate &amp; RealWize Feed</h1>
            <span
              className="px-2 py-0.5 rounded-full text-[11px] font-semibold border"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                color: 'var(--accent)',
              }}
            >
              realwize.pro → finance.*
            </span>
          </div>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Synced properties, Schedule E rental income, bank expenses, and capital gains (Form 4797 / Schedule D / 8949).
            {feed?.feedStatus?.last_synced_at ? ` Last synced ${fmtDate(feed.feedStatus.last_synced_at)}.` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href="https://realwize.pro"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs font-medium hover:opacity-85"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border)',
              color: 'var(--text-secondary)',
            }}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open RealWize</span>
          </a>

          {canWrite && (
            <button
              type="button"
              disabled={syncing || loading}
              onClick={() => void handleSync()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-55"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg, #09111e)' }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Sync from RealWize'}</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Properties', value: summary.propertiesCount ?? 0, icon: Home, sub: 'Active in RealWize' },
          {
            label: 'Est. Portfolio Value',
            value: fmtUsd(summary.portfolioValueUsd, '$0.00'),
            icon: Building2,
            sub: `Equity: ${fmtUsd(summary.estimatedEquityUsd, '$0.00')}`,
          },
          {
            label: `Sch E Net (${summary.latestScheduleEYear || 'Latest'})`,
            value: fmtUsd(summary.latestYearNetSchE, '$0.00'),
            icon: TrendingUp,
            sub: `${summary.scheduleERowCount ?? 0} property-year rows`,
          },
          {
            label: 'Bank Expenses',
            value: fmtUsd(summary.bankExpenseTotal, '$0.00'),
            icon: Receipt,
            sub: `Income: ${fmtUsd(summary.bankIncomeTotal, '$0.00')}`,
          },
          {
            label: 'Sales / Cap Gains',
            value: summary.capitalGainsCount ?? 0,
            icon: DollarSign,
            sub: 'Surrey Evolve, Cherry Crest',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border p-3.5 space-y-1"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                <span className="truncate">{card.label}</span>
                <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              </div>
              <div className="text-base sm:text-lg font-bold tracking-tight">{card.value}</div>
              <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                {card.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b pb-2.5" style={{ borderColor: 'var(--border)' }}>
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => navigate(tab.route)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition"
              style={
                active
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                    }
                  : {
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[10px] opacity-80">{tab.count}</span>
            </button>
          );
        })}
      </div>

      {error ? (
        <div
          className="rounded-xl border p-4 text-xs flex items-center gap-2"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--status-error) 10%, transparent)',
            borderColor: 'color-mix(in srgb, var(--status-error) 35%, transparent)',
            color: 'var(--status-error)',
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading synced RealWize portfolio &amp; tax feed...</span>
        </div>
      ) : activeTab === 'properties' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {properties.map((prop) => {
            const d = prop.data || {};
            const disp = d.sale_disposition;
            const addr = [d.address_line1, d.address_line2, d.city, d.state_province, d.postal_code].filter(Boolean).join(', ');
            return (
              <div
                key={prop.id}
                className="rounded-xl border p-4 flex flex-col justify-between gap-3"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold truncate">{prop.name}</h3>
                      <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {addr || `${d.country || '—'} · ${d.property_type || 'Property'}`}
                      </p>
                    </div>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0"
                      style={statusPillStyle(disp?.status || d.asset_role)}
                    >
                      {disp?.status ? disp.status.replace(/_/g, ' ') : d.country || 'ACTIVE'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Role</span>
                      <div className="font-medium capitalize">{String(d.asset_role || 'property').replace(/_/g, ' ')}</div>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Currency</span>
                      <div className="font-medium">{d.currency || 'USD'}</div>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Est. FMV</span>
                      <div className="font-semibold">{fmtUsd(d.current_fmv)}</div>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Monthly Rev</span>
                      <div className="font-semibold">{fmtUsd(d.monthly_revenue)}</div>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Loan / Liens</span>
                      <div className="font-medium">
                        {fmtUsd((Number(d.loan_balance || 0) + Number(d.other_liens_balance || 0)) || null, '$0.00')}
                      </div>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>HOA / Tax (yr)</span>
                      <div className="font-medium">{fmtUsd(d.annual_property_tax)}</div>
                    </div>
                  </div>

                  {Array.isArray(d.tax_schedules) && d.tax_schedules.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {d.tax_schedules.map((s) => (
                        <span
                          key={s}
                          className="px-1.5 py-0.5 rounded border text-[10px] font-mono"
                          style={{
                            backgroundColor: 'var(--bg-secondary)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {canWrite && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProperty(d.property_slug || 'all');
                        navigate(`${basePath}/rentals`);
                      }}
                      className="text-[11px] font-semibold hover:underline cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      View Income &amp; Expenses →
                    </button>
                    <button
                      type="button"
                      onClick={() => openDispositionForProperty(prop)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11px] font-medium cursor-pointer hover:opacity-85"
                      style={{
                        backgroundColor: 'var(--bg-secondary)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{disp ? 'Edit Sale / Gain' : 'Record Sale'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : activeTab === 'rentals' ? (
        <div className="space-y-5">
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedProperty}
              onChange={(e) => setSelectedProperty(e.target.value)}
              className="h-8 rounded-lg border px-2.5 text-xs"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <option value="all">All Properties</option>
              {properties.map((p) => (
                <option key={p.data?.property_slug} value={p.data?.property_slug}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="h-8 rounded-lg border px-2.5 text-xs"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <option value="all">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <select
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value)}
              className="h-8 rounded-lg border px-2.5 text-xs"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <option value="all">All Tx Types</option>
              <option value="income">Income Only</option>
              <option value="expense">Expenses Only</option>
            </select>
          </div>

          {/* Schedule E Annual Summary */}
          <div className="rounded-xl border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="px-4 py-2.5 border-b text-xs font-semibold flex items-center justify-between" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
              <span>Schedule E Annual Summary (USD)</span>
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {filteredScheduleE.length} rows
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                    <th className="px-3 py-2 font-medium">Year</th>
                    <th className="px-3 py-2 font-medium">Property</th>
                    <th className="px-3 py-2 font-medium text-right">Gross Rents</th>
                    <th className="px-3 py-2 font-medium text-right">HOA</th>
                    <th className="px-3 py-2 font-medium text-right">Taxes</th>
                    <th className="px-3 py-2 font-medium text-right">Insurance</th>
                    <th className="px-3 py-2 font-medium text-right">Repairs / Mgmt</th>
                    <th className="px-3 py-2 font-medium text-right">Total Expenses</th>
                    <th className="px-3 py-2 font-medium text-right">Net Sch E</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {filteredScheduleE.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-3 py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                        No Schedule E rows match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredScheduleE.map((row) => {
                      const d = row.data || {};
                      const repairsMgmt = Number(d.repairs || 0) + Number(d.management || 0) + Number(d.commissions || 0) + Number(d.cleaning || 0);
                      const net = Number(d.net_income || 0);
                      return (
                        <tr key={row.id}>
                          <td className="px-3 py-2 font-mono">{d.tax_year}</td>
                          <td className="px-3 py-2 font-medium">
                            {d.property_name}
                            {d.currency && d.currency !== 'USD' && (
                              <span className="ml-1.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                ({d.currency} @ {d.fx_rate})
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">{fmtUsd(d.gross_rents)}</td>
                          <td className="px-3 py-2 text-right font-mono">{fmtUsd(d.hoa)}</td>
                          <td className="px-3 py-2 text-right font-mono">{fmtUsd(d.taxes)}</td>
                          <td className="px-3 py-2 text-right font-mono">{fmtUsd(d.insurance)}</td>
                          <td className="px-3 py-2 text-right font-mono">{fmtUsd(repairsMgmt)}</td>
                          <td className="px-3 py-2 text-right font-mono">{fmtUsd(d.total_expenses)}</td>
                          <td
                            className="px-3 py-2 text-right font-mono font-semibold"
                            style={{ color: net >= 0 ? 'var(--status-ok)' : 'var(--status-error)' }}
                          >
                            {fmtUsd(net)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bank Expense / Income Transactions */}
          <div className="rounded-xl border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="px-4 py-2.5 border-b text-xs font-semibold flex items-center justify-between" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
              <span>RealWize Property-Tagged Bank Transactions</span>
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {filteredExpenses.length} transactions
              </span>
            </div>
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-xs">
                <thead className="sticky top-0" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                  <tr className="border-b text-left" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Property</th>
                    <th className="px-3 py-2 font-medium">Category (COA)</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 font-medium text-right">Amount</th>
                    <th className="px-3 py-2 font-medium">Statement</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {filteredExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                        No bank transactions match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredExpenses.map((tx) => {
                      const d = tx.data || {};
                      const isIncome = String(d.tx_type || '').toLowerCase() === 'income';
                      return (
                        <tr key={tx.id}>
                          <td className="px-3 py-2 font-mono whitespace-nowrap">{d.entry_date || '—'}</td>
                          <td className="px-3 py-2 font-medium whitespace-nowrap">{d.property_name || d.property_slug}</td>
                          <td className="px-3 py-2 truncate max-w-[220px]" title={d.description || tx.name}>
                            {d.coa_name || '—'}
                          </td>
                          <td className="px-3 py-2 capitalize">{d.tx_type || '—'}</td>
                          <td
                            className="px-3 py-2 text-right font-mono font-semibold whitespace-nowrap"
                            style={{ color: isIncome ? 'var(--status-ok)' : 'var(--status-error)' }}
                          >
                            {isIncome ? '+' : '-'}
                            {fmtMoney(Math.abs(Number(d.amount || 0)), d.currency || 'USD')}
                          </td>
                          <td className="px-3 py-2 font-mono text-[10px] truncate max-w-[180px]" style={{ color: 'var(--text-muted)' }}>
                            {d.source_statement || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === 'capital-gains' ? (
        <div className="space-y-4">
          {canWrite && (
            <div
              className="rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-2.5"
              style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
              <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Track property dispositions for <strong>Form 4797 / Schedule D / Form 8949</strong> (and <strong>Form 1116</strong> for Canadian sales).
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={newSalePropSlug}
                  onChange={(e) => setNewSalePropSlug(e.target.value)}
                  className="h-8 rounded-lg border px-2.5 text-xs"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <option value="">Select property...</option>
                  {properties.map((p) => (
                    <option key={p.data?.property_slug} value={p.data?.property_slug}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!newSalePropSlug}
                  onClick={() => {
                    const prop = properties.find((p) => p.data?.property_slug === newSalePropSlug);
                    if (prop) openDispositionForProperty(prop);
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg, #09111e)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Record Property Sale</span>
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {capitalGains.map((cg) => {
              const d = cg.data || {};
              const propMatch = properties.find((p) => p.data?.property_slug === d.property_slug) || {
                name: d.property_name,
                data: d,
              };
              return (
                <div
                  key={cg.id}
                  className="rounded-xl border p-4 space-y-3"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold">{d.property_name || cg.name}</h3>
                      <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {d.country || '—'} · {d.currency || 'USD'}
                        {d.tax_year ? ` · Tax Year ${d.tax_year}` : ''}
                        {d.sale_date ? ` · Sale Date ${d.sale_date}` : ''}
                      </p>
                    </div>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0"
                      style={statusPillStyle(d.status)}
                    >
                      {String(d.status || 'SOLD').replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-lg border p-2.5" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Sale Price (USD)</div>
                      <div className="font-mono font-semibold">{fmtUsd(d.sale_price_usd, 'Not entered')}</div>
                    </div>
                    <div className="rounded-lg border p-2.5" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Selling Expenses</div>
                      <div className="font-mono font-semibold">{fmtUsd(d.selling_expenses_usd, '$0.00')}</div>
                    </div>
                    <div className="rounded-lg border p-2.5" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Adjusted Basis</div>
                      <div className="font-mono font-semibold">{fmtUsd(d.adjusted_basis_usd, 'Needs basis')}</div>
                    </div>
                    <div className="rounded-lg border p-2.5" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Purchase Basis</div>
                      <div className="font-mono font-semibold">{fmtUsd(d.purchase_price_usd, 'Not entered')}</div>
                    </div>
                    <div className="rounded-lg border p-2.5" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Sec. 1250 Recapture</div>
                      <div className="font-mono font-semibold">{fmtUsd(d.section_1250_recapture_usd, '—')}</div>
                    </div>
                    <div className="rounded-lg border p-2.5" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Total Capital Gain</div>
                      <div
                        className="font-mono font-bold"
                        style={{
                          color:
                            d.total_gain_usd === null || d.total_gain_usd === undefined
                              ? 'var(--text-muted)'
                              : Number(d.total_gain_usd) >= 0
                                ? 'var(--status-ok)'
                                : 'var(--status-error)',
                        }}
                      >
                        {fmtUsd(d.total_gain_usd, 'Pending input')}
                      </div>
                    </div>
                  </div>

                  {d.notes && (
                    <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {d.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                    <div className="flex flex-wrap gap-1">
                      {(d.tax_forms || ['Form 4797', 'Schedule D', 'Form 8949']).map((f) => (
                        <span
                          key={f}
                          className="px-1.5 py-0.5 rounded border text-[10px] font-mono"
                          style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => openDispositionForProperty(propMatch)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11px] font-semibold cursor-pointer hover:opacity-85"
                        style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{d.is_complete ? 'Edit Closing Figures' : 'Enter Closing Figures'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Mortgages & Valuations */
        <div className="rounded-xl border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
          <div className="px-4 py-2.5 border-b text-xs font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
            Mortgages, Liens &amp; Valuations
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                  <th className="px-3 py-2 font-medium">Property</th>
                  <th className="px-3 py-2 font-medium">Lender / Lien Status</th>
                  <th className="px-3 py-2 font-medium text-right">FMV</th>
                  <th className="px-3 py-2 font-medium text-right">Assessed</th>
                  <th className="px-3 py-2 font-medium text-right">Loan Balance</th>
                  <th className="px-3 py-2 font-medium text-right">Other Liens</th>
                  <th className="px-3 py-2 font-medium text-right">Est. Equity</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {properties.map((p) => {
                  const d = p.data || {};
                  const fmv = d.current_fmv !== null && d.current_fmv !== undefined ? Number(d.current_fmv) : null;
                  const loan = Number(d.loan_balance || 0);
                  const liens = Number(d.other_liens_balance || 0);
                  const equity = fmv !== null ? fmv - loan - liens : null;
                  return (
                    <tr key={p.id}>
                      <td className="px-3 py-2 font-medium">{p.name}</td>
                      <td className="px-3 py-2" style={{ color: 'var(--text-secondary)' }}>
                        {d.lender_name || d.lien_status || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">{fmtUsd(fmv)}</td>
                      <td className="px-3 py-2 text-right font-mono">{fmtUsd(d.assessed_value)}</td>
                      <td className="px-3 py-2 text-right font-mono">{fmtUsd(loan || null, '$0.00')}</td>
                      <td className="px-3 py-2 text-right font-mono">{fmtUsd(liens || null, '$0.00')}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold" style={{ color: equity !== null && equity >= 0 ? 'var(--status-ok)' : 'var(--text-muted)' }}>
                        {fmtUsd(equity)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Disposition / Capital Gains Edit Modal */}
      {editingDisp && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 backdrop-blur-sm"
          style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingDisp(null);
          }}
        >
          <form
            onSubmit={handleSaveDisposition}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <div className="flex items-center justify-between gap-2 border-b pb-3" style={{ borderColor: 'var(--border)' }}>
              <div>
                <h2 className="text-base font-bold">{editingDisp.property_name} — Sale / Capital Gain</h2>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Saved directly to CloudBaud finance.entities (and mirrored to RealWize when configured).
                </p>
              </div>
              <button type="button" onClick={() => setEditingDisp(null)} className="p-1 rounded cursor-pointer hover:opacity-75">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-semibold">Status</span>
                <select
                  value={editingDisp.status}
                  onChange={(e) => setEditingDisp({ ...editingDisp, status: e.target.value })}
                  className="w-full h-9 rounded-lg border px-2.5"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <option value="PENDING_SALE">Pending Sale</option>
                  <option value="SOLD">Sold / Closed</option>
                  <option value="LISTED">Listed</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Tax Year</span>
                <input
                  type="number"
                  value={editingDisp.tax_year}
                  onChange={(e) => setEditingDisp({ ...editingDisp, tax_year: e.target.value })}
                  placeholder="2026"
                  className="w-full h-9 rounded-lg border px-2.5"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Native Currency</span>
                <select
                  value={editingDisp.currency}
                  onChange={(e) => setEditingDisp({ ...editingDisp, currency: e.target.value })}
                  className="w-full h-9 rounded-lg border px-2.5"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <option value="USD">USD</option>
                  <option value="CAD">CAD</option>
                  <option value="INR">INR</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold flex items-center gap-1"><Calendar className="w-3 h-3" /> Purchase Date</span>
                <input
                  type="date"
                  value={editingDisp.purchase_date}
                  onChange={(e) => setEditingDisp({ ...editingDisp, purchase_date: e.target.value })}
                  className="w-full h-9 rounded-lg border px-2.5"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold flex items-center gap-1"><Calendar className="w-3 h-3" /> Sale Date</span>
                <input
                  type="date"
                  value={editingDisp.sale_date}
                  onChange={(e) => setEditingDisp({ ...editingDisp, sale_date: e.target.value })}
                  className="w-full h-9 rounded-lg border px-2.5"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Foreign Tax Paid (USD)</span>
                <input
                  type="number"
                  step="0.01"
                  value={editingDisp.foreign_tax_paid_usd}
                  onChange={(e) => setEditingDisp({ ...editingDisp, foreign_tax_paid_usd: e.target.value })}
                  className="w-full h-9 rounded-lg border px-2.5 font-mono"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Purchase Price ({editingDisp.currency})</span>
                <input
                  type="number"
                  step="0.01"
                  value={editingDisp.purchase_price_native}
                  onChange={(e) => setEditingDisp({ ...editingDisp, purchase_price_native: e.target.value })}
                  className="w-full h-9 rounded-lg border px-2.5 font-mono"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Purchase FX Rate → USD</span>
                <input
                  type="number"
                  step="0.0001"
                  value={editingDisp.fx_rate_purchase}
                  onChange={(e) => setEditingDisp({ ...editingDisp, fx_rate_purchase: e.target.value })}
                  placeholder="1.0"
                  className="w-full h-9 rounded-lg border px-2.5 font-mono"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Purchase Basis (USD)</span>
                <input
                  type="number"
                  step="0.01"
                  value={editingDisp.purchase_price_usd}
                  onChange={(e) => setEditingDisp({ ...editingDisp, purchase_price_usd: e.target.value })}
                  placeholder="Auto from FX if blank"
                  className="w-full h-9 rounded-lg border px-2.5 font-mono"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Sale Price ({editingDisp.currency})</span>
                <input
                  type="number"
                  step="0.01"
                  value={editingDisp.sale_price_native}
                  onChange={(e) => setEditingDisp({ ...editingDisp, sale_price_native: e.target.value })}
                  className="w-full h-9 rounded-lg border px-2.5 font-mono"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Sale FX Rate → USD</span>
                <input
                  type="number"
                  step="0.0001"
                  value={editingDisp.fx_rate_sale}
                  onChange={(e) => setEditingDisp({ ...editingDisp, fx_rate_sale: e.target.value })}
                  placeholder="1.0"
                  className="w-full h-9 rounded-lg border px-2.5 font-mono"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Sale Price (USD)</span>
                <input
                  type="number"
                  step="0.01"
                  value={editingDisp.sale_price_usd}
                  onChange={(e) => setEditingDisp({ ...editingDisp, sale_price_usd: e.target.value })}
                  placeholder="Auto from FX if blank"
                  className="w-full h-9 rounded-lg border px-2.5 font-mono"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Capital Improvements (USD)</span>
                <input
                  type="number"
                  step="0.01"
                  value={editingDisp.capital_improvements_usd}
                  onChange={(e) => setEditingDisp({ ...editingDisp, capital_improvements_usd: e.target.value })}
                  className="w-full h-9 rounded-lg border px-2.5 font-mono"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Accumulated Depr. (USD)</span>
                <input
                  type="number"
                  step="0.01"
                  value={editingDisp.accumulated_depreciation_usd}
                  onChange={(e) => setEditingDisp({ ...editingDisp, accumulated_depreciation_usd: e.target.value })}
                  className="w-full h-9 rounded-lg border px-2.5 font-mono"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Selling Expenses (USD)</span>
                <input
                  type="number"
                  step="0.01"
                  value={editingDisp.selling_expenses_usd}
                  onChange={(e) => setEditingDisp({ ...editingDisp, selling_expenses_usd: e.target.value })}
                  className="w-full h-9 rounded-lg border px-2.5 font-mono"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold">Notes</span>
              <textarea
                rows={3}
                value={editingDisp.notes}
                onChange={(e) => setEditingDisp({ ...editingDisp, notes: e.target.value })}
                className="w-full rounded-lg border p-2.5"
                style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
              <button
                type="button"
                onClick={() => setEditingDisp(null)}
                className="h-9 px-4 rounded-lg border text-xs font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDisp}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg, #09111e)' }}
              >
                {savingDisp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Sale &amp; Capital Gain</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
