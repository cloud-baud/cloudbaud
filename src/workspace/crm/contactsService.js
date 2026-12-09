import { supabase } from '@/shared/lib/supabase';
import {
    listSpokeEntities,
    saveSpokeEntity,
    updateSpokeEntity,
    archiveSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

// --- Auth Helper ---
async function getUser() {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error('Not authenticated');
    return user;
}

// --- CRUD via saas.entities (entity_type = 'contact') ---

/**
 * Fetch contacts, optionally filtered by category.
 * @param {string|null} category - 'business' | 'tax-prep' | 'career' | 'personal' | null (all)
 */
export async function getContacts(category = null) {
    await getUser();
    const rows = await listSpokeEntities('contact', { limit: 500 });
    const filtered = category
        ? rows.filter((c) => String(c.category || '').toLowerCase() === String(category).toLowerCase())
        : rows;
    return filtered.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}

/**
 * Create a new contact.
 */
export async function createContact(contact) {
    const user = await getUser();
    const record = { ...contact, user_id: user.id };
    return saveSpokeEntity('contact', record, {
        name: contact.name || contact.email || 'Contact',
        slug: contact.email ? `contact-${String(contact.email).toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined,
    });
}

/**
 * Update an existing contact by ID.
 */
export async function updateContact(id, updates) {
    await getUser();
    return updateSpokeEntity(id, 'contact', updates);
}

/**
 * Soft-archive a contact by ID (additive-only: never hard DELETE).
 */
export async function deleteContact(id) {
    await getUser();
    await archiveSpokeEntity(id, 'contact');
}

/**
 * Demo contact seeding is disabled (zero mock data policy).
 */
export async function seedDemoContacts() {
    throw new Error('Demo contact seeding is disabled; create real contacts in saas.entities.');
}
