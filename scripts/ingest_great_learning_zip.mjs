#!/usr/bin/env node
/**
 * Idempotent ingestion script for Great Learning (`great-learning`) workspace.
 * Extracts text & original binaries from CLOUDBAUD.zip, uploads originals to
 * CBDC Spoke Storage (`workspace-documents` bucket), and upserts:
 *   - 4 `workspace_document` entities (competitor files strictly excluded)
 *   - chunked `advisor_doc` entities (~2,000-2,800 chars, heading/page/slide-aware)
 *   - 8 canonical `advisor_qa` entities
 *   - 5 actionable `work_item` entities (Mentor Demo & Onboarding checklist)
 *   - enriched metadata on the existing `great-learning` `workspace` entity (preserving all keys)
 *   - 2 L3 + 6 L4 workspace-scoped `nav_item` shortcuts + `nav_contains`
 *   - 1 idempotent audit event in `saas.events` (`operation_key: 'ingest:great-learning:cloudbaud-zip-v1'`)
 *
 * Usage:
 *   node scripts/ingest_great_learning_zip.mjs --dry-run
 *   node scripts/ingest_great_learning_zip.mjs --apply
 *   node scripts/ingest_great_learning_zip.mjs --apply --zip <path-to-zip>
 *
 * Policies: only_four_primitives, canonical_plural_primitives, db.no_public_schema,
 * preserve_existing_content, events.immutable_append_only, idempotency_must_be_synolic_level,
 * workspace.strict_boundary_isolation.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(ROOT, '.env') });

const args = process.argv.slice(2);
const applyMode = args.includes('--apply');
const navOnly = args.includes('--nav-only');
const dryRun = !applyMode;

function getFlagValue(flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? String(args[idx + 1]).trim() : '';
}

const DEFAULT_ZIP_PATH =
  'C:/Users/jishn/.gemini/antigravity/brain/537a3eda-3da0-42fd-ac68-e560fdb8f33b/.user_uploaded/media_1797826428731_bf78537b.zip';
const ZIP_PATH = path.resolve(getFlagValue('--zip') || DEFAULT_ZIP_PATH);

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud')
  .trim()
  .toLowerCase();
const SPOKE_URL = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
  .trim()
  .replace(/\/$/, '');
const SPOKE_KEY = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

const WORKSPACE_SLUG = 'great-learning';
const WORKSPACE_ID = '4b00b164-e922-435b-9603-fe72c5a8353b';
const STORAGE_BUCKET = 'workspace-documents';
const SOURCE_ARCHIVE = 'CLOUDBAUD.zip';
const OPERATION_KEY = 'ingest:great-learning:cloudbaud-zip-v1';

const FILE_SPECS = [
  {
    sourceFilename: 'JHU-AIE Cloud Tool Stack (AWS & Azure).pdf',
    objectPath: 'great-learning/JHU-AIE-Cloud-Tool-Stack-AWS-Azure.pdf',
    slug: 'gl-jhu-aie-cloud-tool-stack',
    shortKey: 'tool-stack',
    section: 'program',
    category: 'Cloud Tool Stack',
    title: 'JHU-AIE Cloud Platform Tool Stack (AWS & Azure)',
    fileExt: 'pdf',
    mimeType: 'application/pdf',
    tags: ['jhu-aie', 'aws', 'azure', 'llmops', 'mlops', 'rag', 'langgraph', 'crewai'],
    summary:
      'Reference guide listing the 12 Microsoft Azure tools and 17 AWS tools (plus MLflow and LangGraph/CrewAI) emphasized across the Great Learning · JHU-AI Engineering program.',
  },
  {
    sourceFilename: 'JHU-AIE [14 Weeks] Standalone.pdf',
    objectPath: 'great-learning/JHU-AIE-14-Weeks-Standalone.pdf',
    slug: 'gl-jhu-aie-14-week-program',
    shortKey: 'jhu-14w',
    section: 'program',
    category: 'Curriculum & Brochure',
    title: 'JHU-AIE 14-Week Certificate Program Brochure',
    fileExt: 'pdf',
    mimeType: 'application/pdf',
    tags: ['jhu-aie', 'curriculum', '14-weeks', 'aiops', 'mlops', 'llmops', 'agentic-ai', 'ceus'],
    summary:
      '16-page Johns Hopkins Whiting School of Engineering brochure covering the 14-week AI & Agentic AI Engineering certificate program, faculty Kiran Chittargi, 3 modules, 6 sample projects, and 10 CEUs.',
  },
  {
    sourceFilename: 'Mentorship Opportunity Program.pdf',
    objectPath: 'great-learning/Mentorship-Opportunity-Program.pdf',
    slug: 'gl-mentorship-opportunity-program',
    shortKey: 'mentorship',
    section: 'mentorship',
    category: 'Mentorship & Demo',
    title: 'Great Learning Mentorship Opportunity & Demo Structure',
    fileExt: 'pdf',
    mimeType: 'application/pdf',
    tags: ['mentorship', 'demo-structure', 'onboarding', 'compensation', 'flipped-classroom'],
    summary:
      '8-page mentor onboarding deck outlining Great Learning overview, flipped classroom weekend sessions (2 hrs, 20–25 learners), Mentor Journey, 4-step 40-min demo structure, and monthly compensation payout schedule.',
  },
  {
    sourceFilename:
      'jishnun_Harnessing_Power_of_SQLServer_DataMining_to_Generate_Business_Insight.docx',
    objectPath: 'great-learning/jishnun-Harnessing-Power-of-SQLServer-DataMining.docx',
    slug: 'gl-portfolio-sql-server-data-mining-paper',
    shortKey: 'thinkweek-dm',
    section: 'portfolio',
    category: 'Portfolio Artifact',
    title: 'Harnessing Power of SQL Server Data Mining to Generate Business Insight',
    fileExt: 'docx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    tags: ['portfolio', 'microsoft', 'thinkweek', 'data-mining', 'sql-server', 'analytics'],
    summary:
      'Microsoft Finance ThinkWeek 2007 submission by Jishnu Nath (jishnun) proposing systematic SQL Server 2005 Data Mining (SSDM) for automated business insight across Finance.',
  },
];

// Competitor exclusion guard: Great Learning and Seattle Central CE (sc-cont-education) are competitors.
const COMPETITOR_EXCLUSION_PATTERNS = [
  /seattle[\s_-]?central/i,
  /seattle[\s_-]?colleges/i,
  /seattle[\s_-]?technical/i,
  /\bc6951\b/i,
  /\bsc[\s_-]?ce\b/i,
];

function isExcludedCompetitorFile(filename) {
  const s = String(filename || '');
  return COMPETITOR_EXCLUSION_PATTERNS.some((re) => re.test(s));
}

const CANONICAL_QA = [
  {
    slug: 'advisor-qa-gl-demo-structure',
    category: 'Demo Structure',
    priority: 100,
    question: 'What is the Great Learning mentor demo session structure and timing?',
    answer: `The Great Learning mentor demo session runs **35–45 minutes** (40 min core structure) across **4 steps**:

1. **Step 01 — Introduction (2 mins):** Brief introduction about yourself and relevant AI/cloud delivery background.
2. **Step 02 — Presentation (5 mins):** Conceptual overview using a **slide deck** covering the chosen demo topic.
3. **Step 03 — Code Run-through (3 mins):** Hands-on illustration using **pre-written code** kept ready beforehand.
4. **Step 04 — Q&A Round (30 mins):** **10 technical questions** drawn from **all listed program skill sets** (not just the demo topic — prepare across AWS/Azure, MLOps, LLMOps, RAG, and multi-agent frameworks).`,
    keywords: ['demo', 'structure', 'timing', 'steps', 'minutes', 'presentation', 'code', 'q&a', '10 questions', 'intro'],
  },
  {
    slug: 'advisor-qa-gl-azure-tool-stack',
    category: 'Cloud Tool Stack',
    priority: 95,
    question: 'Which Microsoft Azure tools and services are covered in the JHU-AI Engineering program?',
    answer: `The JHU-AIE Cloud Platform Tool Stack covers **12 Microsoft Azure services**:

1. **Azure Data Factory** — Data pipelines & ETL orchestration
2. **Azure Blob Storage** — Cloud object storage for data & model artifacts
3. **Azure ML Studio** — Model training, experimentation & lifecycle management
4. **Azure DevOps** — CI/CD pipelines & collaborative engineering workflows
5. **Azure Kubernetes** — Container orchestration & scalable model serving
6. **Azure Monitor** — Infrastructure, application & model observability
7. **Azure AI Search** — Vector & hybrid retrieval for RAG pipelines
8. **Azure AI Foundry** — End-to-end generative AI & agent development platform
9. **Azure Functions** — Serverless compute for AI workflows & APIs
10. **Azure OpenAI** — Managed foundation models & enterprise LLM APIs
11. **Azure AI Studio Evaluations** — LLM output evaluation, benchmarking & quality testing
12. **Azure Content Safety** — Guardrails, moderation & responsible AI filtering`,
    keywords: ['azure', 'microsoft', 'tool', 'stack', 'openai', 'foundry', 'ai search', 'ml studio', 'kubernetes', 'content safety', 'data factory', 'devops', 'monitor', 'functions', 'evaluations'],
  },
  {
    slug: 'advisor-qa-gl-aws-tool-stack',
    category: 'Cloud Tool Stack',
    priority: 95,
    question: 'Which AWS tools and open-source frameworks are covered in the JHU-AI Engineering program?',
    answer: `The JHU-AIE Cloud Platform Tool Stack covers **17 AWS services** plus **MLflow** and multi-agent frameworks:

**Data, Storage & Core ML:**
1. **AWS Glue** — Serverless data integration & ETL jobs
2. **Amazon S3** — Scalable object storage for datasets & artifacts
3. **Amazon SageMaker** — End-to-end machine learning platform
4. **Amazon SageMaker Model Registry** — Model versioning, cataloging & governance
5. **Amazon SageMaker Endpoints** — Managed real-time & batch model inference

**CI/CD, Orchestration & Monitoring:**
6. **AWS CodePipeline** — Automated CI/CD release orchestration
7. **AWS CodeBuild** — Managed build, test & packaging service
8. **Amazon SageMaker Pipelines** — Automated ML workflow orchestration
9. **AWS Step Functions** — Workflow orchestration for multi-step services
10. **Amazon EventBridge** — Event-driven integration & triggers
11. **Amazon SageMaker Model Monitor** — Drift detection & production model monitoring
12. **Amazon CloudWatch** — Logging, metrics & operational observability
13. **MLflow** (cross-cloud LLMOps) — Experiment tracking, model registry & LLMOps

**Generative AI, RAG & Agentic AI:**
14. **Amazon Bedrock** — Managed foundation models & generative AI APIs
15. **Amazon Comprehend** — Managed natural language processing (NLP)
16. **Amazon OpenSearch Service** — Vector search & retrieval engine for RAG
17. **Amazon Bedrock Agents** — Orchestrated agentic workflows on AWS
18. **AWS Lambda** — Serverless compute for APIs & agent tools
19. **Amazon Bedrock Guardrails** — Safety policies, filtering & responsible AI controls

**Essential Program Skills:** Mentors are expected to demonstrate practical proficiency in **LLMOps & Model Deployment**, **Cloud Platforms (AWS/Azure)**, **LLMs & RAG Pipelines**, and **Multi-Agent Frameworks (LangGraph / CrewAI)**.`,
    keywords: ['aws', 'amazon', 'sagemaker', 'bedrock', 'mlflow', 'langgraph', 'crewai', 'opensearch', 'glue', 's3', 'lambda', 'codepipeline', 'codebuild', 'step functions', 'eventbridge', 'cloudwatch', 'comprehend', 'guardrails'],
  },
  {
    slug: 'advisor-qa-gl-jhu-curriculum',
    category: 'Curriculum & Brochure',
    priority: 90,
    question: 'What is the 14-week JHU-AIE curriculum structure, faculty, and credential?',
    answer: `The **Certificate Program in AI and Agentic AI Engineering** from the **Johns Hopkins Whiting School of Engineering** runs **14 weeks online** and awards a **Certificate of Completion and 10 Continuing Education Units (CEUs)** from Johns Hopkins University.

**Faculty:** **Kiran Chittargi** — Adjunct Faculty, Computer Science, Johns Hopkins University; Program Director at Microsoft and Global Expansion Lead for Azure (20+ years software engineering experience; JHU "Excellence in Teaching" award; teaching graduate courses since 2005).

**Program Structure:**
- **Pre-Work Preparatory Module:** Cloud concepts, cloud ecosystem, environment setup, and real-world AI on cloud.
- **Module 1 — Foundations of AI Operations (AIOps) (Weeks 1–3):**
  - Week 01: Introduction to AI Ops and AI Engineering
  - Week 02: Operationalizing Data for AI
  - Week 03: Model Training and Evaluation
- **Module 2 — Production-Grade Deployment with MLOps (Weeks 4–8):**
  - Week 04: MLOps Fundamentals and Model Deployment
  - Week 05: Building MLOps Pipelines
  - Week 06: Monitoring and Performance Analysis in AI Systems
  - Week 07: Learning Break
  - Week 08: **Project 01**
- **Module 3 — LLMOps and Responsible AI Usage (Weeks 9–14):**
  - Week 09: LLMOps Fundamentals
  - Week 10: LLMOps in Production
  - Week 11: Agentic AI in Production
  - Week 12: Evaluating and Securing Agentic AI Systems
  - Week 13: Responsible AI and AIOps Adoption
  - Week 14: **Project 02**`,
    keywords: ['curriculum', '14 weeks', 'weeks', 'module', 'faculty', 'kiran chittargi', 'jhu', 'johns hopkins', 'ceu', 'aiops', 'mlops', 'llmops', 'responsible ai', 'pre-work', 'project 01', 'project 02'],
  },
  {
    slug: 'advisor-qa-gl-mentorship-format',
    category: 'Mentorship & Demo',
    priority: 88,
    question: 'How is the Great Learning mentorship program delivered (format, cadence, batch size, topics)?',
    answer: `Great Learning operates a **Flipped Classroom Model** across 50+ programs with 7k+ Gurus, 13 Mn+ learners across 170+ countries, and 200 Mn+ learning hours delivered.

- **Flipped Classroom Model:** Recorded lectures on a weekly rhythm covering pre-decided topics.
- **Mentored Learning Sessions:** **Weekend sessions (2 hours)** with **20–25 learners per batch** and flexible working hours.
- **Program Scope:** AI-Engineering / FDE Program (**12–14 weeks**).
- **Core Technical Topics:** **Python, Agentic AI, LangGraph, RAG, Multi-Agent Orchestration, MCP (Model Context Protocol)**, and deploying AI solutions on **Azure or AWS**, paired with client-facing delivery experience.`,
    keywords: ['mentorship', 'format', 'flipped classroom', 'weekend', '2 hours', 'batch size', '20-25', 'learners', 'mcp', 'langgraph', 'rag', 'multi-agent', 'fde', 'gurus'],
  },
  {
    slug: 'advisor-qa-gl-onboarding-compensation',
    category: 'Compensation & Onboarding',
    priority: 85,
    question: 'What is the Great Learning Mentor Journey and compensation payout schedule?',
    answer: `**Mentor's Journey (5 stages):**
1. **Demo:** 35–45 minute live demo session.
2. **Review:** Demo is evaluated by the Great Learning Academic Team.
3. **Onboarding:** Contract signing and onboarding formalities.
4. **Preparedness:** Sequential training plan to prepare for your 1st cohort.
5. **1st Cohort:** Alignment and assignment to your first learner cohort.

**Compensation Policy:**
- **Evaluation:** Compensation rate is finalized subject to evaluation of the demo by the Academic Team.
- **Payout Schedule (Monthly Cycle):** Processed on the **15th** of the following month for all sessions completed between the 1st and 30th/31st of any month.
- **Payment Channels:** Disbursed exclusively via **PayPal** or **Direct Bank Account Transfers**.`,
    keywords: ['compensation', 'pay', 'payout', 'schedule', '15th', 'monthly', 'paypal', 'bank transfer', 'onboarding', 'contract', 'preparedness', 'cohort', 'journey', 'review'],
  },
  {
    slug: 'advisor-qa-gl-sample-projects',
    category: 'Curriculum & Brochure',
    priority: 80,
    question: 'What are the 6 sample case studies and projects included in the JHU-AIE program?',
    answer: `The JHU-AIE brochure highlights **4 sample case studies** and **2 end-to-end sample projects**:

**Sample Case Studies:**
1. **IT Operations — Proactive Incident Management with AIOps:** Transform IT operations for proactive incident management, reduced downtime, and scalable service delivery.
2. **Retail — Predicting Purchase Propensity from Retail Transaction Data:** Train and evaluate ML models to predict purchase likelihood for targeted marketing, conversion, and ROI.
3. **Healthcare — Hospital Re-admission Risk Prediction System:** End-to-end MLOps pipeline with experiment tracking, version control, and CI/CD for clinical decision support.
4. **Energy — Energy Demand Forecasting System:** MLOps-driven forecasting with performance monitoring and drift detection under changing consumption and seasonal shifts.

**Sample Projects:**
5. **Financial Services — Credit Default Risk Scoring:** Automated MLOps pipeline predicting borrower default risk (Python, Pandas, Scikit-Learn, MLflow, Random Forest, XGBoost, CI/CD, experiment tracking).
6. **Retail — Agentic AI-Powered Retail Shopping Assistant:** Agentic AI assistant understanding intent, retrieving data, and executing actions like order tracking via LLMOps (Python, LLMs, Prompt Engineering, LangChain, OpenAI, LangGraph, Agentic AI).`,
    keywords: ['projects', 'case studies', 'sample', 'it operations', 'retail', 'healthcare', 'energy', 'financial services', 'credit default', 'shopping assistant', 'hospital', 'incident management', 'demand forecasting'],
  },
  {
    slug: 'advisor-qa-gl-portfolio-artifacts',
    category: 'Portfolio Artifacts',
    priority: 75,
    question: "Which of Jishnu's portfolio artifacts are stored in the Great Learning workspace?",
    answer: `One supporting portfolio artifact is stored in this workspace:

1. **Harnessing Power of SQL Server Data Mining to Generate Business Insight** (\`.docx\`) — Jishnu Nath's Microsoft Finance **ThinkWeek 2007** submission proposing systematic SQL Server 2005 Data Mining (SSDM) for automated and semi-automated business insight generation across Finance (Business Insight category).`,
    keywords: ['portfolio', 'thinkweek', 'sql server', 'data mining', 'ssdm', 'microsoft finance', 'docx', 'artifact'],
  },
];

const WORK_ITEMS = [
  {
    slug: 'gl-demo-step-1-2-intro-and-deck',
    name: 'Prepare 2-min Mentor Intro & 5-min Conceptual Slide Deck (Demo Steps 1–2)',
    data: {
      kind: 'work_item',
      workspace_slug: WORKSPACE_SLUG,
      status: 'todo',
      priority: 'high',
      category: 'Mentor Onboarding',
      source_doc_slug: 'gl-mentorship-opportunity-program',
      description:
        'Step 01 (2 mins): concise intro highlighting AI/cloud architecture & client delivery. Step 02 (5 mins): slide deck giving a conceptual overview of the chosen JHU-AIE topic.',
    },
  },
  {
    slug: 'gl-demo-step-3-code-walkthrough',
    name: 'Prepare 3-min Pre-Written Code Walkthrough (Agentic AI / RAG / LangGraph on Azure or AWS) (Demo Step 3)',
    data: {
      kind: 'work_item',
      workspace_slug: WORKSPACE_SLUG,
      status: 'todo',
      priority: 'high',
      category: 'Mentor Onboarding',
      source_doc_slug: 'gl-jhu-aie-cloud-tool-stack',
      description:
        'Step 03 (3 mins): keep pre-written, runnable code handy demonstrating hands-on implementation (e.g., RAG pipeline, LangGraph/CrewAI agent, or Azure AI Foundry / Amazon Bedrock workflow).',
    },
  },
  {
    slug: 'gl-demo-step-4-qa-prep',
    name: 'Review 10-Question Q&A Prep across AWS/Azure Stack, MLOps, LLMOps, RAG & Multi-Agent Frameworks (Demo Step 4)',
    data: {
      kind: 'work_item',
      workspace_slug: WORKSPACE_SLUG,
      status: 'todo',
      priority: 'high',
      category: 'Mentor Onboarding',
      source_doc_slug: 'gl-jhu-aie-cloud-tool-stack',
      description:
        'Step 04 (30 mins): prepare for 10 technical questions spanning all 12 Azure services, 17 AWS services, MLflow, AIOps/MLOps/LLMOps lifecycle, drift detection, evaluations, guardrails, MCP, LangGraph, and CrewAI.',
    },
  },
  {
    slug: 'gl-mentor-review-and-contract',
    name: 'Complete Academic Team Demo Review & Mentor Contract Onboarding',
    data: {
      kind: 'work_item',
      workspace_slug: WORKSPACE_SLUG,
      status: 'todo',
      priority: 'medium',
      category: 'Mentor Onboarding',
      source_doc_slug: 'gl-mentorship-opportunity-program',
      description:
        'After the 35–45 min demo, Great Learning Academic Team reviews performance and finalizes the compensation rate (paid on the 15th monthly via PayPal or Direct Bank Transfer), followed by contract signing.',
    },
  },
  {
    slug: 'gl-mentor-preparedness-first-cohort',
    name: 'Complete Sequential Preparedness Training & Align to 1st JHU-AIE Cohort',
    data: {
      kind: 'work_item',
      workspace_slug: WORKSPACE_SLUG,
      status: 'todo',
      priority: 'medium',
      category: 'Mentor Onboarding',
      source_doc_slug: 'gl-jhu-aie-14-week-program',
      description:
        'Complete the sequential training plan preparing for weekend 2-hour mentored learning sessions (20–25 learners) across the 14-week Johns Hopkins AI & Agentic AI Engineering cohort.',
    },
  },
];

const WORKSPACE_ENRICHMENT = {
  program_name: 'JHU-AI Engineering & Agentic AI Mentorship',
  description:
    'Great Learning · Johns Hopkins University AI & Agentic AI Engineering mentorship program, AWS/Azure tool stack, demo preparation, and portfolio reference materials.',
  welcome_message:
    "Hi! I'm Advisor, your Great Learning (JHU-AI Engineering) workspace assistant. I'm grounded in the ingested JHU-AIE 14-week curriculum, AWS & Azure tool stack, Mentorship Opportunity & Demo Structure guide, and your portfolio artifacts. Ask me about demo prep, Q&A practice, curriculum modules, or cloud tool mappings.",
  quick_prompts: [
    'Walk me through the 4-step mentor demo structure & timing',
    'Compare the JHU-AIE AWS and Azure tool stacks',
    'Quiz me with 10 technical Q&A questions for the demo',
    'Summarize the 14-week JHU-AIE curriculum & sample projects',
  ],
};

function spokeHeaders(extra = {}) {
  return {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
    'Accept-Profile': 'saas',
    'Content-Profile': 'saas',
    'Content-Type': 'application/json',
    ...extra,
  };
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text || '')).digest('hex').slice(0, 16);
}

function extractArchiveWithPython(zipPath) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-ingest-'));
  const pyScript = `
import json, os, re, sys, zipfile, xml.etree.ElementTree as ET
from pypdf import PdfReader

zip_path = sys.argv[1]
out_dir = sys.argv[2]

def clean_ws(text):
    text = text.replace('\\r\\n', '\\n').replace('\\r', '\\n')
    text = re.sub(r'[ \\t]+', ' ', text)
    text = re.sub(r'\\n{3,}', '\\n\\n', text)
    return text.strip()

results = {}
with zipfile.ZipFile(zip_path, 'r') as z:
    for info in z.infolist():
        if info.is_dir():
            continue
        name = info.filename
        data = z.read(name)
        safe_out = os.path.join(out_dir, f'file_{len(results)}')
        with open(safe_out, 'wb') as f:
            f.write(data)
        entry = {
            'filename': name,
            'size_bytes': len(data),
            'temp_path': safe_out,
            'page_or_slide_count': 0,
            'markdown': '',
        }
        lower = name.lower()
        if lower.endswith('.pdf'):
            reader = PdfReader(safe_out)
            entry['page_or_slide_count'] = len(reader.pages)
            parts = []
            for idx, page in enumerate(reader.pages, start=1):
                txt = clean_ws(page.extract_text() or '')
                if txt:
                    parts.append(f'## Page {idx}\\n\\n{txt}')
            entry['markdown'] = '\\n\\n'.join(parts)
        elif lower.endswith('.docx'):
            with zipfile.ZipFile(safe_out, 'r') as dz:
                root = ET.fromstring(dz.read('word/document.xml'))
                paras = []
                for p in root.iter():
                    if p.tag.endswith('}p'):
                        t = ''.join(x.text for x in p.iter() if x.tag.endswith('}t') and x.text)
                        t = clean_ws(t)
                        if t:
                            paras.append(t)
                # Count paragraphs or pages via app.xml if available
                pages = 0
                if 'docProps/app.xml' in dz.namelist():
                    try:
                        ar = ET.fromstring(dz.read('docProps/app.xml'))
                        for el in ar.iter():
                            if el.tag.endswith('}Pages') and el.text and el.text.isdigit():
                                pages = int(el.text)
                    except Exception:
                        pass
                entry['page_or_slide_count'] = pages or 1
                entry['markdown'] = '\\n\\n'.join(paras)
        elif lower.endswith('.pptx'):
            with zipfile.ZipFile(safe_out, 'r') as pz:
                slides = [n for n in pz.namelist() if re.match(r'^ppt/slides/slide\\d+\\.xml$', n)]
                slides.sort(key=lambda s: int(re.search(r'slide(\\d+)\\.xml$', s).group(1)))
                entry['page_or_slide_count'] = len(slides)
                parts = []
                for s in slides:
                    snum = int(re.search(r'slide(\\d+)\\.xml$', s).group(1))
                    root = ET.fromstring(pz.read(s))
                    paras = []
                    for p in root.iter():
                        if p.tag.endswith('}p'):
                            t = ''.join(x.text for x in p.iter() if x.tag.endswith('}t') and x.text)
                            t = clean_ws(t)
                            if t:
                                paras.append(t)
                    slide_md = f'## Slide {snum}\\n\\n' + ('\\n\\n'.join(paras) if paras else '(No extractable text)')
                    notes_path = f'ppt/notesSlides/notesSlide{snum}.xml'
                    if notes_path in pz.namelist():
                        nr = ET.fromstring(pz.read(notes_path))
                        np_list = []
                        for p in nr.iter():
                            if p.tag.endswith('}p'):
                                t = ''.join(x.text for x in p.iter() if x.tag.endswith('}t') and x.text)
                                t = clean_ws(t)
                                if t and not t.isdigit():
                                    np_list.append(t)
                        if np_list:
                            slide_md += '\\n\\n**Speaker Notes:** ' + ' '.join(np_list)
                    parts.append(slide_md)
                entry['markdown'] = '\\n\\n'.join(parts)
        results[name] = entry

print(json.dumps(results))
`;
  const stdout = execFileSync('python', ['-c', pyScript, zipPath, tempDir], {
    maxBuffer: 50 * 1024 * 1024,
    encoding: 'utf8',
  });
  return { tempDir, extracted: JSON.parse(stdout) };
}

function chunkMarkdown(markdown, { minChunk = 1200, targetMax = 2600 } = {}) {
  const clean = String(markdown || '').trim();
  if (!clean) return [];
  if (clean.length <= targetMax) return [clean];

  // Split primarily on H2 section headings (## Page N / ## Slide N) or paragraph breaks
  const sections = clean.split(/(?=^##\s+)/m).map((s) => s.trim()).filter(Boolean);
  const blocks = [];
  for (const sec of sections) {
    if (sec.length <= targetMax) {
      blocks.push(sec);
    } else {
      const paras = sec.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
      let buf = '';
      for (const p of paras) {
        if (!buf) {
          buf = p;
        } else if (buf.length + 2 + p.length <= targetMax) {
          buf += `\n\n${p}`;
        } else {
          blocks.push(buf);
          buf = p;
        }
      }
      if (buf) blocks.push(buf);
    }
  }

  const chunks = [];
  let cur = '';
  for (const blk of blocks) {
    if (!cur) {
      cur = blk;
    } else if (cur.length + 2 + blk.length <= targetMax) {
      cur += `\n\n${blk}`;
    } else if (cur.length < minChunk && cur.length + 2 + blk.length <= targetMax + 400) {
      cur += `\n\n${blk}`;
    } else {
      chunks.push(cur);
      cur = blk;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

function extractKeywords(text, baseTags = []) {
  const set = new Set(baseTags.map((t) => String(t).toLowerCase()));
  const tokens = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\-+]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !/^\d+$/.test(t));
  const stop = new Set([
    'with', 'from', 'that', 'this', 'your', 'into', 'will', 'have', 'more', 'about',
    'such', 'their', 'they', 'when', 'what', 'which', 'where', 'page', 'slide',
    'across', 'using', 'through', 'based', 'also', 'well', 'been', 'over', 'some',
    'than', 'only', 'both', 'each', 'make', 'must', 'like', 'help', 'part',
  ]);
  const counts = new Map();
  for (const t of tokens) {
    if (stop.has(t)) continue;
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  for (const [k] of top) set.add(k);
  return Array.from(set).slice(0, 20);
}

async function ensureStorageBucket() {
  const res = await fetch(`${SPOKE_URL}/storage/v1/bucket`, {
    method: 'POST',
    headers: {
      apikey: SPOKE_KEY,
      Authorization: `Bearer ${SPOKE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: STORAGE_BUCKET,
      name: STORAGE_BUCKET,
      public: true,
    }),
  });
  if (res.ok) {
    console.log(`[storage] created bucket "${STORAGE_BUCKET}" (public: true)`);
    return;
  }
  const txt = await res.text().catch(() => '');
  if (res.status === 409 || /already exists|duplicate/i.test(txt)) {
    console.log(`[storage] bucket "${STORAGE_BUCKET}" already exists`);
    return;
  }
  throw new Error(`Failed to ensure bucket "${STORAGE_BUCKET}" (${res.status}): ${txt}`);
}

async function uploadToStorage(objectPath, filePath, mimeType) {
  const bytes = fs.readFileSync(filePath);
  const uploadUrl = `${SPOKE_URL}/storage/v1/object/${STORAGE_BUCKET}/${objectPath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
  const res = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      apikey: SPOKE_KEY,
      Authorization: `Bearer ${SPOKE_KEY}`,
      'Content-Type': mimeType,
      'x-upsert': 'true',
      'cache-control': '3600',
    },
    body: bytes,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Storage upload failed for ${objectPath} (${res.status}): ${txt}`);
  }
  return `${SPOKE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${objectPath}`;
}

async function upsertEntity({ entity_type, slug, name, status = 'ACTIVE', data }) {
  const findRes = await fetch(
    `${SPOKE_URL}/rest/v1/entities?select=id,slug,name,data&app_slug=eq.${encodeURIComponent(
      APP_SLUG
    )}&entity_type=eq.${encodeURIComponent(entity_type)}&slug=eq.${encodeURIComponent(slug)}&limit=1`,
    { headers: spokeHeaders() }
  );
  if (!findRes.ok) {
    throw new Error(`Lookup ${entity_type}/${slug} failed (${findRes.status}): ${await findRes.text()}`);
  }
  const existing = await findRes.json();
  if (Array.isArray(existing) && existing.length > 0) {
    const row = existing[0];
    const mergedData =
      entity_type === 'work_item' && row.data?.status && row.data.status !== 'todo'
        ? { ...(row.data || {}), ...data, status: row.data.status }
        : { ...(row.data || {}), ...data };
    const patchRes = await fetch(`${SPOKE_URL}/rest/v1/entities?id=eq.${encodeURIComponent(row.id)}`, {
      method: 'PATCH',
      headers: spokeHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify({ name, status, is_active: true, data: mergedData }),
    });
    if (!patchRes.ok) {
      throw new Error(`Patch ${entity_type}/${slug} failed (${patchRes.status}): ${await patchRes.text()}`);
    }
    const patched = await patchRes.json();
    return { action: 'updated', row: Array.isArray(patched) ? patched[0] : patched };
  }

  const insRes = await fetch(`${SPOKE_URL}/rest/v1/entities`, {
    method: 'POST',
    headers: spokeHeaders({ Prefer: 'return=representation' }),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_type,
      slug,
      name,
      status,
      is_active: true,
      data,
    }),
  });
  if (!insRes.ok) {
    throw new Error(`Insert ${entity_type}/${slug} failed (${insRes.status}): ${await insRes.text()}`);
  }
  const inserted = await insRes.json();
  return { action: 'inserted', row: Array.isArray(inserted) ? inserted[0] : inserted };
}

async function ensureNavContains(parentEntity, childEntity, level = 3) {
  const findRes = await fetch(
    `${SPOKE_URL}/rest/v1/relationships?select=id,is_active,metadata&app_slug=eq.${encodeURIComponent(
      APP_SLUG
    )}&from_entity_id=eq.${encodeURIComponent(parentEntity.id)}&to_entity_id=eq.${encodeURIComponent(
      childEntity.id
    )}&relationship_type=eq.nav_contains&limit=1`,
    { headers: spokeHeaders() }
  );
  if (!findRes.ok) {
    throw new Error(`Lookup nav_contains failed (${findRes.status}): ${await findRes.text()}`);
  }
  const existing = await findRes.json();
  const metadata = {
    kind: 'nav_contains',
    level,
    app_domain: 'cloudbaud.com',
    parent_nav_key: parentEntity.data?.nav_key || parentEntity.slug,
    child_nav_key: childEntity.data?.nav_key || childEntity.slug,
  };
  if (Array.isArray(existing) && existing.length > 0) {
    const rel = existing[0];
    if (!rel.is_active) {
      await fetch(`${SPOKE_URL}/rest/v1/relationships?id=eq.${encodeURIComponent(rel.id)}`, {
        method: 'PATCH',
        headers: spokeHeaders(),
        body: JSON.stringify({ is_active: true, metadata: { ...(rel.metadata || {}), ...metadata } }),
      });
      return 'reactivated';
    }
    return 'exists';
  }
  const insRes = await fetch(`${SPOKE_URL}/rest/v1/relationships`, {
    method: 'POST',
    headers: spokeHeaders({ Prefer: 'return=representation' }),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      from_entity_id: parentEntity.id,
      to_entity_id: childEntity.id,
      relationship_type: 'nav_contains',
      metadata,
      is_active: true,
    }),
  });
  if (!insRes.ok) {
    throw new Error(`Insert nav_contains failed (${insRes.status}): ${await insRes.text()}`);
  }
  return 'inserted';
}

async function appendAuditEvent(payload) {
  const checkRes = await fetch(
    `${SPOKE_URL}/rest/v1/events?select=id&app_slug=eq.${encodeURIComponent(
      APP_SLUG
    )}&payload->>operation_key=eq.${encodeURIComponent(OPERATION_KEY)}&limit=1`,
    { headers: spokeHeaders() }
  );
  if (checkRes.ok) {
    const existing = await checkRes.json();
    if (Array.isArray(existing) && existing.length > 0) {
      return 'already_recorded';
    }
  }
  const res = await fetch(`${SPOKE_URL}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders({ Prefer: 'return=representation' }),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_type: 'workspace',
      entity_slug: WORKSPACE_SLUG,
      event_type: 'workspace.documents_ingested',
      actor: 'jish.nath@cloudbaud.com',
      payload,
    }),
  });
  if (!res.ok) {
    throw new Error(`Append event failed (${res.status}): ${await res.text()}`);
  }
  return 'inserted';
}

async function syncNavItems() {
  const homeRes = await fetch(
    `${SPOKE_URL}/rest/v1/entities?select=id,slug,data&app_slug=eq.${encodeURIComponent(
      APP_SLUG
    )}&entity_type=eq.nav_item&slug=eq.app_home_portal&limit=1`,
    { headers: spokeHeaders() }
  );
  const homeRows = await homeRes.json();
  const homeParent = Array.isArray(homeRows) ? homeRows[0] : null;
  if (!homeParent?.id) {
    throw new Error('Could not find cloudbaud app_home_portal nav_item entity');
  }

  const baseRoles = ['app_admin', 'app_owner', 'sys_admin', 'client_admin', 'architect'];
  const l3Specs = [
    {
      slug: 'l3_gl_documents',
      name: 'Attachments & Docs',
      data: {
        kind: 'left_nav_item',
        nav_key: 'l3_gl_documents',
        slug: 'documents',
        label: 'Attachments & Docs',
        level: 3,
        parent_id: 'app_home_portal',
        rank: 10,
        sort_order: 10,
        icon: 'FileText',
        landing_page: '/documents',
        is_favorite: true,
        view: 'workspace_documents',
        workspace_slug: WORKSPACE_SLUG,
        visible_in_workspaces: [WORKSPACE_SLUG],
        roles: baseRoles,
        description: 'Ingested JHU-AIE program docs, AWS/Azure tool stack, mentorship guide, and portfolio artifacts',
      },
    },
    {
      slug: 'l3_gl_demo_qa',
      name: 'Demo Prep & Q&A',
      data: {
        kind: 'left_nav_item',
        nav_key: 'l3_gl_demo_qa',
        slug: 'demo-qa',
        label: 'Demo Prep & Q&A',
        level: 3,
        parent_id: 'app_home_portal',
        rank: 20,
        sort_order: 20,
        icon: 'Sparkles',
        landing_page: '/documents?tab=qa',
        is_favorite: true,
        view: 'workspace_documents',
        workspace_slug: WORKSPACE_SLUG,
        visible_in_workspaces: [WORKSPACE_SLUG],
        roles: baseRoles,
        description: 'Canonical Q&A prep and mentor demo structure checklist for Great Learning',
      },
    },
  ];

  const l3Rows = {};
  for (const ns of l3Specs) {
    const nRes = await upsertEntity({
      entity_type: 'nav_item',
      slug: ns.slug,
      name: ns.name,
      status: 'ACTIVE',
      data: ns.data,
    });
    l3Rows[ns.slug] = nRes.row;
    const relStatus = await ensureNavContains(homeParent, nRes.row, 3);
    console.log(`[nav_item L3] ${nRes.action}: ${ns.slug} (nav_contains: ${relStatus})`);
  }

  const l4Specs = [
    {
      slug: 'l4_gl_doc_tool_stack',
      name: 'AWS & Azure Tool Stack (PDF)',
      parent: 'l3_gl_documents',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_gl_doc_tool_stack',
        slug: 'aws-azure-tool-stack',
        label: 'AWS & Azure Tool Stack (PDF)',
        level: 4,
        parent_id: 'l3_gl_documents',
        group: 'Program',
        rank: 10,
        sort_order: 10,
        icon: 'file-text',
        landing_page: '/documents?doc=gl-jhu-aie-cloud-tool-stack',
        view: 'workspace_documents',
        workspace_slug: WORKSPACE_SLUG,
        visible_in_workspaces: [WORKSPACE_SLUG],
        roles: baseRoles,
      },
    },
    {
      slug: 'l4_gl_doc_jhu_14w',
      name: 'JHU-AIE 14-Week Brochure (PDF)',
      parent: 'l3_gl_documents',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_gl_doc_jhu_14w',
        slug: 'jhu-aie-14-week-brochure',
        label: 'JHU-AIE 14-Week Brochure (PDF)',
        level: 4,
        parent_id: 'l3_gl_documents',
        group: 'Program',
        rank: 20,
        sort_order: 20,
        icon: 'file-text',
        landing_page: '/documents?doc=gl-jhu-aie-14-week-program',
        view: 'workspace_documents',
        workspace_slug: WORKSPACE_SLUG,
        visible_in_workspaces: [WORKSPACE_SLUG],
        roles: baseRoles,
      },
    },
    {
      slug: 'l4_gl_doc_mentorship',
      name: 'Mentorship & Demo Guide (PDF)',
      parent: 'l3_gl_documents',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_gl_doc_mentorship',
        slug: 'mentorship-demo-guide',
        label: 'Mentorship & Demo Guide (PDF)',
        level: 4,
        parent_id: 'l3_gl_documents',
        group: 'Mentorship',
        rank: 30,
        sort_order: 30,
        icon: 'file-text',
        landing_page: '/documents?doc=gl-mentorship-opportunity-program',
        view: 'workspace_documents',
        workspace_slug: WORKSPACE_SLUG,
        visible_in_workspaces: [WORKSPACE_SLUG],
        roles: baseRoles,
      },
    },
    {
      slug: 'l4_gl_doc_thinkweek',
      name: 'SQL Server Data Mining (DOCX)',
      parent: 'l3_gl_documents',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_gl_doc_thinkweek',
        slug: 'sql-server-data-mining',
        label: 'SQL Server Data Mining (DOCX)',
        level: 4,
        parent_id: 'l3_gl_documents',
        group: 'Portfolio',
        rank: 40,
        sort_order: 40,
        icon: 'file-text',
        landing_page: '/documents?doc=gl-portfolio-sql-server-data-mining-paper',
        view: 'workspace_documents',
        workspace_slug: WORKSPACE_SLUG,
        visible_in_workspaces: [WORKSPACE_SLUG],
        roles: baseRoles,
      },
    },
    {
      slug: 'l4_gl_qa_cards',
      name: 'Q&A Prep Cards (8)',
      parent: 'l3_gl_demo_qa',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_gl_qa_cards',
        slug: 'qa-prep-cards',
        label: 'Q&A Prep Cards (8)',
        level: 4,
        parent_id: 'l3_gl_demo_qa',
        group: 'Demo Prep',
        rank: 10,
        sort_order: 10,
        icon: 'target',
        landing_page: '/documents?tab=qa',
        view: 'workspace_documents',
        workspace_slug: WORKSPACE_SLUG,
        visible_in_workspaces: [WORKSPACE_SLUG],
        roles: baseRoles,
      },
    },
    {
      slug: 'l4_gl_checklist',
      name: 'Mentor Checklist (5)',
      parent: 'l3_gl_demo_qa',
      data: {
        kind: 'filter_nav_item',
        nav_key: 'l4_gl_checklist',
        slug: 'mentor-checklist',
        label: 'Mentor Checklist (5)',
        level: 4,
        parent_id: 'l3_gl_demo_qa',
        group: 'Demo Prep',
        rank: 20,
        sort_order: 20,
        icon: 'check-circle-2',
        landing_page: '/documents?tab=checklist',
        view: 'workspace_documents',
        workspace_slug: WORKSPACE_SLUG,
        visible_in_workspaces: [WORKSPACE_SLUG],
        roles: baseRoles,
      },
    },
  ];

  for (const ns of l4Specs) {
    const parentRow = l3Rows[ns.parent];
    if (!parentRow?.id) {
      throw new Error(`Missing L3 parent row for ${ns.slug}: ${ns.parent}`);
    }
    const nRes = await upsertEntity({
      entity_type: 'nav_item',
      slug: ns.slug,
      name: ns.name,
      status: 'ACTIVE',
      data: ns.data,
    });
    const relStatus = await ensureNavContains(parentRow, nRes.row, 4);
    console.log(`[nav_item L4] ${nRes.action}: ${ns.slug} (nav_contains: ${relStatus})`);
  }

  return l3Specs.length + l4Specs.length;
}

async function main() {
  if (applyMode && (!SPOKE_URL || !SPOKE_KEY)) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }
  if (navOnly) {
    if (dryRun) {
      console.log('=== Great Learning Nav Sync (DRY RUN) ===');
      console.log('Would upsert 2 L3 + 7 L4 workspace-scoped nav_item rows for great-learning.');
      return;
    }
    console.log('=== Great Learning Nav Sync (APPLY, --nav-only) ===');
    await syncNavItems();
    console.log('\nDone.');
    return;
  }
  if (!fs.existsSync(ZIP_PATH)) {
    throw new Error(`Zip archive not found: ${ZIP_PATH}`);
  }

  console.log(`=== Great Learning Zip Ingestion (${dryRun ? 'DRY RUN' : 'APPLY'}) ===`);
  console.log(`Archive: ${ZIP_PATH}`);

  const { tempDir, extracted } = extractArchiveWithPython(ZIP_PATH);
  try {
    const ingestedAt = new Date().toISOString();
    const docPayloads = [];
    const advisorDocPayloads = [];

    for (const filename of Object.keys(extracted)) {
      if (isExcludedCompetitorFile(filename)) {
        console.log(`[guard] skipped competitor file: ${filename}`);
      }
    }

    for (const spec of FILE_SPECS) {
      if (isExcludedCompetitorFile(spec.sourceFilename) || isExcludedCompetitorFile(spec.title)) {
        throw new Error(`Competitor guard blocked ingestion into ${WORKSPACE_SLUG}: ${spec.sourceFilename}`);
      }
      const ext = extracted[spec.sourceFilename];
      if (!ext) {
        throw new Error(`Expected file missing in archive: ${spec.sourceFilename}`);
      }
      const md = String(ext.markdown || '').trim();
      if (!md) {
        throw new Error(`No extractable text found in: ${spec.sourceFilename}`);
      }
      const fileUrl = `${SPOKE_URL || 'https://<spoke>'}/storage/v1/object/public/${STORAGE_BUCKET}/${spec.objectPath}`;
      const chunks = chunkMarkdown(md);

      docPayloads.push({
        spec,
        tempPath: ext.temp_path,
        fileUrl,
        sizeBytes: ext.size_bytes,
        pageOrSlideCount: ext.page_or_slide_count,
        markdownLength: md.length,
        chunksCount: chunks.length,
        entity: {
          entity_type: 'workspace_document',
          slug: spec.slug,
          name: spec.title,
          status: 'ACTIVE',
          data: {
            kind: 'workspace_document',
            workspace_slug: WORKSPACE_SLUG,
            section: spec.section,
            title: spec.title,
            source_filename: spec.sourceFilename,
            file_ext: spec.fileExt,
            mime_type: spec.mimeType,
            file_size_bytes: ext.size_bytes,
            page_or_slide_count: ext.page_or_slide_count,
            storage_bucket: STORAGE_BUCKET,
            storage_path: spec.objectPath,
            file_url: fileUrl,
            summary: spec.summary,
            tags: spec.tags,
            content: md,
            source_archive: SOURCE_ARCHIVE,
            ingested_at: ingestedAt,
          },
        },
      });

      chunks.forEach((chunkText, idx) => {
        const partNum = idx + 1;
        const partLabel = chunks.length > 1 ? ` (Part ${partNum}/${chunks.length})` : '';
        advisorDocPayloads.push({
          entity_type: 'advisor_doc',
          slug: `advisor-doc-gl-${spec.shortKey}-p${partNum}`,
          name: `${spec.title}${partLabel}`,
          status: 'active',
          data: {
            workspace_slug: WORKSPACE_SLUG,
            audience: 'staff_leadership',
            source_domain: WORKSPACE_SLUG,
            category: spec.category,
            title: `${spec.title}${partLabel}`,
            source_file: spec.sourceFilename,
            source_url: fileUrl,
            keywords: extractKeywords(chunkText, spec.tags),
            content: chunkText,
            chunk_index: partNum,
            chunk_total: chunks.length,
            content_hash: sha256(chunkText),
          },
        });
      });
    }

    console.log('\nDocuments prepared:');
    for (const d of docPayloads) {
      console.log(
        `  - ${d.spec.slug} | ${d.spec.section} | ${d.spec.fileExt.toUpperCase()} | ${(d.sizeBytes / 1024).toFixed(1)} KB | pages/slides: ${d.pageOrSlideCount} | text: ${d.markdownLength} chars | chunks: ${d.chunksCount}`
      );
    }
    console.log(`\nTotals:`);
    console.log(`  workspace_document : ${docPayloads.length}`);
    console.log(`  advisor_doc chunks : ${advisorDocPayloads.length}`);
    console.log(`  advisor_qa         : ${CANONICAL_QA.length}`);
    console.log(`  work_item          : ${WORK_ITEMS.length}`);
    console.log(`  nav_item (L3)      : 2`);
    console.log(`  max chunk length   : ${Math.max(...advisorDocPayloads.map((c) => c.data.content.length))} chars`);

    if (dryRun) {
      console.log('\nDry run complete. Re-run with --apply to upload and upsert into CBDC Spoke.');
      return;
    }

    // 1. Storage bucket + binary uploads
    await ensureStorageBucket();
    for (const d of docPayloads) {
      const publicUrl = await uploadToStorage(d.spec.objectPath, d.tempPath, d.spec.mimeType);
      d.fileUrl = publicUrl;
      d.entity.data.file_url = publicUrl;
      console.log(`[storage] uploaded ${d.spec.objectPath} -> ${publicUrl}`);
    }

    // 2. Upsert 5 workspace_document entities
    const docCounts = { inserted: 0, updated: 0 };
    for (const d of docPayloads) {
      const res = await upsertEntity(d.entity);
      docCounts[res.action] = (docCounts[res.action] || 0) + 1;
      console.log(`[workspace_document] ${res.action}: ${d.entity.slug}`);
    }

    // 3. Upsert chunked advisor_doc entities
    const advDocCounts = { inserted: 0, updated: 0 };
    for (const chunk of advisorDocPayloads) {
      const res = await upsertEntity(chunk);
      advDocCounts[res.action] = (advDocCounts[res.action] || 0) + 1;
    }
    console.log(`[advisor_doc] inserted=${advDocCounts.inserted}, updated=${advDocCounts.updated}`);

    // 4. Upsert 8 canonical advisor_qa entities
    const advQaCounts = { inserted: 0, updated: 0 };
    for (const qa of CANONICAL_QA) {
      const res = await upsertEntity({
        entity_type: 'advisor_qa',
        slug: qa.slug,
        name: qa.question,
        status: 'active',
        data: {
          workspace_slug: WORKSPACE_SLUG,
          audience: 'staff_leadership',
          source_domain: WORKSPACE_SLUG,
          category: qa.category,
          question: qa.question,
          answer: qa.answer,
          keywords: qa.keywords,
          priority: qa.priority,
        },
      });
      advQaCounts[res.action] = (advQaCounts[res.action] || 0) + 1;
    }
    console.log(`[advisor_qa] inserted=${advQaCounts.inserted}, updated=${advQaCounts.updated}`);

    // 5. Upsert 5 work_item entities
    const workCounts = { inserted: 0, updated: 0 };
    for (const wi of WORK_ITEMS) {
      const res = await upsertEntity({
        entity_type: 'work_item',
        slug: wi.slug,
        name: wi.name,
        status: 'ACTIVE',
        data: wi.data,
      });
      workCounts[res.action] = (workCounts[res.action] || 0) + 1;
    }
    console.log(`[work_item] inserted=${workCounts.inserted}, updated=${workCounts.updated}`);

    // 6. Enrich great-learning workspace entity metadata (merge, preserving all existing keys)
    const wsRes = await fetch(
      `${SPOKE_URL}/rest/v1/entities?select=id,data&app_slug=eq.${encodeURIComponent(
        APP_SLUG
      )}&entity_type=eq.workspace&id=eq.${encodeURIComponent(WORKSPACE_ID)}&limit=1`,
      { headers: spokeHeaders() }
    );
    if (!wsRes.ok) {
      throw new Error(`Failed to fetch workspace ${WORKSPACE_ID} (${wsRes.status})`);
    }
    const wsRows = await wsRes.json();
    if (!Array.isArray(wsRows) || wsRows.length === 0) {
      throw new Error(`Workspace entity not found: ${WORKSPACE_ID}`);
    }
    const existingWs = wsRows[0];
    const nextWsData = {
      ...(existingWs.data || {}),
      ...WORKSPACE_ENRICHMENT,
      ingested_files_count: docPayloads.length,
      last_ingested_at: ingestedAt,
    };
    const patchWsRes = await fetch(
      `${SPOKE_URL}/rest/v1/entities?id=eq.${encodeURIComponent(existingWs.id)}`,
      {
        method: 'PATCH',
        headers: spokeHeaders({ Prefer: 'return=representation' }),
        body: JSON.stringify({ data: nextWsData }),
      }
    );
    if (!patchWsRes.ok) {
      throw new Error(`Failed to enrich workspace metadata (${patchWsRes.status}): ${await patchWsRes.text()}`);
    }
    console.log(`[workspace] enriched ${WORKSPACE_SLUG} (preserved bot_name="${nextWsData.bot_name}")`);

    // 7. Upsert 2 L3 + 7 L4 workspace-scoped nav_item shortcuts & link via nav_contains
    const navCount = await syncNavItems();

    // 8. Append idempotent audit event
    const eventStatus = await appendAuditEvent({
      kind: 'workspace_ingestion',
      operation_key: OPERATION_KEY,
      source_archive: SOURCE_ARCHIVE,
      workspace_slug: WORKSPACE_SLUG,
      storage_bucket: STORAGE_BUCKET,
      files: docPayloads.map((d) => ({
        filename: d.spec.sourceFilename,
        slug: d.spec.slug,
        storage_path: d.spec.objectPath,
        size_bytes: d.sizeBytes,
        page_or_slide_count: d.pageOrSlideCount,
        chunks: d.chunksCount,
      })),
      counts: {
        workspace_document: docPayloads.length,
        advisor_doc: advisorDocPayloads.length,
        advisor_qa: CANONICAL_QA.length,
        work_item: WORK_ITEMS.length,
        nav_item: navCount,
      },
      ingested_at: ingestedAt,
    });
    console.log(`[event] workspace.documents_ingested: ${eventStatus}`);
    console.log('\nDone.');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[ERROR]', err?.message || err);
  process.exit(1);
});
