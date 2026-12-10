import { supabase } from '@/shared/lib/supabase';
import { listSpokeEntities, saveSpokeEntity } from '@/shared/lib/spokeEntitiesClient';

// File bytes live in Supabase Storage (bucket below); document records are Synolic `tax_document`
// entities (owner-scoped, Spoke saas.entities via /api/entities) — no legacy tables / RPCs.
const BUCKET = 'tax-docs';

const slugPart = (value) => String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

/**
 * Get the Supabase Storage base URL for a file in the tax-docs bucket.
 * Uses public URL if bucket is public, signed URL otherwise.
 * 
 * @param {string} storagePath - Path within the bucket (e.g., "{uid}/2017/W2.pdf")
 */
export function getDocUrl(storagePath) {
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
    return data?.publicUrl || '';
}

/**
 * Get a signed (time-limited) URL for private bucket access.
 * @param {string} storagePath 
 * @param {number} expiresIn - Seconds until expiry (default 1 hour)
 */
export async function getSignedDocUrl(storagePath, expiresIn = 3600) {
    const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(storagePath, expiresIn);
    if (error) throw error;
    return data.signedUrl;
}

/**
 * Upload a file to Supabase Storage and register it as a `tax_document` entity.
 * 
 * @param {File} file - The file to upload
 * @param {number} year - Tax year
 * @param {string} docType - 'RETURN' | 'SUPPORTING' | 'W2' | 'SCHEDULE' | 'ROW_ATTACHMENT'
 */
export async function uploadTaxDocument(file, year, docType = 'SUPPORTING') {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const storagePath = `${user.id}/${year}/${file.name}`;

    // Upload to storage
    const { error: uploadErr } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, file, {
            cacheControl: '3600',
            upsert: true,  // Overwrite if exists
        });

    if (uploadErr) throw uploadErr;

    // Register (upsert by year + filename, mirroring the storage overwrite)
    const doc = await saveSpokeEntity('tax_document', {
        user_id: user.id,
        filename: file.name,
        file_name: file.name,
        storage_path: storagePath,
        file_path: storagePath,
        bucket: BUCKET,
        year: Number(year),
        doc_type: docType,
        file_size: file.size,
        mime_type: file.type || 'application/octet-stream',
        uploaded_at: new Date().toISOString(),
    }, { slug: `tdoc-${year}-${slugPart(file.name)}`, name: file.name });

    return {
        ...doc,
        publicUrl: getDocUrl(storagePath),
    };
}

/**
 * Batch upload all files from a directory listing.
 * Used by the admin seed flow to upload the 2017 split PDFs.
 * 
 * @param {FileList|File[]} files - Array of File objects
 * @param {number} year 
 * @param {function} onProgress - Callback: (current, total, filename) => void
 */
export async function batchUploadTaxDocuments(files, year, onProgress) {
    const results = [];
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        // Determine doc type from filename
        let docType = 'SUPPORTING';
        const name = file.name.toLowerCase();
        if (name.includes('form_1040') && !name.includes('1040v')) docType = 'RETURN';
        else if (name.includes('schedule_')) docType = 'SCHEDULE';
        else if (name.includes('w2')) docType = 'W2';
        else if (name.includes('1099')) docType = 'SUPPORTING';
        else if (name.includes('cover_letter')) docType = 'COVER';
        else if (name.includes('voucher')) docType = 'VOUCHER';

        try {
            onProgress?.(i + 1, files.length, file.name);
            const result = await uploadTaxDocument(file, year, docType);
            results.push({ success: true, filename: file.name, ...result });
        } catch (err) {
            results.push({ success: false, filename: file.name, error: err.message });
        }
    }
    return results;
}

/**
 * List all documents for a tax year (`tax_document` entities owned by the caller).
 * @param {number} year 
 */
export async function listTaxDocuments(year) {
    const docs = await listSpokeEntities('tax_document', {
        limit: 5000,
        filters: year != null && year !== '' ? { year: String(year) } : undefined,
    });
    return docs.map(d => ({
        ...d,
        filename: d.filename || d.file_name,
        storage_path: d.storage_path || d.file_path,
    }));
}
