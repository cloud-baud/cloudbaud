// src/workspace/finance/api/taxService.js
// Finance / tax data layer backed by `finance.entities` via `/api/finance/entities`,
// with read-only fallback to legacy `saas.entities` (`tax_input_category`, `tax_input_value`, `coa_template`)
// and `org_membership` lookup via `/api/entities`.
import { supabaseAuth } from '@/shared/lib/supabase';
import {
  listSpokeEntities,
  saveSpokeEntity,
  archiveSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';
import {
  listFinanceEntities,
  saveFinanceEntity,
  patchFinanceEntityData,
} from './financeEntitiesClient';

export const VIEW_AS_KEY = 'finance_view_as_user_id';

const TAX_DOC_BUCKET = 'tax_documents';
const LIST_LIMIT = 5000;

const getUser = async () => {
  try {
    const { data: { session } } = await supabaseAuth.auth.getSession();
    return session?.user || null;
  } catch {
    return null;
  }
};

export const getEffectiveUserId = async () => {
  try {
    const viewAs = localStorage.getItem(VIEW_AS_KEY);
    if (viewAs) return viewAs;
  } catch {
    // localStorage unavailable
  }
  const user = await getUser();
  return user?.id || null;
};

// Resolves the signed-in user + effective ("view as") owner. `ownerId` is only set when viewing as
// someone else; the gateway honours it for admins only and otherwise scopes to the caller.
const getOwnerContext = async () => {
  const user = await getUser();
  const effectiveUserId = await getEffectiveUserId();
  const ownerId = effectiveUserId && user?.id && effectiveUserId !== user.id ? effectiveUserId : undefined;
  return { user, effectiveUserId, ownerId };
};

const listOwned = (entityType, ownerId, opts = {}) =>
  listSpokeEntities(entityType, { limit: LIST_LIMIT, ...opts, ...(ownerId ? { ownerId } : {}) });

const listFinance = (entityType, opts = {}) =>
  listFinanceEntities(entityType, { limit: LIST_LIMIT, ...opts });

// Stamp the target owner on writes when viewing as another user (admin-only server-side).
const withOwner = (data, ownerId) => (ownerId ? { ...data, owner_id: ownerId } : data);

const sourceIdOf = (rec) => rec?._source?.id ?? rec?._raw?.data?._source?.id ?? null;

const bySortOrder = (a, b) => (Number(a.sort_order ?? 9999) - Number(b.sort_order ?? 9999))
  || String(a.name || '').localeCompare(String(b.name || ''));

const slugPart = (value) => String(value ?? '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 60);

const getMembership = async (userId, ownerId) => {
  if (!userId) return null;
  try {
    const rows = await listOwned('org_membership', ownerId, { limit: 50 });
    const mine = rows.find((r) => r.user_id === userId) || rows[0];
    if (!mine) return null;
    return { org_id: mine.org_id || null, role: mine.role || null };
  } catch {
    return null;
  }
};

// ─── Chart of accounts / client input categories ─────────────────────────────

const loadCategorySource = async (ownerId) => {
  const categories = await listOwned('tax_input_category', ownerId).catch(() => []);
  if (categories.length > 0) return { entityType: 'tax_input_category', rows: categories };
  const accounts = await listOwned('coa_account', ownerId).catch(() => []);
  return { entityType: 'coa_account', rows: accounts };
};

export const getClientCategories = async () => {
  try {
    const { effectiveUserId, ownerId } = await getOwnerContext();
    if (!effectiveUserId) return [];
    const { rows } = await loadCategorySource(ownerId);
    return [...rows].sort(bySortOrder);
  } catch {
    return [];
  }
};

export const getChartOfAccounts = getClientCategories;
export const fetchCOA = getClientCategories;
export const getCOA = getClientCategories;
export const listAccounts = getClientCategories;
export const getAccounts = getClientCategories;

export const createAccount = async ({ name, type, section }) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) throw new Error('Not authenticated');
  const membership = await getMembership(effectiveUserId, ownerId);
  const { entityType } = await loadCategorySource(ownerId);
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('Account name is required');
  const payload = withOwner({
    org_id: membership?.org_id || null,
    user_id: user.id,
    name: trimmed,
    type,
    section: section || null,
    sort_order: 999,
  }, ownerId);
  const slugPrefix = entityType === 'tax_input_category' ? 'tic' : 'coa';
  return saveSpokeEntity(entityType, payload, {
    slug: `${slugPrefix}-${slugPart(trimmed)}-${Date.now()}`,
    name: trimmed,
  });
};

export const deleteAccount = async (id) => {
  if (!id) throw new Error('Account id is required');
  try {
    await archiveSpokeEntity(id, 'tax_input_category');
    return true;
  } catch {
    await archiveSpokeEntity(id, 'coa_account');
    return true;
  }
};

// Copies shared `coa_template` entities into the caller's `coa_account` entities when the caller has none.
export const populateDefaultChartOfAccounts = async () => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) throw new Error('Not authenticated');
  const existing = await listOwned('coa_account', ownerId);
  if (existing.length > 0) return { created: 0, existing: existing.length };

  const templates = await listSpokeEntities('coa_template', { limit: 1000 });
  if (templates.length === 0) throw new Error('No chart of accounts template available');
  const membership = await getMembership(effectiveUserId, ownerId);

  let created = 0;
  for (const tpl of [...templates].sort(bySortOrder)) {
    const rest = { ...(tpl._raw?.data || {}) };
    for (const k of ['_source', 'owner_id', 'created_at', 'updated_at']) delete rest[k];
    await saveSpokeEntity('coa_account', withOwner({
      ...rest,
      template_id: tpl.id,
      template_parent_id: tpl.parent_id || null,
      template_source_id: sourceIdOf(tpl),
      org_id: membership?.org_id || null,
      user_id: user.id,
    }, ownerId), { slug: `coa-from-${tpl.id}`, name: rest.name || tpl.name });
    created += 1;
  }
  return { created, existing: 0 };
};

export const populateChartOfAccounts = populateDefaultChartOfAccounts;

// ─── Tax entries (finance.entities primary, legacy saas fallback) ─────────────

const toEntryShape = (rec, categoryById) => {
  const categoryId = rec.category_id ?? rec.account_id ?? null;
  return {
    ...rec,
    category_id: categoryId,
    account_id: categoryId,
    year: rec.year != null ? Number(rec.year) : null,
    amount: Number(rec.amount) || 0,
    category: categoryById.get(categoryId) || null,
  };
};

const LOCAL_ENTRIES_KEY_PREFIX = 'cloudbaud_tax_local_entries_';
const LOCAL_LINES_KEY_PREFIX = 'cloudbaud_tax_local_lines_';
const LOCAL_MONTHLY_KEY_PREFIX = 'cloudbaud_tax_monthly_ledger_';

const readLocalEntriesForYear = (yr) => {
  try {
    const raw = localStorage.getItem(`${LOCAL_ENTRIES_KEY_PREFIX}${yr}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const getLocalFallbackEntries = (year) => {
  try {
    if (year != null && year !== '') {
      return readLocalEntriesForYear(Number(year));
    }
    const all = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LOCAL_ENTRIES_KEY_PREFIX)) {
        const yr = k.slice(LOCAL_ENTRIES_KEY_PREFIX.length);
        all.push(...readLocalEntriesForYear(yr));
      }
    }
    return all;
  } catch {
    return [];
  }
};

const saveLocalFallbackEntry = (year, entry) => {
  try {
    const yr = Number(year);
    const list = readLocalEntriesForYear(yr);
    const clean = stripForbiddenTaxPii(entry);
    const cid = String(clean.category_id || clean.account_id || '');
    const next = [
      ...list.filter((item) => String(item.category_id || item.account_id || '') !== cid),
      { ...clean, year: yr },
    ];
    localStorage.setItem(`${LOCAL_ENTRIES_KEY_PREFIX}${yr}`, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
};

const getLocalFallbackLines = (year) => {
  try {
    const raw = localStorage.getItem(`${LOCAL_LINES_KEY_PREFIX}${Number(year)}`);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const saveLocalFallbackLine = (year, formCode, lineNo, payload) => {
  try {
    const yr = Number(year);
    const map = getLocalFallbackLines(yr);
    const key = `${String(formCode).toUpperCase()}:${String(lineNo)}`;
    map[key] = {
      ...(map[key] || {}),
      ...stripForbiddenTaxPii(payload),
      tax_year: yr,
      form_code: String(formCode).toUpperCase(),
      line_no: String(lineNo),
      updated_at: new Date().toISOString(),
    };
    localStorage.setItem(`${LOCAL_LINES_KEY_PREFIX}${yr}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
};

export const getTaxEntries = async (year) => {
  const { effectiveUserId, ownerId } = await getOwnerContext();
  const localRows = getLocalFallbackEntries(year);
  if (!effectiveUserId) return localRows;
  try {
    const yearFilter = year != null && year !== '' ? String(year) : undefined;
    const [entries, legacyValues, categorySource] = await Promise.all([
      listFinance('tax_entry', { filters: yearFilter ? { year: yearFilter } : undefined }),
      listOwned('tax_input_value', ownerId, { filters: yearFilter ? { tax_year: yearFilter } : undefined }).catch(() => []),
      loadCategorySource(ownerId),
    ]);

    const categoryById = new Map();
    const categoryByLegacyId = new Map();
    for (const cat of categorySource.rows) {
      categoryById.set(cat.id, cat);
      const legacyId = sourceIdOf(cat);
      if (legacyId != null) categoryByLegacyId.set(String(legacyId), cat);
    }

    const result = entries.map((e) => toEntryShape(e, categoryById));
    const seen = new Set(result.map((e) => `${e.category_id}-${e.year}`));

    // Legacy seeded values: resolve legacy category ids to entity ids; finance tax_entry wins when both exist.
    for (const v of legacyValues) {
      const legacyCat = v.category_id != null ? categoryByLegacyId.get(String(v.category_id)) : null;
      const categoryId = legacyCat?.id || (categoryById.has(v.category_id) ? v.category_id : null);
      const entryYear = v.tax_year != null ? Number(v.tax_year) : (v.year != null ? Number(v.year) : null);
      if (!categoryId || entryYear == null) continue;
      const key = `${categoryId}-${entryYear}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(toEntryShape({
        ...v,
        category_id: categoryId,
        year: entryYear,
        amount: v.amount,
        notes: v.user_notes ?? v.notes ?? null,
        source: 'tax_input_value',
      }, categoryById));
    }

    // Local fallback entries (offline / pre-auth extraction cache): remote always wins when both exist
    for (const loc of localRows) {
      const cid = loc.category_id ?? loc.account_id;
      const entryYear = loc.year != null ? Number(loc.year) : (year != null ? Number(year) : null);
      if (!cid || entryYear == null) continue;
      const key = `${cid}-${entryYear}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(toEntryShape(loc, categoryById));
    }

    return result;
  } catch {
    return localRows;
  }
};

// Upserts the single tax_entry for (owner, year, category) in finance.entities, merging `patch` into existing data.
export const upsertTaxEntry = async (categoryId, year, patch = {}) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) throw new Error('Not auth');
  if (!categoryId) throw new Error('Category id is required');
  const yearNum = Number(year);
  const [existing] = await listFinance('tax_entry', {
    limit: 1,
    filters: { category_id: categoryId, year: String(yearNum) },
  });
  const membership = existing?.org_id ? { org_id: existing.org_id } : await getMembership(effectiveUserId, ownerId);
  const base = existing ? { ...(existing._raw?.data || {}) } : {};
  const cleanPatch = stripForbiddenTaxPii(patch);
  return saveFinanceEntity('tax_entry', withOwner({
    ...base,
    ...cleanPatch,
    org_id: membership?.org_id || base.org_id || null,
    user_id: user.id,
    year: yearNum,
    category_id: categoryId,
    account_id: categoryId,
    updated_at: new Date().toISOString(),
  }, ownerId), { slug: `te-${yearNum}-${categoryId}`, name: `${yearNum} ${categoryId}` });
};

export const updateTaxCell = async (categoryId, year, amount, notes = null) =>
  upsertTaxEntry(categoryId, year, { amount: Number(amount) || 0, notes });

const getTaxDocuments = async (filters) => listFinance('tax_document', { filters });

const docPublicUrl = (doc) => {
  const path = doc?.file_path || doc?.storage_path;
  if (!path) return '';
  try {
    const { data } = supabaseAuth.storage.from(doc.bucket || TAX_DOC_BUCKET).getPublicUrl(path);
    return data?.publicUrl || '';
  } catch {
    return '';
  }
};

export const getYearReturns = async (year) => {
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId) return year ? [] : {};
  if (year) return getTaxEntries(year);
  try {
    const docs = await getTaxDocuments({ doc_type: 'RETURN' });
    const map = {};
    for (const doc of [...docs].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))) {
      if (doc.year == null) continue;
      map[String(doc.year)] = { fileName: doc.file_name || doc.filename, fileUrl: docPublicUrl(doc), docId: doc.id };
    }
    return map;
  } catch {
    return {};
  }
};

export const getTaxReturns = getYearReturns;
export const listReturns = getYearReturns;
export const fetchYearReturns = getYearReturns;

export const getRowAttachments = async () => {
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId) return {};
  try {
    const docs = await getTaxDocuments({ doc_type: 'ROW_ATTACHMENT' });
    const map = {};
    for (const doc of docs) {
      if (!doc.row_id || map[doc.row_id]) continue;
      map[doc.row_id] = { fileName: doc.file_name || doc.filename, fileUrl: docPublicUrl(doc), docId: doc.id };
    }
    return map;
  } catch {
    return {};
  }
};

// ─── Tax state (finance.entities) ───────────────────────────────────────────

export const loadTaxState = async () => {
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId) return null;
  try {
    const [state] = await listFinance('tax_state', { limit: 1 });
    return state || null;
  } catch {
    return null;
  }
};

export const saveTaxState = async (state) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) return false;
  try {
    const membership = await getMembership(effectiveUserId, ownerId);
    await saveFinanceEntity('tax_state', withOwner({
      org_id: membership?.org_id || null,
      user_id: user.id,
      years: state?.years,
      tax_data: state?.taxData,
      col_widths: state?.colWidths,
      row_heights: state?.rowHeights,
      updated_at: new Date().toISOString(),
    }, ownerId), { slug: 'tax-state', name: 'Tax state' });
    return true;
  } catch {
    return false;
  }
};

// ─── Documents (finance.entities) ───────────────────────────────────────────

export const getMyDocuments = async (year) => {
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId) return [];
  try {
    return await getTaxDocuments(year ? { year: String(year) } : undefined);
  } catch {
    return [];
  }
};

export const getViewAs = () => {
  try {
    return localStorage.getItem(VIEW_AS_KEY) || '';
  } catch {
    return '';
  }
};

export const setViewAs = (userId) => {
  if (!userId) localStorage.removeItem(VIEW_AS_KEY);
  else localStorage.setItem(VIEW_AS_KEY, userId);
  window.dispatchEvent(new Event('finance_view_as_changed'));
};

export const uploadTaxDocument = async (file, yearOrOptions, categoryIdArg) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) throw new Error('Not authenticated');
  const opts = yearOrOptions && typeof yearOrOptions === 'object'
    ? yearOrOptions
    : { year: yearOrOptions, categoryId: categoryIdArg };
  const year = opts.year != null && opts.year !== '' ? Number(opts.year) : null;
  const categoryId = opts.categoryId ?? categoryIdArg ?? null;
  const membership = await getMembership(effectiveUserId, ownerId);
  const folder = membership?.org_id || effectiveUserId;

  const stamp = Date.now();
  const fileName = `${year ?? 'unassigned'}/${stamp}_${file.name}`;
  const filePath = `${folder}/${fileName}`;

  const { error: uploadError } = await supabaseAuth.storage
    .from(TAX_DOC_BUCKET)
    .upload(filePath, file);

  if (uploadError) {
    console.warn('Storage upload error:', uploadError);
  }

  try {
    return await saveFinanceEntity('tax_document', withOwner({
      org_id: membership?.org_id || null,
      user_id: user.id,
      year,
      tax_year: year,
      category_id: categoryId,
      doc_type: opts.type || 'SUPPORTING',
      row_id: opts.rowId || null,
      bucket: TAX_DOC_BUCKET,
      file_name: file.name,
      filename: file.name,
      file_path: filePath,
      storage_path: filePath,
      file_size: file.size,
      mime_type: file.type || 'application/octet-stream',
      status: 'verified',
      created_at: new Date().toISOString(),
    }, ownerId), { slug: `td-${stamp}-${slugPart(file.name)}`, name: file.name });
  } catch (dbError) {
    console.warn('DB record insert error:', dbError);
    return { name: file.name, path: filePath };
  }
};

export const linkDocumentToCell = async (documentId, categoryId, year) => {
  const user = await getUser();
  if (!user) throw new Error('Not authenticated');
  try {
    if (documentId && typeof documentId === 'object' && typeof categoryId === 'string') {
      return await patchFinanceEntityData(categoryId, { cell_ref: documentId });
    }
    const patch = { category_id: categoryId };
    if (year != null && year !== '') {
      patch.year = Number(year);
      patch.tax_year = Number(year);
    }
    return await patchFinanceEntityData(documentId, patch);
  } catch (error) {
    console.warn('Link doc to cell error:', error);
    return null;
  }
};

export const linkDocumentToEntry = async (entryId, documentId) => {
  const { user } = await getOwnerContext();
  if (!user) throw new Error('Not authenticated');
  if (!entryId || !documentId) return null;
  try {
    const [entry] = await listFinance('tax_entry', { id: entryId, limit: 1 });
    const docIds = Array.from(new Set([...(Array.isArray(entry?.doc_ids) ? entry.doc_ids : []), documentId]));
    const updated = await patchFinanceEntityData(entryId, { doc_ids: docIds });
    await patchFinanceEntityData(documentId, { entry_id: entryId }).catch(() => null);
    return updated;
  } catch (error) {
    console.warn('Link doc to entry error:', error);
    return null;
  }
};

// ─── Signed URLs, Form 1040 Returns, Review Threads, Lifecycle, Assumptions ──

export const resolveTaxDocumentUrl = async (doc) => {
  const path = doc?.file_path || doc?.storage_path;
  if (!path) return '';
  const bucket = doc.bucket || TAX_DOC_BUCKET;
  try {
    const { data, error } = await supabaseAuth.storage.from(bucket).createSignedUrl(path, 3600);
    if (!error && data?.signedUrl) return data.signedUrl;
  } catch {
    // Fall back to public URL below
  }
  return docPublicUrl(doc);
};

export const getYearReturnDocument = async (year) => {
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId || year == null || year === '') return null;
  try {
    const docs = await getTaxDocuments({ doc_type: 'RETURN', year: String(year) });
    if (!docs || docs.length === 0) return null;
    const sorted = [...docs].sort((a, b) =>
      String(b.created_at || b.updated_at || '').localeCompare(String(a.created_at || a.updated_at || ''))
    );
    const latest = sorted[0];
    if (!latest) return null;
    const fileUrl = await resolveTaxDocumentUrl(latest);
    return {
      id: latest.id,
      fileName: latest.file_name || latest.filename || `Form 1040 Return ${year}.pdf`,
      fileUrl,
      storagePath: latest.file_path || latest.storage_path || '',
      uploadedAt: latest.created_at || latest.updated_at || null,
    };
  } catch {
    return null;
  }
};

export const uploadYearReturnDocument = async (file, year) => {
  const yearNum = Number(year);
  const record = await uploadTaxDocument(file, { year: yearNum, type: 'RETURN' });
  const fileUrl = await resolveTaxDocumentUrl(record);
  return {
    ...record,
    fileName: file.name,
    fileUrl,
  };
};

export const getTaxReviewThreads = async (year) => {
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId) return {};
  try {
    const rows = await listFinance('tax_review_thread', {
      filters: year != null && year !== '' ? { year: String(year) } : undefined,
    });
    const map = {};
    for (const row of rows) {
      const key = row.thread_key || row.id;
      if (!key) continue;
      map[key] = {
        id: key,
        targetType: row.targetType || null,
        targetId: row.targetId || null,
        targetTitle: row.targetTitle || row.name || '',
        year: row.year != null ? Number(row.year) : Number(year),
        status: row.status || 'pending',
        comments: Array.isArray(row.comments) ? row.comments : [],
        updatedAt: row.updatedAt || row.updated_at || null,
        googleCommentId: row.googleCommentId || null,
        isGoogleSync: Boolean(row.isGoogleSync),
      };
    }
    return map;
  } catch {
    return {};
  }
};

export const saveTaxReviewThread = async (thread) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user || !thread) return null;
  const yearNum = Number(thread.year);
  const targetType = String(thread.targetType || 'item');
  const targetId = String(thread.targetId || thread.id || 'thread');
  const membership = await getMembership(effectiveUserId, ownerId);
  const slug = `th-${slugPart(targetType)}-${slugPart(targetId)}-${Number.isFinite(yearNum) ? yearNum : 'all'}`;
  const threadKey = thread.id || `th_${targetType}_${targetId}_${yearNum}`;
  return saveFinanceEntity(
    'tax_review_thread',
    withOwner(
      {
        org_id: membership?.org_id || null,
        user_id: user.id,
        thread_key: threadKey,
        targetType,
        targetId,
        targetTitle: thread.targetTitle || targetId,
        year: Number.isFinite(yearNum) ? yearNum : null,
        status: thread.status || 'pending',
        comments: Array.isArray(thread.comments) ? thread.comments : [],
        googleCommentId: thread.googleCommentId || null,
        isGoogleSync: Boolean(thread.isGoogleSync),
        updatedAt: thread.updatedAt || new Date().toISOString(),
      },
      ownerId
    ),
    { slug, name: thread.targetTitle || threadKey }
  );
};

export const getTaxYearLifecycle = async (year) => {
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId || year == null || year === '') return null;
  const yearNum = Number(year);
  try {
    const [row] = await listFinance('tax_year_lifecycle', {
      slug: `lifecycle-${yearNum}`,
      limit: 1,
    });
    if (!row) return null;
    return {
      year: yearNum,
      activeStage: Number.isFinite(Number(row.active_stage)) ? Number(row.active_stage) : 0,
      checklist: row.checklist && typeof row.checklist === 'object' ? row.checklist : {},
      isLocked: Boolean(row.is_locked),
      updated_at: row.updated_at || null,
    };
  } catch {
    return null;
  }
};

export const saveTaxYearLifecycle = async (year, lifecycle = {}) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user || year == null || year === '') return null;
  const yearNum = Number(year);
  const membership = await getMembership(effectiveUserId, ownerId);
  return saveFinanceEntity(
    'tax_year_lifecycle',
    withOwner(
      {
        org_id: membership?.org_id || null,
        user_id: user.id,
        year: yearNum,
        tax_year: yearNum,
        active_stage: Number(lifecycle.activeStage ?? 0),
        checklist: lifecycle.checklist && typeof lifecycle.checklist === 'object' ? lifecycle.checklist : {},
        is_locked: Boolean(lifecycle.isLocked),
        updated_at: new Date().toISOString(),
      },
      ownerId
    ),
    { slug: `lifecycle-${yearNum}`, name: `Tax Year ${yearNum} Lifecycle` }
  );
};

export const getTaxAssumptionsMatrix = async () => {
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId) return null;
  try {
    const [row] = await listFinance('tax_assumptions', {
      slug: 'tax-assumptions-matrix',
      limit: 1,
    });
    return row?.matrix && typeof row.matrix === 'object' ? row.matrix : null;
  } catch {
    return null;
  }
};

export const saveTaxAssumptionsMatrix = async (matrix) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user || !matrix || typeof matrix !== 'object') return null;
  const membership = await getMembership(effectiveUserId, ownerId);
  return saveFinanceEntity(
    'tax_assumptions',
    withOwner(
      {
        org_id: membership?.org_id || null,
        user_id: user.id,
        matrix,
        updated_at: new Date().toISOString(),
      },
      ownerId
    ),
    { slug: 'tax-assumptions-matrix', name: 'Tax Assumptions Matrix' }
  );
};

// ─── Form 1040 Baseline Helpers (Household, Subjects, Returns) ───────────────

export const listTaxHousehold = async () => listFinance('person');
export const listTaxSubjects = async () => listFinance('tax_subject');
export const listTaxReturns = async () => listFinance('tax_return');

export const getTaxReturn = async (year) => {
  const yearNum = Number(year);
  if (!Number.isFinite(yearNum)) return null;
  const [row] = await listFinance('tax_return', { slug: `return-${yearNum}`, limit: 1 });
  return row || null;
};

export const saveTaxReturn = async (year, patch = {}) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) throw new Error('Not authenticated');
  const yearNum = Number(year);
  if (!Number.isFinite(yearNum)) throw new Error('Valid tax year is required');

  const slug = `return-${yearNum}`;
  const [existing] = await listFinance('tax_return', { slug, limit: 1 });
  const membership = existing?.org_id ? { org_id: existing.org_id } : await getMembership(effectiveUserId, ownerId);
  const cleanPatch = stripForbiddenTaxPii(patch);
  const prevData = existing?._raw?.data ? stripForbiddenTaxPii(existing._raw.data) : {};

  return saveFinanceEntity(
    'tax_return',
    withOwner(
      {
        ...prevData,
        ...cleanPatch,
        org_id: membership?.org_id || prevData.org_id || null,
        user_id: user.id,
        tax_year: yearNum,
        updated_at: new Date().toISOString(),
      },
      ownerId
    ),
    { slug, name: `${yearNum} Federal Return (MFJ)` }
  );
};

// ─── Form 1040 Tax Lines & Carryforwards (Synolic PII-safe + no-op deduped) ──

const FORBIDDEN_PII_KEYS = new Set([
  'ssn',
  'tin',
  'dob',
  'date_of_birth',
  'routing_number',
  'account_number',
  'bank_account_number',
]);

export function stripForbiddenTaxPii(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {};
  const clean = {};
  for (const [k, v] of Object.entries(payload)) {
    if (FORBIDDEN_PII_KEYS.has(String(k).trim().toLowerCase())) continue;
    clean[k] = v;
  }
  return clean;
}

const normalizeOptionalAmount = (val) => {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
};

export const getTaxLines = async (year) => {
  const { effectiveUserId } = await getOwnerContext();
  const localMap = year != null && year !== '' ? getLocalFallbackLines(year) : {};
  if (!effectiveUserId) return localMap;
  try {
    const rows = await listFinance('tax_line', {
      filters: year != null && year !== '' ? { tax_year: String(Number(year)) } : undefined,
    });
    const map = { ...localMap };
    for (const row of rows) {
      const formCode = String(row.form_code || '').trim().toUpperCase();
      const lineNo = String(row.line_no || '').trim();
      if (!formCode || !lineNo) continue;
      const key = `${formCode}:${lineNo}`;
      map[key] = {
        id: row.id,
        slug: row.slug,
        tax_year: row.tax_year != null ? Number(row.tax_year) : Number(year),
        form_code: formCode,
        line_no: lineNo,
        label: row.label || row.name || '',
        amount_draft: row.amount_draft != null ? Number(row.amount_draft) : null,
        amount_cpa: row.amount_cpa != null ? Number(row.amount_cpa) : null,
        lacerte_screen: row.lacerte_screen || null,
        notes: row.notes || '',
        status: row.status || 'pending',
        needs_review: Boolean(row.needs_review),
        updated_at: row.updated_at || null,
      };
    }
    return map;
  } catch {
    return localMap;
  }
};

export const saveTaxLine = async (year, formCode, lineNo, patch = {}) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) throw new Error('Not authenticated');
  const yearNum = Number(year);
  const normForm = String(formCode || '').trim().toUpperCase();
  const normLine = String(lineNo || '').trim();
  if (!Number.isFinite(yearNum) || !normForm || !normLine) {
    throw new Error('year, formCode, and lineNo are required');
  }

  const slug = `tl-${yearNum}-${slugPart(normForm)}-${slugPart(normLine)}`;
  const [existing] = await listFinance('tax_line', {
    limit: 1,
    filters: { tax_year: String(yearNum), form_code: normForm, line_no: normLine },
  });

  const cleanPatch = stripForbiddenTaxPii(patch);
  const prevData = existing?._raw?.data ? stripForbiddenTaxPii(existing._raw.data) : {};

  const nextAmountDraft =
    'amount_draft' in cleanPatch && cleanPatch.amount_draft !== undefined
      ? normalizeOptionalAmount(cleanPatch.amount_draft)
      : normalizeOptionalAmount(existing?.amount_draft ?? prevData.amount_draft ?? null);

  const nextAmountCpa =
    'amount_cpa' in cleanPatch && cleanPatch.amount_cpa !== undefined
      ? normalizeOptionalAmount(cleanPatch.amount_cpa)
      : normalizeOptionalAmount(existing?.amount_cpa ?? prevData.amount_cpa ?? null);

  const nextLabel =
    'label' in cleanPatch && cleanPatch.label !== undefined
      ? String(cleanPatch.label || '')
      : String(existing?.label ?? prevData.label ?? '');

  const nextNotes =
    'notes' in cleanPatch && cleanPatch.notes !== undefined
      ? String(cleanPatch.notes || '')
      : String(existing?.notes ?? prevData.notes ?? '');

  const nextStatus =
    'status' in cleanPatch && cleanPatch.status !== undefined
      ? String(cleanPatch.status || 'pending')
      : String(existing?.status ?? prevData.status ?? 'pending');

  const nextNeedsReview =
    'needs_review' in cleanPatch && cleanPatch.needs_review !== undefined
      ? Boolean(cleanPatch.needs_review)
      : Boolean(existing?.needs_review ?? prevData.needs_review ?? false);

  if (existing) {
    const prevDraft = normalizeOptionalAmount(existing.amount_draft ?? prevData.amount_draft ?? null);
    const prevCpa = normalizeOptionalAmount(existing.amount_cpa ?? prevData.amount_cpa ?? null);
    const prevLabel = String(existing.label ?? prevData.label ?? '');
    const prevNotes = String(existing.notes ?? prevData.notes ?? '');
    const prevStatus = String(existing.status ?? prevData.status ?? 'pending');
    const prevNeedsReview = Boolean(existing.needs_review ?? prevData.needs_review ?? false);

    if (
      prevDraft === nextAmountDraft &&
      prevCpa === nextAmountCpa &&
      prevLabel === nextLabel &&
      prevNotes === nextNotes &&
      prevStatus === nextStatus &&
      prevNeedsReview === nextNeedsReview
    ) {
      return { action: 'unchanged', entity: existing };
    }
  }

  const membership = existing?.org_id
    ? { org_id: existing.org_id }
    : await getMembership(effectiveUserId, ownerId);

  const mergedPayload = {
    ...prevData,
    ...cleanPatch,
    org_id: membership?.org_id || prevData.org_id || null,
    user_id: user.id,
    tax_year: yearNum,
    form_code: normForm,
    line_no: normLine,
    label: nextLabel,
    amount_draft: nextAmountDraft,
    amount_cpa: nextAmountCpa,
    notes: nextNotes,
    status: nextStatus,
    needs_review: nextNeedsReview,
    updated_at: new Date().toISOString(),
  };

  const saved = await saveFinanceEntity(
    'tax_line',
    withOwner(mergedPayload, ownerId),
    {
      slug: existing?.slug || slug,
      name: nextLabel || `${normForm} Line ${normLine} (${yearNum})`,
    }
  );
  return { action: existing ? 'updated' : 'created', entity: saved };
};

export const getTaxCarryforwards = async (year) => {
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId) return [];
  try {
    const rows = await listFinance('tax_carryforward');
    const mapped = (rows || []).map((r) => ({
      id: r.id,
      slug: r.slug,
      kind: r.kind || '',
      from_year: r.from_year != null ? Number(r.from_year) : null,
      to_year: r.to_year != null ? Number(r.to_year) : null,
      amount: Number(r.amount) || 0,
      notes: r.notes || '',
      updated_at: r.updated_at || null,
    }));
    if (year == null || year === '') return mapped;
    const yearNum = Number(year);
    return mapped.filter((r) => r.to_year === yearNum || r.from_year === yearNum);
  } catch {
    return [];
  }
};

export const saveTaxCarryforward = async ({ kind, fromYear, toYear, amount, notes = '' } = {}) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) throw new Error('Not authenticated');
  const normKind = String(kind || '').trim();
  const fromYearNum = Number(fromYear);
  const toYearNum = Number(toYear);
  const normAmount = Number(amount) || 0;
  const normNotes = String(notes || '');
  if (!normKind || !Number.isFinite(fromYearNum) || !Number.isFinite(toYearNum)) {
    throw new Error('kind, fromYear, and toYear are required');
  }

  const slug = `cf-${slugPart(normKind)}-${fromYearNum}-${toYearNum}`;
  const [existing] = await listFinance('tax_carryforward', {
    limit: 1,
    filters: { kind: normKind, from_year: String(fromYearNum), to_year: String(toYearNum) },
  });

  if (existing) {
    const prevAmount = Number(existing.amount) || 0;
    const prevNotes = String(existing.notes || '');
    if (prevAmount === normAmount && prevNotes === normNotes) {
      return { action: 'unchanged', entity: existing };
    }
  }

  const membership = existing?.org_id
    ? { org_id: existing.org_id }
    : await getMembership(effectiveUserId, ownerId);

  const payload = stripForbiddenTaxPii({
    ...(existing?._raw?.data || {}),
    org_id: membership?.org_id || existing?.org_id || null,
    user_id: user.id,
    kind: normKind,
    from_year: fromYearNum,
    to_year: toYearNum,
    amount: normAmount,
    notes: normNotes,
    updated_at: new Date().toISOString(),
  });

  const saved = await saveFinanceEntity(
    'tax_carryforward',
    withOwner(payload, ownerId),
    { slug: existing?.slug || slug, name: `${normKind} (${fromYearNum} -> ${toYearNum})` }
  );
  return { action: existing ? 'updated' : 'created', entity: saved };
};

// ─── Taxpayer & CPA (Lacerte) Checklist Persistence (finance.entities) ───────

const stableJson = (val) => {
  try {
    return JSON.stringify(val ?? {});
  } catch {
    return '{}';
  }
};

export const getTaxChecklistState = async (year) => {
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId) return { permState: null, annualState: null, cpaState: null };
  const yearNum = Number(year);
  try {
    const [permRows, yearRows] = await Promise.all([
      listFinance('tax_checklist_state', { slug: 'checklist-permanent', limit: 1 }).catch(() => []),
      Number.isFinite(yearNum)
        ? listFinance('tax_checklist_state', { slug: `checklist-year-${yearNum}`, limit: 1 }).catch(() => [])
        : Promise.resolve([]),
    ]);
    const permRow = permRows?.[0] || null;
    const yearRow = yearRows?.[0] || null;
    return {
      permState: permRow?.perm_state && typeof permRow.perm_state === 'object' ? permRow.perm_state : null,
      annualState: yearRow?.annual_state && typeof yearRow.annual_state === 'object' ? yearRow.annual_state : null,
      cpaState: yearRow?.cpa_state && typeof yearRow.cpa_state === 'object' ? yearRow.cpa_state : null,
      updated_at: yearRow?.updated_at || permRow?.updated_at || null,
    };
  } catch {
    return { permState: null, annualState: null, cpaState: null };
  }
};

export const saveTaxChecklistState = async (year, { permState, annualState, cpaState } = {}) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) return { action: 'skipped' };
  const membership = await getMembership(effectiveUserId, ownerId);
  const results = {};

  if (permState && typeof permState === 'object') {
    const cleanPerm = stripForbiddenTaxPii(permState);
    const [existingPerm] = await listFinance('tax_checklist_state', {
      slug: 'checklist-permanent',
      limit: 1,
    }).catch(() => []);
    if (existingPerm && stableJson(existingPerm.perm_state) === stableJson(cleanPerm)) {
      results.perm = { action: 'unchanged', entity: existingPerm };
    } else {
      const entity = await saveFinanceEntity(
        'tax_checklist_state',
        withOwner(
          {
            ...(existingPerm?._raw?.data || {}),
            org_id: membership?.org_id || existingPerm?.org_id || null,
            user_id: user.id,
            scope: 'permanent',
            perm_state: cleanPerm,
            updated_at: new Date().toISOString(),
          },
          ownerId
        ),
        { slug: 'checklist-permanent', name: 'Permanent Taxpayer Profile Checklist' }
      );
      results.perm = { action: existingPerm ? 'updated' : 'created', entity };
    }
  }

  const yearNum = Number(year);
  if (Number.isFinite(yearNum) && (annualState || cpaState)) {
    const slug = `checklist-year-${yearNum}`;
    const [existingYear] = await listFinance('tax_checklist_state', { slug, limit: 1 }).catch(() => []);
    const nextAnnual =
      annualState && typeof annualState === 'object'
        ? stripForbiddenTaxPii(annualState)
        : stripForbiddenTaxPii(existingYear?.annual_state || {});
    const nextCpa =
      cpaState && typeof cpaState === 'object'
        ? stripForbiddenTaxPii(cpaState)
        : stripForbiddenTaxPii(existingYear?.cpa_state || {});

    if (
      existingYear &&
      stableJson(existingYear.annual_state) === stableJson(nextAnnual) &&
      stableJson(existingYear.cpa_state) === stableJson(nextCpa)
    ) {
      results.year = { action: 'unchanged', entity: existingYear };
    } else {
      const entity = await saveFinanceEntity(
        'tax_checklist_state',
        withOwner(
          {
            ...(existingYear?._raw?.data || {}),
            org_id: membership?.org_id || existingYear?.org_id || null,
            user_id: user.id,
            scope: 'annual',
            tax_year: yearNum,
            annual_state: nextAnnual,
            cpa_state: nextCpa,
            updated_at: new Date().toISOString(),
          },
          ownerId
        ),
        { slug, name: `Tax Checklists ${yearNum}` }
      );
      results.year = { action: existingYear ? 'updated' : 'created', entity };
    }
  }

  return results;
};

/**
 * Persist an extracted PDF population plan to tax_entry + tax_line (Draft ONLY — never overwrites amount_cpa).
 * Falls back cleanly to persistent localStorage cache if unauthenticated/offline so local tests always work.
 */
export const applyExtractedPlanToForm1040 = async ({ year, plan, docMeta = {} } = {}) => {
  const yearNum = Number(year);
  if (!Number.isFinite(yearNum) || !plan) {
    throw new Error('year and plan are required');
  }

  const entryMutations = Array.isArray(plan.entryMutations) ? plan.entryMutations : [];
  const taxLinePayloads = Array.isArray(plan.taxLinePayloads) ? plan.taxLinePayloads : [];
  const formType = String(docMeta.formType || 'TAX_DOC');
  const sourceDocId = docMeta.docId || null;
  const sourceDocName = docMeta.fileName || null;

  let persistedToCloud = false;
  let entriesSaved = 0;
  let linesSaved = 0;

  const { user } = await getOwnerContext();

  for (const mut of entryMutations) {
    const entryPayload = stripForbiddenTaxPii({
      amount: mut.nextAmount,
      amount_draft: mut.nextAmount,
      category_id: mut.categoryId,
      account_id: mut.categoryId,
      category_name: mut.categoryName,
      source: 'PDF_EXTRACTION',
      extracted_form_type: formType,
      source_doc_id: sourceDocId,
      source_doc_name: sourceDocName,
      notes: `Extracted from ${sourceDocName || formType} (${(mut.sourceBoxes || []).join(', ')})`,
      updated_at: new Date().toISOString(),
    });

    // Always update local fallback cache for immediate offline resilience
    saveLocalFallbackEntry(yearNum, entryPayload);

    if (user) {
      try {
        await upsertTaxEntry(mut.categoryId, yearNum, entryPayload);
        persistedToCloud = true;
      } catch (err) {
        console.warn('[applyExtractedPlanToForm1040] Remote tax_entry upsert fallback to local:', err);
      }
    }
    entriesSaved += 1;
  }

  // Persist Draft values across all affected Form 1040 & Schedule lines (preserving amount_cpa!)
  const linesToSave = taxLinePayloads.filter((l) => l.changed);
  for (const line of linesToSave) {
    saveLocalFallbackLine(yearNum, line.formCode, line.lineNo, {
      label: line.label,
      amount_draft: line.amount_draft,
    });

    if (user) {
      try {
        await saveTaxLine(yearNum, line.formCode, line.lineNo, {
          label: line.label,
          amount_draft: line.amount_draft,
        });
        persistedToCloud = true;
      } catch (err) {
        console.warn('[applyExtractedPlanToForm1040] Remote tax_line save fallback to local:', err);
      }
    }
    linesSaved += 1;
  }

  // Optionally annotate the uploaded remote tax_document entity with PII-free extraction summary
  if (user && docMeta.remoteDocId) {
    try {
      await patchFinanceEntityData(
        docMeta.remoteDocId,
        stripForbiddenTaxPii({
          extracted_form_type: formType,
          extracted_year: docMeta.detectedYear || yearNum,
          extracted_payer: docMeta.payerName || null,
          extracted_field_count: Number(docMeta.fieldCount || entryMutations.length),
          extracted_applied_at: new Date().toISOString(),
        })
      );
    } catch (err) {
      console.warn('[applyExtractedPlanToForm1040] tax_document metadata patch skipped:', err);
    }
  }

  return {
    ok: true,
    year: yearNum,
    persistedToCloud,
    entriesSaved,
    linesSaved,
    touchedSections: plan.touchedSections || [],
    changedLineKeys: plan.changedLineKeys || [],
    checklistItemId: plan.checklistItemId || null,
  };
};

// ─── Monthly Tax Ledgers (CB-YY, CC-YY, OC-YY, Home Office) ──────────────────

const readLocalMonthlyLedger = (yearNum, key) => {
  try {
    const raw = localStorage.getItem(`${LOCAL_MONTHLY_KEY_PREFIX}${yearNum}_${key}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeLocalMonthlyLedger = (yearNum, key, payload) => {
  try {
    localStorage.setItem(`${LOCAL_MONTHLY_KEY_PREFIX}${yearNum}_${key}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
};

export const getMonthlyTaxLedger = async (year, ledgerKey) => {
  const yearNum = Number(year);
  const key = String(ledgerKey || 'cb').toLowerCase();
  const local = readLocalMonthlyLedger(yearNum, key);
  const { effectiveUserId } = await getOwnerContext();
  if (!effectiveUserId) return local;
  try {
    const slug = `tml-${yearNum}-${key}`;
    const [rec] = await listFinance('tax_monthly_ledger', { slug, limit: 1 });
    if (rec?.ledger) {
      return rec.ledger;
    }
    return local;
  } catch {
    return local;
  }
};

export const saveMonthlyTaxLedger = async (year, ledgerKey, payload) => {
  const yearNum = Number(year);
  const key = String(ledgerKey || 'cb').toLowerCase();
  const cleanLedger = stripForbiddenTaxPii(payload);
  const stamped = {
    ...cleanLedger,
    year: yearNum,
    ledgerKey: key,
    updated_at: new Date().toISOString(),
  };

  writeLocalMonthlyLedger(yearNum, key, stamped);

  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) {
    return { ok: true, persistedToCloud: false, ledger: stamped };
  }

  try {
    const membership = await getMembership(effectiveUserId, ownerId);
    const slug = `tml-${yearNum}-${key}`;
    await saveFinanceEntity(
      'tax_monthly_ledger',
      withOwner(
        {
          org_id: membership?.org_id || null,
          user_id: user.id,
          year: yearNum,
          ledger_key: key,
          ledger: stamped,
          updated_at: stamped.updated_at,
        },
        ownerId
      ),
      { slug, name: `${yearNum} ${key.toUpperCase()} Monthly Ledger` }
    );
    return { ok: true, persistedToCloud: true, ledger: stamped };
  } catch (err) {
    console.warn('[saveMonthlyTaxLedger] Remote save failed, kept local cache:', err);
    return { ok: true, persistedToCloud: false, ledger: stamped };
  }
};
