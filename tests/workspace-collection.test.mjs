import assert from 'node:assert/strict';
import test from 'node:test';
import {contextEntries} from '../integrations/forge-board/workspace-context.js';
import {boardEdges, cardKind, parseSwatches} from '../integrations/forge-board/workspace-collection.js';

test('old board content and new review cards share native object IDs',()=>{
  const objects=[
    {id:'old',type:'image'}, {id:'new',type:'text',forgeKind:'location'},
    {id:'edge',type:'annotation',forgeFrom:'old',forgeTo:'new'},
    {id:'hidden',type:'text',forgeKind:'board-settings'},
    {id:'missing',forgeFrom:'old',forgeTo:'removed'}, {id:'internal',forgeFrom:'old',forgeTo:'hidden'}
  ];
  assert.deepEqual(boardEdges(objects),[{id:'edge',from:'old',to:'new'}]);
  assert.equal(cardKind(objects[0]),'image');
  assert.equal(cardKind({type:'text',forgeRoadmapStage:'level'}),'task');
  assert.equal(cardKind(objects[1]),'location');
  assert.deepEqual(parseSwatches('#a0cDeF #fff #a023ff #12345678'),['#a0cDeF','#a023ff']);
});

test('a relationship label belongs to its edge and blank legacy links keep their original endpoints',()=>{
  const a={id:'a',name:'Inn',type:'image'}, b={id:'b',name:'Flood',type:'text'};
  const edge={id:'ab',type:'annotation',forgeKind:'link',forgeFrom:'a',forgeTo:'b'};
  assert.deepEqual(boardEdges([a,b,edge]),[{id:'ab',from:'a',to:'b'}]);
  assert.deepEqual(boardEdges([a,b,{...edge,label:'Location reference'}]),
    [{id:'ab',from:'a',to:'b',label:'Location reference'}]);
  assert.deepEqual([a.name,b.name],['Inn','Flood']);
});

import {projectIndex,filterIndex} from '../integrations/forge-board/workspace-codex.js';

test('project codex indexes original IDs, user classification and labels without copying scene objects',()=>{
  const source={id:'existing',name:'Stone gateway',type:'image',src:'/assets/gate.png'};
  const old={id:'site',name:'Moss Station',type:'text',text:'Survey the footprints',forgeSourceIds:['existing']};
  const task={id:'verify',name:'Check sightline',type:'text',forgeKind:'task'};
  const record={id:'profile',type:'text',forgeKind:'board-settings',forgeSetting:'codex-entry',forgeSubject:'site',
    text:JSON.stringify({category:'location',aliases:['Old inn'],tags:['weathered'],use:'Navigation landmark'})};
  const index=projectIndex({objects:[source,old,task,record]},cardKind,[{from:'verify',to:'site',label:'Camera check'}]);
  assert.equal(index.entries.size,3);
  assert.equal(filterIndex(index,'location','weathered','old landmark')[0].object,old);
  assert.equal(index.relations.get('site').get('verify').label,'Camera check');
  assert.equal(index.relations.get('site').get('existing').source,true);
  assert.equal(index.relations.get('existing').has('site'),true);
});

test('a legacy navigation card finds the production references in its destination section', () => {
  const jump = {id:'signpost',name:'Lighting',type:'text',forgeFlowTarget:'lighting-pass'};
  const frame = {id:'shot',name:'Overhead view',type:'image',src:'views/lighting.png'};
  const state = {objects:[jump, frame],forgeCanvasSections:[{stage:'lighting-pass',startIds:[frame.id]}]};
  const api = {kind:cardKind,edges:() => []};
  assert.deepEqual(contextEntries(state, jump, '', api), [{object:frame,reason:'section'}]);
});
