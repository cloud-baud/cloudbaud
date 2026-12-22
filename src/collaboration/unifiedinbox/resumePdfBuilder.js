// Pure-JS, zero-dependency, ATS-friendly 2-page Executive Resume PDF 1.4 generator.
// Works identically in browser and Node.js runtimes using built-in Helvetica / Helvetica-Bold fonts.
// Styled with CloudBaud's purple header palette (#381850 / #6b2d8b).

const PAGE_W = 612; // US Letter width in pt
const PAGE_H = 792; // US Letter height in pt
const MARGIN_X = 44;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const MARGIN_BOTTOM = 44;

const PURPLE_DARK_RGB = [0.22, 0.094, 0.314]; // #381850
const PURPLE_ACCENT_RGB = [0.42, 0.176, 0.545]; // #6b2d8b
const LAVENDER_RGB = [0.85, 0.77, 0.91]; // #d8c4e8
const TEXT_DARK_RGB = [0.12, 0.16, 0.22];
const TEXT_BODY_RGB = [0.27, 0.31, 0.37];
const TEXT_MUTED_RGB = [0.42, 0.45, 0.5];
const RULE_GRAY_RGB = [0.85, 0.87, 0.9];

function toPdfSafeText(input = '') {
  return String(input || '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\u00B7/g, '|')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfLiteral(str = '') {
  return toPdfSafeText(str)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function estimateCharWidth(ch, fontSize, isBold) {
  const narrow = "ilI.,:;!'|()[] ";
  const medium = 'frtJj-/"';
  const wide = 'mwMW@%#';
  let ratio = isBold ? 0.56 : 0.51;
  if (narrow.includes(ch)) ratio = isBold ? 0.28 : 0.25;
  else if (medium.includes(ch)) ratio = isBold ? 0.39 : 0.35;
  else if (wide.includes(ch)) ratio = isBold ? 0.84 : 0.79;
  else if (ch >= 'A' && ch <= 'Z') ratio = isBold ? 0.67 : 0.63;
  return ratio * fontSize;
}

function estimateTextWidth(text, fontSize, isBold = false) {
  const safe = toPdfSafeText(text);
  let w = 0;
  for (let i = 0; i < safe.length; i += 1) {
    w += estimateCharWidth(safe[i], fontSize, isBold);
  }
  return w;
}

function wrapText(text, maxWidth, fontSize, isBold = false) {
  const safe = toPdfSafeText(text);
  if (!safe) return [];
  const words = safe.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || estimateTextWidth(candidate, fontSize, isBold) <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function rgbFill(rgb) {
  return `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`;
}

function rgbStroke(rgb) {
  return `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG`;
}

function encodeAsciiBytes(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  if (typeof btoa === 'function') return btoa(binary);
  // Node.js fallback
  return globalThis.Buffer.from(bytes).toString('base64');
}

function createPageBuilder(fullName, isFirstPage) {
  const ops = [];
  let y = PAGE_H - 42;

  const rect = (x, yy, w, h, rgb) => {
    ops.push(`${rgbFill(rgb)} ${x.toFixed(2)} ${yy.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  };

  const line = (x1, y1, x2, y2, width, rgb) => {
    ops.push(
      `${width.toFixed(2)} w ${rgbStroke(rgb)} ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`
    );
  };

  const text = (str, x, yy, fontSize, rgb, isBold = false) => {
    const fontKey = isBold ? '/F2' : '/F1';
    ops.push(
      `BT ${fontKey} ${fontSize.toFixed(1)} Tf ${rgbFill(rgb)} ${x.toFixed(2)} ${yy.toFixed(2)} Td (${escapePdfLiteral(str)}) Tj ET`
    );
  };

  if (!isFirstPage) {
    rect(0, PAGE_H - 36, PAGE_W, 36, PURPLE_DARK_RGB);
    text(`${String(fullName || 'CANDIDATE').toUpperCase()}  -  EXECUTIVE RESUME`, MARGIN_X, PAGE_H - 23, 9.5, [1, 1, 1], true);
    y = PAGE_H - 60;
  }

  return {
    ops,
    getY: () => y,
    setY: (val) => {
      y = val;
    },
    advance: (dy) => {
      y -= dy;
    },
    rect,
    line,
    text,
    writeSectionHeading: (title) => {
      y -= 10;
      text(String(title).toUpperCase(), MARGIN_X, y, 10, PURPLE_DARK_RGB, true);
      y -= 5;
      line(MARGIN_X, y, PAGE_W - MARGIN_X, y, 1.1, PURPLE_ACCENT_RGB);
      y -= 13;
    },
  };
}

export function buildExecutiveResumePdf({ profile = {}, resumeDraft = {}, filename = 'Executive_Resume.pdf' } = {}) {
  const fullName = toPdfSafeText(profile.full_name || profile.name || 'Candidate');
  const headline = toPdfSafeText(resumeDraft.headline || profile.headline_title || 'Principal Enterprise, Data & AI Architect');

  const contactItems = [
    profile.email || '',
    profile.phone_display || '',
    [profile.address_line1, profile.address_line2].filter(Boolean).join(', ') || '',
    profile.linkedin_handle || profile.linkedin_url || '',
    profile.github_handle || profile.github_url || '',
  ]
    .map((s) => toPdfSafeText(s))
    .filter(Boolean);

  const summary = toPdfSafeText(resumeDraft.executive_summary || '');
  const competencies = Array.isArray(resumeDraft.core_competencies)
    ? resumeDraft.core_competencies.map((c) => toPdfSafeText(c)).filter(Boolean)
    : [];
  const highlights = Array.isArray(resumeDraft.key_highlights)
    ? resumeDraft.key_highlights.map((h) => toPdfSafeText(h)).filter(Boolean)
    : [];
  const experience = Array.isArray(resumeDraft.experience) ? resumeDraft.experience : [];
  const education = Array.isArray(resumeDraft.education_and_certs)
    ? resumeDraft.education_and_certs.map((e) => toPdfSafeText(e)).filter(Boolean)
    : [];

  const pages = [];
  let current = createPageBuilder(fullName, true);
  pages.push(current);

  const ensureSpace = (neededPt) => {
    if (current.getY() - neededPt < MARGIN_BOTTOM) {
      current = createPageBuilder(fullName, false);
      pages.push(current);
    }
  };

  // Page 1 header banner
  const headerH = contactItems.length > 0 ? 92 : 76;
  current.rect(0, PAGE_H - headerH, PAGE_W, headerH, PURPLE_DARK_RGB);
  current.rect(0, PAGE_H - headerH - 3, PAGE_W, 3, PURPLE_ACCENT_RGB);
  current.text(fullName.toUpperCase(), MARGIN_X, PAGE_H - 34, 18.5, [1, 1, 1], true);
  current.text(headline.toUpperCase(), MARGIN_X, PAGE_H - 52, 9.5, LAVENDER_RGB, true);

  if (contactItems.length > 0) {
    const contactLine = contactItems.join('  |  ');
    const cLines = wrapText(contactLine, CONTENT_W, 8.2, false).slice(0, 2);
    let cy = PAGE_H - 70;
    for (const cl of cLines) {
      current.text(cl, MARGIN_X, cy, 8.2, [0.95, 0.92, 0.98], false);
      cy -= 10.5;
    }
  }
  current.setY(PAGE_H - headerH - 22);

  // Executive Summary
  if (summary) {
    current.writeSectionHeading('Executive Summary');
    for (const ln of wrapText(summary, CONTENT_W, 9.5, false)) {
      ensureSpace(14);
      current.text(ln, MARGIN_X, current.getY(), 9.5, TEXT_BODY_RGB, false);
      current.advance(13.2);
    }
    current.advance(4);
  }

  // Core Competencies
  if (competencies.length > 0) {
    ensureSpace(48);
    current.writeSectionHeading('Core Competencies');
    const compPerLine = 3;
    const colW = CONTENT_W / compPerLine;
    for (let i = 0; i < competencies.length; i += compPerLine) {
      ensureSpace(15);
      for (let c = 0; c < compPerLine && i + c < competencies.length; c += 1) {
        const label = `* ${competencies[i + c]}`;
        const truncated = wrapText(label, colW - 8, 8.8, false)[0] || label;
        current.text(truncated, MARGIN_X + c * colW, current.getY(), 8.8, TEXT_DARK_RGB, false);
      }
      current.advance(13);
    }
    current.advance(4);
  }

  // Selected Impact Highlights
  if (highlights.length > 0) {
    ensureSpace(46);
    current.writeSectionHeading('Selected Impact Highlights');
    for (const h of highlights) {
      const hLines = wrapText(h, CONTENT_W - 14, 9.1, false);
      ensureSpace(hLines.length * 12.6 + 4);
      current.text('-', MARGIN_X + 2, current.getY(), 9.1, PURPLE_ACCENT_RGB, true);
      for (const ln of hLines) {
        current.text(ln, MARGIN_X + 12, current.getY(), 9.1, TEXT_BODY_RGB, false);
        current.advance(12.5);
      }
      current.advance(2.5);
    }
    current.advance(4);
  }

  // Professional Experience
  if (experience.length > 0) {
    ensureSpace(56);
    current.writeSectionHeading('Professional Experience');
    for (const exp of experience) {
      const bullets = Array.isArray(exp.bullets)
        ? exp.bullets.map((b) => toPdfSafeText(b)).filter(Boolean)
        : [];
      const firstBulletLines = bullets[0] ? wrapText(bullets[0], CONTENT_W - 14, 9.0, false).length : 0;
      ensureSpace(34 + firstBulletLines * 12.2);

      const titleLine = [exp.title, exp.company].filter(Boolean).join('  |  ');
      const metaRight = [exp.period, exp.location].filter(Boolean).join('  |  ');
      current.text(titleLine || 'Role', MARGIN_X, current.getY(), 9.8, TEXT_DARK_RGB, true);
      if (metaRight) {
        const metaW = estimateTextWidth(metaRight, 8.5, false);
        current.text(metaRight, Math.max(MARGIN_X + 240, PAGE_W - MARGIN_X - metaW), current.getY(), 8.5, TEXT_MUTED_RGB, false);
      }
      current.advance(13.5);

      for (const b of bullets) {
        const bLines = wrapText(b, CONTENT_W - 14, 9.0, false);
        ensureSpace(bLines.length * 12.2 + 3);
        current.text('-', MARGIN_X + 2, current.getY(), 9.0, PURPLE_ACCENT_RGB, true);
        for (const ln of bLines) {
          current.text(ln, MARGIN_X + 12, current.getY(), 9.0, TEXT_BODY_RGB, false);
          current.advance(12.1);
        }
        current.advance(1.8);
      }
      current.advance(8);
    }
  }

  // Education & Certifications
  if (education.length > 0) {
    ensureSpace(48);
    current.writeSectionHeading('Education & Certifications');
    for (const item of education) {
      const eLines = wrapText(item, CONTENT_W - 12, 9.0, false);
      ensureSpace(eLines.length * 12.5 + 3);
      current.text('-', MARGIN_X + 2, current.getY(), 9.0, PURPLE_ACCENT_RGB, true);
      for (const ln of eLines) {
        current.text(ln, MARGIN_X + 12, current.getY(), 9.0, TEXT_BODY_RGB, false);
        current.advance(12.4);
      }
      current.advance(1.5);
    }
  }

  // Add subtle footer to every page
  const pageCount = pages.length;
  pages.forEach((p, idx) => {
    p.line(MARGIN_X, 30, PAGE_W - MARGIN_X, 30, 0.5, RULE_GRAY_RGB);
    p.text(`${fullName}  |  Executive Resume`, MARGIN_X, 19, 7.6, TEXT_MUTED_RGB, false);
    const pgLabel = `Page ${idx + 1} of ${pageCount}`;
    const pgW = estimateTextWidth(pgLabel, 7.6, false);
    p.text(pgLabel, PAGE_W - MARGIN_X - pgW, 19, 7.6, TEXT_MUTED_RGB, false);
  });

  // Build PDF 1.4 object table
  // Object 1: Catalog, Object 2: Pages, Object 3: Helvetica, Object 4: Helvetica-Bold
  // For each page i: content stream = 5 + i*2, page dict = 6 + i*2
  const objects = [];
  const pageObjNums = pages.map((_, i) => 6 + i * 2);
  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`);
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`);
  objects.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`);

  pages.forEach((p, i) => {
    const stream = p.ops.join('\n');
    const contentNum = 5 + i * 2;
    const pageNum = 6 + i * 2;
    objects.push(`${contentNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`);
    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`
    );
  });

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = encodeAsciiBytes(pdf);
  const safeName = String(filename || 'Executive_Resume.pdf').replace(/[^a-zA-Z0-9._-]+/g, '_');
  const finalName = safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;

  return {
    filename: finalName,
    base64: bytesToBase64(bytes),
    bytes,
    pageCount,
    byteSize: bytes.length,
  };
}

export function createPdfBlobUrl(bytes) {
  if (typeof window === 'undefined' || !bytes) return '';
  const blob = new Blob([bytes], { type: 'application/pdf' });
  return URL.createObjectURL(blob);
}
