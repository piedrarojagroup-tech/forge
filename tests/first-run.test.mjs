import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { startFirstRun, resumeFirstRun } from '../core/first-run.mjs';
import { chatState } from '../integrations/forge-board/chat-state.mjs';

test('different projects have separate briefs, and setup preserves the current Codex board', async t => {
  const project = await mkdtemp(path.join(tmpdir(), 'forge-first-run-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const platformer = await startFirstRun(project, 'own', { idea: 'Side-scrolling platformer: plan the first three jumps.' });
  assert.equal(platformer.codexThreadId, null);
  assert.match(await readFile(platformer.files[0].path, 'utf8'), /Side-scrolling platformer/);

  const image = path.join(project, 'sketch.png');
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/1sAAAAASUVORK5CYII=', 'base64');
  await writeFile(image, bytes);
  const thread = 'existing-conversation';
  const before = await chatState(thread, {
    revision: 0, requestId: 'existing-choice', resolvedLocale: 'en', workFocus: 'thinking',
    action: 'commit', text: 'Keep the third-person camera.', decisionText: 'Keep the third-person camera.'
  }, project);
  const own = await startFirstRun(project, 'own', { idea: 'Realistic Souls-like: review enemy telegraphs from third person.', image, thread });
  assert.equal(own.codexThreadId, thread);
  assert.notEqual(own.outputThread, platformer.outputThread);
  assert.match(own.codexPrompt, /First-run Reference/);
  assert.match(own.codexPrompt, /genre, art direction, mechanics, camera/);
  assert.match(await readFile(own.files[0].path, 'utf8'), /Realistic Souls-like/);
  assert.deepEqual(await readFile(own.files[1].path), bytes);
  assert.deepEqual(await readFile(image), bytes);
  assert.deepEqual(await chatState(thread, undefined, project), before);
  assert.deepEqual(await resumeFirstRun(project, own.previewId), own);
  assert.deepEqual(await resumeFirstRun(project, platformer.previewId), platformer);
});

test('reopening a first-run preview checks the original registered bytes', async t => {
  const project = await mkdtemp(path.join(tmpdir(), 'forge-first-run-integrity-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const run = await startFirstRun(project, 'own', { idea: 'Check the entry route.' });
  const file = run.files[0].path;
  const original = await readFile(file);
  await writeFile(file, 'Modified elsewhere');
  await assert.rejects(resumeFirstRun(project, run.previewId), /Registered first-run file changed/);
  await writeFile(file, original);
  assert.deepEqual(await resumeFirstRun(project, run.previewId), run);
});
