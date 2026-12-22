import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Boxes,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  DollarSign,
  ExternalLink,
  FileText,
  FlaskConical,
  Plus,
  RefreshCw,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { formatTimeWithZone } from 'synolic.core/footer';
import { useAuth } from '@/shared/contexts/AuthContext';
import {
  detectWorkspaceFromPath,
  notifyBacklogEpicsUpdated,
} from '@/shared/lib/synolicPrimitives';
import {
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

const TRACK_LABELS = {
  'platforms-engineering': 'Platforms Engineering',
  'ai-data': 'AI + Data',
  'full-stack': 'Full-Stack Development',
  cybersecurity: 'Cybersecurity',
};

const LAB_STATUS_ORDER = ['draft', 'in_build', 'smoke_tested'];
const LAB_STATUS_LABELS = {
  draft: 'Draft',
  in_build: 'In Build',
  smoke_tested: 'Smoke Tested',
};

const SYLLABUS_STATUS_ORDER = ['draft', 'review', 'approved'];
const INDUSTRY_CONTEXTS = ['Finance', 'IT', 'Healthcare', 'Hospitality', 'Legal'];

function parseTrackPathFallback(pathname) {
  const clean = String(pathname || '').split('?')[0].replace(/\/+$/, '');
  const m = clean.match(
    /\/(?:engineering|curriculum)\/(platforms-engineering|cloud-infrastructure|ai-data|full-stack|cybersecurity)(?:\/([^/]+))?(?:\/([^/]+))?/i
  );
  if (!m) return { trackRouteSlug: '', sectionKey: 'overview', itemSlug: '' };
  const rawTrack = m[1].toLowerCase();
  return {
    trackRouteSlug: rawTrack === 'cloud-infrastructure' ? 'platforms-engineering' : rawTrack,
    sectionKey: (m[2] || 'overview').toLowerCase(),
    itemSlug: (m[3] || '').toLowerCase(),
  };
}

function labStatusStyle(status) {
  if (status === 'smoke_tested') {
    return { background: 'var(--bg-elevated)', borderColor: 'var(--status-ok)', color: 'var(--status-ok)' };
  }
  if (status === 'in_build') {
    return { background: 'var(--bg-elevated)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' };
  }
  return { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-muted)' };
}

function syllabusStatusStyle(status) {
  if (status === 'approved') {
    return { background: 'var(--bg-elevated)', borderColor: 'var(--status-ok)', color: 'var(--status-ok)' };
  }
  if (status === 'review') {
    return { background: 'var(--bg-elevated)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' };
  }
  return { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' };
}

function fmtCurrency(amount) {
  const num = Number(amount);
  return Number.isFinite(num) ? `$${num.toLocaleString()}` : '$0';
}

function sumField(arr, key) {
  return (Array.isArray(arr) ? arr : []).reduce((acc, item) => acc + (Number(item?.[key]) || 0), 0);
}

export default function BootcampTrackWorkbench({
  trackRouteSlug: propTrackSlug,
  sectionKey: propSectionKey,
  itemSlug: propItemSlug,
  activeNode,
}) {
  const location = useLocation();
  const { viewAs } = useAuth();
  const workspaceSlug = viewAs?.workspace || detectWorkspaceFromPath(location.pathname) || 'sc-cont-education';

  const fallbackParsed = useMemo(() => parseTrackPathFallback(location.pathname), [location.pathname]);
  const trackRouteSlug =
    (propTrackSlug === 'cloud-infrastructure' ? 'platforms-engineering' : propTrackSlug) ||
    fallbackParsed.trackRouteSlug ||
    'platforms-engineering';
  const sectionKey = String(propSectionKey || fallbackParsed.sectionKey || 'overview').toLowerCase();
  const itemSlug = String(propItemSlug || fallbackParsed.itemSlug || '').toLowerCase();
  const trackBase = `/collaboration/${workspaceSlug}/curriculum/${trackRouteSlug}`;

  const [track, setTrack] = useState(null);
  const [milestones, setMilestones] = useState([]);
  const [sprints, setSprints] = useState([]);
  const [sprintItems, setSprintItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [driveDraft, setDriveDraft] = useState('');
  const [driveSavedMsg, setDriveSavedMsg] = useState('');

  const [sprintForm, setSprintForm] = useState({
    title: '',
    sprint_name: 'Sprint-0',
    industry_context: 'Finance',
    owner_type: 'CloudBaud',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const filters = { workspace_slug: workspaceSlug };
      const [trackRowsPrimary, msRows, spRows, itemRows] = await Promise.all([
        listSpokeEntities('bootcamp_track', { limit: 20, filters }),
        listSpokeEntities('c6951_milestone', { limit: 20, filters }),
        listSpokeEntities('c6951_sprint', { limit: 50, filters }),
        listSpokeEntities('c6951_sprint_item', { limit: 200, filters }),
      ]);

      let trackList = Array.isArray(trackRowsPrimary) ? trackRowsPrimary : [];
      if (trackList.length === 0 && workspaceSlug !== 'sc-cont-education') {
        const fallbackTracks = await listSpokeEntities('bootcamp_track', {
          limit: 20,
          filters: { workspace_slug: 'sc-cont-education' },
        });
        trackList = Array.isArray(fallbackTracks) ? fallbackTracks : [];
      }

      const matchedTrack =
        trackList.find((t) => String(t.route_slug || '').toLowerCase() === trackRouteSlug) ||
        null;

      setTrack(matchedTrack);
      setDriveDraft(matchedTrack?.drive_doc_url || '');
      setMilestones((msRows || []).sort((a, b) => Number(a.order || 99) - Number(b.order || 99)));
      setSprints((spRows || []).sort((a, b) => Number(a.sprint_number ?? 99) - Number(b.sprint_number ?? 99)));
      setSprintItems(itemRows || []);
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setError(err?.message || 'Failed to load bootcamp track curriculum');
    } finally {
      setLoading(false);
    }
  }, [workspaceSlug, trackRouteSlug]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    setDriveSavedMsg('');
  }, [track?.id, sectionKey, itemSlug]);

  const detail = track?.curriculum_detail || {};
  const modulePlans = useMemo(
    () => (Array.isArray(detail.module_plans) ? detail.module_plans : []),
    [detail.module_plans]
  );
  const industryLabs = useMemo(
    () => (Array.isArray(detail.industry_labs) ? detail.industry_labs : []),
    [detail.industry_labs]
  );
  const certifications = useMemo(
    () => (Array.isArray(detail.certifications) ? detail.certifications : []),
    [detail.certifications]
  );
  const capstone = detail.capstone || null;

  const trackMilestoneCode = track?.milestone || '';
  const trackMilestone = useMemo(
    () => milestones.find((m) => String(m.code || '').toUpperCase() === String(trackMilestoneCode).toUpperCase()) || null,
    [milestones, trackMilestoneCode]
  );

  const scopedSprintItems = useMemo(() => {
    const msCode = String(trackMilestoneCode || '').toUpperCase();
    return sprintItems.filter((it) => {
      if (!msCode) return true;
      return String(it.milestone || '').toUpperCase() === msCode || String(it.track || '').toLowerCase() === trackRouteSlug;
    });
  }, [sprintItems, trackMilestoneCode, trackRouteSlug]);

  const scopedSprints = useMemo(() => {
    const msCode = String(trackMilestoneCode || '').toUpperCase();
    if (!msCode) return sprints;
    return sprints.filter((s) => String(s.milestone || '').toUpperCase() === msCode);
  }, [sprints, trackMilestoneCode]);

  const totalLabCost = useMemo(() => sumField(industryLabs, 'estimated_cost_usd'), [industryLabs]);
  const totalClockHours = useMemo(() => sumField(modulePlans, 'clock_hours') || 480, [modulePlans]);
  const totalLiveHours = useMemo(() => sumField(modulePlans, 'live_hours') || 72, [modulePlans]);
  const totalLabHours = useMemo(() => sumField(modulePlans, 'lab_hours') || 120, [modulePlans]);
  const totalAsyncHours = useMemo(() => sumField(modulePlans, 'async_hours') || 288, [modulePlans]);

  const copyText = async (id, text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? '' : cur)), 1800);
    } catch {
      // Ignore clipboard permission errors silently
    }
  };

  const handleCycleSyllabus = async () => {
    if (!track?.id) return;
    const cur = SYLLABUS_STATUS_ORDER.indexOf(String(track.syllabus_status || 'draft'));
    const next = SYLLABUS_STATUS_ORDER[(cur + 1) % SYLLABUS_STATUS_ORDER.length];
    setSaving(true);
    try {
      await updateSpokeEntity(track.id, 'bootcamp_track', { syllabus_status: next });
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to update syllabus status');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLabEnv = async () => {
    if (!track?.id) return;
    setSaving(true);
    try {
      await updateSpokeEntity(track.id, 'bootcamp_track', { lab_env_tested: !track.lab_env_tested });
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to update cloud lab test status');
    } finally {
      setSaving(false);
    }
  };

  const handleCycleIndustryLabStatus = async (labSlug) => {
    if (!track?.id || !Array.isArray(detail.industry_labs)) return;
    const nextLabs = detail.industry_labs.map((lab) => {
      if (String(lab.slug).toLowerCase() !== String(labSlug).toLowerCase()) return lab;
      const cur = LAB_STATUS_ORDER.indexOf(String(lab.status || 'draft'));
      const next = LAB_STATUS_ORDER[(cur + 1) % LAB_STATUS_ORDER.length];
      return { ...lab, status: next };
    });
    setSaving(true);
    try {
      await updateSpokeEntity(track.id, 'bootcamp_track', {
        curriculum_detail: {
          ...detail,
          industry_labs: nextLabs,
        },
      });
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to update lab blueprint status');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDriveUrl = async () => {
    if (!track?.id) return;
    const next = driveDraft.trim();
    if (next === String(track.drive_doc_url || '')) return;
    setSaving(true);
    setDriveSavedMsg('');
    try {
      await updateSpokeEntity(track.id, 'bootcamp_track', { drive_doc_url: next || null });
      setDriveSavedMsg('Saved');
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to save ETPL Drive document URL');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSprintDeliverable = async (e) => {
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
          track: trackRouteSlug,
          milestone: trackMilestoneCode || 'M2',
          sprint_name: sprintForm.sprint_name,
          industry_context: sprintForm.industry_context,
          owner_type: sprintForm.owner_type,
          title: sprintForm.title.trim(),
          status: 'open',
        },
        { name: sprintForm.title.trim() }
      );
      setSprintForm((prev) => ({ ...prev, title: '' }));
      notifyBacklogEpicsUpdated();
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to add sprint deliverable');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSprintItem = async (item) => {
    setSaving(true);
    try {
      await updateSpokeEntity(item.id, 'c6951_sprint_item', {
        status: item.status === 'done' ? 'open' : 'done',
      });
      notifyBacklogEpicsUpdated();
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to update sprint deliverable');
    } finally {
      setSaving(false);
    }
  };

  const selectedModule = useMemo(() => {
    if (sectionKey !== 'modules' || !itemSlug) return null;
    return modulePlans.find((m) => String(m.slug).toLowerCase() === itemSlug) || null;
  }, [sectionKey, itemSlug, modulePlans]);

  const selectedLab = useMemo(() => {
    if (sectionKey !== 'labs' || !itemSlug) return null;
    return industryLabs.find((l) => String(l.slug).toLowerCase() === itemSlug) || null;
  }, [sectionKey, itemSlug, industryLabs]);

  const selectedCert = useMemo(() => {
    if (sectionKey !== 'certifications' || !itemSlug || itemSlug === 'vouchers') return null;
    return certifications.find((c) => String(c.slug).toLowerCase() === itemSlug) || null;
  }, [sectionKey, itemSlug, certifications]);

  const displayTrackName = track?.name || TRACK_LABELS[trackRouteSlug] || 'Bootcamp Track';
  const sectionLabelMap = {
    overview: 'Track Overview',
    modules: 'Syllabus & Modules',
    labs: 'BYOC Industry Labs',
    certifications: 'Certifications & Vouchers',
    capstone: 'Capstone & Portfolio',
    sprints: 'Sprint Build Plan',
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-primary)' }}>
      {/* Track Header */}
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <BookOpen className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                {displayTrackName}
              </h1>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                / {activeNode?.label || sectionLabelMap[sectionKey] || 'Track Overview'}
              </span>
              {track?.milestone && (
                <span
                  className="px-1.5 py-0.5 rounded font-mono text-xs font-semibold"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {track.milestone}
                </span>
              )}
              {track?.soc && (
                <span
                  className="px-1.5 py-0.5 rounded border font-mono text-xs"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  SOC {track.soc}
                </span>
              )}
              {track?.cip && (
                <span
                  className="px-1.5 py-0.5 rounded border font-mono text-xs"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  CIP {track.cip}
                </span>
              )}
            </div>
            <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              {track?.cohort_dates || 'Cohort dates pending'} · {totalClockHours.toLocaleString()} hrs / 24 wks ·{' '}
              {fmtCurrency(track?.total_all_in || 8995)} all-in
              {syncedAt ? ` · synced ${formatTimeWithZone(syncedAt)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!track || saving}
            onClick={() => void handleCycleSyllabus()}
            className="h-7 px-2.5 rounded border text-xs cursor-pointer disabled:opacity-50"
            style={syllabusStatusStyle(track?.syllabus_status || 'draft')}
            title="Cycle syllabus status (draft → review → approved)"
          >
            Syllabus: {track?.syllabus_status || 'draft'}
          </button>
          <button
            type="button"
            disabled={!track || saving}
            onClick={() => void handleToggleLabEnv()}
            className="h-7 px-2.5 rounded border text-xs cursor-pointer disabled:opacity-50"
            style={
              track?.lab_env_tested
                ? { background: 'var(--bg-elevated)', borderColor: 'var(--status-ok)', color: 'var(--status-ok)' }
                : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
            }
            title="Toggle cloud lab environment smoke-test verification"
          >
            Cloud Labs: {track?.lab_env_tested ? 'Tested' : 'Pending'}
          </button>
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

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
        {error && (
          <div
            className="px-3 py-2 rounded border select-text"
            style={{ borderColor: 'var(--status-error)', color: 'var(--status-error)', background: 'var(--bg-surface)' }}
          >
            {error}
          </div>
        )}

        {loading && !track ? (
          <div className="p-4" style={{ color: 'var(--text-muted)' }}>
            Loading {displayTrackName} curriculum from Spoke saas.entities...
          </div>
        ) : !track ? (
          <div
            className="p-4 rounded border"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
          >
            No matching <span className="font-mono">bootcamp_track</span> record found for{' '}
            <span className="font-mono">{trackRouteSlug}</span> in workspace{' '}
            <span className="font-mono">{workspaceSlug}</span>.
          </div>
        ) : (
          <>
            {/* ── L3: TRACK OVERVIEW ─────────────────────────────────────────── */}
            {sectionKey === 'overview' && (!itemSlug || itemSlug === 'summary') && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <Link
                    to={`${trackBase}/modules`}
                    className="p-3 rounded border space-y-1 block"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Syllabus Modules</span>
                      <Boxes className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                    </div>
                    <div className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                      {modulePlans.length.toLocaleString()} Core Modules
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {totalClockHours.toLocaleString()} clock hours · 24 weeks
                    </div>
                  </Link>

                  <Link
                    to={`${trackBase}/labs`}
                    className="p-3 rounded border space-y-1 block"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>BYOC Industry Labs</span>
                      <FlaskConical className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                    </div>
                    <div className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                      {industryLabs.length.toLocaleString()} Industry Blueprints
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      Est. {fmtCurrency(totalLabCost)} / student (cap $250)
                    </div>
                  </Link>

                  <Link
                    to={`${trackBase}/certifications`}
                    className="p-3 rounded border space-y-1 block"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Credentials</span>
                      <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                    </div>
                    <div className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                      {certifications.filter((c) => c.bundled).length.toLocaleString()} Bundled Exam
                      {certifications.filter((c) => c.bundled).length === 1 ? '' : 's'}
                    </div>
                    <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                      {certifications.filter((c) => c.bundled).map((c) => c.code).join(' + ') || 'None bundled'}
                    </div>
                  </Link>

                  <Link
                    to={`${trackBase}/capstone`}
                    className="p-3 rounded border space-y-1 block"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Capstone &amp; Portfolio</span>
                      <Target className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                    </div>
                    <div className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                      {capstone?.weeks || 'Weeks 21–24'}
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>GitHub &amp; usjobs.site portfolio</div>
                  </Link>
                </div>

                <div
                  className="border rounded overflow-hidden"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                >
                  <div
                    className="px-3.5 py-2 border-b flex items-center justify-between gap-2"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Career Bridge Program Description (ETPL Filing Draft)
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText('career_bridge', track.career_bridge_description)}
                      className="h-6 px-2 rounded border text-xs flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                    >
                      {copiedId === 'career_bridge' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === 'career_bridge' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <div className="p-3.5 space-y-3">
                    <p className="leading-relaxed select-text" style={{ color: 'var(--text-secondary)' }}>
                      {track.career_bridge_description}
                    </p>
                    {track.portal_note && (
                      <div
                        className="px-3 py-2 rounded border"
                        style={{
                          background: 'var(--bg-elevated)',
                          borderColor: 'var(--status-warn)',
                          color: 'var(--status-warn)',
                        }}
                      >
                        ETPL Filing Note: {track.portal_note}
                      </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <div
                        className="p-3 rounded border space-y-1"
                        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
                      >
                        <div className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                          Target Occupation &amp; Provider
                        </div>
                        <div style={{ color: 'var(--text-primary)' }}>
                          {track.occupation} (SOC {track.soc} · CIP {track.cip})
                        </div>
                        <div style={{ color: 'var(--text-muted)' }}>{track.provider}</div>
                      </div>
                      <div
                        className="p-3 rounded border space-y-1"
                        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
                      >
                        <div className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                          Prerequisites
                        </div>
                        <div style={{ color: 'var(--text-primary)' }}>{track.prerequisites}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {sectionKey === 'overview' && itemSlug === 'schedule' && (
              <div className="space-y-4">
                <div
                  className="border rounded p-3.5 space-y-3"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--text-primary)' }}>
                    <Calendar className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                    <span>Schedule, Format &amp; Cohort Dates</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="p-3 rounded border space-y-1" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                      <div style={{ color: 'var(--text-muted)' }}>Cohort Window</div>
                      <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {track.cohort_dates}
                      </div>
                      <div className="font-mono" style={{ color: 'var(--text-muted)' }}>
                        {track.cohort_start_date} → {track.cohort_end_date}
                      </div>
                    </div>
                    <div className="p-3 rounded border space-y-1" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                      <div style={{ color: 'var(--text-muted)' }}>Weekly Live Cadence</div>
                      <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {track.schedule}
                      </div>
                    </div>
                    <div className="p-3 rounded border space-y-1" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                      <div style={{ color: 'var(--text-muted)' }}>Delivery Format</div>
                      <div style={{ color: 'var(--text-primary)' }}>{track.classroom_format}</div>
                    </div>
                  </div>
                </div>

                <div
                  className="border rounded overflow-hidden"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                >
                  <div className="px-3.5 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                    Clock-Hour Allocation ({totalClockHours.toLocaleString()} Total Hours)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 divide-x" style={{ borderColor: 'var(--border)' }}>
                    {[
                      { label: 'Total Clock Hours', value: totalClockHours },
                      { label: 'Live Instructor-Led', value: totalLiveHours },
                      { label: 'Structured Cloud Labs', value: totalLabHours },
                      { label: 'Online / Async Study', value: totalAsyncHours },
                    ].map((stat) => (
                      <div key={stat.label} className="p-3" style={{ borderColor: 'var(--border)' }}>
                        <div style={{ color: 'var(--text-muted)' }}>{stat.label}</div>
                        <div className="text-base font-mono font-semibold" style={{ color: 'var(--accent)' }}>
                          {stat.value.toLocaleString()} hrs
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="divide-y border-t" style={{ borderColor: 'var(--border)' }}>
                    {modulePlans.map((m) => (
                      <Link
                        key={m.slug}
                        to={`${trackBase}/modules/${m.slug}`}
                        className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 hover:opacity-90"
                      >
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded font-mono font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                            {m.code}
                          </span>
                          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{m.title}</span>
                          <span style={{ color: 'var(--text-muted)' }}>· {m.weeks}</span>
                        </div>
                        <div className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                          {Number(m.clock_hours).toLocaleString()} hrs ({m.live_hours} live · {m.lab_hours} lab · {m.async_hours} async)
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {sectionKey === 'overview' && itemSlug === 'etpl' && (
              <div className="space-y-4">
                <div
                  className="border rounded overflow-hidden"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                >
                  <div className="px-3.5 py-2 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
                    <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                      <DollarSign className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                      <span>All-In Published Cost Breakdown (ETPL / Career Bridge)</span>
                    </span>
                    <span
                      className="px-2 py-0.5 rounded border font-mono"
                      style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                    >
                      {fmtCurrency(track.total_all_in || 8995)} all-in
                    </span>
                  </div>
                  <div className="p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-2.5 rounded border" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                      <div style={{ color: 'var(--text-muted)' }}>Tuition</div>
                      <div className="text-sm font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {fmtCurrency(track.tuition)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded border" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                      <div style={{ color: 'var(--text-muted)' }}>Microsoft Voucher</div>
                      <div className="text-sm font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {fmtCurrency(track.microsoft_voucher_cost)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded border" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                      <div style={{ color: 'var(--text-muted)' }}>CompTIA Voucher</div>
                      <div className="text-sm font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {fmtCurrency(track.comptia_voucher_cost)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded border" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                      <div style={{ color: 'var(--text-muted)' }}>Cloud Lab Materials</div>
                      <div className="text-sm font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {fmtCurrency(track.lab_materials || 250)}
                      </div>
                    </div>
                  </div>
                  <div className="px-3.5 pb-3.5 space-y-2">
                    <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
                      <span>Filing Status: <strong style={{ color: 'var(--text-primary)' }}>{track.filing_status || 'In Review'}</strong></span>
                      <span>ITA SLA: <strong className="font-mono" style={{ color: 'var(--text-primary)' }}>{track.ita_sla_days || 10} business days</strong></span>
                      <span>FERPA Compliant: <strong style={{ color: 'var(--status-ok)' }}>{track.ferpa_compliant ? 'Yes' : 'Pending'}</strong></span>
                    </div>
                    {track.portal_note && (
                      <div
                        className="px-3 py-2 rounded border"
                        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }}
                      >
                        Compliance Guardrail: {track.portal_note}
                      </div>
                    )}
                    <div className="pt-2 space-y-1">
                      <label className="block" style={{ color: 'var(--text-muted)' }}>
                        Private Google Drive ETPL Filing Document URL
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="url"
                          value={driveDraft}
                          onChange={(e) => setDriveDraft(e.target.value)}
                          placeholder="Paste shared Google Drive URL..."
                          className="flex-1 min-w-[220px] h-8 px-2.5 rounded border text-xs"
                          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        />
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveDriveUrl()}
                          className="h-8 px-3 rounded border text-xs font-medium cursor-pointer disabled:opacity-50"
                          style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                        >
                          Save URL
                        </button>
                        {track.drive_doc_url && (
                          <a
                            href={track.drive_doc_url}
                            target="_blank"
                            rel="noreferrer"
                            className="h-8 px-2.5 rounded border text-xs flex items-center gap-1"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Open</span>
                          </a>
                        )}
                        {driveSavedMsg && (
                          <span className="text-xs" style={{ color: 'var(--status-ok)' }}>
                            {driveSavedMsg}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── L3: SYLLABUS & MODULES ─────────────────────────────────────── */}
            {sectionKey === 'modules' && (
              <div className="space-y-4">
                {(selectedModule ? [selectedModule] : modulePlans).map((mod) => (
                  <div
                    key={mod.slug}
                    className="border rounded overflow-hidden"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div
                      className="px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="px-1.5 py-0.5 rounded font-mono font-semibold"
                          style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          {mod.code}
                        </span>
                        <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                          {mod.title}
                        </h2>
                        <span style={{ color: 'var(--text-muted)' }}>· {mod.weeks}</span>
                      </div>
                      <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                        {Number(mod.clock_hours).toLocaleString()} hrs ({mod.live_hours} live · {mod.lab_hours} lab · {mod.async_hours} async)
                      </span>
                    </div>

                    <div className="p-3.5 space-y-3">
                      <p className="leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {mod.summary}
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-3 rounded border space-y-1.5" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                          <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            Learning Outcomes
                          </div>
                          <ul className="list-disc pl-4 space-y-1" style={{ color: 'var(--text-secondary)' }}>
                            {(mod.learning_outcomes || []).map((o, idx) => (
                              <li key={idx}>{o}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="space-y-2">
                          <div className="p-3 rounded border space-y-1" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                              Hands-On Deliverable
                            </div>
                            <p style={{ color: 'var(--text-secondary)' }}>{mod.hands_on_deliverable}</p>
                          </div>
                          <div className="p-3 rounded border space-y-1.5" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                            <div className="flex items-center justify-between">
                              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>Tools &amp; Stack</span>
                              <span className="font-mono" style={{ color: 'var(--accent)' }}>{mod.aligned_cert}</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {(mod.tools || []).map((tool) => (
                                <span
                                  key={tool}
                                  className="px-2 py-0.5 rounded border"
                                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                                >
                                  {tool}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>

                      {!selectedModule && (
                        <div className="flex justify-end">
                          <Link
                            to={`${trackBase}/modules/${mod.slug}`}
                            className="inline-flex items-center gap-1 font-medium"
                            style={{ color: 'var(--accent)' }}
                          >
                            <span>Open {mod.code} detail</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {selectedModule && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {modulePlans.map((m) => (
                      <Link
                        key={m.slug}
                        to={`${trackBase}/modules/${m.slug}`}
                        className="px-2.5 py-1 rounded border text-xs"
                        style={
                          m.slug === selectedModule.slug
                            ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                            : { background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }
                        }
                      >
                        {m.code}: {m.title}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── L3: BYOC INDUSTRY LABS ─────────────────────────────────────── */}
            {sectionKey === 'labs' && (
              <div className="space-y-4">
                <div
                  className="px-3.5 py-2.5 rounded border flex flex-wrap items-center justify-between gap-2"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                    <span style={{ color: 'var(--text-primary)' }}>
                      Management Group <span className="font-mono">MG-SeattleColleges-CE-Bootcamps</span> · Regions{' '}
                      <span className="font-mono">westus2, westus3</span> · Auto-shutdown 23:00 PT
                    </span>
                  </div>
                  <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                    Total Est. {fmtCurrency(totalLabCost)} / $250 student cap
                  </span>
                </div>

                {(selectedLab ? [selectedLab] : industryLabs).map((lab) => (
                  <div
                    key={lab.slug}
                    className="border rounded overflow-hidden"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div
                      className="px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FlaskConical className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                        <span className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                          {lab.industry}: {lab.title}
                        </span>
                        <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                          Est. {fmtCurrency(lab.estimated_cost_usd)}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleCycleIndustryLabStatus(lab.slug)}
                        className="h-7 px-2.5 rounded border text-xs cursor-pointer disabled:opacity-50"
                        style={labStatusStyle(lab.status || 'draft')}
                        title="Cycle lab blueprint status (Draft → In Build → Smoke Tested)"
                      >
                        Status: {LAB_STATUS_LABELS[lab.status || 'draft'] || lab.status}
                      </button>
                    </div>

                    <div className="p-3.5 space-y-3">
                      <p className="leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {lab.scenario}
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-3 rounded border space-y-1.5" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                          <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            Azure &amp; Microsoft Services
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {(lab.azure_services || []).map((svc) => (
                              <span
                                key={svc}
                                className="px-2 py-0.5 rounded border"
                                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                              >
                                {svc}
                              </span>
                            ))}
                          </div>
                          <div className="pt-1 font-mono" style={{ color: 'var(--text-muted)' }}>
                            Blueprint: {lab.iac_blueprint}
                          </div>
                        </div>

                        <div className="p-3 rounded border space-y-1.5" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                          <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            Smoke-Test Validation Checklist
                          </div>
                          <ul className="list-disc pl-4 space-y-1" style={{ color: 'var(--text-secondary)' }}>
                            {(lab.validation_criteria || []).map((crit, idx) => (
                              <li key={idx}>{crit}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ── L3: CERTIFICATIONS & VOUCHERS ──────────────────────────────── */}
            {sectionKey === 'certifications' && (
              <div className="space-y-4">
                {itemSlug === 'vouchers' ? (
                  <div
                    className="border rounded overflow-hidden"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="px-3.5 py-2.5 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                      Vouchers &amp; Proctoring Plan — {displayTrackName}
                    </div>
                    <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                      {certifications.map((cert) => (
                        <div key={cert.slug} className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {cert.vendor} {cert.code} — {cert.title}
                            </div>
                            <div style={{ color: 'var(--text-muted)' }}>{cert.proctoring_window}</div>
                            {cert.etpl_note && (
                              <div style={{ color: 'var(--status-warn)' }}>{cert.etpl_note}</div>
                            )}
                          </div>
                          <div className="text-right font-mono">
                            <div style={{ color: cert.bundled ? 'var(--status-ok)' : 'var(--text-muted)' }}>
                              {cert.bundled ? 'Bundled in Tuition' : 'Pathway Only'}
                            </div>
                            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {fmtCurrency(cert.voucher_cost_usd)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div
                      className="px-3.5 py-2.5 border-t"
                      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                    >
                      Seattle Central College Continuing Education may apply CompTIA Academic Partner (CAPP) pricing
                      where eligible to include official study materials inside the {fmtCurrency(track.total_all_in || 8995)} all-in tuition with zero out-of-pocket fees for WIOA learners.
                    </div>
                  </div>
                ) : (
                  (selectedCert ? [selectedCert] : certifications).map((cert) => (
                    <div
                      key={cert.slug}
                      className="border rounded overflow-hidden"
                      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                    >
                      <div
                        className="px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                          <span className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                            {cert.vendor} {cert.code} — {cert.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className="px-2 py-0.5 rounded border font-mono"
                            style={{
                              background: 'var(--bg-elevated)',
                              borderColor: cert.bundled ? 'var(--status-ok)' : 'var(--border)',
                              color: cert.bundled ? 'var(--status-ok)' : 'var(--text-muted)',
                            }}
                          >
                            {cert.bundled ? `Bundled · ${fmtCurrency(cert.voucher_cost_usd)}` : 'Pathway Only'}
                          </span>
                          {cert.official_url && (
                            <a
                              href={cert.official_url}
                              target="_blank"
                              rel="noreferrer"
                              className="h-7 px-2.5 rounded border text-xs flex items-center gap-1"
                              style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)', color: 'var(--accent)' }}
                            >
                              <span>Exam Guide</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                      <div className="p-3.5 space-y-3">
                        <div style={{ color: 'var(--text-secondary)' }}>
                          Proctoring Window: <strong style={{ color: 'var(--text-primary)' }}>{cert.proctoring_window}</strong>
                        </div>
                        <div className="border rounded overflow-hidden" style={{ borderColor: 'var(--border)' }}>
                          <div
                            className="px-3 py-1.5 border-b font-semibold flex justify-between"
                            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                          >
                            <span>Exam Domain</span>
                            <span>Weight</span>
                          </div>
                          <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                            {(cert.exam_domains || []).map((dom) => (
                              <div key={dom.name} className="px-3 py-2 flex items-center justify-between gap-2">
                                <span style={{ color: 'var(--text-primary)' }}>{dom.name}</span>
                                <span className="font-mono shrink-0" style={{ color: 'var(--accent)' }}>
                                  {dom.weight}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                        {cert.etpl_note && (
                          <div
                            className="px-3 py-2 rounded border"
                            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }}
                          >
                            ETPL Note: {cert.etpl_note}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ── L3: CAPSTONE & PORTFOLIO ───────────────────────────────────── */}
            {sectionKey === 'capstone' && capstone && (
              <div className="space-y-4">
                {(!itemSlug || itemSlug === 'brief') && (
                  <div
                    className="border rounded overflow-hidden"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div
                      className="px-3.5 py-2.5 border-b flex items-center justify-between"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <span className="font-semibold flex items-center gap-2 text-sm" style={{ color: 'var(--text-primary)' }}>
                        <FileText className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                        <span>{capstone.title}</span>
                      </span>
                      <span className="font-mono" style={{ color: 'var(--accent)' }}>{capstone.weeks}</span>
                    </div>
                    <div className="p-3.5 space-y-3">
                      <p className="leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {capstone.brief}
                      </p>
                      <div className="p-3 rounded border space-y-1.5" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
                        <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          Architecture Requirements
                        </div>
                        <ul className="list-disc pl-4 space-y-1" style={{ color: 'var(--text-secondary)' }}>
                          {(capstone.architecture_requirements || []).map((req, idx) => (
                            <li key={idx}>{req}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {(!itemSlug || itemSlug === 'rubric') && (
                  <div
                    className="border rounded overflow-hidden"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div
                      className="px-3.5 py-2.5 border-b flex items-center justify-between"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                        <Target className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                        <span>Grading Rubric &amp; Demo Criteria</span>
                      </span>
                      <span className="font-mono" style={{ color: 'var(--accent)' }}>
                        {sumField(capstone.rubric, 'weight').toLocaleString()} pts total
                      </span>
                    </div>
                    <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                      {(capstone.rubric || []).map((r) => (
                        <div key={r.criterion} className="px-3.5 py-2.5 flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-0.5 min-w-0">
                            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {r.criterion}
                            </div>
                            <div style={{ color: 'var(--text-secondary)' }}>{r.passing_bar}</div>
                          </div>
                          <span
                            className="px-2 py-0.5 rounded font-mono font-semibold shrink-0"
                            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            {r.weight}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(!itemSlug || itemSlug === 'portfolio') && (
                  <div
                    className="border rounded overflow-hidden"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="px-3.5 py-2.5 border-b font-semibold flex items-center gap-1.5" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                      <Building2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                      <span>Required GitHub &amp; usjobs.site Portfolio Artifacts</span>
                    </div>
                    <ul className="p-3.5 list-disc pl-8 space-y-1.5" style={{ color: 'var(--text-secondary)' }}>
                      {(capstone.portfolio_artifacts || []).map((art, idx) => (
                        <li key={idx}>{art}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* ── L3: SPRINT BUILD PLAN ──────────────────────────────────────── */}
            {sectionKey === 'sprints' && (
              <div className="space-y-4">
                {trackMilestone && (itemSlug === 'milestone' || !itemSlug) && (
                  <div
                    className="p-3.5 rounded border flex flex-wrap items-center justify-between gap-2"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded font-mono font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                        {trackMilestone.code}
                      </span>
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {trackMilestone.title || trackMilestone.name}
                      </span>
                    </div>
                    <span className="font-mono" style={{ color: trackMilestone.demo_accepted ? 'var(--status-ok)' : 'var(--text-muted)' }}>
                      {trackMilestone.demo_accepted && trackMilestone.report_submitted ? 'Accepted' : trackMilestone.status || 'Planned'}
                    </span>
                  </div>
                )}

                {itemSlug === 'readiness' && (
                  <div
                    className="border rounded overflow-hidden"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="px-3.5 py-2.5 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                      Instructor &amp; Lab Readiness Checklist — {displayTrackName}
                    </div>
                    <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                      {[
                        { label: 'Syllabus status approved', ok: track.syllabus_status === 'approved', val: track.syllabus_status || 'draft' },
                        { label: 'Cloud lab environment smoke-tested', ok: Boolean(track.lab_env_tested), val: track.lab_env_tested ? 'Tested' : 'Pending' },
                        {
                          label: 'Industry lab blueprints smoke-tested',
                          ok: industryLabs.length > 0 && industryLabs.every((l) => l.status === 'smoke_tested'),
                          val: `${industryLabs.filter((l) => l.status === 'smoke_tested').length.toLocaleString()} / ${industryLabs.length.toLocaleString()}`,
                        },
                        { label: 'ETPL filing doc linked', ok: Boolean(track.drive_doc_url), val: track.drive_doc_url ? 'Linked' : 'Missing URL' },
                        { label: 'FERPA data isolation verified', ok: Boolean(track.ferpa_compliant), val: track.ferpa_compliant ? 'Verified' : 'Pending' },
                      ].map((row) => (
                        <div key={row.label} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <span style={{ color: 'var(--text-primary)' }}>{row.label}</span>
                          <span className="font-mono" style={{ color: row.ok ? 'var(--status-ok)' : 'var(--status-warn)' }}>
                            {row.val}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(itemSlug === 'milestone' || itemSlug === 'all' || !itemSlug) && scopedSprints.length > 0 && (
                  <div
                    className="border rounded overflow-hidden"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="px-3.5 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                      {trackMilestoneCode} Sprint Schedule ({scopedSprints.length.toLocaleString()} sprints · Tuesday Demos)
                    </div>
                    <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                      {scopedSprints.map((s) => (
                        <div key={s.id} className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded font-mono font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                              {s.name}
                            </span>
                            <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                              {s.start_date} → {s.end_date}
                            </span>
                            <span className="truncate" style={{ color: 'var(--text-primary)' }}>{s.focus}</span>
                          </div>
                          <span className="font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                            Demo Tue {s.demo_date}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(itemSlug === 'all' || itemSlug === 'milestone' || !itemSlug) && (
                  <div
                    className="border rounded overflow-hidden"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="px-3.5 py-2 border-b font-semibold flex items-center justify-between" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                      <span>Track Deliverables ({scopedSprintItems.length.toLocaleString()})</span>
                      <span style={{ color: 'var(--text-muted)' }}>Milestone {trackMilestoneCode}</span>
                    </div>
                    <form
                      onSubmit={handleAddSprintDeliverable}
                      className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end border-b"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <label className="space-y-1 lg:col-span-2">
                        <span style={{ color: 'var(--text-muted)' }}>Deliverable / Lab Goal</span>
                        <input
                          type="text"
                          required
                          value={sprintForm.title}
                          onChange={(e) => setSprintForm((p) => ({ ...p, title: e.target.value }))}
                          placeholder={`Add ${displayTrackName} sprint deliverable...`}
                          className="w-full h-8 px-2 rounded border text-xs"
                          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span style={{ color: 'var(--text-muted)' }}>Sprint</span>
                        <select
                          value={sprintForm.sprint_name}
                          onChange={(e) => setSprintForm((p) => ({ ...p, sprint_name: e.target.value }))}
                          className="w-full h-8 px-2 rounded border text-xs"
                          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        >
                          {(scopedSprints.length > 0 ? scopedSprints : sprints.length > 0 ? sprints : [{ name: 'Sprint-0' }]).map((s) => (
                            <option key={s.name} value={s.name}>{s.name}</option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span style={{ color: 'var(--text-muted)' }}>Industry</span>
                        <select
                          value={sprintForm.industry_context}
                          onChange={(e) => setSprintForm((p) => ({ ...p, industry_context: e.target.value }))}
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
                        <span>Add</span>
                      </button>
                    </form>
                    <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                      {scopedSprintItems.length === 0 ? (
                        <div className="px-3.5 py-4" style={{ color: 'var(--text-muted)' }}>
                          No track deliverables logged yet for {trackMilestoneCode || displayTrackName}.
                        </div>
                      ) : (
                        scopedSprintItems.map((it) => (
                          <div key={it.id} className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-1.5 py-0.5 rounded font-mono" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                                {it.milestone}
                              </span>
                              <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                                {it.title || it.name}
                              </span>
                              <span style={{ color: 'var(--text-muted)' }}>
                                · {it.sprint_name} · {it.industry_context}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleToggleSprintItem(it)}
                              className="px-2 py-0.5 rounded border text-xs cursor-pointer disabled:opacity-50"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-elevated)',
                                color: it.status === 'done' ? 'var(--status-ok)' : 'var(--text-muted)',
                              }}
                            >
                              {it.status === 'done' ? 'Completed' : 'Open'}
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
