import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareOhMyGame} from '../integrations/ohmygame/prepare.mjs';

async function directory(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-ohmygame-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  return root;
}

test('creates a documented OhMyGame project from a standalone game', async t => {
  const root = await directory(t);
  const source = path.join(root, 'game-v2.html');
  const brief = path.join(root, 'checks.md');
  const output = path.join(root, 'playtest');
  const game = '<button>Start game</button>';
  await fs.writeFile(source, game);
  await fs.writeFile(brief, 'Start game and verify the first scene.');

  const prepared = await prepareOhMyGame({source, output, brief});
  assert.equal(prepared.status, 'prepared');
  assert.equal(await fs.readFile(path.join(output, 'index.html'), 'utf8'), game);
  assert.equal(prepared.artifacts[0].sha256, createHash('sha256').update(game).digest('hex'));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(output, 'ohmygame.json'))), {type: 'general'});
  assert.equal(JSON.parse(await fs.readFile(path.join(output, '.ohmygame/settings.json'))).kind, 'web-game');
  assert.match(await fs.readFile(path.join(output, 'PLAYTEST.md'), 'utf8'), /Start game and verify the first scene/);
  await assert.rejects(prepareOhMyGame({source, output}), {code: 'EEXIST'});
  assert.equal(await fs.readFile(source, 'utf8'), game);
});

test('copies a static build with relative assets and omits build tools and hidden files', async t => {
  const root = await directory(t);
  const source = path.join(root, 'build');
  const output = path.join(root, 'playtest');
  await fs.mkdir(path.join(source, 'assets'), {recursive: true});
  await fs.writeFile(path.join(source, 'index.html'), '<script src="assets/game.js"></script>');
  await fs.writeFile(path.join(source, 'assets/game.js'), 'document.body.textContent="Playable";');
  await fs.writeFile(path.join(source, 'package.json'), '{}');
  await fs.writeFile(path.join(source, '.env'), 'not copied');
  await fs.writeFile(path.join(source, 'AGENTS.md'), 'not copied');
  const {artifacts} = await prepareOhMyGame({source, output});
  assert.deepEqual(artifacts.map(a => a.path), ['assets/game.js', 'index.html']);
  assert.equal(await fs.readFile(path.join(output, 'assets/game.js'), 'utf8'), 'document.body.textContent="Playable";');
  await assert.rejects(prepareOhMyGame({source, output: path.join(source, 'copy')}), /outside the source build/);
});

test('records a playtest on the original object with evidence and rejects a changed build', async t => {
  const {recordLocalPlaytest} = await import('../integrations/ohmygame/record-playtest.mjs');
  const project = await fs.realpath(await directory(t));
  const target = 'canvas/threads/thread-t-test/assets';
  const assets = path.join(project, target);
  const board = path.join(project, '.local', 'boards', 't');
  await fs.mkdir(assets, {recursive:true});
  await fs.mkdir(board, {recursive:true});
  await fs.writeFile(path.join(board, 'asset-summary-target.json'), JSON.stringify(target));
  await fs.writeFile(path.join(board, 'state.json'), JSON.stringify({threadId:'t', boardId:'b'}));
  await fs.writeFile(path.join(assets, '..', 'codex-canvas.json'), JSON.stringify({
    forgeHandoff:{boardId:'b'}, objects:[{id:'sign',name:'Road sign',type:'text'}],
  }));
  const source = path.join(project, 'game.html');
  await fs.writeFile(source, '<button>Continue</button>');
  await prepareOhMyGame({source, output:path.join(project, 'copy')});
  const input = {
    project, thread:'t', assetId:'sign', folder:'copy', question:'Can the player continue?',
    method:'scripted-browser', evidence:[],
    steps:[{action:'Continue', expected:'Show an exit.', observed:'An exit appeared.', result:'passed'},
      {action:'Return', expected:'Show the road sign again.', result:'untested'}],
  };
  const review = await recordLocalPlaytest(input);
  assert.equal(review.result, 'incomplete');
  assert.match(review.nextAction, /Return/);
  assert.match(await fs.readFile(review.artifact.path, 'utf8'), /首次玩家是否看懂仍待测/);
  assert.equal((await recordLocalPlaytest(input)).artifact.reused, true);
  const index = JSON.parse(await fs.readFile(path.join(assets, 'FORGE-File-Index.json'), 'utf8'));
  assert.ok(index.files.some(file => file.path === review.artifact.path));
  await assert.rejects(recordLocalPlaytest({...input, assetId:'missing'}), /does not belong/);
  await assert.rejects(recordLocalPlaytest({...input, steps:[{action:'Click', expected:'Open', result:'passed'}]}), /what happened/);
  await fs.writeFile(path.join(project, 'copy', 'index.html'), '<p>Changed</p>');
  await assert.rejects(recordLocalPlaytest(input), /prepared build changed/);
});
