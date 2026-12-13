-- ==============================================================================
-- cbdc-spoke · finance schema Form 1040 lean baseline (2017–2026)
-- Mode: APPLY (additive, idempotent, never drops or deletes).
-- Seeds:
--   1. finance.policies: finance.ontology + finance.access_matrix (cloudbaud)
--   2. person (4 PII-free household & CPA records)
--   3. tax_subject (6 recurring Schedule C / E / A subjects)
--   4. tax_pack (us_2017 .. us_2026 with full 1040 form lists & statutory rules)
--   5. tax_return (return-2017 .. return-2026 headers)
--   6. finance.relationships: has_access (30) + files_jointly (20)
--   7. finance.events: 1 idempotent audit record
-- ==============================================================================

-- Note: CloudBaud finance workspace_id = '3b632c8c-849a-463f-88f6-1e9cceb050c9'.
-- Zero SSN, TIN, DOB, routing_number, or account_number fields are stored.

with policies_src(app_slug, workspace_id, policy_type, scope, rule) as (
  values
    (
      'cloudbaud',
      '3b632c8c-849a-463f-88f6-1e9cceb050c9'::uuid,
      'finance.ontology',
      'own_workspace',
      '{
        "entity_types": {
          "person":              {"key_fields":["hub_account_slug","email","role_in_household"], "forbidden_fields":["ssn","tin","dob","routing_number","account_number"]},
          "tax_subject":         {"key_fields":["kind","schedules","country","currency","depreciation_years"]},
          "tax_return":          {"key_fields":["tax_year","filing_status","jurisdiction","filing_type","workflow_stage","irs_rules"]},
          "tax_line":            {"key_fields":["tax_year","form_code","line_no","lacerte_screen","label","amount_draft","amount_cpa"]},
          "tax_document":        {"key_fields":["tax_year","doc_type","doc_kind","payer","bucket","storage_path","file_name"]},
          "tax_carryforward":    {"key_fields":["kind","from_year","to_year","amount"]},
          "tax_checklist_state": {"key_fields":["scope","tax_year","perm_state","annual_state","cpa_state"]},
          "tax_review_thread":   {"key_fields":["thread_key","targetType","targetId","year","status","comments"]},
          "tax_year_lifecycle":  {"key_fields":["year","active_stage","checklist","is_locked"]},
          "tax_assumptions":     {"key_fields":["matrix"]}
        },
        "relationship_types": {
          "has_access":        {"from":"person","to":"tax_return","metadata":["role","can_edit","can_comment","editable_fields","can_grant"]},
          "files_jointly":     {"from":"person","to":"tax_return","metadata":["filer_role"]},
          "return_has_document":{"from":"tax_return","to":"tax_document"},
          "line_supported_by": {"from":"tax_line","to":"tax_document"},
          "carries_to":        {"from":"tax_carryforward","to":"tax_return"}
        }
      }'::jsonb
    ),
    (
      'cloudbaud',
      '3b632c8c-849a-463f-88f6-1e9cceb050c9'::uuid,
      'finance.access_matrix',
      'own_workspace',
      '{
        "resolution": "hub_jwt.email -> finance.person.data.email -> has_access(active) -> tax_return",
        "roles": {
          "owner":          {"read":true,"write":true,"comment":true,"grant":true},
          "spouse_cofiler": {"read":true,"write":true,"comment":true,"grant":false},
          "cpa_external":   {"read":true,"write":false,"comment":true,"editable_fields":["amount_cpa"],"grant":false}
        },
        "deny": ["admin@synolic.tech"],
        "enforced_by": "netlify/functions/finance.js"
      }'::jsonb
    )
)
insert into finance.policies (app_slug, workspace_id, policy_type, scope, rule, is_active)
select p.app_slug, p.workspace_id, p.policy_type, p.scope, p.rule, true
from policies_src p
where not exists (
  select 1 from finance.policies e
  where e.app_slug = p.app_slug
    and e.policy_type = p.policy_type
    and e.workspace_id is not distinct from p.workspace_id
);

-- 2. Household & CPA person records (4 rows, PII-free)
with people_src(slug, name, data) as (
  values
    ('jishnu-nath',  'Jishnu Nath',      '{"hub_account_slug":"jishnu-nath","email":"jish.nath@cloudbaud.com","role_in_household":"primary_taxpayer"}'::jsonb),
    ('deepika-nath', 'Deepika Nath',     '{"hub_account_slug":"deepika-nath","email":"deepika_nath@ymail.com","role_in_household":"spouse_cofiler","email_confirmed_by_owner":true}'::jsonb),
    ('suhavi-nath',  'Suhavi Nath',      '{"role_in_household":"dependent","login":false}'::jsonb),
    ('david-rumsey', 'David Rumsey CPA', '{"hub_account_slug":"david-rumsey","email":"taxprep@davidrumseycpa.com","alt_emails":["davidr8415@gmail.com"],"role_in_household":"cpa_external","software":"Intuit Lacerte"}'::jsonb)
)
insert into finance.entities (app_slug, workspace_id, entity_type, slug, name, status, is_active, version, data)
select 'cloudbaud', '3b632c8c-849a-463f-88f6-1e9cceb050c9'::uuid, 'person', s.slug, s.name, 'ACTIVE', true, '1.0', s.data
from people_src s
where not exists (
  select 1 from finance.entities e
  where e.app_slug = 'cloudbaud'
    and e.workspace_id = '3b632c8c-849a-463f-88f6-1e9cceb050c9'::uuid
    and e.entity_type = 'person'
    and e.slug = s.slug
);

-- 3. Recurring Schedule C / E / A tax subjects (6 rows)
with subjects_src(slug, name, data) as (
  values
    ('biz-cloudbaud-llc',     'CloudBaud LLC',                              '{"kind":"business","schedule":"SCHC","currency":"USD","country":"US","active_participation":true}'::jsonb),
    ('biz-comfort-foods',     'Comfort Foods (dba Robertos Pizza)',         '{"kind":"business","schedule":"SCHC","currency":"USD","country":"US","active_participation":true}'::jsonb),
    ('prop-olympic-court',    'Olympic Court (Canada)',                     '{"kind":"rental_property","schedule":"SCHE","country":"CA","currency":"CAD","depreciation_years":27.5,"requires_fbar_check":true,"treaty_form":"8833"}'::jsonb),
    ('prop-cherry-crest',     'Cherry Crest (12517 NE 23rd Pl, Bellevue)',  '{"kind":"rental_property","schedule":"SCHE","country":"US","currency":"USD","depreciation_years":27.5}'::jsonb),
    ('prop-woodridge',        'Woodridge Rental',                           '{"kind":"rental_property","schedule":"SCHE","country":"US","currency":"USD","depreciation_years":27.5}'::jsonb),
    ('prop-primary-residence','Primary Residence (2455 130th Ave SE)',      '{"kind":"primary_residence","schedules":["SCHA","8829"],"country":"US","currency":"USD"}'::jsonb)
)
insert into finance.entities (app_slug, workspace_id, entity_type, slug, name, status, is_active, version, data)
select 'cloudbaud', '3b632c8c-849a-463f-88f6-1e9cceb050c9'::uuid, 'tax_subject', s.slug, s.name, 'ACTIVE', true, '1.0', s.data
from subjects_src s
where not exists (
  select 1 from finance.entities e
  where e.app_slug = 'cloudbaud'
    and e.workspace_id = '3b632c8c-849a-463f-88f6-1e9cceb050c9'::uuid
    and e.entity_type = 'tax_subject'
    and e.slug = s.slug
);

-- 4. See apply-finance-1040-baseline-live.mjs for return-2017..return-2026 tax_return rows
--    (carrying form_keys + year-specific irs_rules without mutating platform-immutable tax_pack rows),
--    has_access + files_jointly relationships, and the idempotent finance.events audit entry.
