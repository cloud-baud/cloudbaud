// Server-side workspace owner resolution, shared by /api/entities and /api/recruiter-note.
// The owner address must always come from the Spoke, never from a request body.

export const DEFAULT_OWNER_EMAIL = 'jish.nath@cloudbaud.com';
export const DEFAULT_OWNER_NAME = 'Jishnu Nath';

function spokeReadHeaders(spokeKey) {
  const headers = { apikey: spokeKey, 'Accept-Profile': 'saas' };
  if (!String(spokeKey || '').startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${spokeKey}`;
  }
  return headers;
}

/**
 * Resolves a workspace owner from the workspace row, then from the `member_of`
 * relationship with owner access. Falls back to the default owner.
 */
export async function resolveWorkspaceOwner(cfg, appSlug, wsSlug) {
  const headers = spokeReadHeaders(cfg.spokeKey);
  const app = encodeURIComponent(appSlug);
  let ownerEmail = DEFAULT_OWNER_EMAIL;
  let ownerName = DEFAULT_OWNER_NAME;
  let ownerAccountId = null;

  const wsRes = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${app}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=1&select=id,slug,name,data`,
    { headers }
  );
  const wsRows = wsRes.ok ? ((await wsRes.json()) || []) : [];
  const ws = wsRows[0] || null;
  if (ws?.data?.owner_email) {
    ownerEmail = String(ws.data.owner_email).trim().toLowerCase();
  }
  if (ws?.data?.owner_name) {
    ownerName = String(ws.data.owner_name).trim();
  }

  if (ws?.id) {
    const relRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${app}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=eq.member_of&is_active=eq.true&select=from_entity_id,metadata`,
      { headers }
    );
    const rels = relRes.ok ? ((await relRes.json()) || []) : [];
    const ownerRel =
      rels.find((r) => String(r.metadata?.access || '').toLowerCase() === 'owner') ||
      rels.find((r) => String(r.metadata?.role || '').toLowerCase() === 'owner') ||
      null;
    if (ownerRel?.from_entity_id) {
      ownerAccountId = ownerRel.from_entity_id;
      const acctRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${app}&id=eq.${encodeURIComponent(ownerAccountId)}&is_active=eq.true&limit=1&select=id,slug,name,data`,
        { headers }
      );
      const acct = acctRes.ok ? ((await acctRes.json()) || [])[0] : null;
      const resolvedEmail = String(acct?.data?.email || ownerRel.metadata?.email || '').trim().toLowerCase();
      if (resolvedEmail) ownerEmail = resolvedEmail;
      const resolvedName = String(acct?.data?.full_name || acct?.data?.display_name || acct?.name || '').trim();
      if (resolvedName && !resolvedName.includes('@')) ownerName = resolvedName;
    }
  }

  return { ownerEmail, ownerName, ownerAccountId };
}

/**
 * True when any of the given slugs is an active job application.
 * Throws when the lookup itself fails, so callers can tell "unknown" from "unavailable".
 */
export async function jobApplicationExists(cfg, appSlug, slugs) {
  const list = [...new Set(slugs)].map((s) => encodeURIComponent(s)).join(',');
  const res = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.job_application&slug=in.(${list})&is_active=eq.true&limit=1&select=id`,
    { headers: spokeReadHeaders(cfg.spokeKey) }
  );
  if (!res.ok) throw new Error(`Job application lookup failed (HTTP ${res.status}).`);
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0;
}
