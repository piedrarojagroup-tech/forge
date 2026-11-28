import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyChatTurn, chatState } from '../integrations/forge-board/chat-state.mjs';

import { registerAssetSummary } from '../integrations/forge-board/publish-asset-summary.mjs';

const rail = {
  id:'rail', name:'木栏片', category:'reusable', status:'proposed', stage:'level',
  reason:'同一栏片可旋转围合', source:'布置讨论', uses:['院门侧栅','马厩隔栏']
};
const turn = (revision, requestId, fields = {}) => ({
  revision, requestId, action:'discuss', text:'保留现场记录', ...fields
});

test('legacy conversations start empty; a proposal can be revised or withdrawn without changing board decisions', async t => {
  const project = await mkdtemp(join(tmpdir(),'forge-summary-'));
  t.after(() => rm(project,{recursive:true,force:true}));
  const post = update => chatState('asset-inventory', update, project);
  const original = await post(null);
  assert.deepEqual(original.assetSummary, {revision:0,items:[]});
  const add = turn(0,'add',{assetSummaryPatch:{upsert:[rail]}});
  const added = await post(add);
  assert.deepEqual(added.assetSummary,{revision:1,items:[{...rail,contentLocale:'zh-Hans'}]});
  assert.deepEqual((await post(add)).assetSummary, added.assetSummary);
  const unrelated = await post(turn(1,'compare',{action:'compare'}));
  assert.deepEqual(unrelated.assetSummary,added.assetSummary);
  const revised = await post(turn(2,'reclassify',{assetSummaryPatch:{upsert:[{...rail,category:'focus',reason:'改为唯一证据的交互特写',uses:['马厩隔栏']}]}}));
  assert.equal(revised.assetSummary.items.length,1);
  assert.equal(revised.assetSummary.items[0].category,'focus');
  assert.equal(revised.assetSummary.items[0].status,'proposed');
  assert.equal(revised.assetSummary.revision,2);
  await assert.rejects(post(turn(2,'stale',{assetSummaryPatch:{remove:['rail']}})),/Revision changed/);
  assert.deepEqual((await post(null)).assetSummary,revised.assetSummary);
  const withdrawn = await post(turn(3,'withdraw',{assetSummaryPatch:{remove:['rail']}}));
  assert.deepEqual(withdrawn.assetSummary, {revision:3,items:[]});
  assert.deepEqual(withdrawn.nodes, original.nodes);
  assert.equal(withdrawn.languagePreference,original.languagePreference);
  assert.equal(withdrawn.boardId,original.boardId);
  assert.equal((await chatState('other',null,project)).assetSummary.items.length,0);
});

test('malformed whole-turn updates are rejected without modifying the source inventory', () => {
  const board = {boardId:'board',languagePreference:'auto',resolvedLocale:'en',nodes:[],options:[]};
  const legacy = applyChatTurn(board,turn(0,'open'));
  for (const patch of [
    {upsert:[{...rail,category:'other'}]}, {upsert:[{...rail,source:'  '}]},
    {upsert:[{...rail,uses:['马厩',' 马厩 ']}]}, {upsert:[rail],remove:['rail']}
  ]) {
    assert.throws(()=>applyChatTurn(legacy,turn(1,'invalid',{assetSummaryPatch:patch})));
    assert.deepEqual(legacy.assetSummary,{revision:0,items:[]});
  }
  const translated = applyChatTurn(legacy,turn(1,'lang',{assetSummaryPatch:{upsert:[{...rail,contentLocale:'zh-Hans'}]}}));
  assert.equal(translated.assetSummary.items[0].contentLocale,'zh-Hans');
  assert.equal(translated.resolvedLocale,'en');
});

test('an already registered canvas receives the latest projection and only relevant translations', async t => {
  const project = await mkdtemp(join(tmpdir(),'forge-summary-projection-'));
  t.after(() => rm(project,{recursive:true,force:true}));
  await chatState('asset-inventory',null,project);
  const assets = join(project,'canvas','threads','thread-asset-inventory-test','assets');
  await mkdir(assets,{recursive:true});
  await registerAssetSummary(project,'asset-inventory',assets);
  const snapshot = async () => JSON.parse(await readFile(join(assets,'FORGE-Asset-Summary.json'),'utf8'));
  assert.deepEqual((await snapshot()).items,[]);
  const add = turn(0,'project',{
    assetSummaryPatch:{upsert:[rail]},
    translations:{en:{'木栏片':'Fence panel','其他对话':'Other conversation'}}
  });
  await chatState('asset-inventory',add,project);
  const current = await snapshot();
  assert.equal(current.items[0].id,'rail');
  assert.equal(current.threadId,'asset-inventory');
  assert.deepEqual(current.translations.en,{'木栏片':'Fence panel'});
  assert.equal(current.messages,undefined);
  await chatState('asset-inventory',turn(1,'withdraw',{assetSummaryPatch:{remove:['rail']}}),project);
  assert.deepEqual((await snapshot()).items,[]);
});

test('external sourcing survives ordinary revisions; changing adoption requires listing and license evidence', () => {
  const board = {boardId:'board',nodes:[],options:[]};
  const sourcing = {provider:'Example',url:'https://example.org/assets/panel',license:null,licenseUrl:null,decision:'candidate'};
  const change = (board, item) => applyChatTurn(board,turn(board.revision || 0,String((board.revision || 0)+1),{assetSummaryPatch:{upsert:[item]}}));
  const candidate = change(board,{...rail,sourcing});
  assert.deepEqual(change(candidate,{...rail,category:'focus'}).assetSummary.items[0].sourcing,sourcing);
  for (const invalid of [{...sourcing,url:'javascript:alert(1)'},{...sourcing,decision:'adapt'},{...sourcing,licenseUrl:'file:///license.txt'}]) {
    assert.throws(()=>change(candidate,{...rail,sourcing:invalid}),/sourcing/);
  }
  const approved = {...sourcing,license:'CC0',licenseUrl:'https://example.org/terms',decision:'adopt'};
  assert.deepEqual(change(candidate,{...rail,sourcing:approved}).assetSummary.items[0].sourcing,approved);
  assert.equal(change(candidate,{...rail,sourcing:null}).assetSummary.items[0].sourcing,undefined);
});

test('a whole demo budget survives unrelated turns and its live projection follows selection and scope edits', async t => {
  const project = await mkdtemp(join(tmpdir(), 'forge-demo-budget-'));
  t.after(() => rm(project, {recursive:true, force:true}));
  await chatState('budget', null, project);
  const assets = join(project, 'canvas', 'threads', 'budget', 'assets');
  await mkdir(assets, {recursive:true});
  await registerAssetSummary(project, 'budget', assets);
  const snapshot = async () => JSON.parse(await readFile(join(assets, 'FORGE-Asset-Summary.json'), 'utf8'));
  const demoPlan = {
    routes:[{id:'A', name:'查证'}, {id:'B', name:'寻迹'}],
    items:[{id:'sheet', name:'车夫设定', kind:'2d', owner:'creator'},
      {id:'clue', name:'货带', kind:'prop', routes:['B']}],
    references:[{id:'workwear', name:'衣着实拍', targetIds:['sheet'], keywords:['车夫工作服']}]
  };
  const post = (revision, patch, extra) => chatState('budget', turn(revision, 'scope-' + revision, {
    assetSummaryPatch:patch, ...extra
  }), project);
  const initial = await post(0, {upsert:[rail], demoPlan}, {translations:{en:{'车夫设定':'Coachman sheet', '查证':'Verify'}}});
  const first = await snapshot();
  assert.equal(initial.assetSummary.demoPlan.contentLocale, 'zh-Hans');
  assert.deepEqual(first.translations.en, {'车夫设定':'Coachman sheet', '查证':'Verify'});
  assert.equal(first.budget.totals.personalByKind['2d'], 1);
  assert.equal(first.budget.byRoute[1].added.byKind.prop, 1);
  assert.deepEqual(first.budget.references[0].targetIds, ['sheet']);
  assert.equal((await post(1, {demoPlan:null})).assetSummary.revision, 1);
  assert.equal((await post(2, {})).assetSummary.revision, 1);
  const narrowed = await post(3, {demoPlan:{...demoPlan, selectedRoutes:['A']}});
  assert.equal((await snapshot()).budget.totals.byKind.prop, 0);
  await assert.rejects(post(4, {remove:['rail'], demoPlan:{...demoPlan, selectedRoutes:['Z']}}), /Unknown selected route/);
  assert.deepEqual((await chatState('budget', null, project)).assetSummary, narrowed.assetSummary);
  const cleared = await post(4, {demoPlan:{routes:[], items:[]}});
  assert.equal((await snapshot()).budget, undefined);
  assert.equal(cleared.assetSummary.items.length, 1);
  assert.equal(cleared.assetSummary.demoPlan, undefined);
});
