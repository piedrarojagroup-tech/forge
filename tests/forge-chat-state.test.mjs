import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyChatTurn, chatState } from '../integrations/forge-board/chat-state.mjs';

test('native chat scopes, proposes and explicitly accepts the same production plan',async()=>{
  const sample=JSON.parse(await readFile(new URL('../examples/demo-workflow/tide-gate.json',import.meta.url),'utf8'));
  let board={boardId:'native-demo',threadId:'native-demo',preparedStage:'result',briefConfirmed:true,review:{suggestions:[]},answers:{},nodes:[],revision:0};
  const turn=(action,extra={})=>({action,text:'当前选择',requestId:'native-'+board.revision,revision:board.revision,resolvedLocale:'zh-Hans',...extra});
  assert.throws(()=>applyChatTurn(board,turn('planDemo',{demoProduction:sample})),/Select Demo fidelity/);
  board=applyChatTurn(board,turn('setDemoScope',{scopeLabel:'关卡白盒'}));
  board=applyChatTurn(board,turn('planDemo',{demoProduction:sample}));
  assert.equal(board.demoProduction.status,'proposal');
  assert.equal(board.demoProduction.handoff.status,'preview-only');
  assert.ok(!board.demoProduction.productionStages.some(stage=>stage.id==='runtime'));
  board=applyChatTurn(board,turn('acceptDemoPlan'));
  assert.equal(board.demoProduction.status,'accepted');
  assert.equal(board.assetSummary.demoPlan.items.length,3);
});

test('chat keeps a multi-selection draft across new options, a discussion and an edit', async t => {
  const root = await mkdtemp(join(tmpdir(),'forge-chat-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const thread = 'chat-test';
  let state = await chatState(thread,null,root);
  async function post(action,input) {
    const turn = {action,text:'用户原话',revision:state.revision,requestId:'turn-'+state.revision,resolvedLocale:'zh-Hans',...input};
    state = await chatState(thread,turn,root);
    return turn;
  }
  await post('draft',{parts:['原始设想']});
  const freshOptions=Array.from({length:10},(_,i)=>({label:'新方向'+i,description:'另一个方向'}));
  await assert.rejects(post('more',{options:freshOptions.slice(0,4)}),/ten distinct/);
  await post('more',{options:freshOptions});
  await post('compare',{reply:'两种方向可以组合。'});
  assert.deepEqual(state.draftParts.direction,['原始设想']);
  assert.equal(state.nodes.length,0);
  await post('commit',{parts:['原始设想','新方向0']});
  const firstId=state.nodes[0].id;
  await post('edit',{axis:'direction',parts:['保留原文 New World']});
  assert.equal(state.nodes[0].id,firstId);
  assert.equal(state.nodes[0].text,'保留原文 New World');
  for(const stage of ['art','gameplay','camera','platform','audience','goal']) {
    assert.equal(state.preparedStage,stage);
    await post('commit',{parts:[stage],...(stage==='goal' && {briefSummary:'创作者看过的简报'})});
  }
  assert.equal(state.preparedStage,'reviewBrief');
  const last = await post('confirmBrief',{});
  assert.equal(state.confirmedBrief,'创作者看过的简报');
  assert.equal(state.briefConfirmed,true);
  assert.ok(state.review);
  assert.equal((await chatState(thread,last,root)).revision,state.revision);
  assert.equal(state.messages[0].text,'用户原话');
  await post('edit',{axis:'art',parts:['另一种艺术风格']});
  assert.equal(state.briefConfirmed,false);
  assert.equal(state.confirmedBrief,null);
  assert.equal(state.boardId,thread);
  assert.equal(state.languagePreference,'auto');
  assert.equal(state.nodes[1].parent,firstId);
  await assert.rejects(()=>chatState(thread,{...last,requestId:'stale'},root),/Revision changed/);
});

test('chat stores the canonical host prompt and its current translations separately',()=>{
  const original={boardId:'x',languagePreference:'auto',contentLocale:'zh-Hans',nodes:[],options:[],question:'旧问题',translations:{en:{旧问题:'Previous'}}};
  const next=applyChatTurn(original,{action:'discuss',revision:0,requestId:'english-turn',resolvedLocale:'en',text:'more?',reply:'Let’s explore.',question:'What feels alive?',translations:{'zh-Hans':{'What feels alive?':'什么让你感觉有生命力？'}}});
  assert.equal(next.contentLocale,'en');
  assert.equal(next.messages.at(-1).contentLocale,'en');
  assert.equal(next.translations['zh-Hans'][next.question],'什么让你感觉有生命力？');
  assert.equal(next.translations.en['旧问题'],'Previous');
  assert.throws(()=>applyChatTurn(original,{action:'confirmBrief',text:'确认',revision:0,requestId:'early'}),/previously presented/);
});

test('native chat can record creative thinking and edit a stable decision without changing game answers', () => {
  const base={boardId:'partner',nodes:[],options:[],question:'游戏方向',languagePreference:'auto',
    preparedStage:'art',answers:{direction:'西部'},revision:0};
  const first=applyChatTurn(base,{requestId:'one',text:'先按媒介整理',revision:0,workFocus:'assets',action:'commit',
    decisionText:'先按媒介整理',resolvedLocale:'zh-Hans',reply:'先按媒介整理现有材料。'});
  const revised=applyChatTurn(first,{requestId:'two',text:'改按用途整理',revision:1,action:'edit',nodeId:first.nodes[0].id,
    decisionText:'改按用途整理'});
  assert.equal(revised.nodes[0].id,first.nodes[0].id);
  assert.equal(revised.nodes[0].text,'改按用途整理');
  const resumed=applyChatTurn(revised,{requestId:'three',text:'回到游戏',revision:2,workFocus:'game',action:'discuss'});
  assert.equal(resumed.preparedStage,'art');
  assert.deepEqual(resumed.answers,base.answers);
  assert.equal(resumed.question,base.question);
});

test('chat-first discovery starts with an empty project and resumes the next question', async t => {
  const root = await mkdtemp(join(tmpdir(), 'forge-chat-first-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const thread = 'fresh-chat';
  let state = await chatState(thread, undefined, root, 'chat-first.json');
  assert.equal(state.preparedStage, 'genre');
  assert.equal(state.options.length, 10);
  assert.deepEqual(state.nodes, []);
  assert.deepEqual(state.messages, []);
  for (const [stage, next, choice] of [
    ['genre', 'art', '调查推理'],
    ['art', 'gameplay', '像素美术'],
    ['gameplay', 'direction', '调查推理'],
    ['direction', 'camera', '奇幻生活'],
    ['camera', 'platform', '侧视']
  ]) {
    assert.equal(state.preparedStage, stage);
    state = await chatState(thread, {
      action: 'commit', text: choice, revision: state.revision,
      requestId: 'confirm-' + stage, resolvedLocale: 'zh-Hans', parts: [choice]
    }, root);
    assert.equal(state.preparedStage, next);
  }
  const resumed = await chatState(thread, undefined, root, 'chat-first.json');
  assert.equal(resumed.preparedStage, 'platform');
  assert.deepEqual(resumed.nodes, state.nodes);
  assert.equal(resumed.answers.genre, '调查推理');
});

test('canvas choice persists without advancing discovery or opening a board', async t => {
  const root = await mkdtemp(join(tmpdir(), 'forge-canvas-choice-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const thread = 'canvas-choice';
  const original = await chatState(thread, undefined, root, 'chat-first.json');
  const choose = (previous, provider, other = {}) => ({
    action: 'chooseCanvas', provider, revision: previous.revision,
    requestId: 'choice-' + previous.revision, text: '选择画布', ...other
  });
  const pending = await chatState(thread, choose(original, 'miro'), root);
  assert.deepEqual(pending.canvasPreference, { provider: 'miro' });
  await assert.rejects(chatState(thread, choose(pending, 'miro', { boardUrl: 'https://miro.com.other.test/app/board/example/' }), root), /Miro board URL/);
  const miro = await chatState(thread, choose(pending, 'miro', { boardUrl: 'https://miro.com/app/board/example=/?share_link_id=123' }), root);
  assert.deepEqual(miro.canvasPreference, { provider: 'miro', url: 'https://miro.com/app/board/example=/' });
  const resumed = await chatState(thread, undefined, root);
  assert.equal(resumed.preparedStage, original.preparedStage);
  assert.deepEqual(resumed.nodes, original.nodes);
  assert.deepEqual(resumed.canvasPreference, miro.canvasPreference);
  const chat = await chatState(thread, choose(resumed, 'chat'), root);
  assert.deepEqual(chat.canvasPreference, { provider: 'chat' });
  const canvas = await chatState(thread, choose(chat, 'open-canvas'), root);
  assert.deepEqual(canvas.canvasPreference, { provider: 'open-canvas' });
  assert.equal(canvas.question, original.question);
});
