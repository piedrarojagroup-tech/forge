import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';

const base = new URL('../integrations/forge-board/', import.meta.url);
const seed = JSON.parse(readFileSync(new URL('initial.json', base), 'utf8'));
import { renderBoard } from '../integrations/forge-board/render.mjs';
const template = await renderBoard(seed, {live:true});
const program = template.split('<script>')[1].split('</script>')[0];
const tick = () => new Promise(resolve => setImmediate(resolve));

class Element {
  constructor() {
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.classList = { toggle() {}, add() {}, remove() {} };
    this.options = [{}];
    this.value = '';
  }
  append(...elements) { this.children.push(...elements); }
  replaceChildren(...elements) { this.children = elements; }
  setAttribute(key, value) { this[key] = value; }
  addEventListener() {}
  focus() {}
}

function boot(state, { saved = new Map(), request, locale = 'zh-CN' } = {}) {
  const elements = new Map(), handoffs = [];
  function el(id) {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  }
  el('forge-state').textContent = JSON.stringify(state);
  const context = {
    document: {
      getElementById: el, createElement: () => new Element(), createElementNS: () => new Element(),
      querySelectorAll: () => [], addEventListener() {}, body: new Element()
    },
    navigator: { language: locale },
    location: { protocol: 'http:' },
    crypto: { randomUUID },
    localStorage: {getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value)},
    window: {openai: {sendFollowUpMessage: async item => handoffs.push(item)}},
    innerWidth: 900, innerHeight: 700, setTimeout: () => 0, clearTimeout() {},
    fetch: request ?? (() => { throw new Error('Inline mode must not issue network calls'); })
  };
  vm.runInNewContext(program, context);
  const submit = text => {
    el('input').value = text;
    el('composer').onsubmit({ preventDefault() {} });
  };
  const pick=async (index=0)=>{
    const button=el('choices').children[index];
    const multi=button.dataset.mixLabel!==undefined;
    await button.onclick();
    if(multi)await el('mix-confirm').onclick();
  };
  return {el, submit, handoffs, pick};
}

test('inline typed or clicked more changes choices in place, selection and reload restore the same path', async () => {
  const saved = new Map(), state = {...seed, boardId: 'creative-test'};
  const board = boot(state, { saved });
  board.submit('more');
  assert.ok(!seed.options.some(o=>o.label===board.el('choices').children[0].children[0].textContent));
  await board.el('more').onclick();
  const picked = board.el('choices').children[0].children[0].textContent;
  await board.pick();
  assert.match(board.el('question').textContent, /屏幕/);
  assert.equal(board.el('nodes').children[0].children[1].textContent, picked);
  const id = board.el('nodes').children[0].dataset.id;
  const reopened = boot(state, { saved });
  assert.equal(reopened.el('question').textContent, board.el('question').textContent);
  assert.equal(reopened.el('nodes').children[0].dataset.id, id);
  assert.equal(board.handoffs.length, 0);
  reopened.submit('Make the fish glow when it hears a ship.');
  assert.equal(reopened.handoffs.length, 0);
  assert.equal(reopened.el('mix-chips').children.length,1);
  assert.equal(reopened.el('nodes').children.length, 1);
  await reopened.el('mix-confirm').onclick();
  assert.equal(reopened.el('nodes').children.length, 2);
  assert.equal(reopened.el('nodes').children[1].children[1].textContent,'Make the fish glow when it hears a ship.');
  assert.equal(reopened.handoffs.length, 0);
});

test('inline language selection updates options without opening a host chat', () => {
  const board = boot({...seed, boardId: 'language-test'});
  board.el('language').value = 'en';
  board.el('language').onchange();
  assert.equal(board.el('choices').children[0].children[0].textContent, 'Sci-fi exploration');
  assert.equal(board.handoffs.length, 0);
});

test('live free text renders real returned reply, question and decisions on the same page', async () => {
  const state = {...seed, boardId: 'live-test', transport: 'codex-local', revision: 4};
  let release, received;
  const board = boot(state, { request: async (url, init) => {
    assert.equal(url, './turn');
    received = JSON.parse(init.body);
    await new Promise(resolve => { release = resolve; });
    return {ok: true, json: async () => ({state: {...state, revision: 5, question: 'Which lens?',
      messages: [{role:'assistant',text:'A wide lens would show the escape route.'}],
      nodes: [{id:'scene', parent:null, text:'Spaceport'}]}})};
  }});
  board.submit('How do I keep the exit in view?');
  board.el('input').value = 'A draft for the next turn';
  release();
  await tick();
  assert.equal(received.text, 'How do I keep the exit in view?');
  assert.equal(received.revision, 4);
  assert.equal(received.action, 'message');
  assert.equal(board.el('input').value, 'A draft for the next turn');
  assert.equal(board.el('reply').textContent, 'A wide lens would show the escape route.');
  assert.equal(board.el('question').textContent, 'Which lens?');
  assert.equal(board.el('nodes').children[0].dataset.id, 'scene');
  assert.equal(board.handoffs.length, 0);
});

test('retry after a lost live response reuses the same request ID and does not erase the draft', async () => {
  const state = {...seed, boardId:'retry', transport:'codex-local', revision:0};
  const ids = [];
  const board = boot(state, {request: async (url, init) => {
    ids.push(JSON.parse(init.body).requestId);
    if (ids.length === 1) throw new Error('lost response');
    return {ok:true, json:async()=>({state:{...state,revision:1}})};
  }});
  board.submit('One more');
  await tick();
  assert.equal(board.el('input').value, 'One more');
  board.submit('One more');
  await tick();
  assert.equal(ids.length, 2);assert.equal(ids[0], ids[1]);
  assert.equal(board.el('input').value, '');
});

test('live stale revision reloads the current state without resubmitting the old choice', async () => {
  const state = {...seed, boardId:'conflict', transport:'codex-local', revision:0};
  const calls=[];
  const board=boot(state,{request:async url=>{
    calls.push(url);
    if(url==='./turn')return {status:409,ok:false};
    return {ok:true,json:async()=>({state:{...state,revision:2,question:'A newer question'}})};
  }});
  await board.pick(1);
  assert.deepEqual(calls,['./turn','./state']);
  assert.equal(board.el('question').textContent,'A newer question');
  assert.equal(board.handoffs.length,0);
});

test('questions stay uncommitted and all previous options remain selectable when prepared batches end', async () => {
  const board=boot({...seed,boardId:'browse'});
  board.submit('Which world is easier to draw?');
  assert.equal(board.el('nodes').children.length,0);
  assert.equal(board.el('pending').hidden,true);
  const seen=new Set(seed.options.map(o=>o.label));
  for(let i=0;!board.el('more').hidden && i<10;i++){
    await board.el('more').onclick();
    for(const option of board.el('choices').children)seen.add(option.children[0].textContent);
  }
  assert.ok(seen.size>seed.options.length);
  assert.equal(board.el('choices').children.length,seen.size);
  assert.equal(board.el('more').hidden,true);
  await board.pick();
  assert.equal(board.el('nodes').children[0].children[1].textContent,seed.options[0].label);
  assert.equal(board.handoffs.length,0);
});

test('confirming a brief reveals the score table; editing one answer retains the node ID and refreshes the review', async () => {
  const board=boot({...seed,boardId:'score'});
  const choose=async label=>{
    const button=board.el('choices').children.find(button=>button.children[0].textContent===label);
    assert.ok(button,'expected '+label);
    await button.onclick();
  };
  for(let i=0;i<7;i++)await board.pick();
  assert.equal(board.el('nodes').children.length,7);
  assert.equal(board.el('review').hidden,false);
  assert.equal(board.el('review').children[0].textContent,'项目简报');
  await choose('确认简报并评分');
  assert.equal(board.el('review').children[0].textContent,'项目评估');
  const table=board.el('review').children.find(el=>el.id==='review-scroll').children[0];
  assert.ok(table.children[1].children.length>=2);
  const first=board.el('nodes').children[0];
  const id=first.dataset.id;
  first.children[0].children[1].onclick();
  board.submit('森林里的移动图书馆');
  assert.equal(board.el('pending').hidden,false);
  board.el('confirm-answer').onclick();
  assert.equal(board.el('nodes').children[0].dataset.id,id);
  assert.equal(board.el('nodes').children.length,7);
  assert.equal(board.el('nodes').children[0].children[1].textContent,'森林里的移动图书馆');
  assert.equal(board.el('review').children[0].textContent,'项目简报');
  assert.match(board.el('review').children[1].textContent,/森林里的移动图书馆/);
  await choose('确认简报并评分');
  assert.equal(board.el('review').children[0].textContent,'项目评估');
  assert.equal(board.handoffs.length,0);
});

test('a live score response renders the supplied assessment and evidence above the next choice',async()=>{
  const state={...seed,boardId:'live-score',transport:'codex-local',revision:3};
  const review={summary:'A visible route',total:80,notice:'Virtual screening',weakest:'camera',nextStep:'Try a close view',
    rows:[{axis:'camera',dimension:'Camera',choice:'Frontal',appeal:3,fit:3,feasibility:2,total:8,reason:'shows the gate',confidence:'low'}]};
  const board=boot(state,{request:async()=>({ok:true,json:async()=>({state:{...state,review,revision:4}})})});
  await board.pick();
  assert.ok(board.el('review').children.some(el=>el.textContent==='A visible route'));
  assert.ok(board.el('review').children.some(el=>el.textContent==='Virtual screening'));
  assert.ok(board.el('review').children.some(el=>el.id==='review-scroll'));
});

test('multi-select keeps earlier and custom chips across batches and reload, confirms one decision, and explains the combination',async()=>{
  const state={...seed,boardId:'mix-reload'},saved=new Map(),board=boot(state,{saved});
  const first=board.el('choices').children[0], original=first.children[0].textContent;
  first.onclick();
  assert.equal(first['aria-pressed'],'true');
  await board.el('more').onclick();
  const second=board.el('choices').children[0].children[0].textContent;
  board.el('choices').children[0].onclick();
  board.el('mix-input').value='自由设定';
  board.el('mix-input').onkeydown({key:'Enter',preventDefault(){}});
  assert.equal(board.el('nodes').children.length,0);
  assert.equal(board.el('mix-chips').children.length,3);
  const resumed=boot(state,{saved});
  assert.deepEqual(resumed.el('mix-chips').children.map(c=>c.textContent),[original+' ×',second+' ×','自由设定 ×']);
  resumed.el('mix-chips').children[1].onclick();
  assert.equal(resumed.el('choices').children[0]['aria-pressed'],'false');
  await resumed.el('mix-confirm').onclick();
  assert.equal(resumed.el('nodes').children.length,1);
  assert.equal(resumed.el('nodes').children[0].children[1].textContent,original+' ＋ 自由设定');
  assert.equal(resumed.el('mix-chips').children.length,0);
  assert.equal(resumed.el('synthesis').hidden,false);
  assert.ok(resumed.el('synthesis').textContent.includes(original) || resumed.el('synthesis').textContent.includes('自由设定'));
  assert.match(resumed.el('question').textContent,/屏幕/);
  const again=boot(state,{saved});
  assert.equal(again.el('nodes').children[0].dataset.id,resumed.el('nodes').children[0].dataset.id);
  assert.equal(again.el('mix-chips').children.length,0);
});

test('a live creative combination makes exactly one request on confirmation; earlier toggles, custom additions and removals stay local',async()=>{
  const liveState={...seed,boardId:'live-mix',transport:'codex-local',revision:3};
  const calls=[];
  const board=boot(liveState,{locale:'en-US',request:async(_,init)=>{
    calls.push(JSON.parse(init.body));
    return {ok:true,json:async()=>({state:{...liveState,revision:4,preparedStage:'art',question:'Art?',answers:{direction:'mixed'},options:[],nodes:[{id:'mix',stage:'direction',text:'mixed'}]}})};
  }});
  board.el('choices').children[0].onclick(); board.el('choices').children[1].onclick();
  board.el('choices').children[1].onclick();
  board.el('mix-input').value='Time loop';board.el('mix-add').onclick();
  assert.equal(calls.length,0);
  assert.equal(board.el('mix-confirm').textContent,'Confirm choices (2)');
  await board.el('mix-confirm').onclick();
  assert.equal(calls.length,1);
  assert.equal(calls[0].action,'select');
  assert.deepEqual(calls[0].selections,[seed.options[0].label,'Time loop']);
  assert.deepEqual(calls[0].customSelections,['Time loop']);
  assert.equal(board.el('mix-chips').children.length,0);
});

test('opening and more give ten broad choices; typed letters and next commit the displayed combination',async()=>{
  const actualSeed=JSON.parse(readFileSync(new URL('theme-menu.json',base),'utf8'));
  const board=boot({...actualSeed,boardId:'ten-choices'});
  assert.equal(board.el('question').textContent,'你想做一个什么样的游戏？');
  assert.equal(board.el('choices').children.length,10);
  board.submit('a, c');
  assert.equal(board.el('nodes').children.length,0);
  board.submit('more');
  assert.equal(board.el('choices').children.length,10);
  assert.equal(board.el('choices').children[0].children[0].dataset.optionLetter,'A');
  board.submit('A');
  board.submit('next');
  await tick();
  assert.equal(board.el('nodes').children.length,1);
  assert.equal(board.el('nodes').children[0].children[1].textContent,'暗黑奇幻 ＋ 赛博朋克 ＋ 西部');
  assert.match(board.el('question').textContent,/屏幕/);
});

test('free-form asset intent reaches the agent from the live game opening', async () => {
  const state={...seed,boardId:'focus',transport:'codex-local',revision:0};
  let posted;
  const board=boot(state,{request:async(url,init)=>{
    posted=JSON.parse(init.body);
    return {ok:true,json:async()=>({state:{...state,revision:1,workFocus:'assets',question:'统筹项目资产',options:[]}})};
  }});
  board.submit('我手里有一批图片，想按用途整理它们');
  await tick();
  assert.equal(posted.action,'message');
  assert.equal(board.el('question').textContent,'统筹项目资产');
});
