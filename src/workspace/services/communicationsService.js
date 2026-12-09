import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';

const stripHtml = (html) => {
  if (!html) return '';
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const getMessagePreview = (message) => {
  if (!message) return '';
  if (message.text_body?.trim()) return message.text_body.trim();
  if (message.html_body?.trim()) return stripHtml(message.html_body);
  return 'No body content';
};

export const fetchInboundEmails = async () => {
  const items = await listSpokeEntities('communication', { limit: 200 });
  return items
    .filter((m) => String(m.direction || '').toLowerCase() === 'inbound')
    .sort((a, b) => String(b.received_at || b.created_at || '').localeCompare(String(a.received_at || a.created_at || '')));
};
