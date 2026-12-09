import { supabaseHub } from '@/shared/lib/supabase';
import { TAX_SHEET_URL, TAX_DRIVE_FOLDER_URL } from '@/shared/lib/appConfig';

export const DRIVE_LINK_ENTITY_TYPE = 'drive_document_link';
export const TAX_MASTER_SHEET_SLUG = 'tax_master_sheet';

const SHEET_URL_CACHE_KEY = 'cloudbaud_google_sheet_url';
const SHEET_NAME_CACHE_KEY = 'cloudbaud_google_sheet_name';
const DRIVE_FOLDER_CACHE_KEY = 'cloudbaud_google_drive_folder_url';
const RECENT_SHEETS_CACHE_KEY = 'cloudbaud_recent_google_sheets';

/**
 * Derive a readable label from an explicit name or a Google Sheets URL.
 */
export function deriveSheetLabel(url, explicitName = '') {
  const cleanName = String(explicitName || '').trim();
  if (cleanName) return cleanName;
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) return '';
  const match = cleanUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    const id = match[1];
    return `Google Sheet (${id.slice(0, 8)}…)`;
  }
  return 'Google Drive Sheet';
}

/**
 * Merge and deduplicate up to 12 recent Google Drive Sheet pointers, newest first.
 */
export function mergeRecentSheets(existing = [], entry = null) {
  const list = Array.isArray(existing) ? existing : [];
  const normalized = [];
  const seen = new Set();

  const pushEntry = (raw) => {
    const sheetUrl = String(raw?.sheet_url || raw?.sheetUrl || '').trim();
    if (!sheetUrl || seen.has(sheetUrl)) return;
    seen.add(sheetUrl);
    normalized.push({
      label: deriveSheetLabel(sheetUrl, raw?.label || raw?.name),
      sheet_url: sheetUrl,
      drive_folder_url: String(raw?.drive_folder_url || raw?.driveFolderUrl || '').trim(),
      opened_at: raw?.opened_at || new Date().toISOString(),
    });
  };

  if (entry) pushEntry(entry);
  for (const item of list) pushEntry(item);
  return normalized.slice(0, 12);
}

/**
 * Validate Google Drive / Google Sheets URL pointers (empty string allowed to close/unlink).
 */
export function isValidGoogleDriveUrl(url, kind = 'sheet') {
  const clean = String(url || '').trim();
  if (!clean) return true;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (kind === 'folder') {
      return host === 'drive.google.com';
    }
    if (host === 'docs.google.com') {
      return parsed.pathname.startsWith('/spreadsheets/');
    }
    return host === 'drive.google.com';
  } catch {
    return false;
  }
}

/**
 * Read locally cached Drive links, falling back to non-hardcoded env configuration.
 */
export function getCachedTaxDriveLinks() {
  try {
    const cachedSheet = localStorage.getItem(SHEET_URL_CACHE_KEY);
    const cachedName = localStorage.getItem(SHEET_NAME_CACHE_KEY);
    const cachedFolder = localStorage.getItem(DRIVE_FOLDER_CACHE_KEY);
    const rawRecent = localStorage.getItem(RECENT_SHEETS_CACHE_KEY);
    let recentSheets = [];
    if (rawRecent) {
      try {
        recentSheets = mergeRecentSheets(JSON.parse(rawRecent));
      } catch {
        recentSheets = [];
      }
    }
    const sheetUrl = (cachedSheet !== null ? cachedSheet : TAX_SHEET_URL || '').trim();
    const sheetName = sheetUrl ? deriveSheetLabel(sheetUrl, cachedName) : '';
    return {
      sheetUrl,
      sheetName,
      driveFolderUrl: (cachedFolder !== null ? cachedFolder : TAX_DRIVE_FOLDER_URL || '').trim(),
      recentSheets,
    };
  } catch {
    const fallbackUrl = String(TAX_SHEET_URL || '').trim();
    return {
      sheetUrl: fallbackUrl,
      sheetName: deriveSheetLabel(fallbackUrl),
      driveFolderUrl: String(TAX_DRIVE_FOLDER_URL || '').trim(),
      recentSheets: [],
    };
  }
}

function writeCachedTaxDriveLinks(sheetUrl, sheetName, driveFolderUrl, recentSheets) {
  try {
    localStorage.setItem(SHEET_URL_CACHE_KEY, String(sheetUrl || ''));
    if (sheetName) {
      localStorage.setItem(SHEET_NAME_CACHE_KEY, sheetName);
    } else {
      localStorage.removeItem(SHEET_NAME_CACHE_KEY);
    }
    if (driveFolderUrl) {
      localStorage.setItem(DRIVE_FOLDER_CACHE_KEY, driveFolderUrl);
    } else {
      localStorage.removeItem(DRIVE_FOLDER_CACHE_KEY);
    }
    if (Array.isArray(recentSheets)) {
      localStorage.setItem(RECENT_SHEETS_CACHE_KEY, JSON.stringify(mergeRecentSheets(recentSheets)));
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

async function getBearerToken() {
  try {
    const {
      data: { session },
    } = await supabaseHub.auth.getSession();
    return session?.access_token || '';
  } catch {
    return '';
  }
}

/**
 * Fetch active and recent Google Drive Sheet pointers from CloudBaud Spoke saas.entities.
 */
export async function fetchTaxDriveLinks() {
  const cached = getCachedTaxDriveLinks();
  const token = await getBearerToken();
  if (!token) {
    return { ...cached, source: 'local_cache', updatedAt: null };
  }

  try {
    const qs = `entity_type=${encodeURIComponent(DRIVE_LINK_ENTITY_TYPE)}`;
    const res = await fetch(`/api/entities?${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.ok === false) {
      return {
        ...cached,
        source: 'local_cache',
        updatedAt: null,
        error: json?.error || `HTTP ${res.status}`,
      };
    }

    const items = Array.isArray(json?.items) ? json.items : [];
    const primary = items.find((row) => row?.slug === TAX_MASTER_SHEET_SLUG) || null;
    if (!primary && items.length === 0) {
      return { ...cached, source: 'local_cache', updatedAt: null };
    }

    const extraEntities = items
      .filter((row) => String(row?.data?.sheet_url || '').trim())
      .map((row) => ({
        label: row?.data?.sheet_name || row?.name || '',
        sheet_url: row?.data?.sheet_url,
        drive_folder_url: row?.data?.drive_folder_url || '',
        opened_at: row?.updated_at || row?.created_at || new Date().toISOString(),
      }));

    const primaryData = primary?.data || {};
    const hasExplicitSheetField = Object.prototype.hasOwnProperty.call(primaryData, 'sheet_url');
    const sheetUrl = hasExplicitSheetField
      ? String(primaryData.sheet_url || '').trim()
      : cached.sheetUrl;
    const sheetName = sheetUrl
      ? deriveSheetLabel(sheetUrl, primaryData.sheet_name || primary?.name || cached.sheetName)
      : '';
    const driveFolderUrl = Object.prototype.hasOwnProperty.call(primaryData, 'drive_folder_url')
      ? String(primaryData.drive_folder_url || '').trim()
      : cached.driveFolderUrl;

    const mergedRecent = mergeRecentSheets(
      [
        ...(Array.isArray(primaryData.recent_sheets) ? primaryData.recent_sheets : []),
        ...extraEntities,
        ...(cached.recentSheets || []),
      ],
      sheetUrl
        ? {
            label: sheetName,
            sheet_url: sheetUrl,
            drive_folder_url: driveFolderUrl,
            opened_at: primary?.updated_at || primary?.created_at || new Date().toISOString(),
          }
        : null
    );

    writeCachedTaxDriveLinks(sheetUrl, sheetName, driveFolderUrl, mergedRecent);

    return {
      sheetUrl,
      sheetName,
      driveFolderUrl,
      recentSheets: mergedRecent,
      source: 'spoke',
      updatedAt: primary?.updated_at || primary?.created_at || null,
    };
  } catch (err) {
    return {
      ...cached,
      source: 'local_cache',
      updatedAt: null,
      error: err?.message || 'Unable to reach Spoke entities API',
    };
  }
}

/**
 * Validate and persist Google Drive Sheet & folder pointers to local cache and Spoke saas.entities.
 */
export async function saveTaxDriveLinks({ sheetUrl = '', sheetName = '', driveFolderUrl = '', recentSheets } = {}) {
  const cleanSheetUrl = String(sheetUrl || '').trim();
  const cleanFolderUrl = String(driveFolderUrl || '').trim();

  if (!isValidGoogleDriveUrl(cleanSheetUrl, 'sheet')) {
    return {
      ok: false,
      error: 'Enter a valid https://docs.google.com/spreadsheets/... or https://drive.google.com/... URL.',
    };
  }
  if (!isValidGoogleDriveUrl(cleanFolderUrl, 'folder')) {
    return {
      ok: false,
      error: 'Enter a valid https://drive.google.com/... folder URL.',
    };
  }

  const baseRecent = Array.isArray(recentSheets) ? recentSheets : getCachedTaxDriveLinks().recentSheets;
  const cleanName = cleanSheetUrl ? deriveSheetLabel(cleanSheetUrl, sheetName) : '';
  const nextRecent = cleanSheetUrl
    ? mergeRecentSheets(baseRecent, {
        label: cleanName,
        sheet_url: cleanSheetUrl,
        drive_folder_url: cleanFolderUrl,
        opened_at: new Date().toISOString(),
      })
    : mergeRecentSheets(baseRecent);

  writeCachedTaxDriveLinks(cleanSheetUrl, cleanName, cleanFolderUrl, nextRecent);

  let persistedToSpoke = false;
  let error = null;
  const token = await getBearerToken();

  if (token) {
    try {
      const res = await fetch('/api/entities', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          entity_type: DRIVE_LINK_ENTITY_TYPE,
          slug: TAX_MASTER_SHEET_SLUG,
          name: cleanName || 'Tax Master Google Drive Sheet',
          data: {
            provider: 'google_drive',
            sheet_url: cleanSheetUrl,
            sheet_name: cleanName,
            drive_folder_url: cleanFolderUrl,
            recent_sheets: nextRecent,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok !== false) {
        persistedToSpoke = true;
      } else {
        error = json?.error || `Spoke save returned HTTP ${res.status}`;
      }
    } catch (err) {
      error = err?.message || 'Spoke save failed';
    }
  } else {
    error = 'Saved locally; sign in with Hub session to persist in Spoke.';
  }

  return {
    ok: true,
    sheetUrl: cleanSheetUrl,
    sheetName: cleanName,
    driveFolderUrl: cleanFolderUrl,
    recentSheets: nextRecent,
    persistedToSpoke,
    savedAt: new Date().toISOString(),
    error,
  };
}

/**
 * Close the currently active Google Drive Sheet without deleting it from Drive or recent history.
 */
export async function closeActiveTaxDriveLink({ driveFolderUrl = '', recentSheets } = {}) {
  return saveTaxDriveLinks({
    sheetUrl: '',
    sheetName: '',
    driveFolderUrl,
    recentSheets,
  });
}
