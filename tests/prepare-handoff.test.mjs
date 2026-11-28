import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { prepareHandoff, validateHandoff } from '../core/handoff.mjs';
const sha = x => createHash('sha256').update(x).digest('hex');
function fixture() {
  const id = 'CARD-17600000000001';
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfaoAAAAASUVORK5CYII=', 'base64');
  const source = {id:'source-01',revision:1,idea:'An original room with two paths',image:{mime:'image/png',bytes:bytes.length,sha256:sha(bytes)},sketch_data:`data:image/png;base64,${bytes.toString('base64')}`};
  return {format:'FORGE-production-handoff',version:1,execution_status:'not_started',source,card:{card_id:id,revision:3,status:'approved',approval:{revision:3},selected_option:'proxy',approved_option:'proxy',constraints:{new_paid_spend:0},allowed_outputs:[`production/${id}/`],intent:'Build proxy',player_value:'Choose a route',gdd_text:'One route at a time',acceptance:['Reset works'],intake_id:source.id,input_versions:[{id:source.id,revision:1}],source_hash:sha(JSON.stringify({idea:source.idea,revision:source.revision,image:source.image}))}};
}
test('prepares an actual isolated handoff package with exact bytes and hashes, without executing', async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'forge-handoff-test-'));
  try {
    const input=fixture();const result=await prepareHandoff(input,root);assert.equal(result.status,'prepared_not_executed');
    assert.equal(await fs.readFile(path.join(result.workspace,'source.txt'),'utf8'),input.source.idea);
    for(const file of result.artifacts)assert.equal(sha(await fs.readFile(path.join(result.workspace,file.relative_path))),file.sha256);
    assert.equal(sha(await fs.readFile(path.join(result.workspace,'source-sketch.png'))),input.source.image.sha256);
    const again=await prepareHandoff(input,root);assert.notEqual(again.workspace,result.workspace);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('refuses stale approval, altered source, altered image or output scope',()=>{
  for(const mutate of [b=>b.card.approval.revision--,b=>b.source.idea='changed',b=>b.source.sketch_data='data:image/png;base64,YQ==',b=>b.card.allowed_outputs=['../other'],b=>b.execution_status='completed']){
    const bundle=fixture();mutate(bundle);assert.throws(()=>validateHandoff(bundle));
  }
});
