import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,readdir,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {registerDiskMedia} from '../integrations/forge-board/media-output-files.mjs';
import {outputCategories} from '../integrations/forge-board/register-output.mjs';

test('media projection only imports real bound exports and disk revisions once',async t=>{
  const root=await mkdtemp(join(tmpdir(),'forge-registered-media-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const thread='demo-board', board=join(root,'.local','boards',thread);
  const version='10421664-8300-4b37-85b3-aa0dcf0a5e12';
  const another='d30f3247-5460-437f-9185-0fcdcbda67c9';
  const archived=join(board,'media','assets','clue');
  for (const id of [version,another]) {
    const v=join(archived,id);
    await mkdir(v,{recursive:true});
    await writeFile(join(v,'version.json'),JSON.stringify({id,name:'detail.png'}));
    await writeFile(join(v,'original.png'),id);
  }
  const exportsDir=join(root,'.local','exports');
  await mkdir(exportsDir,{recursive:true});
  await writeFile(join(exportsDir,'study.psd'),'PSD export fixture');
  await symlink(join(exportsDir,'study.psd'),join(exportsDir,'alias.psd'));
  const sample={assetId:'clue',sourceObjectId:'img1',versionId:version,filename:'study.psd',
    sha256:createHash('sha256').update('PSD export fixture').digest('hex')};
  const note={type:'text',annotationTargetId:'img1',annotationSessionId:'forge-media:clue:'+version,text:'title\nstudy.psd\n版本'};
  const canvas={forgeHandoff:{boardId:thread},objects:[{type:'image',id:'img1'},note]};
  async function receipt(entry) {
    await writeFile(join(board,'media-export-receipts.json'),JSON.stringify({boardId:thread,threadId:thread,exports:[entry]}));
  }
  const files=async()=> (await readdir(join(root,'outputs',thread,outputCategories['assets-2d']))).filter(name=>!name.startsWith('.'));
  await receipt({...sample,filename:'alias.psd'});
  await registerDiskMedia(root,thread,{...canvas,objects:[canvas.objects[0],{...note,text:'title\nalias.psd\n'}]});
  assert.equal((await files()).length,2);
  await receipt(sample);
  await registerDiskMedia(root,thread,canvas);
  const once=await files();assert.equal(once.length,3);
  await registerDiskMedia(root,thread,canvas);assert.deepEqual(await files(),once);
});
