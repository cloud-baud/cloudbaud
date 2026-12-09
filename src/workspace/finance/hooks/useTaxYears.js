import { useCallback, useEffect, useState } from 'react';
import {
  TAX_YEARS_UPDATED_EVENT,
  addTaxYear,
  archiveTaxYear,
  fetchTaxYears,
  getCachedTaxYears,
} from '../api/taxYearsService';

export function useTaxYears() {
  const [years, setYears] = useState(() => getCachedTaxYears());
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [source, setSource] = useState('local_cache');

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchTaxYears();
      if (Array.isArray(result.years) && result.years.length > 0) {
        setYears(result.years);
      }
      setRecords(result.records || []);
      setSource(result.source || 'local_cache');
      setError(result.error || null);
      return result;
    } catch (err) {
      setError(err?.message || 'Failed to load tax years');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const handleUpdate = (e) => {
      if (Array.isArray(e?.detail?.years) && e.detail.years.length > 0) {
        setYears(e.detail.years);
        if (e.detail.source) setSource(e.detail.source);
      } else {
        setYears(getCachedTaxYears());
      }
    };
    window.addEventListener(TAX_YEARS_UPDATED_EVENT, handleUpdate);
    return () => window.removeEventListener(TAX_YEARS_UPDATED_EVENT, handleUpdate);
  }, []);

  const addYear = useCallback(async (params) => {
    setSaving(true);
    setError(null);
    try {
      const result = await addTaxYear(params);
      if (Array.isArray(result.years) && result.years.length > 0) {
        setYears(result.years);
      }
      if (Array.isArray(result.records)) {
        setRecords(result.records);
      }
      setSource(result.source || 'local_cache');
      return result;
    } catch (err) {
      setError(err?.message || 'Failed to add tax year');
      throw err;
    } finally {
      setSaving(false);
    }
  }, []);

  const archiveYear = useCallback(async (year) => {
    setSaving(true);
    setError(null);
    try {
      const result = await archiveTaxYear(year);
      if (Array.isArray(result.years)) {
        setYears(result.years);
      }
      if (Array.isArray(result.records)) {
        setRecords(result.records);
      }
      setSource(result.source || 'local_cache');
      return result;
    } catch (err) {
      setError(err?.message || 'Failed to archive tax year');
      throw err;
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    years,
    records,
    loading,
    saving,
    error,
    source,
    addYear,
    archiveYear,
    reload,
  };
}

export default useTaxYears;
