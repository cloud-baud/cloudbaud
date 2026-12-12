import {
  escapeHtml,
  htmlToMarkdown,
  htmlToPlainText,
  markdownToHtml,
  plainTextToHtml,
  sanitizeDocumentHtml,
} from './jdDocumentUtils.js';

export const JD_ACCEPTED_EXTENSIONS = '.pdf,.docx,.txt,.md,.rtf,.html,.htm,.png,.jpg,.jpeg,.webp';
export const MAX_JD_FILE_BYTES = Math.floor(4.5 * 1024 * 1024);

function getExtension(filename) {
  const parts = String(filename || '').toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : '';
}

function cleanText(raw) {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function withTimeout(promise, ms, label = 'Operation') {
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`));
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timerId);
  });
}

function stripRtf(rtfText) {
  let out = String(rtfText || '');
  out = out.replace(/\{\\\*\\[^}]*\}/g, ' ');
  out = out.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict|object)[^}]*\}/gi, ' ');
  out = out.replace(/\\par\b|\\line\b/gi, '\n');
  out = out.replace(/\\tab\b/gi, '\t');
  out = out.replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  out = out.replace(/\\u(-?\d+)\??/g, (_, code) => {
    const n = Number(code);
    return Number.isFinite(n) ? String.fromCharCode(n < 0 ? n + 65536 : n) : '';
  });
  out = out.replace(/\\[a-zA-Z]+-?\d* ?/g, '');
  out = out.replace(/[{}]/g, '');
  return cleanText(out);
}

function stripHtmlBody(htmlText) {
  const safeHtml = sanitizeDocumentHtml(htmlText);
  return {
    html: safeHtml,
    text: htmlToPlainText(safeHtml),
    markdown: htmlToMarkdown(safeHtml),
  };
}

async function inflateRawBytes(compressed) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is unavailable in this browser.');
  }
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

function locateZipEntry(bytes, targetName) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const wanted = String(targetName || '').toLowerCase();

  const minOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return null;

  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cursor = cdOffset;

  for (let idx = 0; idx < totalEntries && cursor + 46 <= bytes.length; idx += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    if (name.toLowerCase() === wanted) {
      return { compressionMethod, compressedSize, localHeaderOffset };
    }
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

function isWordFlagEnabled(rPrEl, localName) {
  if (!rPrEl) return false;
  const match = Array.from(rPrEl.getElementsByTagName('*')).find((el) => el.localName === localName);
  if (!match) return false;
  const val = match.getAttribute('w:val') ?? match.getAttribute('val');
  return val === null || !['0', 'false', 'none'].includes(String(val).toLowerCase());
}

function parseDocxXmlFallback(xmlText) {
  const htmlBlocks = [];
  const textLines = [];
  const mdLines = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      htmlBlocks.push('</ul>');
      inList = false;
    }
  };

  const pMatches = xmlText.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
  for (const pXml of pMatches) {
    const styleMatch = pXml.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i);
    const styleVal = (styleMatch?.[1] || '').toLowerCase();
    const isList = /<w:numPr\b/i.test(pXml) || /list/i.test(styleVal);

    let pHtml = '';
    let pText = '';
    let pMd = '';
    const rMatches = pXml.match(/<w:r\b[\s\S]*?<\/w:r>/g) || [];
    for (const rXml of rMatches) {
      const tMatches = rXml.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) || [];
      const runText = tMatches
        .map((t) =>
          t
            .replace(/<w:t\b[^>]*>/i, '')
            .replace(/<\/w:t>/i, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
        )
        .join('');
      if (!runText) continue;
      const bold = /<w:b\b(?![^>]*w:val="(?:0|false)")/i.test(rXml);
      const italic = /<w:i\b(?![^>]*w:val="(?:0|false)")/i.test(rXml);
      const underline = /<w:u\b(?![^>]*w:val="(?:none|0|false)")/i.test(rXml);
      let chunkHtml = escapeHtml(runText);
      let chunkMd = runText;
      if (underline) chunkHtml = `<u>${chunkHtml}</u>`;
      if (italic) {
        chunkHtml = `<em>${chunkHtml}</em>`;
        chunkMd = `*${chunkMd}*`;
      }
      if (bold) {
        chunkHtml = `<strong>${chunkHtml}</strong>`;
        chunkMd = `**${chunkMd}**`;
      }
      pHtml += chunkHtml;
      pText += runText;
      pMd += chunkMd;
    }

    const trimmedText = pText.trim();
    if (!trimmedText) continue;

    if (isList) {
      if (!inList) {
        htmlBlocks.push('<ul>');
        inList = true;
      }
      htmlBlocks.push(`<li>${pHtml.trim()}</li>`);
      textLines.push(`• ${trimmedText}`);
      mdLines.push(`- ${pMd.trim()}`);
    } else {
      closeList();
      if (styleVal === 'title' || styleVal.startsWith('heading1')) {
        htmlBlocks.push(`<h1>${pHtml.trim()}</h1>`);
        textLines.push(trimmedText);
        mdLines.push(`# ${pMd.trim()}`);
      } else if (styleVal.startsWith('heading2')) {
        htmlBlocks.push(`<h2>${pHtml.trim()}</h2>`);
        textLines.push(trimmedText);
        mdLines.push(`## ${pMd.trim()}`);
      } else if (styleVal.startsWith('heading') || styleVal === 'subtitle') {
        htmlBlocks.push(`<h3>${pHtml.trim()}</h3>`);
        textLines.push(trimmedText);
        mdLines.push(`### ${pMd.trim()}`);
      } else {
        htmlBlocks.push(`<p>${pHtml.trim()}</p>`);
        textLines.push(trimmedText);
        mdLines.push(pMd.trim());
      }
    }
  }
  closeList();
  return {
    text: cleanText(textLines.join('\n')),
    html: sanitizeDocumentHtml(htmlBlocks.join('\n')),
    markdown: cleanText(mdLines.join('\n\n')),
  };
}

async function readZipEntryText(bytes, targetName) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entry = locateZipEntry(bytes, targetName);
  if (!entry) return '';

  const lh = entry.localHeaderOffset;
  if (lh + 30 > bytes.length || view.getUint32(lh, true) !== 0x04034b50) {
    return '';
  }
  const localNameLen = view.getUint16(lh + 26, true);
  const localExtraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + localNameLen + localExtraLen;
  const compressedSlice = bytes.subarray(dataStart, dataStart + entry.compressedSize);

  let xmlBytes;
  if (entry.compressionMethod === 0) {
    xmlBytes = compressedSlice;
  } else if (entry.compressionMethod === 8) {
    xmlBytes = await inflateRawBytes(compressedSlice);
  } else {
    return '';
  }
  return new TextDecoder('utf-8').decode(xmlBytes);
}

function sanitizeFontName(raw) {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9 -]/g, '')
    .trim()
    .slice(0, 60);
}

function extractDocxFontFamily({ documentXml = '', stylesXml = '', themeXml = '' }) {
  const minorMatch = themeXml.match(/<a:minorFont>[\s\S]*?<a:latin\b[^>]*typeface="([^"]+)"/i);
  const majorMatch = themeXml.match(/<a:majorFont>[\s\S]*?<a:latin\b[^>]*typeface="([^"]+)"/i);
  const minorFont = sanitizeFontName(minorMatch?.[1] || '');
  const majorFont = sanitizeFontName(majorMatch?.[1] || '');

  const resolveThemeRef = (themeAttr, explicitAttr) => {
    const t = String(themeAttr || '').toLowerCase();
    if (t.includes('minor')) return minorFont;
    if (t.includes('major')) return majorFont;
    return sanitizeFontName(explicitAttr || '');
  };

  // 1. Check Normal paragraph style in word/styles.xml
  const normalBlock = stylesXml.match(/<w:style\b[^>]*w:styleId="Normal"[^>]*>[\s\S]*?<\/w:style>/i)?.[0] || '';
  const normalRFonts = normalBlock.match(/<w:rFonts\b([^>]+)>/i)?.[1] || '';
  if (normalRFonts) {
    const themeAttr = normalRFonts.match(/w:(?:asciiTheme|hAnsiTheme)="([^"]+)"/i)?.[1];
    const explicitAttr = normalRFonts.match(/w:(?:ascii|hAnsi)="([^"]+)"/i)?.[1];
    const resolved = resolveThemeRef(themeAttr, explicitAttr);
    if (resolved) return resolved;
  }

  // 2. Check BodyText / explicit document run fonts before falling back to docDefaults or minorFont
  const bodyBlock = stylesXml.match(/<w:style\b[^>]*w:styleId="BodyText"[^>]*>[\s\S]*?<\/w:style>/i)?.[0] || '';
  const bodyRFonts = bodyBlock.match(/<w:rFonts\b([^>]+)>/i)?.[1] || '';
  if (bodyRFonts) {
    const themeAttr = bodyRFonts.match(/w:(?:asciiTheme|hAnsiTheme)="([^"]+)"/i)?.[1];
    const explicitAttr = bodyRFonts.match(/w:(?:ascii|hAnsi)="([^"]+)"/i)?.[1];
    const resolved = resolveThemeRef(themeAttr, explicitAttr);
    if (resolved) return resolved;
  }

  const docRunRFonts = documentXml.match(/<w:rFonts\b([^>]+)>/i)?.[1] || '';
  if (docRunRFonts) {
    const themeAttr = docRunRFonts.match(/w:(?:asciiTheme|hAnsiTheme)="([^"]+)"/i)?.[1];
    const explicitAttr = docRunRFonts.match(/w:(?:ascii|hAnsi)="([^"]+)"/i)?.[1];
    const resolved = resolveThemeRef(themeAttr, explicitAttr);
    if (resolved) return resolved;
  }

  if (minorFont) return minorFont;

  const docDefaultsBlock = stylesXml.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/i)?.[0] || '';
  const defRFonts = docDefaultsBlock.match(/<w:rFonts\b([^>]+)>/i)?.[1] || '';
  if (defRFonts) {
    const explicitAttr = defRFonts.match(/w:(?:ascii|hAnsi)="([^"]+)"/i)?.[1];
    const resolved = sanitizeFontName(explicitAttr || '');
    if (resolved) return resolved;
  }

  return '';
}

export async function extractRichDocxFromArrayBuffer(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const [xmlText, stylesXml, themeXml] = await Promise.all([
    readZipEntryText(bytes, 'word/document.xml'),
    readZipEntryText(bytes, 'word/styles.xml'),
    readZipEntryText(bytes, 'word/theme/theme1.xml'),
  ]);
  if (!xmlText) return { text: '', html: '', markdown: '', fontFamily: '' };

  const fontFamily = extractDocxFontFamily({ documentXml: xmlText, stylesXml, themeXml });
  if (typeof DOMParser === 'undefined') {
    return { ...parseDocxXmlFallback(xmlText), fontFamily };
  }

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const paragraphs = Array.from(doc.getElementsByTagName('*')).filter((el) => el.localName === 'p');
  if (paragraphs.length === 0) {
    const fallbackText = cleanText(doc.documentElement?.textContent || '');
    return {
      text: fallbackText,
      html: plainTextToHtml(fallbackText),
      markdown: fallbackText,
      fontFamily,
    };
  }

  const htmlBlocks = [];
  const textLines = [];
  const mdLines = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      htmlBlocks.push('</ul>');
      inList = false;
    }
  };

  for (const p of paragraphs) {
    const pPr = Array.from(p.children).find((el) => el.localName === 'pPr');
    const pStyleEl = pPr ? Array.from(pPr.children).find((el) => el.localName === 'pStyle') : null;
    const styleVal = String(pStyleEl?.getAttribute('w:val') || pStyleEl?.getAttribute('val') || '').toLowerCase();
    const hasNumPr = Boolean(pPr && Array.from(pPr.children).find((el) => el.localName === 'numPr'));
    const isListItem = hasNumPr || /list/.test(styleVal);

    let pHtml = '';
    let pText = '';
    let pMd = '';

    const runs = Array.from(p.getElementsByTagName('*')).filter((el) => el.localName === 'r');
    for (const r of runs) {
      const rPr = Array.from(r.children).find((el) => el.localName === 'rPr');
      const bold = isWordFlagEnabled(rPr, 'b');
      const italic = isWordFlagEnabled(rPr, 'i');
      const underline = isWordFlagEnabled(rPr, 'u');

      let runText = '';
      for (const node of Array.from(r.children)) {
        if (node.localName === 't' || node.localName === 'delText') {
          runText += node.textContent || '';
        } else if (node.localName === 'tab') {
          runText += '\t';
        } else if (node.localName === 'br' || node.localName === 'cr') {
          runText += '\n';
        }
      }
      if (!runText) continue;

      let chunkHtml = escapeHtml(runText).replace(/\n/g, '<br />');
      let chunkMd = runText;
      if (underline) chunkHtml = `<u>${chunkHtml}</u>`;
      if (italic) {
        chunkHtml = `<em>${chunkHtml}</em>`;
        chunkMd = `*${chunkMd}*`;
      }
      if (bold) {
        chunkHtml = `<strong>${chunkHtml}</strong>`;
        chunkMd = `**${chunkMd}**`;
      }
      pHtml += chunkHtml;
      pText += runText;
      pMd += chunkMd;
    }

    const trimmedText = pText.trim();
    if (!trimmedText) continue;

    if (isListItem) {
      if (!inList) {
        htmlBlocks.push('<ul>');
        inList = true;
      }
      htmlBlocks.push(`<li>${pHtml.trim()}</li>`);
      textLines.push(`• ${trimmedText}`);
      mdLines.push(`- ${pMd.trim()}`);
    } else {
      closeList();
      if (styleVal === 'title' || styleVal.startsWith('heading1')) {
        htmlBlocks.push(`<h1>${pHtml.trim()}</h1>`);
        textLines.push(trimmedText);
        mdLines.push(`# ${pMd.trim()}`);
      } else if (styleVal.startsWith('heading2')) {
        htmlBlocks.push(`<h2>${pHtml.trim()}</h2>`);
        textLines.push(trimmedText);
        mdLines.push(`## ${pMd.trim()}`);
      } else if (styleVal.startsWith('heading') || styleVal === 'subtitle') {
        htmlBlocks.push(`<h3>${pHtml.trim()}</h3>`);
        textLines.push(trimmedText);
        mdLines.push(`### ${pMd.trim()}`);
      } else {
        htmlBlocks.push(`<p>${pHtml.trim()}</p>`);
        textLines.push(trimmedText);
        mdLines.push(pMd.trim());
      }
    }
  }

  closeList();

  return {
    text: cleanText(textLines.join('\n')),
    html: sanitizeDocumentHtml(htmlBlocks.join('\n')),
    markdown: cleanText(mdLines.join('\n\n')),
    fontFamily,
  };
}

export async function extractTextFromDocxArrayBuffer(arrayBuffer) {
  const rich = await extractRichDocxFromArrayBuffer(arrayBuffer);
  return rich.text;
}

async function extractDigitalTextFromPdf(file) {
  const [pdfjsLib, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map((item) => `${item.str} `).join('').trim();
    if (pageText) pages.push(pageText);
  }
  return cleanText(pages.join('\n\n'));
}

export async function extractRichJdFromFile(file) {
  if (!file) return { text: '', html: '', markdown: '', format: 'text', fontFamily: '' };
  const ext = getExtension(file.name);
  const mime = String(file.type || '').toLowerCase();

  if (ext === 'pdf' || mime === 'application/pdf') {
    const text = await withTimeout(extractDigitalTextFromPdf(file), 10000, 'PDF text extraction').catch(() => '');
    return {
      text,
      html: plainTextToHtml(text),
      markdown: text,
      format: 'pdf',
      fontFamily: '',
    };
  }

  if (
    ext === 'docx' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return withTimeout(
      file.arrayBuffer().then((ab) => extractRichDocxFromArrayBuffer(ab)),
      10000,
      'DOCX text extraction'
    )
      .then((res) => ({ ...res, format: 'word' }))
      .catch(() => ({ text: '', html: '', markdown: '', format: 'word', fontFamily: '' }));
  }

  if (ext === 'html' || ext === 'htm' || mime === 'text/html') {
    const raw = await file.text();
    const parsed = stripHtmlBody(raw);
    return { ...parsed, format: 'html', fontFamily: '' };
  }

  if (ext === 'md' || mime === 'text/markdown') {
    const md = cleanText(await file.text());
    return {
      text: md,
      html: markdownToHtml(md),
      markdown: md,
      format: 'markdown',
      fontFamily: '',
    };
  }

  if (ext === 'txt' || ext === 'csv' || ext === 'json' || mime === 'text/plain') {
    const text = cleanText(await file.text());
    return {
      text,
      html: plainTextToHtml(text),
      markdown: text,
      format: 'text',
      fontFamily: '',
    };
  }

  if (ext === 'rtf' || mime === 'application/rtf' || mime === 'text/rtf') {
    const text = stripRtf(await file.text());
    return {
      text,
      html: plainTextToHtml(text),
      markdown: text,
      format: 'word',
      fontFamily: '',
    };
  }

  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext) || mime.startsWith('image/')) {
    const text = await withTimeout(
      import('tesseract.js').then(({ default: Tesseract }) => Tesseract.recognize(file, 'eng')),
      15000,
      'Image OCR'
    )
      .then((res) => cleanText(res?.data?.text || ''))
      .catch(() => '');
    return {
      text,
      html: plainTextToHtml(text),
      markdown: text,
      format: 'image',
      fontFamily: '',
    };
  }

  return { text: '', html: '', markdown: '', format: 'text', fontFamily: '' };
}

export async function extractTextFromJdFile(file) {
  const rich = await extractRichJdFromFile(file);
  return rich.text;
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx === -1 ? result : result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}
