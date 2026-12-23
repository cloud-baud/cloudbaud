// Server-side /api/recruiter-note endpoint for CloudBaud
// Policies: workspace.strict_boundary_isolation
import { getStore } from '@netlify/blobs';
import crypto from 'crypto';
import { loadActiveThemeConfig, resolveEmailTheme } from './_emailTheme.js';
import { sendTransactionalHostingerEmail } from './_hostingerMailClient.js';
import { DEFAULT_OWNER_EMAIL, jobApplicationExists, resolveWorkspaceOwner } from './_workspaceOwner.js';

const RESEND_API = 'https://api.resend.com/emails';
const FROM_ADDR = 'CloudBaud Recruiter Workspace <team@cloudbaud.com>';
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// A custom path also disables the default /.netlify/functions/recruiter-note URL,
// so the rate limit cannot be bypassed.
export const config = {
  path: '/api/recruiter-note',
  rateLimit: {
    windowLimit: 5,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default async (req) => {
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }

  let payload;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  // Silent honeypot check for bots
  if (payload.website) {
    return jsonResponse({ ok: true, id: 'ignored' }, 200);
  }

  const rawRoleSlug = String(payload.roleSlug || '').trim().slice(0, 80);
  const roleSlug = rawRoleSlug.toLowerCase();
  if (!roleSlug || !SLUG_RE.test(roleSlug)) {
    return jsonResponse({ ok: false, error: 'Valid roleSlug workspace identifier is required.' }, 400);
  }
  const roleTitle = String(payload.roleTitle || roleSlug).trim().slice(0, 140);
  const name = String(payload.name || '').trim().slice(0, 120);
  const email = String(payload.email || '').trim().slice(0, 160);
  const company = String(payload.company || '').trim().slice(0, 120);
  const topic = String(payload.topic || 'General Question').trim().slice(0, 100);
  const preferredTime = String(payload.preferredTime || '').trim().slice(0, 200);
  const message = String(payload.message || '').trim().slice(0, 4000);

  if (!name || !email || (!message && !preferredTime)) {
    return jsonResponse(
      { ok: false, error: 'Please provide your name, email, and a note or preferred call time.' },
      400
    );
  }

  const appSlug = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
  const appDomain = String(process.env.APP_DOMAIN || process.env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase();
  const spokeUrl = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
  const spokeKey = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

  // The recipient is resolved server-side; any address in the payload is ignored.
  let notifyTo = DEFAULT_OWNER_EMAIL;
  try {
    if (!spokeUrl || !spokeKey) throw new Error('Spoke database is not configured.');
    const cfg = { spokeUrl, spokeKey };
    if (!(await jobApplicationExists(cfg, appSlug, [roleSlug, rawRoleSlug]))) {
      return jsonResponse({ ok: false, error: 'Recruiter workspace was not found.' }, 404);
    }
    const { ownerEmail } = await resolveWorkspaceOwner(cfg, appSlug, roleSlug);
    if (EMAIL_RE.test(ownerEmail)) notifyTo = ownerEmail;
  } catch (err) {
    console.warn('recruiter-note workspace lookup failed:', err?.message || err);
    return jsonResponse({ ok: false, error: 'Could not send your note right now. Please try again shortly.' }, 503);
  }

  const id = `rn_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const record = {
    id,
    roleSlug,
    roleTitle,
    name,
    email,
    company,
    topic,
    preferredTime,
    message,
    createdAt,
  };

  let stored = false;
  try {
    const store = getStore('recruiter_notes');
    await store.setJSON(`${roleSlug}/${id}`, record);
    stored = true;
  } catch (err) {
    console.warn('recruiter-note blob store skipped:', err?.message || err);
  }

  let emailed = false;
  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  const activeThemeConfig = await loadActiveThemeConfig({ spokeUrl, spokeKey }, appSlug);
  const emailTheme = resolveEmailTheme(activeThemeConfig, { appDomain, appSlug });
  const headingColor = escapeHtml(emailTheme.headingAccentHex);
  const borderColor = escapeHtml(emailTheme.accentHex);

  const subject = `[Recruiter Workspace] ${roleTitle} — ${topic} from ${name}`;
  const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; max-width: 620px;">
          <h2 style="margin: 0 0 8px; color: ${headingColor};">New Recruiter Note — ${escapeHtml(roleTitle)}</h2>
          <p style="margin: 0 0 16px; color: #475569; font-size: 14px;">Submitted via ${escapeHtml(emailTheme.domain)}/apply/${escapeHtml(roleSlug)}</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 16px;">
            <tr><td style="padding: 6px 0; color: #64748b; width: 130px;"><strong>From</strong></td><td>${escapeHtml(name)} (${escapeHtml(email)})</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;"><strong>Company</strong></td><td>${escapeHtml(company)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;"><strong>Topic</strong></td><td>${escapeHtml(topic)}</td></tr>
            ${preferredTime ? `<tr><td style="padding: 6px 0; color: #64748b;"><strong>Preferred Time</strong></td><td>${escapeHtml(preferredTime)}</td></tr>` : ''}
          </table>
          ${message ? `<div style="padding: 14px; background: #f8fafc; border-left: 3px solid ${borderColor}; border-radius: 4px; white-space: pre-wrap; font-size: 14px;">${escapeHtml(message)}</div>` : ''}
        </div>
      `;
  const text = [
    `New Recruiter Note — ${roleTitle}`,
    `Submitted via ${emailTheme.domain}/apply/${roleSlug}`,
    '',
    `From: ${name} (${email})`,
    ...(company ? [`Company: ${company}`] : []),
    `Topic: ${topic}`,
    ...(preferredTime ? [`Preferred Time: ${preferredTime}`] : []),
    ...(message ? ['', message] : []),
  ].join('\n');

  const hostingerRes = await sendTransactionalHostingerEmail(process.env, {
    to: notifyTo,
    replyTo: email,
    fromName: 'CloudBaud Recruiter Workspace',
    subject,
    html,
    text,
  });

  if (hostingerRes.configured) {
    emailed = Boolean(hostingerRes.sent);
    if (!hostingerRes.sent) {
      console.warn('recruiter-note Hostinger SMTP error:', hostingerRes.error);
    }
  } else if (resendKey) {
    try {
      const res = await fetch(RESEND_API, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: FROM_ADDR,
          to: [notifyTo],
          reply_to: email,
          subject,
          html,
          text,
        }),
      });
      emailed = res.ok;
      if (!res.ok) {
        console.warn('recruiter-note Resend error:', res.status, await res.text());
      }
    } catch (err) {
      console.warn('recruiter-note Resend exception:', err?.message || err);
    }
  }

  return jsonResponse({ ok: true, id, stored, emailed, createdAt }, 200);
};
