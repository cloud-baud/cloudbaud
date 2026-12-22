#!/usr/bin/env node
// Invites deepika_nath@ymail.com (Deepika Nath) to CloudBaud Finance (spouse_cofiler, direct L1 access).
// Provisions CBDC-HUB auth.users record (if missing), ensures Spoke account & active workspace_invite row,
// sends branded invitation email via Hostinger SMTP (same template as entities.js), and logs audit event.
// Reads .env in memory and NEVER prints secrets.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { sendTransactionalHostingerEmail } from '../../netlify/functions/_hostingerMailClient.js';
import { buildWorkspaceInviteEmailHtml, resolveEmailTheme } from '../../netlify/functions/_emailTheme.js';

dns.setDefaultResultOrder('ipv4first');

const INVITEE_EMAIL = 'deepika_nath@ymail.com';
const INVITEE_NAME = 'Deepika Nath';
const ROLE = 'spouse_cofiler';
const INVITER_EMAIL = 'jish.nath@cloudbaud.com';
const APP_SLUG = 'cloudbaud';
const APP_DOMAIN = 'cloudbaud.com';
const ORIGIN = 'https://cloudbaud.com';

function loadEnv() {
  const out = {};
  const raw = fs.readFileSync(path.resolve(process.cwd(), '.env'), 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    if (!/^[A-Z0-9_]+=/.test(line)) continue;
    const i = line.indexOf('=');
    out[line.slice(0, i)] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = loadEnv();
const hubUrl = String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || '').trim().replace(/\/$/, '');
const hubServiceKey = String(env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || '').trim();
const spokeUrl = String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
const spokeKey = String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

if (!hubUrl || !hubServiceKey || !spokeUrl || !spokeKey) {
  console.error('Missing required Hub/Spoke env vars.');
  process.exit(2);
}

function spokeHeaders(write = false, prefer = 'return=representation') {
  const h = { apikey: spokeKey, 'Accept-Profile': 'saas' };
  if (!spokeKey.startsWith('sb_secret_')) h.Authorization = `Bearer ${spokeKey}`;
  if (write) {
    h['Content-Profile'] = 'saas';
    h['Content-Type'] = 'application/json';
    h.Prefer = prefer;
  }
  return h;
}

function hubServiceHeaders(write = false, prefer = 'return=representation') {
  const h = { apikey: hubServiceKey, 'Accept-Profile': 'udm' };
  if (!hubServiceKey.startsWith('sb_secret_')) h.Authorization = `Bearer ${hubServiceKey}`;
  if (write) {
    h['Content-Profile'] = 'udm';
    h['Content-Type'] = 'application/json';
    h.Prefer = prefer;
  }
  return h;
}

async function ensureHubAuthUser() {
  const listRes = await fetch(`${hubUrl}/auth/v1/admin/users?page=1&per_page=200`, {
    headers: { apikey: hubServiceKey, Authorization: `Bearer ${hubServiceKey}` },
  });
  const listJson = listRes.ok ? await listRes.json().catch(() => ({})) : {};
  const existing = (listJson.users || []).find(
    (u) => String(u?.email || '').trim().toLowerCase() === INVITEE_EMAIL
  );
  if (existing?.id) {
    return { ok: true, created: false, userId: existing.id, lastSignInAt: existing.last_sign_in_at || null };
  }

  const createRes = await fetch(`${hubUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: hubServiceKey,
      Authorization: `Bearer ${hubServiceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: INVITEE_EMAIL,
      email_confirm: true,
      user_metadata: {
        full_name: INVITEE_NAME,
        name: INVITEE_NAME,
        invited_app: APP_SLUG,
        invited_workspace: 'finance',
        invited_role: ROLE,
      },
    }),
  });
  const createJson = await createRes.json().catch(() => ({}));
  if (!createRes.ok) {
    throw new Error(`Hub auth.users create failed (HTTP ${createRes.status}): ${createJson?.msg || createJson?.message || createJson?.error || 'unknown'}`);
  }
  return { ok: true, created: true, userId: createJson.id || createJson?.user?.id || null, lastSignInAt: null };
}

async function verifyHubSpouseRole() {
  const [acctRes, roleRes, relRes] = await Promise.all([
    fetch(`${hubUrl}/rest/v1/entities?entity_type=eq.account&is_active=eq.true&select=id,slug,data`, { headers: hubServiceHeaders() }),
    fetch(`${hubUrl}/rest/v1/entities?app_slug=eq.${APP_SLUG}&entity_type=eq.role&slug=eq.${ROLE}&is_active=eq.true&select=id,slug`, { headers: hubServiceHeaders() }),
    fetch(`${hubUrl}/rest/v1/relationships?app_slug=eq.${APP_SLUG}&relationship_type=eq.has_role&is_active=eq.true&select=from_entity_id,to_entity_id`, { headers: hubServiceHeaders() }),
  ]);
  const accts = acctRes.ok ? await acctRes.json() : [];
  const roles = roleRes.ok ? await roleRes.json() : [];
  const rels = relRes.ok ? await relRes.json() : [];
  const acct = accts.find((a) => String(a?.data?.email || '').trim().toLowerCase() === INVITEE_EMAIL);
  const roleRow = roles[0];
  const hasEdge = Boolean(acct && roleRow && rels.some((r) => r.from_entity_id === acct.id && r.to_entity_id === roleRow.id));
  return { acctExists: Boolean(acct), roleExists: Boolean(roleRow), hasActiveEdge: hasEdge };
}

async function loadActiveThemeConfig() {
  try {
    const res = await fetch(
      `${spokeUrl}/rest/v1/entities?app_slug=eq.${APP_SLUG}&entity_type=eq.theme_config&is_active=eq.true&select=data&limit=1`,
      { headers: spokeHeaders() }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return rows?.[0]?.data || null;
  } catch {
    return null;
  }
}

async function main() {
  const auth = await ensureHubAuthUser();
  const hubRole = await verifyHubSpouseRole();

  const acctSlug = `acct-${INVITEE_EMAIL.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
  await fetch(`${spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
    method: 'POST',
    headers: spokeHeaders(true, 'resolution=merge-duplicates,return=minimal'),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_type: 'account',
      slug: acctSlug,
      name: INVITEE_NAME,
      status: 'ACTIVE',
      is_active: true,
      data: {
        email: INVITEE_EMAIL,
        full_name: INVITEE_NAME,
        user_id: auth.userId,
      },
    }),
  });

  const token = crypto.randomBytes(32).toString('hex');
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const invSlug = 'ws-inv-finance-deepika-nath-ymail-com';
  const invitePath = `/workspace-invite/${token}`;
  const inviteUrl = `${ORIGIN}${invitePath}`;

  const inviteData = {
    kind: 'workspace_invite',
    invite_scope: 'finance_l1',
    workspace_slug: 'finance',
    workspace_name: 'Finance',
    workspace_route: '/collaboration/finance',
    email: INVITEE_EMAIL,
    name: INVITEE_NAME,
    role: ROLE,
    token,
    invited_by: INVITER_EMAIL,
    invited_at: nowIso,
    expires_at: expiresAt,
    accepted_at: null,
    email_sent: false,
  };

  const invRes = await fetch(`${spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
    method: 'POST',
    headers: spokeHeaders(true, 'resolution=merge-duplicates,return=representation'),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_type: 'workspace_invite',
      slug: invSlug,
      name: INVITEE_NAME,
      parent_id: null,
      status: 'INVITED',
      is_active: true,
      data: inviteData,
      updated_at: nowIso,
    }),
  });
  if (!invRes.ok) {
    throw new Error(`Spoke workspace_invite upsert failed (HTTP ${invRes.status})`);
  }
  const savedInvite = (await invRes.json())?.[0] || null;

  const activeTheme = await loadActiveThemeConfig();
  const emailTheme = resolveEmailTheme(activeTheme, { appDomain: APP_DOMAIN, appSlug: APP_SLUG });
  const expiryLabel = new Date(expiresAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const html = buildWorkspaceInviteEmailHtml({
    inviteeName: INVITEE_NAME,
    workspaceName: 'CloudBaud Finance',
    role: 'Spouse / Co-Filer',
    inviterEmail: INVITER_EMAIL,
    inviteUrl,
    expiryLabel,
    appDomain: APP_DOMAIN,
    emailTheme,
  });
  const subject = 'Invitation to collaborate in CloudBaud Finance';
  const text = [
    `You're invited to CloudBaud Finance on ${emailTheme.appName}`,
    '',
    `${INVITER_EMAIL} invited you to collaborate in CloudBaud Finance as Spouse / Co-Filer (Full Finance & Taxes: View & Edit, including RealWize properties, Schedule E rentals, expenses, and capital gains).`,
    '',
    `Accept invitation: ${inviteUrl}`,
    `Expires: ${expiryLabel}`,
  ].join('\n');

  const mailRes = await sendTransactionalHostingerEmail(env, {
    to: INVITEE_EMAIL,
    replyTo: INVITER_EMAIL,
    fromName: `${emailTheme.appName} Team`,
    subject,
    html,
    text,
  });

  if (savedInvite?.id) {
    await fetch(`${spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(savedInvite.id)}&app_slug=eq.${APP_SLUG}`, {
      method: 'PATCH',
      headers: spokeHeaders(true, 'return=minimal'),
      body: JSON.stringify({
        data: {
          ...inviteData,
          email_sent: Boolean(mailRes.sent),
          ...(mailRes.id ? { hostinger_message_id: mailRes.id } : {}),
          ...(mailRes.error ? { email_error: mailRes.error } : {}),
        },
        updated_at: new Date().toISOString(),
      }),
    });
  }

  await fetch(`${spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(true, 'return=minimal'),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_id: savedInvite?.id || null,
      entity_type: 'workspace_invite',
      entity_slug: 'finance',
      event_type: 'invite.sent',
      actor: INVITER_EMAIL,
      payload: {
        workspace_slug: 'finance',
        invite_scope: 'finance_l1',
        email: INVITEE_EMAIL,
        role: ROLE,
        email_sent: Boolean(mailRes.sent),
        hub_auth_user_created: auth.created,
        invited_at: nowIso,
      },
    }),
  });

  console.log(JSON.stringify({
    ok: true,
    email: INVITEE_EMAIL,
    role: ROLE,
    auth_user_id: auth.userId,
    auth_user_created: auth.created,
    hub_role_check: hubRole,
    invite_id: savedInvite?.id || null,
    invite_slug: invSlug,
    expires_at: expiresAt,
    email_configured: Boolean(mailRes.configured),
    email_sent: Boolean(mailRes.sent),
    email_error: mailRes.error || null,
    invite_url: inviteUrl,
  }, null, 2));
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
