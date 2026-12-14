/**
 * Pure spatial + text IRS tax form parser (zero browser/DOM dependencies).
 * Extracts structured, PII-redacted fields from positioned PDF/OCR text tokens
 * and maps every field to its Form 1040 & Schedule target category.
 */

const VALID_YEAR_MIN = 2010;
const VALID_YEAR_MAX = 2030;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Strip SSNs, TINs, DOBs, and full bank/account numbers before any value leaves the parser.
 */
export function redactTaxPii(text) {
  if (!text) return '';
  return String(text)
    // Dashed SSNs (XXX-XX-XXXX or 123-45-6789)
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED-SSN]')
    // Masked SSNs (***-**-1234, XXX-XX-1234)
    .replace(/\b[X*]{3}-[X*]{2}-\d{4}\b/gi, '[REDACTED-SSN]')
    // Labeled SSN / TIN / DOB / Account / Routing numbers
    .replace(/(?:ssn|social\s*security\s*no\.?|tin|dob|date\s*of\s*birth|routing\s*(?:no\.?|number)|account\s*(?:no\.?|number))\s*[:#]?\s*[A-Z0-9\-*]{4,}/gi, '[REDACTED]')
    .trim();
}

export function normalizeTokens(items = [], pageWidth = 612, pageHeight = 792, pageNum = 1) {
  const out = [];
  for (const it of items) {
    if (!it) continue;
    const rawStr = typeof it.str === 'string' ? it.str : '';
    const str = rawStr.replace(/\s+/g, ' ').trim();
    if (!str) continue;
    let x = Number(it.x);
    let top = Number(it.top);
    let width = Number(it.width);
    let height = Number(it.height);
    if (!Number.isFinite(x) || !Number.isFinite(top)) {
      const tx = Array.isArray(it.transform) ? it.transform : [1, 0, 0, 1, 0, 0];
      x = Number(tx[4]) || 0;
      const pdfY = Number(tx[5]) || 0;
      height = Number.isFinite(height) && height > 0 ? height : Math.hypot(tx[0] || 0, tx[1] || 0) || 10;
      top = pageHeight - pdfY;
      width = Number(it.width) || Math.max(4, str.length * height * 0.5);
    }
    out.push({
      str,
      x,
      top,
      width: Number.isFinite(width) && width > 0 ? width : Math.max(4, str.length * 5),
      height: Number.isFinite(height) && height > 0 ? height : 10,
      pageWidth,
      pageHeight,
      pageNum,
    });
  }
  return out;
}

function tokensToLines(tokens, yTolerance = 4.5) {
  if (!tokens || tokens.length === 0) return [];
  const sorted = [...tokens].sort((a, b) => (a.top - b.top) || (a.x - b.x));
  const lines = [];
  for (const tok of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(tok.top - last.top) <= yTolerance) {
      last.tokens.push(tok);
      last.top = (last.top * (last.tokens.length - 1) + tok.top) / last.tokens.length;
    } else {
      lines.push({ top: tok.top, tokens: [tok] });
    }
  }
  return lines.map((l) => {
    l.tokens.sort((a, b) => a.x - b.x);
    return {
      top: l.top,
      x: l.tokens[0].x,
      text: l.tokens.map((t) => t.str).join(' ').replace(/\s+/g, ' ').trim(),
      tokens: l.tokens,
    };
  });
}

export function buildFullTextFromPages(pages = []) {
  return pages
    .map((p) => tokensToLines(p.tokens || []).map((l) => l.text).join('\n'))
    .join('\n\n');
}

export function detectTaxFormType(fullText = '', fileName = '') {
  const hay = `${fullText}\n${fileName}`.toLowerCase();
  const fn = String(fileName || '').toLowerCase();

  // Check explicit IRS form headers first (ignoring instruction footnotes where possible)
  if (/form\s+w-?2\b|wage\s+and\s+tax\s+statement|\bw-?2\s+wage/i.test(fullText) || /\bw-?2\b/.test(fn)) {
    return 'W-2';
  }
  if (/form\s+1098\b|mortgage\s+interest\s+statement|www\.irs\.gov\/form1098/i.test(hay) || /\b1098\b|mortgage/.test(fn)) {
    return '1098';
  }
  if (/consolidated\s+form\s+1099|consolidated\s+1099|1099-div.*1099-int|1099-b.*1099-div/is.test(hay)) {
    return '1099-CONSOLIDATED';
  }
  if (/form\s+1099-nec|nonemployee\s+compensation/i.test(hay) || /1099[-_\s]?nec/.test(fn)) {
    return '1099-NEC';
  }
  if (/form\s+1099-misc|miscellaneous\s+(?:income|information)|www\.irs\.gov\/form1099misc/i.test(hay) || /1099[-_\s]?misc|cherrycrest|owner_1099/.test(fn)) {
    return '1099-MISC';
  }
  if (/form\s+1099-r\b|distributions\s+from\s+pensions/i.test(hay) || /1099[-_\s]?r\b/.test(fn)) {
    return '1099-R';
  }
  if (/form\s+1099-div|dividends\s+and\s+distributions/i.test(hay) || /1099[-_\s]?div/.test(fn)) {
    return '1099-DIV';
  }
  if (/form\s+1099-int|interest\s+income/i.test(hay) || /1099[-_\s]?int/.test(fn)) {
    return '1099-INT';
  }
  if (/form\s+1099-b\b|proceeds\s+from\s+broker/i.test(hay) || /1099[-_\s]?b\b/.test(fn)) {
    return '1099-B';
  }
  if (/5498-sa\b|hsa,?\s*archer\s*msa/i.test(hay) || /5498[-_\s]?sa/.test(fn)) {
    return '5498-SA';
  }
  if (/form\s+5498\b|ira\s+contribution\s+information/i.test(hay) || /5498/.test(fn)) {
    return '5498';
  }
  if (/\b1099\b/.test(hay)) {
    return '1099-CONSOLIDATED';
  }
  return 'UNKNOWN';
}

export function detectTaxYear(pages = [], fileName = '') {
  const counts = new Map();
  const addVote = (yrStr, weight = 1) => {
    const yr = Number(yrStr);
    if (Number.isInteger(yr) && yr >= VALID_YEAR_MIN && yr <= VALID_YEAR_MAX) {
      counts.set(yr, (counts.get(yr) || 0) + weight);
    }
  };

  const fullText = buildFullTextFromPages(pages);
  const lines = fullText.split('\n');
  for (const line of lines) {
    const low = line.toLowerCase();
    // Skip OMB / IRS revision / instruction dates like "Rev. 1-2020" or "Cat. No."
    if (/omb\s*no|cat\.?\s*no|rev\.?\s*\d{1,2}[-/]/i.test(low)) continue;
    const isStrongHeader =
      /form\s+(?:w-?2|1098|1099|5498)|for\s+calendar\s+year|tax\s+year|wage\s+and\s+tax|copy\s+[abc12]/i.test(low);
    const matches = line.match(/\b(20[12]\d)\b/g);
    if (matches) {
      for (const m of matches) {
        addVote(m, isStrongHeader ? 5 : 1);
      }
    }
  }

  const fnMatches = String(fileName || '').match(/(?:^|[^0-9])(20[12]\d)(?=$|[^0-9])/g);
  if (fnMatches) {
    for (const m of fnMatches) {
      const yr = m.replace(/[^0-9]/g, '');
      addVote(yr, 4);
    }
  }

  let bestYear = null;
  let bestScore = -1;
  for (const [yr, score] of counts.entries()) {
    if (score > bestScore) {
      bestScore = score;
      bestYear = yr;
    }
  }
  return bestYear;
}

/**
 * Parse currency numbers from tokens inside a box cell, ignoring bare box-number labels.
 */
function parseCurrencyCandidates(text, { allowZero = true } = {}) {
  if (!text) return [];
  const cleaned = redactTaxPii(text);
  const results = [];
  // Match $12,345.67 or (12,345.67) or -12,345.67 or 12345.67
  const decimalRegex = /(?:\(\s*\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})\s*\)|(-?\$?\s*(?:\d{1,3}(?:,\d{3})*|\d+)\.\d{2}))/g;
  let m;
  while ((m = decimalRegex.exec(cleaned)) !== null) {
    if (m[1]) {
      const n = Number(m[1].replace(/[$,\s]/g, ''));
      if (Number.isFinite(n) && (allowZero || n !== 0)) results.push({ value: -round2(n), hasDecimal: true });
    } else if (m[2]) {
      const n = Number(m[2].replace(/[$,\s]/g, ''));
      if (Number.isFinite(n) && (allowZero || n !== 0)) results.push({ value: round2(n), hasDecimal: true });
    }
  }

  // Fallback: whole dollar amounts with $ or comma (avoiding 1-2 digit box numbers, years, or 5-digit ZIPs)
  if (results.length === 0) {
    const wholeRegex = /(?:^|[\s:])(\$\s*-?\d[\d,]*|\d{1,3}(?:,\d{3})+)(?=$|[\s.,])/g;
    while ((m = wholeRegex.exec(cleaned)) !== null) {
      const n = Number(m[1].replace(/[$,\s]/g, ''));
      if (Number.isFinite(n) && (allowZero || n !== 0)) results.push({ value: round2(n), hasDecimal: false });
    }
  }
  return results;
}

function parseBestCurrency(text, { preferNonZero = true } = {}) {
  const candidates = parseCurrencyCandidates(text, { allowZero: true });
  if (candidates.length === 0) return null;
  if (preferNonZero) {
    const nonZero = candidates.find((c) => c.value !== 0);
    if (nonZero) return nonZero.value;
  }
  return candidates[0].value;
}

function findAnchor(tokens, regex) {
  // Check single tokens first
  for (const t of tokens) {
    if (regex.test(t.str)) return t;
  }
  // Check line-level text when a label spans adjacent tokens
  const lines = tokensToLines(tokens, 3.5);
  for (const line of lines) {
    if (regex.test(line.text)) {
      // Find first token contributing to the match
      const idx = line.tokens.findIndex((t) => regex.test(t.str));
      return idx >= 0 ? line.tokens[idx] : line.tokens[0];
    }
  }
  return null;
}

/**
 * Compute bounding rectangle below/within a labeled box inside a copy region
 * and return tokens + combined text inside that cell.
 */
function readBoxBelowAnchor(regionTokens, allAnchors, anchor, regionBounds, { extraTop = 3, maxDrop = 34, leftPad = 14 } = {}) {
  if (!anchor) return { tokens: [], text: '' };

  const xMin = Math.max(regionBounds.left, anchor.x - leftPad);
  // Nearest anchor on roughly the same row to the right
  let xMax = regionBounds.right;
  for (const other of allAnchors) {
    if (!other || other === anchor) continue;
    if (Math.abs(other.top - anchor.top) <= 8 && other.x > anchor.x + 8) {
      xMax = Math.min(xMax, other.x - 4);
    }
  }

  // Nearest anchor strictly below whose X range overlaps our box column
  let yMax = anchor.top + maxDrop;
  for (const other of allAnchors) {
    if (!other || other === anchor) continue;
    if (other.top > anchor.top + 6) {
      const otherRight = other.x + (other.width || 40);
      if (other.x < xMax - 2 && otherRight > xMin + 2) {
        yMax = Math.min(yMax, other.top - 2);
      }
    }
  }

  const yMin = anchor.top + extraTop;
  const inside = regionTokens.filter(
    (t) =>
      t !== anchor &&
      t.x >= xMin &&
      t.x <= xMax &&
      t.top >= yMin &&
      t.top <= yMax &&
      !(Math.abs(t.top - anchor.top) <= 2.5 && t.x >= anchor.x - 16 && t.x <= anchor.x + anchor.width + 6)
  );
  const lines = tokensToLines(inside, 3.5);
  return {
    tokens: inside,
    lines,
    text: lines.map((l) => l.text).join(' ').trim(),
  };
}

/**
 * Partition a page containing multiple W-2 copies (e.g. 4-up 2x2 or 2-up) into isolated regions.
 */
function partitionW2CopyRegions(page) {
  const tokens = page.tokens || [];
  const w = page.pageWidth || 612;
  const h = page.pageHeight || 792;
  const wageAnchors = tokens.filter((t) => /wages,?\s*tips,?\s*other/i.test(t.str));

  if (wageAnchors.length >= 3) {
    const midX = w / 2;
    const midY = h / 2;
    const hasLeft = wageAnchors.some((a) => a.x < midX);
    const hasRight = wageAnchors.some((a) => a.x >= midX);
    if (hasLeft && hasRight) {
      // 4-up 2x2 quadrants
      const quadrants = [
        { name: 'Copy TL', bounds: { left: 0, right: midX, top: 0, bottom: midY } },
        { name: 'Copy TR', bounds: { left: midX, right: w, top: 0, bottom: midY } },
        { name: 'Copy BL', bounds: { left: 0, right: midX, top: midY, bottom: h } },
        { name: 'Copy BR', bounds: { left: midX, right: w, top: midY, bottom: h } },
      ];
      return quadrants
        .map((q) => ({
          ...q,
          tokens: tokens.filter(
            (t) =>
              t.x >= q.bounds.left &&
              t.x < q.bounds.right &&
              t.top >= q.bounds.top &&
              t.top < q.bounds.bottom
          ),
        }))
        .filter((q) => q.tokens.length > 15);
    }

    // Vertical stacked copies (3-up or 4-up in a single column)
    const sortedTops = [...wageAnchors].map((a) => a.top).sort((a, b) => a - b);
    return sortedTops.map((topY, idx) => {
      const bandTop = Math.max(0, topY - 24);
      const bandBottom = idx + 1 < sortedTops.length ? sortedTops[idx + 1] - 24 : h;
      return {
        name: `Copy ${idx + 1}`,
        bounds: { left: 0, right: w, top: bandTop, bottom: bandBottom },
        tokens: tokens.filter((t) => t.top >= bandTop && t.top < bandBottom),
      };
    });
  }

  if (wageAnchors.length === 2) {
    const horizontalSpread = Math.abs(wageAnchors[0].x - wageAnchors[1].x);
    const verticalSpread = Math.abs(wageAnchors[0].top - wageAnchors[1].top);
    if (horizontalSpread > verticalSpread) {
      const midX = w / 2;
      return [
        { name: 'Copy L', bounds: { left: 0, right: midX, top: 0, bottom: h }, tokens: tokens.filter((t) => t.x < midX) },
        { name: 'Copy R', bounds: { left: midX, right: w, top: 0, bottom: h }, tokens: tokens.filter((t) => t.x >= midX) },
      ];
    }
    const midY = h / 2;
    return [
      { name: 'Copy T', bounds: { left: 0, right: w, top: 0, bottom: midY }, tokens: tokens.filter((t) => t.top < midY) },
      { name: 'Copy B', bounds: { left: 0, right: w, top: midY, bottom: h }, tokens: tokens.filter((t) => t.top >= midY) },
    ];
  }

  return [{ name: 'Full Page', bounds: { left: 0, right: w, top: 0, bottom: h }, tokens }];
}

function parseSingleW2Copy(region) {
  const { tokens, bounds } = region;
  const a1 = findAnchor(tokens, /wages,?\s*tips,?\s*other/i);
  const a2 = findAnchor(tokens, /federal\s+income\s+tax\s+withheld/i);
  const a3 = findAnchor(tokens, /social\s+security\s+wages/i);
  const a4 = findAnchor(tokens, /social\s+security\s+tax\s+withheld/i);
  const a5 = findAnchor(tokens, /medicare\s+wages\s+and\s+tips/i);
  const a6 = findAnchor(tokens, /medicare\s+tax\s+withheld/i);
  const a7 = findAnchor(tokens, /social\s+security\s+tips/i);
  const a8 = findAnchor(tokens, /allocated\s+tips/i);
  const a10 = findAnchor(tokens, /dependent\s+care\s+benefits/i);
  const a11 = findAnchor(tokens, /nonqualified\s+plans/i);
  const a12a = findAnchor(tokens, /^12a\b/i);
  const a12b = findAnchor(tokens, /^12b\b/i);
  const a12c = findAnchor(tokens, /^12c\b/i);
  const a12d = findAnchor(tokens, /^12d\b/i);
  const a13 = findAnchor(tokens, /statutory\s+employee|retirement\s+plan/i);
  const a14 = findAnchor(tokens, /^(?:14\s*)?other$/i) || findAnchor(tokens, /^14\b.*other/i);
  const a15 = findAnchor(tokens, /^state(?:\s+employer|$)/i);
  const a16 = findAnchor(tokens, /state\s+wages,?\s*tips/i);
  const a17 = findAnchor(tokens, /state\s+income\s+tax/i);
  const a18 = findAnchor(tokens, /local\s+wages,?\s*tips/i);
  const a19 = findAnchor(tokens, /local\s+income\s+tax/i);
  const aEmpName = findAnchor(tokens, /employer'?s\s+name,?\s*address/i);
  const aControl = findAnchor(tokens, /control\s+number/i);
  const aEeName = findAnchor(tokens, /employee'?s\s+(?:first\s+name|name)/i);
  const aEin = findAnchor(tokens, /employer\s+id\s+number/i);

  const allAnchors = [
    a1, a2, a3, a4, a5, a6, a7, a8, a10, a11,
    a12a, a12b, a12c, a12d, a13, a14, a15, a16, a17, a18, a19,
    aEmpName, aControl, aEeName, aEin,
  ].filter(Boolean);

  if (!a1 && !a2) return null;

  const readAmount = (anchor, opts) => {
    const cell = readBoxBelowAnchor(tokens, allAnchors, anchor, bounds, opts);
    return parseBestCurrency(cell.text, { preferNonZero: false });
  };

  const box1 = readAmount(a1);
  const box2 = readAmount(a2);
  const box3 = readAmount(a3);
  const box4 = readAmount(a4);
  const box5 = readAmount(a5);
  const box6 = readAmount(a6);
  const box7 = readAmount(a7);
  const box8 = readAmount(a8);
  const box10 = readAmount(a10);
  const box11 = readAmount(a11);
  const box16 = readAmount(a16, { maxDrop: 24 });
  const box17 = readAmount(a17, { maxDrop: 24 });
  const box18 = readAmount(a18, { maxDrop: 24 });
  const box19 = readAmount(a19, { maxDrop: 24 });

  // Box 12a-12d: code + currency (value sits 0..14pt below its 12x label, next slot is +18pt down)
  const box12Items = [];
  for (const [label, anc] of [['12a', a12a], ['12b', a12b], ['12c', a12c], ['12d', a12d]]) {
    if (!anc) continue;
    const slotTokens = tokens.filter(
      (t) =>
        t !== anc &&
        t.top >= anc.top - 2 &&
        t.top <= anc.top + 14 &&
        t.x >= anc.x + 4 &&
        t.x <= Math.min(bounds.right, anc.x + 115)
    );
    const combinedText = tokensToLines(slotTokens, 4)
      .map((l) => l.text)
      .join(' ');
    const match = combinedText.match(/\b([A-Z]{1,2})\s+\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})\b/);
    if (match) {
      box12Items.push({
        slot: label,
        code: match[1].toUpperCase(),
        amount: round2(Number(match[2].replace(/,/g, ''))),
      });
    }
  }

  // Box 14: multi-line items
  const box14Items = [];
  if (a14) {
    const cell14 = readBoxBelowAnchor(tokens, allAnchors, a14, bounds, { extraTop: 3, maxDrop: 65, leftPad: 12 });
    for (const line of cell14.lines) {
      const m = line.text.match(/^(.+?)\s+\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})$/);
      if (m) {
        box14Items.push({
          label: redactTaxPii(m[1]).trim(),
          amount: round2(Number(m[2].replace(/,/g, ''))),
        });
      }
    }
  }

  // Employer name (first 1-2 lines below Employer's name anchor, redacted)
  let employerName = '';
  if (aEmpName) {
    const empCell = readBoxBelowAnchor(tokens, allAnchors, aEmpName, bounds, { extraTop: 4, maxDrop: 36, leftPad: 6 });
    if (empCell.lines.length > 0) {
      employerName = redactTaxPii(empCell.lines[0].text);
    }
  }

  // Employee name (first line below Employee name anchor, strictly redacted)
  let employeeName = '';
  if (aEeName) {
    const eeCell = readBoxBelowAnchor(tokens, allAnchors, aEeName, bounds, { extraTop: 4, maxDrop: 24, leftPad: 6 });
    if (eeCell.lines.length > 0) {
      employeeName = redactTaxPii(eeCell.lines[0].text);
    }
  }

  const populatedCount = [box1, box2, box3, box4, box5, box6].filter((v) => v != null).length;
  return {
    copyName: region.name,
    populatedCount,
    employerName,
    employeeName,
    box1,
    box2,
    box3,
    box4,
    box5,
    box6,
    box7,
    box8,
    box10,
    box11,
    box16,
    box17,
    box18,
    box19,
    box12Items,
    box14Items,
  };
}

const BOX12_DESCRIPTIONS = {
  D: '401(k) Elective Deferral (Pre-tax)',
  E: '403(b) Elective Deferral (Pre-tax)',
  G: '457(b) Deferred Compensation',
  W: 'Employer/Cafeteria HSA Contribution (Form 8889)',
  DD: 'Cost of Employer-Sponsored Health Coverage (Info)',
  C: 'Taxable Group-Term Life > $50k',
  AA: 'Designated Roth 401(k) Contributions',
  BB: 'Designated Roth 403(b) Contributions',
};

function buildW2Result(best, copies, detectedYear, extractionMethod) {
  const fields = [];
  const addField = (key, box, label, value, targetCategoryKey, targetFormRef, section, informational = false) => {
    if (value == null || !Number.isFinite(Number(value))) return;
    const num = round2(value);
    if (num === 0 && !['box1', 'box2'].includes(key)) return;
    fields.push({
      key,
      box,
      label,
      value: num,
      editable: !informational,
      targetCategoryKey: informational ? null : targetCategoryKey,
      targetFormRef,
      section,
      informational,
    });
  };

  addField('box1', 'Box 1', 'Wages, tips, other compensation', best.box1, 'w2_wages', 'Form 1040 Line 1a (→ Lines 9, 11, 15, 16, 24)', 'income');
  addField('box2', 'Box 2', 'Federal income tax withheld', best.box2, 'w2_withholding', 'Form 1040 Line 25a (→ 25d, 33, 34/37)', 'payments');
  addField('box3', 'Box 3', 'Social security wages', best.box3, 'w2_ss_wages', 'Schedule SE OASDI wage cap room', 'tax_credits');
  addField('box4', 'Box 4', 'Social security tax withheld', best.box4, 'w2_ss_tax', 'Schedule 3 Line 11 / 1040 Line 32 (Excess SS)', 'payments');
  addField('box5', 'Box 5', 'Medicare wages and tips', best.box5, 'w2_medicare_wages', 'Form 8959 / Sch 2 Line 11 (Addl Medicare)', 'tax_credits');
  addField('box6', 'Box 6', 'Medicare tax withheld', best.box6, 'w2_medicare_tax', 'Form 1040 Line 25c (Addl Medicare Withheld)', 'payments');
  addField('box10', 'Box 10', 'Dependent care benefits', best.box10, 'w2_dependent_care', 'Form 2441 / Dependent Care Exclusion', 'tax_credits');

  const stateLocalTax = round2((best.box17 || 0) + (best.box19 || 0));
  if (stateLocalTax > 0) {
    addField(
      'box17_19',
      best.box19 ? 'Box 17 + 19' : 'Box 17',
      'State & local income tax withheld',
      stateLocalTax,
      'state_local_income_tax',
      'Schedule A Line 5a (→ Line 5e SALT / Line 12)',
      'deductions'
    );
  }
  if (best.box16 > 0) {
    addField('box16', 'Box 16', 'State wages, tips, etc. (Informational)', best.box16, null, 'State Return / Reconciliation', 'income', true);
  }

  for (const b12 of best.box12Items || []) {
    const isHsaW = b12.code === 'W';
    const desc = BOX12_DESCRIPTIONS[b12.code] || `Box 12 Code ${b12.code}`;
    fields.push({
      key: `box12_${b12.code.toLowerCase()}_${b12.slot}`,
      box: `Box ${b12.slot} (${b12.code})`,
      label: desc,
      value: b12.amount,
      editable: isHsaW,
      targetCategoryKey: isHsaW ? 'w2_box12_w' : null,
      targetFormRef: isHsaW ? 'Form 8889 Line 9 (Already excluded from Box 1)' : 'Pre-tax / Informational (Already reflected in Box 1)',
      section: 'deductions',
      informational: !isHsaW,
    });
  }

  for (let i = 0; i < (best.box14Items || []).length; i++) {
    const b14 = best.box14Items[i];
    fields.push({
      key: `box14_${i}`,
      box: 'Box 14',
      label: b14.label || 'Other',
      value: b14.amount,
      editable: false,
      targetCategoryKey: null,
      targetFormRef: 'Informational / Deduction Review',
      section: 'deductions',
      informational: true,
    });
  }

  // Validation & consistency checks
  const validationNotes = [];
  const warnings = [];
  if (best.box3 > 0 && best.box4 != null) {
    const expectedSs = round2(best.box3 * 0.062);
    if (Math.abs(best.box4 - expectedSs) <= 2) {
      validationNotes.push(`Box 4 ($${best.box4.toLocaleString()}) matches 6.2% of Box 3 Social Security wages.`);
    }
  }
  if (best.box5 > 0 && best.box6 != null) {
    const expectedMed = round2(best.box5 * 0.0145);
    if (Math.abs(best.box6 - expectedMed) <= 2) {
      validationNotes.push(`Box 6 ($${best.box6.toLocaleString()}) matches 1.45% of Box 5 Medicare wages.`);
    } else if (best.box6 > expectedMed + 2) {
      validationNotes.push('Box 6 includes Additional Medicare Tax withholding (populates Form 1040 Line 25c).');
    }
  }
  if (best.box1 != null && best.box5 != null && best.box5 > best.box1 + 100) {
    validationNotes.push(
      `Box 5 ($${best.box5.toLocaleString()}) exceeds Box 1 ($${best.box1.toLocaleString()}) due to pre-tax deferrals (Box 12 / Section 125). Form 1040 Line 1a uses Box 1.`
    );
  }

  let agreeingCopies = 0;
  for (const c of copies) {
    if (c.box1 === best.box1 && c.box2 === best.box2) agreeingCopies += 1;
  }
  if (agreeingCopies >= 2) {
    validationNotes.push(`Verified across ${agreeingCopies} W-2 copies on page.`);
  }
  if (best.box1 == null) {
    warnings.push('Could not automatically read Box 1 Wages — enter the Box 1 amount manually below before applying.');
  }

  const confidence =
    best.box1 != null && best.box2 != null
      ? agreeingCopies >= 2
        ? 0.98
        : 0.9
      : best.box1 != null
      ? 0.75
      : 0.35;

  return {
    formType: 'W-2',
    formTitle: 'Form W-2 Wage and Tax Statement',
    detectedYear,
    extractionMethod,
    confidence,
    payerName: best.employerName || 'Employer on W-2',
    recipientName: best.employeeName || 'Taxpayer',
    fields,
    validationNotes,
    warnings,
  };
}

/**
 * Fallback parser for "data-overlay" W-2 PDFs (where IRS box labels are vector/raster artwork
 * and ONLY the filled values exist in the PDF text layer).
 * Identifies stacked 2-column triples (Box 1/2, Box 3/4, Box 5/6) using statutory FICA math.
 */
function parseW2DataOverlayGrid(pages = []) {
  const decimalTokenRe = /^\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})$/;
  const parseDec = (str) => {
    const m = String(str || '').trim().match(decimalTokenRe);
    return m ? round2(Number(m[1].replace(/,/g, ''))) : null;
  };

  for (const page of pages) {
    const tokens = page.tokens || [];
    const lines = tokensToLines(tokens, 4.5);

    // Collect 2-column decimal rows: left currency + right currency
    const twoColRows = [];
    for (const line of lines) {
      const decTokens = line.tokens
        .map((t) => ({ tok: t, val: parseDec(t.str) }))
        .filter((item) => item.val != null);
      if (decTokens.length === 2) {
        const [left, right] = decTokens;
        if (left.tok.x < right.tok.x - 30 && left.val > 0) {
          twoColRows.push({
            top: line.top,
            leftX: left.tok.x,
            rightX: right.tok.x,
            leftVal: left.val,
            rightVal: right.val,
          });
        }
      }
    }

    if (twoColRows.length < 3) continue;

    const copies = [];
    const usedIndices = new Set();

    for (let i = 0; i <= twoColRows.length - 3; i++) {
      if (usedIndices.has(i)) continue;
      const rowA = twoColRows[i];
      const rowB = twoColRows[i + 1];
      const rowC = twoColRows[i + 2];

      const step1 = rowB.top - rowA.top;
      const step2 = rowC.top - rowB.top;
      if (step1 < 10 || step1 > 40 || step2 < 10 || step2 > 40) continue;
      if (Math.abs(step1 - step2) > 6) continue;

      if (
        Math.abs(rowB.leftX - rowA.leftX) > 35 ||
        Math.abs(rowC.leftX - rowA.leftX) > 35 ||
        Math.abs(rowB.rightX - rowA.rightX) > 35 ||
        Math.abs(rowC.rightX - rowA.rightX) > 35
      ) {
        continue;
      }

      // Statutory FICA verification on rowB (Box 3 & Box 4) and rowC (Box 5 & Box 6)
      const ssWages = rowB.leftVal;
      const ssTax = rowB.rightVal;
      const medWages = rowC.leftVal;
      const medTax = rowC.rightVal;

      const ssMatches62 = Math.abs(ssTax - ssWages * 0.062) <= Math.max(2.5, ssWages * 0.002);
      const ssMatchesOasdiCap = ssWages >= 118500 && ssTax >= 7300 && ssTax <= ssWages * 0.062 + 2.5;
      if (!ssMatches62 && !ssMatchesOasdiCap) continue;

      if (medWages < ssWages - 1) continue;
      const minMed = medWages * 0.0145 - 2.5;
      const maxMed = medWages * 0.0235 + 2.5;
      if (medTax < minMed || medTax > maxMed) continue;

      usedIndices.add(i);
      usedIndices.add(i + 1);
      usedIndices.add(i + 2);

      // Determine vertical span of this copy (bounded above next copy if stacked)
      const copyTop = Math.max(0, rowA.top - 10);
      const nextRow = twoColRows[i + 3];
      const copyBottom = nextRow ? Math.min(rowA.top + 175, nextRow.top - 12) : rowA.top + 175;
      const copyTokens = tokens.filter((t) => t.top >= copyTop && t.top <= copyBottom);
      const copyLines = tokensToLines(copyTokens, 4.0);

      // Optional Box 10 (Dependent care benefits): lone decimal sitting ~1 step below rowC near rowA.leftX
      let box10 = null;
      const box10Line = copyLines.find(
        (l) =>
          l.top > rowC.top + 8 &&
          l.top <= rowC.top + step2 + 8 &&
          l.tokens.some(
            (t) =>
              parseDec(t.str) != null &&
              Math.abs(t.x - rowA.leftX) <= 35
          )
      );
      if (box10Line) {
        const hasCodeBefore = box10Line.tokens.some(
          (t) => /^[A-Z]{1,2}$/.test(t.str) && t.x < rowA.leftX - 4
        );
        if (!hasCodeBefore) {
          const tok = box10Line.tokens.find((t) => parseDec(t.str) != null && Math.abs(t.x - rowA.leftX) <= 35);
          if (tok) box10 = parseDec(tok.str);
        }
      }

      // Box 12 items: 1-2 uppercase letter code immediately left of a decimal currency token below rowC
      const box12Items = [];
      const box14Items = [];
      const box12CodesAllowed = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'V', 'W', 'Y', 'Z', 'AA', 'BB', 'DD', 'EE', 'FF', 'GG', 'HH']);
      const slotNames = ['12a', '12b', '12c', '12d'];

      for (const l of copyLines) {
        if (l.top <= rowC.top + 6) continue;
        for (let ti = 0; ti < l.tokens.length - 1; ti++) {
          const codeTok = l.tokens[ti];
          const amtTok = l.tokens[ti + 1];
          const amt = parseDec(amtTok.str);
          if (amt == null) continue;
          const dx = amtTok.x - codeTok.x;
          if (dx < 4 || dx > 85) continue;

          const codeText = codeTok.str.trim();
          if (box12CodesAllowed.has(codeText) && codeTok.x < rowA.rightX - 15) {
            box12Items.push({
              slot: slotNames[box12Items.length] || `12_${box12Items.length + 1}`,
              code: codeText,
              amount: amt,
            });
          } else if (/^[A-Z0-9]{2,12}$/.test(codeText) && codeTok.x >= rowA.leftX + 15) {
            box14Items.push({
              label: redactTaxPii(codeText),
              amount: amt,
            });
          }
        }
      }

      // Employer name: first non-address text line in left half below rowC
      let employerName = '';
      for (const l of copyLines) {
        if (l.top <= rowC.top + 4) continue;
        const leftText = l.tokens
          .filter((t) => t.x < Math.min(250, rowA.leftX - 80))
          .map((t) => t.str)
          .join(' ')
          .trim();
        if (leftText && /[A-Z]{3,}/.test(leftText) && !/^\d/.test(leftText)) {
          employerName = redactTaxPii(leftText);
          break;
        }
      }

      copies.push({
        copyName: `Overlay Copy ${copies.length + 1}`,
        populatedCount: 6,
        employerName,
        employeeName: '',
        box1: rowA.leftVal,
        box2: rowA.rightVal,
        box3: ssWages,
        box4: ssTax,
        box5: medWages,
        box6: medTax,
        box7: null,
        box8: null,
        box10,
        box11: null,
        box16: null,
        box17: null,
        box18: null,
        box19: null,
        box12Items,
        box14Items,
      });
    }

    if (copies.length > 0) {
      return copies;
    }
  }

  return [];
}

function parseW2(pages, fileName, detectedYear, extractionMethod) {
  const copies = [];
  for (const page of pages) {
    const regions = partitionW2CopyRegions(page);
    for (const region of regions) {
      const parsed = parseSingleW2Copy(region);
      if (parsed && parsed.populatedCount > 0) {
        copies.push(parsed);
      }
    }
    if (copies.length > 0) break;
  }

  if (copies.length > 0) {
    copies.sort((a, b) => b.populatedCount - a.populatedCount);
    return buildW2Result(copies[0], copies, detectedYear, extractionMethod);
  }

  // Data-overlay W-2 grid fallback (IRS box artwork is vector/raster; text layer holds values only)
  const overlayCopies = parseW2DataOverlayGrid(pages);
  if (overlayCopies.length > 0) {
    return buildW2Result(overlayCopies[0], overlayCopies, detectedYear, extractionMethod);
  }

  // Fallback line-based regex parser for non-standard or OCR W-2 layouts
  const fullText = redactTaxPii(buildFullTextFromPages(pages));
  const findLineAmt = (pattern) => {
    const lines = fullText.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (pattern.test(lines[i])) {
        const same = parseBestCurrency(lines[i], { preferNonZero: false });
        if (same != null) return same;
        if (i + 1 < lines.length) {
          const next = parseBestCurrency(lines[i + 1], { preferNonZero: false });
          if (next != null) return next;
        }
      }
    }
    return null;
  };

  const fallback = {
    copyName: 'Line Fallback',
    populatedCount: 1,
    employerName: '',
    employeeName: '',
    box1: findLineAmt(/wages,?\s*tips,?\s*other|\bbox\s*1\b/i),
    box2: findLineAmt(/federal\s+income\s+tax\s+withheld|\bbox\s*2\b/i),
    box3: findLineAmt(/social\s+security\s+wages|\bbox\s*3\b/i),
    box4: findLineAmt(/social\s+security\s+tax|\bbox\s*4\b/i),
    box5: findLineAmt(/medicare\s+wages|\bbox\s*5\b/i),
    box6: findLineAmt(/medicare\s+tax\s+withheld|\bbox\s*6\b/i),
    box10: findLineAmt(/dependent\s+care\s+benefits/i),
    box16: findLineAmt(/state\s+wages/i),
    box17: findLineAmt(/state\s+income\s+tax/i),
    box19: findLineAmt(/local\s+income\s+tax/i),
    box12Items: [],
    box14Items: [],
  };

  return buildW2Result(fallback, [], detectedYear, extractionMethod);
}

function parse1098(pages, detectedYear, extractionMethod) {
  const fullText = redactTaxPii(buildFullTextFromPages(pages));
  const lines = fullText.split('\n');
  let interest = null;
  let propertyTax = null;
  let points = null;

  // Prefer spatial extraction on the form page (often bottom half of page 1)
  for (const page of pages) {
    const tokens = page.tokens || [];
    const bounds = { left: 0, right: page.pageWidth || 612, top: 0, bottom: page.pageHeight || 792 };
    const aInterest = findAnchor(tokens, /mortgage\s+interest\s+received/i);
    const aPrincipal = findAnchor(tokens, /outstanding\s+mortgage\s+principal/i);
    const aPoints = findAnchor(tokens, /points\s+paid\s+on\s+purchase/i);
    const aIns = findAnchor(tokens, /mortgage\s+insurance\s+premiums/i);
    const aRefund = findAnchor(tokens, /refund\s+of\s+overpaid\s+interest/i);
    const aOther = findAnchor(tokens, /^other$/i);
    const anchors = [aInterest, aPrincipal, aPoints, aIns, aRefund, aOther].filter(Boolean);

    if (aInterest) {
      const cell = readBoxBelowAnchor(tokens, anchors, aInterest, bounds, { extraTop: 3, maxDrop: 30, leftPad: 12 });
      const val = parseBestCurrency(cell.text, { preferNonZero: false });
      if (val != null) interest = val;
    }
    if (aPoints) {
      const cell = readBoxBelowAnchor(tokens, anchors, aPoints, bounds, { extraTop: 3, maxDrop: 24, leftPad: 12 });
      const val = parseBestCurrency(cell.text, { preferNonZero: true });
      if (val != null) points = val;
    }
    if (aOther) {
      const cell = readBoxBelowAnchor(tokens, anchors, aOther, bounds, { extraTop: 3, maxDrop: 35, leftPad: 14 });
      if (/tax|escrow/i.test(cell.text)) {
        const val = parseBestCurrency(cell.text, { preferNonZero: true });
        if (val != null) propertyTax = val;
      }
    }
    if (interest != null) break;
  }

  // Line fallback for escrow / property tax & mortgage interest
  for (let i = 0; i < lines.length; i++) {
    if (propertyTax == null && /escrow\s+tax|real\s+estate\s+tax|property\s+tax/i.test(lines[i])) {
      const val = parseBestCurrency(lines[i], { preferNonZero: true });
      if (val != null) propertyTax = val;
    }
    if (interest == null && /mortgage\s+interest\s+received/i.test(lines[i])) {
      const val = parseBestCurrency(`${lines[i]} ${lines[i + 1] || ''}`, { preferNonZero: true });
      if (val != null) interest = val;
    }
  }

  const fields = [];
  if (interest != null) {
    fields.push({
      key: 'box1_mortgage_interest',
      box: 'Box 1',
      label: 'Mortgage interest received',
      value: interest,
      editable: true,
      targetCategoryKey: 'mortgage_interest',
      targetFormRef: 'Schedule A Line 8a (→ Form 1040 Line 12)',
      section: 'deductions',
      informational: false,
    });
  }
  if (points != null && points > 0) {
    fields.push({
      key: 'box6_points',
      box: 'Box 6',
      label: 'Points paid on purchase of principal residence',
      value: points,
      editable: true,
      targetCategoryKey: 'mortgage_interest',
      targetFormRef: 'Schedule A Line 8a (Points)',
      section: 'deductions',
      informational: false,
    });
  }
  if (propertyTax != null && propertyTax > 0) {
    fields.push({
      key: 'box10_property_tax',
      box: 'Box 10',
      label: 'Real estate / escrow property taxes paid',
      value: propertyTax,
      editable: true,
      targetCategoryKey: 'property_tax',
      targetFormRef: 'Schedule A Line 5b (→ Line 5e SALT / Line 12)',
      section: 'deductions',
      informational: false,
    });
  }

  return {
    formType: '1098',
    formTitle: 'Form 1098 Mortgage Interest Statement',
    detectedYear,
    extractionMethod,
    confidence: interest != null ? 0.92 : 0.4,
    payerName: 'Mortgage Lender',
    recipientName: 'Borrower',
    fields,
    validationNotes: propertyTax ? ['Escrow property taxes detected in Box 10 (Other) and mapped to Schedule A Line 5b.'] : [],
    warnings: interest == null ? ['Could not automatically read Box 1 Mortgage Interest — enter manually before applying.'] : [],
  };
}

function parse1099MiscOrNec(formType, pages, detectedYear, extractionMethod) {
  let rents = null;
  let nonEmpComp = null;
  let otherIncome = null;
  let fedWithheld = null;

  for (const page of pages) {
    const tokens = page.tokens || [];
    const bounds = { left: 0, right: page.pageWidth || 612, top: 0, bottom: page.pageHeight || 792 };
    const aRents = findAnchor(tokens, /^rents$/i);
    const aRoyalties = findAnchor(tokens, /^royalties$/i);
    const aOther = findAnchor(tokens, /other\s+income/i);
    const aFed = findAnchor(tokens, /federal\s+income\s+tax\s+withheld/i);
    const aNec = findAnchor(tokens, /nonemployee\s+compensation/i);
    const anchors = [aRents, aRoyalties, aOther, aFed, aNec].filter(Boolean);

    if (aRents) {
      const c = readBoxBelowAnchor(tokens, anchors, aRents, bounds, { extraTop: 3, maxDrop: 30, leftPad: 12 });
      const v = parseBestCurrency(c.text, { preferNonZero: true });
      if (v != null) rents = v;
    }
    if (aNec) {
      const c = readBoxBelowAnchor(tokens, anchors, aNec, bounds, { extraTop: 3, maxDrop: 30, leftPad: 12 });
      const v = parseBestCurrency(c.text, { preferNonZero: true });
      if (v != null) nonEmpComp = v;
    }
    if (aOther) {
      const c = readBoxBelowAnchor(tokens, anchors, aOther, bounds, { extraTop: 3, maxDrop: 30, leftPad: 12 });
      const v = parseBestCurrency(c.text, { preferNonZero: true });
      if (v != null) otherIncome = v;
    }
    if (aFed) {
      const c = readBoxBelowAnchor(tokens, anchors, aFed, bounds, { extraTop: 3, maxDrop: 30, leftPad: 12 });
      const v = parseBestCurrency(c.text, { preferNonZero: true });
      if (v != null) fedWithheld = v;
    }
    if (rents != null || nonEmpComp != null) break;
  }

  const fields = [];
  if (rents != null) {
    fields.push({
      key: 'box1_rents',
      box: 'Box 1',
      label: 'Rents received',
      value: rents,
      editable: true,
      targetCategoryKey: 'rental_income',
      targetFormRef: 'Schedule E Line 3 / Line 26 (→ Sch 1 Line 5 → 1040 Line 8)',
      section: 'income',
      informational: false,
    });
  }
  if (nonEmpComp != null) {
    fields.push({
      key: 'box1_nec',
      box: formType === '1099-MISC' ? 'Box 7' : 'Box 1',
      label: 'Nonemployee compensation',
      value: nonEmpComp,
      editable: true,
      targetCategoryKey: 'schedule_c_gross',
      targetFormRef: 'Schedule C Line 1 (→ Sch 1, Sch SE, Form 8995 QBI)',
      section: 'income',
      informational: false,
    });
  }
  if (otherIncome != null && otherIncome > 0 && rents == null && nonEmpComp == null) {
    fields.push({
      key: 'box3_other',
      box: 'Box 3',
      label: 'Other income',
      value: otherIncome,
      editable: true,
      targetCategoryKey: 'schedule_c_gross',
      targetFormRef: 'Schedule 1 / Schedule C',
      section: 'income',
      informational: false,
    });
  }
  if (fedWithheld != null && fedWithheld > 0) {
    fields.push({
      key: 'box4_withholding',
      box: 'Box 4',
      label: 'Federal income tax withheld',
      value: fedWithheld,
      editable: true,
      targetCategoryKey: 'withholding_1099',
      targetFormRef: 'Form 1040 Line 25b (→ 25d, 33)',
      section: 'payments',
      informational: false,
    });
  }

  return {
    formType,
    formTitle: formType === '1099-NEC' ? 'Form 1099-NEC Nonemployee Compensation' : 'Form 1099-MISC Miscellaneous Information',
    detectedYear,
    extractionMethod,
    confidence: fields.length > 0 ? 0.9 : 0.35,
    payerName: 'Payer on Form 1099',
    recipientName: 'Recipient',
    fields,
    validationNotes: [],
    warnings: fields.length === 0 ? ['No numeric boxes detected automatically — enter amounts manually below.'] : [],
  };
}

function parse1099GenericFinancial(formType, pages, detectedYear, extractionMethod) {
  const fullText = redactTaxPii(buildFullTextFromPages(pages));
  const lines = fullText.split('\n');
  const findFirstAmt = (regex) => {
    for (let i = 0; i < lines.length; i++) {
      if (regex.test(lines[i])) {
        const v = parseBestCurrency(`${lines[i]} ${lines[i + 1] || ''}`, { preferNonZero: true });
        if (v != null) return v;
      }
    }
    return null;
  };

  const fields = [];
  if (formType === '1099-INT' || formType === '1099-CONSOLIDATED') {
    const intAmt = findFirstAmt(/interest\s+income|\b1\s+interest\s+income/i);
    if (intAmt != null) {
      fields.push({
        key: 'int_box1',
        box: '1099-INT Box 1',
        label: 'Taxable interest income',
        value: intAmt,
        editable: true,
        targetCategoryKey: 'taxable_interest',
        targetFormRef: 'Schedule B Part I → Form 1040 Line 2b',
        section: 'income',
        informational: false,
      });
    }
    const taxExemptInt = findFirstAmt(/tax-?exempt\s+interest/i);
    if (taxExemptInt != null) {
      fields.push({
        key: 'int_box8',
        box: '1099-INT Box 8',
        label: 'Tax-exempt interest',
        value: taxExemptInt,
        editable: true,
        targetCategoryKey: 'tax_exempt_interest',
        targetFormRef: 'Form 1040 Line 2a',
        section: 'income',
        informational: false,
      });
    }
  }

  if (formType === '1099-DIV' || formType === '1099-CONSOLIDATED') {
    const ordDiv = findFirstAmt(/total\s+ordinary\s+dividends|1a\s+total\s+ordinary/i);
    if (ordDiv != null) {
      fields.push({
        key: 'div_box1a',
        box: '1099-DIV Box 1a',
        label: 'Total ordinary dividends',
        value: ordDiv,
        editable: true,
        targetCategoryKey: 'ordinary_dividends',
        targetFormRef: 'Schedule B Part II → Form 1040 Line 3b',
        section: 'income',
        informational: false,
      });
    }
    const qualDiv = findFirstAmt(/qualified\s+dividends|1b\s+qualified/i);
    if (qualDiv != null) {
      fields.push({
        key: 'div_box1b',
        box: '1099-DIV Box 1b',
        label: 'Qualified dividends',
        value: qualDiv,
        editable: true,
        targetCategoryKey: 'qualified_dividends',
        targetFormRef: 'Form 1040 Line 3a',
        section: 'income',
        informational: false,
      });
    }
  }

  if (formType === '1099-B' || formType === '1099-CONSOLIDATED') {
    const netGain = findFirstAmt(/net\s+(?:realized\s+)?gain\s+or\s+\(?loss\)?|total\s+gain\/loss|realized\s+gain\/loss/i);
    if (netGain != null) {
      fields.push({
        key: 'b_net_gain',
        box: '1099-B',
        label: 'Net realized capital gain or (loss)',
        value: netGain,
        editable: true,
        targetCategoryKey: 'capital_gains',
        targetFormRef: 'Form 8949 / Schedule D → Form 1040 Line 7',
        section: 'income',
        informational: false,
      });
    }
  }

  if (formType === '1099-R') {
    const taxableDist = findFirstAmt(/2a\s+taxable\s+amount|taxable\s+amount/i) ?? findFirstAmt(/1\s+gross\s+distribution|gross\s+distribution/i);
    if (taxableDist != null) {
      fields.push({
        key: 'r_taxable',
        box: 'Box 2a',
        label: 'Taxable IRA / pension distribution',
        value: taxableDist,
        editable: true,
        targetCategoryKey: 'ira_distributions',
        targetFormRef: 'Form 1040 Line 4b',
        section: 'income',
        informational: false,
      });
    }
  }

  if (formType === '5498') {
    const sepAmt = findFirstAmt(/8\s+sep\s+contributions|sep\s+contributions/i);
    if (sepAmt != null) {
      fields.push({
        key: '5498_sep',
        box: 'Box 8',
        label: 'SEP-IRA contributions',
        value: sepAmt,
        editable: true,
        targetCategoryKey: 'sep_ira',
        targetFormRef: 'Schedule 1 Line 16 (→ Form 1040 Line 10)',
        section: 'deductions',
        informational: false,
      });
    }
  }

  if (formType === '5498-SA') {
    const hsaAmt = findFirstAmt(/2\s+total\s+contributions|total\s+contributions\s+made/i);
    if (hsaAmt != null) {
      fields.push({
        key: '5498sa_hsa',
        box: 'Box 2',
        label: 'HSA contributions',
        value: hsaAmt,
        editable: true,
        targetCategoryKey: 'hsa_deduction',
        targetFormRef: 'Form 8889 → Schedule 1 Line 13 (→ 1040 Line 10)',
        section: 'deductions',
        informational: false,
      });
    }
  }

  const fedWithheld = findFirstAmt(/federal\s+income\s+tax\s+withheld/i);
  if (fedWithheld != null && fedWithheld > 0) {
    fields.push({
      key: '1099_withholding',
      box: 'Box 4',
      label: 'Federal income tax withheld',
      value: fedWithheld,
      editable: true,
      targetCategoryKey: 'withholding_1099',
      targetFormRef: 'Form 1040 Line 25b (→ 25d, 33)',
      section: 'payments',
      informational: false,
    });
  }

  const foreignTax = findFirstAmt(/foreign\s+tax\s+paid/i);
  if (foreignTax != null && foreignTax > 0) {
    fields.push({
      key: 'foreign_tax_paid',
      box: 'Foreign Tax',
      label: 'Foreign tax paid',
      value: foreignTax,
      editable: true,
      targetCategoryKey: 'foreign_tax_credit',
      targetFormRef: 'Schedule 3 Line 1 / Form 1116 (→ 1040 Line 20)',
      section: 'tax_credits',
      informational: false,
    });
  }

  return {
    formType,
    formTitle: `Form ${formType}`,
    detectedYear,
    extractionMethod,
    confidence: fields.length > 0 ? 0.8 : 0.3,
    payerName: 'Financial Institution / Issuer',
    recipientName: 'Taxpayer',
    fields,
    validationNotes: [],
    warnings: fields.length === 0 ? ['No standard summary boxes detected — you can add values manually in the modal.'] : [],
  };
}

/**
 * Main pure entry point: takes tokenized pages and returns PII-safe structured tax extraction.
 */
export function extractTaxDocumentFromTokenPages(pages = [], { fileName = '', extractionMethod = 'pdf_text' } = {}) {
  const fullText = buildFullTextFromPages(pages);
  let formType = detectTaxFormType(fullText, fileName);
  const detectedYear = detectTaxYear(pages, fileName);

  // If filename/headers didn't reveal form type, check data-overlay W-2 FICA signature
  if (formType === 'UNKNOWN') {
    const overlayCopies = parseW2DataOverlayGrid(pages);
    if (overlayCopies.length > 0) {
      formType = 'W-2';
    }
  }

  if (formType === 'W-2') {
    return parseW2(pages, fileName, detectedYear, extractionMethod);
  }
  if (formType === '1098') {
    return parse1098(pages, detectedYear, extractionMethod);
  }
  if (formType === '1099-NEC' || formType === '1099-MISC') {
    return parse1099MiscOrNec(formType, pages, detectedYear, extractionMethod);
  }
  if (['1099-INT', '1099-DIV', '1099-B', '1099-CONSOLIDATED', '1099-R', '5498', '5498-SA'].includes(formType)) {
    return parse1099GenericFinancial(formType, pages, detectedYear, extractionMethod);
  }

  return {
    formType: 'UNKNOWN',
    formTitle: fileName || 'Tax Document',
    detectedYear,
    extractionMethod,
    confidence: 0.2,
    payerName: 'Uploaded Document',
    recipientName: 'Taxpayer',
    fields: [],
    validationNotes: [],
    warnings: ['Unrecognized tax form layout. You can still attach this PDF or pick a form template manually.'],
  };
}
