// ConsultingDashboard - NO inner logout, uses shared supabase singleton
import React, { useState, useEffect, useMemo } from 'react';
import { Briefcase, Plus, Search, MoreHorizontal, Pencil, Trash2, FolderKanban, Table as TableIcon, AlertTriangle } from 'lucide-react';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Badge } from '@/shared/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/shared/ui/dropdown-menu';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/shared/ui/dialog';
import { supabase } from '@/shared/lib/supabase.js'; // SINGLETON - do NOT createClient here

const HUB_PUBLISHABLE_KEY = import.meta.env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '';
const HUB_URL = import.meta.env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || import.meta.env.VITE_SUPABASE_HUB_URL || 'https://mvyavzjzdinelcufpzek.supabase.co';
const EDGE_URL = `${HUB_URL}/functions/v1/spoke-data`;

async function callSpoke(action, payload = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Not authenticated');
  const res = await fetch(EDGE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${session.access_token}`,
      'apikey': HUB_PUBLISHABLE_KEY
    },
    body: JSON.stringify({ action, ...payload })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Spoke call failed');
  return json.data;
}

export const STAGES = [
  { id: 'prospect', label: 'Prospect', color: 'bg-slate-100 text-slate-600', prob: 10 },
  { id: 'qualify', label: 'Qualify', color: 'bg-blue-50 text-blue-700 border-blue-200', prob: 25 },
  { id: 'develop', label: 'Develop', color: 'bg-purple-50 text-purple-700 border-purple-200', prob: 45 },
  { id: 'solution', label: 'Solution', color: 'bg-amber-50 text-amber-700 border-amber-200', prob: 65 },
  { id: 'proof', label: 'Proof', color: 'bg-orange-50 text-orange-700 border-orange-200', prob: 85 },
  { id: 'close', label: 'Close', color: 'bg-emerald-50 text-emerald-700 border-emerald-200', prob: 100 },
];

const ConsultingDashboard = () => {
  const [viewMode, setViewMode] = useState('kanban');
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [form, setForm] = useState({ title: '', client: '', client_name: '', deal_value: '', stage: 'prospect', probability: 10, expected_close_date: '', status: 'Active', description: '' });

  useEffect(() => {
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) { setUser(session.user); await fetchProjects(); }
      else setLoading(false);
      const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_e, sess) => {
        if (sess?.user) { setUser(sess.user); await fetchProjects(); }
        else { setUser(null); setProjects([]); }
      });
      return () => subscription.unsubscribe();
    };
    init();
  }, []);

  const fetchProjects = async () => {
    setLoading(true);
    try {
      const data = await callSpoke('list', { table: 'consulting_projects', schema: 'saas' });
      setProjects(data || []);
    } catch (e) {
      console.error('SPOKE via Edge:', e);
    }
    setLoading(false);
  };

  const filtered = useMemo(() => projects.filter(p => {
    const ms = !search || p.title?.toLowerCase().includes(search.toLowerCase()) || (p.client||p.client_name||'').toLowerCase().includes(search.toLowerCase());
    const mf = stageFilter==='all' || (p.stage||'prospect')===stageFilter;
    return ms && mf;
  }), [projects, search, stageFilter]);

  const handleCreate = async () => {
    if (!form.title.trim()) return alert('Title required');
    const payload = { title: form.title.trim(), client: form.client.trim()||null, client_name: form.client.trim()||form.client_name.trim()||null, deal_value: form.deal_value ? Number(form.deal_value) : null, stage: form.stage, probability: Number(form.probability)||10, expected_close_date: form.expected_close_date||null, status: form.status||'Active' };
    try {
      const data = await callSpoke('create', { table: 'consulting_projects', schema: 'saas', payload });
      setProjects(prev => [data, ...prev]); setIsCreateOpen(false);
      setForm({ title: '', client: '', client_name: '', deal_value: '', stage: 'prospect', probability: 10, expected_close_date: '', status: 'Active', description: '' });
    } catch (e) { alert(`Create failed: ${e.message}`); }
  };

  const handleUpdate = async () => {
    if (!editing) return;
    try {
      const data = await callSpoke('update', { table: 'consulting_projects', schema: 'saas', id: editing.id, payload: form });
      setProjects(prev => prev.map(p => p.id===editing.id ? data : p));
      setIsEditOpen(false); setEditing(null);
    } catch (e) { alert(`Update failed: ${e.message}`); }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await callSpoke('delete', { table: 'consulting_projects', schema: 'saas', id: deleteId });
      setProjects(prev => prev.filter(p => p.id!==deleteId));
      setDeleteId(null);
    } catch (e) { alert(`Delete failed: ${e.message}`); }
  };

  return (
    <div className="p-4">
      {/* HEADER - Logout REMOVED, only New remains. Global logout is top-right in app shell */}
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center gap-3">
          <Briefcase className="w-6 h-6" />
          <h1 className="text-xl font-bold">Consulting</h1>
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => setIsCreateOpen(true)} className="bg-indigo-600 hover:bg-indigo-700">
            <Plus className="w-4 h-4 mr-1" />New
          </Button>
        </div>
      </div>

      <div className="flex gap-2 mb-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <Input placeholder="Search..." value={search} onChange={e=>setSearch(e.target.value)} className="pl-8 h-9" />
        </div>
        <select value={stageFilter} onChange={e=>setStageFilter(e.target.value)} className="h-9 rounded-md border px-2 text-sm">
          <option value="all">All stages</option>{STAGES.map(s=> <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <Button variant={viewMode==='kanban'?'default':'outline'} size="sm" onClick={()=>setViewMode('kanban')}><FolderKanban className="w-4 h-4" /></Button>
        <Button variant={viewMode==='table'?'default':'outline'} size="sm" onClick={()=>setViewMode('table')}><TableIcon className="w-4 h-4" /></Button>
      </div>

      {loading ? <div className="text-sm text-slate-500">Loading saas.consulting_projects...</div> : viewMode==='kanban' ? <KanbanView projects={filtered} onStageChange={async (id, stage)=>{ try { const data=await callSpoke('update', {table:'consulting_projects', schema:'saas', id, payload:{stage}}); setProjects(p=>p.map(x=>x.id===id?data:x)); } catch(e){ alert(e.message);} }} onEdit={p=>{ setEditing(p); setForm(p); setIsEditOpen(true); }} onDelete={setDeleteId} /> : <TableView projects={filtered} onStageChange={async (id, stage)=>{ try { const data=await callSpoke('update', {table:'consulting_projects', schema:'saas', id, payload:{stage}}); setProjects(p=>p.map(x=>x.id===id?data:x)); } catch(e){ alert(e.message);} }} onEdit={p=>{ setEditing(p); setForm(p); setIsEditOpen(true); }} onDelete={setDeleteId} />}

      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}><DialogContent className="sm:max-w-[560px]"><DialogHeader><DialogTitle>New Project - saas.consulting_projects</DialogTitle></DialogHeader><div className="grid gap-3 py-2"><Input placeholder="Title" value={form.title} onChange={e=>setForm({...form, title:e.target.value})} /><div className="grid grid-cols-2 gap-2"><Input placeholder="Client" value={form.client} onChange={e=>setForm({...form, client:e.target.value})} /><Input type="number" placeholder="Deal value" value={form.deal_value} onChange={e=>setForm({...form, deal_value:e.target.value})} /></div></div><Button onClick={handleCreate} className="bg-indigo-600 hover:bg-indigo-700">Create</Button></DialogContent></Dialog>
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}><DialogContent className="sm:max-w-[560px]"><DialogHeader><DialogTitle>Edit - {editing?.title}</DialogTitle></DialogHeader><div className="grid gap-3 py-2"><Input value={form.title} onChange={e=>setForm({...form, title:e.target.value})} /></div><Button onClick={handleUpdate} className="bg-indigo-600 hover:bg-indigo-700">Save</Button></DialogContent></Dialog>
      <Dialog open={!!deleteId} onOpenChange={()=>setDeleteId(null)}><DialogContent className="sm:max-w-[400px]"><DialogHeader><DialogTitle className="flex items-center gap-2"><AlertTriangle className="w-5 h-5 text-amber-500" />Delete?</DialogTitle></DialogHeader><Button variant="destructive" onClick={handleDelete}>Delete</Button></DialogContent></Dialog>
    </div>
  );
};

const KanbanView = ({ projects, onStageChange, onEdit, onDelete }) => (
  <div className="flex gap-3 overflow-x-auto pb-4">
    {STAGES.map(stage => {
      const items = projects.filter(p => (p.stage||'prospect')===stage.id);
      return (
        <div key={stage.id} className="min-w-[300px] w-[300px] bg-white rounded-lg border flex flex-col max-h-[calc(100vh-200px)]">
          <div className="p-3 border-b sticky top-0 bg-white rounded-t-lg"><div className="flex justify-between items-center"><span className="text-[11px] font-bold uppercase">{stage.label}</span><Badge className={cn("text-[10px] border", stage.color)}>{stage.prob}%</Badge></div><div className="text-[10px] text-slate-400 mt-1">{items.length} deals</div></div>
          <div className="p-2 space-y-2 overflow-y-auto flex-1">
            {items.map(p => (
              <div key={p.id} onClick={()=>onEdit(p)} className="bg-slate-50 p-3 rounded-lg border shadow-sm hover:shadow-md cursor-pointer hover:border-indigo-300">
                <div className="flex justify-between items-start"><h4 className="text-sm font-semibold pr-2">{p.title}</h4><div onClick={e=>e.stopPropagation()}><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-6 w-6"><MoreHorizontal className="h-3.5 w-3.5" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-52"><DropdownMenuLabel className="text-[10px] uppercase">Move Stage</DropdownMenuLabel>{STAGES.map(s=> <DropdownMenuItem key={s.id} onClick={e=>{ e.stopPropagation(); onStageChange(p.id, s.id); }}>{s.label}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu></div></div>
                <p className="text-[11px] text-slate-500 mt-1">{p.client||p.client_name||'No client'} {p.deal_value?`• $${Number(p.deal_value).toLocaleString()}`:''}</p>
              </div>
            ))}
          </div>
        </div>
      )
    })}
  </div>
);

const TableView = ({ projects, onStageChange, onEdit, onDelete }) => (
  <div className="bg-white rounded-lg border overflow-hidden"><table className="w-full text-sm"><thead className="bg-slate-50 text-[11px] uppercase text-slate-500"><tr><th className="text-left p-3">Title</th><th className="text-left p-3">Client</th><th className="text-left p-3">Stage</th><th className="text-left p-3">Value</th><th className="text-right p-3">Actions</th></tr></thead><tbody className="divide-y">{projects.map(p=> <tr key={p.id} className="hover:bg-slate-50"><td className="p-3 font-medium cursor-pointer hover:text-indigo-600" onClick={()=>onEdit(p)}>{p.title}</td><td className="p-3 text-xs">{p.client||p.client_name||'—'}</td><td className="p-3"><select value={p.stage||'prospect'} onChange={e=>onStageChange(p.id, e.target.value)} className="h-7 text-xs rounded border px-2">{STAGES.map(s=> <option key={s.id} value={s.id}>{s.label}</option>)}</select></td><td className="p-3 text-xs font-mono">{p.deal_value?`$${Number(p.deal_value).toLocaleString()}`:'—'}</td><td className="p-3 text-right"><Button variant="ghost" size="icon" className="h-7 w-7" onClick={()=>onEdit(p)}><Pencil className="w-3.5 h-3.5" /></Button><Button variant="ghost" size="icon" className="h-7 w-7 text-red-500" onClick={()=>onDelete(p.id)}><Trash2 className="w-3.5 h-3.5" /></Button></td></tr>)}</tbody></table></div>
);

export default ConsultingDashboard;
