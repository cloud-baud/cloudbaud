-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — CloudBaud, LLC Legal Entity & Company Tax IDs (UBI/EIN)
-- Mode: APPLY (strictly additive, idempotent, zero DDL, 4 primitives only)
-- Executed Contract reference: C6951 (WA UBI 604077179 verified; Federal EIN left null until provided)
-- ==============================================================================

do $$
declare
  v_app_id uuid;
  v_op_key text := md5('cloudbaud|spoke|020_cbdc_spoke_cloudbaud_llc_and_tax_ids|v1');
begin
  select id into v_app_id
  from saas.entities
  where app_slug = 'cloudbaud' and entity_type = 'app' and slug = 'cloudbaud'
  limit 1;

  if v_app_id is null then
    raise exception 'cloudbaud app entity missing in saas.entities';
  end if;

  -- 1. Register CloudBaud, LLC as a first-class organization + Jishnu Nath contact
  insert into saas.entities (app_slug, entity_type, slug, name, status, is_active, data) values
    (
      'cloudbaud', 'organization', 'org-cloudbaud-llc', 'CloudBaud, LLC', 'ACTIVE', true,
      '{
        "kind": "self_legal_entity",
        "is_primary_entity": true,
        "is_key_account": true,
        "legal_name": "CloudBaud, LLC",
        "entity_structure": "LLC",
        "state_of_formation": "WA",
        "ubi": "604077179",
        "ein": null,
        "tax_id_status": "PARTIAL",
        "w9_on_file": false,
        "registered_address": "14255 Lake Hills Boulevard, Bellevue, WA 98007",
        "phone": "425.749.2101",
        "email": "jish.nath@cloudbaud.com",
        "website": "https://cloudbaud.com",
        "account_tier": "self_entity"
      }'::jsonb
    ),
    (
      'cloudbaud', 'contact', 'contact-jishnu-nath', 'Jishnu Nath', 'ACTIVE', true,
      '{
        "full_name": "Jishnu Nath",
        "title": "CTO",
        "organization_slug": "org-cloudbaud-llc",
        "address": "14255 Lake Hills Boulevard, Bellevue, WA 98007",
        "phone": "425.749.2101",
        "email": "jish.nath@cloudbaud.com",
        "contract_role": "Contractor\u2019s Authorized Representative"
      }'::jsonb
    )
  on conflict (app_slug, entity_type, slug) do update
    set name = excluded.name,
        status = excluded.status,
        is_active = true,
        data = excluded.data || jsonb_strip_nulls(saas.entities.data);

  -- 2. Additively backfill standardized tax-ID schema keys onto Seattle Colleges
  update saas.entities
  set data = jsonb_build_object(
        'legal_name', 'Seattle Colleges',
        'entity_structure', 'Public Higher Education Institution',
        'state_of_formation', 'WA',
        'ubi', null,
        'ein', null,
        'tax_id_status', 'MISSING',
        'w9_on_file', false
      ) || coalesce(data, '{}'::jsonb),
      updated_at = now()
  where app_slug = 'cloudbaud'
    and entity_type = 'organization'
    and slug = 'org-seattle-colleges';

  -- 3. Seed canonical relationships linking CloudBaud app, legal entity, contact, partnership, and C6951
  insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, is_active, metadata)
  select 'cloudbaud', f.id, t.id, r.rel_type, true, r.meta::jsonb
  from (values
    ('app',          'cloudbaud',                                      'organization', 'org-cloudbaud-llc',    'operated_by',      '{"primary":true,"legal_name":"CloudBaud, LLC"}'),
    ('organization', 'org-cloudbaud-llc',                              'contact',      'contact-jishnu-nath',  'has_contact',      '{"role":"CTO & Authorized Representative"}'),
    ('contract',     'contract-c6951-seattle-colleges',                'organization', 'org-cloudbaud-llc',    'contractor_party', '{"contract_number":"C6951","wa_ubi":"604077179"}'),
    ('contract',     'contract-c6951-seattle-colleges',                'organization', 'org-seattle-colleges', 'purchaser_party',  '{"contract_number":"C6951"}'),
    ('partnership',  'partnership-seattle-colleges-seattle-technical', 'organization', 'org-cloudbaud-llc',    'contractor_party', '{"contract_number":"C6951"}')
  ) r(ft, fs, tt, ts, rel_type, meta)
  join saas.entities f on f.app_slug = 'cloudbaud' and f.entity_type = r.ft and f.slug = r.fs
  join saas.entities t on t.app_slug = 'cloudbaud' and t.entity_type = r.tt and t.slug = r.ts
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
    set is_active = true,
        metadata = excluded.metadata;

  -- 4. Policy defining standardized organization UBI/EIN schema & forbidden personal PII fields
  insert into saas.policies (app_slug, policy_type, scope, rule)
  values (
    'cloudbaud',
    'entity.organization_tax_id_schema',
    'finance_legal_crm',
    '{
      "applies_to_entity_type": "organization",
      "fields": {
        "legal_name": { "type": "string", "required": true },
        "entity_structure": { "type": "string", "examples": ["LLC", "S-Corp", "C-Corp", "Sole Proprietorship", "Partnership", "Nonprofit", "Public Higher Education Institution", "Government Agency"] },
        "state_of_formation": { "type": "string", "format": "2-letter US state code" },
        "ubi": { "type": "string|null", "format": "^[0-9]{9}$", "label": "WA State UBI", "required_when_state": "WA" },
        "ein": { "type": "string|null", "format": "^[0-9]{2}-[0-9]{7}$", "label": "Federal EIN", "required_for_1099_and_federal_tax": true },
        "tax_id_status": { "type": "enum", "values": ["COMPLETE", "PARTIAL", "MISSING"] },
        "w9_on_file": { "type": "boolean" }
      },
      "forbidden_fields": ["ssn", "dob", "personal_tin"],
      "notes": "Business UBI/EIN identifiers are required on organization entities for contracts, 1099/W-9 compliance, and WA B&O / Federal tax prep. Personal SSNs and DOBs remain strictly prohibited."
    }'::jsonb
  )
  on conflict (app_slug, policy_type) do update
    set scope = excluded.scope,
        rule = excluded.rule,
        is_active = true;

  -- 5. Idempotent audit event
  insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
  select
    'cloudbaud',
    o.id,
    'organization',
    'org-cloudbaud-llc',
    'organization.legal_entity_registered',
    'jish.nath@cloudbaud.com',
    jsonb_build_object(
      'operation_key', v_op_key,
      'legal_name', 'CloudBaud, LLC',
      'wa_ubi', '604077179',
      'ein_present', false,
      'tax_id_status', 'PARTIAL',
      'contract_reference', 'C6951'
    )
  from saas.entities o
  where o.app_slug = 'cloudbaud'
    and o.entity_type = 'organization'
    and o.slug = 'org-cloudbaud-llc'
    and not exists (
      select 1 from saas.events e
      where e.app_slug = 'cloudbaud' and e.payload->>'operation_key' = v_op_key
    );
end $$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
