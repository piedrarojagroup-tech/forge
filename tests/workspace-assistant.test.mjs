import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectProjectTask,matchProjectCheck,projectCheckFile} from '../integrations/forge-board/workspace-assistant.js';

const objects=[
  {id:'draft',name:'院落草案',text:'湿泥、断口与右廊。'},
  {id:'now',name:'雨后现在／45° 战术机位',src:'/assets/now.png'},
  {id:'past',name:'过去影子／45° 同机位',src:'/assets/past.png'},
  {id:'outside',name:'过去影子／另一关卡',src:'/assets/other.png'},
];

test('readability check uses selected object, actual links, scoped images and registered revision',()=>{
  const report=inspectProjectTask({
    request:'对照两幅图，车辙断点是否看得清？',targetId:'draft',objects,
    edges:[{from:'draft',to:'now'},{from:'past',to:'draft'}],
    scopeIds:['now','past'],
    files:[{name:'院落草案.v001.png',status:'saved'}],locale:'zh-Hans'
  });
  assert.equal(report.route,'readability');
  assert.deepEqual(report.pair.map(o=>o.id),['now','past']);
  assert.deepEqual(report.related.map(o=>o.id),['now','past']);
  assert.ok(report.evidence.some(value=>value.includes('院落草案.v001.png')));
});

test('playtest check offers available builds and keeps untested evidence explicit',()=>{
  const report=inspectProjectTask({
    request:'Playtest this build',targetId:'removed',objects,edges:[],
    files:[{name:'good.html',category:'demo',status:'saved'},{name:'lost.html',category:'demo',status:'missing'}],locale:'en'
  });
  assert.equal(report.route,'playtest');
  assert.equal(report.name,'Current project');
  assert.deepEqual(report.playable.map(f=>f.name),['good.html']);
  assert.match(report.pending,/need direct verification/);
});

test('different questions on the same artwork return their own current findings',async()=>{
  const digest='a'.repeat(64);
  const model={name:'Arena.v003.blend',url:'FORGE-download-arena.bin',status:'saved',latest:true};
  const sources=[{assetId:'now',digest,observation:'Original gameplay camera'},
    {name:model.name,url:model.url,observation:'Source geometry'}];
  const entries=[
    {title:'Lantern lighting',terms:[['lantern'],['lighting']],finding:'The light merges into the wall.',change:'Lower the wall bounce.',verify:'Compare with the wall bounce off.',sources},
    {title:'Sign readability',terms:[['sign'],['readable']],finding:'The icon disappears behind the beam.',change:'Move the sign below the beam.',verify:'Check the view on entry.',sources}
  ];
  const context={boardId:'arena',checks:{boardId:'arena',entries},objects,files:[model],readImageDigest:async()=>digest};
  const lightingQuestion='Does the lantern need new lighting?';
  const signQuestion='Is the sign readable?';
  const [lighting,sign]=await Promise.all([lightingQuestion,signQuestion].map(request=>matchProjectCheck({...context,request})));
  const report=inspectProjectTask({request:lightingQuestion,objects,edges:[],locale:'en',checked:lighting});
  assert.equal(report.route,'lighting');
  assert.equal(report.guidance,entries[0].change);
  assert.equal(report.verify,entries[0].verify);
  assert.equal(sign.finding,entries[1].finding);
  assert.equal(sign.sources[1].file,model);
  assert.equal(await matchProjectCheck({...context,request:lightingQuestion,boardId:'other-board'}),undefined);
  assert.equal(await matchProjectCheck({...context,request:lightingQuestion,targetId:'past'}),undefined);
  assert.equal(await matchProjectCheck({...context,request:lightingQuestion,files:[{...model,url:'new-model.bin'}]}),undefined);
  assert.equal(await matchProjectCheck({...context,request:lightingQuestion,readImageDigest:async()=> 'b'.repeat(64)}),undefined);
  assert.equal(await matchProjectCheck({...context,request:lightingQuestion+' '+signQuestion}),undefined);
  const fresh=inspectProjectTask({request:'Can the bridge use fill light?',objects,edges:[],locale:'en',scopeIds:['now']});
  assert.equal(fresh.finding,undefined);
  assert.match(fresh.pending,/no verified finding/);
  assert.equal(fresh.images[0].id,'now');
});

test('project checks load only from the current registered document',()=>{
  const checks={name:'FORGE-Project-Checks.v002.json',category:'documents',status:'saved',latest:true};
  const older={...checks,name:'FORGE-Project-Checks.v001.json',latest:false};
  assert.equal(projectCheckFile([older,{...checks,category:'assets-2d'},{...checks,status:'missing'},checks]),checks);
});
