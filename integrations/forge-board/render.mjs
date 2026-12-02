import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export async function renderBoard(state, {live = state.transport === 'codex-local'} = {}) {
  if (typeof state.question !== 'string' || !Array.isArray(state.options) || !Array.isArray(state.nodes)) {
    throw new Error('A board needs a question, options and nodes.');
  }
  const [template, review, flow] = await Promise.all(['index.html','review.js','prepared-flow.js'].map(file =>
    readFile(new URL(file, import.meta.url), 'utf8')));
  const slot = /(<script\b[^>]*\bid=["']forge-state["'][^>]*>)[\s\S]*?(<\/script>)/;
  if (!slot.test(template)) throw new Error('Missing forge-state slot');
  const json = JSON.stringify(state).replaceAll('<', '\\u003c');
  const ui = live ? template : template.replace(/\/\* forge-live-start \*\/[\s\S]*?\/\* forge-live-end \*\//g, '');
  const reviewScript = review.replace(/^export (?=function (?:computeForgeReview|projectCameraPreference)\b)/gm, '');
  const flowScript = flow
    .replace(/^import \{ computeForgeReview, projectCameraPreference \} from ['"]\.\/review\.js['"];?\s*$/m, '')
    .replace(/^export (?=function (?:gameDiscoveryStages|preparedForgeStep)\b)/gm, '');
  return ui.replace('/* forge-prepared-flow */', () => reviewScript + '\n' + flowScript)
    .replace(slot, (_, open, close) => open + json + close);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [statePath, destination] = process.argv.slice(2);
  if (!destination) throw new Error('Usage: node render.mjs state.json output.html');
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  const out = resolve(destination);
  await mkdir(dirname(out), { recursive: true });
  const staging = out + '.' + randomUUID();
  await writeFile(staging, await renderBoard(state, {live:false}));
  await rename(staging, out);
}
