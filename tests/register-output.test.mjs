import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { registerOutput } from '../integrations/forge-board/register-output.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'forge-output-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  const a = join(root,'first.png'), b = join(root,'second.png');
  await Promise.all([writeFile(a,'first'),writeFile(b,'second')]);
  return {root,a,b};
}

test('parallel imports of one logical name retain every distinct version and reuse identical content', async t => {
  const {root,a,b} = await fixture(t);
  const add = input => registerOutput(root,'thread-a','assets-2d',input,{name:'线索.png'});
  const results = await Promise.all([a,b,a,b].map(add));
  assert.equal(new Set(results.map(x=>x.path)).size,2);
  assert.deepEqual([...new Set(results.map(x=>x.version))].sort(),[1,2]);
  const first = await add(a);
  assert.equal(first.reused,true);
  assert.equal(await readFile(first.path,'utf8'),'first');
  const files=await readdir(join(root,'outputs/thread-a/04-assets-2d'));
  assert.deepEqual(files.sort(),['线索.v001.png','线索.v002.png']);
  const other = await registerOutput(root,'thread-b','assets-2d',a,{name:'线索.png'});
  assert.equal(other.version,1);
  assert.notEqual(first.path,other.path);
});

test('rejects escaping names, unsupported categories and symlinked destination folders', async t => {
  const {root,a} = await fixture(t);
  for (const [thread,category,name] of [
    ['../other','brief','a.md'], ['board','__proto__','a.md'], ['board','brief','../secret.md'],
    ['board','brief','.hidden']
  ]) await assert.rejects(registerOutput(root,thread,category,a,{name}));
  const outside=join(root,'elsewhere');
  await mkdir(outside);
  await symlink(outside,join(root,'outputs'));
  await assert.rejects(registerOutput(root,'test','brief',a));
  assert.deepEqual(await readdir(outside),[]);
});
