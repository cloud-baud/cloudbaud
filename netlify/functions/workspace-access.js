// CloudBaud Workspace Invites & Access Directory API (Netlify Functions v2 + Vite dev middleware)
// Strictly app_admin / app_owner only. Delegates to canonical synolic.core/invites-server handler.
import { handleWorkspaceAccessDirectoryRequest } from 'synolic.core/invites-server';

const CLOUDBAUD_WORKSPACE_ACCESS_CONFIG = {
  appSlug: 'cloudbaud',
  appName: 'CloudBaud',
  appDomain: 'cloudbaud.com',
  envPrefix: 'CLOUDBAUD',
};

export async function handleCloudBaudWorkspaceAccessRequest({ method, url, headers, env = process.env }) {
  return handleWorkspaceAccessDirectoryRequest({
    method,
    url,
    headers,
    env,
    config: CLOUDBAUD_WORKSPACE_ACCESS_CONFIG,
  });
}

export default async (req) => {
  const result = await handleCloudBaudWorkspaceAccessRequest({
    method: req.method,
    url: req.url,
    headers: req.headers,
    env: process.env,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
