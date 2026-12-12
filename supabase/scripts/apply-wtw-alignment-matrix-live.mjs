#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(envPath) {
  const raw = fs.readFileSync(envPath, 'utf8');
  const map = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map[key] = val;
  }
  return map;
}

const ALIGNMENT_MATRIX = [
  // Required — Cloud & Platform Architecture (2)
  {
    id: 'req-cloud-architecture-yoe',
    tier: 'Required',
    category: 'Cloud & Platform Architecture',
    requirement:
      '7+ years of solution or cloud architecture experience (Azure strongly preferred) with hands-on Azure AI Foundry and core Azure AI services.',
    yoe: '25+ yrs Microsoft stack · 10+ yrs Azure/Cloud · 4+ yrs Azure AI Foundry/Studio',
    matchLevel: 'Exceeds',
    evidence:
      'Over 25 years architecting Microsoft cloud, M365, and enterprise data platforms (including 10 years in Microsoft Consulting Services) plus 5+ years delivering production GenAI. At CloudBaud (2023–Present), designed end-to-end Azure AI Studio / Azure AI Foundry, Azure OpenAI, Azure AI Search, and Form Recognizer/OCR architectures.',
    employers: ['CloudBaud, LLC', 'Costco Wholesale', 'Providence Health', 'Microsoft MCS'],
  },
  {
    id: 'req-well-architected-scale',
    tier: 'Required',
    category: 'Cloud & Platform Architecture',
    requirement:
      'Demonstrated experience designing cloud-native, enterprise-scale solutions with strong grasp of Well-Architected Framework pillars (reliability, security, cost optimization, operational excellence).',
    yoe: '15+ yrs enterprise Well-Architected delivery',
    matchLevel: 'Exceeds',
    evidence:
      'Architected high-scale, fault-tolerant platforms: 100,000 TPS QoS telemetry (Kafka, Cassandra, Elasticsearch, Grafana) and Azure APIM marketplace at T-Mobile; Zero Trust private-endpoint Azure architectures at Providence Health; Terraform IaC & FinOps/CI/CD reducing manual deployment effort by 80% at Costco; and federal/state platforms serving 15K–20K+ users ($29M annual IRS savings) at Microsoft MCS.',
    employers: ['Costco Wholesale', 'Providence Health', 'T-Mobile USA', 'Microsoft MCS'],
  },

  // Required — AI & Agentic Platforms (5)
  {
    id: 'req-copilot-studio-agents',
    tier: 'Required',
    category: 'AI & Agentic Platforms',
    requirement:
      'Hands-on architecture experience with Microsoft Copilot Studio — designing agents, topics, tools, and orchestration for enterprise scenarios.',
    yoe: '5+ yrs Copilot extensibility, PVA & conversational AI',
    matchLevel: 'Strong Match',
    evidence:
      'Designed Power Virtual Agents (Copilot Studio predecessor) and Power Automate conversational workflows during federal/enterprise modernization (US Corps of Engineers / Hannibal Industries, 2020–2022), Azure OpenAI conversational workflows at Chevron (2021–2022), and production Copilot-style assistants, Function Calling, and Teams Toolkit / Graph API / SPFx Copilot extensibility at CloudBaud (2023–Present).',
    employers: ['CloudBaud, LLC', 'Chevron', 'US Corps of Engineers', 'Hannibal Industries'],
  },
  {
    id: 'req-azure-ai-foundry-mcp',
    tier: 'Required',
    category: 'AI & Agentic Platforms',
    requirement:
      'Working knowledge of Azure AI Foundry (agent service, model catalogue, evaluations) and MCP (Model Context Protocol) as an integration pattern.',
    yoe: '3+ yrs Azure AI Studio/Foundry, model catalogs & tool protocols',
    matchLevel: 'Strong Match',
    evidence:
      'Architected Azure AI Studio / Foundry workflows incorporating model registries, automated evaluation harnesses, Function Calling / structured tool orchestration, and fine-tuning across GPT, LLaMA, Phi, and DeepSeek on Azure ML & Databricks at CloudBaud, alongside governed connector/tool boundaries aligned with MCP server security patterns.',
    employers: ['CloudBaud, LLC', 'Costco Wholesale', 'Providence Health'],
  },
  {
    id: 'req-rag-grounding-strategy',
    tier: 'Required',
    category: 'AI & Agentic Platforms',
    requirement:
      'Solid understanding of RAG and knowledge-grounding design — chunking, retrieval strategy, Azure AI Search or vector stores, grounding evaluation, and RAG vs. fine-tuning vs. tool-use judgment.',
    yoe: '5+ yrs vector RAG, Azure AI Search & enterprise search',
    matchLevel: 'Exceeds',
    evidence:
      'Built production vector RAG systems combining Azure AI Search, SharePoint, Microsoft Fabric/OneLake, Synapse, and Databricks (CloudBaud, Costco), selected fine-tuning (GPT, LLaMA, Phi, DeepSeek) vs. RAG vs. Function Calling based on latency, freshness, and accuracy trade-offs, and previously architected enterprise search & Office Graph/Delve solutions at Microsoft MCS.',
    employers: ['CloudBaud, LLC', 'Costco Wholesale', 'Microsoft MCS'],
  },
  {
    id: 'req-prototype-to-production-llms',
    tier: 'Required',
    category: 'AI & Agentic Platforms',
    requirement:
      'Experience taking AI or agent solutions from prototype into production, including evaluation frameworks, security hardening, observability, and release gating.',
    yoe: '4+ yrs production GenAI & LLMOps governance',
    matchLevel: 'Strong Match',
    evidence:
      'Implemented production LLMOps pipelines at CloudBaud (model registries, CI/CD, data lineage, evaluation gates), enforced HIPAA Zero Trust PHI isolation (DLP, RBAC, private-network-only Azure services) at Providence Health (2024–2025), and delivered Databricks LLM data-quality checks, Unity Catalog lineage/auditing, and Grafana + Azure Monitor KPI dashboards at Costco (2025).',
    employers: ['CloudBaud, LLC', 'Providence Health', 'Costco Wholesale'],
  },
  {
    id: 'req-enterprise-agent-buy-vs-build',
    tier: 'Required',
    category: 'AI & Agentic Platforms',
    requirement:
      'Familiarity with enterprise agent platforms (e.g., Moveworks, Lyzr) and the judgment to assess fit-for-purpose and build vs. buy.',
    yoe: '10+ yrs ServiceNow, Copilot & SaaS buy-vs-build governance',
    matchLevel: 'Transferable Match',
    evidence:
      'Brings 10 years of ServiceNow (Core Capabilities) and enterprise ITSM/CRM integration experience alongside Microsoft Copilot Studio, Azure AI Foundry, and Dynamics 365 rather than direct Moveworks or Lyzr deployments; routinely guides executive build-vs-buy decisions balancing native M365 licensing, security posture, and extensibility.',
    employers: ['CloudBaud, LLC', 'T-Mobile USA', 'Otis Elevator', 'Microsoft MCS'],
  },

  // Required — Pro-Code Fluency & Engineering Governance (3)
  {
    id: 'req-pro-code-csharp-python',
    tier: 'Required',
    category: 'Pro-Code Fluency & Engineering Governance',
    requirement:
      'Solid working knowledge of Python or C# at code-review depth — able to read, review, critique production code, challenge technical designs, and guide pro-code engineers.',
    yoe: '20+ yrs C#/.NET · 6+ yrs Python & PySpark',
    matchLevel: 'Exceeds',
    evidence:
      'Hands-on C#/.NET Core microservices and Azure Functions across Chevron, Otis Elevator, Hannibal Industries, and Microsoft MCS; Python telemetry benchmarking (Python vs Go at 100K TPS) and directing/reviewing 80 developers at T-Mobile; Python & Spark/Delta Lake data-quality and LLM pipelines at Costco.',
    employers: ['Chevron', 'T-Mobile USA', 'Costco Wholesale', 'Otis Elevator'],
  },
  {
    id: 'req-rest-api-oauth-entra',
    tier: 'Required',
    category: 'Pro-Code Fluency & Engineering Governance',
    requirement:
      'Solid working knowledge of REST APIs, SDKs, and authentication/authorization patterns (OAuth 2.0 / OIDC, Entra ID app registrations, managed identity, on-behalf-of flows).',
    yoe: '12+ yrs REST APIs, Azure APIM & Entra ID / OAuth 2.0',
    matchLevel: 'Exceeds',
    evidence:
      'Architected T-Mobile’s Azure API Management vendor marketplace enforcing OAuth 2.0/OIDC and throttling plus Entra ID custom claims; secured Chevron’s Azure APIM + Functions + Azure OpenAI gateway using certificates, MSAL, Entra ID/Key Vault, and Redis; implemented least-privilege RBAC and private endpoints at Providence and CloudBaud.',
    employers: ['Chevron', 'T-Mobile USA', 'Providence Health', 'CloudBaud, LLC'],
  },
  {
    id: 'req-modern-engineering-cicd-iac',
    tier: 'Required',
    category: 'Pro-Code Fluency & Engineering Governance',
    requirement:
      'Working understanding of modern engineering practice — version control, code review, CI/CD, and infrastructure-as-code — sufficient to set standards and hold delivery teams to them.',
    yoe: '10+ yrs CI/CD, IaC & engineering standards',
    matchLevel: 'Exceeds',
    evidence:
      'Defined CI/CD and IaC standards across enterprises: Terraform + Azure DevOps cutting manual deployment effort by 80% at Costco; Terraform, Ansible, Azure Policy, Datadog, and Wiz security scanning in Azure DevOps at Otis; GitHub/Azure DevOps with Docker/Kubernetes at Chevron; code review governance across 80 developers at T-Mobile.',
    employers: ['Costco Wholesale', 'Otis Elevator', 'Chevron', 'T-Mobile USA'],
  },

  // Required — Low-Code & Automation Platforms (2)
  {
    id: 'req-power-platform-architecture',
    tier: 'Required',
    category: 'Low-Code & Automation Platforms',
    requirement:
      'Architecture-level knowledge of the Microsoft Power Platform: Power Apps, Power Automate, Copilot Studio, and AI Builder.',
    yoe: '6+ yrs Power Platform · 10+ yrs Dynamics 365/CRM · PL-900',
    matchLevel: 'Exceeds',
    evidence:
      'Architected Power Platform + Dynamics 365 Customer Service solutions (Canvas Apps, Power Automate, Dataverse, SharePoint, Power BI) at Otis Elevator (2022–2023); governed Power Apps & Power Automate workflows at Providence Health (2024–2025); and modernized legacy C#/ASP.NET apps onto Power Pages, PVA, Power Automate, and Dataverse at Hannibal/USACE.',
    employers: ['Otis Elevator', 'Providence Health', 'Hannibal Industries', 'US Corps of Engineers'],
  },
  {
    id: 'req-power-platform-alm-governance',
    tier: 'Required',
    category: 'Low-Code & Automation Platforms',
    requirement:
      'Experience designing scalable, governed Power Platform solutions with sound ALM across environments.',
    yoe: '6+ yrs Power Platform ALM, Dataverse & DLP governance',
    matchLevel: 'Exceeds',
    evidence:
      'Established multi-environment Dataverse solution boundaries, DLP policies, RBAC controls, and automated Azure DevOps deployment pipelines combining low-code Power Platform makers with pro-code C#/Azure Functions extensions at Otis Elevator, Providence Health, and Hannibal Industries.',
    employers: ['Otis Elevator', 'Providence Health', 'Hannibal Industries'],
  },

  // Required — M365 & Enterprise Integration (2)
  {
    id: 'req-m365-sharepoint-teams-identity',
    tier: 'Required',
    category: 'M365 & Enterprise Integration',
    requirement:
      'Strong familiarity with the M365 ecosystem (SharePoint, Teams, Dataverse) and identity & security (Entra ID, OAuth 2.0, managed identity) for AI solution design.',
    yoe: '15+ yrs SharePoint/M365 & Entra ID integration',
    matchLevel: 'Exceeds',
    evidence:
      'Led migration of 10,000+ SharePoint sites to SharePoint Online with SPFx (React/TypeScript), Power Automate, and Entra ID custom claims at T-Mobile; builds Copilot extensibility using Teams Toolkit, Microsoft Graph API, SPFx, and Dataverse at CloudBaud; architected SharePoint & search programs at Microsoft MCS.',
    employers: ['T-Mobile USA', 'CloudBaud, LLC', 'Providence Health', 'Microsoft MCS'],
  },
  {
    id: 'req-enterprise-systems-integration',
    tier: 'Required',
    category: 'M365 & Enterprise Integration',
    requirement:
      'Integration architecture connecting AI capabilities cleanly to M365, ServiceNow, ERP, HR, and enterprise data platforms via connectors, MCP, and APIs.',
    yoe: '10 yrs ServiceNow · 15+ yrs Dynamics/ERP & APIM integration',
    matchLevel: 'Exceeds',
    evidence:
      'Combines 10 years of ServiceNow (Core Capabilities) experience with enterprise Dynamics CRM/365 ERP/case-management modernization (IRS, State of Alaska, Otis, Chevron, USACE) and governed Azure APIM / Azure Functions / Microsoft Graph integration layers.',
    employers: ['Microsoft MCS', 'Otis Elevator', 'Chevron', 'T-Mobile USA'],
  },

  // Required — Communication & Ways of Working (3)
  {
    id: 'req-stakeholder-communication',
    tier: 'Required',
    category: 'Communication & Ways of Working',
    requirement:
      'Exceptional ability to communicate complex technical concepts to non-technical senior stakeholders.',
    yoe: '20+ yrs executive advisory, teaching & public speaking',
    matchLevel: 'Exceeds',
    evidence:
      'Served 10 years as a senior Microsoft Consulting Services architect advising IRS, State of Alaska, CA/KY agency, and Fortune 500 leadership; CFO ThinkWeek Recognition (2007, 2008) & STAR Award at Microsoft; Toronto Conference Speaker (Office Graph/Delve/SharePoint); and Seattle Central College Instructor (2020–Present).',
    employers: ['Microsoft MCS', 'CloudBaud, LLC', 'Seattle Central College'],
  },
  {
    id: 'req-ai-rapid-prototyping',
    tier: 'Required',
    category: 'Communication & Ways of Working',
    requirement:
      'Comfortable with AI-assisted rapid prototyping to validate concepts quickly and unblock delivery teams.',
    yoe: '5+ yrs AI-assisted rapid prototyping & MVP acceleration',
    matchLevel: 'Exceeds',
    evidence:
      'Continuously builds runnable MVPs and reference architectures at CloudBaud (RAG search, Function Calling, OCR pipelines, React/TypeScript workspaces, Supabase/Azure architectures) and unblocks client squads by proving integrations early before delegating scaled implementation.',
    employers: ['CloudBaud, LLC', 'Costco Wholesale', 'Chevron'],
  },
  {
    id: 'req-mentoring-delivery-vendors',
    tier: 'Required',
    category: 'Communication & Ways of Working',
    requirement:
      'Collaborative mindset with experience guiding and mentoring delivery teams, including vendor and partner engineers.',
    yoe: '15+ yrs technical leadership & team mentoring',
    matchLevel: 'Exceeds',
    evidence:
      'Directed 80 developers including offshore and vendor teams with hands-on architecture reviews and mentoring at T-Mobile; led ETL/MDM engineering groups at Microsoft HQ/MSN; and partnered closely with client, offshore, and vendor delivery teams across Costco, Providence, Otis, and Chevron.',
    employers: ['T-Mobile USA', 'Microsoft', 'Costco Wholesale', 'Otis Elevator'],
  },

  // Preferred Qualifications (5)
  {
    id: 'pref-microsoft-certifications',
    tier: 'Preferred',
    category: 'Preferred Qualifications',
    requirement:
      'Relevant Microsoft certifications: Azure Solutions Architect Expert (AZ-305), Azure AI Engineer Associate (AI-102), Power Platform Solution Architect Expert (PL-600) or Developer Associate (PL-400).',
    yoe: 'AZ-900, PL-900, DP-900, IASA Architecture & MCTS',
    matchLevel: 'Transferable Match',
    evidence:
      'Holds AZ-900 (Azure Fundamentals), PL-900 (Power Platform Fundamentals), DP-900 (Azure Data Fundamentals), IASA Architecture Certification, MCTS SQL Server Optimization & Performance, Six Sigma (Microsoft Internal), and APICS CPIM. While AZ-305/AI-102/PL-600 exam badges are not currently held, 10–25 years of hands-on Azure, Power Platform, and AI delivery provides deep command to sit those exams promptly if desired.',
    employers: ['CloudBaud, LLC', 'Microsoft MCS', 'Otis Elevator'],
  },
  {
    id: 'pref-modern-frontend-react-angular-ts',
    tier: 'Preferred',
    category: 'Preferred Qualifications',
    requirement:
      'Working knowledge of modern front-end frameworks and languages such as React, Angular, or TypeScript.',
    yoe: '8+ yrs React, Angular & TypeScript',
    matchLevel: 'Strong Match',
    evidence:
      'Built enterprise SPFx web parts in React & TypeScript across T-Mobile’s SharePoint Online ecosystem, delivered Angular + .NET Core enterprise modules at Chevron, and actively builds React + TypeScript workspaces at CloudBaud (including this workspace platform).',
    employers: ['CloudBaud, LLC', 'T-Mobile USA', 'Chevron'],
  },
  {
    id: 'pref-cicd-terraform-bicep',
    tier: 'Preferred',
    category: 'Preferred Qualifications',
    requirement:
      'Hands-on CI/CD experience (Azure DevOps Pipelines or GitHub Actions) and infrastructure-as-code (Bicep or Terraform).',
    yoe: '8+ yrs Azure DevOps, GitHub Actions & Terraform/Ansible',
    matchLevel: 'Exceeds',
    evidence:
      'Implemented Terraform IaC + Azure DevOps CI/CD at Costco (cutting manual deployment effort by 80%), Terraform + Ansible + Azure Policy + Wiz scanning in Azure DevOps at Otis Elevator, and GitHub Actions / Azure DevOps with Docker & Kubernetes at Chevron.',
    employers: ['Costco Wholesale', 'Otis Elevator', 'Chevron'],
  },
  {
    id: 'pref-regulated-industry-privacy-audit',
    tier: 'Preferred',
    category: 'Preferred Qualifications',
    requirement:
      'Experience delivering AI/data solutions in a regulated industry (financial services, insurance, or similar) with data privacy and audit obligations.',
    yoe: '15+ yrs HIPAA, CJIS & federal compliance',
    matchLevel: 'Exceeds',
    evidence:
      'Delivered HIPAA-compliant Zero Trust PHI boundaries and private-network Azure controls at Providence Health (2024–2025); CJIS-adjacent Unity Catalog governance, lineage, and auditability at Costco (2025) and federal middleware at USACE (2021–2022); plus IRS ($29M annual savings), State of Alaska, CA/KY agencies, and LA High Court.',
    employers: ['Providence Health', 'Costco Wholesale', 'US Corps of Engineers', 'Microsoft MCS'],
  },
  {
    id: 'pref-multi-vendor-partner-delivery',
    tier: 'Preferred',
    category: 'Preferred Qualifications',
    requirement:
      'Experience working alongside vendor or partner delivery teams in a multi-vendor model.',
    yoe: '12+ yrs multi-vendor & offshore collaboration',
    matchLevel: 'Exceeds',
    evidence:
      'Directed 80 developers spanning internal, offshore, and vendor partners at T-Mobile, coordinated multi-vendor enterprise modernization across Otis Elevator, Chevron, Providence Health, and Costco, and led complex public-sector partner deliveries at Microsoft Consulting Services.',
    employers: ['T-Mobile USA', 'Otis Elevator', 'Costco Wholesale', 'Microsoft MCS'],
  },
];

async function main() {
  const repoRoot = path.resolve(import.meta.dirname, '..', '..');
  const envPath = path.join(repoRoot, '.env');
  if (!fs.existsSync(envPath)) {
    throw new Error(`Missing .env at ${envPath}`);
  }
  const env = loadEnvFile(envPath);
  const spokeUrl = env.CLOUDBAUD_SUPABASE_SPOKE_URL;
  const serviceKey = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY;
  if (!spokeUrl || !serviceKey) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }

  const readRes = await fetch(
    `${spokeUrl}/rest/v1/entities?app_slug=eq.cloudbaud&entity_type=eq.job_application&slug=eq.wtw-ai-architect&select=id,slug,name,data`,
    {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Accept-Profile': 'saas',
      },
    }
  );
  if (!readRes.ok) {
    throw new Error(`Failed reading wtw-ai-architect entity: ${readRes.status} ${await readRes.text()}`);
  }
  const rows = await readRes.json();
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('wtw-ai-architect job_application entity not found in saas.entities');
  }

  const row = rows[0];
  const existingData = row.data && typeof row.data === 'object' ? row.data : {};
  const mergedData = {
    ...existingData,
    alignmentMatrix: ALIGNMENT_MATRIX,
  };
  const nowIso = new Date().toISOString();

  const patchRes = await fetch(
    `${spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(row.id)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Accept-Profile': 'saas',
        'Content-Profile': 'saas',
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        data: mergedData,
        updated_at: nowIso,
      }),
    }
  );
  if (!patchRes.ok) {
    throw new Error(`Failed patching alignmentMatrix: ${patchRes.status} ${await patchRes.text()}`);
  }
  const updatedRows = await patchRes.json();
  const savedMatrix = updatedRows[0]?.data?.alignmentMatrix || [];
  const requiredCount = savedMatrix.filter((item) => item.tier === 'Required').length;
  const preferredCount = savedMatrix.filter((item) => item.tier === 'Preferred').length;

  const eventPayload = {
    app_slug: 'cloudbaud',
    entity_id: row.id,
    entity_type: 'job_application',
    entity_slug: 'wtw-ai-architect',
    event_type: 'job_application.alignment_matrix_updated',
    actor: 'apply-wtw-alignment-matrix-live.mjs',
    payload: {
      operation_key: 'apply-wtw-alignment-matrix:cloudbaud:wtw-ai-architect:v1',
      total: savedMatrix.length,
      required: requiredCount,
      preferred: preferredCount,
      updated_at: nowIso,
    },
  };

  const eventRes = await fetch(`${spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Accept-Profile': 'saas',
      'Content-Profile': 'saas',
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(eventPayload),
  });
  if (!eventRes.ok) {
    throw new Error(`Failed appending audit event: ${eventRes.status} ${await eventRes.text()}`);
  }

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        entitySlug: row.slug,
        entityId: row.id,
        total: savedMatrix.length,
        required: requiredCount,
        preferred: preferredCount,
        eventLogged: true,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
