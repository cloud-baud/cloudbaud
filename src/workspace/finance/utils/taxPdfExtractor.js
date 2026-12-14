/**
 * Browser PDF & Image Tax Document Extractor.
 * Uses pdfjs-dist text-layer tokens first, with automatic tesseract.js OCR fallback
 * for scanned PDFs and image uploads. All PII redaction and spatial parsing happens locally.
 */
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker } from 'tesseract.js';
import {
  extractTaxDocumentFromTokenPages,
  normalizeTokens,
} from './taxFormParsers.js';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
}

const MAX_TEXT_PAGES = 12;
const MAX_OCR_PAGES = 2;

async function ocrCanvasToTokens(canvas, pageNum, width, height) {
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(canvas);
    const words = Array.isArray(result?.data?.words) ? result.data.words : [];
    const tokens = words
      .map((w) => {
        const bbox = w.bbox || {};
        return {
          str: String(w.text || '').trim(),
          x: Number(bbox.x0) || 0,
          top: Number(bbox.y0) || 0,
          width: Math.max(2, (Number(bbox.x1) || 0) - (Number(bbox.x0) || 0)),
          height: Math.max(6, (Number(bbox.y1) || 0) - (Number(bbox.y0) || 0)),
          pageWidth: width,
          pageHeight: height,
          pageNum,
        };
      })
      .filter((t) => t.str.length > 0);
    return { pageNum, pageWidth: width, pageHeight: height, tokens };
  } finally {
    await worker.terminate();
  }
}

async function extractFromImageFile(file, onProgress) {
  onProgress?.('Running OCR on uploaded image…');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image for OCR'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width || 1200;
    canvas.height = img.naturalHeight || img.height || 1600;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const page = await ocrCanvasToTokens(canvas, 1, canvas.width, canvas.height);
    return extractTaxDocumentFromTokenPages([page], {
      fileName: file.name,
      extractionMethod: 'ocr',
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function extractTaxDocumentFromFile(file, { onProgress } = {}) {
  if (!file) throw new Error('No file provided for extraction');
  const lowerName = String(file.name || '').toLowerCase();
  const isImage =
    String(file.type || '').startsWith('image/') ||
    /\.(png|jpg|jpeg|webp)$/i.test(lowerName);

  if (isImage) {
    return extractFromImageFile(file, onProgress);
  }

  onProgress?.('Reading PDF text layer…');
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  const pageCount = Math.min(pdf.numPages, MAX_TEXT_PAGES);

  const pages = [];
  let totalAlphaChars = 0;

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const tokens = normalizeTokens(textContent.items, viewport.width, viewport.height, p);
    totalAlphaChars += tokens.reduce((sum, t) => sum + t.str.replace(/[^a-zA-Z0-9]/g, '').length, 0);
    pages.push({ pageNum: p, pageWidth: viewport.width, pageHeight: viewport.height, tokens });
  }

  if (totalAlphaChars >= 40) {
    onProgress?.('Extracting tax form fields & mapping to Form 1040…');
    const textLayerResult = extractTaxDocumentFromTokenPages(pages, {
      fileName: file.name,
      extractionMethod: 'pdf_text',
    });
    if (textLayerResult?.fields?.length > 0) {
      return textLayerResult;
    }
    // Text layer had chars (e.g. a watermark or footer) but zero recognized fields: try OCR
    onProgress?.('No form fields in PDF text layer — trying local OCR…');
  } else {
    // Scanned PDF fallback via Tesseract OCR
    onProgress?.('Scanned PDF detected — running local OCR…');
  }

  const ocrPages = [];
  const ocrLimit = Math.min(pdf.numPages, MAX_OCR_PAGES);
  for (let p = 1; p <= ocrLimit; p++) {
    onProgress?.(`Running local OCR (page ${p} of ${ocrLimit})…`);
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 2.2 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
    const ocrPage = await ocrCanvasToTokens(canvas, p, canvas.width, canvas.height);
    ocrPages.push(ocrPage);
  }

  onProgress?.('Mapping OCR fields to Form 1040…');
  return extractTaxDocumentFromTokenPages(ocrPages, {
    fileName: file.name,
    extractionMethod: 'ocr',
  });
}

export async function extractTaxDocumentFromBlobOrUrl(url, fileName, opts = {}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load document (${res.status})`);
  const blob = await res.blob();
  const file = new File([blob], fileName || 'document.pdf', { type: blob.type || 'application/pdf' });
  return extractTaxDocumentFromFile(file, opts);
}
