// A board view over the original project objects. Captions and the production outline read from those objects.
export function mountMoodboard(api, options) {
  const zh=!document.documentElement.lang.startsWith('en');
  const t=(cn,en)=>zh?cn:en;
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
  const button=(label,fn,cls)=>{const n=el('button',cls,label);n.type='button';n.onclick=fn;return n;};
  const sheet=el('section','fm-mood');sheet.hidden=true;sheet.setAttribute('aria-label',t('项目灵感板','Project moodboard'));
  document.body.append(sheet);
  const toolbar=el('header','fm-tools'), tabs=el('nav','fm-steps'), viewport=el('div','fm-view'),world=el('div','fm-world');
  const mini=el('div','fm-mini'),stats=el('div','fm-zoom'),notice=el('output','fm-notice');
  const minus=button('−',null),plus=button('+',null),fit=button('⛶',null),zoom=el('output','', '100%');
  for(const [node,label] of [[minus,t('缩小','Zoom out')],[plus,t('放大','Zoom in')],[fit,t('全图','Fit board')]])node.setAttribute('aria-label',label);
  stats.append(minus,zoom,plus,fit); viewport.append(world); sheet.append(toolbar,tabs,viewport,notice,mini,stats);
  const scope=location.search, positionsKey='forge.mood.items.'+scope;
  let additions={};try{additions=JSON.parse(localStorage.getItem(positionsKey)) || {};}catch{}
  let stage='',clearGestures,linking=false,first=null,placed=new Map(),model,current,feedbackTimer;
  const stageOf=()=>current?.section.stage;
  const textOf=o=>o?.text || o?.name || '';
  function flash(s){notice.textContent=s;notice.hidden=false;clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>notice.hidden=true,3500);}
  function openCard(o){document.dispatchEvent(new CustomEvent('forge:open-editor',{detail:{id:o.id}}));}
  function addExisting(){
    const dlg=el('dialog','fm-picker');
    const head=el('header');head.append(el('h2','',t('从项目添加','Add from project')),button('×',()=>dlg.close()));
    const search=el('input');search.type='search';search.placeholder=t('搜索原图和原文','Search images and notes');
    const list=el('div','fm-items');
    function filter(){list.replaceChildren();const q=search.value.toLowerCase();
      const objects=api.getState().objects.filter(o=>(o.src || o.type==='text') && !['board-settings','link'].includes(o.forgeKind) && !placed.has(o.id) && (o.name||'').toLowerCase().includes(q));
      for(const o of objects.slice(0,80)){
        const row=button(o.name,()=>{const id=stageOf();additions[id]=[...new Set([...(additions[id]||[]),o.id])];try{localStorage.setItem(positionsKey,JSON.stringify(additions));}catch{}dlg.close();render();});
        if(o.src){const thumb=el('img');thumb.src=api.imageUrl(o);thumb.alt='';row.prepend(thumb);}
        list.append(row);
      }
    }
    search.oninput=filter;dlg.append(head,search,list);document.body.append(dlg);dlg.onclose=()=>dlg.remove();filter();dlg.showModal();search.focus();
  }
  const add=button('＋ '+t('添加素材','Add material'),addExisting);
  const linksButton=button('⤳ '+t('连线','Connect'),()=>{linking=!linking;first=null;linksButton.setAttribute('aria-pressed',String(linking));markLinks(null);if(linking)flash(t('依次点选要关联的两张卡片','Select two cards to connect'));});
  const details=button(t('制作原文 ↗','Production text ↗'),()=>{hide();options.details(stage);});
  const subject=el('strong','fm-name');
  toolbar.append(subject,add,linksButton,details);
  const updateChrome=api.mountMoodboardChrome({sheet,toolbar,tabs,viewport,world,add,linksButton,details,subject,api,t,
    openEditor:()=>{
      const notes=current?.cards.filter(o=>o.type==='text') || [];
      const lead=notes.find(o=>o.forgeFlowPart==='table-cell' && o.text?.includes('\n'))
        || notes.find(o=>o.text?.includes('\n')) || notes[0] || current?.step;
      if(lead)openCard(lead);
    },
    openCanvas:()=>options.canvas(current?.cards.find(o=>o.src) || current?.cards[0])});
  sheet.addEventListener('keydown',e=>{
    if(e.key==='Escape' && linking){
      linking=false;first=null;linksButton.setAttribute('aria-pressed','false');
      markLinks(null);flash(t('已取消连线','Connection canceled'));linksButton.focus();
    }
    e.stopPropagation();
  });
  sheet.addEventListener('keyup',e=>e.stopPropagation());
  notice.hidden=true;
  const displayPhoto=(o,img)=>{img.alt=o.name;img.src=api.imageUrl(o);img.draggable=false;};
  function pick(o){
    if(!linking){openCard(o);return;}
    if (!first){first=o;markLinks(o.id);flash(t('选择第二张卡片','Select the second card'));return;}
    if(first.id===o.id){flash(t('请选择另一张卡片','Choose another card'));return;}
    const from=first.id;
    first=null;linking=false;linksButton.setAttribute('aria-pressed','false');
    api.link(from,o.id).then(()=>{
      drawEdges();markLinks(o.id);flash(t('已关联项目对象','Project objects linked'));
    }).catch(e=>{markLinks(null);flash(e.message);});
  }
  const width=1200,height=670;
  let edges;
  function drawEdges(){
    if(!edges)return;
    edges.replaceChildren();
    for (const edge of api.projectEdges()) {
      const a=placed.get(edge.from),b=placed.get(edge.to);if(!a || !b)continue;
      const line=document.createElementNS('http://www.w3.org/2000/svg','path');
      const x1=a.offsetLeft+a.offsetWidth/2, y1=a.offsetTop+a.offsetHeight/2;
      const x2=b.offsetLeft+b.offsetWidth/2, y2=b.offsetTop+b.offsetHeight/2;
      const mid=(x1+x2)/2;
      line.setAttribute('d','M '+x1+' '+y1+' C '+mid+' '+y1+' '+mid+' '+y2+' '+x2+' '+y2);
      line.dataset.from=edge.from;line.dataset.to=edge.to;edges.append(line);
    }
  }
  function markLinks(id){
    const neighbors=new Set();
    for(const line of edges?.children || []){
      const related=id && (line.dataset.from===id || line.dataset.to===id);
      line.classList.toggle('fm-linked',Boolean(related));
      if(related){neighbors.add(line.dataset.from);neighbors.add(line.dataset.to);}
    }
    for(const [key,node] of placed){
      node.classList.toggle('fm-connected',neighbors.has(key));
      node.classList.toggle('fm-link-source',key===first?.id);
    }
  }
  world.addEventListener('focusin',e=>markLinks(e.target.closest('.mood-card')?.dataset.key));
  world.addEventListener('focusout',e=>{if(!world.contains(e.relatedTarget))markLinks(first?.id);});
  function card(cls,key,pos,title,act){
    const n=button('',act,'mood-card '+cls); n.dataset.key=key;n.title=title;
    const [x,y,w,h,angle]=pos;Object.assign(n.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px',transform:'rotate('+angle+'deg)'});
    world.append(n);return n;
  }
  function photo(o,pos,style=''){
    if(!o?.src || placed.has(o.id))return;
    const n=card('fm-photo '+style,o.id,pos,o.name,()=>{
      if(linking){pick(o);return;}
      n.dispatchEvent(new CustomEvent('forge:select-photo',{bubbles:true}));
    }),img=el('img');
    n.setAttribute('aria-pressed','false');
    n.ondblclick=()=>{if(!linking)openCard(o);};
    n.addEventListener('keydown',event=>{
      if(event.key!=='Enter' || linking)return;
      event.preventDefault();openCard(o);
    });
    displayPhoto(o,img);n.append(img);
    if(style.includes('fm-feature')){
      const overlay=options.imageMarks(o);if(overlay)n.append(overlay);
    }
    n.append(el('span','fm-caption',o.label||o.name));placed.set(o.id,n);
  }
  function note(o,pos,style=''){
    if(!o || placed.has(o.id))return;
    const n=card('fm-note '+style,o.id,pos,o.name,()=>pick(o)),[head,...body]=textOf(o).split('\n');
    n.append(el('strong','',head));if(body.length)n.append(el('p','',body.join('\n')));placed.set(o.id,n);
  }
  function palette(o,pos){
    if(!o?.src)return;
    const n=card('fm-palette','colors-'+o.id,pos,t('从原图取色','Colors sampled from image')+' · '+o.name,()=>openCard(o));
    const img=new Image();img.onload=()=>{
      if(!n.isConnected)return;
      try{
        const c=document.createElement('canvas');c.width=34;c.height=34;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,34,34);
        const pixels=ctx.getImageData(0,0,34,34).data, bins=new Map();
        for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]<180)continue;const rgb=Array.from(pixels.slice(i,i+3));const key=rgb.map(v=>v>>5).join('-');const v=bins.get(key)||{n:0,sum:[0,0,0]};v.n++;rgb.forEach((k,j)=>v.sum[j]+=k);bins.set(key,v);}
        const colors=[];for(const b of [...bins.values()].sort((a,b)=>b.n-a.n)){const rgb=b.sum.map(v=>Math.round(v/b.n));if(colors.every(other=>rgb.reduce((sum,v,j)=>sum+(v-other[j])**2,0)>1400))colors.push(rgb);if(colors.length===4)break;}
        if(!colors.length){n.remove();return;}
        for(const rgb of colors){const hex='#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();const cell=el('span');const chip=el('i');chip.style.background=hex;cell.append(chip,el('small','',hex));n.append(cell);}
      }catch{n.remove();}
    };img.onerror=()=>n.remove();img.src=api.imageUrl(o);
  }
  function layout(){
    clearGestures?.();world.replaceChildren();placed=new Map();const state=api.getState(),byId=new Map(state.objects.map(o=>[o.id,o]));
    edges=document.createElementNS('http://www.w3.org/2000/svg','svg');edges.setAttribute('class','fm-edges');world.append(edges);
    const pics=current.cards.filter(o=>o.src), notes=current.cards.filter(o=>o.type==='text');
    const primaryIds=new Set(pics.map(o=>o.id));
    const refGroup=group=>Object.entries(state.forgeReferences?.records||{}).filter(([,r])=>r.type==='image' && r.referenceGroup===group).map(([id])=>byId.get(id)).filter(o=>o && !primaryIds.has(o.id));
    const feel=refGroup('feel'), form=refGroup('form'), texture=refGroup('texture');
    const rough=state.objects.find(o=>o.src && o.forgeStage==='rough-level' && !primaryIds.has(o.id));
    const active=model.steps[model.current]===current, introAction=model.intro.find(o=>o.forgeFlowPart==='action');
    const lead=active && rough ? rough : pics[0];
    const views=pics.filter(o=>o.id!==lead?.id);
    const chapters=notes.filter(o=>o.forgeFlowPart==='table-cell');
    const action=active && introAction ? introAction : chapters[0] || notes[0];
    const direction=notes.find(o=>o.forgeFlowPart==='action' && o.id!==action?.id) || notes.find(o=>o.id!==action?.id);
    photo(lead,[28,104,687,460,0],'fm-feature');
    photo(views[0],[775,74,374,247,-5],'fm-study');
    photo(views[1],[825,319,350,236,4],'fm-study');
    if(lead)palette(lead,[429,40,190,49,0]);
    note(action,lead?[31,576,684,77,0]:[260,175,565,167,0],'fm-action');
    note(direction,lead?[752,571,386,79,0]:[910,597,214,87,0],'fm-clipping');

    // Secondary material remains on the board. The initial viewport frames the three working views.
    const secondary=[...views.slice(2),...feel,...form,...texture].filter((o,i,all)=>all.findIndex(other=>other.id===o.id)===i);
    for(const [i,o] of secondary.entries()) {
      photo(o,[35+(i%4)*295,714+Math.floor(i/4)*192,242,167,0],'fm-print');
    }
    if(!lead){
      for(const [i,o] of notes.filter(o=>o.id!==action?.id && o.id!==direction?.id).slice(0,8).entries()){
        note(o,[38+(i%3)*354,384+Math.floor(i/3)*136,318,113,0]);
      }
    }
    const extra=additions[stage]||[];
    extra.forEach((id,i)=>{const o=byId.get(id),pos=[280+(i%4)*75,350+(i%3)*48,215,159,-4+i%6];if(o?.src)photo(o,pos,'fm-print');else note(o,pos);});
    clearGestures=api.bindProjectGestures({viewport,world,mini,api,stage,scope,width,height,fitButton:fit,zoomOut:minus,zoomIn:plus,zoomLabel:zoom,onMove:drawEdges});
    requestAnimationFrame(drawEdges);
  }
  world.addEventListener('pointerup',()=>requestAnimationFrame(drawEdges));
  const systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
  function switchStage(item){
    if(item.section.stage===stage)return;
    const forward=model.steps.indexOf(item)>model.steps.indexOf(current);
    const hadFocus=tabs.contains(document.activeElement);
    stage=item.section.stage;first=null;linking=false;
    linksButton.setAttribute('aria-pressed','false');
    render();
    if(hadFocus)tabs.querySelector('[aria-current]')?.focus({preventScroll:true});
    if(systemMotion.matches || document.documentElement.dataset.forgeMotion==='reduced')return;
    // Reveal just the stage's lead illustration (or its production note) inside its saved frame.
    const lead=world.querySelector('.fm-feature') || world.querySelector('.fm-action');
    lead?.animate?.([
      {clipPath:forward?'inset(0 10% 0 0)':'inset(0 0 0 10%)'},
      {clipPath:'inset(0)'}
    ],{duration:200,easing:'cubic-bezier(.2,.75,.25,1)'});
  }
  function render(){
    model=options.model();if(!model)return;
    current=model.steps.find(p=>p.section.stage===stage)||model.steps[model.current];stage=current.section.stage;
    subject.textContent=textOf(model.intro.find(o=>o.forgeFlowPart==='title')).split(' · ')[0] || api.getState().title;
    tabs.replaceChildren();for(const item of model.steps){
      const b=button(textOf(item.step).split('\n')[0],()=>switchStage(item));b.title=textOf(item.step);
      if(item===current)b.setAttribute('aria-current','step');tabs.append(b);
    }
    layout();updateChrome(current);
  }
  function hide(){sheet.hidden=true;document.body.classList.remove('forge-mood-active');clearGestures?.();clearGestures=null;}
  function show(stageToOpen){if(stageToOpen)stage=stageToOpen;document.body.classList.add('forge-mood-active');sheet.hidden=false;render();}
  return {show,hide,refresh:()=>{if(!sheet.hidden)render();}};
}
