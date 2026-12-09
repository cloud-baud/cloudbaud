import React, { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react';
import { setViewAs as setViewAsStorage, getViewAs, VIEW_AS_KEY } from './api/taxService';
import { useAuth } from '@/shared/contexts/AuthContext';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';

function buildSelfPersona(user) {
  const email = String(user?.email || '').trim();
  const fullName = String(user?.user_metadata?.full_name || email || 'Current User').trim();
  const initials = fullName
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'ME';
  return {
    id: '',
    name: `Me (${fullName})`,
    role: 'Primary Account',
    initials,
    color: 'bg-brand-primary',
    email,
  };
}

export const VIEW_AS_PERSONAS = [];

const ViewAsContext = createContext(null);

export function ViewAsProvider({ children }) {
  const { user } = useAuth();
  const [viewAsId, setViewAsId] = useState(() => getViewAs() || '');
  const [members, setMembers] = useState([]);

  useEffect(() => {
    if (!user) {
      setMembers([]);
      return;
    }
    let active = true;
    listSpokeEntities('team_member', { limit: 100 })
      .then((rows) => {
        if (!active) return;
        const mapped = (rows || [])
          .filter((m) => m.status !== 'suspended' && (m.user_id || m.id))
          .map((m) => ({
            id: String(m.user_id || m.id),
            name: m.name || m.email || 'Member',
            role: m.role || 'Collaborator',
            initials:
              m.initials ||
              String(m.name || m.email || 'M')
                .split(/\s+/)
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase(),
            color: 'bg-brand-primary',
            email: m.email || '',
          }));
        setMembers(mapped);
      })
      .catch(() => {
        if (active) setMembers([]);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const personas = useMemo(() => {
    const selfPersona = buildSelfPersona(user);
    const seen = new Set([String(user?.id || ''), String(user?.email || '').toLowerCase()]);
    const others = members.filter((m) => {
      if (seen.has(m.id) || (m.email && seen.has(m.email.toLowerCase()))) return false;
      return true;
    });
    return [selfPersona, ...others];
  }, [user, members]);

  const activePersona = personas.find((p) => p.id === viewAsId) || personas[0];
  const isViewingAs = !!viewAsId;

  const setViewAs = useCallback((userId) => {
    const id = userId || '';
    setViewAsId(id);
    setViewAsStorage(id);
  }, []);

  const clearViewAs = useCallback(() => {
    setViewAs('');
  }, [setViewAs]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === VIEW_AS_KEY) {
        setViewAsId(e.newValue || '');
      }
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, []);

  return (
    <ViewAsContext.Provider value={{ viewAsId, activePersona, isViewingAs, setViewAs, clearViewAs, personas }}>
      {children}
    </ViewAsContext.Provider>
  );
}

export function useViewAs() {
  const ctx = useContext(ViewAsContext);
  if (!ctx) {
    return {
      viewAsId: getViewAs() || '',
      activePersona: buildSelfPersona(null),
      isViewingAs: false,
      setViewAs: () => {},
      clearViewAs: () => {},
      personas: [buildSelfPersona(null)],
    };
  }
  return ctx;
}

export default ViewAsContext;
