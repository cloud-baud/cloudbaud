"""Smoke test: read calendar_event entities from Spoke saas.entities (read-only)."""
from spoke_entities_rest import list_spoke_entities, load_root_env, require_spoke_config

load_root_env()
cfg = require_spoke_config()

try:
    rows = list_spoke_entities(cfg, "calendar_event", limit=5)
    print(f"PASSED: read {len(rows):,} calendar_event entities from saas.entities.")
    for r in rows:
        print(f" - {r.get('slug')} | {r.get('name')}")
except Exception as e:  # noqa: BLE001
    print(f"ERROR: {e}")
