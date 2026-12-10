// src/workspace/finance/api/taxService.js
// Finance / tax data layer backed by Synolic Spoke primitives (saas.entities + append-only saas.events)
// via the /api/entities gateway. Legacy finance.* tables, saas.memberships and RPCs are frozen.
//
// Entity types (all owner-scoped server-side; admins may "view as" another owner):
//   org_membership      -> membership / org_id lookup
//   tax_input_category  -> client input categories (primary chart for the tax grid)
//   coa_account         -> chart of accounts (fallback chart + populateDefaultChartOfAccounts target)
//   coa_template        -> canonical chart template (shared, read-only source for population)
//   tax_entry           -> one per owner + year + category (slug `te-<year>-<categoryId>`)
//   tax_input_value     -> legacy seeded values (category_id = legacy id, resolved via `_source.id`)
//   tax_state           -> one per owner (slug `tax-state`)
//   tax_document        -> document records (file bytes stay in Supabase Storage)
import { supabaseAuth } from '@/shared/lib/supabase';
import {
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
  archiveSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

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

// ─── Tax entries ─────────────────────────────────────────────────────────────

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

export const getTaxEntries = async (year) => {
  const { effectiveUserId, ownerId } = await getOwnerContext();
  if (!effectiveUserId) return [];
  try {
    const yearFilter = year != null && year !== '' ? String(year) : undefined;
    const [entries, legacyValues, categorySource] = await Promise.all([
      listOwned('tax_entry', ownerId, { filters: yearFilter ? { year: yearFilter } : undefined }),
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

    // Legacy seeded values: resolve legacy category ids to entity ids; tax_entry wins when both exist.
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
    return result;
  } catch {
    return [];
  }
};

// Upserts the single tax_entry for (owner, year, category), merging `patch` into existing data.
export const upsertTaxEntry = async (categoryId, year, patch = {}) => {
  const { user, effectiveUserId, ownerId } = await getOwnerContext();
  if (!user) throw new Error('Not auth');
  if (!categoryId) throw new Error('Category id is required');
  const yearNum = Number(year);
  const [existing] = await listOwned('tax_entry', ownerId, {
    limit: 1,
    filters: { category_id: categoryId, year: String(yearNum) },
  });
  const membership = existing?.org_id ? { org_id: existing.org_id } : await getMembership(effectiveUserId, ownerId);
  const base = existing ? { ...(existing._raw?.data || {}) } : {};
  return saveSpokeEntity('tax_entry', withOwner({
    ...base,
    ...patch,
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

const getTaxDocuments = async (ownerId, filters) => listOwned('tax_document', ownerId, { filters });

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

// With a year: entries derived from tax_entry for that year (legacy fallback behaviour).
// Without a year: map "year" -> { fileName, fileUrl, docId } built from RETURN tax_document records,
// which is the shape the multi-year dashboards consume.
export const getYearReturns = async (year) => {
  const { effectiveUserId, ownerId } = await getOwnerContext();
  if (!effectiveUserId) return year ? [] : {};
  if (year) return getTaxEntries(year);
  try {
    const docs = await getTaxDocuments(ownerId, { doc_type: 'RETURN' });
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

// Map rowId -> { fileName, fileUrl, docId } from ROW_ATTACHMENT tax_document records.
export const getRowAttachments = async () => {
  const { effectiveUserId, ownerId } = await getOwnerContext();
  if (!effectiveUserId) return {};
  try {
    const docs = await getTaxDocuments(ownerId, { doc_type: 'ROW_ATTACHMENT' });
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

// ─── Tax state ───────────────────────────────────────────────────────────────

export const loadTaxState = async () => {
  const { effectiveUserId, ownerId } = await getOwnerContext();
  if (!effectiveUserId) return null;
  try {
    const [state] = await listOwned('tax_state', ownerId, { limit: 1 });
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
    await saveSpokeEntity('tax_state', withOwner({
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

// ─── Documents ───────────────────────────────────────────────────────────────

export const getMyDocuments = async (year) => {
  const { effectiveUserId, ownerId } = await getOwnerContext();
  if (!effectiveUserId) return [];
  try {
    return await getTaxDocuments(ownerId, year ? { year: String(year) } : undefined);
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

// Accepts (file, year, categoryId) or (file, { year, type, rowId, categoryId }).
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
    return await saveSpokeEntity('tax_document', withOwner({
      org_id: membership?.org_id || null,
      user_id: user.id,
      year,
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

// Accepts (documentId, categoryId, year) or legacy dashboard calls (cellRef, documentId).
export const linkDocumentToCell = async (documentId, categoryId, year) => {
  const user = await getUser();
  if (!user) throw new Error('Not authenticated');
  try {
    if (documentId && typeof documentId === 'object' && typeof categoryId === 'string') {
      return await updateSpokeEntity(categoryId, 'tax_document', { cell_ref: documentId });
    }
    const patch = { category_id: categoryId };
    if (year != null && year !== '') patch.year = Number(year);
    return await updateSpokeEntity(documentId, 'tax_document', patch);
  } catch (error) {
    console.warn('Link doc to cell error:', error);
    return null;
  }
};

// Links a tax_document to a tax_entry (both directions, merged into data).
export const linkDocumentToEntry = async (entryId, documentId) => {
  const { user, ownerId } = await getOwnerContext();
  if (!user) throw new Error('Not authenticated');
  if (!entryId || !documentId) return null;
  try {
    const [entry] = await listOwned('tax_entry', ownerId, { id: entryId, limit: 1 });
    const docIds = Array.from(new Set([...(Array.isArray(entry?.doc_ids) ? entry.doc_ids : []), documentId]));
    const updated = await updateSpokeEntity(entryId, 'tax_entry', { doc_ids: docIds });
    await updateSpokeEntity(documentId, 'tax_document', { entry_id: entryId }).catch(() => null);
    return updated;
  } catch (error) {
    console.warn('Link doc to entry error:', error);
    return null;
  }
};
