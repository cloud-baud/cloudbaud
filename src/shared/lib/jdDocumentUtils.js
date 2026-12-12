export function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeDocumentHtml(rawHtml) {
  const input = String(rawHtml || '').trim();
  if (!input) return '';

  if (typeof DOMParser === 'undefined') {
    return input
      .replace(/<\s*(script|style|iframe|object|embed|form)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
      .replace(/<\s*(script|style|iframe|object|embed|form)\b[^>]*\/?\s*>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
  }

  const doc = new DOMParser().parseFromString(input, 'text/html');
  const forbidden = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'link', 'meta', 'base'];
  for (const tag of forbidden) {
    for (const el of doc.querySelectorAll(tag)) {
      el.remove();
    }
  }
  for (const el of doc.querySelectorAll('*')) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = String(attr.value || '').trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if ((name === 'href' || name === 'src' || name === 'xlink:href') && val.startsWith('javascript:')) {
        el.removeAttribute(attr.name);
      }
    }
  }
  return doc.body ? doc.body.innerHTML : '';
}

function inlineMdToHtml(raw) {
  let out = escapeHtml(raw);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  return out;
}

export function markdownToHtml(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inUl = false;
  let inOl = false;
  let inPre = false;
  let preLines = [];
  let paraLines = [];

  const flushPara = () => {
    if (paraLines.length === 0) return;
    out.push(`<p>${inlineMdToHtml(paraLines.join(' '))}</p>`);
    paraLines = [];
  };
  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      flushPara();
      closeLists();
      if (inPre) {
        out.push(`<pre><code>${escapeHtml(preLines.join('\n'))}</code></pre>`);
        preLines = [];
        inPre = false;
      } else {
        inPre = true;
      }
      continue;
    }
    if (inPre) {
      preLines.push(rawLine);
      continue;
    }

    if (!trimmed) {
      flushPara();
      closeLists();
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      flushPara();
      closeLists();
      out.push('<hr />');
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushPara();
      closeLists();
      const level = headingMatch[1].length;
      out.push(`<h${level}>${inlineMdToHtml(headingMatch[2])}</h${level}>`);
      continue;
    }

    const quoteMatch = trimmed.match(/^>\s+(.+)$/);
    if (quoteMatch) {
      flushPara();
      closeLists();
      out.push(`<blockquote><p>${inlineMdToHtml(quoteMatch[1])}</p></blockquote>`);
      continue;
    }

    const ulMatch = trimmed.match(/^(?:[-*+•▪◦])\s+(.+)$/);
    if (ulMatch) {
      flushPara();
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul>');
        inUl = true;
      }
      out.push(`<li>${inlineMdToHtml(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      flushPara();
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol>');
        inOl = true;
      }
      out.push(`<li>${inlineMdToHtml(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    paraLines.push(trimmed);
  }

  flushPara();
  closeLists();
  if (inPre && preLines.length > 0) {
    out.push(`<pre><code>${escapeHtml(preLines.join('\n'))}</code></pre>`);
  }

  return sanitizeDocumentHtml(out.join('\n'));
}

export function plainTextToHtml(text) {
  return markdownToHtml(text);
}

function serializeChildrenMarkdown(node) {
  let out = '';
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) {
      out += child.textContent || '';
      continue;
    }
    if (child.nodeType !== 1) continue;
    const tag = child.tagName.toLowerCase();
    const inner = serializeChildrenMarkdown(child);
    if (tag === 'strong' || tag === 'b') {
      const t = inner.trim();
      out += t ? `**${t}**` : '';
    } else if (tag === 'em' || tag === 'i') {
      const t = inner.trim();
      out += t ? `*${t}*` : '';
    } else if (tag === 'code' && child.parentElement?.tagName.toLowerCase() !== 'pre') {
      out += `\`${inner}\``;
    } else if (tag === 'a') {
      const href = child.getAttribute('href') || '';
      out += href ? `[${inner.trim() || href}](${href})` : inner;
    } else if (tag === 'br') {
      out += '\n';
    } else {
      out += inner;
    }
  }
  return out;
}

export function htmlToMarkdown(html) {
  const safe = sanitizeDocumentHtml(html);
  if (!safe) return '';
  if (typeof DOMParser === 'undefined') {
    return safe.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  const doc = new DOMParser().parseFromString(safe, 'text/html');
  const blocks = [];

  const walkBlock = (el) => {
    const tag = el.tagName?.toLowerCase();
    if (!tag) return;
    if (tag === 'h1') {
      const t = serializeChildrenMarkdown(el).trim();
      if (t) blocks.push(`# ${t}`);
    } else if (tag === 'h2') {
      const t = serializeChildrenMarkdown(el).trim();
      if (t) blocks.push(`## ${t}`);
    } else if (tag === 'h3' || tag === 'h4') {
      const t = serializeChildrenMarkdown(el).trim();
      if (t) blocks.push(`### ${t}`);
    } else if (tag === 'ul') {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li) => `- ${serializeChildrenMarkdown(li).trim()}`)
        .filter((s) => s !== '- ');
      if (items.length) blocks.push(items.join('\n'));
    } else if (tag === 'ol') {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li, idx) => `${idx + 1}. ${serializeChildrenMarkdown(li).trim()}`);
      if (items.length) blocks.push(items.join('\n'));
    } else if (tag === 'blockquote') {
      const t = serializeChildrenMarkdown(el).trim();
      if (t) {
        blocks.push(
          t
            .split('\n')
            .map((l) => `> ${l}`)
            .join('\n')
        );
      }
    } else if (tag === 'pre') {
      const t = (el.textContent || '').trim();
      if (t) blocks.push(`\`\`\`\n${t}\n\`\`\``);
    } else if (tag === 'hr') {
      blocks.push('---');
    } else if (tag === 'p' || tag === 'div') {
      const hasNestedBlocks = Array.from(el.children).some((c) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'blockquote', 'pre', 'hr'].includes(c.tagName.toLowerCase())
      );
      if (hasNestedBlocks) {
        for (const c of Array.from(el.children)) walkBlock(c);
      } else {
        const t = serializeChildrenMarkdown(el).trim();
        if (t) blocks.push(t);
      }
    } else {
      const t = serializeChildrenMarkdown(el).trim();
      if (t) blocks.push(t);
    }
  };

  for (const child of Array.from(doc.body.childNodes)) {
    if (child.nodeType === 3) {
      const t = (child.textContent || '').trim();
      if (t) blocks.push(t);
    } else if (child.nodeType === 1) {
      walkBlock(child);
    }
  }

  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function htmlToPlainText(html) {
  const safe = sanitizeDocumentHtml(html);
  if (!safe) return '';
  if (typeof DOMParser === 'undefined') {
    return safe.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  const doc = new DOMParser().parseFromString(safe, 'text/html');
  const blocks = [];

  const extractInline = (node) => {
    let out = '';
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) {
        out += child.textContent || '';
      } else if (child.nodeType === 1) {
        if (child.tagName.toLowerCase() === 'br') out += '\n';
        else out += extractInline(child);
      }
    }
    return out;
  };

  const walk = (el) => {
    const tag = el.tagName?.toLowerCase();
    if (!tag) return;
    if (tag === 'ul') {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li) => `• ${extractInline(li).trim()}`)
        .filter((s) => s !== '• ');
      if (items.length) blocks.push(items.join('\n'));
    } else if (tag === 'ol') {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li, idx) => `${idx + 1}. ${extractInline(li).trim()}`);
      if (items.length) blocks.push(items.join('\n'));
    } else if (tag === 'div' || tag === 'section' || tag === 'article') {
      const hasBlocks = Array.from(el.children).some((c) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'blockquote', 'pre'].includes(c.tagName.toLowerCase())
      );
      if (hasBlocks) {
        for (const c of Array.from(el.children)) walk(c);
      } else {
        const t = extractInline(el).trim();
        if (t) blocks.push(t);
      }
    } else {
      const t = extractInline(el).trim();
      if (t) blocks.push(t);
    }
  };

  for (const child of Array.from(doc.body.childNodes)) {
    if (child.nodeType === 3) {
      const t = (child.textContent || '').trim();
      if (t) blocks.push(t);
    } else if (child.nodeType === 1) {
      walk(child);
    }
  }

  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function buildPrintableWordHtml({ title, company, department, filename, uploadedAtLabel, bodyHtml, fontFamily = '' }) {
  const safeBody = sanitizeDocumentHtml(bodyHtml) || '<p></p>';
  const subtitleParts = [company, department].filter(Boolean);
  const metaParts = [filename ? `Source: ${filename}` : '', uploadedAtLabel].filter(Boolean);
  const safeFont = String(fontFamily || '').replace(/[^a-zA-Z0-9 -]/g, '').trim();
  const bodyFont = safeFont ? `'${safeFont}', Arial, 'Segoe UI', sans-serif` : "'Calibri', 'Segoe UI', Arial, sans-serif";
  return `<!doctype html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title || 'Job Description')}</title>
  <style>
    @page { size: letter; margin: 0.85in; }
    body { font-family: ${bodyFont}; color: #111827; font-size: 11pt; line-height: 1.5; margin: 0; padding: 24px 32px; }
    .doc-header { border-bottom: 2px solid #1e293b; padding-bottom: 10px; margin-bottom: 16px; }
    .doc-kicker { font-size: 9.5pt; font-weight: 700; color: #0369a1; margin-bottom: 4px; }
    .doc-title { font-size: 18pt; font-weight: 700; margin: 0 0 4px 0; color: #0f172a; }
    .doc-meta { font-size: 9pt; color: #475569; }
    h1 { font-size: 15pt; font-weight: 700; margin: 16px 0 6px; color: #0f172a; }
    h2 { font-size: 13pt; font-weight: 700; margin: 14px 0 6px; color: #0f172a; }
    h3 { font-size: 11.5pt; font-weight: 700; margin: 12px 0 4px; color: #1e293b; }
    p { margin: 0 0 8px 0; }
    ul, ol { margin: 4px 0 10px 20px; padding: 0; }
    li { margin-bottom: 4px; }
    blockquote { border-left: 3px solid #94a3b8; margin: 8px 0; padding: 4px 12px; color: #334155; }
    pre, code { font-family: Consolas, monospace; font-size: 9.5pt; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; }
  </style>
</head>
<body>
  <div class="doc-header">
    ${subtitleParts.length ? `<div class="doc-kicker">${escapeHtml(subtitleParts.join(' • '))}</div>` : ''}
    <h1 class="doc-title">${escapeHtml(title || 'Job Description')}</h1>
    ${metaParts.length ? `<div class="doc-meta">${escapeHtml(metaParts.join(' • '))}</div>` : ''}
  </div>
  <div>${safeBody}</div>
</body>
</html>`;
}

export function downloadBlobFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function slugFileBase(name) {
  return String(name || 'job-description')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'job-description';
}

export function exportDocumentAsWord({ baseName, title, company, department, filename, uploadedAtLabel, bodyHtml, fontFamily = '' }) {
  const html = buildPrintableWordHtml({ title, company, department, filename, uploadedAtLabel, bodyHtml, fontFamily });
  downloadBlobFile(`${slugFileBase(baseName)}.doc`, `\ufeff${html}`, 'application/msword;charset=utf-8');
}

export function exportDocumentAsPdfPrint({ title, company, department, filename, uploadedAtLabel, bodyHtml, fontFamily = '' }) {
  const html = buildPrintableWordHtml({ title, company, department, filename, uploadedAtLabel, bodyHtml, fontFamily });
  const win = window.open('', '_blank', 'width=920,height=780');
  if (!win) {
    window.print();
    return;
  }
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 180);
}

export function exportDocumentAsMarkdown(baseName, markdown) {
  downloadBlobFile(`${slugFileBase(baseName)}.md`, String(markdown || ''), 'text/markdown;charset=utf-8');
}

export function exportDocumentAsHtml(baseName, title, bodyHtml, fontFamily = '') {
  const html = buildPrintableWordHtml({ title, bodyHtml, fontFamily });
  downloadBlobFile(`${slugFileBase(baseName)}.html`, html, 'text/html;charset=utf-8');
}

export function exportDocumentAsText(baseName, plainText) {
  downloadBlobFile(`${slugFileBase(baseName)}.txt`, String(plainText || ''), 'text/plain;charset=utf-8');
}
