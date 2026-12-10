"""Soft-archive duplicate calendar_event entities (same title + start_time) in Spoke saas.entities.

Keeps the oldest row per (title, start_time); archives the rest (is_active=false) with an append-only
saas.events row each. Never hard deletes. Dry run by default; pass --apply to archive.
"""
import sys
from collections import defaultdict

from spoke_entities_rest import archive_spoke_entity, list_spoke_entities, load_root_env, require_spoke_config

APPLY = "--apply" in sys.argv

load_root_env()
cfg = require_spoke_config()


def remove_duplicates() -> None:
    events = list_spoke_entities(cfg, "calendar_event")
    print(f"Checking {len(events):,} calendar_event entities for duplicates...")

    grouped = defaultdict(list)
    for e in events:  # ordered by created_at asc -> first is the keeper
        d = e.get("data") or {}
        grouped[(d.get("title") or e.get("name"), d.get("start_time"))].append(e)

    to_archive = []
    for key, dups in grouped.items():
        if len(dups) > 1:
            print(f"Found {len(dups):,} copies of: {key[0]}")
            to_archive.extend(dups[1:])

    if not to_archive:
        print("No duplicates found.")
        return
    if not APPLY:
        print(f"Dry run: would archive {len(to_archive):,} duplicates. Re-run with --apply.")
        return

    print(f"Archiving {len(to_archive):,} duplicate calendar_event entities...")
    for e in to_archive:
        try:
            archive_spoke_entity(cfg, "calendar_event", e["id"], actor="script:deduplicate_events", reason="duplicate")
        except Exception as err:  # noqa: BLE001
            print(f"  ! {err}")
    print("Duplicates archived.")


if __name__ == "__main__":
    remove_duplicates()
