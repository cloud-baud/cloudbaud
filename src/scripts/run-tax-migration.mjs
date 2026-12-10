/* global process */
// RETIRED: src/scripts/run-tax-migration.mjs
// This script executed DDL / legacy-table SQL through an `exec_sql`-style RPC, which violates the Synolic
// `only_four_primitives` policy (no CREATE TABLE outside entities, relationships, events, policies).
// Tax data now lives in Spoke saas.entities as typed entities (tax_input_category, tax_input_value, tax_entry,
// tax_state, tax_document, coa_account, ...), with append-only saas.events for every write.
// Use scripts/seed-typed-entities.cjs (repo root) to seed/migrate typed entities instead.
console.error('[retired] src/scripts/run-tax-migration.mjs is retired: it ran DDL via exec_sql, which violates only_four_primitives.');
console.error('[retired] Use scripts/seed-typed-entities.cjs to seed typed entities into Spoke saas.entities.');
process.exit(1);
