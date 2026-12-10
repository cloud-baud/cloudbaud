// Synolic Hub primitives helpers for passkey (WebAuthn) edge functions.
// Credentials and challenges live as rows in udm.entities (entity_type
// `webauthn_credential` / `webauthn_challenge`); every state change appends an
// immutable udm.events row carrying deterministic Synolic idempotency keys.
// Never DELETE: consumed challenges are soft-archived (is_active=false, status CONSUMED).

// deno-lint-ignore-file no-explicit-any
export const APP_SLUG = 'cloudbaud'
export const CREDENTIAL_TYPE = 'webauthn_credential'
export const CHALLENGE_TYPE = 'webauthn_challenge'
export const CHALLENGE_TTL_MS = 5 * 60 * 1000

export function bytesToBase64url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64urlToUint8Array(base64url: string): Uint8Array {
  const padding = '='.repeat((4 - base64url.length % 4) % 4)
  const base64 = (base64url + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const arr = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i)
  return arr
}

export function credentialSlug(credentialId: string): string {
  return `wac-${String(credentialId).replace(/[^A-Za-z0-9_-]/g, '-')}`
}

export function challengeSlug(): string {
  return `wch-${crypto.randomUUID()}`
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function hub(admin: any) {
  return admin.schema('udm')
}

/** Find the active credential entity by WebAuthn credential id. */
export async function findCredential(admin: any, credentialId: string) {
  const { data } = await hub(admin).from('entities')
    .select('*')
    .eq('entity_type', CREDENTIAL_TYPE)
    .eq('is_active', true)
    .eq('data->>credential_id', credentialId)
    .limit(1)
    .maybeSingle()
  return data
}

/** Insert a new challenge entity. */
export async function issueChallenge(
  admin: any,
  opts: { userId: string | null; email: string | null; challenge: string; type: 'register' | 'auth' },
) {
  const slug = challengeSlug()
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS).toISOString()
  const { data: row, error } = await hub(admin).from('entities').insert({
    app_slug: APP_SLUG,
    entity_type: CHALLENGE_TYPE,
    slug,
    name: `WebAuthn ${opts.type} challenge`,
    status: 'ACTIVE',
    is_active: true,
    data: {
      user_id: opts.userId,
      owner_id: opts.userId,
      email: opts.email,
      challenge: opts.challenge,
      type: opts.type,
      expires_at: expiresAt,
    },
  }).select('*').single()
  if (error) throw new Error(error.message)
  await appendEvent(admin, row, 'challenge.issued', opts.userId, { type: opts.type, expires_at: expiresAt })
  return row
}

/** Soft-archive a challenge (never DELETE). Guarded on is_active for replay safety. */
export async function consumeChallenge(admin: any, challengeRow: any, actor: string | null) {
  const consumedAt = new Date().toISOString()
  await hub(admin).from('entities')
    .update({
      is_active: false,
      status: 'CONSUMED',
      data: { ...(challengeRow.data || {}), consumed_at: consumedAt },
      updated_at: consumedAt,
    })
    .eq('id', challengeRow.id)
    .eq('is_active', true)
  await appendEvent(admin, challengeRow, 'challenge.consumed', actor, { type: challengeRow.data?.type })
}

/** Append an immutable udm.events row with Synolic idempotency keys. Never throws. */
export async function appendEvent(
  admin: any,
  entity: { id: string; entity_type: string; slug: string },
  eventType: string,
  actor: string | null,
  extra: Record<string, unknown> = {},
) {
  try {
    const action = eventType.split('.').pop() || eventType
    const operationKey = await sha256Hex(`${entity.entity_type}|${entity.slug}|${action}`)
    const attemptKey = await sha256Hex(`${operationKey}|${crypto.randomUUID()}`)
    const eventKey = await sha256Hex(`${attemptKey}|${eventType}`)
    const { error } = await hub(admin).from('events').insert({
      app_slug: APP_SLUG,
      entity_id: entity.id,
      entity_type: entity.entity_type,
      entity_slug: entity.slug,
      event_type: eventType,
      actor,
      payload: { ...extra, operation_key: operationKey, attempt_key: attemptKey, event_key: eventKey },
    })
    if (error) console.error(`[passkey] event ${eventType} failed: ${error.message}`)
  } catch (e) {
    console.error(`[passkey] event ${eventType} failed: ${(e as Error).message}`)
  }
}
