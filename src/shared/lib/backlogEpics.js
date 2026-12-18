export function normalizeItemEpicSlug(item) {
  return String(item?.data?.epic_slug || item?.data?.milestone || '').trim().toLowerCase();
}

export function normalizeWorkItemStatus(raw) {
  const s = String(raw || 'ready').trim().toLowerCase().replace(/-/g, '_');
  if (s === 'ready' || s === 'open' || s === 'todo') return 'ready';
  if (s === 'in_progress' || s === 'active') return 'in_progress';
  if (s === 'blocked') return 'blocked';
  if (s === 'done' || s === 'completed' || s === 'resolved' || s === 'closed') return 'done';
  return 'ready';
}

export function buildBacklogEpicCatalog({
  epics = [],
  c6951Milestones = [],
  milestones = [],
  workItems = [],
  workspaceSlug = null,
} = {}) {
  const cleanWs = workspaceSlug ? String(workspaceSlug).trim().toLowerCase() : '';

  const filteredEpics = (epics || []).filter((e) => {
    if (!e) return false;
    if (cleanWs) {
      const eWs = String(e.data?.workspace_slug || '').trim().toLowerCase();
      if (eWs && eWs !== cleanWs) return false;
    }
    return true;
  });

  const c6951SlugSet = new Set(
    (c6951Milestones || [])
      .map((m) => String(m?.slug || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const workItemEpicSlugs = new Set(
    (workItems || []).map((w) => normalizeItemEpicSlug(w)).filter(Boolean)
  );

  const hasC6951WorkItemRef = [...workItemEpicSlugs].some((s) => c6951SlugSet.has(s));
  const includeC6951 =
    c6951Milestones.length > 0 && (!cleanWs || cleanWs.startsWith('sc-') || hasC6951WorkItemRef);

  const catalog = [];
  const seen = new Set();

  const pushUnique = (entry) => {
    const slug = String(entry?.slug || '').trim().toLowerCase();
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    catalog.push(entry);
  };

  if (includeC6951) {
    const sortedC6951 = [...c6951Milestones].sort(
      (a, b) => Number(a?.data?.order ?? 99) - Number(b?.data?.order ?? 99)
    );
    for (const m of sortedC6951) pushUnique(m);
  }

  const sortedEpics = [...filteredEpics].sort((a, b) =>
    String(a?.name || a?.slug || '').localeCompare(String(b?.name || b?.slug || ''))
  );
  for (const e of sortedEpics) pushUnique(e);

  const sortedMilestones = [...(milestones || [])].sort(
    (a, b) => Number(a?.data?.sequence ?? 99) - Number(b?.data?.sequence ?? 99)
  );
  for (const m of sortedMilestones) {
    const mSlug = String(m?.slug || '').trim().toLowerCase();
    if (!includeC6951 || workItemEpicSlugs.has(mSlug)) {
      pushUnique(m);
    }
  }

  for (const slug of workItemEpicSlugs) {
    if (!seen.has(slug)) {
      pushUnique({
        id: `derived:${slug}`,
        slug,
        name: slug,
        entity_type: 'epic',
        data: { epic_status: 'active' },
      });
    }
  }

  const countsBySlug = {};
  let unassignedCount = 0;
  for (const w of workItems || []) {
    const epSlug = normalizeItemEpicSlug(w);
    if (!epSlug) {
      unassignedCount += 1;
    } else {
      countsBySlug[epSlug] = (countsBySlug[epSlug] || 0) + 1;
    }
  }

  return {
    catalog,
    countsBySlug,
    unassignedCount,
    totalCount: (workItems || []).length,
  };
}
