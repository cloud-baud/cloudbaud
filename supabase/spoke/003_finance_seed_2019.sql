-- ==============================================================================
-- cbdc-spoke · finance seed: 2019 joint return skeleton
-- Mode: APPLY (additive). Inserts use ON CONFLICT DO NOTHING (stop_on_conflict:
--   never overwrite existing values). Re-runnable.
-- No SSNs / DOBs are stored in primitives (finance.ontology forbidden_fields).
-- Draft amounts below come from the values hardcoded today in
--   src/collaboration/finance/TaxDashboard.jsx and are marked source=legacy_dashboard
--   with needs_review=true. Nothing is invented; unknown amounts are null.
-- ==============================================================================

select set_config('app.actor', 'admin@cloudbaud.com', false);

-- ------------------------------------------------------------------------------
-- People (identity link to cbdc-hub udm.entities account slugs)
-- ------------------------------------------------------------------------------
insert into finance.entities (entity_type, slug, name, data) values
  ('person', 'jishnu-nath',  'Jishnu Nath',      '{"hub_account_slug":"jishnu-nath","email":"jish.nath@cloudbaud.com","role_in_household":"primary_taxpayer"}'),
  ('person', 'deepika-nath', 'Deepika Nath',     '{"hub_account_slug":"deepika-nath","email":"deepika_nath@ymail.com","role_in_household":"spouse","email_confirmed_by_owner":true}'),
  ('person', 'suhavi-nath',  'Suhavi Nath',      '{"role_in_household":"dependent","login":false}'),
  ('person', 'david-rumsey', 'David Rumsey CPA', '{"hub_account_slug":"david-rumsey","email":"taxprep@davidrumseycpa.com","alt_emails":["davidr8415@gmail.com"],"role_in_household":"external_preparer"}')
on conflict (app_slug, entity_type, slug) do nothing;

-- ------------------------------------------------------------------------------
-- 2019 return
-- ------------------------------------------------------------------------------
insert into finance.entities (entity_type, slug, name, status, data) values
  ('tax_return', 'return-2019', '2019 Federal Return (MFJ)', 'IN_PROGRESS',
   '{"tax_year":2019,"jurisdiction":"US-FED","filing_status":"MFJ","state":"WA","workflow_stage":"gather_documents",
     "preparer":"david-rumsey","household":"nath-household","consolidated_workbook":"2019 Consolidated Tax Items Jishnu & Deepika Nath.xlsx",
     "note":"2019 is a late/amended filing context; confirm with CPA whether this is original, late, or 1040-X."}')
on conflict (app_slug, entity_type, slug) do nothing;

-- ------------------------------------------------------------------------------
-- Forms (2019 form set, from Documents - Taxes/2019 folder structure)
-- ------------------------------------------------------------------------------
insert into finance.entities (entity_type, slug, name, data) values
  ('tax_form', '2019-f1040',    'Form 1040',                    '{"tax_year":2019,"form_code":"1040"}'),
  ('tax_form', '2019-sch-1',    'Schedule 1 (Additional Income & Adjustments)', '{"tax_year":2019,"form_code":"SCH1"}'),
  ('tax_form', '2019-sch-a',    'Schedule A (Itemized Deductions)', '{"tax_year":2019,"form_code":"SCHA"}'),
  ('tax_form', '2019-sch-c',    'Schedule C (CloudBaud LLC)',   '{"tax_year":2019,"form_code":"SCHC","business":"CloudBaud LLC"}'),
  ('tax_form', '2019-f8829',    'Form 8829 (Home Office)',      '{"tax_year":2019,"form_code":"8829"}'),
  ('tax_form', '2019-sch-d',    'Schedule D / Form 8949',       '{"tax_year":2019,"form_code":"SCHD"}'),
  ('tax_form', '2019-sch-e',    'Schedule E (Rentals)',         '{"tax_year":2019,"form_code":"SCHE"}'),
  ('tax_form', '2019-sch-se',   'Schedule SE',                  '{"tax_year":2019,"form_code":"SCHSE"}'),
  ('tax_form', '2019-f8995',    'Form 8995 (QBI)',              '{"tax_year":2019,"form_code":"8995"}'),
  ('tax_form', '2019-f8959',    'Form 8959 (Addl Medicare)',    '{"tax_year":2019,"form_code":"8959"}'),
  ('tax_form', '2019-f8960',    'Form 8960 (NIIT)',             '{"tax_year":2019,"form_code":"8960"}'),
  ('tax_form', '2019-f8582',    'Form 8582 (Passive Loss)',     '{"tax_year":2019,"form_code":"8582"}')
on conflict (app_slug, entity_type, slug) do nothing;

-- ------------------------------------------------------------------------------
-- Lines (2019 line numbering). amount_cpa is reserved for David's figures.
-- ------------------------------------------------------------------------------
insert into finance.entities (entity_type, slug, name, data) values
  ('tax_line', '2019-f1040-l1',   'Wages, salaries, tips (W-2 box 1)',
     '{"tax_year":2019,"form_code":"1040","line_no":"1","amount_draft":84444.89,"amount_cpa":null,"source":"legacy_dashboard","needs_review":true}'),
  ('tax_line', '2019-f1040-l2b',  'Taxable interest',          '{"tax_year":2019,"form_code":"1040","line_no":"2b","amount_draft":null,"amount_cpa":null}'),
  ('tax_line', '2019-f1040-l3b',  'Ordinary dividends',        '{"tax_year":2019,"form_code":"1040","line_no":"3b","amount_draft":null,"amount_cpa":null}'),
  ('tax_line', '2019-f1040-l6',   'Capital gain or (loss)',    '{"tax_year":2019,"form_code":"1040","line_no":"6","amount_draft":null,"amount_cpa":null,"note":"2019 uses line 6 (folder name says line 7, which is 2020+ numbering)"}'),
  ('tax_line', '2019-f1040-l8b',  'Adjusted gross income',     '{"tax_year":2019,"form_code":"1040","line_no":"8b","amount_draft":null,"amount_cpa":null}'),
  ('tax_line', '2019-f1040-l10',  'Qualified business income deduction', '{"tax_year":2019,"form_code":"1040","line_no":"10","amount_draft":null,"amount_cpa":null}'),
  ('tax_line', '2019-f1040-l17',  'Federal income tax withheld', 
     '{"tax_year":2019,"form_code":"1040","line_no":"17","amount_draft":12386.28,"amount_cpa":null,"source":"legacy_dashboard","needs_review":true}'),
  ('tax_line', '2019-sch1-l3',    'Business income (Schedule C)',
     '{"tax_year":2019,"form_code":"SCH1","line_no":"3","amount_draft":79825.51,"amount_cpa":null,"source":"legacy_dashboard","needs_review":true,"note":"Dashboard label: 2. CloudBaud LLC"}'),
  ('tax_line', '2019-sch1-l5',    'Rental real estate (Schedule E)', '{"tax_year":2019,"form_code":"SCH1","line_no":"5","amount_draft":null,"amount_cpa":null}'),
  ('tax_line', '2019-scha-l5b',   'Real estate taxes (Woodridge)',
     '{"tax_year":2019,"form_code":"SCHA","line_no":"5b","amount_draft":6633.65,"amount_cpa":null,"source":"legacy_dashboard","needs_review":true,"note":"Subject to 5e SALT cap of $10,000"}'),
  ('tax_line', '2019-scha-l8a',   'Home mortgage interest (Woodridge, Form 1098)',
     '{"tax_year":2019,"form_code":"SCHA","line_no":"8a","amount_draft":18719.36,"amount_cpa":null,"source":"legacy_dashboard","needs_review":true}'),
  ('tax_line', '2019-sche-l16-cherrycrest', 'Taxes (Cherry Crest rental)',
     '{"tax_year":2019,"form_code":"SCHE","line_no":"16","property":"Cherry Crest","amount_draft":2724.69,"amount_cpa":null,"source":"legacy_dashboard","needs_review":true}')
on conflict (app_slug, entity_type, slug) do nothing;

-- ------------------------------------------------------------------------------
-- Documents (files present today in src/workspace/data/Documents - Taxes/2019).
-- storage_path is the TARGET path in the private finance-documents bucket;
-- upload_status=pending until the upload step runs.
-- ------------------------------------------------------------------------------
insert into finance.entities (entity_type, slug, name, data) values
  ('tax_document', '2019-consolidated-workbook', '2019 Consolidated Tax Items (xlsx)',
     '{"tax_year":2019,"doc_kind":"workbook","storage_bucket":"finance-documents","storage_path":"2019/consolidated-workbook/2019 Consolidated Tax Items Jishnu & Deepika Nath.xlsx","upload_status":"pending"}'),
  ('tax_document', '2019-w2', 'W-2 (2019)',
     '{"tax_year":2019,"doc_kind":"W-2","storage_bucket":"finance-documents","storage_path":"2019/w2/2019 W2.pdf","upload_status":"pending"}'),
  ('tax_document', '2019-1099-fidelity-9414', 'Fidelity 9414 Consolidated 1099',
     '{"tax_year":2019,"doc_kind":"1099-CONSOLIDATED","payer":"Fidelity","account_suffix":"9414","storage_bucket":"finance-documents","storage_path":"2019/1099-fidelity-9414/2019-Fidelity-9414-Consolidated-Form-1099.pdf","upload_status":"pending"}'),
  ('tax_document', '2019-1099-fidelity-7692', 'Fidelity 7692 Consolidated 1099',
     '{"tax_year":2019,"doc_kind":"1099-CONSOLIDATED","payer":"Fidelity","account_suffix":"7692","storage_bucket":"finance-documents","storage_path":"2019/1099-fidelity-7692/2019-Fidelity-7692-Consolidated-Form-1099.pdf","upload_status":"pending"}'),
  ('tax_document', '2019-5498-sep-3704', 'Form 5498 SEP IRA 3704',
     '{"tax_year":2019,"doc_kind":"5498","account_suffix":"3704","storage_bucket":"finance-documents","storage_path":"2019/5498-sep-3704/2019-SEP IRA-3704-Form-5498.pdf","upload_status":"pending"}'),
  ('tax_document', '2019-1098-mortgage', 'Form 1098 Mortgage Interest',
     '{"tax_year":2019,"doc_kind":"1098","storage_bucket":"finance-documents","storage_path":"2019/1098-mortgage/Mortgage_1098.pdf","upload_status":"pending","possible_duplicate_of":"GetDocument.pdf (56,006 vs 56,003 bytes)"}'),
  ('tax_document', '2019-1099-cherrycrest', 'Cherry Crest 1099 (rental)',
     '{"tax_year":2019,"doc_kind":"1099-MISC","property":"Cherry Crest","storage_bucket":"finance-documents","storage_path":"2019/1099-cherrycrest/CherryCrest_1099_2019.pdf","upload_status":"pending","possible_duplicate_of":"CC Owner_1099_2019.pdf (identical size 586,161 bytes)"}'),
  ('tax_document', '2019-wa529-statement', 'WA 529 Statement',
     '{"tax_year":2019,"doc_kind":"529_STATEMENT","storage_bucket":"finance-documents","storage_path":"2019/wa529/WA529GenerateStatementPDF.pdf","upload_status":"pending","needs_review":true,"note":"Legacy map labels this Health Insurance; file name indicates a WA 529 college savings statement."}'),
  ('tax_document', '2019-sep-history-q1', 'SEP account history Q1 2019 (csv)',
     '{"tax_year":2019,"doc_kind":"BROKER_HISTORY","account_suffix":"5224","storage_bucket":"finance-documents","storage_path":"2019/sep-history-q1/History_for_Account_224645224 SEP q1 2019.csv","upload_status":"pending"}'),
  ('tax_document', '2019-firstrade-realized-gl', 'Firstrade Realized Gain/Loss 9414 (xlsx)',
     '{"tax_year":2019,"doc_kind":"REALIZED_GAIN_LOSS","payer":"Firstrade","account_suffix":"9414","storage_bucket":"finance-documents","storage_path":"2019/firstrade-realized-gl/Realized_Gain_Loss_Firstrade_Account_X94589414_2019.xlsx","upload_status":"pending"}')
on conflict (app_slug, entity_type, slug) do nothing;

-- Missing-document checklist placeholders (status=MISSING, no file)
insert into finance.entities (entity_type, slug, name, status, data) values
  ('tax_document', '2019-1099-misc-consulting', '1099-MISC box 7 (consulting income)', 'MISSING', '{"tax_year":2019,"doc_kind":"1099-MISC","note":"1099-NEC did not exist until 2020; 2019 nonemployee comp was 1099-MISC box 7"}'),
  ('tax_document', '2019-property-tax',         'Property tax statements',            'MISSING', '{"tax_year":2019,"doc_kind":"PROPERTY_TAX"}'),
  ('tax_document', '2019-schc-pnl',             'Schedule C P&L (CloudBaud 2019)',     'MISSING', '{"tax_year":2019,"doc_kind":"PNL"}'),
  ('tax_document', '2019-estimated-payments',   'Estimated tax payment records',      'MISSING', '{"tax_year":2019,"doc_kind":"ESTIMATED_PAYMENTS"}'),
  ('tax_document', '2019-home-office',          'Home office expenses',               'MISSING', '{"tax_year":2019,"doc_kind":"HOME_OFFICE"}'),
  ('tax_document', '2019-mileage',              'Vehicle mileage log',                'MISSING', '{"tax_year":2019,"doc_kind":"MILEAGE"}'),
  ('tax_document', '2019-charity',              'Charitable donations',               'MISSING', '{"tax_year":2019,"doc_kind":"CHARITY"}'),
  ('tax_document', '2019-1099s-issued',         'Contractor 1099s issued (>$600)',    'MISSING', '{"tax_year":2019,"doc_kind":"1099_ISSUED"}')
on conflict (app_slug, entity_type, slug) do nothing;

-- ------------------------------------------------------------------------------
-- Relationships
-- ------------------------------------------------------------------------------
-- return -> forms
insert into finance.relationships (from_entity_id, to_entity_id, relationship_type)
select r.id, f.id, 'return_has_form'
from finance.entities r join finance.entities f on f.entity_type='tax_form' and (f.data->>'tax_year')::int = 2019
where r.entity_type='tax_return' and r.slug='return-2019'
on conflict do nothing;

-- form -> lines (match on form_code within year)
insert into finance.relationships (from_entity_id, to_entity_id, relationship_type)
select f.id, l.id, 'form_has_line'
from finance.entities f join finance.entities l
  on l.entity_type='tax_line' and l.data->>'tax_year' = f.data->>'tax_year' and l.data->>'form_code' = f.data->>'form_code'
where f.entity_type='tax_form' and (f.data->>'tax_year')::int = 2019
on conflict do nothing;

-- return -> documents
insert into finance.relationships (from_entity_id, to_entity_id, relationship_type)
select r.id, d.id, 'return_has_document'
from finance.entities r join finance.entities d on d.entity_type='tax_document' and (d.data->>'tax_year')::int = 2019
where r.entity_type='tax_return' and r.slug='return-2019'
on conflict do nothing;

-- line -> supporting document
insert into finance.relationships (from_entity_id, to_entity_id, relationship_type)
select l.id, d.id, 'line_supported_by'
from (values ('2019-f1040-l1','2019-w2'), ('2019-f1040-l17','2019-w2'),
             ('2019-f1040-l2b','2019-1099-fidelity-7692'), ('2019-f1040-l3b','2019-1099-fidelity-7692'),
             ('2019-f1040-l6','2019-1099-fidelity-9414'), ('2019-f1040-l6','2019-firstrade-realized-gl'),
             ('2019-scha-l8a','2019-1098-mortgage'), ('2019-sch1-l5','2019-1099-cherrycrest'),
             ('2019-sch1-l3','2019-schc-pnl'), ('2019-scha-l5b','2019-property-tax')) m(line, doc)
join finance.entities l on l.entity_type='tax_line' and l.slug=m.line
join finance.entities d on d.entity_type='tax_document' and d.slug=m.doc
on conflict do nothing;

-- filers
insert into finance.relationships (from_entity_id, to_entity_id, relationship_type, metadata)
select p.id, r.id, 'files_jointly', jsonb_build_object('filer_role', m.filer_role)
from (values ('jishnu-nath','taxpayer'), ('deepika-nath','spouse'), ('suhavi-nath','dependent')) m(person, filer_role)
join finance.entities p on p.entity_type='person' and p.slug=m.person
join finance.entities r on r.entity_type='tax_return' and r.slug='return-2019'
on conflict do nothing;

-- ACCESS: who can open the 2019 return (enforced by spoke-data proxy)
insert into finance.relationships (from_entity_id, to_entity_id, relationship_type, metadata)
select p.id, r.id, 'has_access', m.meta::jsonb
from (values
  ('jishnu-nath',  '{"role":"owner","can_edit":true,"can_comment":true,"granted_by":"admin@cloudbaud.com"}'),
  ('deepika-nath', '{"role":"spouse_cofiler","can_edit":true,"can_comment":true,"granted_by":"jish.nath@cloudbaud.com"}'),
  ('david-rumsey', '{"role":"cpa_external","can_edit":false,"can_comment":true,"editable_fields":["amount_cpa"],"granted_by":"jish.nath@cloudbaud.com"}')
) m(person, meta)
join finance.entities p on p.entity_type='person' and p.slug=m.person
join finance.entities r on r.entity_type='tax_return' and r.slug='return-2019'
on conflict do nothing;

insert into finance.events (entity_type, entity_slug, event_type, actor, payload)
values ('tax_return', 'return-2019', 'access.granted', 'jish.nath@cloudbaud.com',
        jsonb_build_object('grantees', jsonb_build_array('deepika-nath','david-rumsey'),
                           'operation_key', encode(extensions.digest('cloudbaud|finance|003_seed_2019|access|v1','sha256'),'hex')));
