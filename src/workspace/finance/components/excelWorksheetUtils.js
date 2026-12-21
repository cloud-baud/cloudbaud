import { TAX_SHEET_URL } from '@/shared/lib/appConfig';

export const DEFAULT_GOOGLE_SHEET_URL = TAX_SHEET_URL;

export function formatGoogleSheetEmbedUrl(rawUrl) {
  if (!rawUrl) return '';
  const cleanUrl = rawUrl.trim();
  if (cleanUrl.includes('htmlembed') || cleanUrl.includes('pubhtml')) {
    return cleanUrl;
  }
  const baseUrl = cleanUrl.split('?')[0].replace(/\/edit.*$/, '');
  return `${baseUrl}/edit?usp=sharing`;
}
