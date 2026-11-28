import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { verifyArtifact, saveEvidence, auditOutputs } from '../core/evidence.mjs';

test('actual content is hashed and evidence cannot silently overwrite', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-evidence-'));
  try {
    await fs.writeFile(path.join(dir, 'actual.txt'), 'real output\n');
    const artifact = await verifyArtifact(dir, 'actual.txt', 'real output\n');
    assert.equal(artifact.sha256, '36863d008edbb307f6fd4aa6aa2c8267ca63517ac4aab8e6e68ea28ee31af678');
    await assert.rejects(verifyArtifact(dir, 'actual.txt', 'fabricated output\n'));
    const evidenceDir = path.join(dir, 'evidence');
    await saveEvidence(evidenceDir, { run_id: 'test', artifact });
    await assert.rejects(saveEvidence(evidenceDir, { run_id: 'test', artifact }));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('Git audit captures a real added-file diff and rejects extra files', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-git-'));
  try {
    execFileSync('git', ['init', '-q', dir]);
    await fs.writeFile(path.join(dir, 'baseline.txt'), 'baseline\n');
    execFileSync('git', ['add', '.'], { cwd: dir });
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@local.invalid', 'commit', '-qm', 'baseline'], { cwd: dir });
    await fs.mkdir(path.join(dir, 'output'));
    await fs.writeFile(path.join(dir, 'output', 'asset.json'), '{"real":true}\n');
    const audit = await auditOutputs(dir, ['output/asset.json']);
    assert.match(audit.diff, /\+\{"real":true\}/);
    await fs.writeFile(path.join(dir, 'output', 'unapproved.txt'), 'bad');
    await assert.rejects(auditOutputs(dir, ['output/asset.json']), /Unexpected output/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
