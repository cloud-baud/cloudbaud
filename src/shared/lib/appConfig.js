/**
 * Centralized frontend configuration for CloudBaud (CBDC).
 * Reads tenant identity, external service endpoints, storage bucket names,
 * and authorized role lists from environment variables / Synolic defaults.
 */

export const APP_SLUG = (
  import.meta.env.VITE_APP_SLUG ||
  import.meta.env.VITE_APP_ID ||
  'cloudbaud'
)
  .trim()
  .toLowerCase();

export const APP_DOMAIN = (
  import.meta.env.VITE_APP_DOMAIN || 'cloudbaud.com'
)
  .trim()
  .toLowerCase();

export const APP_NAME = (
  import.meta.env.VITE_APP_NAME || 'CloudBaud'
).trim();

export const TENANT_ID = (
  import.meta.env.VITE_TENANT_ID || ''
).trim();

export const OLLAMA_BASE_URL = (
  import.meta.env.VITE_OLLAMA_BASE_URL ||
  (import.meta.env.DEV ? 'http://localhost:11434' : '')
)
  .trim()
  .replace(/\/$/, '');

export const LOCAL_AGENT_URL = (
  import.meta.env.VITE_LOCAL_AGENT_URL ||
  (import.meta.env.DEV ? 'http://localhost:4001' : '')
)
  .trim()
  .replace(/\/$/, '');

export const NOTIFY_API_URL = (
  import.meta.env.VITE_NOTIFY_API_URL || '/api/notify'
).trim();

export const NOTIFY_RECIPIENT_EMAIL = (
  import.meta.env.VITE_NOTIFY_EMAIL || ''
).trim();

export const TAX_SHEET_URL = (
  import.meta.env.VITE_TAX_SHEET_URL || ''
).trim();

export const TAX_DRIVE_FOLDER_URL = (
  import.meta.env.VITE_TAX_DRIVE_FOLDER_URL || ''
).trim();

export const STORAGE_BUCKET_AVATARS = (
  import.meta.env.VITE_STORAGE_BUCKET_AVATARS || 'avatars'
).trim();

export const FINANCE_AUTHORIZED_ROLES = [
  'sys_admin',
  'app_admin',
  'client_admin',
  'finance_admin',
  'spouse_cofiler',
  'accountant',
  'cfo',
  'cpa_external',
  'tenant-admin',
  'client-admin',
];
