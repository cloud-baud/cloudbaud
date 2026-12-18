import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../.env');

const PARENT_L2_OVERVIEW_ID = '0c1ff964-db68-4093-848d-b531d0fbd545';
const WORKSPACE_SLUGS = ['sc-cont-education', 'sc-bootcamp'];
const OPERATION_KEY = 'seed:sc-cont-education:it-alignment-2026-12-15';

function loadEnv(envPath) {
  const out = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

function createRestClient(url, key) {
  const baseUrl = url.replace(/\/$/, '');
  const baseHeaders = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  return {
    async select(schema, table, query) {
      const res = await fetch(`${baseUrl}/rest/v1/${table}?${query}`, {
        headers: { ...baseHeaders, 'Accept-Profile': schema },
      });
      if (!res.ok) {
        throw new Error(`SELECT ${schema}.${table} failed (${res.status}): ${await res.text()}`);
      }
      return res.json();
    },
    async insert(schema, table, body) {
      const res = await fetch(`${baseUrl}/rest/v1/${table}`, {
        method: 'POST',
        headers: {
          ...baseHeaders,
          'Content-Profile': schema,
          'Accept-Profile': schema,
          Prefer: 'return=representation',
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(`INSERT ${schema}.${table} failed (${res.status}): ${await res.text()}`);
      }
      const rows = await res.json();
      return Array.isArray(rows) ? rows[0] : rows;
    },
    async patch(schema, table, filterQuery, body) {
      const res = await fetch(`${baseUrl}/rest/v1/${table}?${filterQuery}`, {
        method: 'PATCH',
        headers: {
          ...baseHeaders,
          'Content-Profile': schema,
          'Accept-Profile': schema,
          Prefer: 'return=representation',
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(`PATCH ${schema}.${table} failed (${res.status}): ${await res.text()}`);
      }
      const rows = await res.json();
      return Array.isArray(rows) ? rows[0] : rows;
    },
  };
}

async function upsertEntity(client, { entity_type, slug, name, data }) {
  const existing = await client.select(
    'saas',
    'entities',
    `select=id,slug,name,data&entity_type=eq.${encodeURIComponent(entity_type)}&slug=eq.${encodeURIComponent(slug)}&limit=1`
  );
  if (Array.isArray(existing) && existing.length > 0) {
    const row = existing[0];
    const preserved = {};
    if (row.data?.slides_url) preserved.slides_url = row.data.slides_url;
    if (row.data?.slides_drive_id) preserved.slides_drive_id = row.data.slides_drive_id;
    const updated = await client.patch('saas', 'entities', `id=eq.${row.id}`, {
      name,
      status: 'ACTIVE',
      is_active: true,
      data: { ...data, ...preserved },
    });
    return { action: 'updated', row: updated || row };
  }
  const inserted = await client.insert('saas', 'entities', {
    app_slug: 'cloudbaud',
    entity_type,
    slug,
    name,
    status: 'ACTIVE',
    is_active: true,
    data,
  });
  return { action: 'inserted', row: inserted };
}

async function ensureNavContains(client, fromId, toId, order) {
  const existing = await client.select(
    'saas',
    'relationships',
    `select=id,metadata,is_active&from_entity_id=eq.${fromId}&to_entity_id=eq.${toId}&relationship_type=eq.nav_contains&limit=1`
  );
  if (Array.isArray(existing) && existing.length > 0) {
    const rel = existing[0];
    const curOrder = rel.metadata?.order;
    if (!rel.is_active || curOrder !== order) {
      await client.patch('saas', 'relationships', `id=eq.${rel.id}`, {
        is_active: true,
        metadata: { ...(rel.metadata || {}), order },
      });
      return 'updated';
    }
    return 'unchanged';
  }
  await client.insert('saas', 'relationships', {
    app_slug: 'cloudbaud',
    from_entity_id: fromId,
    to_entity_id: toId,
    relationship_type: 'nav_contains',
    metadata: { order },
    is_active: true,
  });
  return 'inserted';
}

export const DEFAULT_IT_MEETING_DATA = {
  kind: 'workspace_document',
  workspace_slug: 'sc-cont-education',
  section: 'it-alignment',
  meeting_date: '2026-12-15',
  status: 'In Review',
  owner: 'Jishnu Nath & Rachael St. Clair',
  attendees: 'Jishnu Nath (CloudBaud CTO), Rachael St. Clair (Director, Continuing Education), Seattle Colleges IT Architecture & Security',
  executive_notes:
    'Zero-Custody Curriculum · 100% Seattle Colleges Data Sovereignty (Contract C6951). Delivering equity-based personalized curriculum and employment-based outcomes requires deeply customized instruction that speaks to each student\'s context and enables employer collaboration for internships and hiring. While the curriculum engine is hosted on seattle-technical.com, STC refuses to host student data: Entra ID identities, all M365 assets (SharePoint, Teams, OneDrive, Outlook), and Azure Labs remain housed inside Seattle Colleges\' domain and are consumed securely on-the-fly.',
  next_steps:
    '1. Confirm SC IT owner for Entra ID App Registration (Dev/Test first, Prod before Mar 2027).\n2. Confirm noncredit Continuing Education student @seattlecolleges.edu / Entra provisioning eligibility and lifecycle policy.\n3. Grant Tier 0 (User.Read) immediately and review Tier 1 (Calendars.ReadWrite, OnlineMeetings.ReadWrite) delegated Graph scopes.\n4. Provision SUB-CE-SeaTec-DevTest-Build under isolated MG-SeattleColleges-CE-Bootcamps (or confirm interim CloudBaud sandbox during EES setup).',
  requests: {
    federation: {
      title: '1. Entra ID Identity Federation (SeaTec & USJobs)',
      status: 'Proposed',
      it_owner: 'SC Identity & Access Team',
      target_date: '2026-12-22',
      recommended_option: 'Option A: Entra ID OIDC / OAuth 2.0 + PKCE (Recommended)',
      tenant_domain: 'seattlecolleges.edu',
      seatec_redirect_uri: 'https://seattle-technical.com/auth/callback',
      usjobs_redirect_uri: 'https://usjobs.site/auth/callback',
      noncredit_student_policy:
        'Confirm whether Continuing Education noncredit bootcamp students receive @seattlecolleges.edu Entra accounts at enrollment; support Entra External ID / verified invite fallback for non-.edu enrollees and personal email linking before alumni offboarding on usjobs.site.',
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
      status: 'Proposed',
      it_owner: 'SC M365 & Security Admin',
      target_date: '2027-01-15',
      proxy_architecture: 'Server-side Netlify Functions Graph Proxy (delegated OBO / encrypted session; zero raw Graph tokens in browser localStorage)',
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
          purpose: 'Sync Cohort 1 live class schedule (Mon/Fri online, Wed in-person 1716 Harvard Ave, 4x75m labs) and usjobs.site mock/employer interviews.',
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
          purpose: 'Allow students to attach capstone deliverables directly from their SC SharePoint / OneDrive without broad Drive read access.',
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
        'Strict least-privilege delegated scopes only — consuming SC SharePoint, Teams, OneDrive & Outlook on-the-fly without warehousing M365 data outside Seattle Colleges. Zero Mail.Read, zero Directory.ReadWrite.All, zero Files.ReadWrite.All, zero tenant-wide Application read permissions.',
      key_questions: [
        'Does SC IT require formal Enterprise App Admin Consent workflow for Tier 1 delegated scopes (Calendars.ReadWrite, OnlineMeetings.ReadWrite)?',
        'Are there Conditional Access / token lifetime policies we should match for delegated refresh tokens?',
      ],
    },
    azure: {
      title: '3. Azure Dev/Test & Student Bootcamp Subscriptions',
      status: 'Proposed',
      it_owner: 'SC Cloud Infra & Procurement',
      target_date: '2026-12-22',
      governance_option: 'Option A: Hybrid — Azure for Students + Managed Cohort Lab Sub (Recommended)',
      dev_sub_name: 'SUB-CE-SeaTec-DevTest-Build',
      cohort_sub_pattern: 'SUB-CE-Cohort-2027Q2-<Track>',
      management_group: 'MG-SeattleColleges-CE-Bootcamps',
      allowed_regions: 'westus2, westus3',
      auto_shutdown_time: '23:00 PT',
      per_student_budget_usd: 250,
      curriculum_build_budget_usd: 1500,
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

async function main() {
  const env = loadEnv(ENV_PATH);
  const url = env.CLOUDBAUD_SUPABASE_SPOKE_URL;
  const key = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }

  const client = createRestClient(url, key);

  const navSpecs = [
    {
      entity_type: 'nav_item',
      slug: 'l3_sc_overview_it_alignment',
      name: 'IT Alignment',
      order: 5,
      parentEntityId: PARENT_L2_OVERVIEW_ID,
      data: {
        kind: 'left_nav_item',
        nav_key: 'l3_sc_overview_it_alignment',
        nav_group: 'shell_l3',
        slug: 'it-alignment',
        label: 'IT Alignment',
        icon: 'ShieldCheck',
        level: 3,
        parent_id: 'app_bootcamp_overview',
        rank: 50,
        sort_order: 5,
        landing_page: '/engineering/program-overview/it-alignment',
        description: 'Seattle Colleges IT alignment brief: Entra ID federation, Microsoft Graph API & Azure Dev/Test labs',
        visible_in_workspaces: WORKSPACE_SLUGS,
        roles: ['app_admin', 'sys_admin', 'client_admin', 'architect'],
      },
    },
    {
      entity_type: 'nav_item',
      slug: 'l4_sc_it_overview',
      name: 'Meeting Agenda & Brief',
      order: 1,
      parentSlug: 'l3_sc_overview_it_alignment',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_sc_it_overview',
        slug: 'overview',
        label: 'Meeting Agenda & Brief',
        icon: 'FileText',
        level: 4,
        parent_id: 'l3_sc_overview_it_alignment',
        sort_order: 1,
        landing_page: '/engineering/program-overview/it-alignment/overview',
        description: 'Executive agenda, decision log & C6951 IT alignment summary',
        visible_in_workspaces: WORKSPACE_SLUGS,
      },
    },
    {
      entity_type: 'nav_item',
      slug: 'l4_sc_it_federation',
      name: '1. Entra ID Federation',
      order: 2,
      parentSlug: 'l3_sc_overview_it_alignment',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_sc_it_federation',
        slug: 'federation',
        label: '1. Entra ID Federation',
        icon: 'KeyRound',
        level: 4,
        parent_id: 'l3_sc_overview_it_alignment',
        sort_order: 2,
        landing_page: '/engineering/program-overview/it-alignment/federation',
        description: 'One-slide Entra ID OIDC/SAML federation architecture, pros/cons & FERPA risks for SeaTec & USJobs',
        visible_in_workspaces: WORKSPACE_SLUGS,
      },
    },
    {
      entity_type: 'nav_item',
      slug: 'l4_sc_it_graph',
      name: '2. Microsoft Graph API',
      order: 3,
      parentSlug: 'l3_sc_overview_it_alignment',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_sc_it_graph',
        slug: 'graph-api',
        label: '2. Microsoft Graph API',
        icon: 'Network',
        level: 4,
        parent_id: 'l3_sc_overview_it_alignment',
        sort_order: 3,
        landing_page: '/engineering/program-overview/it-alignment/graph-api',
        description: 'Least-privilege Microsoft Graph API integrations for SeaTec LMS & USJobs career placement',
        visible_in_workspaces: WORKSPACE_SLUGS,
      },
    },
    {
      entity_type: 'nav_item',
      slug: 'l4_sc_it_azure',
      name: '3. Azure Dev/Test & Labs',
      order: 4,
      parentSlug: 'l3_sc_overview_it_alignment',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_sc_it_azure',
        slug: 'azure-devtest',
        label: '3. Azure Dev/Test & Labs',
        icon: 'Cloud',
        level: 4,
        parent_id: 'l3_sc_overview_it_alignment',
        sort_order: 4,
        landing_page: '/engineering/program-overview/it-alignment/azure-devtest',
        description: 'Azure Dev/Test subscription for curriculum build & isolated student bootcamp lab governance',
        visible_in_workspaces: WORKSPACE_SLUGS,
      },
    },
    {
      entity_type: 'nav_item',
      slug: 'l4_sc_it_deck',
      name: 'Presentation Deck (.pptx)',
      order: 5,
      parentSlug: 'l3_sc_overview_it_alignment',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_sc_it_deck',
        slug: 'deck',
        label: 'Presentation Deck (.pptx)',
        icon: 'Presentation',
        level: 4,
        parent_id: 'l3_sc_overview_it_alignment',
        sort_order: 5,
        landing_page: '/engineering/program-overview/it-alignment/deck',
        description: 'Seattle Technical BYOC Bootcamps — IT Alignment Briefing (13-slide PowerPoint deck viewer & speaker notes)',
        visible_in_workspaces: WORKSPACE_SLUGS,
      },
    },
  ];

  const idBySlug = new Map();
  for (const spec of navSpecs) {
    const res = await upsertEntity(client, spec);
    idBySlug.set(spec.slug, res.row.id);
    console.log(`[nav_item] ${res.action}: ${spec.slug} (${res.row.id})`);
  }

  for (const spec of navSpecs) {
    const childId = idBySlug.get(spec.slug);
    const parentId = spec.parentEntityId || idBySlug.get(spec.parentSlug);
    const relRes = await ensureNavContains(client, parentId, childId, spec.order);
    console.log(`[nav_contains] ${relRes}: ${parentId} -> ${childId} (order ${spec.order})`);
  }

  const docRes = await upsertEntity(client, {
    entity_type: 'workspace_document',
    slug: 'sc-it-meeting-2026-12-15',
    name: 'Seattle Colleges IT Alignment Brief — Dec 15, 2026',
    data: DEFAULT_IT_MEETING_DATA,
  });
  console.log(`[workspace_document] ${docRes.action}: sc-it-meeting-2026-12-15 (${docRes.row.id})`);

  const existingEvent = await client.select(
    'saas',
    'events',
    `select=id&event_type=eq.sc_it_meeting_seeded&entity_slug=eq.sc-it-meeting-2026-12-15&limit=1`
  );
  if (!Array.isArray(existingEvent) || existingEvent.length === 0) {
    const ev = await client.insert('saas', 'events', {
      app_slug: 'cloudbaud',
      entity_id: docRes.row.id,
      entity_type: 'workspace_document',
      entity_slug: 'sc-it-meeting-2026-12-15',
      event_type: 'sc_it_meeting_seeded',
      actor: 'jish.nath@cloudbaud.com',
      payload: {
        operation_key: OPERATION_KEY,
        workspace_slug: 'sc-cont-education',
        meeting_date: '2026-12-15',
        nav_slugs: navSpecs.map((n) => n.slug),
        document_slug: 'sc-it-meeting-2026-12-15',
      },
    });
    console.log(`[events] inserted: ${ev.id}`);
  } else {
    console.log(`[events] already exists: ${existingEvent[0].id}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
