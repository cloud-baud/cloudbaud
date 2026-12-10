# RETIRED: src/scripts/deploy-tax-storage.ps1
# This script executed DDL / legacy-table SQL through an `exec_sql`-style RPC, which violates the Synolic
# `only_four_primitives` policy (no CREATE TABLE outside entities, relationships, events, policies).
# Tax documents are tracked as tax_document entities (files in Supabase Storage, metadata in saas.entities).
# Use scripts/seed-typed-entities.cjs (repo root) to seed typed entities into Spoke saas.entities instead.
Write-Host "[retired] src/scripts/deploy-tax-storage.ps1 is retired: it ran DDL via exec_sql, which violates only_four_primitives."
Write-Host "[retired] Use scripts/seed-typed-entities.cjs to seed typed entities into Spoke saas.entities."
exit 1
