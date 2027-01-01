-- ==============================================================================
-- cloudbaud — app-scoped Advisor KB, FERPA Zero-Custody & Gemini runtime policies
-- (udm.policies, app_slug = 'cloudbaud')
-- Applied by Synolic.Core sync-hub-policies.cjs AFTER canonical synolic-hub SQL
-- and mirrored into the grandparent synolic-hub registry.
-- Additive + idempotent only (on conflict ... do update). Zero DROP/TRUNCATE/DELETE.
-- Lineage: synolic-hub (grandparent) -> systemsdesign-pro (parent) -> cloudbaud (target)
-- ==============================================================================

insert into udm.policies (app_slug, policy_type, scope, rule) values
('cloudbaud', 'cloudbaud.advisor_sc_knowledge_sources', 'ai', '{
  "policy_version": "2.1",
  "description": "CloudBaud Seattle Colleges Continuing Education Advisor AI chatbot (sc-cont-education, sc-bootcamp) consumes the 3-source RAG Knowledge Base strictly over HTTPS from SeaTec''s scoped SOR API (https://seattle-technical.com/api/ce-corpus). Only seattle-technical-com holds SEATEC_SUPABASE_SPOKE_* credentials; CloudBaud holds only SEATEC_API_URL and SEATEC_CORPUS_API_TOKEN (zero cross-app DB keys, zero cross-app cloning).",
  "inherits_policy": "ai.advisor_knowledge_base_rag",
  "workspaces": ["sc-cont-education", "sc-bootcamp"],
  "manifest_path": "docs/advisor-knowledge.json",
  "seeder_script": "scripts/seed_advisor_knowledge.mjs",
  "eval_script": "scripts/eval_advisor_knowledge.mjs",
  "rag_helper": "netlify/functions/_advisorKnowledge.js",
  "api_handler": "netlify/functions/ai-chat.js",
  "ui_component": "src/workspace/education/ScAdvisorChatPanel.jsx",
  "storage": {
    "store": "seattle-technical-spoke",
    "app_slug": "seattle-technical",
    "sor_model": "single_authoritative_spoke_via_http_api",
    "sor_api_url": "https://seattle-technical.com/api/ce-corpus",
    "cloudbaud_env_vars": ["SEATEC_API_URL", "SEATEC_CORPUS_API_TOKEN"],
    "forbid_seatec_spoke_keys_in_cloudbaud": true,
    "schema": "saas",
    "entities_table": "saas.entities",
    "entity_types": ["advisor_qa", "advisor_doc"],
    "events_table": "saas.events",
    "audit_event_type": "ai.advisor.knowledge_seeded"
  },
  "knowledge_domains": {
    "bootcamp": {
      "description": "4 Phase 1 BYOC boot camp tracks (Platforms Engineering, AI + Data, Full-Stack Development, Cybersecurity), tuition ($8,995 all-in), schedules, ETPL Policy 5611 criteria, and IT/FERPA architecture.",
      "baseline_docs": 2
    },
    "seattle-technical.com": {
      "description": "Curated curriculum, course catalog (quizData stripped), Azure certifications, DP-700 pricing analysis, SAD, and course role differentiation docs from sibling repo seattle-technical-com.",
      "curated_source_count": 7
    },
    "seattlecolleges.edu": {
      "description": "Explicit URL allowlist across www.seattlecolleges.edu and ce.seattlecentral.edu covering district overview, CE, prof-tech, worker retraining, calendars, privacy notice, policies, staff, registration, refund policies, and online class FAQs.",
      "verified_http_200_urls": 13,
      "forbid_blind_crawl": true
    }
  },
  "baseline_seeded_counts": {
    "advisor_qa": 16,
    "advisor_doc": 50,
    "total": 66,
    "domains": {
      "bootcamp": 13,
      "seattle-technical.com": 22,
      "seattlecolleges.edu": 31
    }
  },
  "eval_gate": {
    "question_count": 21,
    "require_zero_audience_leakage": true,
    "require_zero_contract_leakage": true
  },
  "source": "cloudbaud"
}'::jsonb),

('cloudbaud', 'cloudbaud.sc_ferpa_zero_custody_boundary', 'security', '{
  "policy_version": "2.0",
  "description": "CloudBaud enforces 2-tier chatbot audience partitioning (public_student, staff_leadership) over the Seattle Colleges CE corpus stored authoritatively in seattle-technical Spoke (SOR). Commercial client/vendor contract details, contract numbers, NTE/fee caps, revenue-share terms, billing schedules, and internal_* records are unconditionally excluded from ALL chatbot surfaces for ALL users (including admins and workspace members), enforced via retrieval exclusion, context sanitization, upload rejection, and deterministic pre-LLM/post-LLM guardrails. Production student-facing AI deploys inside Seattle Colleges'' own Azure tenant (Entra ID tenant seattlecolleges.edu, Management Group MG-SeattleColleges-CE-Bootcamps, $250/student lab cap) with zero student PII stored on external platform servers.",
  "inherits_policy": "ai.knowledge_audience_partitioning",
  "corpus_authority_spoke": "seattle-technical",
  "audience_tiers": {
    "public_student": "Boot camp tracks, tuition, WIOA/ETPL funding overview, seattle-technical.com labs/courses, and public seattlecolleges.edu / ce.seattlecentral.edu pages.",
    "staff_leadership": "ETPL Policy 5611 compliance checklists, Day-1 Student Data Portal reporting rules, logistics, DP-700 market pricing, and IT/FERPA architecture."
  },
  "blocked_chatbot_tiers": ["internal_c6951", "internal_contract"],
  "forbid_commercial_contract_in_chatbot": true,
  "azure_landing_zone": {
    "entra_tenant": "seattlecolleges.edu",
    "management_group": "MG-SeattleColleges-CE-Bootcamps",
    "student_lab_cap_usd": 250,
    "zero_student_pii_on_cloudbaud_servers": true,
    "showcase_non_pii_metadata_only": true
  },
  "source": "cloudbaud"
}'::jsonb),

('cloudbaud', 'cloudbaud.ai_gemini_runtime_profile', 'ai', '{
  "policy_version": "1.0",
  "description": "CloudBaud /api/ai/chat Gemini Flash runtime profile: defaults to gemini-flash-latest with ordered fallbacks ([gemini-3.5-flash, gemini-3.5-flash-lite, gemini-flash-lite-latest]) on HTTP 404/503/timeout. GEMINI_MODEL=gemini-flash-lite-latest is recommended in .env and Netlify env vars for consistently low-latency Advisor replies. GEMINI_API_KEY remains strictly server-side.",
  "inherits_policy": "ai.gemini_model_resilience_and_fallback",
  "endpoint": "/api/ai/chat",
  "server_env_vars": ["GEMINI_API_KEY", "GEMINI_MODEL"],
  "default_model": "gemini-flash-latest",
  "recommended_low_latency_model": "gemini-flash-lite-latest",
  "fallback_chain": ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"],
  "deprecated_models_forbidden_alone": ["gemini-2.5-flash"],
  "forbid_vite_prefixed_api_key": true,
  "source": "cloudbaud"
}'::jsonb)
on conflict (app_slug, policy_type) do update
  set rule = excluded.rule, scope = excluded.scope, is_active = true, updated_at = now();
