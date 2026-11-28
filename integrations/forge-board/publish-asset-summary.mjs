import {randomUUID} from 'node:crypto';
import {readFile, rename, rm, writeFile} from 'node:fs/promises';
import {join, relative, resolve} from 'node:path';

import { summarizeDemoBudget } from '../../core/demo-budget.mjs';

const snapshotName = 'FORGE-Asset-Summary.json';

async function optionalText(path) {
  try { return await readFile(path, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

async function writeChanged(path, text) {
  if (await optionalText(path) === text) return;
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, text, {flag:'wx', mode:0o600});
    await rename(temporary, path);
  } finally {
    await rm(temporary, {force:true});
  }
}

function checkedDirectory(project, thread) {
  if (!/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(thread)) throw new Error('Invalid asset summary thread.');
  return join(project, '.local', 'boards', thread);
}

function assetPath(project, target) {
  if (!/^canvas\/threads\/[a-zA-Z0-9_-]+\/assets$/.test(target)) throw new Error('Invalid asset summary directory.');
  return join(project, target, snapshotName);
}

export async function registerAssetSummary(project, thread, assets) {
  const dir = checkedDirectory(project, thread);
  const target = relative(resolve(project), resolve(assets));
  assetPath(project, target);
  await writeChanged(join(dir, 'asset-summary-target.json'), JSON.stringify(target));
  await publishAssetSummary(project, thread);
}

// The native server only serves files from this canvas's own assets directory.
// Project just the inventory and its translations, never the board's chat history.
export async function publishAssetSummary(project, thread) {
  const dir = checkedDirectory(project, thread);
  const target = await optionalText(join(dir, 'asset-summary-target.json'));
  if (!target) return;
  const dest = assetPath(project, JSON.parse(target));
  const stateFile = join(dir, 'state.json');
  for (;;) {
    const state = JSON.parse(await readFile(stateFile, 'utf8'));
    if ((state.threadId ?? state.boardId) !== thread) throw new Error('Asset summary thread mismatch.');
    const {revision = 0, items = [], demoPlan} = state.assetSummary || {};
    const strings = new Set(items.flatMap(i => [i.name, i.reason, i.source, i.stage, ...i.uses]));
    let budget;
    if (demoPlan) {
      const report = summarizeDemoBudget(demoPlan);
      const scope = report.items.map(({id,name,kind,owner,method,uses}) => ({id,name,kind,owner,method,uses}));
      const references = report.references.map(({name,targetIds,source,keywords}) => ({name,targetIds,source,keywords}));
      budget = {
        contentLocale:demoPlan.contentLocale, selectedRoutes:demoPlan.selectedRoutes ?? null,
        totals:report.totals, byRoute:report.byRoute, items:scope, references
      };
      for (const text of [
        ...report.byRoute.map(route => route.name),
        ...scope.flatMap(item => [item.name, item.method, ...item.uses]),
        ...references.flatMap(ref => [ref.name, ref.source, ...(ref.keywords ?? [])])
      ]) if (text) strings.add(text);
    }
    const translations = Object.fromEntries(Object.entries(state.translations || {}).map(([locale, entries]) =>
      [locale, Object.fromEntries(Object.entries(entries).filter(([key]) => strings.has(key)))]));
    await writeChanged(dest, JSON.stringify({boardId:state.boardId,threadId:thread,revision,items,translations,...(budget && {budget})}));
    // If another writer committed while this projection was in flight, use the newer state.
    const latest = JSON.parse(await readFile(stateFile, 'utf8'));
    if (latest.revision === state.revision) return;
  }
}
