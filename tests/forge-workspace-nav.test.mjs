import assert from 'node:assert/strict';
import test from 'node:test';
import {frameObjects, stageTargets, zoomAt} from '../integrations/forge-board/workspace-nav.js';

const card = {id:'level', type:'text', forgeRoadmapPart:true, forgeSourceIds:['study']};
const image = {id:'study',type:'image',x:2400,y:-300,width:900,height:600};
const emptyStage = {id:'engine',type:'text',forgeRoadmapPart:true,forgeSourceIds:[]};
const objects=[card, image, emptyStage, {type:'annotation',forgeRoadmapPart:true}];
test('frame drilldown uses linked material, handles deleted content and returns only roadmap text on overview',()=>{
  assert.deepEqual(stageTargets(objects, card), [image]);
  assert.deepEqual(stageTargets(objects, emptyStage), [emptyStage]);
  assert.deepEqual(stageTargets([card], card), [card]);
  assert.deepEqual(stageTargets(objects), [card,emptyStage]);
});
test('desktop and portrait viewport fit leave controls clear',()=>{
  for(const [width,height,left,top,right,bottom] of [[1280,720,82,82,30,68],[390,844,14,104,14,118]]) {
    const v=frameObjects([image],width,height);
    assert.ok(v.x+image.x*v.zoom >= left-0.001);
    assert.ok(v.y+image.y*v.zoom >= top-0.001);
    assert.ok(v.x+(image.x+image.width)*v.zoom<=width-right+0.001);
    assert.ok(v.y+(image.y+image.height)*v.zoom<=height-bottom+0.001);
  }
  assert.equal(frameObjects([],100,100),null);
});
test('zoom keeps the selected screen point stationary and matches the editor limits',()=>{
  const v={x:120,y:40,zoom:.5}, x=400,y=240;
  for (const factor of [.01, 1.25, 100]) {
    const n=zoomAt(v,factor,x,y);
    assert.ok(n.zoom>=.12 && n.zoom<=2.2);
    assert.ok(Math.abs((x-n.x)/n.zoom-(x-v.x)/v.zoom)<1e-9);
    assert.ok(Math.abs((y-n.y)/n.zoom-(y-v.y)/v.zoom)<1e-9);
  }
});
