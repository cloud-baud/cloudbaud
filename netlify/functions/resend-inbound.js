/* global process, Buffer */
import { createClient } from '@supabase/supabase-js';

const jsonHeaders = {
  'Content-Type': 'application/json'
};

const getFirst = (value) => {
  if (Array.isArray(value)) {
    return value[0] || null;
  }
  return value || null;
};

const toEmailString = (entry) => {
  if (!entry) return null;
  if (typeof entry === 'string') return entry.trim();
  if (typeof entry === 'object') {
    return entry.email || entry.address || entry.value || null;
  }
  return null;
};

const toNameString = (entry) => {
  if (!entry || typeof entry !== 'object') return null;
  return entry.name || entry.display_name || null;
};

const toEmailArray = (value) => {
  if (!value) return [];

  if (Array.isArray(value)) {
    return value
      .map((entry) => toEmailString(entry))
      .filter(Boolean);
  }

  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  const one = toEmailString(value);
  return one ? [one] : [];
};

const parsePayload = (event) => {
  if (!event.body) return {};

  if (event.isBase64Encoded) {
    const decoded = Buffer.from(event.body, 'base64').toString('utf8');
    return JSON.parse(decoded);
  }

  return JSON.parse(event.body);
};

const deriveThreadKey = ({ messageId, inReplyTo, subject }) => {
  if (inReplyTo) return inReplyTo;
  if (messageId) return messageId;
  if (subject) return `subject:${subject.toLowerCase().trim()}`;
  return null;
};

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: jsonHeaders,
      body: JSON.stringify({ error: 'Method not allowed' })
    };
  }

  try {
    const expectedToken = process.env.RESEND_WEBHOOK_TOKEN;
    const providedToken = event.headers?.['x-webhook-token'] || event.queryStringParameters?.token;

    if (expectedToken && providedToken !== expectedToken) {
      return {
        statusCode: 401,
        headers: jsonHeaders,
        body: JSON.stringify({ error: 'Unauthorized webhook request' })
      };
    }

    const appSlug = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
    const supabaseUrl = process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return {
        statusCode: 500,
        headers: jsonHeaders,
        body: JSON.stringify({ error: 'Missing Supabase environment variables' })
      };
    }

    const payload = parsePayload(event);
    const data = payload?.data || payload || {};

    const fromRaw = getFirst(data.from) || data.from;
    const fromEmail = toEmailString(fromRaw);
    const fromName = toNameString(fromRaw);

    const toEmails = toEmailArray(data.to);
    const ccEmails = toEmailArray(data.cc);
    const bccEmails = toEmailArray(data.bcc);

    const messageId = data.message_id || data.id || payload.message_id || null;
    const inReplyTo = data.in_reply_to || data.reply_to || null;
    const subject = data.subject || '(No subject)';
    const textBody = data.text || data.text_body || data.plain || null;
    const htmlBody = data.html || data.html_body || null;
    const eventType = payload.type || payload.event || 'email.received';
    const receivedAt = data.received_at || payload.created_at || new Date().toISOString();

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const commSlug = `comm-${String(messageId || Date.now()).replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 100)}`;
    const commPayload = {
      kind: 'communication',
      provider: 'resend',
      direction: 'inbound',
      event_type: eventType,
      message_id: messageId,
      thread_key: deriveThreadKey({ messageId, inReplyTo, subject }),
      from_email: fromEmail,
      from_name: fromName,
      to_emails: toEmails,
      cc_emails: ccEmails,
      bcc_emails: bccEmails,
      subject,
      text_body: textBody,
      html_body: htmlBody,
      raw_payload: payload,
      received_at: receivedAt
    };

    const { data: insertResult, error } = await supabase
      .schema('saas')
      .from('entities')
      .upsert(
        {
          app_slug: appSlug,
          entity_type: 'communication',
          slug: commSlug,
          name: subject,
          is_active: true,
          data: commPayload
        },
        { onConflict: 'app_slug,entity_type,slug' }
      )
      .select('id')
      .single();

    if (!error && insertResult?.id) {
      await supabase
        .schema('saas')
        .from('events')
        .insert({
          app_slug: appSlug,
          entity_id: insertResult.id,
          entity_type: 'communication',
          entity_slug: commSlug,
          event_type: eventType,
          actor: fromEmail || 'resend-webhook',
          payload: {
            kind: 'inbound_email',
            message_id: messageId,
            subject,
            received_at: receivedAt
          }
        });
    }

    if (error) {
      console.error('Failed to persist inbound email:', error);
      return {
        statusCode: 500,
        headers: jsonHeaders,
        body: JSON.stringify({ error: 'Failed to store inbound email' })
      };
    }

    // Best-effort auto-forward for virtual email_account entries with forward_to configured.
    const resendApiKey = String(process.env.RESEND_API_KEY || '').trim();
    if (resendApiKey && toEmails.length > 0) {
      try {
        const bareTo = new Set(
          toEmails
            .map((e) => (String(e || '').match(/<([^>]+)>/)?.[1] || String(e || '')).trim().toLowerCase())
            .filter(Boolean)
        );
        const { data: acctRows } = await supabase
          .schema('saas')
          .from('entities')
          .select('data, status, is_active')
          .eq('app_slug', appSlug)
          .eq('entity_type', 'email_account')
          .eq('is_active', true)
          .eq('status', 'ACTIVE')
          .limit(500);

        const forwardTargets = new Map();
        const bareSender = (String(fromEmail || '').match(/<([^>]+)>/)?.[1] || String(fromEmail || '')).trim().toLowerCase();
        for (const row of acctRows || []) {
          const d = row?.data || {};
          const acctAddr = String(d.address || '').trim().toLowerCase();
          const aliases = Array.isArray(d.aliases) ? d.aliases.map((a) => String(a || '').trim().toLowerCase()) : [];
          const forwardTo = String(d.forward_to || '').trim().toLowerCase();
          if (!forwardTo || !acctAddr) continue;
          if (forwardTo === bareSender || forwardTo === acctAddr || aliases.includes(forwardTo)) continue;
          if (bareTo.has(acctAddr) || aliases.some((al) => bareTo.has(al))) {
            if (!forwardTargets.has(forwardTo)) forwardTargets.set(forwardTo, acctAddr);
          }
        }

        for (const [forwardTo, sourceAddr] of forwardTargets.entries()) {
          const fwdSubject = String(subject || '').startsWith('[Fwd]') ? subject : `[Fwd] ${subject || '(No subject)'}`;
          await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendApiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: sourceAddr,
              to: [forwardTo],
              ...(fromEmail ? { reply_to: fromEmail } : {}),
              subject: fwdSubject.slice(0, 900),
              ...(textBody ? { text: textBody } : { text: '(See HTML body)' }),
              ...(htmlBody ? { html: htmlBody } : {}),
            }),
            signal: AbortSignal.timeout(8000),
          }).catch(() => {});
        }
      } catch {
        // Auto-forward is non-fatal so webhook persistence always succeeds.
      }
    }

    return {
      statusCode: 200,
      headers: jsonHeaders,
      body: JSON.stringify({ ok: true, id: insertResult.id })
    };
  } catch (error) {
    console.error('Inbound webhook handler error:', error);
    return {
      statusCode: 400,
      headers: jsonHeaders,
      body: JSON.stringify({ error: 'Invalid webhook payload' })
    };
  }
}
