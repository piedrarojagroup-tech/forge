// The native Canvas installation supplies the browser build of ag-psd.
// Uploaded PSDs are inspected without rewriting their source bytes.
const PSD = 'image/vnd.adobe.photoshop';
const MAX_BYTES = 128 * 1024 * 1024;
const MAX_PIXELS = 20_000_000;
const readOpts = {skipLayerImageData:true, skipThumbnail:true, skipLinkedFilesData:true, useImageData:true, totalMemoryLimit:160 * 1024 * 1024};

function codec() {
  if (!globalThis.agPsd?.readPsd) throw new Error('PSD 读写组件未载入。请重新打开画布。');
  return globalThis.agPsd;
}

function checkDimensions(width,height) {
  if (!(width > 0 && height > 0) || width > 30000 || height > 30000) throw new Error('文件的画布尺寸超出 PSD 支持范围。');
}

async function header(blob) {
  if (!blob || blob.size < 12 || blob.size > MAX_BYTES) throw new Error('文件为空、损坏或超过 128 MB。');
  const bytes = new Uint8Array(await blob.slice(0,32).arrayBuffer());
  const text = (a,b) => String.fromCharCode(...bytes.slice(a,b));
  if (text(0,4) === '8BPS') {
    if (bytes.length < 26) throw new Error('PSD 文件头不完整。');
    const view = new DataView(bytes.buffer);
    if (view.getUint16(4) !== 1) throw new Error('此窗口支持 PSD。请将 PSB 在 Photoshop 中另存为 PSD。');
    const height=view.getUint32(14), width=view.getUint32(18);
    checkDimensions(width,height);
    return {kind:'psd',mime:PSD,width,height,channels:view.getUint16(12),bitsPerChannel:view.getUint16(22),colorMode:view.getUint16(24)};
  }
  let mime;
  if (bytes[0] === 137 && text(1,4) === 'PNG' && bytes[4] === 13 && bytes[5] === 10) mime='image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mime='image/jpeg';
  if (text(0,4) === 'RIFF' && text(8,12) === 'WEBP') mime='image/webp';
  if (!mime) throw new Error('请选择 PNG、JPEG、WebP 或 PSD 文件。');
  return {kind:'image',mime};
}

function layerList(children=[]) {
  const rows=[];
  // ag-psd returns bottom-to-top draw order; the inventory uses Photoshop's panel order.
  function visit(layers,depth) {
    for (const layer of [...layers].reverse()) {
      const kind=layer.children?'group':layer.text?'text':layer.placedLayer?'smartObject':layer.adjustment?'adjustment':layer.vectorFill?'shape':'pixel';
      const {top=0,left=0,bottom=0,right=0} = layer;
      rows.push({name:layer.name || '',kind,depth,visible:!layer.hidden,opacity:layer.opacity ?? 1,
        blend:layer.blendMode || 'normal',bounds:{top,left,bottom,right},mask:Boolean(layer.mask || layer.vectorMask || layer.realMask)});
      if (layer.children) visit(layer.children,depth+1);
    }
  }
  visit(children,0);
  return rows;
}

function canvas(width,height) {
  const target=document.createElement('canvas');
  target.width=width; target.height=height;
  return target;
}

async function decodeImage(blob) {
  if (typeof createImageBitmap==='function') return createImageBitmap(blob);
  const url=URL.createObjectURL(blob);
  try {
    const img=new Image();img.src=url;await img.decode();return img;
  } finally {URL.revokeObjectURL(url);}
}

export async function inspectBlob(blob,name='') {
  const info=await header(blob);
  const analysis={...info,name,layers:[],layerCount:0,warnings:[]};
  if (info.kind==='image') {
    const image=await decodeImage(blob);
    try {
      checkDimensions(image.width,image.height);
      analysis.width=image.width; analysis.height=image.height;
      return {analysis,preview:blob.slice(0,blob.size,info.mime)};
    } finally {image.close?.();}
  }
  const data=await blob.arrayBuffer();
  const reader=codec();
  let doc;
  try {
    doc=reader.readPsd(data,{...readOpts, skipCompositeImageData:true});
    analysis.layers=layerList(doc.children);
    analysis.layerCount=analysis.layers.length;
  } catch (error) {
    analysis.warnings.push('只读到文件头，无法完整解析图层结构：'+error.message);
    return {analysis,preview:null};
  }
  let preview=null;
  if (info.width * info.height <= MAX_PIXELS && info.bitsPerChannel===8) {
    try {
      const pixel=reader.readPsd(data,readOpts).imageData;
      if (!pixel || pixel.data.BYTES_PER_ELEMENT!==1) throw new Error();
      const target=canvas(pixel.width,pixel.height);
      const ctx=target.getContext('2d');
      const output=ctx.createImageData(pixel.width,pixel.height);
      output.data.set(pixel.data); ctx.putImageData(output,0,0);
      preview=await new Promise(resolve=>target.toBlob(resolve,'image/png'));
    } catch { /* The original document and actual layer tree remain accessible. */ }
  }
  if (!preview) analysis.warnings.push('无法显示合成预览。可下载原始 PSD 在 Photoshop 中查看。');
  return {analysis,preview};
}

export async function composePsd(parts) {
  if (!Array.isArray(parts) || !parts.length || parts.length>32) throw new Error('请选择 1 至 32 个图像版本。');
  const headers=await Promise.all(parts.map(part=>header(part.blob)));
  if (headers.some(h=>h.kind==='psd')) {
    if (parts.length===1) return parts[0].blob;
    throw new Error('为保留 PSD 的原有图层，请单独下载原 PSD；多版本合成支持 PNG、JPEG 和 WebP。');
  }
  const reader=codec();
  const layers=[];
  let width=0,height=0,pixels=0;
  for (const part of parts) {
    const img=await decodeImage(part.blob);
    try {
      checkDimensions(img.width,img.height);
      pixels+=img.width*img.height;
      width=Math.max(width,img.width); height=Math.max(height,img.height);
      if (pixels>MAX_PIXELS || width*height>MAX_PIXELS) throw new Error('此次分层导出超过 2000 万像素，请减少图片或缩小尺寸。');
      const target=canvas(img.width,img.height);
      target.getContext('2d').drawImage(img,0,0);
      layers.push({name:part.name || 'Image',left:0,top:0,canvas:target});
    } finally {img.close?.();}
  }
  const composite=canvas(width,height);
  const ctx=composite.getContext('2d');
  for (const layer of layers) ctx.drawImage(layer.canvas,0,0);
  if (parts.length===1) layers.push({name:'修改 · Paint',left:0,top:0});
  const result=reader.writePsdUint8Array({width,height,canvas:composite,children:layers},{noBackground:true});
  return new Blob([result],{type:PSD});
}
