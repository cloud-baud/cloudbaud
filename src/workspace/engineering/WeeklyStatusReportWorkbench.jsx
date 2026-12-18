import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileCode2,
  GitBranch,
  Import,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  EditorRibbon,
  SplitPane,
  buildStandardRibbon,
} from 'synolic.core/blueprints';
import { formatTimeWithZone } from 'synolic.core/footer';
import {
  PaperInput,
  PaperTextarea,
} from '@/shared/components/PaperInlineControls';
import { useAuth } from '@/shared/contexts/AuthContext';
import {
  detectWorkspaceFromPath,
  notifyWsrListUpdated,
} from '@/shared/lib/synolicPrimitives';
import {
  archiveSpokeEntity,
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

const WSR_STATUS_OPTIONS = ['Draft', 'In Review', 'Final', 'Sent'];
const SPLIT_STORAGE_KEY = 'cbdc_wsr_split_orientation';

const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseUtcDate(iso) {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function toIsoUtc(dateObj) {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) return '';
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addUtcDays(iso, days) {
  const d = parseUtcDate(iso);
  if (!d) return '';
  d.setUTCDate(d.getUTCDate() + Number(days || 0));
  return toIsoUtc(d);
}

function formatShortUtcDate(iso, includeYear = false) {
  const d = parseUtcDate(iso);
  if (!d) return iso || '';
  const dayName = DAY_NAMES_SHORT[d.getUTCDay()];
  const monthName = MONTH_NAMES_SHORT[d.getUTCMonth()];
  const dayNum = d.getUTCDate();
  return includeYear
    ? `${dayName}, ${monthName} ${dayNum}, ${d.getUTCFullYear()}`
    : `${dayName}, ${monthName} ${dayNum}`;
}

function formatGeneratedDateUs() {
  const now = new Date();
  return `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`;
}

function formatReportingPeriod({ sprint_label, week_label, period_start, period_end, period_note }) {
  const sprint = String(sprint_label || '').trim();
  const week = String(week_label || '').trim();
  const prefix = [sprint, week].filter(Boolean).join(' – ');
  const startDt = parseUtcDate(period_start);
  const endDt = parseUtcDate(period_end);

  let dateRange = '';
  if (startDt && endDt) {
    const sameYear = startDt.getUTCFullYear() === endDt.getUTCFullYear();
    dateRange = `${formatShortUtcDate(period_start, !sameYear)} – ${formatShortUtcDate(period_end, true)}`;
  } else if (startDt) {
    dateRange = formatShortUtcDate(period_start, true);
  } else if (endDt) {
    dateRange = formatShortUtcDate(period_end, true);
  }

  const base = [prefix, dateRange].filter(Boolean).join(' | ');
  const note = String(period_note || '').trim();
  return note ? `${base} (${note})` : base;
}

function computeNextSprintWeekMeta({ sprint_label, week_label, period_end }) {
  const sprintNumMatch = String(sprint_label || '').match(/(\d+)/);
  const weekNumMatch = String(week_label || '').match(/(\d+)/);
  const sprintNum = sprintNumMatch ? Number(sprintNumMatch[1]) : 0;
  const weekNum = weekNumMatch ? Number(weekNumMatch[1]) : 1;

  let nextSprintNum = sprintNum;
  let nextWeekNum = weekNum + 1;
  if (weekNum >= 2) {
    nextSprintNum = sprintNum + 1;
    nextWeekNum = 1;
  }

  const nextStart = period_end ? addUtcDays(period_end, 1) : toIsoUtc(new Date());
  const nextEnd = addUtcDays(nextStart, 6);
  const nextReportingDate = addUtcDays(nextEnd, 1);

  return {
    sprint_label: `Sprint ${nextSprintNum}`,
    week_label: `Week ${nextWeekNum}`,
    period_start: nextStart,
    period_end: nextEnd,
    reporting_date: nextReportingDate,
  };
}

function computeNextTargetsSubtitle(form) {
  const meta = computeNextSprintWeekMeta(form);
  const startDt = parseUtcDate(meta.period_start);
  const endDt = parseUtcDate(meta.period_end);
  if (!startDt || !endDt) return '';
  const sameYear = startDt.getUTCFullYear() === endDt.getUTCFullYear();
  const range = `${formatShortUtcDate(meta.period_start, !sameYear)} – ${formatShortUtcDate(meta.period_end, true)}`;
  return `${meta.sprint_label} – ${meta.week_label}: ${range}`;
}

function buildWsrEntityName(form) {
  const prefix = [form.sprint_label, form.week_label].filter(Boolean).join(' – ') || 'Weekly Status Report';
  const startDt = parseUtcDate(form.period_start);
  const endDt = parseUtcDate(form.period_end);
  if (startDt && endDt) {
    const startStr = `${MONTH_NAMES_SHORT[startDt.getUTCMonth()]} ${startDt.getUTCDate()}`;
    const endStr = `${MONTH_NAMES_SHORT[endDt.getUTCMonth()]} ${endDt.getUTCDate()}, ${endDt.getUTCFullYear()}`;
    return `${prefix} (${startStr} – ${endStr})`;
  }
  return prefix;
}

function buildWsrSlug(workspaceSlug, form, suffix = '') {
  const ws = String(workspaceSlug || 'cloudbaud').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const sprint = String(form.sprint_label || 'sprint-0').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const week = String(form.week_label || 'week-1').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const tail = suffix ? `-${suffix}` : '';
  return `wsr-${ws}-${sprint}-${week}${tail}`;
}

function normalizeBullets(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return { title: item, detail: '' };
      if (item && typeof item === 'object') {
        return {
          title: String(item.title ?? ''),
          detail: String(item.detail ?? ''),
        };
      }
      return null;
    })
    .filter(Boolean);
}

function rowToForm(row, workspaceSlug) {
  const period_start = String(row?.period_start || '');
  const period_end = String(row?.period_end || '');
  const period_note = String(row?.period_note || '');
  const sprint_label = String(row?.sprint_label || 'Sprint 0');
  const week_label = String(row?.week_label || 'Week 1');
  const base = {
    workspace_slug: String(row?.workspace_slug || workspaceSlug || 'cloudbaud'),
    contract_number: String(row?.contract_number || ''),
    sprint_label,
    week_label,
    period_start,
    period_end,
    period_note,
    reporting_period:
      String(row?.reporting_period || '').trim() ||
      formatReportingPeriod({ sprint_label, week_label, period_start, period_end, period_note }),
    reporting_date: String(row?.reporting_date || (period_end ? addUtcDays(period_end, 1) : '')),
    project_sponsor: String(row?.project_sponsor || ''),
    sponsor_title: String(row?.sponsor_title || ''),
    prepared_by: String(row?.prepared_by || ''),
    program_site_url: String(row?.program_site_url || ''),
    status: String(row?.status || 'Draft'),
    report_summary: String(row?.report_summary || ''),
    work_accomplished: normalizeBullets(row?.work_accomplished),
    next_week_targets: normalizeBullets(row?.next_week_targets),
    risks_bottlenecks: normalizeBullets(row?.risks_bottlenecks),
    conclusions_recommendations: String(row?.conclusions_recommendations || ''),
    markdown_override: String(row?.markdown_override || ''),
  };
  return base;
}

function buildNextDraftForm(latestRow, workspaceSlug, user) {
  if (latestRow) {
    const prev = rowToForm(latestRow, workspaceSlug);
    const meta = computeNextSprintWeekMeta(prev);
    const nextPeriodNote = '';
    return {
      workspace_slug: workspaceSlug,
      contract_number: prev.contract_number,
      sprint_label: meta.sprint_label,
      week_label: meta.week_label,
      period_start: meta.period_start,
      period_end: meta.period_end,
      period_note: nextPeriodNote,
      reporting_period: formatReportingPeriod({
        ...meta,
        period_note: nextPeriodNote,
      }),
      reporting_date: meta.reporting_date,
      project_sponsor: prev.project_sponsor,
      sponsor_title: prev.sponsor_title,
      prepared_by: prev.prepared_by,
      program_site_url: prev.program_site_url,
      status: 'Draft',
      report_summary: '',
      work_accomplished: normalizeBullets(prev.next_week_targets),
      next_week_targets: [],
      risks_bottlenecks: [],
      conclusions_recommendations: '',
      markdown_override: '',
    };
  }

  const today = toIsoUtc(new Date());
  const end = addUtcDays(today, 6);
  const reportingDate = addUtcDays(end, 1);
  const preparedName = user?.user_metadata?.full_name || user?.full_name || 'Jishnu Nath';
  const preparedEmail = user?.email || 'jish.nath@cloudbaud.com';
  return {
    workspace_slug: workspaceSlug,
    contract_number: '',
    sprint_label: 'Sprint 0',
    week_label: 'Week 1',
    period_start: today,
    period_end: end,
    period_note: '',
    reporting_period: formatReportingPeriod({
      sprint_label: 'Sprint 0',
      week_label: 'Week 1',
      period_start: today,
      period_end: end,
      period_note: '',
    }),
    reporting_date: reportingDate,
    project_sponsor: '',
    sponsor_title: '',
    prepared_by: `${preparedName} | ${preparedEmail}`,
    program_site_url: '',
    status: 'Draft',
    report_summary: '',
    work_accomplished: [],
    next_week_targets: [],
    risks_bottlenecks: [],
    conclusions_recommendations: '',
    markdown_override: '',
  };
}

function canonicalFormSnapshot(form) {
  return JSON.stringify({
    workspace_slug: form.workspace_slug,
    contract_number: form.contract_number,
    sprint_label: form.sprint_label,
    week_label: form.week_label,
    period_start: form.period_start,
    period_end: form.period_end,
    period_note: form.period_note,
    reporting_period: form.reporting_period,
    reporting_date: form.reporting_date,
    project_sponsor: form.project_sponsor,
    sponsor_title: form.sponsor_title,
    prepared_by: form.prepared_by,
    program_site_url: form.program_site_url,
    status: form.status,
    report_summary: form.report_summary,
    work_accomplished: form.work_accomplished,
    next_week_targets: form.next_week_targets,
    risks_bottlenecks: form.risks_bottlenecks,
    conclusions_recommendations: form.conclusions_recommendations,
    markdown_override: form.markdown_override || '',
  });
}

function sortWsrDesc(rows) {
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => {
    const endA = String(a?.period_end || '');
    const endB = String(b?.period_end || '');
    if (endA !== endB) return endB.localeCompare(endA);
    const crA = String(a?.created_at || '');
    const crB = String(b?.created_at || '');
    return crB.localeCompare(crA);
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const URL_REGEX = /(https?:\/\/[^\s<>"')]+)/gi;

function renderTextWithLinks(text) {
  const raw = String(text || '');
  if (!raw) return null;
  const parts = [];
  let lastIndex = 0;
  let match;
  URL_REGEX.lastIndex = 0;
  while ((match = URL_REGEX.exec(raw)) !== null) {
    if (match.index > lastIndex) parts.push(raw.slice(lastIndex, match.index));
    const url = match[0];
    parts.push(
      <a
        key={`${match.index}-${url}`}
        href={url}
        target="_blank"
        rel="noreferrer"
        className="underline break-all"
        style={{ color: '#0369a1' }}
      >
        {url}
      </a>
    );
    lastIndex = URL_REGEX.lastIndex;
  }
  if (lastIndex < raw.length) parts.push(raw.slice(lastIndex));
  return parts;
}

function linkifyHtml(text) {
  const raw = String(text || '');
  if (!raw) return '';
  let out = '';
  let lastIndex = 0;
  let match;
  URL_REGEX.lastIndex = 0;
  while ((match = URL_REGEX.exec(raw)) !== null) {
    if (match.index > lastIndex) out += escapeHtml(raw.slice(lastIndex, match.index));
    const url = match[0];
    out += `<a href="${escapeHtml(url)}" style="color:#0369a1;text-decoration:underline;word-break:break-all;">${escapeHtml(url)}</a>`;
    lastIndex = URL_REGEX.lastIndex;
  }
  if (lastIndex < raw.length) out += escapeHtml(raw.slice(lastIndex));
  return out;
}

function buildWsrMarkdown(form) {
  const nextSub = computeNextTargetsSubtitle(form);
  const fmtBullets = (items) => {
    const clean = (items || []).filter((i) => i.title.trim() || i.detail.trim());
    if (clean.length === 0) return '_None logged._';
    return clean
      .map((i) => {
        const titleLine = `- **${i.title.trim() || 'Item'}**`;
        return i.detail.trim() ? `${titleLine}  \n  ${i.detail.trim()}` : titleLine;
      })
      .join('\n');
  };

  const sponsorLine = form.sponsor_title
    ? `${form.project_sponsor || '—'} (${form.sponsor_title})`
    : form.project_sponsor || '—';

  return [
    '# WEEKLY STATUS REPORT',
    '',
    `**Project Sponsor:** ${sponsorLine}`,
    `**Reporting Period:** ${form.reporting_period || '—'}`,
    `**Reporting Date:** ${form.reporting_date || '—'}`,
    `**Prepared By:** ${form.prepared_by || '—'}`,
    '',
    '## REPORT SUMMARY',
    form.report_summary?.trim() || '_No summary entered yet._',
    '',
    '## WORK ACCOMPLISHED',
    fmtBullets(form.work_accomplished),
    '',
    `## NEXT WEEK'S TARGETS${nextSub ? ` (${nextSub})` : ''}`,
    fmtBullets(form.next_week_targets),
    '',
    '## RISKS & BOTTLENECKS',
    fmtBullets(form.risks_bottlenecks),
    '',
    '## CONCLUSIONS / RECOMMENDATIONS',
    form.conclusions_recommendations?.trim() || '_None._',
    '',
  ].join('\n');
}

function buildWsrPrintHtml(form) {
  const nextSub = computeNextTargetsSubtitle(form);
  const summaryHtml = String(form.report_summary || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 8pt;line-height:1.48;white-space:pre-wrap;">${linkifyHtml(p)}</p>`)
    .join('');

  const renderBulletsHtml = (items) => {
    const clean = (items || []).filter((i) => i.title.trim() || i.detail.trim());
    if (clean.length === 0) {
      return '<p style="margin:0 0 8pt;color:#64748b;font-style:italic;">None logged.</p>';
    }
    return `<ul style="margin:4pt 0 10pt 16pt;padding:0;list-style-type:disc;">${clean
      .map(
        (i) =>
          `<li style="margin:0 0 7pt;"><div style="font-weight:700;color:#111827;">${escapeHtml(
            i.title.trim() || 'Item'
          )}</div>${
            i.detail.trim()
              ? `<div style="margin-top:2pt;padding-left:6pt;color:#1f2937;white-space:pre-wrap;">${linkifyHtml(
                  i.detail.trim()
                )}</div>`
              : ''
          }</li>`
      )
      .join('')}</ul>`;
  };

  const sponsorDisp = form.sponsor_title
    ? `${form.project_sponsor || '—'} · ${form.sponsor_title}`
    : form.project_sponsor || '—';

  const footerRight = [form.contract_number ? `Contract ${form.contract_number}` : '', form.workspace_slug]
    .filter(Boolean)
    .join(' · ');

  return `<!doctype html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(buildWsrEntityName(form))}</title>
  <style>
    @page { size: letter; margin: 0.75in; }
    body { font-family: 'Calibri', 'Segoe UI', Arial, sans-serif; color: #111827; background: #ffffff; font-size: 10.5pt; line-height: 1.45; margin: 0; padding: 0; }
    h1 { text-align: center; font-size: 16pt; font-weight: 700; letter-spacing: 0.04em; margin: 0 0 18pt; color: #0f172a; }
    .meta-block { margin-bottom: 16pt; }
    .meta-label { font-weight: 700; color: #0f172a; margin-bottom: 2pt; }
    .meta-val { padding-left: 16pt; margin-bottom: 8pt; color: #1f2937; word-break: break-word; }
    h2 { font-size: 11.5pt; font-weight: 700; letter-spacing: 0.03em; margin: 14pt 0 6pt; color: #0f172a; text-transform: uppercase; }
    h2 .sub { font-weight: 400; text-transform: none; color: #475569; font-size: 9.5pt; }
    .footer { margin-top: 24pt; padding-top: 8pt; border-top: 0.5pt solid #cbd5e1; font-size: 8.5pt; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <h1>WEEKLY STATUS REPORT</h1>
  <div class="meta-block">
    <div class="meta-label">Project Sponsor</div>
    <div class="meta-val">${escapeHtml(sponsorDisp)}</div>
    <div class="meta-label">Reporting Period</div>
    <div class="meta-val">${escapeHtml(form.reporting_period || '—')}</div>
    <div class="meta-label">Reporting Date</div>
    <div class="meta-val">${escapeHtml(form.reporting_date || '—')}</div>
    <div class="meta-label">Prepared By</div>
    <div class="meta-val">${escapeHtml(form.prepared_by || '—')}</div>
  </div>
  <h2>REPORT SUMMARY</h2>
  ${summaryHtml || '<p style="margin:0 0 8pt;color:#64748b;font-style:italic;">No summary entered yet.</p>'}
  <h2>WORK ACCOMPLISHED</h2>
  ${renderBulletsHtml(form.work_accomplished)}
  <h2>NEXT WEEK'S TARGETS${nextSub ? ` <span class="sub">(${escapeHtml(nextSub)})</span>` : ''}</h2>
  ${renderBulletsHtml(form.next_week_targets)}
  <h2>RISKS &amp; BOTTLENECKS</h2>
  ${renderBulletsHtml(form.risks_bottlenecks)}
  <h2>CONCLUSIONS / RECOMMENDATIONS</h2>
  <p style="margin:0 0 8pt;line-height:1.48;white-space:pre-wrap;">${linkifyHtml(form.conclusions_recommendations || 'None.')}</p>
  <div class="footer">
    <span>Generated on ${escapeHtml(formatGeneratedDateUs())}</span>
    <span>${escapeHtml(footerRight || 'Weekly Status Report')} · ${escapeHtml(form.status || 'Draft')}</span>
  </div>
</body>
</html>`;
}

function RepeatableSectionEditor({
  title,
  items,
  onChange,
  fieldInputStyle,
  titlePlaceholder,
  detailPlaceholder,
  extraHeaderAction = null,
}) {
  const handleAdd = () => {
    onChange([...(items || []), { title: '', detail: '' }]);
  };

  const handleUpdate = (idx, field, val) => {
    const next = (items || []).map((it, i) => (i === idx ? { ...it, [field]: val } : it));
    onChange(next);
  };

  const handleRemove = (idx) => {
    onChange((items || []).filter((_, i) => i !== idx));
  };

  const handleMove = (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= (items || []).length) return;
    const next = [...items];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onChange(next);
  };

  return (
    <section
      className="rounded border p-2 space-y-2"
      style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold tracking-wide uppercase" style={{ color: 'var(--text-primary)' }}>
          {title} ({(items || []).length})
        </span>
        <div className="flex items-center gap-1">
          {extraHeaderAction}
          <button
            type="button"
            onClick={handleAdd}
            className="h-6 px-2 rounded border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--accent)' }}
          >
            <Plus className="w-3 h-3" />
            <span>Add Item</span>
          </button>
        </div>
      </div>

      {(!items || items.length === 0) ? (
        <div className="text-[11px] py-1.5 px-1" style={{ color: 'var(--text-muted)' }}>
          No items yet. Click &ldquo;Add Item&rdquo; to add a bullet.
        </div>
      ) : (
        <div className="space-y-1.5">
          {items.map((item, idx) => (
            <div
              key={idx}
              className="rounded border p-1.5 space-y-1"
              style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
            >
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={item.title}
                  onChange={(e) => handleUpdate(idx, 'title', e.target.value)}
                  placeholder={titlePlaceholder}
                  className="flex-1 h-7 px-2 rounded border text-xs font-semibold"
                  style={fieldInputStyle}
                />
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => handleMove(idx, -1)}
                  className="h-7 w-6 rounded border flex items-center justify-center cursor-pointer disabled:opacity-35"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                  title="Move up"
                  aria-label="Move item up"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === items.length - 1}
                  onClick={() => handleMove(idx, 1)}
                  className="h-7 w-6 rounded border flex items-center justify-center cursor-pointer disabled:opacity-35"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                  title="Move down"
                  aria-label="Move item down"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemove(idx)}
                  className="h-7 w-6 rounded border flex items-center justify-center cursor-pointer hover:opacity-80"
                  style={{ borderColor: 'var(--border)', color: 'var(--status-error)' }}
                  title="Remove item"
                  aria-label="Remove item"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <textarea
                rows={2}
                value={item.detail}
                onChange={(e) => handleUpdate(idx, 'detail', e.target.value)}
                placeholder={detailPlaceholder}
                className="w-full p-1.5 rounded border text-xs leading-snug"
                style={fieldInputStyle}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function WeeklyStatusReportWorkbench({ workspaceSlug = null }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, viewAs } = useAuth();

  const resolvedWorkspaceSlug = useMemo(
    () =>
      String(workspaceSlug || viewAs?.workspace || detectWorkspaceFromPath(location.pathname) || 'cloudbaud')
        .trim()
        .toLowerCase(),
    [workspaceSlug, viewAs?.workspace, location.pathname]
  );

  const wsrParam = searchParams.get('wsr') || '';

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedWsrId, setSelectedWsrId] = useState(null);
  const [selectedSlug, setSelectedSlug] = useState('');
  const [form, setForm] = useState(() => buildNextDraftForm(null, resolvedWorkspaceSlug, user));
  const [reportingPeriodCustom, setReportingPeriodCustom] = useState(false);
  const [reportingDateCustom, setReportingDateCustom] = useState(false);

  const [rightMode, setRightMode] = useState('preview'); // 'preview' | 'markdown'
  const [splitOrientation, setSplitOrientation] = useState(() => {
    try {
      const saved = localStorage.getItem(SPLIT_STORAGE_KEY);
      if (saved === 'vertical' || saved === 'horizontal' || saved === 'none') return saved;
    } catch {
      // ignore storage read errors
    }
    return 'vertical';
  });
  const [swapped, setSwapped] = useState(false);
  const [autoSave, setAutoSave] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);

  const autoSaveTimer = useRef(null);
  const lastSavedSnapshotRef = useRef('');
  const creatingNewRef = useRef(false);

  const hydrateFromRow = useCallback(
    (row) => {
      if (!row) return;
      const nextForm = rowToForm(row, resolvedWorkspaceSlug);
      const computedPeriod = formatReportingPeriod(nextForm);
      const computedRepDate = nextForm.period_end ? addUtcDays(nextForm.period_end, 1) : '';
      setSelectedWsrId(row.id);
      setSelectedSlug(row.slug || '');
      setForm(nextForm);
      setReportingPeriodCustom(Boolean(nextForm.reporting_period && nextForm.reporting_period !== computedPeriod));
      setReportingDateCustom(Boolean(nextForm.reporting_date && computedRepDate && nextForm.reporting_date !== computedRepDate));
      lastSavedSnapshotRef.current = canonicalFormSnapshot(nextForm);
      setDirty(false);
      setStatusMsg('');
      setConfirmArchive(false);
    },
    [resolvedWorkspaceSlug]
  );

  const loadReports = useCallback(
    async ({ forceRefresh = false } = {}) => {
      setLoading(true);
      setError('');
      try {
        const rows = await listSpokeEntities('weekly_status_report', {
          limit: 100,
          filters: { workspace_slug: resolvedWorkspaceSlug },
          forceRefresh,
        });
        const sorted = sortWsrDesc(rows);
        setReports(sorted);
        return sorted;
      } catch (err) {
        setError(err?.message || 'Failed to load Weekly Status Reports');
        return [];
      } finally {
        setLoading(false);
      }
    },
    [resolvedWorkspaceSlug]
  );

  const createNextReport = useCallback(
    async (baseList) => {
      const sorted = sortWsrDesc(baseList || reports);
      const latest = sorted[0] || null;
      const draft = buildNextDraftForm(latest, resolvedWorkspaceSlug, user);
      const existingSlugs = new Set(sorted.map((r) => String(r.slug || '').toLowerCase()));
      let candidateSlug = buildWsrSlug(resolvedWorkspaceSlug, draft);
      if (existingSlugs.has(candidateSlug.toLowerCase())) {
        candidateSlug = buildWsrSlug(resolvedWorkspaceSlug, draft, Date.now());
      }
      const entityName = buildWsrEntityName(draft);

      setSaving(true);
      setError('');
      try {
        const created = await saveSpokeEntity(
          'weekly_status_report',
          {
            ...draft,
            workspace_slug: resolvedWorkspaceSlug,
          },
          { slug: candidateSlug, name: entityName }
        );
        const refreshed = await loadReports({ forceRefresh: true });
        notifyWsrListUpdated({ workspaceSlug: resolvedWorkspaceSlug, slug: created?.slug || candidateSlug });
        if (created) {
          hydrateFromRow(created);
          navigate(`${location.pathname}?wsr=${encodeURIComponent(created.slug || candidateSlug)}`, { replace: true });
        } else if (refreshed.length > 0) {
          hydrateFromRow(refreshed[0]);
        }
      } catch (err) {
        setError(err?.message || 'Failed to create Weekly Status Report');
      } finally {
        setSaving(false);
      }
    },
    [reports, resolvedWorkspaceSlug, user, loadReports, hydrateFromRow, navigate, location.pathname]
  );

  // Initial load & workspace switch reset
  useEffect(() => {
    let active = true;
    creatingNewRef.current = false;
    setReports([]);
    setSelectedWsrId(null);
    setSelectedSlug('');
    setDirty(false);
    setStatusMsg('');
    setError('');
    setConfirmArchive(false);

    loadReports({ forceRefresh: false }).then((sorted) => {
      if (!active) return;
      if (wsrParam === 'new') {
        if (!creatingNewRef.current) {
          creatingNewRef.current = true;
          void createNextReport(sorted);
        }
        return;
      }
      if (wsrParam) {
        const match = sorted.find((r) => r.slug === wsrParam || r.id === wsrParam);
        if (match) {
          hydrateFromRow(match);
          return;
        }
      }
      if (sorted.length > 0) {
        hydrateFromRow(sorted[0]);
      } else {
        const blank = buildNextDraftForm(null, resolvedWorkspaceSlug, user);
        setForm(blank);
        lastSavedSnapshotRef.current = '';
      }
    });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedWorkspaceSlug]);

  // React to ?wsr= navigation clicks from L4 rail
  useEffect(() => {
    if (loading) return;
    if (wsrParam === 'new') {
      if (!creatingNewRef.current) {
        creatingNewRef.current = true;
        void createNextReport(reports);
      }
      return;
    }
    creatingNewRef.current = false;
    if (wsrParam) {
      const match = reports.find((r) => r.slug === wsrParam || r.id === wsrParam);
      if (match && match.id !== selectedWsrId) {
        hydrateFromRow(match);
      }
    } else if (reports.length > 0 && !selectedWsrId) {
      hydrateFromRow(reports[0]);
    }
  }, [wsrParam, reports, loading, selectedWsrId, hydrateFromRow, createNextReport]);

  const updateField = useCallback(
    (field, value) => {
      setForm((prev) => {
        const next = {
          ...prev,
          [field]: value,
          ...(field === 'markdown_override' ? {} : { markdown_override: '' }),
        };
        if (field === 'reporting_period') {
          setReportingPeriodCustom(true);
        } else if (
          !reportingPeriodCustom &&
          ['sprint_label', 'week_label', 'period_start', 'period_end', 'period_note'].includes(field)
        ) {
          next.reporting_period = formatReportingPeriod(next);
        }

        if (field === 'reporting_date') {
          setReportingDateCustom(true);
        } else if (field === 'period_end' && !reportingDateCustom && value) {
          next.reporting_date = addUtcDays(value, 1);
        }
        return next;
      });
      setDirty(true);
    },
    [reportingPeriodCustom, reportingDateCustom]
  );

  const updateBulletItem = useCallback((sectionField, index, itemField, value) => {
    setForm((prev) => {
      const list = Array.isArray(prev[sectionField]) ? [...prev[sectionField]] : [];
      if (!list[index]) return prev;
      list[index] = { ...list[index], [itemField]: value };
      return { ...prev, markdown_override: '', [sectionField]: list };
    });
    setDirty(true);
  }, []);

  const persistCurrent = useCallback(
    async ({ saveAsCopy = false } = {}) => {
      const snapshot = canonicalFormSnapshot(form);
      if (!saveAsCopy && selectedWsrId && snapshot === lastSavedSnapshotRef.current) {
        setDirty(false);
        return;
      }

      setSaving(true);
      setError('');
      try {
        const payload = {
          ...form,
          workspace_slug: resolvedWorkspaceSlug,
        };
        const entityName = buildWsrEntityName(form);

        let saved;
        if (!saveAsCopy && selectedWsrId) {
          saved = await updateSpokeEntity(selectedWsrId, 'weekly_status_report', {
            ...payload,
            name: entityName,
          });
        } else {
          const suffix = saveAsCopy ? `copy-${Date.now()}` : Date.now();
          const slug = buildWsrSlug(resolvedWorkspaceSlug, form, suffix);
          const copyName = saveAsCopy ? `${entityName} (Copy)` : entityName;
          saved = await saveSpokeEntity('weekly_status_report', payload, { slug, name: copyName });
        }

        lastSavedSnapshotRef.current = snapshot;
        setDirty(false);
        setStatusMsg(`Saved ${formatTimeWithZone(new Date().toISOString())}`);
        if (saved?.id) {
          setSelectedWsrId(saved.id);
          setSelectedSlug(saved.slug || '');
        }
        await loadReports({ forceRefresh: true });
        notifyWsrListUpdated({ workspaceSlug: resolvedWorkspaceSlug, slug: saved?.slug || selectedSlug });
        if (saveAsCopy && saved?.slug) {
          navigate(`${location.pathname}?wsr=${encodeURIComponent(saved.slug)}`, { replace: true });
        }
      } catch (err) {
        setError(err?.message || 'Failed to save Weekly Status Report');
      } finally {
        setSaving(false);
      }
    },
    [form, selectedWsrId, selectedSlug, resolvedWorkspaceSlug, loadReports, navigate, location.pathname]
  );

  // Auto-save debounce (ui.auto_save_default) with no-op guard
  useEffect(() => {
    if (!autoSave || !dirty || !selectedWsrId) return undefined;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      void persistCurrent({ saveAsCopy: false });
    }, 1500);
    return () => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    };
  }, [autoSave, dirty, form, selectedWsrId, persistCurrent]);

  const handleArchiveCurrent = async () => {
    if (!selectedWsrId) return;
    if (!confirmArchive) {
      setConfirmArchive(true);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await archiveSpokeEntity(selectedWsrId, 'weekly_status_report');
      const remaining = await loadReports({ forceRefresh: true });
      notifyWsrListUpdated({ workspaceSlug: resolvedWorkspaceSlug });
      setConfirmArchive(false);
      if (remaining.length > 0) {
        hydrateFromRow(remaining[0]);
        navigate(`${location.pathname}?wsr=${encodeURIComponent(remaining[0].slug)}`, { replace: true });
      } else {
        setSelectedWsrId(null);
        setSelectedSlug('');
        const blank = buildNextDraftForm(null, resolvedWorkspaceSlug, user);
        setForm(blank);
        lastSavedSnapshotRef.current = '';
        setDirty(false);
        navigate(location.pathname, { replace: true });
      }
    } catch (err) {
      setError(err?.message || 'Failed to archive report');
    } finally {
      setSaving(false);
    }
  };

  const priorReportWithTargets = useMemo(() => {
    if (reports.length < 2) return null;
    const idx = reports.findIndex((r) => r.id === selectedWsrId);
    const candidate = idx >= 0 ? reports[idx + 1] : reports[0];
    if (!candidate) return null;
    const targets = normalizeBullets(candidate.next_week_targets).filter((i) => i.title.trim() || i.detail.trim());
    return targets.length > 0 ? { row: candidate, targets } : null;
  }, [reports, selectedWsrId]);

  const handleCarryOverPriorTargets = () => {
    if (!priorReportWithTargets) return;
    updateField('work_accomplished', [...form.work_accomplished, ...priorReportWithTargets.targets]);
  };

  const markdownOutput = useMemo(() => buildWsrMarkdown(form), [form]);
  const activeMarkdown = form.markdown_override ? form.markdown_override : markdownOutput;
  const nextTargetsSubtitle = useMemo(() => computeNextTargetsSubtitle(form), [form]);

  const handleMarkdownChange = useCallback((nextMd) => {
    setForm((prev) => {
      const next = { ...prev, markdown_override: nextMd };
      const periodMatch = nextMd.match(/^\*\*Reporting Period:\*\*\s*(.+)$/m);
      if (periodMatch?.[1] && periodMatch[1].trim() !== '—') next.reporting_period = periodMatch[1].trim();
      const dateMatch = nextMd.match(/^\*\*Reporting Date:\*\*\s*(.+)$/m);
      if (dateMatch?.[1] && dateMatch[1].trim() !== '—') next.reporting_date = dateMatch[1].trim();
      const prepMatch = nextMd.match(/^\*\*Prepared By:\*\*\s*(.+)$/m);
      if (prepMatch?.[1] && prepMatch[1].trim() !== '—') next.prepared_by = prepMatch[1].trim();
      const sumMatch = nextMd.match(/## REPORT SUMMARY\r?\n([\s\S]*?)(?:\r?\n## |\s*$)/);
      if (sumMatch) {
        const cleaned = sumMatch[1].trim();
        next.report_summary = cleaned === '_No summary entered yet._' ? '' : cleaned;
      }
      const concMatch = nextMd.match(/## CONCLUSIONS \/ RECOMMENDATIONS\r?\n([\s\S]*)$/);
      if (concMatch) {
        const cleaned = concMatch[1].trim();
        next.conclusions_recommendations = cleaned === '_None._' ? '' : cleaned;
      }
      return next;
    });
    setDirty(true);
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadMd = () => {
    const filename = `${(selectedSlug || buildWsrSlug(resolvedWorkspaceSlug, form)).replace(/[^a-z0-9-]+/gi, '-')}.md`;
    const blob = new Blob([activeMarkdown], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadWord = useCallback(() => {
    const filename = `${(selectedSlug || buildWsrSlug(resolvedWorkspaceSlug, form)).replace(/[^a-z0-9-]+/gi, '-')}.doc`;
    const html = buildWsrPrintHtml(form);
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, [selectedSlug, resolvedWorkspaceSlug, form]);

  const handleExportPdfPrint = useCallback(() => {
    const win = window.open('', '_blank', 'width=920,height=780');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(buildWsrPrintHtml(form));
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 150);
  }, [form]);

  const handleSplitChange = useCallback((next) => {
    setSplitOrientation(next);
    try {
      localStorage.setItem(SPLIT_STORAGE_KEY, next);
    } catch {
      // ignore storage write errors
    }
  }, []);

  const handleToggleSplit = useCallback(() => {
    const next = splitOrientation === 'vertical' ? 'horizontal' : splitOrientation === 'horizontal' ? 'none' : 'vertical';
    handleSplitChange(next);
  }, [splitOrientation, handleSplitChange]);

  const handleAdvanceStatus = useCallback(() => {
    const idx = WSR_STATUS_OPTIONS.indexOf(form.status);
    const next = WSR_STATUS_OPTIONS[(idx + 1) % WSR_STATUS_OPTIONS.length];
    updateField('status', next);
  }, [form.status, updateField]);

  const ribbon = useMemo(
    () =>
      buildStandardRibbon({
        onNew: () => void createNextReport(reports),
        onSave: () => void persistCurrent({ saveAsCopy: false }),
        onSaveAs: () => void persistCurrent({ saveAsCopy: true }),
        onExport: handleExportPdfPrint,
        onPrint: handleExportPdfPrint,
        saving,
        canSave: true,
        split: splitOrientation,
        onSplitChange: handleSplitChange,
        swapped,
        onSwap: () => setSwapped((prev) => !prev),
        extraTabs: [
          {
            id: 'workflow',
            label: 'Workflow',
            groups: [
              {
                id: 'wsr-status',
                label: 'Report Status',
                commands: WSR_STATUS_OPTIONS.map((st) => ({
                  id: `wsr-status-${st.toLowerCase().replace(/\s+/g, '-')}`,
                  label: st,
                  icon: st === form.status ? CheckCircle2 : GitBranch,
                  active: st === form.status,
                  onClick: () => updateField('status', st),
                })),
              },
              {
                id: 'wsr-stage',
                label: 'Stage',
                commands: [
                  {
                    id: 'wsr-advance',
                    label: 'Advance Stage',
                    icon: ArrowRight,
                    onClick: handleAdvanceStatus,
                  },
                ],
              },
            ],
          },
        ],
      }),
    [
      createNextReport,
      reports,
      persistCurrent,
      handleExportPdfPrint,
      saving,
      splitOrientation,
      handleSplitChange,
      swapped,
      form.status,
      updateField,
      handleAdvanceStatus,
    ]
  );

  const fileGroups = useMemo(
    () => [
      {
        id: 'file-location',
        label: 'Location',
        commands: [
          {
            id: 'file-location-card',
            label: 'Location',
            render: () => (
              <div
                className="rounded border p-2 text-[11px] space-y-1 leading-snug"
                style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <div className="font-semibold flex items-center justify-between gap-2">
                  <span>{selectedWsrId ? 'Saved in CloudBaud Spoke' : 'Unsaved WSR Draft'}</span>
                  <span className="font-mono text-[10px]" style={{ color: 'var(--accent)' }}>
                    {resolvedWorkspaceSlug}
                  </span>
                </div>
                <div className="font-mono text-[10px] break-all" style={{ color: 'var(--text-muted)' }}>
                  saas.entities (weekly_status_report)
                </div>
                <div className="font-mono text-[10px] break-all" style={{ color: 'var(--text-muted)' }}>
                  slug: {selectedSlug || 'new-draft'}
                </div>
              </div>
            ),
          },
        ],
      },
      {
        id: 'file-actions',
        label: 'Document',
        commands: [
          ...ribbon.fileMenu,
          {
            id: 'wsr-download-word',
            label: 'Download Word (.doc)',
            icon: Download,
            onClick: handleDownloadWord,
          },
        ],
      },
    ],
    [selectedWsrId, resolvedWorkspaceSlug, selectedSlug, ribbon.fileMenu, handleDownloadWord]
  );

  const fieldInputStyle = {
    background: 'var(--bg-elevated)',
    borderColor: 'var(--border)',
    color: 'var(--text-primary)',
  };

  // LEFT PANE: Structured WSR Form
  const leftPane = (
    <div className="h-full flex flex-col overflow-hidden" style={{ background: 'var(--bg-surface)' }}>
      <div
        className="h-8 px-2 border-b flex items-center justify-between gap-1.5 shrink-0"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            Weekly Status Report Form
          </span>
          {dirty && (
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: 'var(--accent)' }}
              title="Unsaved changes"
            />
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {statusMsg && (
            <span className="text-[11px] font-mono hidden xl:inline" style={{ color: 'var(--text-muted)' }}>
              {statusMsg}
            </span>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void createNextReport(reports)}
            className="h-6 px-2 rounded border text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <Plus className="w-3 h-3" />
            <span>New WSR</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void persistCurrent({ saveAsCopy: false })}
            className="h-6 px-2 rounded border text-xs flex items-center gap-1 font-medium cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            <Save className="w-3 h-3" />
            <span>{saving ? 'Saving...' : 'Save'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          className="px-2.5 py-1 border-b text-xs select-text shrink-0"
          style={{ borderColor: 'var(--status-error)', color: 'var(--status-error)', background: 'var(--bg-surface)' }}
        >
          {error}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Sprint</span>
            <input
              type="text"
              value={form.sprint_label}
              onChange={(e) => updateField('sprint_label', e.target.value)}
              placeholder="Sprint 0"
              className="w-full h-7 px-2 rounded border text-xs font-semibold"
              style={fieldInputStyle}
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Week</span>
            <input
              type="text"
              value={form.week_label}
              onChange={(e) => updateField('week_label', e.target.value)}
              placeholder="Week 1"
              className="w-full h-7 px-2 rounded border text-xs font-semibold"
              style={fieldInputStyle}
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Cadence Note</span>
            <input
              type="text"
              value={form.period_note}
              onChange={(e) => updateField('period_note', e.target.value)}
              placeholder="e.g. Extended kickoff week"
              className="w-full h-7 px-2 rounded border text-xs"
              style={fieldInputStyle}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Period Start</span>
            <input
              type="date"
              value={form.period_start}
              onChange={(e) => updateField('period_start', e.target.value)}
              className="w-full h-7 px-2 rounded border text-xs font-mono"
              style={fieldInputStyle}
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Period End</span>
            <input
              type="date"
              value={form.period_end}
              onChange={(e) => updateField('period_end', e.target.value)}
              className="w-full h-7 px-2 rounded border text-xs font-mono"
              style={fieldInputStyle}
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Reporting Date</span>
            <input
              type="date"
              value={form.reporting_date}
              onChange={(e) => updateField('reporting_date', e.target.value)}
              className="w-full h-7 px-2 rounded border text-xs font-mono"
              style={fieldInputStyle}
            />
          </label>
        </div>

        <label className="block space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-medium" style={{ color: 'var(--text-muted)' }}>Reporting Period Header</span>
            {reportingPeriodCustom && (
              <button
                type="button"
                onClick={() => {
                  setReportingPeriodCustom(false);
                  setForm((prev) => ({ ...prev, reporting_period: formatReportingPeriod(prev) }));
                  setDirty(true);
                }}
                className="text-[11px] underline cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                Reset to auto
              </button>
            )}
          </div>
          <input
            type="text"
            value={form.reporting_period}
            onChange={(e) => updateField('reporting_period', e.target.value)}
            className="w-full h-7 px-2 rounded border text-xs"
            style={fieldInputStyle}
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Project Sponsor</span>
            <input
              type="text"
              value={form.project_sponsor}
              onChange={(e) => updateField('project_sponsor', e.target.value)}
              placeholder="e.g. Rachael St. Clair"
              className="w-full h-7 px-2 rounded border text-xs"
              style={fieldInputStyle}
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Sponsor Title / Org</span>
            <input
              type="text"
              value={form.sponsor_title}
              onChange={(e) => updateField('sponsor_title', e.target.value)}
              placeholder="Director, Continuing Education"
              className="w-full h-7 px-2 rounded border text-xs"
              style={fieldInputStyle}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="space-y-1 sm:col-span-2">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Prepared By</span>
            <input
              type="text"
              value={form.prepared_by}
              onChange={(e) => updateField('prepared_by', e.target.value)}
              placeholder="Name | Phone | Email"
              className="w-full h-7 px-2 rounded border text-xs"
              style={fieldInputStyle}
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Contract / Ref</span>
            <input
              type="text"
              value={form.contract_number}
              onChange={(e) => updateField('contract_number', e.target.value)}
              placeholder="C6951"
              className="w-full h-7 px-2 rounded border text-xs font-mono"
              style={fieldInputStyle}
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Program / Portal URL</span>
          <input
            type="url"
            value={form.program_site_url}
            onChange={(e) => updateField('program_site_url', e.target.value)}
            placeholder="https://seattle-technical.com"
            className="w-full h-7 px-2 rounded border text-xs"
            style={fieldInputStyle}
          />
        </label>

        <label className="block space-y-1">
          <span className="block text-[11px] font-bold tracking-wide uppercase" style={{ color: 'var(--text-primary)' }}>
            Report Summary
          </span>
          <textarea
            rows={6}
            value={form.report_summary}
            onChange={(e) => updateField('report_summary', e.target.value)}
            placeholder="Program overview, reporting cadence note, and sprint summary..."
            className="w-full p-2 rounded border text-xs leading-relaxed"
            style={fieldInputStyle}
          />
        </label>

        <RepeatableSectionEditor
          title="Work Accomplished"
          items={form.work_accomplished}
          onChange={(next) => updateField('work_accomplished', next)}
          fieldInputStyle={fieldInputStyle}
          titlePlaceholder="Accomplishment heading..."
          detailPlaceholder="Details, acknowledgements, or verification notes..."
          extraHeaderAction={
            priorReportWithTargets ? (
              <button
                type="button"
                onClick={handleCarryOverPriorTargets}
                className="h-6 px-2 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                title={`Append targets from ${priorReportWithTargets.row.week_label || priorReportWithTargets.row.name}`}
              >
                <Import className="w-3 h-3" />
                <span>Carry over prior targets</span>
              </button>
            ) : null
          }
        />

        <RepeatableSectionEditor
          title="Next Week's Targets"
          items={form.next_week_targets}
          onChange={(next) => updateField('next_week_targets', next)}
          fieldInputStyle={fieldInputStyle}
          titlePlaceholder="Target item heading..."
          detailPlaceholder="Goal or deliverable context for next sprint week..."
        />

        <RepeatableSectionEditor
          title="Risks & Bottlenecks"
          items={form.risks_bottlenecks}
          onChange={(next) => updateField('risks_bottlenecks', next)}
          fieldInputStyle={fieldInputStyle}
          titlePlaceholder="Risk or bottleneck..."
          detailPlaceholder="Mitigation or owner notes..."
        />

        <label className="block space-y-1">
          <span className="block text-[11px] font-bold tracking-wide uppercase" style={{ color: 'var(--text-primary)' }}>
            Conclusions / Recommendations
          </span>
          <textarea
            rows={4}
            value={form.conclusions_recommendations}
            onChange={(e) => updateField('conclusions_recommendations', e.target.value)}
            placeholder="Key takeaways and recommended next actions..."
            className="w-full p-2 rounded border text-xs leading-relaxed"
            style={fieldInputStyle}
          />
        </label>

        {selectedWsrId && (
          <div className="pt-2 border-t flex items-center justify-between gap-2" style={{ borderColor: 'var(--border)' }}>
            <span className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
              {selectedSlug}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {confirmArchive && (
                <button
                  type="button"
                  onClick={() => setConfirmArchive(false)}
                  className="h-6 px-2 rounded border text-[11px] cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleArchiveCurrent()}
                className="h-6 px-2 rounded border text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                style={{
                  borderColor: confirmArchive ? 'var(--status-error)' : 'var(--border)',
                  color: confirmArchive ? 'var(--status-error)' : 'var(--text-muted)',
                  background: 'var(--bg-elevated)',
                }}
              >
                <Archive className="w-3 h-3" />
                <span>{confirmArchive ? 'Confirm Archive' : 'Archive WSR'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // RIGHT PANE: Live US Letter Document Preview & Markdown (Editable in Both Panes)
  const rightPane = (
    <div className="h-full flex flex-col overflow-hidden" style={{ background: 'var(--bg-secondary)' }}>
      <div
        className="h-8 px-2 border-b flex items-center justify-between gap-1.5 shrink-0 text-xs overflow-x-auto"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center rounded border overflow-hidden shrink-0" style={{ borderColor: 'var(--border)' }}>
            {[
              { id: 'preview', label: 'Preview', icon: Eye },
              { id: 'markdown', label: 'Markdown', icon: FileCode2 },
            ].map((m) => {
              const Icon = m.icon;
              const active = rightMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRightMode(m.id)}
                  className="h-6 px-2 flex items-center gap-1 text-xs cursor-pointer whitespace-nowrap"
                  style={
                    active
                      ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                  }
                >
                  <Icon className="w-3 h-3" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
          {rightMode === 'markdown' && Boolean(form.markdown_override) && (
            <button
              type="button"
              onClick={() => updateField('markdown_override', '')}
              className="h-6 px-2 rounded border flex items-center gap-1 text-xs cursor-pointer whitespace-nowrap"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
              title="Rebuild Markdown from structured form fields"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Sync from Form</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-6 px-2 rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadWord}
            className="h-6 px-2 rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <Download className="w-3 h-3" />
            <span>Word (.doc)</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdfPrint}
            className="h-6 px-2 rounded border flex items-center gap-1 font-medium cursor-pointer whitespace-nowrap"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            <Printer className="w-3 h-3" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {rightMode === 'preview' ? (
          <div className="flex-1 overflow-y-auto p-3 sm:p-4" style={{ background: 'var(--bg-secondary)' }}>
            <article
              className="mx-auto w-full max-w-[816px] p-6 sm:p-8 border shadow-sm"
              style={{
                backgroundColor: '#ffffff',
                color: '#111827',
                colorScheme: 'light',
                borderColor: 'var(--border-strong)',
                fontFamily: "'Calibri', 'Segoe UI', system-ui, sans-serif",
                fontSize: '13px',
                lineHeight: 1.5,
              }}
            >
              <h1
                className="text-center text-xl font-bold mb-6"
                style={{ color: '#0f172a' }}
              >
                Weekly Status Report
              </h1>

              {/* Stacked Metadata Block matching classic consulting layout */}
              <div className="space-y-3 mb-6 text-xs">
                <div>
                  <div className="font-bold" style={{ color: '#0f172a' }}>Project Sponsor</div>
                  <div className="pl-5 flex flex-wrap items-center gap-1" style={{ color: '#1f2937' }}>
                    <PaperInput
                      value={form.project_sponsor}
                      onChange={(v) => updateField('project_sponsor', v)}
                      autoSize
                      placeholder="Project sponsor"
                      style={{ color: '#1f2937' }}
                      ariaLabel="Project sponsor (preview)"
                    />
                    <span>·</span>
                    <PaperInput
                      value={form.sponsor_title}
                      onChange={(v) => updateField('sponsor_title', v)}
                      autoSize
                      placeholder="Sponsor title"
                      style={{ color: '#1f2937' }}
                      ariaLabel="Sponsor title (preview)"
                    />
                  </div>
                </div>
                <div>
                  <div className="font-bold" style={{ color: '#0f172a' }}>Reporting Period</div>
                  <div className="pl-5" style={{ color: '#1f2937' }}>
                    <PaperInput
                      value={form.reporting_period}
                      onChange={(v) => updateField('reporting_period', v)}
                      className="w-full"
                      placeholder="Reporting period"
                      style={{ color: '#1f2937' }}
                      ariaLabel="Reporting period (preview)"
                    />
                  </div>
                </div>
                <div>
                  <div className="font-bold" style={{ color: '#0f172a' }}>Reporting Date</div>
                  <div className="pl-5 font-mono text-xs" style={{ color: '#1f2937' }}>
                    <PaperInput
                      value={form.reporting_date}
                      onChange={(v) => updateField('reporting_date', v)}
                      autoSize
                      className="font-mono"
                      placeholder="YYYY-MM-DD"
                      style={{ color: '#1f2937' }}
                      ariaLabel="Reporting date (preview)"
                    />
                  </div>
                </div>
                <div>
                  <div className="font-bold" style={{ color: '#0f172a' }}>Prepared By</div>
                  <div className="pl-5" style={{ color: '#1f2937' }}>
                    <PaperInput
                      value={form.prepared_by}
                      onChange={(v) => updateField('prepared_by', v)}
                      className="w-full"
                      placeholder="Prepared by"
                      style={{ color: '#1f2937' }}
                      ariaLabel="Prepared by (preview)"
                    />
                  </div>
                </div>
              </div>

              {/* REPORT SUMMARY */}
              <section className="mb-5">
                <h2 className="text-sm font-bold mb-2" style={{ color: '#0f172a' }}>
                  Report Summary
                </h2>
                <PaperTextarea
                  rows={4}
                  value={form.report_summary}
                  onChange={(v) => updateField('report_summary', v)}
                  placeholder="Write or edit report summary..."
                  style={{ color: '#1f2937' }}
                  ariaLabel="Report summary (preview)"
                />
              </section>

              {/* WORK ACCOMPLISHED */}
              <section className="mb-5">
                <h2 className="text-sm font-bold mb-2" style={{ color: '#0f172a' }}>
                  Work Accomplished
                </h2>
                {form.work_accomplished.filter((i) => i.title.trim() || i.detail.trim()).length === 0 ? (
                  <button
                    type="button"
                    onClick={() => updateField('work_accomplished', [...form.work_accomplished, { title: 'Accomplishment', detail: '' }])}
                    className="italic text-xs cursor-pointer underline"
                    style={{ color: '#64748b' }}
                  >
                    No accomplishments logged yet — click to add one.
                  </button>
                ) : (
                  <ul className="list-disc pl-6 space-y-2.5">
                    {form.work_accomplished.map((item, idx) =>
                      item.title.trim() || item.detail.trim() ? (
                        <li key={idx}>
                          <PaperInput
                            value={item.title}
                            onChange={(v) => updateBulletItem('work_accomplished', idx, 'title', v)}
                            className="w-full font-bold"
                            placeholder="Accomplishment heading"
                            style={{ color: '#0f172a', fontWeight: 700 }}
                            ariaLabel={`Work accomplished ${idx + 1} title`}
                          />
                          <div className="pl-2 mt-0.5">
                            <PaperTextarea
                              rows={1}
                              value={item.detail}
                              onChange={(v) => updateBulletItem('work_accomplished', idx, 'detail', v)}
                              placeholder="Add details..."
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Work accomplished ${idx + 1} detail`}
                            />
                          </div>
                        </li>
                      ) : null
                    )}
                  </ul>
                )}
              </section>

              {/* NEXT WEEK'S TARGETS */}
              <section className="mb-5">
                <h2 className="text-sm font-bold mb-2" style={{ color: '#0f172a' }}>
                  Next Week&apos;s Targets
                  {nextTargetsSubtitle && (
                    <span className="font-normal text-xs ml-1.5" style={{ color: '#475569' }}>
                      ({nextTargetsSubtitle})
                    </span>
                  )}
                </h2>
                {form.next_week_targets.filter((i) => i.title.trim() || i.detail.trim()).length === 0 ? (
                  <button
                    type="button"
                    onClick={() => updateField('next_week_targets', [...form.next_week_targets, { title: 'Target', detail: '' }])}
                    className="italic text-xs cursor-pointer underline"
                    style={{ color: '#64748b' }}
                  >
                    No targets logged yet — click to add one.
                  </button>
                ) : (
                  <ul className="list-disc pl-6 space-y-2.5">
                    {form.next_week_targets.map((item, idx) =>
                      item.title.trim() || item.detail.trim() ? (
                        <li key={idx}>
                          <PaperInput
                            value={item.title}
                            onChange={(v) => updateBulletItem('next_week_targets', idx, 'title', v)}
                            className="w-full font-bold"
                            placeholder="Target heading"
                            style={{ color: '#0f172a', fontWeight: 700 }}
                            ariaLabel={`Next week target ${idx + 1} title`}
                          />
                          <div className="pl-2 mt-0.5">
                            <PaperTextarea
                              rows={1}
                              value={item.detail}
                              onChange={(v) => updateBulletItem('next_week_targets', idx, 'detail', v)}
                              placeholder="Add deliverable context..."
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Next week target ${idx + 1} detail`}
                            />
                          </div>
                        </li>
                      ) : null
                    )}
                  </ul>
                )}
              </section>

              {/* RISKS & BOTTLENECKS */}
              <section className="mb-5">
                <h2 className="text-sm font-bold mb-2" style={{ color: '#0f172a' }}>
                  Risks &amp; Bottlenecks
                </h2>
                {form.risks_bottlenecks.filter((i) => i.title.trim() || i.detail.trim()).length === 0 ? (
                  <button
                    type="button"
                    onClick={() => updateField('risks_bottlenecks', [...form.risks_bottlenecks, { title: 'Risk / Blocker', detail: '' }])}
                    className="italic text-xs cursor-pointer underline"
                    style={{ color: '#64748b' }}
                  >
                    No risks logged — click to add one.
                  </button>
                ) : (
                  <ul className="list-disc pl-6 space-y-2.5">
                    {form.risks_bottlenecks.map((item, idx) =>
                      item.title.trim() || item.detail.trim() ? (
                        <li key={idx}>
                          <PaperInput
                            value={item.title}
                            onChange={(v) => updateBulletItem('risks_bottlenecks', idx, 'title', v)}
                            className="w-full font-bold"
                            placeholder="Risk heading"
                            style={{ color: '#0f172a', fontWeight: 700 }}
                            ariaLabel={`Risk ${idx + 1} title`}
                          />
                          <div className="pl-2 mt-0.5">
                            <PaperTextarea
                              rows={1}
                              value={item.detail}
                              onChange={(v) => updateBulletItem('risks_bottlenecks', idx, 'detail', v)}
                              placeholder="Add mitigation..."
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Risk ${idx + 1} detail`}
                            />
                          </div>
                        </li>
                      ) : null
                    )}
                  </ul>
                )}
              </section>

              {/* CONCLUSIONS / RECOMMENDATIONS */}
              <section className="mb-6">
                <h2 className="text-sm font-bold mb-2" style={{ color: '#0f172a' }}>
                  Conclusions / Recommendations
                </h2>
                <PaperTextarea
                  rows={3}
                  value={form.conclusions_recommendations}
                  onChange={(v) => updateField('conclusions_recommendations', v)}
                  placeholder="Write conclusions or recommendations..."
                  style={{ color: '#1f2937' }}
                  ariaLabel="Conclusions / Recommendations (preview)"
                />
              </section>

              <div
                className="mt-8 pt-2.5 flex items-center justify-between gap-2 text-xs"
                style={{ borderTop: '1px solid #cbd5e1', color: '#64748b' }}
              >
                <span>Generated on {formatGeneratedDateUs()}</span>
                <span>
                  {[form.contract_number ? `Contract ${form.contract_number}` : '', resolvedWorkspaceSlug]
                    .filter(Boolean)
                    .join(' · ')}{' '}
                  · US Letter (8.5 × 11 in)
                </span>
              </div>
            </article>
          </div>
        ) : (
          <textarea
            value={activeMarkdown}
            onChange={(e) => handleMarkdownChange(e.target.value)}
            aria-label="Weekly Status Report Markdown Editor"
            className="flex-1 w-full h-full p-4 resize-none border-0 outline-none font-mono text-xs leading-relaxed"
            style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
          />
        )}
      </div>
    </div>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden rounded-none border-0">
      <EditorRibbon
        tabs={ribbon.tabs}
        fileGroups={fileGroups}
        onCopy={() => void handleCopy()}
        onDownload={handleDownloadMd}
        onExport={handleExportPdfPrint}
        autoSave={autoSave}
        onToggleAutoSave={setAutoSave}
        splitOrientation={splitOrientation}
        onToggleSplit={handleToggleSplit}
        rightSlot={
          <button
            type="button"
            onClick={handleAdvanceStatus}
            title="Click to advance Workflow stage"
            className="h-6 px-2 rounded border text-xs font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            <GitBranch className="w-3 h-3" />
            <span>{form.status || 'Draft'}</span>
          </button>
        }
      />
      <SplitPane
        orientation={splitOrientation}
        swapped={swapped}
        first={leftPane}
        second={rightPane}
        storageKey="cbdc-wsr-workbench"
        minPanePx={260}
        className="flex-1 min-h-0"
      />
    </div>
  );
}
