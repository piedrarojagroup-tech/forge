import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeDemoBudget } from '../core/demo-budget.mjs';

const plan = {
  routes: [{ id: 'A', name: '查证' }, { id: 'B', name: '寻迹' }],
  items: [
    { id: 'coachman', name: '车夫', kind: 'character', routes: ['A'], uses: ['问话'] },
    { id: 'coachman', name: '车夫', kind: 'character', routes: ['B'], uses: ['问话', '带路'] },
    { id: 'role-sheet', name: '车夫设定', kind: '2d', owner: 'creator' },
    { id: 'role-model', name: '车夫模型', kind: '3d', method: 'adapt', owner: 'creator' },
    { id: 'witness', name: '查证视线', kind: 'interaction', routes: ['A'] },
    { id: 'strap', name: '断带', kind: 'prop', routes: ['B'] },
    { id: 'strap-model', name: '断带模型', kind: '3d', method: 'original', routes: ['B'] }
  ],
  references: [
    { id: 'leather', name: '皮革照片', targetIds: ['role-sheet'] },
    { id: 'leather', name: '皮革照片', targetIds: ['strap'] },
    { id: 'break', name: '断裂细节', targetIds: ['strap'] }
  ]
};

test('summarizes named resources, personal deliverables and incremental reference cost per route', () => {
  const result = summarizeDemoBudget(plan, ['B', 'B', 'A']);
  assert.deepEqual(result.selectedRoutes, ['B', 'A']);
  assert.deepEqual(result.items[0].uses, ['问话', '带路']);
  assert.equal(result.totals.byKind.character, 1);
  assert.equal(result.totals.byKind['3d'], 2);
  assert.equal(result.totals.personalByKind['3d'], 1);
  assert.equal(result.totals.personalByKind['2d'], 1);
  assert.deepEqual(result.totals.byMethod, { adapt: 1, original: 1 });
  assert.equal(result.totals.referenceCount, 2);
  assert.equal(result.shared.byKind.character, 1);
  assert.equal(result.byRoute[1].added.referenceCount, 1);
  assert.equal(result.byRoute[1].total.referenceCount, 2);
  assert.equal(result.byRoute[0].total.byKind.prop, 0);
});

test('recalculates a smaller route or baseline; projects reference targets without mutating the plan', () => {
  const original = structuredClone(plan);
  const result = summarizeDemoBudget(plan, ['A']);
  assert.equal(result.totals.byKind.prop, 0);
  assert.deepEqual(result.references[0].targetIds, ['role-sheet']);
  assert.deepEqual(summarizeDemoBudget(plan, []).totals, result.shared);
  assert.deepEqual(plan, original);
});

test('rejects conflicting stable IDs, dangling design targets and unknown route choices', () => {
  assert.throws(() => summarizeDemoBudget(plan, ['C']), /Unknown selected route/);
  assert.throws(() => summarizeDemoBudget({ ...plan, references: [{ id: 'photo', name: '图片', targetIds: ['missing'] }] }), /Unknown reference target/);
  assert.throws(() => summarizeDemoBudget({ ...plan, items: [...plan.items, { id: 'coachman', kind: 'prop', name: '车夫' }] }), /Conflicting item/);
});
