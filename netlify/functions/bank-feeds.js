// CloudBaud Bank Feeds API (Netlify Functions v2 + Vite dev middleware)
// Delegates to canonical synolic.core/finance-server handler.
import { handleBankFeedRequest } from 'synolic.core/finance-server';

const CLOUDBAUD_BANK_FEED_CONFIG = {
  appSlug: 'cloudbaud',
  appName: 'CloudBaud',
  clientName: 'CloudBaud',
  envPrefix: 'CLOUDBAUD',
  allowedMutationRoles: ['spouse_cofiler', 'finance_admin'],
};

export async function handleCloudBaudBankFeedRequest({ method, url, headers, body, env = process.env }) {
  return handleBankFeedRequest({
    method,
    url,
    headers,
    body,
    env,
    config: CLOUDBAUD_BANK_FEED_CONFIG,
  });
}

export default async (req) => {
  let body = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      body = await req.json();
    } catch {
      body = null;
    }
  }
  const result = await handleCloudBaudBankFeedRequest({
    method: req.method,
    url: req.url,
    headers: req.headers,
    body,
    env: process.env,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
