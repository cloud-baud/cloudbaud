// CloudBaud Bank Feeds Webhook (Netlify Functions v2 + Vite dev middleware)
// Signature-verified Plaid webhook handler delegating to synolic.core/finance-server.
import { handleBankFeedWebhook } from 'synolic.core/finance-server';

const CLOUDBAUD_BANK_FEED_CONFIG = {
  appSlug: 'cloudbaud',
  appName: 'CloudBaud',
  clientName: 'CloudBaud',
  envPrefix: 'CLOUDBAUD',
};

export async function handleCloudBaudBankFeedWebhook({ method, url, headers, rawBody, env = process.env }) {
  return handleBankFeedWebhook({
    method,
    url,
    headers,
    rawBody,
    env,
    config: CLOUDBAUD_BANK_FEED_CONFIG,
  });
}

export default async (req) => {
  const rawBody = req.method !== 'GET' && req.method !== 'HEAD' ? await req.text() : '';
  const result = await handleCloudBaudBankFeedWebhook({
    method: req.method,
    url: req.url,
    headers: req.headers,
    rawBody,
    env: process.env,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
