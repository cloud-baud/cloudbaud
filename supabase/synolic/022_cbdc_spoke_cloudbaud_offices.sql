-- ==============================================================================
-- CBDC-SPOKE (avmfveeyeuldzfzjfvuv) — CloudBaud US HQ & CloudBaud India Office
-- Mode: ADDITIVE & IDEMPOTENT (zero DDL, 4 primitives only)
-- ==============================================================================

do $$
declare
  v_org_id uuid;
  v_op_key text := md5('cloudbaud|spoke|022_cbdc_spoke_cloudbaud_offices|v1');
begin
  select id into v_org_id
  from saas.entities
  where app_slug = 'cloudbaud'
    and entity_type = 'organization'
    and slug = 'org-cloudbaud-llc'
  limit 1;

  if v_org_id is null then
    raise exception 'org-cloudbaud-llc missing in saas.entities';
  end if;

  -- 1. Upsert CloudBaud US Headquarters (Bellevue) and CloudBaud India Office (Kolkata)
  insert into saas.entities (app_slug, entity_type, slug, name, parent_id, status, is_active, data) values
    (
      'cloudbaud',
      'office',
      'office-cloudbaud-hq-bellevue',
      'CloudBaud US Headquarters (Bellevue)',
      v_org_id,
      'ACTIVE',
      true,
      '{
        "kind": "office",
        "organization_slug": "org-cloudbaud-llc",
        "office_code": "hq-bellevue",
        "label": "CloudBaud US Headquarters",
        "street": "14255 Lake Hills Boulevard",
        "city": "Bellevue",
        "state": "WA",
        "postal_code": "98007",
        "country": "USA",
        "full_address": "14255 Lake Hills Boulevard, Bellevue, WA 98007, USA",
        "is_headquarters": true
      }'::jsonb
    ),
    (
      'cloudbaud',
      'office',
      'office-cloudbaud-india-kolkata',
      'CloudBaud India Office (Kolkata)',
      v_org_id,
      'ACTIVE',
      true,
      '{
        "kind": "office",
        "organization_slug": "org-cloudbaud-llc",
        "office_code": "india-kolkata",
        "label": "CloudBaud India Office",
        "street": "161-D Kankulia Road",
        "city": "Kolkata",
        "state": "WB",
        "postal_code": "700029",
        "country": "INDIA",
        "full_address": "161-D Kankulia Road, Kolkata 700029, WB, INDIA",
        "is_headquarters": false
      }'::jsonb
    )
  on conflict (app_slug, entity_type, slug) do update
    set name = excluded.name,
        parent_id = excluded.parent_id,
        status = 'ACTIVE',
        is_active = true,
        data = excluded.data;

  -- 2. Additively add office summaries onto org-cloudbaud-llc.data without clobbering existing fields
  update saas.entities
  set data = coalesce(data, '{}'::jsonb) || jsonb_build_object(
        'offices',
        jsonb_build_array(
          jsonb_build_object(
            'slug', 'office-cloudbaud-hq-bellevue',
            'office_code', 'hq-bellevue',
            'label', 'CloudBaud US Headquarters',
            'country', 'USA',
            'full_address', '14255 Lake Hills Boulevard, Bellevue, WA 98007, USA',
            'is_headquarters', true
          ),
          jsonb_build_object(
            'slug', 'office-cloudbaud-india-kolkata',
            'office_code', 'india-kolkata',
            'label', 'CloudBaud India Office',
            'country', 'INDIA',
            'full_address', '161-D Kankulia Road, Kolkata 700029, WB, INDIA',
            'is_headquarters', false
          )
        )
      ),
      updated_at = now()
  where id = v_org_id;

  -- 3. Link org-cloudbaud-llc -> both offices via has_office relationships
  insert into saas.relationships (app_slug, from_entity_id, to_entity_id, relationship_type, is_active, metadata)
  select
    'cloudbaud',
    v_org_id,
    o.id,
    'has_office',
    true,
    jsonb_build_object(
      'office_code', o.data->>'office_code',
      'is_headquarters', (o.data->>'is_headquarters')::boolean,
      'country', o.data->>'country'
    )
  from saas.entities o
  where o.app_slug = 'cloudbaud'
    and o.entity_type = 'office'
    and o.slug in ('office-cloudbaud-hq-bellevue', 'office-cloudbaud-india-kolkata')
  on conflict (app_slug, from_entity_id, to_entity_id, relationship_type) do update
    set is_active = true,
        metadata = excluded.metadata;

  -- 4. Idempotent audit event
  insert into saas.events (app_slug, entity_id, entity_type, entity_slug, event_type, actor, payload)
  select
    'cloudbaud',
    o.id,
    'office',
    'office-cloudbaud-india-kolkata',
    'office.registered',
    'jish.nath@cloudbaud.com',
    jsonb_build_object(
      'operation_key', v_op_key,
      'organization_slug', 'org-cloudbaud-llc',
      'offices', jsonb_build_array(
        '14255 Lake Hills Boulevard, Bellevue, WA 98007, USA',
        '161-D Kankulia Road, Kolkata 700029, WB, INDIA'
      )
    )
  from saas.entities o
  where o.app_slug = 'cloudbaud'
    and o.entity_type = 'office'
    and o.slug = 'office-cloudbaud-india-kolkata'
    and not exists (
      select 1 from saas.events e
      where e.app_slug = 'cloudbaud'
        and e.payload->>'operation_key' = v_op_key
    );
end $$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
