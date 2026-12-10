import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Landmark,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  createEntity,
  formatUbiDisplay,
  readEntities,
  updateEntity,
  validateAndNormalizeTaxIds,
} from '@/shared/lib/synolicPrimitives';

const ENTITY_STRUCTURE_OPTIONS = [
  'LLC',
  'S-Corp',
  'C-Corp',
  'Sole Proprietorship',
  'Partnership',
  'Nonprofit',
];

const USD_FMT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});

function formatUsd(val) {
  const num = Number(val);
  return Number.isFinite(num) ? USD_FMT.format(num) : '—';
}

const INITIAL_NEW_ENTITY = {
  legal_name: '',
  dba_name: '',
  entity_structure: 'LLC',
  state_of_formation: 'WA',
  formation_date: '',
  ubi: '',
  ein: '',
  registered_agent: '',
  registered_address: '',
  mailing_address: '',
  email: '',
  phone: '',
  website: '',
  naics_code: '',
  notes: '',
  w9_on_file: false,
};

const INITIAL_NEW_OFFICER = {
  full_name: '',
  title: '',
  contract_role: '',
  email: '',
  phone: '',
  address: '',
};

const INITIAL_NEW_OFFICE = {
  label: '',
  street: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'USA',
  is_headquarters: false,
};

function DetailRow({ label, value }) {
  const display =
    value === undefined || value === null || value === ''
      ? null
      : Array.isArray(value)
        ? value.join(', ')
        : String(value);
  return (
    <div
      className="py-1.5 flex items-start justify-between gap-3 text-xs border-b"
      style={{ borderColor: 'var(--border)' }}
    >
      <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
        {label}
      </span>
      <span
        className="text-right font-medium break-words select-text"
        style={{ color: display ? 'var(--text-primary)' : 'var(--text-muted)' }}
      >
        {display || 'Not set'}
      </span>
    </div>
  );
}

function CopyableError({ message, onDismiss }) {
  const [copied, setCopied] = useState(false);
  if (!message) return null;
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };
  return (
    <div
      className="px-3 py-2 rounded border flex items-center justify-between gap-2 text-xs"
      style={{ background: 'var(--bg-surface)', borderColor: 'var(--status-error)', color: 'var(--text-primary)' }}
    >
      <span className="select-text cursor-text break-words">{message}</span>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={handleCopy}
          className="px-2 py-0.5 rounded border text-xs flex items-center gap-1 cursor-pointer"
          style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
        >
          {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="p-0.5 rounded cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export default function CorporateEntitiesWorkspace({
  mode = 'governance',
  filterSlug = 'legal-entity',
  headerTitle,
  headerSubtitle,
}) {
  const [orgs, setOrgs] = useState([]);
  const [offices, setOffices] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const [showAddEntity, setShowAddEntity] = useState(false);
  const [newEntityForm, setNewEntityForm] = useState(INITIAL_NEW_ENTITY);
  const [addEntitySaving, setAddEntitySaving] = useState(false);
  const [addEntityError, setAddEntityError] = useState('');

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState(INITIAL_NEW_ENTITY);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [savedBanner, setSavedBanner] = useState('');

  const [showAddOfficer, setShowAddOfficer] = useState(false);
  const [officerForm, setOfficerForm] = useState(INITIAL_NEW_OFFICER);
  const [officerSaving, setOfficerSaving] = useState(false);
  const [officerError, setOfficerError] = useState('');

  const [showAddOffice, setShowAddOffice] = useState(false);
  const [officeForm, setOfficeForm] = useState(INITIAL_NEW_OFFICE);
  const [officeSaving, setOfficeSaving] = useState(false);
  const [officeError, setOfficeError] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [orgRes, officeRes, contactRes, contractRes] = await Promise.all([
        readEntities('organization'),
        readEntities('office'),
        readEntities('contact'),
        readEntities('contract'),
      ]);
      const errs = [];
      if (!orgRes.ok) errs.push(`organization: ${orgRes.error}`);
      if (!officeRes.ok) errs.push(`office: ${officeRes.error}`);
      if (!contactRes.ok) errs.push(`contact: ${contactRes.error}`);
      if (!contractRes.ok) errs.push(`contract: ${contractRes.error}`);
      if (errs.length > 0) setLoadError(errs.join(' | '));
      setOrgs(orgRes.items || []);
      setOffices(officeRes.items || []);
      setContacts(contactRes.items || []);
      setContracts(contractRes.items || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const ownedOrgs = useMemo(() => {
    return orgs
      .filter((o) => o.data?.kind === 'self_legal_entity' || o.data?.is_primary_entity === true)
      .sort((a, b) => Number(Boolean(b.data?.is_primary_entity)) - Number(Boolean(a.data?.is_primary_entity)));
  }, [orgs]);

  useEffect(() => {
    if (ownedOrgs.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !ownedOrgs.some((o) => o.id === selectedId)) {
      setSelectedId(ownedOrgs[0].id);
    }
  }, [ownedOrgs, selectedId]);

  const selectedOrg = useMemo(
    () => ownedOrgs.find((o) => o.id === selectedId) || null,
    [ownedOrgs, selectedId]
  );

  useEffect(() => {
    setEditing(false);
    setEditError('');
    setSavedBanner('');
    setShowAddOfficer(false);
    setOfficerError('');
    setShowAddOffice(false);
    setOfficeError('');
  }, [selectedId]);

  const orgOffices = useMemo(() => {
    if (!selectedOrg) return [];
    return offices
      .filter((o) => o.data?.organization_slug === selectedOrg.slug)
      .sort((a, b) => Number(Boolean(b.data?.is_headquarters)) - Number(Boolean(a.data?.is_headquarters)));
  }, [offices, selectedOrg]);

  const orgOfficers = useMemo(() => {
    if (!selectedOrg) return [];
    return contacts.filter((c) => c.data?.organization_slug === selectedOrg.slug);
  }, [contacts, selectedOrg]);

  const orgContracts = useMemo(() => {
    if (!selectedOrg) return [];
    const names = new Set(
      [selectedOrg.name, selectedOrg.data?.legal_name]
        .filter(Boolean)
        .map((n) => String(n).trim().toLowerCase())
    );
    return contracts.filter((ct) => names.has(String(ct.data?.contractor || '').trim().toLowerCase()));
  }, [contracts, selectedOrg]);

  const openInlineEditor = (org) => {
    const d = org?.data || {};
    setEditForm({
      legal_name: d.legal_name || org.name || '',
      dba_name: d.dba_name || '',
      entity_structure: d.entity_structure || 'LLC',
      state_of_formation: d.state_of_formation || 'WA',
      formation_date: d.formation_date || '',
      ubi: d.ubi ? formatUbiDisplay(d.ubi) || d.ubi : '',
      ein: d.ein || '',
      registered_agent: d.registered_agent || '',
      registered_address: d.registered_address || '',
      mailing_address: d.mailing_address || '',
      email: d.email || '',
      phone: d.phone || '',
      website: d.website || '',
      naics_code: d.naics_code || '',
      notes: d.notes || '',
      w9_on_file: Boolean(d.w9_on_file),
    });
    setEditError('');
    setSavedBanner('');
    setEditing(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!selectedOrg) return;
    const legalName = String(editForm.legal_name || '').trim();
    if (!legalName) {
      setEditError('Legal Name is required.');
      return;
    }
    const taxNorm = validateAndNormalizeTaxIds({
      ubi: editForm.ubi,
      ein: editForm.ein,
      state_of_formation: editForm.state_of_formation,
    });
    if (!taxNorm.ok) {
      setEditError(taxNorm.error);
      return;
    }
    setEditSaving(true);
    setEditError('');
    setSavedBanner('');
    try {
      const trimOrNull = (val) => {
        const s = String(val || '').trim();
        return s ? s : null;
      };
      const res = await updateEntity(selectedOrg.id, {
        entity_type: 'organization',
        name: legalName,
        data: {
          kind: 'self_legal_entity',
          legal_name: legalName,
          dba_name: trimOrNull(editForm.dba_name),
          entity_structure: trimOrNull(editForm.entity_structure) || 'LLC',
          state_of_formation: taxNorm.state_of_formation,
          formation_date: trimOrNull(editForm.formation_date),
          ubi: taxNorm.ubi,
          ein: taxNorm.ein,
          tax_id_status: taxNorm.tax_id_status,
          w9_on_file: Boolean(editForm.w9_on_file),
          registered_agent: trimOrNull(editForm.registered_agent),
          registered_address: trimOrNull(editForm.registered_address),
          mailing_address: trimOrNull(editForm.mailing_address),
          email: trimOrNull(editForm.email),
          phone: trimOrNull(editForm.phone),
          website: trimOrNull(editForm.website),
          naics_code: trimOrNull(editForm.naics_code),
          notes: trimOrNull(editForm.notes),
        },
      });
      if (!res.ok) {
        setEditError(res.error || 'Failed to update legal entity.');
        return;
      }
      await loadAll();
      setEditing(false);
      setSavedBanner('Saved to saas.entities');
    } finally {
      setEditSaving(false);
    }
  };

  const handleRegisterNewEntity = async (e) => {
    e.preventDefault();
    const legalName = String(newEntityForm.legal_name || '').trim();
    if (!legalName) {
      setAddEntityError('Legal Name is required.');
      return;
    }
    const taxNorm = validateAndNormalizeTaxIds({
      ubi: newEntityForm.ubi,
      ein: newEntityForm.ein,
      state_of_formation: newEntityForm.state_of_formation,
    });
    if (!taxNorm.ok) {
      setAddEntityError(taxNorm.error);
      return;
    }
    setAddEntitySaving(true);
    setAddEntityError('');
    try {
      const trimOrNull = (val) => {
        const s = String(val || '').trim();
        return s ? s : null;
      };
      const res = await createEntity({
        entity_type: 'organization',
        name: legalName,
        status: 'ACTIVE',
        data: {
          kind: 'self_legal_entity',
          is_primary_entity: ownedOrgs.length === 0,
          account_tier: 'self_entity',
          legal_name: legalName,
          dba_name: trimOrNull(newEntityForm.dba_name),
          entity_structure: trimOrNull(newEntityForm.entity_structure) || 'LLC',
          state_of_formation: taxNorm.state_of_formation,
          formation_date: trimOrNull(newEntityForm.formation_date),
          ubi: taxNorm.ubi,
          ein: taxNorm.ein,
          tax_id_status: taxNorm.tax_id_status,
          w9_on_file: Boolean(newEntityForm.w9_on_file),
          registered_agent: trimOrNull(newEntityForm.registered_agent),
          registered_address: trimOrNull(newEntityForm.registered_address),
          mailing_address: trimOrNull(newEntityForm.mailing_address),
          email: trimOrNull(newEntityForm.email),
          phone: trimOrNull(newEntityForm.phone),
          website: trimOrNull(newEntityForm.website),
          naics_code: trimOrNull(newEntityForm.naics_code),
          notes: trimOrNull(newEntityForm.notes),
        },
      });
      if (!res.ok) {
        setAddEntityError(res.error || 'Failed to register legal entity.');
        return;
      }
      await loadAll();
      if (res.item?.id) setSelectedId(res.item.id);
      setNewEntityForm(INITIAL_NEW_ENTITY);
      setShowAddEntity(false);
    } finally {
      setAddEntitySaving(false);
    }
  };

  const handleAddOfficer = async (e) => {
    e.preventDefault();
    if (!selectedOrg) return;
    const fullName = String(officerForm.full_name || '').trim();
    if (!fullName) {
      setOfficerError('Officer full name is required.');
      return;
    }
    setOfficerSaving(true);
    setOfficerError('');
    try {
      const res = await createEntity({
        entity_type: 'contact',
        name: fullName,
        status: 'ACTIVE',
        data: {
          full_name: fullName,
          title: String(officerForm.title || '').trim() || 'Authorized Representative',
          organization_slug: selectedOrg.slug,
          contract_role: String(officerForm.contract_role || '').trim() || 'Corporate Officer / Signatory',
          email: String(officerForm.email || '').trim() || null,
          phone: String(officerForm.phone || '').trim() || null,
          address: String(officerForm.address || '').trim() || selectedOrg.data?.registered_address || null,
        },
      });
      if (!res.ok) {
        setOfficerError(res.error || 'Failed to add officer.');
        return;
      }
      await loadAll();
      setOfficerForm(INITIAL_NEW_OFFICER);
      setShowAddOfficer(false);
    } finally {
      setOfficerSaving(false);
    }
  };

  const handleAddOffice = async (e) => {
    e.preventDefault();
    if (!selectedOrg) return;
    const label = String(officeForm.label || '').trim();
    const street = String(officeForm.street || '').trim();
    if (!label || !street) {
      setOfficeError('Office label and street address are required.');
      return;
    }
    const city = String(officeForm.city || '').trim();
    const state = String(officeForm.state || '').trim();
    const postalCode = String(officeForm.postal_code || '').trim();
    const country = String(officeForm.country || '').trim();
    const stateZip = [state, postalCode].filter(Boolean).join(' ');
    const fullAddress = [street, city, stateZip, country].filter(Boolean).join(', ');
    setOfficeSaving(true);
    setOfficeError('');
    try {
      const res = await createEntity({
        entity_type: 'office',
        name: city ? `${label} (${city})` : label,
        status: 'ACTIVE',
        data: {
          kind: 'office',
          organization_slug: selectedOrg.slug,
          label,
          street,
          city: city || null,
          state: state || null,
          postal_code: postalCode || null,
          country: country || null,
          full_address: fullAddress,
          is_headquarters: Boolean(officeForm.is_headquarters),
        },
      });
      if (!res.ok) {
        setOfficeError(res.error || 'Failed to add office.');
        return;
      }
      await loadAll();
      setOfficeForm(INITIAL_NEW_OFFICE);
      setShowAddOffice(false);
    } finally {
      setOfficeSaving(false);
    }
  };

  const titleText =
    headerTitle ||
    (mode === 'settings' ? 'Settings · Company Profile' : 'Corporate Governance · Legal Entities');
  const subtitleText =
    headerSubtitle ||
    'source: saas.entities (organization · self_legal_entity, office, contact, contract)';

  const siblingLink =
    mode === 'settings'
      ? { to: '/collaboration/operations/legal/governance/entities', label: 'Open in Corporate Governance' }
      : { to: '/settings/company/legal-entity', label: 'Open in Settings' };

  const sectionOrder = useMemo(() => {
    if (filterSlug === 'tax-ids') return ['tax', 'identity', 'offices', 'officers', 'contracts'];
    if (filterSlug === 'officers') return ['officers', 'offices', 'tax', 'identity', 'contracts'];
    return ['identity', 'tax', 'offices', 'officers', 'contracts'];
  }, [filterSlug]);

  const d = selectedOrg?.data || {};

  const renderSection = (key) => {
    if (!selectedOrg) return null;

    if (key === 'identity') {
      return (
        <div
          key="identity"
          className="rounded border overflow-hidden"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2"
            style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              <Building2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Legal Entity Identity &amp; Formation</span>
            </div>
            <button
              type="button"
              onClick={() => (editing ? setEditing(false) : openInlineEditor(selectedOrg))}
              className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-85"
              style={{
                borderColor: 'var(--border)',
                background: editing ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                color: editing ? 'var(--accent)' : 'var(--text-primary)',
              }}
            >
              <Pencil className="w-3 h-3" />
              <span>{editing ? 'Close Editor' : 'Edit Entity & Tax IDs'}</span>
            </button>
          </div>
          <div className="px-3 py-2">
            <DetailRow label="Legal Name" value={d.legal_name || selectedOrg.name} />
            <DetailRow label="DBA / Trade Name" value={d.dba_name} />
            <DetailRow label="Entity Structure" value={d.entity_structure} />
            <DetailRow label="State of Formation" value={d.state_of_formation} />
            <DetailRow label="Formation Date" value={d.formation_date} />
            <DetailRow label="Registered Agent" value={d.registered_agent} />
            <DetailRow label="Registered Address" value={d.registered_address} />
            <DetailRow label="Mailing Address" value={d.mailing_address} />
            <DetailRow label="Phone" value={d.phone} />
            <DetailRow label="Email" value={d.email} />
            <DetailRow label="Website" value={d.website} />
            <DetailRow label="NAICS Code" value={d.naics_code} />
            <DetailRow label="Notes" value={d.notes} />
          </div>
        </div>
      );
    }

    if (key === 'tax') {
      return (
        <div
          key="tax"
          className="rounded border overflow-hidden"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2"
            style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Tax &amp; Regulatory Registration (WA UBI &amp; Federal EIN)</span>
            </div>
            <button
              type="button"
              onClick={() => openInlineEditor(selectedOrg)}
              className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-85"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
              }}
            >
              <Pencil className="w-3 h-3" />
              <span>Edit Tax IDs (UBI / EIN)</span>
            </button>
          </div>
          <div className="px-3 py-2">
            <DetailRow label="WA State UBI" value={formatUbiDisplay(d.ubi)} />
            <DetailRow label="Federal EIN" value={d.ein} />
            <DetailRow label="Tax ID Status" value={d.tax_id_status || 'MISSING'} />
            <DetailRow label="W-9 on File" value={d.w9_on_file ? 'Yes' : 'No'} />
          </div>
        </div>
      );
    }

    if (key === 'offices') {
      return (
        <div
          key="offices"
          className="rounded border overflow-hidden"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2"
            style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              <MapPin className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Offices &amp; Locations ({orgOffices.length.toLocaleString()})</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddOffice((v) => !v);
                setOfficeError('');
              }}
              className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-85"
              style={{
                borderColor: 'var(--border)',
                background: showAddOffice ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                color: showAddOffice ? 'var(--accent)' : 'var(--text-primary)',
              }}
            >
              <Plus className="w-3 h-3" />
              <span>Add Office</span>
            </button>
          </div>

          {showAddOffice && (
            <form
              onSubmit={handleAddOffice}
              className="p-3 border-b space-y-2.5 text-xs"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
              <CopyableError message={officeError} onDismiss={() => setOfficeError('')} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Office Label *
                  </span>
                  <input
                    type="text"
                    required
                    value={officeForm.label}
                    onChange={(e) => setOfficeForm((f) => ({ ...f, label: e.target.value }))}
                    placeholder="e.g. CloudBaud India Office"
                    className="w-full px-2 py-1 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Country
                  </span>
                  <input
                    type="text"
                    value={officeForm.country}
                    onChange={(e) => setOfficeForm((f) => ({ ...f, country: e.target.value }))}
                    placeholder="USA / INDIA"
                    className="w-full px-2 py-1 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Street Address *
                  </span>
                  <input
                    type="text"
                    required
                    value={officeForm.street}
                    onChange={(e) => setOfficeForm((f) => ({ ...f, street: e.target.value }))}
                    placeholder="161-D Kankulia Road"
                    className="w-full px-2 py-1 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    City
                  </span>
                  <input
                    type="text"
                    value={officeForm.city}
                    onChange={(e) => setOfficeForm((f) => ({ ...f, city: e.target.value }))}
                    placeholder="Kolkata"
                    className="w-full px-2 py-1 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="block" style={{ color: 'var(--text-muted)' }}>
                      State / Province
                    </span>
                    <input
                      type="text"
                      value={officeForm.state}
                      onChange={(e) => setOfficeForm((f) => ({ ...f, state: e.target.value }))}
                      placeholder="WB"
                      className="w-full px-2 py-1 rounded border text-xs"
                      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block" style={{ color: 'var(--text-muted)' }}>
                      Postal Code
                    </span>
                    <input
                      type="text"
                      value={officeForm.postal_code}
                      onChange={(e) => setOfficeForm((f) => ({ ...f, postal_code: e.target.value }))}
                      placeholder="700029"
                      className="w-full px-2 py-1 rounded border text-xs font-mono"
                      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    />
                  </label>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-primary)' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(officeForm.is_headquarters)}
                    onChange={(e) => setOfficeForm((f) => ({ ...f, is_headquarters: e.target.checked }))}
                  />
                  <span>Headquarters</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddOffice(false)}
                    className="px-2.5 py-1 rounded border text-xs cursor-pointer"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={officeSaving}
                    className="px-2.5 py-1 rounded text-xs font-medium cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--bg-primary)' }}
                  >
                    {officeSaving ? 'Saving...' : 'Save Office'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {orgOffices.length === 0 ? (
            <div className="px-3 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
              No offices registered for {selectedOrg.name} yet.
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {orgOffices.map((off) => {
                const od = off.data || {};
                return (
                  <div key={off.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold flex items-center gap-2">
                        <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                          {od.label || off.name}
                        </span>
                        {od.is_headquarters === true && (
                          <span
                            className="px-1.5 py-0.5 rounded font-mono shrink-0"
                            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            HQ
                          </span>
                        )}
                      </div>
                      <div className="truncate select-text" style={{ color: 'var(--text-muted)' }}>
                        {od.full_address || [od.street, od.city, od.state, od.postal_code, od.country].filter(Boolean).join(', ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {od.country && (
                        <span
                          className="px-1.5 py-0.5 rounded font-mono"
                          style={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                        >
                          {od.country}
                        </span>
                      )}
                      <span
                        className="px-1.5 py-0.5 rounded font-mono"
                        style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}
                      >
                        {off.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (key === 'officers') {
      return (
        <div
          key="officers"
          className="rounded border overflow-hidden"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2"
            style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Officers &amp; Authorized Signatories ({orgOfficers.length.toLocaleString()})</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddOfficer((v) => !v);
                setOfficerError('');
              }}
              className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-85"
              style={{
                borderColor: 'var(--border)',
                background: showAddOfficer ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                color: showAddOfficer ? 'var(--accent)' : 'var(--text-primary)',
              }}
            >
              <Plus className="w-3 h-3" />
              <span>Add Officer / Signatory</span>
            </button>
          </div>

          {showAddOfficer && (
            <form
              onSubmit={handleAddOfficer}
              className="p-3 border-b space-y-2.5 text-xs"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
              <CopyableError message={officerError} onDismiss={() => setOfficerError('')} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Full Name *
                  </span>
                  <input
                    type="text"
                    required
                    value={officerForm.full_name}
                    onChange={(e) => setOfficerForm((f) => ({ ...f, full_name: e.target.value }))}
                    placeholder="Full Name"
                    className="w-full px-2 py-1 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Title
                  </span>
                  <input
                    type="text"
                    value={officerForm.title}
                    onChange={(e) => setOfficerForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="e.g. Managing Member, CTO"
                    className="w-full px-2 py-1 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Signing / Contract Role
                  </span>
                  <input
                    type="text"
                    value={officerForm.contract_role}
                    onChange={(e) => setOfficerForm((f) => ({ ...f, contract_role: e.target.value }))}
                    placeholder="Authorized Signatory"
                    className="w-full px-2 py-1 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Email
                  </span>
                  <input
                    type="email"
                    value={officerForm.email}
                    onChange={(e) => setOfficerForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="officer@cloudbaud.com"
                    className="w-full px-2 py-1 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Phone
                  </span>
                  <input
                    type="text"
                    value={officerForm.phone}
                    onChange={(e) => setOfficerForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="425.749.2101"
                    className="w-full px-2 py-1 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Address
                  </span>
                  <input
                    type="text"
                    value={officerForm.address}
                    onChange={(e) => setOfficerForm((f) => ({ ...f, address: e.target.value }))}
                    placeholder="Defaults to registered address"
                    className="w-full px-2 py-1 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddOfficer(false)}
                  className="px-2.5 py-1 rounded border text-xs cursor-pointer"
                  style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={officerSaving}
                  className="px-2.5 py-1 rounded text-xs font-medium cursor-pointer"
                  style={{ background: 'var(--accent)', color: 'var(--bg-primary)' }}
                >
                  {officerSaving ? 'Saving...' : 'Save Officer'}
                </button>
              </div>
            </form>
          )}

          {orgOfficers.length === 0 ? (
            <div className="px-3 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
              No officers or authorized signatories linked to {selectedOrg.name} yet.
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {orgOfficers.map((off) => (
                <div key={off.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {off.data?.full_name || off.name}
                      {off.data?.title ? ` — ${off.data.title}` : ''}
                    </div>
                    <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                      {[off.data?.contract_role, off.data?.email, off.data?.phone].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <span
                    className="px-1.5 py-0.5 rounded font-mono shrink-0"
                    style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}
                  >
                    {off.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (key === 'contracts') {
      return (
        <div
          key="contracts"
          className="rounded border overflow-hidden"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2"
            style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              <FileText className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Executed Contracts &amp; Financial Links ({orgContracts.length.toLocaleString()})</span>
            </div>
          </div>
          {orgContracts.length === 0 ? (
            <div className="px-3 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
              No active contracts linked as Contractor for {selectedOrg.name}.
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {orgContracts.map((ct) => (
                <div key={ct.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {ct.name}
                    </div>
                    <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                      Purchaser: {ct.data?.purchaser || '—'} · Signed {ct.data?.signed_local_date || '—'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>
                      {formatUsd(ct.data?.total_nte_usd)}
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded font-mono"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      {ct.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="px-3 py-2 border-t flex flex-wrap gap-2" style={{ borderColor: 'var(--border)' }}>
            <Link
              to="/collaboration/operations/legal/contracts"
              className="px-2.5 py-1 rounded text-xs font-medium"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              View Contracts &amp; NDAs
            </Link>
            <Link
              to="/collaboration/finance"
              className="px-2.5 py-1 rounded border text-xs flex items-center gap-1"
              style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <Landmark className="w-3 h-3" />
              <span>Open Finance &amp; Tax Prep</span>
            </Link>
            <Link
              to="/collaboration/sales-marketing/crm/accounts"
              className="px-2.5 py-1 rounded border text-xs"
              style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              Partner Accounts (CRM)
            </Link>
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-primary)' }}>
      {/* Header */}
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Building2 className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                {titleText}
              </h1>
              {savedBanner && (
                <span
                  className="px-1.5 py-0.5 rounded text-xs font-mono"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {savedBanner}
                </span>
              )}
            </div>
            <p className="text-xs font-mono truncate" style={{ color: 'var(--text-muted)' }}>
              {subtitleText}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className="px-2 py-0.5 rounded text-xs font-mono"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            {ownedOrgs.length.toLocaleString()} legal entities
          </span>
          <button
            type="button"
            onClick={() => {
              setShowAddEntity((v) => !v);
              setAddEntityError('');
            }}
            className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-85"
            style={{
              borderColor: 'var(--border)',
              background: showAddEntity ? 'var(--accent-soft)' : 'var(--bg-secondary)',
              color: showAddEntity ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <Plus className="w-3 h-3" />
            <span>Register Legal Entity</span>
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-80"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <Link
            to={siblingLink.to}
            className="px-2 py-1 rounded border text-xs flex items-center gap-1 hover:opacity-85"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--bg-secondary)',
              color: 'var(--accent)',
            }}
          >
            <ExternalLink className="w-3 h-3" />
            <span>{siblingLink.label}</span>
          </Link>
        </div>
      </div>

      {/* Inline Register Legal Entity panel */}
      {showAddEntity && (
        <form
          onSubmit={handleRegisterNewEntity}
          className="p-4 border-b space-y-3 shrink-0"
          style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              Register Owned / Subsidiary Legal Entity
            </div>
            <button
              type="button"
              onClick={() => setShowAddEntity(false)}
              className="p-1 rounded cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Close Register Legal Entity form"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <CopyableError message={addEntityError} onDismiss={() => setAddEntityError('')} />
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                Legal Name *
              </span>
              <input
                type="text"
                required
                value={newEntityForm.legal_name}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, legal_name: e.target.value }))}
                placeholder="CloudBaud, LLC"
                className="w-full px-2 py-1 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                DBA / Trade Name
              </span>
              <input
                type="text"
                value={newEntityForm.dba_name}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, dba_name: e.target.value }))}
                placeholder="Optional DBA"
                className="w-full px-2 py-1 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                Entity Structure
              </span>
              <select
                value={newEntityForm.entity_structure}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, entity_structure: e.target.value }))}
                className="w-full px-2 py-1 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                {ENTITY_STRUCTURE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                State of Formation
              </span>
              <input
                type="text"
                maxLength={2}
                value={newEntityForm.state_of_formation}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, state_of_formation: e.target.value }))}
                placeholder="WA"
                className="w-full px-2 py-1 rounded border text-xs font-mono"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                Formation Date
              </span>
              <input
                type="date"
                value={newEntityForm.formation_date}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, formation_date: e.target.value }))}
                className="w-full px-2 py-1 rounded border text-xs font-mono"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                WA UBI (9 digits)
              </span>
              <input
                type="text"
                value={newEntityForm.ubi}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, ubi: e.target.value }))}
                placeholder="604-077-179"
                className="w-full px-2 py-1 rounded border text-xs font-mono"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                Federal EIN (XX-XXXXXXX)
              </span>
              <input
                type="text"
                value={newEntityForm.ein}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, ein: e.target.value }))}
                placeholder="12-3456789"
                className="w-full px-2 py-1 rounded border text-xs font-mono"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                Registered Agent
              </span>
              <input
                type="text"
                value={newEntityForm.registered_agent}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, registered_agent: e.target.value }))}
                placeholder="Agent name"
                className="w-full px-2 py-1 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1 md:col-span-2">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                Registered Address
              </span>
              <input
                type="text"
                value={newEntityForm.registered_address}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, registered_address: e.target.value }))}
                placeholder="Street, City, State ZIP"
                className="w-full px-2 py-1 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1 md:col-span-2">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                Mailing Address
              </span>
              <input
                type="text"
                value={newEntityForm.mailing_address}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, mailing_address: e.target.value }))}
                placeholder="If different from registered address"
                className="w-full px-2 py-1 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                Email
              </span>
              <input
                type="email"
                value={newEntityForm.email}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="jish.nath@cloudbaud.com"
                className="w-full px-2 py-1 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                Phone
              </span>
              <input
                type="text"
                value={newEntityForm.phone}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="425.749.2101"
                className="w-full px-2 py-1 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                Website
              </span>
              <input
                type="text"
                value={newEntityForm.website}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, website: e.target.value }))}
                placeholder="https://cloudbaud.com"
                className="w-full px-2 py-1 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="block" style={{ color: 'var(--text-muted)' }}>
                NAICS Code
              </span>
              <input
                type="text"
                value={newEntityForm.naics_code}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, naics_code: e.target.value }))}
                placeholder="e.g. 541512"
                className="w-full px-2 py-1 rounded border text-xs font-mono"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>
          </div>
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-primary)' }}>
              <input
                type="checkbox"
                checked={Boolean(newEntityForm.w9_on_file)}
                onChange={(e) => setNewEntityForm((f) => ({ ...f, w9_on_file: e.target.checked }))}
              />
              <span>W-9 on file</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddEntity(false)}
                className="px-2.5 py-1 rounded border text-xs cursor-pointer"
                style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addEntitySaving}
                className="px-3 py-1 rounded text-xs font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--bg-primary)' }}
              >
                {addEntitySaving ? 'Saving...' : 'Save Legal Entity'}
              </button>
            </div>
          </div>
        </form>
      )}

      {loadError && (
        <div className="px-4 pt-3 shrink-0">
          <CopyableError message={`Failed to load legal entities: ${loadError}`} />
        </div>
      )}

      {/* Split Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left: Owned Legal Entities Selector */}
        <div
          className="w-72 shrink-0 border-r overflow-auto divide-y"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div
            className="px-3 py-2 text-xs font-semibold"
            style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}
          >
            Owned Legal Entities
          </div>
          {loading && ownedOrgs.length === 0 ? (
            <div className="p-3 text-xs" style={{ color: 'var(--text-muted)' }}>
              Loading corporate entities...
            </div>
          ) : ownedOrgs.length === 0 ? (
            <div className="p-3 text-xs" style={{ color: 'var(--text-muted)' }}>
              No owned legal entities registered yet. Click Register Legal Entity to add CloudBaud, LLC.
            </div>
          ) : (
            ownedOrgs.map((org) => {
              const od = org.data || {};
              const isSel = selectedOrg?.id === org.id;
              return (
                <button
                  key={org.id}
                  type="button"
                  onClick={() => setSelectedId(org.id)}
                  className="w-full text-left px-3 py-2.5 space-y-1 text-xs cursor-pointer transition-colors"
                  style={{
                    background: isSel ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">{od.legal_name || org.name}</span>
                    {od.is_primary_entity === true && (
                      <span
                        className="px-1.5 py-0.5 rounded font-mono shrink-0"
                        style={{ background: 'var(--bg-secondary)', color: 'var(--accent)' }}
                      >
                        Primary
                      </span>
                    )}
                  </div>
                  <div className="truncate font-mono" style={{ color: 'var(--text-muted)' }}>
                    {[od.state_of_formation, od.entity_structure].filter(Boolean).join(' ')} · Tax ID: {od.tax_id_status || 'MISSING'}
                  </div>
                  <div className="truncate font-mono" style={{ color: 'var(--text-muted)' }}>
                    UBI {formatUbiDisplay(od.ubi) || 'missing'} · EIN {od.ein || 'missing'}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right: Detailed Profile + Inline Editor */}
        <div className="flex-1 min-w-0 overflow-auto p-4 space-y-4">
          {!selectedOrg ? (
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Select a legal entity to view or edit corporate registration and tax IDs.
            </div>
          ) : (
            <>
              {editing && (
                <form
                  onSubmit={handleSaveEdit}
                  className="p-4 rounded border space-y-3"
                  style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Edit Corporate Registration &amp; Tax IDs — {selectedOrg.name}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="p-1 rounded cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                      aria-label="Close entity editor"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <CopyableError message={editError} onDismiss={() => setEditError('')} />
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Legal Name *
                      </span>
                      <input
                        type="text"
                        required
                        value={editForm.legal_name}
                        onChange={(e) => setEditForm((f) => ({ ...f, legal_name: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        DBA / Trade Name
                      </span>
                      <input
                        type="text"
                        value={editForm.dba_name}
                        onChange={(e) => setEditForm((f) => ({ ...f, dba_name: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Entity Structure
                      </span>
                      <select
                        value={editForm.entity_structure}
                        onChange={(e) => setEditForm((f) => ({ ...f, entity_structure: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      >
                        {ENTITY_STRUCTURE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        State of Formation
                      </span>
                      <input
                        type="text"
                        maxLength={2}
                        value={editForm.state_of_formation}
                        onChange={(e) => setEditForm((f) => ({ ...f, state_of_formation: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs font-mono"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Formation Date
                      </span>
                      <input
                        type="date"
                        value={editForm.formation_date}
                        onChange={(e) => setEditForm((f) => ({ ...f, formation_date: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs font-mono"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        WA State UBI (9 digits)
                      </span>
                      <input
                        type="text"
                        value={editForm.ubi}
                        onChange={(e) => setEditForm((f) => ({ ...f, ubi: e.target.value }))}
                        placeholder="604-077-179"
                        className="w-full px-2 py-1 rounded border text-xs font-mono"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Federal EIN (XX-XXXXXXX)
                      </span>
                      <input
                        type="text"
                        value={editForm.ein}
                        onChange={(e) => setEditForm((f) => ({ ...f, ein: e.target.value }))}
                        placeholder="12-3456789"
                        className="w-full px-2 py-1 rounded border text-xs font-mono"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Registered Agent
                      </span>
                      <input
                        type="text"
                        value={editForm.registered_agent}
                        onChange={(e) => setEditForm((f) => ({ ...f, registered_agent: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        NAICS Code
                      </span>
                      <input
                        type="text"
                        value={editForm.naics_code}
                        onChange={(e) => setEditForm((f) => ({ ...f, naics_code: e.target.value }))}
                        placeholder="541512"
                        className="w-full px-2 py-1 rounded border text-xs font-mono"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1 md:col-span-3">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Registered Address
                      </span>
                      <input
                        type="text"
                        value={editForm.registered_address}
                        onChange={(e) => setEditForm((f) => ({ ...f, registered_address: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1 md:col-span-3">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Mailing Address
                      </span>
                      <input
                        type="text"
                        value={editForm.mailing_address}
                        onChange={(e) => setEditForm((f) => ({ ...f, mailing_address: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Email
                      </span>
                      <input
                        type="email"
                        value={editForm.email}
                        onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Phone
                      </span>
                      <input
                        type="text"
                        value={editForm.phone}
                        onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Website
                      </span>
                      <input
                        type="text"
                        value={editForm.website}
                        onChange={(e) => setEditForm((f) => ({ ...f, website: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label className="space-y-1 md:col-span-3">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Business License / Governance Notes
                      </span>
                      <input
                        type="text"
                        value={editForm.notes}
                        onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-primary)' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(editForm.w9_on_file)}
                        onChange={(e) => setEditForm((f) => ({ ...f, w9_on_file: e.target.checked }))}
                      />
                      <span>W-9 on file</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="px-2.5 py-1 rounded border text-xs cursor-pointer"
                        style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={editSaving}
                        className="px-3 py-1 rounded text-xs font-medium cursor-pointer"
                        style={{ background: 'var(--accent)', color: 'var(--bg-primary)' }}
                      >
                        {editSaving ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {sectionOrder.map((secKey) => renderSection(secKey))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
