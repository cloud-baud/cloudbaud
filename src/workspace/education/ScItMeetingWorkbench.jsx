import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  GripVertical,
  KeyRound,
  ListChecks,
  Maximize2,
  Minimize2,
  Network,
  Play,
  Presentation,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import {
  EditorRibbon,
  SplitPane,
  buildStandardRibbon,
  useReorderableTabs,
} from 'synolic.core/blueprints';
import { formatTimeWithZone } from 'synolic.core/footer';
import {
  PaperInput,
  PaperSelect,
  PaperTextarea,
} from '@/shared/components/PaperInlineControls';
import { useAuth } from '@/shared/contexts/AuthContext';
import { detectWorkspaceFromPath } from '@/shared/lib/synolicPrimitives';
import {
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

const DOC_SLUG = 'sc-it-meeting-2026-12-15';
const DECK_MANIFEST_URL = '/decks/sc-it-alignment-briefing/manifest.json';
const SPLIT_STORAGE_KEY = 'cbdc_sc_it_meeting_split';
const TABS_STORAGE_KEY = 'cbdc_sc_it_meeting_tabs';

const REQUEST_STATUS_OPTIONS = [
  'Proposed',
  'In Discussion',
  'Approved',
  'Needs Follow-up',
  'Blocked',
];

const DOC_STATUS_OPTIONS = ['Draft', 'In Review', 'Ready for IT Meeting', 'Aligned', 'Approved'];

const SCOPE_STATUS_OPTIONS = ['Requested', 'Approved', 'Deferred', 'Declined'];

const FEDERATION_OPTIONS = [
  'Option A: Entra ID OIDC / OAuth 2.0 + PKCE (Recommended)',
  'Option B: Entra B2B Guest Collaboration',
  'Option C: SAML 2.0 Enterprise Application',
];

const AZURE_OPTIONS = [
  'Option A: Hybrid — Azure for Students + Managed Cohort Lab Sub (Recommended)',
  'Option B: Dedicated SC EES Cohort Subscriptions Only',
  'Option C: Interim CloudBaud Sandbox Fallback (Phase A Dev Only)',
];

const SECTION_TABS = [
  { id: 'overview', label: 'Agenda & Brief', slug: 'overview', icon: FileText },
  { id: 'federation', label: '1. Entra ID Federation', slug: 'federation', icon: KeyRound },
  { id: 'graph-api', label: '2. Graph API', slug: 'graph-api', icon: Network },
  { id: 'azure-devtest', label: '3. Azure Dev/Test', slug: 'azure-devtest', icon: Cloud },
  { id: 'deck', label: 'Presentation Deck (.pptx)', slug: 'deck', icon: Presentation },
];

function createDefaultMeetingData() {
  return {
    kind: 'workspace_document',
    workspace_slug: 'sc-cont-education',
    section: 'it-alignment',
    header_org: 'Seattle Central College · Continuing Education × CloudBaud, LLC',
    header_subtitle: 'Contract No. C6951 · IT Architecture & Security Alignment Meeting',
    target_launch: 'April 5, 2027 (4 Tracks · 480 hrs)',
    meeting_date: '2026-12-15',
    status: 'In Review',
    owner: 'Jishnu Nath & Rachael St. Clair',
    slides_url:
      'https://scedu-my.sharepoint.com/:p:/g/personal/jishnu_nath_seattlecolleges_edu/cQrryiE7SNX6Q4MsDft-FoClEgUDn_tx8BT6FFJgj0BcLEqPtg',
    attendees:
      'Jishnu Nath (CloudBaud CTO), Rachael St. Clair (Director, Continuing Education), Seattle Colleges IT Architecture & Security',
    executive_notes:
      'Zero-Custody Curriculum · 100% Seattle Colleges Data Sovereignty (Contract C6951). Delivering equity-based personalized curriculum and employment-based outcomes requires deeply customized instruction that speaks to each student\'s context and enables employer collaboration for internships and hiring. While the curriculum engine is hosted on seattle-technical.com, STC refuses to host student data: Entra ID identities, all M365 assets (SharePoint, Teams, OneDrive, Outlook), and Azure Labs remain housed inside Seattle Colleges\' domain and are consumed securely on-the-fly.',
    milestones: [
      {
        date: 'Dec 15, 2026 (Sprint 0)',
        detail: 'IT alignment meeting: confirm OIDC pattern, Graph Tier 0/1 review path, & Dev/Test build subscription approach.',
      },
      {
        date: 'Dec 22, 2026 (M1 Demo)',
        detail: 'Dev Entra App Registration + Dev/Test Azure sub provisioned (or CloudBaud interim sandbox greenlit).',
      },
      {
        date: 'Jan–Feb 2027 (M2–M3)',
        detail: 'Author Bicep/Terraform labs across 4 tracks × 5 industry contexts; integrate Graph Calendar/Teams in staging.',
      },
      {
        date: 'Mar 2027 (Pre-Launch)',
        detail: 'Prod Entra cutover, Cohort 1 student RG templates & budget alerts validated ahead of Apr 5 launch.',
      },
    ],
    next_steps:
      '1. Confirm SC IT owner for Entra ID App Registration (Dev/Test first, Prod before Mar 2027).\n2. Confirm noncredit Continuing Education student @seattlecolleges.edu / Entra provisioning eligibility and lifecycle policy.\n3. Grant Tier 0 (User.Read) immediately and review Tier 1 (Calendars.ReadWrite, OnlineMeetings.ReadWrite) delegated Graph scopes.\n4. Provision SUB-CE-SeaTec-DevTest-Build under isolated MG-SeattleColleges-CE-Bootcamps (or confirm interim CloudBaud sandbox during EES setup).',
    markdown_override: '',
    requests: {
      federation: {
        title: '1. Entra ID Identity Federation (SeaTec & USJobs)',
        subtitle: 'One-Slide Architecture, Protocol Comparison, Pros/Cons & FERPA Risk Matrix',
        status: 'Proposed',
        it_owner: 'SC Identity & Access Team',
        target_date: '2026-12-22',
        ask_summary:
          'Approve OIDC/PKCE App Registration for seattle-technical.com & usjobs.site; confirm noncredit CE student .edu eligibility.',
        recommended_option: FEDERATION_OPTIONS[0],
        tenant_domain: 'seattlecolleges.edu',
        seatec_redirect_uri: 'https://seattle-technical.com/auth/callback',
        usjobs_redirect_uri: 'https://usjobs.site/auth/callback',
        noncredit_student_policy:
          'Confirm whether Continuing Education noncredit bootcamp students receive @seattlecolleges.edu Entra accounts at enrollment; support Entra External ID / verified invite fallback for non-.edu enrollees and personal email linking before alumni offboarding on usjobs.site.',
        pattern_rows: [
          {
            pattern: 'Option A: Dedicated OIDC / PKCE App (Recommended)',
            effort: 'Low (1–2 hrs IT)',
            mfa: 'Full SC Entra MFA/CA',
            fit: 'Native PKCE + seamless Graph delegated tokens',
          },
          {
            pattern: 'Option B: Entra B2B Guest',
            effort: 'Medium (Invites)',
            mfa: 'Guest CA policies',
            fit: 'Good fallback for external noncredit students or CloudBaud instructors',
          },
          {
            pattern: 'Option C: SAML 2.0 Enterprise App',
            effort: 'Medium (XML certs)',
            mfa: 'Full SC Entra MFA/CA',
            fit: 'No Graph API tokens (requires separate OIDC app anyway)',
          },
        ],
        pros_text:
          '• Zero Password Storage: SeaTec, USJobs & Supabase never see or store SC passwords.\n• Instant Offboarding: Disabling an Entra account immediately blocks new sessions.\n• Unified UX: One Seattle Colleges sign-in across CE Portal, SeaTec LMS, and USJobs.\n• IT Auditability: Every login appears in Seattle Colleges Entra Sign-In Logs.',
        cons_text:
          '• Noncredit Lifecycle Gap: Noncredit CE students may not receive .edu accounts automatically.\n• Alumni Expiry: Post-cohort .edu deprovisioning could lock graduates out of usjobs.site.\n• IT App Governance: Requires SC IT review of redirect URIs & secret rotation (12–24 mo).',
        risk_rows: [
          {
            risk: 'Noncredit CE .edu delay',
            impact: 'High',
            mitigation:
              'Confirm whether Continuing Education noncredit bootcamp students receive @seattlecolleges.edu Entra accounts at enrollment; support Entra External ID / verified invite fallback for non-.edu enrollees and personal email linking before alumni offboarding on usjobs.site.',
          },
          {
            risk: 'Post-cohort .edu expiry',
            impact: 'Medium',
            mitigation:
              'usjobs.site supports personal-email account linking prior to graduation so career search & WIOA Q2/Q4 tracking remain uninterrupted.',
          },
          {
            risk: 'FERPA / PII scope creep',
            impact: 'High',
            mitigation:
              'Minimal claims only (sub, oid, email, name, role); zero SSN/DOB/transcripts requested from Entra; SC owns 100% student data per C6951.',
          },
          {
            risk: 'Token replay / secret expiry',
            impact: 'Low',
            mitigation:
              'Strict tid tenant check, PKCE, short-lived JWTs, and Federated Identity Credentials or documented annual rotation.',
          },
        ],
        asks_tomorrow:
          '(1) Confirm noncredit CE student Entra eligibility, (2) Assign SC IT owner to register Dev OIDC app with callbacks above, (3) Confirm role claim mapping (student, instructor, conted-staff).',
        notes:
          'Single sign-on via Microsoft Entra ID OIDC + PKCE into Supabase Auth / Synolic Identity Hub. Zero SC passwords stored; Conditional Access & MFA enforced by Seattle Colleges IT; instant access revocation when disabled in Entra.',
        key_questions: [
          'Do noncredit CE bootcamp enrollees receive @seattlecolleges.edu / @seattlecentral.edu Entra IDs before Day 1?',
          'Preferred protocol: OIDC/OAuth 2.0 App Registration (PKCE) vs SAML 2.0 Enterprise App?',
          'Can we receive a non-sensitive group/role claim or appRole for student, instructor, and conted-staff?',
        ],
      },
      graph: {
        title: '2. Microsoft Graph API Consumption',
        subtitle: 'Meaningful LMS & Career Workflows · Phased Least-Privilege Delegated Scopes',
        status: 'Proposed',
        it_owner: 'SC M365 & Security Admin',
        target_date: '2027-01-15',
        ask_summary:
          'Approve Tier 0 (User.Read) + review Tier 1 delegated scopes (Calendars.ReadWrite, OnlineMeetings.ReadWrite) via server proxy.',
        proxy_architecture:
          'Server-side Netlify Functions Graph Proxy (delegated OBO / encrypted session; zero raw Graph tokens in browser localStorage)',
        seatec_workflows:
          '• Verified Identity Hydration: Auto-populate enrolled student & instructor profiles via User.Read.\n• Cohort 1 Schedule Sync: Push Mon/Fri 6–7 PM Online, Wed 6–7 PM 1716 Harvard Ave & Tue/Thu/Sat/Sun 75-min labs to Outlook Calendar.\n• Auto Teams Links: Generate live lecture & instructor office-hour Teams URLs via OnlineMeetings.ReadWrite.\n• Capstone & Asset Picker (Optional): Student-selected SharePoint & OneDrive file picker (Files.Read.Selected) — files stay inside SC M365.',
        usjobs_workflows:
          '• Verified Cohort Badge: Confirm Seattle Central CE enrollment/completion for employer visibility (User.Read).\n• Interview Scheduling: Schedule mock technical interviews & employer capstone reviews directly onto student Outlook + Teams.\n• User-Initiated Outreach (Optional): Send recruiter follow-ups via Mail.Send (gracefully falls back to platform email if deferred).\n• WIOA Outcomes Alignment: Links verified cohort graduates to employer interviews for Q2/Q4 placement tracking.',
        out_of_scope_text:
          'Directory.ReadWrite.All, Mail.Read, Files.ReadWrite.All, and any tenant-wide Application read/write permissions. All Graph calls are strictly delegated, user-initiated, and proxied server-side.',
        scopes: [
          {
            scope: 'openid profile email offline_access User.Read',
            tier: 'Tier 0 · Day-1',
            apps: 'SeaTec + USJobs',
            consent: 'User / Standard OIDC',
            purpose: 'Verify Seattle Colleges identity, display name, email, and active tenant membership.',
            status: 'Requested',
          },
          {
            scope: 'Calendars.ReadWrite',
            tier: 'Tier 1 · High Value',
            apps: 'SeaTec + USJobs',
            consent: 'Delegated (Admin Consent recommended)',
            purpose:
              'Sync Cohort 1 live class schedule (Mon/Fri online, Wed in-person 1716 Harvard Ave, 4×75m labs) and usjobs.site mock/employer interviews.',
            status: 'Requested',
          },
          {
            scope: 'OnlineMeetings.ReadWrite',
            tier: 'Tier 1 · High Value',
            apps: 'SeaTec + USJobs',
            consent: 'Delegated (Admin Consent)',
            purpose: 'Auto-generate Microsoft Teams links for Mon/Fri live instruction, office hours, and employer interviews.',
            status: 'Requested',
          },
          {
            scope: 'Files.Read.Selected',
            tier: 'Tier 2 · Optional',
            apps: 'SeaTec',
            consent: 'Delegated (Picker-scoped)',
            purpose: 'Allow students to attach capstone deliverables directly from their OneDrive without broad Drive read access.',
            status: 'Requested',
          },
          {
            scope: 'Mail.Send',
            tier: 'Tier 2 · Optional',
            apps: 'USJobs',
            consent: 'Delegated (User-initiated)',
            purpose: 'Optional student-triggered employer follow-ups; falls back cleanly to platform email if deferred by IT.',
            status: 'Requested',
          },
          {
            scope: 'Team.ReadBasic.All',
            tier: 'Tier 2 · Optional',
            apps: 'SeaTec',
            consent: 'Delegated (Admin Consent)',
            purpose: 'Surface cohort Microsoft Teams channel deep-links inside SeaTec course navigation.',
            status: 'Requested',
          },
        ],
        notes:
          'Strict least-privilege delegated scopes only. Zero Mail.Read, zero Directory.ReadWrite.All, zero Files.ReadWrite.All, zero tenant-wide Application read permissions.',
        key_questions: [
          'Does SC IT require formal Enterprise App Admin Consent workflow for Tier 1 delegated scopes (Calendars.ReadWrite, OnlineMeetings.ReadWrite)?',
          'Are there Conditional Access / token lifetime policies we should match for delegated refresh tokens?',
        ],
      },
      azure: {
        title: '3. Azure Dev/Test & Student Bootcamp Subscriptions',
        subtitle: 'Air-Gapped Management Group · Phase A Build Sub + Phase B Per-Student RBAC & Budget Guardrails',
        status: 'Proposed',
        it_owner: 'SC Cloud Infra & Procurement',
        target_date: '2026-12-22',
        ask_summary:
          'Provision isolated SUB-CE-SeaTec-DevTest-Build for curriculum build by Dec 22 & align on Phase B student lab governance ($250/student cap).',
        governance_option: AZURE_OPTIONS[0],
        dev_sub_name: 'SUB-CE-SeaTec-DevTest-Build',
        cohort_sub_pattern: 'SUB-CE-Cohort-2027Q2-<Track>',
        management_group: 'MG-SeattleColleges-CE-Bootcamps',
        allowed_regions: 'westus2, westus3',
        auto_shutdown_time: '23:00 PT',
        per_student_budget_usd: 250,
        curriculum_build_budget_usd: 1500,
        phase_rows: [
          {
            dimension: 'Users & RBAC',
            phase_a: 'CloudBaud curriculum engineers + SC faculty reviewers',
            phase_b: 'Students get Contributor scoped ONLY to own Resource Group',
          },
          {
            dimension: 'Cost Controls',
            phase_a: '$1,500 build cap · 23:00 PT nightly shutdown',
            phase_b: '$250/student C6951 lab cap · Auto-stop + 14-day post-cohort wipe',
          },
        ],
        track_rows: [
          {
            track: 'Platforms Engineering',
            certs: 'AZ-104 · N10-009',
            services: 'VNets, B2s VMs, Storage, AKS/App Service, Monitor',
            strategy: 'Ephemeral Bicep labs + 11 PM auto-shutdown (<$120/student)',
          },
          {
            track: 'AI + Data',
            certs: 'AI-300 · DP-600',
            services: 'Azure AI Foundry, Fabric Trial / F2 pauseable, Blob',
            strategy: 'Shared Fabric capacity + pay-per-token AI caps (<$180/student)',
          },
          {
            track: 'Full-Stack Development',
            certs: 'AZ-204 aligned',
            services: 'App Service B1, Static Web Apps, Postgres Flexible',
            strategy: 'Azure for Students $100 credit covers most labs (<$90/student)',
          },
          {
            track: 'Cybersecurity',
            certs: 'SC-500 · SY0-801',
            services: 'Sentinel Log Analytics, Defender for Cloud, Key Vault',
            strategy: 'Daily ingestion caps + 30-day log retention (<$160/student)',
          },
        ],
        guardrails_text:
          '• Zero VNet peering, ExpressRoute, or private endpoints to campus prod / ctcLink.\n• Azure Policy: Region allowlist (westus2, westus3) & SKU denylist (no GPU/M-series/ExpressRoute).\n• Mandatory tags (program=C6951, cohort, student_id) enforced at RG creation.',
        contingency_text:
          'If Seattle Colleges EES Dev/Test provisioning takes 2–3 weeks, CloudBaud can author initial Bicep/Terraform labs in an isolated CloudBaud Dev/Test sandbox during Sprint 0–1 and deploy cleanly into SUB-CE-SeaTec-DevTest-Build once provisioned.',
        notes:
          'Air-gapped Management Group with zero VNet peering to campus production or ctcLink. Phase A supports CloudBaud + SC faculty lab authoring (Dec 2026–Mar 2027) using Azure Dev/Test pricing. Phase B isolates Cohort 1 students into per-student Resource Groups with Contributor-only RBAC, Azure Policy SKU allowlist, nightly 11:00 PM PT auto-shutdown, and $250/student C6951 lab caps.',
        key_questions: [
          'Can SC IT provision SUB-CE-SeaTec-DevTest-Build under EES Dev/Test pricing by Dec 22 (Sprint 0 close)?',
          'Will students claim Azure for Students ($100 free credit) via @seattlecolleges.edu plus managed Cohort sub for Fabric/Security labs?',
          'Confirm approval of CloudBaud interim sandbox for Sprint 0/1 authoring if SC EES onboarding takes 2–3 weeks.',
        ],
      },
    },
  };
}

function mergeMeetingData(raw) {
  const def = createDefaultMeetingData();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw.requests || {};
  const mergedFed = {
    ...def.requests.federation,
    ...(r.federation || {}),
    pattern_rows:
      Array.isArray(r.federation?.pattern_rows) && r.federation.pattern_rows.length > 0
        ? r.federation.pattern_rows
        : def.requests.federation.pattern_rows,
    risk_rows:
      Array.isArray(r.federation?.risk_rows) && r.federation.risk_rows.length > 0
        ? r.federation.risk_rows
        : def.requests.federation.risk_rows.map((row, i) =>
            i === 0 && r.federation?.noncredit_student_policy
              ? { ...row, mitigation: r.federation.noncredit_student_policy }
              : row
          ),
  };
  return {
    ...def,
    ...raw,
    milestones:
      Array.isArray(raw.milestones) && raw.milestones.length > 0
        ? raw.milestones
        : def.milestones,
    requests: {
      federation: mergedFed,
      graph: {
        ...def.requests.graph,
        ...(r.graph || {}),
        scopes:
          Array.isArray(r.graph?.scopes) && r.graph.scopes.length > 0
            ? r.graph.scopes
            : def.requests.graph.scopes,
      },
      azure: {
        ...def.requests.azure,
        ...(r.azure || {}),
        phase_rows:
          Array.isArray(r.azure?.phase_rows) && r.azure.phase_rows.length > 0
            ? r.azure.phase_rows
            : def.requests.azure.phase_rows,
        track_rows:
          Array.isArray(r.azure?.track_rows) && r.azure.track_rows.length > 0
            ? r.azure.track_rows
            : def.requests.azure.track_rows,
      },
    },
  };
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildMarkdownBrief(data) {
  const fed = data.requests.federation;
  const graph = data.requests.graph;
  const az = data.requests.azure;
  const scopeRows = (graph.scopes || [])
    .map((s) => `| \`${s.scope}\` | ${s.tier} | ${s.apps} | ${s.consent} | ${s.status} | ${s.purpose} |`)
    .join('\n');
  const milestoneRows = (data.milestones || [])
    .map((m) => `| ${m.date} | ${m.detail} |`)
    .join('\n');

  return [
    `# Seattle Colleges IT Alignment Brief — ${data.meeting_date}`,
    '',
    `- **Organization:** ${data.header_org || 'Seattle Central College · Continuing Education × CloudBaud, LLC'}`,
    `- **Contract:** ${data.header_subtitle || 'Contract No. C6951 · IT Architecture & Security Alignment Meeting'}`,
    `- **Status:** ${data.status}`,
    `- **Owner:** ${data.owner}`,
    `- **Attendees:** ${data.attendees}`,
    `- **Cohort 1 Launch Target:** ${data.target_launch || 'April 5, 2027 (4 Tracks · 480 hrs)'}`,
    '',
    `## Executive Summary`,
    data.executive_notes,
    '',
    `## Agenda & Decision Summary`,
    `| Request | Status | IT Owner | Target Date | Specific Ask |`,
    `| --- | --- | --- | --- | --- |`,
    `| ${fed.title} | ${fed.status} | ${fed.it_owner} | ${fed.target_date} | ${fed.ask_summary || ''} |`,
    `| ${graph.title} | ${graph.status} | ${graph.it_owner} | ${graph.target_date} | ${graph.ask_summary || ''} |`,
    `| ${az.title} | ${az.status} | ${az.it_owner} | ${az.target_date} | ${az.ask_summary || ''} |`,
    '',
    `## Sprint 0 → Cohort 1 IT Critical Path`,
    `| Date / Sprint | IT & Platform Milestone |`,
    `| --- | --- |`,
    milestoneRows,
    '',
    `## Request 1: Identity Federation (Entra ID → seattle-technical.com & usjobs.site)`,
    `- **Preferred Pattern:** ${fed.recommended_option}`,
    `- **SC Tenant Domain:** ${fed.tenant_domain}`,
    `- **SeaTec Callback:** \`${fed.seatec_redirect_uri}\``,
    `- **USJobs Callback:** \`${fed.usjobs_redirect_uri}\``,
    `- **Noncredit CE Student Policy:** ${fed.noncredit_student_policy}`,
    `- **Asks Tomorrow:** ${fed.asks_tomorrow || ''}`,
    `- **Pros:**`,
    fed.pros_text || '',
    `- **Cons:**`,
    fed.cons_text || '',
    `- **Notes:** ${fed.notes}`,
    '',
    `## Request 2: Microsoft Graph API Integration`,
    `- **Proxy Pattern:** ${graph.proxy_architecture}`,
    `| Scope | Tier | Apps | Consent | Status | Purpose |`,
    `| --- | --- | --- | --- | --- | --- |`,
    scopeRows,
    `- **Out of Scope:** ${graph.out_of_scope_text || ''}`,
    `- **Notes:** ${graph.notes}`,
    '',
    `## Request 3: Azure Dev/Test & Student Bootcamp Subscriptions`,
    `- **Governance Model:** ${az.governance_option}`,
    `- **Management Group:** \`${az.management_group}\` (Zero VNet Peering to Campus Prod)`,
    `- **Phase A Dev/Test Sub:** \`${az.dev_sub_name}\` ($${Number(az.curriculum_build_budget_usd || 0).toLocaleString()} build cap)`,
    `- **Phase B Cohort Sub Pattern:** \`${az.cohort_sub_pattern}\` ($${Number(az.per_student_budget_usd || 250).toLocaleString()}/student cap)`,
    `- **Guardrails:** ${az.guardrails_text || `Regions \`${az.allowed_regions}\`, nightly auto-shutdown ${az.auto_shutdown_time}`}`,
    `- **Zero-Delay Contingency:** ${az.contingency_text || ''}`,
    `- **Notes:** ${az.notes}`,
    '',
    `## Next Steps & Action Items`,
    data.next_steps,
  ].join('\n');
}

function FederationArchSvg() {
  return (
    <svg
      viewBox="0 0 760 280"
      className="w-full h-auto block"
      role="img"
      aria-label="Microsoft Entra ID OIDC Federation Architecture for seattle-technical.com and usjobs.site"
      style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 4 }}
    >
      <defs>
        <marker id="sc-arrow-fed" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#0369a1" />
        </marker>
      </defs>

      <text x="16" y="22" fontSize="11" fontWeight="700" fill="#0f172a">
        PROPOSED IDENTITY ARCHITECTURE — MICROSOFT ENTRA ID OIDC + PKCE FEDERATION
      </text>

      {/* Left: Seattle Colleges Entra ID */}
      <rect x="16" y="42" width="202" height="214" rx="6" fill="#eff6ff" stroke="#1d4ed8" strokeWidth="1.5" />
      <text x="28" y="64" fontSize="11" fontWeight="700" fill="#1e3a8a">
        Seattle Colleges Entra ID
      </text>
      <text x="28" y="80" fontSize="9.5" fill="#334155">
        Authoritative Institutional IdP
      </text>
      <rect x="28" y="92" width="178" height="36" rx="4" fill="#ffffff" stroke="#93c5fd" />
      <text x="36" y="107" fontSize="9.5" fontWeight="600" fill="#0f172a">
        @seattlecolleges.edu / .edu
      </text>
      <text x="36" y="121" fontSize="9" fill="#475569">
        Students · Instructors · CE Staff
      </text>

      <rect x="28" y="138" width="178" height="50" rx="4" fill="#ffffff" stroke="#93c5fd" />
      <text x="36" y="154" fontSize="9.5" fontWeight="600" fill="#0f172a">
        IT Security Controls
      </text>
      <text x="36" y="168" fontSize="9" fill="#475569">
        • MFA &amp; Conditional Access
      </text>
      <text x="36" y="180" fontSize="9" fill="#475569">
        • Instant Offboarding / Disable
      </text>

      <rect x="28" y="198" width="178" height="44" rx="4" fill="#dbeafe" stroke="#60a5fa" />
      <text x="36" y="214" fontSize="9" fontWeight="700" fill="#1e40af">
        App Registration (Dev &amp; Prod)
      </text>
      <text x="36" y="228" fontSize="8.8" fill="#1e3a8a">
        Minimal Claims: oid, email, name, role
      </text>

      {/* Center: Trust Boundary + Synolic Identity Hub */}
      <rect x="242" y="36" width="234" height="226" rx="6" fill="#ffffff" stroke="#64748b" strokeWidth="1.2" strokeDasharray="5 3" />
      <text x="254" y="54" fontSize="9.5" fontWeight="700" fill="#0369a1">
        Zero Password Exposure Boundary
      </text>

      <rect x="256" y="68" width="206" height="92" rx="5" fill="#f0f9ff" stroke="#0284c7" strokeWidth="1.4" />
      <text x="268" y="88" fontSize="10.5" fontWeight="700" fill="#0c4a6e">
        Supabase Auth / Synolic Hub
      </text>
      <text x="268" y="104" fontSize="9" fill="#334155">
        • OIDC / OAuth 2.0 Auth Code + PKCE
      </text>
      <text x="268" y="118" fontSize="9" fill="#334155">
        • Strict tenant_id (tid) validation
      </text>
      <text x="268" y="132" fontSize="9" fill="#334155">
        • Maps claims → App RBAC roles
      </text>
      <text x="268" y="146" fontSize="9" fill="#334155">
        • Short-lived JWT (no SC passwords)
      </text>

      <rect x="256" y="174" width="206" height="74" rx="5" fill="#f8fafc" stroke="#cbd5e1" />
      <text x="268" y="192" fontSize="9.5" fontWeight="700" fill="#0f172a">
        FERPA &amp; Lifecycle Safeguards
      </text>
      <text x="268" y="207" fontSize="8.8" fill="#475569">
        • Noncredit CE fallback: verified invite
      </text>
      <text x="268" y="220" fontSize="8.8" fill="#475569">
        • Alumni email link before .edu expiry
      </text>
      <text x="268" y="233" fontSize="8.8" fill="#475569">
        • SC retains 100% student data ownership
      </text>

      {/* Arrow Left -> Center */}
      <line x1="218" y1="114" x2="254" y2="114" stroke="#0369a1" strokeWidth="1.8" markerEnd="url(#sc-arrow-fed)" />
      <text x="220" y="105" fontSize="8.5" fontWeight="600" fill="#0369a1">
        ID Token
      </text>

      {/* Right Top: seattle-technical.com */}
      <rect x="502" y="42" width="242" height="100" rx="6" fill="#ecfdf5" stroke="#059669" strokeWidth="1.5" />
      <text x="514" y="62" fontSize="11" fontWeight="700" fill="#065f46">
        seattle-technical.com (SeaTec)
      </text>
      <text x="514" y="77" fontSize="9" fill="#334155">
        LMS, Bootcamps, Labs &amp; ETPL Tracking
      </text>
      <text x="514" y="94" fontSize="8.8" fill="#064e3b">
        Roles: student, instructor, conted-exec,
      </text>
      <text x="514" y="107" fontSize="8.8" fill="#064e3b">
        conted-staff, tenant-admin
      </text>
      <text x="514" y="127" fontSize="8.5" fontWeight="600" fill="#047857">
        Callback: /auth/callback (PKCE)
      </text>

      {/* Right Bottom: usjobs.site */}
      <rect x="502" y="156" width="242" height="100" rx="6" fill="#fffbeb" stroke="#d97706" strokeWidth="1.5" />
      <text x="514" y="176" fontSize="11" fontWeight="700" fill="#92400e">
        usjobs.site (Career Portal)
      </text>
      <text x="514" y="191" fontSize="9" fill="#334155">
        Job Assist, Interviews &amp; WIOA Outcomes
      </text>
      <text x="514" y="208" fontSize="8.8" fill="#78350f">
        Roles: candidate, recruiter, employer,
      </text>
      <text x="514" y="221" fontSize="8.8" fill="#78350f">
        career-coach (Q2/Q4 placement tracking)
      </text>
      <text x="514" y="241" fontSize="8.5" fontWeight="600" fill="#b45309">
        Callback: /auth/callback + Alumni Link
      </text>

      {/* Arrows Center -> Right */}
      <line x1="462" y1="96" x2="500" y2="90" stroke="#0369a1" strokeWidth="1.8" markerEnd="url(#sc-arrow-fed)" />
      <line x1="462" y1="132" x2="500" y2="196" stroke="#0369a1" strokeWidth="1.8" markerEnd="url(#sc-arrow-fed)" />
    </svg>
  );
}

function GraphArchSvg() {
  return (
    <svg
      viewBox="0 0 760 245"
      className="w-full h-auto block"
      role="img"
      aria-label="Least-Privilege Microsoft Graph API Proxy Architecture"
      style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 4 }}
    >
      <defs>
        <marker id="sc-arrow-graph" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#0369a1" />
        </marker>
      </defs>

      <text x="16" y="22" fontSize="11" fontWeight="700" fill="#0f172a">
        MICROSOFT GRAPH API — SERVER-SIDE PROXY &amp; LEAST-PRIVILEGE DELEGATED SCOPES
      </text>

      {/* Apps */}
      <rect x="16" y="42" width="166" height="86" rx="6" fill="#ecfdf5" stroke="#059669" strokeWidth="1.4" />
      <text x="26" y="62" fontSize="10.5" fontWeight="700" fill="#065f46">
        seattle-technical.com
      </text>
      <text x="26" y="78" fontSize="8.8" fill="#334155">
        • Cohort schedule sync
      </text>
      <text x="26" y="92" fontSize="8.8" fill="#334155">
        • Teams class/lab links
      </text>
      <text x="26" y="106" fontSize="8.8" fill="#334155">
        • OneDrive capstone picker
      </text>

      <rect x="16" y="140" width="166" height="86" rx="6" fill="#fffbeb" stroke="#d97706" strokeWidth="1.4" />
      <text x="26" y="160" fontSize="10.5" fontWeight="700" fill="#92400e">
        usjobs.site
      </text>
      <text x="26" y="176" fontSize="8.8" fill="#334155">
        • Verified SC student badge
      </text>
      <text x="26" y="190" fontSize="8.8" fill="#334155">
        • Mock/employer interviews
      </text>
      <text x="26" y="204" fontSize="8.8" fill="#334155">
        • Optional user Mail.Send
      </text>

      {/* Proxy */}
      <rect x="212" y="54" width="174" height="160" rx="6" fill="#f0f9ff" stroke="#0284c7" strokeWidth="1.5" />
      <text x="224" y="76" fontSize="10.5" fontWeight="700" fill="#0c4a6e">
        Server-Side Graph Proxy
      </text>
      <text x="224" y="92" fontSize="8.8" fill="#334155">
        Netlify Functions / API
      </text>
      <text x="224" y="112" fontSize="8.8" fill="#1e293b">
        • Zero raw Graph tokens
      </text>
      <text x="224" y="126" fontSize="8.8" fill="#1e293b">
        {'  '}in browser localStorage
      </text>
      <text x="224" y="144" fontSize="8.8" fill="#1e293b">
        • Delegated user context
      </text>
      <text x="224" y="158" fontSize="8.8" fill="#1e293b">
        • Scope allowlist + audit
      </text>
      <text x="224" y="172" fontSize="8.8" fill="#1e293b">
        {'  '}logged to saas.events
      </text>
      <text x="224" y="194" fontSize="8.5" fontWeight="700" fill="#0369a1">
        Graceful fallback if deferred
      </text>

      {/* Graph Gateway */}
      <rect x="416" y="66" width="136" height="136" rx="6" fill="#eff6ff" stroke="#1d4ed8" strokeWidth="1.5" />
      <text x="428" y="88" fontSize="10.5" fontWeight="700" fill="#1e3a8a">
        MS Graph v1.0
      </text>
      <text x="428" y="106" fontSize="8.8" fill="#334155">
        Tier 0: User.Read
      </text>
      <text x="428" y="122" fontSize="8.8" fill="#334155">
        Tier 1: Calendars,
      </text>
      <text x="428" y="135" fontSize="8.8" fill="#334155">
        {'  '}OnlineMeetings
      </text>
      <text x="428" y="151" fontSize="8.8" fill="#334155">
        Tier 2: Files.Selected,
      </text>
      <text x="428" y="164" fontSize="8.8" fill="#334155">
        {'  '}Mail.Send, TeamBasic
      </text>
      <text x="428" y="186" fontSize="8.3" fontWeight="700" fill="#b91c1c">
        No Mail.Read / DirWrite
      </text>

      {/* 4 SC M365 Workloads */}
      <rect x="582" y="42" width="162" height="40" rx="5" fill="#ffffff" stroke="#94a3b8" />
      <text x="592" y="59" fontSize="9.5" fontWeight="700" fill="#0f172a">
        Entra User Profile
      </text>
      <text x="592" y="73" fontSize="8.5" fill="#475569">
        Verified SC identity &amp; dept
      </text>

      <rect x="582" y="90" width="162" height="40" rx="5" fill="#ffffff" stroke="#94a3b8" />
      <text x="592" y="107" fontSize="9.5" fontWeight="700" fill="#0f172a">
        Outlook Calendar
      </text>
      <text x="592" y="121" fontSize="8.5" fill="#475569">
        Classes, labs &amp; interviews
      </text>

      <rect x="582" y="138" width="162" height="40" rx="5" fill="#ffffff" stroke="#94a3b8" />
      <text x="592" y="155" fontSize="9.5" fontWeight="700" fill="#0f172a">
        Microsoft Teams
      </text>
      <text x="592" y="169" fontSize="8.5" fill="#475569">
        Live Mon/Fri &amp; office hours
      </text>

      <rect x="582" y="186" width="162" height="40" rx="5" fill="#ffffff" stroke="#94a3b8" />
      <text x="592" y="203" fontSize="9.5" fontWeight="700" fill="#0f172a">
        SharePoint / OneDrive
      </text>
      <text x="592" y="217" fontSize="8.5" fill="#475569">
        Student-selected capstones
      </text>

      {/* Arrows */}
      <line x1="182" y1="86" x2="210" y2="108" stroke="#0369a1" strokeWidth="1.6" markerEnd="url(#sc-arrow-graph)" />
      <line x1="182" y1="182" x2="210" y2="158" stroke="#0369a1" strokeWidth="1.6" markerEnd="url(#sc-arrow-graph)" />
      <line x1="386" y1="134" x2="414" y2="134" stroke="#0369a1" strokeWidth="1.8" markerEnd="url(#sc-arrow-graph)" />
      <line x1="552" y1="100" x2="580" y2="62" stroke="#0369a1" strokeWidth="1.4" markerEnd="url(#sc-arrow-graph)" />
      <line x1="552" y1="120" x2="580" y2="110" stroke="#0369a1" strokeWidth="1.4" markerEnd="url(#sc-arrow-graph)" />
      <line x1="552" y1="145" x2="580" y2="158" stroke="#0369a1" strokeWidth="1.4" markerEnd="url(#sc-arrow-graph)" />
      <line x1="552" y1="168" x2="580" y2="206" stroke="#0369a1" strokeWidth="1.4" markerEnd="url(#sc-arrow-graph)" />
    </svg>
  );
}

function AzureSubArchSvg({ az }) {
  return (
    <svg
      viewBox="0 0 760 270"
      className="w-full h-auto block"
      role="img"
      aria-label="Isolated Azure Management Group and Subscription Architecture for Curriculum Build and Student Bootcamps"
      style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 4 }}
    >
      <defs>
        <marker id="sc-arrow-az" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#0369a1" />
        </marker>
      </defs>

      <text x="16" y="22" fontSize="11" fontWeight="700" fill="#0f172a">
        AZURE ISOLATION BOUNDARY — CURRICULUM DEV/TEST &amp; STUDENT BOOTCAMP LABS
      </text>

      {/* Top: SC Tenant + MG */}
      <rect x="140" y="34" width="480" height="58" rx="6" fill="#eff6ff" stroke="#1d4ed8" strokeWidth="1.5" />
      <text x="156" y="54" fontSize="10.5" fontWeight="700" fill="#1e3a8a">
        Seattle Colleges Entra Tenant → {az.management_group || 'MG-SeattleColleges-CE-Bootcamps'}
      </text>
      <text x="156" y="70" fontSize="9" fill="#334155">
        Air-Gapped Management Group · Zero VNet Peering / No Route to Campus Prod or ctcLink
      </text>
      <text x="156" y="84" fontSize="8.8" fontWeight="600" fill="#0369a1">
        Azure Policy Guardrails: Region Allowlist ({az.allowed_regions}) · SKU Denylist (No GPU/M-Series) · Tag: program=C6951
      </text>

      {/* Left: Phase A */}
      <rect x="20" y="118" width="330" height="136" rx="6" fill="#f0f9ff" stroke="#0284c7" strokeWidth="1.5" />
      <text x="34" y="138" fontSize="10.5" fontWeight="700" fill="#0c4a6e">
        Phase A: Curriculum Build (Dec 2026 – Mar 2027)
      </text>
      <text x="34" y="154" fontSize="9.5" fontWeight="600" fill="#0369a1">
        {az.dev_sub_name || 'SUB-CE-SeaTec-DevTest-Build'}
      </text>
      <text x="34" y="172" fontSize="8.8" fill="#334155">
        • Offer: Microsoft Azure Enterprise Dev/Test (non-prod rates)
      </text>
      <text x="34" y="186" fontSize="8.8" fill="#334155">
        • Users: CloudBaud curriculum engineers + SC faculty reviewers
      </text>
      <text x="34" y="200" fontSize="8.8" fill="#334155">
        • Scope: Bicep/Terraform lab templates (4 tracks × 5 industries)
      </text>
      <text x="34" y="214" fontSize="8.8" fill="#334155">
        • Auto-Shutdown: {az.auto_shutdown_time || '23:00 PT'} nightly + Ephemeral teardown
      </text>
      <text x="34" y="232" fontSize="8.8" fontWeight="700" fill="#0c4a6e">
        Est. Build Budget Cap: ${Number(az.curriculum_build_budget_usd || 1500).toLocaleString()} (Alerts 50/75/90/100%)
      </text>

      {/* Right: Phase B */}
      <rect x="378" y="118" width="362" height="136" rx="6" fill="#ecfdf5" stroke="#059669" strokeWidth="1.5" />
      <text x="392" y="138" fontSize="10.5" fontWeight="700" fill="#065f46">
        Phase B: Live Student Bootcamps (Apr – Sep 2027)
      </text>
      <text x="392" y="154" fontSize="9.5" fontWeight="600" fill="#047857">
        {az.cohort_sub_pattern || 'SUB-CE-Cohort-2027Q2-<Track>'} + Azure for Students
      </text>
      <text x="392" y="172" fontSize="8.8" fill="#334155">
        • Per-Student Resource Group (RG-Cohort27Q2-Student01..25)
      </text>
      <text x="392" y="186" fontSize="8.8" fill="#334155">
        • RBAC: Contributor scoped ONLY to own RG (zero cross-visibility)
      </text>
      <text x="392" y="200" fontSize="8.8" fill="#334155">
        • Parallel: $100 free Azure for Students via @seattlecolleges.edu
      </text>
      <text x="392" y="214" fontSize="8.8" fill="#334155">
        • Automated RG wipe 14 days after cohort end (Sep 17, 2027)
      </text>
      <text x="392" y="232" fontSize="8.8" fontWeight="700" fill="#065f46">
        C6951 Lab Cap: ${Number(az.per_student_budget_usd || 250).toLocaleString()}/student · Hard Budget Stop
      </text>

      {/* Connectors */}
      <line x1="280" y1="92" x2="195" y2="116" stroke="#0369a1" strokeWidth="1.7" markerEnd="url(#sc-arrow-az)" />
      <line x1="480" y1="92" x2="555" y2="116" stroke="#0369a1" strokeWidth="1.7" markerEnd="url(#sc-arrow-az)" />
    </svg>
  );
}

function getFederationSvgMarkup() {
  return `<svg viewBox="0 0 760 280" style="width:100%;height:auto;display:block;background:#f8fafc;border:1px solid #cbd5e1;border-radius:4px;margin:8px 0;" xmlns="http://www.w3.org/2000/svg">
    <defs><marker id="p-arr-f" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#0369a1"/></marker></defs>
    <text x="16" y="22" font-size="11" font-weight="700" fill="#0f172a">PROPOSED IDENTITY ARCHITECTURE — MICROSOFT ENTRA ID OIDC + PKCE FEDERATION</text>
    <rect x="16" y="42" width="202" height="214" rx="6" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.5"/>
    <text x="28" y="64" font-size="11" font-weight="700" fill="#1e3a8a">Seattle Colleges Entra ID</text>
    <text x="28" y="80" font-size="9.5" fill="#334155">Authoritative Institutional IdP</text>
    <rect x="28" y="92" width="178" height="36" rx="4" fill="#ffffff" stroke="#93c5fd"/>
    <text x="36" y="107" font-size="9.5" font-weight="600" fill="#0f172a">@seattlecolleges.edu / .edu</text>
    <text x="36" y="121" font-size="9" fill="#475569">Students · Instructors · CE Staff</text>
    <rect x="28" y="138" width="178" height="50" rx="4" fill="#ffffff" stroke="#93c5fd"/>
    <text x="36" y="154" font-size="9.5" font-weight="600" fill="#0f172a">IT Security Controls</text>
    <text x="36" y="168" font-size="9" fill="#475569">• MFA &amp; Conditional Access</text>
    <text x="36" y="180" font-size="9" fill="#475569">• Instant Offboarding / Disable</text>
    <rect x="28" y="198" width="178" height="44" rx="4" fill="#dbeafe" stroke="#60a5fa"/>
    <text x="36" y="214" font-size="9" font-weight="700" fill="#1e40af">App Registration (Dev &amp; Prod)</text>
    <text x="36" y="228" font-size="8.8" fill="#1e3a8a">Minimal Claims: oid, email, name, role</text>
    <rect x="242" y="36" width="234" height="226" rx="6" fill="#ffffff" stroke="#64748b" stroke-width="1.2" stroke-dasharray="5 3"/>
    <text x="254" y="54" font-size="9.5" font-weight="700" fill="#0369a1">Zero Password Exposure Boundary</text>
    <rect x="256" y="68" width="206" height="92" rx="5" fill="#f0f9ff" stroke="#0284c7" stroke-width="1.4"/>
    <text x="268" y="88" font-size="10.5" font-weight="700" fill="#0c4a6e">Supabase Auth / Synolic Hub</text>
    <text x="268" y="104" font-size="9" fill="#334155">• OIDC / OAuth 2.0 Auth Code + PKCE</text>
    <text x="268" y="118" font-size="9" fill="#334155">• Strict tenant_id (tid) validation</text>
    <text x="268" y="132" font-size="9" fill="#334155">• Maps claims → App RBAC roles</text>
    <text x="268" y="146" font-size="9" fill="#334155">• Short-lived JWT (no SC passwords)</text>
    <rect x="256" y="174" width="206" height="74" rx="5" fill="#f8fafc" stroke="#cbd5e1"/>
    <text x="268" y="192" font-size="9.5" font-weight="700" fill="#0f172a">FERPA &amp; Lifecycle Safeguards</text>
    <text x="268" y="207" font-size="8.8" fill="#475569">• Noncredit CE fallback: verified invite</text>
    <text x="268" y="220" font-size="8.8" fill="#475569">• Alumni email link before .edu expiry</text>
    <text x="268" y="233" font-size="8.8" fill="#475569">• SC retains 100% student data ownership</text>
    <line x1="218" y1="114" x2="254" y2="114" stroke="#0369a1" stroke-width="1.8" marker-end="url(#p-arr-f)"/>
    <text x="220" y="105" font-size="8.5" font-weight="600" fill="#0369a1">ID Token</text>
    <rect x="502" y="42" width="242" height="100" rx="6" fill="#ecfdf5" stroke="#059669" stroke-width="1.5"/>
    <text x="514" y="62" font-size="11" font-weight="700" fill="#065f46">seattle-technical.com (SeaTec)</text>
    <text x="514" y="77" font-size="9" fill="#334155">LMS, Bootcamps, Labs &amp; ETPL Tracking</text>
    <text x="514" y="94" font-size="8.8" fill="#064e3b">Roles: student, instructor, conted-exec,</text>
    <text x="514" y="107" font-size="8.8" fill="#064e3b">conted-staff, tenant-admin</text>
    <text x="514" y="127" font-size="8.5" font-weight="600" fill="#047857">Callback: /auth/callback (PKCE)</text>
    <rect x="502" y="156" width="242" height="100" rx="6" fill="#fffbeb" stroke="#d97706" stroke-width="1.5"/>
    <text x="514" y="176" font-size="11" font-weight="700" fill="#92400e">usjobs.site (Career Portal)</text>
    <text x="514" y="191" font-size="9" fill="#334155">Job Assist, Interviews &amp; WIOA Outcomes</text>
    <text x="514" y="208" font-size="8.8" fill="#78350f">Roles: candidate, recruiter, employer,</text>
    <text x="514" y="221" font-size="8.8" fill="#78350f">career-coach (Q2/Q4 placement tracking)</text>
    <text x="514" y="241" font-size="8.5" font-weight="600" fill="#b45309">Callback: /auth/callback + Alumni Link</text>
    <line x1="462" y1="96" x2="500" y2="90" stroke="#0369a1" stroke-width="1.8" marker-end="url(#p-arr-f)"/>
    <line x1="462" y1="132" x2="500" y2="196" stroke="#0369a1" stroke-width="1.8" marker-end="url(#p-arr-f)"/>
  </svg>`;
}

function getGraphSvgMarkup() {
  return `<svg viewBox="0 0 760 245" style="width:100%;height:auto;display:block;background:#f8fafc;border:1px solid #cbd5e1;border-radius:4px;margin:8px 0;" xmlns="http://www.w3.org/2000/svg">
    <defs><marker id="p-arr-g" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#0369a1"/></marker></defs>
    <text x="16" y="22" font-size="11" font-weight="700" fill="#0f172a">MICROSOFT GRAPH API — SERVER-SIDE PROXY &amp; LEAST-PRIVILEGE DELEGATED SCOPES</text>
    <rect x="16" y="42" width="166" height="86" rx="6" fill="#ecfdf5" stroke="#059669" stroke-width="1.4"/>
    <text x="26" y="62" font-size="10.5" font-weight="700" fill="#065f46">seattle-technical.com</text>
    <text x="26" y="78" font-size="8.8" fill="#334155">• Cohort schedule sync</text>
    <text x="26" y="92" font-size="8.8" fill="#334155">• Teams class/lab links</text>
    <text x="26" y="106" font-size="8.8" fill="#334155">• OneDrive capstone picker</text>
    <rect x="16" y="140" width="166" height="86" rx="6" fill="#fffbeb" stroke="#d97706" stroke-width="1.4"/>
    <text x="26" y="160" font-size="10.5" font-weight="700" fill="#92400e">usjobs.site</text>
    <text x="26" y="176" font-size="8.8" fill="#334155">• Verified SC student badge</text>
    <text x="26" y="190" font-size="8.8" fill="#334155">• Mock/employer interviews</text>
    <text x="26" y="204" font-size="8.8" fill="#334155">• Optional user Mail.Send</text>
    <rect x="212" y="54" width="174" height="160" rx="6" fill="#f0f9ff" stroke="#0284c7" stroke-width="1.5"/>
    <text x="224" y="76" font-size="10.5" font-weight="700" fill="#0c4a6e">Server-Side Graph Proxy</text>
    <text x="224" y="92" font-size="8.8" fill="#334155">Netlify Functions / API</text>
    <text x="224" y="112" font-size="8.8" fill="#1e293b">• Zero raw Graph tokens in browser</text>
    <text x="224" y="128" font-size="8.8" fill="#1e293b">• Delegated user context</text>
    <text x="224" y="144" font-size="8.8" fill="#1e293b">• Scope allowlist + audit</text>
    <text x="224" y="160" font-size="8.8" fill="#1e293b">  logged to saas.events</text>
    <text x="224" y="194" font-size="8.5" font-weight="700" fill="#0369a1">Graceful fallback if deferred</text>
    <rect x="416" y="66" width="136" height="136" rx="6" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.5"/>
    <text x="428" y="88" font-size="10.5" font-weight="700" fill="#1e3a8a">MS Graph v1.0</text>
    <text x="428" y="106" font-size="8.8" fill="#334155">Tier 0: User.Read</text>
    <text x="428" y="122" font-size="8.8" fill="#334155">Tier 1: Calendars,</text>
    <text x="428" y="135" font-size="8.8" fill="#334155">  OnlineMeetings</text>
    <text x="428" y="151" font-size="8.8" fill="#334155">Tier 2: Files.Selected,</text>
    <text x="428" y="164" font-size="8.8" fill="#334155">  Mail.Send, TeamBasic</text>
    <text x="428" y="186" font-size="8.3" font-weight="700" fill="#b91c1c">No Mail.Read / DirWrite</text>
    <rect x="582" y="42" width="162" height="40" rx="5" fill="#ffffff" stroke="#94a3b8"/>
    <text x="592" y="59" font-size="9.5" font-weight="700" fill="#0f172a">Entra User Profile</text>
    <text x="592" y="73" font-size="8.5" fill="#475569">Verified SC identity &amp; dept</text>
    <rect x="582" y="90" width="162" height="40" rx="5" fill="#ffffff" stroke="#94a3b8"/>
    <text x="592" y="107" font-size="9.5" font-weight="700" fill="#0f172a">Outlook Calendar</text>
    <text x="592" y="121" font-size="8.5" fill="#475569">Classes, labs &amp; interviews</text>
    <rect x="582" y="138" width="162" height="40" rx="5" fill="#ffffff" stroke="#94a3b8"/>
    <text x="592" y="155" font-size="9.5" font-weight="700" fill="#0f172a">Microsoft Teams</text>
    <text x="592" y="169" font-size="8.5" fill="#475569">Live Mon/Fri &amp; office hours</text>
    <rect x="582" y="186" width="162" height="40" rx="5" fill="#ffffff" stroke="#94a3b8"/>
    <text x="592" y="203" font-size="9.5" font-weight="700" fill="#0f172a">SharePoint / OneDrive</text>
    <text x="592" y="217" font-size="8.5" fill="#475569">Student-selected capstones</text>
    <line x1="182" y1="86" x2="210" y2="108" stroke="#0369a1" stroke-width="1.6" marker-end="url(#p-arr-g)"/>
    <line x1="182" y1="182" x2="210" y2="158" stroke="#0369a1" stroke-width="1.6" marker-end="url(#p-arr-g)"/>
    <line x1="386" y1="134" x2="414" y2="134" stroke="#0369a1" stroke-width="1.8" marker-end="url(#p-arr-g)"/>
    <line x1="552" y1="100" x2="580" y2="62" stroke="#0369a1" stroke-width="1.4" marker-end="url(#p-arr-g)"/>
    <line x1="552" y1="120" x2="580" y2="110" stroke="#0369a1" stroke-width="1.4" marker-end="url(#p-arr-g)"/>
    <line x1="552" y1="145" x2="580" y2="158" stroke="#0369a1" stroke-width="1.4" marker-end="url(#p-arr-g)"/>
    <line x1="552" y1="168" x2="580" y2="206" stroke="#0369a1" stroke-width="1.4" marker-end="url(#p-arr-g)"/>
  </svg>`;
}

function getAzureSvgMarkup(az) {
  const mg = escapeHtml(az.management_group || 'MG-SeattleColleges-CE-Bootcamps');
  const regions = escapeHtml(az.allowed_regions || 'westus2, westus3');
  const devSub = escapeHtml(az.dev_sub_name || 'SUB-CE-SeaTec-DevTest-Build');
  const cohortSub = escapeHtml(az.cohort_sub_pattern || 'SUB-CE-Cohort-2027Q2-<Track>');
  const shut = escapeHtml(az.auto_shutdown_time || '23:00 PT');
  const buildCap = Number(az.curriculum_build_budget_usd || 1500).toLocaleString();
  const stuCap = Number(az.per_student_budget_usd || 250).toLocaleString();
  return `<svg viewBox="0 0 760 270" style="width:100%;height:auto;display:block;background:#f8fafc;border:1px solid #cbd5e1;border-radius:4px;margin:8px 0;" xmlns="http://www.w3.org/2000/svg">
    <defs><marker id="p-arr-a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#0369a1"/></marker></defs>
    <text x="16" y="22" font-size="11" font-weight="700" fill="#0f172a">AZURE ISOLATION BOUNDARY — CURRICULUM DEV/TEST &amp; STUDENT BOOTCAMP LABS</text>
    <rect x="140" y="34" width="480" height="58" rx="6" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.5"/>
    <text x="156" y="54" font-size="10.5" font-weight="700" fill="#1e3a8a">Seattle Colleges Entra Tenant → ${mg}</text>
    <text x="156" y="70" font-size="9" fill="#334155">Air-Gapped Management Group · Zero VNet Peering / No Route to Campus Prod or ctcLink</text>
    <text x="156" y="84" font-size="8.8" font-weight="600" fill="#0369a1">Azure Policy Guardrails: Region Allowlist (${regions}) · SKU Denylist (No GPU/M-Series) · Tag: program=C6951</text>
    <rect x="20" y="118" width="330" height="136" rx="6" fill="#f0f9ff" stroke="#0284c7" stroke-width="1.5"/>
    <text x="34" y="138" font-size="10.5" font-weight="700" fill="#0c4a6e">Phase A: Curriculum Build (Dec 2026 – Mar 2027)</text>
    <text x="34" y="154" font-size="9.5" font-weight="600" fill="#0369a1">${devSub}</text>
    <text x="34" y="172" font-size="8.8" fill="#334155">• Offer: Microsoft Azure Enterprise Dev/Test (non-prod rates)</text>
    <text x="34" y="186" font-size="8.8" fill="#334155">• Users: CloudBaud curriculum engineers + SC faculty reviewers</text>
    <text x="34" y="200" font-size="8.8" fill="#334155">• Scope: Bicep/Terraform lab templates (4 tracks × 5 industries)</text>
    <text x="34" y="214" font-size="8.8" fill="#334155">• Auto-Shutdown: ${shut} nightly + Ephemeral teardown</text>
    <text x="34" y="232" font-size="8.8" font-weight="700" fill="#0c4a6e">Est. Build Budget Cap: $${buildCap} (Alerts 50/75/90/100%)</text>
    <rect x="378" y="118" width="362" height="136" rx="6" fill="#ecfdf5" stroke="#059669" stroke-width="1.5"/>
    <text x="392" y="138" font-size="10.5" font-weight="700" fill="#065f46">Phase B: Live Student Bootcamps (Apr – Sep 2027)</text>
    <text x="392" y="154" font-size="9.5" font-weight="600" fill="#047857">${cohortSub} + Azure for Students</text>
    <text x="392" y="172" font-size="8.8" fill="#334155">• Per-Student Resource Group (RG-Cohort27Q2-Student01..25)</text>
    <text x="392" y="186" font-size="8.8" fill="#334155">• RBAC: Contributor scoped ONLY to own RG (zero cross-visibility)</text>
    <text x="392" y="200" font-size="8.8" fill="#334155">• Parallel: $100 free Azure for Students via @seattlecolleges.edu</text>
    <text x="392" y="214" font-size="8.8" fill="#334155">• Automated RG wipe 14 days after cohort end (Sep 17, 2027)</text>
    <text x="392" y="232" font-size="8.8" font-weight="700" fill="#065f46">C6951 Lab Cap: $${stuCap}/student · Hard Budget Stop</text>
    <line x1="280" y1="92" x2="195" y2="116" stroke="#0369a1" stroke-width="1.7" marker-end="url(#p-arr-a)"/>
    <line x1="480" y1="92" x2="555" y2="116" stroke="#0369a1" stroke-width="1.7" marker-end="url(#p-arr-a)"/>
  </svg>`;
}

function buildPrintDocumentHtml({ data, activeTab, packetMode, syncedAt }) {
  const fed = data.requests.federation;
  const graph = data.requests.graph;
  const az = data.requests.azure;
  const showAll = packetMode === 'packet';
  const showOverview = showAll || activeTab === 'overview';
  const showFed = showAll || activeTab === 'federation';
  const showGraph = showAll || activeTab === 'graph-api';
  const showAz = showAll || activeTab === 'azure-devtest';

  const statusPill = (st) =>
    `<span style="display:inline-block;padding:2px 6px;border-radius:3px;border:1px solid #cbd5e1;background:#f1f5f9;font-size:10.5px;font-weight:600;color:#0f172a;">${escapeHtml(st)}</span>`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Seattle Colleges IT Alignment Brief — ${escapeHtml(data.meeting_date)}</title>
<style>
  @page { size: letter; margin: 0.55in; }
  body { font-family: 'Calibri', 'Segoe UI', system-ui, sans-serif; color: #111827; font-size: 11.5px; line-height: 1.42; margin: 0; }
  h1 { font-size: 16px; color: #0f172a; margin: 0 0 8px 0; }
  h2 { font-size: 13px; color: #0f172a; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 3px; margin: 14px 0 8px 0; }
  h3 { font-size: 11.5px; color: #0f172a; margin: 10px 0 4px 0; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 11px; }
  th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #f8fafc; color: #0f172a; font-weight: 700; }
  .callout { border-left: 3px solid #0284c7; background: #f8fafc; padding: 6px 10px; margin: 8px 0; font-size: 11px; }
  .page-break { page-break-before: always; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; }
</style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:12px;">
    <div>
      <div style="font-size:14px;font-weight:700;color:#0f172a;">${escapeHtml(data.header_org)}</div>
      <div style="font-size:11px;color:#475569;">${escapeHtml(data.header_subtitle)} (${escapeHtml(data.meeting_date)})</div>
    </div>
    <div style="text-align:right;font-size:10.5px;color:#475569;">
      <div><strong>Meeting Date:</strong> ${escapeHtml(data.meeting_date)}</div>
      <div><strong>Status:</strong> ${escapeHtml(data.status)} · <strong>Owner:</strong> ${escapeHtml(data.owner)}</div>
      <div><strong>Target Launch:</strong> ${escapeHtml(data.target_launch)} · <strong>Exported:</strong> ${escapeHtml(formatTimeWithZone(syncedAt || new Date()))}</div>
    </div>
  </div>

  ${showOverview ? `
  <section>
    <h1>Executive Agenda &amp; 3-Request Decision Dashboard</h1>
    <div class="callout">${escapeHtml(data.executive_notes)}</div>
    <table>
      <thead><tr><th style="width:28%;">Request</th><th style="width:14%;">Status</th><th style="width:20%;">IT Owner</th><th style="width:13%;">Target Date</th><th>Core Ask</th></tr></thead>
      <tbody>
        <tr><td><strong>${escapeHtml(fed.title)}</strong></td><td>${statusPill(fed.status)}</td><td>${escapeHtml(fed.it_owner)}</td><td class="mono">${escapeHtml(fed.target_date)}</td><td>${escapeHtml(fed.ask_summary)}</td></tr>
        <tr><td><strong>${escapeHtml(graph.title)}</strong></td><td>${statusPill(graph.status)}</td><td>${escapeHtml(graph.it_owner)}</td><td class="mono">${escapeHtml(graph.target_date)}</td><td>${escapeHtml(graph.ask_summary)}</td></tr>
        <tr><td><strong>${escapeHtml(az.title)}</strong></td><td>${statusPill(az.status)}</td><td>${escapeHtml(az.it_owner)}</td><td class="mono">${escapeHtml(az.target_date)}</td><td>${escapeHtml(az.ask_summary)}</td></tr>
      </tbody>
    </table>
    <h3>Sprint 0 → Cohort 1 IT Critical Path</h3>
    <table>
      <thead><tr><th style="width:22%;">Date / Sprint</th><th>IT &amp; Platform Milestone</th></tr></thead>
      <tbody>
        ${(data.milestones || []).map((m) => `<tr><td class="mono">${escapeHtml(m.date)}</td><td>${escapeHtml(m.detail)}</td></tr>`).join('')}
      </tbody>
    </table>
    <h3>Action Items &amp; Next Steps</h3>
    <pre style="white-space:pre-wrap;font-family:inherit;background:#f8fafc;border:1px solid #cbd5e1;padding:8px;margin:0;">${escapeHtml(data.next_steps)}</pre>
  </section>` : ''}

  ${showFed ? `
  <section class="${showAll ? 'page-break' : ''}">
    <h1>${escapeHtml(fed.title)}</h1>
    ${getFederationSvgMarkup()}
    <div class="callout"><strong>Selected Pattern:</strong> ${escapeHtml(fed.recommended_option)} · <strong>Tenant:</strong> <code>${escapeHtml(fed.tenant_domain)}</code> · <strong>Callbacks:</strong> <code>${escapeHtml(fed.seatec_redirect_uri)}</code>, <code>${escapeHtml(fed.usjobs_redirect_uri)}</code></div>
    <table>
      <thead><tr><th style="width:50%;">Pros (Why Entra Federation)</th><th style="width:50%;">Cons / Constraints</th></tr></thead>
      <tbody>
        <tr>
          <td style="white-space:pre-wrap;">${escapeHtml(fed.pros_text)}</td>
          <td style="white-space:pre-wrap;">${escapeHtml(fed.cons_text)}</td>
        </tr>
      </tbody>
    </table>
    <table>
      <thead><tr><th style="width:26%;">Risk</th><th style="width:14%;">Severity</th><th>Mitigation &amp; Contract C6951 Alignment</th></tr></thead>
      <tbody>
        ${(fed.risk_rows || []).map((r) => `<tr><td>${escapeHtml(r.risk)}</td><td>${escapeHtml(r.impact)}</td><td>${escapeHtml(r.mitigation)}</td></tr>`).join('')}
      </tbody>
    </table>
    <div class="callout"><strong>Asks Tomorrow:</strong> ${escapeHtml(fed.asks_tomorrow)}</div>
    <p><strong>Notes:</strong> ${escapeHtml(fed.notes)}</p>
  </section>` : ''}

  ${showGraph ? `
  <section class="${showAll ? 'page-break' : ''}">
    <h1>${escapeHtml(graph.title)}</h1>
    ${getGraphSvgMarkup()}
    <div class="callout"><strong>Architecture:</strong> ${escapeHtml(graph.proxy_architecture)}</div>
    <table>
      <thead><tr><th>Scope</th><th>Tier</th><th>Apps</th><th>Consent</th><th>Status</th><th>Integration Purpose</th></tr></thead>
      <tbody>
        ${(graph.scopes || []).map((s) => `<tr><td class="mono">${escapeHtml(s.scope)}</td><td>${escapeHtml(s.tier)}</td><td>${escapeHtml(s.apps)}</td><td>${escapeHtml(s.consent)}</td><td>${statusPill(s.status)}</td><td>${escapeHtml(s.purpose)}</td></tr>`).join('')}
      </tbody>
    </table>
    <div class="callout"><strong>Explicitly Out of Scope (Never Requested):</strong> ${escapeHtml(graph.out_of_scope_text)}</div>
    <p><strong>Notes:</strong> ${escapeHtml(graph.notes)}</p>
  </section>` : ''}

  ${showAz ? `
  <section class="${showAll ? 'page-break' : ''}">
    <h1>${escapeHtml(az.title)}</h1>
    ${getAzureSvgMarkup(az)}
    <div class="callout"><strong>Selected Model:</strong> ${escapeHtml(az.governance_option)} · <strong>Management Group:</strong> <code>${escapeHtml(az.management_group)}</code> (Zero Campus VNet Peering)</div>
    <table>
      <thead><tr><th>Phase / Dimension</th><th>Phase A · Curriculum Build</th><th>Phase B · Live Student Bootcamps</th></tr></thead>
      <tbody>
        <tr><td><strong>Subscription</strong></td><td class="mono">${escapeHtml(az.dev_sub_name)}</td><td class="mono">Azure for Students ($100) + ${escapeHtml(az.cohort_sub_pattern)}</td></tr>
        ${(az.phase_rows || []).map((pr) => `<tr><td><strong>${escapeHtml(pr.dimension)}</strong></td><td>${escapeHtml(pr.phase_a)}</td><td>${escapeHtml(pr.phase_b)}</td></tr>`).join('')}
      </tbody>
    </table>
    <p><strong>Notes:</strong> ${escapeHtml(az.notes)}</p>
  </section>` : ''}
</body>
</html>`;
}

export default function ScItMeetingWorkbench({ initialTab = 'overview' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { viewAs } = useAuth();
  const workspaceSlug = viewAs?.workspace || detectWorkspaceFromPath(location.pathname) || 'sc-cont-education';

  const [activeTab, setActiveTab] = useState(initialTab || 'overview');
  const [packetMode, setPacketMode] = useState('slide'); // 'slide' | 'packet' | 'markdown'
  const [docEntity, setDocEntity] = useState(null);
  const [data, setData] = useState(createDefaultMeetingData);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [autoSave, setAutoSave] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [syncedAt, setSyncedAt] = useState(null);
  const [copied, setCopied] = useState(false);
  const [swapped, setSwapped] = useState(false);
  const [deckManifest, setDeckManifest] = useState(null);
  const [deckLoading, setDeckLoading] = useState(false);
  const [deckError, setDeckError] = useState('');
  const [deckSlideIdx, setDeckSlideIdx] = useState(0);
  const [deckViewMode, setDeckViewMode] = useState('slides'); // 'slides' | 'pdf'
  const [deckPresenting, setDeckPresenting] = useState(false);
  const [showPresenterNotes, setShowPresenterNotes] = useState(false);
  const [deckHudVisible, setDeckHudVisible] = useState(true);
  const [isDeckFullscreen, setIsDeckFullscreen] = useState(false);
  const [draggingSlideIdx, setDraggingSlideIdx] = useState(null);
  const [dragOverSlideIdx, setDragOverSlideIdx] = useState(null);
  const [showRemovedSlides, setShowRemovedSlides] = useState(false);
  const [editingBlockId, setEditingBlockId] = useState(null);
  const [deckAssetVersion, setDeckAssetVersion] = useState(() => Date.now());
  const [syncingPptx, setSyncingPptx] = useState(false);
  const [pullingPptx, setPullingPptx] = useState(false);
  const [downloadingPptx, setDownloadingPptx] = useState(false);
  const [pptxSyncMsg, setPptxSyncMsg] = useState('');
  const [syncStatus, setSyncStatus] = useState(null);
  const [autoSyncSharePoint, setAutoSyncSharePoint] = useState(true);
  const [syncConflict, setSyncConflict] = useState(false);
  const [splitOrientation, setSplitOrientation] = useState(() => {
    try {
      return localStorage.getItem(SPLIT_STORAGE_KEY) || 'vertical';
    } catch {
      return 'vertical';
    }
  });

  const hydratedRef = useRef(false);
  const saveTimerRef = useRef(null);
  const deckStageRef = useRef(null);
  const deckPresentRef = useRef(null);
  const deckHudTimerRef = useRef(null);
  const lastSeenRevisionRef = useRef(0);
  const autoPushTimerRef = useRef(null);

  const { orderedTabs, getTabDragProps, dragOverId } = useReorderableTabs(
    SECTION_TABS,
    TABS_STORAGE_KEY
  );

  useEffect(() => {
    if (initialTab && SECTION_TABS.some((t) => t.id === initialTab)) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    const params = new URLSearchParams(location.search || '');
    if (params.get('present') === '1' && activeTab === 'deck') {
      setDeckPresenting(true);
    }
  }, [location.search, activeTab]);

  const emitFooterStatus = useCallback((state, message) => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('synolic:footer_status', {
        detail: {
          state,
          source: 'SC IT Alignment Brief',
          message,
          timestamp: formatTimeWithZone(new Date()),
        },
      })
    );
  }, []);

  const loadDocument = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await listSpokeEntities('workspace_document', {
        slug: DOC_SLUG,
        limit: 1,
      });
      const match = Array.isArray(rows) ? rows[0] : null;
      if (match) {
        setDocEntity(match);
        setData(mergeMeetingData(match.data || match));
      } else {
        setDocEntity(null);
        setData(createDefaultMeetingData());
      }
      hydratedRef.current = true;
      setDirty(false);
      const nowIso = new Date().toISOString();
      setSyncedAt(nowIso);
      setStatusMsg(`Synced ${formatTimeWithZone(nowIso)}`);
    } catch (err) {
      setError(err?.message || 'Failed to load IT Alignment brief from CloudBaud Spoke');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDocument();
  }, [loadDocument]);

  useEffect(() => {
    let cancelled = false;
    setDeckLoading(true);
    setDeckError('');
    fetch(DECK_MANIFEST_URL)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} loading slide deck manifest`);
        return res.json();
      })
      .then((json) => {
        if (!cancelled) setDeckManifest(json);
      })
      .catch((err) => {
        if (!cancelled) setDeckError(err?.message || 'Failed to load presentation deck manifest');
      })
      .finally(() => {
        if (!cancelled) setDeckLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const rawDeckSlides = useMemo(() => (Array.isArray(deckManifest?.slides) ? deckManifest.slides : []), [deckManifest]);
  const hiddenSlideSet = useMemo(
    () => new Set(Array.isArray(data.deck_hidden_slides) ? data.deck_hidden_slides : []),
    [data.deck_hidden_slides]
  );
  const orderedAllDeckSlides = useMemo(() => {
    if (rawDeckSlides.length === 0) return [];
    const customOrder = Array.isArray(data.deck_slide_order) ? data.deck_slide_order : [];
    if (customOrder.length === 0) return rawDeckSlides;
    const byOrigIndex = new Map(rawDeckSlides.map((s) => [s.index, s]));
    const ordered = [];
    const seen = new Set();
    for (const origIdx of customOrder) {
      const slide = byOrigIndex.get(origIdx);
      if (slide && !seen.has(origIdx)) {
        ordered.push(slide);
        seen.add(origIdx);
      }
    }
    for (const slide of rawDeckSlides) {
      if (!seen.has(slide.index)) {
        ordered.push(slide);
      }
    }
    return ordered;
  }, [rawDeckSlides, data.deck_slide_order]);
  const deckSlides = useMemo(
    () => orderedAllDeckSlides.filter((s) => !hiddenSlideSet.has(s.index)),
    [orderedAllDeckSlides, hiddenSlideSet]
  );
  const removedDeckSlides = useMemo(
    () => orderedAllDeckSlides.filter((s) => hiddenSlideSet.has(s.index)),
    [orderedAllDeckSlides, hiddenSlideSet]
  );
  const isCustomDeckOrder = useMemo(
    () => orderedAllDeckSlides.some((s, i) => s.index !== rawDeckSlides[i]?.index),
    [orderedAllDeckSlides, rawDeckSlides]
  );
  const safeDeckIdx = deckSlides.length > 0 ? Math.min(Math.max(0, deckSlideIdx), deckSlides.length - 1) : 0;
  const activeDeckSlide = deckSlides[safeDeckIdx] || null;

  const moveDeckSlide = useCallback(
    (fromIdx, toIdx) => {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= deckSlides.length || toIdx >= deckSlides.length) {
        return;
      }
      const nextSlides = [...deckSlides];
      const [moved] = nextSlides.splice(fromIdx, 1);
      nextSlides.splice(toIdx, 0, moved);
      const currentOrigIndex = activeDeckSlide?.index;
      const nextOrder = [...nextSlides.map((s) => s.index), ...removedDeckSlides.map((s) => s.index)];
      setData((prev) => ({ ...prev, deck_slide_order: nextOrder }));
      setDirty(true);
      if (currentOrigIndex !== undefined) {
        const nextActiveIdx = nextSlides.findIndex((s) => s.index === currentOrigIndex);
        if (nextActiveIdx >= 0) setDeckSlideIdx(nextActiveIdx);
      }
    },
    [deckSlides, removedDeckSlides, activeDeckSlide?.index]
  );

  const resetDeckSlideOrder = useCallback(() => {
    const currentOrigIndex = activeDeckSlide?.index;
    setData((prev) => ({ ...prev, deck_slide_order: [] }));
    setDirty(true);
    if (currentOrigIndex !== undefined) {
      const nextVisible = rawDeckSlides.filter((s) => !hiddenSlideSet.has(s.index));
      const nextActiveIdx = nextVisible.findIndex((s) => s.index === currentOrigIndex);
      if (nextActiveIdx >= 0) setDeckSlideIdx(nextActiveIdx);
    }
  }, [activeDeckSlide?.index, rawDeckSlides, hiddenSlideSet]);

  const removeDeckSlide = useCallback(
    (origSlideIndex) => {
      if (deckSlides.length <= 1) return;
      const removedPos = deckSlides.findIndex((s) => s.index === origSlideIndex);
      setData((prev) => ({
        ...prev,
        deck_hidden_slides: Array.from(new Set([...(Array.isArray(prev.deck_hidden_slides) ? prev.deck_hidden_slides : []), origSlideIndex])),
      }));
      setDirty(true);
      if (removedPos >= 0) {
        if (removedPos < safeDeckIdx) {
          setDeckSlideIdx((i) => Math.max(0, i - 1));
        } else if (removedPos === safeDeckIdx) {
          setDeckSlideIdx(Math.max(0, Math.min(safeDeckIdx, deckSlides.length - 2)));
        }
      }
    },
    [deckSlides, safeDeckIdx]
  );

  const restoreDeckSlide = useCallback((origSlideIndex) => {
    setData((prev) => ({
      ...prev,
      deck_hidden_slides: (Array.isArray(prev.deck_hidden_slides) ? prev.deck_hidden_slides : []).filter(
        (idx) => idx !== origSlideIndex
      ),
    }));
    setDirty(true);
  }, []);

  const restoreAllDeckSlides = useCallback(() => {
    setData((prev) => ({ ...prev, deck_hidden_slides: [] }));
    setShowRemovedSlides(false);
    setDirty(true);
  }, []);

  const getEffectiveBlockText = useCallback(
    (slideIndex, block) => {
      const override = data.deck_slide_edits?.[String(slideIndex)]?.[block.id];
      return override !== undefined ? override : block.text || '';
    },
    [data.deck_slide_edits]
  );

  const isBlockEdited = useCallback(
    (slideIndex, block) => {
      const override = data.deck_slide_edits?.[String(slideIndex)]?.[block.id];
      return override !== undefined && override !== (block.text || '');
    },
    [data.deck_slide_edits]
  );

  const updateDeckBlockText = useCallback((slideIndex, blockId, nextText) => {
    const sk = String(slideIndex);
    setData((prev) => ({
      ...prev,
      deck_slide_edits: {
        ...(prev.deck_slide_edits || {}),
        [sk]: {
          ...((prev.deck_slide_edits || {})[sk] || {}),
          [blockId]: nextText,
        },
      },
    }));
    setDirty(true);
    setPptxSyncMsg('');
  }, []);

  const getEffectiveSlideNotes = useCallback(
    (slide) => {
      if (!slide) return '';
      const override = data.deck_slide_notes?.[String(slide.index)];
      return override !== undefined ? override : slide.notes || '';
    },
    [data.deck_slide_notes]
  );

  const updateDeckSlideNotes = useCallback((slideIndex, nextNotes) => {
    const sk = String(slideIndex);
    setData((prev) => ({
      ...prev,
      deck_slide_notes: {
        ...(prev.deck_slide_notes || {}),
        [sk]: nextNotes,
      },
    }));
    setDirty(true);
    setPptxSyncMsg('');
  }, []);

  const cloudDeckLinkLabel = useMemo(() => {
    const url = String(data.slides_url || '').toLowerCase();
    if (url.includes('sharepoint.com') || url.includes('onedrive')) return 'Open in SharePoint';
    if (url.includes('docs.google.com')) return 'Open Google Slides';
    return 'Open Cloud Deck';
  }, [data.slides_url]);

  const pendingPptxEditCount = useMemo(() => {
    let count = 0;
    const edits = data.deck_slide_edits || {};
    for (const slideKey of Object.keys(edits)) {
      const slideObj = rawDeckSlides.find((s) => String(s.index) === slideKey);
      const blockMap = edits[slideKey] || {};
      for (const blockId of Object.keys(blockMap)) {
        const baseBlock = slideObj?.editableBlocks?.find((b) => b.id === blockId);
        if (!baseBlock || blockMap[blockId] !== (baseBlock.text || '')) count += 1;
      }
    }
    const notes = data.deck_slide_notes || {};
    for (const slideKey of Object.keys(notes)) {
      const slideObj = rawDeckSlides.find((s) => String(s.index) === slideKey);
      if (!slideObj || notes[slideKey] !== (slideObj.notes || '')) count += 1;
    }
    if (isCustomDeckOrder) count += 1;
    return count;
  }, [data.deck_slide_edits, data.deck_slide_notes, rawDeckSlides, isCustomDeckOrder]);

  const fetchSyncStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/pptx-sync/status', { cache: 'no-store' });
      if (!res.ok) return null;
      const st = await res.json();
      setSyncStatus(st);
      if (st?.revision && st.revision > lastSeenRevisionRef.current) {
        lastSeenRevisionRef.current = st.revision;
      }
      return st;
    } catch {
      return null;
    }
  }, []);

  const handlePullFromSharePoint = useCallback(
    async ({ silent = false } = {}) => {
      if (pullingPptx || syncingPptx) return;
      if (silent && pendingPptxEditCount > 0) {
        setSyncConflict(true);
        return;
      }
      setPullingPptx(true);
      if (!silent) setPptxSyncMsg('');
      try {
        const res = await fetch('/api/pptx-sync/pull', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slidesUrl: data.slides_url || '' }),
          cache: 'no-store',
        });
        if (res.ok) {
          const body = await res.json().catch(() => ({}));
          if (body?.revision) lastSeenRevisionRef.current = body.revision;
        }
        const nextManifest = await fetch(`${DECK_MANIFEST_URL}?v=${Date.now()}`, { cache: 'no-store' }).then((r) =>
          r.json()
        );
        setDeckManifest(nextManifest);
        setData((prev) => ({
          ...prev,
          deck_slide_edits: {},
          deck_slide_notes: {},
          deck_slide_order: [],
        }));
        setDirty(true);
        setSyncConflict(false);
        setDeckAssetVersion(Date.now());
        setEditingBlockId(null);
        const nowIso = new Date().toISOString();
        setPptxSyncMsg(`Pulled from SharePoint · ${formatTimeWithZone(nowIso)}`);
        emitFooterStatus('synced', 'Pulled latest presentation from SharePoint');
        void fetchSyncStatus();
      } catch (err) {
        if (!silent) {
          setPptxSyncMsg(err?.message || 'Pull from SharePoint failed');
          emitFooterStatus('error', err?.message || 'Pull from SharePoint failed');
        }
      } finally {
        setPullingPptx(false);
      }
    },
    [
      pullingPptx,
      syncingPptx,
      pendingPptxEditCount,
      data.slides_url,
      emitFooterStatus,
      fetchSyncStatus,
    ]
  );

  const handleSyncEditsToPptx = useCallback(async () => {
    if (pendingPptxEditCount === 0 || syncingPptx) return;
    setSyncingPptx(true);
    setPptxSyncMsg('');
    try {
      const orderedOrigIndices = orderedAllDeckSlides.map((s) => s.index);
      const res = await fetch('/api/pptx-sync/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editsBySlide: data.deck_slide_edits || {},
          notesBySlide: data.deck_slide_notes || {},
          slideOrder: isCustomDeckOrder ? orderedOrigIndices : [],
          deleteHiddenSlides: [],
          slidesUrl: data.slides_url || '',
        }),
      });
      if (!res.ok) {
        if (res.status === 404 || res.status === 405) {
          setPptxSyncMsg('Saved in CloudBaud Spoke (live in editor & presentation)');
          return;
        }
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error || `HTTP ${res.status}`);
      }
      const resBody = await res.json().catch(() => ({}));
      if (resBody?.revision) lastSeenRevisionRef.current = resBody.revision;
      if (resBody?.mode === 'cloud-ooxml' && !resBody?.syncedToSharePoint) {
        setPptxSyncMsg(resBody.message || 'Saved in CloudBaud Spoke');
        emitFooterStatus('synced', 'Saved live changes in CloudBaud Spoke');
        return;
      }
      const nextManifest = await fetch(`${DECK_MANIFEST_URL}?v=${Date.now()}`, { cache: 'no-store' }).then((r) =>
        r.json()
      );
      setDeckManifest(nextManifest);
      setData((prev) => {
        const prevHidden = Array.isArray(prev.deck_hidden_slides) ? prev.deck_hidden_slides : [];
        const remappedHidden =
          isCustomDeckOrder && orderedOrigIndices.length > 0
            ? prevHidden
                .map((origIdx) => {
                  const newPos = orderedOrigIndices.indexOf(origIdx);
                  return newPos >= 0 ? newPos + 1 : origIdx;
                })
                .filter((idx) => idx > 0)
            : prevHidden;
        return {
          ...prev,
          deck_slide_edits: {},
          deck_slide_notes: {},
          deck_slide_order: [],
          deck_hidden_slides: remappedHidden,
        };
      });
      setDirty(true);
      setSyncConflict(false);
      setDeckAssetVersion(Date.now());
      setEditingBlockId(null);
      const nowIso = resBody?.updatedAt || new Date().toISOString();
      setPptxSyncMsg(
        resBody?.syncedToSharePoint
          ? `Synced ⇄ SharePoint · ${formatTimeWithZone(nowIso)}`
          : `Synced to .pptx & PDF · ${formatTimeWithZone(nowIso)}`
      );
      emitFooterStatus(
        'synced',
        resBody?.syncedToSharePoint
          ? 'Pushed edits & slide order to SharePoint & PDF'
          : 'Synced slide edits & order to PowerPoint & PDF'
      );
      void fetchSyncStatus();
    } catch (err) {
      setPptxSyncMsg(err?.message || 'Saved in CloudBaud Spoke');
    } finally {
      setSyncingPptx(false);
    }
  }, [
    pendingPptxEditCount,
    syncingPptx,
    data.deck_slide_edits,
    data.deck_slide_notes,
    data.slides_url,
    isCustomDeckOrder,
    orderedAllDeckSlides,
    emitFooterStatus,
    fetchSyncStatus,
  ]);

  const handleDownloadPptx = useCallback(async () => {
    if (downloadingPptx || !deckManifest?.pptxUrl) return;
    setDownloadingPptx(true);
    setPptxSyncMsg('');
    try {
      const payload = {
        editsBySlide: data.deck_slide_edits || {},
        notesBySlide: data.deck_slide_notes || {},
        slideOrder: isCustomDeckOrder ? orderedAllDeckSlides.map((s) => s.index) : [],
        hiddenSlides: Array.isArray(data.deck_hidden_slides) ? data.deck_hidden_slides : [],
        slidesUrl: data.slides_url || '',
      };
      let blob = null;
      const res = await fetch('/api/pptx-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
      if (res.ok) {
        blob = await res.blob();
      } else if (res.status === 404 || res.status === 405) {
        const fallbackRes = await fetch(`${deckManifest.pptxUrl}?v=${Date.now()}`, { cache: 'no-store' });
        if (!fallbackRes.ok) throw new Error(`HTTP ${fallbackRes.status}`);
        blob = await fallbackRes.blob();
      } else {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error || `HTTP ${res.status}`);
      }
      const filename = deckManifest.filename || 'Seattle Technical BYOC Bootcamps - IT Alignment Briefing.pptx';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      emitFooterStatus('synced', 'Downloaded latest .pptx deck');
    } catch (err) {
      setPptxSyncMsg(err?.message || 'Failed to export .pptx');
      emitFooterStatus('error', err?.message || 'Failed to export .pptx');
    } finally {
      setDownloadingPptx(false);
    }
  }, [
    downloadingPptx,
    deckManifest?.pptxUrl,
    deckManifest?.filename,
    data.deck_slide_edits,
    data.deck_slide_notes,
    data.deck_hidden_slides,
    data.slides_url,
    isCustomDeckOrder,
    orderedAllDeckSlides,
    emitFooterStatus,
  ]);

  useEffect(() => {
    if (activeTab !== 'deck') return undefined;
    void fetchSyncStatus();
    const onFocusOrVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void fetchSyncStatus();
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [activeTab, fetchSyncStatus]);

  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) return undefined;
    const onDeckSynced = (payload) => {
      if (!payload || !payload.revision || payload.revision <= lastSeenRevisionRef.current) return;
      lastSeenRevisionRef.current = payload.revision;
      if (payload.direction === 'pull') {
        if (pendingPptxEditCount > 0 || editingBlockId) {
          setSyncConflict(true);
          return;
        }
        fetch(`${DECK_MANIFEST_URL}?v=${Date.now()}`, { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((nextManifest) => {
            if (!nextManifest) return;
            setDeckManifest(nextManifest);
            setDeckAssetVersion(Date.now());
            const ts = payload.updatedAt || new Date().toISOString();
            setPptxSyncMsg(`Pulled from SharePoint · ${formatTimeWithZone(ts)}`);
            emitFooterStatus('synced', 'Auto-pulled SharePoint presentation update');
            void fetchSyncStatus();
          })
          .catch(() => {});
      } else {
        void fetchSyncStatus();
      }
    };
    hot.on('sc-deck-synced', onDeckSynced);
    return () => {
      hot.off?.('sc-deck-synced', onDeckSynced);
    };
  }, [pendingPptxEditCount, editingBlockId, emitFooterStatus, fetchSyncStatus]);

  useEffect(() => {
    if (
      !autoSyncSharePoint ||
      syncStatus?.mode !== 'onedrive-bridge' ||
      pendingPptxEditCount <= 0 ||
      Boolean(editingBlockId) ||
      syncingPptx ||
      pullingPptx ||
      syncConflict
    ) {
      return undefined;
    }
    if (autoPushTimerRef.current) clearTimeout(autoPushTimerRef.current);
    autoPushTimerRef.current = setTimeout(() => {
      void handleSyncEditsToPptx();
    }, 2500);
    return () => {
      if (autoPushTimerRef.current) clearTimeout(autoPushTimerRef.current);
    };
  }, [
    autoSyncSharePoint,
    syncStatus?.mode,
    pendingPptxEditCount,
    editingBlockId,
    syncingPptx,
    pullingPptx,
    syncConflict,
    handleSyncEditsToPptx,
  ]);

  useEffect(() => {
    setEditingBlockId(null);
  }, [safeDeckIdx, activeTab]);

  const exitDeckPresentation = useCallback(() => {
    setDeckPresenting(false);
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const toggleDeckFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      (deckPresentRef.current || deckStageRef.current)?.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const wakeDeckHud = useCallback(() => {
    setDeckHudVisible(true);
    if (deckHudTimerRef.current) clearTimeout(deckHudTimerRef.current);
    deckHudTimerRef.current = setTimeout(() => setDeckHudVisible(false), 2500);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onFsChange = () => {
      setIsDeckFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!deckPresenting) {
      if (deckHudTimerRef.current) clearTimeout(deckHudTimerRef.current);
      setDeckHudVisible(true);
      return undefined;
    }
    wakeDeckHud();
    return () => {
      if (deckHudTimerRef.current) clearTimeout(deckHudTimerRef.current);
    };
  }, [deckPresenting, wakeDeckHud]);

  useEffect(() => {
    if (activeTab !== 'deck' || deckSlides.length === 0) return undefined;
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) {
        if (deckPresenting && e.key === 'Escape') {
          e.preventDefault();
          exitDeckPresentation();
        }
        return;
      }

      if (!deckPresenting) {
        if (e.key === 'F5') {
          e.preventDefault();
          setDeckPresenting(true);
          return;
        }
        if (deckViewMode !== 'slides') return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setDeckSlideIdx((i) => Math.max(0, i - 1));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setDeckSlideIdx((i) => Math.min(deckSlides.length - 1, i + 1));
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        exitDeckPresentation();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setDeckSlideIdx((i) => Math.min(deckSlides.length - 1, i + 1));
        wakeDeckHud();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setDeckSlideIdx((i) => Math.max(0, i - 1));
        wakeDeckHud();
      } else if (e.key === 'Home') {
        e.preventDefault();
        setDeckSlideIdx(0);
        wakeDeckHud();
      } else if (e.key === 'End') {
        e.preventDefault();
        setDeckSlideIdx(deckSlides.length - 1);
        wakeDeckHud();
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setShowPresenterNotes((v) => !v);
        wakeDeckHud();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleDeckFullscreen();
        wakeDeckHud();
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [activeTab, deckViewMode, deckSlides.length, deckPresenting, exitDeckPresentation, toggleDeckFullscreen, wakeDeckHud]);

  const persistDocument = useCallback(
    async (nextData = data) => {
      setSaving(true);
      setError('');
      try {
        const payload = {
          ...nextData,
          workspace_slug: workspaceSlug,
          section: 'it-alignment',
          kind: 'workspace_document',
        };
        const titleName = `Seattle Colleges IT Alignment Brief — ${nextData.meeting_date || '2026-12-15'}`;
        let saved;
        if (docEntity?.id) {
          saved = await updateSpokeEntity(docEntity.id, 'workspace_document', payload, {
            name: titleName,
          });
        } else {
          saved = await saveSpokeEntity('workspace_document', payload, {
            slug: DOC_SLUG,
            name: titleName,
          });
        }
        if (saved?.id) setDocEntity(saved);
        setDirty(false);
        const nowIso = new Date().toISOString();
        setSyncedAt(nowIso);
        setStatusMsg(`Saved ${formatTimeWithZone(nowIso)}`);
        emitFooterStatus('synced', 'IT Alignment brief saved to CloudBaud Spoke');
      } catch (err) {
        setError(err?.message || 'Failed to save IT Alignment brief');
        emitFooterStatus('error', err?.message || 'Save failed');
      } finally {
        setSaving(false);
      }
    },
    [data, docEntity?.id, emitFooterStatus, workspaceSlug]
  );

  useEffect(() => {
    if (!autoSave || !dirty || !hydratedRef.current) return undefined;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void persistDocument(data);
    }, 900);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [autoSave, dirty, data, persistDocument]);

  const updateTopField = (field, value) => {
    setData((prev) => ({
      ...prev,
      [field]: value,
      ...(field === 'markdown_override' ? {} : { markdown_override: '' }),
    }));
    setDirty(true);
  };

  const updateRequestField = (reqKey, field, value) => {
    setData((prev) => {
      const nextReq = {
        ...prev.requests[reqKey],
        [field]: value,
      };
      if (reqKey === 'federation' && field === 'noncredit_student_policy' && Array.isArray(nextReq.risk_rows) && nextReq.risk_rows[0]) {
        const nextRisks = [...nextReq.risk_rows];
        nextRisks[0] = { ...nextRisks[0], mitigation: value };
        nextReq.risk_rows = nextRisks;
      }
      return {
        ...prev,
        markdown_override: '',
        requests: {
          ...prev.requests,
          [reqKey]: nextReq,
        },
      };
    });
    setDirty(true);
  };

  const updateMilestone = (index, field, value) => {
    setData((prev) => {
      const milestones = [...(prev.milestones || [])];
      if (!milestones[index]) return prev;
      milestones[index] = { ...milestones[index], [field]: value };
      return { ...prev, markdown_override: '', milestones };
    });
    setDirty(true);
  };

  const updatePatternRow = (index, field, value) => {
    setData((prev) => {
      const pattern_rows = [...(prev.requests.federation.pattern_rows || [])];
      if (!pattern_rows[index]) return prev;
      pattern_rows[index] = { ...pattern_rows[index], [field]: value };
      return {
        ...prev,
        markdown_override: '',
        requests: {
          ...prev.requests,
          federation: { ...prev.requests.federation, pattern_rows },
        },
      };
    });
    setDirty(true);
  };

  const updateRiskRow = (index, field, value) => {
    setData((prev) => {
      const risk_rows = [...(prev.requests.federation.risk_rows || [])];
      if (!risk_rows[index]) return prev;
      risk_rows[index] = { ...risk_rows[index], [field]: value };
      return {
        ...prev,
        markdown_override: '',
        requests: {
          ...prev.requests,
          federation: {
            ...prev.requests.federation,
            risk_rows,
            ...(index === 0 && field === 'mitigation' ? { noncredit_student_policy: value } : {}),
          },
        },
      };
    });
    setDirty(true);
  };

  const updateScopeField = (index, field, value) => {
    setData((prev) => {
      const scopes = [...(prev.requests.graph.scopes || [])];
      if (!scopes[index]) return prev;
      scopes[index] = { ...scopes[index], [field]: value };
      return {
        ...prev,
        markdown_override: '',
        requests: {
          ...prev.requests,
          graph: {
            ...prev.requests.graph,
            scopes,
          },
        },
      };
    });
    setDirty(true);
  };

  const updateScopeStatus = (index, nextStatus) => {
    updateScopeField(index, 'status', nextStatus);
  };

  const updatePhaseRow = (index, field, value) => {
    setData((prev) => {
      const phase_rows = [...(prev.requests.azure.phase_rows || [])];
      if (!phase_rows[index]) return prev;
      phase_rows[index] = { ...phase_rows[index], [field]: value };
      return {
        ...prev,
        markdown_override: '',
        requests: {
          ...prev.requests,
          azure: { ...prev.requests.azure, phase_rows },
        },
      };
    });
    setDirty(true);
  };

  const updateTrackRow = (index, field, value) => {
    setData((prev) => {
      const track_rows = [...(prev.requests.azure.track_rows || [])];
      if (!track_rows[index]) return prev;
      track_rows[index] = { ...track_rows[index], [field]: value };
      return {
        ...prev,
        markdown_override: '',
        requests: {
          ...prev.requests,
          azure: { ...prev.requests.azure, track_rows },
        },
      };
    });
    setDirty(true);
  };

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    const base = `/collaboration/${workspaceSlug}/engineering/program-overview/it-alignment`;
    const target = tabId === 'overview' ? `${base}/overview` : `${base}/${tabId}`;
    if (location.pathname !== target) {
      navigate(target);
    }
  };

  const handleSplitChange = useCallback((next) => {
    setSplitOrientation(next);
    try {
      localStorage.setItem(SPLIT_STORAGE_KEY, next);
    } catch {}
  }, []);

  const handleToggleSplit = useCallback(() => {
    const next =
      splitOrientation === 'vertical'
        ? 'horizontal'
        : splitOrientation === 'horizontal'
          ? 'none'
          : 'vertical';
    handleSplitChange(next);
  }, [splitOrientation, handleSplitChange]);

  const derivedMarkdownBrief = useMemo(() => buildMarkdownBrief(data), [data]);
  const activeMarkdown = data.markdown_override ? data.markdown_override : derivedMarkdownBrief;

  const handleMarkdownChange = (nextMd) => {
    setData((prev) => {
      const next = { ...prev, markdown_override: nextMd };
      const statusMatch = nextMd.match(/^- \*\*Status:\*\*\s*(.+)$/m);
      if (statusMatch?.[1]) next.status = statusMatch[1].trim();
      const ownerMatch = nextMd.match(/^- \*\*Owner:\*\*\s*(.+)$/m);
      if (ownerMatch?.[1]) next.owner = ownerMatch[1].trim();
      const attendeesMatch = nextMd.match(/^- \*\*Attendees:\*\*\s*(.+)$/m);
      if (attendeesMatch?.[1]) next.attendees = attendeesMatch[1].trim();
      const execMatch = nextMd.match(/## Executive Summary\r?\n([\s\S]*?)(?:\r?\n## |\s*$)/);
      if (execMatch) next.executive_notes = execMatch[1].trim();
      const stepsMatch = nextMd.match(/## Next Steps & Action Items\r?\n([\s\S]*)$/);
      if (stepsMatch) next.next_steps = stepsMatch[1].trim();
      return next;
    });
    setDirty(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      emitFooterStatus('synced', 'Copied IT Alignment Markdown brief');
    } catch {}
  };

  const handleDownloadWord = () => {
    const html = buildPrintDocumentHtml({ data, activeTab, packetMode: 'packet', syncedAt });
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sc-it-alignment-${data.meeting_date || '2026-12-15'}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadMd = () => {
    const blob = new Blob([activeMarkdown], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sc-it-alignment-${data.meeting_date || '2026-12-15'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    const html = buildPrintDocumentHtml({ data, activeTab, packetMode, syncedAt });
    const win = window.open('', '_blank', 'width=960,height=800');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 150);
  };

  const handleResetDefaults = () => {
    const fresh = createDefaultMeetingData();
    setData(fresh);
    setDirty(true);
    setStatusMsg('Restored default template (auto-saving)');
  };

  const ribbon = useMemo(() => {
    const base = buildStandardRibbon({
      onSave: () => void persistDocument(data),
      onExport: handlePrintPdf,
      onPrint: handlePrintPdf,
      onCopy: () => void handleCopy(),
      saving,
      canSave: true,
      split: splitOrientation,
      onSplitChange: handleSplitChange,
      swapped,
      onSwap: () => setSwapped((p) => !p),
      extraTabs: [
        {
          id: 'data',
          label: 'Data',
          groups: [
            {
              id: 'spoke-sync',
              label: 'CloudBaud Spoke',
              commands: [
                {
                  id: 'reload-spoke',
                  label: 'Reload from Spoke',
                  icon: RefreshCw,
                  onClick: () => void loadDocument(),
                },
                {
                  id: 'reset-template',
                  label: 'Reset to Seed Brief',
                  icon: RotateCcw,
                  onClick: handleResetDefaults,
                },
              ],
            },
          ],
        },
      ],
    });

    const filteredTabs = base.tabs.map((tab) => {
      if (tab.id !== 'edit' || !autoSave) return tab;
      return {
        ...tab,
        groups: (tab.groups || []).filter((g) => g.id !== 'save'),
      };
    });

    const filteredFileMenu = base.fileMenu.filter((cmd) => !autoSave || cmd.id !== 'save');
    return { fileMenu: filteredFileMenu, tabs: filteredTabs };
  }, [autoSave, data, handleSplitChange, loadDocument, persistDocument, saving, splitOrientation, swapped]);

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
                className="rounded border p-2 text-xs space-y-1 leading-snug"
                style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <div className="font-semibold flex items-center justify-between gap-2">
                  <span>{docEntity?.id ? 'Saved in CloudBaud Spoke' : 'Seeded Draft'}</span>
                  <span className="font-mono text-xs" style={{ color: 'var(--accent)' }}>
                    {workspaceSlug}
                  </span>
                </div>
                <div className="font-mono text-xs break-all" style={{ color: 'var(--text-muted)' }}>
                  saas.entities (workspace_document) · {DOC_SLUG}
                </div>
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
    ],
    [docEntity?.id, ribbon.fileMenu, workspaceSlug]
  );

  const fieldStyle = {
    background: 'var(--bg-elevated)',
    borderColor: 'var(--border)',
    color: 'var(--text-primary)',
  };

  const fed = data.requests.federation;
  const graph = data.requests.graph;
  const az = data.requests.azure;

  const approvedScopeCount = (graph.scopes || []).filter((s) => s.status === 'Approved').length;
  const requestedScopeCount = (graph.scopes || []).filter((s) => s.status === 'Requested').length;

  const leftPane = (
    <div className="h-full flex flex-col overflow-hidden" style={{ background: 'var(--bg-surface)' }}>
      {/* Compact Header Strip */}
      <div
        className="h-8 px-2.5 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            Seattle Colleges IT Alignment Prep
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {statusMsg && (
            <span className="text-xs font-mono hidden xl:inline" style={{ color: 'var(--text-muted)' }}>
              {saving ? 'Saving...' : statusMsg}
            </span>
          )}
          {!autoSave && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void persistDocument(data)}
              className="h-6 px-2 rounded border text-xs flex items-center gap-1 font-medium cursor-pointer disabled:opacity-50"
              style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              <Save className="w-3 h-3" />
              <span>{saving ? 'Saving...' : 'Save'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Reorderable 4-Tab Bar */}
      <div
        className="px-2 py-1 border-b flex items-center gap-1 overflow-x-auto shrink-0"
        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
      >
        {orderedTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          const dragProps = getTabDragProps(tab.id);
          return (
            <button
              key={tab.id}
              type="button"
              {...dragProps}
              onClick={() => handleSelectTab(tab.id)}
              className="h-6 px-2 rounded border text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              style={{
                background: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                borderColor: dragOverId === tab.id || active ? 'var(--accent)' : 'var(--border)',
                color: active ? 'var(--accent)' : 'var(--text-primary)',
                fontWeight: active ? 600 : 500,
              }}
            >
              <GripVertical className="w-2.5 h-2.5 opacity-50" />
              <Icon className="w-3 h-3" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div
          className="px-2.5 py-1.5 border-b text-xs select-text shrink-0"
          style={{ borderColor: 'var(--status-error)', color: 'var(--status-error)', background: 'var(--bg-surface)' }}
        >
          {error}
        </div>
      )}

      {/* Dense Form Body / Deck Outline */}
      {activeTab === 'deck' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
          <div
            className="p-3 border-b space-y-2 shrink-0"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                  {deckManifest?.title || 'Seattle Technical BYOC Bootcamps — IT Alignment Briefing'}
                </div>
                <div style={{ color: 'var(--text-muted)' }}>
                  {deckSlides.length.toLocaleString()} slides · PowerPoint export + speaker notes
                </div>
              </div>
              <span
                className="px-1.5 py-0.5 rounded border font-mono shrink-0"
                style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
              >
                .pptx
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={deckSlides.length === 0}
                onClick={() => setDeckPresenting(true)}
                title="Enter Presentation Mode (F5)"
                className="h-6 px-2.5 rounded border flex items-center gap-1 font-medium cursor-pointer disabled:opacity-50"
                style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
              >
                <Play className="w-3 h-3" />
                <span>Present</span>
              </button>
              {deckManifest?.pptxUrl && (
                <button
                  type="button"
                  disabled={downloadingPptx}
                  onClick={() => void handleDownloadPptx()}
                  className="h-6 px-2 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <Download className="w-3 h-3" />
                  <span>{downloadingPptx ? 'Exporting .pptx...' : 'Download .pptx'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={pullingPptx || syncingPptx}
                onClick={() => void handlePullFromSharePoint()}
                title="Pull latest slides and edits from SharePoint / OneDrive"
                className="h-6 px-2 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50"
                style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <RefreshCw className={`w-3 h-3 ${pullingPptx ? 'animate-spin' : ''}`} />
                <span>{pullingPptx ? 'Pulling...' : 'Pull'}</span>
              </button>
              {deckManifest?.pdfUrl && (
                <a
                  href={`${deckManifest.pdfUrl}?v=${deckAssetVersion}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-6 px-2 rounded border flex items-center gap-1"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open PDF</span>
                </a>
              )}
            </div>
          </div>

          {deckError && (
            <div
              className="px-3 py-2 border-b select-text shrink-0"
              style={{ borderColor: 'var(--status-error)', color: 'var(--status-error)', background: 'var(--bg-surface)' }}
            >
              {deckError}
            </div>
          )}

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div
              className="px-3 py-1.5 border-b font-semibold flex items-center justify-between gap-2 shrink-0"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <span>Slide Outline ({deckSlides.length.toLocaleString()})</span>
              {isCustomDeckOrder ? (
                <button
                  type="button"
                  onClick={resetDeckSlideOrder}
                  className="h-5 px-1.5 rounded border text-xs font-normal flex items-center gap-1 cursor-pointer"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                  title="Restore original PowerPoint slide order"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Reset Order</span>
                </button>
              ) : (
                <span className="font-normal text-xs" style={{ color: 'var(--text-muted)' }}>
                  Drag to reorder
                </span>
              )}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto divide-y" style={{ borderColor: 'var(--border)' }}>
              {deckLoading && deckSlides.length === 0 ? (
                <div className="px-3 py-3" style={{ color: 'var(--text-muted)' }}>
                  Loading slide outline...
                </div>
              ) : (
                deckSlides.map((s, idx) => {
                  const active = idx === safeDeckIdx;
                  const isDragging = draggingSlideIdx === idx;
                  const isDragOver = dragOverSlideIdx === idx && draggingSlideIdx !== null && draggingSlideIdx !== idx;
                  return (
                    <div
                      key={s.index}
                      role="button"
                      tabIndex={0}
                      draggable
                      onDragStart={(e) => {
                        setDraggingSlideIdx(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverSlideIdx !== idx) setDragOverSlideIdx(idx);
                      }}
                      onDragLeave={() => {
                        if (dragOverSlideIdx === idx) setDragOverSlideIdx(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const fromRaw = e.dataTransfer.getData('text/plain');
                        const fromIdx = draggingSlideIdx !== null ? draggingSlideIdx : Number(fromRaw);
                        setDraggingSlideIdx(null);
                        setDragOverSlideIdx(null);
                        if (!Number.isNaN(fromIdx)) {
                          moveDeckSlide(fromIdx, idx);
                        }
                      }}
                      onDragEnd={() => {
                        setDraggingSlideIdx(null);
                        setDragOverSlideIdx(null);
                      }}
                      onClick={() => {
                        setDeckSlideIdx(idx);
                        setDeckViewMode('slides');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDeckSlideIdx(idx);
                          setDeckViewMode('slides');
                        }
                      }}
                      className={`w-full px-2.5 py-2 text-left flex items-center gap-1.5 cursor-pointer select-none ${
                        isDragging ? 'opacity-50' : ''
                      }`}
                      style={{
                        background: active ? 'var(--accent-soft)' : 'transparent',
                        color: active ? 'var(--accent)' : 'var(--text-primary)',
                        boxShadow: isDragOver ? 'inset 0 2px 0 var(--accent)' : undefined,
                      }}
                    >
                      <GripVertical
                        className="w-3 h-3 opacity-50 shrink-0 cursor-grab"
                        style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
                      />
                      <span
                        className="font-mono w-5 shrink-0 font-semibold"
                        style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate font-medium flex-1 min-w-0">{s.title || `Slide ${s.index}`}</span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveDeckSlide(idx, idx - 1);
                          }}
                          className="h-5 w-5 rounded border flex items-center justify-center cursor-pointer disabled:opacity-30"
                          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                          title="Move slide up"
                          aria-label={`Move slide ${idx + 1} up`}
                        >
                          <ArrowUp className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === deckSlides.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveDeckSlide(idx, idx + 1);
                          }}
                          className="h-5 w-5 rounded border flex items-center justify-center cursor-pointer disabled:opacity-30"
                          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                          title="Move slide down"
                          aria-label={`Move slide ${idx + 1} down`}
                        >
                          <ArrowDown className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deckSlides.length <= 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeDeckSlide(s.index);
                          }}
                          className="h-5 w-5 rounded border flex items-center justify-center cursor-pointer disabled:opacity-30"
                          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--status-error)' }}
                          title="Remove slide from deck"
                          aria-label={`Remove slide ${idx + 1}`}
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {removedDeckSlides.length > 0 && (
              <div className="border-t shrink-0" style={{ borderColor: 'var(--border)' }}>
                <div
                  className="px-3 py-1.5 flex items-center justify-between gap-2"
                  style={{ background: 'var(--bg-secondary)' }}
                >
                  <button
                    type="button"
                    onClick={() => setShowRemovedSlides((v) => !v)}
                    className="text-xs font-medium cursor-pointer flex items-center gap-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <span>
                      {showRemovedSlides ? '▾' : '▸'} Removed Slides ({removedDeckSlides.length.toLocaleString()})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={restoreAllDeckSlides}
                    className="h-5 px-1.5 rounded border text-xs flex items-center gap-1 cursor-pointer"
                    style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                    title="Restore all removed slides"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Restore All</span>
                  </button>
                </div>
                {showRemovedSlides && (
                  <div className="max-h-32 overflow-y-auto divide-y border-t" style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}>
                    {removedDeckSlides.map((rs) => (
                      <div key={rs.index} className="px-3 py-1.5 flex items-center justify-between gap-2">
                        <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                          {rs.title || `Slide ${rs.index}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => restoreDeckSlide(rs.index)}
                          className="h-5 px-1.5 rounded border text-xs shrink-0 cursor-pointer"
                          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--accent)' }}
                        >
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="border-t shrink-0 max-h-56 flex flex-col overflow-hidden" style={{ borderColor: 'var(--border)' }}>
              <div
                className="px-3 py-1.5 border-b font-semibold flex items-center justify-between shrink-0"
                style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <span>Speaker Notes (Slide {(safeDeckIdx + 1).toLocaleString()})</span>
                <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                  Inline Editable
                </span>
              </div>
              <textarea
                rows={4}
                disabled={!activeDeckSlide}
                value={activeDeckSlide ? getEffectiveSlideNotes(activeDeckSlide) : ''}
                onChange={(e) => activeDeckSlide && updateDeckSlideNotes(activeDeckSlide.index, e.target.value)}
                placeholder="Click to add or edit speaker notes for this slide..."
                aria-label={`Speaker notes for slide ${safeDeckIdx + 1}`}
                className="w-full p-3 border-0 outline-none resize-none text-xs leading-relaxed"
                style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
              />
            </div>
          </div>
        </div>
      ) : (
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-xs">
        {/* Compact Metadata Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
              Meeting Date
            </span>
            <input
              type="date"
              value={data.meeting_date || ''}
              onChange={(e) => updateTopField('meeting_date', e.target.value)}
              className="w-full h-7 px-2 rounded border text-xs font-mono"
              style={fieldStyle}
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
              Brief Status
            </span>
            <select
              value={data.status || 'In Review'}
              onChange={(e) => updateTopField('status', e.target.value)}
              className="w-full h-7 px-2 rounded border text-xs"
              style={fieldStyle}
            >
              {DOC_STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
              Leads
            </span>
            <input
              type="text"
              value={data.owner || ''}
              onChange={(e) => updateTopField('owner', e.target.value)}
              className="w-full h-7 px-2 rounded border text-xs"
              style={fieldStyle}
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
            Attendees
          </span>
          <input
            type="text"
            value={data.attendees || ''}
            onChange={(e) => updateTopField('attendees', e.target.value)}
            className="w-full h-7 px-2 rounded border text-xs"
            style={fieldStyle}
          />
        </label>

        <label className="block space-y-1">
          <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
            Cloud Deck URL (SharePoint / PowerPoint Online or Google Slides)
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="url"
              value={data.slides_url || ''}
              onChange={(e) => updateTopField('slides_url', e.target.value)}
              placeholder="https://scedu-my.sharepoint.com/..."
              className="flex-1 h-7 px-2 rounded border text-xs font-mono"
              style={fieldStyle}
            />
            {data.slides_url && (
              <a
                href={data.slides_url}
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

        {activeTab === 'overview' && (
          <div className="space-y-3">
            <div className="border rounded overflow-hidden" style={{ borderColor: 'var(--border)' }}>
              <div
                className="px-2.5 py-1.5 border-b font-semibold"
                style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                3-Request Decision Tracker
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {[
                  { key: 'federation', obj: fed },
                  { key: 'graph', obj: graph },
                  { key: 'azure', obj: az },
                ].map(({ key, obj }) => (
                  <div key={key} className="p-2 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-5 font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {obj.title}
                    </div>
                    <select
                      value={obj.status}
                      onChange={(e) => updateRequestField(key, 'status', e.target.value)}
                      className="sm:col-span-3 h-7 px-1.5 rounded border text-xs"
                      style={fieldStyle}
                    >
                      {REQUEST_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={obj.it_owner || ''}
                      onChange={(e) => updateRequestField(key, 'it_owner', e.target.value)}
                      placeholder="SC IT Owner"
                      className="sm:col-span-2 h-7 px-1.5 rounded border text-xs"
                      style={fieldStyle}
                    />
                    <input
                      type="date"
                      value={obj.target_date || ''}
                      onChange={(e) => updateRequestField(key, 'target_date', e.target.value)}
                      className="sm:col-span-2 h-7 px-1.5 rounded border text-xs font-mono"
                      style={fieldStyle}
                    />
                  </div>
                ))}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Executive Framing &amp; Live Meeting Notes
              </span>
              <textarea
                rows={4}
                value={data.executive_notes || ''}
                onChange={(e) => updateTopField('executive_notes', e.target.value)}
                className="w-full p-2 rounded border text-xs leading-relaxed"
                style={fieldStyle}
              />
            </label>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Action Items &amp; Next Steps
              </span>
              <textarea
                rows={5}
                value={data.next_steps || ''}
                onChange={(e) => updateTopField('next_steps', e.target.value)}
                className="w-full p-2 rounded border text-xs leading-relaxed font-mono"
                style={fieldStyle}
              />
            </label>
          </div>
        )}

        {activeTab === 'federation' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Request 1 Status
                </span>
                <select
                  value={fed.status}
                  onChange={(e) => updateRequestField('federation', 'status', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldStyle}
                >
                  {REQUEST_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Preferred Architecture Pattern
                </span>
                <select
                  value={fed.recommended_option}
                  onChange={(e) => updateRequestField('federation', 'recommended_option', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldStyle}
                >
                  {FEDERATION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  SC Tenant Domain
                </span>
                <input
                  type="text"
                  value={fed.tenant_domain || ''}
                  onChange={(e) => updateRequestField('federation', 'tenant_domain', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  SeaTec Callback URI
                </span>
                <input
                  type="text"
                  value={fed.seatec_redirect_uri || ''}
                  onChange={(e) => updateRequestField('federation', 'seatec_redirect_uri', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  USJobs Callback URI
                </span>
                <input
                  type="text"
                  value={fed.usjobs_redirect_uri || ''}
                  onChange={(e) => updateRequestField('federation', 'usjobs_redirect_uri', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldStyle}
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Noncredit CE Student .edu Provisioning Policy
              </span>
              <textarea
                rows={3}
                value={fed.noncredit_student_policy || ''}
                onChange={(e) => updateRequestField('federation', 'noncredit_student_policy', e.target.value)}
                className="w-full p-2 rounded border text-xs leading-relaxed"
                style={fieldStyle}
              />
            </label>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                IT Meeting Notes &amp; Decisions (Federation)
              </span>
              <textarea
                rows={5}
                value={fed.notes || ''}
                onChange={(e) => updateRequestField('federation', 'notes', e.target.value)}
                className="w-full p-2 rounded border text-xs leading-relaxed"
                style={fieldStyle}
              />
            </label>
          </div>
        )}

        {activeTab === 'graph-api' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Request 2 Status
                </span>
                <select
                  value={graph.status}
                  onChange={(e) => updateRequestField('graph', 'status', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldStyle}
                >
                  {REQUEST_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Proxy Architecture
                </span>
                <input
                  type="text"
                  value={graph.proxy_architecture || ''}
                  onChange={(e) => updateRequestField('graph', 'proxy_architecture', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldStyle}
                />
              </label>
            </div>

            <div className="border rounded overflow-hidden" style={{ borderColor: 'var(--border)' }}>
              <div
                className="px-2.5 py-1.5 border-b flex items-center justify-between font-semibold"
                style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <span>Delegated Scope Approval Matrix ({(graph.scopes || []).length.toLocaleString()})</span>
                <span className="font-mono text-xs" style={{ color: 'var(--accent)' }}>
                  {approvedScopeCount.toLocaleString()} Approved · {requestedScopeCount.toLocaleString()} Requested
                </span>
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {(graph.scopes || []).map((sc, idx) => (
                  <div key={sc.scope} className="px-2.5 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                        {sc.scope}
                      </div>
                      <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                        {sc.tier} · {sc.apps} · {sc.consent}
                      </div>
                    </div>
                    <select
                      value={sc.status}
                      onChange={(e) => updateScopeStatus(idx, e.target.value)}
                      className="h-7 px-2 rounded border text-xs shrink-0"
                      style={fieldStyle}
                      aria-label={`Status for ${sc.scope}`}
                    >
                      {SCOPE_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                IT Meeting Notes &amp; Decisions (Graph API)
              </span>
              <textarea
                rows={4}
                value={graph.notes || ''}
                onChange={(e) => updateRequestField('graph', 'notes', e.target.value)}
                className="w-full p-2 rounded border text-xs leading-relaxed"
                style={fieldStyle}
              />
            </label>
          </div>
        )}

        {activeTab === 'azure-devtest' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Request 3 Status
                </span>
                <select
                  value={az.status}
                  onChange={(e) => updateRequestField('azure', 'status', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldStyle}
                >
                  {REQUEST_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Governance Model
                </span>
                <select
                  value={az.governance_option}
                  onChange={(e) => updateRequestField('azure', 'governance_option', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs"
                  style={fieldStyle}
                >
                  {AZURE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Phase A Dev/Test Subscription
                </span>
                <input
                  type="text"
                  value={az.dev_sub_name || ''}
                  onChange={(e) => updateRequestField('azure', 'dev_sub_name', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Management Group
                </span>
                <input
                  type="text"
                  value={az.management_group || ''}
                  onChange={(e) => updateRequestField('azure', 'management_group', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldStyle}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Allowed Regions
                </span>
                <input
                  type="text"
                  value={az.allowed_regions || ''}
                  onChange={(e) => updateRequestField('azure', 'allowed_regions', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Auto-Shutdown
                </span>
                <input
                  type="text"
                  value={az.auto_shutdown_time || ''}
                  onChange={(e) => updateRequestField('azure', 'auto_shutdown_time', e.target.value)}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Build Cap ($)
                </span>
                <input
                  type="number"
                  value={az.curriculum_build_budget_usd || 1500}
                  onChange={(e) => updateRequestField('azure', 'curriculum_build_budget_usd', Number(e.target.value))}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldStyle}
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Student Cap ($)
                </span>
                <input
                  type="number"
                  value={az.per_student_budget_usd || 250}
                  onChange={(e) => updateRequestField('azure', 'per_student_budget_usd', Number(e.target.value))}
                  className="w-full h-7 px-2 rounded border text-xs font-mono"
                  style={fieldStyle}
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                IT Meeting Notes &amp; Decisions (Azure Dev/Test)
              </span>
              <textarea
                rows={4}
                value={az.notes || ''}
                onChange={(e) => updateRequestField('azure', 'notes', e.target.value)}
                className="w-full p-2 rounded border text-xs leading-relaxed"
                style={fieldStyle}
              />
            </label>
          </div>
        )}
      </div>
      )}
    </div>
  );

  const showAllSlides = packetMode === 'packet';

  const articleStyle = {
    backgroundColor: '#ffffff',
    color: '#111827',
    colorScheme: 'light',
    borderColor: 'var(--border-strong)',
    fontFamily: "'Calibri', 'Segoe UI', system-ui, sans-serif",
    fontSize: '12.5px',
    lineHeight: 1.42,
  };

  const rightPane = activeTab === 'deck' ? (
    <div className="h-full flex flex-col overflow-hidden" style={{ background: 'var(--bg-secondary)' }}>
      {/* Single-Line Deck Viewer Toolbar */}
      <div
        className="h-8 px-2 border-b flex items-center justify-between gap-1.5 shrink-0 text-xs overflow-x-auto"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center rounded border overflow-hidden shrink-0" style={{ borderColor: 'var(--border)' }}>
            {[
              { id: 'slides', label: 'Slides (HD)', icon: Presentation },
              { id: 'pdf', label: 'PDF View', icon: FileText },
            ].map((m) => {
              const Icon = m.icon;
              const active = deckViewMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDeckViewMode(m.id)}
                  className="h-6 px-2 flex items-center gap-1 text-xs cursor-pointer whitespace-nowrap"
                  style={
                    active
                      ? { background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                      : { background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                  }
                >
                  <Icon className="w-3 h-3" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {deckViewMode === 'slides' && deckSlides.length > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={safeDeckIdx <= 0}
                onClick={() => setDeckSlideIdx((i) => Math.max(0, i - 1))}
                className="h-6 w-6 rounded border flex items-center justify-center cursor-pointer disabled:opacity-40"
                style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                aria-label="Previous slide"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 font-mono whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                Slide {(safeDeckIdx + 1).toLocaleString()} of {deckSlides.length.toLocaleString()}
              </span>
              <button
                type="button"
                disabled={safeDeckIdx >= deckSlides.length - 1}
                onClick={() => setDeckSlideIdx((i) => Math.min(deckSlides.length - 1, i + 1))}
                className="h-6 w-6 rounded border flex items-center justify-center cursor-pointer disabled:opacity-40"
                style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                aria-label="Next slide"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {syncStatus?.mode === 'onedrive-bridge' ? (
            <button
              type="button"
              onClick={() => setAutoSyncSharePoint((prev) => !prev)}
              title="SharePoint ⇄ CloudBaud live bridge active. Click to toggle automatic 2.5s outbound push."
              className="h-6 px-2 rounded border flex items-center gap-1 whitespace-nowrap cursor-pointer"
              style={{
                background: autoSyncSharePoint ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                borderColor: autoSyncSharePoint ? 'var(--accent)' : 'var(--border)',
                color: autoSyncSharePoint ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <Cloud className="w-3 h-3" />
              <span>{autoSyncSharePoint ? 'SharePoint ⇄ Live' : 'SharePoint Manual'}</span>
            </button>
          ) : syncStatus?.mode === 'cloud-ooxml' ? (
            <span
              className="h-6 px-2 rounded border flex items-center gap-1 whitespace-nowrap"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              title="Cloud Spoke + live OOXML export active"
            >
              <Cloud className="w-3 h-3" />
              <span>Cloud Sync</span>
            </span>
          ) : null}
          <button
            type="button"
            disabled={pullingPptx || syncingPptx}
            onClick={() => void handlePullFromSharePoint()}
            title="Pull latest slides and edits from SharePoint / OneDrive"
            className="h-6 px-2 rounded border flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <RefreshCw className={`w-3 h-3 ${pullingPptx ? 'animate-spin' : ''}`} />
            <span>{pullingPptx ? 'Pulling...' : 'Pull'}</span>
          </button>
          {pendingPptxEditCount > 0 ? (
            <button
              type="button"
              disabled={syncingPptx}
              onClick={() => void handleSyncEditsToPptx()}
              title={
                syncStatus?.mode === 'onedrive-bridge'
                  ? 'Push inline edits, speaker notes & slide order back to SharePoint / OneDrive'
                  : 'Write inline slide & speaker note edits back into .pptx and PDF'
              }
              className="h-6 px-2 rounded border flex items-center gap-1 font-medium cursor-pointer whitespace-nowrap disabled:opacity-50"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              <Save className="w-3 h-3" />
              <span>
                {syncingPptx
                  ? 'Syncing...'
                  : syncStatus?.mode === 'onedrive-bridge'
                    ? `Push to SharePoint (${pendingPptxEditCount})`
                    : `Sync to .pptx (${pendingPptxEditCount})`}
              </span>
            </button>
          ) : (
            <span className="px-1.5 hidden xl:inline whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
              {pptxSyncMsg || 'Click any text on slide to edit'}
            </span>
          )}
          {deckSlides.length > 0 && (
            <button
              type="button"
              onClick={() => setDeckPresenting(true)}
              title="Enter Presentation Mode (F5)"
              className="h-6 px-2.5 rounded border flex items-center gap-1 font-medium cursor-pointer whitespace-nowrap"
              style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              <Play className="w-3 h-3" />
              <span>Present</span>
            </button>
          )}
          {deckViewMode === 'slides' && (
            <button
              type="button"
              onClick={() => deckStageRef.current?.requestFullscreen?.()}
              className="h-6 px-2 rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <Maximize2 className="w-3 h-3" />
              <span>Fullscreen</span>
            </button>
          )}
          {deckManifest?.pdfUrl && (
            <a
              href={`${deckManifest.pdfUrl}?v=${deckAssetVersion}`}
              target="_blank"
              rel="noreferrer"
              className="h-6 px-2 rounded border flex items-center gap-1 whitespace-nowrap"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <ExternalLink className="w-3 h-3" />
              <span>Open PDF</span>
            </a>
          )}
          {deckManifest?.pptxUrl && (
            <button
              type="button"
              disabled={downloadingPptx}
              onClick={() => void handleDownloadPptx()}
              className="h-6 px-2 rounded border flex items-center gap-1 font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
              style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              <Download className="w-3 h-3" />
              <span>{downloadingPptx ? 'Exporting .pptx...' : 'Download .pptx'}</span>
            </button>
          )}
          {data.slides_url && (
            <a
              href={data.slides_url}
              target="_blank"
              rel="noreferrer"
              className="h-6 px-2 rounded border flex items-center gap-1 whitespace-nowrap"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <ExternalLink className="w-3 h-3" />
              <span>{cloudDeckLinkLabel}</span>
            </a>
          )}
        </div>
      </div>

      {/* Inline non-modal conflict banner when SharePoint changed during unsynced local edits */}
      {syncConflict && (
        <div
          className="px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--status-warn)',
            color: 'var(--text-primary)',
          }}
        >
          <span>
            SharePoint updated while you have {pendingPptxEditCount.toLocaleString()} unsynced local edit(s).
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handlePullFromSharePoint()}
              className="h-6 px-2 rounded border font-medium cursor-pointer"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              Pull SharePoint
            </button>
            <button
              type="button"
              onClick={() => void handleSyncEditsToPptx()}
              className="h-6 px-2 rounded border font-medium cursor-pointer"
              style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              Push My Edits
            </button>
            <button
              type="button"
              onClick={() => setSyncConflict(false)}
              className="h-6 w-6 rounded border flex items-center justify-center cursor-pointer"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
              aria-label="Dismiss sync notice"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Main Stage (Direct Inline Editor for Slides & PDF) */}
      <div
        ref={deckStageRef}
        className="flex-1 min-h-0 flex items-center justify-center overflow-hidden"
        style={{
          background: 'var(--bg-secondary)',
          ...(deckViewMode === 'slides' ? { padding: '12px', containerType: 'size' } : {}),
        }}
      >
        {deckViewMode === 'pdf' && deckManifest?.pdfUrl ? (
          <div className="w-full h-full flex min-h-0 overflow-hidden">
            <iframe
              src={`${deckManifest.pdfUrl}?v=${deckAssetVersion}`}
              title="IT Alignment Briefing PDF"
              className="flex-1 min-w-0 h-full border-0"
            />
            {activeDeckSlide && (
              <div
                className="w-80 shrink-0 border-l flex flex-col overflow-hidden text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
              >
                <div
                  className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
                  style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
                >
                  <span className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    Edit Slide {(safeDeckIdx + 1).toLocaleString()} Text
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={safeDeckIdx <= 0}
                      onClick={() => setDeckSlideIdx((i) => Math.max(0, i - 1))}
                      className="h-5 w-5 rounded border flex items-center justify-center cursor-pointer disabled:opacity-40"
                      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      aria-label="Previous slide"
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={safeDeckIdx >= deckSlides.length - 1}
                      onClick={() => setDeckSlideIdx((i) => Math.min(deckSlides.length - 1, i + 1))}
                      className="h-5 w-5 rounded border flex items-center justify-center cursor-pointer disabled:opacity-40"
                      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      aria-label="Next slide"
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
                  {(activeDeckSlide.editableBlocks || []).map((b) => {
                    const val = getEffectiveBlockText(activeDeckSlide.index, b);
                    const lines = Math.max(1, Math.min(5, val.split(/\r?\n/).length));
                    return (
                      <label key={b.id} className="block space-y-1">
                        <span className="block font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                          {b.kind === 'table_cell' ? `Cell R${b.row}·C${b.col}` : b.shapeName}
                        </span>
                        <textarea
                          rows={lines}
                          value={val}
                          onChange={(e) => updateDeckBlockText(activeDeckSlide.index, b.id, e.target.value)}
                          className="w-full p-1.5 rounded border text-xs leading-snug resize-y"
                          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        />
                      </label>
                    );
                  })}
                  <label className="block space-y-1 pt-1 border-t" style={{ borderColor: 'var(--border)' }}>
                    <span className="block font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Speaker Notes
                    </span>
                    <textarea
                      rows={4}
                      value={getEffectiveSlideNotes(activeDeckSlide)}
                      onChange={(e) => updateDeckSlideNotes(activeDeckSlide.index, e.target.value)}
                      className="w-full p-1.5 rounded border text-xs leading-relaxed resize-y"
                      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        ) : activeDeckSlide ? (
          <div
            className="relative rounded border overflow-hidden"
            style={{
              width: 'min(100cqw, calc(100cqh * 16 / 9))',
              height: 'min(100cqh, calc(100cqw * 9 / 16))',
              borderColor: 'var(--border)',
              background: 'var(--bg-surface)',
            }}
          >
            <img
              src={`${activeDeckSlide.imageUrl}?v=${deckAssetVersion}`}
              alt={`Slide ${activeDeckSlide.index}: ${activeDeckSlide.title}`}
              className="w-full h-full object-fill block select-none"
            />
            {(activeDeckSlide.editableBlocks || []).map((b) => {
              const isEditing = editingBlockId === b.id;
              const edited = isBlockEdited(activeDeckSlide.index, b);
              const val = getEffectiveBlockText(activeDeckSlide.index, b);
              const approxFont = `clamp(8px, ${(Number(b.fontSizePt || 11) * 0.095).toFixed(2)}cqw, ${Math.max(10, Math.round(Number(b.fontSizePt || 11) * 1.45))}px)`;
              const commonPos = {
                left: `${b.xPct}%`,
                top: `${b.yPct}%`,
                width: `${b.wPct}%`,
                height: `${b.hPct}%`,
              };

              if (isEditing) {
                return (
                  <textarea
                    key={b.id}
                    autoFocus
                    value={val}
                    onChange={(e) => updateDeckBlockText(activeDeckSlide.index, b.id, e.target.value)}
                    onBlur={() => setEditingBlockId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                        e.preventDefault();
                        setEditingBlockId(null);
                      }
                    }}
                    aria-label={`Edit ${b.shapeName}`}
                    className="absolute z-20 p-0.5 border-0 outline-none resize-none overflow-hidden leading-tight"
                    style={{
                      ...commonPos,
                      background: b.bgHex || '#ffffff',
                      color: b.colorHex || '#0f172a',
                      textAlign: b.align || 'left',
                      fontWeight: b.bold ? 700 : 400,
                      fontSize: approxFont,
                      boxShadow: '0 0 0 2px var(--accent)',
                    }}
                  />
                );
              }

              if (edited) {
                return (
                  <div
                    key={b.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setEditingBlockId(b.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setEditingBlockId(b.id);
                      }
                    }}
                    title="Click to edit slide text"
                    className="absolute z-10 p-0.5 cursor-text overflow-hidden whitespace-pre-wrap leading-tight hover:outline-1 hover:outline-dashed"
                    style={{
                      ...commonPos,
                      background: b.bgHex || '#ffffff',
                      color: b.colorHex || '#0f172a',
                      textAlign: b.align || 'left',
                      fontWeight: b.bold ? 700 : 400,
                      fontSize: approxFont,
                      outlineColor: 'var(--accent)',
                    }}
                  >
                    {val}
                  </div>
                );
              }

              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setEditingBlockId(b.id)}
                  title="Click to edit text directly on slide"
                  aria-label={`Edit ${b.shapeName}`}
                  className="absolute z-10 bg-transparent border-0 cursor-text transition-colors hover:bg-white/10 hover:outline-1 hover:outline-dashed"
                  style={{
                    ...commonPos,
                    outlineColor: 'var(--accent)',
                  }}
                />
              );
            })}
          </div>
        ) : (
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {deckLoading ? 'Loading presentation slides...' : deckError || 'No slides available.'}
          </div>
        )}
      </div>

      {/* Bottom Filmstrip Thumbnail Bar */}
      {deckViewMode === 'slides' && deckSlides.length > 0 && (
        <div
          className="px-2 py-1.5 border-t flex items-center gap-1.5 overflow-x-auto shrink-0"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          {deckSlides.map((s, idx) => {
            const active = idx === safeDeckIdx;
            return (
              <button
                key={s.index}
                type="button"
                onClick={() => setDeckSlideIdx(idx)}
                title={`Slide ${s.index}: ${s.title}`}
                className="h-12 aspect-video relative rounded border overflow-hidden shrink-0 cursor-pointer"
                style={{
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  borderWidth: active ? '2px' : '1px',
                  background: 'var(--bg-elevated)',
                }}
              >
                <img
                  src={`${s.imageUrl}?v=${deckAssetVersion}`}
                  alt={`Thumbnail ${s.index}`}
                  className="w-full h-full object-cover block"
                />
                <span
                  className="absolute bottom-0.5 left-0.5 px-1 rounded font-mono text-xs leading-tight"
                  style={{
                    background: active ? 'var(--accent)' : 'var(--bg-surface)',
                    color: active ? 'var(--bg-surface)' : 'var(--text-primary)',
                  }}
                >
                  {String(idx + 1).padStart(2, '0')}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  ) : (
    <div className="h-full flex flex-col overflow-hidden" style={{ background: 'var(--bg-secondary)' }}>
      {/* Single-Line Compact Toolbar */}
      <div
        className="h-8 px-2 border-b flex items-center justify-between gap-1.5 shrink-0 text-xs overflow-x-auto"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center rounded border overflow-hidden shrink-0" style={{ borderColor: 'var(--border)' }}>
            {[
              { id: 'slide', label: 'Active Slide', icon: Eye },
              { id: 'packet', label: 'Full 3-Request Packet', icon: FileText },
              { id: 'markdown', label: 'Markdown', icon: FileCode2 },
            ].map((m) => {
              const Icon = m.icon;
              const active = packetMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPacketMode(m.id)}
                  className="h-6 px-2 flex items-center gap-1 text-xs cursor-pointer whitespace-nowrap"
                  style={
                    active
                      ? { background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                      : { background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                  }
                >
                  <Icon className="w-3 h-3" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
          {packetMode === 'markdown' && Boolean(data.markdown_override) && (
            <button
              type="button"
              onClick={() => updateTopField('markdown_override', '')}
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
          {data.slides_url && (
            <a
              href={data.slides_url}
              target="_blank"
              rel="noreferrer"
              className="h-6 px-2 rounded border flex items-center gap-1 whitespace-nowrap font-medium"
              style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              <ExternalLink className="w-3 h-3" />
              <span>{cloudDeckLinkLabel}</span>
            </a>
          )}
          <Link
            to={`/collaboration/${workspaceSlug}/engineering/backlog/items`}
            className="h-6 px-2 rounded border flex items-center gap-1 whitespace-nowrap"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <ListChecks className="w-3 h-3" />
            <span>Backlog (5 IT Items)</span>
          </Link>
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
            onClick={handleDownloadMd}
            className="h-6 px-2 rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <Download className="w-3 h-3" />
            <span>.md</span>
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
            onClick={handlePrintPdf}
            className="h-6 px-2 rounded border flex items-center gap-1 font-medium cursor-pointer whitespace-nowrap"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            <Printer className="w-3 h-3" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {/* Presentation / Document Canvas (Directly Editable in Both Panes) */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {packetMode === 'markdown' ? (
          <textarea
            value={activeMarkdown}
            onChange={(e) => handleMarkdownChange(e.target.value)}
            aria-label="IT Alignment Brief Markdown Editor"
            className="flex-1 w-full h-full p-4 resize-none border-0 outline-none font-mono text-xs leading-relaxed"
            style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
          />
        ) : (
          <div className="flex-1 overflow-y-auto p-2.5 space-y-4" style={{ background: 'var(--bg-secondary)' }}>
            {loading && (
              <div className="text-xs px-2 py-1" style={{ color: 'var(--text-muted)' }}>
                Loading Seattle Colleges IT alignment brief...
              </div>
            )}

            {/* SLIDE 0: AGENDA & EXECUTIVE CONTEXT */}
            {(showAllSlides || activeTab === 'overview') && (
              <article className="mx-auto w-full max-w-215 p-5 border space-y-3" style={articleStyle}>
                <div
                  className="flex flex-wrap items-end justify-between gap-2 pb-2"
                  style={{ borderBottom: '2px solid #0f172a' }}
                >
                  <div className="flex-1 min-w-65 space-y-0.5">
                    <PaperInput
                      value={data.header_org || ''}
                      onChange={(v) => updateTopField('header_org', v)}
                      className="w-full text-sm font-bold"
                      style={{ color: '#0f172a' }}
                      ariaLabel="Header organization"
                    />
                    <div className="flex flex-wrap items-center gap-1 text-xs" style={{ color: '#475569' }}>
                      <PaperInput
                        value={data.header_subtitle || ''}
                        onChange={(v) => updateTopField('header_subtitle', v)}
                        autoSize
                        className="text-xs"
                        style={{ color: '#475569' }}
                        ariaLabel="Header subtitle"
                      />
                      <span>(</span>
                      <PaperInput
                        value={data.meeting_date || ''}
                        onChange={(v) => updateTopField('meeting_date', v)}
                        autoSize
                        className="text-xs font-mono"
                        style={{ color: '#475569' }}
                        ariaLabel="Meeting date (document header)"
                      />
                      <span>)</span>
                    </div>
                  </div>
                  <div className="text-right text-xs space-y-0.5 shrink-0" style={{ color: '#475569' }}>
                    <div className="flex items-center justify-end gap-1">
                      <strong>Status:</strong>
                      <PaperSelect
                        value={data.status || 'In Review'}
                        onChange={(v) => updateTopField('status', v)}
                        options={DOC_STATUS_OPTIONS}
                        className="text-xs font-bold"
                        style={{ color: '#0f172a' }}
                        ariaLabel="Brief status (document header)"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-1">
                      <strong>Target Launch:</strong>
                      <PaperInput
                        value={data.target_launch || ''}
                        onChange={(v) => updateTopField('target_launch', v)}
                        autoSize
                        className="text-xs"
                        style={{ color: '#475569' }}
                        ariaLabel="Target launch"
                      />
                    </div>
                  </div>
                </div>

                <div
                  className="px-3 py-2 text-xs space-y-1"
                  style={{ borderLeft: '3px solid #0284c7', backgroundColor: '#f8fafc', color: '#1e293b' }}
                >
                  <div className="font-bold" style={{ color: '#0f172a' }}>
                    Zero-Custody Curriculum · 100% Seattle Colleges Data Sovereignty (Editable Summary)
                  </div>
                  <PaperTextarea
                    rows={3}
                    value={data.executive_notes || ''}
                    onChange={(v) => updateTopField('executive_notes', v)}
                    style={{ color: '#1e293b' }}
                    ariaLabel="Executive framing & sovereignty notes (right pane)"
                  />
                </div>

                <h2 className="text-sm font-bold pb-1" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                  Tomorrow&apos;s Agenda — 3 Specific Requests &amp; Decision Status
                </h2>
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="px-2 py-1.5 text-left font-bold" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', width: '24%' }}>
                        Request
                      </th>
                      <th className="px-2 py-1.5 text-left font-bold" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', width: '14%' }}>
                        Status
                      </th>
                      <th className="px-2 py-1.5 text-left font-bold" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', width: '17%' }}>
                        SC IT Owner
                      </th>
                      <th className="px-2 py-1.5 text-left font-bold" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', width: '12%' }}>
                        Target
                      </th>
                      <th className="px-2 py-1.5 text-left font-bold" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a' }}>
                        Specific Ask &amp; Outcome Needed
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { key: 'federation', obj: fed },
                      { key: 'graph', obj: graph },
                      { key: 'azure', obj: az },
                    ].map(({ key, obj }) => (
                      <tr key={key}>
                        <td className="px-1.5 py-1 font-semibold align-top" style={{ border: '1px solid #cbd5e1' }}>
                          <PaperTextarea
                            rows={2}
                            value={obj.title || ''}
                            onChange={(v) => updateRequestField(key, 'title', v)}
                            style={{ color: '#0f172a', fontWeight: 600 }}
                            ariaLabel={`${obj.title} title`}
                          />
                        </td>
                        <td className="px-1.5 py-1 align-top font-semibold" style={{ border: '1px solid #cbd5e1', color: '#0369a1' }}>
                          <PaperSelect
                            value={obj.status}
                            onChange={(v) => updateRequestField(key, 'status', v)}
                            options={REQUEST_STATUS_OPTIONS}
                            className="w-full text-xs font-semibold"
                            style={{ color: '#0369a1' }}
                            ariaLabel={`${obj.title} status`}
                          />
                        </td>
                        <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                          <PaperTextarea
                            rows={2}
                            value={obj.it_owner || ''}
                            onChange={(v) => updateRequestField(key, 'it_owner', v)}
                            style={{ color: '#111827' }}
                            ariaLabel={`${obj.title} SC IT owner`}
                          />
                        </td>
                        <td className="px-1.5 py-1 align-top font-mono" style={{ border: '1px solid #cbd5e1' }}>
                          <PaperInput
                            value={obj.target_date || ''}
                            onChange={(v) => updateRequestField(key, 'target_date', v)}
                            className="w-full font-mono text-xs"
                            style={{ color: '#111827' }}
                            ariaLabel={`${obj.title} target date`}
                          />
                        </td>
                        <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                          <PaperTextarea
                            rows={2}
                            value={obj.ask_summary || ''}
                            onChange={(v) => updateRequestField(key, 'ask_summary', v)}
                            style={{ color: '#1f2937' }}
                            ariaLabel={`${obj.title} specific ask`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <h2 className="text-sm font-bold pb-1" style={{ color: '#0f172a', borderBottom: '1px solid #cbd5e1' }}>
                  Sprint 0 → Cohort 1 IT Critical Path
                </h2>
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', width: '24%' }}>Date / Sprint</th>
                      <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>IT &amp; Platform Milestone</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.milestones || []).map((m, idx) => (
                      <tr key={idx}>
                        <td className="px-1.5 py-1 font-mono align-top" style={{ border: '1px solid #cbd5e1' }}>
                          <PaperInput
                            value={m.date || ''}
                            onChange={(v) => updateMilestone(idx, 'date', v)}
                            className="w-full font-mono text-xs"
                            style={{ color: '#0f172a' }}
                            ariaLabel={`Milestone ${idx + 1} date`}
                          />
                        </td>
                        <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                          <PaperTextarea
                            rows={1}
                            value={m.detail || ''}
                            onChange={(v) => updateMilestone(idx, 'detail', v)}
                            style={{ color: '#1f2937' }}
                            ariaLabel={`Milestone ${idx + 1} detail`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="p-2.5 rounded border text-xs" style={{ borderColor: '#cbd5e1', backgroundColor: '#f8fafc' }}>
                  <div className="font-bold mb-1" style={{ color: '#0f172a' }}>Live Notes &amp; Next Steps</div>
                  <PaperTextarea
                    rows={4}
                    value={data.next_steps || ''}
                    onChange={(v) => updateTopField('next_steps', v)}
                    className="font-mono"
                    style={{ color: '#334155' }}
                    ariaLabel="Action items & next steps (right pane)"
                  />
                </div>
              </article>
            )}

            {/* SLIDE 1: FEDERATION ARCHITECTURE, PROS/CONS & RISKS */}
            {(showAllSlides || activeTab === 'federation') && (
              <article className="mx-auto w-full max-w-215 p-5 border space-y-3" style={articleStyle}>
                <div className="flex flex-wrap items-end justify-between gap-2 pb-2" style={{ borderBottom: '2px solid #0f172a' }}>
                  <div className="flex-1 min-w-65 space-y-0.5">
                    <PaperInput
                      value={fed.title || ''}
                      onChange={(v) => updateRequestField('federation', 'title', v)}
                      className="w-full text-sm font-bold"
                      style={{ color: '#0f172a' }}
                      ariaLabel="Federation slide title"
                    />
                    <PaperInput
                      value={fed.subtitle || ''}
                      onChange={(v) => updateRequestField('federation', 'subtitle', v)}
                      className="w-full text-xs"
                      style={{ color: '#475569' }}
                      ariaLabel="Federation slide subtitle"
                    />
                  </div>
                  <div className="text-xs font-semibold px-2 py-0.5 rounded flex items-center gap-1 shrink-0" style={{ backgroundColor: '#eff6ff', color: '#1e40af', border: '1px solid #93c5fd' }}>
                    <PaperSelect
                      value={fed.status}
                      onChange={(v) => updateRequestField('federation', 'status', v)}
                      options={REQUEST_STATUS_OPTIONS}
                      className="text-xs font-semibold"
                      style={{ color: '#1e40af' }}
                      ariaLabel="Federation status (slide)"
                    />
                    <span>· Target</span>
                    <PaperInput
                      value={fed.target_date || ''}
                      onChange={(v) => updateRequestField('federation', 'target_date', v)}
                      autoSize
                      className="text-xs font-mono"
                      style={{ color: '#1e40af' }}
                      ariaLabel="Federation target date (slide)"
                    />
                  </div>
                </div>

                <FederationArchSvg />

                <div className="px-3 py-1.5 text-xs flex flex-wrap items-center gap-x-2 gap-y-1" style={{ borderLeft: '3px solid #0284c7', backgroundColor: '#f8fafc', color: '#1e293b' }}>
                  <span className="inline-flex items-center gap-1">
                    <strong>Selected Pattern:</strong>
                    <PaperSelect
                      value={fed.recommended_option}
                      onChange={(v) => updateRequestField('federation', 'recommended_option', v)}
                      options={FEDERATION_OPTIONS}
                      className="text-xs"
                      style={{ color: '#0f172a' }}
                      ariaLabel="Federation recommended pattern (slide)"
                    />
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <strong>· Tenant:</strong>
                    <PaperInput
                      value={fed.tenant_domain || ''}
                      onChange={(v) => updateRequestField('federation', 'tenant_domain', v)}
                      autoSize
                      className="font-mono text-xs"
                      style={{ color: '#0f172a' }}
                      ariaLabel="SC tenant domain (slide)"
                    />
                  </span>
                  <span className="inline-flex flex-wrap items-center gap-1">
                    <strong>· Callbacks:</strong>
                    <PaperInput
                      value={fed.seatec_redirect_uri || ''}
                      onChange={(v) => updateRequestField('federation', 'seatec_redirect_uri', v)}
                      autoSize
                      className="font-mono text-xs"
                      style={{ color: '#0f172a' }}
                      ariaLabel="SeaTec callback URI (slide)"
                    />
                    <span>&amp;</span>
                    <PaperInput
                      value={fed.usjobs_redirect_uri || ''}
                      onChange={(v) => updateRequestField('federation', 'usjobs_redirect_uri', v)}
                      autoSize
                      className="font-mono text-xs"
                      style={{ color: '#0f172a' }}
                      ariaLabel="USJobs callback URI (slide)"
                    />
                  </span>
                </div>

                {/* Pattern Comparison */}
                <div>
                  <h3 className="text-xs font-bold mb-1" style={{ color: '#0f172a' }}>
                    Federation Pattern Options
                  </h3>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Pattern</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Setup Effort</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>MFA / CA</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>SPA + Graph Fit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(fed.pattern_rows || []).map((row, idx) => (
                        <tr key={idx} style={idx === 0 ? { backgroundColor: '#f0f9ff' } : undefined}>
                          <td className="px-1.5 py-1 font-semibold align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={1}
                              value={row.pattern || ''}
                              onChange={(v) => updatePatternRow(idx, 'pattern', v)}
                              style={{ color: '#0f172a', fontWeight: 600 }}
                              ariaLabel={`Pattern ${idx + 1} name`}
                            />
                          </td>
                          <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={1}
                              value={row.effort || ''}
                              onChange={(v) => updatePatternRow(idx, 'effort', v)}
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Pattern ${idx + 1} effort`}
                            />
                          </td>
                          <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={1}
                              value={row.mfa || ''}
                              onChange={(v) => updatePatternRow(idx, 'mfa', v)}
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Pattern ${idx + 1} MFA`}
                            />
                          </td>
                          <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={1}
                              value={row.fit || ''}
                              onChange={(v) => updatePatternRow(idx, 'fit', v)}
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Pattern ${idx + 1} Graph fit`}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pros & Cons */}
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="px-2.5 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#ecfdf5', color: '#065f46', width: '50%' }}>
                        Pros — Why SC IT + Students Benefit
                      </th>
                      <th className="px-2.5 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#fffbeb', color: '#92400e', width: '50%' }}>
                        Cons &amp; Operational Constraints
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="px-2 py-1.5 align-top" style={{ border: '1px solid #cbd5e1' }}>
                        <PaperTextarea
                          rows={4}
                          value={fed.pros_text || ''}
                          onChange={(v) => updateRequestField('federation', 'pros_text', v)}
                          style={{ color: '#1f2937' }}
                          ariaLabel="Federation pros"
                        />
                      </td>
                      <td className="px-2 py-1.5 align-top" style={{ border: '1px solid #cbd5e1' }}>
                        <PaperTextarea
                          rows={4}
                          value={fed.cons_text || ''}
                          onChange={(v) => updateRequestField('federation', 'cons_text', v)}
                          style={{ color: '#1f2937' }}
                          ariaLabel="Federation cons"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Risks & Mitigations */}
                <div>
                  <h3 className="text-xs font-bold mb-1" style={{ color: '#0f172a' }}>
                    Key Risks, FERPA Compliance &amp; Concrete Mitigations
                  </h3>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', width: '24%' }}>Risk</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', width: '11%' }}>Impact</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Mitigation &amp; Design Control</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(fed.risk_rows || []).map((r, idx) => (
                        <tr key={idx}>
                          <td className="px-1.5 py-1 font-semibold align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={1}
                              value={r.risk || ''}
                              onChange={(v) => updateRiskRow(idx, 'risk', v)}
                              style={{ color: '#0f172a', fontWeight: 600 }}
                              ariaLabel={`Risk ${idx + 1} title`}
                            />
                          </td>
                          <td className="px-1.5 py-1 font-semibold align-top" style={{ border: '1px solid #cbd5e1', color: r.impact === 'High' ? '#b91c1c' : r.impact === 'Medium' ? '#b45309' : '#0369a1' }}>
                            <PaperSelect
                              value={r.impact || 'Medium'}
                              onChange={(v) => updateRiskRow(idx, 'impact', v)}
                              options={['High', 'Medium', 'Low']}
                              className="w-full text-xs font-semibold"
                              style={{ color: r.impact === 'High' ? '#b91c1c' : r.impact === 'Medium' ? '#b45309' : '#0369a1' }}
                              ariaLabel={`Risk ${idx + 1} impact`}
                            />
                          </td>
                          <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={2}
                              value={r.mitigation || ''}
                              onChange={(v) => updateRiskRow(idx, 'mitigation', v)}
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Risk ${idx + 1} mitigation`}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-3 py-1.5 text-xs space-y-1" style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1' }}>
                  <div className="font-bold" style={{ color: '#0f172a' }}>Asks Tomorrow</div>
                  <PaperTextarea
                    rows={2}
                    value={fed.asks_tomorrow || ''}
                    onChange={(v) => updateRequestField('federation', 'asks_tomorrow', v)}
                    style={{ color: '#1e293b' }}
                    ariaLabel="Asks tomorrow (federation)"
                  />
                </div>

                <div className="px-3 py-1.5 text-xs space-y-1" style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1' }}>
                  <div className="font-bold" style={{ color: '#0f172a' }}>IT Meeting Notes &amp; Decisions (Federation)</div>
                  <PaperTextarea
                    rows={2}
                    value={fed.notes || ''}
                    onChange={(v) => updateRequestField('federation', 'notes', v)}
                    style={{ color: '#334155' }}
                    ariaLabel="IT meeting notes federation (right pane)"
                  />
                </div>
              </article>
            )}

            {/* SLIDE 2: MICROSOFT GRAPH API */}
            {(showAllSlides || activeTab === 'graph-api') && (
              <article className="mx-auto w-full max-w-215 p-5 border space-y-3" style={articleStyle}>
                <div className="flex flex-wrap items-end justify-between gap-2 pb-2" style={{ borderBottom: '2px solid #0f172a' }}>
                  <div className="flex-1 min-w-65 space-y-0.5">
                    <PaperInput
                      value={graph.title || ''}
                      onChange={(v) => updateRequestField('graph', 'title', v)}
                      className="w-full text-sm font-bold"
                      style={{ color: '#0f172a' }}
                      ariaLabel="Graph API slide title"
                    />
                    <PaperInput
                      value={graph.subtitle || ''}
                      onChange={(v) => updateRequestField('graph', 'subtitle', v)}
                      className="w-full text-xs"
                      style={{ color: '#475569' }}
                      ariaLabel="Graph API slide subtitle"
                    />
                  </div>
                  <div className="text-xs font-semibold px-2 py-0.5 rounded flex items-center gap-1 shrink-0" style={{ backgroundColor: '#eff6ff', color: '#1e40af', border: '1px solid #93c5fd' }}>
                    <PaperSelect
                      value={graph.status}
                      onChange={(v) => updateRequestField('graph', 'status', v)}
                      options={REQUEST_STATUS_OPTIONS}
                      className="text-xs font-semibold"
                      style={{ color: '#1e40af' }}
                      ariaLabel="Graph API status (slide)"
                    />
                    <span>· Target</span>
                    <PaperInput
                      value={graph.target_date || ''}
                      onChange={(v) => updateRequestField('graph', 'target_date', v)}
                      autoSize
                      className="text-xs font-mono"
                      style={{ color: '#1e40af' }}
                      ariaLabel="Graph API target date (slide)"
                    />
                  </div>
                </div>

                <GraphArchSvg />

                <div className="px-3 py-1.5 text-xs flex flex-wrap items-center gap-1.5" style={{ borderLeft: '3px solid #0284c7', backgroundColor: '#f8fafc', color: '#1e293b' }}>
                  <strong className="shrink-0">Proxy Architecture:</strong>
                  <PaperInput
                    value={graph.proxy_architecture || ''}
                    onChange={(v) => updateRequestField('graph', 'proxy_architecture', v)}
                    className="flex-1 text-xs"
                    style={{ color: '#0f172a' }}
                    ariaLabel="Proxy architecture (slide)"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded border space-y-1" style={{ borderColor: '#a7f3d0', backgroundColor: '#ecfdf5' }}>
                    <div className="font-bold" style={{ color: '#065f46' }}>
                      seattle-technical.com (LMS &amp; Classroom Ops)
                    </div>
                    <PaperTextarea
                      rows={5}
                      value={graph.seatec_workflows || ''}
                      onChange={(v) => updateRequestField('graph', 'seatec_workflows', v)}
                      style={{ color: '#1e293b' }}
                      ariaLabel="SeaTec Graph workflows"
                    />
                  </div>

                  <div className="p-2.5 rounded border space-y-1" style={{ borderColor: '#fde68a', backgroundColor: '#fffbeb' }}>
                    <div className="font-bold" style={{ color: '#92400e' }}>
                      usjobs.site (Career Services &amp; Placement)
                    </div>
                    <PaperTextarea
                      rows={5}
                      value={graph.usjobs_workflows || ''}
                      onChange={(v) => updateRequestField('graph', 'usjobs_workflows', v)}
                      style={{ color: '#1e293b' }}
                      ariaLabel="USJobs Graph workflows"
                    />
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold mb-1" style={{ color: '#0f172a' }}>
                    Phased Least-Privilege Delegated Scopes (Editable Matrix)
                  </h3>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Scope</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Phase / Tier</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Apps</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Consent</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Decision</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Purpose</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(graph.scopes || []).map((s, idx) => (
                        <tr key={idx}>
                          <td className="px-1.5 py-1 font-mono align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={1}
                              value={s.scope || ''}
                              onChange={(v) => updateScopeField(idx, 'scope', v)}
                              className="font-mono"
                              style={{ color: '#0f172a' }}
                              ariaLabel={`Scope ${idx + 1} name`}
                            />
                          </td>
                          <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperInput
                              value={s.tier || ''}
                              onChange={(v) => updateScopeField(idx, 'tier', v)}
                              className="w-full text-xs"
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Scope ${idx + 1} tier`}
                            />
                          </td>
                          <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperInput
                              value={s.apps || ''}
                              onChange={(v) => updateScopeField(idx, 'apps', v)}
                              className="w-full text-xs"
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Scope ${idx + 1} apps`}
                            />
                          </td>
                          <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={1}
                              value={s.consent || ''}
                              onChange={(v) => updateScopeField(idx, 'consent', v)}
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Scope ${idx + 1} consent`}
                            />
                          </td>
                          <td className="px-1.5 py-1 font-semibold align-top" style={{ border: '1px solid #cbd5e1', color: s.status === 'Approved' ? '#047857' : s.status === 'Declined' ? '#b91c1c' : '#0369a1' }}>
                            <PaperSelect
                              value={s.status}
                              onChange={(v) => updateScopeField(idx, 'status', v)}
                              options={SCOPE_STATUS_OPTIONS}
                              className="w-full text-xs font-semibold"
                              style={{ color: s.status === 'Approved' ? '#047857' : s.status === 'Declined' ? '#b91c1c' : '#0369a1' }}
                              ariaLabel={`Scope ${idx + 1} decision`}
                            />
                          </td>
                          <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={2}
                              value={s.purpose || ''}
                              onChange={(v) => updateScopeField(idx, 'purpose', v)}
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Scope ${idx + 1} purpose`}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-3 py-1.5 text-xs space-y-1" style={{ borderLeft: '3px solid #dc2626', backgroundColor: '#fef2f2', color: '#7f1d1d' }}>
                  <div className="font-bold">Explicitly Out of Scope (Never Requested)</div>
                  <PaperTextarea
                    rows={2}
                    value={graph.out_of_scope_text || ''}
                    onChange={(v) => updateRequestField('graph', 'out_of_scope_text', v)}
                    style={{ color: '#7f1d1d' }}
                    ariaLabel="Explicitly out of scope permissions"
                  />
                </div>

                <div className="px-3 py-1.5 text-xs space-y-1" style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1' }}>
                  <div className="font-bold" style={{ color: '#0f172a' }}>IT Meeting Notes &amp; Decisions (Graph API)</div>
                  <PaperTextarea
                    rows={2}
                    value={graph.notes || ''}
                    onChange={(v) => updateRequestField('graph', 'notes', v)}
                    style={{ color: '#334155' }}
                    ariaLabel="IT meeting notes Graph API (right pane)"
                  />
                </div>
              </article>
            )}

            {/* SLIDE 3: AZURE DEV/TEST & STUDENT LABS */}
            {(showAllSlides || activeTab === 'azure-devtest') && (
              <article className="mx-auto w-full max-w-215 p-5 border space-y-3" style={articleStyle}>
                <div className="flex flex-wrap items-end justify-between gap-2 pb-2" style={{ borderBottom: '2px solid #0f172a' }}>
                  <div className="flex-1 min-w-65 space-y-0.5">
                    <PaperInput
                      value={az.title || ''}
                      onChange={(v) => updateRequestField('azure', 'title', v)}
                      className="w-full text-sm font-bold"
                      style={{ color: '#0f172a' }}
                      ariaLabel="Azure Dev/Test slide title"
                    />
                    <PaperInput
                      value={az.subtitle || ''}
                      onChange={(v) => updateRequestField('azure', 'subtitle', v)}
                      className="w-full text-xs"
                      style={{ color: '#475569' }}
                      ariaLabel="Azure Dev/Test slide subtitle"
                    />
                  </div>
                  <div className="text-xs font-semibold px-2 py-0.5 rounded flex items-center gap-1 shrink-0" style={{ backgroundColor: '#eff6ff', color: '#1e40af', border: '1px solid #93c5fd' }}>
                    <PaperSelect
                      value={az.status}
                      onChange={(v) => updateRequestField('azure', 'status', v)}
                      options={REQUEST_STATUS_OPTIONS}
                      className="text-xs font-semibold"
                      style={{ color: '#1e40af' }}
                      ariaLabel="Azure status (slide)"
                    />
                    <span>· Target</span>
                    <PaperInput
                      value={az.target_date || ''}
                      onChange={(v) => updateRequestField('azure', 'target_date', v)}
                      autoSize
                      className="text-xs font-mono"
                      style={{ color: '#1e40af' }}
                      ariaLabel="Azure target date (slide)"
                    />
                  </div>
                </div>

                <AzureSubArchSvg az={az} />

                <div className="px-3 py-1.5 text-xs flex flex-wrap items-center gap-1.5" style={{ borderLeft: '3px solid #0284c7', backgroundColor: '#f8fafc', color: '#1e293b' }}>
                  <strong>Recommended Governance Model:</strong>
                  <PaperSelect
                    value={az.governance_option}
                    onChange={(v) => updateRequestField('azure', 'governance_option', v)}
                    options={AZURE_OPTIONS}
                    className="flex-1 text-xs"
                    style={{ color: '#0f172a' }}
                    ariaLabel="Azure governance model (slide)"
                  />
                </div>

                {/* Phase A vs Phase B */}
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', width: '20%' }}>Dimension</th>
                      <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f0f9ff', width: '40%' }}>Phase A · Curriculum Build (Dec 2026 – Mar 2027)</th>
                      <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#ecfdf5', width: '40%' }}>Phase B · Live Student Bootcamps (Apr – Sep 2027+)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="px-2 py-1 font-semibold align-top" style={{ border: '1px solid #cbd5e1' }}>Subscription</td>
                      <td className="px-1.5 py-1 font-mono align-top" style={{ border: '1px solid #cbd5e1' }}>
                        <PaperInput
                          value={az.dev_sub_name || ''}
                          onChange={(v) => updateRequestField('azure', 'dev_sub_name', v)}
                          autoSize
                          className="font-mono text-xs"
                          style={{ color: '#0f172a' }}
                          ariaLabel="Phase A Dev/Test subscription name"
                        />
                        <span> (Enterprise Dev/Test)</span>
                      </td>
                      <td className="px-1.5 py-1 font-mono align-top" style={{ border: '1px solid #cbd5e1' }}>
                        <span>Azure for Students ($100) + </span>
                        <PaperInput
                          value={az.cohort_sub_pattern || ''}
                          onChange={(v) => updateRequestField('azure', 'cohort_sub_pattern', v)}
                          autoSize
                          className="font-mono text-xs"
                          style={{ color: '#0f172a' }}
                          ariaLabel="Phase B cohort subscription pattern"
                        />
                      </td>
                    </tr>
                    {(az.phase_rows || []).map((pr, idx) => (
                      <tr key={idx}>
                        <td className="px-1.5 py-1 font-semibold align-top" style={{ border: '1px solid #cbd5e1' }}>
                          <PaperInput
                            value={pr.dimension || ''}
                            onChange={(v) => updatePhaseRow(idx, 'dimension', v)}
                            className="w-full text-xs font-semibold"
                            style={{ color: '#0f172a' }}
                            ariaLabel={`Phase dimension ${idx + 1}`}
                          />
                        </td>
                        <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                          <PaperTextarea
                            rows={1}
                            value={pr.phase_a || ''}
                            onChange={(v) => updatePhaseRow(idx, 'phase_a', v)}
                            style={{ color: '#1f2937' }}
                            ariaLabel={`Phase A ${pr.dimension}`}
                          />
                        </td>
                        <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                          <PaperTextarea
                            rows={1}
                            value={pr.phase_b || ''}
                            onChange={(v) => updatePhaseRow(idx, 'phase_b', v)}
                            style={{ color: '#1f2937' }}
                            ariaLabel={`Phase B ${pr.dimension}`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Per-track Lab Workload */}
                <div>
                  <h3 className="text-xs font-bold mb-1 flex flex-wrap items-center gap-1" style={{ color: '#0f172a' }}>
                    <span>Phase 1 Bootcamps — Lab Workloads &amp; C6951 $</span>
                    <PaperInput
                      type="number"
                      value={az.per_student_budget_usd || 250}
                      onChange={(v) => updateRequestField('azure', 'per_student_budget_usd', Number(v))}
                      autoSize
                      className="font-mono font-bold text-xs"
                      style={{ color: '#0f172a' }}
                      ariaLabel="Per-student budget cap"
                    />
                    <span>/Student Budget Fit</span>
                  </h3>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Bootcamp Track</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Certs</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>Core Azure / Fabric Lab Services</th>
                        <th className="px-2 py-1 text-left" style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>24-Wk Lab Strategy</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(az.track_rows || []).map((tr, idx) => (
                        <tr key={idx}>
                          <td className="px-1.5 py-1 font-semibold align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperInput
                              value={tr.track || ''}
                              onChange={(v) => updateTrackRow(idx, 'track', v)}
                              className="w-full text-xs font-semibold"
                              style={{ color: '#0f172a' }}
                              ariaLabel={`Track ${idx + 1} name`}
                            />
                          </td>
                          <td className="px-1.5 py-1 font-mono align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperInput
                              value={tr.certs || ''}
                              onChange={(v) => updateTrackRow(idx, 'certs', v)}
                              className="w-full font-mono text-xs"
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Track ${idx + 1} certs`}
                            />
                          </td>
                          <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={1}
                              value={tr.services || ''}
                              onChange={(v) => updateTrackRow(idx, 'services', v)}
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Track ${idx + 1} services`}
                            />
                          </td>
                          <td className="px-1.5 py-1 align-top" style={{ border: '1px solid #cbd5e1' }}>
                            <PaperTextarea
                              rows={1}
                              value={tr.strategy || ''}
                              onChange={(v) => updateTrackRow(idx, 'strategy', v)}
                              style={{ color: '#1f2937' }}
                              ariaLabel={`Track ${idx + 1} strategy`}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Guardrails & Fallback */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded border space-y-1" style={{ borderColor: '#cbd5e1', backgroundColor: '#f8fafc' }}>
                    <div className="font-bold" style={{ color: '#0f172a' }}>IT Security &amp; Blast-Radius Guardrails</div>
                    <PaperTextarea
                      rows={3}
                      value={az.guardrails_text || ''}
                      onChange={(v) => updateRequestField('azure', 'guardrails_text', v)}
                      style={{ color: '#334155' }}
                      ariaLabel="IT security & blast-radius guardrails"
                    />
                  </div>
                  <div className="p-2.5 rounded border space-y-1" style={{ borderColor: '#cbd5e1', backgroundColor: '#f8fafc' }}>
                    <div className="font-bold" style={{ color: '#0f172a' }}>Zero-Delay Contingency (Sprint 0/1)</div>
                    <PaperTextarea
                      rows={3}
                      value={az.contingency_text || ''}
                      onChange={(v) => updateRequestField('azure', 'contingency_text', v)}
                      style={{ color: '#334155' }}
                      ariaLabel="Zero-delay contingency"
                    />
                  </div>
                </div>

                <div className="px-3 py-1.5 text-xs space-y-1" style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1' }}>
                  <div className="font-bold" style={{ color: '#0f172a' }}>IT Meeting Notes &amp; Decisions (Azure Dev/Test)</div>
                  <PaperTextarea
                    rows={2}
                    value={az.notes || ''}
                    onChange={(v) => updateRequestField('azure', 'notes', v)}
                    style={{ color: '#334155' }}
                    ariaLabel="IT meeting notes Azure (right pane)"
                  />
                </div>
              </article>
            )}
          </div>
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
        onExport={handlePrintPdf}
        onPrint={handlePrintPdf}
        autoSave={autoSave}
        onToggleAutoSave={setAutoSave}
        splitOrientation={splitOrientation}
        onToggleSplit={handleToggleSplit}
        rightSlot={
          <span
            className="h-6 px-2 rounded border text-xs font-mono flex items-center gap-1 whitespace-nowrap"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>{data.status}</span>
          </span>
        }
      />
      <SplitPane
        orientation={splitOrientation}
        swapped={swapped}
        first={leftPane}
        second={rightPane}
        storageKey={SPLIT_STORAGE_KEY}
        minPanePx={260}
        className="flex-1 min-h-0"
      />

      {deckPresenting && activeTab === 'deck' && (
        <div
          ref={deckPresentRef}
          onMouseMove={wakeDeckHud}
          className="fixed inset-0 z-100 flex flex-col select-none"
          style={{
            background: 'var(--bg-topbar, #0b1120)',
            color: 'var(--text-topbar, #f1f5f9)',
          }}
        >
          {/* Main Slide Stage with Click-to-Advance / Retreat Overlays */}
          <div
            className="flex-1 min-h-0 relative flex items-center justify-center p-4 sm:p-6 overflow-hidden"
            style={{ containerType: 'size' }}
          >
            {activeDeckSlide ? (
              <div
                className="relative overflow-hidden"
                style={{
                  width: 'min(100cqw, calc(100cqh * 16 / 9))',
                  height: 'min(100cqh, calc(100cqw * 9 / 16))',
                }}
              >
                <img
                  src={`${activeDeckSlide.imageUrl}?v=${deckAssetVersion}`}
                  alt={`Slide ${activeDeckSlide.index}: ${activeDeckSlide.title}`}
                  className="w-full h-full object-fill block select-none"
                />
                {(activeDeckSlide.editableBlocks || [])
                  .filter((b) => isBlockEdited(activeDeckSlide.index, b))
                  .map((b) => (
                    <div
                      key={b.id}
                      className="absolute p-0.5 overflow-hidden whitespace-pre-wrap leading-tight pointer-events-none"
                      style={{
                        left: `${b.xPct}%`,
                        top: `${b.yPct}%`,
                        width: `${b.wPct}%`,
                        height: `${b.hPct}%`,
                        background: b.bgHex || '#ffffff',
                        color: b.colorHex || '#0f172a',
                        textAlign: b.align || 'left',
                        fontWeight: b.bold ? 700 : 400,
                        fontSize: `clamp(10px, ${(Number(b.fontSizePt || 11) * 0.095).toFixed(2)}cqw, ${Math.max(12, Math.round(Number(b.fontSizePt || 11) * 1.45))}px)`,
                      }}
                    >
                      {getEffectiveBlockText(activeDeckSlide.index, b)}
                    </div>
                  ))}
              </div>
            ) : (
              <div className="text-xs" style={{ color: 'var(--text-topbar-muted, #94a3b8)' }}>
                {deckLoading ? 'Loading presentation slides...' : deckError || 'No slides available.'}
              </div>
            )}

            {safeDeckIdx > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDeckSlideIdx((i) => Math.max(0, i - 1));
                  wakeDeckHud();
                }}
                aria-label="Previous slide"
                className="absolute inset-y-0 left-0 w-1/4 bg-transparent border-0 cursor-w-resize"
              />
            )}
            {safeDeckIdx < deckSlides.length - 1 && (
              <button
                type="button"
                onClick={() => {
                  setDeckSlideIdx((i) => Math.min(deckSlides.length - 1, i + 1));
                  wakeDeckHud();
                }}
                aria-label="Next slide"
                className="absolute inset-y-0 right-0 w-3/4 bg-transparent border-0 cursor-pointer"
              />
            )}
          </div>

          {/* Collapsible Speaker Notes Drawer */}
          {showPresenterNotes && (
            <div
              className="max-h-44 overflow-y-auto px-5 py-3 border-t text-xs leading-relaxed select-text shrink-0"
              style={{
                background: 'var(--bg-topbar-elevated, #1c2430)',
                borderColor: 'var(--border-topbar, #263041)',
                color: 'var(--text-topbar, #f1f5f9)',
              }}
            >
              <div className="font-semibold mb-1" style={{ color: 'var(--accent-topbar, var(--accent))' }}>
                Speaker Notes — Slide {(safeDeckIdx + 1).toLocaleString()}
              </div>
              <textarea
                rows={3}
                disabled={!activeDeckSlide}
                value={activeDeckSlide ? getEffectiveSlideNotes(activeDeckSlide) : ''}
                onChange={(e) => activeDeckSlide && updateDeckSlideNotes(activeDeckSlide.index, e.target.value)}
                placeholder="Click to edit speaker notes..."
                aria-label="Presentation speaker notes"
                className="w-full bg-transparent border-0 outline-none resize-none text-xs leading-relaxed"
                style={{ color: 'var(--text-topbar, #f1f5f9)' }}
              />
            </div>
          )}

          {/* Thin Progress Bar */}
          {deckSlides.length > 0 && (
            <div className="h-0.5 w-full shrink-0" style={{ background: 'var(--border-topbar, #263041)' }}>
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${((safeDeckIdx + 1) / deckSlides.length) * 100}%`,
                  background: 'var(--accent-topbar, var(--accent))',
                }}
              />
            </div>
          )}

          {/* Auto-Hiding Bottom Presentation HUD */}
          <div
            className={`px-4 py-2 border-t flex flex-wrap items-center justify-between gap-2 text-xs transition-opacity duration-200 shrink-0 ${
              deckHudVisible || showPresenterNotes ? 'opacity-100' : 'opacity-0 hover:opacity-100 focus-within:opacity-100'
            }`}
            style={{
              background: 'var(--bg-topbar, #151b24)',
              borderColor: 'var(--border-topbar, #263041)',
              color: 'var(--text-topbar, #f1f5f9)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                disabled={safeDeckIdx <= 0}
                onClick={() => {
                  setDeckSlideIdx((i) => Math.max(0, i - 1));
                  wakeDeckHud();
                }}
                className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-40"
                style={{
                  background: 'var(--bg-topbar-elevated, #1c2430)',
                  borderColor: 'var(--border-topbar, #263041)',
                  color: 'var(--text-topbar, #f1f5f9)',
                }}
                aria-label="Previous slide"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="font-mono whitespace-nowrap" style={{ color: 'var(--text-topbar, #f1f5f9)' }}>
                Slide {(safeDeckIdx + 1).toLocaleString()} of {deckSlides.length.toLocaleString()}
              </span>
              <select
                value={safeDeckIdx}
                onChange={(e) => {
                  setDeckSlideIdx(Number(e.target.value));
                  wakeDeckHud();
                }}
                aria-label="Jump to slide"
                className="h-7 px-2 rounded border text-xs max-w-64 truncate cursor-pointer"
                style={{
                  background: 'var(--bg-topbar-elevated, #1c2430)',
                  borderColor: 'var(--border-topbar, #263041)',
                  color: 'var(--text-topbar, #f1f5f9)',
                }}
              >
                {deckSlides.map((s, idx) => (
                  <option key={s.index} value={idx}>
                    {String(idx + 1).padStart(2, '0')} · {s.title || `Slide ${s.index}`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={safeDeckIdx >= deckSlides.length - 1}
                onClick={() => {
                  setDeckSlideIdx((i) => Math.min(deckSlides.length - 1, i + 1));
                  wakeDeckHud();
                }}
                className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-40"
                style={{
                  background: 'var(--bg-topbar-elevated, #1c2430)',
                  borderColor: 'var(--border-topbar, #263041)',
                  color: 'var(--text-topbar, #f1f5f9)',
                }}
                aria-label="Next slide"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowPresenterNotes((v) => !v);
                  wakeDeckHud();
                }}
                className="h-7 px-2.5 rounded border flex items-center gap-1 cursor-pointer"
                style={
                  showPresenterNotes
                    ? {
                        background: 'var(--accent-topbar-soft, var(--accent-soft))',
                        borderColor: 'var(--accent-topbar, var(--accent))',
                        color: 'var(--accent-topbar, var(--accent))',
                      }
                    : {
                        background: 'var(--bg-topbar-elevated, #1c2430)',
                        borderColor: 'var(--border-topbar, #263041)',
                        color: 'var(--text-topbar, #f1f5f9)',
                      }
                }
                title="Toggle Speaker Notes (N)"
              >
                <StickyNote className="w-3.5 h-3.5" />
                <span>Notes (N)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleDeckFullscreen();
                  wakeDeckHud();
                }}
                className="h-7 px-2.5 rounded border flex items-center gap-1 cursor-pointer"
                style={{
                  background: 'var(--bg-topbar-elevated, #1c2430)',
                  borderColor: 'var(--border-topbar, #263041)',
                  color: 'var(--text-topbar, #f1f5f9)',
                }}
                title="Toggle Fullscreen (F)"
              >
                {isDeckFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span>Fullscreen (F)</span>
              </button>
              <button
                type="button"
                onClick={exitDeckPresentation}
                className="h-7 px-2.5 rounded border flex items-center gap-1 font-medium cursor-pointer"
                style={{
                  background: 'var(--accent-topbar-soft, var(--accent-soft))',
                  borderColor: 'var(--accent-topbar, var(--accent))',
                  color: 'var(--accent-topbar, var(--accent))',
                }}
                title="Exit Presentation Mode (Esc)"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit (Esc)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
