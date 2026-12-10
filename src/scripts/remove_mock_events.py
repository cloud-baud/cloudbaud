"""Soft-archive known mock calendar_event entities in Spoke saas.entities.

Archives (is_active=false) with an append-only saas.events row each. Never hard deletes.
Dry run by default; pass --apply to archive.
"""
import sys

from spoke_entities_rest import archive_spoke_entity, list_spoke_entities, load_root_env, require_spoke_config

APPLY = "--apply" in sys.argv

load_root_env()
cfg = require_spoke_config()

mock_titles = [
    "Quarterly Business Review",
    "Team Lunch",
    "Project Deadline",
    "Client Meeting - Acme Corp",
]


def remove_mock_events() -> None:
    print("Fetching calendar_event entities to identify mocks...")
    events = list_spoke_entities(cfg, "calendar_event")
    mocks = [e for e in events if ((e.get("data") or {}).get("title") or e.get("name")) in mock_titles]

    if not mocks:
        print("No mock events found.")
        return
    for e in mocks:
        print(f" - Mock: {(e.get('data') or {}).get('title') or e.get('name')} ({e['id']})")
    if not APPLY:
        print(f"Dry run: would archive {len(mocks):,} mock events. Re-run with --apply.")
        return

    for e in mocks:
        try:
            archive_spoke_entity(cfg, "calendar_event", e["id"], actor="script:remove_mock_events", reason="mock_data")
        except Exception as err:  # noqa: BLE001
            print(f"  ! {err}")
    print(f"Archived {len(mocks):,} mock events.")


if __name__ == "__main__":
    remove_mock_events()
