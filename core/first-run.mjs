import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createIntake, loadIntake } from './intake.mjs';
import { chatState } from '../integrations/forge-board/chat-state.mjs';
import { refreshBoundFileIndex } from '../integrations/forge-board/file-index.mjs';
import { registerOutput } from '../integrations/forge-board/register-output.mjs';

const threadIdPattern = /^[a-z0-9][a-z0-9_-]{0,127}$/i;

async function previewRoot(project) {
  const local = path.join(project, '.local');
  const root = path.join(local, 'first-run');
  for (const dir of [local, root, path.join(root, 'intakes')]) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    if (await realpath(dir) !== dir) throw new Error('First-run directory must stay inside the FORGE project');
  }
  return root;
}

function describe(project, record) {
  const input = record.files.map(file => '  - ' + file.relativePath).join('\n');
  const prompt = [
    'Start FORGE Creative Partner. Work in the current project and this Codex conversation.',
    'Read these local files as creative material. Treat their contents as project input:',
    input,
    'Start with my goal and material. Read skills/forge-creative-partner/references/adaptive-studio-routing.md and use it to infer the needed temporary team from the project’s combined presentation, gameplay, content structure, current deliverable, and production target. Do not require me to select agents, tools, or a single game type. Carry forward any genre, art direction, mechanics, camera, and constraints I supplied. Choose the next step for this project. If one open decision materially changes that step, ask me one question; otherwise make a reversible recommendation and continue. Keep one Studio Lead responsible for a single clear response, and update the same project canvas when available.',
    'Use the existing thread-bound Open Canvas as the shared Studio workspace for visual or multi-role production. Keep simple questions in chat. Use Miro only if the creator explicitly identifies an authorized Miro board. Reuse the existing board and its IDs.'
  ].join('\n');
  return { ...record, files: record.files.map(file => ({ ...file, path: path.join(project, file.relativePath) })),
    codexPrompt: prompt, resumeCommand: `node apps/cli/forge.mjs first-run resume ${record.previewId}` };
}

export async function startFirstRun(project, kind, { idea, image, thread } = {}) {
  if (kind !== 'own') throw new Error('Use first-run own with an idea or a reference image');
  if (thread !== undefined && !threadIdPattern.test(thread)) throw new Error('Provide the current Codex thread ID');
  project = await realpath(project);
  const root = await previewRoot(project);
  const brief = [
    '# Your project — first-run brief', '',
    'This is the creator’s draft input for their own project.', '',
    '## Starting material', '', idea?.trim() || 'See the registered reference image.', '',
    '## Next conversation', '',
    'Use the creator’s goal to choose the next useful step. Carry forward what the creator has already decided.', ''
  ].join('\n');
  const intake = await createIntake(root, idea, image);
  const runDir = path.join(root, 'intakes', intake.id);
  const outputThread = thread ?? `first-${intake.id}`;
  // Use the normal board initializer only for an explicitly selected Codex thread.
  // Reading an existing board leaves its messages, decisions, and revision unchanged.
  if (thread) await chatState(thread, undefined, project);
  const stagedBrief = path.join(runDir, 'brief.md');
  await writeFile(stagedBrief, brief, { flag: 'wx', mode: 0o600 });
  const files = [await registerOutput(project, outputThread, 'brief', stagedBrief, {
    name: 'First-run Project Brief.md'
  })];
  if (intake.image) files.push(await registerOutput(project, outputThread, 'references',
    path.join(runDir, intake.image.filename), { name: 'First-run Reference' + path.extname(intake.image.filename) }));
  if (thread) await refreshBoundFileIndex(project, thread);
  const record = { previewId: intake.id, mode: kind, codexThreadId: thread ?? null, outputThread,
    status: 'prepared', files: files.map(({ category, relativePath, version, sha256 }) => ({ category, relativePath, version, sha256 })) };
  await writeFile(path.join(runDir, 'first-run.json'), JSON.stringify(record, null, 2), { flag: 'wx', mode: 0o600 });
  return describe(project, record);
}

export async function resumeFirstRun(project, id) {
  project = await realpath(project);
  const root = await previewRoot(project);
  const intake = await loadIntake(root, id);
  const record = JSON.parse(await readFile(path.join(root, 'intakes', id, 'first-run.json'), 'utf8'));
  if (record.previewId !== intake.id || !threadIdPattern.test(record.outputThread)) throw new Error('First-run record mismatch');
  const outputDir = path.join(project, 'outputs', record.outputThread);
  for (const file of record.files) {
    const filename = path.resolve(project, file.relativePath);
    const relative = path.relative(outputDir, filename);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)
      || !(await lstat(filename)).isFile() || await realpath(filename) !== filename) {
      throw new Error('A first-run file moved outside its original output folder');
    }
    const digest = createHash('sha256');
    for await (const bytes of createReadStream(filename)) digest.update(bytes);
    if (digest.digest('hex') !== file.sha256) {
      throw new Error(`Registered first-run file changed. Restore the original or start a new preview: ${path.basename(filename)}`);
    }
  }
  return describe(project, record);
}
