import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  GitBranch,
  Plus,
  Printer,
  Save,
} from 'lucide-react';
import {
  EditorRibbon,
  SplitPane,
  buildStandardRibbon,
} from 'synolic.core/blueprints';
import { formatTimeWithZone } from 'synolic.core/footer';
import { useAuth } from '@/shared/contexts/AuthContext';
import { detectWorkspaceFromPath } from '@/shared/lib/synolicPrimitives';
import {
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

const SECTION_TITLES = {
  etpl: 'ETPL Eligibility Criteria & Filing Docs',
  wioa: 'WIOA Policy 5611, Data & Performance Docs',
  contract: 'Contract C6951 & Progress Reports',
  equity: 'Pillar 1 — Equity Overview & Strategy',
  'equity-wioa': 'Equity · WIOA Priority Populations & ITA Pathways',
  'equity-accessibility': 'Equity · Accessibility, Schedules & Student Support',
  employment: 'Pillar 2 — Employment Outcomes & Career Readiness',
  'employment-partners': 'Employment · Employer Partners & Capstones',
  enrollment: 'Pillar 3 — Enrollment Growth & Cohort Fill',
  'enrollment-etpl': 'Enrollment · ETPL & WorkSource Referrals',
  'enrollment-funnel': 'Enrollment · Cohort Funnel, Capacity & 80/20 Target',
};

const DOC_STATUS_OPTIONS = ['Draft', 'In Review', 'Ready to File', 'Submitted', 'Approved'];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parseCohortDateRange(rawStr, startIso, endIso) {
  if (startIso && endIso) return { start: startIso, end: endIso };
  const s = String(rawStr || '').trim();
  const yearMatch = s.match(/\b(20\d{2})\b/g);
  const fallbackYear = yearMatch?.[yearMatch.length - 1] || '2027';
  const parts = s.split(/\s+(?:to|–|-)\s+/i);
  const toIso = (part, yr) => {
    if (!part) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(part.trim())) return part.trim();
    const withYear = /\b20\d{2}\b/.test(part) ? part : `${part}, ${yr}`;
    const d = new Date(withYear);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  return {
    start: startIso || toIso(parts[0], yearMatch?.[0] || fallbackYear) || '2027-04-05',
    end: endIso || toIso(parts[1], fallbackYear) || '2027-09-17',
  };
}

function computeCohortEndDate(startIso, durationStr) {
  const m = String(startIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const start = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(start.getTime())) return '';

  const dur = String(durationStr || '').toLowerCase();
  const weekMatch = dur.match(/(\d+)\s*(?:week|wk)/);
  const monthMatch = dur.match(/(\d+)\s*(?:month|mo)/);
  const dayMatch = dur.match(/(\d+)\s*day/);

  const end = new Date(start.getTime());
  if (weekMatch) {
    const weeks = Number(weekMatch[1]);
    // For a Monday start (getUTCDay() === 1), N weeks ends on Friday of week N (weeks * 7 - 3 days)
    const offsetDays = start.getUTCDay() === 1 ? weeks * 7 - 3 : weeks * 7 - 1;
    end.setUTCDate(end.getUTCDate() + Math.max(0, offsetDays));
  } else if (monthMatch) {
    end.setUTCMonth(end.getUTCMonth() + Number(monthMatch[1]));
    end.setUTCDate(end.getUTCDate() - 1);
  } else if (dayMatch) {
    end.setUTCDate(end.getUTCDate() + Math.max(0, Number(dayMatch[1]) - 1));
  } else {
    return '';
  }

  const y = end.getUTCFullYear();
  const mo = String(end.getUTCMonth() + 1).padStart(2, '0');
  const d = String(end.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function formatCohortDateRange(startIso, endIso) {
  const fmt = (iso, includeYear) => {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return iso || '';
    const month = MONTH_NAMES[Number(m[2]) - 1] || m[2];
    const day = Number(m[3]);
    return includeYear ? `${month} ${day}, ${m[1]}` : `${month} ${day}`;
  };
  if (!startIso && !endIso) return 'April 5 to September 17, 2027';
  if (!endIso) return fmt(startIso, true);
  if (!startIso) return fmt(endIso, true);
  const sameYear = startIso.slice(0, 4) === endIso.slice(0, 4);
  return `${fmt(startIso, !sameYear)} to ${fmt(endIso, true)}`;
}

function resolveCertUrl(certLabel) {
  const s = String(certLabel || '').toUpperCase();
  if (s.includes('AZ-104')) return 'https://learn.microsoft.com/en-us/credentials/certifications/azure-administrator/';
  if (s.includes('AZ-204')) return 'https://learn.microsoft.com/en-us/credentials/certifications/azure-developer/';
  if (s.includes('AI-102')) return 'https://learn.microsoft.com/en-us/credentials/certifications/azure-ai-engineer/';
  if (s.includes('DP-100')) return 'https://learn.microsoft.com/en-us/credentials/certifications/azure-data-scientist/';
  if (s.includes('DP-600')) return 'https://learn.microsoft.com/en-us/credentials/certifications/fabric-analytics-engineer-associate/';
  if (s.includes('SC-500') || s.includes('SC-200') || s.includes('SECURITY ENGINEER')) return 'https://learn.microsoft.com/en-us/credentials/browse/?terms=security';
  if (s.includes('NETWORK+') || s.includes('N10-')) return 'https://www.comptia.org/certifications/network';
  if (s.includes('SECURITY+') || s.includes('SY0-')) return 'https://www.comptia.org/certifications/security';
  if (s.includes('COMPTIA')) return 'https://www.comptia.org/certifications';
  if (s.includes('MICROSOFT')) return 'https://learn.microsoft.com/en-us/credentials/browse/';
  return '';
}

function resolveSocUrl(soc) {
  const clean = String(soc || '').trim();
  if (!clean) return 'https://www.onetonline.org/';
  return `https://www.onetonline.org/link/summary/${encodeURIComponent(clean)}.00`;
}

function resolveCipUrl(cip) {
  const clean = String(cip || '').trim();
  if (!clean) return 'https://nces.ed.gov/ipeds/cipcode/';
  return `https://nces.ed.gov/ipeds/cipcode/cipdetail.aspx?y=56&cip=${encodeURIComponent(clean)}`;
}

const INLINE_REF_REGEX =
  /(CompTIA\s+Network\+\s*N10-\d{3}|CompTIA\s+Security\+\s*SY0-\d{3}|CompTIA\s+Network\+|CompTIA\s+Security\+|N10-\d{3}|SY0-\d{3}|Microsoft\s+(?:AZ|AI|DP|SC)-\d{3}|(?:AZ|AI|DP|SC)-\d{3}|SOC\s+\d{2}-\d{4}|CIP\s+\d{2}\.\d{4})/gi;

function resolveInlineRefUrl(matchText) {
  const socMatch = matchText.match(/^SOC\s+(\d{2}-\d{4})$/i);
  if (socMatch) return resolveSocUrl(socMatch[1]);
  const cipMatch = matchText.match(/^CIP\s+(\d{2}\.\d{4})$/i);
  if (cipMatch) return resolveCipUrl(cipMatch[1]);
  return resolveCertUrl(matchText);
}

function renderLinkedText(text) {
  const raw = String(text ?? '');
  if (!raw) return null;
  const parts = [];
  let lastIndex = 0;
  let match;
  INLINE_REF_REGEX.lastIndex = 0;
  while ((match = INLINE_REF_REGEX.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      parts.push(raw.slice(lastIndex, match.index));
    }
    const label = match[0];
    const url = resolveInlineRefUrl(label);
    if (url) {
      parts.push(
        <a
          key={`${match.index}-${label}`}
          href={url}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="underline"
          style={{ color: '#0284c7' }}
        >
          {label}
        </a>
      );
    } else {
      parts.push(label);
    }
    lastIndex = INLINE_REF_REGEX.lastIndex;
  }
  if (lastIndex < raw.length) {
    parts.push(raw.slice(lastIndex));
  }
  return parts;
}

function linkifyReferenceTextHtml(text) {
  const raw = String(text ?? '');
  if (!raw) return '';
  let out = '';
  let lastIndex = 0;
  let match;
  INLINE_REF_REGEX.lastIndex = 0;
  while ((match = INLINE_REF_REGEX.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      out += escapeHtml(raw.slice(lastIndex, match.index));
    }
    const label = match[0];
    const url = resolveInlineRefUrl(label);
    if (url) {
      out += `<a href="${url}" style="color:#0284c7;text-decoration:underline;">${escapeHtml(label)}</a>`;
    } else {
      out += escapeHtml(label);
    }
    lastIndex = INLINE_REF_REGEX.lastIndex;
  }
  if (lastIndex < raw.length) {
    out += escapeHtml(raw.slice(lastIndex));
  }
  return out;
}

const REFERENCE_LINKS = {
  sccCe: 'https://ce.seattlecentral.edu/',
  waEsdOid: 'https://esd.wa.gov/jobs-and-training/labor-market-information/reports-and-data/occupations-in-demand',
  careerBridge: 'https://careerbridge.wa.gov/',
  comptiaCapp: 'https://www.comptia.org/partners/academic',
};

function toDrivePreviewUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  const m = s.match(/drive\.google\.com\/file\/d\/([^/]+)/i);
  if (m) return `https://drive.google.com/file/d/${m[1]}/preview`;
  const dm = s.match(/docs\.google\.com\/document\/d\/([^/]+)/i);
  if (dm) return `https://docs.google.com/document/d/${dm[1]}/preview`;
  return s;
}

const RACHAEL_EXCLUDED_TYPES = [
  'Avocational training (for fun or personal interest)',
  'Preparation for exams',
  'Self-paced training sold as a subscription or membership, or a purchased download',
  'Online training run by a school outside Washington',
  'Short pre-vocational training that doesn\'t lead directly to a specific job',
  'Training that only serves current employees on their employer\'s behalf',
  'On-the-job training, or internships and mentorships with no classroom or online instruction',
  'Training under 8 hours, or for a job that isn\'t in demand',
];

const RACHAEL_APPLICATION_STEPS = [
  ['Finalize the design (December–January)', 'Each boot camp meets the criteria above, with its occupation, credential, CIP code, hours and cost set.'],
  ['Apply on Career Bridge (by early February)', 'For each boot camp, fill out the "add a program" form in Seattle Central\'s Training Provider Portal account and check "apply for ETP status."'],
  ['Send the assurances form', 'Confirm the college has a signed ETPL assurances form on file, including the data reporting section; the application isn\'t complete without it.'],
  ['Talk to the local Workforce Development Council (February–March)', 'Confirm any local requirements and training account limits, introduce the program to WorkSource case managers, and set up how CE will bill for training accounts.'],
  ['Launch with data collection in place (April 2027)', 'Collect the student data above from the first day of class.'],
  ['First annual review', 'Only the completion rate is checked in year one; employment and earnings are added once there\'s enough data.'],
];

const RACHAEL_SOURCES = [
  { label: 'WIOA Policy 5611: Governor\'s Procedure for Determining Training Program Eligibility', url: 'https://wtb.wa.gov/wp-content/uploads/2026/01/2024-ETP-State-Policy-20260113.pdf' },
  { label: 'Workforce Board: Eligible Training Provider List', url: 'https://wtb.wa.gov/research-resources/etpl/' },
  { label: 'Career Bridge: How to apply for ETP status', url: 'https://careerbridge.wa.gov/Page.aspx?cid=134' },
];

function buildDesignCriteriaRows(t) {
  return [
    ['Trains for a specific, in-demand job', `${t.occupation || 'Target occupation'} (SOC ${t.soc || 'TBD'}) — confirm it is on the Seattle-King County in-demand occupations list.`],
    ['Ends in an industry-recognized credential', `${t.microsoft_credential || 'Microsoft certification'}${t.comptia_credential ? ` + ${t.comptia_credential}` : ''} exam & voucher built into the program so students take the exam during training.`],
    ['Real instruction, not exam prep', 'Instructor-led teaching with hands-on cloud labs. The program cannot be framed as preparation for an exam.'],
    ['Taught by Seattle Central in Washington', `${t.provider || 'Seattle Central College, Provider of Record'}, with instructors it hires or contracts. Self-paced or subscription content can support teaching but cannot be the whole program.`],
    ['At least 8 hours', `${t.duration || '24 weeks, 480 total clock hours'} — clears the 8-hour minimum.`],
    ['Defined as a program', `Set cohort dates (${t.cohort_dates || 'April 5 to September 17, 2027'}) and schedule (${t.schedule || 'Mon/Fri online, Wed in-person at 1716 Harvard Ave'}) leading to credential, job, or measurable skill gains.`],
    ['Classification code (CIP)', `CIP ${t.cip || '11.xxxx'} — ${t.cip_label || 'Computer and Information Sciences family'}.`],
    ['Costs published', `All-in $${Number(t.total_all_in || 8995).toLocaleString()} (Tuition $${Number(t.tuition || 0).toLocaleString()} + Labs $${Number(t.lab_materials || 250).toLocaleString()} + Vouchers) posted on Career Bridge alongside program results.`],
  ];
}

function buildTrackMarkdown(t) {
  const modulesList = Array.isArray(t.modules)
    ? t.modules
    : String(t.modules_text || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);

  return [
    `# Seattle Technical Phase 1: ETPL Eligibility Criteria — ${t.name || 'Bootcamp Track'}`,
    '',
    '> Dec 8, 2026 · @Rachael St. Clair',
    '',
    '## 1. Purpose',
    'Each Phase 1 boot camp (Full-Stack, AI + Data, Platforms Engineering / Infrastructure, Cybersecurity) should be built to qualify for Washington\'s Eligible Training Provider List (ETPL) before the April 2027 launch. Only ETPL programs can enroll students paid for by WIOA Individual Training Accounts or the state Training Benefits Program.',
    'Seattle Central is a public college, so its programs can be considered for the list right away, without a local Workforce Development Council review. The program design, student data and performance rules below still apply to every boot camp.',
    '',
    '## 2. Track Specification & Career Bridge Profile',
    `- **Provider:** ${t.provider || 'Seattle Central College, Provider of Record'}`,
    `- **Target Occupation:** ${t.occupation || '—'} (SOC ${t.soc || '—'})`,
    `- **CIP Code:** ${t.cip || '—'} (${t.cip_label || '—'})`,
    `- **Duration:** ${t.duration || '24 weeks, 480 total clock hours'}`,
    `- **Cohort Dates:** ${t.cohort_dates || 'April 5 to September 17, 2027'}`,
    `- **Schedule:** ${t.schedule || 'Mon/Fri 6:00–7:00 PM Online · Wed 6:00–7:00 PM In-Person (1716 Harvard Ave)'}`,
    `- **Microsoft Credential:** ${t.microsoft_credential || '—'} ($${Number(t.microsoft_voucher_cost || 0).toLocaleString()})`,
    `- **CompTIA Credential:** ${t.comptia_credential || 'None bundled'}${Number(t.comptia_voucher_cost || 0) ? ` ($${Number(t.comptia_voucher_cost).toLocaleString()})` : ''}`,
    `- **Total All-In Cost:** $${Number(t.total_all_in || 8995).toLocaleString()} (Tuition $${Number(t.tuition || 0).toLocaleString()} + Books $${Number(t.books_materials || 0).toLocaleString()} + Labs $${Number(t.lab_materials || 250).toLocaleString()} + Vouchers)`,
    ...(t.comptia_credential ? ['', '> **CompTIA Academic Partner (CAPP) Note:** As a public college, Seattle Central College Continuing Education can apply CompTIA Academic Partner pricing (~40–50% voucher discount) to cover official CompTIA eBooks/study materials inside the published all-in cost with zero out-of-pocket fees for WIOA students.'] : []),
    '',
    t.career_bridge_description || '',
    '',
    ...(t.portal_note ? [`> **Filing Note:** ${t.portal_note}`, ''] : []),
    '### Core Curriculum Modules',
    ...modulesList.map((m) => `- ${m}`),
    '',
    '## 3. Program Design Criteria',
    ...buildDesignCriteriaRows(t).map(([c, d]) => `- **${c}:** ${d}`),
    '',
    '## 4. Training Types the State Excludes',
    ...RACHAEL_EXCLUDED_TYPES.map((item) => `- ${item}`),
    '> The two that most affect our design: students need to see these as job training with a credential at the end, not exam prep; and the Microsoft Learn and lab platform content can\'t be the whole program.',
    '',
    '## 5. Student Data to Collect from Day One',
    'We have to report records for every student, not just WIOA students, each year. Noncredit programs aren\'t covered by the state\'s automatic college data feed, so CE uploads the records itself through the Workforce Board\'s Student Data Portal. Programs that submit too few Social Security numbers are removed from the list.',
    '### Collect at Registration',
    '- Name, address, Social Security number and birthdate',
    '- Gender, race, prior education level, disability status and veteran status',
    '### Track During the Program',
    '- Start date, exit date and enrollment status',
    '- Outcome: completed, dropped or withdrew, or still enrolled',
    'Students whose employer pays their full tuition don\'t have to be reported. The registration process and the data integration role should be set up to capture all of this before the April cohort starts.',
    '',
    '## 6. Performance Standards',
    '- **Completion rate:** 30% minimum (Students who completed, divided by all students who left the program; only completion rate is checked in Year 1)',
    '- **Employment rate:** 50% minimum (Students who left and were employed in the 4th quarter after leaving)',
    '- **Earnings:** Local minimum wage × 365 hours per quarter (state floor: $6,081/qtr or $16.66/hr; Seattle local minimum wage can raise the bar)',
    'The state uses 3 years of data and needs at least 15 students who have left the program. Smaller programs are grouped with similar programs at the college. A program that falls short gets adjusted for student demographics and local economic conditions, and we can submit supplemental data (pay stubs, W-2s, 1099s, self-employment surveys). The local WDC can set higher standards.',
    '',
    '## 7. Application Steps and Timeline',
    ...RACHAEL_APPLICATION_STEPS.map(([step, desc], i) => `${i + 1}. **${step}.** ${desc}`),
    '> WIOA money doesn\'t come as a grant to the program. It comes one student at a time, when a WorkSource case manager approves a training account for an eligible student who chooses one of our boot camps, and CE then bills for that student\'s tuition.',
    '',
    '## 8. Sources',
    ...RACHAEL_SOURCES.map((s) => `- ${s.label}: ${s.url}`),
  ].join('\n');
}

function buildSeedDocsForSection(section, tracks, complianceItems, milestones) {
  if (section === 'etpl') {
    return tracks.map((t) => {
      const parsedRange = parseCohortDateRange(t.cohort_dates, t.cohort_start_date, t.cohort_end_date);
      return {
      id: `track-doc:${t.id}`,
      virtual: true,
      isTrackForm: true,
      trackId: t.id,
      trackData: {
        name: t.name || '',
        provider: t.provider || 'Seattle Central College, Provider of Record',
        occupation: t.occupation || '',
        soc: t.soc || '',
        cip: t.cip || '',
        cip_label: t.cip_label || '',
        duration: t.duration || '24 weeks, 480 total clock hours',
        cohort_start_date: parsedRange.start,
        cohort_end_date: parsedRange.end,
        cohort_dates: t.cohort_dates || formatCohortDateRange(parsedRange.start, parsedRange.end),
        schedule: t.schedule || 'Mon/Fri 6:00–7:00 PM Online · Wed 6:00–7:00 PM In-Person (1716 Harvard Ave)',
        microsoft_credential: t.microsoft_credential || '',
        microsoft_voucher_cost: t.microsoft_voucher_cost ?? 165,
        comptia_credential: t.comptia_credential || '',
        comptia_voucher_cost: t.comptia_voucher_cost ?? 0,
        tuition: t.tuition ?? 8580,
        books_materials: t.books_materials ?? 0,
        lab_materials: t.lab_materials ?? 250,
        total_all_in: t.total_all_in ?? 8995,
        career_bridge_description: t.career_bridge_description || '',
        portal_note: t.portal_note || '',
        modules_text: Array.isArray(t.modules) ? t.modules.join('\n') : '',
        status: t.filing_status || 'In Review',
      },
      slug: `etpl-${t.route_slug || t.slug}`,
      title: `ETPL Criteria — ${t.name}`,
      section: 'etpl',
      status: t.filing_status || 'In Review',
      owner: 'Rachael St. Clair & Jish Nath',
      due_date: '2026-12-31',
      content: buildTrackMarkdown(t),
      pdf_url: t.drive_doc_url || '',
      updated_at: t.updated_at || null,
      };
    });
  }
  if (section === 'wioa') {
    return [
      {
        id: 'virtual:wioa-student-data',
        virtual: true,
        slug: 'wioa-student-data-spec',
        title: 'WIOA Day-One Student Data & Performance Standards',
        section: 'wioa',
        status: 'In Review',
        owner: 'Rachael St. Clair',
        due_date: '2027-03-15',
        content: [
          '# WIOA Policy 5611 — Student Data & Performance Standards',
          '',
          '## Student Data to Collect From Day One',
          'Noncredit programs are uploaded by Continuing Education through the Workforce Board Student Data Portal.',
          '',
          '### Collect at Registration',
          '- Name, address, Social Security number, and birthdate',
          '- Gender, race, prior education level, disability status, and veteran status',
          '',
          '### Track During the Program',
          '- Start date, exit date, and enrollment status',
          '- Outcome: completed, dropped/withdrew, or still enrolled',
          '',
          '## Performance Minimums',
          '- **Completion rate:** 30%',
          '- **Employment rate (Q4):** 50%',
          '- **Earnings (Q4):** Local minimum wage × 365 hrs/qtr ($6,081 state floor)',
          '',
          '## Active ETPL / WIOA Timeline Items',
          ...complianceItems.map((c) => `- [${c.status === 'done' ? 'x' : ' '}] ${c.title || c.name} (due ${c.due_date || 'TBD'})`),
        ].join('\n'),
        pdf_url: '',
      },
    ];
  }
  if (section === 'equity') {
    return [
      {
        id: 'virtual:equity-charter',
        virtual: true,
        slug: 'program-pillar-equity-charter',
        title: 'Equity Pillar Charter — Seattle Central College Continuing Education',
        section: 'equity',
        status: 'Draft',
        owner: 'Rachael St. Clair & Jish Nath',
        due_date: '2027-01-31',
        content: [
          '# Pillar 1: Equity — Access, Inclusion & Priority Populations',
          '',
          '## Program Equity Mission',
          'Ensure adult learners across King County—including dislocated workers, low-income adults, veterans, career-changers, and underrepresented communities in tech—have realistic, supported pathways into high-wage technical careers.',
          '',
          '## Core Equity Levers',
          '- **WIOA / ITA Funding Access:** Align all 4 bootcamps (`Platforms Engineering`, `AI + Data`, `Full-Stack Development`, `Cybersecurity`) to WA ETPL so eligible students can use WorkSource Individual Training Accounts (ITAs).',
          '- **Schedule Equity:** Hybrid evening model (Mon/Fri 6:00–7:00 PM Online, Wed 6:00–7:00 PM In-Person at 1716 Harvard Ave) built for working adults and caregivers.',
          '- **Accessibility & WCAG:** All courseware, labs, and LMS portals meet WCAG 2.1 AA standards with recorded lectures and captioning.',
          '- **Transparent All-In Pricing:** $8,995 all-in pricing includes tuition, lab materials ($250), and bundled Microsoft/CompTIA exam vouchers—zero hidden fees.',
        ].join('\n'),
        pdf_url: '',
      },
    ];
  }
  if (section === 'equity-wioa') {
    return [
      {
        id: 'virtual:equity-wioa-priority',
        virtual: true,
        slug: 'equity-wioa-priority-populations',
        title: 'WIOA Priority Populations & ITA Access Plan',
        section: 'equity-wioa',
        status: 'Draft',
        owner: 'Rachael St. Clair',
        due_date: '2027-02-15',
        content: [
          '# Equity · WIOA Priority Populations & ITA Pathways',
          '',
          '## Priority Populations (WIOA Title I)',
          '- Recipients of public assistance and low-income adults',
          '- Individuals who are basic-skills deficient or career-displaced',
          '- Dislocated workers (tech layoffs & regional restructuring in King County)',
          '- Veterans and eligible spouses (priority of service)',
          '',
          '## Day-One Intake & Demographic Data (Workforce Board Portal)',
          '- Capture prior education level, disability status, veteran status, race/ethnicity, and gender at registration (FERPA-governed; owned by Seattle Colleges).',
          '- Coordinate early with WorkSource Seattle-King County navigators so ITA approvals clear before the April 5, 2027 cohort start.',
        ].join('\n'),
        pdf_url: '',
      },
    ];
  }
  if (section === 'equity-accessibility') {
    return [
      {
        id: 'virtual:equity-accessibility-plan',
        virtual: true,
        slug: 'equity-accessibility-support',
        title: 'Accessibility, Accommodations & Student Support Plan',
        section: 'equity-accessibility',
        status: 'Draft',
        owner: 'Jish Nath & Rachael St. Clair',
        due_date: '2027-02-28',
        content: [
          '# Equity · Accessibility & Student Support',
          '',
          '## Accessibility Standards',
          '- **Digital Accessibility:** WCAG 2.1 AA across portal, LMS, slides, and cloud lab instructions.',
          '- **Physical Campus:** ADA-accessible evening lab space at 1716 Harvard Ave (Wednesdays 6:00–7:00 PM).',
          '- **Loaner Hardware / Cloud Labs:** Browser-accessible cloud lab sandboxes reduce personal laptop hardware barriers.',
          '',
          '## Support & Retention',
          '- Weekly TA office hours + structured peer study pods.',
          '- Early-alert attendance check-ins at Week 2, Week 6, and Week 12 to protect completion equity.',
        ].join('\n'),
        pdf_url: '',
      },
    ];
  }
  if (section === 'employment') {
    return [
      {
        id: 'virtual:employment-pillar-charter',
        virtual: true,
        slug: 'program-pillar-employment-charter',
        title: 'Employment Pillar Charter — Credentials, SOC Alignment & Placement',
        section: 'employment',
        status: 'Draft',
        owner: 'Rachael St. Clair & Jish Nath',
        due_date: '2027-01-31',
        content: [
          '# Pillar 2: Employment — Industry Credentials & Job Placement',
          '',
          '## Target High-Demand Occupations (WA ESD / SOC)',
          ...tracks.map(
            (t) => `- **${t.name}:** ${t.occupation || '—'} (SOC ${t.soc || '—'} · CIP ${t.cip || '—'}) — ${t.microsoft_credential || ''}${t.comptia_credential ? ` + ${t.comptia_credential}` : ''}`
          ),
          '',
          '## WIOA / ETPL Outcome Targets',
          '- **Completion Rate:** ≥ 30% ETPL Year-1 floor (Program goal: ≥ 75%)',
          '- **Employment Rate (Q4 after exit):** ≥ 50% ETPL floor (Program goal: ≥ 70%)',
          '- **Median Earnings (Q4):** Above WA state floor ($6,081/qtr; Program goal: $18,000+/qtr)',
        ].join('\n'),
        pdf_url: '',
      },
    ];
  }
  if (section === 'employment-partners') {
    return [
      {
        id: 'virtual:employment-partners-plan',
        virtual: true,
        slug: 'employment-partners-capstones',
        title: 'Employer Advisory Partners & Capstone Showcase Plan',
        section: 'employment-partners',
        status: 'Draft',
        owner: 'Jish Nath',
        due_date: '2027-03-01',
        content: [
          '# Employment · Employer Partners & Capstones',
          '',
          '## Capstone & Portfolio Standards',
          '- Every graduate completes a deployed, employer-reviewable capstone project hosted on GitHub + live cloud environment.',
          '- Demo Day in Week 24 with regional Seattle-area hiring managers and alumni mentors.',
          '',
          '## Employer Advisory & Career Services',
          '- Resume & GitHub portfolio clinic (Week 18)',
          '- Mock technical & behavioral interviews (Weeks 20–22)',
          '- Direct warm introductions to regional SMB, healthcare, municipal, and cloud consulting employers.',
        ].join('\n'),
        pdf_url: '',
      },
    ];
  }
  if (section === 'enrollment') {
    return [
      {
        id: 'virtual:enrollment-pillar-charter',
        virtual: true,
        slug: 'program-pillar-enrollment-charter',
        title: 'Enrollment Pillar Charter — Cohort Fill & Sustainable Growth',
        section: 'enrollment',
        status: 'Draft',
        owner: 'Rachael St. Clair & Jish Nath',
        due_date: '2027-02-01',
        content: [
          '# Pillar 3: Enrollment — Funnel, Cohort Capacity & Tuition Model',
          '',
          '## Launch Cohort Targets (April 5 – September 17, 2027)',
          '- **4 Bootcamp Tracks:** Platforms Engineering, AI + Data, Full-Stack Development, Cybersecurity',
          '- **All-In Tuition:** $8,995 per student (includes $250 lab materials + certification vouchers)',
          '- **Contract C6951 Tuition Share:** 80% CloudBaud / 20% Seattle Colleges up to $80,000 tuition-share cap',
          '',
          '## Acquisition Channels',
          '- WorkSource Seattle-King County & WA Career Bridge (ETPL / WIOA ITA referrals)',
          '- Seattle Central College Continuing Education catalog, email list, and campus info sessions',
          '- Local employer upskilling & direct digital campaigns',
        ].join('\n'),
        pdf_url: '',
      },
    ];
  }
  if (section === 'enrollment-etpl') {
    return [
      {
        id: 'virtual:enrollment-etpl-referrals',
        virtual: true,
        slug: 'enrollment-etpl-worksource-referrals',
        title: 'ETPL & WorkSource ITA Referral Workflow',
        section: 'enrollment-etpl',
        status: 'In Review',
        owner: 'Rachael St. Clair',
        due_date: '2027-02-15',
        content: [
          '# Enrollment · ETPL & WorkSource Referrals',
          '',
          '## Career Bridge & WorkSource Pipeline',
          '1. Student discovers program on WA Career Bridge or via WorkSource career navigator.',
          '2. Continuing Education issues program cost breakdown ($8,995 all-in) & cohort dates (April 5 – Sept 17, 2027).',
          '3. WorkSource approves ITA voucher and submits authorization to Seattle Central College.',
          '4. Student completes registration + WIOA day-one intake packet.',
          '',
          '## Filing Readiness Checklist',
          ...complianceItems.map((c) => `- [${c.status === 'done' ? 'x' : ' '}] ${c.title || c.name} (due ${c.due_date || 'TBD'})`),
        ].join('\n'),
        pdf_url: '',
      },
    ];
  }
  if (section === 'enrollment-funnel') {
    return [
      {
        id: 'virtual:enrollment-cohort-funnel',
        virtual: true,
        slug: 'enrollment-cohort-funnel-capacity',
        title: 'Cohort Funnel, Seat Capacity & C6951 Revenue Forecast',
        section: 'enrollment-funnel',
        status: 'Draft',
        owner: 'Rachael St. Clair & Jish Nath',
        due_date: '2027-03-01',
        content: [
          '# Enrollment · Cohort Funnel & Capacity',
          '',
          '## Target Funnel Ratios (Per Cohort)',
          '- **Inquiries / Leads:** 240+',
          '- **Info Session Attendees:** 90+',
          '- **Applications / ITA Requests:** 45+',
          '- **Enrolled Students (All 4 Tracks):** 20–32 seats',
          '',
          '## C6951 Tuition Threshold Check',
          '- At $8,995 all-in tuition (~$8,145–$8,395 net after vouchers/labs), ~12 paid seats reaches the $80,000 C6951 80/20 tuition-share milestone.',
          '- Coordinate directly with the **Finance** dashboard (`80/20 Tuition Calculator`) and **Sales & Marketing** campaign tracker.',
        ].join('\n'),
        pdf_url: '',
      },
    ];
  }
  return [
    {
      id: 'virtual:contract-c6951-summary',
      virtual: true,
      slug: 'contract-c6951-summary',
      title: 'Client Services Contract No. C6951 — Summary',
      section: 'contract',
      status: 'Approved',
      owner: 'Rachael St. Clair & Jasmine Jackson',
      due_date: '2027-06-30',
      content: [
        '# Client Services Contract No. C6951',
        '',
        '- **Purchaser:** Seattle Colleges (Seattle Central College Continuing Education)',
        '- **Contractor:** CloudBaud, LLC (WA UBI: 604077179)',
        '- **Project Manager:** Rachael St. Clair (Rachael.stclair@seattlecolleges.edu)',
        '- **Contract Administrator:** Jasmine Jackson (jasmine.jackson2@seattlecolleges.edu)',
        '- **Signed:** December 7, 2026 | **Launch:** April 2027 | **End:** June 30, 2027',
        '- **Compensation Cap:** $158,230 ($78,230 dev fee in 4 × $19,557.50 + $80,000 80/20 tuition share)',
        '- **IP Section C:** 20% outside sales royalty for 3 years, reported live in Finance Portal + quarterly summary',
        '- **FERPA:** All student data belongs to Seattle Colleges; return or securely delete at contract end.',
        '',
        '## Ordered Phase 1 Milestones',
        ...milestones.map((m) => `- **${m.code}:** ${m.title || m.name} (${m.demo_accepted && m.report_submitted ? 'Accepted' : m.status || 'Planned'})`),
      ].join('\n'),
      pdf_url: '',
    },
  ];
}

function matchesTrackFilter(doc, trackFilter) {
  if (!trackFilter) return true;
  const hay = `${doc.slug || ''} ${doc.title || ''}`.toLowerCase();
  const f = String(trackFilter).toLowerCase();
  if (f === 'platforms-engineering') return /platform|infra|cloud/.test(hay);
  if (f === 'ai-data') return /ai|data/.test(hay);
  if (f === 'full-stack') return /full[- ]?stack/.test(hay);
  if (f === 'cybersecurity') return /cyber|security/.test(hay);
  return hay.includes(f);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function markdownToPrintHtml(md) {
  const lines = String(md || '').split(/\r?\n/);
  const out = [];
  let inUl = false;
  const closeUl = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
  };
  const inlineFmt = (s) =>
    linkifyReferenceTextHtml(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code style="background:#f1f5f9;padding:1px 4px;border-radius:3px;font-family:Consolas,monospace;font-size:11px;">$1</code>');

  for (const line of lines) {
    if (line.startsWith('# ')) {
      closeUl();
      out.push(`<h1 style="font-size:18pt;font-weight:700;margin:0 0 8pt;color:#0f172a;border-bottom:1.5pt solid #0f172a;padding-bottom:4pt;">${inlineFmt(line.slice(2))}</h1>`);
    } else if (line.startsWith('## ')) {
      closeUl();
      out.push(`<h2 style="font-size:12.5pt;font-weight:700;margin:14pt 0 5pt;color:#0f172a;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">${inlineFmt(line.slice(3))}</h2>`);
    } else if (line.startsWith('### ')) {
      closeUl();
      out.push(`<h3 style="font-size:10.5pt;font-weight:700;margin:10pt 0 4pt;color:#1e293b;">${inlineFmt(line.slice(4))}</h3>`);
    } else if (line.startsWith('- ')) {
      if (!inUl) {
        out.push('<ul style="margin:4pt 0 8pt 18pt;padding:0;">');
        inUl = true;
      }
      out.push(`<li style="margin:2.5pt 0;">${inlineFmt(line.slice(2))}</li>`);
    } else if (line.startsWith('> ')) {
      closeUl();
      out.push(`<blockquote style="margin:8pt 0;padding:6pt 10pt;border-left:3pt solid #0284c7;background:#f8fafc;color:#334155;">${inlineFmt(line.slice(2))}</blockquote>`);
    } else if (!line.trim()) {
      closeUl();
    } else {
      closeUl();
      out.push(`<p style="margin:4pt 0 6pt;">${inlineFmt(line)}</p>`);
    }
  }
  closeUl();
  return out.join('\n');
}

function buildPrintDocumentHtml({ title, docStatus, docOwner, docDueDate, trackForm, content }) {
  const modulesList = trackForm
    ? String(trackForm.modules_text || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const bodyHtml = trackForm
    ? `
      <h1 style="font-size:17pt;font-weight:700;margin:0 0 4pt;color:#0f172a;">Seattle Technical Phase 1: ETPL Eligibility Criteria — ${escapeHtml(trackForm.name)}</h1>
      <div style="font-size:9pt;color:#475569;margin-bottom:10pt;">Dec 8, 2026 · @Rachael St. Clair</div>

      <h2 style="font-size:12pt;font-weight:700;margin:10pt 0 4pt;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">Purpose</h2>
      <p style="margin:4pt 0;">Each Phase 1 boot camp (Full-Stack, AI + Data, Platforms Engineering / Infrastructure, Cybersecurity) should be built to qualify for Washington's Eligible Training Provider List (ETPL) before the April 2027 launch. Only ETPL programs can enroll students paid for by WIOA Individual Training Accounts or the state Training Benefits Program.</p>
      <p style="margin:4pt 0 8pt;">Seattle Central is a public college, so its programs can be considered for the list right away, without a local Workforce Development Council review. The program design, student data and performance rules below still apply to every boot camp.</p>

      <h2 style="font-size:12pt;font-weight:700;margin:10pt 0 4pt;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">Track Profile &amp; Costs</h2>
      <table style="width:100%;border-collapse:collapse;margin:6pt 0 10pt;font-size:9.5pt;">
        <tbody>
          <tr><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;background:#f8fafc;font-weight:600;width:28%;">Provider of Record</td><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;"><a href="${REFERENCE_LINKS.sccCe}" style="color:#0284c7;text-decoration:underline;">${escapeHtml(trackForm.provider)}</a></td></tr>
          <tr><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;background:#f8fafc;font-weight:600;">Target Occupation &amp; SOC</td><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;">${escapeHtml(trackForm.occupation)} (<a href="${resolveSocUrl(trackForm.soc)}" style="color:#0284c7;text-decoration:underline;">SOC ${escapeHtml(trackForm.soc)}</a> · <a href="${REFERENCE_LINKS.waEsdOid}" style="color:#0284c7;text-decoration:underline;">WA In-Demand List</a>)</td></tr>
          <tr><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;background:#f8fafc;font-weight:600;">CIP Code &amp; Title</td><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;"><a href="${resolveCipUrl(trackForm.cip)}" style="color:#0284c7;text-decoration:underline;">${escapeHtml(trackForm.cip)}</a> — ${escapeHtml(trackForm.cip_label)}</td></tr>
          <tr><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;background:#f8fafc;font-weight:600;">Duration &amp; Cohort Dates</td><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;">${escapeHtml(trackForm.duration)} · ${escapeHtml(trackForm.cohort_dates)}</td></tr>
          <tr><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;background:#f8fafc;font-weight:600;">Class Schedule</td><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;">${escapeHtml(trackForm.schedule)}</td></tr>
          <tr><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;background:#f8fafc;font-weight:600;">Industry Credentials</td><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;"><a href="${resolveCertUrl(trackForm.microsoft_credential) || 'https://learn.microsoft.com/en-us/credentials/browse/'}" style="color:#0284c7;text-decoration:underline;">${escapeHtml(trackForm.microsoft_credential)}</a> ($${Number(trackForm.microsoft_voucher_cost || 0).toLocaleString()})${trackForm.comptia_credential ? ` · <a href="${resolveCertUrl(trackForm.comptia_credential) || 'https://www.comptia.org/certifications'}" style="color:#0284c7;text-decoration:underline;">${escapeHtml(trackForm.comptia_credential)}</a> ($${Number(trackForm.comptia_voucher_cost || 0).toLocaleString()})` : ''}</td></tr>
          <tr><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;background:#f8fafc;font-weight:600;">All-In Cost Breakdown</td><td style="border:0.5pt solid #cbd5e1;padding:5pt 8pt;"><strong>$${Number(trackForm.total_all_in || 8995).toLocaleString()}</strong> (Tuition $${Number(trackForm.tuition || 0).toLocaleString()} + Books $${Number(trackForm.books_materials || 0).toLocaleString()} + Labs $${Number(trackForm.lab_materials || 250).toLocaleString()} + Exam Vouchers)</td></tr>
        </tbody>
      </table>
      ${trackForm.comptia_credential ? `<blockquote style="margin:6pt 0 10pt;padding:6pt 10pt;border-left:3pt solid #0284c7;background:#f8fafc;color:#334155;"><strong><a href="${REFERENCE_LINKS.comptiaCapp}" style="color:#0284c7;text-decoration:underline;">CompTIA Academic Partner (CAPP)</a> Note:</strong> As a public college, Seattle Central College Continuing Education can apply CompTIA Academic Partner pricing (~40–50% voucher discount) to cover official CompTIA eBooks/study materials inside the published $${Number(trackForm.total_all_in || 8995).toLocaleString()} all-in cost with zero out-of-pocket fees for WIOA students.</blockquote>` : ''}
      <h2 style="font-size:12pt;font-weight:700;margin:10pt 0 4pt;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">Career Bridge Program Description</h2>
      <p style="margin:4pt 0 8pt;">${linkifyReferenceTextHtml(trackForm.career_bridge_description)}</p>
      ${trackForm.portal_note ? `<blockquote style="margin:8pt 0;padding:6pt 10pt;border-left:3pt solid #0284c7;background:#f8fafc;color:#334155;"><strong>Filing Note:</strong> ${linkifyReferenceTextHtml(trackForm.portal_note)}</blockquote>` : ''}
      <h2 style="font-size:12pt;font-weight:700;margin:10pt 0 4pt;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">Core Curriculum Modules</h2>
      <ul style="margin:4pt 0 8pt 18pt;padding:0;">${modulesList.map((m) => `<li style="margin:2pt 0;">${linkifyReferenceTextHtml(m)}</li>`).join('')}</ul>

      <h2 style="font-size:12pt;font-weight:700;margin:12pt 0 4pt;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">Program Design Criteria</h2>
      <table style="width:100%;border-collapse:collapse;margin:6pt 0 10pt;font-size:9pt;">
        <thead><tr><th style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;background:#f8fafc;text-align:left;width:28%;">Criterion</th><th style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;background:#f8fafc;text-align:left;">What it means for Phase 1</th></tr></thead>
        <tbody>${buildDesignCriteriaRows(trackForm).map(([c, d]) => `<tr><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;font-weight:600;vertical-align:top;">${escapeHtml(c)}</td><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;vertical-align:top;">${escapeHtml(d)}</td></tr>`).join('')}</tbody>
      </table>

      <h2 style="font-size:12pt;font-weight:700;margin:12pt 0 4pt;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">Training Types the State Excludes</h2>
      <ul style="margin:4pt 0 6pt 18pt;padding:0;">${RACHAEL_EXCLUDED_TYPES.map((x) => `<li style="margin:2pt 0;">${escapeHtml(x)}</li>`).join('')}</ul>
      <blockquote style="margin:6pt 0 10pt;padding:6pt 10pt;border-left:3pt solid #0284c7;background:#f8fafc;color:#334155;">The two that most affect our design: students need to see these as job training with a credential at the end, not exam prep; and the Microsoft Learn and lab platform content can't be the whole program.</blockquote>

      <h2 style="font-size:12pt;font-weight:700;margin:12pt 0 4pt;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">Student Data to Collect from Day One</h2>
      <p style="margin:4pt 0;">We have to report records for every student, not just WIOA students, each year. Noncredit programs aren't covered by the state's automatic college data feed, so CE uploads the records itself through the Workforce Board's Student Data Portal. Programs that submit too few Social Security numbers are removed from the list.</p>
      <p style="margin:4pt 0 2pt;"><strong>Collect at registration:</strong></p>
      <ul style="margin:2pt 0 6pt 18pt;padding:0;">
        <li>Name, address, Social Security number and birthdate</li>
        <li>Gender, race, prior education level, disability status and veteran status</li>
      </ul>
      <p style="margin:4pt 0 2pt;"><strong>Track during the program:</strong></p>
      <ul style="margin:2pt 0 6pt 18pt;padding:0;">
        <li>Start date, exit date and enrollment status</li>
        <li>Outcome: completed, dropped or withdrew, or still enrolled</li>
      </ul>
      <p style="margin:4pt 0 8pt;">Students whose employer pays their full tuition don't have to be reported. The registration process and the data integration role should be set up to capture all of this before the April cohort starts.</p>

      <h2 style="font-size:12pt;font-weight:700;margin:12pt 0 4pt;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">Performance Standards</h2>
      <p style="margin:4pt 0;">To stay on the list, each program has to meet all three minimums every year. In the first year, only the completion rate is checked.</p>
      <table style="width:100%;border-collapse:collapse;margin:6pt 0;font-size:9pt;">
        <thead><tr><th style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;background:#f8fafc;text-align:left;">Measure</th><th style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;background:#f8fafc;text-align:left;">Minimum</th><th style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;background:#f8fafc;text-align:left;">How it's measured</th></tr></thead>
        <tbody>
          <tr><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;font-weight:600;">Completion rate</td><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;">30%</td><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;">Students who completed, divided by all students who left the program</td></tr>
          <tr><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;font-weight:600;">Employment rate</td><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;">50%</td><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;">Students who left and were employed in the 4th quarter after leaving</td></tr>
          <tr><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;font-weight:600;">Earnings</td><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;">Local min wage × 365 hrs/qtr ($6,081/qtr or $16.66/hr state floor)</td><td style="border:0.5pt solid #cbd5e1;padding:4pt 8pt;">Median earnings in the 4th quarter after leaving; a higher local minimum wage, such as Seattle's, can raise the bar</td></tr>
        </tbody>
      </table>
      <p style="margin:4pt 0 8pt;">The state uses 3 years of data and needs at least 15 students who have left the program. Smaller programs are grouped with similar programs at the college. If there's still not enough data, the program stays on the list until there is. A program that falls short gets adjusted for student demographics and local economic conditions; supplemental data (pay stubs, W-2s, 1099s, self-employment surveys) may be submitted. The local WDC can set higher standards.</p>

      <h2 style="font-size:12pt;font-weight:700;margin:12pt 0 4pt;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">Application Steps and Timeline</h2>
      <ol style="margin:4pt 0 8pt 18pt;padding:0;">${RACHAEL_APPLICATION_STEPS.map(([s, d]) => `<li style="margin:3pt 0;"><strong>${escapeHtml(s)}.</strong> ${escapeHtml(d)}</li>`).join('')}</ol>
      <blockquote style="margin:6pt 0 10pt;padding:6pt 10pt;border-left:3pt solid #0284c7;background:#f8fafc;color:#334155;">WIOA money doesn't come as a grant to the program. It comes one student at a time, when a WorkSource case manager approves a training account for an eligible student who chooses one of our boot camps, and CE then bills for that student's tuition.</blockquote>

      <h2 style="font-size:12pt;font-weight:700;margin:12pt 0 4pt;border-bottom:0.5pt solid #cbd5e1;padding-bottom:2pt;">Sources</h2>
      <ul style="margin:4pt 0 8pt 18pt;padding:0;">${RACHAEL_SOURCES.map((s) => `<li style="margin:2pt 0;"><a href="${escapeHtml(s.url)}" style="color:#0284c7;">${escapeHtml(s.label)}</a></li>`).join('')}</ul>
    `
    : markdownToPrintHtml(content);

  return `<!doctype html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: letter; margin: 0.75in; }
    body { font-family: 'Calibri', 'Segoe UI', Arial, sans-serif; color: #111827; background: #ffffff; font-size: 10.5pt; line-height: 1.48; margin: 0; padding: 0; }
    .letterhead { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.5pt solid #0f172a; padding-bottom: 8pt; margin-bottom: 14pt; }
    .footer { margin-top: 20pt; padding-top: 6pt; border-top: 0.5pt solid #cbd5e1; font-size: 8.5pt; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="letterhead">
    <div>
      <div style="font-size:11pt;font-weight:700;color:#0f172a;">Seattle Central College · Continuing Education</div>
      <div style="font-size:8.5pt;color:#475569;">Contract No. C6951 · Seattle Technical Bootcamp Program</div>
    </div>
    <div style="text-align:right;font-size:8.5pt;color:#475569;">
      <div><strong>Status:</strong> ${escapeHtml(docStatus)}</div>
      <div><strong>Owner:</strong> ${escapeHtml(docOwner || 'Continuing Education')}</div>
      ${docDueDate ? `<div><strong>Target Date:</strong> ${escapeHtml(docDueDate)}</div>` : ''}
    </div>
  </div>
  ${bodyHtml}
  <div class="footer">
    <span>Seattle Central College Continuing Education · Internal Working Document</span>
    <span>Prepared ${escapeHtml(formatTimeWithZone(new Date().toISOString()))}</span>
  </div>
</body>
</html>`;
}

function PaperInput({ value, onChange, type = 'text', className = '', style = {}, ariaLabel, autoSize = false }) {
  const displayValue = value ?? '';
  if (autoSize) {
    return (
      <span className="inline-grid align-baseline max-w-full">
        <span
          aria-hidden="true"
          className={`col-start-1 row-start-1 invisible whitespace-pre border border-transparent box-border ${className}`}
          style={{ font: 'inherit', padding: '0 1px', ...style }}
        >
          {String(displayValue) || '\u00A0'}
        </span>
        <input
          type={type === 'number' ? 'text' : type}
          inputMode={type === 'number' ? 'numeric' : undefined}
          size={1}
          value={displayValue}
          onChange={(e) => {
            if (type === 'number') {
              const cleaned = e.target.value.replace(/[^0-9.]/g, '');
              onChange(cleaned === '' ? 0 : Number(cleaned));
            } else {
              onChange(e.target.value);
            }
          }}
          aria-label={ariaLabel}
          className={`col-start-1 row-start-1 bg-transparent border border-transparent rounded-sm box-border transition-colors focus:outline-none ${className}`}
          style={{
            color: 'inherit',
            font: 'inherit',
            padding: '0 1px',
            width: 0,
            minWidth: '100%',
            ...style,
          }}
          onFocus={(e) => {
            e.currentTarget.style.borderColor = 'var(--accent)';
            e.currentTarget.style.backgroundColor = 'rgba(2, 132, 199, 0.05)';
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = 'transparent';
            e.currentTarget.style.backgroundColor = 'transparent';
          }}
        />
      </span>
    );
  }
  return (
    <input
      type={type}
      value={displayValue}
      onChange={(e) => onChange(type === 'number' ? Number(e.target.value) : e.target.value)}
      aria-label={ariaLabel}
      className={`bg-transparent border border-transparent rounded-sm px-0.5 transition-colors focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${className}`}
      style={{
        color: 'inherit',
        font: 'inherit',
        ...style,
      }}
      onFocus={(e) => {
        e.currentTarget.style.borderColor = 'var(--accent)';
        e.currentTarget.style.backgroundColor = 'rgba(2, 132, 199, 0.05)';
      }}
      onBlur={(e) => {
        e.currentTarget.style.borderColor = 'transparent';
        e.currentTarget.style.backgroundColor = 'transparent';
      }}
    />
  );
}

function PaperTextarea({ value, onChange, rows = 3, className = '', style = {}, ariaLabel, linkify = false }) {
  const displayValue = value ?? '';
  const [editing, setEditing] = useState(false);

  if (linkify && !editing) {
    return (
      <div
        role="textbox"
        tabIndex={0}
        aria-label={ariaLabel}
        onClick={() => setEditing(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setEditing(true);
          }
        }}
        title="Click text to edit (click blue links to open)"
        className={`w-full whitespace-pre-wrap break-words rounded-sm px-1 py-0.5 border border-transparent cursor-text transition-colors ${className}`}
        onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--border-strong)'; }}
        onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'transparent'; }}
        style={{
          color: 'inherit',
          font: 'inherit',
          lineHeight: 'inherit',
          minHeight: `${rows * 1.4}em`,
          ...style,
        }}
      >
        {displayValue ? renderLinkedText(displayValue) : <span className="opacity-50">Click to edit…</span>}
      </div>
    );
  }

  return (
    <div className="grid w-full">
      <div
        aria-hidden="true"
        className={`col-start-1 row-start-1 invisible whitespace-pre-wrap break-words px-1 py-0.5 ${className}`}
        style={{ font: 'inherit', lineHeight: 'inherit', ...style }}
      >
        {String(displayValue) + '\n'}
      </div>
      <textarea
        autoFocus={linkify && editing}
        rows={rows}
        value={displayValue}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
        className={`col-start-1 row-start-1 w-full h-full bg-transparent border border-transparent rounded-sm px-1 py-0.5 resize-none overflow-hidden transition-colors focus:outline-none ${className}`}
        style={{
          color: 'inherit',
          font: 'inherit',
          lineHeight: 'inherit',
          ...style,
        }}
        onFocus={(e) => {
          e.currentTarget.style.borderColor = 'var(--accent)';
          e.currentTarget.style.backgroundColor = 'rgba(2, 132, 199, 0.05)';
        }}
        onBlur={(e) => {
          e.currentTarget.style.borderColor = 'transparent';
          e.currentTarget.style.backgroundColor = 'transparent';
          if (linkify) setEditing(false);
        }}
      />
    </div>
  );
}

function renderMarkdownInline(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, idx) => {
    if (p.startsWith('**') && p.endsWith('**')) {
      return <strong key={idx}>{renderLinkedText(p.slice(2, -2))}</strong>;
    }
    if (p.startsWith('`') && p.endsWith('`')) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded font-mono text-[11px]"
          style={{ background: 'var(--bg-elevated)', color: 'var(--accent)' }}
        >
          {p.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{renderLinkedText(p)}</React.Fragment>;
  });
}

export default function ProgramDocsWorkbench({ section = 'etpl', trackFilter = null }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { viewAs } = useAuth();
  const workspaceSlug = viewAs?.workspace || detectWorkspaceFromPath(location.pathname) || 'sc-cont-education';

  const [docs, setDocs] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [title, setTitle] = useState('');
  const [docStatus, setDocStatus] = useState('Draft');
  const [docOwner, setDocOwner] = useState('Rachael St. Clair & Jish Nath');
  const [docDueDate, setDocDueDate] = useState('');
  const [content, setContent] = useState('');
  const [pdfUrl, setPdfUrl] = useState('');
  const [trackForm, setTrackForm] = useState(null);

  // Right pane defaults to live formatted Document Preview (with PDF/Drive & Markdown toggles)
  const [rightMode, setRightMode] = useState('preview'); // 'preview' | 'pdf' | 'markdown'
  const [splitOrientation, setSplitOrientation] = useState(() => {
    try {
      const saved = localStorage.getItem('cbdc_sc_docs_split_orientation');
      if (saved === 'vertical' || saved === 'horizontal' || saved === 'none') return saved;
    } catch {}
    return 'vertical'; // side-by-side by default
  });
  const [swapped, setSwapped] = useState(false);
  const [autoSave, setAutoSave] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(null);
  const autoSaveTimer = useRef(null);

  const hydrateFromDoc = useCallback((doc) => {
    if (!doc) return;
    setSelectedId(doc.id);
    setTitle(doc.title || '');
    setDocStatus(doc.status || 'Draft');
    setDocOwner(doc.owner || 'Rachael St. Clair & Jish Nath');
    setDocDueDate(doc.due_date || '');
    setPdfUrl(doc.pdf_url || '');
    if (doc.isTrackForm && doc.trackData) {
      const parsedRange = parseCohortDateRange(
        doc.trackData.cohort_dates,
        doc.trackData.cohort_start_date,
        doc.trackData.cohort_end_date
      );
      const hydratedTrack = {
        ...doc.trackData,
        cohort_start_date: parsedRange.start,
        cohort_end_date: parsedRange.end,
        cohort_dates: doc.trackData.cohort_dates || formatCohortDateRange(parsedRange.start, parsedRange.end),
      };
      setTrackForm(hydratedTrack);
      setContent(buildTrackMarkdown(hydratedTrack));
    } else {
      setTrackForm(null);
      setContent(doc.content || '');
    }
    setDirty(false);
    setStatusMsg('');
  }, []);

  const loadDocs = useCallback(async () => {
    setError(null);
    try {
      const filters = { workspace_slug: workspaceSlug };
      const [savedRows, tracks, compRows, msRows] = await Promise.all([
        listSpokeEntities('workspace_document', { limit: 100, filters: { workspace_slug: workspaceSlug, section } }).catch(() => []),
        listSpokeEntities('bootcamp_track', { limit: 20, filters }).catch(() => []),
        listSpokeEntities('c6951_compliance_item', { limit: 50, filters }).catch(() => []),
        listSpokeEntities('c6951_milestone', { limit: 20, filters }).catch(() => []),
      ]);

      const stored = (Array.isArray(savedRows) ? savedRows : []).map((r) => ({
        id: r.id,
        virtual: false,
        isTrackForm: Boolean(r.track_data),
        trackId: r.track_id || null,
        trackData: r.track_data || null,
        slug: r.slug,
        title: r.title || r.name || r.slug,
        section: r.section || section,
        status: r.status || 'Draft',
        owner: r.owner || 'Rachael St. Clair & Jish Nath',
        due_date: r.due_date || '',
        content: r.content || '',
        pdf_url: r.pdf_url || '',
        updated_at: r.updated_at || r.created_at || null,
      }));
      const storedSlugs = new Set(stored.map((d) => d.slug));
      const seeded = buildSeedDocsForSection(
        section,
        Array.isArray(tracks) ? tracks : [],
        Array.isArray(compRows) ? compRows : [],
        (Array.isArray(msRows) ? msRows : []).sort((a, b) => Number(a.order || 99) - Number(b.order || 99))
      ).filter((d) => !storedSlugs.has(d.slug));

      const mergedAll = [...stored, ...seeded];
      const merged = trackFilter ? mergedAll.filter((d) => matchesTrackFilter(d, trackFilter)) : mergedAll;
      const effectiveList = merged.length > 0 ? merged : mergedAll;
      setDocs(effectiveList);
      if (effectiveList.length > 0 && !effectiveList.some((d) => d.id === selectedId)) {
        hydrateFromDoc(effectiveList[0]);
      }
    } catch (err) {
      setError(err?.message || 'Failed to load workspace documents');
    }
  }, [workspaceSlug, section, trackFilter, selectedId, hydrateFromDoc]);

  useEffect(() => {
    setSelectedId(null);
    void loadDocs();
  }, [section, trackFilter, workspaceSlug]);

  const selectedDoc = useMemo(
    () => docs.find((d) => d.id === selectedId) || null,
    [docs, selectedId]
  );

  const updateTrackField = (field, value) => {
    setTrackForm((prev) => {
      const next = { ...(prev || {}), [field]: value };
      if (field === 'cohort_start_date' || field === 'duration') {
        const autoEnd = computeCohortEndDate(next.cohort_start_date, next.duration);
        if (autoEnd) next.cohort_end_date = autoEnd;
        next.cohort_dates = formatCohortDateRange(next.cohort_start_date, next.cohort_end_date);
      } else if (field === 'cohort_end_date') {
        next.cohort_dates = formatCohortDateRange(next.cohort_start_date, next.cohort_end_date);
      }
      setContent(buildTrackMarkdown(next));
      if (field === 'name') {
        setTitle(`ETPL Criteria — ${value}`);
      }
      return next;
    });
    setDirty(true);
  };

  const persistCurrent = useCallback(
    async ({ saveAsCopy = false } = {}) => {
      const cleanTitle = (title || 'Untitled Document').trim();
      const targetTitle = saveAsCopy ? `${cleanTitle} (Copy)` : cleanTitle;
      const effectiveContent = trackForm ? buildTrackMarkdown(trackForm) : content;
      setSaving(true);
      setError(null);
      try {
        // If this is an ETPL bootcamp track form and not a copy, also sync changes directly back to bootcamp_track
        if (!saveAsCopy && selectedDoc?.trackId && trackForm) {
          const modulesArr = String(trackForm.modules_text || '')
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);
          await updateSpokeEntity(selectedDoc.trackId, 'bootcamp_track', {
            name: trackForm.name,
            provider: trackForm.provider,
            occupation: trackForm.occupation,
            soc: trackForm.soc,
            cip: trackForm.cip,
            cip_label: trackForm.cip_label,
            duration: trackForm.duration,
            cohort_start_date: trackForm.cohort_start_date || null,
            cohort_end_date: trackForm.cohort_end_date || null,
            cohort_dates: trackForm.cohort_dates,
            schedule: trackForm.schedule,
            microsoft_credential: trackForm.microsoft_credential,
            microsoft_voucher_cost: Number(trackForm.microsoft_voucher_cost || 0),
            comptia_credential: trackForm.comptia_credential,
            comptia_voucher_cost: Number(trackForm.comptia_voucher_cost || 0),
            tuition: Number(trackForm.tuition || 0),
            books_materials: Number(trackForm.books_materials || 0),
            lab_materials: Number(trackForm.lab_materials || 0),
            total_all_in: Number(trackForm.total_all_in || 0),
            career_bridge_description: trackForm.career_bridge_description,
            portal_note: trackForm.portal_note,
            modules: modulesArr,
            drive_doc_url: pdfUrl.trim() || null,
            filing_status: docStatus,
          }).catch(() => {});
        }

        let saved;
        const payload = {
          workspace_slug: workspaceSlug,
          section,
          title: targetTitle,
          status: docStatus,
          owner: docOwner,
          due_date: docDueDate || null,
          content: effectiveContent,
          pdf_url: pdfUrl.trim() || null,
          ...(trackForm ? { track_data: trackForm, track_id: selectedDoc?.trackId || null } : {}),
        };

        if (!saveAsCopy && selectedDoc && !selectedDoc.virtual) {
          saved = await updateSpokeEntity(selectedDoc.id, 'workspace_document', payload);
        } else {
          const slug = saveAsCopy
            ? `${section}-${Date.now()}`
            : selectedDoc?.slug || `${section}-${Date.now()}`;
          saved = await saveSpokeEntity('workspace_document', payload, { slug, name: targetTitle });
        }
        setDirty(false);
        setStatusMsg(`Saved ${formatTimeWithZone(new Date().toISOString())}`);
        if (saved?.id) setSelectedId(saved.id);
        await loadDocs();
      } catch (err) {
        setError(err?.message || 'Failed to save document');
      } finally {
        setSaving(false);
      }
    },
    [title, docStatus, docOwner, docDueDate, content, pdfUrl, trackForm, section, workspaceSlug, selectedDoc, loadDocs]
  );

  // Auto-save debounce (ui.auto_save_default)
  useEffect(() => {
    if (!autoSave || !dirty || !selectedDoc) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      void persistCurrent({ saveAsCopy: false });
    }, 1500);
    return () => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    };
  }, [autoSave, dirty, content, title, docStatus, docOwner, docDueDate, pdfUrl, trackForm, selectedDoc, persistCurrent]);

  const handleNewDoc = async () => {
    const slug = `${section}-doc-${Date.now()}`;
    const newTitle = `New ${section.toUpperCase()} Document`;
    setSaving(true);
    try {
      const created = await saveSpokeEntity(
        'workspace_document',
        {
          workspace_slug: workspaceSlug,
          section,
          title: newTitle,
          status: 'Draft',
          owner: 'Rachael St. Clair & Jish Nath',
          due_date: null,
          content: `# ${newTitle}\n\n`,
          pdf_url: null,
        },
        { slug, name: newTitle }
      );
      await loadDocs();
      if (created?.id) {
        setSelectedId(created.id);
        setTitle(newTitle);
        setDocStatus('Draft');
        setDocOwner('Rachael St. Clair & Jish Nath');
        setDocDueDate('');
        setTrackForm(null);
        setContent(`# ${newTitle}\n\n`);
        setPdfUrl('');
        setRightMode('preview');
        setDirty(false);
      }
    } catch (err) {
      setError(err?.message || 'Failed to create document');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const handleDownloadMd = () => {
    const filename = `${(title || section).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadWord = () => {
    const filename = `${(title || section).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.doc`;
    const html = buildPrintDocumentHtml({ title, docStatus, docOwner, docDueDate, trackForm, content });
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdfPrint = () => {
    const win = window.open('', '_blank', 'width=920,height=780');
    if (!win) {
      window.print();
      return;
    }
    const html = buildPrintDocumentHtml({ title, docStatus, docOwner, docDueDate, trackForm, content });
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 150);
  };

  const handleSplitChange = useCallback((next) => {
    setSplitOrientation(next);
    try {
      localStorage.setItem('cbdc_sc_docs_split_orientation', next);
    } catch {}
  }, []);

  const handleToggleSplit = useCallback(() => {
    const next = splitOrientation === 'vertical' ? 'horizontal' : splitOrientation === 'horizontal' ? 'none' : 'vertical';
    handleSplitChange(next);
  }, [splitOrientation, handleSplitChange]);

  const handleStatusChange = useCallback(
    (nextStatus) => {
      setDocStatus(nextStatus);
      if (trackForm) {
        setTrackForm((prev) => {
          const updated = { ...(prev || {}), status: nextStatus };
          setContent(buildTrackMarkdown(updated));
          return updated;
        });
      }
      setDirty(true);
    },
    [trackForm]
  );

  const handleAdvanceStatus = useCallback(() => {
    const idx = DOC_STATUS_OPTIONS.indexOf(docStatus);
    const next = DOC_STATUS_OPTIONS[(idx + 1) % DOC_STATUS_OPTIONS.length];
    handleStatusChange(next);
  }, [docStatus, handleStatusChange]);

  const ribbon = useMemo(
    () =>
      buildStandardRibbon({
        onNew: () => void handleNewDoc(),
        onSave: () => void persistCurrent({ saveAsCopy: false }),
        onSaveAs: () => void persistCurrent({ saveAsCopy: true }),
        onExport: handleExportPdfPrint,
        onPrint: handleExportPdfPrint,
        saving,
        canSave: Boolean(selectedDoc),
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
                id: 'doc-status',
                label: 'Document Status',
                commands: DOC_STATUS_OPTIONS.map((st) => ({
                  id: `wf-status-${st.toLowerCase().replace(/\s+/g, '-')}`,
                  label: st,
                  icon: st === docStatus ? CheckCircle2 : GitBranch,
                  active: st === docStatus,
                  onClick: () => handleStatusChange(st),
                })),
              },
              {
                id: 'wf-actions',
                label: 'Stage',
                commands: [
                  {
                    id: 'wf-advance',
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
    [persistCurrent, saving, selectedDoc, content, title, splitOrientation, handleSplitChange, swapped, docStatus, handleStatusChange, handleAdvanceStatus]
  );

  const embedPdfUrl = toDrivePreviewUrl(pdfUrl);

  const fieldInputStyle = {
    background: 'var(--bg-elevated)',
    borderColor: 'var(--border)',
    color: 'var(--text-primary)',
  };

  // LEFT PANE: Compact Structured Form View (ui.office_flush_editor_canvas)
  const leftPane = (
    <div className="h-full flex flex-col overflow-hidden" style={{ background: 'var(--bg-surface)' }}>
      {/* Single-line compact Header + Document Selector */}
      <div
        className="h-8 px-2 border-b flex items-center justify-between gap-1.5 shrink-0"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            {SECTION_TITLES[section] || 'Program Form'}
          </span>
          {docs.length > 1 && (
            <select
              value={selectedId || ''}
              onChange={(e) => {
                const match = docs.find((d) => d.id === e.target.value);
                if (match) hydrateFromDoc(match);
              }}
              className="h-6 px-1.5 rounded border text-xs max-w-[200px]"
              style={fieldInputStyle}
              aria-label="Select document"
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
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
            onClick={() => void handleNewDoc()}
            className="h-6 px-2 rounded border text-xs flex items-center gap-1 cursor-pointer"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <Plus className="w-3 h-3" />
            <span>New</span>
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

      {/* Dense Form Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2 text-xs">
        {trackForm ? (
          <>
            {/* ETPL Bootcamp Track Form */}
            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Bootcamp Name</span>
              <input
                type="text"
                value={trackForm.name}
                onChange={(e) => updateTrackField('name', e.target.value)}
                className="w-full h-7 px-2 rounded border text-xs font-semibold"
                style={fieldInputStyle}
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Provider of Record</span>
                <input
                  type="text"
                  value={trackForm.provider}
                  onChange={(e) => updateTrackField('provider', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Target Occupation</span>
                <input
                  type="text"
                  value={trackForm.occupation}
                  onChange={(e) => updateTrackField('occupation', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldInputStyle}
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>SOC Code</span>
                <input
                  type="text"
                  value={trackForm.soc}
                  onChange={(e) => updateTrackField('soc', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>CIP Code</span>
                <input
                  type="text"
                  value={trackForm.cip}
                  onChange={(e) => updateTrackField('cip', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>CIP Label</span>
                <input
                  type="text"
                  value={trackForm.cip_label}
                  onChange={(e) => updateTrackField('cip_label', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldInputStyle}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Duration / Clock Hours</span>
                <input
                  type="text"
                  value={trackForm.duration}
                  onChange={(e) => updateTrackField('duration', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Cohort From</span>
                <input
                  type="date"
                  value={trackForm.cohort_start_date || ''}
                  onChange={(e) => updateTrackField('cohort_start_date', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Cohort To</span>
                <input
                  type="date"
                  value={trackForm.cohort_end_date || ''}
                  onChange={(e) => updateTrackField('cohort_end_date', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldInputStyle}
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Schedule</span>
              <input
                type="text"
                value={trackForm.schedule}
                onChange={(e) => updateTrackField('schedule', e.target.value)}
                className="w-full h-7 px-2 rounded border text-xs"
                style={fieldInputStyle}
              />
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="space-y-1 col-span-2 sm:col-span-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>MS Credential</span>
                <input
                  type="text"
                  value={trackForm.microsoft_credential}
                  onChange={(e) => updateTrackField('microsoft_credential', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>MS Voucher ($)</span>
                <input
                  type="number"
                  value={trackForm.microsoft_voucher_cost}
                  onChange={(e) => updateTrackField('microsoft_voucher_cost', Number(e.target.value))}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1 col-span-2 sm:col-span-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>CompTIA</span>
                <input
                  type="text"
                  value={trackForm.comptia_credential}
                  onChange={(e) => updateTrackField('comptia_credential', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>CompTIA ($)</span>
                <input
                  type="number"
                  value={trackForm.comptia_voucher_cost}
                  onChange={(e) => updateTrackField('comptia_voucher_cost', Number(e.target.value))}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldInputStyle}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Tuition ($)</span>
                <input
                  type="number"
                  value={trackForm.tuition}
                  onChange={(e) => updateTrackField('tuition', Number(e.target.value))}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Books ($)</span>
                <input
                  type="number"
                  value={trackForm.books_materials}
                  onChange={(e) => updateTrackField('books_materials', Number(e.target.value))}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Lab Materials ($)</span>
                <input
                  type="number"
                  value={trackForm.lab_materials}
                  onChange={(e) => updateTrackField('lab_materials', Number(e.target.value))}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Total All-In ($)</span>
                <input
                  type="number"
                  value={trackForm.total_all_in}
                  onChange={(e) => updateTrackField('total_all_in', Number(e.target.value))}
                  className="w-full h-7 px-2 rounded border text-xs font-mono font-semibold"
                  style={fieldInputStyle}
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Career Bridge Program Description</span>
              <textarea
                rows={4}
                value={trackForm.career_bridge_description}
                onChange={(e) => updateTrackField('career_bridge_description', e.target.value)}
                className="w-full p-2 rounded border text-xs leading-relaxed"
                style={fieldInputStyle}
              />
            </label>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Core Curriculum Modules (one per line)</span>
              <textarea
                rows={5}
                value={trackForm.modules_text}
                onChange={(e) => updateTrackField('modules_text', e.target.value)}
                className="w-full p-2 rounded border text-xs font-mono leading-relaxed"
                style={fieldInputStyle}
              />
            </label>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Filing Note (Workforce Board / Portal)</span>
              <input
                type="text"
                value={trackForm.portal_note}
                onChange={(e) => updateTrackField('portal_note', e.target.value)}
                className="w-full h-7 px-2 rounded border text-xs"
                style={fieldInputStyle}
              />
            </label>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Google Drive / PDF Link</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  value={pdfUrl}
                  onChange={(e) => {
                    setPdfUrl(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Paste shared Google Drive or PDF URL..."
                  className="flex-1 h-7 px-2 rounded border text-xs"
                  style={fieldInputStyle}
                />
                {pdfUrl && (
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="h-7 px-2 rounded border flex items-center gap-1 shrink-0"
                    style={{ borderColor: 'var(--accent)', color: 'var(--accent)', background: 'var(--accent-soft)' }}
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open</span>
                  </a>
                )}
              </div>
            </label>
          </>
        ) : (
          <>
            {/* Generic Program Pillar / WIOA / Contract Form */}
            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Document Title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setDirty(true);
                }}
                placeholder="Document title..."
                className="w-full h-7 px-2 rounded border text-xs font-semibold"
                style={fieldInputStyle}
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Owner</span>
                <input
                  type="text"
                  value={docOwner}
                  onChange={(e) => {
                    setDocOwner(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldInputStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Target Date</span>
                <input
                  type="date"
                  value={docDueDate}
                  onChange={(e) => {
                    setDocDueDate(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldInputStyle}
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Google Drive / PDF URL</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  value={pdfUrl}
                  onChange={(e) => {
                    setPdfUrl(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Paste shared Google Drive or PDF URL to preview on the right..."
                  className="flex-1 h-7 px-2 rounded border text-xs"
                  style={fieldInputStyle}
                />
                {pdfUrl && (
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="h-7 px-2 rounded border flex items-center gap-1 shrink-0"
                    style={{ borderColor: 'var(--accent)', color: 'var(--accent)', background: 'var(--accent-soft)' }}
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open</span>
                  </a>
                )}
              </div>
            </label>

            <label className="flex flex-col space-y-1 flex-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Document Content (Markdown)</span>
              <textarea
                rows={16}
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  setDirty(true);
                }}
                className="w-full p-2.5 rounded border font-mono text-xs leading-relaxed"
                style={fieldInputStyle}
                placeholder="Write or edit pillar notes, criteria, and action items in Markdown..."
              />
            </label>
          </>
        )}
      </div>
    </div>
  );

  // RIGHT PANE: Printer-Friendly Word / PDF Paper View, Drive Embed, or Markdown Source
  const rightPane = (
    <div className="h-full flex flex-col overflow-hidden" style={{ background: 'var(--bg-secondary)' }}>
      {/* Single-line Compact Right Pane Action Bar */}
      <div
        className="h-8 px-2 border-b flex items-center justify-between gap-1.5 shrink-0 text-xs overflow-x-auto"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center rounded border overflow-hidden shrink-0" style={{ borderColor: 'var(--border)' }}>
          {[
            { id: 'preview', label: 'Word / PDF', icon: Eye },
            { id: 'pdf', label: 'Drive Embed', icon: FileText },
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

      {/* Printer-Friendly Paper Sheet / Drive PDF / Markdown Canvas */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {rightMode === 'preview' && (
          <div className="flex-1 overflow-y-auto p-2" style={{ background: 'var(--bg-secondary)' }}>
            {/* Compact US Letter Printer-Friendly Paper Sheet — maximizes usable reading/editing width */}
            <article
              className="mx-auto w-full max-w-[816px] p-4 sm:p-5 border"
              style={{
                backgroundColor: '#ffffff',
                color: '#111827',
                borderColor: 'var(--border-strong)',
                fontFamily: "'Calibri', 'Segoe UI', system-ui, sans-serif",
                fontSize: '12.5px',
                lineHeight: 1.45,
              }}
            >
              {/* Official Letterhead */}
              <div
                className="flex flex-wrap items-end justify-between gap-2 pb-2 mb-3"
                style={{ borderBottom: '1.5px solid #0f172a' }}
              >
                <div>
                  <div className="text-sm font-bold" style={{ color: '#0f172a' }}>
                    Seattle Central College · Continuing Education
                  </div>
                  <div className="text-xs" style={{ color: '#475569' }}>
                    Contract No. C6951 · Seattle Technical Bootcamp Program
                  </div>
                </div>
                <div className="text-right text-[11px] space-y-0.5" style={{ color: '#475569' }}>
                  <div className="flex items-center justify-end gap-1">
                    <strong>Status:</strong>
                    <select
                      value={docStatus}
                      onChange={(e) => {
                        setDocStatus(e.target.value);
                        if (trackForm) updateTrackField('status', e.target.value);
                        else setDirty(true);
                      }}
                      className="bg-transparent border border-transparent rounded-sm text-right cursor-pointer focus:outline-none"
                      style={{ color: '#0f172a', fontWeight: 600 }}
                      aria-label="Document status"
                    >
                      {DOC_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-end gap-1">
                    <strong>Owner:</strong>
                    <PaperInput
                      value={docOwner}
                      onChange={(v) => {
                        setDocOwner(v);
                        setDirty(true);
                      }}
                      autoSize
                      className="text-right"
                      ariaLabel="Document owner"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-1">
                    <strong>Target Date:</strong>
                    <PaperInput
                      type="date"
                      value={docDueDate}
                      onChange={(v) => {
                        setDocDueDate(v);
                        setDirty(true);
                      }}
                      className="text-right w-32 font-mono"
                      ariaLabel="Target date"
                    />
                  </div>
                </div>
              </div>

              {trackForm ? (
                <div className="space-y-3">
                  <h1 className="text-base font-bold leading-snug" style={{ color: '#0f172a' }}>
                    <span>Seattle Technical Phase 1: ETPL Eligibility Criteria — </span>
                    <PaperInput
                      value={trackForm.name}
                      onChange={(v) => updateTrackField('name', v)}
                      autoSize
                      className="font-bold"
                      ariaLabel="Bootcamp name"
                    />
                  </h1>

                  {/* Structured Print-Ready Spec Table — 2-way editable inline! */}
                  <table className="w-full border-collapse text-xs" style={{ borderColor: '#cbd5e1' }}>
                    <tbody>
                      <tr>
                        <td className="px-2 py-1 font-semibold align-top whitespace-nowrap" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', width: '24%' }}>
                          Provider of Record
                        </td>
                        <td className="px-2 py-1 align-top" style={{ border: '1px solid #cbd5e1', color: '#111827' }}>
                          <div className="leading-normal">
                            <PaperInput value={trackForm.provider} onChange={(v) => updateTrackField('provider', v)} autoSize ariaLabel="Provider of record" />
                            {' '}
                            <a href={REFERENCE_LINKS.sccCe} target="_blank" rel="noreferrer" className="underline text-[11px]" style={{ color: '#0284c7' }}>
                              CE Portal ↗
                            </a>
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 font-semibold align-top whitespace-nowrap" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>
                          Occupation &amp; SOC
                        </td>
                        <td className="px-2 py-1 align-top" style={{ border: '1px solid #cbd5e1', color: '#111827' }}>
                          <div className="leading-normal">
                            <PaperInput value={trackForm.occupation} onChange={(v) => updateTrackField('occupation', v)} autoSize ariaLabel="Target occupation" />
                            <span style={{ color: '#475569' }}> (SOC </span>
                            <PaperInput value={trackForm.soc} onChange={(v) => updateTrackField('soc', v)} autoSize className="font-mono" ariaLabel="SOC code" />
                            <span style={{ color: '#475569' }}>) </span>
                            <a href={resolveSocUrl(trackForm.soc)} target="_blank" rel="noreferrer" className="underline text-[11px]" style={{ color: '#0284c7' }}>
                              O*NET ↗
                            </a>
                            <span style={{ color: '#94a3b8' }}> · </span>
                            <a href={REFERENCE_LINKS.waEsdOid} target="_blank" rel="noreferrer" className="underline text-[11px]" style={{ color: '#0284c7' }}>
                              WA ESD ↗
                            </a>
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 font-semibold align-top whitespace-nowrap" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>
                          CIP Code &amp; Title
                        </td>
                        <td className="px-2 py-1 align-top" style={{ border: '1px solid #cbd5e1', color: '#111827' }}>
                          <div className="leading-normal">
                            <PaperInput value={trackForm.cip} onChange={(v) => updateTrackField('cip', v)} autoSize className="font-mono" ariaLabel="CIP code" />
                            <span> — </span>
                            <PaperInput value={trackForm.cip_label} onChange={(v) => updateTrackField('cip_label', v)} autoSize ariaLabel="CIP label" />
                            {' '}
                            <a href={resolveCipUrl(trackForm.cip)} target="_blank" rel="noreferrer" className="underline text-[11px]" style={{ color: '#0284c7' }}>
                              NCES CIP ↗
                            </a>
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 font-semibold align-top whitespace-nowrap" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>
                          Duration &amp; Dates
                        </td>
                        <td className="px-2 py-1 align-top" style={{ border: '1px solid #cbd5e1', color: '#111827' }}>
                          <div className="leading-normal space-y-0.5">
                            <div>
                              <PaperInput value={trackForm.duration} onChange={(v) => updateTrackField('duration', v)} autoSize ariaLabel="Duration" />
                            </div>
                            <div className="flex flex-wrap items-center gap-1 text-[11px]" style={{ color: '#334155' }}>
                              <span>From</span>
                              <input
                                type="date"
                                value={trackForm.cohort_start_date || ''}
                                onChange={(e) => updateTrackField('cohort_start_date', e.target.value)}
                                aria-label="Cohort start date"
                                className="bg-transparent border border-transparent rounded-sm px-0.5 font-mono focus:outline-none"
                                style={{ color: '#0f172a' }}
                              />
                              <span>to</span>
                              <input
                                type="date"
                                value={trackForm.cohort_end_date || ''}
                                onChange={(e) => updateTrackField('cohort_end_date', e.target.value)}
                                aria-label="Cohort end date"
                                className="bg-transparent border border-transparent rounded-sm px-0.5 font-mono focus:outline-none"
                                style={{ color: '#0f172a' }}
                              />
                              <span style={{ color: '#64748b' }}>({trackForm.cohort_dates})</span>
                            </div>
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 font-semibold align-top whitespace-nowrap" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>
                          Class Schedule
                        </td>
                        <td className="px-2 py-1 align-top" style={{ border: '1px solid #cbd5e1', color: '#111827' }}>
                          <PaperTextarea rows={1} value={trackForm.schedule} onChange={(v) => updateTrackField('schedule', v)} ariaLabel="Class schedule" />
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 font-semibold align-top whitespace-nowrap" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>
                          Credentials
                        </td>
                        <td className="px-2 py-1 align-top" style={{ border: '1px solid #cbd5e1', color: '#111827' }}>
                          <div className="space-y-0.5 leading-normal">
                            <div>
                              <PaperInput value={trackForm.microsoft_credential} onChange={(v) => updateTrackField('microsoft_credential', v)} autoSize className="max-w-full" ariaLabel="Microsoft credential" />
                              <span> ($</span>
                              <PaperInput type="number" value={trackForm.microsoft_voucher_cost} onChange={(v) => updateTrackField('microsoft_voucher_cost', v)} autoSize className="font-mono" ariaLabel="Microsoft voucher cost" />
                              <span>) </span>
                              {resolveCertUrl(trackForm.microsoft_credential) && (
                                <a href={resolveCertUrl(trackForm.microsoft_credential)} target="_blank" rel="noreferrer" className="underline text-[11px]" style={{ color: '#0284c7' }}>
                                  Exam Page ↗
                                </a>
                              )}
                            </div>
                            {(trackForm.comptia_credential || Number(trackForm.comptia_voucher_cost || 0) > 0) && (
                              <div>
                                <PaperInput value={trackForm.comptia_credential} onChange={(v) => updateTrackField('comptia_credential', v)} autoSize className="max-w-full" ariaLabel="CompTIA credential" />
                                <span> ($</span>
                                <PaperInput type="number" value={trackForm.comptia_voucher_cost} onChange={(v) => updateTrackField('comptia_voucher_cost', v)} autoSize className="font-mono" ariaLabel="CompTIA voucher cost" />
                                <span>) </span>
                                {resolveCertUrl(trackForm.comptia_credential) && (
                                  <a href={resolveCertUrl(trackForm.comptia_credential)} target="_blank" rel="noreferrer" className="underline text-[11px]" style={{ color: '#0284c7' }}>
                                    Exam Page ↗
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 font-semibold align-top whitespace-nowrap" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>
                          All-In Cost
                        </td>
                        <td className="px-2 py-1 align-top" style={{ border: '1px solid #cbd5e1', color: '#111827' }}>
                          <div className="leading-normal">
                            <strong>$</strong>
                            <PaperInput type="number" value={trackForm.total_all_in} onChange={(v) => updateTrackField('total_all_in', v)} autoSize className="font-mono font-bold" ariaLabel="Total all-in cost" />
                            <span> (Tuition $</span>
                            <PaperInput type="number" value={trackForm.tuition} onChange={(v) => updateTrackField('tuition', v)} autoSize className="font-mono" ariaLabel="Tuition" />
                            <span> + Books $</span>
                            <PaperInput type="number" value={trackForm.books_materials} onChange={(v) => updateTrackField('books_materials', v)} autoSize className="font-mono" ariaLabel="Books and study materials" />
                            <span> + Labs $</span>
                            <PaperInput type="number" value={trackForm.lab_materials} onChange={(v) => updateTrackField('lab_materials', v)} autoSize className="font-mono" ariaLabel="Lab materials" />
                            <span> + Vouchers)</span>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  {trackForm.comptia_credential && (
                    <div
                      className="px-3 py-1.5 text-xs"
                      style={{ borderLeft: '3px solid #0284c7', backgroundColor: '#f8fafc', color: '#334155' }}
                    >
                      <strong>
                        <a href={REFERENCE_LINKS.comptiaCapp} target="_blank" rel="noreferrer" className="underline" style={{ color: '#0284c7' }}>
                          CompTIA Academic Partner (CAPP) ↗
                        </a>{' '}
                        Note:
                      </strong>{' '}
                      As a public college, Seattle Central College Continuing Education can apply CompTIA Academic Partner pricing (~40–50% voucher discount) to cover official CompTIA eBooks/study materials inside the published ${Number(trackForm.total_all_in || 8995).toLocaleString()} all-in cost with zero out-of-pocket fees for WIOA students.
                    </div>
                  )}

                  <div>
                    <h2 className="text-sm font-bold pb-1 mb-1.5" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                      Career Bridge Program Description
                    </h2>
                    <PaperTextarea
                      rows={4}
                      linkify
                      value={trackForm.career_bridge_description}
                      onChange={(v) => updateTrackField('career_bridge_description', v)}
                      style={{ color: '#1f2937' }}
                      ariaLabel="Career Bridge program description"
                    />
                  </div>

                  <div
                    className="px-3 py-1.5 text-xs flex items-center gap-1.5"
                    style={{ borderLeft: '3px solid #0284c7', backgroundColor: '#f8fafc', color: '#334155' }}
                  >
                    <strong className="shrink-0">Filing Note:</strong>
                    <PaperInput
                      value={trackForm.portal_note}
                      onChange={(v) => updateTrackField('portal_note', v)}
                      className="flex-1"
                      ariaLabel="Filing note"
                    />
                  </div>

                  <div>
                    <h2 className="text-sm font-bold pb-1 mb-1.5" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                      Core Curriculum Modules
                    </h2>
                    <PaperTextarea
                      rows={6}
                      linkify
                      value={trackForm.modules_text}
                      onChange={(v) => updateTrackField('modules_text', v)}
                      style={{ color: '#1f2937' }}
                      ariaLabel="Core curriculum modules"
                    />
                  </div>

                  <div>
                    <h2 className="text-sm font-bold pb-1 mb-1.5" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                      Purpose
                    </h2>
                    <p className="text-xs mb-1.5" style={{ color: '#1f2937' }}>
                      Each Phase 1 boot camp (Full-Stack, AI + Data, Platforms Engineering / Infrastructure, Cybersecurity) should be built to qualify for Washington&apos;s Eligible Training Provider List (ETPL) before the April 2027 launch. Only ETPL programs can enroll students paid for by WIOA Individual Training Accounts or the state Training Benefits Program.
                    </p>
                    <p className="text-xs" style={{ color: '#1f2937' }}>
                      Seattle Central is a public college, so its programs can be considered for the list right away, without a local Workforce Development Council review. The program design, student data and performance rules below still apply to every boot camp.
                    </p>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold pb-1 mb-1.5" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                      Program Design Criteria
                    </h2>
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr>
                          <th className="px-2.5 py-1.5 text-left font-semibold" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', width: '30%' }}>Criterion</th>
                          <th className="px-2.5 py-1.5 text-left font-semibold" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>What it means for Phase 1</th>
                        </tr>
                      </thead>
                      <tbody>
                        {buildDesignCriteriaRows(trackForm).map(([criterion, meaning]) => (
                          <tr key={criterion}>
                            <td className="px-2.5 py-1.5 font-semibold align-top" style={{ border: '1px solid #cbd5e1', color: '#0f172a' }}>{criterion}</td>
                            <td className="px-2.5 py-1.5 align-top" style={{ border: '1px solid #cbd5e1', color: '#1f2937' }}>{meaning}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold pb-1 mb-1.5" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                      Training Types the State Excludes
                    </h2>
                    <ul className="list-disc pl-5 space-y-0.5 text-xs mb-2" style={{ color: '#1f2937' }}>
                      {RACHAEL_EXCLUDED_TYPES.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                    <div
                      className="px-3 py-1.5 text-xs"
                      style={{ borderLeft: '3px solid #0284c7', backgroundColor: '#f8fafc', color: '#334155' }}
                    >
                      The two that most affect our design: students need to see these as job training with a credential at the end, not exam prep; and the Microsoft Learn and lab platform content can&apos;t be the whole program.
                    </div>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold pb-1 mb-1.5" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                      Student Data to Collect from Day One
                    </h2>
                    <p className="text-xs mb-1.5" style={{ color: '#1f2937' }}>
                      We have to report records for every student, not just WIOA students, each year. Noncredit programs aren&apos;t covered by the state&apos;s automatic college data feed, so CE uploads the records itself through the Workforce Board&apos;s Student Data Portal. Programs that submit too few Social Security numbers are removed from the list.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs mb-1.5" style={{ color: '#1f2937' }}>
                      <div>
                        <div className="font-semibold mb-1" style={{ color: '#0f172a' }}>Collect at registration:</div>
                        <ul className="list-disc pl-4 space-y-0.5">
                          <li>Name, address, Social Security number and birthdate</li>
                          <li>Gender, race, prior education level, disability status and veteran status</li>
                        </ul>
                      </div>
                      <div>
                        <div className="font-semibold mb-1" style={{ color: '#0f172a' }}>Track during the program:</div>
                        <ul className="list-disc pl-4 space-y-0.5">
                          <li>Start date, exit date and enrollment status</li>
                          <li>Outcome: completed, dropped or withdrew, or still enrolled</li>
                        </ul>
                      </div>
                    </div>
                    <p className="text-xs" style={{ color: '#475569' }}>
                      Students whose employer pays their full tuition don&apos;t have to be reported. The registration process and the data integration role should be set up to capture all of this before the April cohort starts.
                    </p>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold pb-1 mb-1.5" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                      Performance Standards
                    </h2>
                    <p className="text-xs mb-1.5" style={{ color: '#1f2937' }}>
                      To stay on the list, each program has to meet all three minimums every year. In the first year, only the completion rate is checked.
                    </p>
                    <table className="w-full border-collapse text-xs mb-1.5">
                      <thead>
                        <tr>
                          <th className="px-2.5 py-1.5 text-left font-semibold" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>Measure</th>
                          <th className="px-2.5 py-1.5 text-left font-semibold" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>Minimum</th>
                          <th className="px-2.5 py-1.5 text-left font-semibold" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>How it&apos;s measured</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="px-2.5 py-1.5 font-semibold" style={{ border: '1px solid #cbd5e1' }}>Completion rate</td>
                          <td className="px-2.5 py-1.5" style={{ border: '1px solid #cbd5e1' }}>30%</td>
                          <td className="px-2.5 py-1.5" style={{ border: '1px solid #cbd5e1' }}>Students who completed, divided by all students who left the program</td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-semibold" style={{ border: '1px solid #cbd5e1' }}>Employment rate</td>
                          <td className="px-2.5 py-1.5" style={{ border: '1px solid #cbd5e1' }}>50%</td>
                          <td className="px-2.5 py-1.5" style={{ border: '1px solid #cbd5e1' }}>Students who left and were employed in the 4th quarter after leaving</td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-semibold" style={{ border: '1px solid #cbd5e1' }}>Earnings</td>
                          <td className="px-2.5 py-1.5" style={{ border: '1px solid #cbd5e1' }}>Local min wage × 365 hrs/qtr ($6,081/qtr or $16.66/hr state floor)</td>
                          <td className="px-2.5 py-1.5" style={{ border: '1px solid #cbd5e1' }}>Median earnings in the 4th quarter after leaving; a higher local minimum wage, such as Seattle&apos;s, can raise the bar</td>
                        </tr>
                      </tbody>
                    </table>
                    <p className="text-xs" style={{ color: '#475569' }}>
                      The state uses 3 years of data and needs at least 15 students who have left the program. Smaller programs are grouped with similar programs at the college. A program that falls short gets adjusted for student demographics and local economic conditions; supplemental data (pay stubs, W-2s, 1099s, self-employment surveys) may be submitted. The local WDC can set higher standards.
                    </p>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold pb-1 mb-1.5" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                      Application Steps and Timeline
                    </h2>
                    <ol className="list-decimal pl-5 space-y-1 text-xs mb-2" style={{ color: '#1f2937' }}>
                      {RACHAEL_APPLICATION_STEPS.map(([step, desc]) => (
                        <li key={step}>
                          <strong>{step}.</strong> {desc}
                        </li>
                      ))}
                    </ol>
                    <div
                      className="px-3 py-1.5 text-xs"
                      style={{ borderLeft: '3px solid #0284c7', backgroundColor: '#f8fafc', color: '#334155' }}
                    >
                      WIOA money doesn&apos;t come as a grant to the program. It comes one student at a time, when a WorkSource case manager approves a training account for an eligible student who chooses one of our boot camps, and CE then bills for that student&apos;s tuition.
                    </div>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold pb-1 mb-1.5" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                      Sources
                    </h2>
                    <ul className="list-disc pl-5 space-y-0.5 text-xs">
                      {RACHAEL_SOURCES.map((s) => (
                        <li key={s.url}>
                          <a href={s.url} target="_blank" rel="noreferrer" className="underline" style={{ color: '#0284c7' }}>
                            {s.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <PaperInput
                    value={title}
                    onChange={(v) => {
                      setTitle(v);
                      setDirty(true);
                    }}
                    className="w-full text-lg font-bold pb-1 mb-2"
                    style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}
                    ariaLabel="Document title"
                  />
                  <PaperTextarea
                    rows={22}
                    value={content}
                    onChange={(v) => {
                      setContent(v);
                      setDirty(true);
                    }}
                    style={{ color: '#1f2937', fontFamily: "'Calibri', 'Segoe UI', system-ui, sans-serif", fontSize: '13px', lineHeight: 1.55 }}
                    ariaLabel="Document body"
                  />
                </div>
              )}

              {/* Print Sheet Footer */}
              <div
                className="mt-8 pt-2 flex items-center justify-between text-[11px]"
                style={{ borderTop: '1px solid #cbd5e1', color: '#64748b' }}
              >
                <span>Seattle Central College Continuing Education · Confidential Working Document</span>
                <span>Page 1 · US Letter (8.5 × 11 in)</span>
              </div>
            </article>
          </div>
        )}

        {rightMode === 'pdf' && (
          embedPdfUrl ? (
            <iframe
              title={title || 'Document PDF Preview'}
              src={embedPdfUrl}
              className="flex-1 w-full h-full border-0"
              style={{ background: 'var(--bg-surface)' }}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center p-6 text-xs text-center" style={{ color: 'var(--text-muted)' }}>
              Paste a PDF or Google Drive link in the form on the left to embed it live here, or switch to Document Preview.
            </div>
          )
        )}

        {rightMode === 'markdown' && (
          <textarea
            value={content}
            onChange={(e) => {
              const nextMd = e.target.value;
              setContent(nextMd);
              if (trackForm) {
                setTrackForm((prev) => {
                  if (!prev) return prev;
                  const next = { ...prev };
                  const provMatch = nextMd.match(/^- \*\*Provider:\*\*\s*(.+)$/m);
                  if (provMatch?.[1]) next.provider = provMatch[1].trim();
                  const durMatch = nextMd.match(/^- \*\*Duration:\*\*\s*(.+)$/m);
                  if (durMatch?.[1]) next.duration = durMatch[1].trim();
                  const datesMatch = nextMd.match(/^- \*\*Cohort Dates:\*\*\s*(.+)$/m);
                  if (datesMatch?.[1]) next.cohort_dates = datesMatch[1].trim();
                  const schedMatch = nextMd.match(/^- \*\*Schedule:\*\*\s*(.+)$/m);
                  if (schedMatch?.[1]) next.schedule = schedMatch[1].trim();
                  const noteMatch = nextMd.match(/^> \*\*Filing Note:\*\*\s*(.+)$/m);
                  if (noteMatch?.[1]) next.portal_note = noteMatch[1].trim();
                  const modsMatch = nextMd.match(/### Core Curriculum Modules\r?\n([\s\S]*?)(?:\r?\n## |\s*$)/);
                  if (modsMatch?.[1]) {
                    const lines = modsMatch[1]
                      .split(/\r?\n/)
                      .map((l) => l.replace(/^- /, '').trim())
                      .filter(Boolean);
                    if (lines.length > 0) {
                      next.modules_text = lines.join('\n');
                      next.modules = lines;
                    }
                  }
                  return next;
                });
              }
              setDirty(true);
            }}
            aria-label="Program document Markdown editor"
            className="flex-1 w-full h-full p-4 resize-none border-0 outline-none font-mono text-xs leading-relaxed"
            style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
          />
        )}
      </div>
    </div>
  );

  const fileGroups = useMemo(() => {
    const entityKind = trackForm
      ? 'saas.entities (bootcamp_track + workspace_document)'
      : 'saas.entities (workspace_document)';
    const recordSlug = selectedDoc?.slug || 'unsaved-draft';
    const persisted = Boolean(selectedDoc && !selectedDoc.virtual);
    return [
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
                  <span>{persisted ? 'Saved in CloudBaud Spoke' : 'Seeded Draft (auto-saves on edit)'}</span>
                  <span className="font-mono text-[10px]" style={{ color: 'var(--accent)' }}>
                    {workspaceSlug}
                  </span>
                </div>
                <div className="font-mono text-[10px] break-all" style={{ color: 'var(--text-muted)' }}>
                  {entityKind}
                </div>
                <div className="font-mono text-[10px] break-all" style={{ color: 'var(--text-muted)' }}>
                  slug: {recordSlug}
                </div>
                {pdfUrl ? (
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline text-[11px]"
                    style={{ color: 'var(--accent)' }}
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Google Drive / PDF Source</span>
                  </a>
                ) : (
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Drive / PDF: Not linked (paste URL in left form)
                  </div>
                )}
              </div>
            ),
          },
        ],
      },
      {
        id: 'file-actions',
        label: 'Document',
        commands: ribbon.fileMenu,
      },
    ];
  }, [trackForm, selectedDoc, workspaceSlug, pdfUrl, ribbon.fileMenu]);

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
            title="Click to advance Workflow stage (or use Workflow menu)"
            className="h-6 px-2 rounded border text-xs font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            <GitBranch className="w-3 h-3" />
            <span>{docStatus}</span>
          </button>
        }
      />
      <SplitPane
        orientation={splitOrientation}
        swapped={swapped}
        first={leftPane}
        second={rightPane}
        storageKey={`cbdc-sc-docs-${section}`}
        minPanePx={240}
        className="flex-1 min-h-0"
      />
    </div>
  );
}
