import {
    listSpokeEntities,
    saveSpokeEntity,
    updateSpokeEntity,
    archiveSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

export const CmdbService = {
    // READ: Get all apps from saas.entities (entity_type = 'cmdb_application')
    getApps: async () => {
        const items = await listSpokeEntities('cmdb_application', { limit: 500 });
        return items.sort((a, b) => String(a.app_id || a.name || '').localeCompare(String(b.app_id || b.name || '')));
    },

    // CREATE: Add new app
    createApp: async (appData) => {
        return saveSpokeEntity('cmdb_application', appData, {
            name: appData?.name || appData?.domain || appData?.app_id || 'CMDB App',
            slug: appData?.domain ? `cmdb-${String(appData.domain).toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined,
        });
    },

    // UPDATE: Update app details
    updateApp: async (id, updates) => {
        return updateSpokeEntity(id, 'cmdb_application', updates);
    },

    // ARCHIVE: Soft-archive app (additive-only)
    deleteApp: async (id) => {
        await archiveSpokeEntity(id, 'cmdb_application');
        return true;
    },

    // SYNC: Upsert app based on domain
    upsertAppByDomain: async (domain, appData) => {
        const cleanDomain = String(domain || appData?.domain || '').trim().toLowerCase();
        return saveSpokeEntity(
            'cmdb_application',
            { ...appData, domain: cleanDomain },
            {
                name: appData?.name || cleanDomain || 'CMDB App',
                slug: cleanDomain ? `cmdb-${cleanDomain.replace(/[^a-z0-9]+/g, '-')}` : undefined,
            }
        );
    },
};
