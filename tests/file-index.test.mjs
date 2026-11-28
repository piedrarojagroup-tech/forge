import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {publishFileIndex} from '../integrations/forge-board/file-index.mjs';

test('organizes this board only; original and versioned download agree after reruns',async t=>{
  const project=await mkdtemp(join(tmpdir(),'forge-output-index-'));
  t.after(()=>rm(project,{force:true,recursive:true}));
  const target='canvas/threads/thread-t-test/assets',assets=join(project,target);
  const stateDir=join(project,'.local','boards','t');
  await mkdir(assets,{recursive:true});
  await mkdir(stateDir,{recursive:true});
  await writeFile(join(stateDir,'asset-summary-target.json'),JSON.stringify(target));
  await writeFile(join(stateDir,'state.json'),JSON.stringify({threadId:'t',boardId:'b'}));
  await writeFile(join(assets,'drawing.png'),'sketch bytes');
  await writeFile(join(assets,'FORGE-editor.js'),'internal');
  await writeFile(join(assets,'..','codex-canvas.json'),JSON.stringify({forgeHandoff:{boardId:'b'},objects:[
    {type:'image',id:'im1',name:'草图',forgeStage:'rough-level',src:'/assets/drawing.png'},
    {type:'image',id:'im2',name:'待恢复',src:'/assets/absent.png'}]}));
  const report=await publishFileIndex(project,'t',assets);
  assert.deepEqual(report,await publishFileIndex(project,'t',assets));
  assert.equal(report.files.length,2);
  const row=report.files.find(f=>f.status==='saved');
  assert.equal(row.category,'level');
  assert.equal(await readFile(join(assets,row.url),'utf8'),'sketch bytes');
  assert.equal(await readFile(row.path,'utf8'),'sketch bytes');
  assert.ok((await readFile(join(report.libraryPath,'文件总览.md'),'utf8')).includes(row.name));
  assert.equal(report.files.find(f=>f.status==='missing').url,null);
  const model = join(report.libraryPath,'05-assets-3d','Workshop.v005.blend');
  await writeFile(model,'first save');
  const first = (await publishFileIndex(project,'t',assets)).files.find(f=>f.path===model);
  await writeFile(model+'.tmp','saved edit');
  await rename(model+'.tmp',model);
  const edited = (await publishFileIndex(project,'t',assets)).files.find(f=>f.path===model);
  assert.notEqual(edited.url,first.url);
  assert.equal(await readFile(join(assets,edited.url),'utf8'),'saved edit');
  assert.equal(await readFile(join(assets,first.url),'utf8'),'first save');
  await assert.rejects(publishFileIndex(project,'t',stateDir),/mismatch/);
});
