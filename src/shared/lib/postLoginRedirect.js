export const POST_LOGIN_NEXT_KEY = 'synolic_post_login_next';
export const POST_LOGIN_NEXT_TTL_MS = 30 * 60 * 1000;

const CONFIRM_INVITE_PATH_RE = /^\/auth\/confirm\/workspace-invite\/([a-z0-9_-]{16,128})\/?$/i;
const WORKSPACE_INVITE_PATH_RE = /^\/workspace-invite\/([a-z0-9_-]{16,128})\/?$/i;

export function isSafeRelativeNext(raw) {
  if (typeof raw !== 'string') return false;
  if (!raw.startsWith('/') || raw.startsWith('//')) return false;
  const lower = raw.toLowerCase();
  if (lower.startsWith('/login') || lower.startsWith('/auth/confirm')) return false;
  return true;
}

export function extractNextFromConfirmPathname(pathname) {
  const m = String(pathname || '').match(CONFIRM_INVITE_PATH_RE);
  return m ? `/workspace-invite/${m[1]}` : null;
}

export function savePostLoginNext(rawPath) {
  if (!isSafeRelativeNext(rawPath)) return;
  try {
    sessionStorage.setItem(POST_LOGIN_NEXT_KEY, rawPath);
  } catch {
    // Ignore storage access errors
  }
  try {
    localStorage.setItem(
      POST_LOGIN_NEXT_KEY,
      JSON.stringify({ path: rawPath, savedAt: Date.now() })
    );
  } catch {
    // Ignore storage access errors
  }
}

export function clearPostLoginNext() {
  try {
    sessionStorage.removeItem(POST_LOGIN_NEXT_KEY);
  } catch {
    // Ignore storage access errors
  }
  try {
    localStorage.removeItem(POST_LOGIN_NEXT_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function peekPostLoginNext({ search = '', pathname = '' } = {}) {
  const fromConfirmPath = extractNextFromConfirmPathname(pathname);
  if (fromConfirmPath && isSafeRelativeNext(fromConfirmPath)) {
    return fromConfirmPath;
  }

  try {
    const rawNext = new URLSearchParams(search || '').get('next') || '';
    if (isSafeRelativeNext(rawNext)) {
      return rawNext;
    }
  } catch {
    // Ignore malformed query string
  }

  try {
    const sessionStored = sessionStorage.getItem(POST_LOGIN_NEXT_KEY) || '';
    if (isSafeRelativeNext(sessionStored)) {
      return sessionStored;
    }
  } catch {
    // Ignore storage access errors
  }

  try {
    const rawLocal = localStorage.getItem(POST_LOGIN_NEXT_KEY) || '';
    if (rawLocal) {
      const parsed = JSON.parse(rawLocal);
      const path = parsed?.path;
      const savedAt = parsed?.savedAt;
      if (
        isSafeRelativeNext(path) &&
        Number.isFinite(savedAt) &&
        Date.now() - savedAt < POST_LOGIN_NEXT_TTL_MS
      ) {
        return path;
      }
    }
  } catch {
    // Ignore storage access or parse errors
  }

  return null;
}

export function consumePostLoginNext({
  search = '',
  pathname = '',
  fallback = '/collaboration',
} = {}) {
  const resolved = peekPostLoginNext({ search, pathname });
  clearPostLoginNext();
  return resolved || fallback;
}

export function buildAuthConfirmRedirectUrl(origin, nextPath) {
  const base = `${String(origin || '').replace(/\/$/, '')}/auth/confirm`;
  const m = String(nextPath || '').match(WORKSPACE_INVITE_PATH_RE);
  if (m) {
    return `${base}/workspace-invite/${m[1]}`;
  }
  return base;
}
