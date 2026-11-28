import { summarizeDemoBudget } from '../../core/demo-budget.mjs';
import { isDeepStrictEqual } from 'node:util';

// Asset judgements come from the host agent's interpretation of this project's
// discussion. An unrelated turn carries forward the last inventory unchanged.
const categories = new Set(['reusable', 'focus', 'undecided']);
const statuses = new Set(['proposed', 'confirmed', 'verified']);
const stages = new Set([
  'direction', 'art', 'gameplay', 'camera', 'platform', 'audience', 'goal', 'brief',
  'keywords', 'references', 'supplement', 'level', 'assets', 'blender', 'engine', 'demo', 'coding', 'gdd', 'pitch'
]);
const locales = new Set(['en', 'zh-Hans']);
const fields = new Set(['id', 'name', 'category', 'status', 'stage', 'reason', 'source', 'uses', 'contentLocale', 'sourcing']);
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(value);
const validText = value => typeof value === 'string' && value.trim().length > 0;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function emptyAssetSummary() {
  return {revision:0, items:[]};
}

const sourcingDecisions = new Set(['candidate','adapt','adopt']);
const sourcingFields = new Set(['provider','url','license','licenseUrl','decision']);

function webAddress(value) {
  if (!validText(value)) return false;
  try {
    const parsed = new URL(value);
    return ['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch { return false; }
}

function checkedSourcing(value) {
  if (!record(value) || Object.keys(value).some(k => !sourcingFields.has(k))) {
    throw new Error('Invalid external asset sourcing');
  }
  const {provider,url,license,licenseUrl,decision} = value;
  if (!validText(provider) || !webAddress(url) || !sourcingDecisions.has(decision) ||
      !(validText(license) || (decision === 'candidate' && license === null)) ||
      !(webAddress(licenseUrl) || (decision === 'candidate' && licenseUrl === null))) {
    throw new Error('External asset sourcing needs a listing and license evidence for adoption or adaptation');
  }
  return {provider,url,license,licenseUrl,decision};
}

function checkedItem(item, locale, previous) {
  if (!record(item) || !validId(item.id) || Object.keys(item).some(key => !fields.has(key))) {
    throw new Error('Invalid asset summary item or id');
  }
  const {id, name, category, status, stage, reason, source, uses, contentLocale = locale} = item;
  if (!categories.has(category) || !statuses.has(status) || !stages.has(stage) || !locales.has(contentLocale)) {
    throw new Error('Invalid asset summary category, status, stage or locale: ' + id);
  }
  if (![name, reason, source].every(validText) || !Array.isArray(uses) ||
      !uses.every(validText) || new Set(uses.map(use => use.trim())).size !== uses.length) {
    throw new Error('Asset summary needs a name, rationale, source and distinct named uses: ' + id);
  }
  const sourcing = item.sourcing === undefined ? previous?.sourcing : item.sourcing;
  return {id, name, category, status, stage, reason, source, uses:[...uses], contentLocale,
    ...(sourcing != null && {sourcing:checkedSourcing(sourcing)})};
}

export function applyAssetSummaryPatch(current, patch, locale) {
  const summary = current ?? emptyAssetSummary();
  if (patch === undefined) return summary;
  if (!record(patch) || Object.keys(patch).some(key => !['upsert', 'remove', 'demoPlan'].includes(key))) {
    throw new Error('Invalid asset summary patch');
  }
  const {upsert = [], remove = []} = patch;
  if (!Array.isArray(upsert) || !Array.isArray(remove) || !remove.every(validId)) {
    throw new Error('Invalid asset summary operations');
  }
  const items = new Map(summary.items.map(item => [item.id, item]));
  const replacements = upsert.map(item => checkedItem(item, locale, items.get(item?.id)));
  const affected = [...replacements.map(item => item.id), ...remove];
  if (new Set(affected).size !== affected.length) throw new Error('Conflicting asset summary operations');
  let changed = false;
  for (const id of remove) {
    if (items.delete(id)) changed = true;
  }
  for (const replacement of replacements) {
    if (JSON.stringify(items.get(replacement.id)) !== JSON.stringify(replacement)) {
      items.set(replacement.id, replacement);
      changed = true;
    }
  }
  let demoPlan = summary.demoPlan;
  if (patch.demoPlan != null) {
    const candidate = {...patch.demoPlan, contentLocale:patch.demoPlan.contentLocale ?? locale};
    if (!locales.has(candidate.contentLocale)) throw new Error('Invalid demo plan language');
    summarizeDemoBudget(candidate);
    demoPlan = candidate.routes.length || candidate.items.length ? candidate : undefined;
    if (!isDeepStrictEqual(demoPlan, summary.demoPlan)) changed = true;
  }
  return changed ? {revision:summary.revision + 1, items:[...items.values()], ...(demoPlan && {demoPlan})} : summary;
}
