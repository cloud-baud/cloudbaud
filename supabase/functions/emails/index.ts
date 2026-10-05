import { serve } from "https://deno.land/std@0.224.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0"
import { Resend } from "https://esm.sh/resend@4.0.0"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS"
}

const OWNER_MAP: Record<string, string> = {
  "david@cloudbaud.com": "David",
  "madhuban@cloudbaud.com": "Madhuban",
  "manash@cloudbaud.com": "Manash",
  "deepika@cloudbaud.com": "Deepika",
  "suhavi@cloudbaud.com": "Suhavi",
  "team@cloudbaud.com": "SHARED",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors })
  }

  const url = new URL(req.url)
  const action = url.pathname.split("/").pop() || ""

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  )
  const resend = new Resend(Deno.env.get("RESEND_API_KEY")!)

  try {
    if (action === "inbound") {
      const payload = await req.json()
      const d = payload.data || payload
      const toRaw = Array.isArray(d.to)? d.to[0] : d.to || ""
      const to = String(toRaw).toLowerCase()
      const owner = OWNER_MAP[to] || null
      const scope = owner && owner!== "SHARED"? "personal" : "shared"
      const { error } = await supabase.schema("saas").from("inbox_emails").insert({
        owner, scope,
        from_email: d.from || d.from_email || "",
        to_email: Array.isArray(d.to)? d.to : [d.to].filter(Boolean),
        subject: d.subject || "(no subject)",
        snippet: (d.text || d.html || "").toString().slice(0, 200),
        resend_id: d.email_id || d.id || d.message_id || null,
      })
      if (error) throw error
      return new Response(JSON.stringify({ ok: true }), { headers: cors })
    }

    // PIPELINE: list job_prospects - folderized inbox source
    if (action === "prospects") {
      const stage = url.searchParams.get("stage") || url.searchParams.get("pipeline_stage")
      let query = supabase.from("job_prospects").select("*").order("created_at", { ascending: false }).limit(500)
      if (stage && stage !== 'all') {
        query = query.ilike("pipeline_stage", `%${stage}%`)
      }
      const { data, error } = await query
      if (error) throw error
      
      // Group counts by stage for folder badges
      const counts: Record<string, number> = {}
      data.forEach((p: any) => {
        const s = p.pipeline_stage || 'Prospects'
        counts[s] = (counts[s]||0)+1
      })
      
      return new Response(JSON.stringify({ prospects: data, data, counts, count: data.length }), { headers: cors })
    }

    // PIPELINE: move to stage
    if (action === "move-stage") {
      const { reference_id, pipeline_stage, status } = await req.json()
      const newStage = pipeline_stage
      const newStatus = status || newStage.toLowerCase()
      
      // Update job_prospects
      const { data, error } = await supabase.from("job_prospects")
        .update({ 
          pipeline_stage: newStage, 
          status: newStatus,
          ...(newStage==='Qualify' ? { qualified_at: new Date().toISOString(), price_agreed_at: new Date().toISOString() } : {}),
          ...(newStage==='Develop' ? { developed_at: new Date().toISOString() } : {}),
          ...(newStage==='Solution' ? { solution_at: new Date().toISOString(), interview_scheduled_at: new Date().toISOString() } : {}),
          ...(newStage==='Proof' ? { proof_at: new Date().toISOString(), interview_conducted_at: new Date().toISOString() } : {}),
        })
        .eq("reference_id", reference_id)
        .select("id, reference_id, pipeline_stage, status")
        .single()
      
      if (error) throw error
      return new Response(JSON.stringify({ ok: true, data }), { headers: cors })
    }

    // PIPELINE: classify email as prospect (create job_prospect from email)
    if (action === "classify-prospect") {
      const { email_id, subject, body, from_email, from_name } = await req.json()
      
      const JOB_RE = /(job|role|position|opportunity|opening|hiring|consultant|engineer)/i
      const CONTRACT_RE = /(contract|1099|c2c|corp\s*to\s*corp|corp2corp|independent contractor|w2)/i
      const REMOTE_RE = /(remote|work from home|wfh|fully remote|remote-first|distributed)/i
      const text = `${subject} ${body}`.toLowerCase()
      const isProspect = JOB_RE.test(text) && CONTRACT_RE.test(text) && REMOTE_RE.test(text)
      
      if (!isProspect) {
        return new Response(JSON.stringify({ isProspect: false, reason: "Needs job + contract/1099/C2C + remote" }), { headers: cors })
      }
      
      const refId = `CB-JOB-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.random().toString(36).substring(2,6).toUpperCase()}`
      const contractMatch = body.match(/(contract|1099|C2C|W2|Corp to Corp)/i)
      const rateMatch = body.match(/\$[\d,]+\/?\s*(hr|hour|k)?/i)
      
      const insert = {
        reference_id: refId,
        thread_id: email_id,
        subject: subject?.slice(0,500),
        body_excerpt: body?.slice(0,2000),
        sender_email: from_email,
        sender_name: from_name,
        company: subject?.split(/[-–|]/)[0]?.trim().slice(0,80) || from_name || 'Unknown',
        role: subject?.slice(0,200),
        contract_type: contractMatch?.[0]?.toLowerCase() || 'contract',
        rate: rateMatch?.[0] || 'Market',
        location: 'Remote',
        description: body?.slice(0,5000),
        is_job: true,
        allows_contract: true,
        is_remote: true,
        is_prospect: true,
        folder: 'Prospects',
        pipeline_stage: 'Prospects',
        status: 'new',
        fit_score: 0,
      }
      
      const { data, error } = await supabase.from("job_prospects").insert(insert).select("id, reference_id, pipeline_stage").single()
      if (error) throw error
      return new Response(JSON.stringify({ isProspect: true, referenceId: data.reference_id, prospect: data }), { headers: cors })
    }

    if (action === "list" || action === "resend-inbox" || action === "emails") {
      const RESEND_KEY = Deno.env.get("RESEND_API_KEY")
      const RESEND_KEY_CHECK = RESEND_KEY
      if (!RESEND_KEY_CHECK) {
        console.error("Missing RESEND_API_KEY env")
        return new Response(JSON.stringify({ error: "Missing RESEND_API_KEY in edge secrets", emails: [], count: 0 }), { status: 500, headers: cors })
      }
      const owner = url.searchParams.get("owner")
      const type = url.searchParams.get("type") || "all"
      const limit = parseInt(url.searchParams.get("limit") || "500")
      let all: any[] = []
      if (type === "all" || type === "inbox" || type === "receiving") {
        try {
          let q = supabase.schema("saas").from("inbox_emails").select("*").order("received_at", { ascending: false }).limit(100)
          if (owner === "SHARED") q = q.eq("scope", "shared")
          else if (owner) q = q.eq("owner", owner)
          const { data } = await q
          all.push(...(data || []).map((r: any) => ({
           ...r, direction: "inbound", date: r.received_at, from_email: r.from_email, to_email: r.to_email,
          })))
        } catch {}
        try {
          let after: string | null = null
          let receivingAll: any[] = []
          while (true) {
            const apiUrl = `https://api.resend.com/emails/receiving?limit=100${after ? `&after=${after}` : ''}`
            const r = await fetch(apiUrl, { headers: { Authorization: `Bearer ${RESEND_KEY}` } })
            const json = await r.json()
            const data = json.data || []
            if (data.length === 0) break
            receivingAll.push(...data)
            if (!json.has_more || receivingAll.length >= limit) break
            after = data[data.length - 1].id
            if (receivingAll.length > 5000) break
          }
          all.push(...receivingAll.slice(0, limit).map((m: any) => ({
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
          let list = (sent.data?.data || []) as any[]
          if (owner && owner!== "SHARED") list = list.filter((s) => s.from?.toLowerCase().includes(owner.toLowerCase()))
          all.push(...list.map((s: any) => ({
           ...s, direction: "outbound", date: s.created_at, resend_id: s.id, subject: s.subject,
            from_email: s.from, to_email: s.to, type: "sending",
          })))
        } catch {}
      }
      const seen = new Set()
      const deduped = all.filter(a => {
        const key = a.resend_id || a.id
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      deduped.sort((a, b) => +new Date(b.date || b.received_at) - +new Date(a.date || a.received_at))
      return new Response(JSON.stringify({ emails: deduped.slice(0, limit), count: deduped.length }), { headers: cors })
    }

    if (action === "get") {
      const { id } = await req.json()
      try {
        const RESEND_KEY = Deno.env.get("RESEND_API_KEY")!
        const r = await fetch(`https://api.resend.com/emails/receiving/${id}`, {
          headers: { Authorization: `Bearer ${RESEND_KEY}` }
        })
        if (r.ok) {
          const data = await r.json()
          return new Response(JSON.stringify(data), { headers: cors })
        }
      } catch {}
      const { data, error } = await resend.emails.get(id)
      if (error) throw error
      return new Response(JSON.stringify(data), { headers: cors })
    }

    if (action === "delete") {
      const body = await req.json()
      const ids: string[] = Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : []
      const RESEND_KEY = Deno.env.get("RESEND_API_KEY")!
      let results: any[] = []
      for (const id of ids) {
        let deletedFrom: string[] = []
        try {
          const r1 = await fetch(`https://api.resend.com/emails/receiving/${id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${RESEND_KEY}` }
          })
          if (r1.ok) deletedFrom.push('resend-receiving')
        } catch {}
        try {
          const r2 = await fetch(`https://api.resend.com/emails/${id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${RESEND_KEY}` }
          })
          if (r2.ok) deletedFrom.push('resend-sending')
        } catch {}
        try {
          await supabase.schema("saas").from("inbox_emails").delete().eq("resend_id", id)
          deletedFrom.push('supabase')
        } catch {}
        try {
          await supabase.schema("saas").from("inbox_emails").delete().eq("id", id)
        } catch {}
        results.push({ id, deletedFrom, ok: deletedFrom.length > 0 })
      }
      return new Response(JSON.stringify({ ok: true, results, count: results.length }), { headers: cors })
    }

    if (action === "bulk-delete") {
      const { filter, olderThan, fromDomain, subjectContains, ids } = await req.json()
      const RESEND_KEY = Deno.env.get("RESEND_API_KEY")!
      let toDelete: string[] = ids || []
      if (!toDelete.length && filter) {
        let all: any[] = []
        let after: string | null = null
        while (true) {
          const apiUrl = `https://api.resend.com/emails/receiving?limit=100${after ? `&after=${after}` : ''}`
          const r = await fetch(apiUrl, { headers: { Authorization: `Bearer ${RESEND_KEY}` } })
          const json = await r.json()
          const data = json.data || []
          if (data.length === 0) break
          all.push(...data)
          if (!json.has_more) break
          after = data[data.length - 1].id
          if (all.length > 2000) break
        }
        toDelete = all.filter((m: any) => {
          if (olderThan && new Date(m.created_at) > new Date(olderThan)) return false
          if (fromDomain && !String(m.from).toLowerCase().includes(fromDomain.toLowerCase())) return false
          if (subjectContains && !String(m.subject).toLowerCase().includes(subjectContains.toLowerCase())) return false
          return true
        }).map((m: any) => m.id)
      }
      let deleted = 0
      for (const id of toDelete.slice(0, 100)) {
        try {
          await fetch(`https://api.resend.com/emails/receiving/${id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${RESEND_KEY}` }
          })
          await supabase.schema("saas").from("inbox_emails").delete().eq("resend_id", id)
          deleted++
        } catch {}
      }
      return new Response(JSON.stringify({ ok: true, requested: toDelete.length, deleted }), { headers: cors })
    }

    if (action === "send") {
      const { to, subject, html, from } = await req.json()
      const { data, error } = await resend.emails.send({
        from: from || "Team Cloudbaud <team@cloudbaud.com>",
        to, subject, html,
      })
      if (error) throw error
      return new Response(JSON.stringify(data), { headers: cors })
    }

    return new Response(JSON.stringify({ error: `unknown action: ${action}` }), { status: 404, headers: cors })
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: cors })
  }
})
