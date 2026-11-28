import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, createBoardHandler } from '../integrations/forge-board/live-server.mjs';
import { nativeTurn } from '../integrations/forge-board/model.mjs';

const answer = {intent:'commit',decisionAxis:'direction',decisionText:'Urban mystery',confirmedAnswers:[],reply:'Good choice.',options:[],translations:[]};
async function fixture(t, generate = async () => answer) {
  const folder = await mkdtemp(join(tmpdir(), 'forge-live-'));
  t.after(() => rm(folder,{recursive:true,force:true}));
  const config = await prepare('test-thread',folder);
  const handle = createBoardHandler(config, generate);
  const origin = 'http://127.0.0.1:'+config.port;
  const headers = {host:'127.0.0.1:'+config.port, origin, 'content-type':'application/json'};
  const base = '/'+config.token+'/';
  async function request(method, pathname, body, custom = {}) {
    const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
      headers:{...headers,...custom},method,url:pathname
    });
    const res = {writeHead(status) {this.status=status;},end(data){this.body=data;}};
    await handle(req, res);
    try { res.result = JSON.parse(res.body); } catch { /* page is HTML */ }
    return res;
  }
  const input = {text:'Urban mystery',requestId:'first-turn',revision:0,action:'select',languagePreference:'auto',resolvedLocale:'en'};
  return {config, folder, base, request, input};
}

test('reloading uses durable state, rejects wrong origin/token, retries same ID only once',async t => {
  let calls=0;
  const {request,config,base,input,folder}=await fixture(t,async()=>{calls++;return answer;});
  assert.equal((await request('GET', '/wrong/state')).status,404);
  assert.equal((await request('GET',base+'state',undefined,{host:'unexpected'})).status,404);
  assert.equal((await request('POST',base+'turn',input,{origin:'http://example.test'})).status,403);
  const initial=(await request('GET',base+'state')).result.state;
  assert.equal(initial.transport,'codex-local');
  assert.equal(initial.revision,0);
  const posted=await request('POST',base+'turn',input);
  assert.equal(posted.status,200);
  assert.equal(posted.result.state.nodes[0].text,'Urban mystery');
  assert.equal(posted.result.state.messages[1].text,'Good choice.');
  assert.equal(posted.result.state.previousOptions[0].question,initial.question);
  assert.equal((await request('POST',base+'turn',input)).result.state.revision,1);
  assert.equal((await request('POST',base+'turn',{...input,requestId:'stale-turn'})).status,409);
  assert.equal(calls,1);
  const restarted=await prepare('test-thread',folder);
  assert.equal(restarted.token,config.token);
  assert.equal(JSON.parse(await readFile(restarted.stateFile)).revision,1);
  const html=await request('GET',base);
  assert.match(html.body,/"preparedStage":"art"/);
});

test('failed interpretations preserve prior state; repeated options and translations preserve decisions',async t=>{
  let result = {...answer,intent:'unknown'};
  const {base,request,input}=await fixture(t,async()=>result);
  assert.equal((await request('POST',base+'turn',input)).status,502);
  assert.equal((await request('GET',base+'state')).result.state.revision,0);
  result=answer;
  const more=await request('POST',base+'turn',{...input,action:'more'});
  assert.deepEqual(more.result.state.nodes,[]);
  result={...answer,translations:[{source:'Which camera?',value:'哪种镜头？'}]};
  const translated=await request('POST',base+'turn',{...input,action:'translate',revision:1,requestId:'translate-1',missing:['Which camera?'],resolvedLocale:'zh-Hans',languagePreference:'zh-Hans',preferenceChanged:true});
  assert.equal(translated.result.state.translations['zh-Hans']['Which camera?'],'哪种镜头？');
  assert.equal(translated.result.state.projectLanguagePreference,'zh-Hans');
  assert.equal(translated.result.state.messages.length,1);
});

test('the native runner sends the board and user input over stdin and returns structured JSON',async t=>{
  const {folder,input}=await fixture(t);
  const binary=join(folder,'fixture-codex');
  await writeFile(binary,`#!/usr/bin/env node
let body='';process.stdin.on('data',x=>body+=x);process.stdin.on('end',()=>{
if (!body.includes('Urban mystery') || !body.includes('First question') || !process.argv.includes('--output-schema'))process.exit(2);
const hasDesignMethod=body.includes('# Design purpose, scope and handoff');
if (hasDesignMethod !== body.includes('"action":"message"'))process.exit(3);
console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:JSON.stringify(${JSON.stringify(answer)})}}));
console.log(JSON.stringify({type:'turn.completed'}));});`, {mode:0o700});
  const previous=process.env.FORGE_CODEX_BIN;
  process.env.FORGE_CODEX_BIN=binary;
  t.after(()=>{if(previous===undefined)delete process.env.FORGE_CODEX_BIN;else process.env.FORGE_CODEX_BIN=previous;});
  assert.deepEqual(await nativeTurn(folder,{question:'First question'},input),answer);
  assert.deepEqual(await nativeTurn(folder,{question:'First question'},{...input,action:'message'}),answer);
});

async function runDiscovery(f, pick, getDefault = state => state.options[0].label) {
  let state = (await f.request('GET',f.base+'state')).result.state;
  for (const stage of ['direction','art','gameplay','camera','platform','audience','goal']) {
    const chosen = pick?.(stage,state) || getDefault(state);
    const res = await f.request('POST',f.base+'turn',{
      ...f.input,text:chosen,selection:chosen,requestId:'choose-'+stage,revision:state.revision
    });
    assert.equal(res.status,200);
    state=res.result.state;
    assert.ok(!state.review,'review waits for an explicitly confirmed brief');
  }
  assert.equal(state.preparedStage,'reviewBrief');
  return state;
}

test('a new game can choose Demo fidelity and open one validated layout and budget after retry',async t=>{
  const spec=JSON.parse(await readFile(new URL('../examples/demo-workflow/tide-gate.json',import.meta.url),'utf8'));
  const calls=[];
  let ready=false;
  const f=await fixture(t,async(project,state,input)=>{
    calls.push(input.action);
    if (input.action==='plan-demo') {
      assert.deepEqual(state.demoScope,{tier:'playable',label:'可玩原型'});
      return {...answer,reply:'水尺、分岔和手轮先用同一张方案图验证。',demoProduction:ready?spec:{}};
    }
    return {...answer,reply:'先验玩家读水尺后的选择。'};
  });
  let state=await runDiscovery(f,stage=>({direction:'现代',gameplay:'调查推理',camera:'45° 斜俯视',platform:'网页'}[stage]));
  async function select(label,requestId){
    const res=await f.request('POST',f.base+'turn',{...f.input,action:'select',selection:label,text:label,
      resolvedLocale:'zh-Hans',revision:state.revision,requestId});
    assert.equal(res.status,200,res.body);
    return res.result.state;
  }
  state=await select('确认简报并评分','scope-confirm-brief');
  assert.deepEqual(state.options.slice(0,3).map(option=>option.label),['关卡白盒','可玩原型','作品集切片']);
  state=await select('可玩原型','scope-playable');
  assert.equal(state.demoScope.tier,'playable');
  assert.equal(state.demoProduction,null);
  assert.equal((await f.request('GET',f.base+'demo-preview')).status,404);
  ready=true;
  state=await select('重新生成制作提案','scope-plan-retry');
  assert.deepEqual(calls,['assess','plan-demo','plan-demo']);
  assert.equal(state.demoProduction.status,'proposal');
  assert.equal(state.demoProduction.interactionCount,2);
  assert.equal(state.demoProduction.budget.byKind['2d'],1);
  assert.equal(state.demoProduction.budget.byKind['3d'],1);
  assert.equal(state.demoProduction.assetDecisions.skip[0].id,'boat');
  assert.ok(!state.demoProduction.activePlan.items.some(item=>item.id==='boat'));
  assert.deepEqual(state.demoProduction.references.map(ref=>ref.axis),['feeling','form','texture']);
  assert.ok(state.demoProduction.productionStages.find(stage=>stage.id==='runtime').methods.some(method=>method.engine==='web'));
  const preview=await f.request('GET',f.base+'demo-preview');
  assert.equal(preview.status,200,preview.body);
  assert.match(preview.body,/关卡白盒示意/);
  assert.match(preview.body,/水尺岔口/);
  assert.equal(state.assetSummary?.demoPlan,undefined);
  state=await select('确认制作提案','scope-accept');
  assert.equal(state.demoProduction.status,'accepted');
  assert.equal(state.assetSummary.demoPlan.items.length,3);
  assert.deepEqual(calls,['assess','plan-demo','plan-demo']);
});

test('full selection path asks the model once at confirmation and preserves score math through repairs',async t=>{
  const calls=[];
  let model={...answer,intent:'discuss',reply:'Validate the closest camera against the clue.'};
  const f=await fixture(t,async(project,state,input)=>{calls.push(input.action);return model;});
  let state=await runDiscovery(f,stage=>stage==='platform'?'暂时待定':null);
  assert.deepEqual(calls,[]);
  assert.equal(state.nodes.length,7);
  const post=async(text,action,extra={})=>{
    const input={...f.input,requestId:'board-turn-'+state.revision,revision:state.revision,text,action,...extra};
    const response=await f.request('POST',f.base+'turn',input);
    assert.equal(response.status,200);
    state=response.result.state;
    return input;
  };
  await post('What does the brief mean?','message');
  assert.equal(state.preparedStage,'reviewBrief');
  assert.equal(state.review,null);
  const confirm=await post('确认简报并评分','select',{selection:'确认简报并评分'});
  assert.equal(state.preparedStage,'result');
  assert.deepEqual(calls,['message','assess']);
  assert.equal(state.review.analysisStatus,'ready');
  assert.equal(state.review.analysis,model.reply);
  const rows=state.review.rows;
  assert.equal(rows.length,5,'pending platform is excluded and the audience & goal form one portfolio row');
  assert.ok(rows.every(r=>r.appeal+r.fit+r.feasibility===r.total));
  assert.equal(state.review.total,Math.round(rows.reduce((n,r)=>n+r.total,0)*100/rows.length)/10);
  assert.equal((await f.request('POST',f.base+'turn',confirm)).result.state.revision,state.revision);
  assert.deepEqual(calls,['message','assess']);
  const originalNodes=state.nodes.map(n=>n.id);
  model={...answer,intent:'edit',decisionAxis:'camera',decisionText:'眼平近景观察线索'};
  await post('Change only the camera to an eye-level close view.','edit',{nodeId:state.nodes.find(n=>n.stage==='camera').id});
  assert.equal(state.preparedStage,'reviewBrief');
  assert.equal(state.review,null);
  assert.deepEqual(state.nodes.map(n=>n.id),originalNodes);
  assert.equal(state.answers.camera,model.decisionText);
  await post('确认简报并评分','select',{selection:'确认简报并评分'});
  assert.equal(state.review.rows.find(r=>r.axis==='camera').choice,model.decisionText);
  assert.equal(calls.filter(a=>a==='assess').length,2);
});

test('when native interpretation is unavailable the confirmed rubric still appears and stays saved',async t=>{
  const f=await fixture(t,async()=>{throw new Error('offline');});
  const state=await runDiscovery(f);
  const res=await f.request('POST',f.base+'turn',{...f.input,action:'select',selection:'确认简报并评分',text:'确认简报并评分',revision:state.revision,requestId:'score-now'});
  assert.equal(res.status,200);
  assert.equal(res.result.state.review.analysisStatus,'unavailable');
  assert.equal(res.result.state.review.rows.length,6);
  assert.match(res.result.state.messages.at(-1).text,/currently unavailable/);
  assert.deepEqual((await f.request('GET',f.base+'state')).result.state.review,res.result.state.review);
});

test('one freeform choice can settle multiple axes and opens the first unresolved decision',async t=>{
  const f=await fixture(t,async()=>({...answer,decisionText:'小镇探案',confirmedAnswers:[{axis:'art',choice:'水墨'},{axis:'gameplay',choice:'调查证据'}]}));
  const res=await f.request('POST',f.base+'turn',{...f.input,action:'message',text:'我想用水墨画一个小镇探案游戏，玩家主要调查证据。'});
  assert.equal(res.status,200);
  assert.equal(res.result.state.preparedStage,'camera');
  assert.deepEqual(res.result.state.nodes.map(n=>n.stage),['direction','art','gameplay']);
  assert.deepEqual(res.result.state.answers,{direction:'小镇探案',art:'水墨',gameplay:'调查证据'});
});

test('one mixed commit across batches keeps every part and purpose on one node, even on retry',async t=>{
  const calls=[];
  const f=await fixture(t,async(project,state,input)=>{
    calls.push(input);
    return {...answer,reply:'The night courier follows a false delivery note into a moving observatory.',
      synthesisParts:[...input.selections].reverse().map(part=>({part,purpose:'Role for '+part}))};
  });
  let state=(await f.request('GET',f.base+'state')).result.state;
  const first=state.options[0].label;
  const more=await f.request('POST',f.base+'turn',{...f.input,text:'more',action:'more',requestId:'page-more'});
  state=more.result.state;
  assert.equal(calls.length,0);
  const parts=[first,state.options[0].label,'移动天文台'];
  const data={...f.input,action:'select',text:parts.join(' ＋ '),selections:parts,customSelections:[parts[2]],revision:state.revision,requestId:'mixed-choice'};
  const response=await f.request('POST',f.base+'turn',data);
  assert.equal(response.status,200);
  state=response.result.state;
  assert.equal(state.preparedStage,'art');
  assert.equal(state.nodes.length,1);
  assert.deepEqual(state.answerParts.direction,parts);
  assert.deepEqual(state.nodes[0].parts,parts);
  assert.deepEqual(state.modelSynthesis.direction.parts.map(r=>r.part),parts);
  assert.ok(parts.every(part=>state.messages.at(-1).text.includes('Role for '+part)));
  assert.equal((await f.request('POST',f.base+'turn',data)).result.state.revision,state.revision);
  assert.deepEqual(calls.map(call=>call.action),['synthesize']);
  assert.deepEqual(calls[0].selections,parts);
});

test('invalid multi-selection never advances; fallback synthesis survives native errors and editing reuses the node',async t=>{
  const f=await fixture(t,async(project,state,input)=>{
    if(input.action==='synthesize')throw new Error('offline');
    return {...answer,intent:'edit',decisionAxis:'direction',decisionText:'Only a small-town mystery',decisionParts:[]};
  });
  const initial=(await f.request('GET',f.base+'state')).result.state;
  const parts=initial.options.slice(0,2).map(o=>o.label);
  const commit={...f.input,action:'select',text:parts.join(' ＋ '),selections:parts};
  for(const bad of [[parts[0],parts[0]],[parts[0],'unoffered choice'],[]]) {
    assert.equal((await f.request('POST',f.base+'turn',{...commit,selections:bad})).status,422);
  }
  assert.equal((await f.request('GET',f.base+'state')).result.state.revision,0);
  const mixed=(await f.request('POST',f.base+'turn',commit)).result.state;
  assert.equal(mixed.nodes.length,1);
  assert.deepEqual(mixed.nodes[0].parts,parts);
  assert.ok(mixed.creativeSynthesis);
  assert.ok(mixed.messages.at(-1).text);
  const edited=(await f.request('POST',f.base+'turn',{...f.input,action:'edit',text:'Remove the other ideas',nodeId:mixed.nodes[0].id,revision:1,requestId:'edit-mixed'})).result.state;
  assert.equal(edited.nodes[0].id,mixed.nodes[0].id);
  assert.deepEqual(edited.nodes[0].parts,['Only a small-town mystery']);
  assert.equal(edited.nodes.length,1);
});

test('after cached directions, a generated batch repairs short or repeated results without advancing',async t=>{
  let calls=0;
  const f=await fixture(t,()=>{
    const start=calls++ ? 3 : 0;
    const count=start ? 10 : 4;
    return {...answer,intent:'more',options:Array.from({length:count},(_,i)=>({label:'方向'+(i+start),description:'本轮新的创意大类'}))};
  });
  const requestMore=(revision)=>f.request('POST',f.base+'turn',{...f.input,action:'more',text:'more',revision,requestId:'more-page-'+revision});
  const prepared=await requestMore(0);
  assert.equal(prepared.result.state.options.length,10);
  const result=await requestMore(1);
  assert.equal(calls,2);
  assert.equal(result.result.state.options.length,10);
  assert.equal(new Set(result.result.state.options.map(o=>o.label)).size,10);
  assert.equal(result.result.state.shownOptions.length,20);
  assert.equal(result.result.state.nodes.length,0);
});

test('asset discussion upserts, reclassifies and withdraws a stable item in durable board state', async t => {
  const item = {id:'corral',name:'马栏',category:'undecided',status:'proposed',stage:'level',
    reason:'待定',source:'院落讨论',uses:[],contentLocale:'zh-Hans'};
  let patch = {upsert:[item],remove:[]};
  const f = await fixture(t, async () => ({...answer,intent:'discuss',decisionText:'',assetSummaryPatch:patch}));
  async function post(revision,text) {
    const result = await f.request('POST', f.base+'turn', {...f.input,action:'message',text,
      resolvedLocale:'zh-Hans',requestId:'asset-turn-'+revision,revision});
    assert.equal(result.status,200);
    return result.result.state.assetSummary;
  }
  assert.deepEqual((await post(0,'先记一下马栏')).items,[item]);
  patch = {upsert:[{...item,category:'reusable',reason:'共用一种木栏',uses:['院门','马厩']}],remove:[]};
  assert.deepEqual((await post(1,'院门也用这段马栏')).items,patch.upsert);
  patch = {upsert:[],remove:['corral']};
  assert.deepEqual(await post(2,'这项撤掉'),{revision:3,items:[]});
  assert.deepEqual(JSON.parse(await readFile(f.config.stateFile)).assetSummary,{revision:3,items:[]});
});

test('creative conversation handles assets, decisions and more on the same thread and restores the game menu', async t => {
  const responses = [
    {workFocus:'assets',intent:'discuss',reply:'Group these by use.',options:[{label:'By use',description:'Group by purpose'}]},
    {workFocus:'assets',intent:'commit',decisionText:'By use',reply:'We will group by use.',options:[]},
    {workFocus:'thinking',intent:'discuss',reply:'Consider the audience.',options:[{label:'Portfolio',description:'Show the process'}]},
    {workFocus:'thinking',intent:'more',reply:'Another possibility.',options:[{label:'Exhibition',description:'Connect the works'}]},
    {workFocus:'game',intent:'discuss',reply:'Back to our previous decision.',options:[]}
  ];
  const {request,base,input}=await fixture(t,async()=>responses.shift());
  const before=(await request('GET',base+'state')).result.state;
  async function send(i, text, action='message') {
    const result=await request('POST',base+'turn',{...input,requestId:'focus-step-'+i,revision:i,text,action});
    assert.equal(result.status,200, result.body);
    return result.result.state;
  }
  let state=await send(0,'整理一下这些图');
  assert.equal(state.workFocus,'assets');
  assert.equal(state.question,'Asset planning');
  assert.equal(state.options[0].contentLocale,'en');
  state=await send(1,'By use','select');
  assert.equal(state.nodes[0].stage,'assets');
  state=await send(2,'I also want to compare ways to present the project');
  assert.equal(state.workFocus,'thinking');
  state=await send(3,'More','more');
  assert.equal(state.options[0].label,'Exhibition');
  state=await send(4,'Resume the game brief');
  assert.equal(state.workFocus,undefined);
  assert.equal(state.question,before.question);
  assert.deepEqual(state.options,before.options);
  assert.deepEqual(state.answers,before.answers);
  assert.equal(state.nodes.length,1);
  assert.equal(responses.length,0);
});
