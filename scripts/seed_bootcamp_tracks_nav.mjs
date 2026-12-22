import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../.env');

const APP_SLUG = 'cloudbaud';
const WORKSPACE_SLUGS = ['sc-cont-education', 'sc-bootcamp'];
const ADMIN_ROLES = ['app_admin', 'sys_admin', 'client_admin', 'architect'];
const OPERATION_KEY = 'seed:sc-cont-education:bootcamp-tracks-l3-l4-2026-12-21';
const ACTOR = 'jish.nath@cloudbaud.com';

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
  const baseUrl = String(url || '').replace(/\/$/, '');
  const baseHeaders = {
    apikey: key,
    'Content-Type': 'application/json',
  };
  if (!String(key || '').startsWith('sb_secret_')) {
    baseHeaders.Authorization = `Bearer ${key}`;
  }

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

function stableJson(val) {
  if (Array.isArray(val)) return '[' + val.map(stableJson).join(',') + ']';
  if (val && typeof val === 'object') {
    const keys = Object.keys(val).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableJson(val[k])).join(',') + '}';
  }
  return JSON.stringify(val);
}

async function upsertNavItem(client, { slug, name, data }) {
  const existing = await client.select(
    'saas',
    'entities',
    `select=id,slug,name,status,is_active,data&app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.${encodeURIComponent(slug)}&limit=1`
  );
  if (Array.isArray(existing) && existing.length > 0) {
    const row = existing[0];
    const unchanged =
      row.name === name &&
      row.status === 'ACTIVE' &&
      row.is_active === true &&
      stableJson(row.data || {}) === stableJson(data);
    if (unchanged) {
      return { action: 'unchanged', row };
    }
    const updated = await client.patch('saas', 'entities', `id=eq.${row.id}`, {
      name,
      status: 'ACTIVE',
      is_active: true,
      data,
    });
    return { action: 'updated', row: updated || row };
  }
  const inserted = await client.insert('saas', 'entities', {
    app_slug: APP_SLUG,
    entity_type: 'nav_item',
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
    `select=id,metadata,is_active&app_slug=eq.${APP_SLUG}&from_entity_id=eq.${fromId}&to_entity_id=eq.${toId}&relationship_type=eq.nav_contains&limit=1`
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
    app_slug: APP_SLUG,
    from_entity_id: fromId,
    to_entity_id: toId,
    relationship_type: 'nav_contains',
    metadata: { order },
    is_active: true,
  });
  return 'inserted';
}

// ---------------------------------------------------------------------------
// Track L3 + L4 Navigation Definitions (24 L3s, 87 L4s)
// ---------------------------------------------------------------------------
const TRACK_NAV_DEFS = [
  {
    trackSlug: 'track-cloud-infrastructure',
    parentL2Key: 'app_bootcamp_cloud_infra',
    basePath: '/curriculum/platforms-engineering',
    l3s: [
      {
        nav_key: 'l3_pe_overview',
        slug: 'overview',
        label: 'Track Overview',
        rank: 10,
        landing_page: '/curriculum/platforms-engineering/overview',
        description: 'Platforms Engineering track summary, schedule, clock hours, tuition & ETPL filing status',
        l4s: [
          { nav_key: 'l4_pe_ov_summary', slug: 'summary', label: 'Program Summary', icon: 'file-text', rank: 10, landing_page: '/curriculum/platforms-engineering/overview/summary' },
          { nav_key: 'l4_pe_ov_schedule', slug: 'schedule', label: 'Schedule & Clock Hours', icon: 'calendar', rank: 20, landing_page: '/curriculum/platforms-engineering/overview/schedule' },
          { nav_key: 'l4_pe_ov_etpl', slug: 'etpl', label: 'Tuition & ETPL Filing', icon: 'dollar-sign', rank: 30, landing_page: '/curriculum/platforms-engineering/overview/etpl' },
        ],
      },
      {
        nav_key: 'l3_pe_modules',
        slug: 'modules',
        label: 'Syllabus & Modules',
        rank: 20,
        landing_page: '/curriculum/platforms-engineering/modules',
        description: '24-week, 480-hour syllabus broken into 5 core modules',
        l4s: [
          { nav_key: 'l4_pe_mod_1', slug: 'networking', label: 'M1: Networking Foundations', icon: 'boxes', rank: 10, landing_page: '/curriculum/platforms-engineering/modules/networking' },
          { nav_key: 'l4_pe_mod_2', slug: 'azure-core', label: 'M2: Azure Core Infrastructure', icon: 'boxes', rank: 20, landing_page: '/curriculum/platforms-engineering/modules/azure-core' },
          { nav_key: 'l4_pe_mod_3', slug: 'automation', label: 'M3: Automation & Monitoring', icon: 'boxes', rank: 30, landing_page: '/curriculum/platforms-engineering/modules/automation' },
          { nav_key: 'l4_pe_mod_4', slug: 'platform-ops', label: 'M4: Platform Operations', icon: 'boxes', rank: 40, landing_page: '/curriculum/platforms-engineering/modules/platform-ops' },
          { nav_key: 'l4_pe_mod_5', slug: 'capstone', label: 'M5: Platform Build Capstone', icon: 'target', rank: 50, landing_page: '/curriculum/platforms-engineering/modules/capstone' },
        ],
      },
      {
        nav_key: 'l3_pe_labs',
        slug: 'labs',
        label: 'BYOC Azure Labs',
        rank: 30,
        landing_page: '/curriculum/platforms-engineering/labs',
        description: '5 industry-contextualized Azure BYOC lab blueprints',
        l4s: [
          { nav_key: 'l4_pe_lab_finance', slug: 'finance', label: 'Finance: Hub-Spoke Landing Zone', icon: 'flask-conical', rank: 10, landing_page: '/curriculum/platforms-engineering/labs/finance' },
          { nav_key: 'l4_pe_lab_it', slug: 'it', label: 'IT: Enterprise Identity & DNS', icon: 'flask-conical', rank: 20, landing_page: '/curriculum/platforms-engineering/labs/it' },
          { nav_key: 'l4_pe_lab_healthcare', slug: 'healthcare', label: 'Healthcare: HIPAA-Ready VNet', icon: 'flask-conical', rank: 30, landing_page: '/curriculum/platforms-engineering/labs/healthcare' },
          { nav_key: 'l4_pe_lab_hospitality', slug: 'hospitality', label: 'Hospitality: Multi-Region Failover', icon: 'flask-conical', rank: 40, landing_page: '/curriculum/platforms-engineering/labs/hospitality' },
          { nav_key: 'l4_pe_lab_legal', slug: 'legal', label: 'Legal: Immutable Backup & Governance', icon: 'flask-conical', rank: 50, landing_page: '/curriculum/platforms-engineering/labs/legal' },
        ],
      },
      {
        nav_key: 'l3_pe_certs',
        slug: 'certifications',
        label: 'Certifications',
        rank: 40,
        landing_page: '/curriculum/platforms-engineering/certifications',
        description: 'Bundled certification exams, domains, vouchers & proctoring plan',
        l4s: [
          { nav_key: 'l4_pe_cert_az104', slug: 'az-104', label: 'Microsoft AZ-104 (Azure Admin)', icon: 'check-circle-2', rank: 10, landing_page: '/curriculum/platforms-engineering/certifications/az-104' },
          { nav_key: 'l4_pe_cert_n10009', slug: 'n10-009', label: 'CompTIA Network+ (N10-009)', icon: 'check-circle-2', rank: 20, landing_page: '/curriculum/platforms-engineering/certifications/n10-009' },
          { nav_key: 'l4_pe_cert_vouchers', slug: 'vouchers', label: 'Vouchers & Proctoring Plan', icon: 'dollar-sign', rank: 30, landing_page: '/curriculum/platforms-engineering/certifications/vouchers' },
        ],
      },
      {
        nav_key: 'l3_pe_capstone',
        slug: 'capstone',
        label: 'Capstone & Portfolio',
        rank: 50,
        landing_page: '/curriculum/platforms-engineering/capstone',
        description: 'Capstone architecture brief, grading rubric & USJobs portfolio artifacts',
        l4s: [
          { nav_key: 'l4_pe_cap_brief', slug: 'brief', label: 'Platform Architecture Brief', icon: 'file-text', rank: 10, landing_page: '/curriculum/platforms-engineering/capstone/brief' },
          { nav_key: 'l4_pe_cap_rubric', slug: 'rubric', label: 'Grading Rubric & Demo', icon: 'target', rank: 20, landing_page: '/curriculum/platforms-engineering/capstone/rubric' },
          { nav_key: 'l4_pe_cap_portfolio', slug: 'portfolio', label: 'GitHub & USJobs Portfolio', icon: 'building-2', rank: 30, landing_page: '/curriculum/platforms-engineering/capstone/portfolio' },
        ],
      },
      {
        nav_key: 'l3_pe_sprints',
        slug: 'sprints',
        label: 'Sprint Build Plan',
        rank: 60,
        landing_page: '/curriculum/platforms-engineering/sprints',
        description: 'M2 milestone sprint deliverables, instructor & lab readiness',
        l4s: [
          { nav_key: 'l4_pe_sp_all', slug: 'all', label: 'All Track Deliverables', icon: 'calendar', rank: 10, landing_page: '/curriculum/platforms-engineering/sprints/all' },
          { nav_key: 'l4_pe_sp_milestone', slug: 'milestone', label: 'M2 Milestone Sprints', icon: 'target', rank: 20, landing_page: '/curriculum/platforms-engineering/sprints/milestone' },
          { nav_key: 'l4_pe_sp_readiness', slug: 'readiness', label: 'Instructor & Lab Readiness', icon: 'check-circle-2', rank: 30, landing_page: '/curriculum/platforms-engineering/sprints/readiness' },
        ],
      },
    ],
  },
  {
    trackSlug: 'track-ai-data',
    parentL2Key: 'app_bootcamp_ai_data',
    basePath: '/curriculum/ai-data',
    l3s: [
      {
        nav_key: 'l3_ad_overview',
        slug: 'overview',
        label: 'Track Overview',
        rank: 10,
        landing_page: '/curriculum/ai-data/overview',
        description: 'AI + Data track summary, schedule, clock hours, tuition & ETPL filing status',
        l4s: [
          { nav_key: 'l4_ad_ov_summary', slug: 'summary', label: 'Program Summary', icon: 'file-text', rank: 10, landing_page: '/curriculum/ai-data/overview/summary' },
          { nav_key: 'l4_ad_ov_schedule', slug: 'schedule', label: 'Schedule & Clock Hours', icon: 'calendar', rank: 20, landing_page: '/curriculum/ai-data/overview/schedule' },
          { nav_key: 'l4_ad_ov_etpl', slug: 'etpl', label: 'Tuition & ETPL Filing', icon: 'dollar-sign', rank: 30, landing_page: '/curriculum/ai-data/overview/etpl' },
        ],
      },
      {
        nav_key: 'l3_ad_modules',
        slug: 'modules',
        label: 'Syllabus & Modules',
        rank: 20,
        landing_page: '/curriculum/ai-data/modules',
        description: '24-week, 480-hour AI + Data syllabus broken into 5 core modules',
        l4s: [
          { nav_key: 'l4_ad_mod_1', slug: 'python-sql', label: 'M1: Python, SQL & Data Modeling', icon: 'boxes', rank: 10, landing_page: '/curriculum/ai-data/modules/python-sql' },
          { nav_key: 'l4_ad_mod_2', slug: 'fabric-pipelines', label: 'M2: Pipelines & Microsoft Fabric', icon: 'boxes', rank: 20, landing_page: '/curriculum/ai-data/modules/fabric-pipelines' },
          { nav_key: 'l4_ad_mod_3', slug: 'ml-agents', label: 'M3: Machine Learning & Agents', icon: 'boxes', rank: 30, landing_page: '/curriculum/ai-data/modules/ml-agents' },
          { nav_key: 'l4_ad_mod_4', slug: 'mlops', label: 'M4: MLOps & Responsible AI', icon: 'boxes', rank: 40, landing_page: '/curriculum/ai-data/modules/mlops' },
          { nav_key: 'l4_ad_mod_5', slug: 'capstone', label: 'M5: Data Product Capstone', icon: 'target', rank: 50, landing_page: '/curriculum/ai-data/modules/capstone' },
        ],
      },
      {
        nav_key: 'l3_ad_labs',
        slug: 'labs',
        label: 'Fabric & AI Labs',
        rank: 30,
        landing_page: '/curriculum/ai-data/labs',
        description: '5 industry-contextualized Microsoft Fabric & AI BYOC lab blueprints',
        l4s: [
          { nav_key: 'l4_ad_lab_finance', slug: 'finance', label: 'Finance: Fraud & Risk Lakehouse', icon: 'flask-conical', rank: 10, landing_page: '/curriculum/ai-data/labs/finance' },
          { nav_key: 'l4_ad_lab_it', slug: 'it', label: 'IT: AIOps Telemetry & Anomaly ML', icon: 'flask-conical', rank: 20, landing_page: '/curriculum/ai-data/labs/it' },
          { nav_key: 'l4_ad_lab_healthcare', slug: 'healthcare', label: 'Healthcare: Clinical Outcomes Pipeline', icon: 'flask-conical', rank: 30, landing_page: '/curriculum/ai-data/labs/healthcare' },
          { nav_key: 'l4_ad_lab_hospitality', slug: 'hospitality', label: 'Hospitality: Demand Forecasting', icon: 'flask-conical', rank: 40, landing_page: '/curriculum/ai-data/labs/hospitality' },
          { nav_key: 'l4_ad_lab_legal', slug: 'legal', label: 'Legal: Document RAG & Extraction', icon: 'flask-conical', rank: 50, landing_page: '/curriculum/ai-data/labs/legal' },
        ],
      },
      {
        nav_key: 'l3_ad_certs',
        slug: 'certifications',
        label: 'Certifications',
        rank: 40,
        landing_page: '/curriculum/ai-data/certifications',
        description: 'Bundled AI-300 exam, CompTIA Data+ pathway, vouchers & proctoring plan',
        l4s: [
          { nav_key: 'l4_ad_cert_ai300', slug: 'ai-300', label: 'Microsoft AI-300 (MLOps Engineer)', icon: 'check-circle-2', rank: 10, landing_page: '/curriculum/ai-data/certifications/ai-300' },
          { nav_key: 'l4_ad_cert_da0002', slug: 'da0-002', label: 'CompTIA Data+ (DA0-002 Pathway)', icon: 'check-circle-2', rank: 20, landing_page: '/curriculum/ai-data/certifications/da0-002' },
          { nav_key: 'l4_ad_cert_vouchers', slug: 'vouchers', label: 'Vouchers & Proctoring Plan', icon: 'dollar-sign', rank: 30, landing_page: '/curriculum/ai-data/certifications/vouchers' },
        ],
      },
      {
        nav_key: 'l3_ad_capstone',
        slug: 'capstone',
        label: 'Capstone & Portfolio',
        rank: 50,
        landing_page: '/curriculum/ai-data/capstone',
        description: 'Data product capstone brief, model eval rubric & USJobs portfolio',
        l4s: [
          { nav_key: 'l4_ad_cap_brief', slug: 'brief', label: 'Data Product Architecture Brief', icon: 'file-text', rank: 10, landing_page: '/curriculum/ai-data/capstone/brief' },
          { nav_key: 'l4_ad_cap_rubric', slug: 'rubric', label: 'Model Eval & Demo Rubric', icon: 'target', rank: 20, landing_page: '/curriculum/ai-data/capstone/rubric' },
          { nav_key: 'l4_ad_cap_portfolio', slug: 'portfolio', label: 'GitHub & USJobs Portfolio', icon: 'building-2', rank: 30, landing_page: '/curriculum/ai-data/capstone/portfolio' },
        ],
      },
      {
        nav_key: 'l3_ad_sprints',
        slug: 'sprints',
        label: 'Sprint Build Plan',
        rank: 60,
        landing_page: '/curriculum/ai-data/sprints',
        description: 'M3 milestone sprint deliverables, instructor & lab readiness',
        l4s: [
          { nav_key: 'l4_ad_sp_all', slug: 'all', label: 'All Track Deliverables', icon: 'calendar', rank: 10, landing_page: '/curriculum/ai-data/sprints/all' },
          { nav_key: 'l4_ad_sp_milestone', slug: 'milestone', label: 'M3 Milestone Sprints', icon: 'target', rank: 20, landing_page: '/curriculum/ai-data/sprints/milestone' },
          { nav_key: 'l4_ad_sp_readiness', slug: 'readiness', label: 'Instructor & Lab Readiness', icon: 'check-circle-2', rank: 30, landing_page: '/curriculum/ai-data/sprints/readiness' },
        ],
      },
    ],
  },
  {
    trackSlug: 'track-full-stack',
    parentL2Key: 'app_bootcamp_full_stack',
    basePath: '/curriculum/full-stack',
    l3s: [
      {
        nav_key: 'l3_fs_overview',
        slug: 'overview',
        label: 'Track Overview',
        rank: 10,
        landing_page: '/curriculum/full-stack/overview',
        description: 'Full-Stack Development track summary, schedule, clock hours, tuition & ETPL',
        l4s: [
          { nav_key: 'l4_fs_ov_summary', slug: 'summary', label: 'Program Summary', icon: 'file-text', rank: 10, landing_page: '/curriculum/full-stack/overview/summary' },
          { nav_key: 'l4_fs_ov_schedule', slug: 'schedule', label: 'Schedule & Clock Hours', icon: 'calendar', rank: 20, landing_page: '/curriculum/full-stack/overview/schedule' },
          { nav_key: 'l4_fs_ov_etpl', slug: 'etpl', label: 'Tuition & ETPL Filing', icon: 'dollar-sign', rank: 30, landing_page: '/curriculum/full-stack/overview/etpl' },
        ],
      },
      {
        nav_key: 'l3_fs_modules',
        slug: 'modules',
        label: 'Syllabus & Modules',
        rank: 20,
        landing_page: '/curriculum/full-stack/modules',
        description: '24-week, 480-hour Full-Stack syllabus broken into 5 core modules',
        l4s: [
          { nav_key: 'l4_fs_mod_1', slug: 'programming-git', label: 'M1: Programming, DSA & Git', icon: 'boxes', rank: 10, landing_page: '/curriculum/full-stack/modules/programming-git' },
          { nav_key: 'l4_fs_mod_2', slug: 'frontend', label: 'M2: Modern Front-End Engineering', icon: 'boxes', rank: 20, landing_page: '/curriculum/full-stack/modules/frontend' },
          { nav_key: 'l4_fs_mod_3', slug: 'backend-apis', label: 'M3: Back-End APIs, DB & Auth', icon: 'boxes', rank: 30, landing_page: '/curriculum/full-stack/modules/backend-apis' },
          { nav_key: 'l4_fs_mod_4', slug: 'cloud-cicd', label: 'M4: Cloud Deploy, CI/CD & AI Apps', icon: 'boxes', rank: 40, landing_page: '/curriculum/full-stack/modules/cloud-cicd' },
          { nav_key: 'l4_fs_mod_5', slug: 'capstone', label: 'M5: Production App Capstone', icon: 'target', rank: 50, landing_page: '/curriculum/full-stack/modules/capstone' },
        ],
      },
      {
        nav_key: 'l3_fs_labs',
        slug: 'labs',
        label: 'Cloud App Labs',
        rank: 30,
        landing_page: '/curriculum/full-stack/labs',
        description: '5 industry-contextualized full-stack cloud application labs',
        l4s: [
          { nav_key: 'l4_fs_lab_finance', slug: 'finance', label: 'Finance: Ledger & Billing Web App', icon: 'flask-conical', rank: 10, landing_page: '/curriculum/full-stack/labs/finance' },
          { nav_key: 'l4_fs_lab_it', slug: 'it', label: 'IT: Service Desk & Incident Portal', icon: 'flask-conical', rank: 20, landing_page: '/curriculum/full-stack/labs/it' },
          { nav_key: 'l4_fs_lab_healthcare', slug: 'healthcare', label: 'Healthcare: Patient Intake & Scheduling', icon: 'flask-conical', rank: 30, landing_page: '/curriculum/full-stack/labs/healthcare' },
          { nav_key: 'l4_fs_lab_hospitality', slug: 'hospitality', label: 'Hospitality: Booking & Inventory API', icon: 'flask-conical', rank: 40, landing_page: '/curriculum/full-stack/labs/hospitality' },
          { nav_key: 'l4_fs_lab_legal', slug: 'legal', label: 'Legal: Case Intake & Matter Workflow', icon: 'flask-conical', rank: 50, landing_page: '/curriculum/full-stack/labs/legal' },
        ],
      },
      {
        nav_key: 'l3_fs_certs',
        slug: 'certifications',
        label: 'Certifications',
        rank: 40,
        landing_page: '/curriculum/full-stack/certifications',
        description: 'Bundled Microsoft AI-200 exam, voucher & proctoring plan',
        l4s: [
          { nav_key: 'l4_fs_cert_ai200', slug: 'ai-200', label: 'Microsoft AI-200 (AI Cloud Dev)', icon: 'check-circle-2', rank: 10, landing_page: '/curriculum/full-stack/certifications/ai-200' },
          { nav_key: 'l4_fs_cert_vouchers', slug: 'vouchers', label: 'Vouchers & Proctoring Plan', icon: 'dollar-sign', rank: 20, landing_page: '/curriculum/full-stack/certifications/vouchers' },
        ],
      },
      {
        nav_key: 'l3_fs_capstone',
        slug: 'capstone',
        label: 'Capstone & Portfolio',
        rank: 50,
        landing_page: '/curriculum/full-stack/capstone',
        description: 'Full-stack capstone brief, code review rubric & USJobs portfolio',
        l4s: [
          { nav_key: 'l4_fs_cap_brief', slug: 'brief', label: 'Full-Stack App Brief', icon: 'file-text', rank: 10, landing_page: '/curriculum/full-stack/capstone/brief' },
          { nav_key: 'l4_fs_cap_rubric', slug: 'rubric', label: 'Code Review & Demo Rubric', icon: 'target', rank: 20, landing_page: '/curriculum/full-stack/capstone/rubric' },
          { nav_key: 'l4_fs_cap_portfolio', slug: 'portfolio', label: 'GitHub & USJobs Portfolio', icon: 'building-2', rank: 30, landing_page: '/curriculum/full-stack/capstone/portfolio' },
        ],
      },
      {
        nav_key: 'l3_fs_sprints',
        slug: 'sprints',
        label: 'Sprint Build Plan',
        rank: 60,
        landing_page: '/curriculum/full-stack/sprints',
        description: 'M4 milestone sprint deliverables, instructor & lab readiness',
        l4s: [
          { nav_key: 'l4_fs_sp_all', slug: 'all', label: 'All Track Deliverables', icon: 'calendar', rank: 10, landing_page: '/curriculum/full-stack/sprints/all' },
          { nav_key: 'l4_fs_sp_milestone', slug: 'milestone', label: 'M4 Milestone Sprints', icon: 'target', rank: 20, landing_page: '/curriculum/full-stack/sprints/milestone' },
          { nav_key: 'l4_fs_sp_readiness', slug: 'readiness', label: 'Instructor & Lab Readiness', icon: 'check-circle-2', rank: 30, landing_page: '/curriculum/full-stack/sprints/readiness' },
        ],
      },
    ],
  },
  {
    trackSlug: 'track-cybersecurity',
    parentL2Key: 'app_bootcamp_cybersecurity',
    basePath: '/curriculum/cybersecurity',
    l3s: [
      {
        nav_key: 'l3_cy_overview',
        slug: 'overview',
        label: 'Track Overview',
        rank: 10,
        landing_page: '/curriculum/cybersecurity/overview',
        description: 'Cybersecurity track summary, schedule, clock hours, tuition & ETPL filing status',
        l4s: [
          { nav_key: 'l4_cy_ov_summary', slug: 'summary', label: 'Program Summary', icon: 'file-text', rank: 10, landing_page: '/curriculum/cybersecurity/overview/summary' },
          { nav_key: 'l4_cy_ov_schedule', slug: 'schedule', label: 'Schedule & Clock Hours', icon: 'calendar', rank: 20, landing_page: '/curriculum/cybersecurity/overview/schedule' },
          { nav_key: 'l4_cy_ov_etpl', slug: 'etpl', label: 'Tuition & ETPL Filing', icon: 'dollar-sign', rank: 30, landing_page: '/curriculum/cybersecurity/overview/etpl' },
        ],
      },
      {
        nav_key: 'l3_cy_modules',
        slug: 'modules',
        label: 'Syllabus & Modules',
        rank: 20,
        landing_page: '/curriculum/cybersecurity/modules',
        description: '24-week, 480-hour Cybersecurity syllabus broken into 5 core modules',
        l4s: [
          { nav_key: 'l4_cy_mod_1', slug: 'foundations', label: 'M1: Security & Threat Foundations', icon: 'boxes', rank: 10, landing_page: '/curriculum/cybersecurity/modules/foundations' },
          { nav_key: 'l4_cy_mod_2', slug: 'identity-network', label: 'M2: Identity, Network & Workloads', icon: 'boxes', rank: 20, landing_page: '/curriculum/cybersecurity/modules/identity-network' },
          { nav_key: 'l4_cy_mod_3', slug: 'detection-ir', label: 'M3: Detection & Incident Response', icon: 'boxes', rank: 30, landing_page: '/curriculum/cybersecurity/modules/detection-ir' },
          { nav_key: 'l4_cy_mod_4', slug: 'secops', label: 'M4: SecOps, Triage & Playbooks', icon: 'boxes', rank: 40, landing_page: '/curriculum/cybersecurity/modules/secops' },
          { nav_key: 'l4_cy_mod_5', slug: 'capstone', label: 'M5: Cloud Attack & Defense Capstone', icon: 'target', rank: 50, landing_page: '/curriculum/cybersecurity/modules/capstone' },
        ],
      },
      {
        nav_key: 'l3_cy_labs',
        slug: 'labs',
        label: 'Security & SOC Labs',
        rank: 30,
        landing_page: '/curriculum/cybersecurity/labs',
        description: '5 industry-contextualized cloud security & SOC lab blueprints',
        l4s: [
          { nav_key: 'l4_cy_lab_finance', slug: 'finance', label: 'Finance: PCI Hardening & SIEM', icon: 'flask-conical', rank: 10, landing_page: '/curriculum/cybersecurity/labs/finance' },
          { nav_key: 'l4_cy_lab_it', slug: 'it', label: 'IT: Zero-Trust Entra & Defender', icon: 'flask-conical', rank: 20, landing_page: '/curriculum/cybersecurity/labs/it' },
          { nav_key: 'l4_cy_lab_healthcare', slug: 'healthcare', label: 'Healthcare: Ransomware Containment', icon: 'flask-conical', rank: 30, landing_page: '/curriculum/cybersecurity/labs/healthcare' },
          { nav_key: 'l4_cy_lab_hospitality', slug: 'hospitality', label: 'Hospitality: WAF & POS Threat Triage', icon: 'flask-conical', rank: 40, landing_page: '/curriculum/cybersecurity/labs/hospitality' },
          { nav_key: 'l4_cy_lab_legal', slug: 'legal', label: 'Legal: DLP & eDiscovery Forensics', icon: 'flask-conical', rank: 50, landing_page: '/curriculum/cybersecurity/labs/legal' },
        ],
      },
      {
        nav_key: 'l3_cy_certs',
        slug: 'certifications',
        label: 'Certifications',
        rank: 40,
        landing_page: '/curriculum/cybersecurity/certifications',
        description: 'Bundled SC-500 & Security+ SY0-801 exams, vouchers & proctoring plan',
        l4s: [
          { nav_key: 'l4_cy_cert_sc500', slug: 'sc-500', label: 'Microsoft SC-500 (Cloud & AI Sec)', icon: 'check-circle-2', rank: 10, landing_page: '/curriculum/cybersecurity/certifications/sc-500' },
          { nav_key: 'l4_cy_cert_sy0801', slug: 'sy0-801', label: 'CompTIA Security+ (SY0-801)', icon: 'check-circle-2', rank: 20, landing_page: '/curriculum/cybersecurity/certifications/sy0-801' },
          { nav_key: 'l4_cy_cert_vouchers', slug: 'vouchers', label: 'Vouchers & Proctoring Plan', icon: 'dollar-sign', rank: 30, landing_page: '/curriculum/cybersecurity/certifications/vouchers' },
        ],
      },
      {
        nav_key: 'l3_cy_capstone',
        slug: 'capstone',
        label: 'Capstone & Portfolio',
        rank: 50,
        landing_page: '/curriculum/cybersecurity/capstone',
        description: 'Attack/hardening capstone brief, SOC playbook rubric & USJobs portfolio',
        l4s: [
          { nav_key: 'l4_cy_cap_brief', slug: 'brief', label: 'Attack & Hardening Brief', icon: 'file-text', rank: 10, landing_page: '/curriculum/cybersecurity/capstone/brief' },
          { nav_key: 'l4_cy_cap_rubric', slug: 'rubric', label: 'SOC Playbook & Demo Rubric', icon: 'target', rank: 20, landing_page: '/curriculum/cybersecurity/capstone/rubric' },
          { nav_key: 'l4_cy_cap_portfolio', slug: 'portfolio', label: 'GitHub & USJobs Portfolio', icon: 'building-2', rank: 30, landing_page: '/curriculum/cybersecurity/capstone/portfolio' },
        ],
      },
      {
        nav_key: 'l3_cy_sprints',
        slug: 'sprints',
        label: 'Sprint Build Plan',
        rank: 60,
        landing_page: '/curriculum/cybersecurity/sprints',
        description: 'M5 milestone sprint deliverables, instructor & lab readiness',
        l4s: [
          { nav_key: 'l4_cy_sp_all', slug: 'all', label: 'All Track Deliverables', icon: 'calendar', rank: 10, landing_page: '/curriculum/cybersecurity/sprints/all' },
          { nav_key: 'l4_cy_sp_milestone', slug: 'milestone', label: 'M5 Milestone Sprints', icon: 'target', rank: 20, landing_page: '/curriculum/cybersecurity/sprints/milestone' },
          { nav_key: 'l4_cy_sp_readiness', slug: 'readiness', label: 'Instructor & Lab Readiness', icon: 'check-circle-2', rank: 30, landing_page: '/curriculum/cybersecurity/sprints/readiness' },
        ],
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Additive `curriculum_detail` enrichments for the 4 `bootcamp_track` rows
// Hours per track sum exactly to: clock_hours=480, live_hours=72, lab_hours=120, async_hours=288
// Rubric weights per track sum exactly to: 100
// Industry lab costs per lab <= $50 (well within the $250/student cap)
// ---------------------------------------------------------------------------
const CURRICULUM_DETAILS = {
  'track-cloud-infrastructure': {
    module_plans: [
      {
        slug: 'networking',
        code: 'M1',
        title: 'Networking Foundations',
        weeks: 'Weeks 1–5',
        clock_hours: 100,
        live_hours: 15,
        lab_hours: 25,
        async_hours: 60,
        summary: 'Build fluency in enterprise IPv4/IPv6 addressing, CIDR subnetting, DNS, DHCP, routing, switching, firewalls, and systematic troubleshooting.',
        learning_outcomes: [
          'Design VLSM/CIDR addressing plans and troubleshoot multi-subnet connectivity issues.',
          'Configure DNS records, DHCP scopes, VLANs, and hybrid routing fundamentals.',
          'Apply OSI/TCP-IP packet diagnostics using ping, traceroute, nslookup, tcpdump, and Wireshark.',
        ],
        hands_on_deliverable: 'Multi-subnet virtual network design diagram, IP plan workbook, and DNS/routing troubleshooting runbook.',
        tools: ['Wireshark', 'Azure DNS', 'Packet Tracer / CLI', 'Draw.io', 'Git'],
        aligned_cert: 'CompTIA Network+ (N10-009)',
      },
      {
        slug: 'azure-core',
        code: 'M2',
        title: 'Azure Core Infrastructure',
        weeks: 'Weeks 6–11',
        clock_hours: 120,
        live_hours: 18,
        lab_hours: 30,
        async_hours: 72,
        summary: 'Provision and govern Entra ID identities, role-based access control, virtual networks, peered topologies, storage accounts, VMs, and Azure Policy guardrails.',
        learning_outcomes: [
          'Implement Entra ID users, groups, conditional access basics, and least-privilege RBAC.',
          'Deploy hub-and-spoke VNets, NSGs, Azure Bastion, Private Endpoints, and Load Balancers.',
          'Manage Azure Blob/Files storage, redundancy tiers, managed disks, and VM Scale Sets.',
        ],
        hands_on_deliverable: 'Provisioned hub-and-spoke Azure resource group with RBAC, NSGs, storage lifecycle policy, and cost tags.',
        tools: ['Microsoft Entra ID', 'Azure VNets', 'Azure Storage', 'Azure Compute', 'Azure Policy'],
        aligned_cert: 'Microsoft AZ-104',
      },
      {
        slug: 'automation',
        code: 'M3',
        title: 'Automation & Monitoring',
        weeks: 'Weeks 12–16',
        clock_hours: 100,
        live_hours: 15,
        lab_hours: 25,
        async_hours: 60,
        summary: 'Automate infrastructure deployments with Terraform/Bicep, instrument Azure Monitor and Log Analytics, and implement backup and disaster recovery.',
        learning_outcomes: [
          'Author reusable Terraform/Bicep modules with remote state locking and variable validation.',
          'Configure Log Analytics workspaces, KQL queries, alert rules, and action groups.',
          'Implement Recovery Services Vault backups, cross-region restore drills, and RPO/RTO checks.',
        ],
        hands_on_deliverable: 'Idempotent IaC repository deploying a monitored workload with automated alert routing and backup verification.',
        tools: ['Terraform', 'Bicep', 'Azure CLI / PowerShell', 'Azure Monitor & KQL', 'Azure Backup'],
        aligned_cert: 'Microsoft AZ-104',
      },
      {
        slug: 'platform-ops',
        code: 'M4',
        title: 'Platform Operations',
        weeks: 'Weeks 17–20',
        clock_hours: 80,
        live_hours: 12,
        lab_hours: 20,
        async_hours: 48,
        summary: 'Operate reliable cloud platforms through CI/CD pipelines, container workloads, FinOps budget guardrails, and incident triage runbooks.',
        learning_outcomes: [
          'Build GitHub Actions workflows using OIDC federation for zero-secret infrastructure deployments.',
          'Deploy containerized services with AKS/Container Apps basics, health probes, and autoscaling.',
          'Enforce tagging policies, auto-shutdown schedules, and FinOps spend anomaly alerts.',
        ],
        hands_on_deliverable: 'Operational readiness review package including CI/CD pipeline, SLA dashboard, and FinOps budget guardrail report.',
        tools: ['GitHub Actions (OIDC)', 'Docker', 'Azure Container Apps / AKS', 'Azure Cost Management', 'Defender for Cloud'],
        aligned_cert: 'Microsoft AZ-104 & Network+ (N10-009)',
      },
      {
        slug: 'capstone',
        code: 'M5',
        title: 'Platform Build Capstone',
        weeks: 'Weeks 21–24',
        clock_hours: 80,
        live_hours: 12,
        lab_hours: 20,
        async_hours: 48,
        summary: 'Design, provision, monitor, harden, and demo an end-to-end Azure platform environment modeled after a real industry context.',
        learning_outcomes: [
          'Translate business uptime, compliance, and budget requirements into an auditable cloud landing zone.',
          'Execute live failover, backup-restore, and alert-response drills during instructor review.',
          'Publish documented IaC code, architecture diagrams, and runbooks to GitHub and usjobs.site.',
        ],
        hands_on_deliverable: 'Live demoed platform landing zone, GitHub IaC repository, architecture brief, and operational runbook.',
        tools: ['Terraform / Bicep', 'GitHub Actions', 'Azure Monitor', 'Azure Backup', 'usjobs.site'],
        aligned_cert: 'AZ-104 & Network+ (N10-009) Proctored Windows',
      },
    ],
    industry_labs: [
      {
        slug: 'finance',
        industry: 'Finance',
        title: 'Hub-Spoke Landing Zone',
        scenario: 'A regional credit union needs an isolated hub-and-spoke Azure landing zone separating public banking gateways from internal settlement workloads under strict region and cost controls.',
        azure_services: ['Azure Virtual Network', 'Azure Firewall Basic', 'Private Endpoints', 'Azure Policy', 'Log Analytics'],
        iac_blueprint: 'iac/platforms/finance-hub-spoke',
        estimated_cost_usd: 45,
        validation_criteria: [
          'Hub-spoke VNet peering verified with zero direct public IPs on spoke VMs.',
          'Azure Policy denies unapproved SKUs and non-westus2/westus3 regions.',
          'NSG flow logs and firewall diagnostics land in Log Analytics with retention configured.',
        ],
        status: 'draft',
      },
      {
        slug: 'it',
        industry: 'IT',
        title: 'Enterprise Identity & DNS',
        scenario: 'A mid-market SaaS operator is consolidating multi-office DNS, Entra ID RBAC, and Bastion administration without exposing RDP/SSH to the public internet.',
        azure_services: ['Microsoft Entra ID', 'Azure Private DNS', 'Azure Bastion', 'Managed Identities', 'Azure Key Vault'],
        iac_blueprint: 'iac/platforms/it-identity-dns',
        estimated_cost_usd: 35,
        validation_criteria: [
          'Custom RBAC role grants helpdesk operators VM start/stop without delete permissions.',
          'Private DNS zone resolves internal hostnames across two peered VNets.',
          'SSH/RDP access succeeds exclusively via Azure Bastion with zero public port 22/3389.',
        ],
        status: 'draft',
      },
      {
        slug: 'healthcare',
        industry: 'Healthcare',
        title: 'HIPAA-Ready VNet',
        scenario: 'A clinic network requires segmented workloads with encrypted storage, private service endpoints, and automated audit logging ahead of a compliance readiness review.',
        azure_services: ['Azure VNet & NSGs', 'Azure Storage (CMK/TLS 1.2)', 'Service Endpoints', 'Azure Monitor', 'Defender for Cloud'],
        iac_blueprint: 'iac/platforms/healthcare-hipaa-vnet',
        estimated_cost_usd: 45,
        validation_criteria: [
          'Storage account enforces HTTPS-only, TLS 1.2 minimum, and disables anonymous blob access.',
          'Clinic portal and data tiers are isolated in separate subnets with least-privilege NSGs.',
          'Audit diagnostic settings forward activity logs to an immutable retention workspace.',
        ],
        status: 'draft',
      },
      {
        slug: 'hospitality',
        industry: 'Hospitality',
        title: 'Multi-Region Failover',
        scenario: 'A boutique hotel group needs high availability for its reservation API across westus2 and westus3 during seasonal booking surges with automated health probing.',
        azure_services: ['Azure Traffic Manager / Load Balancer', 'VM Scale Sets', 'GRS Storage', 'Azure Monitor Alerts', 'Auto-Shutdown'],
        iac_blueprint: 'iac/platforms/hospitality-failover',
        estimated_cost_usd: 50,
        validation_criteria: [
          'Health probe detects simulated primary outage and shifts traffic to secondary region.',
          'Autoscale rule scales out under synthetic load and scales back down cleanly.',
          'Nightly 23:00 PT auto-shutdown policy verified to cap idle spend.',
        ],
        status: 'draft',
      },
      {
        slug: 'legal',
        industry: 'Legal',
        title: 'Immutable Backup & Governance',
        scenario: 'A law firm requires tamper-resistant backups, resource locks, and repeatable recovery testing for confidential case file repositories.',
        azure_services: ['Azure Recovery Services Vault', 'Immutable Blob Storage', 'Management Locks', 'Azure Tags', 'Resource Graph'],
        iac_blueprint: 'iac/platforms/legal-immutable-backup',
        estimated_cost_usd: 40,
        validation_criteria: [
          'CanNotDelete lock prevents accidental removal of the case archive resource group.',
          'Backup policy enforces daily snapshots with soft-delete and immutable retention.',
          'Student completes a documented point-in-time file recovery drill inside 15 minutes.',
        ],
        status: 'draft',
      },
    ],
    certifications: [
      {
        slug: 'az-104',
        code: 'AZ-104',
        vendor: 'Microsoft',
        title: 'Microsoft Certified: Azure Administrator Associate',
        bundled: true,
        voucher_cost_usd: 165,
        exam_domains: [
          { name: 'Manage Azure identities and governance', weight: '20–25%' },
          { name: 'Implement and manage storage', weight: '15–20%' },
          { name: 'Deploy and manage Azure compute resources', weight: '20–25%' },
          { name: 'Implement and manage virtual networking', weight: '15–20%' },
          { name: 'Monitor and maintain Azure resources', weight: '10–15%' },
        ],
        proctoring_window: 'Weeks 19–24 (proctored exam voucher bundled in tuition)',
        etpl_note: 'Bundled credential supporting occupational training (SOC 15-1244). Never frame as "exam prep".',
        official_url: 'https://learn.microsoft.com/en-us/credentials/certifications/azure-administrator/',
      },
      {
        slug: 'n10-009',
        code: 'N10-009',
        vendor: 'CompTIA',
        title: 'CompTIA Network+ (N10-009)',
        bundled: true,
        voucher_cost_usd: 399,
        exam_domains: [
          { name: 'Networking Concepts', weight: '23%' },
          { name: 'Network Implementation', weight: '20%' },
          { name: 'Network Operations', weight: '19%' },
          { name: 'Network Security', weight: '14%' },
          { name: 'Network Troubleshooting', weight: '24%' },
        ],
        proctoring_window: 'Weeks 10–16 (proctored exam voucher bundled in tuition)',
        etpl_note: 'Re-verify N10-009 active version in March 2027 prior to Career Bridge submission. Leverage CAPP academic pricing where eligible.',
        official_url: 'https://www.comptia.org/certifications/network',
      },
    ],
    capstone: {
      title: 'Production-Style Multi-Subnet Azure Platform & Ops Runbook',
      weeks: 'Weeks 21–24',
      brief: 'Provision and operate a secure, monitored, cost-guarded Azure platform environment end to end using Infrastructure as Code (Terraform or Bicep), role-based access control, backup/recovery, and automated alerting.',
      architecture_requirements: [
        'Hub-and-spoke virtual network with segmented subnets, NSGs, and Private DNS resolution.',
        'Least-privilege Entra ID RBAC assignments and zero hardcoded secrets (Key Vault + Managed Identity).',
        'Automated deployment via GitHub Actions OIDC with mandatory C6951-style cost tags and $250 budget guardrail.',
        'Azure Monitor dashboard, KQL log queries, alert action group, and tested backup-restore procedure.',
      ],
      rubric: [
        { criterion: 'Network Segmentation & Security Posture', weight: 25, passing_bar: 'No exposed SSH/RDP, valid NSGs, private DNS & TLS enforced.' },
        { criterion: 'IaC Quality & Repeatability', weight: 25, passing_bar: 'Clean Terraform/Bicep repo passes plan/apply cleanly from scratch.' },
        { criterion: 'Observability, Backup & DR Drill', weight: 25, passing_bar: 'Live KQL query, triggered alert, and documented restore test.' },
        { criterion: 'Governance, FinOps & Presentation', weight: 25, passing_bar: 'Tags, cost estimate under cap, and clear 10-min operational demo.' },
      ],
      portfolio_artifacts: [
        'Public GitHub repository with modular Terraform/Bicep, architecture diagram, and README.',
        'Operational runbook covering onboarding, incident triage, backup restore, and cost teardown.',
        'Recorded 5-minute platform walkthrough linked on the learner usjobs.site profile.',
      ],
    },
  },
  'track-ai-data': {
    module_plans: [
      {
        slug: 'python-sql',
        code: 'M1',
        title: 'Python, SQL & Data Modeling',
        weeks: 'Weeks 1–5',
        clock_hours: 100,
        live_hours: 15,
        lab_hours: 25,
        async_hours: 60,
        summary: 'Master Python data manipulation, analytical SQL, dimensional star-schema modeling, and statistical reasoning for real business datasets.',
        learning_outcomes: [
          'Write clean Python scripts using pandas/polars for ingestion, cleaning, and exploratory analysis.',
          'Author advanced SQL queries with CTEs, window functions, and schema validation checks.',
          'Model bronze/silver/gold star schemas optimized for analytics and ML feature generation.',
        ],
        hands_on_deliverable: 'Cleaned multi-table dataset with documented SQL transformations, data quality tests, and ERD schema.',
        tools: ['Python', 'SQL', 'pandas', 'Jupyter Notebooks', 'Git'],
        aligned_cert: 'CompTIA Data+ (DA0-002 Pathway)',
      },
      {
        slug: 'fabric-pipelines',
        code: 'M2',
        title: 'Pipelines & Microsoft Fabric',
        weeks: 'Weeks 6–11',
        clock_hours: 120,
        live_hours: 18,
        lab_hours: 30,
        async_hours: 72,
        summary: 'Build lakehouse architectures, Delta tables, Spark ETL pipelines, and semantic models inside Microsoft Fabric and OneLake.',
        learning_outcomes: [
          'Ingest batch and incremental data into OneLake using Fabric Data Pipelines and PySpark notebooks.',
          'Manage Delta Lake partitioning, schema evolution, and bronze-silver-gold medallion layers.',
          'Publish governed semantic models and executive KPI views connected to Lakehouse tables.',
        ],
        hands_on_deliverable: 'End-to-end Microsoft Fabric medallion lakehouse with scheduled ingestion and data-quality monitoring.',
        tools: ['Microsoft Fabric', 'OneLake', 'Delta Lake', 'PySpark', 'Power BI / Semantic Models'],
        aligned_cert: 'Microsoft AI-300',
      },
      {
        slug: 'ml-agents',
        code: 'M3',
        title: 'Machine Learning & Agents',
        weeks: 'Weeks 12–16',
        clock_hours: 100,
        live_hours: 15,
        lab_hours: 25,
        async_hours: 60,
        summary: 'Train, cross-validate, and evaluate supervised ML models alongside grounded prompt engineering and agentic RAG patterns.',
        learning_outcomes: [
          'Train classification, regression, and forecasting baselines with proper train/validation/test splits.',
          'Interpret precision/recall, ROC-AUC, RMSE, calibration, and slice-level error analysis.',
          'Build grounded RAG and tool-calling workflow prototypes with evaluation harnesses.',
        ],
        hands_on_deliverable: 'Experiment-tracked ML + RAG evaluation notebook comparing baseline and tuned models across key error slices.',
        tools: ['scikit-learn', 'MLflow', 'Azure AI Foundry / OpenAI', 'pgvector / AI Search', 'Python'],
        aligned_cert: 'Microsoft AI-300',
      },
      {
        slug: 'mlops',
        code: 'M4',
        title: 'MLOps & Responsible AI',
        weeks: 'Weeks 17–20',
        clock_hours: 80,
        live_hours: 12,
        lab_hours: 20,
        async_hours: 48,
        summary: 'Package, register, deploy, and monitor ML models in production with drift detection, CI/CD, and responsible AI governance.',
        learning_outcomes: [
          'Promote versioned models through automated CI/CD evaluation gates and model registries.',
          'Deploy batch and real-time inference endpoints with latency, error, and data-drift telemetry.',
          'Document model cards covering bias checks, data lineage, privacy boundaries, and fallback rules.',
        ],
        hands_on_deliverable: 'Deployed inference endpoint with automated smoke tests, drift alert rule, and completed model card.',
        tools: ['Azure ML / Container Apps', 'MLflow Registry', 'GitHub Actions', 'OpenTelemetry', 'Responsible AI Toolbox'],
        aligned_cert: 'Microsoft AI-300',
      },
      {
        slug: 'capstone',
        code: 'M5',
        title: 'Data Product Capstone',
        weeks: 'Weeks 21–24',
        clock_hours: 80,
        live_hours: 12,
        lab_hours: 20,
        async_hours: 48,
        summary: 'Ship a complete data & AI product from raw ingestion through Fabric lakehouse, evaluated model, live serving API, and drift monitoring.',
        learning_outcomes: [
          'Architect an auditable pipeline from raw ingestion to versioned model deployment.',
          'Defend metric selection, trade-offs, fairness checks, and operating cost under cap.',
          'Publish code, model card, and executive demo walkthrough to GitHub and usjobs.site.',
        ],
        hands_on_deliverable: 'Live deployed data/ML product, GitHub repository, model card, and stakeholder demo video.',
        tools: ['Microsoft Fabric', 'Azure ML', 'MLflow', 'GitHub Actions', 'usjobs.site'],
        aligned_cert: 'AI-300 Proctored Window',
      },
    ],
    industry_labs: [
      {
        slug: 'finance',
        industry: 'Finance',
        title: 'Fraud & Risk Lakehouse',
        scenario: 'A payment processor wants to transform raw transaction events into a medallion lakehouse that powers explainable fraud risk scoring and analyst review queues.',
        azure_services: ['Microsoft Fabric Lakehouse', 'OneLake', 'Azure ML', 'Key Vault', 'Application Insights'],
        iac_blueprint: 'iac/ai-data/finance-fraud-lakehouse',
        estimated_cost_usd: 45,
        validation_criteria: [
          'Bronze/silver/gold Delta tables handle late-arriving synthetic transaction records idempotently.',
          'Model evaluation reports precision/recall at target false-positive threshold.',
          'Model card documents PII masking and feature lineage.',
        ],
        status: 'draft',
      },
      {
        slug: 'it',
        industry: 'IT',
        title: 'AIOps Telemetry & Anomaly ML',
        scenario: 'An infrastructure SRE team needs an automated pipeline detecting abnormal latency and error spikes across synthetic service telemetry logs.',
        azure_services: ['Log Analytics', 'Microsoft Fabric', 'Azure ML', 'Container Apps', 'Azure Monitor Alerts'],
        iac_blueprint: 'iac/ai-data/it-aiops-anomaly',
        estimated_cost_usd: 40,
        validation_criteria: [
          'Streaming/micro-batch job aggregates telemetry into 5-minute feature windows.',
          'Anomaly detector surfaces seeded outage windows with documented lead time.',
          'Alert webhook posts actionable triage context without alert storms.',
        ],
        status: 'draft',
      },
      {
        slug: 'healthcare',
        industry: 'Healthcare',
        title: 'Clinical Outcomes Pipeline',
        scenario: 'A community health system wants to analyze de-identified appointment and readmission patterns to improve follow-up care scheduling.',
        azure_services: ['Microsoft Fabric', 'OneLake', 'Azure Data Factory', 'Azure ML', 'Microsoft Purview basics'],
        iac_blueprint: 'iac/ai-data/healthcare-outcomes',
        estimated_cost_usd: 45,
        validation_criteria: [
          'Dataset is strictly synthetic/de-identified with automated schema & null checks.',
          'Cohort KPI table reconciles against raw SQL source counts.',
          'Fairness slice evaluation checks error disparity across synthetic demographic groups.',
        ],
        status: 'draft',
      },
      {
        slug: 'hospitality',
        industry: 'Hospitality',
        title: 'Demand Forecasting',
        scenario: 'A regional hotel operator needs weekly occupancy forecasts incorporating seasonality and local event calendars to guide staffing schedules.',
        azure_services: ['Microsoft Fabric', 'PySpark', 'Azure ML', 'Power BI Semantic Model', 'Blob Storage'],
        iac_blueprint: 'iac/ai-data/hospitality-forecast',
        estimated_cost_usd: 40,
        validation_criteria: [
          'Time-based split prevents future data leakage across holiday windows.',
          'Forecast model beats naive seasonal baseline on validation MAE/RMSE.',
          'Forecast table refreshes automatically and surfaces confidence intervals.',
        ],
        status: 'draft',
      },
      {
        slug: 'legal',
        industry: 'Legal',
        title: 'Document RAG & Extraction',
        scenario: 'A legal operations team wants to extract structured contract clauses and answer cited questions over a corpus of sample public agreements.',
        azure_services: ['Azure AI Search', 'Azure AI Foundry / OpenAI', 'Azure Document Intelligence', 'Blob Storage', 'App Insights'],
        iac_blueprint: 'iac/ai-data/legal-rag-extraction',
        estimated_cost_usd: 50,
        validation_criteria: [
          'Answers include exact source document and clause citations with abstention on missing data.',
          'Evaluation harness scores faithfulness and recall on a 20-question golden test set.',
          'Token spend logging tracks per-query cost under the $250 lab cap.',
        ],
        status: 'draft',
      },
    ],
    certifications: [
      {
        slug: 'ai-300',
        code: 'AI-300',
        vendor: 'Microsoft',
        title: 'Microsoft Certified: Machine Learning Operations Engineer Associate',
        bundled: true,
        voucher_cost_usd: 165,
        exam_domains: [
          { name: 'Design and prepare ML pipelines & infrastructure', weight: '25–30%' },
          { name: 'Automate model training, evaluation & registry', weight: '25–30%' },
          { name: 'Deploy, serve & scale ML and AI endpoints', weight: '20–25%' },
          { name: 'Monitor drift, reliability & responsible AI', weight: '20–25%' },
        ],
        proctoring_window: 'Weeks 19–24 (proctored exam voucher bundled in tuition)',
        etpl_note: 'Bundled credential supporting occupational training (SOC 15-2051). Do not list retired DP-100 (retired June 1, 2026).',
        official_url: 'https://learn.microsoft.com/en-us/credentials/browse/?terms=AI-300',
      },
      {
        slug: 'da0-002',
        code: 'DA0-002',
        vendor: 'CompTIA',
        title: 'CompTIA Data+ (Pathway Only — Not Bundled)',
        bundled: false,
        voucher_cost_usd: 0,
        exam_domains: [
          { name: 'Data Concepts and Environments', weight: '15%' },
          { name: 'Data Mining', weight: '25%' },
          { name: 'Data Analysis', weight: '23%' },
          { name: 'Visualization', weight: '23%' },
          { name: 'Data Governance, Quality & Controls', weight: '14%' },
        ],
        proctoring_window: 'Optional self-directed pathway (no voucher bundled in tuition)',
        etpl_note: 'Pathway alignment reference only — Microsoft AI-300 is the bundled ETPL credential for this track.',
        official_url: 'https://www.comptia.org/certifications/data',
      },
    ],
    capstone: {
      title: 'End-to-End Governed Data & ML Product on Fabric + Azure',
      weeks: 'Weeks 21–24',
      brief: 'Move a realistic synthetic data product from automated ingestion through a medallion Fabric lakehouse into an evaluated, versioned, deployed ML or RAG service with live monitoring and a responsible AI model card.',
      architecture_requirements: [
        'Reproducible bronze-silver-gold ingestion pipeline with automated schema and null checks.',
        'Versioned experiment tracking (MLflow) comparing at least one baseline and one improved model.',
        'Live serving endpoint or scheduled batch scoring deployed via CI/CD with drift/error alerting.',
        'Completed model card documenting data lineage, evaluation slices, limitations, and cost guardrails.',
      ],
      rubric: [
        { criterion: 'Pipeline Reliability & Data Quality', weight: 25, passing_bar: 'Idempotent ingestion, clean medallion layers, passing data checks.' },
        { criterion: 'Modeling Rigor & Evaluation', weight: 25, passing_bar: 'Leak-free split, clear baseline comparison, error slice analysis.' },
        { criterion: 'MLOps Deployment & Monitoring', weight: 25, passing_bar: 'Versioned registry, working inference service, telemetry/alert rule.' },
        { criterion: 'Responsible AI, Docs & Demo', weight: 25, passing_bar: 'Model card, cost report under cap, concise stakeholder demo.' },
      ],
      portfolio_artifacts: [
        'Public GitHub repository with pipeline code, evaluation notebooks, and deployment workflow.',
        'Published Model Card and architecture diagram documenting lineage and responsible AI checks.',
        'Recorded 5-minute product demo linked on the learner usjobs.site profile.',
      ],
    },
  },
  'track-full-stack': {
    module_plans: [
      {
        slug: 'programming-git',
        code: 'M1',
        title: 'Programming, DSA & Git',
        weeks: 'Weeks 1–5',
        clock_hours: 100,
        live_hours: 15,
        lab_hours: 25,
        async_hours: 60,
        summary: 'Strengthen core programming logic, TypeScript/JavaScript fundamentals, practical data structures, debugging, and collaborative Git workflows.',
        learning_outcomes: [
          'Solve practical business logic problems using arrays, maps, sets, recursion, and complexity analysis.',
          'Write type-safe TypeScript modules with clean error handling and unit test coverage.',
          'Collaborate via Git branches, pull requests, code reviews, and conflict resolution.',
        ],
        hands_on_deliverable: 'Tested TypeScript CLI utility repository with PR review history and CI test workflow.',
        tools: ['TypeScript / JS', 'Node.js', 'Git & GitHub', 'Vitest / Jest', 'VS Code'],
        aligned_cert: 'Foundation for Microsoft AI-200',
      },
      {
        slug: 'frontend',
        code: 'M2',
        title: 'Modern Front-End Engineering',
        weeks: 'Weeks 6–11',
        clock_hours: 120,
        live_hours: 18,
        lab_hours: 30,
        async_hours: 72,
        summary: 'Build responsive, accessible web interfaces with semantic HTML, modern CSS, React state patterns, client routing, and form validation.',
        learning_outcomes: [
          'Craft WCAG-AA accessible, mobile-first layouts using semantic HTML and responsive CSS.',
          'Architect reusable React components with hooks, state management, and optimistic UI updates.',
          'Validate forms cleanly and consume REST/JSON APIs with robust loading and error states.',
        ],
        hands_on_deliverable: 'Responsive multi-route React application with accessible forms, filtering, and keyboard navigation.',
        tools: ['HTML5 & CSS3', 'React', 'Tailwind CSS', 'React Router', 'Playwright basics'],
        aligned_cert: 'Microsoft AI-200',
      },
      {
        slug: 'backend-apis',
        code: 'M3',
        title: 'Back-End APIs, DB & Auth',
        weeks: 'Weeks 12–16',
        clock_hours: 100,
        live_hours: 15,
        lab_hours: 25,
        async_hours: 60,
        summary: 'Design secure RESTful APIs, relational PostgreSQL schemas, OIDC/JWT authentication, RBAC middleware, and automated integration tests.',
        learning_outcomes: [
          'Build REST APIs with input validation, pagination, structured error payloads, and OpenAPI docs.',
          'Design normalized PostgreSQL tables, indexes, and transactional migrations.',
          'Implement OIDC/JWT authentication, role-based authorization, and OWASP Top-10 protections.',
        ],
        hands_on_deliverable: 'Authenticated API service backed by PostgreSQL with automated integration tests and OpenAPI specification.',
        tools: ['Node.js / Express or FastAPI', 'PostgreSQL', 'OIDC / JWT', 'OpenAPI', 'Postman / Playwright'],
        aligned_cert: 'Microsoft AI-200',
      },
      {
        slug: 'cloud-cicd',
        code: 'M4',
        title: 'Cloud Deploy, CI/CD & AI Apps',
        weeks: 'Weeks 17–20',
        clock_hours: 80,
        live_hours: 12,
        lab_hours: 20,
        async_hours: 48,
        summary: 'Containerize and deploy full-stack web apps on Azure, wire CI/CD pipelines, integrate Azure AI capabilities, and observe live traffic.',
        learning_outcomes: [
          'Containerize frontend/backend services and deploy to Azure Container Apps or App Service.',
          'Automate build, lint, test, and passwordless OIDC deployment via GitHub Actions.',
          'Integrate streaming AI assistant/search features with rate limiting and Application Insights telemetry.',
        ],
        hands_on_deliverable: 'Cloud-deployed containerized web app with CI/CD pipeline, Key Vault secrets, and live telemetry dashboard.',
        tools: ['Docker', 'Azure Container Apps / App Service', 'GitHub Actions', 'Azure OpenAI / AI Search', 'Application Insights'],
        aligned_cert: 'Microsoft AI-200',
      },
      {
        slug: 'capstone',
        code: 'M5',
        title: 'Production App Capstone',
        weeks: 'Weeks 21–24',
        clock_hours: 80,
        live_hours: 12,
        lab_hours: 20,
        async_hours: 48,
        summary: 'Architect, build, test, deploy, and present a production-style full-stack cloud application tailored to an industry workflow.',
        learning_outcomes: [
          'Deliver end-to-end features spanning accessible UI, validated APIs, relational data, and cloud auth.',
          'Pass peer code review, automated CI/CD checks, and live production smoke testing.',
          'Publish live URL, GitHub codebase, architecture README, and demo video on usjobs.site.',
        ],
        hands_on_deliverable: 'Live deployed full-stack app, tested GitHub repository, API docs, and demo walkthrough.',
        tools: ['React', 'PostgreSQL', 'Azure Container Apps', 'GitHub Actions', 'usjobs.site'],
        aligned_cert: 'AI-200 Proctored Window',
      },
    ],
    industry_labs: [
      {
        slug: 'finance',
        industry: 'Finance',
        title: 'Ledger & Billing Web App',
        scenario: 'A small-business bookkeeping team needs an internal web application for invoice tracking, reconciliation status, and role-based approval workflows.',
        azure_services: ['Azure App Service', 'Azure Database for PostgreSQL', 'Key Vault', 'Application Insights', 'Entra ID OIDC'],
        iac_blueprint: 'iac/full-stack/finance-ledger-app',
        estimated_cost_usd: 40,
        validation_criteria: [
          'Server-side validation enforces balanced journal totals and rejects invalid payloads.',
          'Role-based authorization restricts approvals to finance manager accounts.',
          'Deployed over HTTPS with automated migration and unit/integration test checks.',
        ],
        status: 'draft',
      },
      {
        slug: 'it',
        industry: 'IT',
        title: 'Service Desk & Incident Portal',
        scenario: 'An enterprise IT team needs a ticket intake, SLA countdown, and AI-assisted runbook lookup portal for internal support technicians.',
        azure_services: ['Azure Container Apps', 'PostgreSQL', 'Azure AI Search', 'Application Insights', 'GitHub Actions'],
        iac_blueprint: 'iac/full-stack/it-servicedesk-portal',
        estimated_cost_usd: 45,
        validation_criteria: [
          'Ticket lifecycle transitions persist cleanly with immutable audit event logs.',
          'Filterable queue meets keyboard navigation and WCAG-AA contrast checks.',
          'AI runbook search cites knowledge articles accurately without exposing secrets.',
        ],
        status: 'draft',
      },
      {
        slug: 'healthcare',
        industry: 'Healthcare',
        title: 'Patient Intake & Scheduling',
        scenario: 'An outpatient clinic wants a mobile-first appointment booking and synthetic intake checklist app designed with privacy-by-default patterns.',
        azure_services: ['Azure Static Web Apps / App Service', 'PostgreSQL', 'Managed Identity', 'Key Vault', 'Monitor Logs'],
        iac_blueprint: 'iac/full-stack/healthcare-intake-app',
        estimated_cost_usd: 40,
        validation_criteria: [
          'Mobile viewport passes responsive checks with accessible form labels and validation.',
          'Booking conflicts are prevented via database transaction constraints.',
          'Uses strictly synthetic data with zero PII logged to application console/traces.',
        ],
        status: 'draft',
      },
      {
        slug: 'hospitality',
        industry: 'Hospitality',
        title: 'Booking & Inventory API',
        scenario: 'A boutique lodging brand needs a real-time room inventory API and guest booking UI handling peak date queries and reservation modifications.',
        azure_services: ['Azure Container Apps', 'PostgreSQL', 'Azure Cache for Redis (basic)', 'API Management / Gateway', 'App Insights'],
        iac_blueprint: 'iac/full-stack/hospitality-booking-api',
        estimated_cost_usd: 45,
        validation_criteria: [
          'Concurrent booking test prevents double-booking of the same room/date.',
          'OpenAPI docs accurately match live endpoints and error response schemas.',
          'Read-heavy availability endpoint benefits from cache invalidation on writes.',
        ],
        status: 'draft',
      },
      {
        slug: 'legal',
        industry: 'Legal',
        title: 'Case Intake & Matter Workflow',
        scenario: 'A legal aid office needs a structured client intake workflow, conflict-check tracker, and document checklist portal for caseworkers.',
        azure_services: ['Azure App Service', 'Azure Blob Storage', 'PostgreSQL', 'Entra ID Auth', 'Application Insights'],
        iac_blueprint: 'iac/full-stack/legal-case-workflow',
        estimated_cost_usd: 40,
        validation_criteria: [
          'File uploads use short-lived SAS URLs and private blob containers (no public links).',
          'Case status transitions generate timestamped audit history rows.',
          'CI/CD workflow runs lint, typecheck, and automated API tests on every PR.',
        ],
        status: 'draft',
      },
    ],
    certifications: [
      {
        slug: 'ai-200',
        code: 'AI-200',
        vendor: 'Microsoft',
        title: 'Microsoft Certified: Azure AI Cloud Developer Associate',
        bundled: true,
        voucher_cost_usd: 165,
        exam_domains: [
          { name: 'Develop cloud-native web apps & APIs on Azure', weight: '25–30%' },
          { name: 'Integrate Azure AI services & agentic workflows', weight: '25–30%' },
          { name: 'Implement authentication, secrets & security', weight: '20–25%' },
          { name: 'Deploy, test, monitor & optimize cloud apps', weight: '20–25%' },
        ],
        proctoring_window: 'Weeks 19–24 (proctored exam voucher bundled in tuition)',
        etpl_note: 'Bundled credential supporting occupational training (SOC 15-1252). Do not list retired AZ-204 (retired July 31, 2026).',
        official_url: 'https://learn.microsoft.com/en-us/credentials/browse/?terms=AI-200',
      },
    ],
    capstone: {
      title: 'Production-Style Full-Stack Cloud Application on Azure',
      weeks: 'Weeks 21–24',
      brief: 'Design, build, test, and deploy a full-stack cloud application featuring a responsive accessible React frontend, authenticated REST API, PostgreSQL schema with audit events, AI-enhanced workflow, and automated CI/CD.',
      architecture_requirements: [
        'Accessible, mobile-first React frontend passing keyboard navigation and contrast checks.',
        'Authenticated REST API (OIDC/JWT + RBAC) backed by PostgreSQL migrations and OpenAPI docs.',
        'Containerized Azure deployment with Key Vault secret management and Application Insights telemetry.',
        'Automated GitHub Actions CI/CD running lint, unit tests, and integration smoke tests.',
      ],
      rubric: [
        { criterion: 'UI Accessibility & User Experience', weight: 25, passing_bar: 'Responsive layouts, clean form errors, zero console errors.' },
        { criterion: 'API Architecture, Data & Auth', weight: 25, passing_bar: 'Validated routes, parameterized SQL, working RBAC enforcement.' },
        { criterion: 'Cloud Deployment & CI/CD', weight: 25, passing_bar: 'Live HTTPS URL, passing GitHub Actions pipeline, zero leaked secrets.' },
        { criterion: 'Code Quality, Testing & Demo', weight: 25, passing_bar: 'Clean PR history, passing automated tests, crisp 10-min walkthrough.' },
      ],
      portfolio_artifacts: [
        'Live deployed application URL hosted on Azure with uptime telemetry screenshot.',
        'Public GitHub repository with README, ERD, OpenAPI spec, and test suite results.',
        'Recorded 5-minute feature & architecture demo linked on the learner usjobs.site profile.',
      ],
    },
  },
  'track-cybersecurity': {
    module_plans: [
      {
        slug: 'foundations',
        code: 'M1',
        title: 'Security & Threat Foundations',
        weeks: 'Weeks 1–5',
        clock_hours: 100,
        live_hours: 15,
        lab_hours: 25,
        async_hours: 60,
        summary: 'Establish core security principles, CIA triad, threat actor taxonomies, networking security controls, cryptography, and risk management basics.',
        learning_outcomes: [
          'Classify threats, attack vectors, and vulnerabilities using MITRE ATT&CK and CVSS scoring.',
          'Explain symmetric/asymmetric encryption, TLS, PKI certificates, and hashing integrity checks.',
          'Assess security posture across network boundaries, DNS security, and segmentation patterns.',
        ],
        hands_on_deliverable: 'Threat model, asset inventory, and baseline risk register for a sample cloud business.',
        tools: ['MITRE ATT&CK', 'Wireshark', 'Nmap (authorized lab)', 'OpenSSL', 'Git'],
        aligned_cert: 'CompTIA Security+ (SY0-801)',
      },
      {
        slug: 'identity-network',
        code: 'M2',
        title: 'Identity, Network & Workloads',
        weeks: 'Weeks 6–11',
        clock_hours: 120,
        live_hours: 18,
        lab_hours: 30,
        async_hours: 72,
        summary: 'Harden Microsoft Entra ID identities, conditional access, Azure networking, WAF/firewalls, Key Vault secrets, and workload protections.',
        learning_outcomes: [
          'Configure least-privilege RBAC, PIM concepts, MFA, and Conditional Access policies in Entra ID.',
          'Harden Azure VNets with NSGs, Azure Firewall, Private Endpoints, and Web Application Firewall.',
          'Apply Microsoft Defender for Cloud CSPM recommendations and workload hardening baselines.',
        ],
        hands_on_deliverable: 'Hardened cloud enclave report showing before/after Secure Score remediation steps.',
        tools: ['Microsoft Entra ID', 'Azure Firewall & WAF', 'Defender for Cloud', 'Azure Key Vault', 'Azure Policy'],
        aligned_cert: 'Microsoft SC-500 & Security+ (SY0-801)',
      },
      {
        slug: 'detection-ir',
        code: 'M3',
        title: 'Detection & Incident Response',
        weeks: 'Weeks 12–16',
        clock_hours: 100,
        live_hours: 15,
        lab_hours: 25,
        async_hours: 60,
        summary: 'Ingest telemetry into Microsoft Sentinel, author KQL detection analytics, manage vulnerabilities, and execute structured incident response.',
        learning_outcomes: [
          'Ingest Entra ID, activity, firewall, and workload logs into Log Analytics / Microsoft Sentinel.',
          'Write KQL hunting and analytic rules mapping suspicious patterns to MITRE ATT&CK tactics.',
          'Execute containment, eradication, recovery, and post-incident lessons-learned procedures.',
        ],
        hands_on_deliverable: 'Tested KQL detection rule pack and completed incident response timeline report.',
        tools: ['Microsoft Sentinel', 'KQL', 'Log Analytics', 'Defender XDR', 'NIST IR Framework'],
        aligned_cert: 'Microsoft SC-500',
      },
      {
        slug: 'secops',
        code: 'M4',
        title: 'SecOps, Triage & Playbooks',
        weeks: 'Weeks 17–20',
        clock_hours: 80,
        live_hours: 12,
        lab_hours: 20,
        async_hours: 48,
        summary: 'Automate alert triage, build Logic Apps/SOAR response playbooks, govern AI workload security risks, and practice compliance auditing.',
        learning_outcomes: [
          'Triage real-world multi-stage alert queues and suppress benign noise without creating blind spots.',
          'Build automated enrichment and containment playbooks for compromised identities or endpoints.',
          'Assess AI application threat surfaces including prompt injection, data leakage, and over-privileged tools.',
        ],
        hands_on_deliverable: 'Automated SOAR playbook blueprint, alert triage SOP, and AI security controls checklist.',
        tools: ['Sentinel Playbooks / Logic Apps', 'AI Security Controls', 'Azure Resource Graph', 'Defender for Cloud', 'Git'],
        aligned_cert: 'Microsoft SC-500 & Security+ (SY0-801)',
      },
      {
        slug: 'capstone',
        code: 'M5',
        title: 'Cloud Attack & Defense Capstone',
        weeks: 'Weeks 21–24',
        clock_hours: 80,
        live_hours: 12,
        lab_hours: 20,
        async_hours: 48,
        summary: 'Harden, monitor, detect, contain, and brief an executive response to a simulated multi-stage attack in an isolated cloud environment.',
        learning_outcomes: [
          'Defend a cloud environment against simulated identity, lateral-movement, and exfiltration scenarios.',
          'Present root-cause forensics, blast-radius analysis, and prioritized remediation recommendations.',
          'Publish sanitized detection rules, playbooks, and incident report to GitHub and usjobs.site.',
        ],
        hands_on_deliverable: 'Hardened cloud enclave, KQL detection pack, incident briefing deck, and SOC portfolio repo.',
        tools: ['Microsoft Sentinel', 'Defender for Cloud', 'KQL', 'Entra ID', 'usjobs.site'],
        aligned_cert: 'SC-500 & Security+ (SY0-801) Proctored Windows',
      },
    ],
    industry_labs: [
      {
        slug: 'finance',
        industry: 'Finance',
        title: 'PCI Hardening & SIEM',
        scenario: 'A payment fintech must isolate cardholder-adjacent services, tighten IAM, and configure SIEM alerts detecting anomalous privilege escalation.',
        azure_services: ['Microsoft Sentinel', 'Azure Firewall / WAF', 'Key Vault', 'Azure Policy', 'Defender for Cloud'],
        iac_blueprint: 'iac/cyber/finance-pci-siem',
        estimated_cost_usd: 50,
        validation_criteria: [
          'WAF blocks simulated SQLi/XSS payloads and forwards events to Sentinel.',
          'KQL rule triggers an incident on simulated privileged role assignment anomaly.',
          'Compliance workbook maps controls to PCI-DSS-aligned requirements.',
        ],
        status: 'draft',
      },
      {
        slug: 'it',
        industry: 'IT',
        title: 'Zero-Trust Entra & Defender',
        scenario: 'A distributed engineering org is eliminating legacy passwords and static service keys in favor of Zero-Trust identity verification.',
        azure_services: ['Microsoft Entra ID', 'Conditional Access', 'Defender for Cloud', 'Managed Identities', 'Log Analytics'],
        iac_blueprint: 'iac/cyber/it-zero-trust-entra',
        estimated_cost_usd: 40,
        validation_criteria: [
          'Conditional Access policy blueprint enforces MFA and blocks legacy auth protocols.',
          'Audit finds and removes simulated overly-permissive Owner assignments.',
          'KQL hunting query detects impossible-travel sign-in patterns from sample logs.',
        ],
        status: 'draft',
      },
      {
        slug: 'healthcare',
        industry: 'Healthcare',
        title: 'Ransomware Containment',
        scenario: 'A regional clinic experiences a simulated anomalous encryption burst on a test file share and needs rapid containment and recovery verification.',
        azure_services: ['Defender for Storage', 'Azure Backup (Immutable)', 'Microsoft Sentinel', 'NSGs', 'Logic Apps'],
        iac_blueprint: 'iac/cyber/healthcare-ransomware-ir',
        estimated_cost_usd: 50,
        validation_criteria: [
          'Containment runbook isolates affected subnet via NSG deny rule without breaking logging.',
          'KQL timeline accurately reconstructs initial access through staging events.',
          'Clean snapshot recovery validates file hash integrity.',
        ],
        status: 'draft',
      },
      {
        slug: 'hospitality',
        industry: 'Hospitality',
        title: 'WAF & POS Threat Triage',
        scenario: 'A multi-property hotel group sees automated credential stuffing and scraping traffic hitting its booking gateway.',
        azure_services: ['Azure WAF / Front Door', 'Application Insights', 'Microsoft Sentinel', 'KQL', 'Azure Monitor Alerts'],
        iac_blueprint: 'iac/cyber/hospitality-waf-triage',
        estimated_cost_usd: 45,
        validation_criteria: [
          'Rate-limiting and bot rules throttle simulated credential-stuffing bursts.',
          'SOC analyst triage note separates attacker IPs from legitimate guest retries.',
          'Custom dashboard displays blocked request trends and false-positive checks.',
        ],
        status: 'draft',
      },
      {
        slug: 'legal',
        industry: 'Legal',
        title: 'DLP & eDiscovery Forensics',
        scenario: 'A law firm suspects accidental external sharing of confidential matter documents and needs audit logging, DLP policy design, and forensic chain of custody.',
        azure_services: ['Microsoft Purview concepts', 'Immutable Storage', 'Activity Logs', 'Sentinel', 'Key Vault'],
        iac_blueprint: 'iac/cyber/legal-dlp-forensics',
        estimated_cost_usd: 40,
        validation_criteria: [
          'Alert triggers on simulated anonymous external blob link creation.',
          'Forensic package preserves SHA-256 hashes and chronological access logs.',
          'Remediation restricts container access to private endpoints and Entra RBAC.',
        ],
        status: 'draft',
      },
    ],
    certifications: [
      {
        slug: 'sc-500',
        code: 'SC-500',
        vendor: 'Microsoft',
        title: 'Microsoft Certified: Cloud and AI Security Engineer Associate',
        bundled: true,
        voucher_cost_usd: 164,
        exam_domains: [
          { name: 'Manage identity, access & Zero-Trust controls', weight: '25–30%' },
          { name: 'Protect cloud networks, compute & AI workloads', weight: '25–30%' },
          { name: 'Manage security posture, compliance & governance', weight: '20–25%' },
          { name: 'Detect, investigate & respond to threats', weight: '20–25%' },
        ],
        proctoring_window: 'Weeks 19–24 (proctored exam voucher bundled in tuition)',
        etpl_note: 'Bundled credential supporting occupational training (SOC 15-1212). Do not list retired AZ-500 (retired Aug 31, 2026).',
        official_url: 'https://learn.microsoft.com/en-us/credentials/browse/?terms=security',
      },
      {
        slug: 'sy0-801',
        code: 'SY0-801',
        vendor: 'CompTIA',
        title: 'CompTIA Security+ (SY0-801)',
        bundled: true,
        voucher_cost_usd: 439,
        exam_domains: [
          { name: 'General Security Concepts', weight: '12%' },
          { name: 'Threats, Vulnerabilities & Mitigations', weight: '22%' },
          { name: 'Security Architecture', weight: '18%' },
          { name: 'Security Operations', weight: '28%' },
          { name: 'Security Program Management & Oversight', weight: '20%' },
        ],
        proctoring_window: 'Weeks 10–16 (proctored exam voucher bundled in tuition)',
        etpl_note: 'List SY0-801 only — do NOT list SY0-701 (retires June 11, 2027). Leverage CAPP academic pricing where eligible.',
        official_url: 'https://www.comptia.org/certifications/security',
      },
    ],
    capstone: {
      title: 'Cloud Attack Simulation, Hardening & SOC Incident Response',
      weeks: 'Weeks 21–24',
      brief: 'Harden a multi-tier cloud environment, deploy Microsoft Sentinel KQL detections, investigate a simulated multi-stage attack, execute containment playbooks, and deliver an executive post-incident briefing.',
      architecture_requirements: [
        'Segmented cloud enclave protected by Entra ID Zero-Trust controls, NSGs, WAF, and Defender policies.',
        'At least 4 tested Microsoft Sentinel KQL analytic rules mapped to MITRE ATT&CK techniques.',
        'Automated or scripted containment playbook documenting blast-radius reduction.',
        'Executive incident report with forensic timeline, root cause, and prioritized hardening roadmap.',
      ],
      rubric: [
        { criterion: 'Hardening & Preventive Controls', weight: 25, passing_bar: 'Zero critical misconfigurations, private storage, MFA/RBAC enforced.' },
        { criterion: 'Detection Engineering (KQL)', weight: 25, passing_bar: '4+ rules accurately detect seeded attack steps with low noise.' },
        { criterion: 'Containment & IR Execution', weight: 25, passing_bar: 'Complete timeline, safe isolation steps, verified recovery.' },
        { criterion: 'Executive Report & Portfolio', weight: 25, passing_bar: 'Clear risk narrative, remediation priorities, sanitized GitHub repo.' },
      ],
      portfolio_artifacts: [
        'Public GitHub repository with sanitized KQL rules, MITRE mappings, and IR playbook templates.',
        'Executive post-incident briefing PDF/Markdown summarizing findings and hardening ROI.',
        'Recorded 5-minute SOC walkthrough linked on the learner usjobs.site profile.',
      ],
    },
  },
};

function mergeIndustryLabStatuses(nextDetail, existingDetail) {
  const existingLabs = Array.isArray(existingDetail?.industry_labs) ? existingDetail.industry_labs : [];
  const statusBySlug = new Map(
    existingLabs
      .filter((l) => l && typeof l.slug === 'string' && l.status)
      .map((l) => [l.slug, l.status])
  );
  return {
    ...nextDetail,
    industry_labs: nextDetail.industry_labs.map((lab) => ({
      ...lab,
      status: statusBySlug.get(lab.slug) || lab.status || 'draft',
    })),
  };
}

async function main() {
  const env = loadEnv(ENV_PATH);
  const url = env.CLOUDBAUD_SUPABASE_SPOKE_URL;
  const key = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }

  const client = createRestClient(url, key);

  // Verify all 4 parent L2 nav_items exist
  const l2Keys = TRACK_NAV_DEFS.map((t) => t.parentL2Key);
  const l2Rows = await client.select(
    'saas',
    'entities',
    `select=id,slug,name,data&app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${l2Keys.join(',')})&is_active=eq.true`
  );
  const l2ByKey = new Map((l2Rows || []).map((r) => [r.slug, r]));
  for (const k of l2Keys) {
    if (!l2ByKey.has(k)) {
      throw new Error(`Parent L2 nav_item '${k}' not found in saas.entities`);
    }
  }

  const stats = {
    l3: { inserted: 0, updated: 0, unchanged: 0 },
    l4: { inserted: 0, updated: 0, unchanged: 0 },
    rels: { inserted: 0, updated: 0, unchanged: 0 },
    tracks: { updated: 0, unchanged: 0 },
  };

  for (const track of TRACK_NAV_DEFS) {
    const l2Row = l2ByKey.get(track.parentL2Key);
    for (let i = 0; i < track.l3s.length; i++) {
      const l3 = track.l3s[i];
      const l3Data = {
        kind: 'left_nav_item',
        nav_key: l3.nav_key,
        nav_group: 'shell_l3',
        slug: l3.slug,
        label: l3.label,
        level: 3,
        parent_id: track.parentL2Key,
        rank: l3.rank,
        sort_order: l3.rank,
        landing_page: l3.landing_page,
        description: l3.description,
        visible_in_workspaces: WORKSPACE_SLUGS,
        roles: ADMIN_ROLES,
      };
      const l3Res = await upsertNavItem(client, {
        slug: l3.nav_key,
        name: l3.label,
        data: l3Data,
      });
      stats.l3[l3Res.action] += 1;

      const l3RelAction = await ensureNavContains(client, l2Row.id, l3Res.row.id, i + 1);
      stats.rels[l3RelAction] += 1;

      for (let j = 0; j < l3.l4s.length; j++) {
        const l4 = l3.l4s[j];
        const l4Data = {
          kind: 'filter_nav_item',
          nav_key: l4.nav_key,
          nav_group: 'shell_l4',
          slug: l4.slug,
          label: l4.label,
          icon: l4.icon,
          level: 4,
          parent_id: l3.nav_key,
          rank: l4.rank,
          sort_order: l4.rank,
          landing_page: l4.landing_page,
          visible_in_workspaces: WORKSPACE_SLUGS,
          roles: ADMIN_ROLES,
        };
        const l4Res = await upsertNavItem(client, {
          slug: l4.nav_key,
          name: l4.label,
          data: l4Data,
        });
        stats.l4[l4Res.action] += 1;

        const l4RelAction = await ensureNavContains(client, l3Res.row.id, l4Res.row.id, j + 1);
        stats.rels[l4RelAction] += 1;
      }
    }
  }

  // Enrich the 4 bootcamp_track entities additively (preserving user edits)
  const trackSlugs = Object.keys(CURRICULUM_DETAILS);
  const trackRows = await client.select(
    'saas',
    'entities',
    `select=id,slug,name,data&app_slug=eq.${APP_SLUG}&entity_type=eq.bootcamp_track&slug=in.(${trackSlugs.join(',')})&is_active=eq.true`
  );
  const trackRowBySlug = new Map((trackRows || []).map((r) => [r.slug, r]));
  for (const slug of trackSlugs) {
    const row = trackRowBySlug.get(slug);
    if (!row) {
      throw new Error(`bootcamp_track '${slug}' not found in saas.entities`);
    }
    const existingData = row.data && typeof row.data === 'object' ? row.data : {};
    const mergedDetail = mergeIndustryLabStatuses(CURRICULUM_DETAILS[slug], existingData.curriculum_detail);
    if (stableJson(existingData.curriculum_detail || {}) === stableJson(mergedDetail)) {
      stats.tracks.unchanged += 1;
      continue;
    }
    await client.patch('saas', 'entities', `id=eq.${row.id}`, {
      data: {
        ...existingData,
        curriculum_detail: mergedDetail,
      },
    });
    stats.tracks.updated += 1;
  }

  // Append-only audit event with Synolic-level idempotency keys
  const existingEvents = await client.select(
    'saas',
    'events',
    `select=id&app_slug=eq.${APP_SLUG}&event_type=eq.bootcamp_tracks_nav_seeded&payload->>operation_key=eq.${encodeURIComponent(OPERATION_KEY)}&limit=1`
  );
  let eventStatus = 'already_exists';
  if (!Array.isArray(existingEvents) || existingEvents.length === 0) {
    const runId = crypto.randomUUID();
    const ev = await client.insert('saas', 'events', {
      app_slug: APP_SLUG,
      entity_type: 'nav_item',
      entity_slug: 'hub_engineering',
      event_type: 'bootcamp_tracks_nav_seeded',
      actor: ACTOR,
      payload: {
        operation_key: OPERATION_KEY,
        attempt_key: `${OPERATION_KEY}:attempt:${runId}`,
        event_key: `${OPERATION_KEY}:event:nav_seeded`,
        workspace_slugs: WORKSPACE_SLUGS,
        l3_count: TRACK_NAV_DEFS.reduce((acc, t) => acc + t.l3s.length, 0),
        l4_count: TRACK_NAV_DEFS.reduce((acc, t) => acc + t.l3s.reduce((a, l3) => a + l3.l4s.length, 0), 0),
        enriched_tracks: trackSlugs,
        stats,
      },
    });
    eventStatus = `inserted:${ev.id}`;
  }

  console.log(JSON.stringify({ ok: true, operation_key: OPERATION_KEY, stats, event: eventStatus }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
