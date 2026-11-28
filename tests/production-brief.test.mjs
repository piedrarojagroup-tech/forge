import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { productionBrief as brief } from '../core/production-brief.mjs';

const kit = JSON.parse(await fs.readFile(new URL('../examples/courtyard-slice/reuse-layouts.json', import.meta.url), 'utf8'));

test('asset plan requires a concrete deliverable and observable acceptance, and uses declared sources', () => {
  assert.throws(() => brief.buildPlan({ ...brief.sample, check: '' },kit), /先补齐/);
  const draft = { ...brief.sample, type: 'mechanic', sources: '已有扳手模型' };
  assert.equal(brief.normalize(draft).kit,'');
  const plan = brief.buildPlan(draft,kit);
  assert.match(plan.items[0].source,/已有扳手模型/);
  assert.match(plan.items[0].make,/初始、触发和完成/);
  assert.notEqual(brief.signature(draft),brief.signature({ ...draft,camera:'side' }));
});

test('two assemblies draw the same reusable module IDs, with distinct transforms and matching stair handoffs', () => {
  const { A, B } = kit.scenes;
  assert.deepEqual(A.instances.map(([asset]) => asset),B.instances.map(([asset]) => asset));
  assert.notDeepEqual(A.instances,B.instances);
  assert.deepEqual(brief.buildPlan(brief.sample,kit).items.map(({ id }) => id),Object.keys(kit.modules));
  for (const scene of [A,B]) {
    const [, , ,top] = scene.instances.find(([id]) => id === 'MEC-GATE-01');
    const highestTread = Math.max(...kit.modules['ENV-STEP-01'].parts.map(part => part[2] + part[5]));
    assert.equal(highestTread,top);
    const routes = Object.values(scene.routes);
    for (const route of routes) {
      assert.equal(route.at(-1)[2],top);
      assert.ok(route.some(([x,y]) => x === scene.clue.point[0] && y === scene.clue.point[1]) || routes.length > 1);
    }
  }
});

test('the breakdown counts boards separately from asset masters and lists real sample placements', () => {
  const plan = brief.buildPlan(brief.sample, kit);
  assert.equal(plan.images.length, 4);
  assert.ok(plan.images.every(image => image.view && image.compose && image.check));
  assert.equal(plan.scope.find(item => item.label === '3D 资产母件').value,'3 个');
  assert.equal(plan.scope.find(item => item.label === '线索贴花').value,'1 套');
  assert.deepEqual(plan.placements.map(scene => scene.entries.length), [4,4]);
  assert.ok(plan.placements[1].entries.some(item => item.id === 'ENV-STEP-01' && item.angle === 270));
  const flat = brief.buildPlan({ ...brief.sample, camera: 'side' }, kit);
  assert.match(flat.images[0].view, /横向剖面/);
  assert.match(flat.scope[1].value, /2D/);
  assert.equal(flat.placements.length, 0);
});

test('new level plans check side scrolling and third-person combat in their gameplay cameras', () => {
  const level = { ...brief.blank, type: 'level', look: 'Match the game style.', check: 'Verify in the gameplay camera.' };
  const side = brief.buildPlan({ ...level, idea: 'Side-scrolling platformer', goal: 'Read the landing before jumping.', camera: 'side' });
  assert.match(side.images[0].view, /横向剖面.*落点/);
  assert.match(side.images[2].view, /横版/);
  const third = brief.buildPlan({ ...level, idea: 'Realistic Souls-like', goal: 'Read and dodge an enemy attack.', camera: 'third' });
  assert.match(third.images[0].view, /第三人称跟随/);
  assert.match(third.images[2].view, /第三人称/);
  assert.doesNotMatch(JSON.stringify(third), /45°|线索|互动近景/);
});
