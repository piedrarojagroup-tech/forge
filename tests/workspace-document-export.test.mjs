import assert from 'node:assert/strict';
import test from 'node:test';
import {crc32} from 'node:zlib';
import {compileDocument} from '../integrations/forge-board/workspace-document-export.js';
import {overviewGeometry} from '../integrations/forge-board/workspace-overview.js';

async function readStoredEntries(archive) {
  const bytes=Buffer.from(await archive.arrayBuffer()), files=new Map();
  let offset=0;
  while (bytes.readUInt32LE(offset)===0x04034b50) {
    const size=bytes.readUInt32LE(offset+18), nameLen=bytes.readUInt16LE(offset+26);
    const start=offset+30+nameLen+bytes.readUInt16LE(offset+28);
    const data=bytes.subarray(start,start+size);
    assert.equal(crc32(data),bytes.readUInt32LE(offset+14));
    files.set(bytes.toString('utf8',offset+30,offset+30+nameLen),data.toString('utf8'));
    offset=start+size;
  }
  assert.equal(bytes.readUInt32LE(offset),0x02014b50);
  return files;
}

test('compiled documents preserve Unicode and include a repeated source heading only once',async()=>{
  const title='瓦顶 <北门>', body=title+'\n雨后检查 🖋️ & 灯。';
  const docx=await readStoredEntries(compileDocument('docx',title,body,'zh-Hans'));
  assert.equal(docx.get('word/document.xml').split('瓦顶').length,2);
  assert.match(docx.get('word/document.xml'),/雨后检查 🖋️ &amp; 灯。/);
  const epub=await readStoredEntries(compileDocument('epub',title,body,'zh-Hans'));
  assert.equal([...epub.keys()][0],'mimetype');
  assert.equal(epub.get('mimetype'),'application/epub+zip');
  assert.match(epub.get('document.xhtml'),/<h1>瓦顶 &lt;北门&gt;<\/h1>/u);
  assert.match(epub.get('book.opf'),/xml|dc:language/);
});

test('minimap includes both an offscreen object and the current viewport',()=>{
  const g=overviewGeometry([{x:-500,y:800,width:70,height:120}],{x:-220,y:100,zoom:2},300,500,140,76);
  assert.deepEqual(g.camera,{x:110,y:-50,width:150,height:250});
  for(const worldX of [-500,260]) assert.ok(g.dx+worldX*g.scale>=5.99 && g.dx+worldX*g.scale<=134.01);
  for(const worldY of [-50,920]) assert.ok(g.dy+worldY*g.scale>=5.99 && g.dy+worldY*g.scale<=70.01);
});
