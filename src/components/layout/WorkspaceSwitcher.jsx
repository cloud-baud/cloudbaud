import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Home, Plus } from 'lucide-react';
import { useAuth } from '@/shared/contexts/AuthContext';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { notifyNavUpdated } from '@/shared/lib/synolicPrimitives';

function initialFor(name) {
  const s = String(name || '').trim();
  return (s[0] || 'C').toUpperCase();
}

export default function WorkspaceSwitcher({ activeWorkspace = null, collapsed = false, appName = 'CloudBaud' }) {
  const navigate = useNavigate();
  const { viewAs, stopViewAs } = useAuth();
  const [open, setOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const boxRef = useRef(null);

  useEffect(() => {
    let alive = true;
    listSpokeEntities('workspace', { limit: 50 })
      .then((rows) => {
        if (alive) setWorkspaces(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [activeWorkspace, open]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const currentWs = workspaces.find((w) => w.slug === activeWorkspace) || null;
  const currentLabel = currentWs ? currentWs.name || currentWs.slug : `${appName} (Home)`;

  const selectWorkspace = (slug) => {
    setOpen(false);
    if (!slug) {
      if (viewAs?.role) stopViewAs();
      navigate('/collaboration');
      setTimeout(() => notifyNavUpdated(), 0);
      return;
    }
    navigate(`/collaboration/${slug}`);
    setTimeout(() => notifyNavUpdated(), 0);
  };

  if (collapsed) {
    return (
      <div className="p-2 flex justify-center border-b" style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}>
        <button
          type="button"
          onClick={() => selectWorkspace(null)}
          title={`Workspace: ${currentLabel} (click for Home)`}
          className="w-7 h-7 rounded-md font-semibold text-xs flex items-center justify-center cursor-pointer"
          style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
        >
          {initialFor(currentLabel)}
        </button>
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      className="relative px-2.5 pt-2.5 pb-1.5 border-b"
      style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
        style={{
          background: open ? 'color-mix(in srgb, currentColor 10%, transparent)' : 'transparent',
          color: 'inherit',
        }}
      >
        <span className="flex items-center gap-2 min-w-0">
          <span
            className="w-6 h-6 rounded-md font-semibold text-xs flex items-center justify-center shrink-0"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
          >
            {initialFor(currentLabel)}
          </span>
          <span className="text-xs font-semibold truncate">{currentLabel}</span>
        </span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          className="absolute left-2.5 right-2.5 top-full mt-1 rounded-lg border shadow-lg z-50 overflow-hidden text-xs"
          style={{
            background: 'var(--bg-surface)',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="px-2.5 py-1.5 border-b font-medium" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
            Switch workspace
          </div>

          <div className="py-1 max-h-64 overflow-y-auto">
            <button
              type="button"
              onClick={() => selectWorkspace(null)}
              className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
              style={{
                background: !activeWorkspace ? 'var(--accent-soft)' : 'transparent',
                color: !activeWorkspace ? 'var(--accent)' : 'var(--text-primary)',
              }}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Home className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate font-medium">{appName} (Home)</span>
              </span>
              {!activeWorkspace && <Check className="w-3.5 h-3.5 shrink-0" />}
            </button>

            {workspaces.map((w) => {
              const selected = activeWorkspace === w.slug;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => selectWorkspace(w.slug)}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                  style={{
                    background: selected ? 'var(--accent-soft)' : 'transparent',
                    color: selected ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-4 h-4 rounded text-[10px] font-semibold flex items-center justify-center shrink-0"
                      style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                    >
                      {initialFor(w.name || w.slug)}
                    </span>
                    <span className="truncate font-medium">{w.name || w.slug}</span>
                  </span>
                  {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>

          <div className="border-t p-1" style={{ borderColor: 'var(--border)' }}>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/settings/profile/account-info');
              }}
              className="w-full px-2 py-1.5 rounded flex items-center gap-1.5 text-left cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="font-medium">Create workspace</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
