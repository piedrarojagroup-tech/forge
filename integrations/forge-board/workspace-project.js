// Labels and arrow endpoints are stored in the native image object's coordinate space.
export function imageMarks(image,objects) {
  const marks=objects.filter(o=>o.annotationTargetId===image.id && o.annotationKind==='arrow-note');
  if (marks.length && image.width>0 && image.height>0) {
    const shape=(tag,attributes) => {
      const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for (const [k,v] of Object.entries(attributes)) n.setAttribute(k,v);
      return n;
    };
    const overlay=shape('svg',{viewBox:'0 0 '+image.width+' '+image.height,role:'img','aria-label':marks.map(m=>m.label).join(' · ')});
    for (const mark of marks) {
      const x=mark.x+mark.labelX-image.x, y=mark.y+mark.labelY-image.y;
      const tx=mark.targetAnchorX*image.width, ty=mark.targetAnchorY*image.height;
      if (![x,y,tx,ty].every(Number.isFinite)) continue;
      const color=mark.color || '#fff';
      const line={x1:x,y1:y,x2:tx,y2:ty};
      overlay.append(shape('line',{...line,stroke:'#211e22','stroke-width':4}),shape('line',{...line,stroke:color,'stroke-width':2}),shape('circle',{cx:tx,cy:ty,r:3.5,fill:color,stroke:'#211e22'}));
      const label=shape('text',{x,y:y-5,'text-anchor':'middle',fill:color,stroke:'#211e22','stroke-width':3,'paint-order':'stroke','font-size':12,'font-weight':700});
      label.textContent=mark.label;overlay.append(label);
    }
    overlay.classList.add('forge-image-marks');
    return overlay;
  }
  return null;
}

// Present the existing board in its author's order. Opening a page does not write a card.
export function projectPages(state, visible = () => true) {
  const byId = new Map((state?.objects || []).map(card => [card.id, card]));
  const resolve = ids => (ids || []).map(id => byId.get(id)).filter(Boolean);
  const intro = resolve(state?.forgeWorkflowOverview?.ids);
  const sections = state?.forgeCanvasSections || [];
  // Ordinary project boards also use the visual workspace. Display groupings stay
  // in this projection; opening a project never creates or rewrites a native card.
  if (!intro.length || !sections.length) {
    const cards=(state?.objects || []).filter(o=>visible(o) && (o.src || o.type==='text') &&
      !['board-settings','link','document-status','document-version'].includes(o.forgeKind));
    if(!cards.length && !state?.title)return null;
    const fallbackTitle=state.title || 'FORGE';
    const overview=[{text:fallbackTitle,forgeFlowPart:'title'}];
    const groups=sections.map(section=>({step:{text:section.title || section.name || section.stage},
      section,cards:resolve(section.startIds).filter(visible)})).filter(group=>group.cards.length);
    if(!groups.length)groups.push({step:{text:fallbackTitle},section:{stage:'project'},cards});
    return {intro:overview,steps:groups,current:Math.max(0,groups.findIndex(p=>/当前|current|in progress/i.test(p.section.statusLabel || '')))};
  }
  const steps = intro.filter(o => o.forgeFlowPart === 'step').flatMap(step => {
    const section = sections.find(s => s.stage === step.forgeFlowTarget);
    return section ? [{step, section, cards:resolve(section.startIds)}] : [];
  });
  if (!steps.length) return null;
  return {intro, steps, current:Math.max(0,steps.findIndex(p => /当前|current|in progress/i.test(p.section.statusLabel || '')))};
}

export function mountProjectPages(api, mountMoodboard) {
  const el = (tag,cls,text) => {
    const n = document.createElement(tag);
    if (cls) n.className=cls;
    if (text) n.textContent=text;
    return n;
  };
  const zh = !document.documentElement.lang.startsWith('en');
  const t = (a,b) => zh ? a : b;
  const lines = card => (card?.text || card?.name || '').split('\n');
  const btn = (text,fn,cls) => {
    const b=el('button', cls,text); b.type='button'; b.onclick=fn; return b;
  };
  const page=el('section','fp-project');
  page.setAttribute('aria-label',t('项目首页','Project home'));
  page.hidden=true;
  document.body.append(page);
  const home=btn(t('项目首页','Project home'),() => showBoard(),'fp-home');
  home.hidden=true;
  document.querySelector('.project-header')?.prepend(home);
  let active=null, photo=0, initial=true;
  const currentModel=()=>projectPages(api.getState(),o=>api.isVisibleOnSheet?.(o)!==false);
  const framedOnMobile=new Set();
  const mood = mountMoodboard(api, {
    model: currentModel,
    imageMarks: image=>imageMarks(image,api.getState().objects),
    details(stage) { active=stage; photo=0; show(); },
    canvas(anchor) {
      page.hidden=true;mood.hide();
      const board=api.board;board.focus({preventScroll:true});
      if(!anchor || !matchMedia('(max-width: 700px)').matches || framedOnMobile.has(anchor.id))return;
      framedOnMobile.add(anchor.id);
      requestAnimationFrame(()=>{
        const node=document.querySelector('.canvas-object[data-id="'+CSS.escape(anchor.id)+'"]');
        const area=board.getBoundingClientRect(),bounds=node?.getBoundingClientRect();
        if(bounds && bounds.left>=area.left && bounds.right<=area.right &&
            bounds.top>=area.top && bounds.bottom<=area.bottom)return;
        const view=api.frameObjects([anchor],board.clientWidth,board.clientHeight);
        if(view)api.setViewport(view);
      });
    }
  });
  function showBoard() {
    if (!currentModel()) return;
    page.hidden=true; mood.show(active);
  }
  function openDocument(card) {
    document.dispatchEvent(new CustomEvent('forge:open-editor',{detail:{id:card.id}}));
  }
  function show() {
    if (!currentModel()) return;
    page.hidden=false; render();
  }
  function render() {
    const model=currentModel();
    if (!model) return;
    if (!model.steps.some(s=>s.section.stage===active)) active=model.steps[model.current].section.stage;
    const selected=model.steps.find(s=>s.section.stage===active);
    const first=model.intro.find(o=>o.forgeFlowPart==='title');
    const chapter=model.intro.find(o=>o.forgeFlowPart==='chapter');
    const action=model.intro.find(o=>o.forgeFlowPart==='action');
    const bar=el('header','fp-top');
    bar.append(el('strong','fp-wordmark','FORGE'),el('span','fp-product',t('制作工作台','Production workspace')),
      btn(t('返回灵感板','Moodboard'),showBoard,'fp-canvas'), btn(t('进入自由画布 ↗','Open canvas ↗'),()=>{page.hidden=true;home.focus();},'fp-canvas'));
    const wrap=el('div','fp-wrap'), title=el('header','fp-heading');
    title.append(el('h1','',lines(first)[0] || api.getState().title));
    if (chapter) title.append(el('p','',lines(chapter).join('\n')));
    const layout=el('div','fp-layout'), side=el('aside','fp-side');
    const nav=el('nav','fp-steps');
    nav.setAttribute('aria-label',t('项目步骤','Project steps'));
    for (const item of model.steps) {
      const [name,...detail]=lines(item.step);
      const b=btn('',()=>{active=item.section.stage;photo=0;render();},'fp-step');
      b.append(el('strong','',name),el('span','',detail.join('\n')));
      if(item===selected) b.setAttribute('aria-current','step');
      nav.append(b);
    }
    side.append(el('h2','fp-label',t('项目步骤','Project steps')),nav);
    const budget=model.intro.find(o=>o.forgeFlowPart==='task-budget');
    if (budget) side.append(el('p','fp-budget',lines(budget).join('\n')));
    const main=el('main','fp-main');
    const lead=selected===model.steps[model.current] && action ? action : selected.cards.find(o=>o.forgeFlowPart==='chapter') || selected.step;
    const [question,...brief]=lines(lead);
    main.append(el('h2','fp-question',question));
    if (brief.length) main.append(el('p','fp-brief',brief.join('\n')));
    const pictures=selected.cards.filter(o=>o.src);
    if (pictures.length) {
      const image=pictures[photo] || pictures[0], art=el('figure','fp-art');
      const img=el('img'); img.alt=image.name; img.src=api.imageUrl(image);
      const frame=el('div','fp-frame');
      frame.append(img);
      const overlay=imageMarks(image,api.getState().objects);
      if(overlay)frame.append(overlay);
      art.append(frame);
      const tabs=el('figcaption','fp-pictures');
      for (const [i,pic] of pictures.entries()) {
        const b=btn(pic.name,()=>{photo=i;render();});
        b.setAttribute('aria-pressed',String(pic===image)); tabs.append(b);
      }
      art.append(tabs);main.append(art);
    }
    const docs=el('div','fp-docs');
    for(const card of selected.cards.filter(o=>o.type==='text' && o.id!==lead.id)) {
      const [head,...body]=lines(card);
      const item=el('article','fp-doc');
      item.append(btn(head,()=>openDocument(card),'fp-doc-title'));
      if(body.length) item.append(el('p','',body.join('\n')));
      docs.append(item);
    }
    main.append(docs);
    const info=el('div','fp-info');
    for (const obj of model.intro.filter(o=>o.forgeFlowPart==='chapter-note')) info.append(el('p','',lines(obj).join('\n')));
    side.append(info);layout.append(side,main);wrap.append(title,layout);page.replaceChildren(bar,wrap);
  }
  let previousObjects, previousSections, previousOverview, previousReferences, previousTitle, previousContent;
  function sync() {
    const state=api.getState();
    if (!state)return;
    if (state.objects===previousObjects && state.forgeCanvasSections===previousSections &&
        state.forgeWorkflowOverview===previousOverview && state.forgeReferences===previousReferences && state.title===previousTitle)return;
    previousObjects=state.objects;previousSections=state.forgeCanvasSections;
    previousOverview=state.forgeWorkflowOverview;previousReferences=state.forgeReferences;previousTitle=state.title;
    // Native sync can deliver equivalent objects with fresh references. Keep live
    // focus, pan, local drag history and open controls across those refreshes.
    const content=JSON.stringify([state.title,state.objects,state.forgeCanvasSections,state.forgeWorkflowOverview,state.forgeReferences]);
    if(content===previousContent)return;
    previousContent=content;
    delete document.documentElement.dataset.forgeOpening;
    if (!currentModel()) {home.hidden=true;page.hidden=true;mood.hide();return;}
    home.hidden=false;
    if (initial) {initial=false; if (!location.hash || ['#project','#cover'].includes(location.hash)) showBoard();}
    else if (!page.hidden) render();
    else mood.refresh();
  }
  document.addEventListener('forge:canvas-change',sync);
  document.addEventListener('forge:project-home',showBoard);
  document.addEventListener('forge:project-stage',event=>{
    const stage=event.detail?.stage;
    if(currentModel()?.steps.some(item=>item.section.stage===stage)){active=stage;showBoard();}
  });
  document.addEventListener('forge:project-canvas',()=>{page.hidden=true; mood.hide();});
  window.addEventListener('hashchange',()=>{if(['#project','#cover'].includes(location.hash)) showBoard();});
  sync();
}
