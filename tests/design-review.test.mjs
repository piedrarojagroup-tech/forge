import test from 'node:test';
import assert from 'node:assert/strict';
import { designReview as review } from '../core/design-review.mjs';

test('exploration prompts offer distinct previewable layouts without altering the current design', () => {
  const current = { ...review.original };
  const advice = review.localAdvice('让绕路更值得探索', current);
  assert.equal(advice.options.length, 3);
  assert.equal(advice.options[0].layout.lookout, 'ledge');
  assert.ok(advice.options.every(option => review.changes(current, option.layout).length && option.check));
  assert.equal(new Set(advice.options.map(option => JSON.stringify(option.layout))).size, 3);
  assert.deepEqual(current, review.original);
  assert.deepEqual(review.localAdvice('把游戏做成音游', current).options, []);
});

test('model layouts are bounded, distinct, and do not apply themselves', () => {
  const current = review.original;
  const proposal = { title: '外廊支路', reason: '发现新的俯看点', tradeoff: '多一块台地', check: '能从台地看见门台',
    layout: { ...current, lookout: 'ledge' } };
  const reply = { reply: '在外廊转角给一点回报。', options: [proposal, proposal, { ...proposal, layout: current }] };
  assert.deepEqual(review.modelAdvice(JSON.stringify(reply), current).options, [proposal]);
  assert.throws(() => review.modelAdvice(JSON.stringify({
    ...reply, options: [{ ...proposal, layout: { ...current, lookout: '/tmp/output' } }]
  }), current), /不支持/);
  assert.throws(() => review.requestContext({ current: { ...current, extra: true }, message: '看看外廊' }), /请检查/);
  assert.match(review.modelPrompt({ current, message: '看看外廊' }), /看看外廊/);
});
