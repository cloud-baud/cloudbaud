"""Server-side helper for CloudBaud one-off Python scripts.

Writes ONLY Synolic primitives on the CloudBaud Spoke: saas.entities (upsert on app_slug,entity_type,slug) plus an
append-only saas.events row per write. Soft-archive only (is_active=false) - never hard delete.
Env: CLOUDBAUD_SUPABASE_SPOKE_URL + CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY (never printed).
"""
from __future__ import annotations

import hashlib
import os
import re
import sys
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import requests


def load_root_env() -> None:
    """Load the single repo-root `.env` (skipped on Netlify). Values are never printed."""
    if os.environ.get("NETLIFY") == "true":
        return
    from pathlib import Path

    env_file = Path(__file__).resolve().parents[2] / ".env"
    if env_file.is_file():
        from dotenv import load_dotenv

        load_dotenv(env_file)


class SpokeConfig:
    def __init__(self) -> None:
        self.url = (os.getenv("CLOUDBAUD_SUPABASE_SPOKE_URL") or "").strip().rstrip("/")
        self.key = (os.getenv("CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY") or "").strip()
        self.app_slug = (os.getenv("APP_SLUG") or os.getenv("VITE_APP_SLUG") or "cloudbaud").strip().lower()
        self.app_domain = (os.getenv("APP_DOMAIN") or os.getenv("VITE_APP_DOMAIN") or "cloudbaud.com").strip().lower()

    @property
    def ok(self) -> bool:
        return bool(self.url and self.key)


def require_spoke_config() -> SpokeConfig:
    cfg = SpokeConfig()
    if not cfg.ok:
        print(
            "Missing CLOUDBAUD_SUPABASE_SPOKE_URL and/or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY "
            "(values are never printed)."
        )
        sys.exit(1)
    return cfg


def _headers(cfg: SpokeConfig, write: bool = False, prefer: str = "return=representation") -> Dict[str, str]:
    h = {"apikey": cfg.key, "Authorization": f"Bearer {cfg.key}", "Accept-Profile": "saas"}
    if write:
        h.update({"Content-Profile": "saas", "Content-Type": "application/json", "Prefer": prefer})
    return h


def _sha32(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


def to_slug(raw: Any, prefix: str = "item") -> str:
    s = re.sub(r"[^a-z0-9._-]+", "-", str(raw or "").strip().lower()).strip("-")
    return (s or f"{prefix}-{_sha32(datetime.now(timezone.utc).isoformat())[:8]}")[:120]


def hash_slug(prefix: str, *parts: Any) -> str:
    return f"{prefix}-{_sha32('|'.join('' if p is None else str(p) for p in parts))[:16]}"


def append_spoke_event(
    cfg: SpokeConfig,
    entity_type: str,
    event_type: str,
    entity_slug: Optional[str] = None,
    entity_id: Optional[str] = None,
    actor: str = "script",
    payload: Optional[Dict[str, Any]] = None,
) -> bool:
    run_id = re.sub(r"[:.]", "-", datetime.now(timezone.utc).isoformat())
    op = _sha32(f"synolic|operation|v1|{cfg.app_domain}|{entity_type}|{event_type}|{entity_slug or entity_id or 'list'}")
    attempt = _sha32(f"synolic|attempt|v1|{run_id}|{op}|1")
    ev = _sha32(f"synolic|event|v1|{run_id}|{op}|{event_type}|1")
    body = {
        "app_slug": cfg.app_slug,
        "entity_id": entity_id,
        "entity_type": entity_type or "entity",
        "entity_slug": entity_slug,
        "event_type": event_type,
        "actor": actor,
        "payload": {
            "kind": "entity_audit",
            "app_domain": cfg.app_domain,
            "operation_key": op,
            "attempt_key": attempt,
            "event_key": ev,
            **(payload or {}),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    }
    res = requests.post(f"{cfg.url}/rest/v1/events", headers=_headers(cfg, True, "return=minimal"), json=body, timeout=30)
    if not res.ok:
        print(f"  ! event append failed ({event_type}): HTTP {res.status_code}")
    return res.ok


def list_spoke_entities(
    cfg: SpokeConfig, entity_type: str, slug: Optional[str] = None, include_archived: bool = False, limit: int = 1000
) -> List[Dict[str, Any]]:
    params = {
        "select": "id,entity_type,slug,name,parent_id,status,is_active,data,created_at,updated_at",
        "app_slug": f"eq.{cfg.app_slug}",
        "entity_type": f"eq.{entity_type}",
        "order": "created_at.asc",
        "limit": str(limit),
    }
    if not include_archived:
        params["is_active"] = "eq.true"
    if slug:
        params["slug"] = f"eq.{slug}"
    res = requests.get(f"{cfg.url}/rest/v1/entities", headers=_headers(cfg), params=params, timeout=30)
    if not res.ok:
        raise RuntimeError(f"List {entity_type} failed: HTTP {res.status_code} {res.text[:200]}")
    return res.json()


def upsert_spoke_entity(
    cfg: SpokeConfig, entity_type: str, slug: str, name: str, data: Dict[str, Any], actor: str = "script"
) -> Optional[Dict[str, Any]]:
    row = {
        "app_slug": cfg.app_slug,
        "entity_type": entity_type,
        "slug": slug,
        "name": str(name or slug),
        "is_active": True,
        "data": {"kind": entity_type, **(data or {})},
    }
    res = requests.post(
        f"{cfg.url}/rest/v1/entities",
        params={"on_conflict": "app_slug,entity_type,slug"},
        headers=_headers(cfg, True, "resolution=merge-duplicates,return=representation"),
        json=row,
        timeout=30,
    )
    if not res.ok:
        raise RuntimeError(f"Upsert {entity_type}/{slug} failed: HTTP {res.status_code} {res.text[:200]}")
    rows = res.json() or []
    saved = rows[0] if rows else None
    append_spoke_event(
        cfg,
        entity_type,
        f"{entity_type}.saved",
        entity_slug=slug,
        entity_id=(saved or {}).get("id"),
        actor=actor,
        payload={"slug": slug, "source": "src/scripts"},
    )
    return saved


def archive_spoke_entity(
    cfg: SpokeConfig, entity_type: str, entity_id: str, actor: str = "script", reason: str = ""
) -> Optional[Dict[str, Any]]:
    res = requests.patch(
        f"{cfg.url}/rest/v1/entities",
        params={"id": f"eq.{entity_id}", "app_slug": f"eq.{cfg.app_slug}", "entity_type": f"eq.{entity_type}"},
        headers=_headers(cfg, True),
        json={"is_active": False, "status": "ARCHIVED", "updated_at": datetime.now(timezone.utc).isoformat()},
        timeout=30,
    )
    if not res.ok:
        raise RuntimeError(f"Archive {entity_type}/{entity_id} failed: HTTP {res.status_code}")
    rows = res.json() or []
    archived = rows[0] if rows else None
    append_spoke_event(
        cfg,
        entity_type,
        f"{entity_type}.archived",
        entity_slug=(archived or {}).get("slug"),
        entity_id=entity_id,
        actor=actor,
        payload={"archived": True, "reason": reason, "source": "src/scripts"},
    )
    return archived


def calendar_event_slug(title: Any, start_time: Any) -> str:
    """Deterministic calendar_event slug so re-syncs upsert instead of duplicating."""
    return hash_slug("cal", str(title or "").strip().lower(), str(start_time or "")[:19])
