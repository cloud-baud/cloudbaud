import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronUp, RotateCw, Smartphone, X } from 'lucide-react';

const DEVICE_PRESETS = [
  { id: 's24', name: 'Galaxy S24', dims: '360×800' },
  { id: 's24u', name: 'Galaxy S24 Ultra', dims: '412×915' },
  { id: 'iphone16', name: 'iPhone 16', dims: '390×844' },
  { id: 'iphone16pm', name: 'iPhone 16 Pro Max', dims: '430×932' },
];

const QUICK_MOBILE_SCREENS = [
  { id: 'portal', label: 'Portal Home', path: '/' },
  { id: 'sc-ce', label: 'SC CE Hub', path: '/collaboration/sc-cont-education' },
  { id: 'tasks', label: 'My Tasks', path: '/collaboration/home/tasks?assignee=me' },
  { id: 'capabilities', label: 'Capabilities', path: '/capabilities' },
];

function isLocalhostHost() {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

export default function LocalhostDevToolbar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  const isTopWindow = typeof window !== 'undefined' && window.self === window.top;
  const visible = isLocalhostHost() && isTopWindow;

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!visible) return null;

  const currentPath = `${location.pathname}${location.search}` || '/';

  const openDevicePreview = (params, targetPath = currentPath) => {
    const query = new URLSearchParams({
      path: targetPath,
      ...params,
    });
    window.open(`/mobile-preview.html?${query.toString()}`, '_blank', 'noopener,noreferrer');
    setOpen(false);
  };

  return (
    <div
      data-testid="localhost-dev-toolbar"
      className="fixed bottom-[calc(var(--mobile-bottom-bar-height,56px)+0.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-4 left-3 lg:left-4 z-50 flex flex-col items-start gap-2 select-none"
    >
      {open && (
        <div
          className="w-[300px] max-w-[calc(100vw-1.5rem)] rounded-2xl border shadow-2xl p-3.5 space-y-3"
          style={{
            background: 'var(--bg-surface)',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        >
          <div
            className="flex items-center justify-between border-b pb-2"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: 'var(--accent)' }}
              />
              <span className="text-xs font-bold">Phone preview</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close phone preview menu"
              className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer hover:opacity-85 transition-opacity"
              style={{
                background: 'var(--bg-elevated, var(--bg-secondary))',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Device Choices */}
          <div className="space-y-1.5">
            <div
              className="flex items-center gap-1.5 text-[11px] font-bold"
              style={{ color: 'var(--accent)' }}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Device choices</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {DEVICE_PRESETS.map((device) => (
                <button
                  key={device.id}
                  type="button"
                  onClick={() => openDevicePreview({ preset: device.id, mode: '1' })}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl border text-left cursor-pointer hover:opacity-90 transition-opacity"
                  style={{
                    background: 'var(--bg-elevated, var(--bg-secondary))',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div className="text-[11px] font-bold truncate">{device.name}</div>
                  <div
                    className="text-[10px] font-mono"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {device.dims}
                  </div>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => openDevicePreview({ preset: 's24', mode: '3' })}
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer hover:opacity-90 transition-opacity"
                style={{
                  background: 'var(--accent)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent-fg, #ffffff)',
                }}
              >
                3 Phones View
              </button>
              <button
                type="button"
                onClick={() =>
                  openDevicePreview({ preset: 'iphone16', mode: '1', landscape: '1' })
                }
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer hover:opacity-90 transition-opacity"
                style={{
                  background: 'var(--bg-elevated, var(--bg-secondary))',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                <RotateCw className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                <span>Landscape</span>
              </button>
            </div>
          </div>

          {/* Quick Mobile Screens */}
          <div
            className="space-y-1.5 pt-2 border-t"
            style={{ borderColor: 'var(--border)' }}
          >
            <div
              className="text-[11px] font-bold"
              style={{ color: 'var(--text-muted)' }}
            >
              Quick mobile screens
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_MOBILE_SCREENS.map((screen) => (
                <button
                  key={screen.id}
                  type="button"
                  onClick={() => openDevicePreview({ preset: 's24', mode: '1' }, screen.path)}
                  className="min-h-[34px] px-2.5 py-1 rounded-xl border text-[11px] font-semibold truncate cursor-pointer hover:opacity-90 transition-opacity"
                  style={{
                    background: 'var(--bg-elevated, var(--bg-secondary))',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {screen.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Open phone preview"
        className="min-h-[40px] px-3 py-1.5 rounded-full border shadow-xl flex items-center gap-2 text-xs font-bold cursor-pointer hover:opacity-95 transition-opacity"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--accent)',
          color: 'var(--text-primary)',
        }}
      >
        <Smartphone className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
        <span className="truncate max-w-[160px]">Phone Preview</span>
        <ChevronUp
          className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--accent)' }}
        />
      </button>
    </div>
  );
}
