// The native canvas's object endpoint appends one ordinary editable text object.
// Keep file identity in native annotation metadata so edits to the note survive a repeated share.
const active = new Map();
function noteContents(assetName, version, zh) {
  const a = version.analysis;
  const clean = (value, limit = 150) => String(value ?? '').replace(/[\r\n\t]+/g,' ').slice(0, limit);
  const lines = [clean(assetName) || (zh ? '项目素材' : 'Project media'), clean(version.name),
    (zh ? '文件版本 ' : 'File version ') + version.id,
    [a.format, a.width + ' × ' + a.height + ' px', a.mode, a.depth && a.depth + '-bit'].filter(Boolean).join(' · ')];
  if (a.kind === 'psd') {
    lines.push((zh ? '已读取图层 · ' : 'Layers read · ') + a.layerCount);
    let shown = 0;
    for (const layer of a.layers || []) {
      const bounds = layer.bounds || {};
      const [left,top,right,bottom] = Array.isArray(bounds) ? bounds : [bounds.left,bounds.top,bounds.right,bounds.bottom];
      const size = [left,top,right,bottom].every(Number.isFinite) ? ' · '+(right-left)+' × '+(bottom-top)+' px' : '';
      const line = (shown+1)+'. '+clean(layer.name,90)+size;
      if (lines.join('\n').length + line.length > 1650 || shown >= 14) break;
      lines.push(line); shown++;
    }
    if (shown < a.layerCount) lines.push(zh ? '其余图层请在版本详情查看。' : 'See version details for remaining layers.');
  } else lines.push(zh ? '来源为平面图像。' : 'Flat image source.');
  if (a.warnings?.length) lines.push(zh ? '文件读取存在限制，详见版本分析。' : 'See version analysis for reader limitations.');
  return lines.join('\n');
}

export async function shareMediaAnalysis({thread,project,assetId,assetName,version,sourceObjectId}) {
  const page = new URL(location.href);
  if (!thread || !project || !version?.id || !version.analysis ||
      page.searchParams.get('threadId') !== thread || page.searchParams.get('project') !== project) {
    throw new Error('Canvas or media context mismatch');
  }
  const params = new URLSearchParams({project,threadId:thread});
  const tag = 'forge-media:'+ (assetId || 'project') + ':' + version.id;
  const key = project + ':' + thread + ':' + tag;
  async function appendOnce() {
    const response = await fetch('/api/state?'+params, {cache:'no-store'});
    if (!response.ok) throw new Error('Canvas unavailable');
    const board = await response.json();
    const scope = board.canvasScope;
    if (scope?.projectId !== project || scope?.threadId !== thread || !scope.canvasId) throw new Error('Canvas changed');
    const existing = board.objects.find(o=>o.type==='text' && o.annotationSessionId===tag);
    if (existing) return {id:existing.id,created:false};
    const source = board.objects.find(o=>o.type==='image' && o.id===sourceObjectId)
      || board.objects.find(o=>o.type==='image' && o.forgeStage==='asset-study' && assetName &&
         (o.name===assetName || o.name===o.forgeAssetKey+' · '+assetName))
      || board.objects.find(o=>o.type==='text' && o.forgeRoadmapStage==='assets');
    const zh = (document.documentElement.dataset.forgeLocale || document.documentElement.lang).startsWith('zh');
    const text = noteContents(assetName,version,zh);
    const rows = text.split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/26)),0);
    const width=400, height=Math.max(150, rows*22+24);
    const x=source ? source.x : 100;
    let y=source ? source.y+source.height+20 : 100;
    const overlaps = board.objects.filter(o=>Number.isFinite(o.x)&&Number.isFinite(o.y)&&
      o.x < x+width+12 && o.x+o.width+12 > x).sort((a,b)=>a.y-b.y);
    for (const o of overlaps) if (o.y < y+height+12 && o.y+o.height+12 > y) y=o.y+o.height+16;
    const note = {type:'text',name:(zh?'素材分析 · ':'Media analysis · ')+(assetName || version.name),
      text,x,y,width,height,fontSize:16,color:'#343639',annotationSessionId:tag,
      expectedProjectId:project,expectedCanvasId:scope.canvasId};
    if (source?.type==='image') note.annotationTargetId=source.id;
    const posted=await fetch('/api/objects?'+params,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(note)});
    if (!posted.ok) throw new Error('Canvas declined note');
    const added=await posted.json();
    return {id:added.id,created:true};
  }
  if (active.has(key)) return active.get(key);
  const task=globalThis.navigator?.locks ? navigator.locks.request(key,appendOnce) : appendOnce();
  active.set(key,task);
  try { return await task; } finally { active.delete(key); }
}
