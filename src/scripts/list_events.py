"""List active calendar_event entities from Spoke saas.entities (read-only)."""
from spoke_entities_rest import list_spoke_entities, load_root_env, require_spoke_config

load_root_env()
cfg = require_spoke_config()

events = list_spoke_entities(cfg, "calendar_event")
print(f"Found {len(events):,} calendar_event entities.")
for e in events:
    d = e.get("data") or {}
    print(f"ID: {e['id']} | {d.get('title') or e.get('name')} | Start: {d.get('start_time')}")
