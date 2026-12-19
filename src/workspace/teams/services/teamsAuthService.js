import {
    listSpokeEntities,
    saveSpokeEntity,
    updateSpokeEntity,
    archiveSpokeEntity,
    listSpokeEvents,
    appendSpokeEvent,
} from '@/shared/lib/spokeEntitiesClient';
import { APP_DOMAIN } from '@/shared/lib/appConfig';

// Storage keys
const STORAGE_KEYS = {
    MEMBERS: 'cb_teams_members',
    ROLES: 'cb_teams_roles',
    PERMISSIONS: 'cb_teams_permissions_matrix',
    INVITATIONS: 'cb_teams_invitations',
    AUDIT_LOGS: 'cb_teams_audit_logs',
    ALLOWED_ACCESS: 'cb_teams_allowed_access'
};

// Default System Roles
export const SYSTEM_ROLES = [
    {
        id: 'owner',
        name: 'Owner',
        badgeColor: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
        description: 'Full root administrative access to all workspace services, finances, and security controls.',
        level: 100,
        isSystem: true
    },
    {
        id: 'admin',
        name: 'Administrator',
        badgeColor: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
        description: 'Can manage workspace members, configure integrations, and oversee all operational modules.',
        level: 80,
        isSystem: true
    },
    {
        id: 'member',
        name: 'Team Member',
        badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
        description: 'Standard collaborator access to assigned projects, documents, and department tools.',
        level: 50,
        isSystem: true
    },
    {
        id: 'cpa',
        name: 'External CPA / Preparer',
        badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
        description: 'Specialized financial access for tax preparation, bookkeeping review, and audit reconciliation.',
        level: 40,
        isSystem: false
    },
    {
        id: 'auditor',
        name: 'Compliance Auditor',
        badgeColor: 'bg-violet-500/10 text-violet-400 border-violet-500/30',
        description: 'Read-only access across all logs, legal patents, NDAs, and CMDB inventory for compliance.',
        level: 30,
        isSystem: false
    },
    {
        id: 'viewer',
        name: 'Viewer',
        badgeColor: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
        description: 'Read-only guest access limited to shared public documents and workspace feeds.',
        level: 10,
        isSystem: true
    }
];

// System Modules & Capabilities
export const SYSTEM_MODULES = [
    { id: 'finances', name: 'Finances & Accounting', category: 'Financial', description: 'Financial statements, general ledger, and reconciliation' },
    { id: 'taxes', name: 'Tax Workpapers & W-2s', category: 'Financial', description: 'Tax returns, named ranges, 1040/1120 schedules, and doc storage' },
    { id: 'cmdb', name: 'IT CMDB & Applications', category: 'Infrastructure', description: 'Hostinger domains, application catalog, and server assets' },
    { id: 'legal', name: 'Legal & Provisional Patents', category: 'Operations', description: 'NDA generators, prior art search, and patent submissions' },
    { id: 'crm', name: 'CRM & Pipeline', category: 'Sales & Growth', description: 'Client contact directory, deal pipeline, and communications' },
    { id: 'marketing', name: 'Marketing & Brand Assets', category: 'Sales & Growth', description: 'Campaigns, social asset management, and whitepapers' },
    { id: 'auth_admin', name: 'Authorization & Team Access', category: 'Security', description: 'Role assignments, domain allowlists, and audit logs' },
    { id: 'settings', name: 'Workspace & Appearance Settings', category: 'System', description: 'Custom logos, navigation bar, typography, and API keys' },
    { id: 'ai_bot', name: 'CloudBot AI Intelligence', category: 'AI Tools', description: 'Ollama local models, autonomous agents, and RAG analysis' }
];

// Initial Permissions Matrix (Role -> Module -> Permissions)
const DEFAULT_PERMISSIONS_MATRIX = {
    owner: {
        finances: { read: true, write: true, delete: true, admin: true },
        taxes: { read: true, write: true, delete: true, admin: true },
        cmdb: { read: true, write: true, delete: true, admin: true },
        legal: { read: true, write: true, delete: true, admin: true },
        crm: { read: true, write: true, delete: true, admin: true },
        marketing: { read: true, write: true, delete: true, admin: true },
        auth_admin: { read: true, write: true, delete: true, admin: true },
        settings: { read: true, write: true, delete: true, admin: true },
        ai_bot: { read: true, write: true, delete: true, admin: true }
    },
    admin: {
        finances: { read: true, write: true, delete: false, admin: false },
        taxes: { read: true, write: true, delete: false, admin: false },
        cmdb: { read: true, write: true, delete: true, admin: true },
        legal: { read: true, write: true, delete: false, admin: true },
        crm: { read: true, write: true, delete: true, admin: true },
        marketing: { read: true, write: true, delete: true, admin: true },
        auth_admin: { read: true, write: true, delete: false, admin: true },
        settings: { read: true, write: true, delete: false, admin: true },
        ai_bot: { read: true, write: true, delete: true, admin: true }
    },
    member: {
        finances: { read: false, write: false, delete: false, admin: false },
        taxes: { read: false, write: false, delete: false, admin: false },
        cmdb: { read: true, write: false, delete: false, admin: false },
        legal: { read: true, write: true, delete: false, admin: false },
        crm: { read: true, write: true, delete: false, admin: false },
        marketing: { read: true, write: true, delete: false, admin: false },
        auth_admin: { read: false, write: false, delete: false, admin: false },
        settings: { read: true, write: false, delete: false, admin: false },
        ai_bot: { read: true, write: true, delete: false, admin: false }
    },
    cpa: {
        finances: { read: true, write: true, delete: false, admin: false },
        taxes: { read: true, write: true, delete: false, admin: false },
        cmdb: { read: false, write: false, delete: false, admin: false },
        legal: { read: false, write: false, delete: false, admin: false },
        crm: { read: false, write: false, delete: false, admin: false },
        marketing: { read: false, write: false, delete: false, admin: false },
        auth_admin: { read: false, write: false, delete: false, admin: false },
        settings: { read: false, write: false, delete: false, admin: false },
        ai_bot: { read: true, write: false, delete: false, admin: false }
    },
    auditor: {
        finances: { read: true, write: false, delete: false, admin: false },
        taxes: { read: true, write: false, delete: false, admin: false },
        cmdb: { read: true, write: false, delete: false, admin: false },
        legal: { read: true, write: false, delete: false, admin: false },
        crm: { read: true, write: false, delete: false, admin: false },
        marketing: { read: true, write: false, delete: false, admin: false },
        auth_admin: { read: true, write: false, delete: false, admin: false },
        settings: { read: true, write: false, delete: false, admin: false },
        ai_bot: { read: true, write: false, delete: false, admin: false }
    },
    viewer: {
        finances: { read: false, write: false, delete: false, admin: false },
        taxes: { read: false, write: false, delete: false, admin: false },
        cmdb: { read: false, write: false, delete: false, admin: false },
        legal: { read: false, write: false, delete: false, admin: false },
        crm: { read: false, write: false, delete: false, admin: false },
        marketing: { read: true, write: false, delete: false, admin: false },
        auth_admin: { read: false, write: false, delete: false, admin: false },
        settings: { read: false, write: false, delete: false, admin: false },
        ai_bot: { read: true, write: false, delete: false, admin: false }
    }
};

// =========================================================================
// SERVICE METHODS (4-Primitives backed: saas.entities & saas.events)
// =========================================================================

/**
 * Get Team Members from Spoke saas.entities (entity_type = 'team_member')
 */
export async function getMembers() {
    try {
        const rows = await listSpokeEntities('team_member', { limit: 200 });
        if (Array.isArray(rows)) {
            localStorage.setItem(STORAGE_KEYS.MEMBERS, JSON.stringify(rows));
            return rows;
        }
    } catch (e) {
        console.warn('Failed to fetch team_member primitives:', e);
    }
    try {
        const local = localStorage.getItem(STORAGE_KEYS.MEMBERS);
        if (local) return JSON.parse(local);
    } catch {}
    return [];
}

/**
 * Update a member's role
 */
export async function updateMemberRole(memberId, newRole, actorEmail = '') {
    const members = await getMembers();
    const targetMember = members.find(m => m.id === memberId);
    if (!targetMember) throw new Error('Member not found');

    const oldRole = targetMember.role;
    await updateSpokeEntity(memberId, 'team_member', { role: newRole }).catch(() => {});
    const updated = members.map(m => m.id === memberId ? { ...m, role: newRole } : m);
    localStorage.setItem(STORAGE_KEYS.MEMBERS, JSON.stringify(updated));

    await recordAuditLog({
        action: 'ROLE_MODIFIED',
        actor: actorEmail || 'Admin User',
        actorEmail,
        target: `${targetMember.name} (${targetMember.email})`,
        details: `Changed role from ${String(oldRole || '').toUpperCase()} to ${String(newRole || '').toUpperCase()}`,
        severity: 'info'
    });

    window.dispatchEvent(new CustomEvent('cb-teams-update', { detail: { type: 'MEMBERS' } }));
    return updated;
}

/**
 * Update a member's status (active / suspended)
 */
export async function toggleMemberStatus(memberId, actorEmail = '') {
    const members = await getMembers();
    const targetMember = members.find(m => m.id === memberId);
    if (!targetMember) throw new Error('Member not found');
    if (targetMember.isPrimary) throw new Error('Cannot suspend primary owner');

    const nextStatus = targetMember.status === 'active' ? 'suspended' : 'active';
    await updateSpokeEntity(memberId, 'team_member', { status: nextStatus }).catch(() => {});
    const updated = members.map(m => m.id === memberId ? { ...m, status: nextStatus } : m);
    localStorage.setItem(STORAGE_KEYS.MEMBERS, JSON.stringify(updated));

    await recordAuditLog({
        action: nextStatus === 'suspended' ? 'MEMBER_SUSPENDED' : 'MEMBER_ACTIVATED',
        actor: actorEmail || 'Admin User',
        actorEmail,
        target: `${targetMember.name} (${targetMember.email})`,
        details: `Account status updated to ${nextStatus.toUpperCase()}`,
        severity: nextStatus === 'suspended' ? 'warning' : 'info'
    });

    window.dispatchEvent(new CustomEvent('cb-teams-update', { detail: { type: 'MEMBERS' } }));
    return updated;
}

/**
 * Soft-archive a member from the workspace
 */
export async function removeMember(memberId, actorEmail = '') {
    const members = await getMembers();
    const targetMember = members.find(m => m.id === memberId);
    if (!targetMember) throw new Error('Member not found');
    if (targetMember.isPrimary) throw new Error('Cannot remove primary owner');

    await archiveSpokeEntity(memberId, 'team_member').catch(() => {});
    const updated = members.filter(m => m.id !== memberId);
    localStorage.setItem(STORAGE_KEYS.MEMBERS, JSON.stringify(updated));

    await recordAuditLog({
        action: 'MEMBER_REMOVED',
        actor: actorEmail || 'Admin User',
        actorEmail,
        target: `${targetMember.name} (${targetMember.email})`,
        details: `Revoked workspace access and archived membership`,
        severity: 'warning'
    });

    window.dispatchEvent(new CustomEvent('cb-teams-update', { detail: { type: 'MEMBERS' } }));
    return updated;
}

/**
 * Invite a new member
 */
export async function inviteMember(inviteData, actorEmail = '') {
    const { email, role, department, name } = inviteData;
    if (!email) throw new Error('Email is required');

    const invites = await getInvitations();
    const existing = invites.find(i => i.email.toLowerCase() === email.toLowerCase() && i.status === 'pending');
    if (existing) throw new Error('An active invitation for this email already exists');

    const newInvite = {
        id: 'inv-' + Math.floor(1000 + Math.random() * 9000),
        name: name || email.split('@')[0],
        email: email.trim().toLowerCase(),
        role: role || 'member',
        department: department || 'General',
        invitedBy: actorEmail,
        invitedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
        token: 'cb_inv_' + Math.random().toString(36).substring(2, 15) + Date.now().toString(36),
        status: 'pending'
    };

    await saveSpokeEntity('team_invitation', newInvite, {
        name: newInvite.email,
        slug: `invite-${newInvite.email.replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
    }).catch(() => {});

    const updatedInvites = [newInvite, ...invites];
    localStorage.setItem(STORAGE_KEYS.INVITATIONS, JSON.stringify(updatedInvites));

    const members = await getMembers();
    const newMember = {
        name: name || email.split('@')[0],
        email: email.trim().toLowerCase(),
        role: role || 'member',
        department: department || 'General',
        status: 'invited',
        initials: (name ? name.split(' ').map(n => n[0]).join('').substring(0, 2) : email.substring(0, 2)).toUpperCase(),
        joinedAt: new Date().toISOString(),
        lastActive: 'Invitation Pending'
    };
    const savedMember = await saveSpokeEntity('team_member', newMember, {
        name: newMember.name,
        slug: `member-${newMember.email.replace(/[^a-z0-9]+/g, '-')}`,
    }).catch(() => ({ ...newMember, id: 'usr-' + Date.now() }));

    localStorage.setItem(STORAGE_KEYS.MEMBERS, JSON.stringify([...members, savedMember]));

    await recordAuditLog({
        action: 'INVITATION_SENT',
        actor: actorEmail || 'Admin User',
        actorEmail,
        target: `${email} (${String(role || 'member').toUpperCase()})`,
        details: `Sent invitation token with role ${String(role || 'member').toUpperCase()} in ${department || 'General'}`,
        severity: 'info'
    });

    try {
        await addAccessRule(email.trim().toLowerCase(), `${String(role || 'member').toUpperCase()} (Invited by ${actorEmail || 'admin'})`, actorEmail);
    } catch (e) {
        console.warn('Failed to auto-register in allowed access', e);
    }

    window.dispatchEvent(new CustomEvent('cb-teams-update', { detail: { type: 'INVITATIONS' } }));
    return newInvite;
}

/**
 * Get all invitations
 */
export async function getInvitations() {
    try {
        const rows = await listSpokeEntities('team_invitation', { limit: 200 });
        if (Array.isArray(rows)) {
            localStorage.setItem(STORAGE_KEYS.INVITATIONS, JSON.stringify(rows));
            return rows;
        }
    } catch {}
    try {
        const local = localStorage.getItem(STORAGE_KEYS.INVITATIONS);
        if (local) return JSON.parse(local);
    } catch {}
    return [];
}

/**
 * Revoke an invitation
 */
export async function revokeInvitation(inviteId, actorEmail = '') {
    const invites = await getInvitations();
    const target = invites.find(i => i.id === inviteId);
    if (!target) throw new Error('Invitation not found');

    await archiveSpokeEntity(inviteId, 'team_invitation').catch(() => {});
    const updated = invites.filter(i => i.id !== inviteId);
    localStorage.setItem(STORAGE_KEYS.INVITATIONS, JSON.stringify(updated));

    await recordAuditLog({
        action: 'INVITATION_REVOKED',
        actor: actorEmail || 'Admin User',
        actorEmail,
        target: target.email,
        details: `Revoked pending invitation token for ${target.email}`,
        severity: 'warning'
    });

    window.dispatchEvent(new CustomEvent('cb-teams-update', { detail: { type: 'INVITATIONS' } }));
    return updated;
}

/**
 * Get Allowed Access Rules from Spoke saas.entities (entity_type = 'allowed_access')
 */
export async function getAllowedAccessRules() {
    let spokeRules = [];
    try {
        const data = await listSpokeEntities('allowed_access', { limit: 200 });
        if (Array.isArray(data)) spokeRules = data;
    } catch (err) {
        console.warn('Spoke allowed_access fetch failed:', err);
    }

    const map = new Map();
    spokeRules.forEach(rule => {
        if (rule && rule.email_pattern) {
            map.set(rule.email_pattern.toLowerCase().trim(), rule);
        }
    });

    const combined = Array.from(map.values());
    localStorage.setItem(STORAGE_KEYS.ALLOWED_ACCESS, JSON.stringify(combined));
    return combined;
}

/**
 * Add an Allowed Access Rule
 */
export async function addAccessRule(pattern, description, actorEmail = '') {
    if (!pattern) throw new Error('Pattern is required');
    const cleanPattern = pattern.trim().toLowerCase();

    const saved = await saveSpokeEntity(
        'allowed_access',
        {
            email_pattern: cleanPattern,
            description: description || 'Authorized via Teams Console',
            is_active: true,
        },
        {
            name: cleanPattern,
            slug: `access-${cleanPattern.replace(/[^a-z0-9]+/g, '-')}`,
        }
    );

    const updated = await getAllowedAccessRules();

    await recordAuditLog({
        action: 'DOMAIN_RULE_ADDED',
        actor: actorEmail || 'Admin User',
        actorEmail,
        target: cleanPattern,
        details: `Allowed access pattern registered: ${cleanPattern} (${description || 'No description'})`,
        severity: 'info'
    });

    window.dispatchEvent(new CustomEvent('cb-teams-update', { detail: { type: 'ACCESS_RULES' } }));
    return updated.length > 0 ? updated : [saved];
}

/**
 * Archive an Allowed Access Rule (additive-only)
 */
export async function deleteAccessRule(ruleId, pattern, actorEmail = '') {
    const cleanPattern = (pattern || '').toLowerCase().trim();
    if (cleanPattern === `@${APP_DOMAIN}`) {
        throw new Error(`Cannot delete primary organizational domain @${APP_DOMAIN}`);
    }

    if (ruleId) {
        await archiveSpokeEntity(ruleId, 'allowed_access').catch(() => {});
    }

    const updated = await getAllowedAccessRules();

    await recordAuditLog({
        action: 'DOMAIN_RULE_DELETED',
        actor: actorEmail || 'Admin User',
        actorEmail,
        target: pattern || ruleId,
        details: `Revoked access pattern: ${pattern}`,
        severity: 'warning'
    });

    window.dispatchEvent(new CustomEvent('cb-teams-update', { detail: { type: 'ACCESS_RULES' } }));
    return updated;
}

/**
 * Get Permissions Matrix
 */
export async function getPermissionsMatrix() {
    try {
        const local = localStorage.getItem(STORAGE_KEYS.PERMISSIONS);
        if (local) return JSON.parse(local);
    } catch {}
    localStorage.setItem(STORAGE_KEYS.PERMISSIONS, JSON.stringify(DEFAULT_PERMISSIONS_MATRIX));
    return DEFAULT_PERMISSIONS_MATRIX;
}

/**
 * Update Permission Flag in Matrix
 */
export async function updatePermission(roleId, moduleId, capability, value, actorEmail = '') {
    if (roleId === 'owner') {
        throw new Error('Owner permissions are immutable system privileges');
    }

    const matrix = await getPermissionsMatrix();
    if (!matrix[roleId]) matrix[roleId] = {};
    if (!matrix[roleId][moduleId]) matrix[roleId][moduleId] = { read: false, write: false, delete: false, admin: false };

    matrix[roleId][moduleId][capability] = Boolean(value);
    localStorage.setItem(STORAGE_KEYS.PERMISSIONS, JSON.stringify(matrix));

    await recordAuditLog({
        action: 'PERMISSION_OVERRIDDEN',
        actor: actorEmail || 'Admin User',
        actorEmail,
        target: `${roleId.toUpperCase()} -> ${moduleId}`,
        details: `Updated ${capability.toUpperCase()} to ${value ? 'GRANTED' : 'REVOKED'}`,
        severity: 'info'
    });

    window.dispatchEvent(new CustomEvent('cb-teams-update', { detail: { type: 'PERMISSIONS' } }));
    return matrix;
}

/**
 * Get Security Audit Logs from Spoke saas.events
 */
export async function getAuditLogs() {
    try {
        const events = await listSpokeEvents('team_audit', { limit: 100 });
        if (Array.isArray(events) && events.length > 0) {
            return events.map((ev) => ({
                id: ev.id,
                timestamp: ev.created_at,
                ...(ev.payload || {}),
            }));
        }
    } catch {}
    try {
        const local = localStorage.getItem(STORAGE_KEYS.AUDIT_LOGS);
        if (local) return JSON.parse(local);
    } catch {}
    return [];
}

/**
 * Record an audit log entry in append-only saas.events
 */
export async function recordAuditLog(entry) {
    try {
        const newLog = {
            id: 'log-' + Date.now(),
            timestamp: new Date().toISOString(),
            severity: 'info',
            ...entry
        };
        await appendSpokeEvent({
            event_type: 'team_audit',
            entity_type: 'team_member',
            payload: newLog,
        }).catch(() => {});
        const currentLogs = await getAuditLogs();
        const updated = [newLog, ...currentLogs.filter((l) => l.id !== newLog.id)].slice(0, 100);
        localStorage.setItem(STORAGE_KEYS.AUDIT_LOGS, JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('cb-teams-update', { detail: { type: 'AUDIT_LOGS' } }));
        return newLog;
    } catch (e) {
        console.warn('Failed to record audit log', e);
    }
}
