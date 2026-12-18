// Serverless OOXML .pptx patcher & Microsoft Graph SharePoint sync endpoint for CloudBaud
// Supports:
//   GET  /api/pptx-sync/status
//   POST /api/pptx-sync/pull
//   POST /api/pptx-sync/push
//   POST /api/pptx-edit
//   POST /api/pptx-download

import JSZip from 'jszip';

const DEFAULT_PPTX_PATH = '/decks/sc-it-alignment-briefing/Seattle-Technical-BYOC-Bootcamps-IT-Alignment-Briefing.pptx';
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlAttr(str) {
  return String(str ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function getAttr(tagOpen, attrName) {
  const escapedName = attrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = tagOpen.match(new RegExp(`(?:^|\\s)${escapedName}\\s*=\\s*"([^"]*)"`));
  return m ? decodeXmlAttr(m[1]) : '';
}

function encodeGraphShareId(sharingUrl) {
  const b64 = Buffer.from(String(sharingUrl || ''), 'utf8').toString('base64');
  return 'u!' + b64.replace(/=+$/g, '').replace(/\//g, '_').replace(/\+/g, '-');
}

/**
 * Find exact [start, end] span of an XML tag starting at openIdx, respecting nesting & self-closing tags.
 */
function findBalancedElementEnd(xml, tagName, openIdx) {
  const gt = xml.indexOf('>', openIdx);
  if (gt < 0) return -1;
  if (xml[gt - 1] === '/') return gt + 1;

  const openPrefix = `<${tagName}`;
  const closeTag = `</${tagName}>`;
  let depth = 1;
  let cursor = gt + 1;

  while (depth > 0 && cursor < xml.length) {
    const nextOpen = xml.indexOf(openPrefix, cursor);
    const nextClose = xml.indexOf(closeTag, cursor);
    if (nextClose < 0) return -1;

    if (nextOpen >= 0 && nextOpen < nextClose) {
      const chAfter = xml[nextOpen + openPrefix.length];
      if (chAfter === '>' || chAfter === ' ' || chAfter === '\t' || chAfter === '\r' || chAfter === '\n' || chAfter === '/') {
        const innerGt = xml.indexOf('>', nextOpen);
        if (innerGt < 0) return -1;
        if (xml[innerGt - 1] !== '/') {
          depth += 1;
        }
        cursor = innerGt + 1;
      } else {
        cursor = nextOpen + openPrefix.length;
      }
    } else {
      depth -= 1;
      cursor = nextClose + closeTag.length;
    }
  }

  return depth === 0 ? cursor : -1;
}

function findAllTagBlocks(xml, tagName) {
  const results = [];
  const prefix = `<${tagName}`;
  let cursor = 0;
  while (cursor < xml.length) {
    const idx = xml.indexOf(prefix, cursor);
    if (idx < 0) break;
    const chAfter = xml[idx + prefix.length];
    if (chAfter === '>' || chAfter === ' ' || chAfter === '\t' || chAfter === '\r' || chAfter === '\n' || chAfter === '/') {
      const end = findBalancedElementEnd(xml, tagName, idx);
      if (end > idx) {
        results.push({ start: idx, end, xml: xml.slice(idx, end) });
        cursor = end;
        continue;
      }
    }
    cursor = idx + prefix.length;
  }
  return results;
}

function findFirstTagBlock(xml, tagName) {
  const blocks = findAllTagBlocks(xml, tagName);
  return blocks[0] || null;
}

function findEnclosingBlockByShapeName(xml, wrapperTagName, shapeName) {
  const blocks = findAllTagBlocks(xml, wrapperTagName);
  for (const blk of blocks) {
    const cNvPrs = blk.xml.match(/<p:cNvPr\b[^>]*>/g) || [];
    for (const tag of cNvPrs) {
      if (getAttr(tag, 'name') === shapeName) {
        return blk;
      }
    }
  }
  return null;
}

function replaceTxBodyText(txBodyXml, newText) {
  const openGt = txBodyXml.indexOf('>');
  const closeStart = txBodyXml.lastIndexOf('</');
  if (openGt < 0 || closeStart <= openGt) return txBodyXml;

  const openTag = txBodyXml.slice(0, openGt + 1);
  const closeTag = txBodyXml.slice(closeStart);
  const inner = txBodyXml.slice(openGt + 1, closeStart);

  const bodyPr = findFirstTagBlock(inner, 'a:bodyPr');
  const lstStyle = findFirstTagBlock(inner, 'a:lstStyle');
  const firstP = findFirstTagBlock(inner, 'a:p');

  let pPrXml = '';
  let rPrXml = '';
  if (firstP) {
    const pPr = findFirstTagBlock(firstP.xml, 'a:pPr');
    if (pPr) pPrXml = pPr.xml;
    const firstR = findFirstTagBlock(firstP.xml, 'a:r');
    if (firstR) {
      const rPr = findFirstTagBlock(firstR.xml, 'a:rPr');
      if (rPr) rPrXml = rPr.xml;
    } else {
      const endRPr = findFirstTagBlock(firstP.xml, 'a:endParaRPr');
      if (endRPr) {
        rPrXml = endRPr.xml
          .replace(/^<a:endParaRPr\b/, '<a:rPr')
          .replace(/<\/a:endParaRPr>$/, '</a:rPr>');
      }
    }
  }

  const lines = String(newText ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const safeLines = lines.length > 0 ? lines : [''];
  const paragraphsXml = safeLines
    .map((line) => {
      if (!line) {
        return `<a:p>${pPrXml}<a:endParaRPr${rPrXml.startsWith('<a:rPr') ? rPrXml.slice(6).replace(/<\/a:rPr>$/, '') : ' lang="en-US"'}${rPrXml.endsWith('/>') ? '' : '/>'}</a:p>`;
      }
      return `<a:p>${pPrXml}<a:r>${rPrXml}<a:t>${escapeXml(line)}</a:t></a:r></a:p>`;
    })
    .join('');

  const prefix = `${bodyPr ? bodyPr.xml : '<a:bodyPr/>'}${lstStyle ? lstStyle.xml : '<a:lstStyle/>'}`;
  return `${openTag}${prefix}${paragraphsXml}${closeTag}`;
}

function updateSlideShapeOrCell(slideXml, blockId, newText) {
  const tableMatch = blockId.match(/^table:(.+):r(\d+):c(\d+)$/);
  if (tableMatch) {
    const [, tblName, rowStr, colStr] = tableMatch;
    const rowIdx = Number(rowStr);
    const colIdx = Number(colStr);
    const frame = findEnclosingBlockByShapeName(slideXml, 'p:graphicFrame', tblName);
    if (!frame) return slideXml;

    const tbl = findFirstTagBlock(frame.xml, 'a:tbl');
    if (!tbl) return slideXml;

    const rows = findAllTagBlocks(tbl.xml, 'a:tr');
    const rowBlk = rows[rowIdx - 1];
    if (!rowBlk) return slideXml;

    const cells = findAllTagBlocks(rowBlk.xml, 'a:tc');
    const cellBlk = cells[colIdx - 1];
    if (!cellBlk) return slideXml;

    const txBody = findFirstTagBlock(cellBlk.xml, 'a:txBody');
    if (!txBody) return slideXml;

    const nextTx = replaceTxBodyText(txBody.xml, newText);
    const nextCell = cellBlk.xml.slice(0, txBody.start) + nextTx + cellBlk.xml.slice(txBody.end);
    const nextRow = rowBlk.xml.slice(0, cellBlk.start) + nextCell + rowBlk.xml.slice(cellBlk.end);
    const nextTbl = tbl.xml.slice(0, rowBlk.start) + nextRow + tbl.xml.slice(rowBlk.end);
    const nextFrame = frame.xml.slice(0, tbl.start) + nextTbl + frame.xml.slice(tbl.end);
    return slideXml.slice(0, frame.start) + nextFrame + slideXml.slice(frame.end);
  }

  const sp = findEnclosingBlockByShapeName(slideXml, 'p:sp', blockId);
  if (!sp) return slideXml;
  const txBody = findFirstTagBlock(sp.xml, 'p:txBody');
  if (!txBody) return slideXml;

  const nextTx = replaceTxBodyText(txBody.xml, newText);
  const nextSp = sp.xml.slice(0, txBody.start) + nextTx + sp.xml.slice(txBody.end);
  return slideXml.slice(0, sp.start) + nextSp + slideXml.slice(sp.end);
}

function updateNotesXmlText(notesXml, newNotes) {
  const shapes = findAllTagBlocks(notesXml, 'p:sp');
  for (const sp of shapes) {
    const phTag = sp.xml.match(/<p:ph\b[^>]*>/);
    const phType = phTag ? getAttr(phTag[0], 'type') : '';
    if (phType === 'sldNum' || phType === 'sldImg') continue;
    if (phType !== 'body' && sp.xml.indexOf('<p:txBody') < 0) continue;
    const txBody = findFirstTagBlock(sp.xml, 'p:txBody');
    if (!txBody) continue;
    const nextTx = replaceTxBodyText(txBody.xml, newNotes);
    const nextSp = sp.xml.slice(0, txBody.start) + nextTx + sp.xml.slice(txBody.end);
    return notesXml.slice(0, sp.start) + nextSp + notesXml.slice(sp.end);
  }
  return notesXml;
}

function normalizePptTarget(target) {
  let clean = String(target || '').replace(/\\/g, '/').replace(/^\/+/, '');
  while (clean.startsWith('../')) clean = clean.slice(3);
  return clean.startsWith('ppt/') ? clean : `ppt/${clean}`;
}

export async function patchPptxBuffer(inputBuffer, options = {}) {
  const editsBySlide = options.editsBySlide && typeof options.editsBySlide === 'object' ? options.editsBySlide : {};
  const notesBySlide = options.notesBySlide && typeof options.notesBySlide === 'object' ? options.notesBySlide : {};
  const slideOrder = Array.isArray(options.slideOrder) ? options.slideOrder.map(Number).filter((n) => n > 0) : [];
  const hiddenSlides = Array.isArray(options.hiddenSlides) ? options.hiddenSlides.map(Number).filter((n) => n > 0) : [];

  const zip = await JSZip.loadAsync(inputBuffer);
  const presPath = 'ppt/presentation.xml';
  const presRelsPath = 'ppt/_rels/presentation.xml.rels';

  const presXml = await zip.file(presPath)?.async('string');
  const presRelsXml = await zip.file(presRelsPath)?.async('string');
  if (!presXml || !presRelsXml) {
    throw new Error('Invalid PPTX archive: missing presentation.xml');
  }

  const ridToTarget = new Map();
  for (const tag of presRelsXml.match(/<Relationship\b[^>]*\/?>/g) || []) {
    const id = getAttr(tag, 'Id');
    const target = getAttr(tag, 'Target');
    if (id && target) ridToTarget.set(id, normalizePptTarget(target));
  }

  const sldIdLst = findFirstTagBlock(presXml, 'p:sldIdLst');
  if (!sldIdLst) {
    throw new Error('Invalid PPTX archive: missing p:sldIdLst');
  }

  const sldIdBlocks = findAllTagBlocks(sldIdLst.xml, 'p:sldId');
  const origSlides = sldIdBlocks.map((blk, i) => {
    const openTag = blk.xml.match(/<p:sldId\b[^>]*>/)?.[0] || blk.xml;
    const rid = getAttr(openTag, 'r:id');
    return {
      origIdx: i + 1,
      xml: blk.xml,
      rid,
      slidePath: ridToTarget.get(rid) || '',
    };
  });

  // 1. Apply inline shape/table edits using original 1-based presentation indices
  for (const [slideKey, blockEdits] of Object.entries(editsBySlide)) {
    const origIdx = Number(slideKey);
    const entry = origSlides.find((s) => s.origIdx === origIdx);
    if (!entry?.slidePath || !zip.file(entry.slidePath)) continue;
    let slideXml = await zip.file(entry.slidePath).async('string');
    if (blockEdits && typeof blockEdits === 'object') {
      for (const [blockId, val] of Object.entries(blockEdits)) {
        slideXml = updateSlideShapeOrCell(slideXml, blockId, String(val ?? ''));
      }
    }
    zip.file(entry.slidePath, slideXml);
  }

  // 2. Apply speaker notes edits using slide relationships
  for (const [slideKey, noteVal] of Object.entries(notesBySlide)) {
    const origIdx = Number(slideKey);
    const entry = origSlides.find((s) => s.origIdx === origIdx);
    if (!entry?.slidePath) continue;
    const fileMatch = entry.slidePath.match(/slide(\d+)\.xml$/);
    if (!fileMatch) continue;
    const relsPath = `ppt/slides/_rels/slide${fileMatch[1]}.xml.rels`;
    const slideRelsXml = await zip.file(relsPath)?.async('string');
    let notesPath = '';
    if (slideRelsXml) {
      for (const tag of slideRelsXml.match(/<Relationship\b[^>]*\/?>/g) || []) {
        if (getAttr(tag, 'Type').endsWith('/notesSlide')) {
          notesPath = normalizePptTarget(getAttr(tag, 'Target'));
          break;
        }
      }
    }
    if (!notesPath || !zip.file(notesPath)) continue;
    const notesXml = await zip.file(notesPath).async('string');
    const updatedNotesXml = updateNotesXmlText(notesXml, String(noteVal ?? ''));
    zip.file(notesPath, updatedNotesXml);
  }

  // 3. Reorder & filter <p:sldIdLst>
  if (origSlides.length > 0 && (slideOrder.length > 0 || hiddenSlides.length > 0)) {
    const finalOrder = [];
    const seen = new Set();
    for (const idx of slideOrder) {
      if (idx >= 1 && idx <= origSlides.length && !seen.has(idx)) {
        finalOrder.push(idx);
        seen.add(idx);
      }
    }
    for (let i = 1; i <= origSlides.length; i++) {
      if (!seen.has(i)) {
        finalOrder.push(i);
        seen.add(i);
      }
    }

    const hiddenSet = new Set(hiddenSlides);
    let kept = finalOrder.filter((idx) => !hiddenSet.has(idx));
    if (kept.length === 0) kept = [finalOrder[0] || 1];

    const newListInner = kept.map((idx) => origSlides[idx - 1].xml).join('');
    const nextPresXml =
      presXml.slice(0, sldIdLst.start) +
      `<p:sldIdLst>${newListInner}</p:sldIdLst>` +
      presXml.slice(sldIdLst.end);
    zip.file(presPath, nextPresXml);
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || headers.get(name.toLowerCase()) || '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return Array.isArray(v) ? v[0] || '' : String(v || '');
  }
  return '';
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function fetchSourcePptxBuffer(reqUrl, origin, graphToken, slidesUrl) {
  if (graphToken && slidesUrl) {
    const shareId = encodeGraphShareId(slidesUrl);
    const graphRes = await fetch(`https://graph.microsoft.com/v1.0/shares/${shareId}/driveItem/content`, {
      headers: { Authorization: `Bearer ${graphToken}` },
    });
    if (graphRes.ok) {
      return Buffer.from(await graphRes.arrayBuffer());
    }
  }
  const sourceUrl = `${origin}${DEFAULT_PPTX_PATH}?v=${Date.now()}`;
  const res = await fetch(sourceUrl, { headers: { 'Cache-Control': 'no-store' } });
  if (!res.ok) {
    throw new Error(`Failed to fetch base PPTX (${res.status}) from ${sourceUrl}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

export default async (req) => {
  try {
    const parsedUrl = new URL(req.url);
    const pathname = parsedUrl.pathname || '';
    const origin = parsedUrl.origin;
    const graphToken = getHeader(req.headers, 'x-ms-graph-token');

    if (req.method === 'GET' && pathname.endsWith('/status')) {
      return jsonResponse({
        ok: true,
        mode: graphToken ? 'sharepoint-graph' : 'cloud-ooxml',
        graphConnected: Boolean(graphToken),
        revision: 1,
        inSync: true,
        syncing: false,
      });
    }

    if (req.method !== 'POST') {
      return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
    }

    const body = await req.json().catch(() => ({}));
    const slidesUrl = body?.slidesUrl || parsedUrl.searchParams.get('slidesUrl') || '';

    if (pathname.endsWith('/pull')) {
      if (graphToken && slidesUrl) {
        const shareId = encodeGraphShareId(slidesUrl);
        const metaRes = await fetch(
          `https://graph.microsoft.com/v1.0/shares/${shareId}/driveItem?$select=id,name,eTag,lastModifiedDateTime,size,webUrl`,
          { headers: { Authorization: `Bearer ${graphToken}` } }
        );
        if (!metaRes.ok) {
          return jsonResponse({ ok: false, error: `Microsoft Graph pull failed (${metaRes.status})` }, metaRes.status);
        }
        const meta = await metaRes.json();
        return jsonResponse({
          ok: true,
          mode: 'sharepoint-graph',
          direction: 'pull',
          driveItem: meta,
          updatedAt: meta.lastModifiedDateTime || new Date().toISOString(),
        });
      }
      return jsonResponse({
        ok: true,
        mode: 'cloud-ooxml',
        direction: 'pull',
        updatedAt: new Date().toISOString(),
        message: 'Cloud mode active (Download .pptx always exports your live Spoke edits; connect Microsoft Graph or run local OneDrive bridge for direct SharePoint pulls).',
      });
    }

    if (pathname.endsWith('/push') || pathname.endsWith('/pptx-edit')) {
      if (graphToken && slidesUrl) {
        const srcBuf = await fetchSourcePptxBuffer(req.url, origin, graphToken, slidesUrl);
        const patchedBuf = await patchPptxBuffer(srcBuf, body || {});
        const shareId = encodeGraphShareId(slidesUrl);
        const putRes = await fetch(`https://graph.microsoft.com/v1.0/shares/${shareId}/driveItem/content`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${graphToken}`,
            'Content-Type': PPTX_MIME,
          },
          body: patchedBuf,
        });
        if (!putRes.ok) {
          return jsonResponse({ ok: false, error: `Microsoft Graph push failed (${putRes.status})` }, putRes.status);
        }
        const updated = await putRes.json().catch(() => ({}));
        return jsonResponse({
          ok: true,
          mode: 'sharepoint-graph',
          direction: 'push',
          syncedToSharePoint: true,
          updatedAt: updated.lastModifiedDateTime || new Date().toISOString(),
        });
      }

      return jsonResponse({
        ok: true,
        mode: 'cloud-ooxml',
        direction: 'push',
        syncedToSharePoint: false,
        updatedAt: new Date().toISOString(),
        message: 'Saved in CloudBaud Spoke; Download .pptx exports your live changes cleanly.',
      });
    }

    if (pathname.endsWith('/pptx-download')) {
      const srcBuf = await fetchSourcePptxBuffer(req.url, origin, graphToken, slidesUrl);
      const patchedBuf = await patchPptxBuffer(srcBuf, body || {});
      return new Response(patchedBuf, {
        status: 200,
        headers: {
          'Content-Type': PPTX_MIME,
          'Content-Disposition': 'attachment; filename="Seattle Technical BYOC Bootcamps - IT Alignment Briefing.pptx"',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'Content-Length': String(patchedBuf.length),
        },
      });
    }

    return jsonResponse({ ok: false, error: 'Unsupported pptx-sync route' }, 404);
  } catch (err) {
    return jsonResponse({ ok: false, error: err?.message || 'pptx-sync error' }, 500);
  }
};
