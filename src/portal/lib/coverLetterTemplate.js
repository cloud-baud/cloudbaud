export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveAssetUrl(pathOrUrl, assetOrigin = '') {
  const raw = String(pathOrUrl || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('data:')) return raw;
  const origin = String(assetOrigin || '').trim().replace(/\/$/, '');
  if (!origin) return raw;
  return `${origin}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

export function formatCoverLetterDate(input) {
  if (input && String(input).trim()) {
    const raw = String(input).trim();
    const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) {
      const [, y, m, d] = isoMatch;
      const dt = new Date(Number(y), Number(m) - 1, Number(d));
      if (!Number.isNaN(dt.getTime())) {
        return dt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
      }
    }
    return raw;
  }
  return new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveCoverLetterParams({ role, searchParams, overrides = {} }) {
  const sp = searchParams || null;
  const qpRole = sp ? sp.get('role') : null;
  const qpRecruiter = sp ? sp.get('recruiter') || sp.get('to') : null;
  const qpCompany = sp ? sp.get('company') : null;
  const qpDate = sp ? sp.get('date') : null;

  const hasCompanyOverride = Object.prototype.hasOwnProperty.call(overrides, 'company');
  const hasCompanyParam = qpCompany !== null;

  const roleTitle = String(
    overrides.roleTitle ?? qpRole ?? role?.roleTitle ?? ''
  ).trim();

  const recruiterName = String(
    overrides.recruiterName ?? qpRecruiter ?? role?.recruiterName ?? ''
  ).trim();

  const company = String(
    hasCompanyOverride
      ? overrides.company
      : hasCompanyParam
        ? qpCompany
        : role?.company ?? ''
  ).trim();

  const rawDate = overrides.date ?? qpDate ?? role?.coverLetterDate ?? '';
  const dateLabel = formatCoverLetterDate(rawDate);

  return {
    roleTitle,
    recruiterName,
    salutationName: recruiterName || 'Hiring Manager',
    company,
    rawDate: String(rawDate || ''),
    dateLabel,
  };
}

export function buildCoverLetterParagraphs({ roleTitle, company, role, includeWorkspaceIntro = false }) {
  const cleanRole = String(roleTitle || role?.roleTitle || 'this role').trim();
  const cleanCompany = String(company || '').trim();
  const companyPhrase = cleanCompany ? ` at ${cleanCompany}` : '';
  const headline = String(role?.headline || '').trim();
  const highlights = Array.isArray(role?.highlights) ? role.highlights : [];

  const opening = includeWorkspaceIntro
    ? `I am writing to express my interest in the ${cleanRole} opportunity${companyPhrase}. I have put together a dedicated interactive candidate workspace for you with my tailored 2-page ATS resume, role alignment notes, GitHub/LinkedIn profiles, and direct interview scheduling.`
    : `I am applying for the ${cleanRole} position${companyPhrase}.${headline ? ` ${headline}` : ''}`;

  const alignment =
    highlights.length > 0
      ? `My background aligns directly with your core priorities: ${highlights
          .slice(0, 2)
          .map((h) => `${h.area} (${h.detail})`)
          .join('; ')}.`
      : headline && includeWorkspaceIntro
        ? headline
        : '';

  const closing =
    'I enjoy partnering with platform, security, and application teams to translate complex requirements into practical, well-governed cloud and AI solutions, and I am confident I can contribute immediately.';

  return [opening, alignment, closing].filter(Boolean);
}

export function buildPersonalizedWorkspaceUrl({
  origin,
  roleSlug,
  role,
  profile,
  recruiterName = '',
  roleTitle = '',
  company = '',
  date = '',
  tab = 'cover-letter',
}) {
  const baseOrigin = String(
    origin ||
      profile?.canonical_origin ||
      (typeof window !== 'undefined' ? window.location?.origin : '') ||
      ''
  ).replace(/\/$/, '');
  const base = `${baseOrigin}/apply/${encodeURIComponent(roleSlug || role?.slug || '')}`;
  const params = new URLSearchParams();
  if (tab) params.set('tab', tab);
  if (recruiterName && recruiterName.trim()) {
    params.set('recruiter', recruiterName.trim());
  }
  const trimmedRole = String(roleTitle || '').trim();
  if (trimmedRole && trimmedRole !== String(role?.roleTitle || '').trim()) {
    params.set('role', trimmedRole);
  }
  const trimmedCompany = String(company ?? '').trim();
  const defaultCompany = String(role?.company || '').trim();
  if (trimmedCompany !== defaultCompany) {
    params.set('company', trimmedCompany);
  }
  const trimmedDate = String(date || '').trim();
  if (trimmedDate) {
    params.set('date', trimmedDate);
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export function buildCoverLetterSubject({ profile, roleTitle, company }) {
  const name = String(profile?.full_name || profile?.name || '').trim();
  const cleanRole = String(roleTitle || '').trim();
  const cleanCompany = String(company || '').trim();
  const rolePart = cleanCompany ? `${cleanRole} (${cleanCompany})` : cleanRole;
  return [name, rolePart].filter(Boolean).join(' — ');
}

export function buildCoverLetterEmailHtml({
  role,
  profile,
  roleTitle,
  company,
  recruiterName,
  bodyText,
  workspaceUrl,
  assetOrigin,
  dateLabel = formatCoverLetterDate(),
}) {
  const p = profile || {};
  const resolvedOrigin = String(assetOrigin || p.canonical_origin || '').replace(/\/$/, '');
  const sidebarColor = p.sidebar_color || '#381850';
  const sidebarAccent = p.sidebar_accent_color || '#6b2d8b';
  const fullName = String(p.full_name || p.name || '').trim();
  const headlineTitle = String(p.headline_title || '').trim();
  const safeName = escapeHtml(recruiterName?.trim() || 'Hiring Manager');
  const safeDate = escapeHtml(dateLabel);
  const safeWorkspaceUrl = escapeHtml(workspaceUrl);
  const safeRoleLine = escapeHtml(
    company ? `${roleTitle || role?.roleTitle || ''} · ${company}` : roleTitle || role?.roleTitle || ''
  );

  const headshotUrl = resolveAssetUrl(p.avatar_url, resolvedOrigin);
  const qrUrl = resolveAssetUrl(p.qr_code_url, resolvedOrigin);
  const resumeUrl = resolveAssetUrl(role?.resumeUrl, resolvedOrigin);

  const paragraphsHtml = String(bodyText || '')
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map(
      (para) =>
        `<p style="margin:0 0 16px 0;color:#4b5563;font-size:14px;line-height:1.65;">${escapeHtml(para).replace(/\n/g, '<br/>')}</p>`
    )
    .join('\n');

  const contactRows = [
    p.address_line1 || p.address_line2
      ? `<tr><td style="padding-bottom:10px;"><div style="font-weight:700;color:#ffffff;font-size:10px;letter-spacing:0.5px;">ADDRESS:</div><div>${escapeHtml(p.address_line1 || '')}${p.address_line2 ? `<br/>${escapeHtml(p.address_line2)}` : ''}</div></td></tr>`
      : '',
    p.phone_display
      ? `<tr><td style="padding-bottom:10px;"><div style="font-weight:700;color:#ffffff;font-size:10px;letter-spacing:0.5px;">${escapeHtml(p.phone_label || 'PHONE')}:</div><div><a href="${escapeHtml(p.phone_href || `tel:${p.phone_display}`)}" style="color:#e9dff2;text-decoration:none;">${escapeHtml(p.phone_display)}</a></div></td></tr>`
      : '',
    p.email
      ? `<tr><td style="padding-bottom:8px;"><span style="font-weight:700;color:#ffffff;font-size:10px;">EMAIL: </span><a href="mailto:${escapeHtml(p.email)}" style="color:#e9dff2;text-decoration:underline;">${escapeHtml(p.email)}</a></td></tr>`
      : '',
    p.linkedin_handle || p.linkedin_url
      ? `<tr><td style="padding-bottom:8px;"><span style="font-weight:700;color:#ffffff;font-size:10px;">LINKEDIN: </span><a href="${escapeHtml(p.linkedin_url || '#')}" style="color:#e9dff2;text-decoration:underline;">${escapeHtml(p.linkedin_handle || p.linkedin_url)}</a></td></tr>`
      : '',
    p.website_label || p.website_url
      ? `<tr><td style="padding-bottom:8px;"><span style="font-weight:700;color:#ffffff;font-size:10px;">WEBSITE: </span><a href="${escapeHtml(p.website_url || '#')}" style="color:#e9dff2;text-decoration:underline;">${escapeHtml(p.website_label || p.website_url)}</a></td></tr>`
      : '',
    p.github_handle || p.github_url
      ? `<tr><td style="padding-bottom:8px;"><span style="font-weight:700;color:#ffffff;font-size:10px;">GITHUB: </span><a href="${escapeHtml(p.github_url || '#')}" style="color:#e9dff2;text-decoration:underline;">${escapeHtml(p.github_handle || p.github_url)}</a></td></tr>`
      : '',
    p.citizenship
      ? `<tr><td><span style="font-weight:700;color:#ffffff;font-size:10px;">CITIZENSHIP: </span><span>${escapeHtml(p.citizenship)}</span></td></tr>`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(fullName || 'Candidate')} — Cover Letter</title>
</head>
<body style="margin:0;padding:16px;background-color:#f3f4f6;font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:740px;margin:0 auto;background-color:${escapeHtml(sidebarColor)};border-radius:14px;overflow:hidden;box-shadow:0 10px 30px rgba(15,23,42,0.16);">
    <tr>
      <td valign="top" width="245" style="width:245px;background-color:${escapeHtml(sidebarColor)};color:#ffffff;padding:34px 22px 30px 24px;">
        ${
          headshotUrl
            ? `<div style="text-align:center;margin-bottom:18px;">
          <img
            src="${escapeHtml(headshotUrl)}"
            alt="${escapeHtml(fullName)}"
            width="136"
            height="136"
            style="width:136px;height:136px;border-radius:50%;object-fit:cover;object-position:center 18%;border:4px solid ${escapeHtml(sidebarAccent)};display:block;margin:0 auto;"
          />
        </div>`
            : ''
        }
        <div style="text-align:center;margin-bottom:24px;">
          ${fullName ? `<div style="font-size:19px;font-weight:800;letter-spacing:1.4px;color:#ffffff;line-height:1.2;text-transform:uppercase;">${escapeHtml(fullName)}</div>` : ''}
          ${headlineTitle ? `<div style="font-size:10px;font-weight:600;letter-spacing:1.8px;color:#d8c4e8;margin-top:4px;text-transform:uppercase;">${escapeHtml(headlineTitle)}</div>` : ''}
        </div>

        ${
          contactRows
            ? `<div style="font-size:10px;font-weight:800;letter-spacing:1.2px;color:#ffffff;text-transform:uppercase;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,0.2);margin-bottom:14px;">
          CONTACT DETAILS
        </div>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size:11.5px;line-height:1.45;color:#e9dff2;">
          ${contactRows}
        </table>`
            : ''
        }
      </td>

      <td valign="top" style="background-color:${escapeHtml(sidebarColor)};padding-top:18px;">
        <div style="background-color:#ffffff;border-top-left-radius:36px;padding:36px 34px 34px 36px;min-height:540px;">
          <div style="color:#6b7280;font-size:13px;margin-bottom:6px;">${safeDate}</div>
          ${
            safeRoleLine
              ? `<div style="color:${escapeHtml(sidebarColor)};font-size:11.5px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;margin-bottom:18px;">Re: ${safeRoleLine}</div>`
              : '<div style="margin-bottom:18px;"></div>'
          }
          <div style="color:#374151;font-size:14.5px;font-weight:500;margin-bottom:18px;">Dear ${safeName},</div>

          ${paragraphsHtml}

          ${
            safeWorkspaceUrl
              ? `<div style="margin:24px 0 26px 0;padding:16px 18px;background-color:#f8f5fc;border:1px solid #e5d8f3;border-radius:10px;">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:${escapeHtml(sidebarColor)};margin-bottom:6px;">
              Interactive Candidate Workspace
            </div>
            <div style="font-size:12.5px;color:#4b5563;line-height:1.5;margin-bottom:12px;">
              View my tailored 2-page ATS resume, role alignment snapshot, live GitHub &amp; LinkedIn profiles, and book an interview slot directly:
            </div>
            <div>
              <a
                href="${safeWorkspaceUrl}"
                style="display:inline-block;background-color:${escapeHtml(sidebarColor)};color:#ffffff;font-weight:700;font-size:13px;text-decoration:none;padding:10px 18px;border-radius:8px;"
              >
                Open Candidate Workspace &rarr;
              </a>
              ${
                resumeUrl
                  ? `<a href="${escapeHtml(resumeUrl)}" style="display:inline-block;margin-left:10px;color:${escapeHtml(sidebarColor)};font-weight:600;font-size:12.5px;text-decoration:underline;">Download 2-Page Resume PDF</a>`
                  : ''
              }
            </div>
          </div>`
              : ''
          }

          <div style="color:#4b5563;font-size:14px;margin-bottom:14px;">Warm regards,</div>
          ${fullName ? `<div style="color:#111827;font-size:15px;font-weight:700;margin-bottom:18px;">${escapeHtml(fullName)}</div>` : ''}

          ${
            qrUrl || safeWorkspaceUrl
              ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr>
              ${
                qrUrl
                  ? `<td valign="middle" style="padding-right:12px;">
                <img src="${escapeHtml(qrUrl)}" alt="${escapeHtml(fullName)} QR Code" width="64" height="64" style="width:64px;height:64px;display:block;" />
              </td>`
                  : ''
              }
              ${
                safeWorkspaceUrl
                  ? `<td valign="middle" style="font-size:11px;color:#6b7280;line-height:1.45;">
                <strong style="color:${escapeHtml(sidebarColor)};">Direct Workspace Link</strong><br/>
                <a href="${safeWorkspaceUrl}" style="color:#4b5563;text-decoration:underline;word-break:break-all;">${safeWorkspaceUrl}</a>
              </td>`
                  : ''
              }
            </tr>
          </table>`
              : ''
          }
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildCoverLetterPlainText({
  profile,
  roleTitle,
  company,
  recruiterName,
  bodyText,
  workspaceUrl,
  dateLabel = formatCoverLetterDate(),
}) {
  const p = profile || {};
  const name = recruiterName?.trim() || 'Hiring Manager';
  const roleHeader = company ? `${company} — ${roleTitle}` : roleTitle;
  const fullName = String(p.full_name || p.name || '').trim();
  const contactLine = [p.headline_title, p.phone_display, p.email].filter(Boolean).join(' | ');
  const socialLine = [
    p.linkedin_url ? `LinkedIn: ${p.linkedin_url}` : '',
    p.github_url ? `GitHub: ${p.github_url}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  return [
    dateLabel,
    roleHeader ? `Re: ${roleHeader}` : '',
    '',
    `Dear ${name},`,
    '',
    String(bodyText || '').trim(),
    '',
    workspaceUrl ? `Interactive Candidate Workspace${roleHeader ? ` (${roleHeader})` : ''}:` : '',
    workspaceUrl || '',
    '',
    'Warm regards,',
    fullName,
    contactLine,
    socialLine,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}
