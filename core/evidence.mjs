import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { resolveOutput } from './scope.mjs';

export async function verifyArtifact(workspace, relative, expected) {
  const filename = await resolveOutput(workspace, relative);
  const content = await fs.readFile(filename, 'utf8');
  if (content !== expected) throw new Error('Artifact content mismatch');
  return { relative_path: relative, sha256: createHash('sha256').update(content).digest('hex'), bytes: Buffer.byteLength(content) };
}

export async function saveEvidence(dir, record) {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const filename = path.join(dir, `${record.run_id}.json`);
  await fs.writeFile(filename, JSON.stringify(record, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return filename;
}

export function gitDiff(workspace) {
  return execFileSync('git', ['status', '--short', '--', '.'], { cwd: workspace, encoding: 'utf8' }).trim();
}

export async function auditOutputs(workspace, allowed) {
  const status = gitDiff(workspace);
  if (status !== '?? output/') throw new Error(`Unexpected Git changes: ${status || '(none)'}`);
  const outputDir = await resolveOutput(workspace, 'output');
  const entries = (await fs.readdir(outputDir)).sort();
  const names = allowed.map(value => value.replace(/^output\//, '')).sort();
  if (entries.join('\n') !== names.join('\n')) throw new Error('Unexpected output files');
  const diffs = [];
  for (const relative of allowed) {
    const file = await resolveOutput(workspace, relative);
    const result = spawnSync('git', ['diff', '--no-index', '--', '/dev/null', file], { cwd: workspace, encoding: 'utf8' });
    if (result.status !== 1 || !result.stdout) throw new Error('Git diff could not verify added artifact');
    diffs.push(result.stdout);
  }
  return { status, diff: diffs.join('\n') };
}
