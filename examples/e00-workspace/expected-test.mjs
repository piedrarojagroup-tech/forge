import assert from 'node:assert/strict';
import fs from 'node:fs';
const manifest = JSON.parse(fs.readFileSync(new URL('./asset-manifest.json', import.meta.url), 'utf8'));
assert.equal(manifest.asset_id, 'DEMO_PROP');
assert.deepEqual(manifest.states, ['inactive', 'active']);
assert.equal(manifest.rule_ref, 'RULE-001');
assert.deepEqual(manifest.style_ref, { id: 'STYLE-001', revision: 1 });
console.log('E00 fixture PASS');
