import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../.env');

const WORKSPACE_SLUG = 'sc-cont-education';
const DOC_SLUG = 'sc-it-meeting-2026-12-15';
const OPERATION_KEY = 'seed:sc-cont-education:it-backlog-2026-12-15';

function loadEnv(envPath) {
  const out = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const cur = argv[i];
    if (cur.startsWith('--')) {
      const k = cur.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[k] = v;
    }
  }
  return args;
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

async function upsertWorkItem(client, spec) {
  const existing = await client.select(
    'saas',
    'entities',
    `select=id,slug,name,data&entity_type=eq.work_item&slug=eq.${encodeURIComponent(spec.slug)}&limit=1`
  );
  if (Array.isArray(existing) && existing.length > 0) {
    const row = existing[0];
    const mergedData = { ...(row.data || {}), ...spec.data };
    const updated = await client.patch('saas', 'entities', `id=eq.${row.id}`, {
      name: spec.name,
      status: 'ACTIVE',
      is_active: true,
      data: mergedData,
    });
    return { action: 'updated', row: updated || row };
  }
  const inserted = await client.insert('saas', 'entities', {
    app_slug: 'cloudbaud',
    entity_type: 'work_item',
    slug: spec.slug,
    name: spec.name,
    status: 'ACTIVE',
    is_active: true,
    data: spec.data,
  });
  return { action: 'inserted', row: inserted };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const slidesUrl = args['slides-url'] || '';
  const slidesId = args['slides-id'] || '';

  const env = loadEnv(ENV_PATH);
  const url = env.CLOUDBAUD_SUPABASE_SPOKE_URL;
  const key = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }

  const client = createRestClient(url, key);

  // 1. Update workspace_document with slides_url if provided
  if (slidesUrl) {
    const docRows = await client.select(
      'saas',
      'entities',
      `select=id,data&entity_type=eq.workspace_document&slug=eq.${encodeURIComponent(DOC_SLUG)}&limit=1`
    );
    if (Array.isArray(docRows) && docRows.length > 0) {
      const doc = docRows[0];
      await client.patch('saas', 'entities', `id=eq.${doc.id}`, {
        data: {
          ...(doc.data || {}),
          slides_url: slidesUrl,
          ...(slidesId ? { slides_drive_id: slidesId } : {}),
        },
      });
      console.log(`[workspace_document] updated slides_url on ${DOC_SLUG}`);
    }
  }

  // 2. Seed 5 SC Backlog work_items
  const workItems = [
    {
      slug: 'sc-it-meeting-dec15-2026',
      name: 'Seattle Colleges IT Alignment Meeting (Dec 15, 2026)',
      data: {
        kind: 'work_item',
        title: 'Seattle Colleges IT Alignment Meeting (Dec 15, 2026)',
        item_type: 'Task',
        priority: 'P0',
        item_status: 'in_progress',
        sprint_slug: 'sprint-0',
        epic_slug: 'c6951-m1-foundation-dashboard',
        story_points: 2,
        assignee: 'Jishnu Nath',
        description:
          'Present the 3 IT alignment asks (Entra ID Federation, Microsoft Graph API, Azure Dev/Test & Student Labs) to Seattle Colleges IT on Dec 15, 2026; capture IT owners, target dates, and decisions in the IT Alignment Brief.',
        related_route: '/collaboration/sc-cont-education/engineering/program-overview/it-alignment/overview',
        ...(slidesUrl ? { slides_url: slidesUrl } : {}),
        workspace_slug: WORKSPACE_SLUG,
        source_workspace_slug: WORKSPACE_SLUG,
        source_app_slug: 'cloudbaud',
        app_owner: 'cbdc',
      },
    },
    {
      slug: 'sc-it-req1-entra-federation',
      name: 'Request 1: Entra ID Federation for seattle-technical.com & usjobs.site',
      data: {
        kind: 'work_item',
        title: 'Request 1: Entra ID Federation for seattle-technical.com & usjobs.site',
        item_type: 'Story',
        priority: 'P0',
        item_status: 'ready',
        sprint_slug: 'sprint-0',
        epic_slug: 'c6951-m1-foundation-dashboard',
        story_points: 5,
        assignee: 'Jishnu Nath / SC Identity Team',
        description:
          'Register OIDC/PKCE Entra App(s), configure callback URIs (seattle-technical.com/auth/callback, usjobs.site/auth/callback) and role claims, confirm noncredit CE .edu provisioning lifecycle, and add pre-graduation personal email linking for usjobs.site alumni.',
        related_route: '/collaboration/sc-cont-education/engineering/program-overview/it-alignment/federation',
        ...(slidesUrl ? { slides_url: slidesUrl } : {}),
        workspace_slug: WORKSPACE_SLUG,
        source_workspace_slug: WORKSPACE_SLUG,
        source_app_slug: 'cloudbaud',
        app_owner: 'cbdc',
      },
    },
    {
      slug: 'sc-it-req2-ms-graph-api',
      name: 'Request 2: Microsoft Graph API Integration (SeaTec & USJobs)',
      data: {
        kind: 'work_item',
        title: 'Request 2: Microsoft Graph API Integration (SeaTec & USJobs)',
        item_type: 'Story',
        priority: 'P1',
        item_status: 'ready',
        sprint_slug: 'sprint-1',
        epic_slug: 'c6951-m1-foundation-dashboard',
        story_points: 5,
        assignee: 'Jishnu Nath / SC M365 Admin',
        description:
          'Implement server-side Graph proxy using Azure Key Vault app secret/cert; approve Tier 0 (User.Read) and obtain consent for Tier 1 delegated scopes (Calendars.ReadWrite, OnlineMeetings.ReadWrite) for Cohort 1 schedule sync, Teams links, and interview booking.',
        related_route: '/collaboration/sc-cont-education/engineering/program-overview/it-alignment/graph-api',
        ...(slidesUrl ? { slides_url: slidesUrl } : {}),
        workspace_slug: WORKSPACE_SLUG,
        source_workspace_slug: WORKSPACE_SLUG,
        source_app_slug: 'cloudbaud',
        app_owner: 'cbdc',
      },
    },
    {
      slug: 'sc-it-req3a-azure-devtest-build',
      name: 'Request 3a: Azure Dev/Test Subscription & Landing Zone (Curriculum Build)',
      data: {
        kind: 'work_item',
        title: 'Request 3a: Azure Dev/Test Subscription & Landing Zone (Curriculum Build)',
        item_type: 'Story',
        priority: 'P0',
        item_status: 'ready',
        sprint_slug: 'sprint-0',
        epic_slug: 'c6951-m1-foundation-dashboard',
        story_points: 3,
        assignee: 'Jishnu Nath / SC Cloud Infra',
        description:
          'Stand up isolated Management Group MG-SeattleColleges-CE-Bootcamps (zero campus VNet peering), Azure Key Vault (kv-seatec-platform-secrets), Terraform IaC + GitHub OIDC pipeline, and SUB-CE-SeaTec-DevTest-Build (westus2/westus3, 11 PM PT auto-shutdown) or greenlight interim CloudBaud sandbox.',
        related_route: '/collaboration/sc-cont-education/engineering/program-overview/it-alignment/azure-devtest',
        ...(slidesUrl ? { slides_url: slidesUrl } : {}),
        workspace_slug: WORKSPACE_SLUG,
        source_workspace_slug: WORKSPACE_SLUG,
        source_app_slug: 'cloudbaud',
        app_owner: 'cbdc',
      },
    },
    {
      slug: 'sc-it-req3b-azure-student-labs',
      name: 'Request 3b: Student Bootcamp Azure Lab Subscriptions & Cost Guardrails',
      data: {
        kind: 'work_item',
        title: 'Request 3b: Student Bootcamp Azure Lab Subscriptions & Cost Guardrails',
        item_type: 'Story',
        priority: 'P1',
        item_status: 'ready',
        sprint_slug: 'sprint-1',
        epic_slug: 'c6951-m2-platform-eng-labs',
        story_points: 5,
        assignee: 'Jishnu Nath / SC Cloud Infra',
        description:
          'Establish Phase B hybrid student lab architecture (Azure for Students $100 free credit + managed Cohort subscription), Terraform per-student Resource Groups with Contributor-only RBAC, $250/student C6951 budget alerts/hard stop, SKU denylist, and 14-day post-cohort teardown.',
        related_route: '/collaboration/sc-cont-education/engineering/program-overview/it-alignment/azure-devtest',
        ...(slidesUrl ? { slides_url: slidesUrl } : {}),
        workspace_slug: WORKSPACE_SLUG,
        source_workspace_slug: WORKSPACE_SLUG,
        source_app_slug: 'cloudbaud',
        app_owner: 'cbdc',
      },
    },
  ];

  const createdIds = [];
  for (const item of workItems) {
    const res = await upsertWorkItem(client, item);
    createdIds.push(res.row.id);
    console.log(`[work_item] ${res.action}: ${item.slug} (${res.row.id})`);
  }

  // 3. Append idempotent audit event
  const existingEv = await client.select(
    'saas',
    'events',
    `select=id&event_type=eq.sc_it_backlog_seeded&entity_slug=eq.${encodeURIComponent(DOC_SLUG)}&limit=1`
  );
  if (!Array.isArray(existingEv) || existingEv.length === 0) {
    const ev = await client.insert('saas', 'events', {
      app_slug: 'cloudbaud',
      entity_type: 'work_item',
      entity_slug: DOC_SLUG,
      event_type: 'sc_it_backlog_seeded',
      actor: 'jish.nath@cloudbaud.com',
      payload: {
        operation_key: OPERATION_KEY,
        workspace_slug: WORKSPACE_SLUG,
        work_item_slugs: workItems.map((w) => w.slug),
        work_item_ids: createdIds,
        slides_url: slidesUrl || null,
      },
    });
    console.log(`[events] inserted: ${ev.id}`);
  } else {
    console.log(`[events] already exists: ${existingEv[0].id}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
