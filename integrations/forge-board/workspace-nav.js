// Navigation uses the editor's in-memory board and its viewport-only writer.
// Viewing a stage is independent of its workflow status. Explicit editing uses the native text editor.
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function stageTargets(objects, stage, overviewIds) {
  if (!stage) {
    const ids = new Set(Array.isArray(overviewIds) ? overviewIds : []);
    const overview = objects.filter(o => ids.has(o.id));
    return overview.length ? overview : objects.filter(o => o.forgeRoadmapPart && o.type === 'text');
  }
  const ids = new Set(stage.forgeSourceIds);
  const linked = objects.filter(o => ids.has(o.id));
  return linked.length ? linked : [stage];
}

export function frameObjects(objects, width, height) {
  const visible = objects.filter(o => [o.x, o.y, o.width, o.height].every(Number.isFinite));
  if (!visible.length || width < 1 || height < 1) return null;
  const x = Math.min(...visible.map(o => o.x)), y = Math.min(...visible.map(o => o.y));
  const right = Math.max(...visible.map(o => o.x + o.width));
  const bottom = Math.max(...visible.map(o => o.y + o.height));
  const narrow = width <= 700;
  const left = narrow ? 14 : 82, top = narrow ? 104 : 82;
  const innerWidth = Math.max(1, width - left - (narrow ? 14 : 30));
  const innerHeight = Math.max(1, height - top - (narrow ? 118 : 68));
  const zoom = clamp(Math.min(innerWidth / Math.max(1, right-x), innerHeight / Math.max(1, bottom-y)), 0.12, 1.6);
  return {x:left + (innerWidth - (right-x)*zoom) / 2 - x*zoom,
    y:top + (innerHeight - (bottom-y)*zoom) / 2 - y*zoom, zoom};
}

export function zoomAt(view, factor, x, y) {
  const zoom = clamp(view.zoom * factor, 0.12, 2.2), ratio = zoom / view.zoom;
  return {x:x - (x-view.x)*ratio, y:y - (y-view.y)*ratio, zoom};
}

const paths = {
  frames:'M3 7h8l2 2h8v11H3z M3 7V4h7l2 2h8',
  chevron:'m8 10 4 4 4-4', overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  plus:'M5 12h14 M12 5v14', minus:'M5 12h14', jump:'M7 17 17 7 M7 7h10v10'
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS(svg.namespaceURI, 'path'); path.setAttribute('d', paths[name]);
  svg.append(path); return svg;
}
function button(label, image) {
  const el = document.createElement('button');
  el.type = 'button'; el.title = label; el.setAttribute('aria-label', label);
  if (image) el.append(icon(image));
  return el;
}
const words = {
  zh:{frames:'画布导航', overview:'路线总览', plus:'放大', minus:'缩小', zoom:'当前缩放', go:'定位', back:'返回总览', edit:'编辑节点', show:'查看', current:'进行中',done:'已完成',waiting:'待补充',optional:'可选',pending:'待开始'},
  en:{frames:'Board navigation', overview:'Overview', plus:'Zoom in', minus:'Zoom out', zoom:'Current zoom', go:'Locate', back:'Overview', edit:'Edit node', show:'Open', current:'In progress',done:'Done',waiting:'Needs input',optional:'Optional',pending:'Upcoming'}
};

export function mountWorkspaceNav({getState, getViewport, setViewport, getTool, getSelectedId}) {
  const board = document.getElementById('board'), layer = document.getElementById('objects');
  if (!board || !layer || document.querySelector('.forge-workspace-nav')) return;
  const shell = board.parentElement;
  const nav = document.createElement('nav'); nav.className = 'forge-workspace-nav';
  const frames = button('', 'frames'); frames.className = 'forge-frames-toggle';
  const frameLabel = document.createElement('span');
  frames.append(frameLabel, icon('chevron')); frames.setAttribute('aria-expanded','false');
  const menu = document.createElement('div'); menu.className = 'forge-frames-menu'; menu.hidden = true;
  menu.id = 'forge-frames-menu'; frames.setAttribute('aria-controls',menu.id);
  const zoomBar = document.createElement('div'); zoomBar.className = 'forge-view-controls';
  const home = button('', 'overview'), less = button('', 'minus'), more = button('', 'plus');
  const percent = document.createElement('output'), sep = document.createElement('i');
  zoomBar.append(home, sep, less, percent, more);
  const back = button(''), edit = button('');
  for (const item of [back,edit]) {item.className='forge-nav-context';item.hidden=true;}
  nav.append(back,frames,edit,menu); shell.append(nav, zoomBar);
  let text = words.zh, cards = [], sections = [], activeStage = '', currentBoard = '', lastSignature = '';
  let resizeTarget = null;
  const entryLabel = () => sections.length ? (text===words.zh?'画布起点':'Board start') : text.overview;
  const displayName = entry => text===words.en ? entry?.nameEn || entry?.name : entry?.name;
  function setLabels() {
    for (const [el, label] of [[home,entryLabel()],[frames,text.frames],[more,text.plus],[less,text.minus]]) {
      el.title=label; el.setAttribute('aria-label',label);
    }
    nav.setAttribute('aria-label',text.frames);
    percent.setAttribute('aria-label',text.zoom);
    const current = cards.find(c=>c.forgeRoadmapStage===activeStage);
    const name = displayName(sections.find(section=>section.stage===activeStage)) || displayName(current);
    frameLabel.textContent = name || text.frames;
    frames.setAttribute('aria-label',name ? text.frames+' · '+name : text.frames);
    for (const [control,label] of [[back,sections.length&&text===words.zh?'返回开头':text.back],[edit,text.edit]]) {
      control.hidden = !current;
      control.textContent = label;
      control.setAttribute('aria-label',label);
    }
    edit.title=current ? text.edit+' · '+displayName(current) : text.edit;
  }
  function hideMenu(restore = false) {
    menu.hidden = true; frames.setAttribute('aria-expanded','false');
    if (restore) frames.focus();
  }
  function show(stage = '') {
    const state = getState(), card = cards.find(o => o.forgeRoadmapStage === stage);
    const section = sections.find(item=>item.stage===stage);
    const objects = section ? stageTargets(state.objects,null,section.startIds) :
      stageTargets(state.objects,card,state.forgeWorkflowOverview?.ids);
    const view = frameObjects(objects, board.clientWidth, board.clientHeight);
    if (!view) return;
    setViewport(view); resizeTarget = {stage, view}; activeStage = stage;
    const fromMenu = menu.contains(document.activeElement);
    setLabels(); hideMenu(fromMenu);
  }
  function populateMenu() {
    menu.replaceChildren();
    const overview = button(entryLabel(), 'overview');
    overview.append(document.createTextNode(entryLabel())); overview.addEventListener('click',()=>show());
    menu.append(overview);
    const entries = sections.length ? sections : cards.map(card=>({stage:card.forgeRoadmapStage,name:card.name}));
    for (const entry of entries) {
      const card = cards.find(item=>item.forgeRoadmapStage===entry.stage);
      const title = displayName(entry);
      const item = button(title); item.className = 'forge-nav-stage';
      const name = document.createElement('span'); name.textContent=title;
      const status = document.createElement('small');
      const label=(text===words.en? entry.statusEn : entry.statusLabel) ?? text[card?.forgeStatus] ?? '';
      const review=card?.forgeReviewSources?.length ? (text===words.en?'Review pending':'待复核') : '';
      status.textContent=[label,review].filter(Boolean).join(' · ');
      if (card?.forgeStatus) item.dataset.status=card.forgeStatus;
      item.append(name,status);
      if (card?.forgeGap) item.title=title+' · '+card.forgeGap;
      item.addEventListener('click',()=>show(entry.stage)); menu.append(item);
    }
  }
  function decorate() {
    const state = getState();
    if (!state?.forgeRoadmap || !Array.isArray(state.objects)) return;
    cards = state.objects.filter(o => o.forgeRoadmapStage && o.type === 'text');
    if (!cards.length) return;
    sections = Array.isArray(state.forgeCanvasSections) ? state.forgeCanvasSections : [];
    document.body.classList.add('forge-nav-enabled');
    text = (document.documentElement.dataset.forgeLocale || cards[0].contentLocale)?.startsWith('en') ? words.en : words.zh;
    const signature = JSON.stringify([sections,cards.map(c=>[c.id,c.name,c.forgeStatus,c.forgeGap,c.contentLocale,c.forgeReviewSources])]);
    if (signature !== lastSignature) {lastSignature=signature; setLabels(); populateMenu();}
    for (const box of layer.querySelectorAll('[data-forge-roadmap-stage], [data-forge-flow-target]')) {
      const target = box.dataset.forgeFlowTarget || box.dataset.forgeRoadmapStage;
      const card = cards.find(item => item.forgeRoadmapStage === target);
      if (!card) continue;
      if (!box || box.querySelector('.forge-stage-jump')) continue;
      const jump = button(text.show+' '+(displayName(sections.find(item=>item.stage===target)) || displayName(card)),'jump'); jump.className='forge-stage-jump';
      jump.addEventListener('pointerdown', e => e.stopPropagation());
      jump.addEventListener('dblclick', e => e.stopPropagation());
      jump.addEventListener('click', e => {e.stopPropagation(); show(card.forgeRoadmapStage);});
      box.append(jump);
    }
    if (state.forgeRoadmap.boardId !== currentBoard) {
      currentBoard=state.forgeRoadmap.boardId;
      const anchor=state.forgeWorkflowOverview?.anchor || state.forgeRoadmap.anchor, view=getViewport();
      if (anchor && Math.abs(view.zoom-.72)<.001 && Math.abs(view.x-(32-anchor.x*.72))<2 && Math.abs(view.y-(42-anchor.y*.72))<2) show();
    }
    updateZoom();
  }
  function updateZoom() {
    const view = getViewport(); percent.textContent=Math.round(view.zoom*100)+'%';
    less.disabled=view.zoom<=.12; more.disabled=view.zoom>=2.2;
  }
  function zoom(factor) {
    const h=board.clientHeight, w=board.clientWidth;
    setViewport(zoomAt(getViewport(),factor,w/2,h/2)); resizeTarget=null;
  }
  back.addEventListener('click',()=>{show();frames.focus({preventScroll:true});});
  edit.addEventListener('pointerdown',e=>e.stopPropagation());
  edit.addEventListener('click',()=>{
    const card=cards.find(c=>c.forgeRoadmapStage===activeStage);
    if (!card) return;
    const state=getState();
    const selectedId=getSelectedId?.();
    const selected=state.objects.find(o=>o.id===selectedId && o.type==='text'
      && o.forgeFlowPart?.startsWith('table-') && card.forgeSourceIds?.includes(o.id));
    if (selected) {
      layer.querySelector('[data-id="'+CSS.escape(selected.id)+'"] > .text-content')
        ?.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
      return;
    }
    const startId=sections.find(section=>section.stage===activeStage)?.startIds[0];
    const target=state.objects.find(o=>o.id===startId && o.type==='text') || card;
    const view=frameObjects([target],board.clientWidth,board.clientHeight);
    if (!view) return;
    resizeTarget=null;
    setViewport(view);
    const content=layer.querySelector('[data-id="'+CSS.escape(target.id)+'"] > .text-content');
    content?.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
  });
  home.addEventListener('click',()=>show()); less.addEventListener('click',()=>zoom(1/1.25));
  more.addEventListener('click',()=>zoom(1.25));
  frames.addEventListener('click',()=>{
    menu.hidden=!menu.hidden; frames.setAttribute('aria-expanded',String(!menu.hidden));
  });
  document.addEventListener('pointerdown', e=>{if (!menu.hidden && !nav.contains(e.target)) hideMenu();});
  nav.addEventListener('keydown',e=>{
    if(e.key==='Escape') {e.preventDefault();hideMenu(true);}
    if(!menu.hidden && ['ArrowDown','ArrowUp'].includes(e.key)) {
      e.preventDefault(); const items=[...menu.querySelectorAll('button')], i=items.indexOf(document.activeElement);
      items[(i + (e.key==='ArrowDown'?1:-1) + items.length)%items.length].focus();
    }
  });
  const enabledTools = new Set(['select','hand']);
  function updateTool() { document.body.classList.toggle('forge-jumps-active',enabledTools.has(getTool())); }
  const dock = document.querySelector('.tool-dock');
  if(dock) new MutationObserver(updateTool).observe(dock,{attributes:true,attributeFilter:['class','aria-pressed'],subtree:true});
  updateTool();
  new MutationObserver(decorate).observe(layer,{childList:true});
  const zoomLabel=document.getElementById('zoomLabel');
  if(zoomLabel) new MutationObserver(updateZoom).observe(zoomLabel,{childList:true,characterData:true,subtree:true});
  new ResizeObserver(()=>{
    if (!resizeTarget) return;
    const now=getViewport(), prior=resizeTarget.view;
    if(['x','y','zoom'].every(k=>Math.abs(now[k]-prior[k])<.001)) show(resizeTarget.stage);
  }).observe(board);
  decorate();
}
