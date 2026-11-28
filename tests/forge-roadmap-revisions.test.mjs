import test from 'node:test';
import assert from 'node:assert/strict';
import {projectRoadmap} from '../integrations/forge-board/roadmap.mjs';

const board = {boardId:'roadmap-test',languagePreference:'zh-Hans'};
const unchangedMark = {id:'freehand',type:'annotation',x:95,y:120,width:10,height:10};
const scene = {id:'level-sketch',type:'image',forgeStage:'rough-level',x:120,y:800,width:460,height:300};
const initial = {forgeHandoff:{boardId:board.boardId},objects:[unchangedMark,scene],viewport:{x:1,y:3,zoom:.8}};
const card = (canvas,stage) => canvas.objects.find(o => o.forgeRoadmapStage === stage);
const apply = (canvas,update) => projectRoadmap(board,canvas,update).state || canvas;

test('portfolio roadmap keeps canvas stage IDs, placements, viewport and hand-drawn work',()=>{
  const base = apply(initial,{});
  const portfolio = apply(base,{portfolio:true});
  for (const stage of ['demo','coding','gdd','pitch']) {
    const c = card(portfolio,stage);
    assert.equal(c.forgeStatus,'pending');
    assert.ok(c.y + c.height < portfolio.forgeRoadmap.anchor.y);
  }
  for (const stage of ['level','engine','direction','supplement']) assert.deepEqual(card(base,stage),card(portfolio,stage));
  assert.equal(portfolio.objects.find(o=>o.id==='freehand'),unchangedMark);
  assert.deepEqual(portfolio.viewport,base.viewport);
  assert.equal(projectRoadmap(board,portfolio,{}).write,false);
});

test('revisiting and clearing impacts preserves decisions and manual edits',()=>{
  const base = apply(initial,{portfolio:true,stages:{assets:{status:'done'}}});
  card(base,'assets').text='用户自写的设计理由';
  const revisited = apply(base,{revisit:{stage:'camera',reason:'镜头移低后检查线索遮挡',affected:['level','assets']}});
  assert.equal(card(revisited,'assets').forgeStatus,'done');
  assert.equal(card(revisited,'assets').text,'用户自写的设计理由');
  assert.equal(card(revisited,'assets').forgeReviewSources[0].stage,'camera');
  assert.match(card(revisited,'level').text,/待复核/);
  assert.deepEqual(card(revisited,'gdd'),card(base,'gdd'));
  const cleared = apply(revisited,{resolveReview:['assets']});
  assert.deepEqual(card(cleared,'assets').forgeReviewSources,[]);
  assert.equal(card(cleared,'level').forgeReviewSources.length,1);
  assert.throws(()=>apply(cleared,{revisit:{stage:'unknown',reason:'no',affected:['level']}}),/Invalid/);
  assert.throws(()=>apply(cleared,{resolveReview:['unknown']}),/Unknown/);
});
