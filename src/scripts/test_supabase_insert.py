"""Smoke test: upsert one calendar_event entity into Spoke saas.entities (+ append-only saas.events row).

Uses a fixed slug so repeated runs update the same row instead of adding new ones.
"""
import json
from datetime import datetime, timedelta, timezone

from spoke_entities_rest import load_root_env, require_spoke_config, upsert_spoke_entity

load_root_env()
cfg = require_spoke_config()

now = datetime.now(timezone.utc)
event = {
    "title": "Test Event from Python Agent",
    "start_time": (now + timedelta(hours=1)).isoformat(),
    "end_time": (now + timedelta(hours=2)).isoformat(),
    "description": "This is a test to check write access.",
    "category": "Test",
    "user_email": "agent@cloudbaud.com",
}

try:
    saved = upsert_spoke_entity(
        cfg, "calendar_event", "cal-smoke-test-python-agent", event["title"], event, actor="script:test_supabase_insert"
    )
    print("PASSED: calendar_event upserted.")
    print(json.dumps({"id": (saved or {}).get("id"), "slug": (saved or {}).get("slug")}, indent=2))
except Exception as e:  # noqa: BLE001
    print(f"ERROR: {e}")
