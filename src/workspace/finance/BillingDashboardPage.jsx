import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileText,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Repeat,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatTimeWithZone } from 'synolic.core/footer';
import {
  L4_COUNTS_EVENT,
  detectWorkspaceFromPath,
} from '@/shared/lib/synolicPrimitives';
import {
  archiveSpokeEntity,
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';
import './FinanceHomePage.css';

const USD_FMT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const USD_WHOLE_FMT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const PAYMENT_TERMS_DAYS = {
  'Due on Receipt': 0,
  'Net 15': 15,
  'Net 30': 30,
  'Net 45': 45,
  'Net 60': 60,
};

const SUBSCRIPTION_CATEGORIES = [
  'Cloud & Hosting',
  'AI & Developer Tools',
  'Productivity & SaaS',
  'Finance & Legal',
  'Domains & Email',
  'Client Retainer',
  'Other',
];

const PAYMENT_METHODS = ['ACH / Wire', 'Card', 'Check', 'Stripe', 'Other'];

function formatUsd(val, { whole = false } = {}) {
  const num = Number(val);
  if (!Number.isFinite(num)) return whole ? '$0' : '$0.00';
  return whole ? USD_WHOLE_FMT.format(num) : USD_FMT.format(num);
}

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIso(isoDate, days) {
  const parsed = parseDateLocal(isoDate) || new Date();
  const next = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate() + Number(days || 0));
  const y = next.getFullYear();
  const m = String(next.getMonth() + 1).padStart(2, '0');
  const d = String(next.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateLocal(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const dt = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(s);
  return Number.isNaN(dt.getTime()) ? null : new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function daysUntil(dateObj) {
  if (!dateObj) return null;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((dateObj.getTime() - todayStart) / 86_400_000);
}

function formatDateShort(raw) {
  const dt = raw instanceof Date ? raw : parseDateLocal(raw);
  if (!dt) return '—';
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function monthKeyFromRaw(raw) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  const dt = parseDateLocal(s);
  if (!dt) return null;
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function buildRecentMonths(count = 6) {
  const now = new Date();
  const out = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({
      key: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`,
      shortLabel: dt.toLocaleDateString(undefined, { month: 'short' }),
      fullLabel: dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      invoiced: 0,
      collected: 0,
    });
  }
  return out;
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

function belongsToWorkspace(row, workspaceSlug) {
  const ws = String(row?.workspace_slug || '').trim().toLowerCase();
  const target = String(workspaceSlug || '').trim().toLowerCase();
  if (!target || target === 'cloudbaud' || target === 'cloudbaud-main') {
    return !ws || ws === 'cloudbaud' || ws === 'cloudbaud-main';
  }
  return ws === target;
}

function computeInvoiceEffectiveStatus(rawStatus, dueDate) {
  const st = String(rawStatus || 'open').trim().toLowerCase();
  if (st === 'void' || st === 'canceled' || st === 'cancelled') return 'void';
  if (st === 'paid') return 'paid';
  if (st === 'draft') return 'draft';
  const dt = parseDateLocal(dueDate);
  const delta = daysUntil(dt);
  if (delta !== null && delta < 0) return 'overdue';
  return 'open';
}

function normalizeInvoice(row) {
  const items = Array.isArray(row?.line_items) ? row.line_items : [];
  const computedSub = items.reduce(
    (sum, item) => sum + Number(item?.qty || 0) * Number(item?.rate || 0),
    0
  );
  const subtotal = Number.isFinite(Number(row?.subtotal)) ? Number(row.subtotal) : computedSub;
  const taxRate = Number.isFinite(Number(row?.tax_rate)) ? Number(row.tax_rate) : 0;
  const amount = Number.isFinite(Number(row?.amount))
    ? Number(row.amount)
    : subtotal * (1 + taxRate / 100);
  const effectiveStatus = computeInvoiceEffectiveStatus(row?.status, row?.due_date);
  const dueDt = parseDateLocal(row?.due_date);
  const daysToDue = daysUntil(dueDt);

  return {
    ...row,
    invoice_number: String(row?.invoice_number || row?.slug || 'INV-DRAFT').trim(),
    client_name: String(row?.client_name || row?.customer_name || row?.name || 'Client').trim(),
    contract_number: String(row?.contract_number || '').trim(),
    issue_date: row?.issue_date || (row?.created_at ? String(row.created_at).slice(0, 10) : todayIso()),
    due_date: row?.due_date || '',
    payment_terms: row?.payment_terms || 'Net 30',
    line_items: items,
    subtotal,
    tax_rate: taxRate,
    amount: Number.isFinite(amount) ? amount : 0,
    effectiveStatus,
    dueDt,
    daysToDue,
    paid_date: row?.paid_date || '',
    payment_method: row?.payment_method || '',
    payment_reference: row?.payment_reference || '',
    notes: row?.notes || '',
  };
}

function monthlyEquivalent(amount, cadence) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 0;
  const c = String(cadence || 'monthly').toLowerCase();
  if (c === 'annual' || c === 'yearly') return num / 12;
  if (c === 'quarterly') return num / 3;
  return num;
}

function normalizeSubscription(row) {
  const rawStatus = String(row?.status || 'active').trim().toLowerCase();
  const status = rawStatus === 'cancelled' ? 'canceled' : rawStatus;
  const renewalRaw = row?.next_renewal_date || row?.renewal_date || row?.billing_date || '';
  const renewalDt = parseDateLocal(renewalRaw);
  const daysToRenewal = daysUntil(renewalDt);
  const cadence = String(row?.cadence || 'monthly').trim().toLowerCase();
  const amount = Number(row?.amount || 0);
  const direction = String(row?.direction || 'expense').trim().toLowerCase() === 'revenue' ? 'revenue' : 'expense';
  const isRenewalSoon = status === 'active' && daysToRenewal !== null && daysToRenewal >= -7 && daysToRenewal <= 30;

  return {
    ...row,
    name: String(row?.name || row?.service_name || 'Subscription').trim(),
    vendor: String(row?.vendor || row?.procured_by || '').trim(),
    category: String(row?.category || 'Productivity & SaaS').trim(),
    direction,
    cadence,
    amount: Number.isFinite(amount) ? amount : 0,
    monthlyEquiv: monthlyEquivalent(amount, cadence),
    renewal_date: renewalRaw,
    renewalDt,
    daysToRenewal,
    status,
    isRenewalSoon,
    auto_renew: row?.auto_renew !== false,
    notes: row?.notes || '',
  };
}

function nextInvoiceNumber(invoices) {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  let maxSeq = 0;
  for (const inv of invoices) {
    const numStr = String(inv?.invoice_number || '');
    if (numStr.startsWith(prefix)) {
      const n = parseInt(numStr.slice(prefix.length), 10);
      if (Number.isInteger(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

function invoiceStatusMeta(status) {
  switch (status) {
    case 'paid':
      return { label: 'Paid', tagClass: 'fh-tag-ok' };
    case 'overdue':
      return { label: 'Overdue', tagClass: 'fh-tag-error' };
    case 'draft':
      return { label: 'Draft', tagClass: 'fh-tag-muted' };
    case 'void':
      return { label: 'Void', tagClass: 'fh-tag-muted' };
    default:
      return { label: 'Open', tagClass: 'fh-tag-accent' };
  }
}

function subscriptionStatusMeta(status) {
  switch (status) {
    case 'trial':
      return { label: 'Trial', tagClass: 'fh-tag-warn' };
    case 'paused':
      return { label: 'Paused', tagClass: 'fh-tag-muted' };
    case 'canceled':
      return { label: 'Canceled', tagClass: 'fh-tag-error' };
    default:
      return { label: 'Active', tagClass: 'fh-tag-ok' };
  }
}

function computeLineItemTotal(items, taxRate) {
  const subtotal = items.reduce(
    (sum, item) => sum + Math.max(0, Number(item.qty || 0)) * Math.max(0, Number(item.rate || 0)),
    0
  );
  const rate = Math.max(0, Number(taxRate || 0));
  const total = subtotal * (1 + rate / 100);
  return {
    subtotal: Number(subtotal.toFixed(2)),
    total: Number(total.toFixed(2)),
  };
}

export default function BillingDashboardPage({ defaultView = 'overview', defaultFilter = 'all' }) {
  const { workspaceSlug, filter: routeFilter } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const detectedWorkspace = workspaceSlug || detectWorkspaceFromPath(location.pathname) || '';
  const workspaceScopeSlug = detectedWorkspace || 'cloudbaud';
  const basePath = detectedWorkspace
    ? `/collaboration/${detectedWorkspace}/finance`
    : '/collaboration/finance';

  const activeView = useMemo(() => {
    const p = location.pathname.toLowerCase();
    if (p.includes('/billing/invoices') || p.endsWith('/invoices')) return 'invoices';
    if (p.includes('/billing/subscriptions') || p.includes('/subscriptions')) return 'subscriptions';
    if (defaultView === 'invoices' || defaultView === 'subscriptions') return defaultView;
    return 'overview';
  }, [location.pathname, defaultView]);

  const [localInvoiceFilter, setLocalInvoiceFilter] = useState(defaultFilter || 'all');
  const activeInvoiceFilter = useMemo(() => {
    if (activeView !== 'invoices') return 'all';
    const raw = String(routeFilter || localInvoiceFilter || defaultFilter || 'all').toLowerCase();
    if (['open', 'paid', 'overdue', 'draft'].includes(raw)) return raw;
    return 'all';
  }, [activeView, routeFilter, localInvoiceFilter, defaultFilter]);

  const activeSubFilter = useMemo(() => {
    if (activeView !== 'subscriptions') return 'all';
    const raw = String(routeFilter || defaultFilter || 'all').toLowerCase();
    if (['active', 'trials', 'canceled'].includes(raw)) return raw;
    return 'all';
  }, [activeView, routeFilter, defaultFilter]);

  const [rawInvoices, setRawInvoices] = useState([]);
  const [rawSubscriptions, setRawSubscriptions] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [billingSchedules, setBillingSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState(() => new Date());
  const [saving, setSaving] = useState(false);

  const [hoveredMonthIdx, setHoveredMonthIdx] = useState(5);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [subSearch, setSubSearch] = useState('');
  const [subDirectionFilter, setSubDirectionFilter] = useState('all');

  const [selectedInvoiceId, setSelectedInvoiceId] = useState(null);
  const [markingPaidId, setMarkingPaidId] = useState(null);
  const [markPaidDraft, setMarkPaidDraft] = useState({
    paid_date: todayIso(),
    payment_method: PAYMENT_METHODS[0],
    payment_reference: '',
  });
  const [copiedId, setCopiedId] = useState(null);

  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [editingInvoiceId, setEditingInvoiceId] = useState(null);
  const [invoiceForm, setInvoiceForm] = useState({
    invoice_number: '',
    client_name: '',
    contract_number: '',
    issue_date: todayIso(),
    payment_terms: 'Net 30',
    due_date: addDaysIso(todayIso(), 30),
    status: 'open',
    tax_rate: '0',
    notes: '',
    line_items: [{ description: '', qty: '1', rate: '' }],
  });

  const [subModalOpen, setSubModalOpen] = useState(false);
  const [editingSubId, setEditingSubId] = useState(null);
  const [subForm, setSubForm] = useState({
    name: '',
    vendor: '',
    direction: 'expense',
    category: SUBSCRIPTION_CATEGORIES[0],
    amount: '',
    cadence: 'monthly',
    renewal_date: todayIso(),
    status: 'active',
    auto_renew: true,
    notes: '',
  });

  const loadData = useCallback(
    async ({ forceRefresh = false } = {}) => {
      setLoading(true);
      setError('');
      try {
        const [invRows, subRows, orgRows, contractRows, schedRows] = await Promise.all([
          listSpokeEntities('billing_invoice', { limit: 300, forceRefresh }).catch((err) => {
            throw err;
          }),
          listSpokeEntities('workspace_subscription', { limit: 200, forceRefresh }).catch(() => []),
          listSpokeEntities('organization', { limit: 200, forceRefresh }).catch(() => []),
          listSpokeEntities('contract', { limit: 100, forceRefresh }).catch(() => []),
          listSpokeEntities('billing_schedule', { limit: 100, forceRefresh }).catch(() => []),
        ]);
        setRawInvoices(Array.isArray(invRows) ? invRows : []);
        setRawSubscriptions(Array.isArray(subRows) ? subRows : []);
        setOrganizations(Array.isArray(orgRows) ? orgRows : []);
        setContracts(Array.isArray(contractRows) ? contractRows : []);
        setBillingSchedules(Array.isArray(schedRows) ? schedRows : []);
        setLastSyncedAt(new Date());
      } catch (err) {
        setError(err?.message || 'Failed to load billing & invoices data from Spoke.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (invoiceModalOpen) {
        setInvoiceModalOpen(false);
      } else if (subModalOpen) {
        setSubModalOpen(false);
      } else if (selectedInvoiceId) {
        setSelectedInvoiceId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [invoiceModalOpen, subModalOpen, selectedInvoiceId]);

  const invoices = useMemo(
    () =>
      rawInvoices
        .filter((r) => r.is_active !== false && belongsToWorkspace(r, detectedWorkspace))
        .map(normalizeInvoice),
    [rawInvoices, detectedWorkspace]
  );

  const subscriptions = useMemo(
    () =>
      rawSubscriptions
        .filter((r) => r.is_active !== false && belongsToWorkspace(r, detectedWorkspace))
        .map(normalizeSubscription),
    [rawSubscriptions, detectedWorkspace]
  );

  const clientOptions = useMemo(() => {
    const names = new Set();
    for (const org of organizations) {
      if (org?.kind === 'self_legal_entity' || org?.is_primary_entity === true) continue;
      const nm = String(org?.legal_name || org?.name || '').trim();
      if (nm) names.add(nm);
    }
    for (const inv of invoices) {
      if (inv.client_name) names.add(inv.client_name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [organizations, invoices]);

  const activeContracts = useMemo(
    () =>
      contracts.filter((c) => {
        if (c?.is_active === false) return false;
        const st = String(c?.status || '').toLowerCase();
        return st !== 'archived' && st !== 'canceled';
      }),
    [contracts]
  );

  const invoiceCounts = useMemo(() => {
    let open = 0;
    let paid = 0;
    let overdue = 0;
    let draft = 0;
    for (const inv of invoices) {
      if (inv.effectiveStatus === 'paid') paid += 1;
      else if (inv.effectiveStatus === 'overdue') {
        overdue += 1;
        open += 1;
      } else if (inv.effectiveStatus === 'open') {
        open += 1;
      } else if (inv.effectiveStatus === 'draft') {
        draft += 1;
      }
    }
    return { all: invoices.length, open, paid, overdue, draft };
  }, [invoices]);

  const subCounts = useMemo(() => {
    let active = 0;
    let trials = 0;
    let canceled = 0;
    for (const s of subscriptions) {
      if (s.status === 'active') active += 1;
      if (s.status === 'trial' || s.isRenewalSoon) trials += 1;
      if (s.status === 'canceled') canceled += 1;
    }
    return { all: subscriptions.length, active, trials, canceled };
  }, [subscriptions]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent(L4_COUNTS_EVENT, {
        detail: {
          counts: {
            l4_fin_inv_all: invoiceCounts.all,
            l4_fin_inv_open: invoiceCounts.open,
            l4_fin_inv_paid: invoiceCounts.paid,
            l4_fin_inv_overdue: invoiceCounts.overdue,
            l4_fin_sub_all: subCounts.all,
            l4_fin_sub_active: subCounts.active,
            l4_fin_sub_trials: subCounts.trials,
            l4_fin_sub_churned: subCounts.canceled,
          },
        },
      })
    );
  }, [invoiceCounts, subCounts]);

  const metrics = useMemo(() => {
    const currentYearPrefix = `${new Date().getFullYear()}-`;
    let outstandingTotal = 0;
    let overdueTotal = 0;
    let collectedYtd = 0;
    let collectedYtdCount = 0;
    let collectedAll = 0;
    let draftTotal = 0;

    let currentOpenAmt = 0;
    let overdue1to30Amt = 0;
    let overdue31to60Amt = 0;
    let overdue60PlusAmt = 0;

    const months = buildRecentMonths(6);
    const monthMap = new Map(months.map((m) => [m.key, m]));

    for (const inv of invoices) {
      if (inv.effectiveStatus === 'void') continue;
      if (inv.effectiveStatus === 'draft') {
        draftTotal += inv.amount;
      } else if (inv.effectiveStatus === 'paid') {
        collectedAll += inv.amount;
        const paidKey = String(inv.paid_date || inv.issue_date || '');
        if (paidKey.startsWith(currentYearPrefix)) {
          collectedYtd += inv.amount;
          collectedYtdCount += 1;
        }
      } else {
        outstandingTotal += inv.amount;
        if (inv.effectiveStatus === 'overdue') {
          overdueTotal += inv.amount;
          const lateDays = inv.daysToDue !== null ? Math.abs(inv.daysToDue) : 0;
          if (lateDays <= 30) overdue1to30Amt += inv.amount;
          else if (lateDays <= 60) overdue31to60Amt += inv.amount;
          else overdue60PlusAmt += inv.amount;
        } else {
          currentOpenAmt += inv.amount;
        }
      }

      if (inv.effectiveStatus !== 'draft') {
        const issueMk = monthKeyFromRaw(inv.issue_date);
        if (issueMk && monthMap.has(issueMk)) {
          monthMap.get(issueMk).invoiced += inv.amount;
        }
        if (inv.effectiveStatus === 'paid') {
          const paidMk = monthKeyFromRaw(inv.paid_date || inv.issue_date);
          if (paidMk && monthMap.has(paidMk)) {
            monthMap.get(paidMk).collected += inv.amount;
          }
        }
      }
    }

    const totalBilledNonDraft = outstandingTotal + collectedAll;
    const collectionRatePct = totalBilledNonDraft > 0 ? Math.round((collectedAll / totalBilledNonDraft) * 100) : 0;

    let monthlySpendBurn = 0;
    let monthlyRetainerMrr = 0;
    let activeExpenseCount = 0;
    let activeRevenueCount = 0;
    let renewals30Count = 0;
    let renewals30Total = 0;

    for (const s of subscriptions) {
      if (s.status === 'active' || s.status === 'trial') {
        if (s.direction === 'revenue') {
          monthlyRetainerMrr += s.monthlyEquiv;
          activeRevenueCount += 1;
        } else {
          monthlySpendBurn += s.monthlyEquiv;
          activeExpenseCount += 1;
        }
        if (s.daysToRenewal !== null && s.daysToRenewal >= 0 && s.daysToRenewal <= 30) {
          renewals30Count += 1;
          renewals30Total += s.amount;
        }
      }
    }

    const invoicesDue14Count = invoices.filter(
      (inv) =>
        (inv.effectiveStatus === 'open' || inv.effectiveStatus === 'overdue') &&
        inv.daysToDue !== null &&
        inv.daysToDue <= 14
    ).length;

    const agingTotal = Math.max(
      1,
      currentOpenAmt + overdue1to30Amt + overdue31to60Amt + overdue60PlusAmt + collectedYtd + draftTotal
    );

    return {
      outstandingTotal,
      overdueTotal,
      collectedYtd,
      collectedYtdCount,
      collectionRatePct,
      draftTotal,
      monthlySpendBurn,
      annualSpendRunRate: monthlySpendBurn * 12,
      monthlyRetainerMrr,
      activeExpenseCount,
      activeRevenueCount,
      renewals30Count,
      renewals30Total,
      invoicesDue14Count,
      monthlySeries: months,
      agingBuckets: [
        { label: 'Current / Open', amount: currentOpenAmt, tone: 'accent', href: `${basePath}/billing/invoices/open` },
        { label: '1–30d Overdue', amount: overdue1to30Amt, tone: 'warn', href: `${basePath}/billing/invoices/overdue` },
        { label: '31–60d Overdue', amount: overdue31to60Amt, tone: 'error', href: `${basePath}/billing/invoices/overdue` },
        { label: '60+d Overdue', amount: overdue60PlusAmt, tone: 'error', href: `${basePath}/billing/invoices/overdue` },
        { label: 'Collected (YTD)', amount: collectedYtd, tone: 'ok', href: `${basePath}/billing/invoices/paid` },
      ].map((b) => ({
        ...b,
        pct: b.amount > 0 ? Math.max(3, Math.round((b.amount / agingTotal) * 100)) : 0,
      })),
    };
  }, [invoices, subscriptions, basePath]);

  const upcomingTimeline = useMemo(() => {
    const items = [];
    for (const inv of invoices) {
      if (inv.effectiveStatus !== 'open' && inv.effectiveStatus !== 'overdue') continue;
      if (!inv.dueDt || inv.daysToDue === null || inv.daysToDue > 45) continue;
      items.push({
        id: `inv-${inv.id}`,
        kind: 'invoice',
        title: `${inv.invoice_number} · ${inv.client_name}`,
        sub: `Due ${formatDateShort(inv.dueDt)} · ${formatUsd(inv.amount)}`,
        daysLabel:
          inv.daysToDue < 0
            ? `${Math.abs(inv.daysToDue)}d overdue`
            : inv.daysToDue === 0
              ? 'Due today'
              : `${inv.daysToDue} days`,
        tone: inv.daysToDue < 0 ? 'error' : inv.daysToDue <= 7 ? 'warn' : 'accent',
        sortKey: inv.dueDt.getTime(),
        onClick: () => setSelectedInvoiceId(inv.id),
      });
    }
    for (const s of subscriptions) {
      if (s.status !== 'active' && s.status !== 'trial') continue;
      if (!s.renewalDt || s.daysToRenewal === null || s.daysToRenewal < -7 || s.daysToRenewal > 45) continue;
      items.push({
        id: `sub-${s.id}`,
        kind: 'subscription',
        title: `${s.name} (${s.cadence})`,
        sub: `Renews ${formatDateShort(s.renewalDt)} · ${formatUsd(s.amount)}`,
        daysLabel:
          s.daysToRenewal < 0
            ? `${Math.abs(s.daysToRenewal)}d ago`
            : s.daysToRenewal === 0
              ? 'Today'
              : `${s.daysToRenewal} days`,
        tone: s.daysToRenewal <= 7 ? 'warn' : 'muted',
        sortKey: s.renewalDt.getTime(),
        onClick: () => navigate(`${basePath}/billing/subscriptions/trials`),
      });
    }
    return items.sort((a, b) => a.sortKey - b.sortKey).slice(0, 7);
  }, [invoices, subscriptions, navigate, basePath]);

  const attentionInvoices = useMemo(() => {
    const rank = { overdue: 0, open: 1, draft: 2, paid: 3, void: 4 };
    return [...invoices]
      .sort((a, b) => {
        const ra = rank[a.effectiveStatus] ?? 9;
        const rb = rank[b.effectiveStatus] ?? 9;
        if (ra !== rb) return ra - rb;
        if (a.dueDt && b.dueDt) return a.dueDt.getTime() - b.dueDt.getTime();
        return String(b.issue_date || '').localeCompare(String(a.issue_date || ''));
      })
      .slice(0, 6);
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    return invoices
      .filter((inv) => {
        if (activeInvoiceFilter === 'open') {
          if (inv.effectiveStatus !== 'open' && inv.effectiveStatus !== 'overdue') return false;
        } else if (activeInvoiceFilter === 'paid') {
          if (inv.effectiveStatus !== 'paid') return false;
        } else if (activeInvoiceFilter === 'overdue') {
          if (inv.effectiveStatus !== 'overdue') return false;
        } else if (activeInvoiceFilter === 'draft') {
          if (inv.effectiveStatus !== 'draft') return false;
        }
        if (!q) return true;
        const hay = [
          inv.invoice_number,
          inv.client_name,
          inv.contract_number,
          inv.notes,
          inv.line_items.map((li) => li.description).join(' '),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => String(b.issue_date || '').localeCompare(String(a.issue_date || '')));
  }, [invoices, activeInvoiceFilter, invoiceSearch]);

  const filteredSubscriptions = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return subscriptions
      .filter((s) => {
        if (activeSubFilter === 'active' && s.status !== 'active') return false;
        if (activeSubFilter === 'trials' && s.status !== 'trial' && !s.isRenewalSoon) return false;
        if (activeSubFilter === 'canceled' && s.status !== 'canceled') return false;
        if (subDirectionFilter !== 'all' && s.direction !== subDirectionFilter) return false;
        if (!q) return true;
        const hay = [s.name, s.vendor, s.category, s.notes].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.monthlyEquiv - a.monthlyEquiv);
  }, [subscriptions, activeSubFilter, subDirectionFilter, subSearch]);

  const selectedInvoice = useMemo(
    () => invoices.find((inv) => inv.id === selectedInvoiceId) || null,
    [invoices, selectedInvoiceId]
  );

  const openNewInvoiceModal = (prefill = {}) => {
    const issueDate = prefill.issue_date || todayIso();
    const terms = prefill.payment_terms || 'Net 30';
    const days = PAYMENT_TERMS_DAYS[terms] ?? 30;
    setEditingInvoiceId(null);
    setInvoiceForm({
      invoice_number: prefill.invoice_number || nextInvoiceNumber(invoices),
      client_name: prefill.client_name || '',
      contract_number: prefill.contract_number || '',
      issue_date: issueDate,
      payment_terms: terms,
      due_date: prefill.due_date || addDaysIso(issueDate, days),
      status: prefill.status || 'open',
      tax_rate: String(prefill.tax_rate ?? '0'),
      notes: prefill.notes || '',
      line_items:
        Array.isArray(prefill.line_items) && prefill.line_items.length > 0
          ? prefill.line_items
          : [{ description: prefill.description || '', qty: '1', rate: prefill.rate ? String(prefill.rate) : '' }],
    });
    setInvoiceModalOpen(true);
  };

  const openEditInvoiceModal = (inv) => {
    setEditingInvoiceId(inv.id);
    setInvoiceForm({
      invoice_number: inv.invoice_number,
      client_name: inv.client_name,
      contract_number: inv.contract_number,
      issue_date: inv.issue_date || todayIso(),
      payment_terms: inv.payment_terms || 'Net 30',
      due_date: inv.due_date || addDaysIso(inv.issue_date || todayIso(), 30),
      status: inv.status || inv.effectiveStatus || 'open',
      tax_rate: String(inv.tax_rate ?? 0),
      notes: inv.notes || '',
      line_items:
        inv.line_items.length > 0
          ? inv.line_items.map((li) => ({
              description: String(li.description || ''),
              qty: String(li.qty ?? 1),
              rate: String(li.rate ?? 0),
            }))
          : [{ description: inv.notes || 'Consulting Services', qty: '1', rate: String(inv.amount || 0) }],
    });
    setInvoiceModalOpen(true);
  };

  const openNewSubModal = () => {
    setEditingSubId(null);
    setSubForm({
      name: '',
      vendor: '',
      direction: 'expense',
      category: SUBSCRIPTION_CATEGORIES[0],
      amount: '',
      cadence: 'monthly',
      renewal_date: todayIso(),
      status: 'active',
      auto_renew: true,
      notes: '',
    });
    setSubModalOpen(true);
  };

  const openEditSubModal = (sub) => {
    setEditingSubId(sub.id);
    setSubForm({
      name: sub.name,
      vendor: sub.vendor,
      direction: sub.direction,
      category: sub.category || SUBSCRIPTION_CATEGORIES[0],
      amount: String(sub.amount || ''),
      cadence: sub.cadence || 'monthly',
      renewal_date: sub.renewal_date || todayIso(),
      status: sub.status || 'active',
      auto_renew: sub.auto_renew !== false,
      notes: sub.notes || '',
    });
    setSubModalOpen(true);
  };

  const handleSaveInvoice = async (e) => {
    e.preventDefault();
    const clientName = invoiceForm.client_name.trim();
    const invNum = invoiceForm.invoice_number.trim() || nextInvoiceNumber(invoices);
    const cleanedItems = invoiceForm.line_items
      .map((li) => ({
        description: String(li.description || '').trim(),
        qty: Math.max(0, Number(li.qty || 0)),
        rate: Math.max(0, Number(li.rate || 0)),
      }))
      .filter((li) => li.description || li.rate > 0);

    if (!clientName) {
      setNotice('Client name is required to save an invoice.');
      return;
    }
    if (cleanedItems.length === 0) {
      setNotice('Add at least one line item with a description or rate.');
      return;
    }

    const { subtotal, total } = computeLineItemTotal(cleanedItems, invoiceForm.tax_rate);
    const payload = {
      workspace_slug: workspaceScopeSlug,
      invoice_number: invNum,
      client_name: clientName,
      contract_number: invoiceForm.contract_number.trim(),
      issue_date: invoiceForm.issue_date || todayIso(),
      due_date: invoiceForm.due_date || todayIso(),
      payment_terms: invoiceForm.payment_terms,
      status: invoiceForm.status,
      line_items: cleanedItems,
      subtotal,
      tax_rate: Math.max(0, Number(invoiceForm.tax_rate || 0)),
      amount: total,
      notes: invoiceForm.notes.trim(),
      ...(invoiceForm.status === 'paid' ? { paid_date: todayIso() } : {}),
    };

    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (editingInvoiceId) {
        await updateSpokeEntity(editingInvoiceId, 'billing_invoice', payload);
      } else {
        await saveSpokeEntity('billing_invoice', payload, {
          name: `${invNum} · ${clientName}`,
        });
      }
      setInvoiceModalOpen(false);
      await loadData({ forceRefresh: true });
    } catch (err) {
      setError(err?.message || 'Failed to save invoice to Spoke.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSubscription = async (e) => {
    e.preventDefault();
    const name = subForm.name.trim();
    const amount = Number(subForm.amount);
    if (!name || !Number.isFinite(amount) || amount <= 0) {
      setNotice('Subscription name and a positive USD amount are required.');
      return;
    }

    const renewal = subForm.renewal_date || todayIso();
    const payload = {
      workspace_slug: workspaceScopeSlug,
      name,
      vendor: subForm.vendor.trim(),
      direction: subForm.direction,
      category: subForm.category,
      amount: Number(amount.toFixed(2)),
      cadence: subForm.cadence,
      renewal_date: renewal,
      next_renewal_date: renewal,
      status: subForm.status,
      auto_renew: Boolean(subForm.auto_renew),
      notes: subForm.notes.trim(),
    };

    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (editingSubId) {
        await updateSpokeEntity(editingSubId, 'workspace_subscription', payload);
      } else {
        await saveSpokeEntity('workspace_subscription', payload, { name });
      }
      setSubModalOpen(false);
      await loadData({ forceRefresh: true });
    } catch (err) {
      setError(err?.message || 'Failed to save subscription to Spoke.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkInvoicePaid = async (inv, overrides = null) => {
    setSaving(true);
    setError('');
    try {
      const details = overrides || {
        paid_date: todayIso(),
        payment_method: PAYMENT_METHODS[0],
        payment_reference: '',
      };
      await updateSpokeEntity(inv.id, 'billing_invoice', {
        status: 'paid',
        paid_date: details.paid_date || todayIso(),
        payment_method: details.payment_method || '',
        payment_reference: details.payment_reference || '',
      });
      setMarkingPaidId(null);
      await loadData({ forceRefresh: true });
    } catch (err) {
      setError(err?.message || 'Failed to mark invoice as paid.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetInvoiceStatus = async (inv, nextStatus) => {
    setSaving(true);
    setError('');
    try {
      await updateSpokeEntity(inv.id, 'billing_invoice', { status: nextStatus });
      await loadData({ forceRefresh: true });
    } catch (err) {
      setError(err?.message || 'Failed to update invoice status.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveEntity = async (id, entityType) => {
    setSaving(true);
    setError('');
    try {
      await archiveSpokeEntity(id, entityType);
      if (selectedInvoiceId === id) setSelectedInvoiceId(null);
      await loadData({ forceRefresh: true });
    } catch (err) {
      setError(err?.message || 'Failed to archive record.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetSubStatus = async (sub, nextStatus) => {
    setSaving(true);
    setError('');
    try {
      await updateSpokeEntity(sub.id, 'workspace_subscription', { status: nextStatus });
      await loadData({ forceRefresh: true });
    } catch (err) {
      setError(err?.message || 'Failed to update subscription status.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopySummary = async (inv) => {
    const lines = [
      `Invoice: ${inv.invoice_number}`,
      `Client: ${inv.client_name}`,
      inv.contract_number ? `Contract: ${inv.contract_number}` : null,
      `Status: ${invoiceStatusMeta(inv.effectiveStatus).label}`,
      `Issue Date: ${inv.issue_date}`,
      `Due Date: ${inv.due_date || '—'} (${inv.payment_terms})`,
      `Amount: ${formatUsd(inv.amount)}`,
      inv.notes ? `Notes: ${inv.notes}` : null,
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedId(inv.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setNotice('Unable to copy to clipboard.');
    }
  };

  const handleCreateInvoiceFromContract = (contract) => {
    const cNum = String(contract?.contract_number || contract?.slug || '').trim();
    const relatedSched = billingSchedules.find((b) => b?.contract_number === cNum);
    const clientName = String(
      contract?.counterparty ||
        contract?.client_name ||
        contract?.organization_name ||
        contract?.name ||
        ''
    ).trim();
    const rawAmt = relatedSched?.installment_amount ?? relatedSched?.amount ?? contract?.installment_amount ?? '';
    openNewInvoiceModal({
      client_name: clientName,
      contract_number: cNum,
      description: relatedSched?.title || relatedSched?.name || contract?.name || 'Milestone billing',
      rate: rawAmt,
      notes: cNum ? `Billed against ${cNum}` : '',
    });
  };

  const renderCashflowChart = () => {
    const series = metrics.monthlySeries;
    const activePt = series[hoveredMonthIdx] || series[series.length - 1];
    const maxVal = Math.max(1000, ...series.flatMap((p) => [p.invoiced, p.collected]));
    const chartTop = 14;
    const chartHeight = 128;
    const baselineY = chartTop + chartHeight;
    const leftPad = 52;
    const groupWidth = 66;
    const hasActivity = series.some((s) => s.invoiced > 0 || s.collected > 0);

    return (
      <section className="fh-surface rounded-xl p-4 flex flex-col justify-between gap-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {hasActivity ? 'Invoiced vs Collected · Hover bars to inspect' : 'Invoiced vs Collected (6-month window)'}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1 mt-1">
              <span className="text-base font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {activePt.fullLabel}
              </span>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-primary)' }}>
                Invoiced <strong>{formatUsd(activePt.invoiced, { whole: true })}</strong>
              </span>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Collected <strong style={{ color: 'var(--text-primary)' }}>{formatUsd(activePt.collected, { whole: true })}</strong>
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--accent)' }} />
              Invoiced
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: 'rgb(var(--tw-status-ok))' }} />
              Collected
            </span>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg viewBox="0 0 468 174" className="w-full h-44" role="img" aria-label="6-month invoicing and collection trend">
            {[
              { label: formatUsd(maxVal, { whole: true }), y: chartTop },
              { label: formatUsd(maxVal / 2, { whole: true }), y: chartTop + chartHeight / 2 },
              { label: '$0', y: baselineY },
            ].map((g) => (
              <g key={g.label}>
                <text x="2" y={g.y + 4} fill="var(--text-muted)" fontSize={11} className="tabular-nums">
                  {g.label}
                </text>
                <line
                  x1={leftPad}
                  y1={g.y}
                  x2={458}
                  y2={g.y}
                  stroke="var(--border)"
                  strokeOpacity={0.5}
                  strokeWidth={1}
                  strokeDasharray={g.label === '$0' ? undefined : '3 3'}
                />
              </g>
            ))}

            {series.map((pt, idx) => {
              const gx = leftPad + 12 + idx * groupWidth;
              const invH = Math.max(pt.invoiced > 0 ? 4 : 0, Math.round((pt.invoiced / maxVal) * chartHeight));
              const colH = Math.max(pt.collected > 0 ? 4 : 0, Math.round((pt.collected / maxVal) * chartHeight));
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
                    y={baselineY - invH}
                    width={18}
                    height={invH}
                    rx={4}
                    fill="var(--accent)"
                    fillOpacity={isSelected ? 1 : 0.85}
                  />
                  <rect
                    x={gx + 22}
                    y={baselineY - colH}
                    width={18}
                    height={colH}
                    rx={4}
                    fill="rgb(var(--tw-status-ok))"
                    fillOpacity={isSelected ? 1 : 0.85}
                  />
                  <text
                    x={gx + 20}
                    y={baselineY + 18}
                    textAnchor="middle"
                    fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                    fontWeight={isSelected ? 600 : 400}
                    fontSize={12}
                  >
                    {pt.shortLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>
    );
  };

  const renderOverview = () => {
    const kpiCards = [
      {
        label: 'Outstanding Receivables',
        value: formatUsd(metrics.outstandingTotal),
        note:
          invoiceCounts.overdue > 0
            ? `${invoiceCounts.open.toLocaleString()} open · ${invoiceCounts.overdue.toLocaleString()} overdue (${formatUsd(metrics.overdueTotal, { whole: true })})`
            : `${invoiceCounts.open.toLocaleString()} open invoice${invoiceCounts.open === 1 ? '' : 's'}`,
        badge: invoiceCounts.overdue > 0 ? 'Attention' : 'Current',
        badgeClass: invoiceCounts.overdue > 0 ? 'fh-tag-error' : 'fh-tag-accent',
      },
      {
        label: 'Collected (YTD)',
        value: formatUsd(metrics.collectedYtd),
        note: `${metrics.collectedYtdCount.toLocaleString()} paid · ${metrics.collectionRatePct.toLocaleString()}% collection rate`,
        badge: 'Paid',
        badgeClass: 'fh-tag-ok',
      },
      {
        label: 'Monthly Recurring Spend',
        value: formatUsd(metrics.monthlySpendBurn),
        note:
          metrics.monthlyRetainerMrr > 0
            ? `${metrics.activeExpenseCount.toLocaleString()} vendor plans · +${formatUsd(metrics.monthlyRetainerMrr, { whole: true })}/mo retainers`
            : `${metrics.activeExpenseCount.toLocaleString()} active plans · ${formatUsd(metrics.annualSpendRunRate, { whole: true })}/yr`,
        badge: 'MRR',
        badgeClass: 'fh-tag-muted',
      },
      {
        label: 'Upcoming Renewals (30d)',
        value: metrics.renewals30Count.toLocaleString(),
        note: `${formatUsd(metrics.renewals30Total)} due · ${metrics.invoicesDue14Count.toLocaleString()} inv due ≤14d`,
        badge: metrics.renewals30Count > 0 ? '30d' : 'Clear',
        badgeClass: metrics.renewals30Count > 0 ? 'fh-tag-warn' : 'fh-tag-muted',
      },
    ];

    const topActiveSubs = subscriptions
      .filter((s) => s.status === 'active' || s.status === 'trial')
      .sort((a, b) => b.monthlyEquiv - a.monthlyEquiv)
      .slice(0, 5);

    return (
      <div className="max-w-5xl mx-auto py-2 space-y-6">
        {/* Hero Banner */}
        <section className="fh-surface rounded-2xl overflow-hidden">
          <div className="h-16 fh-hero-wash" />
          <div className="px-5 pb-4 -mt-5 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-3">
              <div className="w-11 h-11 rounded-xl fh-surface flex items-center justify-center shrink-0">
                <Receipt className="w-5 h-5" style={{ color: 'var(--accent)' }} />
              </div>
              <div className="pt-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Billing &amp; Invoices
                  </h1>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium fh-tag-accent">
                    CloudBaud
                  </span>
                </div>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  CloudBaud receivables, client invoicing, recurring subscriptions &amp; renewal tracking
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openNewInvoiceModal()}
                className="px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Invoice</span>
              </button>
              <button
                type="button"
                onClick={openNewSubModal}
                className="fh-ghost-btn px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Repeat className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                <span>Add Subscription</span>
              </button>
              <button
                type="button"
                disabled={invoices.length === 0}
                onClick={() =>
                  downloadCsv(
                    `cloudbaud-invoices-${todayIso()}.csv`,
                    ['Invoice #', 'Client', 'Contract', 'Issue Date', 'Due Date', 'Status', 'Amount'],
                    invoices.map((inv) => [
                      inv.invoice_number,
                      inv.client_name,
                      inv.contract_number,
                      inv.issue_date,
                      inv.due_date,
                      inv.effectiveStatus,
                      inv.amount,
                    ])
                  )
                }
                className="fh-ghost-btn px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Download className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                <span>Export CSV</span>
              </button>
            </div>
          </div>
        </section>

        {/* 4-Card KPI Strip */}
        <section className="fh-kpi-grid">
          {kpiCards.map((k) => (
            <div key={k.label} className="fh-surface rounded-xl p-3.5 flex flex-col justify-between gap-1.5 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                  {k.label}
                </span>
                <span className={`px-1.5 py-0.5 rounded text-xs font-medium shrink-0 ${k.badgeClass}`}>
                  {k.badge}
                </span>
              </div>
              <div className="text-xl font-semibold tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {k.value}
              </div>
              <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {k.note}
              </div>
            </div>
          ))}
        </section>

        {/* Hero Analytics Row */}
        <div className="fh-hero-row items-stretch">
          {renderCashflowChart()}

          <section className="fh-surface rounded-xl p-4 flex flex-col justify-between gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Invoice aging &amp; status
              </h2>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {invoiceCounts.draft.toLocaleString()} draft{invoiceCounts.draft === 1 ? '' : 's'}
              </span>
            </div>

            <div className="space-y-2.5">
              {metrics.agingBuckets.map((b) => (
                <Link key={b.label} to={b.href} className="block group space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="group-hover:underline" style={{ color: 'var(--text-primary)' }}>
                      {b.label}
                    </span>
                    <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {formatUsd(b.amount)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full fh-progress-track overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${b.pct}%`,
                        background:
                          b.tone === 'ok'
                            ? 'rgb(var(--tw-status-ok))'
                            : b.tone === 'warn'
                              ? 'rgb(var(--tw-status-warn))'
                              : b.tone === 'error'
                                ? 'rgb(var(--tw-status-error))'
                                : 'var(--accent)',
                      }}
                    />
                  </div>
                </Link>
              ))}
            </div>
          </section>
        </div>

        {/* Two-Column Operational Grid */}
        <div className="fh-two-col items-start">
          <div className="space-y-5 min-w-0">
            {/* Recent & Attention-Needed Invoices */}
            <section className="fh-surface rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Recent &amp; open invoices
                </h2>
                <Link
                  to={`${basePath}/billing/invoices`}
                  className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  <span>View all ({invoices.length.toLocaleString()})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {attentionInvoices.length === 0 ? (
                <div className="py-6 text-center space-y-2.5">
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    No CloudBaud invoices recorded yet. Create an invoice to track receivables and due dates.
                  </div>
                  <button
                    type="button"
                    onClick={() => openNewInvoiceModal()}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create first invoice</span>
                  </button>
                </div>
              ) : (
                <div>
                  {attentionInvoices.map((inv) => {
                    const meta = invoiceStatusMeta(inv.effectiveStatus);
                    const canPay = inv.effectiveStatus === 'open' || inv.effectiveStatus === 'overdue';
                    return (
                      <div
                        key={inv.id}
                        className="fh-row-divider fh-row-hover py-2.5 px-2 rounded-md flex flex-wrap items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedInvoiceId(inv.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-mono font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
                              {inv.invoice_number}
                            </span>
                            <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                              {inv.client_name}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${meta.tagClass}`}>
                              {meta.label}
                            </span>
                          </div>
                          <div className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                            Due {formatDateShort(inv.due_date)} · {inv.payment_terms}
                            {inv.contract_number ? ` · ${inv.contract_number}` : ''}
                          </div>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-semibold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                            {formatUsd(inv.amount)}
                          </span>
                          {canPay && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleMarkInvoicePaid(inv)}
                              className="fh-ghost-btn h-7 px-2 rounded-md text-xs font-medium cursor-pointer disabled:opacity-50"
                            >
                              Mark Paid
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Active Contracts & Scheduled Billing */}
            {(activeContracts.length > 0 || billingSchedules.length > 0) && (
              <section className="fh-surface rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Active contracts &amp; scheduled billing
                  </h2>
                  <Link
                    to="/collaboration/operations/legal/contracts"
                    className="text-xs font-medium hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    Contracts →
                  </Link>
                </div>
                <div>
                  {activeContracts.slice(0, 5).map((c) => {
                    const cNum = String(c?.contract_number || c?.slug || '').trim();
                    const client = String(c?.counterparty || c?.client_name || c?.name || 'Contract').trim();
                    return (
                      <div
                        key={c.id}
                        className="fh-row-divider fh-row-hover py-2.5 px-2 rounded-md flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            {cNum && (
                              <span className="px-1.5 py-0.5 rounded text-xs font-mono fh-tag-accent">
                                {cNum}
                              </span>
                            )}
                            <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                              {client}
                            </span>
                          </div>
                          <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {c?.title || c?.name || 'Active agreement'}
                            {c?.total_value ? ` · ${formatUsd(c.total_value, { whole: true })}` : ''}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCreateInvoiceFromContract(c)}
                          className="fh-ghost-btn h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Create Invoice</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>

          <div className="space-y-5 min-w-0">
            {/* Upcoming Due Dates & Renewals */}
            <section className="fh-surface rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Due dates &amp; renewals
                </h2>
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Next 45 days
                </span>
              </div>

              {upcomingTimeline.length === 0 ? (
                <div className="py-3 text-xs space-y-2" style={{ color: 'var(--text-muted)' }}>
                  <div>No open invoice due dates or subscription renewals in the next 45 days.</div>
                  <button
                    type="button"
                    onClick={openNewSubModal}
                    className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    <span>Track a subscription</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div>
                  {upcomingTimeline.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className="w-full text-left fh-row-divider fh-row-hover py-2.5 px-2 rounded-md flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                          {item.title}
                        </div>
                        <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                          {item.sub}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 fh-tag-${item.tone}`}>
                        {item.daysLabel}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Active Subscriptions Snapshot */}
            <section className="fh-surface rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Active subscriptions
                </h2>
                <Link
                  to={`${basePath}/billing/subscriptions`}
                  className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  <span>Manage</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {topActiveSubs.length === 0 ? (
                <div className="py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                  No active subscriptions tracked for CloudBaud yet.
                </div>
              ) : (
                <div>
                  {topActiveSubs.map((s) => (
                    <div
                      key={s.id}
                      className="fh-row-divider py-2 px-1 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                          {s.name}
                        </div>
                        <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                          {s.category} · {s.cadence}
                        </div>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <div style={{ color: 'var(--text-primary)' }}>{formatUsd(s.amount)}</div>
                        <div style={{ color: 'var(--text-muted)' }}>{formatUsd(s.monthlyEquiv)}/mo</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  };

  const renderInvoicesView = () => {
    const filterTabs = [
      { id: 'all', label: `All Invoices (${invoiceCounts.all.toLocaleString()})`, href: `${basePath}/billing/invoices` },
      { id: 'open', label: `Open & Due (${invoiceCounts.open.toLocaleString()})`, href: `${basePath}/billing/invoices/open` },
      { id: 'paid', label: `Paid (${invoiceCounts.paid.toLocaleString()})`, href: `${basePath}/billing/invoices/paid` },
      { id: 'overdue', label: `Overdue (${invoiceCounts.overdue.toLocaleString()})`, href: `${basePath}/billing/invoices/overdue` },
      { id: 'draft', label: `Drafts (${invoiceCounts.draft.toLocaleString()})`, href: null },
    ];

    const filteredTotal = filteredInvoices.reduce((s, inv) => s + inv.amount, 0);

    return (
      <div className="max-w-5xl mx-auto py-2 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterTabs.map((tab) => {
              const active = activeInvoiceFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setLocalInvoiceFilter(tab.id);
                    if (tab.href) navigate(tab.href);
                  }}
                  className="px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer"
                  style={
                    active
                      ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                      : { background: 'var(--bg-surface)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                placeholder="Search invoice #, client..."
                className="h-8 pl-8 pr-3 rounded-lg border text-xs w-52"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </div>
            <button
              type="button"
              disabled={filteredInvoices.length === 0}
              onClick={() =>
                downloadCsv(
                  `cloudbaud-invoices-${activeInvoiceFilter}-${todayIso()}.csv`,
                  ['Invoice #', 'Client', 'Contract', 'Issue Date', 'Due Date', 'Terms', 'Status', 'Amount'],
                  filteredInvoices.map((inv) => [
                    inv.invoice_number,
                    inv.client_name,
                    inv.contract_number,
                    inv.issue_date,
                    inv.due_date,
                    inv.payment_terms,
                    inv.effectiveStatus,
                    inv.amount,
                  ])
                )
              }
              className="fh-ghost-btn h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        <section className="fh-surface rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b fh-hairline flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {filteredInvoices.length.toLocaleString()} invoice{filteredInvoices.length === 1 ? '' : 's'}
            </span>
            <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Total: <strong style={{ color: 'var(--text-primary)' }}>{formatUsd(filteredTotal)}</strong>
            </span>
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No invoices match this filter.
              </div>
              <button
                type="button"
                onClick={() => openNewInvoiceModal()}
                className="px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Invoice</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b fh-hairline" style={{ color: 'var(--text-muted)' }}>
                    <th className="py-2.5 px-4 font-medium">Invoice #</th>
                    <th className="py-2.5 px-4 font-medium">Client</th>
                    <th className="py-2.5 px-4 font-medium">Issued</th>
                    <th className="py-2.5 px-4 font-medium">Due</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((inv) => {
                    const meta = invoiceStatusMeta(inv.effectiveStatus);
                    const canPay = inv.effectiveStatus === 'open' || inv.effectiveStatus === 'overdue';
                    const isSelected = selectedInvoiceId === inv.id;
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => setSelectedInvoiceId(inv.id)}
                        className="fh-row-divider fh-row-hover cursor-pointer"
                        style={isSelected ? { background: 'var(--accent-soft)' } : undefined}
                      >
                        <td className="py-2.5 px-4 font-mono font-semibold whitespace-nowrap" style={{ color: 'var(--accent)' }}>
                          {inv.invoice_number}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>{inv.client_name}</div>
                          {inv.contract_number && (
                            <div style={{ color: 'var(--text-muted)' }}>{inv.contract_number}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                          {formatDateShort(inv.issue_date)}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                          {formatDateShort(inv.due_date)}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${meta.tagClass}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                          {formatUsd(inv.amount)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            {canPay && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleMarkInvoicePaid(inv)}
                                className="fh-ghost-btn h-6 px-2 rounded text-xs cursor-pointer"
                              >
                                Mark Paid
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditInvoiceModal(inv)}
                              title="Edit invoice"
                              className="fh-ghost-btn h-6 w-6 rounded inline-flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  };

  const renderSubscriptionsView = () => {
    const filterTabs = [
      { id: 'all', label: `All Plans (${subCounts.all.toLocaleString()})`, href: `${basePath}/billing/subscriptions` },
      { id: 'active', label: `Active (${subCounts.active.toLocaleString()})`, href: `${basePath}/billing/subscriptions/active` },
      { id: 'trials', label: `Trials & Renewals (${subCounts.trials.toLocaleString()})`, href: `${basePath}/billing/subscriptions/trials` },
      { id: 'canceled', label: `Canceled (${subCounts.canceled.toLocaleString()})`, href: `${basePath}/billing/subscriptions/canceled` },
    ];

    const filteredMonthly = filteredSubscriptions.reduce((sum, s) => sum + s.monthlyEquiv, 0);

    return (
      <div className="max-w-5xl mx-auto py-2 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterTabs.map((tab) => {
              const active = activeSubFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigate(tab.href)}
                  className="px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer"
                  style={
                    active
                      ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                      : { background: 'var(--bg-surface)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg p-0.5 border fh-hairline" style={{ background: 'var(--bg-surface)' }}>
              {[
                { id: 'all', label: 'All' },
                { id: 'expense', label: 'Vendor Spend' },
                { id: 'revenue', label: 'Client Retainers' },
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSubDirectionFilter(d.id)}
                  className="px-2 py-1 rounded-md text-xs font-medium cursor-pointer"
                  style={
                    subDirectionFilter === d.id
                      ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {d.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                placeholder="Search service, vendor..."
                className="h-8 pl-8 pr-3 rounded-lg border text-xs w-44"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </div>

            <button
              type="button"
              disabled={filteredSubscriptions.length === 0}
              onClick={() =>
                downloadCsv(
                  `cloudbaud-subscriptions-${activeSubFilter}-${todayIso()}.csv`,
                  ['Name', 'Vendor', 'Direction', 'Category', 'Cadence', 'Amount', 'Monthly Equiv', 'Renewal Date', 'Status'],
                  filteredSubscriptions.map((s) => [
                    s.name,
                    s.vendor,
                    s.direction,
                    s.category,
                    s.cadence,
                    s.amount,
                    s.monthlyEquiv.toFixed(2),
                    s.renewal_date,
                    s.status,
                  ])
                )
              }
              className="fh-ghost-btn h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        <section className="fh-surface rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b fh-hairline flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {filteredSubscriptions.length.toLocaleString()} subscription{filteredSubscriptions.length === 1 ? '' : 's'}
            </span>
            <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Monthly Equiv: <strong style={{ color: 'var(--text-primary)' }}>{formatUsd(filteredMonthly)}/mo</strong> ·{' '}
              {formatUsd(filteredMonthly * 12, { whole: true })}/yr
            </span>
          </div>

          {filteredSubscriptions.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No subscriptions match this filter.
              </div>
              <button
                type="button"
                onClick={openNewSubModal}
                className="px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Subscription</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b fh-hairline" style={{ color: 'var(--text-muted)' }}>
                    <th className="py-2.5 px-4 font-medium">Service / Plan</th>
                    <th className="py-2.5 px-4 font-medium">Type</th>
                    <th className="py-2.5 px-4 font-medium">Cadence</th>
                    <th className="py-2.5 px-4 font-medium">Renewal</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSubscriptions.map((s) => {
                    const meta = subscriptionStatusMeta(s.status);
                    return (
                      <tr key={s.id} className="fh-row-divider fh-row-hover">
                        <td className="py-2.5 px-4">
                          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>{s.name}</div>
                          <div style={{ color: 'var(--text-muted)' }}>
                            {s.vendor ? `${s.vendor} · ` : ''}{s.category}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${s.direction === 'revenue' ? 'fh-tag-ok' : 'fh-tag-muted'}`}>
                            {s.direction === 'revenue' ? 'Retainer' : 'Vendor Spend'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 capitalize whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                          {s.cadence}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div style={{ color: 'var(--text-primary)' }}>{formatDateShort(s.renewal_date)}</div>
                          {s.isRenewalSoon && (
                            <span className="text-xs font-medium" style={{ color: 'rgb(var(--tw-status-warn))' }}>
                              {s.daysToRenewal === 0 ? 'Today' : s.daysToRenewal > 0 ? `In ${s.daysToRenewal}d` : `${Math.abs(s.daysToRenewal)}d ago`}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${meta.tagClass}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>{formatUsd(s.amount)}</div>
                          <div style={{ color: 'var(--text-muted)' }}>{formatUsd(s.monthlyEquiv)}/mo</div>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditSubModal(s)}
                              title="Edit subscription"
                              className="fh-ghost-btn h-6 w-6 rounded inline-flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                void handleSetSubStatus(s, s.status === 'active' ? 'paused' : 'active')
                              }
                              className="fh-ghost-btn h-6 px-2 rounded text-xs cursor-pointer"
                            >
                              {s.status === 'active' ? 'Pause' : 'Activate'}
                            </button>
                            {s.status !== 'canceled' && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleSetSubStatus(s, 'canceled')}
                                className="fh-ghost-btn h-6 px-2 rounded text-xs cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleArchiveEntity(s.id, 'workspace_subscription')}
                              title="Archive subscription"
                              className="fh-ghost-btn h-6 w-6 rounded inline-flex items-center justify-center cursor-pointer"
                            >
                              <Archive className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  };

  const invoiceTotalsPreview = useMemo(
    () => computeLineItemTotal(invoiceForm.line_items, invoiceForm.tax_rate),
    [invoiceForm.line_items, invoiceForm.tax_rate]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden" style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      {/* Top Slim View Switcher + Actions */}
      <div
        className="px-4 py-2 border-b fh-hairline flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-1 overflow-x-auto whitespace-nowrap" role="tablist" aria-label="Billing and invoices views">
          {[
            { id: 'overview', label: 'Overview', href: `${basePath}/billing` },
            { id: 'invoices', label: `Invoices (${invoices.length.toLocaleString()})`, href: `${basePath}/billing/invoices` },
            { id: 'subscriptions', label: `Subscriptions (${subscriptions.length.toLocaleString()})`, href: `${basePath}/billing/subscriptions` },
          ].map((tab) => {
            const active = activeView === tab.id;
            return (
              <Link
                key={tab.id}
                to={tab.href}
                role="tab"
                aria-selected={active ? 'true' : 'false'}
                className="px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap"
                style={
                  active
                    ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                    : { color: 'var(--text-muted)' }
                }
              >
                {tab.label}
              </Link>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <span className="text-xs font-mono hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
            Synced {formatTimeWithZone(lastSyncedAt)}
          </span>
          <button
            type="button"
            onClick={() => void loadData({ forceRefresh: true })}
            disabled={loading}
            className="fh-ghost-btn h-7 px-2.5 rounded-md text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={openNewSubModal}
            className="fh-ghost-btn h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>+ Subscription</span>
          </button>
          <button
            type="button"
            onClick={() => openNewInvoiceModal()}
            className="h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Invoice</span>
          </button>
        </div>
      </div>

      {(error || notice) && (
        <div
          className={`px-4 py-2 border-b fh-hairline text-xs flex items-center justify-between gap-2 shrink-0 ${error ? 'fh-tag-error' : 'fh-tag-warn'}`}
          role="status"
        >
          <span className="select-text">{error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
            }}
            className="underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Scrollable Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 fh-canvas">
        {activeView === 'invoices'
          ? renderInvoicesView()
          : activeView === 'subscriptions'
            ? renderSubscriptionsView()
            : renderOverview()}
      </div>

      {/* Invoice Detail Modal */}
      {selectedInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.55)' }}
          onClick={() => setSelectedInvoiceId(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border overflow-hidden shadow-xl max-h-[88vh] flex flex-col"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b fh-hairline flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                <span className="font-mono font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                  {selectedInvoice.invoice_number}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${invoiceStatusMeta(selectedInvoice.effectiveStatus).tagClass}`}>
                  {invoiceStatusMeta(selectedInvoice.effectiveStatus).label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoiceId(null)}
                className="fh-ghost-btn h-7 w-7 rounded-md inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Client</div>
                  <div className="font-semibold text-sm mt-0.5" style={{ color: 'var(--text-primary)' }}>
                    {selectedInvoice.client_name}
                  </div>
                </div>
                <div className="text-right">
                  <div style={{ color: 'var(--text-muted)' }}>Total Amount</div>
                  <div className="font-mono font-semibold text-lg mt-0.5" style={{ color: 'var(--text-primary)' }}>
                    {formatUsd(selectedInvoice.amount)}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Issue Date</div>
                  <div style={{ color: 'var(--text-primary)' }}>{formatDateShort(selectedInvoice.issue_date)}</div>
                </div>
                <div className="text-right">
                  <div style={{ color: 'var(--text-muted)' }}>Due Date ({selectedInvoice.payment_terms})</div>
                  <div style={{ color: 'var(--text-primary)' }}>{formatDateShort(selectedInvoice.due_date)}</div>
                </div>
                {selectedInvoice.contract_number && (
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>Contract</div>
                    <div className="font-mono" style={{ color: 'var(--text-primary)' }}>{selectedInvoice.contract_number}</div>
                  </div>
                )}
                {selectedInvoice.paid_date && (
                  <div className="text-right">
                    <div style={{ color: 'var(--text-muted)' }}>Paid</div>
                    <div style={{ color: 'rgb(var(--tw-status-ok))' }}>
                      {formatDateShort(selectedInvoice.paid_date)}
                      {selectedInvoice.payment_method ? ` · ${selectedInvoice.payment_method}` : ''}
                    </div>
                  </div>
                )}
              </div>

              {selectedInvoice.line_items.length > 0 && (
                <div className="border rounded-lg overflow-hidden fh-hairline">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b fh-hairline" style={{ color: 'var(--text-muted)', background: 'var(--bg-elevated)' }}>
                        <th className="py-2 px-3 font-medium">Description</th>
                        <th className="py-2 px-3 font-medium text-right">Qty</th>
                        <th className="py-2 px-3 font-medium text-right">Rate</th>
                        <th className="py-2 px-3 font-medium text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedInvoice.line_items.map((li, idx) => (
                        <tr key={idx} className="fh-row-divider">
                          <td className="py-2 px-3" style={{ color: 'var(--text-primary)' }}>{li.description || 'Line item'}</td>
                          <td className="py-2 px-3 text-right font-mono">{Number(li.qty || 0).toLocaleString()}</td>
                          <td className="py-2 px-3 text-right font-mono">{formatUsd(li.rate)}</td>
                          <td className="py-2 px-3 text-right font-mono">{formatUsd(Number(li.qty || 0) * Number(li.rate || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {selectedInvoice.notes && (
                <div className="p-3 rounded-lg border fh-hairline" style={{ background: 'var(--bg-elevated)' }}>
                  <div className="mb-1" style={{ color: 'var(--text-muted)' }}>Notes</div>
                  <div className="whitespace-pre-wrap" style={{ color: 'var(--text-primary)' }}>{selectedInvoice.notes}</div>
                </div>
              )}

              {markingPaidId === selectedInvoice.id && (
                <div className="p-3 rounded-lg border fh-hairline space-y-2.5" style={{ background: 'var(--bg-elevated)' }}>
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>Record Payment</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Paid Date</span>
                      <input
                        type="date"
                        value={markPaidDraft.paid_date}
                        onChange={(e) => setMarkPaidDraft((p) => ({ ...p, paid_date: e.target.value }))}
                        className="w-full h-8 px-2 rounded border text-xs font-mono"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Method</span>
                      <select
                        value={markPaidDraft.payment_method}
                        onChange={(e) => setMarkPaidDraft((p) => ({ ...p, payment_method: e.target.value }))}
                        className="w-full h-8 px-2 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Reference #</span>
                      <input
                        type="text"
                        value={markPaidDraft.payment_reference}
                        onChange={(e) => setMarkPaidDraft((p) => ({ ...p, payment_reference: e.target.value }))}
                        placeholder="ACH / Check #"
                        className="w-full h-8 px-2 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setMarkingPaidId(null)}
                      className="fh-ghost-btn h-7 px-2.5 rounded-md text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleMarkInvoicePaid(selectedInvoice, markPaidDraft)}
                      className="h-7 px-3 rounded-md text-xs font-medium cursor-pointer"
                      style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      Confirm Payment
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t fh-hairline flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopySummary(selectedInvoice)}
                  className="fh-ghost-btn h-7 px-2.5 rounded-md inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedId === selectedInvoice.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === selectedInvoice.id ? 'Copied' : 'Copy Summary'}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleArchiveEntity(selectedInvoice.id, 'billing_invoice')}
                  className="fh-ghost-btn h-7 px-2.5 rounded-md inline-flex items-center gap-1 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Archive</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const inv = selectedInvoice;
                    setSelectedInvoiceId(null);
                    openEditInvoiceModal(inv);
                  }}
                  className="fh-ghost-btn h-7 px-2.5 rounded-md inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                {selectedInvoice.effectiveStatus === 'draft' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSetInvoiceStatus(selectedInvoice, 'open')}
                    className="h-7 px-3 rounded-md font-medium cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    Mark Open / Sent
                  </button>
                )}
                {(selectedInvoice.effectiveStatus === 'open' || selectedInvoice.effectiveStatus === 'overdue') && (
                  <button
                    type="button"
                    onClick={() => {
                      setMarkPaidDraft({ paid_date: todayIso(), payment_method: PAYMENT_METHODS[0], payment_reference: '' });
                      setMarkingPaidId(selectedInvoice.id);
                    }}
                    className="h-7 px-3 rounded-md font-medium inline-flex items-center gap-1 cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Paid</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Invoice Modal */}
      {invoiceModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.55)' }}
          onClick={() => setInvoiceModalOpen(false)}
        >
          <form
            onSubmit={handleSaveInvoice}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border overflow-hidden shadow-xl max-h-[90vh] flex flex-col"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div className="px-5 py-3.5 border-b fh-hairline flex items-center justify-between">
              <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {editingInvoiceId ? `Edit Invoice ${invoiceForm.invoice_number}` : 'New CloudBaud Invoice'}
              </span>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(false)}
                className="fh-ghost-btn h-7 w-7 rounded-md inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Invoice #</span>
                  <input
                    type="text"
                    required
                    value={invoiceForm.invoice_number}
                    onChange={(e) => setInvoiceForm((p) => ({ ...p, invoice_number: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-md border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span style={{ color: 'var(--text-muted)' }}>Client / Organization</span>
                  <input
                    type="text"
                    required
                    list="cbdc-billing-clients"
                    value={invoiceForm.client_name}
                    onChange={(e) => setInvoiceForm((p) => ({ ...p, client_name: e.target.value }))}
                    placeholder="Select or enter client legal name"
                    className="w-full h-8 px-2.5 rounded-md border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                  <datalist id="cbdc-billing-clients">
                    {clientOptions.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Contract # (optional)</span>
                  <input
                    type="text"
                    list="cbdc-billing-contracts"
                    value={invoiceForm.contract_number}
                    onChange={(e) => setInvoiceForm((p) => ({ ...p, contract_number: e.target.value }))}
                    placeholder="e.g. C6951, MSA-01"
                    className="w-full h-8 px-2.5 rounded-md border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                  <datalist id="cbdc-billing-contracts">
                    {activeContracts.map((c) => (
                      <option key={c.id} value={c.contract_number || c.slug || c.name} />
                    ))}
                  </datalist>
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Issue Date</span>
                  <input
                    type="date"
                    value={invoiceForm.issue_date}
                    onChange={(e) => {
                      const nextIssue = e.target.value;
                      const days = PAYMENT_TERMS_DAYS[invoiceForm.payment_terms] ?? 30;
                      setInvoiceForm((p) => ({
                        ...p,
                        issue_date: nextIssue,
                        due_date: editingInvoiceId ? p.due_date : addDaysIso(nextIssue, days),
                      }));
                    }}
                    className="w-full h-8 px-2.5 rounded-md border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Payment Terms</span>
                  <select
                    value={invoiceForm.payment_terms}
                    onChange={(e) => {
                      const terms = e.target.value;
                      const days = PAYMENT_TERMS_DAYS[terms] ?? 30;
                      setInvoiceForm((p) => ({
                        ...p,
                        payment_terms: terms,
                        due_date: addDaysIso(p.issue_date || todayIso(), days),
                      }));
                    }}
                    className="w-full h-8 px-2.5 rounded-md border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    {Object.keys(PAYMENT_TERMS_DAYS).map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Due Date</span>
                  <input
                    type="date"
                    value={invoiceForm.due_date}
                    onChange={(e) => setInvoiceForm((p) => ({ ...p, due_date: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-md border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Status</span>
                  <select
                    value={invoiceForm.status}
                    onChange={(e) => setInvoiceForm((p) => ({ ...p, status: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-md border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    <option value="draft">Draft</option>
                    <option value="open">Open / Sent</option>
                    <option value="paid">Paid</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Tax Rate (%)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={invoiceForm.tax_rate}
                    onChange={(e) => setInvoiceForm((p) => ({ ...p, tax_rate: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-md border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
              </div>

              {/* Line Items */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>Line Items</span>
                  <button
                    type="button"
                    onClick={() =>
                      setInvoiceForm((p) => ({
                        ...p,
                        line_items: [...p.line_items, { description: '', qty: '1', rate: '' }],
                      }))
                    }
                    className="fh-ghost-btn h-6 px-2 rounded text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Line</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {invoiceForm.line_items.map((li, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        placeholder="Service or milestone description"
                        value={li.description}
                        onChange={(e) => {
                          const val = e.target.value;
                          setInvoiceForm((p) => ({
                            ...p,
                            line_items: p.line_items.map((row, i) => (i === idx ? { ...row, description: val } : row)),
                          }));
                        }}
                        className="col-span-6 h-8 px-2.5 rounded-md border text-xs"
                        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Qty"
                        value={li.qty}
                        onChange={(e) => {
                          const val = e.target.value;
                          setInvoiceForm((p) => ({
                            ...p,
                            line_items: p.line_items.map((row, i) => (i === idx ? { ...row, qty: val } : row)),
                          }));
                        }}
                        className="col-span-2 h-8 px-2 rounded-md border text-xs font-mono"
                        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Rate USD"
                        value={li.rate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setInvoiceForm((p) => ({
                            ...p,
                            line_items: p.line_items.map((row, i) => (i === idx ? { ...row, rate: val } : row)),
                          }));
                        }}
                        className="col-span-3 h-8 px-2 rounded-md border text-xs font-mono"
                        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                      <button
                        type="button"
                        disabled={invoiceForm.line_items.length <= 1}
                        onClick={() =>
                          setInvoiceForm((p) => ({
                            ...p,
                            line_items: p.line_items.filter((_, i) => i !== idx),
                          }))
                        }
                        className="col-span-1 h-8 rounded-md fh-ghost-btn inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-end gap-4 pt-1 font-mono" style={{ color: 'var(--text-muted)' }}>
                  <span>Subtotal: {formatUsd(invoiceTotalsPreview.subtotal)}</span>
                  <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Total: {formatUsd(invoiceTotalsPreview.total)}
                  </span>
                </div>
              </div>

              <label className="block space-y-1">
                <span style={{ color: 'var(--text-muted)' }}>Notes / Payment Instructions</span>
                <textarea
                  rows={2}
                  value={invoiceForm.notes}
                  onChange={(e) => setInvoiceForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Optional memo, PO reference, or ACH instructions"
                  className="w-full p-2.5 rounded-md border text-xs"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
            </div>

            <div className="px-5 py-3 border-t fh-hairline flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(false)}
                className="fh-ghost-btn h-8 px-3 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-8 px-4 rounded-md font-medium cursor-pointer disabled:opacity-50"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {saving ? 'Saving...' : editingInvoiceId ? 'Save Changes' : 'Save Invoice'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Subscription Modal */}
      {subModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.55)' }}
          onClick={() => setSubModalOpen(false)}
        >
          <form
            onSubmit={handleSaveSubscription}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border overflow-hidden shadow-xl max-h-[90vh] flex flex-col"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div className="px-5 py-3.5 border-b fh-hairline flex items-center justify-between">
              <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {editingSubId ? `Edit Subscription · ${subForm.name}` : 'Add CloudBaud Subscription'}
              </span>
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="fh-ghost-btn h-7 w-7 rounded-md inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 sm:col-span-2">
                  <span style={{ color: 'var(--text-muted)' }}>Service / Plan Name</span>
                  <input
                    type="text"
                    required
                    value={subForm.name}
                    onChange={(e) => setSubForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Supabase Pro, Netlify Pro, Microsoft 365, Client Retainer"
                    className="w-full h-8 px-2.5 rounded-md border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Vendor / Counterparty</span>
                  <input
                    type="text"
                    value={subForm.vendor}
                    onChange={(e) => setSubForm((p) => ({ ...p, vendor: e.target.value }))}
                    placeholder="e.g. Supabase, Hostinger, Client Name"
                    className="w-full h-8 px-2.5 rounded-md border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Direction</span>
                  <select
                    value={subForm.direction}
                    onChange={(e) => setSubForm((p) => ({ ...p, direction: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-md border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    <option value="expense">Vendor Spend (Outgoing)</option>
                    <option value="revenue">Client Retainer (Incoming)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Category</span>
                  <select
                    value={subForm.category}
                    onChange={(e) => setSubForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-md border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    {SUBSCRIPTION_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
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
                    className="w-full h-8 px-2.5 rounded-md border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Cadence</span>
                  <select
                    value={subForm.cadence}
                    onChange={(e) => setSubForm((p) => ({ ...p, cadence: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-md border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annual">Annual</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Next Renewal Date</span>
                  <input
                    type="date"
                    value={subForm.renewal_date}
                    onChange={(e) => setSubForm((p) => ({ ...p, renewal_date: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-md border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Status</span>
                  <select
                    value={subForm.status}
                    onChange={(e) => setSubForm((p) => ({ ...p, status: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-md border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    <option value="active">Active</option>
                    <option value="trial">Trial</option>
                    <option value="paused">Paused</option>
                    <option value="canceled">Canceled</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(subForm.auto_renew)}
                    onChange={(e) => setSubForm((p) => ({ ...p, auto_renew: e.target.checked }))}
                  />
                  <span style={{ color: 'var(--text-primary)' }}>Auto-renew enabled</span>
                </label>
              </div>

              <label className="block space-y-1">
                <span style={{ color: 'var(--text-muted)' }}>Notes</span>
                <textarea
                  rows={2}
                  value={subForm.notes}
                  onChange={(e) => setSubForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Account email, seat count, or billing notes"
                  className="w-full p-2.5 rounded-md border text-xs"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
            </div>

            <div className="px-5 py-3 border-t fh-hairline flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="fh-ghost-btn h-8 px-3 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-8 px-4 rounded-md font-medium cursor-pointer disabled:opacity-50"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {saving ? 'Saving...' : editingSubId ? 'Save Changes' : 'Save Subscription'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
