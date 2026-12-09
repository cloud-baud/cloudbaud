import React, { useState, useEffect } from 'react';
import {
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
  archiveSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';
import { Plus, Search, Pencil, Mail, Eye, Phone, Shield, Check, X, Star } from 'lucide-react';

// Category color map — works in both light and dark
const CATEGORY_STYLES = {
  Personal: { light: 'bg-emerald-50 text-emerald-700 border-emerald-200', dark: 'dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800', dot: 'bg-emerald-500' },
  CPA: { light: 'bg-blue-50 text-blue-700 border-blue-200', dark: 'dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-800', dot: 'bg-blue-500' },
  Recruiter: { light: 'bg-orange-50 text-orange-700 border-orange-200', dark: 'dark:bg-orange-950/30 dark:text-orange-300 dark:border-orange-800', dot: 'bg-orange-500' },
  Prospect: { light: 'bg-violet-50 text-violet-700 border-violet-200', dark: 'dark:bg-violet-950/30 dark:text-violet-300 dark:border-violet-800', dot: 'bg-violet-500' },
  Team: { light: 'bg-cyan-50 text-cyan-700 border-cyan-200', dark: 'dark:bg-cyan-950/30 dark:text-cyan-300 dark:border-cyan-800', dot: 'bg-cyan-500' },
  Vendor: { light: 'bg-yellow-50 text-yellow-700 border-yellow-200', dark: 'dark:bg-yellow-950/30 dark:text-yellow-300 dark:border-yellow-800', dot: 'bg-yellow-500' },
  Client: { light: 'bg-rose-50 text-rose-700 border-rose-200', dark: 'dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800', dot: 'bg-rose-500' },
  Other: { light: 'bg-stone-50 text-stone-600 border-stone-200', dark: 'dark:bg-stone-800/50 dark:text-stone-400 dark:border-stone-700', dot: 'bg-stone-400' },
};

export default function Directory() {
  const [rows, setRows] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [q, setQ] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ email_pattern: '', full_name: '', description: '', category: 'Personal' });
  const [editing, setEditing] = useState(null);
  const [entitlementModal, setEntitlementModal] = useState(null);
  const [entitlements, setEntitlements] = useState({});
  const [filter, setFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const load = async () => {
    try {
      const [ws, accessRows, profs, ents] = await Promise.all([
        listSpokeEntities('workspace', { limit: 100 }),
        listSpokeEntities('allowed_access', { limit: 500 }),
        listSpokeEntities('profile', { limit: 500 }),
        listSpokeEntities('entitlement', { limit: 500 }).catch(() => []),
      ]);
      const wsSorted = (ws || []).sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      setWorkspaces(wsSorted);
      const wsMap = new Map(wsSorted.map((w) => [w.id, w]));
      const pmap = new Map((profs || []).map((p) => [p.allowed_access_id || p.id, p]));
      setRows((accessRows || []).map((a) => ({ ...a, allowed_access_id: a.id, profile: pmap.get(a.id) || null })));
      const emap = new Map();
      (ents || []).forEach((e) => {
        if (e.is_active === false) return;
        const w = wsMap.get(e.workspace_id);
        if (!emap.has(e.allowed_access_id)) emap.set(e.allowed_access_id, []);
        emap.get(e.allowed_access_id).push({
          workspace_id: e.workspace_id,
          slug: w?.slug || e.workspace_slug || '',
          name: w?.name || e.workspace_name || '',
        });
      });
      const entObj = {};
      emap.forEach((v, k) => {
        entObj[k] = v;
      });
      setEntitlements(entObj);
    } catch (err) {
      console.error('Failed to load directory:', err);
    }
  };
  useEffect(()=>{load()},[]);

  const toggleActive = async (row) => {
    const newStatus = row.is_active === false;
    try {
      if (!newStatus) {
        await archiveSpokeEntity(row.allowed_access_id, 'allowed_access');
        setRows(rows.filter((r) => r.allowed_access_id !== row.allowed_access_id));
        window.dispatchEvent(new Event('favorites-updated'));
      } else {
        const data = await updateSpokeEntity(row.allowed_access_id, 'allowed_access', {
          is_active: true,
        });
        setRows(rows.map((r) => (r.allowed_access_id === row.allowed_access_id ? { ...r, ...data, is_active: true } : r)));
      }
    } catch (err) {
      console.error('Failed to toggle access:', err);
    }
  };

  const toggleFavorite = async (row) => {
    const newFav = !row.is_favorite;
    try {
      const data = await updateSpokeEntity(row.allowed_access_id, 'allowed_access', {
        is_favorite: newFav,
        favorite_order: newFav ? Math.floor(Date.now() / 1000) : 0,
      });
      setRows(rows.map((r) => (r.allowed_access_id === row.allowed_access_id ? { ...r, is_favorite: data?.is_favorite ?? newFav } : r)));
      window.dispatchEvent(new Event('favorites-updated'));
    } catch (err) {
      console.error('Failed to toggle favorite:', err);
    }
  };

  const updateCategory = async (row, newCat) => {
    try {
      const data = await updateSpokeEntity(row.allowed_access_id, 'allowed_access', { category: newCat });
      setRows(rows.map((r) => (r.allowed_access_id === row.allowed_access_id ? { ...r, category: data?.category ?? newCat } : r)));
    } catch (err) {
      console.error('Failed to update category:', err);
    }
  };

  const create = async (e) => {
    e.preventDefault();
    try {
      const pattern = form.email_pattern.trim();
      const data = await saveSpokeEntity(
        'allowed_access',
        {
          email_pattern: pattern,
          full_name: form.full_name.trim(),
          description: form.description.trim(),
          category: form.category,
          is_active: true,
        },
        {
          name: form.full_name.trim() || pattern,
          slug: `access-${pattern.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        }
      );
      setRows([{ ...data, allowed_access_id: data.id, profile: null }, ...rows]);
      setShowAdd(false);
      setForm({ email_pattern: '', full_name: '', description: '', category: 'Personal' });
    } catch (err) {
      console.error('Failed to create access row:', err);
    }
  };

  const saveProfile = async (row) => {
    try {
      await updateSpokeEntity(row.allowed_access_id, 'allowed_access', {
        full_name: row.full_name,
        category: row.category,
      });
      setEditing(null);
      load();
    } catch (err) {
      console.error('Failed to save profile:', err);
    }
  };

  const filtered = rows.filter(r => {
    if (q && !`${r.email_pattern} ${r.full_name} ${r.description}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (filter === 'active') return r.is_active !== false;
    if (filter === 'deactivated') return r.is_active === false;
    if (filter === 'favorites') return r.is_favorite === true;
    if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
    return true;
  });

  return (
    <div className="p-6 max-w-[1600px] mx-auto">
      {/* NO forced dark bg — uses theme */}
      <div className="flex flex-col sm:flex-row justify-between gap-4 mb-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-foreground">Allowed Access</h1>
          <p className="text-[13px] text-muted-foreground mt-1">{filtered.filter(r=>r.is_active!==false).length} active • {rows.filter(r=>r.is_favorite).length} in People • {Object.keys(CATEGORY_STYLES).length} categories</p>
        </div>
        <button onClick={()=>setShowAdd(true)} className="h-9 px-4 bg-primary hover:bg-primary/90 text-primary-foreground rounded-full text-[13px] font-medium flex items-center gap-2 self-start shadow-sm"><Plus className="size-4" /> Add</button>
      </div>

      <div className="flex flex-wrap gap-3 mb-6">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search email, full name, phone..." className="w-full h-10 pl-10 pr-4 rounded-full bg-card border border-border text-foreground placeholder:text-muted-foreground text-[13px] outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" />
        </div>
        <select value={filter} onChange={e=>setFilter(e.target.value)} className="h-10 px-4 rounded-full bg-card border border-border text-foreground text-[13px] outline-none">
          <option value="all">All</option>
          <option value="active">Active</option>
          <option value="deactivated">Deactivated</option>
          <option value="favorites">★ Favorites</option>
        </select>
        <select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)} className="h-10 px-4 rounded-full bg-card border border-border text-foreground text-[13px] outline-none">
          <option value="all">All categories</option>
          {Object.keys(CATEGORY_STYLES).map(c=><option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map(r=>{
          const catStyle = CATEGORY_STYLES[r.category] || CATEGORY_STYLES.Other;
          return (
          <div key={r.allowed_access_id} className={`group relative rounded-[14px] border p-4 transition-all shadow-sm ${r.is_active===false ? 'bg-muted/30 border-dashed opacity-60' : 'bg-card border-border hover:border-primary/20 hover:shadow-md'}`}>
            {/* TOP: Active pill (status+action) left, category + fav right */}
            <div className="flex justify-between items-start gap-2 mb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <button onClick={()=>toggleActive(r)} className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${r.is_active===false ? 'bg-muted text-muted-foreground border-border' : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800'}`} title="Click to toggle Active">
                  {r.is_active===false ? 'Deactivated' : 'Active'}
                </button>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium border ${catStyle.light} ${catStyle.dark}`}>
                  <span className={`size-1.5 rounded-full ${catStyle.dot}`} />{r.category || 'Personal'}
                </span>
              </div>
              <button onClick={()=>toggleFavorite(r)} className={`w-7 h-7 rounded-full grid place-items-center border transition ${r.is_favorite ? 'bg-amber-400 border-amber-400 text-black' : 'bg-secondary border-border text-muted-foreground hover:text-amber-500'}`} title={r.is_favorite ? 'Remove from People' : 'Add to People'}>
                <Star className={`size-3.5 ${r.is_favorite ? 'fill-black' : ''}`} />
              </button>
            </div>

            {editing===r.allowed_access_id ? (
              <div className="space-y-3">
                <input value={r.full_name||''} onChange={e=>setRows(rows.map(x=> x.allowed_access_id===r.allowed_access_id ? {...x, full_name: e.target.value} : x))} placeholder="Full Name" className="w-full h-9 px-3 rounded-lg bg-background border border-border text-foreground text-sm" />
                <select value={r.category||'Personal'} onChange={e=>setRows(rows.map(x=> x.allowed_access_id===r.allowed_access_id ? {...x, category: e.target.value} : x))} className="w-full h-9 px-3 rounded-lg bg-background border border-border text-foreground text-sm">
                  {Object.keys(CATEGORY_STYLES).map(c=><option key={c} value={c}>{c}</option>)}
                </select>
                <div className="flex gap-2"><button onClick={()=>saveProfile(r)} className="flex-1 h-8 bg-primary text-primary-foreground rounded-lg text-xs font-medium">Save</button><button onClick={()=>setEditing(null)} className="flex-1 h-8 bg-secondary rounded-lg text-xs">Cancel</button></div>
              </div>
            ) : (
              <>
                <div className="min-w-0">
                  <div className="font-mono text-[12.5px] text-foreground/80 truncate tracking-tight">{r.email_pattern}</div>
                  <div className="text-[14px] font-medium text-foreground mt-1 truncate">{r.full_name || '—'}</div>
                  <div className="text-[11.5px] text-muted-foreground mt-0.5 truncate">{r.description || 'No description'}</div>
                  {(entitlements[r.allowed_access_id]||[]).length>0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {(entitlements[r.allowed_access_id]||[]).map(ws=><span key={ws.workspace_id} className="px-2 py-0.5 rounded-full bg-secondary border border-border text-[10px]">{ws.slug}</span>)}
                    </div>
                  )}
                </div>

                <div className="flex gap-2 mt-4">
                  <button onClick={()=>setEditing(r.allowed_access_id)} className="flex-1 h-8 rounded-full bg-secondary hover:bg-secondary/80 border border-border text-foreground text-[12.5px] font-medium flex items-center justify-center gap-1.5"><Pencil className="size-3.5" /> Edit</button>
                  <select value={r.category||'Personal'} onChange={e=>updateCategory(r, e.target.value)} className="flex-1 h-8 rounded-full bg-secondary border border-border text-foreground text-[11px] px-2 outline-none text-center">
                    {Object.keys(CATEGORY_STYLES).map(c=><option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </>
            )}
          </div>
        )})}
      </div>

      {showAdd && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm grid place-items-center z-50 p-4">
          <form onSubmit={create} className="bg-card border border-border rounded-[16px] p-6 w-full max-w-md space-y-4 shadow-2xl">
            <h2 className="font-semibold text-[16px]">Add Allowed Access</h2>
            <input required value={form.email_pattern} onChange={e=>setForm({...form, email_pattern:e.target.value})} placeholder="email or %@domain.com" className="w-full h-10 px-3 rounded-xl bg-background border border-border text-sm font-mono" />
            <input required value={form.full_name} onChange={e=>setForm({...form, full_name:e.target.value})} placeholder="Full Name" className="w-full h-10 px-3 rounded-xl bg-background border border-border text-sm" />
            <input value={form.description} onChange={e=>setForm({...form, description:e.target.value})} placeholder="Description" className="w-full h-10 px-3 rounded-xl bg-background border border-border text-sm" />
            <select value={form.category} onChange={e=>setForm({...form, category:e.target.value})} className="w-full h-10 px-3 rounded-xl bg-background border border-border text-sm">
              {Object.keys(CATEGORY_STYLES).map(c=><option key={c} value={c}>{c}</option>)}
            </select>
            <div className="flex gap-2 pt-2"><button type="submit" className="flex-1 h-10 bg-primary text-primary-foreground rounded-full text-sm font-medium">Create</button><button type="button" onClick={()=>setShowAdd(false)} className="flex-1 h-10 bg-secondary rounded-full text-sm">Cancel</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
