import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundledProductionWorkflows, taskBrief } from '../core/task-brief.mjs';
import { discoverLocalToolchain } from '../integrations/local-toolchain.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const board = { boardId: 'one', threadId: 't', briefConfirmed: true, languagePreference: 'auto',
  answers: { camera: '45°', art: '写实' }, rejectedVisuals: ['a.png'] };
const canvas = { forgeRoadmap: { boardId: 'one', overrides: { level: { status: 'current', next: '确认路线' } } } };

test('model tasks expose bundled Blender guides and executable files without claiming checks ran', async () => {
  const brief = await taskBrief(board, canvas, 'model', undefined, root, [path.join(root, '.agents/skills')]);
  assert.deepEqual(brief.modeling.map(method => method.phase), ['reference', 'model', 'review', 'runtime']);
  assert.ok(brief.modeling.every(method => method.available && method.guide));
  assert.ok(brief.modeling[0].scripts['review_render.py'].endsWith('blender-image-to-3d/scripts/review_render.py'));
  assert.ok(brief.modeling[1].scripts['apply_stack.py']);
  assert.ok(brief.modeling[2].scripts['qa_check.py']);
  assert.deepEqual(brief.checksPerformed, []);
  const missing = await taskBrief(board, canvas, 'model', undefined, root, []);
  assert.ok(missing.modeling.every(method => !method.available));
});

test('tool discovery resolves an executable without running it or fetching account data', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'forge-lookup-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const binary = path.join(directory, 'custom-godot');
  await writeFile(binary, 'test file that must never run', {mode:0o700});
  const {model, tools} = await discoverLocalToolchain({env:{FORGE_GODOT_BIN:binary, BLENDER_BIN:'relative'}, platform:'linux'});
  assert.equal(model, 'current-codex-session');
  assert.deepEqual(tools.find(tool => tool.id === 'godot'), {id:'godot', name:'Godot', status:'detected', binary, override:'FORGE_GODOT_BIN'});
  assert.equal(tools.find(tool => tool.id === 'blender').status, 'not-found');
});

test('Game Studios routes read only their selected sources and preserve board and asset identities', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'forge-studio-adapter-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const skill = path.join(directory, 'game-studios');
  const routes = {
    'asset-spec': ['asset-spec'], 'design-change': ['propagate-design-change'],
    handoff: ['create-stories', 'story-readiness'], 'evidence-review': ['test-evidence-review']
  };
  const lengths = {'asset-spec': 8, 'propagate-design-change': 160, 'create-stories': 322,
    'story-readiness': 161, 'test-evidence-review': 320};
  const workflows = Object.keys(lengths).map(name => ({name, path: `.claude/skills/${name}/SKILL.md`}));
  const texts = {};
  for (const {name, path: relative} of workflows) {
    texts[name] = Array.from({length: lengths[name]}, (_, i) => `${name} line ${i + 1}`).join('\n');
    const file = path.join(skill, 'fixture-source', relative);
    await mkdir(path.dirname(file), {recursive: true});
    await writeFile(file, texts[name]);
  }
  await mkdir(path.join(skill, 'assets'));
  const archive = 'fixture.tar.gz';
  execFileSync('python3', ['-m', 'tarfile', '-c', path.join('assets', archive), 'fixture-source'], {cwd: skill});
  await writeFile(path.join(skill, 'assets/upstream.json'), JSON.stringify({archive, workflows}));
  await mkdir(path.join(skill, 'references'), {recursive: true});
  await mkdir(path.join(skill, 'scripts'));
  await writeFile(path.join(skill, 'SKILL.md'), '# Test adapter');
  await writeFile(path.join(skill, 'references/codex-adapter.md'), 'Test mapping.');
  await writeFile(path.join(skill, 'scripts/studio.py'), [
    'import sys',
    'from pathlib import Path',
    'assert sys.argv[1:3] == ["read", "--workflow"]',
    'assert sys.argv[4] == "--start" and sys.argv[6:] == ["--lines", "160"]',
    'start = int(sys.argv[5]) - 1',
    'file = Path(__file__).resolve().parents[1] / "fixture-source/.claude/skills" / sys.argv[3] / "SKILL.md"',
    'lines = file.read_text().splitlines()',
    'assert start < len(lines)',
    'print("\\n".join(lines[start:start+160]))'
  ].join('\n'));
  const fixture = {...board, nodes: [{id: 'original', text: 'Inspect the latch'}],
    assetSummary: {items: [{id: 'latch-A', name: 'Latch'}]}};
  for (const [task, workflows] of Object.entries(routes)) {
    const brief = await taskBrief(fixture, canvas, task, null, root, [directory]);
    assert.deepEqual(brief.gameStudios.workflows, workflows);
    const suggestedRoles = {'asset-spec': 'gs-technical-artist', 'design-change': 'gs-game-designer',
      handoff: 'gs-producer', 'evidence-review': 'gs-qa-tester'};
    assert.equal(brief.gameStudios.suggestedRole, suggestedRoles[brief.discipline]);
    assert.equal(brief.gameStudios.status, 'source-loaded');
    assert.equal(brief.gameStudios.adapterInstructions, 'Test mapping.');
    assert.deepEqual(brief.gameStudios.sources.map(source => source.name), workflows);
    for (const source of brief.gameStudios.sources) {
      assert.equal(source.instructions.trimEnd(), texts[source.name]);
      assert.equal(source.lineCount, lengths[source.name]);
      assert.equal(source.pagesRead, Math.ceil(lengths[source.name] / 160));
    }
    assert.equal(brief.boardId, fixture.boardId);
    assert.equal(brief.assets[0].id, 'latch-A');
    assert.equal(brief.decisionNodes[0].id, 'original');
    assert.deepEqual(brief.confirmedDecisions, fixture.answers);
    assert.deepEqual(brief.checksPerformed, []);
  }
  await rm(path.join(skill, 'scripts/studio.py'));
  const broken = await taskBrief(fixture, canvas, 'asset-spec', null, root, [directory]);
  assert.equal(broken.gameStudios.status, 'unavailable');
  assert.match(broken.gameStudios.reason, /studio\.py/);
  const missing = await taskBrief(fixture, canvas, 'asset-spec', null, root, []);
  assert.equal(missing.gameStudios.status, 'unavailable');
  assert.deepEqual(missing.installedSkills, []);
  assert.equal(missing.specialistWorkflow.name, 'asset-planning');
});

test('all task disciplines inherit the same board without changing its stage or claiming execution', async () => {
  const snapshot = structuredClone({ board, canvas });
  for (const discipline of ['gameplay', 'art', 'engine', 'release']) {
    const result = await taskBrief(board, canvas, discipline, undefined, root, []);
    assert.deepEqual(result.confirmedDecisions, board.answers);
    assert.deepEqual(result.rejectedVisuals, board.rejectedVisuals);
    assert.equal(result.currentStages[0].stage, 'level');
    assert.equal(result.languagePreference, 'auto');
    assert.equal(result.threadId, 't');
    assert.equal(result.engineStatus, 'unspecified');
    assert.deepEqual(result.checksPerformed, []);
  }
  assert.deepEqual({ board, canvas }, snapshot);
  await assert.rejects(taskBrief(board, null, 'oops', null, root, []));
  await assert.rejects(taskBrief(board, { forgeRoadmap: { boardId: 'two' } }, 'art', null, root, []));
});

test('routes to the specified engine and reports only existing compatible skill files', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'forge-skills-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'unreal-blueprints'));
  await writeFile(path.join(dir, 'unreal-blueprints/SKILL.md'), '# fixture');
  const ue = await taskBrief(board, canvas, 'engine', 'Unreal Engine 5', root, [dir]);
  assert.deepEqual(ue.installedSkills.map(s => s.name), ['unreal-blueprints']);
  assert.ok(ue.engineReferences.includes('integrations/unreal/build_level.py'));
  const unity = await taskBrief(board, canvas, 'engine', 'Unity', root, [dir]);
  assert.ok(unity.engineReferences.every(f => f.includes('/unity/')));
  assert.ok(unity.engineReferences.length);
  assert.deepEqual(unity.installedSkills, []);
  const other = await taskBrief(board, canvas, 'engine', 'custom', root, [dir]);
  assert.equal(other.engineStatus, 'no-bundled-adapter');
  assert.deepEqual(other.engineReferences, []);
  const art = await taskBrief(board, canvas, 'art', 'UE5', root, [dir]);
  assert.deepEqual(art.engineReferences, []);
});

test('thinking and asset requests work on a board with no game brief', async () => {
  const collection = {boardId:'folio', languagePreference:'auto',
    messages:[{role:'user', text:'挑一组图讲清楚材质探索'}],
    nodes:[{id:'direction-a', parent:null, text:'先比三个系列'}],
    assetSummary:{items:[{id:'sheet', name:'材质表', category:'reusable', status:'proposed', uses:['封面','过程页']}]}
  };
  const index = {boardId:'folio', threadId:'folio', files:[
    {name:'旧稿', latest:false, status:'saved'}, {name:'材质表.v002.psd', latest:true, status:'saved', path:'/portfolio/materials.psd'},
    {name:'原始照片', status:'missing'}]};
  const reference = {id:'r1', type:'image', name:'编织纹样', referenceGroup:'material'};
  const workspace = {forgeReferences:{boardId:'folio'}, objects:[reference]};
  const thinking = await taskBrief(collection, workspace, 'thinking', null, root, []);
  assert.equal(thinking.referenceImages[0].id, reference.id);
  await assert.rejects(taskBrief(collection, {...workspace, forgeReferences:{boardId:'other'}}, 'thinking', null, root, []));
  assert.deepEqual(thinking.recentUserInput, ['挑一组图讲清楚材质探索']);
  assert.equal(thinking.decisionNodes[0].id, 'direction-a');
  assert.equal(thinking.surface, 'codex-chat');
  const assets = await taskBrief(collection, null, 'assets', null, root, [], index);
  assert.deepEqual(assets.assets[0].uses, ['封面','过程页']);
  assert.deepEqual(assets.indexedFiles.map(file => file.name), ['材质表.v002.psd','原始照片']);
  assert.equal(assets.fileIndexAvailable, true);
  assert.equal((await taskBrief(collection, null, 'assets', null, root, [])).fileIndexAvailable, false);
  await assert.rejects(taskBrief(collection, null, 'assets', null, root, [], {...index,threadId:'other'}));
});

test('the live model prompt sees the same registered files as the asset-planning brief', async () => {
  const {boardPrompt} = await import('../integrations/forge-board/model.mjs');
  const index = {boardId:'one', threadId:'t', files:[{name:'silhouettes-v3.psd',latest:true,status:'saved'}]};
  const prompt = boardPrompt(board, {action:'discuss', text:'整理已有的轮廓图'}, {fileIndex:index});
  assert.match(prompt, /silhouettes-v3\.psd/);
  assert.throws(() => boardPrompt(board, {action:'discuss'}, {fileIndex:{...index,threadId:'different'}}));
});

test('a live design discussion receives the bundled methods and leaves unsupported work out of the demo', async () => {
  const {boardPrompt} = await import('../integrations/forge-board/model.mjs');
  const prompt = boardPrompt(board, {action:'message', text:'灯的圆形有什么用途？要不要专门设计？'});
  assert.ok(prompt.indexOf('\n# Design purpose, scope and handoff') < prompt.indexOf('\n# Concept art and image review'));
  for (const heading of ['Design purpose, scope and handoff', 'Game design', 'Narrative', 'Asset planning and reuse',
    'Concept art and image review', 'Editable Blender modeling', 'Rigging and animation',
    'Level building and engine handoff', 'Lighting and rendering', 'Visual effects', 'Playtest and portfolio evidence']) {
    assert.ok(prompt.includes(`\n# ${heading}\n`), heading);
  }
  assert.match(prompt, /Omit unsupported design assignments from the active demo plan/);
  assert.match(prompt, /what the player sees, touches or does and which confirmed experience this supports/);
  assert.match(prompt, /# FORGE Agent 功能清单/);
  assert.match(prompt, /preserve the current plan and choices/);
  assert.match(prompt, /12 项功能如何用这些 Skill/);
  const translation = boardPrompt(board, {action:'translate', text:'翻译'});
  assert.doesNotMatch(translation, /\n# Design purpose, scope and handoff/);
  assert.doesNotMatch(translation, /\n# FORGE Agent 功能清单/);
});

test('skill methods reach their precise tasks and discover optional local tools without crossing engine routes', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'forge-mapped-skills-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const name of ['sprite-gen', 'develop-web-game', 'image-reference-extractor']) {
    await mkdir(path.join(dir, name));
    await writeFile(path.join(dir, name, 'SKILL.md'), '# local fixture');
  }
  const art = await taskBrief(board, canvas, 'art', null, root, [dir]);
  assert.ok(art.skillMethods.some(method => method.capability === '参考检索与配图' && method.source.includes('scenario-multi-reference')));
  assert.deepEqual(art.installedSkills.map(skill => skill.name), ['image-reference-extractor']);
  const sprite = await taskBrief(board, canvas, 'sprite', null, root, [dir]);
  assert.deepEqual(sprite.installedSkills.map(skill => skill.name), ['sprite-gen']);
  const web = await taskBrief(board, canvas, 'playtest', 'web', root, [dir]);
  assert.deepEqual(web.installedSkills.map(skill => skill.name), ['develop-web-game']);
  const unreal = await taskBrief(board, canvas, 'engine', 'ue5', root, [dir]);
  assert.ok(!unreal.installedSkills.some(skill => skill.name === 'develop-web-game'));
  assert.ok((await taskBrief(board, canvas, 'vfx', 'ue5', root, [dir])).skillMethods.some(method => method.engine === 'ue5'));
  assert.ok(!(await taskBrief(board, canvas, 'vfx', 'godot', root, [dir])).skillMethods.some(method => method.engine === 'ue5'));
});

test('production routes load just their bundled workflow with the original design and asset IDs', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'forge-specialists-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(path.join(directory, 'scenario-unreal-vfx'));
  await writeFile(path.join(directory, 'scenario-unreal-vfx', 'SKILL.md'), '# optional plugin fixture');

  const project = { ...board, nodes: [{ id: 'window', text: 'Observe from the side' }],
    assetSummary: { items: [{ id: 'latch', name: 'Window latch' }] } };
  const index = { boardId: 'one', threadId: 't', files: [{ latest: true, name: 'latch.blend' }] };
  const routes = {
    gameplay: 'game-design', narrative: 'narrative', assets: 'asset-planning', art: 'concept-art',
    model: 'modeling', rig: 'rigging', level: 'level-building', lighting: 'lighting', vfx: 'effects',
    playtest: 'playtest', engine: 'level-building', release: 'playtest'
  };
  for (const [discipline, name] of Object.entries(routes)) {
    const brief = await taskBrief(project, canvas, discipline, 'Godot', root, [directory], index);
    assert.equal(brief.specialistWorkflow.name, name);
    assert.match(brief.specialistWorkflow.instructions, /^# .+\n/);
    assert.match(brief.specialistWorkflow.instructions, /Methods:/);
    assert.equal(brief.designPurposeWorkflow.name, 'design-purpose');
    assert.match(brief.designPurposeWorkflow.instructions, /necessary close-ups and state changes, and explain which question each resolves/);
    assert.equal(brief.threadId, 't');
    assert.equal(brief.decisionNodes[0].id, 'window');
    assert.equal(brief.assets[0].id, 'latch');
    assert.equal(brief.indexedFiles[0].name, 'latch.blend');
    assert.deepEqual(brief.installedSkills, []);
    assert.deepEqual(brief.checksPerformed, []);
  }

  const ue = await taskBrief(project, canvas, 'vfx', 'Unreal', root, [directory], index);
  assert.deepEqual(ue.installedSkills.map(skill => skill.name), ['scenario-unreal-vfx']);
  assert.match(ue.specialistWorkflow.instructions, /Niagara/);
  await assert.rejects(taskBrief(project, canvas, 'rig', null, root, [], { ...index, threadId: 'different' }));
});

test('model and lighting briefs share the asset production workflow used by the board', async () => {
  const [model, lighting, art, workflows] = await Promise.all([
    taskBrief(board, canvas, 'model', null, root, []),
    taskBrief(board, canvas, 'lighting', null, root, []),
    taskBrief(board, canvas, 'art', null, root, []),
    bundledProductionWorkflows()
  ]);
  const assetProduction = workflows.find(workflow => workflow.name === 'asset-production');
  assert.equal(assetProduction.reference, 'docs/ASSET_PRODUCTION.md');
  assert.deepEqual(model.assetProductionWorkflow, assetProduction);
  assert.deepEqual(lighting.assetProductionWorkflow, assetProduction);
  assert.equal(art.assetProductionWorkflow, undefined);
  assert.match(assetProduction.instructions, /读图和源文件.*渲染对照并交付/);
  for (const style of ['写实、影视近景', '卡通或手绘', '漫画印刷']) {
    assert.ok(assetProduction.instructions.includes(style));
  }
  assert.deepEqual(model.checksPerformed, []);
  assert.deepEqual(lighting.checksPerformed, []);
});
