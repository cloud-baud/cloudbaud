import React, { useState, useEffect, useCallback } from 'react';
import { UnifiedInbox } from '../../../../Synolic.Core/src/ui/inbox/UnifiedInbox';
import inboxIndex from '@/data/emails/cloudbaud.com/inbox-list.json';
import sentIndex from '@/data/emails/cloudbaud.com/sent-list.json';

// RUNTIME CUSTOM FOLDERS: Set by cloudbaud.com at runtime, NOT by Synolic.Core
// These are passed to UnifiedInbox via folders prop. Core only knows generic folders.
const PIPELINE_FOLDERS = [
  { id: 'all', label: 'All', icon: '📧' },
  { id: 'inbox', label: 'Inbox', icon: '📥', isGroup: true },
  { id: 'prospects', label: 'Prospects', icon: '🎯', parentId: 'inbox', color: 'bg-blue-500', stage: 'Prospects' },
  { id: 'qualify', label: 'Qualify', icon: '💰', parentId: 'inbox', color: 'bg-yellow-500', stage: 'Qualify' },
  { id: 'develop', label: 'Develop', icon: '📄', parentId: 'inbox', color: 'bg-orange-500', stage: 'Develop' },
  { id: 'solution', label: 'Solution', icon: '📅', parentId: 'inbox', color: 'bg-purple-500', stage: 'Solution' },
  { id: 'proof', label: 'Proof', icon: '🧪', parentId: 'inbox', color: 'bg-green-500', stage: 'Proof' },
  { id: 'applied', label: 'Applied', icon: '📤', parentId: 'inbox', color: 'bg-slate-500', stage: 'Applied' },
  { id: 'inbox_general', label: 'General', icon: '📥', parentId: 'inbox' },
  { id: 'sent', label: 'Sent', icon: '📤' },
  { id: 'rejected', label: 'Rejected', icon: '❌' },
  { id: 'deleted', label: 'Deleted', icon: '🗑️' },
];

const JOB_RE = /(job|role|position|opportunity|opening|hiring|consultant|engineer)/i;
const CONTRACT_RE = /(contract|1099|c2c|corp\s*to\s*corp|corp2corp|independent contractor|w2)/i;
const REMOTE_RE = /(remote|work from home|wfh|fully remote|remote-first|distributed)/i;

function isProspectEmail(subject='', body='') {
  const text = `${subject} ${body}`.toLowerCase();
  return JOB_RE.test(text) && CONTRACT_RE.test(text) && REMOTE_RE.test(text);
}
function parseCompany(subject, from) {
  const part = subject.split(/[-–|]/)[0]?.trim();
  if (part && part.length < 60) return part;
  return from?.split('@')[0] || 'Unknown';
}

export default function CloudBaudInboxPage() {
  // FIXED: Stale-while-revalidate - start with cached for instant paint, then live refresh
  const [inboxMessages, setInboxMessages] = useState(() => 
    (inboxIndex?.messages || []).map((m) => { 
      const isProspect = isProspectEmail(m.subject || '', m.body || m.text || m.preview || '');
      return { 
        ...m, direction: 'inbound', folderId: isProspect ? 'prospects' : 'inbox_general',
        pipeline_stage: isProspect ? 'Prospects' : 'Inbox',
        createdAt: m.createdAt || m.created_at || m.received_at || new Date().toISOString()
      };
    })
  );
  const [sentMessages, setSentMessages] = useState(() =>
    (sentIndex?.messages || []).map((m) => ({ 
      ...m, direction: 'outbound', folderId: 'sent', pipeline_stage: 'Sent',
      from: m.from || m.from_email || 'support@cloudbaud.com',
      createdAt: m.sentAt || m.createdAt || m.created_at || new Date().toISOString(),
      preview: m.text ? m.text.slice(0,100) : m.preview || m.snippet || '',
      body: m.text || m.body || ''
    }))
  );
  const [prospects, setProspects] = useState([]);
  const [loading, setLoading] = useState(true); // spinning on open while stale shows
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastSync, setLastSync] = useState(inboxIndex?.syncedAt || null);
  const [isLive, setIsLive] = useState(false);

  const fetchLiveFromResend = useCallback(async () => {
    setLoading(true); // always spin, even for background refresh over stale
    setError(null);
    try {
      const url = import.meta.env?.VITE_SUPABASE_URL;
      const key = import.meta.env?.VITE_SUPABASE_ANON_KEY;
      if (!url || !key) {
        console.error('Missing VITE_SUPABASE_URL or ANON_KEY');
        setError('Missing env - showing cached from ' + (inboxIndex?.syncedAt || 'yesterday'));
        setIsLive(false);
        return;
      }
      const cacheBuster = `t=${Date.now()}`;
      const resInbox = await fetch(`${url}/functions/v1/emails/list?type=inbox&limit=500&${cacheBuster}`, {
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
      });
      if (!resInbox.ok) {
        const txt = await resInbox.text();
        throw new Error(`Inbox list ${resInbox.status}: ${txt.slice(0,200)}`);
      }
      const dataInbox = await resInbox.json();
      const resSent = await fetch(`${url}/functions/v1/emails/list?type=sent&limit=100&${cacheBuster}`, {
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
      });
      const dataSent = resSent.ok ? await resSent.json() : { emails: [] };

      let jobProspects = [];
      try {
        const r = await fetch(`${url}/rest/v1/job_prospects?select=*&order=created_at.desc&limit=200&${cacheBuster}`, {
          headers: { apikey: key, Authorization: `Bearer ${key}`, 'Cache-Control': 'no-cache' }
        });
        if (r.ok) jobProspects = await r.json();
      } catch (err) {
        console.debug('Failed to fetch job_prospects from rest:', err);
      }
      if (jobProspects.length === 0) {
        try {
          const r2 = await fetch(`${url}/functions/v1/emails/prospects?${cacheBuster}`, {
            headers: { Authorization: `Bearer ${key}`, 'Cache-Control': 'no-cache' }
          });
          if (r2.ok) { const j = await r2.json(); jobProspects = j.prospects || j.data || []; }
        } catch (err) {
          console.debug('Failed to fetch prospects from function:', err);
        }
      }
      setProspects(jobProspects);

      if (dataInbox.emails?.length > 0) {
        const liveInbox = dataInbox.emails.map((m) => {
          const subject = m.subject || '(no subject)';
          const body = m.snippet || '';
          const match = jobProspects.find(p => 
            (p.thread_id && p.thread_id === m.id) ||
            (p.subject && subject.toLowerCase().includes(p.subject.toLowerCase().slice(0,20))) ||
            (p.sender_email && m.from_email && p.sender_email.toLowerCase() === m.from_email.toLowerCase() && Math.abs(new Date(p.created_at) - new Date(m.date || m.received_at)) < 86400000*7)
          );
          let stage = match?.pipeline_stage || match?.folder || null;
          if (!stage) stage = isProspectEmail(subject, body + ' ' + (m.from_email||'')) ? 'Prospects' : 'Inbox';
          // Map stage to leaf folderId - never use 'inbox' group as folderId
          let folderId = stage.toLowerCase();
          if (folderId.includes('prospect')) folderId = 'prospects';
          else if (folderId === 'inbox' || folderId === 'general') folderId = 'inbox_general';
          // keep only known leaf ids
          const validLeafs = ['prospects','qualify','develop','solution','proof','applied','inbox_general','rejected','deleted','sent'];
          if (!validLeafs.includes(folderId)) folderId = 'inbox_general';
          return {
            id: m.resend_id || m.id,
            from: m.from_email || m.from,
            to: m.to_email || m.to,
            subject,
            preview: m.snippet || body || subject || '',
            body: m.snippet || '',
            createdAt: m.date || m.received_at || m.created_at,
            direction: 'inbound',
            folderId,
            pipeline_stage: stage,
            reference_id: match?.reference_id || null,
            fit_score: match?.fit_score || null,
            company: match?.company || parseCompany(subject, m.from_email || m.from),
            role: match?.role || subject,
            contract_type: match?.contract_type || (body.match(/(contract|1099|C2C|W2)/i)?.[0] || ''),
            rate: match?.rate || (body.match(/\$[\d,]+\/?\s*(hr|hour|k)?/i)?.[0] || ''),
            status: match?.status || 'new',
            message_id: m.resend_id || m.id,
          };
        });
        setInboxMessages(liveInbox);
        setLastSync(new Date().toISOString());
        setIsLive(true);
        console.log(`LIVE refresh: ${liveInbox.length} emails (was ${inboxMessages.length} cached)`);
      }
      if (dataSent.emails?.length > 0) {
        setSentMessages(dataSent.emails.map((m) => ({
          id: m.resend_id || m.id,
          from: m.from_email || m.from || 'support@cloudbaud.com',
          to: m.to_email || m.to,
          subject: m.subject || '(no subject)',
          preview: m.subject || '',
          body: '',
          createdAt: m.date || m.created_at,
          direction: 'outbound',
          folderId: 'sent',
          pipeline_stage: 'Sent',
        })));
      }
    } catch (e) {
      console.error('Live fetch failed', e);
      setError(e.message);
      setIsLive(false);
    } finally {
      setLoading(false);
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => { 
    // On open: show cached instantly, then background refresh
    fetchLiveFromResend(); 
  }, [fetchLiveFromResend]);

  const prospectMessages = prospects.filter(p => !inboxMessages.find(m => m.reference_id === p.reference_id)).map(p => ({
    id: p.reference_id,
    from: p.sender_email || p.company || 'prospect',
    to: 'team@cloudbaud.com',
    subject: p.role || p.subject || `${p.company} - ${p.role}`,
    preview: p.body_excerpt || p.description || '',
    body: p.description || p.body_excerpt || '',
    createdAt: p.created_at,
    direction: 'inbound',
    folderId: (p.pipeline_stage||'Prospects').toLowerCase().includes('prospect') ? 'prospects' : (p.pipeline_stage||'').toLowerCase() || 'prospects',
    pipeline_stage: p.pipeline_stage || 'Prospects',
    reference_id: p.reference_id,
    fit_score: p.fit_score,
    company: p.company,
    role: p.role,
    contract_type: p.contract_type,
    rate: p.rate,
    status: p.status,
  }));

  const allMessages = [...inboxMessages, ...prospectMessages, ...sentMessages].sort((a,b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  const handleSend = async (msg, text) => {
    const url = import.meta.env?.VITE_SUPABASE_URL;
    const key = import.meta.env?.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) { alert('Mock send - env missing'); return; }
    const res = await fetch(url + '/functions/v1/emails/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ tenant: 'cloudbaud', domain: 'cloudbaud.com', inboundId: msg.id, to: msg.from, text, subject: `Re: ${msg.subject}` })
    });
    const data = await res.json();
    if (!res.ok) alert('Send failed: ' + data.error);
    else alert('Sent');
  };

  const handleDelete = async (ids) => {
    const url = import.meta.env?.VITE_SUPABASE_URL;
    const key = import.meta.env?.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    setInboxMessages(prev => prev.filter(m => !ids.includes(m.id)));
    setSentMessages(prev => prev.filter(m => !ids.includes(m.id)));
    try {
      await fetch(`${url}/functions/v1/emails/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ ids })
      });
      setTimeout(() => fetchLiveFromResend(), 800);
    } catch (err) {
      console.debug('Delete error:', err);
      fetchLiveFromResend();
    }
  };

  const handleMoveToStage = async (id, newStage) => {
    const url = import.meta.env?.VITE_SUPABASE_URL;
    const key = import.meta.env?.VITE_SUPABASE_ANON_KEY;
    const msg = allMessages.find(m=>m.id===id);
    const refId = msg?.reference_id || id;
    if (!refId) return;
    setProspects(prev => prev.map(p => p.reference_id===refId ? {...p, pipeline_stage: newStage} : p));
    setInboxMessages(prev => prev.map(m => m.reference_id===refId || m.id===id ? {...m, pipeline_stage: newStage, folderId: newStage.toLowerCase()} : m));
    try {
      await fetch(`${url}/rest/v1/job_prospects?reference_id=eq.${refId}`, {
        method: 'PATCH',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ pipeline_stage: newStage, status: newStage.toLowerCase() })
      });
      await fetch(`${url}/functions/v1/emails/move-stage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ reference_id: refId, pipeline_stage: newStage })
      });
    } catch(e) { console.log('move failed', e); }
  };

  const pipelineCounts = PIPELINE_FOLDERS.map(f => ({
    ...f,
    count: f.id==='all' ? allMessages.length : allMessages.filter(m => {
      const fid = (m.folderId||'').toLowerCase();
      if (f.id==='inbox') return ['prospects','qualify','develop','solution','proof','applied','inbox_general'].includes(fid);
      return fid === f.id;
    }).length
  }));

  return (
    <div>
      <div className="flex items-center gap-2 px-4 py-2.5 bg-muted/30 border-b text-sm flex-wrap">
        <button onClick={() => fetchLiveFromResend()} disabled={loading} className="px-3 py-1.5 rounded bg-primary text-primary-foreground disabled:opacity-50 text-sm font-medium">
          {loading ? '⟳ Syncing...' : isLive ? '↻ Sync' : '↻ Sync (cached)'}
        </button>
        <span className={`${isLive ? 'text-green-600' : 'text-amber-600'} text-muted-foreground`}>
          {initialLoading ? `Loading cached (${inboxMessages.length})...` : lastSync ? `${isLive ? 'Live' : 'Cached'} • Last sync: ${new Date(lastSync).toLocaleString()} • Inbox ${inboxMessages.length} + Sent ${sentMessages.length} + Pipeline ${prospects.length}` : `${inboxMessages.length} emails + ${prospects.length} prospects`}
          {loading && ' • updating...'}
        </span>
        {error && <span className="text-red-600 text-xs">{error}</span>}
        <div className="flex gap-1 ml-2">
          {pipelineCounts.filter(f=>['prospects','qualify','develop','solution','proof'].includes(f.id)).map(f=>(
            <span key={f.id} className="px-2 py-0.5 rounded-full bg-muted text-xs">{f.icon} {f.count}</span>
          ))}
        </div>
      </div>
      <UnifiedInbox 
        tenant="cloudbaud" 
        domain="cloudbaud.com" 
        folders={PIPELINE_FOLDERS} 
        messages={allMessages} 
        title={`cloudbaud.com - ${isLive ? 'Live' : 'Cached (refreshing...)'}`} 
        onReply={handleSend} 
        onDelete={handleDelete} 
        onMoveToStage={handleMoveToStage}
        onRefresh={() => fetchLiveFromResend()} 
      />
    </div>
  );
}
