import { supabaseHub } from '@/shared/lib/supabase';
import { notifyNavUpdated } from '@/shared/lib/synolicPrimitives';
import {
  createDefaultAssumptionsForYear,
  loadTaxAssumptions,
  saveTaxAssumptions,
} from '../data/taxAssumptions';

export const DEFAULT_TAX_YEARS = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017];
export const TAX_YEARS_UPDATED_EVENT = 'cloudbaud:tax_years_updated';

const CACHE_KEY = 'cloudbaud_tax_years_cache_v1';

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return { added: [], archived: [] };
    const parsed = JSON.parse(raw);
    return {
      added: Array.isArray(parsed?.added)
        ? parsed.added.map(Number).filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100)
        : [],
      archived: Array.isArray(parsed?.archived)
        ? parsed.archived.map(Number).filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100)
        : [],
    };
  } catch {
    return { added: [], archived: [] };
  }
}

function writeCache(cache) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        added: Array.from(new Set(cache.added || [])).sort((a, b) => b - a),
        archived: Array.from(new Set(cache.archived || [])).sort((a, b) => b - a),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function mergeYears(baseYears = DEFAULT_TAX_YEARS, cache = readCache()) {
  const archivedSet = new Set(cache.archived || []);
  const set = new Set();
  for (const y of baseYears) {
    const num = Number(y);
    if (Number.isInteger(num) && !archivedSet.has(num)) set.add(num);
  }
  for (const y of cache.added || []) {
    const num = Number(y);
    if (Number.isInteger(num) && !archivedSet.has(num)) set.add(num);
  }
  return Array.from(set).sort((a, b) => b - a);
}

export function getCachedTaxYears() {
  return mergeYears(DEFAULT_TAX_YEARS, readCache());
}

export function notifyTaxYearsUpdated(detail = null) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TAX_YEARS_UPDATED_EVENT, { detail }));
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

export async function fetchTaxYears() {
  const cached = getCachedTaxYears();
  const token = await getBearerToken();
  if (!token) {
    return { years: cached, records: [], source: 'local_cache' };
  }

  try {
    const res = await fetch('/api/tax-years', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.ok === false || !Array.isArray(json?.years)) {
      return {
        years: cached,
        records: [],
        source: 'local_cache',
        error: json?.error || `HTTP ${res.status}`,
      };
    }

    const remoteYears = json.years.map(Number).filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100);
    const cache = readCache();
    // Keep cache aligned with live Spoke state
    const nextCache = {
      added: cache.added.filter((y) => remoteYears.includes(y)),
      archived: cache.archived.filter((y) => !remoteYears.includes(y)),
    };
    writeCache(nextCache);

    return {
      years: Array.from(new Set(remoteYears)).sort((a, b) => b - a),
      records: Array.isArray(json.records) ? json.records : [],
      source: json.source || 'saas.entities',
    };
  } catch (err) {
    return {
      years: cached,
      records: [],
      source: 'local_cache',
      error: err?.message || 'Failed to fetch tax years',
    };
  }
}

export async function addTaxYear({ year, assumptions = null, notes = '', syncNav = true }) {
  const numYear = Number(year);
  if (!Number.isInteger(numYear) || numYear < 1990 || numYear > 2100) {
    throw new Error('Enter a valid 4-digit tax year between 1990 and 2100.');
  }

  // Ensure FX & mileage assumptions exist for the newly added year
  const currentMatrix = loadTaxAssumptions();
  const yearAssumptions = assumptions || createDefaultAssumptionsForYear(numYear, currentMatrix);
  if (!currentMatrix[numYear]) {
    saveTaxAssumptions({
      ...currentMatrix,
      [numYear]: yearAssumptions,
    });
  }

  const cache = readCache();
  const token = await getBearerToken();

  if (token) {
    try {
      const res = await fetch('/api/tax-years', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          year: numYear,
          assumptions: yearAssumptions,
          notes: String(notes || ''),
          syncNav,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok !== false) {
        const nextYears = Array.isArray(json.years)
          ? json.years.map(Number).sort((a, b) => b - a)
          : mergeYears(DEFAULT_TAX_YEARS, {
              added: [...cache.added, numYear],
              archived: cache.archived.filter((y) => y !== numYear),
            });
        writeCache({
          added: [...cache.added, numYear],
          archived: cache.archived.filter((y) => y !== numYear),
        });
        notifyTaxYearsUpdated({ years: nextYears, addedYear: numYear, source: json.source || 'saas.entities' });
        if (syncNav) notifyNavUpdated();
        return {
          year: numYear,
          years: nextYears,
          records: Array.isArray(json.records) ? json.records : [],
          source: json.source || 'saas.entities',
        };
      }
      if (res.status === 403 || res.status === 400) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
    } catch (err) {
      if (err?.message && (err.message.includes('break-glass') || err.message.includes('valid 4-digit'))) {
        throw err;
      }
      // Fall through to local cache persistence when server/Spoke env is not configured locally
    }
  }

  const updatedCache = {
    added: [...cache.added, numYear],
    archived: cache.archived.filter((y) => y !== numYear),
  };
  writeCache(updatedCache);
  const nextYears = mergeYears(DEFAULT_TAX_YEARS, updatedCache);
  notifyTaxYearsUpdated({ years: nextYears, addedYear: numYear, source: 'local_cache' });
  return {
    year: numYear,
    years: nextYears,
    records: [],
    source: 'local_cache',
  };
}

export async function archiveTaxYear(year) {
  const numYear = Number(year);
  if (!Number.isInteger(numYear) || numYear < 1990 || numYear > 2100) {
    throw new Error('Invalid tax year.');
  }

  const cache = readCache();
  const token = await getBearerToken();

  if (token) {
    try {
      const res = await fetch('/api/tax-years', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ year: numYear }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok !== false) {
        const nextYears = Array.isArray(json.years)
          ? json.years.map(Number).sort((a, b) => b - a)
          : mergeYears(DEFAULT_TAX_YEARS, {
              added: cache.added.filter((y) => y !== numYear),
              archived: [...cache.archived, numYear],
            });
        writeCache({
          added: cache.added.filter((y) => y !== numYear),
          archived: [...cache.archived, numYear],
        });
        notifyTaxYearsUpdated({ years: nextYears, archivedYear: numYear, source: json.source || 'saas.entities' });
        notifyNavUpdated();
        return {
          archivedYear: numYear,
          years: nextYears,
          records: Array.isArray(json.records) ? json.records : [],
          source: json.source || 'saas.entities',
        };
      }
      if (res.status === 403 || res.status === 400) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
    } catch (err) {
      if (err?.message && err.message.includes('break-glass')) {
        throw err;
      }
    }
  }

  const updatedCache = {
    added: cache.added.filter((y) => y !== numYear),
    archived: [...cache.archived, numYear],
  };
  writeCache(updatedCache);
  const nextYears = mergeYears(DEFAULT_TAX_YEARS, updatedCache);
  notifyTaxYearsUpdated({ years: nextYears, archivedYear: numYear, source: 'local_cache' });
  return {
    archivedYear: numYear,
    years: nextYears,
    records: [],
    source: 'local_cache',
  };
}
