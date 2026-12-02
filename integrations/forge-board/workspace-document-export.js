// Store-only ZIP keeps both document formats available offline without an external library.
const utf8 = new TextEncoder();
const crcTable = Uint32Array.from({length:256},(_,i)=>{
  let v=i;
  for(let bit=0;bit<8;bit++) v=(v>>>1)^((v&1)?0xedb88320:0);
  return v>>>0;
});
function header(length) {
  const bytes=new Uint8Array(length), view=new DataView(bytes.buffer);
  return {bytes, word:(pos,v)=>view.setUint16(pos,v,true), dword:(pos,v)=>view.setUint32(pos,v>>>0,true)};
}
function archive(entries,mime) {
  const bodies=[], directory=[];
  let size=0, directorySize=0;
  for(const [name,source] of entries) {
    const path=utf8.encode(name),data=utf8.encode(source);
    let crc=0xffffffff;
    for(const byte of data) crc=(crc>>>8)^crcTable[(crc^byte)&255];
    crc=(~crc)>>>0;
    const local=header(30); local.dword(0,0x04034b50);local.word(4,20);local.word(12,33);
    local.dword(14,crc);local.dword(18,data.length);local.dword(22,data.length);local.word(26,path.length);
    const central=header(46);central.dword(0,0x02014b50);central.word(4,20);central.word(6,20);central.word(14,33);
    central.dword(16,crc);central.dword(20,data.length);central.dword(24,data.length);central.word(28,path.length);central.dword(42,size);
    bodies.push(local.bytes,path,data);directory.push(central.bytes,path);
    size+=30+path.length+data.length;directorySize+=46+path.length;
  }
  const end=header(22);end.dword(0,0x06054b50);end.word(8,entries.length);end.word(10,entries.length);end.dword(12,directorySize);end.dword(16,size);
  return new Blob([...bodies,...directory,end.bytes],{type:mime});
}
const xml=s=>String(s).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const decl='<?xml version="1.0" encoding="UTF-8"?>';
export function compileDocument(format,title,body,lang='en') {
  const firstLine = body.split(/\r?\n/,1)[0];
  if (firstLine.trim() === title.trim()) body = body.slice(firstLine.length).replace(/^\r?\n/, '');
  const heading=xml(title), lines=body.split(/\r\n?|\n/).map(xml);
  if(format==='md') return new Blob(['# '+title+'\n\n'+body+'\n'],{type:'text/markdown;charset=utf-8'});
  if(format==='docx') {
    const p=(line,inTitle)=>'<w:p><w:r>'+(inTitle?'<w:rPr><w:b/><w:sz w:val="32"/></w:rPr>':'')+'<w:t xml:space="preserve">'+line+'</w:t></w:r></w:p>';
    return archive([
      ['[Content_Types].xml',decl+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
      ['_rels/.rels',decl+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
      ['word/document.xml',decl+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+p(heading,true)+lines.map(line=>p(line,false)).join('')+'<w:sectPr/></w:body></w:document>']
    ],'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }
  if(format!=='epub') throw Error('Unsupported document format');
  const language=xml(lang), id='urn:uuid:'+crypto.randomUUID(), mime='application/epub+zip';
  const page=(content)=>decl+'<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="'+language+'"><head><title>'+heading+'</title></head><body>'+content+'</body></html>';
  return archive([
    ['mimetype',mime],
    ['META-INF/container.xml',decl+'<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['book.opf',decl+'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">'+id+'</dc:identifier><dc:title>'+heading+'</dc:title><dc:language>'+language+'</dc:language><meta property="dcterms:modified">'+new Date().toISOString().replace(/\.\d{3}Z$/,'Z')+'</meta></metadata><manifest><item id="text" href="document.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="text"/></spine></package>'],
    ['nav.xhtml',page('<nav epub:type="toc"><ol><li><a href="document.xhtml">'+heading+'</a></li></ol></nav>')],
    ['document.xhtml',page('<h1>'+heading+'</h1>'+lines.map(line=>'<p>'+line+'</p>').join(''))]
  ],mime);
}
