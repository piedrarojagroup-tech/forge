import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto, createHash } from 'node:crypto';

const html=await fs.readFile(new URL('../apps/web/index.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const cardId='CARD-176000000000001';
const intakeId='00000000-0000-4000-8000-000000000001';
const otherId='00000000-0000-4000-8000-000000000002';
const digest=value=>createHash('sha256').update(value).digest('hex');
const samplePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfaoAAAAASUVORK5CYII=','base64');
function fixture(image=false){
  const intake={id:intakeId,revision:1,idea:'Choose a route',image:image?{filename:'sketch.png',mime:'image/png',bytes:samplePng.length,sha256:digest(samplePng)}:null,created_at:'2026-11-25T00:00:00Z'};
  const card={card_id:cardId,revision:3,status:'approved',approval:{revision:3,reviewed_revision:2},selected_option:'proxy',approved_option:'proxy',intake_id:intakeId,input_versions:[{id:intakeId,revision:1}],intent:'Build the route selector',player_value:'Two choices',gdd_text:'One route at a time',acceptance:['Reset works'],constraints:{new_paid_spend:0},allowed_outputs:[`production/${cardId}/`],source_hash:digest(JSON.stringify({idea:intake.idea,revision:1,image:intake.image}))};
  return {intake,card,blob:image?new Blob([samplePng],{type:'image/png'}):null};
}
// Execute the actual inline browser controller in a deterministic DOM/transport
// harness. This tests handlers and download bytes, not native browser behavior.
async function harness(data,{fileMode=true}={}){
  const elements=new Map(),downloads=[],objects=new Map(),calls=[];
  class Element{
    constructor(tag='div',text='',value=''){this.tagName=tag;this.textContent=text;this.value=value;this.disabled=false;this.children=[];this.events={};this.style={};this.dataset={};this.files=[];this.classList={add(){},remove(){},toggle(){}}}
    append(...children){this.children.push(...children)}
    replaceChildren(...children){this.children=children;if(this.tagName==='select')this.value=children[0]?.value??''}
    addEventListener(type,fn){this.events[type]=fn}
    focus(){}
    click(){if(this.tagName==='a')downloads.push({name:this.download,blob:objects.get(this.href)});else if(!this.disabled)return this.onclick?.()}
  }
  const get=id=>{if(!elements.has(id))elements.set(id,new Element(id==='cardSource'?'select':'div'));return elements.get(id)};
  class BrowserURL extends URL{static createObjectURL(blob){const id=`blob:test/${objects.size}`;objects.set(id,blob);return id}static revokeObjectURL(id){objects.delete(id)}}
  class Reader{readAsDataURL(blob){blob.arrayBuffer().then(buffer=>{this.result=`data:${blob.type};base64,${Buffer.from(buffer).toString('base64')}`;this.onload()}).catch(()=>this.onerror())}}
  const store={
    account:{connected:false,sharing:false}, cards:[data.card],intakes:[data.intake,{id:otherId,idea:'Another idea',created_at:'2026-11-25T00:00:00Z',revision:1}],blob:data.blob,
    async request(route,payload){calls.push({route,payload});let result;
      if(route==='/api/status')result={account:store.account,intakes:store.intakes};
      else if(route==='/api/cards'&&!payload){result={cards:store.cards};if(store.onCards)result=store.onCards(result)||result}
      else if(route.startsWith('/api/cards/history?'))result=store.history;
      else if(route.startsWith('/api/intake?'))result={intake:store.intakes.find(i=>route.endsWith(i.id))};
      else if(route==='/api/studio')result={};
      else if(route==='/api/evidence')result={records:[]};
      else if(route==='/api/login')result={account:store.account};
      else throw Error('Unexpected route '+route);
      return structuredClone(result);
    },async image(){return store.blob}
  };
  const context=vm.createContext({document:{body:new Element('body'),getElementById:get,createElement:tag=>new Element(tag),querySelectorAll:()=>[],dispatchEvent(){}},CustomEvent:class{},Option:class extends Element{constructor(text,value){super('option',text,value)}},location:{protocol:fileMode?'file:':'http:'},window:{forgeBrowserStore:store},crypto:webcrypto,Blob,URL:BrowserURL,FileReader:Reader,TextEncoder,console,setTimeout:()=>0,clearTimeout(){},fetch:async(route,opts)=>({ok:true,async json(){return store.request(route,opts.body?JSON.parse(opts.body):undefined)},async blob(){return store.blob}})});
  vm.runInContext(script,context);await new Promise(resolve=>setImmediate(resolve));
  const run=code=>vm.runInContext(code,context);
  const render=card=>{context.testCard=structuredClone(card);run('renderCard(testCard)')};
  return {get,run,render,store,downloads,calls};
}

test('approved card downloads exact source and sketch bytes with no execution claim',async()=>{
  const data=fixture(true),h=await harness(data);h.render(data.card);
  assert.equal(h.get('exportTask').disabled,false);
  await h.get('exportTask').click();
  assert.equal(h.downloads.length,1);
  assert.equal(h.downloads[0].name,`${cardId}-r3-codex.json`);
  const bundle=JSON.parse(await h.downloads[0].blob.text());
  assert.equal(bundle.format,'FORGE-production-handoff');
  assert.deepEqual(bundle.card,data.card);
  assert.equal(bundle.source.sketch_data,`data:image/png;base64,${samplePng.toString('base64')}`);
  assert.equal(bundle.source.idea,data.intake.idea);
  assert.equal(bundle.execution_status,'not_started');
  assert.equal(h.run('state.busy'),false);
});

test('draft, dirty, busy and stale approved cards cannot export; stale revision disables further export',async()=>{
  const data=fixture(),h=await harness(data);
  h.render({...data.card,status:'draft'});assert.equal(h.get('exportTask').disabled,true);
  h.render(data.card);h.get('intent').events.input();assert.equal(h.get('exportTask').disabled,true);await h.get('exportTask').onclick();
  h.render(data.card);h.run('busy(true)');assert.equal(h.get('exportTask').disabled,true);await h.get('exportTask').onclick();h.run('busy(false)');
  h.store.cards=[{...data.card,revision:4,status:'draft',approval:null}];
  await h.get('exportTask').click();assert.match(h.get('globalStatus').textContent,/版本/);assert.equal(h.get('exportTask').disabled,true);assert.equal(h.downloads.length,0);
});

test('stale source, corrupted sketch or changed approval during export returns no file',async()=>{
  const data=fixture(true),h=await harness(data);h.render(data.card);
  h.store.intakes[0].idea='Changed content';await h.get('exportTask').click();assert.match(h.get('globalStatus').textContent,/原始资料内容已变化/);
  h.store.intakes[0].idea='Choose a route';h.render(data.card);h.store.blob=new Blob([Buffer.alloc(samplePng.length,1)],{type:'image/png'});await h.get('exportTask').click();assert.match(h.get('globalStatus').textContent,/草图校验失败/);
  h.store.blob=data.blob;h.render(data.card);let reads=0;h.store.onCards=result=>++reads===2?{cards:[{...data.card,revision:4,status:'draft',approval:null}]}:result;
  await h.get('exportTask').click();assert.match(h.get('globalStatus').textContent,/版本/);assert.equal(h.downloads.length,0);
});

test('new card source follows explicit selection; existing card source remains revision-bound',async()=>{
  const data=fixture(),h=await harness(data);
  h.run('state.selected = state.intakes[0]; renderCard(null)');assert.equal(h.get('cardSource').value,intakeId);
  h.get('cardSource').value=otherId;assert.equal(h.run('formCard().intake_id'),otherId);
  h.run('cardSources()');assert.equal(h.get('cardSource').value,otherId);
  h.render(data.card);assert.equal(h.get('cardSource').disabled,true);assert.equal(h.get('cardSource').value,intakeId);
  h.get('cardSource').value=otherId;assert.equal(h.run('formCard().intake_id'),intakeId);
  h.run('state.selected=null; renderCard(null)');assert.equal(h.get('cardSource').value,'');assert.equal(h.get('cardSource').disabled,false);
  await h.run('saveCard()');assert.match(h.get('globalStatus').textContent,/选择已保存/);
});

test('real service UI enables discussion only for active sharing; reconnect is available',async()=>{
  const h=await harness(fixture(),{fileMode:false});
  h.run('updateAccount({connected:true,sharing:false})');assert.equal(h.get('discuss').disabled,true);assert.equal(h.get('connect').textContent,'重新授权');
  h.run('updateAccount({connected:true,sharing:true,inference_verified:false})');assert.equal(h.get('discuss').disabled,false);
  h.run('updateAccount({connected:true,sharing:true,credential_error:"unavailable"})');assert.equal(h.get('discuss').disabled,true);
  h.run('updateAccount({connected:false,login_pending:true})');assert.equal(h.get('connect').disabled,true);
  h.run('updateAccount({connected:true,sharing:false})');await h.get('connect').click();assert.ok(h.calls.some(call=>call.route==='/api/login'));
});


const nodeText=node=>[node.textContent||'',...node.children.map(nodeText)].join(' ');

test('actual saved source links group cards and show no generated assets or verified tests',async()=>{
  const data=fixture(true),h=await harness(data);
  h.store.cards=[data.card,{...data.card,card_id:'CARD-176000000000002',intent:'Polish route selector'}];
  await h.run('refreshGraphData()');
  assert.match(h.get('graphCounts').textContent,/2 份资料 · 2 张制作卡 · 2 条来源关联/);
  const graph=h.get('graphContent');assert.equal(graph.children.length,2);
  const text=nodeText(graph);assert.match(text,/Choose a route/);assert.match(text,/Polish route selector/);assert.match(text,/这份来源还没有制作卡/);assert.match(text,/尚未验证实际资产/);assert.match(text,/尚未验证执行结果/);assert.match(text,/来源版本一致/);
  const clicked=graph.children[0].children.find(child=>child.className==='graphgroup').children[0];await clicked.onclick();assert.equal(h.run('state.card.card_id'),cardId);assert.equal(h.run('state.view'),'production');
});

test('rule edit shows exact old/new contents and only its planned dependency impact',async()=>{
  const data=fixture(),h=await harness(data);h.render(data.card);
  h.get('gddText').value='Two routes at a time';h.get('gddText').events.input();
  const result=JSON.parse(h.run('JSON.stringify(computeImpact(state.card,formCard(),state.intakes))'));
  assert.deepEqual(result.changes,[{key:'gdd_text',label:'玩法规则',before:'One route at a time',after:'Two routes at a time'}]);
  assert.deepEqual(result.affected,['rule','card','asset','test']);assert.equal(result.approvalNeedsReview,true);
  const text=nodeText(h.get('impactPreview'));assert.match(text,/1 项拟修改，4 个依赖部分/);assert.match(text,/One route at a time/);assert.match(text,/Two routes at a time/);assert.equal(h.get('exportTask').disabled,true);assert.equal(h.store.cards[0].gdd_text,'One route at a time');
  h.render(data.card);h.store.intakes[0].revision=2;await h.run('refreshGraphData()');
  const stale=JSON.parse(h.run('JSON.stringify(computeImpact(state.card,formCard(),state.intakes))'));
  assert.equal(stale.link.state,'stale');assert.equal(stale.affected.length,5);assert.match(nodeText(h.get('impactPreview')),/来源版本变化：r1 → r2/);
});

test('revision history opens older record read-only and does not alter current form or approval',async()=>{
  const data=fixture(),h=await harness(data);h.render(data.card);
  h.store.history={card_id:cardId,latest_revision:3,revisions:[data.card,{...data.card,revision:2,status:'reviewed',approval:null,approved_option:null},{...data.card,revision:1,status:'draft',intent:'Old draft',approval:null,approved_option:null}]};
  await h.get('loadHistory').click();assert.equal(h.get('historyList').children.length,3);
  await h.get('historyList').children[2].onclick();assert.match(nodeText(h.get('historyDetail')),/只读版本 r1/);assert.match(nodeText(h.get('historyDetail')),/Old draft/);assert.equal(h.get('intent').value,data.card.intent);assert.equal(h.run('state.card.revision'),3);assert.equal(h.get('exportTask').disabled,false);
  h.store.history={...h.store.history,latest_revision:4,revisions:[{...data.card,revision:4,status:'draft',approval:null},...h.store.history.revisions]};
  await h.get('loadHistory').click();assert.match(nodeText(h.get('historyList')),/最新保存版本为 r4/);assert.equal(h.run('state.card.revision'),3);
});
