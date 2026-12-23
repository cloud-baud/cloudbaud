/**
 * Canonical resolver and route builder for opening external / sibling Synolic apps
 * inside CloudBaud's unsplit center editor pane (<main>) via an <iframe>.
 */

export const KNOWN_APP_URLS = {
  realwize: { url: 'https://realwize.pro', label: 'RealWize', appSlug: 'realwize' },
  app_home_realwize: { url: 'https://realwize.pro', label: 'RealWize', appSlug: 'realwize' },
  mergers360: { url: 'https://mergers360.in', label: 'Mergers360', appSlug: 'mergers360' },
  app_home_mergers360: { url: 'https://mergers360.in', label: 'Mergers360', appSlug: 'mergers360' },
  legalbench: { url: 'https://legalbench.in', label: 'LegalBench', appSlug: 'legalbench' },
  app_home_legalbench: { url: 'https://legalbench.in', label: 'LegalBench', appSlug: 'legalbench' },
  nriessentials: { url: 'https://nriessentials.com', label: 'NRIEssentials', appSlug: 'nriessentials' },
  app_home_nriessentials: { url: 'https://nriessentials.com', label: 'NRIEssentials', appSlug: 'nriessentials' },
  'seattle-tech': { url: 'https://seattle-technical.com', label: 'Seattle-Tech', appSlug: 'seattle-technical' },
  'seattle-technical': { url: 'https://seattle-technical.com', label: 'Seattle-Tech', appSlug: 'seattle-technical' },
  app_home_seattle_tech: { url: 'https://seattle-technical.com', label: 'Seattle-Tech', appSlug: 'seattle-technical' },
  app_eng_seattle_tech: { url: 'https://seattle-technical.com', label: 'Seattle-Tech', appSlug: 'seattle-technical' },
  rb: { url: 'https://rudrajabrahmins.org', label: 'Rudraja', appSlug: 'rudraja' },
  rudraja: { url: 'https://rudrajabrahmins.org', label: 'Rudraja', appSlug: 'rudraja' },
  rudrajabrahmins: { url: 'https://rudrajabrahmins.org', label: 'Rudraja', appSlug: 'rudraja' },
  app_home_rb: { url: 'https://rudrajabrahmins.org', label: 'Rudraja', appSlug: 'rudraja' },
  usjobs: { url: 'https://usjobs.site', label: 'USJobs', appSlug: 'usjobs' },
  systemsdesign: { url: 'https://systemsdesign.pro', label: 'SystemsDesign.pro', appSlug: 'systemsdesign' },
  jishnunath: { url: 'https://jishnunath.com', label: 'JishnuNath.com', appSlug: 'jishnunath' },
  kampuz: { url: 'https://kampuz.online', label: 'Kampuz', appSlug: 'kampuz' },
  famloop: { url: 'https://famloop.life', label: 'FamLoop', appSlug: 'famloop' },
  ballots: { url: 'https://ballots.live', label: 'Ballots.live', appSlug: 'ballots' },
  aisistant: { url: 'https://aisistant.online', label: 'AIsistant', appSlug: 'aisistant' },
};

const BARE_HOSTNAME_RE = /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i;

/**
 * External hostnames known to send X-Frame-Options: SAMEORIGIN / DENY or restrictive CSP frame-ancestors.
 * EmbeddedAppFrame shows a clean "Open in New Tab" card instead of a broken browser error frame.
 */
export const NON_EMBEDDABLE_HOSTS = new Set([
  'ce.seattlecentral.edu', // Verified: returns X-Frame-Options: SAMEORIGIN
]);

export function isKnownNonEmbeddableUrl(rawUrl) {
  const safe = normalizeExternalAppUrl(rawUrl);
  if (!safe) return false;
  try {
    const host = new URL(safe).hostname.toLowerCase();
    return NON_EMBEDDABLE_HOSTS.has(host);
  } catch {
    return false;
  }
}

/**
 * Validates and normalizes an external app URL or bare hostname to an http(s) URL string.
 * Returns null for invalid, empty, or non-http(s) URLs (e.g. javascript:, data:).
 */
export function normalizeExternalAppUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    if (!BARE_HOSTNAME_RE.test(trimmed)) return null;
    candidate = `https://${trimmed}`;
  } else if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Appends a relative sub-path onto a base external URL safely.
 */
function appendSubPath(baseUrl, subPath) {
  const normalizedBase = normalizeExternalAppUrl(baseUrl);
  if (!normalizedBase) return null;
  const cleanSub = String(subPath || '').trim();
  if (!cleanSub || cleanSub === '/' || cleanSub.toLowerCase() === '/home') {
    return normalizedBase;
  }
  try {
    const base = new URL(normalizedBase);
    const normalizedPath = cleanSub.startsWith('/') ? cleanSub : `/${cleanSub}`;
    base.pathname = `${base.pathname.replace(/\/+$/, '')}${normalizedPath}`;
    return base.toString();
  } catch {
    return normalizedBase;
  }
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

/**
 * Builds the in-app CloudBaud route that renders the target URL inside the unsplit iframe pane.
 */
export function buildEmbeddedAppRoute({ url, title = '', navKey = '', workspaceSlug = null } = {}) {
  const safeUrl = normalizeExternalAppUrl(url);
  if (!safeUrl) return null;

  const cleanWs = String(workspaceSlug || '').trim();
  const basePath = cleanWs ? `/collaboration/${cleanWs}/app` : '/collaboration/app';
  const params = new URLSearchParams();
  params.set('url', safeUrl);

  const cleanTitle = String(title || '').trim();
  if (cleanTitle) params.set('title', cleanTitle);

  const cleanNavKey = String(navKey || '').trim();
  if (cleanNavKey) params.set('navKey', cleanNavKey);

  return `${basePath}?${params.toString()}`;
}

/**
 * Resolves an external/sibling app target ({ url, title, subtitle }) for a nav node,
 * pathname, or isolated foreign workspace; returns null for native CloudBaud routes.
 */
export function resolveEmbeddedAppForNavNode({
  node = null,
  pathname = '',
  navMode = 'inherit',
  navAppSlug = null,
  targetDomain = null,
  workspaceSlug = null,
} = {}) {
  const cleanPath = String(pathname || '').split('?')[0].replace(/\/+$/, '') || '/collaboration';
  const nodeData = node?.data && typeof node.data === 'object' ? node.data : {};

  // 1. Explicit URL on node
  const explicitUrlCandidates = [
    nodeData.embed_url,
    nodeData.external_url,
    nodeData.app_url,
    nodeData.target_url,
    /^https?:\/\//i.test(String(node?.href || '')) ? node.href : null,
  ];
  for (const candidate of explicitUrlCandidates) {
    const url = normalizeExternalAppUrl(candidate);
    if (url) {
      const host = hostOf(url);
      return {
        url,
        title: String(node?.label || node?.name || host || 'External App').trim(),
        subtitle: String(nodeData.portal_role || host || url).trim(),
      };
    }
  }

  // 2. Explicit domain/app metadata on node.data (excluding cloudbaud)
  const nodeTargetApp = String(nodeData.target_app_slug || '').trim().toLowerCase();
  const nodeTargetDomain = String(nodeData.target_domain || '').trim().toLowerCase();
  if (
    (nodeTargetDomain && nodeTargetDomain !== 'cloudbaud.com') ||
    (nodeTargetApp && nodeTargetApp !== 'cloudbaud')
  ) {
    const known = nodeTargetApp ? KNOWN_APP_URLS[nodeTargetApp] : null;
    const url = normalizeExternalAppUrl(nodeTargetDomain) || known?.url || null;
    if (url) {
      const host = hostOf(url);
      return {
        url,
        title: String(node?.label || node?.name || known?.label || host || nodeTargetApp).trim(),
        subtitle: host || url,
      };
    }
  }

  // 3. Match node.nav_key against KNOWN_APP_URLS
  const navKey = String(node?.nav_key || '').trim().toLowerCase();
  if (navKey && KNOWN_APP_URLS[navKey]) {
    const entry = KNOWN_APP_URLS[navKey];
    const url = normalizeExternalAppUrl(entry.url);
    if (url) {
      return {
        url,
        title: String(node?.label || node?.name || entry.label).trim(),
        subtitle: hostOf(url),
      };
    }
  }

  // 4. Static pathname matching (works immediately on first render before /api/nav completes)
  const homeMatch = cleanPath.match(/^\/collaboration\/home\/([^/]+)(\/.*)?$/i);
  if (homeMatch) {
    const appKey = homeMatch[1].toLowerCase();
    const entry = KNOWN_APP_URLS[appKey];
    if (entry) {
      const url = appendSubPath(entry.url, homeMatch[2] || '');
      if (url) {
        return {
          url,
          title: String(node?.label || node?.name || entry.label).trim(),
          subtitle: hostOf(url),
        };
      }
    }
  }

  const engSeattleMatch = cleanPath.match(/^\/collaboration\/engineering\/seattle-tech(\/.*)?$/i);
  if (engSeattleMatch) {
    const entry = KNOWN_APP_URLS['seattle-tech'];
    const url = appendSubPath(entry.url, engSeattleMatch[1] || '');
    if (url) {
      return {
        url,
        title: String(node?.label || node?.name || entry.label).trim(),
        subtitle: hostOf(url),
      };
    }
  }

  const wsStaticMatch = cleanPath.match(/^\/collaboration\/([^/]+)(\/.*)?$/i);
  if (wsStaticMatch) {
    const seg = wsStaticMatch[1].toLowerCase();
    const entry = KNOWN_APP_URLS[seg];
    if (entry) {
      const url = appendSubPath(entry.url, wsStaticMatch[2] || '');
      if (url) {
        return {
          url,
          title: String(node?.label || node?.name || entry.label).trim(),
          subtitle: hostOf(url),
        };
      }
    }
  }

  // 5. Foreign isolated workspace from /api/nav metadata
  const cleanNavApp = String(navAppSlug || '').trim().toLowerCase();
  const cleanTargetDomain = String(targetDomain || '').trim().toLowerCase();
  const isForeignDomain = Boolean(cleanTargetDomain && cleanTargetDomain !== 'cloudbaud.com');
  const isForeignApp = Boolean(cleanNavApp && cleanNavApp !== 'cloudbaud');
  if (String(navMode || '').toLowerCase() === 'isolated' && (isForeignDomain || isForeignApp)) {
    const known = cleanNavApp ? KNOWN_APP_URLS[cleanNavApp] : null;
    const baseUrl = normalizeExternalAppUrl(cleanTargetDomain) || known?.url || null;
    if (baseUrl) {
      let subPath = '';
      if (workspaceSlug) {
        const wsPrefix = `/collaboration/${String(workspaceSlug).toLowerCase()}`;
        if (cleanPath.toLowerCase().startsWith(`${wsPrefix}/`)) {
          subPath = cleanPath.slice(wsPrefix.length);
        }
      }
      const url = appendSubPath(baseUrl, subPath);
      if (url) {
        const host = hostOf(url);
        return {
          url,
          title: String(node?.label || node?.name || known?.label || cleanTargetDomain || cleanNavApp).trim(),
          subtitle: host,
        };
      }
    }
  }

  return null;
}
