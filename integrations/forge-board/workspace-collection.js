// Keep cards, attachments and links on the native, thread-scoped canvas and its undo stack.
const names = {
  note:['笔记','Note'], palette:['色板','Palette'], location:['地点','Location'], character:['角色','Character'],
  prop:['道具','Prop'], event:['事件','Event'], task:['制作任务','Production task'], document:['文档','Document'], music:['音乐','Music'],
  image:['参考图','Reference image'], link:['关联','Connection']
};
const entityKinds = ['location','character','event','prop','task'];
const defaultColors = ['#56485c','#a57b75','#c89c78','#bbb5a3','#697d74'];
const chinese = () => document.documentElement.lang.toLowerCase().startsWith('zh');
const words = (zh,en) => chinese() ? zh : en;
const label = kind => names[kind]?.[chinese()?0:1] || kind;
const node = (tag,cls,text) => {
  const el = document.createElement(tag);
  if (cls) el.className=cls;
  if (text!=null) el.textContent=text;
  return el;
};
let framePending = false;
export function scheduleCollectionChange() {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(() => {
    framePending = false;
    document.dispatchEvent(new Event('forge:canvas-change'));
  });
}

export function cardKind(o) {
  if (!o) return '';
  if (o.forgeKind) return o.forgeKind;
  if (o.forgeFrom && o.forgeTo) return 'link';
  return o.type==='text' ? (o.forgeRoadmapStage ? 'task' : 'note') : (o.type || 'image');
}
export function parseSwatches(text) {
  return String(text||'').match(/#[0-9a-f]{6}\b/gi)?.slice(0,12) || [];
}
export function boardEdges(objects) {
  const ids=new Set(objects.filter(o=>!['link','board-settings'].includes(cardKind(o))).map(o=>o.id));
  return objects.filter(o=>o.forgeFrom && o.forgeTo && ids.has(o.forgeFrom) && ids.has(o.forgeTo))
    .map(o=>({id:o.id,from:o.forgeFrom,to:o.forgeTo,...(o.label ? {label:o.label} : {})}));
}

// Place successive additions where they remain visible and can be picked independently.
function freePosition(api, width, height) {
  const center=api.center(), zoom=api.getViewport().zoom;
  const limitX=Math.max(0,(api.board.clientWidth/zoom-width)/2-16);
  const limitY=Math.max(0,(api.board.clientHeight/zoom-height)/2-16);
  const dx=Math.min(width+22,limitX), dy=Math.min(height+22,limitY);
  const objects=(api.getState()?.objects||[]).filter(o=>o.type!=='annotation' && cardKind(o)!=='board-settings' && api.isVisibleOnSheet?.(o)!==false);
  const slots=[[0,0],[dx,0],[-dx,0],[0,dy],[0,-dy],[dx,dy],[-dx,dy],[dx,-dy],[-dx,-dy]];
  const candidates=slots.map(([offsetX,offsetY])=>({x:center.x-width/2+offsetX,y:center.y-height/2+offsetY}));
  return candidates.find(p=>!objects.some(o=>p.x<o.x+o.width+6 && p.x+width+6>o.x && p.y<o.y+o.height+6 && p.y+height+6>o.y)) || candidates[0];
}

export function createWorkspaceApi(n) {
  const find=id=>n.getState()?.objects.find(o=>o.id===id);
  const api={
    ...n,
    kind:cardKind,
    point:n.pointerToWorld,
    center:()=>n.screenToWorld(n.board.clientWidth/2,n.board.clientHeight/2),
    imageUrl:o=>n.assetUrl(o.src,o),
    select:id=>n.selectObject(id,{fromUser:true}),
    frame(id) { const o=find(id); if (o) n.frameCanvasObject(o); },
    projectEdges:()=>boardEdges(n.getState()?.objects || []),
    edges() {
      const objects=(n.getState()?.objects||[]).filter(o=>api.isVisibleOnSheet?.(o)!==false);
      return boardEdges(objects);
    },
    async createCard(spec, options={}) {
      if (!n.getState()) throw Error(words('画布尚未加载','Canvas is loading'));
      const width=spec.width??(spec.kind==='palette'?314:260), height=spec.height??(spec.kind==='palette'?122:126);
      const spot=spec.x==null || spec.y==null ? freePosition(api,width,height) : spec;
      const id='forge-card-'+crypto.randomUUID(), kind=spec.kind || 'note';
      const meta=Object.fromEntries(Object.entries(spec).filter(([k])=>k.startsWith('forge')));
      const o={type:kind==='link'?'annotation':'text', id,name:String(spec.name||label(kind)).slice(0,300),
        text:String(spec.text||spec.name||label(kind)).slice(0,2000),fontSize:17,color:'#302c36',
        x:Math.round(spec.x??spot.x),y:Math.round(spec.y??spot.y),width,height,
        forgeSheetId:document.documentElement.dataset.forgeSheet || '',...meta,forgeKind:kind};
      // Restore is the native operation that accepts a full object with FORGE-owned metadata.
      // It allocates no external files and rejects ID collisions.
      const scopeMeta=n.currentCanvasScopeMeta();
      return n.canvasHistory.commit(async ()=>{
        if (kind==='link') {
          const existing=n.getState().objects.find(edge=>(edge.forgeFrom===o.forgeFrom && edge.forgeTo===o.forgeTo) || (edge.forgeFrom===o.forgeTo && edge.forgeTo===o.forgeFrom));
          if (existing) return {value:existing};
        }
        const selectionBefore=n.captureSelectionSnapshot();
        const selectionAfter=options.select===false ? selectionBefore : n.selectionSnapshotForIds([id]);
        const entries=[{index:n.getState().objects.length,object:o}];
        const payload=await n.restoreCanvasObjects(entries,selectionAfter,scopeMeta);
        const saved=payload.objects?.find(item=>item.id===id);
        if (!saved) throw Error(words('未能保存卡片','Could not save card'));
        entries[0].object=saved;
        n.restoreEntriesLocally(entries,[saved]);
        n.restoreSelectionSnapshot(selectionAfter); n.refreshKnownObjectIds(); n.render();
        return {value:saved,action:{type:'create',entries,selectionBefore,selectionAfter,scopeMeta}};
      });
    },
    async updateObject(id, patch) {
      const scopeMeta=n.currentCanvasScopeMeta();
      return n.canvasHistory.commit(async ()=>{
        const object=find(id);
        if (!object) throw Error(words('对象已移除','Object has been removed'));
        const fields=Object.keys(patch);
        const before=[{id,patch:Object.fromEntries(fields.map(k=>[k,k==='label' ? object.label||'' : object[k]]))}],after=[{id,patch}];
        const selection=n.captureSelectionSnapshot();
        if (fields.every(k=>object[k]===patch[k])) return {value:object};
        const payload=await n.patchCanvasObjects(after,selection,scopeMeta);
        const saved=payload.objects?.find(o=>o.id===id);
        if (!saved || fields.some(k=>saved[k]!==patch[k])) throw Error(words('改动未完整保存','The change could not be saved in full'));
        n.replaceLocalObjects(payload.objects); n.refreshKnownObjectIds(); n.render();
        return {value:saved,action:{type:'update',before,after,selectionBefore:selection,selectionAfter:selection,scopeMeta}};
      });
    },
    saveText:(id,value)=>api.updateObject(id,{text:value}),
    async link(from,to) {
      if (from===to || !find(from) || !find(to)) throw Error(words('请选择两个不同的对象','Choose two different objects'));
      const old=api.edges().find(e=>(e.from===from && e.to===to)||(e.to===from && e.from===to));
      if (old) return find(old.id);
      return api.createCard({kind:'link', name:label('link'),x:find(from).x,y:find(from).y,width:1,height:1,forgeFrom:from,forgeTo:to},{select:false});
    },
    async unlink(id) {
      const scopeMeta=n.currentCanvasScopeMeta();
      return n.canvasHistory.commit(async ()=>{
        const state=n.getState(),index=state.objects.findIndex(o=>o.id===id),o=state.objects[index];
        if (!o || o.forgeKind!=='link') throw Error(words('只能移除创作关联','Only creator-added links can be removed'));
        const selectionBefore=n.captureSelectionSnapshot();
        const selectionAfter=selectionBefore.ids.includes(id)?n.selectionSnapshotForIds([]):selectionBefore;
        await n.deleteObjectsById([id],scopeMeta);
        state.objects=state.objects.filter(item=>item.id!==id);
        n.restoreSelectionSnapshot(selectionAfter); n.refreshKnownObjectIds(); n.render();
        return {action:{type:'delete',entries:[{object:o,index}],selectionBefore,selectionAfter,scopeMeta}};
      });
    }
  };
  return api;
}

export function decorateCollectionObject(element, o) {
  const kind=cardKind(o);
  if (o.forgeKind) element.dataset.forgeKind=kind;
  if (kind==='image' && !o.layerGroupId) {
    element.classList.add('forge-photo');
    const caption=node('button','forge-photo-caption',o.label || o.name);
    caption.type='button';
    caption.title=words('编辑照片注脚','Edit photo caption');
    caption.setAttribute('aria-label',caption.title+' · '+(o.label || o.name));
    caption.addEventListener('pointerdown',e=>e.stopPropagation());
    caption.addEventListener('click',e=>{e.stopPropagation();document.dispatchEvent(new CustomEvent('forge:edit-caption',{detail:{id:o.id}}));});
    element.append(caption);
    return;
  }
  if (!(kind in names) || !o.forgeKind || kind==='link') return;
  const face=node('div','forge-collection-face');
  const heading=node('strong','forge-collection-title',o.name || label(kind));
  if (kind==='palette') {
    face.append(heading);
    const grid=node('div','forge-swatches');
    for (const color of parseSwatches(o.text)) {
      const chip=node('div','forge-swatch');
      const sample=node('i'); sample.style.backgroundColor=color;
      chip.append(sample,node('small',null,color.toUpperCase())); grid.append(chip);
    }
    face.append(grid);
  } else {
    face.append(node('span','forge-entity-label',label(kind)), heading);
    if (o.text && o.text!==o.name) face.append(node('div','forge-card-body',o.text));
  }
  // Retain native text editing, keyboard shortcuts and movement underneath the visual card.
  face.setAttribute('aria-hidden','true');
  element.append(face);
  if (o.forgeAttachment) return;
  const edit=node('button','forge-collection-open','↗'); edit.type='button';
  const action=(kind==='palette' ? words('编辑色板','Edit palette') : words('在编辑器打开','Open in editor'))+' · '+o.name;
  if (kind==='palette') edit.textContent='✎';
  edit.title=action; edit.setAttribute('aria-label',action);
  edit.addEventListener('pointerdown',e=>e.stopPropagation());
  edit.addEventListener('click',e=>{
    e.stopPropagation(); document.dispatchEvent(new CustomEvent(kind==='palette'?'forge:edit-palette':'forge:open-editor',{detail:{id:o.id}}));
  });
  element.append(edit);
}

const icons={
  note:'M4 3h16v13l-5 5H4z M14 21v-6h6 M8 8h8 M8 11h5',
  palette:'M3 5h18v14H3z M9 5v14 M15 5v14',
  entity:'M4 4h7v7H4z M14 4h6v7h-6z M4 14h7v6H4z M14 17h7 M17.5 13.5v7',
  link:'m10 8 2-2a4 4 0 0 1 6 6l-2 2 M14 16l-2 2a4 4 0 0 1-6-6l2-2 M9 15l6-6'
};
function toolButton(kind,title) {
  const b=node('button');b.type='button';b.title=title;b.setAttribute('aria-label',title);
  b.dataset.tooltip=title;b.dataset.forgeTool=kind;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',icons[kind]);svg.append(p);b.append(svg);
  return b;
}

export function mountWorkspaceCollection(api) {
  const dock=document.querySelector('.tool-dock'),board=document.querySelector('#board'),world=document.querySelector('#world');
  if (!dock || !board || !world || dock.querySelector('[data-forge-tool=palette]')) return;
  const toolbarAnchor=dock.querySelector('[data-view-action=upload]') || dock.firstElementChild;
  const tools={};
  let anchor=toolbarAnchor;
  for (const [key,zh,en] of [['note','添加笔记','Add note'],['palette','添加色板','Add palette'],['entity','添加设定卡','Add game object'],['link','关联两个对象','Connect two objects']]) {
    const b=toolButton(key,words(zh,en));anchor.after(b);anchor=b;tools[key]=b;
    b.addEventListener('click',()=> key==='link'?beginConnection():openForm(key,b));
  }
  const dialog=node('dialog','forge-card-dialog');
  dialog.addEventListener('click', e=>{if(e.target===dialog && (e.offsetX<0 || e.offsetY<0 || e.offsetX>dialog.clientWidth||e.offsetY>dialog.clientHeight))dialog.close()});
  document.body.append(dialog);
  let linking=false, source='', sourceSheet='';
  const tip=node('button','forge-link-hint');tip.type='button';tip.hidden=true;
  tip.addEventListener('click',stop);board.parentElement.append(tip);
  function stop(){
    linking=false;source='';tools.link.setAttribute('aria-pressed','false');tip.hidden=true;board.classList.remove('forge-linking');
  }
  function beginConnection(){
    if(linking){stop();return;}
    api.setActiveTool('select');linking=true;
    const current=api.getSelectedId();
    const o=api.getState()?.objects.find(item=>item.id===current);
    source=o && !['link','board-settings'].includes(cardKind(o)) ? current : '';
    sourceSheet=document.documentElement.dataset.forgeSheet||'';
    tip.textContent=source?words('点击要关联的对象 · 取消','Click the other object · Cancel'):words('点击第一个对象 · 取消','Click the first object · Cancel');
    tip.hidden=false;tools.link.setAttribute('aria-pressed','true');board.classList.add('forge-linking');
  }
  document.addEventListener('forge:sheet-change',stop);
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && linking)stop()});
  board.addEventListener('pointerdown',async event=>{
    if(!linking || event.button!==0)return;
    const el=event.target.closest('.canvas-object[data-id]');if(!el)return;
    const object=api.getState()?.objects.find(o=>o.id===el.dataset.id);
    if(!object || ['link','board-settings'].includes(cardKind(object)))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!source){source=object.id;tip.textContent=words('点击要关联的对象 · 取消','Click the other object · Cancel');return;}
    if(sourceSheet!==(document.documentElement.dataset.forgeSheet||'')){stop();return;}
    if(source===object.id)return;
    const from=source;stop();
    try { await api.link(from,object.id);api.showToast(words('已关联','Connected')); }
    catch(err){api.showToast(err.message);}
  },true);

  const lookup=id=>api.getState()?.objects.find(o=>o.id===id);
  document.addEventListener('forge:edit-palette',e=>{
    const current=lookup(e.detail?.id);
    if(current && cardKind(current)==='palette') openForm('palette',tools.palette,current);
  });
  document.addEventListener('forge:edit-caption',e=>{
    const image=lookup(e.detail?.id);
    if(image && cardKind(image)==='image') editCaption(image);
  });

  function editCaption(object) {
    stop();
    if (dialog.open) dialog.close();
    const isLink=object.forgeKind==='link';
    if (!isLink && cardKind(object)!=='image') return;
    const form=node('form'), heading=node('h2',null,isLink?words('连线名称','Connection label'):words('照片注脚','Photo caption'));
    const input=node('input');input.type='text';input.maxLength=120;input.value=object.label||'';
    input.placeholder=isLink?words('例如：地点参考','e.g. Location reference'):object.name;
    input.setAttribute('aria-label',heading.textContent);
    const bar=node('div','forge-caption-actions');
    const cancel=node('button','forge-form-cancel',words('取消','Cancel'));cancel.type='button';cancel.onclick=()=>dialog.close();
    const save=node('button','forge-form-save',words('保存','Save'));save.type='submit';bar.append(cancel,save);
    form.append(heading,input,bar);
    form.addEventListener('submit',async event=>{
      event.preventDefault();save.disabled=true;
      try {await api.updateObject(object.id,{label:input.value.trim()}); dialog.close();}
      catch(error){api.showToast(error.message);}finally{save.disabled=false;}
    });
    dialog.replaceChildren(form);dialog.showModal();input.focus();input.select();
  }

  function openForm(kind,b,current=null) {
    stop(); if(dialog.open) dialog.close();
    const form=node('form'),title=node('h2',null,current?words('编辑色板','Edit palette'):b.title);
    const close=node('button','forge-form-close','×');close.type='button';close.setAttribute('aria-label',words('关闭','Close'));close.addEventListener('click',()=>dialog.close());
    const head=node('header');head.append(title,close);form.append(head);
    let kinds;
    if(kind==='entity'){
      kinds=node('select');kinds.setAttribute('aria-label',words('对象类型','Object type'));
      for(const name of entityKinds){const opt=node('option',null,label(name));opt.value=name;kinds.append(opt);}
      form.append(kinds);
    }
    const titleField=node('input');titleField.required=true;titleField.maxLength=300;titleField.value=current?.name||''; titleField.placeholder=words('名称','Name');titleField.setAttribute('aria-label',titleField.placeholder);form.append(titleField);
    const content=node('textarea');content.maxLength=2000;content.rows=4;content.placeholder=words('写下设计内容…','Write your design notes…');
    content.setAttribute('aria-label',words('内容','Content'));
    const pickers=node('div','forge-palette-fields');
    if(kind==='palette'){
      const savedColors=parseSwatches(current?.text);
      for (const value of (savedColors.length?savedColors:defaultColors)) {
        const item=node('div','forge-palette-field'), index=pickers.children.length+1;
        const color=node('input');color.type='color';color.value=value;color.setAttribute('aria-label',words('颜色','Color')+' '+index);
        const hex=node('input');hex.type='text';hex.value=value.toUpperCase();hex.pattern='#[0-9A-Fa-f]{6}';hex.maxLength=7;hex.required=true;
        hex.setAttribute('aria-label','HEX '+index);
        color.addEventListener('input',()=>hex.value=color.value.toUpperCase());
        hex.addEventListener('input',()=>{if(/^#[0-9a-f]{6}$/i.test(hex.value))color.value=hex.value;});
        item.append(color,hex);pickers.append(item);
      }
      form.append(pickers);
    } else form.append(content);
    const submit=node('button','forge-form-save',current?words('保存色板','Save palette'):words('添加到画布','Add to canvas'));submit.type='submit';form.append(submit);
    form.addEventListener('submit',async event=>{
      event.preventDefault();const name=titleField.value.trim();if(!name){titleField.focus();return;}
      submit.disabled=true;
      try {
        const text=kind==='palette'?[...pickers.querySelectorAll('input[type=color]')].map(i=>i.value).join(' '):content.value.trim()||name;
        if (current) await api.updateObject(current.id,{name,text});
        else await api.createCard({kind:kinds?.value||kind,name,text});
        dialog.close();
      }catch(e){api.showToast(e.message);}finally{submit.disabled=false;}
    });
    dialog.replaceChildren(form);dialog.showModal();titleField.focus();
  }

  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.classList.add('forge-collection-links');svg.setAttribute('aria-hidden','true');
  world.insertBefore(svg,document.getElementById('objects'));
  const labels=node('div','forge-link-labels'); world.append(labels);
  let lastLines='';
  function drawLinks() {
    const objects=api.getState()?.objects||[], byId=new Map(objects.map(o=>[o.id,o]));
    const parts=api.edges().filter(edge=>byId.get(edge.id)?.forgeKind==='link').map(edge=>{
      const a=byId.get(edge.from), b=byId.get(edge.to);
      const ax=a.x+a.width/2,ay=a.y+a.height/2,bx=b.x+b.width/2,by=b.y+b.height/2;
      return [ax,ay,bx,by,edge.id,edge.label||''];
    });
    const key=JSON.stringify(parts);if(key===lastLines)return;lastLines=key;
    labels.replaceChildren();
    const lines=parts.map(([x,y,u,v,id,title])=>{
      const flag=node('button','forge-link-label',title || '+');
      flag.type='button';flag.dataset.forgeLinkId=id;
      flag.dataset.empty=String(!title);
      flag.style.left=(x+u)/2+'px';flag.style.top=(y+v)/2+'px';
      flag.title=words('编辑连线名称','Edit connection label');
      flag.setAttribute('aria-label',title ? flag.title+' · '+title : flag.title);
      flag.addEventListener('pointerdown',e=>e.stopPropagation());
      flag.addEventListener('click',e=>{e.stopPropagation();const o=lookup(id);if(o)editCaption(o);});
      labels.append(flag);
      const path=document.createElementNS(svg.namespaceURI,'path');
      path.setAttribute('d','M '+x+' '+y+' L '+u+' '+v);return path;
    });
    svg.replaceChildren(...lines);
  }
  document.addEventListener('forge:canvas-change',drawLinks);

  board.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault();});
  board.addEventListener('drop',e=>{
    const images=[...(e.dataTransfer?.files||[])].filter(f=>f.type.startsWith('image/'));
    if(!images.length)return;e.preventDefault();api.uploadImageFiles(images,api.point(e)).catch(error=>api.showToast(error.message));
  });
  document.addEventListener('paste',e=>{
    if(e.defaultPrevented||e.target.closest?.('input,textarea,select,[contenteditable=true],dialog,[role=dialog]')) return;
    const files=[...(e.clipboardData?.files||[])].filter(f=>f.type.startsWith('image/'));
    if(!files.length)return;e.preventDefault();api.uploadImageFiles(files).catch(error=>api.showToast(error.message));
  });
  drawLinks();
}
