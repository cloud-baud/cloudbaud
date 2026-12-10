/**
 * ROLE-BASED ACCESS CONTROL (RBAC) UTILITIES
 *
 * Driven by Hub UDM `udm.current_roles` (attached as `user.roles` in AuthContext)
 * and `user.app_metadata.roles` / `user.role`. Never matches hardcoded personal emails.
 */

export const ROLES = {
    TENANT_ADMIN: 'tenant-admin',   // App-level admin control
    CLIENT_ADMIN: 'client-admin',   // Platform/cross-tenant control
    RECRUITER: 'recruiter',         // Canonical Synolic Hub role (udm.entities)
    USER: 'user',                   // Standard user
    GUEST: 'guest',                 // Read-only or restricted

    // Legacy aliases for backward compatibility
    HUB_ADMIN: 'tenant-admin',
    POWER_USER: 'tenant-admin'
};

function collectUserRoles(user) {
    if (!user) return [];
    const raw = [];
    if (Array.isArray(user.roles)) raw.push(...user.roles);
    if (Array.isArray(user.app_metadata?.roles)) raw.push(...user.app_metadata.roles);
    if (typeof user.role === 'string' && user.role && user.role !== 'authenticated') {
        raw.push(user.role);
    }
    if (typeof user.app_metadata?.role === 'string' && user.app_metadata.role) {
        raw.push(user.app_metadata.role);
    }
    return Array.from(new Set(raw.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean)));
}

/**
 * Determines the primary RBAC role of a user from Hub UDM roles.
 *
 * @param {Object} user - The Supabase user object (with Hub UDM roles attached)
 * @returns {string} - The canonical RBAC role string
 */
export const getUserRole = (user) => {
    if (!user) return ROLES.GUEST;

    const roles = collectUserRoles(user);
    if (roles.includes('sys_admin') || roles.includes('sysadmin') || roles.includes('client-admin') || roles.includes('client_admin')) {
        return ROLES.CLIENT_ADMIN;
    }
    if (roles.includes('app_admin') || roles.includes('app_owner') || roles.includes('tenant-admin') || roles.includes('tenant_admin')) {
        return ROLES.TENANT_ADMIN;
    }
    if (roles.includes('recruiter')) {
        return ROLES.RECRUITER;
    }
    if (roles.includes(ROLES.GUEST)) {
        return ROLES.GUEST;
    }

    return ROLES.USER;
};

/**
 * Checks if the current user has access to Hub/Tenant level settings.
 */
export const hasHubAdminAccess = (user) => {
    const role = getUserRole(user);
    return role === ROLES.TENANT_ADMIN || role === ROLES.CLIENT_ADMIN;
};

/**
 * Checks if user is at least a Power User.
 */
export const hasPowerUserAccess = (user) => {
    const role = getUserRole(user);
    return role === ROLES.TENANT_ADMIN || role === ROLES.CLIENT_ADMIN || role === ROLES.USER;
};
