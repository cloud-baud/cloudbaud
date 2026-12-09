-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — Seattle Colleges Partnership (Contract C6951)
-- Mode: APPLY (strictly additive, idempotent, zero DDL, 4 primitives only)
-- Executed Contract: Client Services Contract No. C6951 (Phase 1 of Seattle Technical)
-- Signed: 2026-12-07T21:37:18Z (Adobe Acrobat Sign: CBJCHBCAABAA1EKDtV15Lx5GzCV0h1A4OAiO49jJKfuv)
-- ==============================================================================

do $$
declare
  v_app_id uuid;
  v_op_key text := md5('cloudbaud|spoke|019_cbdc_spoke_seattle_colleges_c6951|v1');
begin
  select id into v_app_id
  from saas.entities
  where app_slug = 'cloudbaud' and entity_type = 'app' and slug = 'cloudbaud'
  limit 1;

  if v_app_id is null then
    raise exception 'cloudbaud app entity missing in saas.entities';
  end if;

  -- 1. Seed 13 entities across organization, contact, partnership, contract, deal, milestone, billing_schedule
  insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
    (
      'cloudbaud', 'organization', 'org-seattle-colleges', 'Seattle Colleges', 'ACTIVE', true,
      '{
        "kind": "partner_institution",
        "institution": "Seattle Colleges",
        "division": "Seattle Central College — Continuing Education",
        "admin_address": "1500 Harvard Avenue, Seattle, WA 98122-3803",
        "campus_address": "1701 Broadway, Seattle, WA 98122",
        "business_portal_url": "https://www.seattlecolleges.edu/business",
        "account_tier": "key_account",
        "is_key_account": true,
        "wioa_reporting_owner": "Seattle Colleges"
      }'::jsonb
    ),
    (
      'cloudbaud', 'contact', 'contact-rachael-stclair', 'Rachael St. Clair', 'ACTIVE', true,
      '{
        "full_name": "Rachael St. Clair",
        "title": "Director, Continuing Education",
        "organization_slug": "org-seattle-colleges",
        "campus": "Seattle Central College",
        "address": "1701 Broadway, Seattle, WA 98122",
        "phone": "(206) 934-5449",
        "email": "Rachael.stclair@seattlecolleges.edu",
        "contract_role": "Project Manager & Billing Contact"
      }'::jsonb
    ),
    (
      'cloudbaud', 'contact', 'contact-jasmine-jackson', 'Jasmine Jackson', 'ACTIVE', true,
      '{
        "full_name": "Jasmine Jackson",
        "title": "Senior Buyer",
        "organization_slug": "org-seattle-colleges",
        "address": "1500 Harvard Avenue, Seattle, WA 98122-3803",
        "email": "jasmine.jackson2@seattlecolleges.edu",
        "contract_role": "Contract Administrator & Authorized Signatory"
      }'::jsonb
    ),
    (
      'cloudbaud', 'partnership', 'partnership-seattle-colleges-seattle-technical', 'Seattle Colleges · Seattle Technical (BYOC Cloud Academy)', 'ACTIVE', true,
      '{
        "program_name": "Seattle Technical: Seattle\u2019s Bring Your Own Context Cloud Academy",
        "phase": "Phase 1",
        "platform_domain": "seattle-technical.com",
        "program_type": "Noncredit Workforce Training",
        "boot_camps": ["Full-Stack Development", "AI + Data", "Cloud Infrastructure", "Cybersecurity"],
        "industry_contexts": ["Finance", "Information Technology", "Healthcare", "Hospitality", "Legal"],
        "contractor_legal_name": "CloudBaud, LLC",
        "contractor_address": "14255 Lake Hills Boulevard, Bellevue, WA 98007",
        "contractor_phone": "425.749.2101",
        "contractor_email": "jish.nath@cloudbaud.com",
        "contractor_wa_ubi": "604077179",
        "sprint_cadence": "2-week sprints (Wednesday through Tuesday)",
        "reporting_cadence": "Monthly progress reports",
        "instructor_teaching_agreement_sla_business_days": 10,
        "target_launch_month": "2027-04",
        "completion_deadline": "2027-06-30"
      }'::jsonb
    ),
    (
      'cloudbaud', 'contract', 'contract-c6951-seattle-colleges', 'Client Services Contract No. C6951 — Seattle Colleges (Phase 1)', 'SIGNED', true,
      '{
        "contract_number": "C6951",
        "document_title": "CloudBaud_Phase1_C6951",
        "purchaser": "Seattle Colleges",
        "contractor": "CloudBaud, LLC",
        "signed_at": "2026-12-07T21:37:18Z",
        "signed_local_date": "2026-12-07",
        "adobe_sign_transaction_id": "CBJCHBCAABAA1EKDtV15Lx5GzCV0h1A4OAiO49jJKfuv",
        "signatories": {
          "contractor": {"name": "Jishnu Nath", "title": "CTO", "email": "jish.nath@cloudbaud.com", "signed_at": "2026-12-07T21:37:18Z"},
          "purchaser": {"name": "Jasmine Jackson", "title": "Senior Buyer", "email": "jasmine.jackson2@seattlecolleges.edu", "signed_date": "2026-12-07"}
        },
        "total_nte_usd": 158230.00,
        "development_fee_nte_usd": 78230.00,
        "revenue_share_nte_usd": 80000.00,
        "revenue_share_contractor_pct": 80,
        "revenue_share_purchaser_pct": 20,
        "payment_terms": "Net 30 calendar days; monthly invoice (2 copies) to Project Manager; 12-month claim cutoff",
        "period_of_performance": {"commences": "Notice to Proceed (NTP)", "target_launch": "2027-04", "completion_no_later_than": "2027-06-30"},
        "ip_and_royalties": {
          "cloudbaud_retained": ["seattle-technical.com platform", "operations platform", "pre-existing materials", "customization layer", "LMS access at no additional fee"],
          "purchaser_license": "Perpetual internal Continuing Education use of Phase 1 curriculum/labs/marketing; no external redistribution",
          "outside_sales_royalty_to_purchaser_pct": 20,
          "outside_sales_royalty_years": 3,
          "outside_sales_reporting": "Finance view in CloudBaud portal + quarterly summary",
          "continued_use_without_contractor_royalty_to_cbdc_pct": 20,
          "continued_use_royalty_years": 3
        },
        "student_data_compliance": "FERPA; all student data owned by Seattle Colleges; WIOA reporting handled by Purchaser"
      }'::jsonb
    ),
    (
      'cloudbaud', 'deal', 'deal-seattle-colleges-c6951-phase1', 'Seattle Colleges — Seattle Technical Phase 1 (C6951)', 'CLOSED_WON', true,
      '{
        "account_slug": "org-seattle-colleges",
        "contract_number": "C6951",
        "stage": "closed-won",
        "value_usd": 158230.00,
        "dev_fee_usd": 78230.00,
        "rev_share_cap_usd": 80000.00,
        "close_date": "2026-12-07",
        "owner_email": "jish.nath@cloudbaud.com",
        "nav_path": "/sales-marketing/sales/pipeline/closed-won"
      }'::jsonb
    ),
    ('cloudbaud', 'milestone', 'milestone-c6951-m1', 'C6951 M1 · Planning, Architecture, Env Setup & College Executive Dashboard', 'AWAITING_NTP', true, '{"contract_number":"C6951","sequence":1,"gate":"Notice to Proceed (NTP)","deliverables":["Program planning & architecture","Cloud environment setup","College Executive Dashboard"]}'::jsonb),
    ('cloudbaud', 'milestone', 'milestone-c6951-m2', 'C6951 M2 · Platform Engineering Boot Camp & Finance, Marketing & IT Labs', 'AWAITING_NTP', true, '{"contract_number":"C6951","sequence":2,"deliverables":["Platform Engineering / Cloud Infrastructure boot camp","Finance industry lab","Marketing industry lab","IT industry lab"]}'::jsonb),
    ('cloudbaud', 'milestone', 'milestone-c6951-m3', 'C6951 M3 · Data Track (AI + Data)', 'AWAITING_NTP', true, '{"contract_number":"C6951","sequence":3,"deliverables":["AI + Data boot camp curriculum & labs"]}'::jsonb),
    ('cloudbaud', 'milestone', 'milestone-c6951-m4', 'C6951 M4 · Full-Stack Track', 'AWAITING_NTP', true, '{"contract_number":"C6951","sequence":4,"deliverables":["Full-Stack Development boot camp curriculum & labs"]}'::jsonb),
    ('cloudbaud', 'milestone', 'milestone-c6951-m5', 'C6951 M5 · Security Track (Cybersecurity)', 'AWAITING_NTP', true, '{"contract_number":"C6951","sequence":5,"deliverables":["Cybersecurity boot camp curriculum & labs"]}'::jsonb),
    (
      'cloudbaud', 'billing_schedule', 'billing-c6951-dev-fee', 'C6951 · Development Fee Schedule ($78,230)', 'AWAITING_NTP', true,
      '{
        "contract_number": "C6951",
        "stream": "development_fee",
        "total_cap_usd": 78230.00,
        "max_installments": 4,
        "installment_amount_usd": 19557.50,
        "window": "Notice to Proceed through March 2027",
        "billing_trigger": "Purchaser acceptance of monthly sprint demonstrations, progress report, and milestones; no pre-NTP billing"
      }'::jsonb
    ),
    (
      'cloudbaud', 'billing_schedule', 'billing-c6951-rev-share', 'C6951 · Tuition Revenue Share (80/20, NTE $80,000)', 'PENDING_LAUNCH', true,
      '{
        "contract_number": "C6951",
        "stream": "tuition_revenue_share",
        "total_cap_usd": 80000.00,
        "contractor_share_pct": 80,
        "purchaser_share_pct": 20,
        "basis": "Net tuition collected per class after Purchaser instructor costs and refunds",
        "target_launch": "2027-04",
        "completion_deadline": "2027-06-30",
        "covers": ["Contractor instruction", "Career support", "Post-certification support"]
      }'::jsonb
    )
  on conflict (app_slug, entity_type, slug) do update
    set name = excluded.name,
        status = excluded.status,
        is_active = true,
        data = excluded.data;

  -- 2. Seed 14 canonical relationships
  insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, is_active, metadata)
  select 'cloudbaud', f.id, t.id, r.rel_type, true, r.meta::jsonb
  from (values
    ('app',          'cloudbaud',                                     'partnership',      'partnership-seattle-colleges-seattle-technical', 'has_partnership',      '{"contract_number":"C6951"}'),
    ('partnership',  'partnership-seattle-colleges-seattle-technical','organization',     'org-seattle-colleges',                           'with_partner',         '{"role":"Purchaser"}'),
    ('partnership',  'partnership-seattle-colleges-seattle-technical','contract',         'contract-c6951-seattle-colleges',                'governed_by',          '{"contract_number":"C6951"}'),
    ('partnership',  'partnership-seattle-colleges-seattle-technical','deal',             'deal-seattle-colleges-c6951-phase1',             'originated_from_deal', '{"value_usd":158230}'),
    ('deal',         'deal-seattle-colleges-c6951-phase1',            'organization',     'org-seattle-colleges',                           'for_account',          '{"stage":"closed-won"}'),
    ('organization', 'org-seattle-colleges',                          'contact',          'contact-rachael-stclair',                      'has_contact',          '{"role":"Project Manager & Billing Contact"}'),
    ('organization', 'org-seattle-colleges',                          'contact',          'contact-jasmine-jackson',                      'has_contact',          '{"role":"Contract Administrator & Authorized Signatory"}'),
    ('contract',     'contract-c6951-seattle-colleges',               'milestone',        'milestone-c6951-m1',                             'has_milestone',        '{"sequence":1}'),
    ('contract',     'contract-c6951-seattle-colleges',               'milestone',        'milestone-c6951-m2',                             'has_milestone',        '{"sequence":2}'),
    ('contract',     'contract-c6951-seattle-colleges',               'milestone',        'milestone-c6951-m3',                             'has_milestone',        '{"sequence":3}'),
    ('contract',     'contract-c6951-seattle-colleges',               'milestone',        'milestone-c6951-m4',                             'has_milestone',        '{"sequence":4}'),
    ('contract',     'contract-c6951-seattle-colleges',               'milestone',        'milestone-c6951-m5',                             'has_milestone',        '{"sequence":5}'),
    ('contract',     'contract-c6951-seattle-colleges',               'billing_schedule', 'billing-c6951-dev-fee',                          'has_billing_schedule', '{"stream":"development_fee"}'),
    ('contract',     'contract-c6951-seattle-colleges',               'billing_schedule', 'billing-c6951-rev-share',                        'has_billing_schedule', '{"stream":"tuition_revenue_share"}')
  ) r(ft, fs, tt, ts, rel_type, meta)
  join saas.entities f on f.app_slug = 'cloudbaud' and f.entity_type = r.ft and f.slug = r.fs
  join saas.entities t on t.app_slug = 'cloudbaud' and t.entity_type = r.tt and t.slug = r.ts
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
    set is_active = true,
        metadata = excluded.metadata;

  -- 3. Governance policy
  insert into saas.policies (app_slug, policy_type, scope, rule)
  values (
    'cloudbaud',
    'contract.c6951_seattle_colleges_governance',
    'legal_finance_compliance',
    '{
      "contract_number": "C6951",
      "ntp_required_before_billable_work": true,
      "monthly_invoicing_max_once_per_month": true,
      "payment_terms_days": 30,
      "claim_cutoff_months": 12,
      "ferpa_student_data_owned_by": "Seattle Colleges",
      "external_portfolio_hosting_requires_purchaser_and_student_consent": true,
      "outside_sales_royalty": {"rate_pct": 20, "term_years": 3, "portal_finance_view_required": true, "quarterly_summary_required": true},
      "continued_use_without_contractor_royalty": {"rate_pct": 20, "term_years": 3, "after_instructor_costs": true}
    }'::jsonb
  )
  on conflict (app_slug, policy_type) do update
    set scope = excluded.scope,
        rule = excluded.rule,
        is_active = true;

  -- 4. Idempotent audit event
  insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
  select
    'cloudbaud',
    c.id,
    'contract',
    'contract-c6951-seattle-colleges',
    'partnership.contract_executed',
    'jish.nath@cloudbaud.com',
    jsonb_build_object(
      'operation_key', v_op_key,
      'contract_number', 'C6951',
      'partner', 'Seattle Colleges',
      'program', 'Seattle Technical (Phase 1)',
      'total_nte_usd', 158230.00,
      'signed_at', '2026-12-07T21:37:18Z',
      'adobe_sign_transaction_id', 'CBJCHBCAABAA1EKDtV15Lx5GzCV0h1A4OAiO49jJKfuv'
    )
  from saas.entities c
  where c.app_slug = 'cloudbaud'
    and c.entity_type = 'contract'
    and c.slug = 'contract-c6951-seattle-colleges'
    and not exists (
      select 1 from saas.events e
      where e.app_slug = 'cloudbaud' and e.payload->>'operation_key' = v_op_key
    );
end $$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
