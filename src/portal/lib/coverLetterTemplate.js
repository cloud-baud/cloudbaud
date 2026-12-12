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

export function formatCoverLetterSalutation(rawName = '') {
  const cleaned = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Hiring Manager';
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length <= 1) return parts[0];
  const honorifics = new Set(['dr', 'mr', 'ms', 'mrs', 'mx', 'prof']);
  const firstNormalized = parts[0].replace(/\./g, '').toLowerCase();
  if (honorifics.has(firstNormalized) && parts.length > 1) {
    const rest = parts.slice(1);
    return rest[0];
  }
  return parts[0];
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
  );

  const recruiterName = String(
    overrides.recruiterName ?? qpRecruiter ?? role?.recruiterName ?? ''
  );

  const company = String(
    hasCompanyOverride
      ? overrides.company
      : hasCompanyParam
        ? qpCompany
        : role?.company ?? ''
  );

  const rawDate = overrides.date ?? qpDate ?? role?.coverLetterDate ?? '';
  const dateLabel = formatCoverLetterDate(rawDate);

  return {
    roleTitle,
    recruiterName,
    salutationName: formatCoverLetterSalutation(recruiterName),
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
    ? `I am writing to express my interest in the ${cleanRole} opportunity${companyPhrase}. I have put together a dedicated interactive candidate workspace for you with my 2-page resume, role alignment notes, GitHub/LinkedIn profiles, and direct interview scheduling.`
    : `I am applying for the ${cleanRole} position${companyPhrase}.${headline ? ` ${headline}` : ''}`;

  const alignment =
    highlights.length > 0
      ? `My background aligns directly with your core priorities: ${highlights
          .slice(0, 2)
          .map((h) => `${h.area} (${String(h.detail || '').trim().replace(/\.+$/, '')})`)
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
  recruiterEmail = '',
  roleTitle = '',
  company = '',
  date = '',
  tab = 'alignment',
  section = 'cover-letter',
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
  if (section) params.set('section', section);
  if (recruiterName && recruiterName.trim()) {
    params.set('recruiter', recruiterName.trim());
  }
  if (recruiterEmail && recruiterEmail.trim()) {
    params.set('email', recruiterEmail.trim());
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
  headshotSrcOverride = '',
  qrSrcOverride = '',
  curveSrcOverride = '',
  dateLabel = formatCoverLetterDate(),
}) {
  const p = profile || {};
  const resolvedOrigin = String(assetOrigin || p.canonical_origin || '').replace(/\/$/, '');
  const sidebarColor = p.sidebar_color || '#381850';
  const sidebarAccent = p.sidebar_accent_color || '#6b2d8b';
  const fullName = String(p.full_name || p.name || '').trim();
  const headlineTitle = String(p.headline_title || '').trim();
  const safeName = escapeHtml(formatCoverLetterSalutation(recruiterName));
  const safeDate = escapeHtml(dateLabel);
  const safeWorkspaceUrl = escapeHtml(workspaceUrl);
  const safeRoleLine = escapeHtml(
    company ? `${roleTitle || role?.roleTitle || ''} · ${company}` : roleTitle || role?.roleTitle || ''
  );

  const headshotUrl = headshotSrcOverride || resolveAssetUrl(p.avatar_url, resolvedOrigin);
  const qrUrl = qrSrcOverride || resolveAssetUrl(p.qr_code_url, resolvedOrigin);
  const resumeUrl = resolveAssetUrl(role?.resumeUrl, resolvedOrigin);

  const safeJdFont = String(role?.jobDescriptionFontFamily || '').replace(/[^a-zA-Z0-9 -]/g, '').trim();
  const emailBodyFont = safeJdFont ? `'${escapeHtml(safeJdFont)}',Arial,sans-serif` : "'Segoe UI',Arial,sans-serif";

  const paragraphsHtml = String(bodyText || '')
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map(
      (para) =>
        `<p style="margin:0 0 14px 0;padding:0;color:#4b5563;font-family:${emailBodyFont};font-size:14px;line-height:23px;background-color:#ffffff;">${escapeHtml(para).replace(/\n/g, '<br/>')}</p>`
    )
    .join('\n');

  const contactBlocks = [
    p.address_line1 || p.address_line2
      ? `<p style="margin:0 0 11px 0;padding:0;font-family:'Segoe UI',Arial,sans-serif;font-size:11.5px;line-height:17px;color:#e9dff2;background-color:${escapeHtml(sidebarColor)};"><strong style="color:#ffffff;font-size:10px;letter-spacing:0.5px;">ADDRESS:</strong><br/>${escapeHtml(p.address_line1 || '')}${p.address_line2 ? `<br/>${escapeHtml(p.address_line2)}` : ''}</p>`
      : '',
    p.phone_display
      ? `<p style="margin:0 0 11px 0;padding:0;font-family:'Segoe UI',Arial,sans-serif;font-size:11.5px;line-height:17px;color:#e9dff2;background-color:${escapeHtml(sidebarColor)};"><strong style="color:#ffffff;font-size:10px;letter-spacing:0.5px;">${escapeHtml(p.phone_label || 'PHONE')}:</strong><br/><a href="${escapeHtml(p.phone_href || `tel:${p.phone_display}`)}" style="color:#e9dff2;text-decoration:none;">${escapeHtml(p.phone_display)}</a></p>`
      : '',
    p.email
      ? `<p style="margin:0 0 8px 0;padding:0;font-family:'Segoe UI',Arial,sans-serif;font-size:11.5px;line-height:17px;color:#e9dff2;background-color:${escapeHtml(sidebarColor)};"><strong style="color:#ffffff;font-size:10px;">EMAIL:</strong> <a href="mailto:${escapeHtml(p.email)}" style="color:#e9dff2;text-decoration:underline;">${escapeHtml(p.email)}</a></p>`
      : '',
    p.linkedin_handle || p.linkedin_url
      ? `<p style="margin:0 0 8px 0;padding:0;font-family:'Segoe UI',Arial,sans-serif;font-size:11.5px;line-height:17px;color:#e9dff2;background-color:${escapeHtml(sidebarColor)};"><strong style="color:#ffffff;font-size:10px;">LINKEDIN:</strong> <a href="${escapeHtml(p.linkedin_url || '#')}" style="color:#e9dff2;text-decoration:underline;">${escapeHtml(p.linkedin_handle || p.linkedin_url)}</a></p>`
      : '',
    p.website_label || p.website_url
      ? `<p style="margin:0 0 8px 0;padding:0;font-family:'Segoe UI',Arial,sans-serif;font-size:11.5px;line-height:17px;color:#e9dff2;background-color:${escapeHtml(sidebarColor)};"><strong style="color:#ffffff;font-size:10px;">WEBSITE:</strong> <a href="${escapeHtml(p.website_url || '#')}" style="color:#e9dff2;text-decoration:underline;">${escapeHtml(p.website_label || p.website_url)}</a></p>`
      : '',
    p.github_handle || p.github_url
      ? `<p style="margin:0 0 8px 0;padding:0;font-family:'Segoe UI',Arial,sans-serif;font-size:11.5px;line-height:17px;color:#e9dff2;background-color:${escapeHtml(sidebarColor)};"><strong style="color:#ffffff;font-size:10px;">GITHUB:</strong> <a href="${escapeHtml(p.github_url || '#')}" style="color:#e9dff2;text-decoration:underline;">${escapeHtml(p.github_handle || p.github_url)}</a></p>`
      : '',
    p.citizenship
      ? `<p style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;font-size:11.5px;line-height:17px;color:#e9dff2;background-color:${escapeHtml(sidebarColor)};"><strong style="color:#ffffff;font-size:10px;">CITIZENSHIP:</strong> ${escapeHtml(p.citizenship)}</p>`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(fullName || 'Candidate')} — Cover Letter</title>
</head>
<body bgcolor="#f3f4f6" style="margin:0;padding:16px;background-color:#f3f4f6;font-family:'Segoe UI',Arial,Helvetica,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#f3f4f6" style="background-color:#f3f4f6;border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;">
    <tr>
      <td align="center" style="padding:8px 0;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="740" bgcolor="${escapeHtml(sidebarColor)}" style="width:740px;max-width:740px;background-color:${escapeHtml(sidebarColor)};border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;">
          <tr>
            <!-- LEFT PURPLE SIDEBAR (padding:0 on outer TD so Outlook Word engine never pushes sibling TD down!) -->
            <td valign="top" width="240" bgcolor="${escapeHtml(sidebarColor)}" style="width:240px;background-color:${escapeHtml(sidebarColor)};color:#ffffff;padding:0;border:0;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${escapeHtml(sidebarColor)}" style="background-color:${escapeHtml(sidebarColor)};border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;">
                <tr>
                  <td valign="top" bgcolor="${escapeHtml(sidebarColor)}" style="background-color:${escapeHtml(sidebarColor)};color:#ffffff;padding:34px 22px 32px 22px;border:0;">
                    ${
                      headshotUrl
                        ? `<div style="text-align:center;margin:0 0 16px 0;">
                      <img
                        src="${escapeHtml(headshotUrl)}"
                        alt="${escapeHtml(fullName)}"
                        width="136"
                        height="136"
                        style="width:136px;height:136px;border-radius:50%;object-fit:cover;border:0;display:block;margin:0 auto;"
                      />
                    </div>`
                        : ''
                    }
                    <div style="text-align:center;margin:0 0 24px 0;">
                      ${fullName ? `<div style="font-family:'Segoe UI',Arial,sans-serif;font-size:19px;font-weight:700;letter-spacing:1.2px;color:#ffffff;line-height:24px;text-transform:uppercase;">${escapeHtml(fullName)}</div>` : ''}
                      ${headlineTitle ? `<div style="font-family:'Segoe UI',Arial,sans-serif;font-size:10px;font-weight:600;letter-spacing:1.6px;color:#d8c4e8;margin-top:4px;text-transform:uppercase;">${escapeHtml(headlineTitle)}</div>` : ''}
                    </div>

                    ${
                      contactBlocks
                        ? `<div style="font-family:'Segoe UI',Arial,sans-serif;font-size:10px;font-weight:700;letter-spacing:1.2px;color:#ffffff;text-transform:uppercase;padding:0 0 8px 0;margin:0 0 14px 0;border-bottom:1px solid #6b4c84;">
                      CONTACT DETAILS
                    </div>
                    ${contactBlocks}`
                        : ''
                    }
                  </td>
                </tr>
              </table>
            </td>

            <!-- RIGHT WHITE LETTER COLUMN (padding:0 on outer TD; curve PNG sits 0px flush at top without line-height clipping!) -->
            <td valign="top" width="500" bgcolor="#ffffff" style="width:500px;background-color:#ffffff;${curveSrcOverride ? 'padding:0;' : `border-top:18px solid ${escapeHtml(sidebarColor)};padding:32px 34px 32px 34px;`}border-right:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;font-family:${emailBodyFont};color:#4b5563;">
              ${
                curveSrcOverride
                  ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="500" bgcolor="#ffffff" style="width:500px;background-color:#ffffff;border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;">
                <tr>
                  <td valign="top" width="500" height="58" bgcolor="${escapeHtml(sidebarColor)}" style="width:500px;height:58px;padding:0;margin:0;background-color:${escapeHtml(sidebarColor)};font-size:0;line-height:58px;">
                    <img src="${escapeHtml(curveSrcOverride)}" alt="" width="500" height="58" style="display:block;width:500px;height:58px;border:0;margin:0;padding:0;" />
                  </td>
                </tr>
                <tr>
                  <td valign="top" bgcolor="#ffffff" style="background-color:#ffffff;padding:4px 34px 32px 34px;font-family:${emailBodyFont};color:#4b5563;">`
                  : ''
              }
              <p style="margin:0 0 4px 0;padding:0;color:#6b7280;font-size:12.5px;line-height:18px;background-color:#ffffff;">${safeDate}</p>
              ${
                safeRoleLine
                  ? `<p style="margin:0 0 18px 0;padding:0;color:${escapeHtml(sidebarColor)};font-size:11px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;line-height:16px;background-color:#ffffff;">Re: ${safeRoleLine}</p>`
                  : `<p style="margin:0 0 16px 0;padding:0;font-size:1px;line-height:1px;">&nbsp;</p>`
              }
              <p style="margin:0 0 16px 0;padding:0;color:#1f2937;font-size:14.5px;font-weight:600;line-height:22px;background-color:#ffffff;">Dear ${safeName},</p>

              ${paragraphsHtml}

              ${
                safeWorkspaceUrl
                  ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#f8f5fc" style="background-color:#f8f5fc;border:1px solid #e5d8f3;border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;margin:18px 0 22px 0;">
                <tr>
                  <td bgcolor="#f8f5fc" style="background-color:#f8f5fc;padding:16px 18px;font-family:'Segoe UI',Arial,sans-serif;">
                    <p style="margin:0 0 6px 0;padding:0;font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:${escapeHtml(sidebarColor)};background-color:#f8f5fc;">
                      Interactive Candidate Workspace
                    </p>
                    <p style="margin:0 0 14px 0;padding:0;font-size:12.5px;color:#4b5563;line-height:19px;background-color:#f8f5fc;">
                      View my 2-page resume, role alignment snapshot, live GitHub &amp; LinkedIn profiles, and book an interview slot directly:
                    </p>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;">
                      <tr>
                        <td bgcolor="${escapeHtml(sidebarColor)}" style="background-color:${escapeHtml(sidebarColor)};padding:10px 16px;white-space:nowrap;">
                          <a href="${safeWorkspaceUrl}" style="color:#ffffff;font-family:'Segoe UI',Arial,sans-serif;font-weight:700;font-size:12.5px;text-decoration:none;white-space:nowrap;display:inline-block;">
                            Open Candidate Workspace &rarr;
                          </a>
                        </td>
                        ${
                          resumeUrl
                            ? `<td valign="middle" bgcolor="#f8f5fc" style="background-color:#f8f5fc;padding-left:14px;">
                          <a href="${escapeHtml(resumeUrl)}" style="color:${escapeHtml(sidebarColor)};font-family:'Segoe UI',Arial,sans-serif;font-weight:600;font-size:12px;text-decoration:underline;white-space:nowrap;">
                            Download Resume PDF
                          </a>
                        </td>`
                            : ''
                        }
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>`
                  : ''
              }

              <p style="margin:0 0 10px 0;padding:0;color:#4b5563;font-size:14px;line-height:20px;background-color:#ffffff;">Warm regards,</p>
              ${fullName ? `<p style="margin:0 0 18px 0;padding:0;color:#111827;font-size:15px;font-weight:700;line-height:22px;background-color:#ffffff;">${escapeHtml(fullName)}</p>` : ''}

              ${
                qrUrl || safeWorkspaceUrl
                  ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#ffffff" style="background-color:#ffffff;border-top:1px solid #e5e7eb;border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;">
                <tr>
                  <td colspan="2" height="14" bgcolor="#ffffff" style="height:14px;line-height:14px;font-size:1px;">&nbsp;</td>
                </tr>
                <tr>
                  ${
                    qrUrl
                      ? `<td valign="middle" width="76" bgcolor="#ffffff" style="width:76px;background-color:#ffffff;padding-right:12px;">
                    <img src="${escapeHtml(qrUrl)}" alt="${escapeHtml(fullName)} QR Code" width="64" height="64" style="width:64px;height:64px;display:block;border:0;" />
                  </td>`
                      : ''
                  }
                  ${
                    safeWorkspaceUrl
                      ? `<td valign="middle" bgcolor="#ffffff" style="background-color:#ffffff;font-family:'Segoe UI',Arial,sans-serif;font-size:11px;color:#6b7280;line-height:17px;">
                    <strong style="color:${escapeHtml(sidebarColor)};">Direct Workspace Link</strong><br/>
                    <a href="${safeWorkspaceUrl}" style="color:#4b5563;text-decoration:underline;word-break:break-all;">${safeWorkspaceUrl}</a>
                  </td>`
                      : ''
                  }
                </tr>
              </table>`
                  : ''
              }
              ${curveSrcOverride ? '</td></tr></table>' : ''}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function fetchAsBase64(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  const commaIdx = dataUrl.indexOf(',');
  return {
    content: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
    contentType: blob.type || 'image/png',
  };
}

async function renderCircularHeadshotPngBase64(url, sidebarColor = '#381850', accentColor = '#6b2d8b') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objUrl;
    });

    const size = 272;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    // Fill with sidebar color so Outlook Desktop (which ignores PNG transparency or border-radius) blends seamlessly
    ctx.fillStyle = sidebarColor;
    ctx.fillRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const outerR = size / 2 - 2;
    const innerR = outerR - 10;

    // Outer accent ring
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = accentColor;
    ctx.fill();

    // Inner sidebar spacer ring
    ctx.beginPath();
    ctx.arc(cx, cy, innerR + 4, 0, Math.PI * 2);
    ctx.fillStyle = sidebarColor;
    ctx.fill();

    // Circular clipped headshot (cover, top-weighted at 18%)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.clip();
    const scale = Math.max((innerR * 2) / img.width, (innerR * 2) / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = cx - drawW / 2;
    const dy = cy - innerR - (drawH - innerR * 2) * 0.18;
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();

    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl.slice(dataUrl.indexOf(',') + 1);
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function renderTopCurvePngBase64(sidebarColor = '#381850') {
  const scale = 2;
  const w = 500 * scale;
  const h = 58 * scale;
  const topBar = 18 * scale;
  const radius = 40 * scale;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Fill entire strip with sidebarColor
  ctx.fillStyle = sidebarColor;
  ctx.fillRect(0, 0, w, h);

  // Draw crisp white curved sheet starting at y = topBar with 40px top-left curve
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, topBar + radius);
  ctx.arc(radius, topBar + radius, radius, Math.PI, Math.PI * 1.5, false);
  ctx.lineTo(w, topBar);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  const dataUrl = canvas.toDataURL('image/png');
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

export async function buildInlineCoverLetterAttachments(profile, role = null) {
  const p = profile || {};
  const attachments = [];
  let headshotSrc = '';
  let qrSrc = '';
  let curveSrc = '';

  if (typeof window !== 'undefined') {
    try {
      const curveBase64 = renderTopCurvePngBase64(p.sidebar_color || '#381850');
      attachments.push({
        filename: 'cover-curve.png',
        content: curveBase64,
        content_type: 'image/png',
        content_id: 'candidate-curve',
      });
      curveSrc = 'cid:candidate-curve';
    } catch {
      // fallback to flat top bar
    }
  }

  if (p.avatar_url && typeof window !== 'undefined') {
    try {
      const base64 = await renderCircularHeadshotPngBase64(
        p.avatar_url,
        p.sidebar_color || '#381850',
        p.sidebar_accent_color || '#6b2d8b'
      );
      attachments.push({
        filename: 'candidate-headshot.png',
        content: base64,
        content_type: 'image/png',
        content_id: 'candidate-headshot',
      });
      headshotSrc = 'cid:candidate-headshot';
    } catch {
      // fallback to external URL
    }
  }

  if (p.qr_code_url && typeof window !== 'undefined') {
    try {
      const { content, contentType } = await fetchAsBase64(p.qr_code_url);
      attachments.push({
        filename: 'candidate-qr.png',
        content,
        content_type: contentType,
        content_id: 'candidate-qr',
      });
      qrSrc = 'cid:candidate-qr';
    } catch {
      // fallback to external URL
    }
  }

  if (role?.resumeUrl && typeof window !== 'undefined') {
    try {
      const { content, contentType } = await fetchAsBase64(role.resumeUrl);
      if (content) {
        attachments.push({
          filename: role.resumeFilename || 'Resume.pdf',
          content,
          content_type: contentType || 'application/pdf',
        });
      }
    } catch {
      // resume attachment best-effort if static PDF unreachable
    }
  }

  return { attachments, headshotSrc, qrSrc, curveSrc };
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
  const name = formatCoverLetterSalutation(recruiterName);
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
