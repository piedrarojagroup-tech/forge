// Read the native IDs for each relationship. Proximity on a canvas is not a dependency.
export function projectRelations(objects, explicitLinks) {
  const byId = new Map(objects.filter(o=>!['link','board-settings'].includes(o.forgeKind)).map(o=>[o.id,o]));
  const pairs = new Map();
  function add(from,to,kind,label) {
    if(!byId.has(from)||!byId.has(to)||from===to)return;
    const key=JSON.stringify([from,to,kind]);
    if(!pairs.has(key))pairs.set(key,{from,to,kind,label});
  }
  for(const link of explicitLinks)add(link.from,link.to,'link',link.label);
  for(const o of byId.values()) {
    for(const id of o.forgeSourceIds || [])add(o.id,id,'source');
    if(o.sourceObjectId)add(o.id,o.sourceObjectId,'source');
    if(o.annotationTargetId)add(o.id,o.annotationTargetId,'annotation');
  }
  const neighbors=new Map();
  for(const edge of pairs.values()) {
    for(const id of [edge.from,edge.to]){
      if(!neighbors.has(id))neighbors.set(id,[]);
      neighbors.get(id).push(edge);
    }
  }
  return {byId,neighbors};
}

export function mountProjectRelations(api) {
  const zh=document.documentElement.lang.startsWith('zh');
  const t=(cn,en)=>zh?cn:en;
  const labels={link:t('已连线','Linked'),source:t('来源','Source'),annotation:t('图上标注','Annotation')};
  const make=(tag,css,txt)=>{const e=document.createElement(tag);e.className=css;if(txt)e.textContent=txt;return e;};
  const button=(css,txt,click)=>{const b=make('button',css,txt);b.type='button';b.onclick=click;return b;};
  const name=o=>o?.label || o?.name || o?.text?.split('\n')[0] || o?.id;
  const dialog=make('dialog','fr-map');
  const header=make('header','fr-header'), title=make('h2','',t('对象关系','Object relationships'));
  const close=button('forge-control',t('返回工作台','Back to studio'),()=>dialog.close());
  const body=make('div','fr-body'), index=make('aside','fr-index'), contents=make('section','fr-contents');
  const filter=make('input','forge-field');filter.type='search';filter.placeholder=t('查找对象','Find an object');filter.setAttribute('aria-label',filter.placeholder);
  const indexList=make('div','fr-index-list'),subhead=make('div','fr-subhead');
  const graph=make('div','fr-drawing'),pageNav=make('nav','fr-pages');
  const entries=make('div','fr-entries');
  const presentation=make('div','fr-presentation');
  const modes=[
    ['map',t('关系图','Diagram')],
    ['board',t('画板关联','Board links')]
  ];
  function setMode(mode) {
    dialog.dataset.view=mode;
    for(const control of presentation.children)control.setAttribute('aria-pressed',String(control.value===mode));
  }
  for(const [value,label] of modes){
    const control=button('forge-control',label,()=>setMode(value));
    control.value=value;presentation.append(control);
  }
  setMode('map');
  header.append(title,presentation,close);index.append(filter,indexList);contents.append(subhead,graph,pageNav,entries);body.append(index,contents);dialog.append(header,body);
  dialog.setAttribute('aria-label',title.textContent);document.body.append(dialog);
  let current='',page=0,model,origin,lastObjects,lastSections,lastContent;
  let trail=[],sectionsByObject=new Map();
  const pageSize=6;
  const degrees=id=>model.neighbors.get(id)?.length || 0;
  const systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const reduced=()=>systemMotion.matches || document.documentElement.dataset.forgeMotion==='reduced';
  let motionFrame;
  function recenter(id, source) {
    const focused=document.activeElement;
    const inIndex=indexList.contains(focused), inBack=focused?.classList.contains('fr-back');
    const previous=new Map();
    if(!reduced()){
      for(const pin of graph.querySelectorAll('.fr-pin')){
        if(!previous.has(pin.dataset.objectId) || pin===source){
          previous.set(pin.dataset.objectId,[parseFloat(pin.style.left),parseFloat(pin.style.top)]);
        }
      }
    }
    current=id;page=0;render(previous);
    const next=(inIndex && indexList.querySelector('[aria-current]')) || (inBack && subhead.querySelector('.fr-back')) || graph.querySelector('.fr-center');
    next?.focus({preventScroll:true});
  }
  function choose(id, source) {
    if(id===current)return;
    trail.push(current);recenter(id,source);
  }
  function edgeLabel(edge) {
    if(edge.label)return edge.label;
    if(edge.kind==='source')return edge.from===current?t('取自','Based on'):t('用于','Used in');
    if(edge.kind==='annotation' && edge.from===current)return t('标注原图','Annotated image');
    return labels[edge.kind];
  }
  function openObject(o) {
    if(o.type==='annotation' || api.isVisibleOnSheet?.(o)===false) {
      dialog.close();document.dispatchEvent(new Event('forge:project-canvas'));api.frame(o.id);api.select(o.id);return;
    }
    dialog.close();document.dispatchEvent(new CustomEvent('forge:open-editor',{detail:{id:o.id}}));
  }
  function renderIndex() {
    indexList.replaceChildren();const query=filter.value.trim().toLocaleLowerCase();
    const list=[...model.byId.values()].filter(o=>degrees(o.id) || o.id===current)
      .filter(o=>!query || name(o).toLocaleLowerCase().includes(query));
    for(const o of list) {
      const b=button('fr-record','',()=>choose(o.id));const locationName=sectionsByObject.get(o.id) || (o.sourceObjectId?t('原画布 · 引用','Canvas reference'):t('原画布 · 原件','Canvas original'));
      b.title=name(o)+' · '+locationName+' · '+o.id;
      const label=make('span','fr-record-label',name(o));
      if(model.duplicateNames.has(name(o)))label.append(make('small','fr-record-location',locationName));
      b.append(label,make('small','forge-meta',String(degrees(o.id))));
      if(o.id===current)b.setAttribute('aria-current','true');indexList.append(b);
    }
  }
  function animateRecenter(pins,previous) {
    if(!previous?.size || !pins.length)return;
    const [center]=pins;
    const anchor=previous.get(center.button.dataset.objectId) || [50,50];
    const starts=pins.map(pin=>previous.get(pin.button.dataset.objectId) || anchor);
    const start=performance.now();
    function step(time){
      const t=reduced()?1:Math.min(1,Math.max(0,(time-start)/240));
      const remaining=(1-t)**3;
      let cx,cy;
      pins.forEach(({button,x,y,line,tag},i)=>{
        const px=x+(starts[i][0]-x)*remaining,py=y+(starts[i][1]-y)*remaining;
        button.style.left=px+'%';button.style.top=py+'%';
        if(!line){cx=px;cy=py;return;}
        line.setAttribute('x1',cx*10);line.setAttribute('y1',cy*4.3);
        line.setAttribute('x2',px*10);line.setAttribute('y2',py*4.3);
        tag.style.left=(cx+px)/2+'%';tag.style.top=(cy+py)/2+'%';
      });
      if(t<1)motionFrame=requestAnimationFrame(step);
    }
    step(start);
  }
  function render(previous) {
    cancelAnimationFrame(motionFrame);
    renderIndex();graph.replaceChildren();subhead.replaceChildren();entries.replaceChildren();pageNav.replaceChildren();
    const o=model.byId.get(current);
    if(!o){subhead.append(make('p','',t('画布上连接两个对象后，可以在这里查看。','Connect two objects on the canvas to see their relationship here.')));return;}
    const edges=model.neighbors.get(current)||[];
    if(trail.length)subhead.append(button('forge-control fr-back',t('← 上个对象','← Previous object'),()=>{
      recenter(trail.pop());
    }));
    subhead.append(make('h3','',name(o)),button('forge-control',t('查看原对象','Open object'),()=>openObject(o)));
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 1000 430');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');graph.append(svg);
    const pins=[];
    function pin(obj,x,y,center,kind,edgeName,line) {
      const b=button('fr-pin'+(center?' fr-center':''),'',()=>center?openObject(obj):choose(obj.id,b));
      b.style.left=x+'%';b.style.top=y+'%';b.title=name(obj);b.dataset.kind=kind;
      b.dataset.objectId=obj.id;
      const stamp=make('span','fr-stamp');
      if(obj.src){const img=make('img','');img.src=api.imageUrl(obj);img.alt='';stamp.append(img);}
      else if(obj.type==='annotation' && obj.annotationTargetId && model.byId.get(obj.annotationTargetId)?.src && Number.isFinite(obj.targetAnchorX) && Number.isFinite(obj.targetAnchorY)){
        const parent=model.byId.get(obj.annotationTargetId);
        const w=parent.width,h=parent.height,side=Math.min(w,h)*.30;
        if(side>0){
          const tile=document.createElementNS('http://www.w3.org/2000/svg','svg');
          const image=document.createElementNS(tile.namespaceURI,'image');
          const x=Math.max(0,Math.min(w-side,obj.targetAnchorX*w-side/2));
          const y=Math.max(0,Math.min(h-side,obj.targetAnchorY*h-side/2));
          tile.setAttribute('viewBox',[x,y,side,side].join(' '));tile.setAttribute('aria-hidden','true');
          image.setAttribute('href',api.imageUrl(parent));image.setAttribute('width',w);image.setAttribute('height',h);
          tile.append(image);stamp.append(tile);
        }else stamp.textContent='↗';
      }else stamp.textContent=obj.type==='annotation'?'↗':(name(obj).match(/[\p{L}\p{N}]/u)?.[0]||'•');
      const caption=make('span','fr-pin-name',name(obj));
      b.append(stamp,caption);
      if(!center)b.append(make('span','fr-pin-kind',edgeName || labels[kind]));
      let tag;
      if(line){
        tag=make('span','fr-line-label',edgeName || labels[kind]);tag.dataset.kind=kind;
        tag.setAttribute('aria-hidden','true');tag.style.left=(50+x)/2+'%';tag.style.top=(50+y)/2+'%';
        graph.append(tag);
      }
      graph.append(b);pins.push({button:b,x,y,line,tag});
    }
    pin(o,50,50,true,'main');
    const slice=edges.slice(page*pageSize,(page+1)*pageSize);
    const spots=[[18,27],[80,27],[19,73],[81,73],[50,13],[50,88]];
    slice.forEach((e,i)=>{
      const id=e.from===current?e.to:e.from,target=model.byId.get(id),[x,y]=spots[i];
      const line=document.createElementNS(svg.namespaceURI,'line');line.setAttribute('x1','500');line.setAttribute('y1','215');
      line.setAttribute('x2',String(x*10));line.setAttribute('y2',String(y*4.3));line.dataset.kind=e.kind;svg.append(line);
      pin(target,x,y,false,e.kind,edgeLabel(e),line);
      const b=button('fr-edge-record','',()=>choose(id));b.dataset.kind=e.kind;
      b.append(make('span','fr-edge-kind',edgeLabel(e)),make('span','',name(target)));entries.append(b);
    });
    if(!edges.length)entries.append(make('p','',t('这个对象尚无已记录的关系。','No recorded links for this object.')));
    if(edges.length>pageSize){
      const previous=button('forge-control','‹',()=>{page--;render();}),next=button('forge-control','›',()=>{page++;render();});
      previous.setAttribute('aria-label',t('上一组','Previous group'));next.setAttribute('aria-label',t('下一组','Next group'));
      previous.disabled=page===0;next.disabled=(page+1)*pageSize>=edges.length;
      pageNav.append(previous,make('span','forge-meta',(page+1)+' / '+Math.ceil(edges.length/pageSize)),next);
    }
    animateRecenter(pins,previous);
  }
  filter.oninput=()=>{if(model)renderIndex();};
  function refresh(requested) {
    const state=api.getState();lastObjects=state?.objects;lastSections=state?.forgeCanvasSections;
    lastContent=JSON.stringify([lastObjects,lastSections]);
    model=projectRelations(lastObjects||[],api.projectEdges());
    model.duplicateNames=new Set();const names=new Set();
    for(const o of model.byId.values()){const title=name(o);if(names.has(title))model.duplicateNames.add(title);names.add(title);}
    sectionsByObject=new Map();
    for(const section of api.getState()?.forgeCanvasSections||[]){
      for(const id of section.startIds||[])if(!sectionsByObject.has(id))sectionsByObject.set(id,section.name || section.stage);
    }
    const section=api.getState()?.forgeCanvasSections?.find(s=>/当前|current|in progress/i.test(s.statusLabel || s.statusEn ||''));
    const picture=(section?.startIds||[]).find(id=>model.byId.get(id)?.src && degrees(id));
    current=[requested,current,picture,api.getSelectedId?.(),...model.neighbors.keys()].find(id=>id && model.byId.has(id))||'';
    page=Math.min(page,Math.max(0,Math.ceil(degrees(current)/pageSize)-1));render();
  }
  document.addEventListener('forge:open-relations',e=>{
    if(!dialog.open){origin=document.activeElement;dialog.showModal();}filter.value='';page=0;trail=[];setMode(e.detail?.view==='board'?'board':'map');refresh(e.detail?.id);close.focus();
  });
  document.addEventListener('forge:canvas-change',()=>{
    if(!dialog.open)return;
    const state=api.getState();
    if(state.objects===lastObjects && state.forgeCanvasSections===lastSections)return;
    if(JSON.stringify([state.objects,state.forgeCanvasSections])!==lastContent){refresh();return;}
    lastObjects=state.objects;lastSections=state.forgeCanvasSections;
  });
  dialog.addEventListener('close',()=>{cancelAnimationFrame(motionFrame);if(origin?.isConnected)origin.focus({preventScroll:true});});
}
