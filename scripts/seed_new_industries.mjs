// Idempotent seed script for CloudBaud industry landing pages:
// ITSM, Legal, Retail, Non Profit, and Real Estate.
// Existing active pages (Finance, Marketing, Public Sector/Govt, Healthcare, IT, eCommerce) remain untouched.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../.env');

function loadEnv(envPath) {
  const out = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

const NEW_INDUSTRIES = [
  {
    entity_type: 'industry',
    slug: 'ind-itsm',
    name: 'ITSM',
    data: {
      name: 'ITSM',
      slug: 'itsm',
      icon: 'Server',
      order_index: 7,
      is_active: true,
      description:
        'AI-assisted IT service management, CMDB & incident telemetry lakehouses, automated ticket triage, and zero-trust enterprise operations.',
      content: {
        challenges: [
          'High ticket volumes, manual L1/L2 routing, and slow incident resolution inflating mean time to resolve (MTTR).',
          'Out-of-date CMDBs and fragmented ServiceNow, Jira, monitoring, and cloud asset inventories causing blind spots during outages.',
          'Proving SLA compliance, change-risk controls, and SOC 2 / ITIL audit readiness across distributed engineering teams.',
        ],
        solutions: [
          {
            title: 'AI Service Desk & Automated Triage',
            description:
              'RAG-backed virtual agents and LLM routing pipelines that deflect routine L1 requests, summarize incident history, and suggest root causes.',
          },
          {
            title: 'Unified CMDB & SLA Telemetry Lakehouse',
            description:
              'Real-time ingestion from ServiceNow, Jira Service Management, OpenTelemetry, and cloud APIs into governed SLA and reliability dashboards.',
          },
          {
            title: 'Automated Change & Incident Orchestration',
            description:
              'GitOps change approvals, runbook automation, RBAC guardrails, and Microsoft Sentinel alert correlation to cut unplanned downtime.',
          },
        ],
        technologies: ['ServiceNow', 'Jira Service Management', 'Azure OpenAI', 'Microsoft Fabric', 'OpenTelemetry', 'Microsoft Sentinel', 'Terraform'],
        caseStudy: {
          client: 'Global Enterprise IT Operations Organization',
          challenge:
            'Over 14,000 monthly incidents routed manually across disconnected support queues with stale CMDB dependencies and inconsistent SLA tracking.',
          solution:
            'Deployed an AI-assisted triage layer, unified CMDB/telemetry lakehouse, and automated incident enrichment integrated directly with ServiceNow and Slack/Teams.',
          results: [
            '42% reduction in L1/L2 ticket handling time',
            '35% faster MTTR on Sev-1 and Sev-2 incidents',
            '99.4% automated CMDB asset reconciliation accuracy',
          ],
        },
      },
    },
  },
  {
    entity_type: 'industry',
    slug: 'ind-legal',
    name: 'Legal',
    data: {
      name: 'Legal',
      slug: 'legal',
      icon: 'Scale',
      order_index: 8,
      is_active: true,
      description:
        'Private AI contract & discovery workspaces, matter-management portals, privilege-safe document lakehouses, and SOC 2 / ethical-wall security.',
      content: {
        challenges: [
          'Reviewing thousands of contracts, filings, and e-discovery productions under tight client deadlines without leaking privileged data.',
          'Enforcing strict matter-level ethical walls, client data residency, and retention schedules across documents and email.',
          'Fragmented billing, docket, CLM, and knowledge-management tools preventing partners from reusing firm precedents.',
        ],
        solutions: [
          {
            title: 'Private AI Contract & Research Copilots',
            description:
              'Zero-retention RAG assistants grounded strictly in firm playbooks and matter vaults for clause extraction, redlining, and cited research.',
          },
          {
            title: 'Matter Data & e-Discovery Lakehouses',
            description:
              'Structured ingestion pipelines with OCR, entity tagging, deduplication, and full provenance lineage across PDFs, emails, and transcripts.',
          },
          {
            title: 'Ethical-Wall Security & Client Portals',
            description:
              'Row-level security isolation, customer-managed Key Vault encryption, immutable audit logs, and secure client collaboration portals.',
          },
        ],
        technologies: ['Azure AI Foundry', 'PostgreSQL RLS', 'Microsoft Purview', 'Azure Key Vault', 'React / Next.js', 'Databricks', 'pgvector'],
        caseStudy: {
          client: 'Mid-Market Corporate Law & M&A Practice',
          challenge:
            'Due-diligence contract reviews consumed hundreds of associate hours per deal while partners prohibited sending confidential client PDFs to public AI tools.',
          solution:
            'Built a private, matter-isolated RAG workspace with citation-linked clause extraction, ethical-wall RBAC, and zero external model retention.',
          results: [
            '60% faster first-pass M&A contract review cycles',
            '100% matter-level isolation with full citation audit trails',
            'Zero client confidentiality exceptions across security audits',
          ],
        },
      },
    },
  },
  {
    entity_type: 'industry',
    slug: 'ind-retail',
    name: 'Retail',
    data: {
      name: 'Retail',
      slug: 'retail',
      icon: 'Store',
      order_index: 9,
      is_active: true,
      description:
        'Omnichannel POS-to-cloud architectures, demand-forecasting lakehouses, store-operations web & mobile apps, and PCI-DSS security.',
      content: {
        challenges: [
          'Disconnected brick-and-mortar POS, warehouse, ERP, and online channels causing stockouts, markdown waste, and inaccurate fulfillment.',
          'High latency and brittle integrations during seasonal peaks, BOPIS (buy online, pick up in store), and return surges.',
          'Protecting payment terminals, customer loyalty data, and vendor APIs against fraud and PCI-DSS non-compliance.',
        ],
        solutions: [
          {
            title: 'Omnichannel Inventory & Fulfillment Platforms',
            description:
              'Event-driven cloud platforms unifying store POS, WMS, and e-commerce feeds for real-time available-to-promise visibility.',
          },
          {
            title: 'Demand Forecasting & Merchandising Analytics',
            description:
              'Lakehouse pipelines powering SKU-level forecasting, dynamic pricing, shrink detection, and store-by-store assortment planning.',
          },
          {
            title: 'Store Associate Apps & PCI Security',
            description:
              'Modern mobile clienteling and inventory apps backed by zero-trust network segmentation, WAF controls, and PCI-DSS compliance automation.',
          },
        ],
        technologies: ['Microsoft Fabric', 'Databricks', 'Snowflake', 'Azure AKS', 'React Native', 'Event Hubs', 'Cloudflare WAF'],
        caseStudy: {
          client: 'Regional Multi-Store Specialty Retailer',
          challenge:
            'End-of-day batch syncs between 120+ store POS systems and the online catalog led to frequent order cancellations and manual store transfers.',
          solution:
            'Implemented a real-time Event Hubs + Fabric lakehouse inventory backbone with a lightweight mobile associate picking and restock app.',
          results: [
            '31% drop in BOPIS and ship-from-store cancellation rates',
            '18% reduction in overstock and seasonal markdowns',
            'Sub-minute POS-to-web inventory freshness across all locations',
          ],
        },
      },
    },
  },
  {
    entity_type: 'industry',
    slug: 'ind-non-profit',
    name: 'Non Profit',
    data: {
      name: 'Non Profit',
      slug: 'non-profit',
      icon: 'HandHeart',
      order_index: 10,
      is_active: true,
      description:
        'Grant & donor analytics lakehouses, accessible constituent & volunteer portals, cloud FinOps optimization, and privacy-first data stewardship.',
      content: {
        challenges: [
          'Tracking restricted vs. unrestricted funds, grant compliance, and program outcomes across spreadsheets and siloed CRM/accounting tools.',
          'Stretching limited IT budgets while keeping donor, beneficiary, and volunteer records secure and compliant.',
          'Delivering intuitive, WCAG-accessible mobile experiences for donors, field workers, and community members.',
        ],
        solutions: [
          {
            title: 'Donor, Grant & Impact Analytics',
            description:
              'Unified lakehouse models connecting fundraising CRMs, fund accounting, and program metrics for audit-ready board and grant reporting.',
          },
          {
            title: 'Constituent & Volunteer Web/Mobile Portals',
            description:
              'Low-maintenance, WCAG 2.1 AA portals enabling self-service giving, intake workflows, scheduling, and multilingual community outreach.',
          },
          {
            title: 'Cost-Optimized Cloud & Data Stewardship',
            description:
              'Azure/AWS nonprofit grant optimization, FinOps guardrails, MFA/SSO identity protection, and PII encryption for vulnerable populations.',
          },
        ],
        technologies: ['Microsoft Fabric', 'Power BI Embedded', 'Azure Nonprofit Cloud', 'Entra ID', 'React / Next.js', 'PostgreSQL RLS', 'Terraform'],
        caseStudy: {
          client: 'Community Services & Education Foundation',
          challenge:
            'Program directors spent two weeks every quarter reconciling grant spreadsheets across 6 departments to prove funding impact to boards and agencies.',
          solution:
            'Consolidated CRM, fund-accounting, and intake data into a governed Fabric lakehouse with automated grant-compliance dashboards and FinOps controls.',
          results: [
            'Quarterly grant reporting cut from 2 weeks to real time',
            '28% reduction in annual cloud and SaaS licensing spend',
            '100% WCAG 2.1 AA compliance on public donor & intake portals',
          ],
        },
      },
    },
  },
  {
    entity_type: 'industry',
    slug: 'ind-real-estate',
    name: 'Real Estate',
    data: {
      name: 'Real Estate',
      slug: 'real-estate',
      icon: 'Home',
      order_index: 11,
      is_active: true,
      description:
        'Property & portfolio data lakehouses, tenant/broker web & mobile portals, AI lease abstraction, and secure proptech cloud architectures.',
      content: {
        challenges: [
          'Extracting rent rolls, escalation clauses, CAM reconciliations, and renewal dates from thousands of unstructured PDF leases.',
          'Combining property management, accounting, MLS, GIS, and IoT building telemetry into a single portfolio view.',
          'Modernizing tenant, owner, and field-maintenance workflows while protecting financial and PII records.',
        ],
        solutions: [
          {
            title: 'AI Lease Abstraction & Portfolio Intelligence',
            description:
              'Automated document ingestion and RAG pipelines converting PDF leases and appraisals into structured, queryable portfolio metrics.',
          },
          {
            title: 'Property, GIS & NOI Data Engineering',
            description:
              'Unified lakehouse models spanning rent rolls, capex, occupancy, energy telemetry, and market comps for faster underwriting.',
          },
          {
            title: 'Tenant, Broker & Owner Portals',
            description:
              'Responsive web and mobile experiences for work orders, leasing pipelines, document vaults, and automated owner reporting.',
          },
        ],
        technologies: ['Microsoft Fabric', 'Databricks', 'Azure AI Document Intelligence', 'PostgreSQL / PostGIS', 'React Native', 'Azure Key Vault'],
        caseStudy: {
          client: 'Commercial & Multifamily Property Portfolio Operator',
          challenge:
            'Asset managers manually keyed rent-roll updates and lease terms from PDFs across 85+ properties, delaying underwriting and quarterly investor reports.',
          solution:
            'Built an AI lease-abstraction pipeline feeding a centralized NOI and occupancy lakehouse paired with a self-service owner and asset-manager portal.',
          results: [
            '70% faster lease abstraction and due-diligence turnaround',
            'Single source of truth for NOI, occupancy, and renewal risk',
            '10 days shaved off quarterly investor reporting close',
          ],
        },
      },
    },
  },
];

async function upsertIndustry(baseUrl, headers, record) {
  const query = `entity_type=eq.industry&slug=eq.${encodeURIComponent(record.slug)}&select=id,slug,name,is_active`;
  const existingRes = await fetch(`${baseUrl}/rest/v1/entities?${query}`, {
    headers: { ...headers, 'Accept-Profile': 'saas' },
  });
  if (!existingRes.ok) {
    throw new Error(`SELECT ${record.slug} failed (${existingRes.status}): ${await existingRes.text()}`);
  }
  const existing = await existingRes.json();

  if (existing.length > 0) {
    const id = existing[0].id;
    const patchRes = await fetch(`${baseUrl}/rest/v1/entities?id=eq.${id}`, {
      method: 'PATCH',
      headers: {
        ...headers,
        'Content-Profile': 'saas',
        'Accept-Profile': 'saas',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        name: record.name,
        is_active: true,
        data: record.data,
      }),
    });
    if (!patchRes.ok) {
      throw new Error(`PATCH ${record.slug} failed (${patchRes.status}): ${await patchRes.text()}`);
    }
    return { action: 'updated', row: (await patchRes.json())[0] };
  }

  const insertRes = await fetch(`${baseUrl}/rest/v1/entities`, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Profile': 'saas',
      'Accept-Profile': 'saas',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      entity_type: record.entity_type,
      slug: record.slug,
      name: record.name,
      is_active: true,
      data: record.data,
    }),
  });
  if (!insertRes.ok) {
    throw new Error(`INSERT ${record.slug} failed (${insertRes.status}): ${await insertRes.text()}`);
  }
  return { action: 'inserted', row: (await insertRes.json())[0] };
}

async function main() {
  const env = loadEnv(ENV_PATH);
  const url = env.CLOUDBAUD_SUPABASE_SPOKE_URL;
  const key = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }
  const baseUrl = url.replace(/\/$/, '');
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  for (const record of NEW_INDUSTRIES) {
    const result = await upsertIndustry(baseUrl, headers, record);
    console.log(`[${result.action}] ${record.slug} -> ${record.name} (/industries/${record.data.slug})`);
  }

  const verifyRes = await fetch(
    `${baseUrl}/rest/v1/entities?entity_type=eq.industry&is_active=eq.true&select=slug,name,data&order=slug.asc`,
    { headers: { ...headers, 'Accept-Profile': 'saas' } }
  );
  const activeRows = await verifyRes.json();
  console.log(`\nActive industries (${activeRows.length}):`);
  for (const r of activeRows) {
    console.log(`  - ${r.name} | /industries/${r.data?.slug} | icon=${r.data?.icon} | order=${r.data?.order_index}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
