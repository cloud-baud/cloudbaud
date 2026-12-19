/**
 * Canonical Synolic menu font-size scale (Brand >= L1 >= L2 >= L3 >= L4).
 * Guards against legacy/inverted theme_config payloads (e.g. L1=12, L3=14)
 * persisted in localStorage or Supabase saas.entities.
 */
export const CANONICAL_MENU_FONT_SIZES = {
  brandFontSizePx: 21,
  l1FontSizePx: 16,
  l2FontSizePx: 14,
  l3FontSizePx: 13,
  l4FontSizePx: 12,
};

function readPx(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

export function hasInvertedMenuFontSizes(typography) {
  if (!typography || typeof typography !== 'object') return false;
  const brand = readPx(typography.brandFontSizePx, CANONICAL_MENU_FONT_SIZES.brandFontSizePx);
  const l1 = readPx(typography.l1FontSizePx, CANONICAL_MENU_FONT_SIZES.l1FontSizePx);
  const l2 = readPx(typography.l2FontSizePx, CANONICAL_MENU_FONT_SIZES.l2FontSizePx);
  const l3 = readPx(typography.l3FontSizePx, CANONICAL_MENU_FONT_SIZES.l3FontSizePx);
  const l4 = readPx(typography.l4FontSizePx, CANONICAL_MENU_FONT_SIZES.l4FontSizePx);

  if (
    brand < l1 ||
    l1 < l2 ||
    l1 < l3 ||
    l1 < l4 ||
    l2 < l3 ||
    l2 < l4 ||
    l3 < l4
  ) {
    return true;
  }

  // Legacy flat-small theme payloads (e.g. L1=12, L2=12, L3=12)
  if (l1 <= 12 && l2 <= 12 && l3 <= 12) {
    return true;
  }

  return false;
}

export function sanitizeMenuTypography(typography) {
  if (!typography || typeof typography !== 'object') {
    return { ...CANONICAL_MENU_FONT_SIZES };
  }
  if (hasInvertedMenuFontSizes(typography)) {
    return {
      ...typography,
      ...CANONICAL_MENU_FONT_SIZES,
    };
  }
  return typography;
}

const LEGACY_CYAN_ACCENTS = new Set(['#38bdf8', '#00d2ff', '#00d1ff', '#22d3ee', '#06b6d4', '#7c3aed']);

function migrateLegacyCyanTheme(config) {
  if (!config || typeof config !== 'object') return config;
  const accentLower = String(config.accent || '').trim().toLowerCase();
  const isLegacyCyan =
    config.preset === 'obsidian-cyan' || LEGACY_CYAN_ACCENTS.has(accentLower);

  const brand = config.brand && typeof config.brand === 'object' ? { ...config.brand } : null;
  let brandChanged = false;
  if (brand) {
    const darkUrl = String(brand.logoDarkUrl || '');
    if (
      darkUrl.includes('/src/assets/images/CB_transparent_') ||
      darkUrl.includes('CB_transparent_cyan.png') ||
      darkUrl.includes('CB_transparent_purple.png')
    ) {
      brand.logoDarkUrl = '/brand/cb-logo-white.png';
      brandChanged = true;
    }
    const lightUrl = String(brand.logoLightUrl || '');
    if (
      lightUrl.includes('/src/assets/images/CB_transparent_') ||
      lightUrl.includes('CB_transparent_dark_navy_cropped.png')
    ) {
      brand.logoLightUrl = '/brand/cb-logo-dark-purple.png';
      brandChanged = true;
    }
    const favUrl = String(brand.faviconUrl || '');
    if (
      favUrl === '/favicon.png' ||
      favUrl.includes('/src/assets/images/CB_transparent_') ||
      favUrl.includes('CB_transparent_cyan.png') ||
      favUrl.includes('CB_transparent_purple.png')
    ) {
      brand.faviconUrl = '';
      brandChanged = true;
    }
  }

  if (!isLegacyCyan && !brandChanged) return config;

  return {
    ...config,
    ...(isLegacyCyan
      ? {
          preset: 'monochrome-ink',
          accent: '#6d28d9',
          statusColors: {
            ...(config.statusColors && typeof config.statusColors === 'object' ? config.statusColors : {}),
            ok: '#10b981',
            info: '#6d28d9',
            warn: config.statusColors?.warn || '#fbbf24',
            error: config.statusColors?.error || '#f87171',
            syncOkWithAccent: false,
            syncInfoWithAccent: true,
          },
        }
      : {}),
    ...(brandChanged ? { brand } : {}),
  };
}

export function sanitizeThemeConfig(config) {
  if (!config || typeof config !== 'object') return config;
  const migrated = migrateLegacyCyanTheme(config);
  const nextTypography = sanitizeMenuTypography(migrated.typography);
  if (migrated === config && nextTypography === migrated.typography) return config;
  return {
    ...migrated,
    typography: nextTypography,
  };
}

export function sanitizeCachedThemeStorage(
  keys = ['synolic_theme_config_cloudbaud_v1', 'sdp_theme_branding_v1']
) {
  if (typeof window === 'undefined') return;
  try {
    for (const key of keys) {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') continue;
      const sanitized = sanitizeThemeConfig(parsed);
      if (sanitized !== parsed) {
        window.localStorage.setItem(key, JSON.stringify(sanitized));
      }
    }
  } catch {
    // Ignore storage access or JSON parse issues
  }
}

export function enforceMonotonicMenuCssVars(typography) {
  if (typeof document === 'undefined') return;
  const safe = sanitizeMenuTypography(typography);
  const root = document.documentElement;
  root.style.setProperty(
    '--font-brand-size',
    `${readPx(safe.brandFontSizePx, CANONICAL_MENU_FONT_SIZES.brandFontSizePx)}px`
  );
  root.style.setProperty(
    '--font-l1-size',
    `${readPx(safe.l1FontSizePx, CANONICAL_MENU_FONT_SIZES.l1FontSizePx)}px`
  );
  root.style.setProperty(
    '--font-l2-size',
    `${readPx(safe.l2FontSizePx, CANONICAL_MENU_FONT_SIZES.l2FontSizePx)}px`
  );
  root.style.setProperty(
    '--font-l3-size',
    `${readPx(safe.l3FontSizePx, CANONICAL_MENU_FONT_SIZES.l3FontSizePx)}px`
  );
  root.style.setProperty(
    '--font-l4-size',
    `${readPx(safe.l4FontSizePx, CANONICAL_MENU_FONT_SIZES.l4FontSizePx)}px`
  );
}
