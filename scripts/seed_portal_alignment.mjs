import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../.env');

const OPERATION_KEY = 'seed:cloudbaud:portal-bootcamp-alignment-2026-12-18';
const ACTOR_EMAIL = 'jish.nath@cloudbaud.com';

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

async function upsertEntity(client, { id, entity_type, slug, name, status = 'ACTIVE', is_active = true, data }) {
  let existing = [];
  if (id) {
    existing = await client.select(
      'saas',
      'entities',
      `select=id,slug,name,status,is_active,data&id=eq.${encodeURIComponent(id)}&limit=1`
    );
  }
  if (!Array.isArray(existing) || existing.length === 0) {
    existing = await client.select(
      'saas',
      'entities',
      `select=id,slug,name,status,is_active,data&entity_type=eq.${encodeURIComponent(entity_type)}&slug=eq.${encodeURIComponent(slug)}&limit=1`
    );
  }

  if (Array.isArray(existing) && existing.length > 0) {
    const row = existing[0];
    const mergedData = {
      ...(row.data && typeof row.data === 'object' ? row.data : {}),
      ...(data && typeof data === 'object' ? data : {}),
    };
    if (row.data?._source && !mergedData._source) {
      mergedData._source = row.data._source;
    }
    const updated = await client.patch('saas', 'entities', `id=eq.${row.id}`, {
      name,
      status,
      is_active,
      data: mergedData,
    });
    return { action: 'updated', row: updated || row };
  }

  const inserted = await client.insert('saas', 'entities', {
    app_slug: 'cloudbaud',
    entity_type,
    slug,
    name,
    status,
    is_active,
    data,
  });
  return { action: 'inserted', row: inserted };
}

async function softArchiveEntity(client, { id, entity_type, slug }) {
  const query = id
    ? `select=id,slug,name,status,is_active,data&id=eq.${encodeURIComponent(id)}&limit=1`
    : `select=id,slug,name,status,is_active,data&entity_type=eq.${encodeURIComponent(entity_type)}&slug=eq.${encodeURIComponent(slug)}&limit=1`;
  const existing = await client.select('saas', 'entities', query);
  if (!Array.isArray(existing) || existing.length === 0) {
    return { action: 'skipped_missing' };
  }
  const row = existing[0];
  if (row.is_active === false && row.status === 'ARCHIVED' && row.data?.is_active === false) {
    return { action: 'already_archived', row };
  }
  const updated = await client.patch('saas', 'entities', `id=eq.${row.id}`, {
    status: 'ARCHIVED',
    is_active: false,
    data: {
      ...(row.data && typeof row.data === 'object' ? row.data : {}),
      is_active: false,
    },
  });
  return { action: 'archived', row: updated || row };
}

const PORTAL_NAV_ITEMS = [
  {
    id: 'e9b82fd1-0b59-49ba-888f-cf46f2bd0532',
    entity_type: 'portal_nav_item',
    slug: 'pnav-b0341816-2bc4-4521-8dc6-7f947b5ff565',
    name: 'Platforms Engineering',
    data: {
      label: 'Platforms Engineering',
      path: '/capabilities/platforms-engineering',
      order_index: 1,
      is_active: true,
      icon: 'Cloud',
      parent_id: null,
    },
  },
  {
    id: '88f10342-3c5b-4a4c-998f-293941195ceb',
    entity_type: 'portal_nav_item',
    slug: 'pnav-248fbd7d-29f6-4d22-8596-563d53d34447',
    name: 'Data Engineering',
    data: {
      label: 'Data Engineering',
      path: '/capabilities/data-engineering',
      order_index: 2,
      is_active: true,
      icon: 'Database',
      parent_id: null,
    },
  },
  {
    id: '1481230f-4997-4046-bdd2-eab5bbf0f94e',
    entity_type: 'portal_nav_item',
    slug: 'pnav-6f984abc-7326-4cc1-8c9b-5e88a00ca6d7',
    name: 'App Development',
    data: {
      label: 'App Development',
      path: '/capabilities/app-development',
      order_index: 3,
      is_active: true,
      icon: 'Code',
      parent_id: null,
    },
  },
  {
    entity_type: 'portal_nav_item',
    slug: 'pnav-cybersecurity',
    name: 'Cybersecurity',
    data: {
      label: 'Cybersecurity',
      path: '/capabilities/cybersecurity',
      order_index: 4,
      is_active: true,
      icon: 'Shield',
      parent_id: null,
    },
  },
];

const INDUSTRIES = [
  {
    entity_type: 'industry',
    slug: 'ind-ecommerce',
    name: 'eCommerce',
    data: {
      name: 'eCommerce',
      slug: 'ecommerce',
      icon: 'ShoppingCart',
      order_index: 1,
      is_active: true,
      description:
        'High-conversion web and mobile storefronts, real-time inventory lakehouses, cloud auto-scaling for peak traffic, and PCI-DSS security controls.',
      content: {
        challenges: [
          'Traffic spikes during flash sales and seasonal events crashing monolithic checkout flows.',
          'Disconnected web, iOS/Android, warehouse, and ERP inventory data causing overselling.',
          'Payment fraud, bot scraping, and strict PCI-DSS compliance requirements.',
        ],
        solutions: [
          {
            title: 'Resilient Cloud & Edge Platforms',
            description:
              'Auto-scaling AKS/EKS clusters, global CDN caching, and edge APIs engineered for zero-downtime peak events.',
          },
          {
            title: 'Real-Time Commerce Data Engineering',
            description:
              'Streaming order, clickstream, and inventory pipelines powering personalized recommendations and demand forecasting.',
          },
          {
            title: 'Web, Mobile & PCI Cybersecurity',
            description:
              'Sub-second React/Next.js storefronts, native iOS/Android apps, WAF bot protection, and automated PCI-DSS guardrails.',
          },
        ],
        technologies: ['Azure AKS', 'Microsoft Fabric', 'Databricks', 'React / Next.js', 'React Native', 'Redis', 'Cloudflare WAF'],
        caseStudy: {
          client: 'Multi-Channel Retail & Commerce Platform',
          challenge:
            'Legacy batch inventory sync and uncached product catalogs caused 4-second mobile page loads and checkout timeouts during peak promotions.',
          solution:
            'Built an auto-scaling container platform, real-time Databricks recommendation + inventory pipelines, and a unified web/mobile commerce API.',
          results: [
            '25% lift in mobile checkout conversion',
            'Sub-50ms recommendation & catalog API latency',
            '99.99% uptime across peak holiday traffic',
          ],
        },
      },
    },
  },
  {
    entity_type: 'industry',
    slug: 'ind-public-sector',
    name: 'Public Sector',
    data: {
      name: 'Public Sector',
      slug: 'public-sector',
      icon: 'Landmark',
      order_index: 2,
      is_active: true,
      description:
        'Zero-custody cloud foundations, accessible citizen web & mobile portals, open-data lakehouses, and FedRAMP/StateRAMP-aligned cybersecurity.',
      content: {
        challenges: [
          'Strict data sovereignty, FERPA/CJIS/StateRAMP mandates, and air-gapped cloud landing zone requirements.',
          'Aging legacy databases and siloed departmental spreadsheets delaying public transparency reporting.',
          'Delivering WCAG 2.1 AA accessible digital services for diverse resident and student populations.',
        ],
        solutions: [
          {
            title: 'Sovereign Cloud Landing Zones',
            description:
              'Air-gapped Azure/AWS Management Groups, Entra ID OIDC federation, and Terraform/Bicep policy guardrails.',
          },
          {
            title: 'Open Data & Workforce Analytics',
            description:
              'Governed Fabric and Databricks Lakehouses unifying budget, grant, and workforce outcomes reporting.',
          },
          {
            title: 'Accessible Citizen & Campus Apps',
            description:
              'WCAG 2.1 AA web/mobile portals paired with Microsoft Sentinel SIEM and continuous compliance auditing.',
          },
        ],
        technologies: ['Azure Government / CAF', 'Entra ID OIDC', 'Microsoft Fabric', 'Power BI Embedded', 'Terraform', 'Microsoft Sentinel'],
        caseStudy: {
          client: 'Regional Public Higher-Ed & State Open Data Initiative',
          challenge:
            'Agencies needed modern citizen portals and cloud training labs without moving sensitive identity or resident records into third-party silos.',
          solution:
            'Delivered zero-custody Entra ID + Graph integrations, air-gapped Azure Lab landing zones, and WCAG-compliant public analytics dashboards.',
          results: [
            '100% resident & student data sovereignty preserved',
            'WCAG 2.1 AA compliance across 100k+ concurrent viewers',
            'Zero security findings on external cloud review',
          ],
        },
      },
    },
  },
  {
    entity_type: 'industry',
    slug: 'ind-marketing',
    name: 'Marketing',
    data: {
      name: 'Marketing',
      slug: 'marketing',
      icon: 'Megaphone',
      order_index: 3,
      is_active: true,
      description:
        'Multi-touch attribution lakehouses, real-time audience segmentation, interactive campaign apps, and privacy-first customer data security.',
      content: {
        challenges: [
          'Fragmented ad-platform, CRM, and web telemetry making cross-channel ROI and attribution slow and inconsistent.',
          'Privacy regulations (GDPR/CCPA) requiring deterministic PII tokenization across analytics and activation pipelines.',
          'Delayed campaign dashboards preventing real-time budget reallocation during active launches.',
        ],
        solutions: [
          {
            title: 'Customer 360 & Attribution Data Engineering',
            description:
              'Medallion pipelines uniting ad networks, CRM, and product events into governed Snowflake/Databricks models.',
          },
          {
            title: 'Interactive Campaign & Martech Apps',
            description:
              'Custom web portals, mobile companion apps, and API webhooks connecting CMS, CRM, and activation tools.',
          },
          {
            title: 'Privacy-First Data Governance',
            description:
              'Automated PII masking, consent enforcement, and clean-room security controls protecting customer trust.',
          },
        ],
        technologies: ['Snowflake', 'Databricks', 'dbt', 'Kafka / Event Hubs', 'React / Next.js', 'Microsoft Purview'],
        caseStudy: {
          client: 'Enterprise Growth & Omnichannel Marketing Org',
          challenge:
            'Weekly spreadsheet exports from 9 ad and CRM platforms delayed attribution reporting by 5 days and risked raw PII exposure.',
          solution:
            'Automated incremental ingestion into a Medallion Lakehouse with PII tokenization and a real-time React campaign telemetry portal.',
          results: [
            'Attribution latency cut from 5 days to 15 minutes',
            '100% automated PII masking across analytics sandboxes',
            '22% improvement in campaign ROAS visibility',
          ],
        },
      },
    },
  },
  {
    entity_type: 'industry',
    slug: 'ind-it',
    name: 'IT',
    data: {
      name: 'IT',
      slug: 'it',
      icon: 'Cpu',
      order_index: 4,
      is_active: true,
      description:
        'Multi-tenant SaaS platforms, automated IaC & Kubernetes operations, observability pipelines, and 24/7 SOC/DevSecOps security engineering.',
      content: {
        challenges: [
          'Configuration drift, manual cloud provisioning, and runaway compute spend across dev/stage/prod environments.',
          'Fragmented logs and metrics slowing mean-time-to-resolution during production incidents.',
          'Supply-chain vulnerabilities, secret sprawl, and inconsistent RBAC across internal and customer-facing apps.',
        ],
        solutions: [
          {
            title: 'Platforms Engineering & GitOps',
            description:
              'Modular Terraform/Bicep landing zones, AKS/EKS orchestration, OIDC CI/CD, and automated FinOps cost governance.',
          },
          {
            title: 'Telemetry & FinOps Data Pipelines',
            description:
              'OpenTelemetry, billing system tables, and SLA tracking unified in high-throughput analytical stores.',
          },
          {
            title: 'Full-Stack SaaS & DevSecOps Security',
            description:
              'Hub-Spoke web/mobile engineering with Key Vault secret hygiene, SAST/SBOM gates, and Sentinel threat detection.',
          },
        ],
        technologies: ['Terraform', 'Azure AKS / AWS EKS', 'GitHub Actions OIDC', 'OpenTelemetry', 'PostgreSQL RLS', 'Microsoft Sentinel'],
        caseStudy: {
          client: 'Multi-Tenant B2B SaaS & Enterprise IT Platform',
          challenge:
            'Manual environment provisioning took weeks and inconsistent IAM/secret practices slowed enterprise customer security sign-offs.',
          solution:
            'Standardized Terraform landing zones, keyless OIDC pipelines, Hub-Spoke RLS isolation, and automated security posture scanning.',
          results: [
            'New tenant environment provisioning cut from 2 weeks to 20 minutes',
            '38% reduction in monthly cloud infrastructure spend',
            'Zero critical/high CVEs in production containers',
          ],
        },
      },
    },
  },
  {
    id: '397c0a39-90f6-4d7e-8e6a-2c18ec5d0ef0',
    entity_type: 'industry',
    slug: 'ind-healthcare',
    name: 'Healthcare',
    data: {
      name: 'Healthcare',
      slug: 'healthcare',
      icon: 'Heart',
      order_index: 5,
      is_active: true,
      description:
        'HIPAA-compliant cloud landing zones, HL7/FHIR & claims data engineering, patient/clinician web & mobile apps, and zero-trust PHI security.',
      content: {
        challenges: [
          'Fragmented EHR, HL7 v2, FHIR, and X12 payer claims feeds slowing population health and care-gap analytics.',
          'Strict HIPAA/HITECH encryption, BAA, audit logging, and PHI de-identification requirements.',
          'Clinician and patient web/mobile workflows requiring seamless Entra ID SSO and zero downtime.',
        ],
        solutions: [
          {
            title: 'HIPAA Cloud Landing Zones',
            description:
              'Private Link network isolation, customer-managed Key Vault encryption, and continuous Azure Policy HIPAA audits.',
          },
          {
            title: 'HL7, FHIR & Claims Lakehouses',
            description:
              'Automated Medallion clinical pipelines with Safe Harbor PHI tokenization and Unity Catalog lineage.',
          },
          {
            title: 'Clinical Web, Mobile & Zero-Trust Security',
            description:
              'Responsive patient/provider web and mobile apps backed by MFA, RLS isolation, and SIEM threat monitoring.',
          },
        ],
        technologies: ['Azure Health Data Services', 'Databricks Unity Catalog', 'FHIR R4 / HL7', 'Terraform', 'React Native', 'Microsoft Defender'],
        caseStudy: {
          client: 'Regional Healthcare & Insurance Analytics Provider',
          challenge:
            'Disparate clinical feeds and manual SQL scripts delayed care-gap reporting by 3 weeks and lacked column-level PHI audit trails.',
          solution:
            'Deployed a Terraform-governed Azure landing zone and Databricks Medallion pipeline with automated PHI tokenization and Unity Catalog.',
          results: [
            'Care-gap & claims turnaround cut from 3 weeks to daily refresh',
            '100% automated HIPAA Safe Harbor de-identification in analytics',
            'Zero findings on external HIPAA security assessment',
          ],
        },
      },
    },
  },
  {
    id: '9e7a9414-4b7b-4b06-9649-9a15496cea7e',
    entity_type: 'industry',
    slug: 'ind-finance',
    name: 'Finance',
    data: {
      name: 'Finance',
      slug: 'finance',
      icon: 'TrendingUp',
      order_index: 6,
      is_active: true,
      description:
        'SOX/PCI-ready cloud infrastructure, bitemporal financial & actuarial data engineering, client web/mobile portals, and real-time fraud cybersecurity.',
      content: {
        challenges: [
          'Reconciling multi-entity ledgers, policy/claims streams, and month-end closes with penny-exact auditability.',
          'Detecting fraudulent transactions in milliseconds while meeting SOX, PCI-DSS, and FINRA governance controls.',
          'Modernizing legacy financial portals into high-trust web and mobile client experiences.',
        ],
        solutions: [
          {
            title: 'Resilient Financial Cloud Platforms',
            description:
              'Multi-AZ high-availability Kubernetes/cloud foundations with immutable audit trails and FinOps cost attribution.',
          },
          {
            title: 'Bitemporal Data & Risk Engineering',
            description:
              'Point-in-time Delta/Snowflake lakehouses, automated GL parity gates, and real-time Event Hubs fraud streaming.',
          },
          {
            title: 'Secure FinTech Apps & Cyber Defense',
            description:
              'Web and mobile banking/advisory portals protected by OAuth2/PKCE, hardware MFA, and continuous SIEM alerting.',
          },
        ],
        technologies: ['Microsoft Fabric', 'Azure Databricks', 'Snowflake', 'PostgreSQL RLS', 'Event Hubs', 'Azure Key Vault'],
        caseStudy: {
          client: 'FinTech & Insurance Risk Analytics Platform',
          challenge:
            'Nightly batch jobs introduced 24-hour fraud detection lag and made prior-quarter actuarial restatements non-reproducible.',
          solution:
            'Engineered a streaming Event Hubs + bitemporal Delta Lakehouse with automated GL parity checks and zero-trust Key Vault controls.',
          results: [
            'Sub-second fraud anomaly detection across 1M+ daily events',
            '100% reproducible point-in-time financial & actuarial snapshots',
            '30% compute cost savings via autoscaling & Liquid Clustering',
          ],
        },
      },
    },
  },
];

const ASSESSMENT_TEMPLATES = [
  {
    entity_type: 'assessment_template',
    slug: 'platforms-engineering',
    name: 'Platforms Engineering & Cloud Readiness Assessment',
    data: {
      slug: 'platforms-engineering',
      title: 'Platforms Engineering & Cloud Readiness Assessment',
      description:
        'Benchmark your Azure/AWS landing zones, Kubernetes clusters, Terraform/Bicep IaC, CI/CD pipelines, and Cloud FinOps maturity.',
      version: 1,
      is_active: true,
      content: {
        steps: [
          {
            id: 'cloud_foundation',
            icon: 'Cloud',
            title: 'Cloud & Infrastructure Footprint',
            description: 'Assess your current cloud architecture, IaC tooling, and container orchestration.',
            fields: [
              {
                id: 'primary_cloud',
                label: 'Primary Cloud Environment',
                type: 'radio-group',
                options: ['Microsoft Azure', 'AWS', 'Google Cloud', 'Multi-Cloud / Hybrid', 'On-Premise'],
              },
              {
                id: 'iac_tooling',
                label: 'Infrastructure as Code & Automation',
                type: 'checkbox-group',
                options: ['Terraform / OpenTofu', 'Azure Bicep', 'Kubernetes (AKS / EKS)', 'GitHub Actions / Azure DevOps', 'Manual / ClickOps'],
              },
            ],
          },
          {
            id: 'platform_goals',
            icon: 'Target',
            title: 'Reliability & FinOps Goals',
            description: 'Identify your top platform engineering priorities.',
            fields: [
              {
                id: 'priorities',
                label: 'Top Platform Priorities',
                type: 'checkbox-group',
                options: ['Azure / AWS Landing Zones', 'Kubernetes & Autoscaling', 'OIDC CI/CD & GitOps', 'OpenTelemetry Observability', 'Cloud FinOps Cost Reduction'],
              },
            ],
          },
        ],
      },
    },
  },
  {
    entity_type: 'assessment_template',
    slug: 'app-development',
    name: 'App Development (Web & Mobile) Discovery',
    data: {
      slug: 'app-development',
      title: 'App Development (Web & Mobile) Discovery',
      description:
        'Plan the architecture for your next full-stack web application, cloud API layer, and native or cross-platform mobile experience.',
      version: 1,
      is_active: true,
      content: {
        steps: [
          {
            id: 'scope',
            icon: 'Code',
            title: 'Web & Mobile Scope',
            description: 'Define your target client surfaces and user base.',
            fields: [
              {
                id: 'platforms',
                label: 'Target Platforms',
                type: 'checkbox-group',
                options: ['Web (React / Next.js)', 'iOS Native (Swift)', 'Android Native (Kotlin)', 'Cross-Platform (React Native / Flutter / MAUI)', 'REST / GraphQL APIs'],
              },
              {
                id: 'user_base',
                label: 'Target Audience',
                type: 'radio-group',
                options: ['Internal Employees (B2E)', 'Business Clients (B2B SaaS)', 'Consumers (B2C)', 'New Product MVP'],
              },
            ],
          },
          {
            id: 'integrations',
            icon: 'Smartphone',
            title: 'Backend & Mobile Capabilities',
            description: 'Align your application with existing systems and mobile workflows.',
            fields: [
              {
                id: 'capabilities',
                label: 'Required Capabilities',
                type: 'checkbox-group',
                options: ['Entra ID / OAuth2 SSO', 'Offline-First Mobile Sync', 'Push Notifications', 'Payment / Billing Integration', 'AI Copilot / RAG Integration'],
              },
              {
                id: 'notes',
                label: 'Key Integrations or Legacy Systems',
                type: 'textarea',
                placeholder: 'e.g., Salesforce, SAP, Stripe, PostgreSQL, existing mobile apps...',
              },
            ],
          },
        ],
      },
    },
  },
  {
    entity_type: 'assessment_template',
    slug: 'cybersecurity',
    name: 'Cybersecurity & Zero-Trust Posture Assessment',
    data: {
      slug: 'cybersecurity',
      title: 'Cybersecurity & Zero-Trust Posture Assessment',
      description:
        'Evaluate your identity federation, cloud security posture (CSPM), SIEM/SOC monitoring, DevSecOps pipeline, and compliance readiness.',
      version: 1,
      is_active: true,
      content: {
        steps: [
          {
            id: 'security_posture',
            icon: 'Shield',
            title: 'Security & Identity Posture',
            description: 'Review your current identity, network, and cloud security controls.',
            fields: [
              {
                id: 'compliance_frameworks',
                label: 'Target Compliance Frameworks',
                type: 'checkbox-group',
                options: ['SOC 2 Type II', 'HIPAA', 'PCI-DSS', 'NIST CSF / CIS', 'FedRAMP / StateRAMP'],
              },
              {
                id: 'iam_maturity',
                label: 'Identity & Access Maturity',
                type: 'radio-group',
                options: ['Zero Trust (Entra ID + MFA + Conditional Access)', 'Partial SSO / Mixed Passwords', 'Legacy Active Directory / VPN', 'Starting Security Modernization'],
              },
            ],
          },
          {
            id: 'secops_goals',
            icon: 'Lock',
            title: 'Threat Detection & DevSecOps',
            description: 'Pinpoint the security capabilities you need next.',
            fields: [
              {
                id: 'focus_areas',
                label: 'Priority Initiatives',
                type: 'checkbox-group',
                options: ['Microsoft Sentinel SIEM / SOC', 'Defender for Cloud / CSPM', 'DevSecOps SAST / SBOM / Secrets Scanning', 'Zero-Trust Network & WAF', 'Automated Audit Evidence'],
              },
            ],
          },
        ],
      },
    },
  },
];

async function main() {
  const env = loadEnv(ENV_PATH);
  const url = env.CLOUDBAUD_SUPABASE_SPOKE_URL;
  const key = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }

  const client = createRestClient(url, key);

  // 1. Align portal_nav_item entities (4 active bootcamps + soft-archive superseded AI Engineering item)
  for (const item of PORTAL_NAV_ITEMS) {
    const res = await upsertEntity(client, item);
    console.log(`[portal_nav_item] ${res.action}: ${item.name} (${res.row.slug})`);
  }
  const archivedNav = await softArchiveEntity(client, {
    id: 'ba51f50a-986a-44cf-a5be-05c1aee9765a',
    entity_type: 'portal_nav_item',
    slug: 'pnav-9098ade3-dbd9-4f0e-9bc6-dd31f02e0291',
  });
  console.log(`[portal_nav_item] ${archivedNav.action}: AI Engineering (soft-archived)`);

  // 2. Align industry entities (6 active industries + soft-archive superseded Technology row)
  for (const ind of INDUSTRIES) {
    const res = await upsertEntity(client, ind);
    console.log(`[industry] ${res.action}: ${ind.name} (${res.row.slug})`);
  }
  const archivedInd = await softArchiveEntity(client, {
    id: 'b89f6462-08f4-46de-8284-4f0a648871a1',
    entity_type: 'industry',
    slug: 'ind-technology',
  });
  console.log(`[industry] ${archivedInd.action}: Technology (soft-archived)`);

  // 3. Upsert assessment_template entities for the new/aligned pillars
  for (const tmpl of ASSESSMENT_TEMPLATES) {
    const res = await upsertEntity(client, tmpl);
    console.log(`[assessment_template] ${res.action}: ${tmpl.slug} (${res.row.id})`);
  }

  // 4. Append-only audit event (idempotent)
  const existingEvent = await client.select(
    'saas',
    'events',
    `select=id&event_type=eq.portal.bootcamp_alignment_seeded&entity_slug=eq.portal-alignment-2026-12-18&limit=1`
  );
  if (!Array.isArray(existingEvent) || existingEvent.length === 0) {
    const ev = await client.insert('saas', 'events', {
      app_slug: 'cloudbaud',
      entity_type: 'portal_nav_item',
      entity_slug: 'portal-alignment-2026-12-18',
      event_type: 'portal.bootcamp_alignment_seeded',
      actor: ACTOR_EMAIL,
      payload: {
        operation_key: OPERATION_KEY,
        bootcamps: ['Platforms Engineering', 'Data Engineering', 'App Development', 'Cybersecurity'],
        industries: ['eCommerce', 'Public Sector', 'Marketing', 'IT', 'Healthcare', 'Finance'],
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
