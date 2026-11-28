import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeForgeReview } from '../integrations/forge-board/review.js';

test('virtual review scores only settled axes and shows reproducible components', () => {
  const answers = {direction:'法庭推理', art:'写实质感',gameplay:'调查推理',camera:'近景平视',platform:'待定',audience:'工作室美术评审',goal:'一张调查线索的草图'};
  const result = computeForgeReview({answers,briefSummary:'一次法庭调查。'});
  assert.equal(result.summary,'一次法庭调查。');
  assert.equal(result.rows.length,5);
  for(const row of result.rows) {
    assert.equal(row.total,row.appeal+row.fit+row.feasibility);
    assert.ok(row.appeal<=4 && row.fit<=4 && row.feasibility<=2);
    assert.match(row.confidence,/低/);
    assert.ok(row.reason);
  }
  assert.equal(result.total,Math.round(result.rows.reduce((sum,row)=>sum+row.total,0)*100/5)/10);
  assert.match(result.rows.find(r=>r.axis==='goal').choice,/工作室美术评审/);
  assert.equal(result.weakest,result.rows.reduce((a,b)=>a.total<=b.total?a:b).axis);
  assert.deepEqual(result.suggestions,[]);
  assert.ok(result.nextStep);
  assert.deepEqual(computeForgeReview({answers:{platform:'TBD'}}).rows,[]);
});

test('camera judgement responds to the player task and permits a scope tradeoff', () => {
  const answers={direction:'法庭推理',gameplay:'调查推理',camera:'近景平视',audience:'工作室美术评审'};
  const best=computeForgeReview({answers});
  const alternate=computeForgeReview({answers:{...answers,camera:'第三人称跟随'}});
  const row=(r,k)=>r.rows.find(x=>x.axis===k);
  assert.ok(row(best,'camera').fit>row(alternate,'camera').fit);
  assert.ok(row(best,'camera').reason.includes('调查推理'));
  const huge=computeForgeReview({answers:{direction:'开放世界',camera:'待定'}});
  assert.equal(huge.rows[0].feasibility,0);
});

test('suggested alternatives hold other choices fixed and show the same recomputed score', () => {
  const answers={direction:'开放世界',art:'待定',goal:'作品'};
  const r=computeForgeReview({answers});
  assert.ok(r.total<60 && r.suggestions.length>0 && r.suggestions.length<=3);
  for(const s of r.suggestions){
    assert.equal(s.axis,r.weakest);
    const revised=computeForgeReview({answers:{...answers,[s.axis]:s.choice}});
    assert.equal(s.projectedScore,revised.total);
    assert.equal(s.projectedTotal,revised.rows.find(row=>row.axis===s.axis).total);
    assert.ok(s.projectedScore>r.total && s.tradeoff);
  }
});

test('English mode names dimensions and evidence limits without inventing player data', () => {
  const r=computeForgeReview({answers:{direction:'A single courtroom mystery',gameplay:'Investigate'},resolvedLocale:'en'});
  assert.equal(r.rows[0].dimension,'World');
  assert.match(r.notice,/no user test/);
  assert.doesNotMatch(r.rows[1].reason,/undefined/);
});

test('review keeps camera proposals within the creator’s chosen play style', () => {
  for (const [direction,gameplay,view,cue] of [
    ['A side-scrolling platformer','Jump between moving platforms',/side view/i,/landing/i],
    ['A realistic Souls-like','Dodge and counterattack',/third-person/i,/windup/i]
  ]) {
    const answers={direction,gameplay,camera:'Camera direction still needs testing'};
    const review=computeForgeReview({answers,resolvedLocale:'en'});
    assert.equal(review.weakest,'camera');
    assert.ok(review.suggestions.length > 0);
    assert.ok(review.suggestions.every(suggestion=>view.test(suggestion.choice)));
    assert.match(review.nextStep,cue);
  }
});
