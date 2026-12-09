import "@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from '@supabase/supabase-js'

declare const Deno: any

// spoke-data — Hub-authenticated gateway to CloudBaud Spoke Synolic primitives.
// All reads/writes go to saas.entities (+ append-only saas.events). Legacy tables are never touched.
//
// Request body: { action: 'list' | 'get' | 'create' | 'update' | 'archive' | 'delete',
//                 entity_type?: string, id?: string, payload?: object }
// (Legacy callers sending { table: 'consulting_projects' } are mapped to entity_type 'consulting_project'.)
// Records are returned flattened: { id, slug, name, ...data, created_at, updated_at }.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const LEGACY_TABLE_TO_ENTITY_TYPE: Record<string, string> = {
  consulting_projects: 'consulting_project',
  consulting_close_docs: 'consulting_close_doc',
}

// Owner-scoped entity types this gateway may serve, with per-type validation.
const ENTITY_TYPES: Record<string, { slugPrefix: string; nameField: string; validate?: (d: Record<string, unknown>) => void }> = {
  consulting_project: {
    slugPrefix: 'cp',
    nameField: 'title',
    validate: (d) => {
      const stages = ['prospect', 'qualify', 'develop', 'solution', 'proof', 'close']
      if (d.stage !== undefined && !stages.includes(String(d.stage))) throw new HttpError(400, `Invalid stage "${d.stage}"`)
      if (d.title !== undefined && !String(d.title).trim()) throw new HttpError(400, 'Title required')
      if (d.probability !== undefined && d.probability !== null) {
        const p = Number(d.probability)
        if (!Number.isFinite(p) || p < 0 || p > 100) throw new HttpError(400, 'Probability must be 0-100')
      }
      if (d.deal_value !== undefined && d.deal_value !== null && d.deal_value !== '' && !Number.isFinite(Number(d.deal_value))) {
        throw new HttpError(400, 'Deal value must be a number')
      }
    },
  },
  consulting_close_doc: { slugPrefix: 'ccd', nameField: 'file_name' },
}

// Fields callers may never set directly.
const RESERVED = new Set(['id', 'slug', 'owner_id', 'created_by', 'created_at', 'updated_at', 'legacy_id', '_source', 'is_active'])

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

function sanitize(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {}
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
    if (!RESERVED.has(k)) out[k] = v
  }
  if ('deal_value' in out) out.deal_value = out.deal_value === '' || out.deal_value === null ? null : Number(out.deal_value)
  if ('probability' in out && out.probability !== null) out.probability = Number(out.probability)
  return out
}

function flatten(row: any) {
  return {
    ...(row.data || {}),
    id: row.id,
    slug: row.slug,
    name: row.name,
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    // 1. Authenticate the caller against the Hub IdP.
    const hubToken = req.headers.get('Authorization')?.replace('Bearer ', '')
    if (!hubToken) throw new HttpError(401, 'Missing Authorization - not logged in')

    const HUB_URL = Deno.env.get('SUPABASE_URL')!
    const HUB_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
    const hubRes = await fetch(`${HUB_URL}/auth/v1/user`, { headers: { apikey: HUB_ANON_KEY, Authorization: `Bearer ${hubToken}` } })
    if (!hubRes.ok) throw new HttpError(401, `Hub auth failed: ${hubRes.status}`)
    const hubUser = await hubRes.json()

    // 2. Spoke connection (service role, server-side only). Ownership is enforced below.
    const SPOKE_URL = Deno.env.get('CLOUDBAUD_SUPABASE_SPOKE_URL') || Deno.env.get('CLOUDBAUD_SPOKE_URL')
    const SPOKE_SERVICE_ROLE = Deno.env.get('CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY') || Deno.env.get('CLOUDBAUD_SPOKE_SERVICE_ROLE')
    if (!SPOKE_URL || !SPOKE_SERVICE_ROLE) throw new HttpError(500, `Missing secrets: URL=${!!SPOKE_URL} SERVICE_ROLE=${!!SPOKE_SERVICE_ROLE}`)
    const saas = createClient(SPOKE_URL, SPOKE_SERVICE_ROLE, { auth: { persistSession: false } }).schema('saas')

    // 3. Resolve request.
    const body = await req.json().catch(() => ({}))
    const action = String(body.action || body.op || 'list')
    const entityType = String(body.entity_type || LEGACY_TABLE_TO_ENTITY_TYPE[body.table] || 'consulting_project')
    const cfg = ENTITY_TYPES[entityType]
    if (!cfg) throw new HttpError(400, `Unsupported entity_type "${entityType}"`)

    const ownedQuery = () =>
      saas.from('entities').select('*').eq('entity_type', entityType).eq('created_by', hubUser.id)

    const loadOwned = async (id: string) => {
      if (!id) throw new HttpError(400, 'id required')
      const { data, error } = await ownedQuery().eq('id', id).maybeSingle()
      if (error) throw error
      if (!data) throw new HttpError(404, 'Record not found')
      return data
    }

    const logEvent = async (row: any, eventType: string, details: Record<string, unknown>) => {
      const operationKey = await sha256(`cloudbaud|${entityType}|${row.slug}|${eventType}|${JSON.stringify(details)}`)
      const attemptKey = await sha256(`${operationKey}|${crypto.randomUUID()}`)
      const eventKey = await sha256(`${attemptKey}|${eventType}`)
      const { error } = await saas.from('events').insert({
        entity_id: row.id,
        entity_type: entityType,
        entity_slug: row.slug,
        event_type: eventType,
        actor: hubUser.email || hubUser.id,
        payload: { kind: 'entity_write', app_domain: 'cloudbaud.com', actor_id: hubUser.id, ...details,
                   operation_key: operationKey, attempt_key: attemptKey, event_key: eventKey },
      })
      if (error) console.error('event log failed', error)
    }

    switch (action) {
      case 'list': {
        const { data, error } = await ownedQuery().eq('is_active', true).order('updated_at', { ascending: false })
        if (error) throw error
        return json({ data: (data || []).map(flatten) })
      }

      case 'get':
        return json({ data: flatten(await loadOwned(body.id)) })

      case 'create': {
        const fields = sanitize(body.payload)
        cfg.validate?.(fields)
        const slug = `${cfg.slugPrefix}-${crypto.randomUUID()}`
        const name = String(fields[cfg.nameField] ?? '').trim() || null
        const { data, error } = await saas.from('entities').insert({
          entity_type: entityType,
          slug,
          name,
          created_by: hubUser.id,
          data: { ...fields, owner_id: hubUser.id },
        }).select('*').single()
        if (error) throw error
        await logEvent(data, `${entityType}.created`, { fields: Object.keys(fields) })
        return json({ data: flatten(data) })
      }

      case 'update': {
        const current = await loadOwned(body.id)
        const fields = sanitize(body.payload)
        cfg.validate?.(fields)
        const nextData = { ...(current.data || {}), ...fields }
        const patch: Record<string, unknown> = { data: nextData, updated_at: new Date().toISOString() }
        if (cfg.nameField in fields) patch.name = String(fields[cfg.nameField] ?? '').trim() || current.name
        const { data, error } = await saas.from('entities').update(patch).eq('id', current.id).select('*').single()
        if (error) throw error
        const changed = Object.keys(fields).filter((k) => JSON.stringify(current.data?.[k]) !== JSON.stringify(fields[k]))
        await logEvent(data, `${entityType}.updated`, { changed })
        return json({ data: flatten(data) })
      }

      case 'archive':
      case 'delete': {
        // Soft-archive only (preserve_existing_content): never hard-delete primitives.
        const current = await loadOwned(body.id)
        const { data, error } = await saas.from('entities')
          .update({ is_active: false, status: 'ARCHIVED', updated_at: new Date().toISOString() })
          .eq('id', current.id).select('*').single()
        if (error) throw error
        await logEvent(data, `${entityType}.archived`, {})
        return json({ data: flatten(data) })
      }

      default:
        throw new HttpError(400, `Unsupported action "${action}"`)
    }
  } catch (e: any) {
    console.error(e)
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: String(e?.message || e) }, status)
  }
})
