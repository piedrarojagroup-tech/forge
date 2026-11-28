import test from 'node:test';
import assert from 'node:assert/strict';
import { handoff, placeLevelStudy } from '../integrations/forge-board/native-handoff.mjs';
import { boardLocale, readProjectLanguage } from '../integrations/forge-board/language.mjs';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const board = {boardId:'b',threadId:'t',languagePreference:'auto',resolvedLocale:'zh-Hans',briefConfirmed:true,
  confirmedBrief:'山城里追查失踪记录。', nodes:[
    {id:'first',stage:'direction',text:'怪兽生态＋都市怪谈',parent:null},
    {id:'second',stage:'art',text:'黑暗奇幻',parent:'first'}]};
const scratch = {id:'prior',x:150,y:80,width:300,height:55,type:'text',text:'手写草稿'};
const canvas = {version:1,title:'我的画布',selection:'prior',viewport:{x:10,y:12,zoom:0.7},objects:[scratch]};

test('initial project English takes precedence in the native brief without changing source decisions', async t => {
  const settings = await mkdtemp(join(tmpdir(),'forge-language-'));
  t.after(()=>rm(settings,{recursive:true,force:true}));
  assert.equal(boardLocale(board,await readProjectLanguage(settings)),'zh-Hans');
  assert.equal(boardLocale({languagePreference:'auto',hostLocaleHint:'en-US',contentLocale:'zh-Hans'}),'en');
  await writeFile(join(settings,'language.json'),JSON.stringify({languagePreference:'en'}));
  const preference = await readProjectLanguage(settings);
  const source = {...board,languagePreference:preference,nodes:[
    {...board.nodes[0],parts:['怪兽生态','都市怪谈']},board.nodes[1]
  ], translations:{en:{
    '山城里追查失踪记录。':'Investigate missing records in a mountain city.',
    '怪兽生态':'Creature ecology','都市怪谈':'Urban mystery','黑暗奇幻':'Dark fantasy'
  }}};
  const {state} = handoff(source,canvas);
  assert.equal(boardLocale(board,preference),'en');
  assert.equal(state.objects.find(o=>o.forgeStage==='brief').text,'Creative brief\nInvestigate missing records in a mountain city.');
  assert.equal(state.objects.find(o=>o.id==='first').text,'World\nCreature ecology + Urban mystery');
  assert.equal(state.objects.find(o=>o.id==='second').text,'Art direction\nDark fantasy');
  assert.equal(source.nodes[0].text,'怪兽生态＋都市怪谈');
  assert.equal(state.objects[0].text,'手写草稿');
});

test('only confirmed briefs create scoped, editable native route objects', () => {
  assert.throws(()=>handoff({...board,briefConfirmed:false},canvas),/Confirm/);
  const {state} = handoff(board,canvas);
  assert.equal(state.objects[0],scratch);
  assert.equal(state.selection,'prior');
  assert.equal(state.title,'我的画布');
  assert.equal(state.objects.find(o=>o.id==='first').text,'世界观\n怪兽生态＋都市怪谈');
  const link=state.objects.find(o=>o.forgeFrom==='first' && o.forgeTo==='second');
  assert.equal(link.type,'annotation');
  assert.ok(link.tipY>link.labelY);
  const brief = state.objects.find(o=>o.forgeStage==='brief');
  assert.ok(brief.x>450);
  assert.equal(brief.x*state.viewport.zoom+state.viewport.x,32);
  assert.equal(handoff(board,state).write,false);
});

test('chat revisions preserve native edits, moves, deletions and saved viewport', () => {
  const {state} = handoff(board,canvas);
  const first = state.objects.find(o=>o.id==='first');
  first.x += 60;
  first.text = '我的批注';
  state.objects = state.objects.filter(o=>o.id!=='second');
  const next = handoff({...board,confirmedBrief:'修订后的山城。',nodes:board.nodes.map(n=>({...n,text:n.text+'新版'}))},state).state;
  assert.equal(next.objects.find(o=>o.id==='first').text,'我的批注');
  assert.equal(next.objects.find(o=>o.id==='first').x,first.x);
  assert.ok(!next.objects.some(o=>o.id==='second' || o.forgeTo==='second'));
  assert.equal(next.viewport,state.viewport);
  assert.equal(next.objects.find(o=>o.forgeStage==='brief').text,'创意简报\n修订后的山城。');
  assert.throws(()=>handoff({...board,boardId:'other'},state),/another/);
});

test('canonical long text survives native editor field bounds', () => {
  const confirmedBrief='图🌲'.repeat(1600);
  const {state} = handoff({...board,confirmedBrief},canvas);
  const pieces=state.objects.filter(o=>o.forgeStage==='brief');
  assert.ok(pieces.every(o=>o.text.length<=2000));
  assert.equal(pieces.map(o=>o.text.replace(/^创意简报\n/,'')).join(''),confirmedBrief);
});

test('shortening a brief removes obsolete continuations except locally edited ones', () => {
  const {state}=handoff({...board,confirmedBrief:'字'.repeat(4500)},canvas);
  const continuations=state.objects.filter(o=>o.id.startsWith('forge-brief-b-part-'));
  assert.equal(continuations.length,2);
  continuations[0].text='画布上补充的展陈计划';
  const updated=handoff(board,state).state;
  assert.equal(updated.objects.find(o=>o.id===continuations[0].id).text,continuations[0].text);
  assert.equal(updated.objects.find(o=>o.id===continuations[1].id),undefined);
});

test('a level study stays on the current board and updates prompts without replacing creator edits', () => {
  const native = handoff(board,canvas).state;
  const picture = {id:'artwork',type:'image',naturalWidth:900,naturalHeight:600,x:0,y:0,width:300,height:200};
  native.objects.push(picture);
  const prompt = {title:'驿站',question:'在哪里？',options:['A 入口','B 侧门'],hint:'在对话中回复。',contentLocale:'zh-Hans'};
  const draft = placeLevelStudy(board,native,picture.id,prompt).state;
  assert.equal(draft.selection,picture.id);
  assert.equal(placeLevelStudy(board,draft,picture.id,prompt).write,false);
  assert.throws(()=>placeLevelStudy({...board,boardId:'other'},draft,picture.id,prompt),/board/);
  const choice = draft.objects.find(o=>o.text==='A 入口');
  choice.text='A 我写的入口'; choice.x+=40;
  const revised = placeLevelStudy(board,draft,picture.id,{...prompt,question:'从哪看见？',options:['A 大门','B 屋后']}).state;
  assert.equal(revised.objects.find(o=>o.id===choice.id).text,choice.text);
  assert.equal(revised.objects.find(o=>o.id===choice.id).x,choice.x);
  assert.ok(revised.objects.some(o=>o.text==='B 屋后'));
  assert.ok(revised.objects.some(o=>o.text==='从哪看见？'));
  assert.equal(revised.viewport,draft.viewport);
});
