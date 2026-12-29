import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  GraduationCap,
  KeyRound,
  Megaphone,
  Milestone,
  Network,
  Plus,
  Presentation,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { formatTimeWithZone } from 'synolic.core/footer';
import { MobileKpiRing, MobileSnapCarousel, MobileVisualTile } from 'synolic.core/blueprints';
import { useAuth } from '@/shared/contexts/AuthContext';
import {
  detectWorkspaceFromPath,
  notifyBacklogEpicsUpdated,
  readAssignablePeople,
} from '@/shared/lib/synolicPrimitives';
import {
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

const IT_MEETING_DOC_SLUG = 'sc-it-meeting-2026-12-15';
const INDUSTRY_CONTEXTS = ['Finance', 'IT', 'Healthcare', 'Hospitality', 'Legal'];
const MILESTONE_CODES = ['M1', 'M2', 'M3', 'M4', 'M5'];
const MARKETING_TYPES = ['Blog Post', 'Program Blurb', 'Ad Content', 'Info Session Deck', 'Employer Outreach'];
const COMPLIANCE_CATEGORIES = ['ETPL / WIOA', 'Quarterly Class Approval', '10-Day ITA SLA', 'FERPA / Student Consent', 'Contract C6951'];
const LOGISTICS_CATEGORIES = ['Classroom Setup', 'Hours of Operation', 'Student Support', 'Instructor Onboarding', 'Lab Cloud & Accessibility', 'Career & Post-Cert Support'];

function normalizeAssigneeName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[.,]+/g, '')
    .replace(/\s+/g, ' ');
}

function resolveMemberOptionKey(item, members) {
  const rawEmail = String(item?.assignee_email || '').trim().toLowerCase();
  const rawAssignee = String(item?.assignee || '').trim();
  const rawLower = rawAssignee.toLowerCase();
  const normName = normalizeAssigneeName(rawAssignee);
  if (rawEmail) {
    const byEmail = members.find((p) => p.email && p.email === rawEmail);
    if (byEmail) return byEmail.key;
  }
  if (rawAssignee) {
    const byDirect = members.find(
      (p) =>
        (p.email && p.email === rawLower) ||
        normalizeAssigneeName(p.name) === normName
    );
    if (byDirect) return byDirect.key;
    return `custom:${rawAssignee}`;
  }
  return '';
}

function stripMoneyFromSummary(text) {
  return String(text || '')
    .replace(/\s*\([^)]*\$[^)]*\)/g, '')
    .replace(/\$[\d,]+(?:\.\d+)?(?:\/[a-zA-Z]+)?/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function getRequestStatusStyle(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'approved' || s === 'aligned') {
    return { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--status-ok)' };
  }
  if (s === 'blocked') {
    return { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--status-error)' };
  }
  if (s === 'needs follow-up' || s === 'in discussion') {
    return { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--status-warn)' };
  }
  return { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' };
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function downloadText(filename, content) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ScEducationHub({ mode = 'executive' }) {
  const location = useLocation();
  const { viewAs } = useAuth();
  const workspaceSlug = viewAs?.workspace || detectWorkspaceFromPath(location.pathname) || 'sc-cont-education';
  const [copiedTrackId, setCopiedTrackId] = useState(null);

  const [workspace, setWorkspace] = useState(null);
  const [itBrief, setItBrief] = useState(null);
  const [milestones, setMilestones] = useState([]);
  const [sprints, setSprints] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [sprintItems, setSprintItems] = useState([]);
  const [reports, setReports] = useState([]);
  const [complianceItems, setComplianceItems] = useState([]);
  const [logisticsItems, setLogisticsItems] = useState([]);
  const [marketingAssets, setMarketingAssets] = useState([]);
  const [workspaceMembers, setWorkspaceMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [syncedAt, setSyncedAt] = useState(null);

  // Forms
  const [sprintForm, setSprintForm] = useState({
    title: '',
    sprint_name: 'Sprint-0',
    milestone: 'M1',
    industry_context: 'Finance',
    owner_type: 'CloudBaud',
  });

  const [reportForm, setReportForm] = useState({
    month: todayIso().slice(0, 7),
    sprint_results: '',
    instruction: '',
    enrollment: '',
    completion: '',
    student_projects: '',
    employer_outreach: '',
    risks: '',
  });

  const [complianceForm, setComplianceForm] = useState({
    title: '',
    category: COMPLIANCE_CATEGORIES[0],
    due_date: todayIso(),
    notes: '',
  });

  const [logisticsForm, setLogisticsForm] = useState({
    title: '',
    category: LOGISTICS_CATEGORIES[0],
    schedule_or_location: '',
    owner: 'Seattle Colleges / CloudBaud',
  });

  const [marketingForm, setMarketingForm] = useState({
    title: '',
    asset_type: MARKETING_TYPES[0],
    industry_context: 'IT',
    summary: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters = { workspace_slug: workspaceSlug };
      const [wsRows, itBriefRows, msRows, sprintRows, trackRows, spRows, repRows, compRows, logRows, mktRows] = await Promise.all([
        listSpokeEntities('workspace', { slug: workspaceSlug, limit: 1 }),
        listSpokeEntities('workspace_document', { slug: IT_MEETING_DOC_SLUG, limit: 1 }),
        listSpokeEntities('c6951_milestone', { limit: 20, filters }),
        listSpokeEntities('c6951_sprint', { limit: 50, filters }),
        listSpokeEntities('bootcamp_track', { limit: 20, filters }),
        listSpokeEntities('c6951_sprint_item', { limit: 200, filters }),
        listSpokeEntities('c6951_progress_report', { limit: 50, filters }),
        listSpokeEntities('c6951_compliance_item', { limit: 100, filters }),
        listSpokeEntities('c6951_logistics_item', { limit: 100, filters }),
        listSpokeEntities('c6951_marketing_asset', { limit: 100, filters }),
      ]);
      setWorkspace(wsRows?.[0] || null);
      const briefRow = itBriefRows?.[0] || null;
      setItBrief(briefRow ? (briefRow.data || briefRow) : null);
      setMilestones((msRows || []).sort((a, b) => Number(a.order || 99) - Number(b.order || 99)));
      setSprints((sprintRows || []).sort((a, b) => Number(a.sprint_number ?? 99) - Number(b.sprint_number ?? 99)));
      setTracks(trackRows || []);
      setSprintItems(spRows || []);
      setReports(repRows || []);
      setComplianceItems(compRows || []);
      setLogisticsItems(logRows || []);
      setMarketingAssets(mktRows || []);
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setError(err?.message || 'Failed to load SC Education workspace');
    } finally {
      setLoading(false);
    }
  }, [workspaceSlug]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    let alive = true;
    const loadMembers = () => {
      void readAssignablePeople({ workspaceSlug }).then((list) => {
        if (alive) setWorkspaceMembers(Array.isArray(list) ? list : []);
      });
    };
    loadMembers();
    window.addEventListener('synolic:workspace-members-updated', loadMembers);
    return () => {
      alive = false;
      window.removeEventListener('synolic:workspace-members-updated', loadMembers);
    };
  }, [workspaceSlug]);

  const handleAssignScItem = useCallback(
    async (entityType, item, nextValue) => {
      let patch;
      if (!nextValue) {
        patch = { assignee: null, assignee_email: null };
      } else if (nextValue.startsWith('custom:')) {
        patch = { assignee: nextValue.slice(7).trim() || null, assignee_email: null };
      } else {
        const person = workspaceMembers.find((p) => p.key === nextValue);
        if (!person) return;
        patch = { assignee: person.name || person.email, assignee_email: person.email || null };
      }
      await updateSpokeEntity(item.id, entityType, patch);
      await loadAll();
      notifyBacklogEpicsUpdated();
    },
    [workspaceMembers, loadAll]
  );

  const acceptedCount = useMemo(
    () => milestones.filter((m) => m.demo_accepted && m.report_submitted).length,
    [milestones]
  );

  const handleToggleNtp = async () => {
    if (!workspace?.id) return;
    const next = workspace.notice_to_proceed_status === 'issued' ? 'pending' : 'issued';
    try {
      await updateSpokeEntity(workspace.id, 'workspace', { notice_to_proceed_status: next });
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to update Notice to Proceed status');
    }
  };

  const handleCycleTrackSyllabus = async (t) => {
    const order = ['draft', 'review', 'approved'];
    const cur = order.indexOf(String(t.syllabus_status || 'draft'));
    const next = order[(cur + 1) % order.length];
    await updateSpokeEntity(t.id, 'bootcamp_track', { syllabus_status: next });
    await loadAll();
  };

  const handleToggleTrackLab = async (t) => {
    await updateSpokeEntity(t.id, 'bootcamp_track', { lab_env_tested: !t.lab_env_tested });
    await loadAll();
  };

  const handleAddSprintItem = async (e) => {
    e.preventDefault();
    if (!sprintForm.title.trim()) return;
    setSaving(true);
    try {
      await saveSpokeEntity(
        'c6951_sprint_item',
        {
          workspace_slug: workspaceSlug,
          source_workspace_slug: workspaceSlug,
          source_app_slug: 'cloudbaud',
          app_owner: 'cbdc',
          ...sprintForm,
          title: sprintForm.title.trim(),
          status: 'open',
        },
        { name: sprintForm.title.trim() }
      );
      setSprintForm((p) => ({ ...p, title: '' }));
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to add sprint item');
    } finally {
      setSaving(false);
    }
  };

  const handleAddReport = async (e) => {
    e.preventDefault();
    if (!reportForm.month.trim()) return;
    setSaving(true);
    try {
      await saveSpokeEntity(
        'c6951_progress_report',
        { workspace_slug: workspaceSlug, contract_number: 'C6951', ...reportForm, status: 'draft' },
        { name: `C6951 Monthly Progress Report (${reportForm.month})` }
      );
      setReportForm((p) => ({
        ...p,
        sprint_results: '',
        instruction: '',
        enrollment: '',
        completion: '',
        student_projects: '',
        employer_outreach: '',
        risks: '',
      }));
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to save monthly progress report');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCompliance = async (e) => {
    e.preventDefault();
    if (!complianceForm.title.trim()) return;
    setSaving(true);
    try {
      await saveSpokeEntity(
        'c6951_compliance_item',
        {
          workspace_slug: workspaceSlug,
          source_workspace_slug: workspaceSlug,
          source_app_slug: 'cloudbaud',
          app_owner: 'cbdc',
          ...complianceForm,
          title: complianceForm.title.trim(),
          status: 'open',
        },
        { name: complianceForm.title.trim() }
      );
      setComplianceForm((p) => ({ ...p, title: '', notes: '' }));
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to save compliance item');
    } finally {
      setSaving(false);
    }
  };

  const handleAddLogistics = async (e) => {
    e.preventDefault();
    if (!logisticsForm.title.trim()) return;
    setSaving(true);
    try {
      await saveSpokeEntity(
        'c6951_logistics_item',
        {
          workspace_slug: workspaceSlug,
          source_workspace_slug: workspaceSlug,
          source_app_slug: 'cloudbaud',
          app_owner: 'cbdc',
          ...logisticsForm,
          title: logisticsForm.title.trim(),
          status: 'open',
        },
        { name: logisticsForm.title.trim() }
      );
      setLogisticsForm((p) => ({ ...p, title: '', schedule_or_location: '' }));
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to save logistics item');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMarketing = async (e) => {
    e.preventDefault();
    if (!marketingForm.title.trim()) return;
    setSaving(true);
    try {
      await saveSpokeEntity(
        'c6951_marketing_asset',
        { workspace_slug: workspaceSlug, ...marketingForm, title: marketingForm.title.trim(), status: 'draft' },
        { name: marketingForm.title.trim() }
      );
      setMarketingForm((p) => ({ ...p, title: '', summary: '' }));
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to save marketing deliverable');
    } finally {
      setSaving(false);
    }
  };

  const headerMeta = {
    executive: { title: 'SC Education · College Executive Dashboard (C6951)', icon: GraduationCap },
    classroom: { title: 'Curriculum · Classroom Design & Wed–Tue Sprints', icon: BookOpen },
    operations: { title: 'Operations · Contract C6951, Monthly Reports & ETPL', icon: FileCheck2 },
    logistics: { title: 'Operations · Online Classroom Logistics, Hours & Support', icon: Calendar },
    marketing: { title: 'Sales & Marketing · Bootcamp Content & Outreach', icon: Megaphone },
  }[mode] || { title: 'SC Education Workspace', icon: GraduationCap };
  const HeaderIcon = headerMeta.icon;

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-primary)' }}>
      {/* Header */}
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <HeaderIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                {headerMeta.title}
              </h1>
              <span
                className="px-1.5 py-0.5 rounded text-xs font-mono"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                C6951
              </span>
            </div>
            <p className="hidden sm:block text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              Seattle Central College Continuing Education ↔ CloudBaud, LLC (UBI 604077179)
              {syncedAt ? ` · synced ${formatTimeWithZone(syncedAt)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/collaboration/sc-cont-education/rag-lab"
            className="h-7 px-2.5 rounded border text-xs font-medium inline-flex items-center gap-1 hover:opacity-90"
            style={{
              background: 'var(--accent-soft)',
              borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
              color: 'var(--accent)',
            }}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>AI &amp; RAG Demo</span>
          </Link>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="h-7 px-2.5 rounded border text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
        {error && (
          <div
            className="px-3 py-2 rounded border select-text"
            style={{ borderColor: 'var(--status-error)', color: 'var(--status-error)', background: 'var(--bg-surface)' }}
          >
            {error}
          </div>
        )}

        {/* Contract C6951 Status Strip (shown across Executive & Operations; desktop on executive) */}
        {(mode === 'executive' || mode === 'operations') && (
          <div
            className={`${mode === 'executive' ? 'hidden md:flex' : 'flex'} p-3 rounded border flex-wrap items-center justify-between gap-3`}
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Contract</div>
                <div className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                  C6951 · Signed Dec 7, 2026
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Period of Performance</div>
                <div className="font-mono" style={{ color: 'var(--text-primary)' }}>
                  Launch Apr 2027 · End Jun 30, 2027
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Program Scope</div>
                <div className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {(tracks.length || 4).toLocaleString()} Tracks · {INDUSTRY_CONTEXTS.length.toLocaleString()} Industry Contexts
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>FERPA Isolation</div>
                <div className="flex items-center gap-1 font-medium" style={{ color: 'var(--status-ok)' }}>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Scoped to {workspaceSlug}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleToggleNtp()}
              className="px-2.5 py-1 rounded border text-xs font-medium cursor-pointer"
              style={
                workspace?.notice_to_proceed_status === 'issued'
                  ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                  : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--status-warn)' }
              }
            >
              Notice to Proceed: {workspace?.notice_to_proceed_status === 'issued' ? 'Issued' : 'Pending'}
            </button>
          </div>
        )}

        {/* ── MODE 1: EXECUTIVE DASHBOARD (HOME) ───────────────────────────── */}
        {mode === 'executive' && (
          <>
          {/* Visual-First Mobile SC CE Hub (< 768px) */}
          <div className="md:hidden space-y-4">
            {/* 1. Visual Readiness Hero Card */}
            <div
              className="rounded-3xl border p-4 space-y-3"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    C6951
                  </span>
                  <span
                    className="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    Apr 2027
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleNtp()}
                  className="px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer"
                  style={
                    workspace?.notice_to_proceed_status === 'issued'
                      ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                      : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--status-warn)' }
                  }
                >
                  NTP: {workspace?.notice_to_proceed_status === 'issued' ? 'Issued' : 'Pending'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <MobileKpiRing
                  value={milestones.filter((m) => String(m.status || '').toLowerCase() === 'done' || String(m.status || '').toLowerCase() === 'completed').length || (milestones.length > 0 ? 1 : 0)}
                  max={Math.max(1, milestones.length || 5)}
                  centerText={`${milestones.length || 5}`}
                  label="Milestones"
                  tone="accent"
                  size={52}
                />
                <MobileKpiRing
                  value={sprints.filter((s) => String(s.status || '').toLowerCase() === 'active' || String(s.status || '').toLowerCase() === 'completed').length}
                  max={Math.max(1, sprints.length || 8)}
                  centerText={`${sprints.length || 0}`}
                  label="Sprints"
                  tone="ok"
                  size={52}
                />
                <MobileKpiRing
                  value={tracks.length || 4}
                  max={4}
                  centerText={`${tracks.length || 4}`}
                  label="Tracks"
                  tone="warn"
                  size={52}
                />
              </div>
            </div>

            {/* 2. 2×2 Visual Workspace Tiles */}
            <div className="grid grid-cols-2 gap-2.5">
              <Link to={`/collaboration/${workspaceSlug}/home/tasks?assignee=me`} className="block">
                <MobileVisualTile title="My Tasks" icon={CheckCircle2} badge={`${sprintItems.length}`}>
                  <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                </MobileVisualTile>
              </Link>
              <Link to={`/collaboration/${workspaceSlug}/home/backlog`} className="block">
                <MobileVisualTile title="Project Backlog" icon={Milestone} badge={`${sprints.length || 0}`}>
                  <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                </MobileVisualTile>
              </Link>
              <Link to={`/collaboration/${workspaceSlug}/home/it-alignment`} className="block">
                <MobileVisualTile title="IT Alignment" icon={ShieldCheck} badge={itBrief?.status || 'Review'}>
                  <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                </MobileVisualTile>
              </Link>
              <Link to={`/collaboration/${workspaceSlug}/home/classroom-design`} className="block">
                <MobileVisualTile title="Classroom Design" icon={BookOpen} badge={`${tracks.length || 4}`}>
                  <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                </MobileVisualTile>
              </Link>
            </div>

            {/* 3. IT Alignment Visual Status Carousel */}
            <MobileSnapCarousel
              title="IT Alignment"
              ariaLabel="IT alignment tracks"
              action={
                <Link
                  to={`/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment`}
                  className="text-xs font-semibold inline-flex items-center gap-1"
                  style={{ color: 'var(--accent)' }}
                >
                  <span>Open</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              }
            >
              {[
                {
                  key: 'federation',
                  title: 'Entra ID SSO',
                  badge: itBrief?.requests?.federation?.status || 'Proposed',
                  icon: KeyRound,
                  to: `/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment/federation`,
                },
                {
                  key: 'graph',
                  title: 'M365 Graph',
                  badge: itBrief?.requests?.graph?.status || 'Proposed',
                  icon: Network,
                  to: `/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment/graph-api`,
                },
                {
                  key: 'azure',
                  title: 'Azure DevTest',
                  badge: itBrief?.requests?.azure?.status || 'Proposed',
                  icon: Cloud,
                  to: `/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment/azure-devtest`,
                },
              ].map((item) => (
                <Link key={item.key} to={item.to} className="w-[74%] shrink-0 snap-center block">
                  <MobileVisualTile title={item.title} icon={item.icon} badge={item.badge}>
                    <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  </MobileVisualTile>
                </Link>
              ))}
            </MobileSnapCarousel>

            {/* 4. 4 Training Track Infographic Carousel */}
            <MobileSnapCarousel title="Training Tracks" ariaLabel="Training tracks">
              {[
                { id: 'platforms', title: 'Platforms', image: '/infographic-cloud.png', badge: 'AZ-104', to: `/collaboration/${workspaceSlug}/home/classroom-design` },
                { id: 'data', title: 'Data & AI', image: '/infographic-database.png', badge: 'DP-700', to: `/collaboration/${workspaceSlug}/home/classroom-design` },
                { id: 'apps', title: 'Web & Mobile', image: '/infographic-custom-apps.png', badge: 'Full Stack', to: `/collaboration/${workspaceSlug}/home/classroom-design` },
                { id: 'security', title: 'Cybersecurity', image: '/infographic-cybersecurity.svg', badge: 'SC-500', to: `/collaboration/${workspaceSlug}/home/classroom-design` },
              ].map((track) => (
                <Link key={track.id} to={track.to} className="w-[78%] shrink-0 snap-center block">
                  <MobileVisualTile
                    title={track.title}
                    imageSrc={track.image}
                    imageAlt={`${track.title} infographic`}
                    badge={track.badge}
                  >
                    <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  </MobileVisualTile>
                </Link>
              ))}
            </MobileSnapCarousel>
          </div>

          {/* Desktop Executive Dashboard (>= 768px — untouched) */}
          <div className="hidden md:block space-y-4">
            {/* Primary Featured Section: IT Alignment Briefing */}
            <section
              className="border rounded overflow-hidden"
              style={{
                background: 'var(--bg-surface)',
                borderColor: 'var(--border)',
                borderLeft: '3px solid var(--accent)',
              }}
            >
              <div
                className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-3"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      IT Alignment Briefing
                    </h2>
                    <span
                      className="px-2 py-0.5 rounded border text-xs font-medium"
                      style={getRequestStatusStyle(itBrief?.status || 'In Review')}
                    >
                      {itBrief?.status || 'In Review'}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded border font-mono text-xs"
                      style={{
                        background: 'var(--bg-elevated)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {itBrief?.meeting_date || '2026-12-15'}
                    </span>
                  </div>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Seattle Colleges IT Architecture &amp; Security · Owners: {itBrief?.owner || 'Jishnu Nath & Rachael St. Clair'}
                    {itBrief?.target_launch ? ` · Target Launch: ${itBrief.target_launch}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    to={`/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment/deck`}
                    className="h-7 px-3 rounded border text-xs font-medium flex items-center gap-1.5"
                    style={{
                      background: 'var(--bg-elevated)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Presentation className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <span>View Deck (.pptx)</span>
                  </Link>
                  <Link
                    to={`/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment`}
                    className="h-7 px-3 rounded border text-xs font-medium flex items-center gap-1.5"
                    style={{
                      background: 'var(--accent-soft)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                    }}
                  >
                    <span>Open Full Briefing</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  {itBrief?.slides_url && (
                    <a
                      href={itBrief.slides_url}
                      target="_blank"
                      rel="noreferrer"
                      className="h-7 px-2.5 rounded border text-xs font-medium flex items-center gap-1.5"
                      style={{
                        background: 'var(--bg-elevated)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <span>Open Slide Deck</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              <div
                className="px-4 py-2.5 border-b leading-relaxed"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              >
                {itBrief?.executive_notes ||
                  'Zero-Custody Curriculum · 100% Seattle Colleges Data Sovereignty (Contract C6951). Entra ID identities, M365 assets, and Azure Labs remain inside Seattle Colleges\u2019 domain and are consumed securely.'}
              </div>

              <div className="p-3.5 grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  {
                    key: 'federation',
                    to: `/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment/federation`,
                    icon: KeyRound,
                    req: itBrief?.requests?.federation,
                    fallbackTitle: '1. Entra ID Identity Federation',
                    fallbackSummary: 'OIDC / PKCE SSO for CloudBaud, SeaTec & USJobs with zero password storage',
                    fallbackOwner: 'SC Identity & Access Team',
                  },
                  {
                    key: 'graph',
                    to: `/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment/graph-api`,
                    icon: Network,
                    req: itBrief?.requests?.graph,
                    fallbackTitle: '2. Microsoft Graph API Consumption',
                    fallbackSummary: 'Least-privilege delegated scopes via server proxy for identity, calendar & Teams',
                    fallbackOwner: 'SC M365 & Security Admin',
                  },
                  {
                    key: 'azure',
                    to: `/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment/azure-devtest`,
                    icon: Cloud,
                    req: itBrief?.requests?.azure,
                    fallbackTitle: '3. Azure Dev/Test & Student Bootcamp Subscriptions',
                    fallbackSummary: 'Isolated Management Group, Dev/Test build subscription & per-student RBAC guardrails',
                    fallbackOwner: 'SC Cloud Infra & Procurement',
                  },
                ].map(({ key, to, icon: CardIcon, req, fallbackTitle, fallbackSummary, fallbackOwner }) => {
                  const summaryText = stripMoneyFromSummary(req?.ask_summary) || fallbackSummary;
                  return (
                    <Link
                      key={key}
                      to={to}
                      className="p-3 rounded border flex flex-col justify-between gap-2.5"
                      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <CardIcon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                            <span className="font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
                              {req?.title || fallbackTitle}
                            </span>
                          </div>
                          <span
                            className="px-1.5 py-0.5 rounded border text-xs shrink-0"
                            style={getRequestStatusStyle(req?.status || 'Proposed')}
                          >
                            {req?.status || 'Proposed'}
                          </span>
                        </div>
                        <p className="leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                          {summaryText}
                        </p>
                      </div>
                      <div
                        className="pt-2 border-t flex items-center justify-between gap-2"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                      >
                        <span className="truncate">Owner: {req?.it_owner || fallbackOwner}</span>
                        <span className="font-mono shrink-0">Target: {req?.target_date || 'TBD'}</span>
                      </div>
                    </Link>
                  );
                })}
              </div>

              <div
                className="px-4 py-2 border-t flex flex-wrap items-center justify-between gap-2"
                style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
              >
                <span style={{ color: 'var(--text-muted)' }}>
                  Attendees: {itBrief?.attendees || 'Jishnu Nath, Rachael St. Clair, Seattle Colleges IT Architecture & Security'}
                </span>
                <Link
                  to={`/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment`}
                  className="font-medium flex items-center gap-1"
                  style={{ color: 'var(--accent)' }}
                >
                  <span>Review agenda, architecture diagrams &amp; decision log</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </section>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Link
                to={`/collaboration/${workspaceSlug}/finance`}
                className="p-3.5 rounded border space-y-1 block"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Finance Portal</span>
                  <Wallet className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                </div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Billing &amp; Financial Reporting
                </div>
                <div style={{ color: 'var(--text-muted)' }}>Authorized contract ledger &amp; statements</div>
              </Link>

              <Link
                to={`/collaboration/${workspaceSlug}/curriculum/classroom`}
                className="p-3.5 rounded border space-y-1 block"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Curriculum &amp; Sprints</span>
                  <BookOpen className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                </div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {tracks.length.toLocaleString()} Tracks · {sprintItems.length.toLocaleString()} Sprint Items
                </div>
                <div style={{ color: 'var(--text-muted)' }}>Wed–Tue 2-week sprint cadence</div>
              </Link>

              <Link
                to={`/collaboration/${workspaceSlug}/operations/legal`}
                className="p-3.5 rounded border space-y-1 block"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Contracts, Reports &amp; ETPL</span>
                  <FileCheck2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                </div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {reports.length.toLocaleString()} Monthly Reports · {complianceItems.length.toLocaleString()} Compliance
                </div>
                <div style={{ color: 'var(--text-muted)' }}>10-business-day ITA SLA &amp; WIOA</div>
              </Link>

              <Link
                to={`/collaboration/${workspaceSlug}/sales-marketing/marketing`}
                className="p-3.5 rounded border space-y-1 block"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Bootcamp Marketing</span>
                  <Megaphone className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                </div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {marketingAssets.length.toLocaleString()} Content Deliverables
                </div>
                <div style={{ color: 'var(--text-muted)' }}>Blogs, blurbs, ads &amp; info sessions</div>
              </Link>
            </div>

            {/* 5 Ordered Milestones */}
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
                <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                  <Milestone className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  Phase 1 Ordered Milestones ({acceptedCount.toLocaleString()} / {milestones.length.toLocaleString()} Accepted)
                </span>
                <span style={{ color: 'var(--text-muted)' }}>Sprints: Wed → Tue (Tuesday Demo)</span>
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {milestones.map((m) => (
                  <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded font-mono font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                        {m.code}
                      </span>
                      <span className="truncate" style={{ color: 'var(--text-primary)' }}>{m.title || m.name}</span>
                    </div>
                    <span className="font-mono shrink-0" style={{ color: m.demo_accepted && m.report_submitted ? 'var(--status-ok)' : 'var(--text-muted)' }}>
                      {m.demo_accepted && m.report_submitted ? 'Accepted' : m.status || 'Planned'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Sprint Schedule (Sprint-0 through Sprint-7, Wed-Tue with Tuesday Demos) */}
            {sprints.length > 0 && (
              <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                <div className="px-3 py-2 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
                  <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                    <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    Sprint Schedule ({sprints.length.toLocaleString()} sprints · Tuesday Demos)
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>Sprint-0: Dec 6 – Tue Dec 22, 2026</span>
                </div>
                <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {sprints.map((s) => (
                    <div key={s.id} className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="px-1.5 py-0.5 rounded font-mono font-semibold shrink-0"
                          style={
                            s.status === 'active'
                              ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                              : { background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                          }
                        >
                          {s.name}
                        </span>
                        <span className="font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                          {s.start_date} → {s.end_date}
                        </span>
                        <span className="truncate" style={{ color: 'var(--text-primary)' }}>{s.focus}</span>
                      </div>
                      <span className="font-mono shrink-0" style={{ color: s.status === 'active' ? 'var(--accent)' : 'var(--text-muted)' }}>
                        Demo Tue {s.demo_date} · {s.milestone}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          </>
        )}

        {/* ── MODE 2: CLASSROOM DESIGN & WED-TUE SPRINT BACKLOG ────────────── */}
        {mode === 'classroom' && (
          <div className="space-y-4">
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Phase 1 Boot Camp Tracks ({tracks.length.toLocaleString()}) · 5 Industry Contexts
                </span>
                <span style={{ color: 'var(--text-muted)' }}>Finance · IT · Healthcare · Hospitality · Legal</span>
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {tracks
                  .filter((t) => {
                    const p = location.pathname.toLowerCase();
                    if (p.includes('/platforms-engineering') || p.includes('/cloud-infrastructure')) return t.route_slug === 'platforms-engineering';
                    if (p.includes('/ai-data')) return t.route_slug === 'ai-data';
                    if (p.includes('/full-stack')) return t.route_slug === 'full-stack';
                    if (p.includes('/cybersecurity')) return t.route_slug === 'cybersecurity';
                    return true;
                  })
                  .map((t) => (
                  <div key={t.id} className="p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded font-mono font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                            {t.milestone}
                          </span>
                          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{t.name}</span>
                          {t.soc && (
                            <span className="px-1.5 py-0.5 rounded border font-mono" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                              SOC {t.soc}
                            </span>
                          )}
                          {t.cip && (
                            <span className="px-1.5 py-0.5 rounded border font-mono" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                              CIP {t.cip}
                            </span>
                          )}
                        </div>
                        <div style={{ color: 'var(--text-muted)' }}>
                          {t.occupation ? `${t.occupation} · ` : ''}{t.duration || t.classroom_format}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCycleTrackSyllabus(t)}
                          className="px-2 py-1 rounded border text-xs cursor-pointer"
                          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        >
                          Syllabus: {t.syllabus_status || 'draft'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleTrackLab(t)}
                          className="px-2 py-1 rounded border text-xs cursor-pointer"
                          style={
                            t.lab_env_tested
                              ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                              : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
                          }
                        >
                          Purchaser Cloud Labs: {t.lab_env_tested ? 'Tested' : 'Pending'}
                        </button>
                      </div>
                    </div>

                    {t.total_all_in && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="p-2.5 rounded border space-y-0.5" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                          <div style={{ color: 'var(--text-muted)' }}>Bundled Credentials</div>
                          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>{t.microsoft_credential}</div>
                          {t.comptia_credential && <div style={{ color: 'var(--text-muted)' }}>{t.comptia_credential}</div>}
                        </div>
                        <div className="p-2.5 rounded border space-y-0.5" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                          <div style={{ color: 'var(--text-muted)' }}>ETPL Cost Breakdown (All-in ${Number(t.total_all_in).toLocaleString()})</div>
                          <div className="font-mono" style={{ color: 'var(--text-primary)' }}>
                            Tuition ${Number(t.tuition || 0).toLocaleString()} · MS ${t.microsoft_voucher_cost || 0}
                            {t.comptia_voucher_cost ? ` · CompTIA $${t.comptia_voucher_cost}` : ''} · Labs ${t.lab_materials || 0}
                          </div>
                          <div style={{ color: 'var(--text-muted)' }}>{t.cohort_dates}</div>
                        </div>
                        <div className="p-2.5 rounded border space-y-1" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                          <div style={{ color: 'var(--text-muted)' }}>Private Google Drive ETPL Doc</div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="url"
                              defaultValue={t.drive_doc_url || ''}
                              placeholder="Paste shared Google Drive URL..."
                              onBlur={async (e) => {
                                const next = e.target.value.trim();
                                if (next === String(t.drive_doc_url || '')) return;
                                await updateSpokeEntity(t.id, 'bootcamp_track', { drive_doc_url: next || null });
                                await loadAll();
                              }}
                              className="flex-1 h-6 px-2 rounded border text-xs min-w-0"
                              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                            />
                            {t.drive_doc_url && (
                              <a
                                href={t.drive_doc_url}
                                target="_blank"
                                rel="noreferrer"
                                className="h-6 px-2 rounded border flex items-center gap-1 shrink-0"
                                style={{ borderColor: 'var(--accent)', color: 'var(--accent)', background: 'var(--accent-soft)' }}
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Open</span>
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {t.career_bridge_description && (
                      <div className="p-2.5 rounded border space-y-1.5" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            Career Bridge Program Description (ETPL Filing Draft)
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(t.career_bridge_description);
                                setCopiedTrackId(t.id);
                                setTimeout(() => setCopiedTrackId((c) => (c === t.id ? null : c)), 1800);
                              } catch {}
                            }}
                            className="h-6 px-2 rounded border text-xs flex items-center gap-1 cursor-pointer"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                          >
                            {copiedTrackId === t.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedTrackId === t.id ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                        <p className="leading-relaxed select-text" style={{ color: 'var(--text-secondary)' }}>
                          {t.career_bridge_description}
                        </p>
                        {t.portal_note && (
                          <p className="font-medium" style={{ color: 'var(--status-warn)' }}>
                            Filing note: {t.portal_note}
                          </p>
                        )}
                      </div>
                    )}

                    {Array.isArray(t.modules) && t.modules.length > 0 && (
                      <div className="space-y-1">
                        <div className="font-semibold" style={{ color: 'var(--text-muted)' }}>Core Curriculum Modules</div>
                        <ul className="list-disc pl-5 space-y-0.5" style={{ color: 'var(--text-primary)' }}>
                          {t.modules.map((mod, idx) => (
                            <li key={idx}>{mod}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Wed-Tue Sprint & Intern Goals */}
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b font-semibold flex items-center gap-1.5" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Wed–Tue Sprint &amp; Intern Goals</span>
              </div>
              <form onSubmit={handleAddSprintItem} className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end border-b" style={{ borderColor: 'var(--border)' }}>
                <label className="space-y-1 lg:col-span-2">
                  <span style={{ color: 'var(--text-muted)' }}>Deliverable / Lab / Intern Goal</span>
                  <input
                    type="text"
                    required
                    value={sprintForm.title}
                    onChange={(e) => setSprintForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Build Healthcare lab sandbox, Prep Tuesday demo"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Sprint (Tue Demo)</span>
                  <select
                    value={sprintForm.sprint_name}
                    onChange={(e) => setSprintForm((p) => ({ ...p, sprint_name: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    {(sprints.length ? sprints : [{ name: 'Sprint-0', demo_date: '2026-12-22' }]).map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name} (Demo {s.demo_date})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Milestone</span>
                  <select
                    value={sprintForm.milestone}
                    onChange={(e) => setSprintForm((p) => ({ ...p, milestone: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    {MILESTONE_CODES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Industry Context</span>
                  <select
                    value={sprintForm.industry_context}
                    onChange={(e) => setSprintForm((p) => ({ ...p, industry_context: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    {INDUSTRY_CONTEXTS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Owner</span>
                  <select
                    value={sprintForm.owner_type}
                    onChange={(e) => setSprintForm((p) => ({ ...p, owner_type: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    <option value="CloudBaud">CloudBaud</option>
                    <option value="Seattle Colleges Intern">Seattle Colleges Intern</option>
                    <option value="Seattle Colleges Instructor">Seattle Colleges Instructor</option>
                  </select>
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-8 px-3 rounded border text-xs font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Goal</span>
                </button>
              </form>
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {sprintItems.length === 0 ? (
                  <div className="px-3 py-4" style={{ color: 'var(--text-muted)' }}>No sprint goals logged yet.</div>
                ) : (
                  sprintItems.map((it) => (
                    <div key={it.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded font-mono" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                          {it.milestone}
                        </span>
                        <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>{it.title || it.name}</span>
                        <span style={{ color: 'var(--text-muted)' }}>· {it.industry_context} · {it.owner_type}</span>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await updateSpokeEntity(it.id, 'c6951_sprint_item', { status: it.status === 'done' ? 'open' : 'done' });
                          await loadAll();
                        }}
                        className="px-2 py-0.5 rounded border text-xs cursor-pointer"
                        style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)', color: it.status === 'done' ? 'var(--status-ok)' : 'var(--text-muted)' }}
                      >
                        {it.status === 'done' ? 'Completed' : 'Open'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── MODE 3: OPERATIONS (CONTRACT C6951, MONTHLY REPORTS, ETPL) ──── */}
        {mode === 'operations' && (
          <div className="space-y-4">
            {/* 7-Section Monthly Progress Report Builder */}
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b font-semibold flex items-center gap-1.5" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                <FileText className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>C6951 Monthly Progress Report (7 Required Contract Sections)</span>
              </div>
              <form onSubmit={handleAddReport} className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5 border-b" style={{ borderColor: 'var(--border)' }}>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Reporting Month</span>
                  <input
                    type="month"
                    required
                    value={reportForm.month}
                    onChange={(e) => setReportForm((p) => ({ ...p, month: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>1. Sprint Results (Wed–Tue demos)</span>
                  <input
                    type="text"
                    value={reportForm.sprint_results}
                    onChange={(e) => setReportForm((p) => ({ ...p, sprint_results: e.target.value }))}
                    placeholder="Completed milestones & Tuesday demos"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>2. Instruction &amp; Instructor Training</span>
                  <input
                    type="text"
                    value={reportForm.instruction}
                    onChange={(e) => setReportForm((p) => ({ ...p, instruction: e.target.value }))}
                    placeholder="Lab training, sessions & co-teaching"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>3. Enrollment &amp; 4. Completion</span>
                  <input
                    type="text"
                    value={reportForm.enrollment}
                    onChange={(e) => setReportForm((p) => ({ ...p, enrollment: e.target.value }))}
                    placeholder="Cohort enrollment & completion metrics"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>5. Student Projects &amp; 6. Employer Outreach</span>
                  <input
                    type="text"
                    value={reportForm.student_projects}
                    onChange={(e) => setReportForm((p) => ({ ...p, student_projects: e.target.value }))}
                    placeholder="Portfolios (with consent) & hiring manager outreach"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>7. Risks &amp; Mitigations</span>
                  <input
                    type="text"
                    value={reportForm.risks}
                    onChange={(e) => setReportForm((p) => ({ ...p, risks: e.target.value }))}
                    placeholder="Schedule, cloud access, or enrollment risks"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <div className="md:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-8 px-3 rounded border text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save Monthly Progress Report</span>
                  </button>
                </div>
              </form>
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {reports.length === 0 ? (
                  <div className="px-3 py-4" style={{ color: 'var(--text-muted)' }}>No monthly progress reports saved yet.</div>
                ) : (
                  reports.map((rep) => (
                    <div key={rep.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>{rep.month}</span>
                        <span className="ml-2" style={{ color: 'var(--text-muted)' }}>{rep.sprint_results || 'Monthly report draft'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadText(
                            `C6951-Monthly-Progress-Report-${rep.month}.md`,
                            `# Contract C6951 Monthly Progress Report (${rep.month})\n\n- **Contractor:** CloudBaud, LLC (UBI 604077179)\n- **Purchaser:** Seattle Colleges (PM: Rachael St. Clair)\n\n## 1. Sprint Results\n${rep.sprint_results || '—'}\n\n## 2. Instruction\n${rep.instruction || '—'}\n\n## 3. Enrollment & Completion\n${rep.enrollment || '—'}\n\n## 4. Student Projects & Employer Outreach\n${rep.student_projects || '—'}\n\n## 5. Risks\n${rep.risks || '—'}\n`
                          )
                        }
                        className="px-2 py-0.5 rounded border text-xs flex items-center gap-1 cursor-pointer"
                        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      >
                        <Download className="w-3 h-3" />
                        <span>Export Report</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* ETPL / WIOA & 10-Day ITA SLA Compliance Tracker */}
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                ETPL / WIOA, Quarterly Class Approvals &amp; FERPA Compliance ({complianceItems.length.toLocaleString()})
              </div>
              <form onSubmit={handleAddCompliance} className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end border-b" style={{ borderColor: 'var(--border)' }}>
                <label className="space-y-1 lg:col-span-2">
                  <span style={{ color: 'var(--text-muted)' }}>Compliance / ETPL Item</span>
                  <input
                    type="text"
                    required
                    value={complianceForm.title}
                    onChange={(e) => setComplianceForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Submit ETPL program application, Q2 ITA 10-day response"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Category</span>
                  <select
                    value={complianceForm.category}
                    onChange={(e) => setComplianceForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    {COMPLIANCE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Target Date</span>
                  <input
                    type="date"
                    value={complianceForm.due_date}
                    onChange={(e) => setComplianceForm((p) => ({ ...p, due_date: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-8 px-3 rounded border text-xs font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item</span>
                </button>
              </form>
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {complianceItems.length === 0 ? (
                  <div className="px-3 py-4" style={{ color: 'var(--text-muted)' }}>No ETPL or compliance items logged yet.</div>
                ) : (
                  complianceItems.map((ci) => {
                    const ciKey = resolveMemberOptionKey(ci, workspaceMembers);
                    const ciCustom = ciKey.startsWith('custom:');
                    return (
                    <div key={ci.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded border shrink-0" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                          {ci.category}
                        </span>
                        <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>{ci.title || ci.name}</span>
                        <span className="font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>due {ci.due_date}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Assign ${ci.title || ci.name}`}
                          value={ciKey}
                          onChange={(e) => void handleAssignScItem('c6951_compliance_item', ci, e.target.value)}
                          className="h-6 px-1.5 rounded border text-xs max-w-[165px] cursor-pointer"
                          style={{
                            borderColor: 'var(--border)',
                            background: 'var(--bg-elevated)',
                            color: ciKey ? 'var(--text-primary)' : 'var(--text-muted)',
                          }}
                        >
                          <option value="">Unassigned</option>
                          {workspaceMembers.map((p) => (
                            <option key={p.key} value={p.key}>
                              {p.shortLabel || p.name || p.email}
                            </option>
                          ))}
                          {ciCustom && <option value={ciKey}>{ciKey.slice(7)}</option>}
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateSpokeEntity(ci.id, 'c6951_compliance_item', { status: ci.status === 'done' ? 'open' : 'done' });
                            await loadAll();
                          }}
                          className="px-2 py-0.5 rounded border text-xs flex items-center gap-1 cursor-pointer"
                          style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)', color: ci.status === 'done' ? 'var(--status-ok)' : 'var(--text-muted)' }}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{ci.status === 'done' ? 'Complete' : 'Open'}</span>
                        </button>
                      </div>
                    </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── MODE 4: ONLINE EDUCATION LOGISTICS ──────────────────────────── */}
        {mode === 'logistics' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3 rounded border space-y-1" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                <div style={{ color: 'var(--text-muted)' }}>Classroom Delivery</div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>Online &amp; Hybrid (Seattle Central)</div>
                <div style={{ color: 'var(--text-muted)' }}>1701 Broadway, Seattle, WA 98122 · Purchaser cloud labs</div>
              </div>
              <div className="p-3 rounded border space-y-1" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                <div style={{ color: 'var(--text-muted)' }}>Hours &amp; Cadence</div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>Quarterly Class Schedules</div>
                <div style={{ color: 'var(--text-muted)' }}>Live instruction, lab office hours &amp; info sessions</div>
              </div>
              <div className="p-3 rounded border space-y-1" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                <div style={{ color: 'var(--text-muted)' }}>Student &amp; Career Support</div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>Active + Post-Certification</div>
                <div style={{ color: 'var(--text-muted)' }}>Through Jun 30, 2027 · Portfolio showcases (with consent)</div>
              </div>
            </div>

            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                Classroom Setup, Hours of Operation &amp; Support Checklist ({logisticsItems.length.toLocaleString()})
              </div>
              <form onSubmit={handleAddLogistics} className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end border-b" style={{ borderColor: 'var(--border)' }}>
                <label className="space-y-1 lg:col-span-2">
                  <span style={{ color: 'var(--text-muted)' }}>Logistics Item</span>
                  <input
                    type="text"
                    required
                    value={logisticsForm.title}
                    onChange={(e) => setLogisticsForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Zoom room link, Tue/Thu 6–9 PM PT office hours, IT security sign-off"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Area</span>
                  <select
                    value={logisticsForm.category}
                    onChange={(e) => setLogisticsForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    {LOGISTICS_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--text-muted)' }}>Hours / Room / Channel</span>
                  <input
                    type="text"
                    value={logisticsForm.schedule_or_location}
                    onChange={(e) => setLogisticsForm((p) => ({ ...p, schedule_or_location: e.target.value }))}
                    placeholder="e.g. Mon–Thu 6–8 PM PT / Online"
                    className="w-full h-8 px-2 rounded border text-xs"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-8 px-3 rounded border text-xs font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item</span>
                </button>
              </form>
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {logisticsItems.length === 0 ? (
                  <div className="px-3 py-4" style={{ color: 'var(--text-muted)' }}>
                    No classroom setup, hours, or support items logged yet.
                  </div>
                ) : (
                  logisticsItems.map((li) => {
                    const liKey = resolveMemberOptionKey(li, workspaceMembers);
                    const liCustom = liKey.startsWith('custom:');
                    return (
                    <div key={li.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded border shrink-0" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                          {li.category}
                        </span>
                        <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>{li.title || li.name}</span>
                        {li.schedule_or_location && (
                          <span className="font-mono" style={{ color: 'var(--text-muted)' }}>· {li.schedule_or_location}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Assign ${li.title || li.name}`}
                          value={liKey}
                          onChange={(e) => void handleAssignScItem('c6951_logistics_item', li, e.target.value)}
                          className="h-6 px-1.5 rounded border text-xs max-w-[165px] cursor-pointer"
                          style={{
                            borderColor: 'var(--border)',
                            background: 'var(--bg-elevated)',
                            color: liKey ? 'var(--text-primary)' : 'var(--text-muted)',
                          }}
                        >
                          <option value="">Unassigned</option>
                          {workspaceMembers.map((p) => (
                            <option key={p.key} value={p.key}>
                              {p.shortLabel || p.name || p.email}
                            </option>
                          ))}
                          {liCustom && <option value={liKey}>{liKey.slice(7)}</option>}
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateSpokeEntity(li.id, 'c6951_logistics_item', { status: li.status === 'ready' ? 'open' : 'ready' });
                            await loadAll();
                          }}
                          className="px-2 py-0.5 rounded border text-xs flex items-center gap-1 cursor-pointer"
                          style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)', color: li.status === 'ready' ? 'var(--status-ok)' : 'var(--text-muted)' }}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{li.status === 'ready' ? 'Ready' : 'Open'}</span>
                        </button>
                      </div>
                    </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── MODE 5: MARKETING CONTENT DELIVERABLES ──────────────────────── */}
        {mode === 'marketing' && (
          <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
              C6951 Supporting Marketing Deliverables — Blogs, Blurbs &amp; Ads ({marketingAssets.length.toLocaleString()})
            </div>
            <form onSubmit={handleAddMarketing} className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end border-b" style={{ borderColor: 'var(--border)' }}>
              <label className="space-y-1 lg:col-span-2">
                <span style={{ color: 'var(--text-muted)' }}>Deliverable Title</span>
                <input
                  type="text"
                  required
                  value={marketingForm.title}
                  onChange={(e) => setMarketingForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Spring 2027 Cloud Academy Launch Blog, LinkedIn Ad Blurb"
                  className="w-full h-8 px-2 rounded border text-xs"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: 'var(--text-muted)' }}>Asset Type</span>
                <select
                  value={marketingForm.asset_type}
                  onChange={(e) => setMarketingForm((p) => ({ ...p, asset_type: e.target.value }))}
                  className="w-full h-8 px-2 rounded border text-xs"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  {MARKETING_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span style={{ color: 'var(--text-muted)' }}>Context</span>
                <select
                  value={marketingForm.industry_context}
                  onChange={(e) => setMarketingForm((p) => ({ ...p, industry_context: e.target.value }))}
                  className="w-full h-8 px-2 rounded border text-xs"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  {INDUSTRY_CONTEXTS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <button
                type="submit"
                disabled={saving}
                className="h-8 px-3 rounded border text-xs font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Deliverable</span>
              </button>
            </form>
            <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {marketingAssets.length === 0 ? (
                <div className="px-3 py-4" style={{ color: 'var(--text-muted)' }}>No marketing deliverables logged yet.</div>
              ) : (
                marketingAssets.map((a) => (
                  <div key={a.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded border" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                        {a.asset_type}
                      </span>
                      <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>{a.title || a.name}</span>
                      <span style={{ color: 'var(--text-muted)' }}>· {a.industry_context}</span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const order = ['draft', 'review', 'approved'];
                        const next = order[(order.indexOf(a.status || 'draft') + 1) % order.length];
                        await updateSpokeEntity(a.id, 'c6951_marketing_asset', { status: next });
                        await loadAll();
                      }}
                      className="px-2 py-0.5 rounded border text-xs cursor-pointer"
                      style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)', color: a.status === 'approved' ? 'var(--status-ok)' : 'var(--text-muted)' }}
                    >
                      {a.status || 'draft'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
