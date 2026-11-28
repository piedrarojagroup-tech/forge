import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { validateStyle, forwardPreview, reverseManifest } from '../core/style.mjs';

const style = { schema_version: 1, style_id: 'STYLE-002', revision: 3, name: 'Another direction', intent: 'Readable interactions', pillars: ['clear shapes'], palette: ['#223344'], references: [], status: 'candidate' };

test('style is replaceable and preview makes no creative approval claim', () => {
  const preview = forwardPreview(style, 'A location changes when a player chooses a route');
  assert.equal(preview.style_ref.id, 'STYLE-002');
  assert.equal(preview.status, 'proposal_only');
  assert.equal(preview.impact_preview.length, 4);
  assert.throws(() => validateStyle({ ...style, palette: ['malformed'] }));
});

test('reverse audit uses artifact bytes and does not invent visual evidence', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-reverse-'));
  const file = path.join(dir, 'manifest.json');
  try {
    await fs.writeFile(file, JSON.stringify({ asset_id: 'ANY_OBJECT', states: ['a', 'b'], style_ref: { id: 'STYLE-002', revision: 3 } }));
    const report = await reverseManifest(style, file);
    assert.equal(report.declared_style_match, true);
    assert.equal(report.visual_style_verified, false);
    assert.equal(report.observed_from_artifact.asset_id, 'ANY_OBJECT');
    await fs.writeFile(file, JSON.stringify({ style_ref: { id: 'STYLE-002', revision: 2 } }));
    assert.equal((await reverseManifest(style, file)).declared_style_match, false);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
