// CloudBaud Unified Inbox edge function (Hub-hosted, Deno).
//
// Data access is Synolic-primitives only: every read/write goes to the CloudBaud SPOKE
// `saas.entities` (+ append-only `saas.events`) through a server-side service-role client.
// Legacy `saas.inbox_emails` / `job_prospects` tables are frozen and never touched here.
//
//   entity_type `communication` : inbound + outbound emails (same shape/slug as netlify/functions/resend-inbound.js,
//                                  slug `comm-<sanitized message id>`, data.direction 'inbound' | 'outbound')
//   entity_type `job_prospect`  : pipeline prospects (owner-scoped: data.owner_id = Hub user id)
//   deletes                     : soft-archive only (is_active = false, status 'ARCHIVED') — never DELETE
//
// Callers must present a valid Hub session JWT (except the Resend `inbound` webhook, which is
// guarded by RESEND_WEBHOOK_TOKEN when that secret is configured). Resend API usage is unchanged.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts"
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0"
import { Resend } from "https://esm.sh/resend@4.0.0"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-token, x-synolic-view-as-role, x-synolic-view-as-workspace",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
}

const OWNER_MAP: Record<string, string> = {
  "david@cloudbaud.com": "David",
  "madhuban@cloudbaud.com": "Madhuban",
  "manash@cloudbaud.com": "Manash",
  "deepika@cloudbaud.com": "Deepika",
  "suhavi@cloudbaud.com": "Suhavi",
  "team@cloudbaud.com": "SHARED",
}

const APP_SLUG = String(Deno.env.get("APP_SLUG") || "cloudbaud").trim().toLowerCase()
const APP_DOMAIN = "cloudbaud.com"
const COMM = "communication"
const PROSPECT = "job_prospect"
const ADMIN_ROLES = new Set(["sys_admin", "sysadmin", "app_admin", "app_owner"])
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>
// deno-lint-ignore no-explicit-any
type Spoke = SupabaseClient<any, any, any>

interface Caller {
  userId: string | null
  email: string
  roles: string[]
  isAdmin: boolean
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } })

// ---------------------------------------------------------------- helpers

async function sha256Hex(raw: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("")
}

const sanitizeSlugPart = (v: unknown) => String(v ?? "").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 100)
const commSlug = (messageId: unknown) => `comm-${sanitizeSlugPart(messageId || Date.now())}`

const toArray = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).map((x) => {
    if (x && typeof x === "object") return String((x as Row).email || (x as Row).address || "")
    return String(x)
  }).filter(Boolean)

const bareAddress = (s: string) => (s.match(/<([^>]+)>/)?.[1] || s).trim().toLowerCase()

function ownerFor(toEmails: string[]): string | null {
  for (const t of toEmails) {
    const o = OWNER_MAP[bareAddress(t)]
    if (o) return o
  }
  return null
}

/** Flatten a saas.entities row into the legacy record shape the UI expects. */
function flatten(row: Row): Row {
  return {
    ...(row.data || {}),
    id: row.id,
    entity_id: row.id,
    slug: row.slug,
    name: row.name,
    entity_type: row.entity_type,
    status: row.data?.status ?? row.status,
    is_active: row.is_active,
    created_at: row.data?.created_at || row.created_at,
    updated_at: row.updated_at,
  }
}

function spokeClient(): Spoke {
  const url = Deno.env.get("CLOUDBAUD_SUPABASE_SPOKE_URL") || Deno.env.get("CLOUDBAUD_SPOKE_URL")
  const key = Deno.env.get("CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY") || Deno.env.get("CLOUDBAUD_SPOKE_SERVICE_ROLE")
  if (!url || !key) throw new Error("CloudBaud Spoke credentials are not configured in edge secrets.")
  return createClient(url, key, { auth: { persistSession: false }, db: { schema: "saas" } })
}

async function verifyHubCaller(req: Request): Promise<Caller | null> {
  const auth = req.headers.get("authorization") || ""
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : ""
  if (!token) return null
  const hubUrl = Deno.env.get("SUPABASE_URL")!
  const hub = createClient(hubUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } })
  const { data, error } = await hub.auth.getUser(token)
  if (error || !data?.user?.email) return null
  const email = data.user.email.trim().toLowerCase()
  let roles: string[] = []
  try {
    const anon = Deno.env.get("SUPABASE_ANON_KEY") || ""
    const asUser = createClient(hubUrl, anon, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    })
    const { data: r } = await asUser.schema("udm").rpc("current_roles", { p_app_slug: APP_SLUG })
    if (Array.isArray(r)) roles = r.map((x) => String(x || "").trim().toLowerCase()).filter(Boolean)
  } catch { /* fall through to admin email fallback */ }
  if (!roles.length) {
    if (email === `admin@${APP_DOMAIN}`) roles = ["app_admin"]
    else if (email === "admin@synolic.tech") roles = ["sys_admin"]
  }
  const rawViewAsRole = String(req.headers.get("x-synolic-view-as-role") || "").trim().toLowerCase()
  const realIsAdmin = roles.some((r) => ADMIN_ROLES.has(r))
  const isAdmin = rawViewAsRole ? (realIsAdmin && ADMIN_ROLES.has(rawViewAsRole)) : realIsAdmin
  return { userId: data.user.id, email, roles, isAdmin }
}

/** Append-only audit event with Synolic deterministic idempotency keys. */
async function appendEvent(
  spoke: Spoke,
  opts: { entityId: string | null; entityType: string; slug: string; action: string; eventType: string; actor: string; payload?: Row },
) {
  const runId = new Date().toISOString()
  const operation_key = await sha256Hex(`${opts.entityType}|${opts.slug}|${opts.action}`)
  const attempt_key = await sha256Hex(`${operation_key}|${runId}|1`)
  const event_key = await sha256Hex(`${operation_key}|${runId}|${opts.eventType}|1`)
  const { error } = await spoke.from("events").insert({
    app_slug: APP_SLUG,
    entity_id: opts.entityId,
    entity_type: opts.entityType,
    entity_slug: opts.slug,
    event_type: opts.eventType,
    actor: opts.actor || "system",
    payload: {
      kind: "entity_audit",
      action: opts.action,
      app_domain: APP_DOMAIN,
      operation_key,
      attempt_key,
      event_key,
      ...(opts.payload || {}),
      timestamp: runId,
    },
  })
  if (error) console.error("saas.events append failed", error.message)
}

/** Upsert by (app_slug, entity_type, slug), merging into existing data. Returns the entity row. */
async function upsertEntity(
  spoke: Spoke,
  entityType: string,
  slug: string,
  name: string,
  data: Row,
  action: string,
  actor: string,
): Promise<Row> {
  const { data: existing } = await spoke.from("entities").select("id,data")
    .eq("app_slug", APP_SLUG).eq("entity_type", entityType).eq("slug", slug).maybeSingle()
  const merged = { ...(existing?.data || {}), ...data }
  const { data: row, error } = await spoke.from("entities").upsert({
    app_slug: APP_SLUG,
    entity_type: entityType,
    slug,
    name: String(name || slug).slice(0, 500),
    is_active: true,
    data: merged,
  }, { onConflict: "app_slug,entity_type,slug" }).select("*").single()
  if (error) throw error
  await appendEvent(spoke, {
    entityId: row.id, entityType, slug, action, actor,
    eventType: existing ? `${entityType}.updated` : `${entityType}.created`,
  })
  return row
}

/** Merge partial data into an existing entity row (entities are mutable; events stay append-only). */
async function mergeEntity(spoke: Spoke, row: Row, patch: Row, action: string, actor: string, extra: Row = {}) {
  const { data: updated, error } = await spoke.from("entities")
    .update({ data: { ...(row.data || {}), ...patch }, ...extra })
    .eq("id", row.id).select("*").single()
  if (error) throw error
  await appendEvent(spoke, {
    entityId: row.id, entityType: row.entity_type, slug: row.slug, action, actor,
    eventType: `${row.entity_type}.${action}`, payload: { patch: Object.keys(patch) },
  })
  return updated as Row
}

/** PostgREST `or=` filter matching a communication by slug / message id / Resend id / entity id (values quoted). */
function commMatchFilter(id: string): string {
  const q = (v: string) => `"${v.replace(/["\\]/g, "")}"`
  const ors = [
    `slug.eq.${q(commSlug(id))}`,
    `data->>message_id.eq.${q(id)}`,
    `data->>resend_id.eq.${q(id)}`,
  ]
  if (UUID_RE.test(id)) ors.push(`id.eq.${id}`)
  return ors.join(",")
}

/** Soft-archive communication entities that match a Resend id / message id / entity id. */
async function archiveCommunications(spoke: Spoke, id: string, actor: string): Promise<number> {
  const { data: rows, error } = await spoke.from("entities").select("*")
    .eq("app_slug", APP_SLUG).eq("entity_type", COMM).eq("is_active", true).or(commMatchFilter(id)).limit(20)
  if (error) throw error
  for (const row of rows || []) {
    await mergeEntity(spoke, row, { status: "ARCHIVED", archived_at: new Date().toISOString() }, "archived", actor, {
      is_active: false,
      status: "ARCHIVED",
    })
  }
  return (rows || []).length
}

function commPayloadFromResend(d: Row, direction: "inbound" | "outbound", extra: Row = {}): Row {
  const fromRaw = Array.isArray(d.from) ? d.from[0] : d.from
  const toEmails = toArray(d.to)
  const messageId = d.message_id || d.email_id || d.id || null
  const subject = d.subject || "(No subject)"
  const owner = ownerFor(toEmails)
  return {
    kind: "communication",
    provider: "resend",
    direction,
    event_type: extra.event_type || (direction === "inbound" ? "email.received" : "email.sent"),
    message_id: messageId,
    resend_id: d.email_id || d.id || null,
    thread_key: d.in_reply_to || messageId || `subject:${String(subject).toLowerCase().trim()}`,
    from_email: typeof fromRaw === "object" && fromRaw ? fromRaw.email || null : fromRaw || d.from_email || null,
    from_name: typeof fromRaw === "object" && fromRaw ? fromRaw.name || null : d.from_name || null,
    to_emails: toEmails,
    cc_emails: toArray(d.cc),
    bcc_emails: toArray(d.bcc),
    subject,
    text_body: d.text || d.text_body || null,
    html_body: d.html || d.html_body || null,
    received_at: d.received_at || d.created_at || new Date().toISOString(),
    owner,
    scope: owner && owner !== "SHARED" ? "personal" : "shared",
    status: "ACTIVE",
    ...extra,
  }
}

function stageTimestamps(stage: string): Row {
  const now = new Date().toISOString()
  if (stage === "Qualify") return { qualified_at: now, price_agreed_at: now }
  if (stage === "Develop") return { developed_at: now }
  if (stage === "Solution") return { solution_at: now, interview_scheduled_at: now }
  if (stage === "Proof") return { proof_at: now, interview_conducted_at: now }
  return {}
}

// ---------------------------------------------------------------- handler

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors })
  }

  const url = new URL(req.url)
  const action = url.pathname.split("/").pop() || ""
  const resend = new Resend(Deno.env.get("RESEND_API_KEY")!)

  try {
    const spoke = spokeClient()

    // Resend inbound webhook -> Spoke `communication` (same slug/shape as netlify resend-inbound.js)
    if (action === "inbound") {
      const expected = Deno.env.get("RESEND_WEBHOOK_TOKEN")
      const provided = req.headers.get("x-webhook-token") || url.searchParams.get("token")
      if (expected && provided !== expected) {
        return json({ error: "Unauthorized webhook request" }, 401)
      }
      const payload = await req.json()
      const d = payload.data || payload
      const comm = commPayloadFromResend(d, "inbound", {
        event_type: payload.type || payload.event || "email.received",
        raw_payload: payload,
        received_at: d.received_at || payload.created_at || new Date().toISOString(),
      })
      const slug = commSlug(d.message_id || d.id || payload.message_id)
      await upsertEntity(spoke, COMM, slug, comm.subject, comm, "inbound", comm.from_email || "resend-webhook")
      return json({ ok: true })
    }

    const caller = await verifyHubCaller(req)
    if (!caller) return json({ error: "Valid Hub JWT Bearer token required." }, 401)

    // Owner scoping for job_prospect: callers see their own rows; admins may pass ?owner_id=<id>|all.
    const scopeProspects = (q: Row, requested?: string | null) => {
      if (caller.isAdmin && requested === "all") return q
      const ownerId = caller.isAdmin && requested ? requested : caller.userId
      return q.eq("data->>owner_id", ownerId)
    }

    // PIPELINE: list job_prospect entities - folderized inbox source
    if (action === "prospects") {
      const stage = url.searchParams.get("stage") || url.searchParams.get("pipeline_stage")
      let query = spoke.from("entities").select("*")
        .eq("app_slug", APP_SLUG).eq("entity_type", PROSPECT).eq("is_active", true)
        .order("created_at", { ascending: false }).limit(500)
      query = scopeProspects(query, url.searchParams.get("owner_id"))
      if (stage && stage !== "all") query = query.ilike("data->>pipeline_stage", `%${stage}%`)
      const { data: rows, error } = await query
      if (error) throw error
      const data = (rows || []).map(flatten)

      const counts: Record<string, number> = {}
      data.forEach((p: Row) => {
        const s = p.pipeline_stage || "Prospects"
        counts[s] = (counts[s] || 0) + 1
      })
      return json({ prospects: data, data, counts, count: data.length })
    }

    // PIPELINE: move to stage
    if (action === "move-stage") {
      const { reference_id, pipeline_stage, status } = await req.json()
      if (!reference_id || !pipeline_stage) return json({ error: "reference_id and pipeline_stage are required" }, 400)
      const newStage = String(pipeline_stage)
      const newStatus = status || newStage.toLowerCase()
      let q = spoke.from("entities").select("*")
        .eq("app_slug", APP_SLUG).eq("entity_type", PROSPECT).eq("is_active", true)
        .eq("data->>reference_id", String(reference_id))
      q = scopeProspects(q, caller.isAdmin ? "all" : null)
      const { data: rows, error } = await q.limit(1)
      if (error) throw error
      const row = rows?.[0]
      if (!row) return json({ error: `job_prospect not found: ${reference_id}` }, 404)
      const updated = await mergeEntity(spoke, row, {
        pipeline_stage: newStage,
        status: newStatus,
        ...stageTimestamps(newStage),
      }, "move_stage", caller.email)
      return json({
        ok: true,
        data: {
          id: updated.id,
          reference_id: updated.data?.reference_id,
          pipeline_stage: updated.data?.pipeline_stage,
          status: updated.data?.status,
        },
      })
    }

    // PIPELINE: classify email as prospect (create job_prospect entity from email)
    if (action === "classify-prospect") {
      const { email_id, subject = "", body = "", from_email, from_name } = await req.json()

      const JOB_RE = /(job|role|position|opportunity|opening|hiring|consultant|engineer)/i
      const CONTRACT_RE = /(contract|1099|c2c|corp\s*to\s*corp|corp2corp|independent contractor|w2)/i
      const REMOTE_RE = /(remote|work from home|wfh|fully remote|remote-first|distributed)/i
      const text = `${subject} ${body}`.toLowerCase()
      const isProspect = JOB_RE.test(text) && CONTRACT_RE.test(text) && REMOTE_RE.test(text)

      if (!isProspect) {
        return json({ isProspect: false, reason: "Needs job + contract/1099/C2C + remote" })
      }

      const refId = `CB-JOB-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`
      const contractMatch = String(body).match(/(contract|1099|C2C|W2|Corp to Corp)/i)
      const rateMatch = String(body).match(/\$[\d,]+\/?\s*(hr|hour|k)?/i)

      const record = {
        owner_id: caller.userId,
        owner_email: caller.email,
        reference_id: refId,
        thread_id: email_id,
        subject: String(subject).slice(0, 500),
        body_excerpt: String(body).slice(0, 2000),
        sender_email: from_email,
        sender_name: from_name,
        company: String(subject).split(/[-–|]/)[0]?.trim().slice(0, 80) || from_name || "Unknown",
        role: String(subject).slice(0, 200),
        contract_type: contractMatch?.[0]?.toLowerCase() || "contract",
        rate: rateMatch?.[0] || "Market",
        location: "Remote",
        description: String(body).slice(0, 5000),
        is_job: true,
        allows_contract: true,
        is_remote: true,
        is_prospect: true,
        folder: "Prospects",
        pipeline_stage: "Prospects",
        status: "new",
        fit_score: 0,
      }
      const row = await upsertEntity(spoke, PROSPECT, `job-${refId.toLowerCase()}`, record.role || refId, record, "classify", caller.email)
      return json({
        isProspect: true,
        referenceId: refId,
        prospect: { id: row.id, reference_id: refId, pipeline_stage: "Prospects" },
      })
    }

    if (action === "list" || action === "resend-inbox" || action === "emails") {
      if (!caller.isAdmin) return json({ error: "Access denied." }, 403)
      const RESEND_KEY = Deno.env.get("RESEND_API_KEY")
      if (!RESEND_KEY) {
        console.error("Missing RESEND_API_KEY env")
        return json({ error: "Missing RESEND_API_KEY in edge secrets", emails: [], count: 0 }, 500)
      }
      const owner = url.searchParams.get("owner")
      const type = url.searchParams.get("type") || "all"
      const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "500") || 500, 1), 5000)
      const all: Row[] = []

      const spokeComms = async (direction: "inbound" | "outbound") => {
        const { data: rows, error } = await spoke.from("entities").select("*")
          .eq("app_slug", APP_SLUG).eq("entity_type", COMM).eq("is_active", true)
          .eq("data->>direction", direction)
          .order("created_at", { ascending: false }).limit(Math.min(limit, 1000))
        if (error) throw error
        return (rows || []).map((r: Row) => {
          const f = flatten(r)
          const to = f.to_emails || []
          const rowOwner = f.owner || ownerFor(to)
          return {
            ...f,
            owner: rowOwner,
            scope: f.scope || (rowOwner && rowOwner !== "SHARED" ? "personal" : "shared"),
            direction,
            resend_id: f.resend_id || f.message_id || f.id,
            from_email: f.from_email,
            to_email: to,
            snippet: String(f.text_body || f.html_body || "").slice(0, 200),
            date: f.received_at || f.created_at,
            received_at: f.received_at || f.created_at,
          }
        })
      }

      if (type === "all" || type === "inbox" || type === "receiving") {
        try {
          let rows = await spokeComms("inbound")
          if (owner === "SHARED") rows = rows.filter((r) => r.scope === "shared")
          else if (owner) rows = rows.filter((r) => r.owner === owner)
          all.push(...rows)
        } catch (e) {
          console.log("Spoke inbound read error", String(e))
        }
        try {
          let after: string | null = null
          const receivingAll: Row[] = []
          while (true) {
            const apiUrl = `https://api.resend.com/emails/receiving?limit=100${after ? `&after=${after}` : ""}`
            const r = await fetch(apiUrl, { headers: { Authorization: `Bearer ${RESEND_KEY}` } })
            const body = await r.json()
            const data = body.data || []
            if (data.length === 0) break
            receivingAll.push(...data)
            if (!body.has_more || receivingAll.length >= limit) break
            after = data[data.length - 1].id
            if (receivingAll.length > 5000) break
          }
          all.push(...receivingAll.slice(0, limit).map((m: Row) => ({
            id: m.id, resend_id: m.id, from_email: m.from, to_email: Array.isArray(m.to) ? m.to : [m.to],
            subject: m.subject || "(no subject)", snippet: m.subject || "", direction: "inbound",
            date: m.created_at, type: "receiving", received_at: m.created_at,
          })))
        } catch (e) {
          console.log("Receiving fetch error", String(e))
        }
      }
      if (type === "all" || type === "sent" || type === "sending") {
        try {
          const sent = await resend.emails.list({ limit: 100 })
          let list = (sent.data?.data || []) as Row[]
          if (owner && owner !== "SHARED") list = list.filter((s) => s.from?.toLowerCase().includes(owner.toLowerCase()))
          all.push(...list.map((s: Row) => ({
            ...s, direction: "outbound", date: s.created_at, resend_id: s.id, subject: s.subject,
            from_email: s.from, to_email: s.to, type: "sending",
          })))
        } catch { /* Resend sent list unavailable */ }
        try {
          let rows = await spokeComms("outbound")
          if (owner && owner !== "SHARED") rows = rows.filter((s) => String(s.from_email || "").toLowerCase().includes(owner.toLowerCase()))
          all.push(...rows.map((r) => ({ ...r, type: "sending" })))
        } catch (e) {
          console.log("Spoke outbound read error", String(e))
        }
      }
      const seen = new Set()
      const deduped = all.filter((a) => {
        const key = a.resend_id || a.id
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      deduped.sort((a, b) => +new Date(b.date || b.received_at) - +new Date(a.date || a.received_at))
      return json({ emails: deduped.slice(0, limit), count: deduped.length })
    }

    if (action === "get") {
      if (!caller.isAdmin) return json({ error: "Access denied." }, 403)
      const { id } = await req.json()
      const RESEND_KEY = Deno.env.get("RESEND_API_KEY")!
      try {
        const r = await fetch(`https://api.resend.com/emails/receiving/${id}`, {
          headers: { Authorization: `Bearer ${RESEND_KEY}` },
        })
        if (r.ok) return json(await r.json())
      } catch { /* try sending API next */ }
      const { data, error } = await resend.emails.get(id)
      if (!error && data) return json(data)
      // Fallback: stored Spoke communication (by entity id, slug, or message id)
      const { data: rows } = await spoke.from("entities").select("*")
        .eq("app_slug", APP_SLUG).eq("entity_type", COMM).or(commMatchFilter(String(id))).limit(1)
      const row = rows?.[0]
      if (!row) throw error || new Error(`email not found: ${id}`)
      const f = flatten(row)
      return json({
        ...f,
        from: f.from_email,
        to: f.to_emails || [],
        text: f.text_body || "",
        html: f.html_body || "",
        created_at: f.received_at || f.created_at,
      })
    }

    if (action === "delete") {
      if (!caller.isAdmin) return json({ error: "Access denied." }, 403)
      const body = await req.json()
      const ids: string[] = Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : []
      const RESEND_KEY = Deno.env.get("RESEND_API_KEY")!
      const results: Row[] = []
      for (const id of ids) {
        const deletedFrom: string[] = []
        try {
          const r1 = await fetch(`https://api.resend.com/emails/receiving/${id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${RESEND_KEY}` },
          })
          if (r1.ok) deletedFrom.push("resend-receiving")
        } catch { /* ignore */ }
        try {
          const r2 = await fetch(`https://api.resend.com/emails/${id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${RESEND_KEY}` },
          })
          if (r2.ok) deletedFrom.push("resend-sending")
        } catch { /* ignore */ }
        try {
          const archived = await archiveCommunications(spoke, String(id), caller.email)
          if (archived > 0) deletedFrom.push("spoke-archived")
        } catch (e) {
          console.log("Spoke archive error", String(e))
        }
        results.push({ id, deletedFrom, ok: deletedFrom.length > 0 })
      }
      return json({ ok: true, results, count: results.length })
    }

    if (action === "bulk-delete") {
      if (!caller.isAdmin) return json({ error: "Access denied." }, 403)
      const { filter, olderThan, fromDomain, subjectContains, ids } = await req.json()
      const RESEND_KEY = Deno.env.get("RESEND_API_KEY")!
      let toDelete: string[] = ids || []
      if (!toDelete.length && filter) {
        const all: Row[] = []
        let after: string | null = null
        while (true) {
          const apiUrl = `https://api.resend.com/emails/receiving?limit=100${after ? `&after=${after}` : ""}`
          const r = await fetch(apiUrl, { headers: { Authorization: `Bearer ${RESEND_KEY}` } })
          const body = await r.json()
          const data = body.data || []
          if (data.length === 0) break
          all.push(...data)
          if (!body.has_more) break
          after = data[data.length - 1].id
          if (all.length > 2000) break
        }
        toDelete = all.filter((m: Row) => {
          if (olderThan && new Date(m.created_at) > new Date(olderThan)) return false
          if (fromDomain && !String(m.from).toLowerCase().includes(String(fromDomain).toLowerCase())) return false
          if (subjectContains && !String(m.subject).toLowerCase().includes(String(subjectContains).toLowerCase())) return false
          return true
        }).map((m: Row) => m.id)
      }
      let deleted = 0
      for (const id of toDelete.slice(0, 100)) {
        try {
          await fetch(`https://api.resend.com/emails/receiving/${id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${RESEND_KEY}` },
          })
          await archiveCommunications(spoke, String(id), caller.email)
          deleted++
        } catch { /* ignore */ }
      }
      return json({ ok: true, requested: toDelete.length, deleted })
    }

    if (action === "send") {
      if (!caller.isAdmin) return json({ error: "Access denied." }, 403)
      const { to, subject, html, from } = await req.json()
      const fromAddr = from || "Team Cloudbaud <team@cloudbaud.com>"
      const { data, error } = await resend.emails.send({ from: fromAddr, to, subject, html })
      if (error) throw error
      // Record the outbound message as a Spoke communication (non-fatal if it fails).
      try {
        const sentId = (data as Row | null)?.id || null
        const comm = commPayloadFromResend({ id: sentId, from: fromAddr, to, subject, html }, "outbound", {
          sent_by: caller.email,
          received_at: new Date().toISOString(),
        })
        await upsertEntity(spoke, COMM, commSlug(sentId), comm.subject, comm, "send", caller.email)
      } catch (e) {
        console.log("Spoke outbound record error", String(e))
      }
      return json(data)
    }

    return json({ error: `unknown action: ${action}` }, 404)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
