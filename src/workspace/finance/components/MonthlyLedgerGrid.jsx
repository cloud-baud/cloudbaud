import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  RotateCcw,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Info,
  MessageSquare,
  Calendar,
} from 'lucide-react';
import { DataGrid } from 'synolic.core/blueprints';
import {
  MONTH_KEYS,
  MONTH_LABELS,
  MONTHLY_LEDGER_TABS,
  getDefaultMonthlyLedger,
  computeMonthlyLedgerSummary,
} from '../data/monthlyTaxLedgers';
import {
  getMonthlyTaxLedger,
  saveMonthlyTaxLedger,
  updateTaxCell,
} from '../api/taxService';

const formatUsd = (val) =>
  `$${Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const SECTION_BADGE = {
  revenue: { label: 'Revenue', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  direct_expense: { label: 'Operating', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  home_office: { label: 'Form 8829', cls: 'bg-purple-500/15 text-purple-300 border-purple-500/30' },
  capitalizable_rehab: { label: 'Cap Rehab', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
};

export default function MonthlyLedgerGrid({
  year = 2019,
  isLocked = false,
  onSaveCell,
  accounts = [],
  openReviewPanel,
}) {
  const yearNum = Number(year) || 2019;
  const shortYear = String(yearNum).slice(-2);

  const [activeTabKey, setActiveTabKey] = useState('cb');
  const [ledger, setLedger] = useState(() => getDefaultMonthlyLedger(yearNum, 'cb'));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setStatusBanner(null);

    (async () => {
      const fallback = getDefaultMonthlyLedger(yearNum, activeTabKey);
      try {
        const stored = await getMonthlyTaxLedger(yearNum, activeTabKey);
        if (!cancelled) {
          setLedger(stored && Array.isArray(stored.rows) ? stored : fallback);
        }
      } catch {
        if (!cancelled) setLedger(fallback);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [yearNum, activeTabKey]);

  const summary = useMemo(() => computeMonthlyLedgerSummary(ledger), [ledger]);

  const handleCellEdit = useCallback(
    async (row, colKey, rawValue) => {
      if (isLocked || !row) return;
      const numVal = rawValue === '' || rawValue == null ? 0 : parseFloat(rawValue);
      const safeNum = Number.isFinite(numVal) ? numVal : 0;

      let updatedLedger = null;
      setLedger((prev) => {
        const nextRows = (prev.rows || []).map((r) => {
          if (r.id !== row.id) return r;
          if (colKey === 'rate') {
            if (!r.rateEditable) return r;
            return { ...r, rate: Math.max(0, Math.min(1, safeNum)) };
          }
          if (colKey.startsWith('m_')) {
            const mKey = colKey.slice(2);
            return {
              ...r,
              months: { ...(r.months || {}), [mKey]: safeNum },
            };
          }
          return r;
        });
        updatedLedger = { ...prev, rows: nextRows };
        return updatedLedger;
      });

      if (updatedLedger) {
        setSaving(true);
        try {
          const res = await saveMonthlyTaxLedger(yearNum, activeTabKey, updatedLedger);
          const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          setStatusBanner({
            type: 'ok',
            text: `Saved ${activeTabKey.toUpperCase()}-${shortYear} (${res.persistedToCloud ? 'Synced to Spoke' : 'Local cache'}) · ${ts}`,
          });
        } catch {
          setStatusBanner({ type: 'error', text: 'Save failed — reverted to local state' });
        } finally {
          setSaving(false);
        }
      }
    },
    [isLocked, yearNum, activeTabKey, shortYear]
  );

  const handleResetBaseline = useCallback(async () => {
    if (isLocked) return;
    const baseline = getDefaultMonthlyLedger(yearNum, activeTabKey);
    setLedger(baseline);
    setSaving(true);
    try {
      await saveMonthlyTaxLedger(yearNum, activeTabKey, baseline);
      setStatusBanner({
        type: 'ok',
        text: `Reset ${activeTabKey.toUpperCase()}-${shortYear} to reconciled ${yearNum} baseline`,
      });
    } finally {
      setSaving(false);
    }
  }, [isLocked, yearNum, activeTabKey, shortYear]);

  const handleSyncRollup = useCallback(async () => {
    setSyncing(true);
    try {
      const keys = ['cb', 'cc', 'oc', 'home_office'];
      const summaries = {};
      for (const k of keys) {
        const stored = k === activeTabKey
          ? ledger
          : (await getMonthlyTaxLedger(yearNum, k)) || getDefaultMonthlyLedger(yearNum, k);
        summaries[k] = computeMonthlyLedgerSummary(stored);
      }

      const rollups = [
        { categoryName: 'CloudBaud LLC', amount: summaries.cb.netIncomeUsd },
        { categoryName: 'Home Office & Utilities', amount: summaries.home_office.annualHomeOfficeUsd || summaries.cb.annualHomeOfficeUsd },
        { categoryName: 'Rental Olympic Court', amount: summaries.oc.netIncomeUsd },
        { categoryName: 'Rental Cherry Crest', amount: summaries.cc.netIncomeUsd },
      ];

      for (const item of rollups) {
        onSaveCell?.({ categoryName: item.categoryName, year: yearNum, amount: item.amount });
        const matchedAcc = (accounts || []).find(
          (a) => String(a.name || '').toLowerCase() === item.categoryName.toLowerCase()
        );
        if (matchedAcc?.id) {
          await updateTaxCell(
            matchedAcc.id,
            yearNum,
            item.amount,
            `Synced from ${yearNum} Monthly Ledger rollup`
          ).catch(() => {});
        }
      }

      const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setStatusBanner({
        type: 'ok',
        text: `Synced ${yearNum} rollups → Grid & 1040 (CB ${formatUsd(summaries.cb.netIncomeUsd)}, HO ${formatUsd(rollups[1].amount)}, OC ${formatUsd(summaries.oc.netIncomeUsd)}, CC ${formatUsd(summaries.cc.netIncomeUsd)}) · ${ts}`,
      });
    } catch (err) {
      setStatusBanner({ type: 'error', text: err?.message || 'Rollup sync failed' });
    } finally {
      setSyncing(false);
    }
  }, [activeTabKey, ledger, yearNum, onSaveCell, accounts]);

  const columns = useMemo(() => {
    const baseCols = [
      {
        key: 'name',
        header: 'Category / Line Item',
        letter: 'A',
        width: 260,
        pinned: true,
        sortable: false,
        render: (row) => {
          const badge = SECTION_BADGE[row.section] || SECTION_BADGE.direct_expense;
          return (
            <div className="flex items-center justify-between gap-2 min-w-0 font-sans">
              <span className="truncate font-medium text-white" title={row.name}>
                {row.name}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {row.irsLine && (
                  <span className="text-[10px] font-mono px-1 py-0.5 rounded bg-white/5 border border-white/10 text-white/70">
                    {row.irsLine}
                  </span>
                )}
                <span className={`text-[10px] px-1 py-0.5 rounded border ${badge.cls}`}>
                  {badge.label}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        key: 'rate',
        header: 'Rate',
        letter: 'B',
        type: 'number',
        width: 72,
        editable: !isLocked,
        sortable: false,
        accessor: (row) => Number(row.rate ?? 1),
      },
      {
        key: 'annualNative',
        header: ledger.currency === 'CAD' ? 'Annual (CAD/USD)' : 'Annual',
        letter: 'C',
        type: 'currency',
        width: 118,
        editable: false,
        sortable: false,
        accessor: (row) => row.annualNative,
      },
      {
        key: 'annualUsd',
        header: 'Prorated USD',
        letter: 'D',
        type: 'currency',
        width: 118,
        editable: false,
        sortable: false,
        accessor: (row) => row.annualUsd,
      },
    ];

    const monthCols = MONTH_KEYS.map((mKey, idx) => ({
      key: `m_${mKey}`,
      header: MONTH_LABELS[idx],
      letter: String.fromCharCode(69 + idx), // E..P
      type: 'currency',
      width: 100,
      editable: !isLocked,
      sortable: false,
      accessor: (row) => Number(row.months?.[mKey] ?? 0),
    }));

    return [...baseCols, ...monthCols];
  }, [isLocked, ledger.currency]);

  const activeTabMeta = MONTHLY_LEDGER_TABS.find((t) => t.key === activeTabKey) || MONTHLY_LEDGER_TABS[0];

  return (
    <div className="flex flex-col h-full bg-[#090e18] text-white text-xs overflow-hidden">
      {/* Sub-Tab Bar & Actions */}
      <div className="px-3 py-2 border-b border-white/10 bg-[#0b101c] flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-300 mr-1">
            <Calendar className="size-3.5" />
            <span>{yearNum} Monthly Ledgers:</span>
          </span>
          {MONTHLY_LEDGER_TABS.map((tab) => {
            const isActive = tab.key === activeTabKey;
            const tabBadge = tab.key === 'home_office' ? 'Home Office' : `${tab.prefix}-${shortYear}`;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTabKey(tab.key)}
                className={`px-2.5 py-1 rounded border text-[11px] font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-blue-600 border-blue-400 text-white shadow-sm'
                    : 'bg-slate-900/80 border-white/10 text-white/70 hover:text-white hover:bg-white/5'
                }`}
              >
                <span className="font-mono text-[10px] opacity-85">{tabBadge}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isLocked && (
            <button
              type="button"
              onClick={handleResetBaseline}
              disabled={saving || loading}
              className="px-2.5 py-1 rounded border border-white/15 bg-slate-900 hover:bg-slate-800 text-white/80 hover:text-white text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
              title={`Reset ${activeTabMeta.prefix}-${shortYear} to reconciled baseline`}
            >
              <RotateCcw className="size-3" />
              <span>Reset Baseline</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSyncRollup}
            disabled={syncing || loading}
            className="px-2.5 py-1 rounded border border-emerald-500/40 bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
            title="Compute Jan–Dec totals across CB, CC, OC & Home Office and push to Calculation Grid & Form 1040"
          >
            <RefreshCw className={`size-3 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing…' : 'Sync Rollup → Grid & 1040'}</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip + Audit Flags */}
      <div className="px-3 py-2 border-b border-white/10 bg-[#0d1424] flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-3 flex-wrap">
          {activeTabKey !== 'home_office' && (
            <div className="px-2.5 py-1 rounded bg-slate-900/90 border border-emerald-500/25">
              <span className="text-[10px] text-white/50 block">Gross Revenue (USD)</span>
              <span className="font-mono font-bold text-emerald-300 text-xs">{formatUsd(summary.annualRevenueUsd)}</span>
              {ledger.currency === 'CAD' && (
                <span className="text-[10px] font-mono text-white/50 ml-1.5">
                  (CAD {summary.annualRevenueNative.toLocaleString(undefined, { minimumFractionDigits: 2 })})
                </span>
              )}
            </div>
          )}

          {activeTabKey !== 'home_office' && (
            <div className="px-2.5 py-1 rounded bg-slate-900/90 border border-blue-500/25">
              <span className="text-[10px] text-white/50 block">Operating / Direct Exp (USD)</span>
              <span className="font-mono font-bold text-blue-300 text-xs">{formatUsd(summary.annualDirectExpensesUsd)}</span>
            </div>
          )}

          {(activeTabKey === 'cb' || activeTabKey === 'home_office') && (
            <div className="px-2.5 py-1 rounded bg-slate-900/90 border border-purple-500/25">
              <span className="text-[10px] text-white/50 block">Form 8829 Home Office ({ledger.homeUsePercent || 17}%)</span>
              <span className="font-mono font-bold text-purple-300 text-xs">{formatUsd(summary.annualHomeOfficeUsd)}</span>
            </div>
          )}

          {activeTabKey === 'cc' && summary.annualCapitalizableRehabUsd > 0 && (
            <div className="px-2.5 py-1 rounded bg-slate-900/90 border border-amber-500/25">
              <span className="text-[10px] text-white/50 block">Capitalizable Rehab (Basis)</span>
              <span className="font-mono font-bold text-amber-300 text-xs">{formatUsd(summary.annualCapitalizableRehabUsd)}</span>
            </div>
          )}

          <div className="px-2.5 py-1 rounded bg-slate-900/90 border border-white/15">
            <span className="text-[10px] text-white/50 block">
              {activeTabKey === 'home_office' ? 'Total Form 8829 Deduction' : `${activeTabMeta.schedule} Net (USD)`}
            </span>
            <span className={`font-mono font-bold text-xs ${summary.netIncomeUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
              {formatUsd(summary.netIncomeUsd)}
            </span>
          </div>

          {ledger.currency === 'CAD' && (
            <div className="px-2 py-1 rounded bg-slate-900/70 border border-white/10 text-[10px] font-mono text-violet-200">
              FX: 1 USD = {ledger.fxDivisor} CAD
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {statusBanner && (
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-medium border inline-flex items-center gap-1 ${
                statusBanner.type === 'error'
                  ? 'bg-red-500/15 border-red-500/40 text-red-300'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              }`}
            >
              <CheckCircle2 className="size-3" />
              <span>{statusBanner.text}</span>
            </span>
          )}
          {(summary.auditFlags || []).map((flag) => (
            <span
              key={flag.id}
              className={`px-2 py-0.5 rounded text-[10px] border inline-flex items-center gap-1 ${
                flag.severity === 'warning'
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                  : flag.severity === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-blue-500/15 border-blue-500/35 text-blue-200'
              }`}
              title={flag.label}
            >
              {flag.severity === 'warning' ? (
                <AlertTriangle className="size-2.5 shrink-0" />
              ) : flag.severity === 'ok' ? (
                <CheckCircle2 className="size-2.5 shrink-0" />
              ) : (
                <Info className="size-2.5 shrink-0" />
              )}
              <span className="max-w-[260px] truncate">{flag.label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Synolic DataGrid */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <DataGrid
          className="flex-1 rounded-none border-0"
          rows={summary.rowsWithTotals}
          getRowId={(row) => row.id}
          columns={columns}
          storageKey={`cloudbaud-monthly-ledger-${activeTabKey}`}
          maxHeight="100%"
          showToolbar={false}
          totalsLabel="Monthly Column Sum"
          policy={{
            inlineEdit: !isLocked,
            rowSelection: false,
            rowDragReorder: false,
            columnFilters: false,
            groupBy: false,
            globalSearch: false,
            pageSizes: [0],
            densityOptions: ['compact'],
            persistView: 'none',
          }}
          onCellEdit={handleCellEdit}
          getRowProps={(row) => ({
            className:
              row.section === 'revenue'
                ? 'bg-emerald-950/20'
                : row.section === 'capitalizable_rehab'
                  ? 'bg-amber-950/15'
                  : row.section === 'home_office'
                    ? 'bg-purple-950/15'
                    : '',
          })}
          getCellProps={(row, col) => {
            if (col.key === 'annualUsd' && row.section === 'revenue') {
              return { className: 'text-emerald-300 font-bold' };
            }
            if (col.key === 'rate' && !row.rateEditable) {
              return { className: 'text-white/40' };
            }
            return undefined;
          }}
          statusBarExtra={
            <span className="flex items-center gap-2 text-[11px]">
              <span>
                Tab: <b className="text-white">{activeTabMeta.prefix}-{shortYear}</b>
              </span>
              <span className="text-white/30">|</span>
              <span>
                Lines: <b className="text-white">{summary.rowsWithTotals.length}</b>
              </span>
              {saving && <span className="text-amber-300 font-semibold">Saving…</span>}
            </span>
          }
          rowActionsHeader="CPA"
          rowActions={(row) => (
            <button
              type="button"
              onClick={() =>
                openReviewPanel?.(
                  'worksheet_row',
                  `${activeTabMeta.prefix}-${shortYear}:${row.id}`,
                  `${activeTabMeta.prefix}-${shortYear} — ${row.name}`
                )
              }
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border bg-white/5 border-white/10 text-white/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
              title="Open CPA Review Thread"
            >
              <MessageSquare className="size-2.5 text-blue-400" />
              <span>Note</span>
            </button>
          )}
        />
      </div>
    </div>
  );
}
