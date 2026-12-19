import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ResponsiveCopy } from 'synolic.core/blueprints';
import {
  FileText,
  Download,
  MessageSquare,
  Calendar,
  CheckCircle2,
  Mail,
  Phone,
  Linkedin,
  Github,
  ShieldCheck,
  Sparkles,
  Send,
  Clock,
  MapPin,
  Copy,
  Check,
  Loader2,
  GripVertical,
  Layers,
  ZoomIn,
  ZoomOut,
  Printer,
  Maximize2,
  FileCheck2,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  Globe,
  ExternalLink,
  ArrowLeft,
  Star,
  GitFork,
  Code2,
  BookOpen,
  Upload,
} from 'lucide-react';
import {
  listSpokeEntities,
  peekSpokeEntitiesCache,
  updateSpokeEntity,
  uploadJobDescriptionFile,
} from '@/shared/lib/spokeEntitiesClient';
import {
  extractRichJdFromFile,
  JD_ACCEPTED_EXTENSIONS,
  MAX_JD_FILE_BYTES,
} from '@/shared/lib/jdFileExtractor';
import { BookingService } from '@/workspace/services/calendarService';
import { useAuth } from '@/shared/contexts/AuthContext';
import { supabaseHub } from '@/shared/lib/supabase';
import { getViewAsHeaders } from '@/shared/lib/viewAs';
import RecruiterInviteModal from '@/portal/components/RecruiterInviteModal';
import CoverLetterDocument from '@/portal/components/CoverLetterDocument';
import RichDocumentEditorPane from '@/portal/components/RichDocumentEditorPane';
import SentEmailStatusBanner, {
  describeResendDeliveryStatus,
  fetchSentEmailStatus,
  formatTimeWithZoneShort,
} from '@/portal/components/SentEmailStatusBanner';
import {
  buildCoverLetterEmailHtml,
  buildCoverLetterParagraphs,
  buildCoverLetterPlainText,
  buildCoverLetterSubject,
  buildInlineCoverLetterAttachments,
  buildPersonalizedWorkspaceUrl,
  getTodayIsoDate,
  resolveCoverLetterParams,
} from '@/portal/lib/coverLetterTemplate';

const TOPIC_OPTIONS = [
  'Schedule Screening Call',
  'Technical / Architecture Question',
  'Compensation & Availability',
  'Share Next Steps / Feedback',
];

const DURATION_OPTIONS = [
  { minutes: 15, label: '15 min', title: '15 min Intro Call' },
  { minutes: 30, label: '30 min', title: '30 min Deep Dive' },
  { minutes: 45, label: '45 min', title: '45 min Architecture Screen' },
];

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function zonedWallTimeToUtcDate(year, month1, day, hour, minute, timeZone) {
  const utcGuess = Date.UTC(year, month1 - 1, day, hour, minute, 0);
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(utcGuess));
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    const tzAsUtc = Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute, 0);
    return new Date(utcGuess + (utcGuess - tzAsUtc));
  } catch {
    return new Date(year, month1 - 1, day, hour, minute, 0);
  }
}

function getLocalTzShort(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(date);
    return parts.find((p) => p.type === 'timeZoneName')?.value || 'Local';
  } catch {
    return 'Local';
  }
}

function formatSlotTime(date) {
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function formatSlotWithZone(start, end) {
  const dateLabel = start.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const startStr = start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const endStr = end.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  return `${dateLabel} · ${startStr} – ${endStr}`;
}

function buildLiveAvailabilitySummary(availableDateKeys, slotsByDate) {
  const firstKey = Array.isArray(availableDateKeys) && availableDateKeys.length > 0 ? availableDateKeys[0] : '';
  const nextSlot = firstKey && slotsByDate?.[firstKey]?.[0] ? slotsByDate[firstKey][0] : null;
  const totalDays = Array.isArray(availableDateKeys) ? availableDateKeys.length : 0;
  const totalSlots = totalDays
    ? availableDateKeys.reduce((acc, k) => acc + (slotsByDate?.[k]?.length || 0), 0)
    : 0;

  if (!nextSlot) {
    return {
      summaryText: 'No open slots remain in the current booking window — send a note to coordinate directly.',
      nextSlot: null,
      firstKey: '',
      dayLabel: '',
      timeWithTz: '',
      totalSlots: 0,
      totalDays: 0,
    };
  }

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const slotDate = nextSlot.start;
  const slotMidnight = new Date(slotDate.getFullYear(), slotDate.getMonth(), slotDate.getDate()).getTime();
  const dayDiff = Math.round((slotMidnight - todayMidnight) / 86400000);
  const daysUntilSunday = (7 - now.getDay()) % 7;

  const dayLabel = slotDate.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const timeWithTz = slotDate.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });

  let summaryText = '';
  if (dayDiff <= 0) {
    summaryText = `Available today — next open window is ${timeWithTz}`;
  } else if (dayDiff === 1) {
    summaryText = `Next open window is tomorrow (${dayLabel}) at ${timeWithTz}`;
  } else if (dayDiff <= daysUntilSunday) {
    summaryText = `Available this week — next open window is ${dayLabel} at ${timeWithTz}`;
  } else {
    summaryText = `Next open window starts next week on ${dayLabel} at ${timeWithTz}`;
  }

  return {
    summaryText,
    nextSlot,
    firstKey,
    dayLabel,
    timeWithTz,
    totalSlots,
    totalDays,
  };
}

function computeSlotsByLocalDate(availability, busySlots, durationMinutes) {
  if (!availability) return {};
  const tz = availability.timezone || 'America/Los_Angeles';
  const workingDays = new Set(
    Array.isArray(availability.working_days) ? availability.working_days.map(Number) : [1, 2, 3, 4, 5]
  );
  const startHour = Number.isFinite(Number(availability.start_hour)) ? Number(availability.start_hour) : 9;
  const endHour = Number.isFinite(Number(availability.end_hour)) ? Number(availability.end_hour) : 17;
  const stepMin = Math.max(15, Number(availability.slot_increment_minutes) || 30);
  const bufferMs = Math.max(0, Number(availability.buffer_minutes) || 0) * 60 * 1000;
  const minNoticeMs = Math.max(0, Number(availability.min_notice_hours) || 2) * 60 * 60 * 1000;
  const windowDays = Math.min(45, Math.max(7, Number(availability.window_days) || 21));
  const durationMs = Math.max(15, Number(durationMinutes) || 30) * 60 * 1000;
  const earliestMs = Date.now() + minNoticeMs;

  const parsedBusy = (Array.isArray(busySlots) ? busySlots : [])
    .map((b) => ({
      start: new Date(b.start_time).getTime() - bufferMs,
      end: new Date(b.end_time).getTime() + bufferMs,
    }))
    .filter((b) => Number.isFinite(b.start) && Number.isFinite(b.end) && b.end > b.start);

  const byDate = {};
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let offset = 0; offset <= windowDays; offset += 1) {
    const refDate = new Date(today.getTime() + offset * 86400000);
    const y = refDate.getFullYear();
    const m = refDate.getMonth() + 1;
    const d = refDate.getDate();
    if (!workingDays.has(refDate.getDay())) continue;

    const dayStart = zonedWallTimeToUtcDate(y, m, d, startHour, 0, tz);
    const dayEnd = zonedWallTimeToUtcDate(y, m, d, endHour, 0, tz);

    for (let cursor = dayStart.getTime(); cursor + durationMs <= dayEnd.getTime(); cursor += stepMin * 60 * 1000) {
      if (cursor < earliestMs) continue;
      const slotEnd = cursor + durationMs;
      const conflict = parsedBusy.some((b) => cursor < b.end && slotEnd > b.start);
      if (conflict) continue;

      const startDate = new Date(cursor);
      const endDate = new Date(slotEnd);
      const key = toDateKey(startDate);
      if (!byDate[key]) byDate[key] = [];
      byDate[key].push({
        iso: startDate.toISOString(),
        start: startDate,
        end: endDate,
      });
    }
  }

  return byDate;
}

export default function RecruiterWorkspacePage() {
  const { roleSlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading: authLoading, viewAs } = useAuth();
  const [role, setRole] = useState(null);
  const [candidateProfile, setCandidateProfile] = useState(null);
  const [loadingRole, setLoadingRole] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Internal-only admin check (strictly false for recruiters, View As recruiter, or anonymous visitors)
  const realRoles = Array.isArray(user?.roles) ? user.roles.map((r) => String(r || '').toLowerCase()) : [];
  const isInternalAdmin =
    !viewAs?.role && realRoles.some((r) => ['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin'].includes(r));
  const [linkedDeal, setLinkedDeal] = useState(null);
  const [advancingDeal, setAdvancingDeal] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [coverLetterOverrides, setCoverLetterOverrides] = useState({});
  const [coverLetterBody, setCoverLetterBody] = useState(null);
  const [coverLetterEmail, setCoverLetterEmail] = useState('');
  const [coverLetterSubject, setCoverLetterSubject] = useState(null);
  const [coverLetterSending, setCoverLetterSending] = useState(false);
  const [coverLetterSent, setCoverLetterSent] = useState(null);
  const [coverLetterError, setCoverLetterError] = useState('');
  const coverLetterPollTimersRef = useRef([]);

  const clearCoverLetterPollTimers = useCallback(() => {
    for (const timer of coverLetterPollTimersRef.current) {
      clearTimeout(timer);
    }
    coverLetterPollTimersRef.current = [];
  }, []);

  useEffect(() => () => clearCoverLetterPollTimers(), [clearCoverLetterPollTimers]);

  const refreshCoverLetterDeliveryStatus = useCallback(async (emailId) => {
    if (!emailId) return null;
    setCoverLetterSent((prev) =>
      prev && prev.id === emailId ? { ...prev, checking: true, checkError: '' } : prev
    );
    try {
      const {
        data: { session: activeSession },
      } = await supabaseHub.auth.getSession();
      if (!activeSession?.access_token) {
        setCoverLetterSent((prev) =>
          prev && prev.id === emailId
            ? { ...prev, checking: false, checkError: 'Sign in required to refresh mail status.' }
            : prev
        );
        return null;
      }
      const statusRes = await fetchSentEmailStatus(emailId, activeSession.access_token);
      if (!statusRes.ok) {
        setCoverLetterSent((prev) =>
          prev && prev.id === emailId ? { ...prev, checking: false, checkError: statusRes.error } : prev
        );
        return null;
      }
      const descriptor = describeResendDeliveryStatus(statusRes.lastEvent || 'sent');
      const checkedAt = formatTimeWithZoneShort(new Date());
      setCoverLetterSent((prev) =>
        prev && prev.id === emailId
          ? {
              ...prev,
              ...descriptor,
              lastEvent: statusRes.lastEvent || 'sent',
              checkedAt,
              checking: false,
              checkError: '',
            }
          : prev
      );
      return descriptor;
    } catch (err) {
      setCoverLetterSent((prev) =>
        prev && prev.id === emailId
          ? { ...prev, checking: false, checkError: err?.message || 'Unable to check status.' }
          : prev
      );
      return null;
    }
  }, []);
  const [copiedCoverLink, setCopiedCoverLink] = useState(false);
  const [copiedCoverHtml, setCopiedCoverHtml] = useState(false);
  const [coverLetterZoom, setCoverLetterZoom] = useState(100);
  const [coverLetterAutoFit, setCoverLetterAutoFit] = useState(true);
  const coverLetterContainerRef = useRef(null);
  const coverLetterDocRef = useRef(null);
  const [coverLetterFitMetrics, setCoverLetterFitMetrics] = useState({ zoom: 100, docHeight: 0 });
  const [profileDraft, setProfileDraft] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState('');
  const [profileSaveError, setProfileSaveError] = useState('');

  // Inline Job Description admin editor & file upload state
  const jdFileInputRef = useRef(null);
  const [jdDraft, setJdDraft] = useState('');
  const [jdHtmlDraft, setJdHtmlDraft] = useState('');
  const [jdUrlDraft, setJdUrlDraft] = useState('');
  const [jdDefaultMode, setJdDefaultMode] = useState('word');
  const [jdAutoSave, setJdAutoSave] = useState(true);
  const [savingJd, setSavingJd] = useState(false);
  const [uploadingJd, setUploadingJd] = useState(false);
  const [jdUploadStage, setJdUploadStage] = useState('');
  const [jdDragActive, setJdDragActive] = useState(false);
  const [jdSavedMsg, setJdSavedMsg] = useState('');
  const [jdLastSavedAt, setJdLastSavedAt] = useState('');
  const [jdSaveError, setJdSaveError] = useState('');

  // L4 Cover Letter & Role Alignment sections synced with ?section= (plus ?cl= inside Alignment L4 Cover Letter)
  const sectionFromUrl = searchParams.get('section');
  const clFromUrl = searchParams.get('cl');
  const tabFromUrl = searchParams.get('tab');
  const activeTab =
    tabFromUrl === 'cover-letter' ||
    tabFromUrl === 'qa' ||
    tabFromUrl === 'schedule' ||
    tabFromUrl === 'timeline' ||
    tabFromUrl === 'alignment' ||
    tabFromUrl === 'linkedin' ||
    tabFromUrl === 'github'
      ? tabFromUrl
      : 'alignment';
  const coverLetterSection =
    clFromUrl === 'contacts' || clFromUrl === 'body' || clFromUrl === 'picture'
      ? clFromUrl
      : activeTab === 'cover-letter' &&
        (sectionFromUrl === 'contacts' || sectionFromUrl === 'body' || sectionFromUrl === 'picture')
      ? sectionFromUrl
      : 'picture';
  const setCoverLetterSection = (nextSection) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'alignment');
    next.set('section', 'cover-letter');
    next.set('cl', nextSection);
    setSearchParams(next, { replace: true });
  };
  const alignmentSection =
    sectionFromUrl === 'job-description' ||
    sectionFromUrl === 'cover-letter' ||
    sectionFromUrl === 'resume' ||
    sectionFromUrl === 'snapshot'
      ? sectionFromUrl
      : 'job-description';
  const setAlignmentSection = (nextSection) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'alignment');
    next.set('section', nextSection);
    if (nextSection !== 'cover-letter') next.delete('cl');
    setSearchParams(next, { replace: true });
  };
  const qaSection =
    sectionFromUrl === 'notes' || sectionFromUrl === 'faq'
      ? sectionFromUrl
      : 'faq';
  const setQaSection = (nextSection) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'qa');
    next.set('section', nextSection);
    next.delete('cl');
    setSearchParams(next, { replace: true });
  };
  const isCoverLetterView =
    activeTab === 'cover-letter' ||
    (activeTab === 'alignment' && alignmentSection === 'cover-letter');

  // Left-panel active tab synced with ?tab=alignment|cover-letter|qa|schedule|timeline|linkedin|github
  const navigateToTab = (nextTab, nextSection = null) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    if (nextSection) {
      next.set('section', nextSection);
    } else {
      next.delete('section');
    }
    if (nextSection !== 'cover-letter') next.delete('cl');
    setSearchParams(next, { replace: true });
  };
  const setActiveTab = (nextTab) => navigateToTab(nextTab, null);

  // Right-pane viewer state for Job Description L4 blade
  const [rightDocSource, setRightDocSource] = useState(() =>
    activeTab === 'alignment' && alignmentSection === 'job-description' ? 'jd' : 'resume'
  );
  const [alignmentTierFilter, setAlignmentTierFilter] = useState('all');
  const [copiedAlignmentMatrix, setCopiedAlignmentMatrix] = useState(false);

  // Engagement Timeline & Alignment Comments state
  const [timelineData, setTimelineData] = useState(null);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [timelineError, setTimelineError] = useState('');
  const [timelineFilter, setTimelineFilter] = useState('all');
  const [timelineReloadNonce, setTimelineReloadNonce] = useState(0);
  const [alignmentComments, setAlignmentComments] = useState([]);
  const [expandedSkillId, setExpandedSkillId] = useState('');
  const [skillCommentDrafts, setSkillCommentDrafts] = useState({});
  const [savingSkillCommentId, setSavingSkillCommentId] = useState('');
  const [skillCommentError, setSkillCommentError] = useState('');

  const lastSyncedCrmRef = useRef({ workspace: '', name: '', email: '', company: '' });

  useEffect(() => {
    setTimelineData(null);
    setTimelineError('');
    setAlignmentComments([]);
    lastSyncedCrmRef.current = { workspace: '', name: '', email: '', company: '' };
  }, [roleSlug]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onUpdated = (e) => {
      const targetWs = String(e?.detail?.workspace || '').trim().toLowerCase();
      if (targetWs && targetWs !== String(roleSlug || '').trim().toLowerCase()) return;
      setTimelineReloadNonce((n) => n + 1);
    };
    window.addEventListener('synolic:workspace-timeline-updated', onUpdated);
    return () => window.removeEventListener('synolic:workspace-timeline-updated', onUpdated);
  }, [roleSlug]);

  useEffect(() => {
    if (!roleSlug) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const {
          data: { session },
        } = await supabaseHub.auth.getSession();
        const headers = {
          'X-Synolic-Workspace': roleSlug,
          ...getViewAsHeaders(),
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        };
        const res = await fetch(
          `/api/entities?kind=alignment_comments&workspace=${encodeURIComponent(roleSlug)}`,
          { headers, credentials: 'omit', cache: 'no-store' }
        );
        const payload = res.ok ? await res.json().catch(() => null) : null;
        if (
          !cancelled &&
          payload?.ok &&
          String(payload.workspace || '').trim().toLowerCase() === String(roleSlug).trim().toLowerCase() &&
          Array.isArray(payload.items)
        ) {
          setAlignmentComments(payload.items);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [roleSlug]);

  useEffect(() => {
    if (activeTab !== 'timeline' || !roleSlug) return undefined;
    let cancelled = false;
    setTimelineData(null);
    setLoadingTimeline(true);
    setTimelineError('');
    (async () => {
      try {
        const {
          data: { session },
        } = await supabaseHub.auth.getSession();
        const headers = {
          'X-Synolic-Workspace': roleSlug,
          ...getViewAsHeaders(),
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        };
        const res = await fetch(
          `/api/entities?kind=workspace_timeline&workspace=${encodeURIComponent(roleSlug)}`,
          { headers, credentials: 'omit', cache: 'no-store' }
        );
        const payload = res.ok ? await res.json().catch(() => null) : null;
        if (cancelled) return;
        if (
          payload?.ok &&
          String(payload.workspace || '').trim().toLowerCase() === String(roleSlug).trim().toLowerCase()
        ) {
          setTimelineData({
            contacts: Array.isArray(payload.contacts) ? payload.contacts : [],
            milestones: Array.isArray(payload.milestones) ? payload.milestones : [],
            activities: Array.isArray(payload.activities) ? payload.activities : [],
          });
        } else {
          setTimelineData(null);
          setTimelineError('Unable to load engagement timeline right now.');
        }
      } catch {
        if (!cancelled) {
          setTimelineData(null);
          setTimelineError('Unable to load engagement timeline right now.');
        }
      } finally {
        if (!cancelled) setLoadingTimeline(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTab, roleSlug, timelineReloadNonce]);

  // Live GitHub profile & public repos state for the GitHub left-split tab
  const GITHUB_USERNAME = 'jishnunath';
  const [ghProfile, setGhProfile] = useState(null);
  const [ghRepos, setGhRepos] = useState([]);
  const [ghLoading, setGhLoading] = useState(false);
  const [ghError, setGhError] = useState('');
  const [previewRepo, setPreviewRepo] = useState(null);

  useEffect(() => {
    if (activeTab !== 'github' || ghProfile || ghLoading) return;
    let cancelled = false;
    setGhLoading(true);
    setGhError('');
    Promise.all([
      fetch(`https://api.github.com/users/${GITHUB_USERNAME}`).then((r) => {
        if (!r.ok) throw new Error(`GitHub API returned ${r.status}`);
        return r.json();
      }),
      fetch(`https://api.github.com/users/${GITHUB_USERNAME}/repos?sort=updated&per_page=8`).then((r) =>
        r.ok ? r.json() : []
      ),
    ])
      .then(([profileData, reposData]) => {
        if (cancelled) return;
        setGhProfile(profileData);
        setGhRepos(Array.isArray(reposData) ? reposData.filter((r) => !r.fork).slice(0, 6) : []);
      })
      .catch((err) => {
        if (cancelled) return;
        setGhError(err?.message || 'Unable to load live GitHub data right now.');
      })
      .finally(() => {
        if (!cancelled) setGhLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, ghProfile, ghLoading]);

  // Hydrate LinkedIn's official profile badge script when the LinkedIn left-split tab is active
  useEffect(() => {
    if (activeTab !== 'linkedin') return;
    const existing = document.querySelector('script[data-linkedin-badge-script="true"]');
    if (existing) existing.remove();
    const script = document.createElement('script');
    script.src = 'https://platform.linkedin.com/badges/js/profile.js';
    script.async = true;
    script.defer = true;
    script.dataset.linkedinBadgeScript = 'true';
    document.body.appendChild(script);
    return () => {
      script.remove();
    };
  }, [activeTab]);

  // Vertical 2-panel split state (left workbench width % on desktop; right is always Word/PDF viewer)
  const splitRef = useRef(null);
  const pdfFrameRef = useRef(null);
  const [leftPct, setLeftPct] = useState(45);
  const [dragging, setDragging] = useState(false);
  const [mobilePane, setMobilePane] = useState('workbench');
  const [isDesktopLg, setIsDesktopLg] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mql = window.matchMedia('(min-width: 1024px)');
    const onChange = (e) => setIsDesktopLg(e.matches);
    setIsDesktopLg(mql.matches);
    if (mql.addEventListener) {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, []);

  useEffect(() => {
    const container = coverLetterContainerRef.current;
    const doc = coverLetterDocRef.current;
    if (!container || !doc || typeof window === 'undefined') return undefined;

    let rafId = 0;
    const updateFit = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const containerW = container.clientWidth;
        const docH = doc.offsetHeight;
        if (containerW <= 0) return;
        const pad = containerW < 640 ? 24 : 56;
        const nextZoom = Math.max(40, Math.min(100, Math.floor(((containerW - pad) / 740) * 100)));
        setCoverLetterFitMetrics((prev) =>
          Math.abs(prev.zoom - nextZoom) <= 1 && Math.abs(prev.docHeight - docH) <= 2
            ? prev
            : { zoom: nextZoom, docHeight: docH }
        );
      });
    };

    updateFit();
    let ro;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(updateFit);
      ro.observe(container);
      ro.observe(doc);
    }
    window.addEventListener('resize', updateFit);
    return () => {
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', updateFit);
    };
  }, [mobilePane, isDesktopLg, activeTab, alignmentSection]);

  const effectiveCoverLetterZoom = coverLetterAutoFit ? coverLetterFitMetrics.zoom : coverLetterZoom;

  // Right-panel Word/PDF Ribbon state
  const [pdfZoom, setPdfZoom] = useState(100);
  const [pdfPage, setPdfPage] = useState(1);
  const [fitMode, setFitMode] = useState('FitH'); // 'FitH' | 'custom'
  const [copiedPdfUrl, setCopiedPdfUrl] = useState(false);

  const [copiedLink, setCopiedLink] = useState(false);

  // Q&A / Note form state
  const [noteForm, setNoteForm] = useState({
    name: '',
    email: '',
    company: '',
    topic: TOPIC_OPTIONS[0],
    message: '',
    website: '', // honeypot
  });
  const [noteStatus, setNoteStatus] = useState('idle');
  const [noteError, setNoteError] = useState('');

  // Remembered recruiter / stakeholder identity across Cover Letter, Notes, Schedule & Alignment Comments
  const identityStorageKey = `cb_recruiter_identity_${roleSlug || 'default'}`;
  const [storedIdentity, setStoredIdentity] = useState({ name: '', email: '' });
  const [editingIdentity, setEditingIdentity] = useState(false);

  const urlRecruiterName = String(searchParams.get('recruiter') || searchParams.get('to') || '').trim();
  const urlRecruiterEmail = String(searchParams.get('email') || '').trim().toLowerCase();

  useEffect(() => {
    let fromStorage = { name: '', email: '' };
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(identityStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          fromStorage = {
            name: String(parsed?.name || '').trim(),
            email: String(parsed?.email || '').trim().toLowerCase(),
          };
        }
      } catch {}
    }
    const mergedName = urlRecruiterName || fromStorage.name;
    const mergedEmail = urlRecruiterEmail || fromStorage.email;
    setStoredIdentity({ name: mergedName, email: mergedEmail });
    if (mergedName || mergedEmail) {
      setNoteForm((prev) => ({
        ...prev,
        name: prev.name || mergedName,
        email: prev.email || mergedEmail,
      }));
      setSchedForm((prev) => ({
        ...prev,
        name: prev.name || mergedName,
        email: prev.email || mergedEmail,
      }));
      if (mergedEmail) {
        setCoverLetterEmail((prev) => prev || mergedEmail);
      }
      if (mergedName) {
        setCoverLetterOverrides((prev) => (prev.recruiterName ? prev : { ...prev, recruiterName: mergedName }));
      }
    }
  }, [identityStorageKey, urlRecruiterName, urlRecruiterEmail]);

  const userKnownEmail = String(user?.email || '').trim();
  const userKnownName = String(
    user?.user_metadata?.full_name ||
      user?.user_metadata?.name ||
      user?.name ||
      (userKnownEmail
        ? userKnownEmail
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase())
        : '')
  ).trim();
  const knownName = String(storedIdentity.name || userKnownName || '').trim();
  const knownEmail = String(storedIdentity.email || userKnownEmail || '').trim();
  const hasKnownIdentity = Boolean(knownEmail);

  const [schedDuration, setSchedDuration] = useState(30);
  const [availabilityOwner, setAvailabilityOwner] = useState({
    name: 'Jishnu Nath',
    email: 'jish.nath@cloudbaud.com',
  });
  const [availabilityRules, setAvailabilityRules] = useState(null);
  const [busySlots, setBusySlots] = useState([]);
  const [loadingAvailability, setLoadingAvailability] = useState(true);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDateKey, setSelectedDateKey] = useState('');
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [schedForm, setSchedForm] = useState({
    name: '',
    email: '',
    notes: '',
    website: '', // honeypot
  });
  const [bookedConfirmation, setBookedConfirmation] = useState(null);
  const [schedStatus, setSchedStatus] = useState('idle');
  const [schedError, setSchedError] = useState('');

  // Load role configuration and candidate_profile strictly from CBDC Spoke Supabase (zero hardcoding)
  useEffect(() => {
    if (authLoading) return undefined;
    let active = true;
    const rawSlug = String(roleSlug || '').trim();
    const normalizedSlug = rawSlug.toLowerCase();

    const pickProfile = (profiles, matchedRole) => {
      const list = Array.isArray(profiles) ? profiles : [];
      const targetProfileSlug = String(matchedRole?.candidateProfileSlug || '').toLowerCase();
      return (
        (targetProfileSlug
          ? list.find((p) => String(p.slug || '').toLowerCase() === targetProfileSlug)
          : null) ||
        list[0] ||
        null
      );
    };

    const usePublicJobRead = !user;
    const cachedRoleRows = normalizedSlug
      ? peekSpokeEntitiesCache('job_application', {
          slug: normalizedSlug,
          publicRead: usePublicJobRead,
          limit: 1,
        })
      : null;
    const cachedProfiles = peekSpokeEntitiesCache('candidate_profile', { publicRead: true, limit: 10 });
    const cachedMatch = cachedRoleRows?.[0] || null;
    if (cachedMatch) {
      setRole(cachedMatch);
      setCandidateProfile(pickProfile(cachedProfiles, cachedMatch));
      setLoadError('');
      setLoadingRole(false);
    } else {
      setLoadingRole(true);
      setLoadError('');
    }

    const fetchRole = async () => {
      if (!normalizedSlug) return [];
      const rows = await listSpokeEntities('job_application', {
        slug: normalizedSlug,
        publicRead: usePublicJobRead,
        limit: 1,
      });
      if (Array.isArray(rows) && rows.length > 0) return rows;
      if (rawSlug && rawSlug !== normalizedSlug) {
        return listSpokeEntities('job_application', {
          slug: rawSlug,
          publicRead: usePublicJobRead,
          limit: 1,
        });
      }
      return [];
    };

    Promise.all([
      fetchRole(),
      listSpokeEntities('candidate_profile', { publicRead: true, limit: 10 }).catch(() => []),
    ])
      .then(([rows, profileRows]) => {
        if (!active) return;
        const matched = (Array.isArray(rows) ? rows[0] : null) || null;
        setCandidateProfile(pickProfile(profileRows, matched));

        if (!matched) {
          setRole(null);
          setLoadError(`Workspace "${roleSlug}" was not found in Supabase.`);
        } else {
          setRole(matched);
          setNoteForm((prev) => ({ ...prev, company: prev.company || matched.company || '' }));
        }
      })
      .catch((err) => {
        if (!active) return;
        if (!cachedMatch) {
          setRole(null);
          setLoadError(err?.message || 'Failed to load recruiter workspace from Supabase.');
        }
      })
      .finally(() => {
        if (active) setLoadingRole(false);
      });
    return () => {
      active = false;
    };
  }, [roleSlug, user?.id, authLoading]);

  useEffect(() => {
    setJdDraft(String(role?.jobDescription || ''));
    setJdHtmlDraft(String(role?.jobDescriptionHtml || ''));
    setJdUrlDraft(String(role?.jobDescriptionUrl || ''));
    setJdSavedMsg('');
    setJdSaveError('');
    setJdLastSavedAt('');

    const fmt = String(role?.jobDescriptionFormat || '').toLowerCase();
    const fname = String(role?.jobDescriptionFilename || '').toLowerCase();
    const mime = String(role?.jobDescriptionMimeType || '').toLowerCase();
    if (fmt === 'pdf' || mime.includes('pdf') || fname.endsWith('.pdf')) {
      setJdDefaultMode('pdf');
    } else if (fmt === 'markdown' || fname.endsWith('.md')) {
      setJdDefaultMode('markdown');
    } else if (fmt === 'html' || fname.endsWith('.html') || fname.endsWith('.htm')) {
      setJdDefaultMode('html');
    } else {
      setJdDefaultMode('word');
    }
  }, [
    role?.id,
    role?.jobDescription,
    role?.jobDescriptionHtml,
    role?.jobDescriptionUrl,
    role?.jobDescriptionFormat,
    role?.jobDescriptionFilename,
    role?.jobDescriptionMimeType,
  ]);

  useEffect(() => {
    if (activeTab === 'alignment' && alignmentSection === 'job-description') {
      setRightDocSource('jd');
    } else {
      setRightDocSource('resume');
    }
  }, [roleSlug, activeTab, alignmentSection]);

  const isJdBladeForAutoSave = activeTab === 'alignment' && alignmentSection === 'job-description';
  const jdDirty = Boolean(
    role?.id &&
      (jdDraft !== String(role?.jobDescription || '') ||
        jdHtmlDraft !== String(role?.jobDescriptionHtml || '') ||
        jdUrlDraft !== String(role?.jobDescriptionUrl || ''))
  );

  useEffect(() => {
    if (!isInternalAdmin || !jdAutoSave || !isJdBladeForAutoSave || !jdDirty || !role?.id || uploadingJd) {
      return undefined;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      setSavingJd(true);
      setJdSaveError('');
      try {
        const nextJobDescription = jdDraft;
        const nextJobDescriptionHtml = jdHtmlDraft;
        const nextJobDescriptionUrl = jdUrlDraft.trim();
        const updated = await updateSpokeEntity(role.id, 'job_application', {
          jobDescription: nextJobDescription,
          jobDescriptionHtml: nextJobDescriptionHtml,
          jobDescriptionUrl: nextJobDescriptionUrl,
        });
        if (!alive) return;
        setRole((prev) => ({
          ...(prev || {}),
          ...(updated || {}),
          jobDescription: nextJobDescription,
          jobDescriptionHtml: nextJobDescriptionHtml,
          jobDescriptionUrl: nextJobDescriptionUrl,
        }));
        const ts = new Date().toLocaleTimeString(undefined, {
          hour: 'numeric',
          minute: '2-digit',
          second: '2-digit',
          timeZoneName: 'short',
        });
        setJdLastSavedAt(`Auto-saved ${ts}`);
      } catch (err) {
        if (!alive) return;
        setJdSaveError(err?.message || 'Auto-save failed.');
      } finally {
        if (alive) setSavingJd(false);
      }
    }, 900);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [
    isInternalAdmin,
    jdAutoSave,
    isJdBladeForAutoSave,
    jdDirty,
    role?.id,
    uploadingJd,
    jdDraft,
    jdHtmlDraft,
    jdUrlDraft,
  ]);

  // Drag handler for vertical split divider
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e) => {
      if (!splitRef.current) return;
      const rect = splitRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPct(Math.max(30, Math.min(75, pct)));
    };
    const onUp = () => setDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging]);

  // Prevent search engine indexing of this unlisted recruiter room
  useEffect(() => {
    const prevTitle = document.title;
    if (role) {
      document.title = `Jishnu Nath — ${role.roleTitle} (${role.company}) | CloudBaud Workspace`;
    }

    let metaRobots = document.querySelector('meta[name="robots"]');
    let created = false;
    if (!metaRobots) {
      metaRobots = document.createElement('meta');
      metaRobots.setAttribute('name', 'robots');
      document.head.appendChild(metaRobots);
      created = true;
    }
    const prevContent = metaRobots.getAttribute('content');
    metaRobots.setAttribute('content', 'noindex, nofollow');

    return () => {
      document.title = prevTitle;
      if (created) {
        metaRobots.remove();
      } else if (prevContent !== null) {
        metaRobots.setAttribute('content', prevContent);
      } else {
        metaRobots.removeAttribute('content');
      }
    };
  }, [role]);

  // Load workspace owner's booking availability & sanitized busy slots from CBDC Spoke
  useEffect(() => {
    if (!roleSlug) return;
    let active = true;
    setLoadingAvailability(true);
    fetch(`/api/entities?kind=workspace_availability&workspace=${encodeURIComponent(roleSlug)}`, {
      credentials: 'omit',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active || !payload?.ok) return;
        if (payload.owner?.email) {
          setAvailabilityOwner({
            name: payload.owner.name || 'Workspace Owner',
            email: payload.owner.email,
          });
        }
        setAvailabilityRules(payload.availability || null);
        setBusySlots(Array.isArray(payload.busySlots) ? payload.busySlots : []);
      })
      .catch(() => {
        if (!active) return;
        setAvailabilityRules({
          timezone: 'America/Los_Angeles',
          working_days: [1, 2, 3, 4, 5],
          start_hour: 9,
          end_hour: 17,
          slot_increment_minutes: 30,
          buffer_minutes: 0,
          min_notice_hours: 2,
          window_days: 21,
        });
      })
      .finally(() => {
        if (active) setLoadingAvailability(false);
      });
    return () => {
      active = false;
    };
  }, [roleSlug]);

  const slotsByDate = useMemo(
    () => computeSlotsByLocalDate(availabilityRules, busySlots, schedDuration),
    [availabilityRules, busySlots, schedDuration]
  );

  const availableDateKeys = useMemo(() => Object.keys(slotsByDate).sort(), [slotsByDate]);

  const liveAvailabilitySummary = useMemo(
    () => buildLiveAvailabilitySummary(availableDateKeys, slotsByDate),
    [availableDateKeys, slotsByDate]
  );

  // Auto-select earliest available day when availability loads or duration changes
  useEffect(() => {
    if (availableDateKeys.length === 0) {
      setSelectedDateKey('');
      setSelectedSlot(null);
      return;
    }
    if (!selectedDateKey || !slotsByDate[selectedDateKey]?.length) {
      const firstKey = availableDateKeys[0];
      setSelectedDateKey(firstKey);
      setSelectedSlot(null);
      const [y, m] = firstKey.split('-').map(Number);
      if (y && m) {
        setCalendarMonth(new Date(y, m - 1, 1));
      }
    }
  }, [availableDateKeys, selectedDateKey, slotsByDate]);

  // Internal admin only: load linked Sales Pipeline deal (NEVER fetched or rendered for recruiters)
  useEffect(() => {
    if (!isInternalAdmin || !roleSlug) {
      setLinkedDeal(null);
      return;
    }
    let active = true;
    listSpokeEntities('deal', { limit: 100 })
      .then((rows) => {
        if (!active || !Array.isArray(rows)) return;
        const match = rows.find(
          (d) =>
            String(d.workspace_slug || '').toLowerCase() === String(roleSlug).toLowerCase() ||
            String(d.slug || '').toLowerCase() === `deal-${String(roleSlug).toLowerCase()}`
        );
        setLinkedDeal(match || null);
      })
      .catch(() => {
        if (active) setLinkedDeal(null);
      });
    return () => {
      active = false;
    };
  }, [isInternalAdmin, roleSlug]);

  const cl = resolveCoverLetterParams({
    role,
    searchParams,
    overrides: coverLetterOverrides,
  });

  const inviteModalInitialParams = useMemo(
    () => ({
      roleTitle: cl.roleTitle,
      company: cl.company,
      recruiterName: cl.recruiterName,
      recruiterEmail: coverLetterEmail || storedIdentity.email || '',
      rawDate: cl.rawDate,
      dateLabel: cl.dateLabel,
    }),
    [cl.roleTitle, cl.company, cl.recruiterName, cl.rawDate, cl.dateLabel, coverLetterEmail, storedIdentity.email]
  );

  if (loadingRole) {
    return (
      <div className="w-full py-24 flex flex-col items-center justify-center gap-3 text-slate-300">
        <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
        <p className="text-sm">Loading candidate workspace from Supabase...</p>
      </div>
    );
  }

  if (!role) {
    const isRestricted = /access denied|restricted|403/i.test(loadError);
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center space-y-3 text-slate-200">
        <h1 className="text-xl font-bold text-white">
          {isRestricted ? 'Access Restricted' : 'Candidate Workspace Not Found'}
        </h1>
        <p className="text-sm text-slate-400">{loadError || 'This workspace link is invalid or archived.'}</p>
      </div>
    );
  }

  const handleSaveJobDescription = async (overridePayload = null) => {
    if (!isInternalAdmin || !role?.id || savingJd) return;
    setSavingJd(true);
    setJdSaveError('');
    setJdSavedMsg('');
    try {
      const nextJobDescription = String(overridePayload?.text ?? jdDraft).trim();
      const nextJobDescriptionHtml = String(overridePayload?.html ?? jdHtmlDraft);
      const nextJobDescriptionUrl = jdUrlDraft.trim();
      const updated = await updateSpokeEntity(role.id, 'job_application', {
        jobDescription: nextJobDescription,
        jobDescriptionHtml: nextJobDescriptionHtml,
        jobDescriptionUrl: nextJobDescriptionUrl,
      });
      setRole((prev) => ({
        ...(prev || {}),
        ...(updated || {}),
        jobDescription: nextJobDescription,
        jobDescriptionHtml: nextJobDescriptionHtml,
        jobDescriptionUrl: nextJobDescriptionUrl,
      }));
      const ts = new Date().toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        timeZoneName: 'short',
      });
      setJdLastSavedAt(`Saved ${ts}`);
      setJdSavedMsg('Saved to Supabase');
      setTimeout(() => setJdSavedMsg(''), 2500);
    } catch (err) {
      setJdSaveError(err?.message || 'Failed to save job description to Supabase.');
    } finally {
      setSavingJd(false);
    }
  };

  const handleUploadJdFile = async (file) => {
    if (!isInternalAdmin || !role?.id || uploadingJd || !file) return;
    if (file.size > MAX_JD_FILE_BYTES) {
      setJdSaveError('File exceeds 4.5 MB upload limit. Please compress or paste into the editor directly.');
      return;
    }

    setUploadingJd(true);
    setJdSaveError('');
    setJdSavedMsg('');
    try {
      setJdUploadStage(`Extracting formatting & text from ${file.name}...`);
      const rich = await extractRichJdFromFile(file).catch(() => ({
        text: '',
        html: '',
        markdown: '',
        format: 'text',
      }));
      const extractedText = rich.text || '';
      const extractedHtml = rich.html || '';
      const sourceFormat = rich.format || 'text';
      const extractedFont = rich.fontFamily || '';

      setJdUploadStage('Uploading to Supabase Storage...');
      const { item, fileUrl, filename } = await uploadJobDescriptionFile({
        entityId: role.id,
        roleSlug: role.slug,
        file,
        extractedText,
        extractedHtml,
        sourceFormat,
        fontFamily: extractedFont,
        jobDescriptionUrl: jdUrlDraft.trim() || undefined,
      });

      const nextContentType = String(file.type || item?.jobDescriptionMimeType || '').toLowerCase();
      const isPdfFile = nextContentType.includes('pdf') || /\.pdf$/i.test(String(filename || file.name || ''));

      setRole((prev) => ({
        ...(prev || {}),
        ...(item || {}),
        jobDescriptionFileUrl: fileUrl || item?.jobDescriptionFileUrl,
        jobDescriptionFilename: filename || item?.jobDescriptionFilename || file.name,
        jobDescriptionMimeType: item?.jobDescriptionMimeType || nextContentType,
        jobDescriptionUploadedAt: item?.jobDescriptionUploadedAt || new Date().toISOString(),
        jobDescriptionFormat: item?.jobDescriptionFormat || sourceFormat,
        ...(extractedFont ? { jobDescriptionFontFamily: item?.jobDescriptionFontFamily || extractedFont } : {}),
        ...(extractedText ? { jobDescription: extractedText } : {}),
        ...(extractedHtml ? { jobDescriptionHtml: extractedHtml } : {}),
      }));
      if (extractedText) setJdDraft(extractedText);
      if (extractedHtml) setJdHtmlDraft(extractedHtml);

      const nextMode = isPdfFile
        ? 'pdf'
        : sourceFormat === 'markdown'
          ? 'markdown'
          : sourceFormat === 'html'
            ? 'html'
            : 'word';
      setJdDefaultMode(nextMode);
      setRightDocSource('jd');
      if (isPdfFile) setPdfPage(1);

      const ts = new Date().toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        timeZoneName: 'short',
      });
      setJdLastSavedAt(`Uploaded ${ts}`);
      setJdSavedMsg(
        extractedText
          ? `Uploaded ${filename || file.name} & loaded in ${nextMode.toUpperCase()} editor`
          : `Uploaded ${filename || file.name} to Supabase Storage`
      );
      setTimeout(() => setJdSavedMsg(''), 3500);
    } catch (err) {
      setJdSaveError(err?.message || 'Failed to upload job description file.');
    } finally {
      setUploadingJd(false);
      setJdUploadStage('');
      setJdDragActive(false);
      if (jdFileInputRef.current) {
        jdFileInputRef.current.value = '';
      }
    }
  };

  const isJdBlade = activeTab === 'alignment' && alignmentSection === 'job-description';
  const showingJdEditorInRightPane = isJdBlade && rightDocSource === 'jd';
  const activePdfUrl = role.resumeUrl;
  const jdUploadedAtLabel = (() => {
    if (!role.jobDescriptionUploadedAt) return '';
    try {
      return new Date(role.jobDescriptionUploadedAt).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZoneName: 'short',
      });
    } catch {
      return '';
    }
  })();

  const advanceDealToDevelop = async () => {
    if (!isInternalAdmin || !linkedDeal || linkedDeal.stage === 'develop' || advancingDeal) return;
    setAdvancingDeal(true);
    try {
      const updated = await updateSpokeEntity(linkedDeal.id, 'deal', {
        ...linkedDeal,
        stage: 'develop',
        stage_label: 'Develop',
        nav_path: '/sales-marketing/sales/pipeline/develop',
        invitation_sent_at: new Date().toISOString(),
      });
      setLinkedDeal((prev) => ({
        ...(prev || {}),
        ...(updated || {}),
        stage: 'develop',
        stage_label: 'Develop',
      }));
    } catch {
      // non-blocking
    } finally {
      setAdvancingDeal(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
      // When admin copies the invitation link, automatically advance Qualified Prospect -> Develop in Sales Pipeline
      if (isInternalAdmin && linkedDeal && linkedDeal.stage === 'qualify') {
        void advanceDealToDevelop();
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const submitToEndpoint = async (payload) => {
    const res = await fetch('/api/recruiter-note', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  };

  const recordWorkspaceActivity = async (eventType, payload = {}) => {
    if (!roleSlug || !eventType) return;
    try {
      const {
        data: { session },
      } = await supabaseHub.auth.getSession();
      await fetch('/api/entities', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          'X-Synolic-Workspace': roleSlug,
          ...getViewAsHeaders(),
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          kind: 'record_workspace_activity',
          workspace_slug: roleSlug,
          event_type: eventType,
          payload,
        }),
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('synolic:workspace-timeline-updated', { detail: { workspace: roleSlug } }));
      }
    } catch {
      // non-blocking
    }
  };

  const persistRecruiterIdentity = async ({ name, email, source = 'Recruiter Workspace', syncCrm = true }) => {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanName && !cleanEmail) return;

    const nextIdentity = {
      name: cleanName || storedIdentity.name || knownName || '',
      email: cleanEmail || storedIdentity.email || '',
    };
    setStoredIdentity(nextIdentity);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(identityStorageKey, JSON.stringify(nextIdentity));
      } catch {}
    }
    setNoteForm((prev) => ({
      ...prev,
      name: nextIdentity.name || prev.name,
      email: nextIdentity.email || prev.email,
    }));
    setSchedForm((prev) => ({
      ...prev,
      name: nextIdentity.name || prev.name,
      email: nextIdentity.email || prev.email,
    }));
    setEditingIdentity(false);

    const cleanCompany = String(role?.company || '').trim();
    const alreadySynced =
      lastSyncedCrmRef.current.workspace === roleSlug &&
      lastSyncedCrmRef.current.name === cleanName &&
      lastSyncedCrmRef.current.email === cleanEmail &&
      lastSyncedCrmRef.current.company === cleanCompany;

    if (syncCrm && roleSlug && (cleanName || cleanEmail) && !alreadySynced) {
      try {
        const {
          data: { session },
        } = await supabaseHub.auth.getSession();
        const res = await fetch('/api/entities', {
          method: 'POST',
          credentials: 'omit',
          headers: {
            'Content-Type': 'application/json',
            'X-Synolic-Workspace': roleSlug,
            ...getViewAsHeaders(),
            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
          },
          body: JSON.stringify({
            kind: 'upsert_recruiter_contact',
            workspace_slug: roleSlug,
            full_name: cleanName,
            email: cleanEmail,
            company: cleanCompany,
            source,
          }),
        });
        const resJson = res.ok ? await res.json().catch(() => null) : null;
        if (res.ok) {
          lastSyncedCrmRef.current = {
            workspace: roleSlug,
            name: cleanName,
            email: cleanEmail,
            company: cleanCompany,
          };
        }
        if (resJson?.changed && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('synolic:workspace-timeline-updated', { detail: { workspace: roleSlug } }));
        }
      } catch {
        // non-blocking
      }
    }
  };

  const handleSaveSkillComment = async (item) => {
    if (!item?.id || !roleSlug) return;
    const draft = skillCommentDrafts[item.id] || {};
    const commentText = String(draft.comment || '').trim();
    const authorName = (hasKnownIdentity && !editingIdentity ? knownName : draft.name || knownName).trim();
    const authorEmail = (hasKnownIdentity && !editingIdentity ? knownEmail : draft.email || knownEmail).trim();
    if (!commentText) {
      setSkillCommentError('Please write a comment before posting.');
      return;
    }
    if (!authorName && !authorEmail) {
      setSkillCommentError('Please enter your name or email once to post a comment.');
      return;
    }
    setSavingSkillCommentId(item.id);
    setSkillCommentError('');
    try {
      const {
        data: { session },
      } = await supabaseHub.auth.getSession();
      const res = await fetch('/api/entities', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          'X-Synolic-Workspace': roleSlug,
          ...getViewAsHeaders(),
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          kind: 'alignment_comment',
          workspace_slug: roleSlug,
          requirement_id: item.id,
          requirement_title: item.requirement,
          author_name: authorName,
          author_email: authorEmail,
          company: role?.company || '',
          comment: commentText,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok || !json.item) {
        throw new Error(json.error || 'Could not save comment right now.');
      }
      setAlignmentComments((prev) => [...prev, json.item]);
      setSkillCommentDrafts((prev) => ({ ...prev, [item.id]: { ...draft, comment: '' } }));
      if (authorName || authorEmail) {
        void persistRecruiterIdentity({
          name: authorName,
          email: authorEmail,
          source: 'Alignment Snapshot Comment',
          syncCrm: false,
        });
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('synolic:workspace-timeline-updated', { detail: { workspace: roleSlug } }));
      }
    } catch (err) {
      setSkillCommentError(err?.message || 'Could not save comment right now.');
    } finally {
      setSavingSkillCommentId('');
    }
  };

  const handleNoteSubmit = async (e) => {
    e.preventDefault();
    const effectiveSenderName = (hasKnownIdentity && !editingIdentity ? knownName : noteForm.name).trim();
    const effectiveSenderEmail = (hasKnownIdentity && !editingIdentity ? knownEmail : noteForm.email).trim();
    if (!effectiveSenderName || !effectiveSenderEmail) {
      setNoteStatus('error');
      setNoteError('Please provide your name and work email.');
      return;
    }
    setNoteStatus('submitting');
    setNoteError('');
    try {
      await submitToEndpoint({
        roleSlug: role.slug,
        roleTitle: `${role.roleTitle} — ${role.company}`,
        name: effectiveSenderName,
        email: effectiveSenderEmail,
        company: noteForm.company,
        topic: noteForm.topic,
        message: noteForm.message,
        website: noteForm.website,
      });
      setNoteStatus('sent');
      void persistRecruiterIdentity({
        name: effectiveSenderName,
        email: effectiveSenderEmail,
        source: 'Q&A Note Form',
        syncCrm: true,
      });
      void recordWorkspaceActivity('recruiter.note_submitted', {
        contact_name: effectiveSenderName,
        topic: noteForm.topic,
      });
    } catch (err) {
      setNoteStatus('error');
      setNoteError(err.message || 'Could not send note right now.');
    }
  };

  const handleScheduleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedSlot) {
      setSchedStatus('error');
      setSchedError('Please choose an available time slot first.');
      return;
    }
    const attendeeName = (hasKnownIdentity ? knownName : schedForm.name).trim();
    const attendeeEmail = (hasKnownIdentity ? knownEmail : schedForm.email).trim();
    if (!attendeeName || !attendeeEmail) {
      setSchedStatus('error');
      setSchedError('Please provide your name and work email.');
      return;
    }

    setSchedStatus('submitting');
    setSchedError('');
    const formattedWindow = formatSlotWithZone(selectedSlot.start, selectedSlot.end);
    const durationMeta = DURATION_OPTIONS.find((d) => d.minutes === schedDuration) || DURATION_OPTIONS[1];
    try {
      await BookingService.createBooking({
        name: attendeeName,
        email: attendeeEmail,
        notes: schedForm.notes,
        startTime: selectedSlot.start.toISOString(),
        endTime: selectedSlot.end.toISOString(),
        ownerEmail: availabilityOwner.email,
        workspaceSlug: role.slug,
        durationMinutes: schedDuration,
        title: `${role.company} — ${role.roleTitle} (${durationMeta.label})`,
      });

      // Notify workspace owner via email endpoint (best-effort)
      try {
        await submitToEndpoint({
          roleSlug: role.slug,
          roleTitle: `${role.roleTitle} — ${role.company}`,
          name: attendeeName,
          email: attendeeEmail,
          company: role.company,
          ownerEmail: availabilityOwner.email,
          topic: `Interview Booked: ${durationMeta.title}`,
          preferredTime: formattedWindow,
          message: schedForm.notes || `Booked ${durationMeta.title} for ${formattedWindow}`,
          website: schedForm.website,
        });
      } catch {
        // Booking is already persisted in CBDC-SPOKE saas.entities; email notification is best-effort
      }

      setBusySlots((prev) => [
        ...prev,
        {
          start_time: selectedSlot.start.toISOString(),
          end_time: selectedSlot.end.toISOString(),
        },
      ]);
      setBookedConfirmation({
        formattedWindow,
        durationLabel: durationMeta.title,
        attendeeEmail,
        ownerName: availabilityOwner.name,
        ownerEmail: availabilityOwner.email,
      });
      setSelectedSlot(null);
      setSchedForm((prev) => ({ ...prev, notes: '' }));
      setSchedStatus('sent');
      void persistRecruiterIdentity({
        name: attendeeName,
        email: attendeeEmail,
        source: 'Schedule Interview',
        syncCrm: true,
      });
      void recordWorkspaceActivity('calendar.booking_created', {
        contact_name: attendeeName,
        topic: durationMeta.title,
      });
    } catch (err) {
      setSchedStatus('error');
      setSchedError(err.message || 'Could not confirm your booking right now.');
    }
  };

  const mailtoFallback = `mailto:jish.nath@cloudbaud.com?subject=${encodeURIComponent(
    `${role.company} — ${role.roleTitle} | Follow-up`
  )}`;

  // Parameterized Cover Letter state (shared between Left Form View & Right Doc Preview; profile hydrated from Supabase)
  const effectiveProfile = { ...(candidateProfile || {}), ...profileDraft };
  const hasProfileDraft = Object.keys(profileDraft).length > 0;

  const handleSaveProfileToSupabase = async () => {
    if (!isInternalAdmin || !candidateProfile?.id || savingProfile) return;
    setSavingProfile(true);
    setProfileSaveError('');
    setProfileSavedMsg('');
    try {
      const { id, slug, entity_type, created_at, updated_at, ...dataFields } = effectiveProfile;
      const updated = await updateSpokeEntity(candidateProfile.id, 'candidate_profile', dataFields);
      setCandidateProfile((prev) => ({ ...(prev || {}), ...(updated || dataFields) }));
      setProfileDraft({});
      setProfileSavedMsg('Saved to Supabase');
      setTimeout(() => setProfileSavedMsg(''), 2500);
    } catch (err) {
      setProfileSaveError(err?.message || 'Failed to save candidate profile to Supabase.');
    } finally {
      setSavingProfile(false);
    }
  };

  const clCanonicalOrigin =
    effectiveProfile?.canonical_origin || (typeof window !== 'undefined' ? window.location?.origin : '');
  const clRoleReLine = cl.company ? `${cl.roleTitle} · ${cl.company}` : cl.roleTitle;
  const clDefaultBody = buildCoverLetterParagraphs({
    roleTitle: cl.roleTitle,
    company: cl.company,
    role,
    includeWorkspaceIntro: false,
  }).join('\n\n');
  const clEffectiveBody = coverLetterBody !== null ? coverLetterBody : clDefaultBody;
  const clEffectiveParagraphs = String(clEffectiveBody || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const clDefaultSubject = buildCoverLetterSubject({
    profile: effectiveProfile,
    roleTitle: cl.roleTitle,
    company: cl.company,
  });
  const clEffectiveSubject = coverLetterSubject !== null ? coverLetterSubject : clDefaultSubject;
  const clPersonalizedUrl = buildPersonalizedWorkspaceUrl({
    origin: clCanonicalOrigin,
    roleSlug: role.slug,
    role,
    profile: effectiveProfile,
    recruiterName: cl.recruiterName,
    recruiterEmail: coverLetterEmail,
    roleTitle: cl.roleTitle,
    company: cl.company,
    date: cl.rawDate && cl.rawDate !== getTodayIsoDate() ? cl.rawDate : '',
    tab: 'alignment',
    section: 'cover-letter',
  });

  const handleCopyPersonalizedCoverLink = async () => {
    try {
      await navigator.clipboard.writeText(clPersonalizedUrl);
      setCopiedCoverLink(true);
      setTimeout(() => setCopiedCoverLink(false), 2000);
      if (cl.recruiterName || coverLetterEmail) {
        void persistRecruiterIdentity({
          name: cl.recruiterName,
          email: coverLetterEmail,
          source: 'Cover Letter Link',
          syncCrm: true,
        });
      }
      void recordWorkspaceActivity('job_application.cover_letter_updated', {
        recipient_name: cl.recruiterName.trim() || coverLetterEmail.trim() || 'Personalized link copied',
      });
      if (isInternalAdmin && linkedDeal && linkedDeal.stage === 'qualify') {
        void advanceDealToDevelop();
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyCoverLetterHtml = async () => {
    const html = buildCoverLetterEmailHtml({
      role,
      profile: effectiveProfile,
      roleTitle: cl.roleTitle,
      company: cl.company,
      recruiterName: cl.recruiterName,
      bodyText: clEffectiveBody,
      workspaceUrl: clPersonalizedUrl,
      assetOrigin: clCanonicalOrigin,
      dateLabel: cl.dateLabel,
    });
    const text = buildCoverLetterPlainText({
      profile: effectiveProfile,
      roleTitle: cl.roleTitle,
      company: cl.company,
      recruiterName: cl.recruiterName,
      bodyText: clEffectiveBody,
      workspaceUrl: clPersonalizedUrl,
      dateLabel: cl.dateLabel,
    });
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([text], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(text);
      }
      setCopiedCoverHtml(true);
      setTimeout(() => setCopiedCoverHtml(false), 2000);
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedCoverHtml(true);
        setTimeout(() => setCopiedCoverHtml(false), 2000);
      } catch {
        // ignore clipboard errors
      }
    }
  };

  const handlePrintCoverLetterDoc = () => {
    const assetOrigin =
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : clCanonicalOrigin;
    const html = buildCoverLetterEmailHtml({
      role,
      profile: effectiveProfile,
      roleTitle: cl.roleTitle,
      company: cl.company,
      recruiterName: cl.recruiterName,
      bodyText: clEffectiveBody,
      workspaceUrl: clPersonalizedUrl,
      assetOrigin,
      dateLabel: cl.dateLabel,
    });
    const win = window.open('', '_blank', 'width=860,height=1050');
    if (!win) return;
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => {
      try {
        win.print();
      } catch {
        // ignore print errors
      }
    }, 350);
  };

  const handleSendCoverLetterFromForm = async (e) => {
    e.preventDefault();
    const to = coverLetterEmail.trim();
    if (!to || !to.includes('@')) {
      setCoverLetterError('Please enter a valid recruiter email address.');
      return;
    }
    clearCoverLetterPollTimers();
    setCoverLetterSending(true);
    setCoverLetterError('');
    setCoverLetterSent(null);
    try {
      const {
        data: { session },
      } = await supabaseHub.auth.getSession();
      if (!session?.access_token) {
        throw new Error('Your Hub session has expired. Please sign in again to send email.');
      }
      const { attachments, headshotSrc, qrSrc, curveSrc } = await buildInlineCoverLetterAttachments(effectiveProfile, role);
      const html = buildCoverLetterEmailHtml({
        role,
        profile: effectiveProfile,
        roleTitle: cl.roleTitle,
        company: cl.company,
        recruiterName: cl.recruiterName,
        bodyText: clEffectiveBody,
        workspaceUrl: clPersonalizedUrl,
        assetOrigin: clCanonicalOrigin,
        headshotSrcOverride: headshotSrc,
        qrSrcOverride: qrSrc,
        curveSrcOverride: curveSrc,
        dateLabel: cl.dateLabel,
      });
      const text = buildCoverLetterPlainText({
        profile: effectiveProfile,
        roleTitle: cl.roleTitle,
        company: cl.company,
        recruiterName: cl.recruiterName,
        bodyText: clEffectiveBody,
        workspaceUrl: clPersonalizedUrl,
        dateLabel: cl.dateLabel,
      });
      const finalSubject = clEffectiveSubject.trim() || clDefaultSubject;
      const ccList = to.toLowerCase() === 'jish.nath@cloudbaud.com' ? [] : ['jish.nath@cloudbaud.com'];
      const res = await fetch('/api/emails', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'send',
          from: effectiveProfile?.default_from || effectiveProfile?.email || undefined,
          to: [to],
          ...(ccList.length ? { cc: ccList } : {}),
          subject: finalSubject,
          text,
          html,
          ...(attachments.length ? { attachments } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || `Failed to send cover letter (HTTP ${res.status})`);
      }
      const initialDescriptor = describeResendDeliveryStatus('sent');
      const initialSent = {
        id: json.id || null,
        to,
        cc: ccList,
        recipientName: cl.recruiterName.trim(),
        from: json.from || effectiveProfile?.default_from || effectiveProfile?.email || '',
        subject: finalSubject,
        sentAt: formatTimeWithZoneShort(new Date()),
        attachmentCount: attachments.length,
        lastEvent: 'sent',
        ...initialDescriptor,
        checkedAt: null,
        checking: Boolean(json.id),
        checkError: '',
      };
      setCoverLetterSent(initialSent);
      if (json.id) {
        const t1 = setTimeout(async () => {
          const d1 = await refreshCoverLetterDeliveryStatus(json.id);
          if (d1?.isTerminal) return;
          const t2 = setTimeout(() => {
            void refreshCoverLetterDeliveryStatus(json.id);
          }, 5500);
          coverLetterPollTimersRef.current.push(t2);
        }, 2500);
        coverLetterPollTimersRef.current.push(t1);
      }
      void persistRecruiterIdentity({
        name: cl.recruiterName,
        email: to,
        source: 'Cover Letter Email',
        syncCrm: true,
      });
      void recordWorkspaceActivity('recruiter.invite_sent', {
        recipient_name: cl.recruiterName.trim() || to,
      });
      if (isInternalAdmin && linkedDeal && linkedDeal.stage === 'qualify') {
        void advanceDealToDevelop();
      }
    } catch (err) {
      setCoverLetterError(err?.message || 'Could not send email right now.');
    } finally {
      setCoverLetterSending(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col w-full text-slate-100 selection:bg-violet-500/30">
      {/* Single Compact Document Header Bar (L3 navigation stays strictly in the Left Rail) */}
      <div
        className="min-h-9 py-1 sm:py-0 sm:h-10 px-3 border-b flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-3 shrink-0"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
      >
        <div className="w-full sm:w-auto sm:flex-1 flex items-center gap-2 sm:gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-300 truncate min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-violet-300 shrink-0" />
            <strong className="text-white shrink-0">Jishnu Nath</strong>
            <span className="text-slate-500 shrink-0">&bull;</span>
            <strong className="text-violet-300 shrink-0">{role.company}</strong>
            <span className="text-slate-400 truncate">({role.roleTitle})</span>
          </span>
          <span className="h-4 w-px bg-white/10 hidden lg:inline-block shrink-0" />
          <div className="hidden lg:flex items-center gap-1.5 text-xs text-slate-300 min-w-0">
            <FileText className="w-3.5 h-3.5 text-violet-400 shrink-0" />
            <span className="truncate max-w-56 font-medium">{role.resumeFilename}</span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/25 text-[10px] font-medium text-emerald-300 shrink-0">
              <FileCheck2 className="w-3 h-3" />
              PDF &bull; 2p &bull; ATS
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={role.resumeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-300 transition whitespace-nowrap"
            title="Open PDF in full screen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Full Screen</span>
          </a>
          {isInternalAdmin && (
            <button
              type="button"
              onClick={() => setInviteModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-purple-400/40 bg-[#381850] hover:bg-[#4a2068] text-xs font-semibold text-purple-100 transition cursor-pointer whitespace-nowrap"
              title="Send your branded Page-1 Cover Letter email invitation to a recruiter"
            >
              <Mail className="w-3.5 h-3.5 text-purple-200" />
              <span className="hidden sm:inline">Invite Recruiter</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-md border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-300 transition cursor-pointer whitespace-nowrap"
            title={copiedLink ? 'Copied' : isInternalAdmin && linkedDeal?.stage === 'qualify' ? 'Copy Invite Link' : 'Copy Link'}
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">
              {copiedLink ? 'Copied' : isInternalAdmin && linkedDeal?.stage === 'qualify' ? 'Copy Invite Link' : 'Copy Link'}
            </span>
          </button>
          <a
            href={role.resumeUrl}
            download={role.resumeFilename}
            onClick={() => void recordWorkspaceActivity('resume.downloaded', { detail: role.resumeFilename })}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-md bg-[#5b21b6] hover:bg-[#4c1d95] text-white font-semibold text-xs transition whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </a>
        </div>
      </div>

      {/* Mobile-only Segmented Switcher between Workbench and Document Preview */}
      <div
        className="lg:hidden flex items-center gap-1.5 px-3 py-1.5 border-b shrink-0"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
      >
        <button
          type="button"
          onClick={() => setMobilePane('workbench')}
          className="flex-1 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer"
          style={
            mobilePane === 'workbench'
              ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
              : { color: 'var(--text-muted)' }
          }
        >
          Role & Details
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('preview')}
          className="flex-1 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer"
          style={
            mobilePane === 'preview'
              ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
              : { color: 'var(--text-muted)' }
          }
        >
          {isCoverLetterView
            ? 'Cover Letter Preview'
            : showingJdEditorInRightPane
              ? 'JD Document'
              : 'Resume PDF'}
        </button>
      </div>

      {/* 2-Panel Vertical Split Editor: Left = Workbench | Right = Word/PDF Viewer + Ribbon */}
      <div
        ref={splitRef}
        className={`flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden ${dragging ? 'select-none cursor-col-resize' : ''}`}
      >
        {/* LEFT EDITOR PANEL: Role Alignment, Q&A & Scheduling Workbench */}
        <section
          className={`relative z-10 ${
            mobilePane === 'workbench' ? 'flex' : 'hidden'
          } lg:flex flex-1 lg:flex-none flex-col min-w-0 min-h-0 overflow-hidden border-b lg:border-b-0`}
          style={{
            ...(isDesktopLg ? { flexBasis: `${leftPct}%`, flexGrow: 0, flexShrink: 0 } : {}),
            borderColor: 'var(--border)',
            background: 'var(--bg-primary)',
          }}
        >

          {/* Left Panel Scrollable Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
            {/* TAB 1: Role Alignment & Bio driven by L4 (?section=job-description|resume|snapshot) */}
            {activeTab === 'alignment' && (
              <>
                {/* L4 SECTION 1: JOB DESCRIPTION */}
                {alignmentSection === 'job-description' && (
                  <>
                    <div
                      className="rounded-xl border p-4 sm:p-5 space-y-3"
                      style={{
                        background: 'var(--bg-surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div
                            className="inline-flex items-center gap-1.5 text-xs font-medium"
                            style={{ color: 'var(--accent)' }}
                          >
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {role.company} &bull; {role.department || 'Job Description'}
                            </span>
                          </div>
                          <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                            {role.roleTitle || role.name}
                          </h1>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          {role.jobDescriptionUrl && (
                            <a
                              href={role.jobDescriptionUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition hover:opacity-85"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-secondary)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Source Posting</span>
                            </a>
                          )}
                          {isInternalAdmin && (
                            <>
                              <input
                                ref={jdFileInputRef}
                                type="file"
                                accept={JD_ACCEPTED_EXTENSIONS}
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f) void handleUploadJdFile(f);
                                }}
                              />
                              <button
                                type="button"
                                disabled={uploadingJd}
                                onClick={() => jdFileInputRef.current?.click()}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer hover:opacity-90 disabled:opacity-60"
                                style={{
                                  background: 'var(--accent)',
                                  color: 'var(--accent-fg, #ffffff)',
                                }}
                              >
                                {uploadingJd ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Upload className="w-3.5 h-3.5" />
                                )}
                                <span>{uploadingJd ? 'Uploading...' : 'Upload JD'}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {role.jobDescriptionFileUrl && (
                        <div
                          className="rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                          style={{
                            background: 'var(--bg-secondary)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                            <span className="font-medium truncate">
                              {role.jobDescriptionFilename || 'Client Job Description'}
                            </span>
                            {jdUploadedAtLabel && (
                              <span className="hidden sm:inline truncate" style={{ color: 'var(--text-muted)' }}>
                                &bull; {jdUploadedAtLabel}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={role.jobDescriptionFileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 hover:underline"
                              style={{ color: 'var(--accent)' }}
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Open</span>
                            </a>
                            <a
                              href={role.jobDescriptionFileUrl}
                              download={role.jobDescriptionFilename || 'job-description'}
                              className="inline-flex items-center gap-1 hover:underline"
                              style={{ color: 'var(--accent)' }}
                            >
                              <Download className="w-3 h-3" />
                              <span>Download</span>
                            </a>
                          </div>
                        </div>
                      )}

                      {isInternalAdmin && (
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            setJdDragActive(true);
                          }}
                          onDragLeave={(e) => {
                            e.preventDefault();
                            setJdDragActive(false);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setJdDragActive(false);
                            const f = e.dataTransfer?.files?.[0];
                            if (f) void handleUploadJdFile(f);
                          }}
                          onClick={() => {
                            if (!uploadingJd) jdFileInputRef.current?.click();
                          }}
                          className="rounded-lg border border-dashed px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs cursor-pointer transition"
                          style={{
                            borderColor: jdDragActive ? 'var(--accent)' : 'var(--border)',
                            background: jdDragActive ? 'var(--accent-soft)' : 'var(--bg-secondary)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {uploadingJd ? (
                              <Loader2 className="w-4 h-4 animate-spin shrink-0" style={{ color: 'var(--accent)' }} />
                            ) : (
                              <Upload className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                            )}
                            <span className="truncate">
                              {uploadingJd
                                ? jdUploadStage || 'Uploading client job description...'
                                : 'Drop client JD file here or click to browse (.pdf, .docx, .txt, .md, .rtf, .html, images — max 4.5 MB)'}
                            </span>
                          </div>
                          {!uploadingJd && (
                            <span className="font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
                              Choose File
                            </span>
                          )}
                        </div>
                      )}

                      {isInternalAdmin && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveJobDescription();
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="url"
                            value={jdUrlDraft}
                            onChange={(e) => setJdUrlDraft(e.target.value)}
                            placeholder="Job posting URL (optional): https://careers.company.com/..."
                            className="flex-1 min-w-0 rounded-lg border px-3 py-1.5 text-xs focus:outline-none"
                            style={{
                              background: 'var(--bg-secondary)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <button
                            type="submit"
                            disabled={savingJd}
                            className="px-2.5 py-1.5 rounded-lg border text-xs font-medium shrink-0 cursor-pointer hover:opacity-85 disabled:opacity-60"
                            style={{
                              borderColor: 'var(--border)',
                              background: 'var(--bg-secondary)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            Save URL
                          </button>
                        </form>
                      )}

                      {jdSaveError && (
                        <div className="text-xs font-medium" style={{ color: 'var(--status-err, #ef4444)' }}>
                          {jdSaveError}
                        </div>
                      )}

                      {jdSavedMsg && (
                        <div
                          className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md"
                          style={{
                            background: 'var(--accent-soft)',
                            color: 'var(--accent)',
                          }}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{jdSavedMsg}</span>
                        </div>
                      )}
                    </div>

                    <div
                      className="rounded-xl border p-4 sm:p-5 space-y-4"
                      style={{
                        background: 'var(--bg-surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="space-y-1.5">
                        <h2 className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                          Role Context &amp; Alignment Focus
                        </h2>
                        <ResponsiveCopy
                          as="p"
                          desktop={role.headline}
                          mobile={role.headline_mobile || role.headlineMobile}
                          maxMobileLines={2}
                          expandable
                          className="text-xs sm:text-sm leading-relaxed"
                        />
                      </div>
                      {(role.highlights || []).length > 0 && (
                        <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                          <h3 className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                            Core Focus Areas
                          </h3>
                          <ul className="space-y-1.5">
                            {(role.highlights || []).map((h) => (
                              <li
                                key={h.area}
                                className="text-xs font-medium pl-3 border-l-2"
                                style={{ borderColor: 'var(--accent)' }}
                              >
                                {h.area}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div
                        className="pt-2 border-t flex flex-wrap items-center gap-3 text-xs"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <button
                          type="button"
                          onClick={() => setAlignmentSection('resume')}
                          className="font-medium hover:underline cursor-pointer"
                          style={{ color: 'var(--accent)' }}
                        >
                          Resume &rarr;
                        </button>
                        <button
                          type="button"
                          onClick={() => setAlignmentSection('snapshot')}
                          className="font-medium hover:underline cursor-pointer"
                          style={{ color: 'var(--accent)' }}
                        >
                          Alignment Snapshot &rarr;
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {/* L4 SECTION 2: RESUME */}
                {alignmentSection === 'resume' && (
                  <>
                    <div
                      className="rounded-xl border p-4 sm:p-5 space-y-3"
                      style={{
                        background: 'var(--bg-surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--accent)' }}>
                        <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {role.company} &bull; Executive Resume
                        </span>
                      </div>
                      <div>
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                          {effectiveProfile?.full_name || 'Jishnu Nath'}
                        </h1>
                        <div className="text-sm font-medium mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {effectiveProfile?.title || 'AI & Enterprise Cloud Solutions Architect'}
                        </div>
                      </div>
                      <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {role.headline}
                      </p>

                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        {(role.quickMetrics || []).map((m) => (
                          <div
                            key={m.label}
                            className="rounded-lg border p-2.5"
                            style={{
                              background: 'var(--bg-secondary)',
                              borderColor: 'var(--border)',
                            }}
                          >
                            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              {m.label}
                            </div>
                            <div className="text-sm font-bold mt-0.5">{m.value}</div>
                            <div className="text-xs" style={{ color: 'var(--accent)' }}>
                              {m.sub}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div
                      className="rounded-xl border p-4 sm:p-5 space-y-3"
                      style={{
                        background: 'var(--bg-surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                            Resume Document Controls
                          </h2>
                          <div className="text-xs font-mono truncate mt-0.5">{role.resumeFilename}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAlignmentSection('snapshot')}
                          className="text-xs font-medium hover:underline cursor-pointer"
                          style={{ color: 'var(--accent)' }}
                        >
                          View Alignment Snapshot
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {[1, 2].map((pg) => (
                          <button
                            key={pg}
                            type="button"
                            onClick={() => setPdfPage(pg)}
                            className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition"
                            style={
                              pdfPage === pg
                                ? {
                                    borderColor: 'var(--accent)',
                                    background: 'var(--accent-soft)',
                                    color: 'var(--accent)',
                                  }
                                : {
                                    borderColor: 'var(--border)',
                                    background: 'var(--bg-secondary)',
                                    color: 'var(--text-primary)',
                                  }
                            }
                          >
                            Jump to Page {pg}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            setFitMode('FitH');
                            setPdfZoom(100);
                          }}
                          className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition"
                          style={{
                            borderColor: 'var(--border)',
                            background: 'var(--bg-secondary)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          Fit Width
                        </button>
                        <a
                          href={role.resumeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition hover:opacity-85"
                          style={{
                            borderColor: 'var(--border)',
                            background: 'var(--bg-secondary)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>Full Screen</span>
                        </a>
                        <a
                          href={role.resumeUrl}
                          download={role.resumeFilename}
            onClick={() => void recordWorkspaceActivity('resume.downloaded', { detail: role.resumeFilename })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90"
                          style={{
                            background: 'var(--accent)',
                            color: 'var(--accent-fg, #ffffff)',
                          }}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PDF</span>
                        </a>
                      </div>
                    </div>
                  </>
                )}

                {/* L4 SECTION 3: ALIGNMENT SNAPSHOT */}
                {alignmentSection === 'snapshot' && (
                  <>
                    {Array.isArray(role.alignmentMatrix) && role.alignmentMatrix.length > 0 ? (
                      (() => {
                        const allItems = role.alignmentMatrix;
                        const requiredItems = allItems.filter((item) => item.tier === 'Required');
                        const preferredItems = allItems.filter((item) => item.tier === 'Preferred');
                        const filteredItems =
                          alignmentTierFilter === 'required'
                            ? requiredItems
                            : alignmentTierFilter === 'preferred'
                            ? preferredItems
                            : allItems;

                        const categories = [];
                        const byCategory = new Map();
                        for (const item of filteredItems) {
                          const cat = item.category || 'Alignment Details';
                          if (!byCategory.has(cat)) {
                            byCategory.set(cat, []);
                            categories.push(cat);
                          }
                          byCategory.get(cat).push(item);
                        }

                        const handleCopyMatrix = async () => {
                          const lines = [
                            `# ${role.company} — Requirement-by-Requirement Alignment Matrix`,
                            '',
                            `Candidate: ${effectiveProfile?.full_name || 'Jishnu Nath'}`,
                            `Total requirements mapped: ${allItems.length.toLocaleString()} (${requiredItems.length.toLocaleString()} Required, ${preferredItems.length.toLocaleString()} Preferred)`,
                            '',
                          ];
                          for (const cat of categories) {
                            lines.push(`## ${cat}`);
                            lines.push('');
                            for (const item of byCategory.get(cat) || []) {
                              lines.push(`- **[${item.tier}] ${item.requirement}**`);
                              lines.push(`  - **Years of experience:** ${item.yoe}`);
                              lines.push(`  - **Fit:** ${item.matchLevel}`);
                              lines.push(`  - **Evidence:** ${item.evidence}`);
                              if (Array.isArray(item.employers) && item.employers.length > 0) {
                                lines.push(`  - **Organizations:** ${item.employers.join(', ')}`);
                              }
                            }
                            lines.push('');
                          }
                          try {
                            await navigator.clipboard.writeText(lines.join('\n'));
                            setCopiedAlignmentMatrix(true);
                            setTimeout(() => setCopiedAlignmentMatrix(false), 2000);
                          } catch {
                            // Ignore clipboard permission denials in non-secure contexts
                          }
                        };

                        return (
                          <div
                            className="rounded-xl border p-4 sm:p-5 space-y-4"
                            style={{
                              background: 'var(--bg-surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                              fontFamily: role.jobDescriptionFontFamily || undefined,
                            }}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2.5">
                              <div>
                                <h2 className="text-sm font-semibold" style={{ color: 'var(--accent)' }}>
                                  {role.company} Requirement-by-Requirement Alignment
                                </h2>
                                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                                  {allItems.length.toLocaleString()} JD qualifications mapped with Years of Experience and delivery proof
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {[
                                  { id: 'all', label: `All (${allItems.length.toLocaleString()})` },
                                  { id: 'required', label: `Required (${requiredItems.length.toLocaleString()})` },
                                  { id: 'preferred', label: `Preferred (${preferredItems.length.toLocaleString()})` },
                                ].map((pill) => {
                                  const isActive = alignmentTierFilter === pill.id;
                                  return (
                                    <button
                                      key={pill.id}
                                      type="button"
                                      onClick={() => setAlignmentTierFilter(pill.id)}
                                      className="px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer transition"
                                      style={
                                        isActive
                                          ? {
                                              background: 'var(--accent)',
                                              borderColor: 'var(--accent)',
                                              color: 'var(--accent-fg)',
                                            }
                                          : {
                                              background: 'var(--bg-secondary)',
                                              borderColor: 'var(--border)',
                                              color: 'var(--text-primary)',
                                            }
                                      }
                                    >
                                      {pill.label}
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={handleCopyMatrix}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer transition"
                                  style={{
                                    background: 'var(--bg-secondary)',
                                    borderColor: 'var(--border)',
                                    color: 'var(--text-primary)',
                                  }}
                                >
                                  {copiedAlignmentMatrix ? (
                                    <>
                                      <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>Copy Matrix</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>

                            <div className="space-y-4">
                              {categories.map((category) => {
                                const catItems = byCategory.get(category) || [];
                                return (
                                  <div key={category} className="space-y-2.5">
                                    <div
                                      className="flex items-center justify-between border-b pb-1"
                                      style={{ borderColor: 'var(--border)' }}
                                    >
                                      <h3 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                                        {category}
                                      </h3>
                                      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                        {catItems.length.toLocaleString()}{' '}
                                        {catItems.length === 1 ? 'requirement' : 'requirements'}
                                      </span>
                                    </div>
                                    <div className="space-y-2.5">
                                      {catItems.map((item) => {
                                        const isExceeds = item.matchLevel === 'Exceeds';
                                        const isStrong = item.matchLevel === 'Strong Match';
                                        const itemComments = alignmentComments.filter((c) => c.requirementId === item.id);
                                        const isExpanded = expandedSkillId === item.id;
                                        const draft = skillCommentDrafts[item.id] || {};
                                        return (
                                          <div
                                            key={item.id}
                                            className="rounded-lg border border-l-2 p-3 space-y-2 transition"
                                            style={{
                                              background: 'var(--bg-secondary)',
                                              borderColor: isExpanded ? 'var(--accent)' : 'var(--border)',
                                              borderLeftColor: isExceeds ? 'var(--accent)' : 'var(--border)',
                                            }}
                                          >
                                            <div
                                              role="button"
                                              tabIndex={0}
                                              onClick={() => setExpandedSkillId(isExpanded ? '' : item.id)}
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                  e.preventDefault();
                                                  setExpandedSkillId(isExpanded ? '' : item.id);
                                                }
                                              }}
                                              className="space-y-2 cursor-pointer"
                                            >
                                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  <span
                                                    className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border"
                                                    style={
                                                      item.tier === 'Required'
                                                        ? {
                                                            background: 'var(--accent-soft)',
                                                            borderColor: 'var(--accent)',
                                                            color: 'var(--accent)',
                                                          }
                                                        : {
                                                            background: 'var(--bg-surface)',
                                                            borderColor: 'var(--border)',
                                                            color: 'var(--text-muted)',
                                                          }
                                                    }
                                                  >
                                                    {item.tier}
                                                  </span>
                                                  <span
                                                    className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border"
                                                    style={{
                                                      background: 'var(--bg-surface)',
                                                      borderColor: 'var(--border)',
                                                      color: 'var(--text-primary)',
                                                    }}
                                                  >
                                                    {item.yoe}
                                                  </span>
                                                  <span
                                                    className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold"
                                                    style={
                                                      isExceeds
                                                        ? {
                                                            background: 'var(--accent)',
                                                            color: 'var(--accent-fg)',
                                                          }
                                                        : isStrong
                                                        ? {
                                                            background: 'var(--accent-soft)',
                                                            color: 'var(--accent)',
                                                          }
                                                        : {
                                                            background: 'var(--bg-surface)',
                                                            color: 'var(--text-muted)',
                                                          }
                                                    }
                                                  >
                                                    {item.matchLevel}
                                                  </span>
                                                </div>
                                                <span
                                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-medium"
                                                  style={{
                                                    background: isExpanded ? 'var(--accent-soft)' : 'var(--bg-surface)',
                                                    borderColor: isExpanded ? 'var(--accent)' : 'var(--border)',
                                                    color: isExpanded ? 'var(--accent)' : 'var(--text-muted)',
                                                  }}
                                                >
                                                  <MessageSquare className="w-3 h-3" />
                                                  <span>
                                                    {itemComments.length > 0
                                                      ? `${itemComments.length.toLocaleString()} ${itemComments.length === 1 ? 'comment' : 'comments'}`
                                                      : 'Add comment'}
                                                  </span>
                                                </span>
                                              </div>
                                              <div className="text-xs sm:text-sm font-semibold leading-snug">
                                                {item.requirement}
                                              </div>
                                              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                                {item.evidence}
                                              </p>
                                              {Array.isArray(item.employers) && item.employers.length > 0 && (
                                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                                  {item.employers.map((emp) => (
                                                    <span
                                                      key={emp}
                                                      className="inline-flex items-center px-2 py-0.5 rounded border text-xs"
                                                      style={{
                                                        background: 'var(--bg-surface)',
                                                        borderColor: 'var(--border)',
                                                        color: 'var(--text-muted)',
                                                      }}
                                                    >
                                                      {emp}
                                                    </span>
                                                  ))}
                                                </div>
                                              )}
                                            </div>

                                            {isExpanded && (
                                              <div
                                                className="pt-2.5 mt-2 border-t space-y-2.5"
                                                style={{ borderColor: 'var(--border)' }}
                                                onClick={(e) => e.stopPropagation()}
                                              >
                                                {itemComments.length > 0 && (
                                                  <div className="space-y-1.5">
                                                    {itemComments.map((c) => (
                                                      <div
                                                        key={c.id}
                                                        className="rounded border px-2.5 py-2 text-xs space-y-1"
                                                        style={{
                                                          background: 'var(--bg-surface)',
                                                          borderColor: 'var(--border)',
                                                        }}
                                                      >
                                                        <div className="flex items-center justify-between gap-2">
                                                          <span className="font-semibold">{c.authorName}</span>
                                                          {c.createdAt && (
                                                            <span style={{ color: 'var(--text-muted)' }}>
                                                              {new Date(c.createdAt).toLocaleString(undefined, {
                                                                dateStyle: 'short',
                                                                timeStyle: 'short',
                                                                timeZoneName: 'short',
                                                              })}
                                                            </span>
                                                          )}
                                                        </div>
                                                        <p style={{ color: 'var(--text-muted)' }}>{c.comment}</p>
                                                      </div>
                                                    ))}
                                                  </div>
                                                )}

                                                {hasKnownIdentity && !editingIdentity ? (
                                                  <div
                                                    className="flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-xs"
                                                    style={{
                                                      background: 'var(--bg-surface)',
                                                      borderColor: 'var(--border)',
                                                    }}
                                                  >
                                                    <span>
                                                      Commenting as <strong>{knownName || knownEmail}</strong> ({knownEmail})
                                                    </span>
                                                    <button
                                                      type="button"
                                                      onClick={() => setEditingIdentity(true)}
                                                      className="underline cursor-pointer"
                                                      style={{ color: 'var(--accent)' }}
                                                    >
                                                      Change
                                                    </button>
                                                  </div>
                                                ) : (
                                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    <input
                                                      type="text"
                                                      value={draft.name ?? knownName}
                                                      onChange={(e) =>
                                                        setSkillCommentDrafts((prev) => ({
                                                          ...prev,
                                                          [item.id]: { ...draft, name: e.target.value },
                                                        }))
                                                      }
                                                      placeholder="Your Name *"
                                                      className="w-full rounded border px-2.5 py-1.5 text-xs focus:outline-none"
                                                      style={{
                                                        background: 'var(--bg-surface)',
                                                        borderColor: 'var(--border)',
                                                        color: 'var(--text-primary)',
                                                      }}
                                                    />
                                                    <input
                                                      type="email"
                                                      value={draft.email ?? knownEmail}
                                                      onChange={(e) =>
                                                        setSkillCommentDrafts((prev) => ({
                                                          ...prev,
                                                          [item.id]: { ...draft, email: e.target.value },
                                                        }))
                                                      }
                                                      placeholder="Work Email *"
                                                      className="w-full rounded border px-2.5 py-1.5 text-xs focus:outline-none"
                                                      style={{
                                                        background: 'var(--bg-surface)',
                                                        borderColor: 'var(--border)',
                                                        color: 'var(--text-primary)',
                                                      }}
                                                    />
                                                  </div>
                                                )}

                                                <div className="flex flex-wrap items-start gap-2">
                                                  <textarea
                                                    rows={2}
                                                    value={draft.comment || ''}
                                                    onChange={(e) =>
                                                      setSkillCommentDrafts((prev) => ({
                                                        ...prev,
                                                        [item.id]: { ...draft, comment: e.target.value },
                                                      }))
                                                    }
                                                    placeholder="Add recruiter feedback, follow-up question, or interview focus note..."
                                                    className="flex-1 min-w-52 rounded border px-2.5 py-1.5 text-xs focus:outline-none resize-y"
                                                    style={{
                                                      background: 'var(--bg-surface)',
                                                      borderColor: 'var(--border)',
                                                      color: 'var(--text-primary)',
                                                    }}
                                                  />
                                                  <button
                                                    type="button"
                                                    onClick={() => handleSaveSkillComment(item)}
                                                    disabled={savingSkillCommentId === item.id}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold cursor-pointer transition disabled:opacity-60"
                                                    style={{
                                                      background: 'var(--accent)',
                                                      color: 'var(--accent-fg)',
                                                    }}
                                                  >
                                                    <Send className="w-3 h-3" />
                                                    <span>{savingSkillCommentId === item.id ? 'Saving...' : 'Post'}</span>
                                                  </button>
                                                </div>
                                                {skillCommentError && (
                                                  <div className="text-xs" style={{ color: 'var(--accent)' }}>
                                                    {skillCommentError}
                                                  </div>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      <div
                        className="rounded-xl border p-4 sm:p-5 space-y-3.5"
                        style={{
                          background: 'var(--bg-surface)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <h2 className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                          {role.company} Role Alignment Snapshot
                        </h2>
                        <div className="space-y-3">
                          {(role.highlights || []).map((h) => (
                            <div
                              key={h.area}
                              className="border-l-2 pl-3"
                              style={{ borderColor: 'var(--accent)' }}
                            >
                              <div className="text-sm font-semibold">{h.area}</div>
                              <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                {h.detail}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* TAB 1B: Cover Letter Form View driven by L4 (?tab=alignment&section=cover-letter); Live Doc Preview in Right Pane */}
            {isCoverLetterView && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-white capitalize">
                      Cover Letter — {coverLetterSection}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {coverLetterSection === 'picture' &&
                        'Photo, name, title, QR code, and sidebar theme (Supabase candidate_profile).'}
                      {coverLetterSection === 'contacts' &&
                        'Address, phone, email, social links, and citizenship (Supabase candidate_profile).'}
                      {coverLetterSection === 'body' &&
                        'Role, recruiter name, company (optional), date, and cover letter message.'}
                    </p>
                  </div>
                  <div className="inline-flex items-center rounded-lg border border-white/10 bg-white/3 p-0.5 text-[11px]">
                    {[
                      { id: 'picture', label: 'Picture' },
                      { id: 'contacts', label: 'Contacts' },
                      { id: 'body', label: 'Body' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setCoverLetterSection(s.id)}
                        className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                          coverLetterSection === s.id
                            ? 'bg-violet-400/20 text-violet-200'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* L4 SECTION 1: PICTURE */}
                {coverLetterSection === 'picture' && (
                  <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 sm:p-5 space-y-4">
                    <div className="flex items-center gap-4">
                      <div
                        className="w-20 h-20 rounded-full p-1 shrink-0 shadow-lg"
                        style={{ backgroundColor: effectiveProfile?.sidebar_accent_color || '#6b2d8b' }}
                      >
                        {effectiveProfile?.avatar_url ? (
                          <img
                            src={effectiveProfile.avatar_url}
                            alt={effectiveProfile?.full_name || 'Candidate'}
                            className="w-full h-full rounded-full object-cover object-top border-2"
                            style={{ borderColor: effectiveProfile?.sidebar_color || '#381850' }}
                          />
                        ) : (
                          <div className="w-full h-full rounded-full bg-slate-800 flex items-center justify-center text-sm font-bold text-white">
                            {(effectiveProfile?.full_name || 'C').slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">
                          {effectiveProfile?.full_name || 'Candidate Profile'}
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          {effectiveProfile?.headline_title || 'Platform Architect'}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-1 truncate">
                          Supabase: candidate_profile / {candidateProfile?.slug || '—'}
                        </div>
                      </div>
                    </div>

                    {isInternalAdmin ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Full Name</label>
                            <input
                              type="text"
                              value={effectiveProfile?.full_name || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, full_name: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Headline Title</label>
                            <input
                              type="text"
                              value={effectiveProfile?.headline_title || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, headline_title: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">Profile Picture URL</label>
                          <input
                            type="text"
                            value={effectiveProfile?.avatar_url || ''}
                            onChange={(e) => setProfileDraft((p) => ({ ...p, avatar_url: e.target.value }))}
                            placeholder="/jishnu-nath-headshot.jpg or https://..."
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-violet-400"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">QR Code Image URL</label>
                          <input
                            type="text"
                            value={effectiveProfile?.qr_code_url || ''}
                            onChange={(e) => setProfileDraft((p) => ({ ...p, qr_code_url: e.target.value }))}
                            placeholder="/jishnu-nath-qr.png or https://..."
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-violet-400"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Sidebar Color</label>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={effectiveProfile?.sidebar_color || '#381850'}
                                onChange={(e) => setProfileDraft((p) => ({ ...p, sidebar_color: e.target.value }))}
                                className="h-8 w-10 rounded border border-white/15 bg-transparent cursor-pointer"
                              />
                              <input
                                type="text"
                                value={effectiveProfile?.sidebar_color || '#381850'}
                                onChange={(e) => setProfileDraft((p) => ({ ...p, sidebar_color: e.target.value }))}
                                className="flex-1 rounded-lg bg-slate-900/90 border border-white/15 px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-violet-400"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Photo Ring Color</label>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={effectiveProfile?.sidebar_accent_color || '#6b2d8b'}
                                onChange={(e) =>
                                  setProfileDraft((p) => ({ ...p, sidebar_accent_color: e.target.value }))
                                }
                                className="h-8 w-10 rounded border border-white/15 bg-transparent cursor-pointer"
                              />
                              <input
                                type="text"
                                value={effectiveProfile?.sidebar_accent_color || '#6b2d8b'}
                                onChange={(e) =>
                                  setProfileDraft((p) => ({ ...p, sidebar_accent_color: e.target.value }))
                                }
                                className="flex-1 rounded-lg bg-slate-900/90 border border-white/15 px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-violet-400"
                              />
                            </div>
                          </div>
                        </div>

                        {profileSaveError && (
                          <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-2.5 text-xs text-red-200">
                            {profileSaveError}
                          </div>
                        )}
                        {profileSavedMsg && (
                          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-xs text-emerald-200 flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span>{profileSavedMsg}</span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleSaveProfileToSupabase}
                            disabled={savingProfile || !hasProfileDraft}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#5b21b6] hover:bg-[#4c1d95] disabled:opacity-50 text-white font-bold text-xs transition cursor-pointer"
                          >
                            {savingProfile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            {savingProfile ? 'Saving...' : 'Save to Supabase'}
                          </button>
                          {hasProfileDraft && (
                            <button
                              type="button"
                              onClick={() => setProfileDraft({})}
                              className="px-3 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-slate-300 transition cursor-pointer"
                            >
                              Discard Changes
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-slate-300 space-y-2 pt-1">
                        <p>Profile identity and visual header loaded live from CloudBaud Supabase.</p>
                        <button
                          type="button"
                          onClick={handlePrintCoverLetterDoc}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5b21b6] hover:bg-[#4c1d95] text-white font-bold text-xs transition cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print / Save 1-Page PDF
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* L4 SECTION 2: CONTACTS */}
                {coverLetterSection === 'contacts' && (
                  <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 sm:p-5 space-y-3.5">
                    {isInternalAdmin ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Address Line 1</label>
                            <input
                              type="text"
                              value={effectiveProfile?.address_line1 || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, address_line1: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Address Line 2</label>
                            <input
                              type="text"
                              value={effectiveProfile?.address_line2 || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, address_line2: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Phone Label</label>
                            <input
                              type="text"
                              value={effectiveProfile?.phone_label || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, phone_label: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Phone Number</label>
                            <input
                              type="text"
                              value={effectiveProfile?.phone_display || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                const digits = val.replace(/[^+\d]/g, '');
                                setProfileDraft((p) => ({
                                  ...p,
                                  phone_display: val,
                                  phone_href: digits ? `tel:${digits}` : '',
                                }));
                              }}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Email</label>
                            <input
                              type="email"
                              value={effectiveProfile?.email || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, email: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Citizenship</label>
                            <input
                              type="text"
                              value={effectiveProfile?.citizenship || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, citizenship: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">LinkedIn Handle</label>
                            <input
                              type="text"
                              value={effectiveProfile?.linkedin_handle || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, linkedin_handle: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">LinkedIn URL</label>
                            <input
                              type="url"
                              value={effectiveProfile?.linkedin_url || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, linkedin_url: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-violet-400"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Website Label</label>
                            <input
                              type="text"
                              value={effectiveProfile?.website_label || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, website_label: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">Website URL</label>
                            <input
                              type="url"
                              value={effectiveProfile?.website_url || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, website_url: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-violet-400"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">GitHub Handle</label>
                            <input
                              type="text"
                              value={effectiveProfile?.github_handle || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, github_handle: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">GitHub URL</label>
                            <input
                              type="url"
                              value={effectiveProfile?.github_url || ''}
                              onChange={(e) => setProfileDraft((p) => ({ ...p, github_url: e.target.value }))}
                              className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-violet-400"
                            />
                          </div>
                        </div>

                        {profileSaveError && (
                          <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-2.5 text-xs text-red-200">
                            {profileSaveError}
                          </div>
                        )}
                        {profileSavedMsg && (
                          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-xs text-emerald-200 flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span>{profileSavedMsg}</span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleSaveProfileToSupabase}
                            disabled={savingProfile || !hasProfileDraft}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#5b21b6] hover:bg-[#4c1d95] disabled:opacity-50 text-white font-bold text-xs transition cursor-pointer"
                          >
                            {savingProfile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            {savingProfile ? 'Saving...' : 'Save to Supabase'}
                          </button>
                          {hasProfileDraft && (
                            <button
                              type="button"
                              onClick={() => setProfileDraft({})}
                              className="px-3 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-slate-300 transition cursor-pointer"
                            >
                              Discard Changes
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2.5 text-xs">
                        {effectiveProfile?.email && (
                          <div className="flex justify-between gap-2 pb-2 border-b border-white/10">
                            <span className="text-slate-400">Email</span>
                            <a href={`mailto:${effectiveProfile.email}`} className="text-violet-300 underline">
                              {effectiveProfile.email}
                            </a>
                          </div>
                        )}
                        {effectiveProfile?.phone_display && (
                          <div className="flex justify-between gap-2 pb-2 border-b border-white/10">
                            <span className="text-slate-400">Phone</span>
                            <a href={effectiveProfile.phone_href || `tel:${effectiveProfile.phone_display}`} className="text-white">
                              {effectiveProfile.phone_display}
                            </a>
                          </div>
                        )}
                        {(effectiveProfile?.address_line1 || effectiveProfile?.address_line2) && (
                          <div className="flex justify-between gap-2 pb-2 border-b border-white/10">
                            <span className="text-slate-400">Location</span>
                            <span className="text-slate-200 text-right">
                              {[effectiveProfile.address_line1, effectiveProfile.address_line2].filter(Boolean).join(', ')}
                            </span>
                          </div>
                        )}
                        {effectiveProfile?.citizenship && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-400">Citizenship</span>
                            <span className="text-slate-200">{effectiveProfile.citizenship}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* L4 SECTION 3: BODY */}
                {coverLetterSection === 'body' && (
                  isInternalAdmin ? (
                    <form
                      onSubmit={handleSendCoverLetterFromForm}
                      className="rounded-xl border border-white/10 bg-[#0b1120] p-4 sm:p-5 space-y-4"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                            Recruiter Name
                          </label>
                          <input
                            type="text"
                            value={cl.recruiterName}
                            onChange={(e) =>
                              setCoverLetterOverrides((prev) => ({ ...prev, recruiterName: e.target.value }))
                            }
                            onBlur={() => {
                              if (cl.recruiterName.trim() || coverLetterEmail.trim()) {
                                void persistRecruiterIdentity({
                                  name: cl.recruiterName,
                                  email: coverLetterEmail,
                                  source: 'Cover Letter',
                                  syncCrm: true,
                                });
                              }
                            }}
                            placeholder="Hiring Manager"
                            className="w-full rounded-lg border px-3 py-2 text-xs focus:outline-none"
                            style={{
                              background: 'var(--bg-primary)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                            Recruiter Email <span className="font-normal" style={{ color: 'var(--text-muted)' }}>(for send)</span>
                          </label>
                          <input
                            type="email"
                            value={coverLetterEmail}
                            onChange={(e) => setCoverLetterEmail(e.target.value)}
                            onBlur={() => {
                              if (cl.recruiterName.trim() || coverLetterEmail.trim()) {
                                void persistRecruiterIdentity({
                                  name: cl.recruiterName,
                                  email: coverLetterEmail,
                                  source: 'Cover Letter',
                                  syncCrm: true,
                                });
                              }
                            }}
                            placeholder="recruiter@company.com"
                            className="w-full rounded-lg border px-3 py-2 text-xs focus:outline-none"
                            style={{
                              background: 'var(--bg-primary)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">Role</label>
                          <input
                            type="text"
                            value={cl.roleTitle}
                            onChange={(e) =>
                              setCoverLetterOverrides((prev) => ({ ...prev, roleTitle: e.target.value }))
                            }
                            placeholder="Target Role Title"
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">
                            Company Hiring For <span className="text-slate-500 font-normal">(optional)</span>
                          </label>
                          <input
                            type="text"
                            value={cl.company}
                            onChange={(e) =>
                              setCoverLetterOverrides((prev) => ({ ...prev, company: e.target.value }))
                            }
                            placeholder="Leave blank if unknown / confidential"
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">Date</label>
                          <input
                            type="date"
                            value={cl.rawDate || getTodayIsoDate()}
                            onChange={(e) =>
                              setCoverLetterOverrides((prev) => ({ ...prev, date: e.target.value }))
                            }
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">Email Subject</label>
                          <input
                            type="text"
                            value={clEffectiveSubject}
                            onChange={(e) => setCoverLetterSubject(e.target.value)}
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-semibold text-slate-300">Cover Letter Body</label>
                          <div className="flex items-center gap-3">
                            {coverLetterBody !== null && (
                              <button
                                type="button"
                                onClick={() => setCoverLetterBody(null)}
                                className="text-[11px] text-violet-300 hover:underline cursor-pointer"
                              >
                                Re-sync with parameters
                              </button>
                            )}
                            {(Object.keys(coverLetterOverrides).length > 0 ||
                              coverLetterBody !== null ||
                              coverLetterSubject !== null) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCoverLetterOverrides({});
                                  setCoverLetterBody(null);
                                  setCoverLetterSubject(null);
                                }}
                                className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                              >
                                Reset defaults
                              </button>
                            )}
                          </div>
                        </div>
                        <textarea
                          rows={9}
                          value={clEffectiveBody}
                          onChange={(e) => setCoverLetterBody(e.target.value)}
                          className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2.5 text-xs text-white leading-relaxed focus:outline-none focus:border-violet-400 resize-y"
                        />
                      </div>

                      {coverLetterError && (
                        <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-2.5 text-xs text-red-200">
                          {coverLetterError}
                        </div>
                      )}

                      {coverLetterSent && (
                        <SentEmailStatusBanner
                          statusInfo={coverLetterSent}
                          onRefresh={() =>
                            coverLetterSent?.id && refreshCoverLetterDeliveryStatus(coverLetterSent.id)
                          }
                        />
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="submit"
                          disabled={coverLetterSending}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#5b21b6] hover:bg-[#4c1d95] disabled:opacity-60 text-white font-bold text-xs transition cursor-pointer"
                        >
                          {coverLetterSending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          {coverLetterSending ? 'Sending...' : 'Send Email Invite'}
                        </button>

                        <button
                          type="button"
                          onClick={handleCopyPersonalizedCoverLink}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-violet-400/35 bg-violet-400/10 hover:bg-violet-400/20 text-xs font-semibold text-violet-200 transition cursor-pointer"
                        >
                          {copiedCoverLink ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedCoverLink ? 'Copied Link' : 'Copy Personalized Link'}
                        </button>

                        <button
                          type="button"
                          onClick={handleCopyCoverLetterHtml}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition cursor-pointer"
                        >
                          {copiedCoverHtml ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedCoverHtml ? 'Copied HTML' : 'Copy HTML'}
                        </button>

                        <button
                          type="button"
                          onClick={handlePrintCoverLetterDoc}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print / PDF
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="rounded-xl border border-white/10 bg-[#0b1120] p-5 space-y-4">
                      <div className="space-y-2.5 text-xs">
                        <div className="flex justify-between gap-2 pb-2 border-b border-white/10">
                          <span className="text-slate-400">Addressed To</span>
                          <span className="font-semibold text-white">{cl.salutationName}</span>
                        </div>
                        <div className="flex justify-between gap-2 pb-2 border-b border-white/10">
                          <span className="text-slate-400">Role</span>
                          <span className="font-semibold text-violet-300 text-right">{cl.roleTitle}</span>
                        </div>
                        {cl.company && (
                          <div className="flex justify-between gap-2 pb-2 border-b border-white/10">
                            <span className="text-slate-400">Company</span>
                            <span className="font-semibold text-white">{cl.company}</span>
                          </div>
                        )}
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Date</span>
                          <span className="text-slate-200">{cl.dateLabel}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2">
                        <button
                          type="button"
                          onClick={handlePrintCoverLetterDoc}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5b21b6] hover:bg-[#4c1d95] text-white font-bold text-xs transition cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print / Save 1-Page PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('schedule')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-violet-400/40 bg-violet-400/10 hover:bg-violet-400/20 text-violet-200 font-semibold text-xs transition cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          Schedule Interview
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('alignment')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-slate-200 font-medium text-xs transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          View 2-Page Resume
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}

            {/* TAB 2: Recruiter Q&A & Notes */}
            {activeTab === 'qa' && (
              <div className="space-y-4">
                {qaSection === 'faq' && (
                  <div
                    className="rounded-xl border p-4 sm:p-5 space-y-4"
                    style={{
                      background: 'var(--bg-surface)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                      fontFamily: role.jobDescriptionFontFamily || undefined,
                    }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold" style={{ color: 'var(--accent)' }}>
                          FAQ
                        </h2>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          Quick answers for {role.company}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setQaSection('notes')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition"
                        style={{
                          background: 'var(--accent)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Send a Note</span>
                      </button>
                    </div>
                    {(role.faq || []).length > 0 ? (
                      <div className="space-y-3">
                        {(role.faq || []).map((item) => {
                          const isAvailabilityItem =
                            item.kind === 'live_availability' ||
                            /availability|recruiter screen|schedule/i.test(item.q || '');

                          return (
                            <div
                              key={item.q}
                              className="rounded-lg border p-3"
                              style={{
                                background: 'var(--bg-secondary)',
                                borderColor: 'var(--border)',
                              }}
                            >
                              <div className="text-xs font-semibold">{item.q}</div>
                              {isAvailabilityItem ? (
                                <div className="mt-1 space-y-2.5">
                                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                    {loadingAvailability ? (
                                      'Checking live calendar availability...'
                                    ) : liveAvailabilitySummary.nextSlot ? (
                                      <>
                                        {liveAvailabilitySummary.summaryText} (
                                        {liveAvailabilitySummary.totalSlots.toLocaleString()} open{' '}
                                        {liveAvailabilitySummary.totalSlots === 1 ? 'slot' : 'slots'} across the next{' '}
                                        {liveAvailabilitySummary.totalDays.toLocaleString()} available{' '}
                                        {liveAvailabilitySummary.totalDays === 1 ? 'day' : 'days'}).
                                      </>
                                    ) : (
                                      liveAvailabilitySummary.summaryText
                                    )}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <a
                                      href={`/apply/${roleSlug}?tab=schedule`}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        navigateToTab('schedule');
                                      }}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition hover:opacity-90"
                                      style={{
                                        background: 'var(--accent)',
                                        color: 'var(--accent-fg)',
                                      }}
                                    >
                                      <Calendar className="w-3.5 h-3.5" />
                                      <span>Open Schedule</span>
                                    </a>
                                    {liveAvailabilitySummary.nextSlot && (
                                      <a
                                        href={`/apply/${roleSlug}?tab=schedule`}
                                        onClick={(e) => {
                                          e.preventDefault();
                                          setSelectedDateKey(liveAvailabilitySummary.firstKey);
                                          setSelectedSlot(liveAvailabilitySummary.nextSlot);
                                          const [y, m] = liveAvailabilitySummary.firstKey.split('-').map(Number);
                                          if (y && m) {
                                            setCalendarMonth(new Date(y, m - 1, 1));
                                          }
                                          navigateToTab('schedule');
                                        }}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition hover:opacity-90"
                                        style={{
                                          background: 'var(--accent-soft)',
                                          borderColor: 'var(--accent)',
                                          color: 'var(--accent)',
                                        }}
                                      >
                                        <Clock className="w-3.5 h-3.5" />
                                        <span>
                                          Book {liveAvailabilitySummary.dayLabel} · {liveAvailabilitySummary.timeWithTz}
                                        </span>
                                      </a>
                                    )}
                                    <a
                                      href={`/apply/${roleSlug}?tab=qa&section=notes`}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        navigateToTab('qa', 'notes');
                                      }}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition hover:opacity-90"
                                      style={{
                                        background: 'var(--bg-surface)',
                                        borderColor: 'var(--border)',
                                        color: 'var(--text-primary)',
                                      }}
                                    >
                                      <MessageSquare className="w-3.5 h-3.5" />
                                      <span>Send a Note</span>
                                    </a>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                  {item.a}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        No FAQ items configured for this role yet. Switch to Notes to send a direct question.
                      </p>
                    )}
                  </div>
                )}
                {qaSection === 'notes' && (
              <div className="rounded-xl border border-white/10 bg-[#0b1120] p-5">
                <h2 className="text-base font-bold text-white mb-1">Send a Note or Question</h2>
                <p className="text-xs text-slate-400 mb-5">
                  Delivered straight to <span className="text-violet-300">jish.nath@cloudbaud.com</span> — typically respond within a few hours.
                </p>

                {noteStatus === 'sent' ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center space-y-2.5">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                    <h3 className="text-base font-bold text-white">Note Received — Thank You!</h3>
                    <p className="text-xs text-slate-300">
                      Your message has been sent to Jishnu. He will reply to{' '}
                      <span className="font-mono text-emerald-300">{noteForm.email}</span> shortly.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setNoteForm((f) => ({ ...f, message: '' }));
                        setNoteStatus('idle');
                      }}
                      className="mt-1 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition cursor-pointer"
                    >
                      Send Another Note
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleNoteSubmit} className="space-y-3.5">
                    <input
                      type="text"
                      name="website"
                      value={noteForm.website}
                      onChange={(e) => setNoteForm({ ...noteForm, website: e.target.value })}
                      className="hidden"
                      tabIndex={-1}
                      autoComplete="off"
                    />

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">Topic</label>
                      <div className="flex flex-wrap gap-1.5">
                        {TOPIC_OPTIONS.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setNoteForm({ ...noteForm, topic: t })}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium border transition cursor-pointer ${
                              noteForm.topic === t
                                ? 'bg-violet-500/25 border-violet-400 text-violet-200'
                                : 'bg-white/3 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    {hasKnownIdentity && !editingIdentity ? (
                      <div
                        className="rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                        style={{
                          background: 'var(--bg-secondary)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                          <span>
                            Sending as <strong>{knownName || knownEmail}</strong> ({knownEmail})
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingIdentity(true)}
                          className="text-xs underline cursor-pointer"
                          style={{ color: 'var(--accent)' }}
                        >
                          Change
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                            Your Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={noteForm.name}
                            onChange={(e) => setNoteForm({ ...noteForm, name: e.target.value })}
                            placeholder="Jane Doe"
                            className="w-full rounded-lg border px-3 py-2 text-xs focus:outline-none"
                            style={{
                              background: 'var(--bg-secondary)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                            Work Email *
                          </label>
                          <input
                            type="email"
                            required
                            value={noteForm.email}
                            onChange={(e) => setNoteForm({ ...noteForm, email: e.target.value })}
                            placeholder="recruiter@wtwco.com"
                            className="w-full rounded-lg border px-3 py-2 text-xs focus:outline-none"
                            style={{
                              background: 'var(--bg-secondary)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Question, Feedback, or Next Steps *
                      </label>
                      <textarea
                        required
                        rows={5}
                        value={noteForm.message}
                        onChange={(e) => setNoteForm({ ...noteForm, message: e.target.value })}
                        placeholder="Ask about Azure AI Foundry / Copilot Studio / M365 experience, share interview logistics, or leave hiring manager questions..."
                        className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
                      />
                    </div>

                    {noteStatus === 'error' && (
                      <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">
                        {noteError}{' '}
                        <a href={mailtoFallback} className="underline text-violet-300 ml-1">
                          Email Jishnu directly instead
                        </a>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <a href={mailtoFallback} className="text-xs text-slate-400 hover:text-violet-300 transition">
                        Or open in email client &rarr;
                      </a>
                      <button
                        type="submit"
                        disabled={noteStatus === 'submitting'}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#5b21b6] hover:bg-[#4c1d95] disabled:opacity-60 text-white font-bold text-xs transition cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {noteStatus === 'submitting' ? 'Sending...' : 'Send Note'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
                )}
              </div>
            )}

            {/* TAB 3: Schedule Interview & Direct Contact */}
            {activeTab === 'schedule' && (() => {
              const monthYear = calendarMonth.getFullYear();
              const monthIdx = calendarMonth.getMonth();
              const firstDow = new Date(monthYear, monthIdx, 1).getDay();
              const daysInMonth = new Date(monthYear, monthIdx + 1, 0).getDate();
              const calendarCells = [];
              for (let i = 0; i < firstDow; i += 1) calendarCells.push(null);
              for (let d = 1; d <= daysInMonth; d += 1) {
                calendarCells.push(new Date(monthYear, monthIdx, d));
              }
              const activeDaySlots = selectedDateKey ? slotsByDate[selectedDateKey] || [] : [];
              const localTzShort = getLocalTzShort();
              const selectedDayHeading = selectedDateKey
                ? new Date(`${selectedDateKey}T12:00:00`).toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })
                : 'Select a date';

              return (
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-white">Schedule an Interview</h2>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Live availability for{' '}
                          <span className="text-slate-200 font-medium">{availabilityOwner.name}</span>{' '}
                          <span className="font-mono text-slate-400">({availabilityOwner.email})</span>
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/4 border border-white/10 text-[11px] text-slate-300">
                        <Globe className="w-3 h-3 text-violet-400" />
                        {localTzShort}
                      </span>
                    </div>

                    {hasKnownIdentity && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/3 border border-white/10 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-slate-300 min-w-0 truncate">
                          <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="text-slate-400">Booking as</span>
                          <strong className="text-white truncate">{knownName}</strong>
                          <span className="font-mono text-slate-400 truncate">({knownEmail})</span>
                        </span>
                      </div>
                    )}

                    {schedStatus === 'sent' && bookedConfirmation ? (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center space-y-2.5">
                        <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                        <h3 className="text-base font-bold text-white">Interview Slot Confirmed</h3>
                        <p className="text-xs text-emerald-200 font-medium">
                          {bookedConfirmation.durationLabel} · {bookedConfirmation.formattedWindow}
                        </p>
                        <p className="text-xs text-slate-300">
                          Reserved on <span className="font-mono text-slate-200">{bookedConfirmation.ownerEmail}</span>{' '}
                          and confirmation sent to{' '}
                          <span className="font-mono text-emerald-300">{bookedConfirmation.attendeeEmail}</span>.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setSchedStatus('idle');
                            setBookedConfirmation(null);
                          }}
                          className="mt-1 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition cursor-pointer"
                        >
                          Book Another Slot
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleScheduleSubmit} className="space-y-4">
                        <input
                          type="text"
                          name="website"
                          value={schedForm.website}
                          onChange={(e) => setSchedForm({ ...schedForm, website: e.target.value })}
                          className="hidden"
                          tabIndex={-1}
                          autoComplete="off"
                        />

                        {/* Call length selector */}
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1.5">Call Length</label>
                          <div className="flex flex-wrap gap-1.5">
                            {DURATION_OPTIONS.map((d) => (
                              <button
                                key={d.minutes}
                                type="button"
                                onClick={() => {
                                  setSchedDuration(d.minutes);
                                  setSelectedSlot(null);
                                }}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                                  schedDuration === d.minutes
                                    ? 'bg-violet-400/20 border-violet-400 text-violet-200'
                                    : 'bg-white/3 border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                                }`}
                              >
                                <Clock className="w-3.5 h-3.5" />
                                {d.title}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Calendly-style Date Picker + Time Slot Grid */}
                        {loadingAvailability ? (
                          <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
                            <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
                            Loading {availabilityOwner.name}&apos;s availability...
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
                            {/* Left: Mini Month Calendar */}
                            <div className="xl:col-span-7 rounded-lg border border-white/10 bg-slate-950/60 p-3">
                              <div className="flex items-center justify-between mb-2.5">
                                <span className="text-xs font-semibold text-white">
                                  {calendarMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    aria-label="Previous month"
                                    onClick={() => setCalendarMonth(new Date(monthYear, monthIdx - 1, 1))}
                                    className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-white transition cursor-pointer"
                                  >
                                    <ChevronLeft className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label="Next month"
                                    onClick={() => setCalendarMonth(new Date(monthYear, monthIdx + 1, 1))}
                                    className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-white transition cursor-pointer"
                                  >
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-7 gap-1 text-center mb-1">
                                {WEEKDAY_LABELS.map((w) => (
                                  <span key={w} className="text-[11px] font-medium text-slate-500 py-1">
                                    {w}
                                  </span>
                                ))}
                              </div>

                              <div className="grid grid-cols-7 gap-1">
                                {calendarCells.map((cellDate, idx) => {
                                  if (!cellDate) {
                                    return <div key={`empty-${idx}`} className="h-8" />;
                                  }
                                  const key = toDateKey(cellDate);
                                  const count = slotsByDate[key]?.length || 0;
                                  const isAvailable = count > 0;
                                  const isSelected = key === selectedDateKey;
                                  return (
                                    <button
                                      key={key}
                                      type="button"
                                      disabled={!isAvailable}
                                      onClick={() => {
                                        setSelectedDateKey(key);
                                        setSelectedSlot(null);
                                        setSchedError('');
                                      }}
                                      title={
                                        isAvailable
                                          ? `${count.toLocaleString()} open slot${count === 1 ? '' : 's'}`
                                          : 'No availability'
                                      }
                                      className={`relative h-8 rounded-md text-xs font-medium transition flex flex-col items-center justify-center ${
                                        isSelected
                                          ? 'bg-[#5b21b6] text-white font-bold shadow-sm'
                                          : isAvailable
                                            ? 'bg-violet-400/10 text-violet-200 border border-violet-400/30 hover:bg-violet-400/20 cursor-pointer'
                                            : 'text-slate-600 cursor-not-allowed'
                                      }`}
                                    >
                                      <span>{cellDate.getDate()}</span>
                                      {isAvailable && !isSelected && (
                                        <span className="w-1 h-1 rounded-full bg-violet-400 absolute bottom-0.5" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Right: Clickable Time Slots for Selected Day */}
                            <div className="xl:col-span-5 rounded-lg border border-white/10 bg-slate-950/60 p-3 flex flex-col">
                              <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10">
                                <span className="text-xs font-semibold text-white truncate">{selectedDayHeading}</span>
                                <span className="text-[11px] text-slate-400 shrink-0">
                                  {activeDaySlots.length.toLocaleString()} open
                                </span>
                              </div>

                              {activeDaySlots.length === 0 ? (
                                <div className="flex-1 flex items-center justify-center text-center py-6 text-xs text-slate-500">
                                  Select a highlighted weekday to view open slots.
                                </div>
                              ) : (
                                <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
                                  {activeDaySlots.map((slot) => {
                                    const isChosen = selectedSlot?.iso === slot.iso;
                                    return (
                                      <button
                                        key={slot.iso}
                                        type="button"
                                        onClick={() => {
                                          setSelectedSlot(slot);
                                          setSchedError('');
                                          if (schedStatus === 'error') setSchedStatus('idle');
                                        }}
                                        className={`px-2 py-2 rounded-md text-xs font-medium border text-center transition cursor-pointer ${
                                          isChosen
                                            ? 'bg-[#5b21b6] border-[#6d28d9] text-white font-bold'
                                            : 'bg-white/3 border-white/15 text-slate-200 hover:border-violet-400/60 hover:bg-violet-400/10'
                                        }`}
                                      >
                                        {formatSlotTime(slot.start)}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Fallback Name & Work Email ONLY when visitor is anonymous */}
                        {!hasKnownIdentity && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">Your Name *</label>
                              <input
                                type="text"
                                required
                                value={schedForm.name}
                                onChange={(e) => setSchedForm({ ...schedForm, name: e.target.value })}
                                placeholder="Jane Doe"
                                className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">Work Email *</label>
                              <input
                                type="email"
                                required
                                value={schedForm.email}
                                onChange={(e) => setSchedForm({ ...schedForm, email: e.target.value })}
                                placeholder="recruiter@wtwco.com"
                                className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
                              />
                            </div>
                          </div>
                        )}

                        {/* Selected slot confirmation bar + optional notes */}
                        {selectedSlot && (
                          <div className="rounded-lg border border-violet-400/35 bg-violet-400/10 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 text-violet-100 font-medium">
                              <Calendar className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                              {formatSlotWithZone(selectedSlot.start, selectedSlot.end)}
                            </span>
                            <span className="text-[11px] text-violet-200/80 shrink-0">{schedDuration} min</span>
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">
                            Optional Notes / Meeting Link
                          </label>
                          <textarea
                            rows={2}
                            value={schedForm.notes}
                            onChange={(e) => setSchedForm({ ...schedForm, notes: e.target.value })}
                            placeholder="Optional agenda, Teams/Zoom link, or additional attendees..."
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
                          />
                        </div>

                        {schedStatus === 'error' && (
                          <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">
                            {schedError}{' '}
                            <a href={mailtoFallback} className="underline text-violet-300 ml-1">
                              Email {availabilityOwner.name} directly instead
                            </a>
                          </div>
                        )}

                        <div className="flex justify-end pt-1">
                          <button
                            type="submit"
                            disabled={schedStatus === 'submitting' || !selectedSlot}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#5b21b6] hover:bg-[#4c1d95] disabled:opacity-50 text-white font-bold text-xs transition cursor-pointer"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            {schedStatus === 'submitting' ? 'Confirming...' : 'Confirm Booking'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold text-violet-300">Direct Contact</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <a
                        href={`mailto:${availabilityOwner.email}`}
                        className="flex items-center gap-2 p-2.5 rounded-lg bg-white/3 border border-white/10 hover:border-violet-400/40 transition"
                      >
                        <Mail className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                        <span className="truncate">{availabilityOwner.email}</span>
                      </a>
                      <a
                        href="tel:+14257492101"
                        className="flex items-center gap-2 p-2.5 rounded-lg bg-white/3 border border-white/10 hover:border-violet-400/40 transition"
                      >
                        <Phone className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                        <span className="truncate">+1 (425) 749-2101</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setActiveTab('linkedin')}
                        className="flex items-center gap-2 p-2.5 rounded-lg bg-white/3 border border-white/10 hover:border-violet-400/40 transition cursor-pointer text-left"
                      >
                        <Linkedin className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                        <span className="truncate">linkedin.com/in/jishnunath</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('github')}
                        className="flex items-center gap-2 p-2.5 rounded-lg bg-white/3 border border-white/10 hover:border-violet-400/40 transition cursor-pointer text-left"
                      >
                        <Github className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                        <span className="truncate">github.com/jishnunath</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 pt-1">
                      <MapPin className="w-3.5 h-3.5 text-violet-400" />
                      Bellevue, WA 98007 &bull; US Citizen
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* TAB 3B: Engagement Timeline (PM Milestones, Stakeholders & Activity Log) */}
            {activeTab === 'timeline' && (() => {
              const milestones = timelineData?.milestones || [];
              const contacts = timelineData?.contacts || [];
              const activities = timelineData?.activities || [];
              const formatTimestamp = (iso) => {
                if (!iso) return '';
                const d = new Date(iso);
                if (Number.isNaN(d.getTime())) return '';
                const datePart = d.toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                });
                const timePart = d.toLocaleTimeString(undefined, {
                  hour: 'numeric',
                  minute: '2-digit',
                  timeZoneName: 'short',
                });
                return `${datePart} · ${timePart}`;
              };
              const showMilestones = timelineFilter === 'all' || timelineFilter === 'milestones';
              const showContacts = timelineFilter === 'all' || timelineFilter === 'stakeholders';
              const showActivities = timelineFilter === 'all' || timelineFilter === 'activities';

              return (
                <div
                  className="space-y-4"
                  style={{ fontFamily: role.jobDescriptionFontFamily || undefined }}
                >
                  <div
                    className="rounded-xl border p-4 sm:p-5 space-y-3"
                    style={{
                      background: 'var(--bg-surface)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2.5">
                      <div>
                        <h2 className="text-sm font-semibold" style={{ color: 'var(--accent)' }}>
                          Engagement Timeline
                        </h2>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          Project milestones, stakeholders, and activity log for {role.company}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={`/apply/${roleSlug}?tab=schedule`}
                          onClick={(e) => {
                            e.preventDefault();
                            navigateToTab('schedule');
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition hover:opacity-90"
                          style={{
                            background: 'var(--accent)',
                            color: 'var(--accent-fg)',
                          }}
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Schedule Interview</span>
                        </a>
                        <a
                          href={`/apply/${roleSlug}?tab=qa&section=notes`}
                          onClick={(e) => {
                            e.preventDefault();
                            navigateToTab('qa', 'notes');
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition hover:opacity-90"
                          style={{
                            background: 'var(--bg-secondary)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Send a Note</span>
                        </a>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'milestones', label: `Milestones (${milestones.length.toLocaleString()})` },
                        { id: 'stakeholders', label: `Stakeholders (${contacts.length.toLocaleString()})` },
                        { id: 'activities', label: `Activity (${activities.length.toLocaleString()})` },
                      ].map((pill) => {
                        const isActive = timelineFilter === pill.id;
                        return (
                          <button
                            key={pill.id}
                            type="button"
                            onClick={() => setTimelineFilter(pill.id)}
                            className="px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer transition"
                            style={
                              isActive
                                ? {
                                    background: 'var(--accent)',
                                    borderColor: 'var(--accent)',
                                    color: 'var(--accent-fg)',
                                  }
                                : {
                                    background: 'var(--bg-secondary)',
                                    borderColor: 'var(--border)',
                                    color: 'var(--text-primary)',
                                  }
                            }
                          >
                            {pill.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {loadingTimeline ? (
                    <div
                      className="rounded-xl border p-6 flex items-center justify-center gap-2 text-xs"
                      style={{
                        background: 'var(--bg-surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--accent)' }} />
                      <span>Loading live engagement timeline...</span>
                    </div>
                  ) : timelineError ? (
                    <div
                      className="rounded-xl border p-4 text-xs"
                      style={{
                        background: 'var(--bg-surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {timelineError}
                    </div>
                  ) : (
                    <>
                      {showMilestones && (
                        <div
                          className="rounded-xl border p-4 sm:p-5 space-y-3"
                          style={{
                            background: 'var(--bg-surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <h3 className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                              Engagement Milestones
                            </h3>
                            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              {milestones.filter((m) => m.status === 'Completed').length.toLocaleString()} of{' '}
                              {milestones.length.toLocaleString()} completed
                            </span>
                          </div>
                          <div className="space-y-2.5">
                            {milestones.map((m, idx) => {
                              const isCompleted = m.status === 'Completed';
                              const isActiveStage = m.status === 'Scheduled' || m.status === 'In Progress';
                              return (
                                <div
                                  key={m.id}
                                  className="rounded-lg border border-l-2 p-3 flex flex-wrap items-start justify-between gap-2"
                                  style={{
                                    background: 'var(--bg-secondary)',
                                    borderColor: 'var(--border)',
                                    borderLeftColor: isCompleted || isActiveStage ? 'var(--accent)' : 'var(--border)',
                                  }}
                                >
                                  <div className="space-y-1 min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className="inline-flex items-center justify-center w-5 h-5 rounded-full text-xs font-semibold shrink-0"
                                        style={
                                          isCompleted
                                            ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                                            : isActiveStage
                                            ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                                            : {
                                                background: 'var(--bg-surface)',
                                                color: 'var(--text-muted)',
                                                border: '1px solid var(--border)',
                                              }
                                        }
                                      >
                                        {(idx + 1).toLocaleString()}
                                      </span>
                                      <span className="text-xs sm:text-sm font-semibold">{m.title}</span>
                                    </div>
                                    {m.detail && (
                                      <p className="text-xs leading-relaxed pl-7" style={{ color: 'var(--text-muted)' }}>
                                        {m.detail}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex flex-col items-end gap-1 shrink-0">
                                    <span
                                      className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border"
                                      style={
                                        isCompleted
                                          ? {
                                              background: 'var(--accent)',
                                              borderColor: 'var(--accent)',
                                              color: 'var(--accent-fg)',
                                            }
                                          : isActiveStage
                                          ? {
                                              background: 'var(--accent-soft)',
                                              borderColor: 'var(--accent)',
                                              color: 'var(--accent)',
                                            }
                                          : {
                                              background: 'var(--bg-surface)',
                                              borderColor: 'var(--border)',
                                              color: 'var(--text-muted)',
                                            }
                                      }
                                    >
                                      {m.status}
                                    </span>
                                    {m.timestamp && (
                                      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                        {formatTimestamp(m.timestamp)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {showContacts && (
                        <div
                          className="rounded-xl border p-4 sm:p-5 space-y-3"
                          style={{
                            background: 'var(--bg-surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <h3 className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                              Stakeholders & Contacts
                            </h3>
                            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              {contacts.length.toLocaleString()} {contacts.length === 1 ? 'contact' : 'contacts'}
                            </span>
                          </div>
                          {contacts.length > 0 ? (
                            <div
                              className="divide-y rounded-lg border overflow-hidden"
                              style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
                            >
                              {contacts.map((c) => (
                                <div
                                  key={c.id || c.name}
                                  className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                                  style={{ borderColor: 'var(--border)' }}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <UserCheck className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                                    <span className="font-semibold truncate">{c.name}</span>
                                    {c.email && (
                                      <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                                        ({c.email})
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span
                                      className="px-2 py-0.5 rounded border text-xs"
                                      style={{
                                        background: 'var(--bg-surface)',
                                        borderColor: 'var(--border)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      {c.roleLabel}
                                    </span>
                                    <span
                                      className="px-2 py-0.5 rounded text-xs font-medium"
                                      style={{
                                        background: 'var(--accent-soft)',
                                        color: 'var(--accent)',
                                      }}
                                    >
                                      {c.status}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              No additional stakeholders recorded yet.
                            </p>
                          )}
                        </div>
                      )}

                      {showActivities && (
                        <div
                          className="rounded-xl border p-4 sm:p-5 space-y-3"
                          style={{
                            background: 'var(--bg-surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <h3 className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                              Activity Log
                            </h3>
                            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              {activities.length.toLocaleString()} {activities.length === 1 ? 'event' : 'events'}
                            </span>
                          </div>
                          {activities.length > 0 ? (
                            <div
                              className="divide-y rounded-lg border overflow-hidden"
                              style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
                            >
                              {activities.map((a) => (
                                <div
                                  key={a.id}
                                  className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                                  style={{ borderColor: 'var(--border)' }}
                                >
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                                    <span className="font-medium truncate">{a.title}</span>
                                    {a.detail && (
                                      <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                                        — {a.detail}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span
                                      className="px-2 py-0.5 rounded border text-xs"
                                      style={{
                                        background: 'var(--bg-surface)',
                                        borderColor: 'var(--border)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      {a.category}
                                    </span>
                                    <span style={{ color: 'var(--text-muted)' }}>
                                      {formatTimestamp(a.timestamp)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              Workspace activity events will appear here automatically.
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })()}

            {/* TAB 4: LinkedIn Profile (Left Split Panel) */}
            {activeTab === 'linkedin' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('alignment')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-300 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Alignment
                  </button>
                  <a
                    href="https://www.linkedin.com/in/jishnunath"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#0a66c2] hover:bg-[#004182] text-white font-semibold text-xs transition"
                  >
                    <Linkedin className="w-3.5 h-3.5" />
                    Open on LinkedIn
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {/* LinkedIn-style Profile Card */}
                <div className="rounded-xl border border-white/10 bg-[#0b1120] overflow-hidden">
                  <div className="relative h-28 bg-linear-to-r from-[#0a66c2]/40 via-steel-dark to-violet-500/20 overflow-hidden">
                    <img
                      src="/linkedin-banner.png"
                      alt="Jishnu Nath LinkedIn Banner"
                      className="w-full h-full object-cover opacity-85"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  </div>
                  <div className="px-4 sm:px-5 pb-5">
                    <div className="flex items-end justify-between gap-3 -mt-8 mb-3 relative z-10">
                      {candidateProfile?.avatar_url ? (
                        <img
                          src={candidateProfile.avatar_url}
                          alt={candidateProfile?.full_name || 'Candidate'}
                          className="w-16 h-16 rounded-full border-4 border-[#0b1120] object-cover object-top shadow-lg bg-slate-900"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-full border-4 border-[#0b1120] bg-linear-to-br from-[#0a66c2] to-violet-400 flex items-center justify-center text-white font-extrabold text-lg shadow-lg">
                          {(candidateProfile?.full_name || 'C').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0a66c2]/20 border border-[#0a66c2]/40 text-[11px] font-medium text-sky-300">
                        <Linkedin className="w-3 h-3" />
                        linkedin.com/in/jishnunath
                      </span>
                    </div>

                    <h2 className="text-lg font-extrabold text-white">Jishnu Nath</h2>
                    <p className="text-xs sm:text-sm font-medium text-violet-300 mt-0.5">
                      AI &amp; Enterprise Cloud Solutions Architect &bull; CloudBaud LLC
                    </p>
                    <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      Bellevue, Washington, United States &bull; US Citizen
                    </p>

                    <p className="text-xs text-slate-300 leading-relaxed mt-3 pt-3 border-t border-white/10">
                      {role.headline}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 mt-4">
                      <a
                        href="https://www.linkedin.com/in/jishnunath"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0a66c2] hover:bg-[#004182] text-white font-semibold text-xs transition"
                      >
                        <Linkedin className="w-3.5 h-3.5" />
                        Connect / View Full Profile
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setActiveTab('schedule')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-400/40 bg-violet-400/10 hover:bg-violet-400/20 text-violet-200 font-semibold text-xs transition cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        Schedule Interview
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('qa')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-slate-200 font-medium text-xs transition cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Send Note
                      </button>
                    </div>
                  </div>
                </div>

                {/* Official LinkedIn Profile Badge Embed */}
                <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
                      Official LinkedIn Badge
                    </h3>
                    <span className="text-[10px] text-slate-500">
                      LinkedIn blocks full-page iframes; official badge shown below
                    </span>
                  </div>
                  <div className="flex justify-center py-1 overflow-x-auto">
                    <div
                      className="badge-base LI-profile-badge"
                      data-locale="en_US"
                      data-size="large"
                      data-theme="dark"
                      data-type="HORIZONTAL"
                      data-vanity="jishnunath"
                      data-version="v1"
                    >
                      <a
                        className="badge-base__link LI-simple-link text-xs text-sky-400 hover:underline"
                        href="https://www.linkedin.com/in/jishnunath?trk=profile-badge"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Jishnu Nath — LinkedIn Profile
                      </a>
                    </div>
                  </div>
                </div>

                {/* Role-Aligned Highlights */}
                {(role.highlights || []).length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-violet-300">
                      Experience &amp; Highlights
                    </h3>
                    <div className="space-y-3">
                      {role.highlights.map((h) => (
                        <div key={h.area} className="border-l-2 border-[#0a66c2]/70 pl-3">
                          <div className="text-sm font-semibold text-white">{h.area}</div>
                          <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{h.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Embedded Public LinkedIn Posts (if configured on the role entity) */}
                {Array.isArray(role.linkedinPosts) && role.linkedinPosts.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-violet-300">
                      Featured LinkedIn Posts
                    </h3>
                    <div className="space-y-3">
                      {role.linkedinPosts.map((embedUrl, idx) => (
                        <iframe
                          key={embedUrl || idx}
                          src={embedUrl}
                          title={`LinkedIn Post ${idx + 1}`}
                          className="w-full rounded-lg border border-white/10 bg-white"
                          style={{ height: '420px' }}
                          frameBorder="0"
                          allowFullScreen
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: GitHub Profile & Live Repositories (Left Split Panel) */}
            {activeTab === 'github' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('alignment')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-300 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Alignment
                  </button>
                  <a
                    href={`https://github.com/${GITHUB_USERNAME}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-white/15 text-white font-semibold text-xs transition"
                  >
                    <Github className="w-3.5 h-3.5" />
                    Open on GitHub
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {/* GitHub Profile Card (live from api.github.com with graceful fallback) */}
                <div className="rounded-xl border border-white/10 bg-[#0b1120] overflow-hidden">
                  <div className="h-20 bg-linear-to-r from-slate-900 via-[#161b22] to-purple-950/60 border-b border-white/5" />
                  <div className="px-4 sm:px-5 pb-5">
                    <div className="flex items-end justify-between gap-3 -mt-8 mb-3 relative z-10">
                      {ghProfile?.avatar_url ? (
                        <img
                          src={ghProfile.avatar_url}
                          alt={ghProfile.name || GITHUB_USERNAME}
                          className="w-16 h-16 rounded-full border-4 border-[#0b1120] object-cover shadow-lg bg-slate-900"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-full border-4 border-[#0b1120] bg-linear-to-br from-slate-700 to-violet-500 flex items-center justify-center text-white font-extrabold text-lg shadow-lg">
                          JN
                        </div>
                      )}
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/15 text-[11px] font-mono text-slate-300">
                        <Github className="w-3 h-3" />
                        github.com/{GITHUB_USERNAME}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 flex-wrap">
                      <div>
                        <h2 className="text-lg font-extrabold text-white">
                          {ghProfile?.name || 'Jishnu Nath'}
                        </h2>
                        <p className="text-xs font-mono text-slate-400">@{GITHUB_USERNAME}</p>
                      </div>
                      {ghProfile && (
                        <div className="flex items-center gap-3 text-[11px] text-slate-300">
                          <span>
                            <strong className="text-white">{ghProfile.public_repos ?? 0}</strong> repos
                          </span>
                          <span>
                            <strong className="text-white">{ghProfile.followers ?? 0}</strong> followers
                          </span>
                          <span>
                            <strong className="text-white">{ghProfile.following ?? 0}</strong> following
                          </span>
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed mt-3 pt-3 border-t border-white/10">
                      {ghProfile?.bio ||
                        'AI & Enterprise Cloud Solutions Architect • CloudBaud LLC — Building multi-cloud architectures, agentic AI systems, and full-stack platforms.'}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 mt-4">
                      <a
                        href={`https://github.com/${GITHUB_USERNAME}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-white font-semibold text-xs transition"
                      >
                        <Github className="w-3.5 h-3.5" />
                        View Full GitHub
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setActiveTab('schedule')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-400/40 bg-violet-400/10 hover:bg-violet-400/20 text-violet-200 font-semibold text-xs transition cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        Schedule Interview
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('qa')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-slate-200 font-medium text-xs transition cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Send Note
                      </button>
                    </div>
                  </div>
                </div>

                {/* Contribution Activity Chart */}
                <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-violet-300">
                      Contribution Activity
                    </h3>
                    <span className="text-[10px] text-slate-500">
                      GitHub blocks full-page iframes; live API &amp; graph shown below
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 border border-white/5 p-3 overflow-x-auto">
                    <img
                      src={`https://ghchart.rshah.org/5b21b6/${GITHUB_USERNAME}`}
                      alt={`${GITHUB_USERNAME} GitHub Contribution Graph`}
                      className="w-full h-auto opacity-90"
                      style={{ minWidth: '460px' }}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  </div>
                </div>

                {/* Live Public Repositories */}
                <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-violet-300 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5" />
                      Public Repositories
                    </h3>
                    {ghLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />}
                  </div>

                  {ghError && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                      {ghError}{' '}
                      <a
                        href={`https://github.com/${GITHUB_USERNAME}?tab=repositories`}
                        target="_blank"
                        rel="noreferrer"
                        className="underline text-violet-300 ml-1"
                      >
                        Browse repositories on GitHub
                      </a>
                    </div>
                  )}

                  {!ghLoading && !ghError && ghRepos.length === 0 && (
                    <p className="text-xs text-slate-400">
                      No public repositories returned.{' '}
                      <a
                        href={`https://github.com/${GITHUB_USERNAME}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-violet-300 hover:underline"
                      >
                        View profile on GitHub
                      </a>
                    </p>
                  )}

                  {ghRepos.length > 0 && (
                    <div className="space-y-2.5">
                      {ghRepos.map((repo) => {
                        const isPreviewOpen = previewRepo === repo.name;
                        return (
                          <div
                            key={repo.id}
                            className="rounded-lg border border-white/10 bg-white/2 p-3 space-y-2 hover:border-violet-400/30 transition"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <a
                                href={repo.html_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sm font-semibold text-violet-300 hover:underline flex items-center gap-1.5 min-w-0"
                              >
                                <span className="truncate">{repo.name}</span>
                                <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                              </a>
                              <button
                                type="button"
                                onClick={() => setPreviewRepo(isPreviewOpen ? null : repo.name)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-[11px] text-slate-300 transition cursor-pointer shrink-0"
                                title="Open interactive code preview via StackBlitz iframe"
                              >
                                <Code2 className="w-3 h-3 text-violet-400" />
                                {isPreviewOpen ? 'Hide Code' : 'Browse Code'}
                              </button>
                            </div>
                            {repo.description && (
                              <p className="text-xs text-slate-400 leading-relaxed">{repo.description}</p>
                            )}
                            <div className="flex items-center flex-wrap gap-3 text-[11px] text-slate-400">
                              {repo.language && (
                                <span className="inline-flex items-center gap-1">
                                  <span className="w-2 h-2 rounded-full bg-violet-400" />
                                  {repo.language}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <Star className="w-3 h-3" />
                                {repo.stargazers_count ?? 0}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <GitFork className="w-3 h-3" />
                                {repo.forks_count ?? 0}
                              </span>
                              {repo.updated_at && (
                                <span className="text-slate-500">
                                  Updated {new Date(repo.updated_at).toLocaleDateString()}
                                </span>
                              )}
                            </div>

                            {isPreviewOpen && (
                              <div className="pt-2">
                                <iframe
                                  src={`https://stackblitz.com/github/${GITHUB_USERNAME}/${repo.name}?embed=1&view=editor&theme=dark`}
                                  title={`${repo.name} interactive code preview`}
                                  className="w-full rounded-lg border border-white/10 bg-slate-950"
                                  style={{ height: '420px' }}
                                  allow="accelerometer; ambient-light-sensor; camera; encrypted-media; geolocation; gyroscope; hid; microphone; midi; payment; usb; vr; xr-spatial-tracking"
                                  sandbox="allow-forms allow-modals allow-popups allow-presentation allow-same-origin allow-scripts"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* DRAGGABLE VERTICAL SPLIT HANDLE (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize editor panels"
          onMouseDown={() => setDragging(true)}
          onDoubleClick={() => setLeftPct(45)}
          title="Drag to resize panels (double-click to reset)"
          className="hidden lg:flex w-1.5 shrink-0 items-center justify-center cursor-col-resize group transition-colors hover:bg-violet-400/30"
          style={{
            background: dragging ? 'var(--accent)' : 'var(--border)',
          }}
        >
          <GripVertical className="w-3 h-3 text-slate-400 group-hover:text-violet-300 pointer-events-none" />
        </div>

        {/* RIGHT EDITOR PANEL: Cover Letter Doc Preview (when activeTab === 'cover-letter') OR Resume PDF Viewer */}
        <section
          className={`flex-1 min-w-0 min-h-0 ${
            mobilePane === 'preview' ? 'flex' : 'hidden'
          } lg:flex flex-col overflow-hidden isolate`}
          style={{ background: 'var(--bg-primary)' }}
        >
          {isCoverLetterView ? (
            <>
              {/* Cover Letter Document Ribbon Bar */}
              <div
                className="px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 text-[11px]"
                style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
              >
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-purple-400/30 bg-[#381850]/70 text-purple-200 font-semibold">
                    <FileText className="w-3.5 h-3.5" />
                    Cover Letter &bull; Page 1
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 text-[10px] font-medium text-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Live Preview
                  </span>

                  <span className="h-4 w-px bg-white/10 mx-0.5 hidden sm:inline-block" />

                  <div className="inline-flex items-center rounded-md border border-white/10 bg-white/3 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        setCoverLetterAutoFit(false);
                        setCoverLetterZoom((z) => Math.max(40, z - 10));
                      }}
                      title="Zoom out"
                      className="px-2 py-1 text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-2 py-1 font-mono text-slate-200 border-x border-white/10 min-w-12 text-center">
                      {effectiveCoverLetterZoom}%
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCoverLetterAutoFit(false);
                        setCoverLetterZoom((z) => Math.min(130, z + 10));
                      }}
                      title="Zoom in"
                      className="px-2 py-1 text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {(!coverLetterAutoFit || effectiveCoverLetterZoom !== 100) && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoverLetterAutoFit(true);
                        setCoverLetterZoom(100);
                      }}
                      className={`px-2 py-1 rounded-md border transition cursor-pointer ${
                        coverLetterAutoFit
                          ? 'border-violet-400/40 bg-violet-400/15 text-violet-200'
                          : 'border-white/10 bg-white/3 text-slate-300 hover:text-white'
                      }`}
                    >
                      Fit
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePrintCoverLetterDoc}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/10 bg-white/3 hover:bg-white/10 text-slate-300 transition cursor-pointer"
                    title="Print or Save Cover Letter as 1-Page PDF"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Print / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyCoverLetterHtml}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/10 bg-white/3 hover:bg-white/10 text-slate-300 transition cursor-pointer"
                    title="Copy formatted HTML cover letter"
                  >
                    {copiedCoverHtml ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{copiedCoverHtml ? 'Copied' : 'Copy HTML'}</span>
                  </button>
                  {candidateProfile?.base_cover_letter_pdf_url && (
                    <a
                      href={candidateProfile.base_cover_letter_pdf_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/10 bg-white/3 hover:bg-white/10 text-slate-300 transition"
                      title="Open extracted base 1-page PDF"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Base PDF</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Live Page-1 Cover Letter Document Canvas (strictly hydrated from Supabase candidate_profile) */}
              <div ref={coverLetterContainerRef} className="flex-1 min-h-0 overflow-auto bg-[#1e2433] p-3 sm:p-7">
                <div
                  className="mx-auto"
                  style={
                    effectiveCoverLetterZoom < 100
                      ? {
                          width: `${Math.round(740 * (effectiveCoverLetterZoom / 100))}px`,
                          height:
                            coverLetterFitMetrics.docHeight > 0
                              ? `${Math.ceil(coverLetterFitMetrics.docHeight * (effectiveCoverLetterZoom / 100))}px`
                              : undefined,
                          overflow: 'hidden',
                        }
                      : { maxWidth: '740px' }
                  }
                >
                  <div
                    ref={coverLetterDocRef}
                    className="transition-transform space-y-3"
                    style={{
                      width: effectiveCoverLetterZoom < 100 ? '740px' : '100%',
                      transform: effectiveCoverLetterZoom !== 100 ? `scale(${effectiveCoverLetterZoom / 100})` : undefined,
                      transformOrigin: 'top left',
                    }}
                  >
                  {isInternalAdmin && coverLetterSection === 'body' && (
                    <div className="rounded-lg border border-white/10 bg-slate-900/80 px-4 py-2 text-[11px] text-slate-300 flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate">
                        <strong className="text-slate-400">To:</strong>{' '}
                        <span className="font-mono text-violet-300">
                          {coverLetterEmail.trim() || 'recruiter@company.com'}
                        </span>
                      </span>
                      <span className="truncate">
                        <strong className="text-slate-400">Subject:</strong>{' '}
                        <span className="text-white">{clEffectiveSubject}</span>
                      </span>
                    </div>
                  )}
                  <CoverLetterDocument
                    profile={effectiveProfile}
                    role={role}
                    dateLabel={cl.dateLabel}
                    roleReLine={clRoleReLine}
                    salutationName={cl.salutationName}
                    paragraphs={clEffectiveParagraphs}
                    workspaceUrl={clPersonalizedUrl}
                    activeSection={isInternalAdmin ? coverLetterSection : null}
                    onSelectLinkedIn={() => setActiveTab('linkedin')}
                    onSelectGitHub={() => setActiveTab('github')}
                  />
                  </div>
                </div>
              </div>
            </>
          ) : showingJdEditorInRightPane ? (
            <RichDocumentEditorPane
              title={role.roleTitle || role.name}
              company={role.company}
              department={role.department}
              sourceUrl={jdUrlDraft || role.jobDescriptionUrl || ''}
              fileUrl={role.jobDescriptionFileUrl || ''}
              filename={role.jobDescriptionFilename || ''}
              mimeType={role.jobDescriptionMimeType || ''}
              uploadedAtLabel={jdUploadedAtLabel}
              headline={role.headline || ''}
              fontFamily={role.jobDescriptionFontFamily || ''}
              textValue={jdDraft}
              htmlValue={jdHtmlDraft}
              editable={isInternalAdmin}
              autoSave={jdAutoSave}
              onToggleAutoSave={setJdAutoSave}
              saving={savingJd}
              dirty={jdDirty}
              savedStatusText={jdLastSavedAt}
              errorText={jdSaveError}
              defaultMode={jdDefaultMode}
              dragging={dragging}
              onUploadClick={() => jdFileInputRef.current?.click()}
              onContentChange={({ text, html }) => {
                setJdDraft(text);
                setJdHtmlDraft(html);
              }}
              onSave={(payload) => void handleSaveJobDescription(payload)}
              leftRibbonSlot={
                <div
                  className="inline-flex items-center rounded-md border overflow-hidden mr-1"
                  style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
                >
                  <button
                    type="button"
                    onClick={() => setRightDocSource('jd')}
                    className="px-2 py-1 font-medium transition cursor-pointer"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    Client JD
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRightDocSource('resume');
                      setPdfPage(1);
                    }}
                    className="px-2 py-1 font-medium transition cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Resume PDF
                  </button>
                </div>
              }
            />
          ) : (
            <>
              {/* Document Ribbon Bar (Source Switcher, Page Jump, Zoom, Print, Copy URL) */}
              <div
                className="px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs"
                style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
              >
                {/* Left Ribbon Group: Document Source + Page Jump + Zoom */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {isJdBlade && (
                    <div
                      className="inline-flex items-center rounded-md border overflow-hidden mr-1"
                      style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
                    >
                      <button
                        type="button"
                        onClick={() => setRightDocSource('jd')}
                        className="px-2 py-1 font-medium transition cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Client JD
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRightDocSource('resume');
                          setPdfPage(1);
                        }}
                        className="px-2 py-1 font-medium transition cursor-pointer"
                        style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        Resume PDF
                      </button>
                    </div>
                  )}

                  <div
                    className="inline-flex items-center rounded-md border overflow-hidden"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
                  >
                    {[1, 2].map((pg) => (
                      <button
                        key={pg}
                        type="button"
                        onClick={() => setPdfPage(pg)}
                        className="px-2 py-1 font-medium transition cursor-pointer"
                        style={
                          pdfPage === pg
                            ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                            : { color: 'var(--text-muted)' }
                        }
                      >
                        Page {pg}
                      </button>
                    ))}
                  </div>

                  <span className="h-4 w-px mx-0.5 hidden sm:inline-block" style={{ background: 'var(--border)' }} />

                  <div
                    className="inline-flex items-center rounded-md border overflow-hidden"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setFitMode('custom');
                        setPdfZoom((z) => Math.max(60, z - 15));
                      }}
                      title="Zoom out"
                      className="px-2 py-1 transition cursor-pointer hover:opacity-80"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span
                      className="px-2 py-1 font-mono border-x min-w-12 text-center"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                      {fitMode === 'FitH' ? 'Fit' : `${pdfZoom}%`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFitMode('custom');
                        setPdfZoom((z) => Math.min(200, z + 15));
                      }}
                      title="Zoom in"
                      className="px-2 py-1 transition cursor-pointer hover:opacity-80"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setFitMode('FitH');
                      setPdfZoom(100);
                    }}
                    className="px-2 py-1 rounded-md border text-xs font-medium transition cursor-pointer"
                    style={
                      fitMode === 'FitH'
                        ? {
                            borderColor: 'var(--accent)',
                            background: 'var(--accent-soft)',
                            color: 'var(--accent)',
                          }
                        : {
                            borderColor: 'var(--border)',
                            background: 'var(--bg-surface)',
                            color: 'var(--text-muted)',
                          }
                    }
                  >
                    Fit Width
                  </button>
                </div>

                {/* Right Ribbon Group: Print, Copy Link */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        pdfFrameRef.current?.contentWindow?.focus();
                        pdfFrameRef.current?.contentWindow?.print();
                      } catch {
                        window.open(activePdfUrl, '_blank', 'noopener,noreferrer');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border transition cursor-pointer hover:opacity-80"
                    style={{
                      borderColor: 'var(--border)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                    title="Print resume"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const fullUrl = new URL(activePdfUrl, window.location.origin).href;
                        await navigator.clipboard.writeText(fullUrl);
                        setCopiedPdfUrl(true);
                        setTimeout(() => setCopiedPdfUrl(false), 1800);
                      } catch {}
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border transition cursor-pointer hover:opacity-80"
                    style={{
                      borderColor: 'var(--border)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                    title="Copy direct PDF URL"
                  >
                    {copiedPdfUrl ? (
                      <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">{copiedPdfUrl ? 'Copied' : 'PDF Link'}</span>
                  </button>
                </div>
              </div>

              {/* Mobile native PDF fallback banner (Android/Samsung browsers often block inline PDF iframes) */}
              <div
                className="lg:hidden px-3 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Mobile browsers may not display embedded PDFs inline — tap Open or Download below.
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={activePdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-medium"
                    style={{
                      borderColor: 'var(--border)',
                      background: 'var(--bg-secondary)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open PDF</span>
                  </a>
                  <a
                    href={activePdfUrl}
                    download={role.resumeFilename}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold"
                    style={{
                      background: 'var(--accent)',
                      color: 'var(--accent-fg, #ffffff)',
                    }}
                  >
                    <Download className="w-3 h-3" />
                    <span>Download PDF</span>
                  </a>
                </div>
              </div>

              {/* Embedded PDF Canvas */}
              <div className="relative flex-1 min-h-0" style={{ background: 'var(--bg-primary)' }}>
                <iframe
                  ref={pdfFrameRef}
                  key={`${activePdfUrl}-${pdfPage}-${fitMode}-${pdfZoom}`}
                  title={`${effectiveProfile?.full_name || 'Jishnu Nath'} — Resume`}
                  src={`${activePdfUrl}#page=${pdfPage}&${fitMode === 'FitH' ? 'view=FitH' : `zoom=${pdfZoom}`}`}
                  className={`w-full h-full border-0 ${dragging ? 'pointer-events-none' : ''}`}
                />
              </div>
            </>
          )}
        </section>
      </div>

      {/* Admin-only Cover Letter Recruiter Invite Modal */}
      {isInternalAdmin && (
        <RecruiterInviteModal
          isOpen={inviteModalOpen}
          onClose={() => setInviteModalOpen(false)}
          role={role}
          profile={effectiveProfile}
          initialParams={inviteModalInitialParams}
          onInviteSent={(info) => {
            if (info?.recruiterName) {
              setCoverLetterOverrides((prev) => ({ ...prev, recruiterName: info.recruiterName }));
            }
            if (info?.to) {
              setCoverLetterEmail(info.to);
            }
            if (info?.recruiterName || info?.to) {
              void persistRecruiterIdentity({
                name: info.recruiterName || cl.recruiterName,
                email: info.to || coverLetterEmail,
                source: 'Cover Letter Email',
                syncCrm: false,
              });
            }
            if (info?.sentResult) {
              setCoverLetterSent(info.sentResult);
            }
            if (linkedDeal && linkedDeal.stage === 'qualify') {
              void advanceDealToDevelop();
            }
          }}
        />
      )}
    </div>
  );
}
