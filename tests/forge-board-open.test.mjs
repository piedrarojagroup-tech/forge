import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, cp, readFile, writeFile, rm, readdir, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const source = resolve(dirname(fileURLToPath(import.meta.url)), '../integrations/forge-board');
async function fixture(t) {
  const project = await mkdtemp(join(tmpdir(), 'forge-open-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const entry = join(project, 'integrations', 'forge-board');
  await mkdir(dirname(entry), { recursive: true });
  await cp(source, entry, { recursive: true });
  const open = async (...args) => {
    const result = await exec(process.execPath, [join(entry, 'open.mjs'), ...args], { cwd: tmpdir() });
    const file = result.stdout.trim();
    assert.ok(isAbsolute(file));
    const html = await readFile(file, 'utf8');
    const embedded = /<script\b[^>]*\bid=["']forge-state["'][^>]*>([\s\S]*?)<\/script>/.exec(html);
    assert.ok(embedded, 'rendered fragment includes the board state');
    return { file, board: JSON.parse(embedded[1]) };
  };
  return { root: join(project, '.local', 'boards'), open };
}

test('concurrent first activations share a complete seed but get distinct previews', async t => {
  const { open, root } = await fixture(t);
  const args = ['--thread', 'first-thread', '--locale', 'ZH_hans'];
  const [a, b] = await Promise.all([open(...args), open(...args)]);
  assert.notEqual(a.file, b.file);
  assert.deepEqual(a.board, b.board);
  assert.equal(a.board.hostLocaleHint, 'zh-Hans');
  assert.equal(a.board.boardId, 'first-thread');
  assert.ok(a.board.question && a.board.options.length);
  assert.deepEqual(a.board.nodes, []);
  const entries = await readdir(join(root, 'first-thread'));
  assert.deepEqual(entries.sort(), ['state.json', a.file.split('/').pop(), b.file.split('/').pop()].sort());
});

test('resume preserves revisions and explicit preferences, new threads start empty', async t => {
  const { root, open } = await fixture(t);
  await open('--thread', 'existing', '--locale', 'en');
  const stateFile = join(root, 'existing', 'state.json');
  const state = JSON.parse(await readFile(stateFile, 'utf8'));
  state.nodes.push({ id: 'choice', text: 'Mystery', parent: null });
  state.question = 'Which clue should appear first?';
  state.contentLocale = 'en';
  const contents = JSON.stringify(state);
  await writeFile(stateFile, contents);
  const resumed = await open('--thread', 'existing', '--locale', 'en_US');
  assert.equal(resumed.board.hostLocaleHint, 'en-US');
  assert.deepEqual(resumed.board.nodes, state.nodes);
  assert.equal(resumed.board.question, state.question);
  assert.equal(await readFile(stateFile, 'utf8'), contents);
  state.languagePreference = 'en';
  await writeFile(stateFile, JSON.stringify(state));
  const explicit = await open('--thread', 'existing', '--locale', 'zh');
  assert.equal(explicit.board.languagePreference, 'en');
  assert.equal(explicit.board.hostLocaleHint, undefined);
  const fresh = await open('--thread', 'separate');
  assert.equal(fresh.board.threadId, 'separate');
  assert.deepEqual(fresh.board.nodes, []);
});

test('activation rejects traversal and preserves malformed saved data', async t => {
  const { root, open } = await fixture(t);
  await assert.rejects(open('--thread', '../escape'), /identifier/);
  await open('--thread', 'recover');
  const stateFile = join(root, 'recover', 'state.json');
  await writeFile(stateFile, '{');
  await assert.rejects(open('--thread', 'recover'));
  assert.equal(await readFile(stateFile, 'utf8'), '{');
});

test('manual settings apply across threads, switching back to auto honors the next host hint', async t => {
  const { root, open } = await fixture(t);
  const first = await open('--thread', 'a', '--preference', 'zh-Hans', '--locale', 'en-US');
  assert.equal(first.board.languagePreference, 'zh-Hans');
  const original = await readFile(join(root, 'a', 'state.json'), 'utf8');
  const next = await open('--thread', 'b', '--locale', 'en-GB');
  assert.equal(next.board.languagePreference, 'zh-Hans');
  await open('--thread', 'b', '--preference', 'auto');
  const restored = await open('--thread', 'a', '--locale', 'en-GB');
  assert.equal(restored.board.languagePreference, 'auto');
  assert.equal(restored.board.hostLocaleHint, 'en-GB');
  assert.equal(await readFile(join(root, 'a', 'state.json'), 'utf8'), original);
});

test('the actual embedded artifact contains its full local workflow and no chat transport', async t => {
  const {open} = await fixture(t);
  const {file} = await open('--thread','complete-board','--locale','zh-Hans');
  const html = await readFile(file,'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const {Script} = await import('node:vm');
  assert.doesNotThrow(() => new Script(script));
  assert.match(script, /function computeForgeReview\(/);
  assert.match(script, /function preparedForgeStep\(/);
  assert.doesNotMatch(script, /sendFollowUpMessage|\bfetch\s*\(/);
});
