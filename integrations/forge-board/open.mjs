import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { link, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const project = resolve(here, '../..');
const { values } = parseArgs({
  options: { thread: { type: 'string' }, locale: { type: 'string' }, preference: { type: 'string' } }
});
const thread = values.thread;
if (!thread || !/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(thread)) {
  throw new Error('Pass a Codex thread identifier with --thread.');
}
const localeHint = values.locale ? Intl.getCanonicalLocales(values.locale.trim().replaceAll('_', '-'))[0] : undefined;
const preference = values.preference;
if (preference !== undefined && !['auto', 'en', 'zh-Hans'].includes(preference)) {
  throw new Error('--preference must be auto, en, or zh-Hans.');
}
const boards = join(project, '.local', 'boards');
const directory = join(boards, thread);
await mkdir(directory, { recursive: true, mode: 0o700 });
const stateFile = join(directory, 'state.json');
const invocation = randomUUID();
const snapshot = join(directory, '.' + invocation + '.json');
const html = join(directory, 'forge-board-' + invocation + '.html');

async function projectLanguage() {
  const setting = join(boards, 'language.json');
  if (preference !== undefined) {
    const temp = join(boards, '.' + invocation + '.language.json');
    try {
      await writeFile(temp, JSON.stringify({ languagePreference: preference }), { flag: 'wx', mode: 0o600 });
      await rename(temp, setting);
    } finally {
      await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
    return preference;
  }
  try {
    return JSON.parse(await readFile(setting, 'utf8')).languagePreference;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function readOrCreate() {
  try { return JSON.parse(await readFile(stateFile, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const seed = JSON.parse(await readFile(join(here, 'theme-menu.json'), 'utf8'));
  const state = {
    ...seed, boardId: thread, threadId: thread, languagePreference: 'auto',
    contentLocale: seed.contentLocale || 'zh-Hans'
  };
  // Linking a fully written snapshot creates state once, even if two activations race.
  await writeFile(snapshot, JSON.stringify(state, null, 2), { flag: 'wx', mode: 0o600 });
  try { await link(snapshot, stateFile); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  await unlink(snapshot);
  return JSON.parse(await readFile(stateFile, 'utf8'));
}

try {
  const saved = await readOrCreate();
  const state = {
    boardId: thread, threadId: thread, languagePreference: 'auto', contentLocale: 'zh-Hans', ...saved
  };
  const projectPreference = await projectLanguage();
  if (projectPreference !== undefined) {
    state.languagePreference = projectPreference;
    state.projectLanguagePreference = projectPreference;
  }
  if (localeHint && state.languagePreference === 'auto') {
    state.hostLocaleHint = localeHint;
  }
  await writeFile(snapshot, JSON.stringify(state), { flag: 'wx', mode: 0o600 });
  await run(process.execPath, [join(here, 'render.mjs'), snapshot, html]);
  console.log(html);
} finally {
  await unlink(snapshot).catch(error => { if (error.code !== 'ENOENT') throw error; });
}
