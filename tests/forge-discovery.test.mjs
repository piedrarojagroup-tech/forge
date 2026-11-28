import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { preparedForgeStep } from '../integrations/forge-board/prepared-flow.js';

const seed=JSON.parse(readFileSync(new URL('../integrations/forge-board/initial.json',import.meta.url),'utf8'));
function answer(board,selection) {
  const next=preparedForgeStep(board,selection);
  assert.ok(next, 'accepted '+selection+' at '+board.preparedStage);
  return {...board,...next};
}
function completedBrief() {
  return ['暗黑奇幻＋东方奇幻＋灾后废土','写实质感＋水墨留白','调查搭配战术','主视角加观察特写','暂时待定','游戏工作室','美术线索怎样引导一次选择']
    .reduce(answer,seed);
}
test('opening offers the original world directions and accepts a mixed starting choice',()=>{
  const pool=[...seed.options,...preparedForgeStep(seed,null).optionBatches.flat()].map(o=>o.label);
  for(const label of ['暗黑奇幻','东方奇幻','灾后废土','诡异悬疑'])assert.ok(pool.includes(label));
  const after=answer(seed,'东方奇幻＋灾后废土');
  assert.equal(after.preparedStage,'art');
  assert.match(after.question,/东方奇幻＋灾后废土/);
});
test('all seven choices precede a single confirmed brief and provisional screening',()=>{
  const b=completedBrief();
  assert.equal(b.preparedStage,'reviewBrief');assert.equal(b.review,null);
  assert.ok(b.briefSummary.includes('平台待定'));assert.ok(b.briefSummary.includes('游戏工作室'));
  assert.equal(preparedForgeStep(b,'再来几个'),null);
  const result=answer(b,'确认简报并评分');
  assert.equal(result.preparedStage,'result');assert.equal(result.review.rows.length,5);
  assert.ok(!result.review.rows.some(r=>r.axis==='platform'));
  assert.equal(result.decisionStage,null);
  assert.deepEqual(result.options.slice(0,3).map(option=>option.label),['关卡白盒','可玩原型','作品集切片']);
  assert.equal(answer(result,'提取三组关键词').preparedStage,'keywords');
  const sample=answer(answer(answer(result,'先做一个验证样本'),'空间白盒'),'第一次就指出目标和路线');
  assert.equal(sample.preparedStage,'complete');assert.equal(sample.answers.check,'第一次就指出目标和路线');
});
test('camera recommendation follows the primary player action',()=>{
  const state=answer(answer(seed,'东方奇幻'),'水墨');
  assert.equal(answer(state,'调查推理').options[0].label,'近景平视');
  assert.equal(answer(state,'小队战术').options[0].label,'45° 斜俯视');
  assert.equal(answer(state,'动作对抗').options[0].label,'第三人称跟随');
});
test('custom side-scrolling and Souls-like directions keep their own camera and brief',()=>{
  for (const [direction,art,gameplay,view] of [
    ['横向闯关','手绘动画','奔跑跳跃，跨过移动的平台','侧视'],
    ['写实魂系','写实质感','观察敌人起手，闪避后反击','第三人称跟随'],
    ['A 3D platformer','Low poly','Jump between moving platforms','第三人称跟随']
  ]) {
    const action = [direction,art].reduce(answer,seed);
    assert.ok(action.options.some(option=>option.label==='平台跳跃与闯关'));
    const camera = answer(action,gameplay);
    assert.equal(camera.options[0].label,view);
    const brief = [view,'电脑','目标玩家','一段可试玩关卡'].reduce(answer,camera);
    assert.equal(brief.answers.direction,direction);
    assert.equal(brief.answers.gameplay,gameplay);
    assert.equal(brief.answers.camera,view);
    assert.doesNotMatch(brief.briefSummary,/调查|线索/);
  }
});
test('a revision changes only its own answer and requires reconfirmation before rescoring',()=>{
  const previous=answer(completedBrief(),'确认简报并评分');
  const revised=answer(answer(answer(previous,'修改一个选择'),'游戏视角'),'45° 斜俯视');
  assert.equal(revised.preparedStage,'reviewBrief');assert.equal(revised.review,null);
  assert.equal(revised.replaceDecision,true);
  assert.deepEqual(revised.answers,{...previous.answers,camera:'45° 斜俯视'});
  assert.equal(answer(revised,'确认简报并评分').review.rows.find(r=>r.axis==='camera').choice,'45° 斜俯视');
});
test('legacy sample and custom brief answer are retained while missing discovery resumes',()=>{
  const values=['东方奇幻','水墨','小队战术','45° 斜俯视','空间白盒'];
  const legacy={...seed,preparedStage:'brief',nodes:values.map((text,i)=>({id:String(i),text}))};
  const next=answer(legacy,'在远处也能一眼找到两条路线');
  assert.equal(next.preparedStage,'platform');assert.equal(next.answers.deliverable,'空间白盒');
  assert.equal(next.answers.direction,'东方奇幻');assert.ok(next.answers.check.includes('两条路线'));
});
test('four mixed design decisions keep explicit ordered parts and propose a playable synthesis',()=>{
  let state={...seed};
  function combine(...parts) {
    const canonical=parts.join('＋');
    const next=preparedForgeStep(state,canonical,parts);
    state={...state,...next};
    assert.equal(next.answers[next.decisionStage],canonical);
    assert.deepEqual(next.answerParts[next.decisionStage],parts);
    assert.ok(next.creativeSynthesis.length>20);
    assert.ok(next.translations.en[next.creativeSynthesis]);
    assert.equal(next.synthesisByStage[next.decisionStage],next.creativeSynthesis);
  }
  combine('暗黑奇幻','东方奇幻','灾后废土');
  assert.match(state.creativeSynthesis,/井水/);
  combine('写实质感','水墨留白');assert.match(state.creativeSynthesis,/晕开的墨/);
  combine('调查推理','小队战术');assert.equal(state.options[0].label,'主视角加观察特写');
  combine('近景平视','45° 斜俯视');
  assert.match(state.creativeSynthesis,/用45° 斜俯视看抵达的路线/);
  for (const value of ['电脑','游戏工作室','美术线索怎样引导一次选择'])state=answer(state,value);
  assert.deepEqual(Object.keys(state.synthesisByStage),['direction','art','gameplay','camera']);
  assert.match(state.briefSummary,/可以用一条会改变小队路线的线索/);
  assert.match(state.briefSummary,/写实质感与水墨留白/);
  assert.doesNotMatch(state.briefSummary,/近景平视观察全局/);
  const review=answer(state,'确认简报并评分').review;
  assert.equal(review.rows.filter(row=>row.axis==='art').length,1);
  assert.equal(review.rows.find(row=>row.axis==='art').choice,'写实质感＋水墨留白');
  const changed=answer({...state,preparedStage:'art',revisingStage:'art'},'手绘动画');
  assert.deepEqual(changed.answerParts.art,['手绘动画']);
  assert.equal(changed.synthesisByStage.art,undefined);
  assert.deepEqual(changed.answerParts.gameplay,['调查推理','小队战术']);
  assert.doesNotMatch(changed.briefSummary,/水墨/);
});
test('custom text with punctuation stays verbatim unless separate choices were confirmed',()=>{
  const original='一个叫 A+B 的地方，路边的影子比行人慢半步';
  const state=answer(seed,original);
  assert.equal(state.answers.direction,original);
  assert.deepEqual(state.answerParts.direction,[original]);
  assert.equal(state.creativeSynthesis,'');
});
