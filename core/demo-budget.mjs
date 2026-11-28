import { isDeepStrictEqual } from 'node:util';

// Rows describe distinct resources and deliverables. Repeated placements belong in uses.
export const budgetKinds = Object.freeze([
  'character', 'location', 'module', 'prop', 'variant', 'decal',
  '2d', '3d', 'animation', 'interaction', 'document'
]);

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`Missing ${label}`);
  return value;
}

function uniqueStrings(values, label) {
  if (!Array.isArray(values)) throw new TypeError(`${label} must be an array`);
  return [...new Set(values.map(value => requireText(value, label)))];
}

function collectItems(rows, routeIds) {
  const entries = new Map();
  for (const row of rows) {
    const { routes = [], uses = [], ...metadata } = row;
    const id = requireText(row.id, 'item id');
    requireText(row.name, `name for ${id}`);
    if (!budgetKinds.includes(row.kind)) throw new Error(`Unknown kind for ${id}: ${row.kind}`);
    if (row.owner !== undefined && !['creator', 'team', 'unassigned'].includes(row.owner)) {
      throw new Error(`Unknown owner for ${id}: ${row.owner}`);
    }
    if (row.method != null) requireText(row.method, `method for ${id}`);
    const scopes = uniqueStrings(routes, 'item routes');
    for (const scope of scopes) {
      if (!routeIds.has(scope)) throw new Error(`Unknown route ${scope} on ${id}`);
    }
    const placements = uniqueStrings(uses, 'uses');
    const previous = entries.get(id);
    if (!previous) {
      entries.set(id, { metadata, routes: scopes, uses: placements });
      continue;
    }
    if (!isDeepStrictEqual(metadata, previous.metadata)) {
      throw new Error(`Conflicting item definitions for ${id}`);
    }
    // An explicitly shared row already applies to every route.
    previous.routes = previous.routes.length && scopes.length
      ? [...new Set([...previous.routes, ...scopes])] : [];
    previous.uses = [...new Set([...previous.uses, ...placements])];
  }
  return [...entries.values()].map(({ metadata, routes, uses }) => ({ ...metadata, routes, uses }));
}

function collectReferences(rows, itemIds) {
  const entries = new Map();
  for (const row of rows) {
    const { targetIds, ...metadata } = row;
    const id = requireText(row.id, 'reference id');
    requireText(row.name, `name for reference ${id}`);
    if (row.keywords !== undefined) uniqueStrings(row.keywords, 'reference keywords');
    if (row.source != null) requireText(row.source, `source for ${id}`);
    const targets = uniqueStrings(targetIds, 'reference targetIds');
    if (!targets.length) throw new Error(`No design target for reference ${id}`);
    for (const target of targets) {
      if (!itemIds.has(target)) throw new Error(`Unknown reference target ${target}`);
    }
    const previous = entries.get(id);
    if (previous && !isDeepStrictEqual(metadata, previous.metadata)) {
      throw new Error(`Conflicting reference definitions for ${id}`);
    }
    entries.set(id, { metadata, targets: [...new Set([...(previous?.targets ?? []), ...targets])] });
  }
  return [...entries.values()].map(({ metadata, targets }) => ({ ...metadata, targetIds: targets }));
}

function totalsFor(items, references) {
  const emptyCounts = () => Object.fromEntries(budgetKinds.map(kind => [kind, 0]));
  const byKind = emptyCounts();
  const personalByKind = emptyCounts();
  const methods = new Map();
  for (const item of items) {
    byKind[item.kind]++;
    if (item.owner === 'creator') personalByKind[item.kind]++;
    if (item.method) methods.set(item.method, (methods.get(item.method) ?? 0) + 1);
  }
  return { byKind, personalByKind, byMethod: Object.fromEntries(methods), referenceCount: references.length };
}

/** Summarize a proposed union of routes without changing the plan or its selections. */
export function summarizeDemoBudget(plan, selectedRoutes) {
  if (!Array.isArray(plan?.routes) || !Array.isArray(plan.items)) {
    throw new TypeError('Budget requires routes and items arrays');
  }
  const routeIds = new Set();
  for (const route of plan.routes) {
    const id = requireText(route.id, 'route id');
    requireText(route.name, `name for route ${id}`);
    if (routeIds.has(id)) throw new Error(`Duplicate route ${id}`);
    routeIds.add(id);
  }
  const selected = uniqueStrings(selectedRoutes ?? plan.selectedRoutes ?? [...routeIds], 'selected routes');
  for (const id of selected) {
    if (!routeIds.has(id)) throw new Error(`Unknown selected route ${id}`);
  }
  const all = collectItems(plan.items, routeIds);
  const sources = collectReferences(plan.references ?? [], new Set(all.map(item => item.id)));
  const sharedItem = item => !item.routes.length || (routeIds.size > 1 && item.routes.length === routeIds.size);
  function refsFor(items) {
    const ids = new Set(items.map(item => item.id));
    return sources.flatMap(source => {
      const targetIds = source.targetIds.filter(target => ids.has(target));
      return targetIds.length ? [{ ...source, targetIds }] : [];
    });
  }
  const sharedItems = all.filter(sharedItem);
  const sharedRefs = refsFor(sharedItems);
  const sharedRefIds = new Set(sharedRefs.map(ref => ref.id));
  const items = all.filter(item => sharedItem(item) || item.routes.some(route => selected.includes(route)));
  const references = refsFor(items);
  const byRoute = plan.routes.map(({ id, name }) => {
    const routeItems = all.filter(item => sharedItem(item) || item.routes.includes(id));
    const addedItems = routeItems.filter(item => !sharedItem(item));
    const routeRefs = refsFor(routeItems);
    return {
      id, name,
      total: totalsFor(routeItems, routeRefs),
      added: totalsFor(addedItems, routeRefs.filter(ref => !sharedRefIds.has(ref.id)))
    };
  });
  return {
    selectedRoutes: selected, items, references,
    totals: totalsFor(items, references), shared: totalsFor(sharedItems, sharedRefs), byRoute
  };
}
