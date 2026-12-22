#!/usr/bin/env node
// Creates/sends a live direct Finance-L1 (spouse_cofiler) invitation in CBDC-HUB + CBDC-SPOKE.
// Usage: node supabase/scripts/invite-finance-member-live.mjs [email] [full_name] [role]
// Never prints secrets.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { sendTransactionalHostingerEmail } from '../../netlify/functions/_hostingerMailClient.js';
import { resolveEmailTheme } from '../../netlify/functions/_emailTheme.js';

function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildWorkspaceInviteEmailHtml({ inviteeName, workspaceName, role, inviterEmail, inviteUrl, expiryLabel, appDomain, emailTheme }) {
  const accent = emailTheme?.accent || '#6d28d9';
  const appName = emailTheme?.appName || 'CloudBaud';
  const ctaFg = emailTheme?.accentFg || '#ffffff';
  return `<!DOCTYPE html>
<html lang="en"><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
<tr><td style="padding:20px 24px;background:#09090b;color:#ffffff;font-size:16px;font-weight:700;">${escapeHtml(appName)}</td></tr>
<tr><td style="padding:28px 24px;">
<h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0f172a;">You're invited to ${escapeHtml(workspaceName)}</h1>
<p style="margin:0 0 16px;font-size:14px;line-height:1.55;color:#334155;">Hi ${escapeHtml(inviteeName || 'there')},<br/><br/><strong>${escapeHtml(inviterEmail)}</strong> invited you to collaborate in <strong>${escapeHtml(workspaceName)}</strong> as <strong>${escapeHtml(role)}</strong>.</p>
<p style="margin:0 0 22px;font-size:13px;line-height:1.5;color:#475569;">You'll have full view and edit access to CloudBaud Finance, Taxes, and the synced RealWize real estate feed (properties, rental income, expenses, and capital gains).</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;"><tr>
<td align="center" bgcolor="${escapeHtml(accent)}" style="background-color:${escapeHtml(accent)};border-radius:8px;">
<a href="${escapeHtml(inviteUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;color:${escapeHtml(ctaFg)};font-size:14px;font-weight:600;text-decoration:none;">Accept Finance Invitation</a>
</td></tr></table>
<p style="margin:0;font-size:12px;color:#64748b;">Link expires: ${escapeHtml(expiryLabel)} &middot; ${escapeHtml(appDomain)}</p>
</td></tr></table></td></tr></table></body></html>`;
}

dns.setDefaultResultOrder('ipv4first');

function parseEnv(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const i = trimmed.indexOf('=');
    if (i === -1) continue;
    out[trimmed.slice(0, i).trim()] = trimmed.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = parseEnv(path.resolve(process.cwd(), '.env'));
const HUB_URL = (env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || '').replace(/\/$/, '');
const HUB_SERVICE_KEY = (env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || '').trim();
const SPOKE_URL = (env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = (env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

if (!HUB_URL || !HUB_SERVICE_KEY || !SPOKE_URL || !SPOKE_KEY) {
  console.error('Missing required Hub/Spoke credentials in .env');
  process.exit(2);
}

const email = String(process.argv[2] || 'deepika_nath@ymail.com').trim().toLowerCase();
const fullName = String(process.argv[3] || 'Deepika Nath').trim();
const role = String(process.argv[4] || 'spouse_cofiler').trim().toLowerCase();
const inviterEmail = 'jish.nath@cloudbaud.com';
const appSlug = 'cloudbaud';
const appDomain = 'cloudbaud.com';
const origin = 'https://cloudbaud.com';

const roleLabel = role === 'spouse_cofiler' ? 'Spouse / Co-Filer' : role === 'cpa_external' ? 'External CPA' : role;

function spokeHeaders(write = false, prefer = 'return=representation') {
  const h = { apikey: SPOKE_KEY, 'Accept-Profile': 'saas' };
  if (!SPOKE_KEY.startsWith('sb_secret_')) h.Authorization = `Bearer ${SPOKE_KEY}`;
  if (write) {
    h['Content-Profile'] = 'saas';
    h['Content-Type'] = 'application/json';
    h.Prefer = prefer;
  }
  return h;
}

function normalizeEmailAccountSlug(e) {
  return `acct-${String(e).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
}

async function ensureHubAuthUser() {
  const listRes = await fetch(`${HUB_URL}/auth/v1/admin/users?page=1&per_page=200`, {
    headers: { apikey: HUB_SERVICE_KEY, Authorization: `Bearer ${HUB_SERVICE_KEY}` },
  });
  if (listRes.ok) {
    const json = await listRes.json().catch(() => ({}));
    const existing = (json?.users || []).find((u) => String(u?.email || '').trim().toLowerCase() === email);
    if (existing?.id) {
      return { ok: true, userId: existing.id, created: false };
    }
  }
  const createRes = await fetch(`${HUB_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: HUB_SERVICE_KEY,
      Authorization: `Bearer ${HUB_SERVICE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      email_confirm: true,
      user_metadata: { full_name: fullName, invited_workspace: 'finance', invited_role: role },
      app_metadata: { app_slug: appSlug, roles: [role] },
    }),
  });
  const createdJson = await createRes.json().catch(() => ({}));
  if (!createRes.ok) {
    return { ok: false, error: createdJson?.msg || createdJson?.message || `Auth create HTTP ${createRes.status}` };
  }
  return { ok: true, userId: createdJson?.id || createdJson?.user?.id || null, created: true };
}

async function main() {
  console.log(`1/4 Provisioning Hub auth.users record for ${email}...`);
  const authRes = await ensureHubAuthUser();
  console.log('   Hub Auth:', { ok: authRes.ok, created: Boolean(authRes.created), hasUserId: Boolean(authRes.userId), error: authRes.error || null });

  const token = crypto.randomBytes(32).toString('hex');
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const emailSlugPart = email.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const invSlug = `ws-inv-finance-${emailSlugPart}`;
  const invitePath = `/workspace-invite/${token}`;
  const inviteUrl = `${origin}${invitePath}`;

  console.log(`2/4 Upserting Spoke workspace_invite (${invSlug}) and account...`);
  const inviteData = {
    kind: 'workspace_invite',
    invite_scope: 'finance_l1',
    workspace_slug: 'finance',
    workspace_name: 'Finance',
    workspace_route: '/collaboration/finance',
    email,
    name: fullName,
    role,
    token,
    invited_by: inviterEmail,
    invited_at: nowIso,
    expires_at: expiresAt,
    accepted_at: null,
    email_sent: false,
  };

  const upsertInvRes = await fetch(`${SPOKE_URL}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
    method: 'POST',
    headers: spokeHeaders(true, 'resolution=merge-duplicates,return=representation'),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_type: 'workspace_invite',
      slug: invSlug,
      name: fullName,
      parent_id: null,
      status: 'INVITED',
      is_active: true,
      data: inviteData,
      updated_at: nowIso,
    }),
  });
  if (!upsertInvRes.ok) {
    throw new Error(`Spoke invite upsert failed: HTTP ${upsertInvRes.status} ${await upsertInvRes.text()}`);
  }
  const savedInvite = ((await upsertInvRes.json()) || [])[0] || null;

  await fetch(`${SPOKE_URL}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
    method: 'POST',
    headers: spokeHeaders(true, 'resolution=merge-duplicates,return=minimal'),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_type: 'account',
      slug: normalizeEmailAccountSlug(email),
      name: fullName,
      status: 'ACTIVE',
      is_active: true,
      data: { email, full_name: fullName, ...(authRes.userId ? { user_id: authRes.userId } : {}) },
    }),
  });

  console.log('3/4 Sending branded invitation email via Hostinger SMTP...');
  const emailTheme = resolveEmailTheme(null, { appDomain, appSlug });
  const expiryLabel = new Date(expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const html = buildWorkspaceInviteEmailHtml({
    inviteeName: fullName,
    workspaceName: 'CloudBaud Finance',
    role: roleLabel,
    inviterEmail,
    inviteUrl,
    expiryLabel,
    appDomain,
    emailTheme,
  });
  const text = [
    `You're invited to CloudBaud Finance`,
    '',
    `${inviterEmail} invited you to collaborate in CloudBaud Finance as ${roleLabel}.`,
    '',
    `Accept invitation: ${inviteUrl}`,
    `Expires: ${expiryLabel}`,
  ].join('\n');

  const mailRes = await sendTransactionalHostingerEmail(env, {
    to: email,
    replyTo: inviterEmail,
    fromName: `${emailTheme.appName} Team`,
    subject: 'Invitation to collaborate in CloudBaud Finance',
    html,
    text,
  });

  if (savedInvite?.id) {
    await fetch(`${SPOKE_URL}/rest/v1/entities?id=eq.${encodeURIComponent(savedInvite.id)}&app_slug=eq.${appSlug}`, {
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

  console.log('4/4 Appending audit event to saas.events...');
  await fetch(`${SPOKE_URL}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(true, 'return=minimal'),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_id: savedInvite?.id || null,
      entity_type: 'workspace_invite',
      entity_slug: 'finance',
      event_type: 'invite.sent',
      actor: inviterEmail,
      payload: {
        workspace_slug: 'finance',
        invite_scope: 'finance_l1',
        email,
        role,
        email_sent: Boolean(mailRes.sent),
        hub_auth_provisioned: Boolean(authRes.ok),
        invited_at: nowIso,
      },
    }),
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        email,
        name: fullName,
        role,
        hub_auth_provisioned: Boolean(authRes.ok),
        hub_auth_created: Boolean(authRes.created),
        invite_id: savedInvite?.id || null,
        invite_slug: invSlug,
        email_sent: Boolean(mailRes.sent),
        email_configured: Boolean(mailRes.configured),
        email_error: mailRes.error || null,
        invite_url: inviteUrl,
        expires_at: expiresAt,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
