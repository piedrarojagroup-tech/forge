import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat, mkdtemp, readFile, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readBoardResources} from '../../core/task-brief.mjs';
import {refreshBoundFileIndex} from '../forge-board/file-index.mjs';
import {registerOutput} from '../forge-board/register-output.mjs';

const outcomes = new Set(['passed', 'failed', 'untested']);
const methods = new Set(['scripted-browser', 'developer-play', 'first-time-player']);
const hashPattern = /^[0-9a-f]{64}$/;
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const inside = (root, file) => file.startsWith(root + path.sep);

async function digest(filename) {
  const hash = createHash('sha256');
  for await (const data of createReadStream(filename)) hash.update(data);
  return hash.digest('hex');
}

async function projectFile(project, candidate) {
  if (!nonempty(candidate)) throw new Error('Provide a project file path.');
  const file = path.resolve(project, candidate);
  if (!inside(project, file) || !(await lstat(file)).isFile() || await realpath(file) !== file) {
    throw new Error('Expected a regular file inside this FORGE project.');
  }
  return file;
}

async function readBuild(project, candidate) {
  if (!nonempty(candidate)) throw new Error('Provide a prepared playtest folder.');
  const folder = path.resolve(project, candidate);
  if (!inside(project, folder) || await realpath(folder) !== folder) {
    throw new Error('Expected a prepared playtest folder inside this FORGE project.');
  }
  const descriptor = await projectFile(project, path.join(folder, 'forge-playtest.json'));
  const manifest = JSON.parse(await readFile(descriptor, 'utf8'));
  if (manifest.format !== 'FORGE-ohmygame-playtest' || manifest.version !== 1 || manifest.entry !== 'index.html'
      || !Array.isArray(manifest.artifacts)) {
    throw new Error('Prepare this Web build before recording a playtest.');
  }
  const seen = new Set();
  for (const {path: name, sha256} of manifest.artifacts) {
    if (!nonempty(name) || !hashPattern.test(sha256) || seen.has(name)) throw new Error('Invalid playtest manifest.');
    const filename = path.resolve(folder, name);
    if (!inside(folder, filename) || path.relative(folder, filename).split(path.sep).join('/') !== name) {
      throw new Error('Invalid file path in playtest manifest.');
    }
    await projectFile(project, filename);
    if (await digest(filename) !== sha256) throw new Error('The prepared build changed. Prepare a new revision and retest.');
    seen.add(name);
  }
  if (!seen.has(manifest.entry)) throw new Error('The prepared manifest has no Web entry file.');
  return {
    folder: path.relative(project, folder),
    entry: manifest.entry,
    artifacts: manifest.artifacts.map(({path, sha256}) => ({path, sha256})),
  };
}

function normalizeSteps(steps) {
  if (!Array.isArray(steps) || !steps.length) throw new Error('Add actions and expected outcomes before recording a playtest.');
  return steps.map(({action, expected, observed, result}) => {
    if (!nonempty(action) || !nonempty(expected) || !outcomes.has(result)) throw new Error('Each check needs an action, expectation, and result.');
    if (result !== 'untested' && !nonempty(observed)) throw new Error('Record what happened for every executed check.');
    return {action: action.trim(), expected: expected.trim(), observed: nonempty(observed) ? observed.trim() : null, result};
  });
}

function report(run) {
  const label = {passed:'通过', failed:'失败', untested:'待测', incomplete:'未完成'};
  const method = {'scripted-browser':'浏览器脚本', 'developer-play':'开发者操作', 'first-time-player':'首次玩家观察'};
  return [
    '# 试玩记录',
    run.question,
    `项目对象 ${run.asset}`,
    `画布对象 ID ${run.assetId}`,
    `试玩构建 ${run.build.folder}/${run.build.entry}`,
    `构建 SHA-256 ${run.build.artifacts.find(file => file.path === run.build.entry).sha256}`,
    `测试方式 ${method[run.method]}`,
    `结果 ${label[run.result]}`,
    run.method === 'first-time-player' ? '首次玩家理解结果以原始观察为准。' : '这次验证运行行为，首次玩家是否看懂仍待测。',
    ...run.steps.map(step => [
      `## ${step.action}`,
      `预期　${step.expected}`,
      `实际　${step.observed || '待测'}`,
      `结果　${label[step.result]}`,
    ].join('\n\n')),
    ...run.evidence.map(file => `证据　${file.path}（${file.sha256}）`),
    `下一步　${run.nextAction}`,
  ].join('\n\n') + '\n';
}

export async function recordLocalPlaytest({project, thread, assetId, folder, question, method, steps, evidence = []}) {
  if (!nonempty(project) || !/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(thread || '') || !nonempty(assetId)) {
    throw new Error('Provide the project folder, thread, and canvas object ID.');
  }
  if (!nonempty(question) || !methods.has(method) || !Array.isArray(evidence)) {
    throw new Error('Provide the playtest question, method, and evidence file list.');
  }
  const projectRoot = await realpath(project);
  const boardPath = await projectFile(projectRoot, path.join('.local', 'boards', thread, 'state.json'));
  const board = JSON.parse(await readFile(boardPath, 'utf8'));
  const {canvas} = await readBoardResources(projectRoot, thread);
  if ((board.threadId ?? board.boardId) !== thread || [canvas?.forgeHandoff, canvas?.forgeReferences]
    .some(binding => binding?.boardId && binding.boardId !== board.boardId)) {
    throw new Error('Playtest canvas belongs to a different FORGE board.');
  }
  const asset = canvas?.objects?.find(object => object.id === assetId);
  if (!asset) throw new Error('The selected object does not belong to this project canvas.');

  const reviewed = normalizeSteps(steps);
  const build = await readBuild(projectRoot, folder);
  const files = [];
  for (const item of evidence) {
    const filename = await projectFile(projectRoot, item);
    files.push({path: path.relative(projectRoot, filename), sha256: await digest(filename)});
  }

  const firstFailure = reviewed.find(step => step.result === 'failed');
  const firstPending = reviewed.find(step => step.result === 'untested');
  const result = firstFailure ? 'failed' : firstPending ? 'incomplete' : 'passed';
  const nextAction = firstFailure ? `复现「${firstFailure.action}」，对比预期与实际，再验证修订版。` :
    firstPending ? `继续验证「${firstPending.action}」，记录实际结果。` :
    method === 'first-time-player' ? '回看首次玩家观察记录，决定是否保留当前方案。' :
    '请没看过任务图的玩家试相同动作，记录他们的选择和理由。';
  const run = {
    version: 1, thread, assetId, asset: asset.name || assetId, question: question.trim(),
    method, build, steps: reviewed, result, nextAction, evidence: files,
  };

  const temp = await mkdtemp(path.join(tmpdir(), 'forge-local-playtest-'));
  const filename = path.join(temp, 'review.md');
  const safeName = assetId.replace(/[^a-z0-9._-]/gi, '-').replace(/^\.+/, '').slice(0,100) || 'canvas-object';
  let artifact;
  try {
    await writeFile(filename, report(run), {mode:0o600});
    artifact = await registerOutput(projectRoot, thread, 'documents', filename, {name:`试玩-${safeName}.md`});
  } finally {
    await rm(temp, {recursive:true, force:true});
  }
  await refreshBoundFileIndex(projectRoot, thread);
  return {...run, artifact};
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node integrations/ohmygame/record-playtest.mjs <playtest-run.json>');
    console.log(JSON.stringify(await recordLocalPlaytest(JSON.parse(await readFile(process.argv[2], 'utf8'))), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
