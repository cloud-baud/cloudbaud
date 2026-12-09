import { supabase } from '@/shared/lib/supabase';
import {
    listSpokeEntities,
    saveSpokeEntity,
    updateSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

// --- Auth Helper ---
async function getUser() {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error('Not authenticated');
    return user;
}

// ============================================================
// WORKSPACE TREE (saas.entities, entity_type = 'workspace')
// ============================================================

export async function getWorkspaceTree() {
    await getUser();
    const items = await listSpokeEntities('workspace', { limit: 500 });
    return items.sort((a, b) => Number(a.sort_order ?? 100) - Number(b.sort_order ?? 100));
}

export function buildTree(workspaces) {
    const map = {};
    const roots = [];

    workspaces.forEach((ws) => {
        map[ws.id] = { ...ws, children: [] };
    });

    workspaces.forEach((ws) => {
        if (ws.parent_id && map[ws.parent_id]) {
            map[ws.parent_id].children.push(map[ws.id]);
        } else if (!ws.parent_id) {
            roots.push(map[ws.id]);
        }
    });

    return roots;
}

export async function resolveWorkspaceFromRoute(routePath) {
    await getUser();
    const items = await listSpokeEntities('workspace', { limit: 500 });
    const exact = items.find((w) => w.route === routePath);
    if (exact) return exact;
    const cleanPath = String(routePath || '').split('?')[0].replace(/\/$/, '');
    return items.find((w) => w.route === cleanPath) || null;
}

// ============================================================
// WORKSPACE MEMBERS (saas.entities, entity_type = 'workspace_member')
// ============================================================

export async function inviteContact(workspaceId, contactId, role = 'viewer') {
    const user = await getUser();
    return saveSpokeEntity('workspace_member', {
        workspace_id: workspaceId,
        contact_id: contactId,
        invited_by: user.id,
        role,
        status: 'pending',
        invited_at: new Date().toISOString(),
    }, {
        name: `member-${workspaceId}-${contactId}`,
        slug: `wsm-${workspaceId}-${contactId}`,
        parent_id: workspaceId,
    });
}

export async function getWorkspaceMembers(workspaceId) {
    await getUser();
    const [members, contacts] = await Promise.all([
        listSpokeEntities('workspace_member', { limit: 500 }),
        listSpokeEntities('contact', { limit: 500 }),
    ]);
    const contactMap = new Map(contacts.map((c) => [c.id, c]));
    return members
        .filter((m) => m.workspace_id === workspaceId && ['pending', 'active'].includes(m.status))
        .map((m) => ({
            ...m,
            contact: contactMap.get(m.contact_id) || null,
        }))
        .sort((a, b) => String(b.invited_at || '').localeCompare(String(a.invited_at || '')));
}

export async function acceptInvite(memberId) {
    const user = await getUser();
    return updateSpokeEntity(memberId, 'workspace_member', {
        status: 'active',
        user_id: user.id,
        accepted_at: new Date().toISOString(),
    });
}

export async function revokeAccess(memberId) {
    await getUser();
    return updateSpokeEntity(memberId, 'workspace_member', { status: 'revoked' });
}

// ============================================================
// WORKSPACE MESSAGES (saas.entities, entity_type = 'workspace_message')
// ============================================================

export async function getWorkspaceMessages(workspaceId, limit = 50, offset = 0) {
    await getUser();
    const all = await listSpokeEntities('workspace_message', { limit: 500 });
    const filtered = all
        .filter((m) => m.workspace_id === workspaceId)
        .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    return filtered.slice(offset, offset + limit);
}

export async function sendMessage(workspaceId, content, messageType = 'text') {
    const user = await getUser();
    return saveSpokeEntity('workspace_message', {
        workspace_id: workspaceId,
        sender_id: user.id,
        content,
        message_type: messageType,
    }, {
        name: `msg-${workspaceId}-${Date.now()}`,
        parent_id: workspaceId,
    });
}

export function subscribeToMessages(workspaceId, onMessage) {
    let lastSeenIds = new Set();
    let active = true;

    const poll = async () => {
        if (!active) return;
        try {
            const msgs = await getWorkspaceMessages(workspaceId, 50, 0);
            if (lastSeenIds.size === 0) {
                msgs.forEach((m) => lastSeenIds.add(m.id));
            } else {
                for (const m of msgs) {
                    if (!lastSeenIds.has(m.id)) {
                        lastSeenIds.add(m.id);
                        onMessage(m);
                    }
                }
            }
        } catch {
            // Ignore transient poll errors
        }
    };

    void poll();
    const timer = setInterval(poll, 5000);
    return {
        unsubscribe: () => {
            active = false;
            clearInterval(timer);
        },
    };
}

export function unsubscribeFromMessages(channel) {
    if (channel && typeof channel.unsubscribe === 'function') {
        channel.unsubscribe();
    } else if (channel) {
        supabase.removeChannel(channel);
    }
}
