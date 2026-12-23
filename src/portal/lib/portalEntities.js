// Public Portal data access via Synolic Spoke primitives (saas.entities / saas.events)
// through the server gateway (/api/entities). No legacy table access.
import {
  listSpokeEntities,
  saveSpokeEntity,
  appendSpokeEvent,
} from '@/shared/lib/spokeEntitiesClient';
import { supabaseHub } from '@/shared/lib/supabase';

// The flattened record's `slug` is the entity slug (e.g. `ind-healthcare`).
// Portal routes use the legacy business slug kept in `data.slug`.
export function businessSlug(record) {
  if (!record) return '';
  return record._raw?.data?.slug || String(record.slug || '').replace(/^ind-/, '');
}

function withBusinessSlug(record) {
  return { ...record, entity_slug: record.slug, slug: businessSlug(record) };
}

const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
const byOrder = (a, b) => (Number(a.order_index ?? a.display_order ?? 0) - Number(b.order_index ?? b.display_order ?? 0));
const byIndustryOrder = (a, b) => {
  const oa = a.order_index ?? a.display_order;
  const ob = b.order_index ?? b.display_order;
  if (oa !== undefined && oa !== null && ob !== undefined && ob !== null && Number(oa) !== Number(ob)) {
    return Number(oa) - Number(ob);
  }
  return byName(a, b);
};

const INDUSTRY_SLUG_ALIASES = {
  technology: 'it',
  'financial-services': 'finance',
  govt: 'public-sector',
  government: 'public-sector',
  health: 'healthcare',
  nonprofit: 'non-profit',
  realestate: 'real-estate',
};

export async function listIndustries() {
  const rows = await listSpokeEntities('industry', { publicRead: true, limit: 500 });
  return rows
    .filter((r) => r.is_active && r._raw?.data?.is_active !== false)
    .map(withBusinessSlug)
    .sort(byIndustryOrder);
}

export async function getIndustryBySlug(slug) {
  if (!slug) return null;
  const normalized = String(slug).trim().toLowerCase();
  const candidates = [normalized];
  if (INDUSTRY_SLUG_ALIASES[normalized]) {
    candidates.push(INDUSTRY_SLUG_ALIASES[normalized]);
  }
  for (const cand of candidates) {
    let rows = await listSpokeEntities('industry', { publicRead: true, filters: { slug: cand }, limit: 1 });
    if (!rows.length) rows = await listSpokeEntities('industry', { publicRead: true, slug: `ind-${cand}`, limit: 1 });
    const row = rows.find((r) => r.is_active && r._raw?.data?.is_active !== false);
    if (row) return withBusinessSlug(row);
  }
  return null;
}

export async function listPortalNavItems() {
  const rows = await listSpokeEntities('portal_nav_item', { publicRead: true, limit: 200 });
  return rows
    .filter((r) => r.is_active && r._raw?.data?.is_active !== false)
    .sort(byOrder);
}

// Highest active version of an assessment template (legacy: order by version desc limit 1).
export async function getAssessmentTemplate(slug) {
  const [bySlug, byData] = await Promise.all([
    listSpokeEntities('assessment_template', { publicRead: true, slug, limit: 1 }),
    listSpokeEntities('assessment_template', { publicRead: true, filters: { slug }, limit: 50 }),
  ]);
  const seen = new Set();
  const rows = [...bySlug, ...byData]
    .filter((r) => (seen.has(r.id) ? false : seen.add(r.id)))
    .filter((r) => r.is_active && r._raw?.data?.is_active !== false)
    .sort((a, b) => Number(b.version || 0) - Number(a.version || 0));
  const row = rows[0];
  return row ? { ...row, slug: row._raw?.data?.slug || row.slug } : null;
}

const matchesRef = (record, ref) =>
  !!ref && (record.id === ref || record._raw?.data?._source?.id === ref || record._source?.id === ref);

// Legacy: competency_demos + competency:competencies(...) + industry:industries(...) join.
export async function getCompetencyDemo(slug) {
  const active = (r) => r.is_active && r._raw?.data?.is_active !== false;
  const findBySlug = async (type) => {
    let rows = await listSpokeEntities(type, { publicRead: true, slug, limit: 1 });
    if (!rows.length) rows = await listSpokeEntities(type, { publicRead: true, filters: { slug }, limit: 1 });
    return rows.find(active) || null;
  };

  const demo = await findBySlug('competency_demo');
  if (demo) {
    const [competencies, industries] = await Promise.all([
      demo.competency_id ? listSpokeEntities('competency', { publicRead: true, limit: 500 }).catch(() => []) : [],
      demo.industry_id ? listIndustries().catch(() => []) : [],
    ]);
    const competency = competencies.find((c) => matchesRef(c, demo.competency_id));
    const industry = industries.find((i) => matchesRef(i, demo.industry_id));
    return {
      ...demo,
      slug: demo._raw?.data?.slug || demo.slug,
      competency: competency ? { ...competency, slug: competency._raw?.data?.slug || competency.slug } : null,
      industry: industry || null,
    };
  }

  // Fallback: a standalone competency rendered as its own landing page.
  const comp = await findBySlug('competency');
  if (!comp) return null;
  const normalized = { ...comp, slug: comp._raw?.data?.slug || comp.slug };
  return { ...normalized, competency: normalized, industry: null };
}

async function getSignedInUser() {
  try {
    const { data: { session } } = await supabaseHub.auth.getSession();
    return session?.user || null;
  } catch {
    return null;
  }
}

/**
 * Record a public portal submission (assessment / discovery):
 *  - always appends an anonymous-safe event (publicEvent: true)
 *  - when signed in, also upserts an owner-scoped `assessment` entity
 * Returns { id, entity, event }.
 */
export async function submitPortalAssessment(eventType, record) {
  const user = await getSignedInUser();
  const submissionKey = `asm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  let entity = null;
  if (user) {
    try {
      entity = await saveSpokeEntity('assessment', { ...record, submitted_at: new Date().toISOString() }, {
        slug: submissionKey,
        name: record?.company_name || record?.assessment_type || 'Assessment',
      });
    } catch (e) {
      console.warn('assessment entity save failed; continuing with event only:', e);
    }
  }
  const event = await appendSpokeEvent({
    event_type: eventType,
    entity_type: 'assessment',
    entity_slug: entity?.slug || submissionKey,
    entity_id: entity?.id || null,
    payload: { ...record, submission_key: submissionKey, signed_in: !!user },
    publicEvent: !user,
  });
  return { id: entity?.id || submissionKey, entity, event };
}

export async function trackDemoInteraction(payload) {
  try {
    await appendSpokeEvent({
      event_type: 'portal.demo_interaction',
      entity_type: 'competency_demo',
      entity_slug: payload?.demo_slug || null,
      payload,
      publicEvent: true,
    });
  } catch (e) {
    console.warn('demo interaction tracking failed:', e);
  }
}
