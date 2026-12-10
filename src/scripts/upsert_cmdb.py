"""Upsert CMDB applications from docs/CloudBaud_CMDB.xlsx into Spoke saas.entities.

entity_type = 'cmdb_application', slug = lower(app_id) (matches the typed-entities seed), upsert on
(app_slug, entity_type, slug) + append-only saas.events row per write. Run from repo root.
Pass --dry to preview without writing.
"""
import sys

import pandas as pd

from spoke_entities_rest import load_root_env, require_spoke_config, to_slug, upsert_spoke_entity

DRY = "--dry" in sys.argv

load_root_env()
cfg = require_spoke_config()

df = pd.read_excel("docs/CloudBaud_CMDB.xlsx", header=None)
domains = df.iloc[:, 2].dropna().tolist()

for index, domain in enumerate(domains):
    domain = str(domain).strip()
    app_id = f"APP-{str(index + 1).zfill(3)}"
    name = domain.split(".")[0]
    if len(name) > 0:
        name = name[0].upper() + name[1:]
    domain_ext = domain if "." in domain else domain + ".com"
    status = "Active" if index < 4 else "Development"
    tier = "Production" if index < 4 else "Staging"

    data = {
        "name": name,
        "domain": domain_ext,
        "hosting": "Netlify",
        "status": status,
        "tier": tier,
        "app_id": app_id,
    }
    slug = to_slug(app_id, "app")
    if DRY:
        print(f"[dry] would upsert cmdb_application/{slug} ({domain_ext})")
        continue
    try:
        upsert_spoke_entity(cfg, "cmdb_application", slug, name, data, actor="script:upsert_cmdb")
        print(f"Upserted cmdb_application/{slug} ({domain_ext})")
    except Exception as e:  # noqa: BLE001
        print(f"Failed to upsert {domain_ext}: {e}")
