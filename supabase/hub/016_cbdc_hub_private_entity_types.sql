-- 016_cbdc_hub_private_entity_types.sql  (CloudBaud Hub, additive, idempotent)
-- udm.entities' permissive read policies expose every non-'account' entity to anon.
-- Converted legacy rows ('row'), schema metadata ('table'/'column') and private domain types
-- must only be readable by their owner or app/sys admins. Implemented as a RESTRICTIVE policy
-- (ANDed with the existing permissive ones) so nothing existing is dropped.

create or replace function udm.is_private_entity_type(p_type text)
returns boolean language sql immutable as $$
  select p_type = any (array[
    'row', 'table', 'column',
    'inbox_email', 'job_prospect',
    'tax_document', 'tax_entry', 'tax_line_item', 'tax_input_value', 'tax_state',
    'chart_account', 'client_input_category', 'business_entity',
    'webauthn_credential', 'webauthn_challenge',
    'profile', 'allowed_access', 'auth_user_backup', 'timesheet_entry',
    'assessment', 'demo_analytics_event', 'consulting_project'
  ]);
$$;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='udm' and tablename='entities'
                 and policyname='udm_entities_private_types_restrict') then
    create policy udm_entities_private_types_restrict on udm.entities
      as restrictive for select to anon, authenticated
      using (
        not udm.is_private_entity_type(entity_type)
        or (auth.uid() is not null and (
              data->>'owner_id' = auth.uid()::text
           or lower(coalesce(data->>'owner_email','')) = lower(coalesce(auth.jwt()->>'email',''))
           or udm.has_role('app_admin') or udm.has_role('sys_admin')
           or udm.has_role('app_owner') or udm.has_role('sysadmin')))
      );
  end if;
end $$;

insert into udm.events (entity_type, entity_slug, event_type, actor, payload)
values ('policy', 'udm_entities_private_types_restrict', 'security.rls_hardened', 'synolic.factory', jsonb_build_object(
  'kind','rls_hardening', 'run_id','2026-12-08-cloudbaud-private-entity-types', 'app_domain','cloudbaud.com',
  'reason','anon could read converted legacy rows via udm_entities_read',
  'operation_key', md5('cloudbaud|CBDC-HUB|udm_entities_private_types_restrict'),
  'attempt_key', md5('cloudbaud|CBDC-HUB|udm_entities_private_types_restrict|' || clock_timestamp()::text),
  'event_key', md5('cloudbaud|CBDC-HUB|udm_entities_private_types_restrict|event|' || clock_timestamp()::text)));

-- verify: anon must see zero private rows
set local role anon;
select count(*) filter (where entity_type = 'row') as anon_visible_rows,
       count(*) filter (where entity_type = 'nav_item') as anon_visible_nav_items
from udm.entities;
