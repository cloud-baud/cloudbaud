// Shared email theme resolver, Auth template renderer, and Supabase Hub sync helper.
// Connects all CloudBaud transactional and Supabase Auth emails to Spoke saas.entities theme_config.

import { sanitizeThemeConfig } from '../../src/shared/lib/sanitizeMenuTypography.js';

export const DEFAULT_EMAIL_THEME_CONFIG = {
  brand: {
    name: 'CloudBaud',
    shortCode: 'CBDC',
    tagline: 'Enterprise Architecture & Collaboration Studio',
    footerBrand: '© 2026 CloudBaud.com',
    logoColorMode: 'accent-tint',
  },
  mode: 'dark',
  preset: 'monochrome-ink',
  accent: '#6d28d9',
};

export const PRESET_DARK_HEADERS = {
  'monochrome-ink': '#09090b',
  'obsidian-cyan': '#090b0f',
  'graphite-amber': '#0b0c0e',
  'carbon-emerald': '#080c0a',
  'midnight-cobalt': '#070a14',
  'studio-crimson': '#0d090b',
};

const THEME_CACHE_TTL_MS = 30_000;
const themeConfigCache = new Map();

function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function normalizeHex(raw, fallback = '#6d28d9') {
  const s = String(raw || '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  return fallback;
}

function hexToRgb(hex) {
  const norm = normalizeHex(hex);
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
}

function rgbToHex({ r, g, b }) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(hexA, hexB, weightB) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex({
    r: a.r + (b.r - a.r) * w,
    g: a.g + (b.g - a.g) * w,
    b: a.b + (b.b - a.b) * w,
  });
}

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (v) => {
    const srgb = v / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function deriveEmailPalette(accentRaw, presetRaw) {
  const accentHex = normalizeHex(accentRaw, DEFAULT_EMAIL_THEME_CONFIG.accent);
  const preset = String(presetRaw || DEFAULT_EMAIL_THEME_CONFIG.preset).trim().toLowerCase();
  const headerBgHex = PRESET_DARK_HEADERS[preset] || '#09090b';

  let ctaBgHex = accentHex;
  if (contrastRatio(ctaBgHex, '#ffffff') < 4.5) {
    for (let step = 5; step <= 85; step += 5) {
      const candidate = mixHex(accentHex, '#000000', step / 100);
      if (contrastRatio(candidate, '#ffffff') >= 4.5) {
        ctaBgHex = candidate;
        break;
      }
    }
  }
  const ctaFgHex = contrastRatio(ctaBgHex, '#ffffff') >= 4.5 ? '#ffffff' : '#0f172a';
  const linkHex = ctaBgHex;

  let darkAccentHex = accentHex;
  if (contrastRatio(darkAccentHex, '#111827') < 4.5) {
    for (let step = 5; step <= 90; step += 5) {
      const candidate = mixHex(accentHex, '#ffffff', step / 100);
      if (contrastRatio(candidate, '#111827') >= 4.5) {
        darkAccentHex = candidate;
        break;
      }
    }
  }

  const headingAccentHex = mixHex(accentHex, '#000000', 0.25);

  return {
    preset,
    headerBgHex,
    accentHex,
    ctaBgHex,
    ctaFgHex,
    linkHex,
    darkAccentHex,
    headingAccentHex,
  };
}

function normalizeDomain(raw) {
  return (
    String(raw || 'cloudbaud.com')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .toLowerCase() || 'cloudbaud.com'
  );
}

function resolveHttpsLogo(candidateUrl, fallbackUrl) {
  const s = String(candidateUrl || '').trim();
  if (/^https:\/\//i.test(s)) return s;
  return fallbackUrl;
}

export function resolveEmailTheme(themeConfig, { appDomain = 'cloudbaud.com', appSlug = 'cloudbaud' } = {}) {
  const sanitized = sanitizeThemeConfig(
    themeConfig && typeof themeConfig === 'object' ? themeConfig : DEFAULT_EMAIL_THEME_CONFIG
  );
  const brand = sanitized?.brand && typeof sanitized.brand === 'object' ? sanitized.brand : {};
  const domain = normalizeDomain(appDomain);
  const defaultEmailLogoUrl = `https://${domain}/cloudbaud-email-logo.png`;

  const palette = deriveEmailPalette(
    sanitized?.accent || DEFAULT_EMAIL_THEME_CONFIG.accent,
    sanitized?.preset || DEFAULT_EMAIL_THEME_CONFIG.preset
  );

  return {
    appSlug: String(appSlug || 'cloudbaud').trim().toLowerCase(),
    appName: String(brand.name || DEFAULT_EMAIL_THEME_CONFIG.brand.name).trim() || 'CloudBaud',
    tagline: String(brand.tagline || DEFAULT_EMAIL_THEME_CONFIG.brand.tagline).trim(),
    domain,
    supportEmail: `support@${domain}`,
    mode: sanitized?.mode === 'light' ? 'light' : 'dark',
    darkHeaderLogoUrl: resolveHttpsLogo(brand.logoDarkUrl, defaultEmailLogoUrl),
    cardLogoUrl: resolveHttpsLogo(brand.logoLightUrl || brand.logoDarkUrl, defaultEmailLogoUrl),
    ...palette,
  };
}

export function invalidateEmailThemeCache(appSlug = 'cloudbaud') {
  const slugLower = String(appSlug || 'cloudbaud').trim().toLowerCase();
  for (const key of themeConfigCache.keys()) {
    if (key.endsWith(`|${slugLower}`)) {
      themeConfigCache.delete(key);
    }
  }
}

export async function loadActiveThemeConfig(cfg, appSlug = 'cloudbaud') {
  const slugLower = String(appSlug || 'cloudbaud').trim().toLowerCase();
  const spokeUrl = String(cfg?.spokeUrl || '').trim().replace(/\/$/, '');
  const spokeKey = String(cfg?.spokeKey || '').trim();
  if (!spokeUrl || !spokeKey) {
    return DEFAULT_EMAIL_THEME_CONFIG;
  }

  const cacheKey = `${spokeUrl}|${slugLower}`;
  const now = Date.now();
  const cached = themeConfigCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  try {
    const qs = `select=data&app_slug=eq.${encodeURIComponent(slugLower)}&entity_type=eq.theme_config&slug=eq.brand-theme-default&is_active=eq.true&limit=1`;
    const res = await fetch(`${spokeUrl}/rest/v1/entities?${qs}`, {
      headers: {
        apikey: spokeKey,
        Authorization: `Bearer ${spokeKey}`,
        'Accept-Profile': 'saas',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return DEFAULT_EMAIL_THEME_CONFIG;
    }
    const rows = await res.json().catch(() => []);
    const raw = Array.isArray(rows) ? rows[0]?.data : null;
    const config = raw && typeof raw === 'object' ? sanitizeThemeConfig(raw) : DEFAULT_EMAIL_THEME_CONFIG;
    themeConfigCache.set(cacheKey, { value: config, expiresAt: now + THEME_CACHE_TTL_MS });
    return config;
  } catch {
    return DEFAULT_EMAIL_THEME_CONFIG;
  }
}

const AUTH_TEMPLATE_COPY = {
  magic_link: {
    badge: 'Secure sign-in',
    subject: (appName) => `Your sign-in link for ${appName}`,
    heading: (appName) => `Sign in to ${appName}`,
    intro: (appName) =>
      `Use the instant sign-in button below or enter the 6-digit one-time verification code to access your ${appName} workspace.`,
    ctaLabel: (appName) => `Sign in to ${appName}`,
    includeOtp: true,
    otpLabel: 'Or enter this 6-digit one-time code on the sign-in page',
    securityNote: 'This sign-in link and code expire shortly and can only be used once.',
    tokenType: 'magiclink',
  },
  invite: {
    badge: 'Workspace invitation',
    subject: (appName) => `You're invited to ${appName}`,
    heading: (appName) => `Join ${appName}`,
    intro: (appName) =>
      `You have been invited to collaborate in ${appName}. Accept your invitation below to activate your account and enter the workspace.`,
    ctaLabel: () => 'Accept invitation',
    includeOtp: false,
    otpLabel: '',
    securityNote: 'If you were not expecting this invitation, you can safely ignore this email.',
    tokenType: 'invite',
  },
  confirmation: {
    badge: 'Email verification',
    subject: (appName) => `Confirm your email for ${appName}`,
    heading: (appName) => `Verify your ${appName} account`,
    intro: (appName) =>
      `Welcome to ${appName}. Confirm your email address below or enter the 6-digit verification code to complete setup.`,
    ctaLabel: () => 'Verify email address',
    includeOtp: true,
    otpLabel: 'Or enter this 6-digit verification code',
    securityNote: 'If you did not create an account, you can safely ignore this message.',
    tokenType: 'signup',
  },
  recovery: {
    badge: 'Password reset',
    subject: (appName) => `Reset your ${appName} password`,
    heading: () => 'Reset your password',
    intro: (appName) =>
      `We received a request to reset the password for your ${appName} account. Use the button or verification code below to set a new password.`,
    ctaLabel: () => 'Reset password',
    includeOtp: true,
    otpLabel: 'Or enter this 6-digit recovery code',
    securityNote: 'If you did not request a password reset, no changes have been made to your account.',
    tokenType: 'recovery',
  },
  email_change: {
    badge: 'Confirm email update',
    subject: (appName) => `Confirm your new ${appName} email`,
    heading: () => 'Confirm your new email address',
    intro: (appName) =>
      `Approve the email address change for your ${appName} account using the button or 6-digit verification code below.`,
    ctaLabel: () => 'Confirm new email',
    includeOtp: true,
    otpLabel: 'Or enter this 6-digit confirmation code',
    securityNote: 'If you did not initiate this change, secure your account immediately.',
    tokenType: 'email_change',
  },
};

function buildAuthTemplateHtml(kind, emailTheme) {
  const copy = AUTH_TEMPLATE_COPY[kind];
  const appName = escapeHtml(emailTheme.appName);
  const domain = escapeHtml(emailTheme.domain);
  const tagline = escapeHtml(emailTheme.tagline || '');
  const logoUrl = escapeHtml(emailTheme.darkHeaderLogoUrl);
  const headerBg = escapeHtml(emailTheme.headerBgHex);
  const accentHex = escapeHtml(emailTheme.accentHex);
  const ctaBg = escapeHtml(emailTheme.ctaBgHex);
  const ctaFg = escapeHtml(emailTheme.ctaFgHex || '#ffffff');
  const linkHex = escapeHtml(emailTheme.linkHex || emailTheme.ctaBgHex);
  const actionUrl = `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=${copy.tokenType}`;
  const ctaText = escapeHtml(copy.ctaLabel(emailTheme.appName));
  const headingText = escapeHtml(copy.heading(emailTheme.appName));
  const introText = escapeHtml(copy.intro(emailTheme.appName));
  const badgeText = escapeHtml(copy.badge);
  const supportEmail = emailTheme.supportEmail ? escapeHtml(emailTheme.supportEmail) : '';

  const otpBlock = copy.includeOtp
    ? `
                  <!-- Recessed OTP Card -->
                  <tr>
                    <td align="left">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td align="left" bgcolor="#f8fafc" style="background-color:#f8fafc; border:1px solid #dbe3ee; border-radius:8px; padding:18px 20px;">
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                              <tr>
                                <td align="left" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:12px; font-weight:500; line-height:16px; color:#475569;">
                                  ${escapeHtml(copy.otpLabel)}
                                </td>
                              </tr>
                              <tr>
                                <td height="8" style="height:8px; line-height:8px; font-size:1px; mso-line-height-rule:exactly;">&nbsp;</td>
                              </tr>
                              <tr>
                                <td align="left" style="font-family:'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace; font-size:28px; font-weight:700; letter-spacing:6px; line-height:34px; color:#0f172a;">
                                  {{ .Token }}
                                </td>
                              </tr>
                            </table>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td height="22" style="height:22px; line-height:22px; font-size:1px; mso-line-height-rule:exactly;">&nbsp;</td>
                  </tr>`
    : '';

  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="X-UA-Compatible" content="IE=edge" />
    <title>${escapeHtml(copy.subject(emailTheme.appName))}</title>
    <!--[if mso]>
    <noscript>
      <xml>
        <o:OfficeDocumentSettings>
          <o:AllowPNG/>
          <o:PixelsPerInch>96</o:PixelsPerInch>
        </o:OfficeDocumentSettings>
      </xml>
    </noscript>
    <![endif]-->
    <style type="text/css">
      body, table, td, p, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
      table, td { border-collapse: collapse !important; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
      img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
      .em-btn-a, .em-btn-a:link, .em-btn-a:visited, .em-btn-a span { color: ${ctaFg} !important; text-decoration: none !important; }
    </style>
  </head>
  <body style="margin:0; padding:0; background-color:#f1f5f9; font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color:#0f172a; -webkit-font-smoothing:antialiased;">
    <!-- synolic-auth-template:v2:${kind} -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f5f9" style="background-color:#f1f5f9;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <!--[if mso]>
          <table role="presentation" align="center" border="0" cellspacing="0" cellpadding="0" width="560">
            <tr>
              <td align="center" valign="top" width="560">
          <![endif]-->
          <table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:560px; width:100%; background-color:#ffffff; border:1px solid #dbe3ee; border-radius:12px;">
            <!-- Signature Accent Top Bar -->
            <tr>
              <td bgcolor="${accentHex}" height="4" style="height:4px; line-height:4px; font-size:1px; mso-line-height-rule:exactly; background-color:${accentHex};">&nbsp;</td>
            </tr>
            <!-- Brand Header -->
            <tr>
              <td align="left" bgcolor="${headerBg}" style="background-color:${headerBg}; padding:24px 32px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td valign="middle" width="68" style="width:68px; padding-right:14px;">
                      <img src="${logoUrl}" alt="${appName}" width="54" height="34" style="display:block; width:54px; height:34px; border:0; outline:none; border-radius:8px; color:#ffffff; font-family:'Inter', Arial, sans-serif; font-size:12px; font-weight:700;" />
                    </td>
                    <td valign="middle">
                      <div style="font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:20px; font-weight:700; letter-spacing:-0.01em; line-height:24px; color:#ffffff;">
                        ${appName}
                      </div>${
                        tagline
                          ? `
                      <div style="margin-top:2px; font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:12px; line-height:16px; color:#cbd5e1;">
                        ${tagline}
                      </div>`
                          : ''
                      }
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <!-- Main Card Body -->
            <tr>
              <td align="left" bgcolor="#ffffff" style="background-color:#ffffff; padding:32px 32px 28px 32px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td align="left">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td align="center" bgcolor="#f1f5f9" style="background-color:#f1f5f9; border:1px solid #dbe3ee; border-radius:999px; padding:4px 12px; font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:12px; font-weight:600; line-height:16px; mso-line-height-rule:exactly; color:#0f172a;">
                            ${badgeText}
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td height="16" style="height:16px; line-height:16px; font-size:1px; mso-line-height-rule:exactly;">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:22px; font-weight:700; letter-spacing:-0.015em; line-height:28px; color:#0f172a;">
                      ${headingText}
                    </td>
                  </tr>
                  <tr>
                    <td height="10" style="height:10px; line-height:10px; font-size:1px; mso-line-height-rule:exactly;">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:14px; line-height:22px; color:#475569;">
                      ${introText}
                    </td>
                  </tr>
                  <tr>
                    <td height="22" style="height:22px; line-height:22px; font-size:1px; mso-line-height-rule:exactly;">&nbsp;</td>
                  </tr>
                  <!-- Bulletproof Outlook + Modern CTA Button -->
                  <tr>
                    <td align="left">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td align="center" valign="middle" bgcolor="${ctaBg}" style="background-color:${ctaBg}; border-radius:8px; padding:13px 26px;">
                            <a href="${actionUrl}" target="_blank" class="em-btn-a" style="display:inline-block; font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:14px; font-weight:600; line-height:18px; color:${ctaFg}; text-decoration:none;">
                              <span style="color:${ctaFg}; text-decoration:none;">${ctaText}</span>
                            </a>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td height="22" style="height:22px; line-height:22px; font-size:1px; mso-line-height-rule:exactly;">&nbsp;</td>
                  </tr>
${otpBlock}
                  <!-- Fallback Copy Link -->
                  <tr>
                    <td align="left" style="border-top:1px solid #e2e8f0; padding-top:18px; font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:12px; line-height:18px; color:#64748b;">
                      If the button does not work, copy and paste this URL into your browser:
                    </td>
                  </tr>
                  <tr>
                    <td height="6" style="height:6px; line-height:6px; font-size:1px; mso-line-height-rule:exactly;">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:12px; line-height:18px; word-break:break-all;">
                      <a href="${actionUrl}" target="_blank" style="color:${linkHex}; text-decoration:underline;">${actionUrl}</a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <!-- Footer -->
            <tr>
              <td align="left" bgcolor="#f8fafc" style="background-color:#f8fafc; border-top:1px solid #e2e8f0; padding:18px 32px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td align="left" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:12px; line-height:18px; color:#64748b;">
                      ${escapeHtml(copy.securityNote)}
                    </td>
                  </tr>
                  <tr>
                    <td height="4" style="height:4px; line-height:4px; font-size:1px; mso-line-height-rule:exactly;">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" style="font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size:12px; line-height:18px; color:#94a3b8;">
                      &copy; 2026 ${appName} &middot; ${domain}${supportEmail ? ` &middot; ${supportEmail}` : ''} &middot; Secured by Synolic
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
          <!--[if mso]>
              </td>
            </tr>
          </table>
          <![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderAuthEmailTemplates(emailTheme) {
  const kinds = Object.keys(AUTH_TEMPLATE_COPY);
  const subjects = {};
  const templates = {};

  for (const kind of kinds) {
    subjects[kind] = AUTH_TEMPLATE_COPY[kind].subject(emailTheme.appName);
    templates[kind] = buildAuthTemplateHtml(kind, emailTheme);
  }

  return {
    version: 'v2',
    subjects,
    templates,
    supabasePatchPayload: {
      mailer_subjects_magic_link: subjects.magic_link,
      mailer_templates_magic_link_content: templates.magic_link,
      mailer_subjects_invite: subjects.invite,
      mailer_templates_invite_content: templates.invite,
      mailer_subjects_confirmation: subjects.confirmation,
      mailer_templates_confirmation_content: templates.confirmation,
      mailer_subjects_recovery: subjects.recovery,
      mailer_templates_recovery_content: templates.recovery,
      mailer_subjects_email_change: subjects.email_change,
      mailer_templates_email_change_content: templates.email_change,
    },
  };
}

export function extractSupabaseRef(url) {
  const m = String(url || '').trim().match(/^https?:\/\/([a-z0-9]{10,})\.supabase\.co/i);
  return m ? m[1] : null;
}

export async function syncSupabaseAuthEmailTemplates({ hubUrl, pat, emailTheme }) {
  const hubRef = extractSupabaseRef(hubUrl);
  const cleanPat = String(pat || '').trim();
  if (!hubRef || !cleanPat) {
    return {
      synced: false,
      skipped: true,
      hubRef: hubRef || null,
      reason: !hubRef ? 'missing_hub_ref' : 'missing_hub_pat',
    };
  }

  const rendered = renderAuthEmailTemplates(emailTheme);
  const patchBody = {
    ...rendered.supabasePatchPayload,
    mailer_otp_length: 6,
  };

  try {
    const res = await fetch(`https://api.supabase.com/v1/projects/${hubRef}/config/auth`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${cleanPat}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(patchBody),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        synced: false,
        hubRef,
        httpStatus: res.status,
        error: `Supabase PATCH /config/auth returned HTTP ${res.status}: ${errText.slice(0, 200)}`,
      };
    }

    return {
      synced: true,
      hubRef,
      accentHex: emailTheme.accentHex,
      ctaBgHex: emailTheme.ctaBgHex,
      linkHex: emailTheme.linkHex,
      headerBgHex: emailTheme.headerBgHex,
      templates: Object.keys(rendered.templates),
    };
  } catch (err) {
    return {
      synced: false,
      hubRef,
      error: err?.message || 'Failed to sync Supabase Auth email templates.',
    };
  }
}
