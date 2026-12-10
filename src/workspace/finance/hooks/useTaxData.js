import { useState, useEffect, useCallback } from 'react';
import { getChartOfAccounts, getTaxEntries, upsertTaxEntry, getMyDocuments } from '../api/taxService';

// Backed by Synolic Spoke primitives (via taxService / /api/entities):
//   line items    -> tax_input_category | coa_account (chart) joined with tax_entry (+ legacy tax_input_value)
//   carryforwards -> prior-year tax_entry records flagged data.carryforward = true
//   updates       -> tax_entry upsert (one per owner + year + category)

// ─── Section metadata (UI-only, not stored in DB) ───────────
const SECTION_META = {
    income:      { title: 'INCOME',                      color: '#0f5132' },
    adjustments: { title: 'ADJUSTMENTS TO INCOME',       color: '#1a4971' },
    deductions:  { title: 'ITEMIZED DEDUCTIONS (Schedule A)', color: '#6a3d0a' },
    retirement:  { title: 'RETIREMENT & EDUCATION',      color: '#4a1a6b' },
    computation: { title: 'TAX COMPUTATION',             color: '#8b0000' },
    payments:    { title: 'PAYMENTS & AMOUNT OWED',      color: '#1a1a2e' },
};

// Subtotal definitions per section (UI-only, could also be stored as computed items)
const SECTION_SUBTOTALS = {
    income:      { label: 'Total Income',              formLine: 'Line 22' },
    adjustments: { label: 'Adjusted Gross Income (AGI)', formLine: 'Line 37' },
    deductions:  { label: 'Total Itemized Deductions', formLine: 'Line 40' },
    computation: { label: 'Total Tax',                 formLine: 'Line 63' },
    payments:    { label: 'Amount Owed',               formLine: 'Line 78' },
};

/**
 * Hook to load tax data from Supabase.
 * Transforms DB rows into the same shape as the old TAX_DATA_BY_YEAR object.
 * Falls back to hardcoded data if Supabase is unreachable.
 * 
 * @param {number} year - Tax year (e.g. 2017)
 * @param {object} fallbackData - Static TAX_DATA_BY_YEAR[year] object for fallback
 */
export function useTaxData(year) {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [yearData, setYearData] = useState(null);
    const [carryforwards, setCarryforwards] = useState([]);
    const [source, setSource] = useState('supabase');

    // ─── Load from Supabase ─────────────────────────────
    const loadFromSupabase = useCallback(async () => {
        try {
            setLoading(true);

            // Fetch line items (COA + entries joined)
            const lineItems = await loadTaxLineItems(year);

            if (!lineItems || lineItems.length === 0) {
                setSource('supabase');
                setYearData(null);
                setLoading(false);
                return;
            }

            // Fetch carryforwards
            const cfs = await loadCarryforwards(year);
            setCarryforwards(cfs || []);

            // Transform DB rows → TAX_DATA_BY_YEAR shape
            const transformed = transformToViewerShape(lineItems, year);
            setYearData(transformed);
            setSource('supabase');
            setError(null);
        } catch (err) {
            console.error('[useTaxData] Supabase load failed:', err);
            setError(err.message);
            setSource('supabase');
            setYearData(null);
        } finally {
            setLoading(false);
        }
    }, [year]);

    useEffect(() => {
        loadFromSupabase();
    }, [loadFromSupabase]);

    // ─── Update a single amount ────────────────────────
    const updateAmount = useCallback(async (accountId, newAmount, notes = null, source = 'MANUAL') => {
        try {
            const amountNum = Number(newAmount) || 0;
            const patch = source === 'CPA_VERIFIED'
                ? { amount_cpa: amountNum, verified_cpa: true, source, ...(notes != null ? { notes_cpa: notes } : {}) }
                : { amount: amountNum, amount_draft: amountNum, verified: true, source, ...(notes != null ? { notes, notes_draft: notes } : {}) };
            const data = await upsertTaxEntry(accountId, year, patch);

            // Optimistic update: patch local state
            setYearData(prev => {
                if (!prev) return prev;
                const updated = { ...prev };
                updated.sections = prev.sections.map(section => ({
                    ...section,
                    items: section.items.map(item => {
                        if (item.accountId === accountId) {
                            if (source === 'CPA_VERIFIED') {
                                return { ...item, amountCpa: newAmount, verifiedCpa: true };
                            } else {
                                return { ...item, amount: newAmount, amountDraft: newAmount, verified: true };
                            }
                        }
                        // Also check children
                        if (item.children) {
                            return {
                                ...item,
                                children: item.children.map(child => {
                                    if (child.accountId === accountId) {
                                        if (source === 'CPA_VERIFIED') {
                                            return { ...child, amountCpa: newAmount, verifiedCpa: true };
                                        } else {
                                            return { ...child, amount: newAmount, amountDraft: newAmount, verified: true };
                                        }
                                    }
                                    return child;
                                }),
                            };
                        }
                        return item;
                    }),
                }));
                return updated;
            });

            return data;
        } catch (err) {
            console.error('[useTaxData] Update failed:', err);
            throw err;
        }
    }, [year]);

    // ─── Toggle verified status ────────────────────────
    const toggleVerified = useCallback(async (accountId) => {
        // Find current verified state
        let currentVerified = false;
        yearData?.sections?.forEach(s => {
            s.items.forEach(item => {
                if (item.accountId === accountId) currentVerified = item.verified;
                item.children?.forEach(child => {
                    if (child.accountId === accountId) currentVerified = child.verified;
                });
            });
        });

        // For now, just toggle locally — full persistence would need a new API
        setYearData(prev => {
            if (!prev) return prev;
            const updated = { ...prev };
            updated.sections = prev.sections.map(section => ({
                ...section,
                items: section.items.map(item => {
                    if (item.accountId === accountId) {
                        return { ...item, verified: !currentVerified };
                    }
                    if (item.children) {
                        return {
                            ...item,
                            children: item.children.map(child =>
                                child.accountId === accountId
                                    ? { ...child, verified: !currentVerified }
                                    : child
                            ),
                        };
                    }
                    return item;
                }),
            }));
            return updated;
        });
    }, [yearData]);

    return {
        loading,
        error,
        yearData,
        carryforwards,
        source,         // 'supabase' or 'static'
        updateAmount,
        toggleVerified,
        reload: loadFromSupabase,
    };
}

// ─────────────────────────────────────────────────────────────
// Build line-item rows (legacy api_get_tax_line_items shape) from primitives
// ─────────────────────────────────────────────────────────────
async function loadTaxLineItems(year) {
    const [accounts, entries, docs] = await Promise.all([
        getChartOfAccounts(),
        getTaxEntries(year),
        getMyDocuments(year).catch(() => []),
    ]);
    if (!accounts || accounts.length === 0) return [];

    // Legacy parent ids (data.parent_id from the source table) resolve via `_source.id`.
    const idByLegacy = new Map();
    for (const acc of accounts) {
        const legacyId = acc._source?.id ?? acc._raw?.data?._source?.id;
        if (legacyId != null) idByLegacy.set(String(legacyId), acc.id);
    }
    const accountIds = new Set(accounts.map(a => a.id));
    const entryByAccount = new Map(entries.map(e => [e.category_id, e]));
    const docsById = new Map((docs || []).map(d => [d.id, d]));

    return accounts.map(acc => {
        const e = entryByAccount.get(acc.id) || {};
        const rawParent = acc._raw?.parent_id ?? acc.parent_account_id ?? acc.parent_id ?? null;
        const parentId = rawParent == null ? null
            : accountIds.has(rawParent) ? rawParent
            : idByLegacy.get(String(rawParent)) || null;
        const linkedDocs = (Array.isArray(e.doc_ids) ? e.doc_ids : [])
            .map(id => docsById.get(id))
            .filter(Boolean);
        const cellDocs = (docs || []).filter(d => d.category_id === acc.id && !linkedDocs.includes(d));
        return {
            id: acc.id,
            code: acc.code,
            parent_id: parentId,
            section: String(acc.section || 'other').toLowerCase(),
            label: acc.label || acc.name,
            form_line: acc.form_line,
            amount: e.amount ?? 0,
            amount_draft: e.amount_draft,
            amount_cpa: e.amount_cpa,
            notes: e.notes ?? null,
            notes_draft: e.notes_draft,
            notes_cpa: e.notes_cpa,
            verified: e.verified || false,
            verified_cpa: e.verified_cpa || false,
            is_computed: acc.is_computed || false,
            is_expandable: acc.is_expandable || false,
            return_schedule: acc.return_schedule,
            category: acc.category ?? acc.type,
            docs: [...linkedDocs, ...cellDocs].map(d => ({ ...d, filename: d.filename || d.file_name })),
            source: e.source,
            status: e.status ?? e.data_status,
        };
    });
}

// Carryforwards: prior-year tax_entry records flagged data.carryforward = true, carried into `year`.
async function loadCarryforwards(year) {
    const entries = await getTaxEntries().catch(() => []);
    return entries
        .filter(e => e.carryforward === true && e.year != null && e.year < Number(year))
        .map(e => ({
            ...e,
            account_id: e.category_id,
            from_year: e.year,
            to_year: Number(year),
            label: e.category?.name || e.carryforward_label || null,
            amount: e.carryforward_amount ?? e.amount,
        }));
}

// ─────────────────────────────────────────────────────────────
// Transform Supabase rows → TAX_DATA_BY_YEAR viewer shape
// ─────────────────────────────────────────────────────────────
function transformToViewerShape(dbRows, year) {
    // Group by section
    const sectionMap = {};
    const childRows = [];

    for (const row of dbRows) {
        if (row.parent_id) {
            childRows.push(row);
            continue;
        }

        const section = row.section || 'other';
        if (!sectionMap[section]) {
            sectionMap[section] = [];
        }

        sectionMap[section].push({
            id: row.code || row.id,
            accountId: row.id,
            label: row.label,
            formLine: row.form_line,
            amount: row.amount,
            amountDraft: row.amount_draft ?? row.amount,
            amountCpa: row.amount_cpa ?? 0,
            notesDraft: row.notes_draft ?? row.notes,
            notesCpa: row.notes_cpa ?? '',
            verified: row.verified || false,
            verifiedCpa: row.verified_cpa || false,
            computed: row.is_computed || false,
            expandable: row.is_expandable || false,
            returnSchedule: row.return_schedule,
            category: row.category,
            docs: (row.docs || []).map(d => d.filename),
            source: row.source,
            status: row.status,
            children: [],
        });
    }

    // Attach children to parents
    for (const child of childRows) {
        for (const section of Object.values(sectionMap)) {
            for (const item of section) {
                if (item.accountId === child.parent_id) {
                    item.children.push({
                        id: child.code || child.id,
                        accountId: child.id,
                        label: child.label,
                        amount: child.amount,
                        amountDraft: child.amount_draft ?? child.amount,
                        amountCpa: child.amount_cpa ?? 0,
                        notesDraft: child.notes_draft ?? child.notes,
                        notesCpa: child.notes_cpa ?? '',
                        verified: child.verified || false,
                        verifiedCpa: child.verified_cpa || false,
                        returnSchedule: child.return_schedule,
                        category: child.category,
                        docs: (child.docs || []).map(d => d.filename),
                    });
                }
            }
        }
    }

    // Build sections array in correct order
    const canonicalOrder = ['income', 'adjustments', 'deductions', 'retirement', 'computation', 'payments'];
    // Non-canonical chart sections (e.g. from tax_input_category / coa_account) render after the canonical ones.
    const sectionOrder = [...canonicalOrder, ...Object.keys(sectionMap).filter(k => !canonicalOrder.includes(k))];
    const sections = sectionOrder
        .filter(key => sectionMap[key]?.length > 0)
        .map(key => ({
            id: key,
            title: SECTION_META[key]?.title || key.toUpperCase(),
            color: SECTION_META[key]?.color || '#333',
            items: sectionMap[key],
            subtotal: SECTION_SUBTOTALS[key]
                ? { ...SECTION_SUBTOTALS[key], amount: null } // Could compute from items
                : null,
        }));

    return {
        filing: {
            status: 'Married Filing Jointly',  // Could also come from DB
            taxpayer: 'Jishnu & Deepika Nath',
            dependents: ['Suhavi Nath'],
            preparer: 'David Rumsey CPA',
            returnDoc: `Nath${year}Form1040.pdf`,
        },
        sections,
    };
}

export default useTaxData;
