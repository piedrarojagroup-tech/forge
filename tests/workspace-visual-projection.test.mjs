import test from 'node:test';
import assert from 'node:assert/strict';
import {projectRelations} from '../integrations/forge-board/workspace-relations.js';
import {projectPages} from '../integrations/forge-board/workspace-project.js';

test('relationships retain independent kinds and omit dangling, duplicate and self links',()=>{
  const art={id:'art',type:'image',src:'art.png'};
  const note={id:'note',type:'annotation',annotationTargetId:'art',sourceObjectId:'art',
    forgeSourceIds:['art','missing','note']};
  const data=[art,note,{id:'settings',forgeKind:'board-settings'}];
  const graph=projectRelations(data,[{from:'art',to:'note',label:'uses'},{from:'art',to:'note',label:'uses'}]);
  assert.deepEqual(graph.neighbors.get('art').map(edge=>edge.kind),['link','source','annotation']);
  assert.equal(graph.byId.get('art'),art);
  assert.equal(graph.neighbors.get('missing'),undefined);
});

test('ordinary projects can open the same workspace without creating data or showing hidden cards',()=>{
  const note={id:'one',type:'text',text:'Original note'};
  const state={title:'My own project',objects:[note,{id:'hidden',type:'text',text:'Hidden'}]};
  const original=structuredClone(state);
  const result=projectPages(state,card=>card.id!=='hidden');
  assert.equal(result.steps[0].cards[0],note);
  assert.deepEqual(result.steps[0].cards,[note]);
  assert.deepEqual(state,original);
  assert.equal(projectPages({objects:[]}),null);
  const newProject={title:'New project',objects:[]};
  assert.deepEqual(projectPages(newProject).steps[0].cards,[]);
  assert.deepEqual(newProject.objects,[]);
});
