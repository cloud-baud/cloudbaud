// /api/fde: FDE Workbench runs for members of one workspace (Hub JWT + member_of, or an app admin).
import { createOllamaAgenticRagLlmAdapter, handleFdeRequest } from 'synolic.core/rag';
import { isMemberOfWorkspace, loadAppAiConfig, resolveEnv, verifyHubCaller } from './recruiter-chat.js';

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();

export async function handleFdeApiRequest({ method, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  const caller = await verifyHubCaller(headers, cfg, APP_SLUG);
  if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };

  const rawSlug = typeof headers.get === 'function' ? headers.get('x-synolic-workspace') : headers['x-synolic-workspace'];
  const workspaceSlug = String(rawSlug || '').trim().toLowerCase();
  if (!caller.isAdmin && !(await isMemberOfWorkspace(cfg, APP_SLUG, caller, workspaceSlug))) {
    return { status: 403, body: { ok: false, error: 'You are not a member of this workspace.' } };
  }

  return handleFdeRequest({
    method,
    body,
    getLiveLlm: async () => createOllamaAgenticRagLlmAdapter(await loadAppAiConfig(cfg, APP_SLUG), env),
  });
}

export default async function handler(req) {
  const result = await handleFdeApiRequest({
    method: req.method,
    headers: req.headers,
    body: req.method === 'POST' ? await req.json().catch(() => null) : null,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
