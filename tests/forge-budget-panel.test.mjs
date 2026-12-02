import assert from 'node:assert/strict';
import test from 'node:test';
import { mountAssetSummary } from '../integrations/forge-board/workspace-assets.js';
import { summarizeDemoBudget } from '../core/demo-budget.mjs';

class View {
  children = [];
  dataset = {};
  handlers = {};
  textContent = '';
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener(type, handler) { this.handlers[type] = handler; }
  setAttribute() {}
  querySelectorAll() { return []; }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.handlers.close?.(); }
  get text() { return [this.textContent, ...this.children.map(node => node.text)].join(' '); }
}

for (const locale of ['en','zh-Hans']) {
  test(`asset dialog presents route, personal tasks and reference targets in ${locale}`, async t => {
    const document = Object.assign(new View(), {
      body:new View(), createElement:() => new View(), createDocumentFragment:() => new View(),
      querySelector:() => null
    });
    const plan = {
      routes:[{id:'A',name:'查证'},{id:'B',name:'追踪'}],
      items:[{id:'outfit',name:'车夫设定',kind:'2d',owner:'creator',uses:['车夫造型']}],
      references:[{id:'photo',name:'工装照片',targetIds:['outfit'],keywords:['workwear']}]
    };
    const budget = {...summarizeDemoBudget(plan), selectedRoutes:null};
    const item = {
      id:'ground', name:'Muddy Ground', category:'undecided', status:'proposed', uses:[],
      sourcing:{provider:'Quixel Megascans',url:'https://quixel.com/',license:null,licenseUrl:null,decision:'candidate'}
    };
    const snapshot = {threadId:'test',revision:1,items:[item],budget,translations:{en:{'车夫设定':'Coachman sheet'}}};
    t.mock.method(globalThis, 'fetch', async () => ({ok:true,json:async () => snapshot}));
    globalThis.document = document;
    globalThis.window = new View();
    t.after(() => {delete globalThis.document; delete globalThis.window;});
    mountAssetSummary('/summary','test',locale);
    const [trigger,dialog] = document.body.children;
    t.after(() => dialog.close());
    trigger.handlers.click();
    await new Promise(resolve => setImmediate(resolve));
    assert.match(dialog.text,locale === 'en' ? /License unverified/ : /许可待核/);
    assert.doesNotMatch(dialog.text,/null/);
    assert.match(dialog.text,locale === 'en' ? /Demo production budget/ : /Demo 制作预算/);
    assert.match(dialog.text,locale === 'en' ? /Your own work · 2D sheets 1/ : /你亲自做 · 2D 图稿 1/);
    assert.match(dialog.text,locale === 'en' ? /Coachman sheet · 工装照片 · workwear/ : /车夫设定 · 工装照片 · workwear/);
  });
}
