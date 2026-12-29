import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  Check,
  ChevronRight,
  Copy,
  FileText,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import {
  NAV_UPDATED_EVENT,
  createEntity,
  detectWorkspaceFromPath,
  formatUbiDisplay,
  readEntities,
  readNavContext,
  updateEntity,
  validateAndNormalizeTaxIds,
} from '@/shared/lib/synolicPrimitives';
import CorporateEntitiesWorkspace from '@/workspace/shared/CorporateEntitiesWorkspace';
import BacklogWorkspace from '@/workspace/engineering/BacklogWorkspace';
import WeeklyStatusReportWorkbench from '@/workspace/engineering/WeeklyStatusReportWorkbench';
import ScEducationHub from '@/workspace/education/ScEducationHub';
import RagLearningLab from '@/workspace/education/RagLearningLab';
import BootcampTrackWorkbench from '@/workspace/education/BootcampTrackWorkbench';
import ProgramDocsWorkbench from '@/workspace/education/ProgramDocsWorkbench';
import ScItMeetingWorkbench from '@/workspace/education/ScItMeetingWorkbench';
import FdeDemoView from '@/workspace/education/FdeDemoView';
import EmbeddedAppFrame from './EmbeddedAppFrame';
import WorkspaceDocumentsHub from './WorkspaceDocumentsHub';
import { buildEmbeddedAppRoute, resolveEmbeddedAppForNavNode } from '@/shared/lib/embeddedApps';
import { useAuth } from '@/shared/contexts/AuthContext';

const ENTITY_STRUCTURE_OPTIONS = [
  'LLC',
  'S-Corp',
  'C-Corp',
  'Sole Proprietorship',
  'Partnership',
  'Nonprofit',
  'Public Higher Education Institution',
  'Government Agency',
];

const INITIAL_ADD_COMPANY_FORM = {
  legal_name: '',
  entity_structure: 'LLC',
  state_of_formation: 'WA',
  ubi: '',
  ein: '',
  registered_address: '',
  email: '',
  phone: '',
  w9_on_file: false,
};

function normalizePath(raw) {
  return String(raw || '').split('?')[0].replace(/\/+$/, '') || '/collaboration';
}

const USD_FMT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});

function formatUsd(val) {
  const num = Number(val);
  return Number.isFinite(num) ? USD_FMT.format(num) : '—';
}

function resolveSectionEntityConfig(pathname, activeNode) {
  const path = normalizePath(pathname).toLowerCase();
  const key = String(activeNode?.nav_key || '').toLowerCase();

  if (
    path.includes('/sales-marketing/sales/pipeline') ||
    path.endsWith('/sales-marketing/sales') ||
    key.startsWith('l3_sales_pipeline') ||
    key.startsWith('l4_sales_pipe_') ||
    key === 'app_sales'
  ) {
    const filter = path.endsWith('/prospect') || key === 'l4_sales_pipe_prospect'
      ? 'prospect'
      : path.endsWith('/qualify') || key === 'l4_sales_pipe_qualify'
        ? 'qualify'
        : path.endsWith('/develop') || key === 'l4_sales_pipe_develop'
          ? 'develop'
          : path.endsWith('/solution') || key === 'l4_sales_pipe_solution'
            ? 'solution'
            : path.endsWith('/proof') || key === 'l4_sales_pipe_proof'
              ? 'proof'
              : path.endsWith('/close') || path.endsWith('/closed-won') || key === 'l4_sales_pipe_close'
                ? 'close'
                : path.endsWith('/open')
                  ? 'open'
                  : path.endsWith('/forecast')
                    ? 'forecast'
                    : 'all';
    return {
      sectionKey: 'sales_deals',
      title: 'Pipeline & Deals',
      icon: Briefcase,
      entityTypes: ['deal'],
      primaryTypes: ['deal'],
      filter,
    };
  }

  if (
    path.includes('/operations/legal/contracts') ||
    path.endsWith('/operations/legal') ||
    key === 'l3_ops_legal_contracts' ||
    key === 'ops_legal'
  ) {
    return {
      sectionKey: 'legal_contracts',
      title: 'Contracts & Agreements',
      icon: FileText,
      entityTypes: ['contract', 'milestone', 'billing_schedule', 'organization'],
      primaryTypes: ['contract'],
      filter: 'all',
    };
  }

  if (
    path.includes('/operations/hr/partner-network') ||
    key.startsWith('l3_ops_hr_partner_network') ||
    key.startsWith('l4_ops_hr_pn_')
  ) {
    const filter = path.endsWith('/organizations') || key === 'l4_ops_hr_pn_orgs'
      ? 'organizations'
      : path.endsWith('/contacts') || key === 'l4_ops_hr_pn_contacts'
        ? 'contacts'
        : 'all';
    return {
      sectionKey: 'partner_network',
      title: 'Partner Network',
      icon: Users,
      entityTypes: ['partnership', 'organization', 'contact'],
      primaryTypes: ['partnership', 'organization', 'contact'],
      filter,
    };
  }

  if (
    path.includes('/sales-marketing/crm/accounts') ||
    path.endsWith('/sales-marketing/crm') ||
    key.startsWith('l3_crm_accounts') ||
    key.startsWith('l4_crm_accounts_') ||
    key === 'app_crm'
  ) {
    return {
      sectionKey: 'crm_accounts',
      title: 'Accounts & Partnerships',
      icon: Building2,
      entityTypes: ['organization', 'partnership'],
      primaryTypes: ['organization', 'partnership'],
      filter: path.endsWith('/key-accounts') ? 'key-accounts' : 'all',
    };
  }

  if (
    path.includes('/sales-marketing/crm/contacts') ||
    key.startsWith('l3_crm_contacts') ||
    key.startsWith('l4_crm_contacts_')
  ) {
    return {
      sectionKey: 'crm_contacts',
      title: 'Contacts',
      icon: Users,
      entityTypes: ['contact'],
      primaryTypes: ['contact'],
      filter: path.endsWith('/leads')
        ? 'leads'
        : path.endsWith('/customers')
          ? 'customers'
          : 'all',
    };
  }

  return null;
}

function DetailRow({ label, value }) {
  if (value === undefined || value === null || value === '') return null;
  return (
    <div
      className="py-1.5 flex items-start justify-between gap-3 text-xs border-b"
      style={{ borderColor: 'var(--border)' }}
    >
      <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
        {label}
      </span>
      <span className="text-right font-medium break-words select-text" style={{ color: 'var(--text-primary)' }}>
        {Array.isArray(value) ? value.join(', ') : String(value)}
      </span>
    </div>
  );
}

export default function SynolicSectionView() {
  const location = useLocation();
  const { viewAs, effectiveRoles } = useAuth();
  const [navItems, setNavItems] = useState([]);
  const [navMeta, setNavMeta] = useState({ navMode: 'inherit', navAppSlug: null, targetDomain: null });
  const [navLoading, setNavLoading] = useState(true);

  const [entitiesByType, setEntitiesByType] = useState({});
  const [entitiesLoading, setEntitiesLoading] = useState(false);
  const [entityError, setEntityError] = useState('');
  const [copiedError, setCopiedError] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

  const [showAddCompany, setShowAddCompany] = useState(false);
  const [addForm, setAddForm] = useState(INITIAL_ADD_COMPANY_FORM);
  const [addSaving, setAddSaving] = useState(false);
  const [addError, setAddError] = useState('');
  const [copiedAddError, setCopiedAddError] = useState(false);

  const [editingOrgId, setEditingOrgId] = useState(null);
  const [editForm, setEditForm] = useState({
    legal_name: '',
    entity_structure: 'LLC',
    state_of_formation: 'WA',
    ubi: '',
    ein: '',
    w9_on_file: false,
  });
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [editSavedMsg, setEditSavedMsg] = useState('');
  const [copiedEditError, setCopiedEditError] = useState(false);

  const activeWorkspaceSlug = detectWorkspaceFromPath(location.pathname);

  useEffect(() => {
    let active = true;
    const loadNav = async () => {
      setNavLoading(true);
      try {
        const ctx = await readNavContext({ workspaceSlug: activeWorkspaceSlug });
        if (active) {
          setNavItems(ctx.items || []);
          setNavMeta({
            navMode: ctx.navMode || 'inherit',
            navAppSlug: ctx.navAppSlug || null,
            targetDomain: ctx.targetDomain || null,
          });
        }
      } finally {
        if (active) setNavLoading(false);
      }
    };
    loadNav();
    window.addEventListener(NAV_UPDATED_EVENT, loadNav);
    return () => {
      active = false;
      window.removeEventListener(NAV_UPDATED_EVENT, loadNav);
    };
  }, [activeWorkspaceSlug]);

  const currentPath = normalizePath(location.pathname);

  const activeNode = useMemo(() => {
    const exact = navItems.find((n) => normalizePath(n.href) === currentPath);
    if (exact) return exact;
    const prefixed = navItems
      .filter((n) => currentPath.startsWith(normalizePath(n.href) + '/'))
      .sort((a, b) => normalizePath(b.href).length - normalizePath(a.href).length);
    return prefixed[0] || null;
  }, [navItems, currentPath]);

  const directChildren = useMemo(() => {
    if (!activeNode) return [];
    const key = activeNode.nav_key || activeNode.id;
    return navItems.filter((n) => n.parent_id === key || n.parent_id === activeNode.id);
  }, [navItems, activeNode]);

  const entityConfig = useMemo(
    () => resolveSectionEntityConfig(currentPath, activeNode),
    [currentPath, activeNode]
  );

  const loadSectionEntities = useCallback(async () => {
    if (!entityConfig) {
      setEntitiesByType({});
      setEntityError('');
      return;
    }
    setEntitiesLoading(true);
    setEntityError('');
    try {
      const results = await Promise.all(
        entityConfig.entityTypes.map(async (t) => [t, await readEntities(t)])
      );
      const nextMap = {};
      const errs = [];
      for (const [t, res] of results) {
        if (!res.ok) errs.push(`${t}: ${res.error}`);
        nextMap[t] = res.items || [];
      }
      setEntitiesByType(nextMap);
      if (errs.length > 0) setEntityError(errs.join(' | '));
    } finally {
      setEntitiesLoading(false);
    }
  }, [entityConfig]);

  useEffect(() => {
    loadSectionEntities();
  }, [loadSectionEntities]);

  const primaryRows = useMemo(() => {
    if (!entityConfig) return [];
    const combined = entityConfig.primaryTypes.flatMap((t) => entitiesByType[t] || []);
    if (entityConfig.sectionKey === 'sales_deals') {
      const stageOf = (r) => String(r.data?.stage || r.status || '').toLowerCase().trim();
      if (entityConfig.filter === 'close' || entityConfig.filter === 'closed-won') {
        return combined.filter((r) => {
          const st = stageOf(r);
          return st === 'close' || st === 'closed-won' || st === 'closed_won' || st === 'closed';
        });
      }
      if (['prospect', 'qualify', 'develop', 'solution', 'proof'].includes(entityConfig.filter)) {
        return combined.filter((r) => stageOf(r) === entityConfig.filter);
      }
      if (entityConfig.filter === 'open') {
        return combined.filter((r) => !['CLOSED_WON', 'CLOSED_LOST', 'CLOSE'].includes(String(r.status || '').toUpperCase()));
      }
    }
    if (entityConfig.sectionKey === 'partner_network') {
      const externalOnly = combined.filter(
        (r) =>
          !(
            r.entity_type === 'organization' &&
            (r.data?.kind === 'self_legal_entity' || r.data?.is_primary_entity === true)
          )
      );
      if (entityConfig.filter === 'organizations') {
        return externalOnly.filter((r) => r.entity_type === 'organization' || r.entity_type === 'partnership');
      }
      if (entityConfig.filter === 'contacts') {
        return externalOnly.filter((r) => r.entity_type === 'contact');
      }
      return externalOnly;
    }
    if (entityConfig.sectionKey === 'crm_accounts') {
      const externalOnly = combined.filter(
        (r) =>
          !(
            r.entity_type === 'organization' &&
            (r.data?.kind === 'self_legal_entity' || r.data?.is_primary_entity === true)
          )
      );
      if (entityConfig.filter === 'key-accounts') {
        return externalOnly.filter((r) => r.data?.is_key_account === true || r.entity_type === 'partnership');
      }
      return externalOnly;
    }
    if (entityConfig.sectionKey === 'crm_contacts') {
      if (entityConfig.filter === 'leads') {
        return combined.filter((r) => String(r.data?.lifecycle || '').toLowerCase() === 'lead');
      }
      if (entityConfig.filter === 'customers') {
        return combined.filter((r) => String(r.data?.lifecycle || '').toLowerCase() === 'customer' || r.data?.contract_role);
      }
    }
    return combined;
  }, [entityConfig, entitiesByType]);

  useEffect(() => {
    if (primaryRows.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !primaryRows.some((r) => r.id === selectedId)) {
      setSelectedId(primaryRows[0].id);
    }
  }, [primaryRows, selectedId]);

  useEffect(() => {
    setEditingOrgId(null);
    setEditError('');
    setEditSavedMsg('');
  }, [selectedId]);

  useEffect(() => {
    if (entityConfig?.sectionKey !== 'crm_accounts') {
      setShowAddCompany(false);
      setAddError('');
    }
  }, [entityConfig?.sectionKey]);

  const selectedRow = useMemo(
    () => primaryRows.find((r) => r.id === selectedId) || null,
    [primaryRows, selectedId]
  );

  const orgIndex = useMemo(() => entitiesByType.organization || [], [entitiesByType]);

  const formatPartyWithTaxIds = useCallback(
    (name, preferredSlug) => {
      if (!name) return null;
      const org =
        orgIndex.find((o) => preferredSlug && o.slug === preferredSlug) ||
        orgIndex.find(
          (o) =>
            String(o.name || '').toLowerCase() === String(name).toLowerCase() ||
            String(o.data?.legal_name || '').toLowerCase() === String(name).toLowerCase()
        );
      if (!org) return name;
      const parts = [org.data?.legal_name || org.name];
      const ubiDisp = formatUbiDisplay(org.data?.ubi);
      if (ubiDisp) parts.push(`WA UBI ${ubiDisp}`);
      if (org.data?.ein) parts.push(`EIN ${org.data.ein}`);
      return parts.join(' · ');
    },
    [orgIndex]
  );

  const relatedMilestones = useMemo(() => {
    if (!selectedRow || selectedRow.entity_type !== 'contract') return [];
    const cNum = selectedRow.data?.contract_number;
    return (entitiesByType.milestone || [])
      .filter((m) => !cNum || m.data?.contract_number === cNum)
      .sort((a, b) => Number(a.data?.sequence ?? 99) - Number(b.data?.sequence ?? 99));
  }, [selectedRow, entitiesByType]);

  const relatedBilling = useMemo(() => {
    if (!selectedRow || selectedRow.entity_type !== 'contract') return [];
    const cNum = selectedRow.data?.contract_number;
    return (entitiesByType.billing_schedule || []).filter((b) => !cNum || b.data?.contract_number === cNum);
  }, [selectedRow, entitiesByType]);

  const copyTextWithState = async (text, setter) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 1800);
    } catch {}
  };

  const copyErrorText = () => copyTextWithState(entityError, setCopiedError);

  const startOrgEdit = (row) => {
    const d = row?.data || {};
    setEditForm({
      legal_name: d.legal_name || row.name || '',
      entity_structure: d.entity_structure || 'LLC',
      state_of_formation: d.state_of_formation || 'WA',
      ubi: d.ubi ? formatUbiDisplay(d.ubi) || d.ubi : '',
      ein: d.ein || '',
      w9_on_file: Boolean(d.w9_on_file),
    });
    setEditError('');
    setEditSavedMsg('');
    setEditingOrgId(row.id);
  };

  const handleSaveOrgEdit = async (e) => {
    e.preventDefault();
    if (!selectedRow) return;
    const legalName = String(editForm.legal_name || '').trim();
    if (!legalName) {
      setEditError('Company legal name is required.');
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
    setEditSavedMsg('');
    try {
      const res = await updateEntity(selectedRow.id, {
        entity_type: 'organization',
        name: legalName,
        data: {
          legal_name: legalName,
          entity_structure: String(editForm.entity_structure || '').trim() || 'LLC',
          state_of_formation: taxNorm.state_of_formation,
          ubi: taxNorm.ubi,
          ein: taxNorm.ein,
          tax_id_status: taxNorm.tax_id_status,
          w9_on_file: Boolean(editForm.w9_on_file),
        },
      });
      if (!res.ok) {
        setEditError(res.error || 'Failed to update company registration.');
        return;
      }
      await loadSectionEntities();
      setEditingOrgId(null);
      setEditSavedMsg('Saved to saas.entities');
    } finally {
      setEditSaving(false);
    }
  };

  const handleCreateCompany = async (e) => {
    e.preventDefault();
    const legalName = String(addForm.legal_name || '').trim();
    if (!legalName) {
      setAddError('Company legal name is required.');
      return;
    }
    const taxNorm = validateAndNormalizeTaxIds({
      ubi: addForm.ubi,
      ein: addForm.ein,
      state_of_formation: addForm.state_of_formation,
    });
    if (!taxNorm.ok) {
      setAddError(taxNorm.error);
      return;
    }

    setAddSaving(true);
    setAddError('');
    try {
      const res = await createEntity({
        entity_type: 'organization',
        name: legalName,
        status: 'ACTIVE',
        data: {
          kind: 'account',
          legal_name: legalName,
          entity_structure: String(addForm.entity_structure || '').trim() || 'LLC',
          state_of_formation: taxNorm.state_of_formation,
          ubi: taxNorm.ubi,
          ein: taxNorm.ein,
          tax_id_status: taxNorm.tax_id_status,
          w9_on_file: Boolean(addForm.w9_on_file),
          ...(addForm.registered_address.trim() ? { registered_address: addForm.registered_address.trim() } : {}),
          ...(addForm.email.trim() ? { email: addForm.email.trim() } : {}),
          ...(addForm.phone.trim() ? { phone: addForm.phone.trim() } : {}),
        },
      });
      if (!res.ok) {
        setAddError(res.error || 'Failed to create company entity.');
        return;
      }
      await loadSectionEntities();
      if (res.item?.id) setSelectedId(res.item.id);
      setAddForm(INITIAL_ADD_COMPANY_FORM);
      setShowAddCompany(false);
    } finally {
      setAddSaving(false);
    }
  };

  const embeddedApp = useMemo(
    () =>
      resolveEmbeddedAppForNavNode({
        node: activeNode,
        pathname: currentPath,
        navMode: navMeta.navMode,
        navAppSlug: navMeta.navAppSlug,
        targetDomain: navMeta.targetDomain,
        workspaceSlug: activeWorkspaceSlug,
      }),
    [activeNode, currentPath, navMeta.navMode, navMeta.navAppSlug, navMeta.targetDomain, activeWorkspaceSlug]
  );

  const isCorporateGovernance =
    currentPath === '/collaboration/operations/legal/governance' ||
    currentPath === '/collaboration/operations/legal/governance/entities' ||
    activeNode?.nav_key === 'l3_ops_legal_governance' ||
    activeNode?.nav_key === 'l4_ops_leg_gov_entities';

  if (isCorporateGovernance) {
    return (
      <CorporateEntitiesWorkspace
        mode="governance"
        filterSlug="legal-entity"
        headerTitle={activeNode?.label || 'Corporate Governance · Legal Entities'}
        headerSubtitle={`${location.pathname} · source: saas.entities (organization · self_legal_entity, contact, contract)`}
      />
    );
  }

  // Normalize workspace-prefixed & friendly-slug URLs (e.g. /collaboration/sc-bootcamp/curriculum/backlog/sprints)
  const wsPrefixMatch = currentPath.match(/^\/collaboration\/([a-z0-9][a-z0-9_-]{1,63})(\/.*)?$/i);
  const RESERVED_SEGMENTS = new Set(['app', 'home', 'calendar', 'engineering', 'curriculum', 'finance', 'sales-marketing', 'operations', 'settings', 'inbox', 'directory', 'people', 'teams', 'consulting', 'sites']);
  const urlWorkspaceSlug =
    wsPrefixMatch && !RESERVED_SEGMENTS.has(wsPrefixMatch[1].toLowerCase())
      ? wsPrefixMatch[1].toLowerCase()
      : null;
  const subPath = urlWorkspaceSlug ? `/collaboration${wsPrefixMatch[2] || ''}` : currentPath;
  const canonicalSubPath = subPath.replace(/^\/collaboration\/curriculum(?=\/|$)/, '/collaboration/engineering');

  const isBacklogWsr =
    canonicalSubPath === '/collaboration/engineering/backlog/wsr' ||
    canonicalSubPath.startsWith('/collaboration/engineering/backlog/wsr/') ||
    String(activeNode?.nav_key || '') === 'l3_backlog_wsr' ||
    String(activeNode?.nav_key || '').startsWith('l4_backlog_wsr');

  if (isBacklogWsr) {
    const wsrWorkspaceSlug = urlWorkspaceSlug || viewAs?.workspace || null;
    return (
      <WeeklyStatusReportWorkbench
        key={wsrWorkspaceSlug || 'cloudbaud'}
        workspaceSlug={wsrWorkspaceSlug}
      />
    );
  }

  const isEngineeringBacklog =
    canonicalSubPath === '/collaboration/engineering/backlog' ||
    canonicalSubPath.startsWith('/collaboration/engineering/backlog/') ||
    canonicalSubPath === '/collaboration/operations/backlog' ||
    canonicalSubPath.startsWith('/collaboration/operations/backlog/') ||
    canonicalSubPath === '/collaboration/home/tasks' ||
    canonicalSubPath.startsWith('/collaboration/home/tasks/') ||
    canonicalSubPath === '/collaboration/home/backlog' ||
    canonicalSubPath.startsWith('/collaboration/home/backlog/') ||
    canonicalSubPath === '/collaboration/tasks' ||
    String(activeNode?.nav_key || '') === 'l3_home_tasks' ||
    String(activeNode?.nav_key || '').startsWith('l4_home_tasks_') ||
    String(activeNode?.nav_key || '') === 'l3_home_backlog' ||
    String(activeNode?.nav_key || '') === 'app_backlog' ||
    String(activeNode?.nav_key || '').startsWith('l3_backlog_') ||
    String(activeNode?.nav_key || '').startsWith('l4_backlog_');

  if (isEngineeringBacklog) {
    return (
      <BacklogWorkspace
        pathname={currentPath}
        activeNode={activeNode}
        workspaceSlug={urlWorkspaceSlug || viewAs?.workspace || null}
      />
    );
  }

  // SC Education (Contract C6951) tailored workspaces ONLY when an SC workspace (sc-*) is active in URL or View As
  const effectiveWorkspace = String(urlWorkspaceSlug || viewAs?.workspace || '').toLowerCase();
  const isScEducationContext = effectiveWorkspace.startsWith('sc-');

  if (isScEducationContext) {
    const navKey = String(activeNode?.nav_key || '').toLowerCase();
    if (
      String(wsPrefixMatch?.[2] || '').toLowerCase().startsWith('/rag-lab') ||
      canonicalSubPath.startsWith('/collaboration/rag-lab') ||
      canonicalSubPath.startsWith('/collaboration/home/rag-lab') ||
      navKey === 'l3_sc_rag_lab'
    ) {
      return (
        <RagLearningLab
          workspaceSlug={effectiveWorkspace || 'sc-cont-education'}
          authoritySpoke="seattle-technical"
        />
      );
    }
    if (urlWorkspaceSlug && (!wsPrefixMatch[2] || wsPrefixMatch[2] === '/')) {
      return <ScEducationHub mode="executive" />;
    }
    // Policy: shell.l3_updates_l4_and_editor_only — Home-scoped SC CE Favorites keep HomeL3Rail & update L4 + editor only
    if (
      canonicalSubPath === '/collaboration/home/it-alignment' ||
      canonicalSubPath.startsWith('/collaboration/home/it-alignment/') ||
      navKey === 'l3_home_it_alignment' ||
      navKey.startsWith('l4_home_it_')
    ) {
      const sp = new URLSearchParams(location.search || '');
      const rawTab = String(sp.get('tab') || 'overview').trim().toLowerCase();
      const itTab = ['overview', 'deck', 'federation', 'graph-api', 'azure-devtest'].includes(rawTab)
        ? rawTab
        : 'overview';
      return <ScItMeetingWorkbench key={itTab} initialTab={itTab} />;
    }
    if (
      canonicalSubPath === '/collaboration/home/classroom-design' ||
      canonicalSubPath.startsWith('/collaboration/home/classroom-design/') ||
      navKey === 'l3_home_classroom_design' ||
      navKey.startsWith('l4_home_classroom_')
    ) {
      return <ScEducationHub mode="logistics" />;
    }
    // Program Overview L3 "IT Alignment" + L4 Sub-Views (Dec 15, 2026 SC IT Meeting Prep)
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/it-alignment/deck') ||
      navKey === 'l4_sc_it_deck'
    ) {
      return <ScItMeetingWorkbench initialTab="deck" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/it-alignment/federation') ||
      navKey === 'l4_sc_it_federation'
    ) {
      return <ScItMeetingWorkbench initialTab="federation" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/it-alignment/graph-api') ||
      navKey === 'l4_sc_it_graph'
    ) {
      return <ScItMeetingWorkbench initialTab="graph-api" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/it-alignment/azure-devtest') ||
      navKey === 'l4_sc_it_azure'
    ) {
      return <ScItMeetingWorkbench initialTab="azure-devtest" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/it-alignment') ||
      navKey === 'l3_sc_overview_it_alignment' ||
      navKey === 'l4_sc_it_overview'
    ) {
      return <ScItMeetingWorkbench initialTab="overview" />;
    }

    // Program Overview L3 "ETPL Filing" + L4 Bootcamp Filters
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/etpl-filing/platforms-engineering') ||
      navKey === 'l4_sc_etpl_platforms'
    ) {
      return <ProgramDocsWorkbench section="etpl" trackFilter="platforms-engineering" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/etpl-filing/ai-data') ||
      navKey === 'l4_sc_etpl_ai_data'
    ) {
      return <ProgramDocsWorkbench section="etpl" trackFilter="ai-data" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/etpl-filing/full-stack') ||
      navKey === 'l4_sc_etpl_fullstack'
    ) {
      return <ProgramDocsWorkbench section="etpl" trackFilter="full-stack" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/etpl-filing/cybersecurity') ||
      navKey === 'l4_sc_etpl_cyber'
    ) {
      return <ProgramDocsWorkbench section="etpl" trackFilter="cybersecurity" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/etpl-filing') ||
      navKey === 'l3_sc_overview_tracks' ||
      navKey === 'l4_sc_etpl_all'
    ) {
      return <ProgramDocsWorkbench section="etpl" />;
    }

    // Program Overview L3 Pillars (Equity, Employment, Enrollment) + L4 sub-views (ETPL, WIOA, etc.)
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/equity/wioa') ||
      navKey === 'l4_sc_equity_wioa'
    ) {
      return <ProgramDocsWorkbench section="equity-wioa" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/equity/accessibility') ||
      navKey === 'l4_sc_equity_access'
    ) {
      return <ProgramDocsWorkbench section="equity-accessibility" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/equity') ||
      navKey === 'l3_sc_overview_equity'
    ) {
      return <ProgramDocsWorkbench section="equity" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/employment/etpl') ||
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/etpl') ||
      navKey === 'l4_sc_employment_etpl' ||
      navKey === 'l3_sc_overview_etpl'
    ) {
      return <ProgramDocsWorkbench section="etpl" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/employment/wioa') ||
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/wioa') ||
      navKey === 'l4_sc_employment_wioa' ||
      navKey === 'l3_sc_overview_wioa'
    ) {
      return <ProgramDocsWorkbench section="wioa" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/employment/partners') ||
      navKey === 'l4_sc_employment_partners'
    ) {
      return <ProgramDocsWorkbench section="employment-partners" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/employment') ||
      navKey === 'l3_sc_overview_employment'
    ) {
      return <ProgramDocsWorkbench section="employment" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/enrollment/etpl') ||
      navKey === 'l4_sc_enrollment_etpl'
    ) {
      return <ProgramDocsWorkbench section="enrollment-etpl" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/enrollment/funnel') ||
      navKey === 'l4_sc_enrollment_funnel'
    ) {
      return <ProgramDocsWorkbench section="enrollment-funnel" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/enrollment') ||
      navKey === 'l3_sc_overview_enrollment'
    ) {
      return <ProgramDocsWorkbench section="enrollment" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview/contract') ||
      navKey === 'l3_sc_overview_contract'
    ) {
      return <ProgramDocsWorkbench section="contract" />;
    }
    const trackRouteMatch = canonicalSubPath.match(
      /^\/collaboration\/engineering\/(platforms-engineering|cloud-infrastructure|ai-data|full-stack|cybersecurity)(?:\/([^/]+))?(?:\/([^/]+))?\/?$/i
    );
    if (trackRouteMatch) {
      const rawTrack = trackRouteMatch[1].toLowerCase();
      const trackSlug = rawTrack === 'cloud-infrastructure' ? 'platforms-engineering' : rawTrack;
      const sectionKey = (trackRouteMatch[2] || 'overview').toLowerCase();
      const itemSlug = (trackRouteMatch[3] || '').toLowerCase();
      return (
        <BootcampTrackWorkbench
          key={`${trackSlug}:${sectionKey}:${itemSlug}`}
          trackRouteSlug={trackSlug}
          sectionKey={sectionKey}
          itemSlug={itemSlug}
          activeNode={activeNode}
        />
      );
    }

    if (
      canonicalSubPath.startsWith('/collaboration/engineering/cloudbaud') ||
      canonicalSubPath.startsWith('/collaboration/engineering/classroom') ||
      canonicalSubPath.startsWith('/collaboration/engineering/program-overview') ||
      canonicalSubPath === '/collaboration/engineering' ||
      navKey === 'app_cloudbaud' ||
      navKey.startsWith('app_bootcamp_') ||
      navKey === 'hub_engineering'
    ) {
      return <ScEducationHub mode="classroom" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/operations/logistics') ||
      navKey === 'ops_logistics' ||
      navKey.startsWith('l3_sc_logistics_')
    ) {
      return <ScEducationHub mode="logistics" />;
    }
    if (
      canonicalSubPath.startsWith('/collaboration/operations/legal') ||
      canonicalSubPath === '/collaboration/operations' ||
      navKey === 'ops_legal' ||
      navKey === 'hub_operations'
    ) {
      return <ScEducationHub mode="operations" />;
    }
    if (
      canonicalSubPath === '/collaboration/sales-marketing' ||
      canonicalSubPath.startsWith('/collaboration/sales-marketing/') ||
      navKey === 'app_marketing' ||
      navKey === 'app_sales' ||
      navKey === 'app_crm' ||
      navKey === 'hub_sales' ||
      navKey.startsWith('l3_mkt_') ||
      navKey.startsWith('l4_mkt_') ||
      navKey.startsWith('l3_sales_') ||
      navKey.startsWith('l4_sales_')
    ) {
      return <ScEducationHub mode="marketing" />;
    }
  }

  if (embeddedApp) {
    return (
      <EmbeddedAppFrame
        url={embeddedApp.url}
        title={embeddedApp.title}
        subtitle={embeddedApp.subtitle}
      />
    );
  }

  // FDE Workbench demo for custom workspaces: /collaboration/<workspace>/fde
  if (urlWorkspaceSlug && !urlWorkspaceSlug.startsWith('sc-') && subPath.replace(/\/+$/, '') === '/collaboration/fde') {
    return <FdeDemoView key={urlWorkspaceSlug} workspaceSlug={urlWorkspaceSlug} />;
  }

  // Reusable Documents & Knowledge Hub for custom workspaces (non-SC, e.g. great-learning)
  const isCustomWorkspaceDocsRoute =
    Boolean(urlWorkspaceSlug) &&
    !urlWorkspaceSlug.startsWith('sc-') &&
    !entityConfig &&
    (subPath === '/collaboration' ||
      subPath === '/collaboration/' ||
      subPath === '/collaboration/home' ||
      subPath === '/collaboration/home/overview' ||
      subPath.startsWith('/collaboration/documents') ||
      subPath.startsWith('/collaboration/home/documents') ||
      subPath.startsWith('/collaboration/attachments') ||
      subPath.startsWith('/collaboration/home/attachments') ||
      subPath.startsWith('/collaboration/knowledge') ||
      activeNode?.data?.view === 'workspace_documents');

  if (isCustomWorkspaceDocsRoute) {
    return <WorkspaceDocumentsHub key={urlWorkspaceSlug} workspaceSlug={urlWorkspaceSlug} />;
  }

  const HeaderIcon = entityConfig?.icon || Layers;

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-primary)' }}>
      {/* Top section bar */}
      <div
        className="px-4 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <HeaderIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <div className="min-w-0">
            <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
              {activeNode?.label || entityConfig?.title || 'Workspace Section'}
            </h1>
            <p className="text-xs font-mono truncate" style={{ color: 'var(--text-muted)' }}>
              {location.pathname} · source: saas.entities (
              {entityConfig ? entityConfig.primaryTypes.join(', ') : 'nav_item'})
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {entityConfig && (
            <>
              <span
                className="px-2 py-0.5 rounded text-xs font-mono"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {primaryRows.length.toLocaleString()} records
              </span>
              {entityConfig.sectionKey === 'crm_accounts' && (
                <>
                  <Link
                    to="/collaboration/operations/legal/governance/entities"
                    className="px-2 py-1 rounded border text-xs flex items-center gap-1 hover:opacity-85"
                    style={{
                      borderColor: 'var(--border)',
                      background: 'var(--bg-secondary)',
                      color: 'var(--accent)',
                    }}
                  >
                    <Building2 className="w-3 h-3" />
                    <span>Own Entity (CloudBaud, LLC) → Corporate Governance</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddCompany((v) => !v);
                      setAddError('');
                    }}
                    className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-85"
                    style={{
                      borderColor: 'var(--border)',
                      background: showAddCompany ? 'var(--accent-soft)' : 'var(--bg-secondary)',
                      color: showAddCompany ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Company</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={loadSectionEntities}
                disabled={entitiesLoading}
                className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-80"
                style={{
                  borderColor: 'var(--border)',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                }}
                title="Refresh records from Spoke saas.entities"
              >
                <RefreshCw className={`w-3 h-3 ${entitiesLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </>
          )}
          {activeNode && (
            <span
              className="px-2 py-0.5 rounded text-xs font-mono shrink-0"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              L{activeNode.level} · {activeNode.nav_key}
            </span>
          )}
        </div>
      </div>

      {/* Copyable error banner */}
      {entityError && (
        <div
          className="px-4 py-2 border-b flex items-center justify-between gap-3 text-xs shrink-0"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          <span className="select-text cursor-text whitespace-normal break-words">
            Failed to load Spoke entities: {entityError}
          </span>
          <button
            type="button"
            onClick={copyErrorText}
            className="px-2 py-1 rounded border text-xs flex items-center gap-1 shrink-0 cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
          >
            {copiedError ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copiedError ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      )}

      {/* Main split workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 overflow-auto">
          {entityConfig?.sectionKey === 'crm_accounts' && showAddCompany && (
            <form
              onSubmit={handleCreateCompany}
              className="p-4 border-b space-y-3"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Register Company Entity (UBI &amp; EIN)
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddCompany(false)}
                  className="p-1 rounded cursor-pointer hover:opacity-80"
                  style={{ color: 'var(--text-muted)' }}
                  aria-label="Close Add Company form"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {addError && (
                <div
                  className="px-3 py-2 rounded border flex items-center justify-between gap-2 text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <span className="select-text cursor-text break-words">{addError}</span>
                  <button
                    type="button"
                    onClick={() => copyTextWithState(addError, setCopiedAddError)}
                    className="px-2 py-0.5 rounded border text-xs flex items-center gap-1 shrink-0 cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                  >
                    {copiedAddError ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedAddError ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Company Legal Name *
                  </span>
                  <input
                    type="text"
                    required
                    value={addForm.legal_name}
                    onChange={(e) => setAddForm((f) => ({ ...f, legal_name: e.target.value }))}
                    placeholder="e.g. CloudBaud, LLC"
                    className="w-full px-2.5 py-1.5 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Entity Structure
                  </span>
                  <select
                    value={addForm.entity_structure}
                    onChange={(e) => setAddForm((f) => ({ ...f, entity_structure: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded border text-xs"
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
                    value={addForm.state_of_formation}
                    onChange={(e) => setAddForm((f) => ({ ...f, state_of_formation: e.target.value }))}
                    placeholder="WA"
                    className="w-full px-2.5 py-1.5 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    WA UBI (9 digits)
                  </span>
                  <input
                    type="text"
                    value={addForm.ubi}
                    onChange={(e) => setAddForm((f) => ({ ...f, ubi: e.target.value }))}
                    placeholder="604-077-179"
                    className="w-full px-2.5 py-1.5 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Federal EIN (XX-XXXXXXX)
                  </span>
                  <input
                    type="text"
                    value={addForm.ein}
                    onChange={(e) => setAddForm((f) => ({ ...f, ein: e.target.value }))}
                    placeholder="12-3456789"
                    className="w-full px-2.5 py-1.5 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Email
                  </span>
                  <input
                    type="email"
                    value={addForm.email}
                    onChange={(e) => setAddForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="billing@company.com"
                    className="w-full px-2.5 py-1.5 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Registered Address
                  </span>
                  <input
                    type="text"
                    value={addForm.registered_address}
                    onChange={(e) => setAddForm((f) => ({ ...f, registered_address: e.target.value }))}
                    placeholder="Street, City, State ZIP"
                    className="w-full px-2.5 py-1.5 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block" style={{ color: 'var(--text-muted)' }}>
                    Phone
                  </span>
                  <input
                    type="text"
                    value={addForm.phone}
                    onChange={(e) => setAddForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="425.749.2101"
                    className="w-full px-2.5 py-1.5 rounded border text-xs"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
              </div>
              <div className="flex items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-primary)' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(addForm.w9_on_file)}
                    onChange={(e) => setAddForm((f) => ({ ...f, w9_on_file: e.target.checked }))}
                  />
                  <span>W-9 on file</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddCompany(false)}
                    className="px-2.5 py-1 rounded border text-xs cursor-pointer"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={addSaving}
                    className="px-3 py-1 rounded text-xs font-medium cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--bg-primary)' }}
                  >
                    {addSaving ? 'Saving...' : 'Save Company'}
                  </button>
                </div>
              </div>
            </form>
          )}
          {entityConfig ? (
            entitiesLoading && primaryRows.length === 0 ? (
              <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
                Loading {entityConfig.title} from Spoke saas.entities...
              </div>
            ) : primaryRows.length === 0 ? (
              <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
                No matching records found in <span className="font-mono">saas.entities</span>.
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {primaryRows.map((row) => {
                  const isSel = selectedRow?.id === row.id;
                  const d = row.data || {};
                  const summaryRight =
                    row.entity_type === 'deal'
                      ? formatUsd(d.value_usd)
                      : row.entity_type === 'contract'
                        ? `${d.contract_number || ''} · ${formatUsd(d.total_nte_usd)}`
                        : row.entity_type === 'contact'
                          ? d.email || d.phone || ''
                          : row.entity_type === 'partnership'
                            ? d.platform_domain || d.phase || ''
                            : `Tax ID: ${d.tax_id_status || 'MISSING'}`;
                  const orgUbiDisp = formatUbiDisplay(d.ubi);
                  const orgSubtitle = [
                    [d.state_of_formation, d.entity_structure].filter(Boolean).join(' '),
                    `UBI ${orgUbiDisp || 'missing'}`,
                    `EIN ${d.ein || 'missing'}`,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const subtitle =
                    row.entity_type === 'deal'
                      ? `Contract ${d.contract_number || '—'} · Close ${d.close_date || '—'}`
                      : row.entity_type === 'contract'
                        ? `${d.purchaser || ''} · Signed ${d.signed_local_date || '—'}`
                        : row.entity_type === 'contact'
                          ? `${d.title || ''} · ${d.contract_role || ''}`
                          : row.entity_type === 'partnership'
                            ? `${d.program_type || ''} · Target ${d.target_launch_month || '—'}`
                            : orgSubtitle;

                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => setSelectedId(row.id)}
                      className="w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors"
                      style={{
                        background: isSel ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span
                          className="px-1.5 py-0.5 rounded font-mono shrink-0"
                          style={{ background: 'var(--bg-secondary)', color: 'var(--accent)' }}
                        >
                          {row.entity_type}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold truncate flex items-center gap-2">
                            <span className="truncate">{row.name || row.slug}</span>
                            {row.entity_type === 'organization' && d.is_primary_entity === true && (
                              <span
                                className="px-1.5 py-0.5 rounded font-mono shrink-0"
                                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                              >
                                Primary Entity
                              </span>
                            )}
                          </div>
                          <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                            {subtitle}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {summaryRight && (
                          <span className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>
                            {summaryRight}
                          </span>
                        )}
                        <span
                          className="px-1.5 py-0.5 rounded font-mono"
                          style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}
                        >
                          {row.status}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : navLoading ? (
            <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
              Loading section primitives from Spoke saas.entities...
            </div>
          ) : directChildren.length === 0 ? (
            <div className="p-4 text-xs space-y-1.5" style={{ color: 'var(--text-muted)' }}>
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {activeNode ? activeNode.label : 'CloudBaud Section'}
              </div>
              <div>
                No nested sub-items under <span className="font-mono">{activeNode?.nav_key || location.pathname}</span> in{' '}
                <span className="font-mono">saas.entities</span>.
              </div>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}>
              {directChildren.map((child) => {
                const childHref = child.is_external
                  ? buildEmbeddedAppRoute({
                      url: child.href,
                      title: child.label,
                      navKey: child.nav_key || child.slug,
                      workspaceSlug: activeWorkspaceSlug,
                    }) || child.href
                  : child.href;
                return (
                <Link
                  key={child.id}
                  to={childHref}
                  className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs hover:opacity-90"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="px-1.5 py-0.5 rounded font-mono shrink-0"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      L{child.level}
                    </span>
                    <span className="font-medium truncate">{child.label}</span>
                    <span className="font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                      {child.href}
                    </span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                </Link>
                );
              })}
            </div>
          )}

          {/* Cross-links for mapped sections that also have child nav nodes */}
          {entityConfig && directChildren.length > 0 && (
            <div className="p-4 border-t space-y-2" style={{ borderColor: 'var(--border)' }}>
              <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                Sub-views
              </div>
              <div className="flex flex-wrap gap-2">
                {directChildren.map((c) => {
                  const childHref = c.is_external
                    ? buildEmbeddedAppRoute({
                        url: c.href,
                        title: c.label,
                        navKey: c.nav_key || c.slug,
                        workspaceSlug: activeWorkspaceSlug,
                      }) || c.href
                    : c.href;
                  return (
                  <Link
                    key={c.id}
                    to={childHref}
                    className="px-2.5 py-1 rounded border text-xs hover:opacity-85"
                    style={{
                      borderColor: 'var(--border)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {c.label}
                  </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Inline record inspector pane (no modal) */}
        {entityConfig && selectedRow && (
          <div
            className="w-96 shrink-0 border-l flex flex-col overflow-hidden"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div
              className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                  {selectedRow.name || selectedRow.slug}
                </div>
                <div className="text-xs font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                  {selectedRow.entity_type} · {selectedRow.slug}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-1 rounded hover:opacity-80 cursor-pointer shrink-0"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Close inspector"
                title="Close inspector"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3 flex-1 overflow-auto space-y-3">
              {selectedRow.entity_type === 'deal' && (
                <div>
                  <DetailRow label="Status" value={selectedRow.status} />
                  <DetailRow label="Contract #" value={selectedRow.data?.contract_number} />
                  <DetailRow label="Total Value" value={formatUsd(selectedRow.data?.value_usd)} />
                  <DetailRow label="Development Fee" value={formatUsd(selectedRow.data?.dev_fee_usd)} />
                  <DetailRow label="Revenue Share Cap" value={formatUsd(selectedRow.data?.rev_share_cap_usd)} />
                  <DetailRow label="Close Date" value={selectedRow.data?.close_date} />
                  <DetailRow label="Owner" value={selectedRow.data?.owner_email} />
                  <div className="pt-3 flex flex-wrap gap-2">
                    <Link
                      to="/collaboration/operations/legal/contracts"
                      className="px-2.5 py-1 rounded text-xs font-medium"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      Open Contract C6951
                    </Link>
                    <Link
                      to="/collaboration/sales-marketing/crm/accounts"
                      className="px-2.5 py-1 rounded border text-xs"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                      View Partner Account
                    </Link>
                  </div>
                </div>
              )}

              {selectedRow.entity_type === 'contract' && (
                <div className="space-y-3">
                  <div>
                    <DetailRow label="Contract #" value={selectedRow.data?.contract_number} />
                    <DetailRow label="Status" value={selectedRow.status} />
                    <DetailRow
                      label="Purchaser"
                      value={formatPartyWithTaxIds(selectedRow.data?.purchaser, 'org-seattle-colleges')}
                    />
                    <DetailRow
                      label="Contractor"
                      value={formatPartyWithTaxIds(selectedRow.data?.contractor, 'org-cloudbaud-llc')}
                    />
                    <DetailRow label="Total NTE" value={formatUsd(selectedRow.data?.total_nte_usd)} />
                    <DetailRow label="Dev Fee NTE" value={formatUsd(selectedRow.data?.development_fee_nte_usd)} />
                    <DetailRow label="Rev Share NTE" value={formatUsd(selectedRow.data?.revenue_share_nte_usd)} />
                    <DetailRow
                      label="Rev Share Split"
                      value={`${selectedRow.data?.revenue_share_contractor_pct ?? 80}% Contractor / ${selectedRow.data?.revenue_share_purchaser_pct ?? 20}% Purchaser`}
                    />
                    <DetailRow label="Signed Date" value={selectedRow.data?.signed_local_date} />
                    <DetailRow label="Adobe Sign TX" value={selectedRow.data?.adobe_sign_transaction_id} />
                    <DetailRow
                      label="Target Launch"
                      value={selectedRow.data?.period_of_performance?.target_launch}
                    />
                    <DetailRow
                      label="Completion By"
                      value={selectedRow.data?.period_of_performance?.completion_no_later_than}
                    />
                    <DetailRow label="Payment Terms" value={selectedRow.data?.payment_terms} />
                    <DetailRow label="Student Data" value={selectedRow.data?.student_data_compliance} />
                  </div>

                  {relatedBilling.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Billing Schedules ({relatedBilling.length.toLocaleString()})
                      </div>
                      <div className="divide-y border rounded" style={{ borderColor: 'var(--border)' }}>
                        {relatedBilling.map((b) => (
                          <div key={b.id} className="px-2.5 py-1.5 text-xs flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                                {b.name}
                              </div>
                              <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                                {b.data?.window || b.data?.basis}
                              </div>
                            </div>
                            <span className="font-mono shrink-0" style={{ color: 'var(--accent)' }}>
                              {b.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {relatedMilestones.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Milestones ({relatedMilestones.length.toLocaleString()})
                      </div>
                      <div className="divide-y border rounded" style={{ borderColor: 'var(--border)' }}>
                        {relatedMilestones.map((m) => (
                          <div key={m.id} className="px-2.5 py-1.5 text-xs flex items-center justify-between gap-2">
                            <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                              {m.name}
                            </span>
                            <span className="font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                              {m.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-1 flex flex-wrap gap-2">
                    <Link
                      to="/collaboration/sales-marketing/sales/pipeline/close"
                      className="px-2.5 py-1 rounded text-xs font-medium"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      View Deal in Pipeline
                    </Link>
                    <Link
                      to="/collaboration/sales-marketing/crm/contacts"
                      className="px-2.5 py-1 rounded border text-xs"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                      View Contacts
                    </Link>
                    <Link
                      to="/collaboration/operations/legal/governance/entities"
                      className="px-2.5 py-1 rounded border text-xs"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                      CloudBaud, LLC Profile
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
              )}

              {selectedRow.entity_type === 'organization' && (
                <div className="space-y-3">
                  <div>
                    <DetailRow label="Status" value={selectedRow.status} />
                    <DetailRow label="Legal Name" value={selectedRow.data?.legal_name || selectedRow.name} />
                    <DetailRow label="Entity Structure" value={selectedRow.data?.entity_structure} />
                    <DetailRow label="State of Formation" value={selectedRow.data?.state_of_formation} />
                    <DetailRow
                      label="WA State UBI"
                      value={formatUbiDisplay(selectedRow.data?.ubi) || 'Not set'}
                    />
                    <DetailRow label="Federal EIN" value={selectedRow.data?.ein || 'Not set'} />
                    <DetailRow label="Tax ID Status" value={selectedRow.data?.tax_id_status || 'MISSING'} />
                    <DetailRow label="W-9 on File" value={selectedRow.data?.w9_on_file ? 'Yes' : 'No'} />
                    <DetailRow label="Registered Address" value={selectedRow.data?.registered_address} />
                    <DetailRow label="Division" value={selectedRow.data?.division} />
                    <DetailRow label="Campus Address" value={selectedRow.data?.campus_address} />
                    <DetailRow label="Admin Address" value={selectedRow.data?.admin_address} />
                    <DetailRow label="Email" value={selectedRow.data?.email} />
                    <DetailRow label="Phone" value={selectedRow.data?.phone} />
                    <DetailRow label="Website" value={selectedRow.data?.website} />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        editingOrgId === selectedRow.id ? setEditingOrgId(null) : startOrgEdit(selectedRow)
                      }
                      className="px-2.5 py-1 rounded border text-xs font-medium flex items-center gap-1.5 cursor-pointer hover:opacity-85"
                      style={{
                        borderColor: 'var(--border)',
                        background: editingOrgId === selectedRow.id ? 'var(--accent-soft)' : 'var(--bg-secondary)',
                        color: editingOrgId === selectedRow.id ? 'var(--accent)' : 'var(--text-primary)',
                      }}
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{editingOrgId === selectedRow.id ? 'Close Editor' : 'Edit UBI / EIN'}</span>
                    </button>
                    {editSavedMsg && (
                      <span className="text-xs font-mono" style={{ color: 'var(--accent)' }}>
                        {editSavedMsg}
                      </span>
                    )}
                  </div>

                  {editingOrgId === selectedRow.id && (
                    <form
                      onSubmit={handleSaveOrgEdit}
                      className="p-3 rounded border space-y-2.5"
                      style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
                    >
                      <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Edit Tax IDs &amp; Registration
                      </div>
                      {editError && (
                        <div
                          className="px-2.5 py-1.5 rounded border flex items-center justify-between gap-2 text-xs"
                          style={{
                            background: 'var(--bg-surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <span className="select-text cursor-text break-words">{editError}</span>
                          <button
                            type="button"
                            onClick={() => copyTextWithState(editError, setCopiedEditError)}
                            className="px-1.5 py-0.5 rounded border text-xs flex items-center gap-1 shrink-0 cursor-pointer"
                            style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                          >
                            {copiedEditError ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedEditError ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      )}
                      <label className="block space-y-1 text-xs">
                        <span style={{ color: 'var(--text-muted)' }}>Legal Name</span>
                        <input
                          type="text"
                          required
                          value={editForm.legal_name}
                          onChange={(e) => setEditForm((f) => ({ ...f, legal_name: e.target.value }))}
                          className="w-full px-2 py-1 rounded border text-xs"
                          style={{
                            background: 'var(--bg-surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <label className="space-y-1">
                          <span className="block" style={{ color: 'var(--text-muted)' }}>
                            Structure
                          </span>
                          <select
                            value={editForm.entity_structure}
                            onChange={(e) => setEditForm((f) => ({ ...f, entity_structure: e.target.value }))}
                            className="w-full px-2 py-1 rounded border text-xs"
                            style={{
                              background: 'var(--bg-surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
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
                            State
                          </span>
                          <input
                            type="text"
                            maxLength={2}
                            value={editForm.state_of_formation}
                            onChange={(e) => setEditForm((f) => ({ ...f, state_of_formation: e.target.value }))}
                            placeholder="WA"
                            className="w-full px-2 py-1 rounded border text-xs font-mono"
                            style={{
                              background: 'var(--bg-surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <label className="space-y-1">
                          <span className="block" style={{ color: 'var(--text-muted)' }}>
                            WA UBI (9 digits)
                          </span>
                          <input
                            type="text"
                            value={editForm.ubi}
                            onChange={(e) => setEditForm((f) => ({ ...f, ubi: e.target.value }))}
                            placeholder="604-077-179"
                            className="w-full px-2 py-1 rounded border text-xs font-mono"
                            style={{
                              background: 'var(--bg-surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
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
                            style={{
                              background: 'var(--bg-surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </label>
                      </div>
                      <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-primary)' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(editForm.w9_on_file)}
                          onChange={(e) => setEditForm((f) => ({ ...f, w9_on_file: e.target.checked }))}
                        />
                        <span>W-9 on file</span>
                      </label>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOrgId(null);
                            setEditError('');
                          }}
                          className="px-2.5 py-1 rounded border text-xs cursor-pointer"
                          style={{
                            borderColor: 'var(--border)',
                            background: 'var(--bg-surface)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={editSaving}
                          className="px-2.5 py-1 rounded text-xs font-medium cursor-pointer"
                          style={{ background: 'var(--accent)', color: 'var(--bg-primary)' }}
                        >
                          {editSaving ? 'Saving...' : 'Save Changes'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="pt-1 flex flex-wrap gap-2">
                    <Link
                      to="/collaboration/operations/legal/contracts"
                      className="px-2.5 py-1 rounded text-xs font-medium"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      Open Contract C6951
                    </Link>
                    <Link
                      to="/collaboration/sales-marketing/crm/contacts"
                      className="px-2.5 py-1 rounded border text-xs"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                      View Contacts
                    </Link>
                  </div>
                </div>
              )}

              {selectedRow.entity_type === 'partnership' && (
                <div>
                  <DetailRow label="Status" value={selectedRow.status} />
                  <DetailRow label="Program" value={selectedRow.data?.program_name} />
                  <DetailRow label="Phase" value={selectedRow.data?.phase} />
                  <DetailRow label="Platform" value={selectedRow.data?.platform_domain} />
                  <DetailRow label="Boot Camps" value={selectedRow.data?.boot_camps} />
                  <DetailRow label="Industry Contexts" value={selectedRow.data?.industry_contexts} />
                  <DetailRow label="Sprint Cadence" value={selectedRow.data?.sprint_cadence} />
                  <DetailRow label="Target Launch" value={selectedRow.data?.target_launch_month} />
                  <DetailRow label="Completion" value={selectedRow.data?.completion_deadline} />
                  <DetailRow label="Contractor" value={selectedRow.data?.contractor_legal_name} />
                  <DetailRow label="Contractor WA UBI" value={formatUbiDisplay(selectedRow.data?.contractor_wa_ubi)} />
                  <div className="pt-3 flex flex-wrap gap-2">
                    <Link
                      to="/collaboration/operations/legal/contracts"
                      className="px-2.5 py-1 rounded text-xs font-medium"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      Open Contract C6951
                    </Link>
                    <Link
                      to="/collaboration/sales-marketing/crm/contacts"
                      className="px-2.5 py-1 rounded border text-xs"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                      View Contacts
                    </Link>
                  </div>
                </div>
              )}

              {selectedRow.entity_type === 'contact' && (
                <div>
                  <DetailRow label="Full Name" value={selectedRow.data?.full_name} />
                  <DetailRow label="Title" value={selectedRow.data?.title} />
                  <DetailRow label="Contract Role" value={selectedRow.data?.contract_role} />
                  <DetailRow label="Email" value={selectedRow.data?.email} />
                  <DetailRow label="Phone" value={selectedRow.data?.phone} />
                  <DetailRow label="Campus" value={selectedRow.data?.campus} />
                  <DetailRow label="Address" value={selectedRow.data?.address} />
                  <div className="pt-3 flex flex-wrap gap-2">
                    <Link
                      to="/collaboration/sales-marketing/crm/accounts"
                      className="px-2.5 py-1 rounded text-xs font-medium"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      View Company Account
                    </Link>
                    <Link
                      to="/collaboration/operations/legal/contracts"
                      className="px-2.5 py-1 rounded border text-xs"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                      Open Contract C6951
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
