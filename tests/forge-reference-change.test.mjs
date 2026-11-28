import assert from 'node:assert/strict';
import test from 'node:test';
import {updateReferenceChange} from '../integrations/forge-board/reference-change.mjs';
import {projectRoadmap} from '../integrations/forge-board/roadmap.mjs';

test('a replacement compares the uploaded images and only flags named work after approval', () => {
  const board={boardId:'thread',languagePreference:'en'};
  const original={id:'original',type:'image',name:'Old doorway',referenceGroup:'form',x:30,y:100,width:300,height:200};
  const candidate={id:'uploaded',type:'image',name:'New doorway',x:360,y:100,width:300,height:200};
  const target={id:'door-study',type:'text',name:'Study the doorway',x:20,y:320,width:360,height:100};
  const state=projectRoadmap(board,{forgeHandoff:{boardId:'thread'},objects:[original,candidate,target]},
    {stages:{blender:{status:'done'},engine:{status:'waiting'}}}).state;
  const request={action:'propose',id:'doorway',candidateId:candidate.id,previousId:original.id,
    url:'https://example.com/reference',credit:'Photo credit',purpose:'Check the door width',
    checks:[{stage:'assets',targetId:target.id,note:'Measure the width and check the sightline'}]};
  const {state:proposed,value}=updateReferenceChange(board,state,request);
  assert.equal(proposed.forgeRoadmap,state.forgeRoadmap);
  assert.match(proposed.objects.find(item=>item.id===value.cardId).text,/Old doorway \/ New doorway/);
  assert.equal(proposed.objects.filter(item=>item.forgeReferencePreview).length,2);
  const {state:approved}=updateReferenceChange(board,proposed,{action:'approve',id:request.id});
  assert.equal(approved.objects.find(item=>item.id===candidate.id).referenceGroup,'form');
  assert.equal(approved.objects.find(item=>item.id===original.id).forgeReferenceStatus,'superseded');
  assert.equal(approved.forgeRoadmap.overrides.blender.status,'done');
  assert.equal(approved.forgeRoadmap.overrides.engine.status,'waiting');
  assert.deepEqual(Object.keys(approved.forgeRoadmap.reviews),['assets']);
  assert.equal(updateReferenceChange(board,approved,{action:'approve',id:request.id}).write,false);
});
