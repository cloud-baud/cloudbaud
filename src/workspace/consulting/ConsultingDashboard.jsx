// ConsultingDashboard — consulting pipeline backed by Synolic primitives.
// Data: Spoke saas.entities (entity_type = 'consulting_project', owner-scoped) via the canonical /api/entities
// gateway (spokeEntitiesClient); every write is audited in append-only saas.events. Archive = soft-archive.
// UI: inline editor pane + inline confirmations (ui.no_modal_dialogs_mobile_first), semantic theme tokens only.
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Briefcase, Plus, Search, MoreHorizontal, Pencil, Archive, FolderKanban, Table as TableIcon, X, AlertTriangle } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Badge } from '@/shared/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/shared/ui/dropdown-menu';
import { supabase } from '@/shared/lib/supabase.js'; // SINGLETON - auth session only
import { listSpokeEntities, saveSpokeEntity, updateSpokeEntity, archiveSpokeEntity } from '@/shared/lib/spokeEntitiesClient';

const ENTITY_TYPE = 'consulting_project';
const STAGE_IDS = ['prospect', 'qualify', 'develop', 'solution', 'proof', 'close'];

function validate(fields) {
  if (fields.title !== undefined && !String(fields.title).trim()) throw new Error('Title is required.');
  if (fields.stage !== undefined && !STAGE_IDS.includes(fields.stage)) throw new Error(`Invalid stage "${fields.stage}".`);
  if (fields.probability !== undefined && fields.probability !== null) {
    const p = Number(fields.probability);
    if (!Number.isFinite(p) || p < 0 || p > 100) throw new Error('Probability must be 0-100.');
  }
}

async function callSpoke(action, { id, payload } = {}) {
  switch (action) {
    case 'list':
      return listSpokeEntities(ENTITY_TYPE, { limit: 500 });
    case 'create':
      validate(payload);
      return saveSpokeEntity(ENTITY_TYPE, payload, { slug: `cp-${crypto.randomUUID()}`, name: payload.title });
    case 'update':
      validate(payload);
      return updateSpokeEntity(id, ENTITY_TYPE, payload);
    case 'archive':
      return archiveSpokeEntity(id, ENTITY_TYPE);
    default:
      throw new Error(`Unsupported action ${action}`);
  }
}

const STAGES = [
  { id: 'prospect', label: 'Prospect', prob: 10 },
  { id: 'qualify', label: 'Qualify', prob: 25 },
  { id: 'develop', label: 'Develop', prob: 45 },
  { id: 'solution', label: 'Solution', prob: 65 },
  { id: 'proof', label: 'Proof', prob: 85 },
  { id: 'close', label: 'Close', prob: 100 },
];

const EMPTY_FORM = { title: '', client: '', deal_value: '', stage: 'prospect', probability: 10, expected_close_date: '', status: 'Active' };

const toForm = (p) => ({
  title: p.title || '',
  client: p.client || p.client_name || '',
  deal_value: p.deal_value ?? '',
  stage: p.stage || 'prospect',
  probability: p.probability ?? 10,
  expected_close_date: p.expected_close_date || '',
  status: p.status || 'Active',
});

const toPayload = (f) => ({
  title: f.title.trim(),
  client: f.client.trim() || null,
  client_name: f.client.trim() || null,
  deal_value: f.deal_value === '' ? null : Number(f.deal_value),
  stage: f.stage,
  probability: Number(f.probability) || 0,
  expected_close_date: f.expected_close_date || null,
  status: f.status || 'Active',
});

const formatMoney = (v) => (v || v === 0 ? `$${Number(v).toLocaleString()}` : '—');

const ConsultingDashboard = () => {
  const [viewMode, setViewMode] = useState('kanban');
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [editor, setEditor] = useState(null); // null | { mode: 'create' } | { mode: 'edit', id }
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [archiveId, setArchiveId] = useState(null);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setProjects((await callSpoke('list')) || []);
    } catch (e) {
      setError(`Could not load projects: ${e.message}`);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let subscription;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) await fetchProjects();
      else setLoading(false);
      ({ data: { subscription } } = supabase.auth.onAuthStateChange(async (_e, sess) => {
        if (sess?.user) await fetchProjects();
        else setProjects([]);
      }));
    })();
    return () => subscription?.unsubscribe();
  }, [fetchProjects]);

  const filtered = useMemo(() => projects.filter((p) => {
    const q = search.toLowerCase();
    const ms = !q || p.title?.toLowerCase().includes(q) || (p.client || p.client_name || '').toLowerCase().includes(q);
    const mf = stageFilter === 'all' || (p.stage || 'prospect') === stageFilter;
    return ms && mf;
  }), [projects, search, stageFilter]);

  const openCreate = () => { setForm(EMPTY_FORM); setEditor({ mode: 'create' }); setError(''); };
  const openEdit = (p) => { setForm(toForm(p)); setEditor({ mode: 'edit', id: p.id }); setError(''); };
  const closeEditor = () => { setEditor(null); setForm(EMPTY_FORM); };

  const upsertLocal = (row) => setProjects((prev) => {
    const exists = prev.some((x) => x.id === row.id);
    return exists ? prev.map((x) => (x.id === row.id ? row : x)) : [row, ...prev];
  });

  const handleSave = async () => {
    if (!form.title.trim()) { setError('Title is required.'); return; }
    setSaving(true);
    setError('');
    try {
      const row = editor?.mode === 'edit'
        ? await callSpoke('update', { id: editor.id, payload: toPayload(form) })
        : await callSpoke('create', { payload: toPayload(form) });
      upsertLocal(row);
      closeEditor();
    } catch (e) {
      setError(`${editor?.mode === 'edit' ? 'Update' : 'Create'} failed: ${e.message}`);
    }
    setSaving(false);
  };

  const handleStageChange = async (id, stage) => {
    const prob = STAGES.find((s) => s.id === stage)?.prob;
    try {
      upsertLocal(await callSpoke('update', { id, payload: { stage, probability: prob } }));
    } catch (e) {
      setError(`Stage change failed: ${e.message}`);
    }
  };

  const handleArchive = async () => {
    if (!archiveId) return;
    try {
      await callSpoke('archive', { id: archiveId });
      setProjects((prev) => prev.filter((p) => p.id !== archiveId));
      if (editor?.id === archiveId) closeEditor();
    } catch (e) {
      setError(`Archive failed: ${e.message}`);
    }
    setArchiveId(null);
  };

  const archiveTarget = projects.find((p) => p.id === archiveId);

  return (
    <div className="flex h-full min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col p-4">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Briefcase className="h-6 w-6" />
            <h1 className="text-xl font-bold">Consulting</h1>
          </div>
          <Button size="sm" onClick={openCreate}>
            <Plus className="mr-1 h-4 w-4" />New
          </Button>
        </div>

        {error && (
          <div role="alert" className="mb-3 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <span className="flex-1 select-text">{error}</span>
            <button type="button" aria-label="Dismiss error" onClick={() => setError('')} className="text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {archiveTarget && (
          <div className="mb-3 flex items-center gap-3 rounded-md border border-border bg-muted px-3 py-2 text-sm">
            <span className="flex-1">Archive <strong>{archiveTarget.title}</strong>? It is hidden from the pipeline but kept for audit.</span>
            <Button size="sm" variant="destructive" onClick={handleArchive}>Archive</Button>
            <Button size="sm" variant="ghost" aria-label="Keep project" onClick={() => setArchiveId(null)}><X className="h-4 w-4" /></Button>
          </div>
        )}

        <div className="mb-4 flex gap-2">
          <div className="relative max-w-sm flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 pl-8" />
          </div>
          <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            <option value="all">All stages</option>
            {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <Button variant={viewMode === 'kanban' ? 'default' : 'outline'} size="sm" aria-label="Kanban view" onClick={() => setViewMode('kanban')}><FolderKanban className="h-4 w-4" /></Button>
          <Button variant={viewMode === 'table' ? 'default' : 'outline'} size="sm" aria-label="Table view" onClick={() => setViewMode('table')}><TableIcon className="h-4 w-4" /></Button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {loading
            ? <div className="text-sm text-muted-foreground">Loading projects...</div>
            : viewMode === 'kanban'
              ? <KanbanView projects={filtered} onStageChange={handleStageChange} onEdit={openEdit} onArchive={setArchiveId} />
              : <TableView projects={filtered} onStageChange={handleStageChange} onEdit={openEdit} onArchive={setArchiveId} />}
        </div>
      </div>

      {editor && (
        <aside className="flex w-[340px] shrink-0 flex-col border-l border-border bg-card" aria-label="Project editor">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <h2 className="text-sm font-semibold">{editor.mode === 'edit' ? 'Edit project' : 'New project'}</h2>
            <button type="button" aria-label="Close editor" onClick={closeEditor} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-2 overflow-y-auto p-3 text-sm">
            <Field label="Title"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus /></Field>
            <Field label="Client"><Input value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Deal value"><Input type="number" value={form.deal_value} onChange={(e) => setForm({ ...form, deal_value: e.target.value })} /></Field>
              <Field label="Probability %"><Input type="number" min={0} max={100} value={form.probability} onChange={(e) => setForm({ ...form, probability: e.target.value })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Stage">
                <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value, probability: STAGES.find((s) => s.id === e.target.value)?.prob ?? form.probability })} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                  {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </Field>
              <Field label="Expected close"><Input type="date" value={form.expected_close_date} onChange={(e) => setForm({ ...form, expected_close_date: e.target.value })} /></Field>
            </div>
            <Field label="Status"><Input value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} /></Field>
            <Button onClick={handleSave} disabled={saving} className="mt-1">{saving ? 'Saving...' : editor.mode === 'edit' ? 'Save' : 'Create'}</Button>
          </div>
        </aside>
      )}
    </div>
  );
};

const Field = ({ label, children }) => (
  <label className="grid gap-1">
    <span className="text-xs text-muted-foreground">{label}</span>
    {children}
  </label>
);

const ProjectMenu = ({ p, onStageChange, onEdit, onArchive }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Project actions"><MoreHorizontal className="h-3.5 w-3.5" /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52">
      <DropdownMenuItem onClick={() => onEdit(p)}>Edit</DropdownMenuItem>
      <DropdownMenuItem onClick={() => onArchive(p.id)}>Archive</DropdownMenuItem>
      <DropdownMenuLabel className="text-xs">Move stage</DropdownMenuLabel>
      {STAGES.map((s) => <DropdownMenuItem key={s.id} onClick={() => onStageChange(p.id, s.id)}>{s.label}</DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>
);

const KanbanView = ({ projects, onStageChange, onEdit, onArchive }) => (
  <div className="flex gap-3 overflow-x-auto pb-4">
    {STAGES.map((stage) => {
      const items = projects.filter((p) => (p.stage || 'prospect') === stage.id);
      const total = items.reduce((sum, p) => sum + (Number(p.deal_value) || 0), 0);
      return (
        <div key={stage.id} className="flex w-[300px] min-w-[300px] flex-col rounded-lg border border-border bg-card">
          <div className="sticky top-0 rounded-t-lg border-b border-border bg-card p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">{stage.label}</span>
              <Badge variant="secondary" className="text-xs">{stage.prob}%</Badge>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{items.length.toLocaleString()} deals · {formatMoney(total)}</div>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-2">
            {items.map((p) => (
              <div key={p.id} onClick={() => onEdit(p)} className="cursor-pointer rounded-lg border border-border bg-background p-3 hover:border-primary">
                <div className="flex items-start justify-between">
                  <h4 className="pr-2 text-sm font-semibold">{p.title}</h4>
                  <div onClick={(e) => e.stopPropagation()}>
                    <ProjectMenu p={p} onStageChange={onStageChange} onEdit={onEdit} onArchive={onArchive} />
                  </div>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{p.client || p.client_name || 'No client'}{p.deal_value ? ` • ${formatMoney(p.deal_value)}` : ''}</p>
              </div>
            ))}
          </div>
        </div>
      );
    })}
  </div>
);

const TableView = ({ projects, onStageChange, onEdit, onArchive }) => (
  <div className="overflow-hidden rounded-lg border border-border bg-card">
    <table className="w-full text-sm">
      <thead className="bg-muted text-xs text-muted-foreground">
        <tr>
          <th className="p-3 text-left">Title</th>
          <th className="p-3 text-left">Client</th>
          <th className="p-3 text-left">Stage</th>
          <th className="p-3 text-left">Value</th>
          <th className="p-3 text-right">Actions</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {projects.map((p) => (
          <tr key={p.id} className="hover:bg-muted/50">
            <td className="cursor-pointer p-3 font-medium hover:text-primary" onClick={() => onEdit(p)}>{p.title}</td>
            <td className="p-3 text-xs">{p.client || p.client_name || '—'}</td>
            <td className="p-3">
              <select value={p.stage || 'prospect'} onChange={(e) => onStageChange(p.id, e.target.value)} className="h-7 rounded border border-input bg-background px-2 text-xs">
                {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </td>
            <td className="p-3 font-mono text-xs">{formatMoney(p.deal_value)}</td>
            <td className="p-3 text-right">
              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Edit project" onClick={() => onEdit(p)}><Pencil className="h-3.5 w-3.5" /></Button>
              <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" aria-label="Archive project" onClick={() => onArchive(p.id)}><Archive className="h-3.5 w-3.5" /></Button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default ConsultingDashboard;
