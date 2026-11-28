const zh = {
  trigger:'图片与 PSD', close:'返回', asset:'所属资产', general:'画布公共素材', upload:'上传图片或 PSD', revise:'上传修改稿', revision:'查看版本', original:'下载原文件', psd:'下载分层 PSD', add:'加入导出图层', remove:'移除', empty:'此资产还没有文件。上传图片或 PSD 后，修改稿会保存在同一项下。', preview:'合成预览', noPreview:'此版本没有可用的合成预览', layers:'查看图层', unknown:'未命名图层', hidden:'隐藏', visible:'可见', pixel:'像素', group:'组', text:'文字', shape:'形状', adjustment:'调整', 'smart-object':'智能对象', order:'导出图层（从底到顶）', one:'单张图片导出为底图和透明修改层。也可以切换版本，依次加入多张图片。', preserve:'下载原 PSD 可以保留上传时的全部图层。', generalLabel:'公共素材', working:'正在处理…', error:'操作失败', loading:'正在读取文件…', read:'读取预览失败', saved:'版本已保存', limit:'仅支持 PNG、JPEG、WebP 或 PSD', download:'下载', local:'文件保存在当前浏览器的此项目中。', sever:'文件保存在此项目中。', unknownAssets:'资产清单暂时无法读取。'
};
Object.assign(zh,{share:'把分析放回画布',shared:'图层分析已加入当前画布，可在 Codex 继续讨论。',already:'当前画布已有这个版本的分析。',versionName:'新版文件名',confirmUpload:'保存到此资产',cancel:'取消'});
const en = {
  trigger:'Images & PSD',close:'Back',asset:'Asset',general:'Board media',upload:'Upload image or PSD',revise:'Upload revision',revision:'Version',original:'Download original',psd:'Download layered PSD',add:'Add as export layer',remove:'Remove',empty:'Upload an image or PSD to start this asset’s version history.',preview:'Composite preview',noPreview:'No composite preview available',layers:'Inspect layers',unknown:'Unnamed layer',hidden:'Hidden',visible:'Visible',pixel:'Pixel',group:'Group',text:'Text',shape:'Shape',adjustment:'Adjustment','smart-object':'Smart object',order:'Export layers · bottom to top',one:'Export one image with a transparent edit layer, or switch versions and add several images in order.',preserve:'Download the original PSD to keep its complete layer structure.',generalLabel:'Board media',working:'Processing…',error:'Action failed',loading:'Loading files…',read:'Preview unavailable',saved:'Version saved',limit:'Choose a PNG, JPEG, WebP or PSD file.',download:'Download',local:'Files stay in this browser for this project.',sever:'Files stay with this project.',unknownAssets:'The asset list is temporarily unavailable.'
};

Object.assign(en,{share:'Add analysis to board',shared:'Layer analysis added to this board for discussion in Codex.',already:'This version’s analysis is already on the board.',versionName:'Revision filename',confirmUpload:'Save to this asset',cancel:'Cancel'});

function node(tag, text, cls) {
  const n=document.createElement(tag);
  if (text) n.textContent=text;
  if (cls) n.className=cls;
  return n;
}
function button(label, cls) {
  const n=node('button',label,cls);
  n.type='button';
  return n;
}
function selectField(title) {
  const label=node('label',title), select=node('select');
  label.append(select);
  return {label,select};
}
function option(value, text) {
  const o=node('option',text);o.value=value;return o;
}
async function checked(response) {
  if (response.ok) return response;
  const detail=await response.json().catch(()=>({}));
  throw new Error(detail.error?.message || detail.error || detail.message || ('HTTP '+response.status));
}
function save(blob, name) {
  const link=node('a');
  link.download=name;link.href=URL.createObjectURL(blob);document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
export function mountMediaWindow(script) {
  if (document.querySelector('.forge-media-trigger')) return;
  const {thread,summaryUrl,storeUrl,seedUrl,codecUrl,mediaUrl,mediaToken}=script.dataset;
  const query=new URL(location.href).searchParams;
  if (query.get('threadId')!==thread) return;
  const lang=document.documentElement.dataset.forgeLocale || document.documentElement.lang;
  const t=lang.startsWith('zh')?zh:en;
  let localRequest;
  async function request(path,options={}) {
    if (mediaUrl) return checked(await fetch(mediaUrl+path,{...options,headers:{...options.headers,Authorization:'Bearer '+mediaToken},cache:'no-store'}));
    if (!localRequest) localRequest=import(storeUrl).then(m=>m.createLocalMediaRequest({thread,project:query.get('project'),seedUrl,codecUrl})).catch(e=>{localRequest=null;throw e;});
    return checked(await (await localRequest)(path,options));
  }
  const trigger=button(t.trigger,'forge-media-trigger'), dialog=node('dialog');
  dialog.id='forge-media-dialog';
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.setAttribute('aria-controls',dialog.id);
  const header=node('header'), title=node('h2',t.trigger), close=button(t.close);
  title.id='forge-media-title';dialog.setAttribute('aria-labelledby',title.id);
  header.append(title,close);
  const main=node('div',null,'fm-main'), asset=selectField(t.asset),version=selectField(t.revision);
  const message=node('p',null,'fm-message'), info=node('p',mediaUrl?t.sever:t.local,'fm-sub');
  message.setAttribute('role','status');
  const upload=button(t.upload,'fm-upload'), file=node('input');
  file.type='file';file.accept='.png,.jpg,.jpeg,.webp,.psd,image/png,image/jpeg,image/webp,image/vnd.adobe.photoshop';file.hidden=true;
  const uploadForm=node('div',null,'fm-section'),fileNameLabel=node('label',t.versionName),fileName=node('input');
  fileName.type='text';fileName.maxLength=190;fileNameLabel.append(fileName);
  const confirmUpload=button(t.confirmUpload,'fm-upload'),cancelUpload=button(t.cancel),confirmActions=node('div',null,'fm-actions');
  confirmActions.append(confirmUpload,cancelUpload);uploadForm.append(fileNameLabel,confirmActions);uploadForm.hidden=true;
  let pending=null;
  const uploadActions=node('div',null,'fm-actions');uploadActions.append(upload,file);
  const empty=node('p',t.empty,'fm-sub');
  const detail=node('div',null,'fm-section'),preview=node('div',null,'fm-preview');
  const properties=node('p',null,'fm-sub'),layers=node('details'),inspect=node('summary'),layerList=node('ul',null,'fm-layers');
  layers.append(inspect,layerList);
  const original=button(t.original),downloadActions=node('div',null,'fm-actions');
  const share=button(t.share);share.hidden=!script.dataset.handoffUrl;downloadActions.append(original,share);
  const compose=node('div',null,'fm-section'),guide=node('p',t.one,'fm-sub'),add=button(t.add),exp=button(t.psd);
  const stack=node('ol',null,'fm-composition'),stackTitle=node('h3',t.order),ops=node('div',null,'fm-actions');
  ops.append(add,exp);compose.append(stackTitle,guide,stack,ops);
  detail.append(version.label,preview,properties,layers,downloadActions,compose);
  main.append(asset.label,uploadActions,uploadForm,info,message,empty,detail);
  dialog.append(header,main);document.body.append(trigger,dialog);

  let current='general', versions=[], chosen='', selectedLayers=[], interval, previewURL, sequence=0, selectionEpoch=0;
  let assets=new Map([['general',t.general]]), archived=new Map(), inventory=new Map(), busy=false, listing=false, originFocus=null, nextUploaded='', lastVersionKey='', previewSeq=0;
  const assetPath=(id=current)=>'/assets/'+encodeURIComponent(id);
  const versionPath=(id,which,aid=current)=>assetPath(aid)+'/versions/'+encodeURIComponent(id)+'/'+which;
  const currentFile=()=>versions.find(v=>v.id===chosen);
  function setMessage(value) {message.textContent=value;}
  function setAssets() {
    const names=new Map([['general',t.general], ...archived, ...inventory]);
    if (!names.has(current)) names.set(current,assets.get(current)||current);
    if (JSON.stringify([...names])===JSON.stringify([...assets]) && asset.select.options.length) return;
    assets=names;
    asset.select.replaceChildren(...Array.from(names,([id,name])=>option(id,name)));
    asset.select.value=current;
  }
  async function listAssets() {
    const results=await Promise.allSettled([
      fetch(summaryUrl,{cache:'no-store'}).then(checked).then(r=>r.json()),
      request('/assets').then(r=>r.json())
    ]);
    if (!dialog.open) return;
    if (results[0].status==='fulfilled') {
      const s=results[0].value;
      if ((s.threadId??s.boardId)===thread && Array.isArray(s.items)) inventory=new Map(s.items.map(i=>[i.id,s.translations?.[lang]?.[i.name]||i.name]));
    }
    if (results[1].status==='fulfilled') archived=new Map((results[1].value.assets||[]).filter(a=>a.assetId!=='general').map(a=>[a.assetId,a.name||a.assetId]));
    setAssets();
  }
  function versionLabel(v) {
    return 'v'+(versions.indexOf(v)+1)+' · '+v.name;
  }
  function updateButtons() {
    const v=currentFile();
    upload.disabled=busy;asset.select.disabled=busy;version.select.disabled=busy;
    original.disabled=busy||!v;share.disabled=busy||!v;confirmUpload.disabled=busy;cancelUpload.disabled=busy;fileName.disabled=busy;
    add.disabled=busy||!v||v.kind==='psd'||selectedLayers.includes(v.id);
    exp.disabled=busy||!v;
    stack.querySelectorAll('button').forEach(b=>{b.disabled=busy;});
  }
  function updateStack() {
    const v=currentFile();
    const selected=selectedLayers.map(id=>versions.find(row=>row.id===id)).filter(Boolean);
    stack.replaceChildren(...selected.map(layer=>{
      const li=node('li',versionLabel(layer)), remove=button(t.remove);
      remove.setAttribute('aria-label',t.remove+' '+layer.name);
      remove.addEventListener('click',()=>{selectedLayers=selectedLayers.filter(id=>id!==layer.id);updateStack();});
      li.append(remove);return li;
    }));
    add.hidden=v?.kind==='psd';stack.hidden=!selected.length;
    compose.hidden=v?.kind==='psd' && !selected.length;
    guide.textContent=t.one;updateButtons();
  }
  function clearPreview() {
    previewSeq++;
    if (previewURL) {URL.revokeObjectURL(previewURL);previewURL=null;}
    preview.replaceChildren();
  }
  async function drawVersion() {
    clearPreview();
    const v=currentFile(); if (!v) return;
    const n=previewSeq,a=v.analysis||{};
    properties.textContent=[a.width&&a.height?a.width+' × '+a.height:'',v.kind==='psd'?'PSD':v.mime, v.kind==='psd'?t.preserve:'',...(a.warnings||[])].filter(Boolean).join(' · ');
    original.textContent=t.original;
    layers.hidden=v.kind!=='psd';
    inspect.textContent=t.layers+' ('+(a.layerCount??(a.layers||[]).length)+')';
    const opacityScale = (a.opacityUnit || (mediaUrl ? 'byte' : 'fraction')) === 'byte' ? 255 : 1;
    layerList.replaceChildren(...(a.layers||[]).map(l=>node('li',[
      l.name||t.unknown,t[l.kind]||l.kind,l.visible===false?t.hidden:t.visible,
      typeof l.opacity==='number'?Math.round(l.opacity*100/opacityScale)+'%':'',l.blend?.trim()
    ].filter(Boolean).join(' · '))));
    updateStack();
    if (v.previewAvailable===false || a.preview===false || a.previewAvailable===false) {preview.textContent=t.noPreview;return;}
    try {
      const blob=await (await request(versionPath(v.id,'preview'))).blob();
      if (previewSeq!==n || !dialog.open) return;
      previewURL=URL.createObjectURL(blob);
      const img=node('img');img.alt=t.preview+' · '+v.name;img.src=previewURL;
      img.onerror=()=>{if(previewSeq===n)preview.textContent=t.read;};preview.replaceChildren(img);
    } catch {if (previewSeq===n) preview.textContent=t.read;}
  }
  async function loadVersions() {
    const seq=++sequence,id=current;
    const result=await (await request(assetPath(id))).json();
    if (seq!==sequence||id!==current||!dialog.open) return;
    const rows=result.versions||[],key=JSON.stringify(rows);
    if (key===lastVersionKey && !nextUploaded) return;
    lastVersionKey=key;
    versions=rows;
    selectedLayers=selectedLayers.filter(id=>rows.some(v=>v.id===id));
    chosen=nextUploaded||rows.find(v=>v.id===chosen)?.id||rows.at(-1)?.id||'';
    nextUploaded='';
    version.select.replaceChildren(...[...rows].reverse().map(v=>option(v.id,versionLabel(v))));
    version.select.value=chosen;empty.hidden=!!rows.length;detail.hidden=!rows.length;
    upload.textContent=rows.length?t.revise:t.upload;
    await drawVersion();updateButtons();
  }
  async function refresh() {
    if (!dialog.open||document.hidden||listing||busy) return;
    listing=true;
    try {await Promise.all([listAssets(),loadVersions()]);}
    catch(e) {if(dialog.open)setMessage(t.error+' · '+e.message);}
    finally {listing=false;}
  }
  async function selectAsset(id,name) {
    selectionEpoch++;
    if(name && !inventory.has(id)) inventory.set(id,name);
    current=id;lastVersionKey='';chosen='';nextUploaded='';versions=[];selectedLayers=[];
    detail.hidden=true;empty.hidden=true;clearPreview();setMessage('');setAssets();asset.select.value=id;
    try {await loadVersions();}catch(e){setMessage(t.error+' · '+e.message);}
  }
  function open(id,name) {
    if (!dialog.open) {originFocus=document.activeElement;dialog.showModal();}
    close.focus();clearInterval(interval); interval=setInterval(refresh,3000);
    void selectAsset(id||'general',name);void listAssets();
  }
  async function run(action) {
    if (busy) return;
    const epoch=selectionEpoch;
    busy=true;updateButtons();setMessage(t.working);
    try {const feedback=await action();if(dialog.open && epoch===selectionEpoch)setMessage(feedback||'');}
    catch(e){if(dialog.open && epoch===selectionEpoch)setMessage(t.error+' · '+e.message);}
    finally {busy=false;updateButtons();}
  }
  trigger.addEventListener('click',()=>open(current));
  document.addEventListener('forge:asset-media',e=>{if(e.detail?.id)open(e.detail.id,e.detail.name);});
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.addEventListener('close',()=>{selectionEpoch++;sequence++;clearInterval(interval);clearPreview();pending=null;uploadForm.hidden=true;originFocus?.focus({preventScroll:true});});
  document.addEventListener('visibilitychange',refresh);
  asset.select.addEventListener('change',()=>selectAsset(asset.select.value));
  version.select.addEventListener('change',()=>{chosen=version.select.value;void drawVersion();});
  upload.addEventListener('click',()=>file.click());
  file.addEventListener('change',()=>{
    const picked=file.files[0];file.value='';
    if (!picked) return;
    if (!/\.(png|jpg|jpeg|webp|psd)$/i.test(picked.name)){setMessage(t.limit);return;}
    pending=picked;fileName.value=picked.name;uploadForm.hidden=false;fileName.focus();setMessage('');
  });
  cancelUpload.addEventListener('click',()=>{pending=null;uploadForm.hidden=true;upload.focus();});
  confirmUpload.addEventListener('click',()=>{
    if (!pending || !fileName.value.trim()) {fileName.focus();return;}
    const picked=pending,id=current,epoch=selectionEpoch,ext=picked.name.split('.').pop();
    const typed=fileName.value.trim();
    const name=typed.toLowerCase().endsWith('.'+ext.toLowerCase())?typed:typed+'.'+ext;
    void run(async()=>{
      const result=await (await request(assetPath(id)+'?name='+encodeURIComponent(name),{method:'POST',body:picked})).json();
      if (dialog.open && epoch===selectionEpoch && id===current) {
        pending=null;uploadForm.hidden=true;nextUploaded=result.version.id;await loadVersions();
      }
      return t.saved;
    });
  });
  share.addEventListener('click',()=>run(async()=>{
    const v=currentFile(),id=current;
    const {shareMediaAnalysis}=await import(script.dataset.handoffUrl);
    const result=await shareMediaAnalysis({thread,project:query.get('project'),assetId:id,assetName:assets.get(id)||id,version:v,sourceObjectId:v.sourceObjectId});
    return result.created?t.shared:t.already;
  }));
  original.addEventListener('click',()=>run(async()=>{
    const v=currentFile();
    save(await (await request(versionPath(v.id,'original'))).blob(),v.name);
  }));
  add.addEventListener('click',()=>{const v=currentFile();if(v && !selectedLayers.includes(v.id))selectedLayers.push(v.id);updateStack();});
  exp.addEventListener('click',()=>run(async()=>{
    const v=currentFile(),ids=selectedLayers.length?[...selectedLayers]:[v.id];
    const response=await request(assetPath()+'/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({versionIds:ids})});
    save(await response.blob(),(assets.get(current)||'FORGE')+'.psd');
  }));
  return {open};
}

if(typeof document!=='undefined') {
  const config=document.querySelector('script[data-media-url][data-thread]');
  if(config) mountMediaWindow(config);
}
