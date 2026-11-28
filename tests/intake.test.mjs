import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createIntake, loadIntake, analysisPrompt } from '../core/intake.mjs';

test('captures text and actual sketch bytes without approving a direction', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-intake-'));
  try {
    const sketch = path.join(root, 'sketch.png');
    const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfaoAAAAASUVORK5CYII=', 'base64');
    await fs.writeFile(sketch, bytes);
    const draft = await createIntake(root, 'A space for players to discover routes', sketch);
    assert.equal(draft.status, 'draft');
    assert.equal(draft.creator_decision, null);
    assert.equal(draft.image.bytes, bytes.length);
    assert.deepEqual(await loadIntake(root, draft.id), draft);
    assert.match(analysisPrompt(draft), /distinct/);
    await fs.writeFile(path.join(root, 'intakes', draft.id, 'sketch.png'), 'tampered');
    await assert.rejects(loadIntake(root, draft.id), /changed/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('rejects symbolic-link image and path-shaped IDs', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-intake-'));
  try {
    await fs.writeFile(path.join(root, 'real.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
    await fs.symlink(path.join(root, 'real.png'), path.join(root, 'alias.png'));
    await assert.rejects(createIntake(root, 'An idea', path.join(root, 'alias.png')), /regular file/);
    await assert.rejects(loadIntake(root, '../other'), /Invalid intake ID/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
