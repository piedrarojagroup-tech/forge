import assert from 'node:assert/strict';
import test from 'node:test';
import { fileDownloadUrl } from '../integrations/forge-board/workspace-files.js';

const page='http://127.0.0.1:43217/assets/FORGE-Workspace.html?project=proj&threadId=mine';
test('downloads resolve to only the current project and thread',()=>{
  const expected='http://127.0.0.1:43217/assets/%E5%9F%8E%20%E9%97%A8.glb?project=proj&threadId=mine';
  assert.equal(fileDownloadUrl('城 门.glb',page),expected);
  assert.equal(fileDownloadUrl('/assets/%E5%9F%8E%20%E9%97%A8.glb?threadId=mine&project=proj',page),expected);
  for(const item of ['../scene.glb','//other/path','/assets/a%2Fb','/assets/%2e%2e','https://elsewhere/art','data:text/plain,x',
    'x?project=proj&threadId=other','x?project=other&threadId=mine','x?project=proj&threadId=mine&foo=7','x#hidden',null]){
    assert.equal(fileDownloadUrl(item,page),null);
  }
});
