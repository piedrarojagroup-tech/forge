// Presentation only. Native text, selections, drag handlers and persisted objects stay authoritative.
(() => {
  const layer = document.getElementById('objects');
  const world = document.getElementById('world');
  const board = document.getElementById('board');
  if (!layer || !world || !board || !document.body.classList.contains('forge-workspace')) return;

  // Anchor the dot pattern to board coordinates when panning or zooming.
  let gridFrame = 0;
  function alignGrid() {
    gridFrame = 0;
    if (!world.style.transform) return;
    const { a: zoom, e: x, f: y } = new DOMMatrixReadOnly(world.style.transform);
    if (!(zoom > 0)) return;
    let step = zoom * 28;
    while (step < 14) step *= 2;
    while (step > 32) step /= 2;
    board.style.backgroundSize = step + 'px ' + step + 'px';
    board.style.backgroundPosition = (x % step) + 'px ' + (y % step) + 'px';
  }
  new MutationObserver(() => {
    if (!gridFrame) gridFrame = requestAnimationFrame(alignGrid);
  }).observe(world,{attributes:true,attributeFilter:['style']});
  alignGrid();

  const rows = [
    { key:'intent', zh:'游戏设定', en:'Game direction', stages:['direction','art','gameplay','camera'] },
    { key:'research', zh:'视觉研究', en:'Visual research', stages:['supplement','references','keywords','brief'] },
    { key:'build', zh:'关卡与制作', en:'Level & production', stages:['level','assets','blender','engine'] },
    { key:'delivery', zh:'作品集交付', en:'Portfolio delivery', stages:['demo','coding','gdd','pitch'] }
  ];
  const frameLayer = document.createElement('div');
  frameLayer.className = 'forge-frames';
  frameLayer.setAttribute('aria-hidden','true');
  world.insertBefore(frameLayer, layer);
  const stageKeys = new Set(rows.flatMap(row => row.stages));

  function tag(name, text) {
    const node = document.createElement('span');
    node.className = name;
    node.textContent = text;
    return node;
  }

  function art(el, className, source) {
    if (!source) return;
    const img = document.createElement('img');
    img.className = className;
    img.src = source;
    img.alt = '';
    img.draggable = false;
    el.append(img);
  }

  function frame(key, nodes, label) {
    if (!nodes.length) return;
    const bounds = nodes.map(node => {
      const box = node.style;
      return [parseFloat(box.left),parseFloat(box.top),parseFloat(box.width),parseFloat(box.height)];
    }).filter(box => box.every(Number.isFinite));
    if (!bounds.length) return;
    const x = Math.min(...bounds.map(b => b[0])), y = Math.min(...bounds.map(b => b[1]));
    const right = Math.max(...bounds.map(b => b[0]+b[2])), bottom = Math.max(...bounds.map(b => b[1]+b[3]));
    const result = document.createElement('div');
    result.className = 'forge-frame forge-frame-' + key;
    // Small gaps between the native rows remain free for their connectors.
    Object.assign(result.style, {left:(x-12)+'px',top:(y-10)+'px',
      width:(right-x+24)+'px',height:(bottom-y+20)+'px'});
    if (label) result.append(tag('forge-frame-label',label));
    frameLayer.append(result);
  }

  function decorate() {
    const native = [...layer.querySelectorAll(':scope > .canvas-object')];
    if (!native.length) return;
    const cards = new Map(), refGroups = new Map();
    const focus = native.find(n => n.classList.contains('text-object') &&
      n.dataset.id?.startsWith('forge-map-') && n.dataset.id.endsWith('-focus'));
    const pageLocale = document.documentElement.dataset.forgeLocale;
    const chinese = pageLocale ? pageLocale.startsWith('zh') : /[\u3400-\u9fff]/u.test(focus?.querySelector('.text-content')?.textContent || '');
    for (const object of native) {
      const id = object.dataset.id || '';
      const refGroup = object.dataset.forgeRefGroup || /^forge-ref-(feel|form|texture)-/.exec(id)?.[1];
      if (refGroup) {
        if (!refGroups.has(refGroup)) refGroups.set(refGroup,[]);
        refGroups.get(refGroup).push(object);
      }
      if (!object.classList.contains('text-object') || !id.startsWith('forge-map-')) continue;
      const key = object.dataset.forgeRoadmapStage || id.slice(id.lastIndexOf('-')+1);
      if (stageKeys.has(key)) cards.set(key,object);
      if (object.querySelector(':scope > .forge-face')) continue;
      const original = object.querySelector(':scope > .text-content');
      if (!original || original.isContentEditable) continue;
      const lines = original.textContent.split('\n');
      if (key === 'title') {
        object.classList.add('forge-map-title');
        continue;
      }
      if (key !== 'focus' && !stageKeys.has(key)) continue;
      const face = document.createElement('div');
      face.className = 'forge-face';
      face.setAttribute('aria-hidden','true');
      if (key === 'focus') {
        object.classList.add('forge-map-focus');
        const copy = document.createElement('div');
        copy.className = 'forge-focus-copy';
        for (const line of lines) copy.append(tag('forge-focus-line',line));
        face.append(copy);
        const scene = native.find(el => el.dataset.forgeStage === 'rough-level' && el.classList.contains('image-object'));
        art(face, 'forge-focus-thumb', scene?.querySelector('img')?.getAttribute('src'));
      } else {
        const first = lines.shift();
        const split = /\s+·\s+/.exec(first);
        const heading = split ? first.slice(split.index + split[0].length) : first;
        const status = split ? first.slice(0,split.index) : '';
        const statusCodes = {
          '已完成':'done', 'Done':'done', '进行中':'current', 'Current':'current', '待补充':'waiting',
          'Needs input':'waiting','Optional':'optional','可随时补充':'optional','待开始':'pending','Upcoming':'pending'
        };
        object.classList.add('forge-stage-card');
        object.dataset.stageTone = object.dataset.forgeStatus || statusCodes[status] || 'pending';
        if (status) face.append(tag('forge-card-status',status));
        if (Number(object.dataset.forgeReviewCount) > 0 && !lines.some(line => /复核|review/i.test(line))) {
          face.append(tag('forge-card-gap', chinese ? '上游已改 · 待复核' : 'Upstream change · review'));
        }
        face.append(tag('forge-card-title',heading));
        for (const line of lines) face.append(tag(/^(待补|Need)\s*·/.test(line)?'forge-card-gap':'forge-card-copy',line));
        if (key === 'references') {
          const stack = document.createElement('div');
          stack.className = 'forge-ref-stack';
          for (const group of ['feel','form','texture']) {
            const sample = native.find(el => el.classList.contains('image-object') && el.dataset.forgeRefGroup === group);
            art(stack,'forge-ref-sample',sample?.querySelector('img')?.getAttribute('src'));
          }
          if (stack.childElementCount) face.append(stack);
        }
      }
      object.append(face);
    }
    frameLayer.replaceChildren();
    for (const row of rows) frame(row.key,row.stages.map(s => cards.get(s)).filter(Boolean),chinese?row.zh:row.en);
    for (const [key,nodes] of refGroups) frame('ref-'+key,nodes);
  }
  // Only the direct children of #objects are observed, so opening an editor or rebuilding a face cannot loop.
  new MutationObserver(decorate).observe(layer,{childList:true});
  decorate();
})();

// The colored strip and project menu both lead into real modules of this workspace.
function mountStudioNavigation() {
  const editor = document.querySelector('.forge-context-dialog');
  if (!editor || document.querySelector('.forge-studio-rail')) return false;
  const zh = !document.documentElement.lang.startsWith('en');
  const tr = (cn,en) => zh ? cn : en;
  const ns = 'http://www.w3.org/2000/svg';
  const paths = {
    relations:'M6 7l11 4M6 17l11-6 M7 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M7 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M21 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    home:'M3 10l9-7 9 7v10h-7v-6h-4v6H3z',
    board:'M3 5h12v12H3z M9 3h11v12 M6 13l3-4 3 3',
    editor:'M4 20l5-1L21 7l-4-4L5 15z M14 6l4 4',
    codex:'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1z M12 6v14',
    timeline:'M3 8h18 M5 6v8h4 M12 6v11h4 M18 6v5h3',
    calendar:'M3 5h18v16H3z M7 3v4m10-4v4 M3 10h18 M7 14h2m3 0h2m3 0h1 M7 17h2m3 0h2',
    assets:'M3 8l9-5 9 5-9 5z M3 8v9l9 5 9-5V8 M12 13v9',
    files:'M3 6h7l2 3h9v11H3z',
    plus:'M12 5v14 M5 12h14',
    gear:'M9 3h6l1 3 3 1 2 5-2 4-3 1-1 4H9l-1-4-3-1-2-4 2-5 3-1z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    back:'M16 5l-7 7 7 7', menu:'M4 6h16 M4 12h16 M4 18h16',
    mark:'M3 16 12 3l9 13h-6l-3-5-3 5z M6 20h12'
  };
  function icon(key) {
    const svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',paths[key]); svg.append(path); return svg;
  }
  const sections = [
    ['home','项目首页','Project home'],['board','自由画布','Free canvas'],
    ['editor','设计工作室','Production editor'],['codex','设定库','Project codex'],
    ['relations','对象关系','Object relationships'],['timeline','时间线','Timeline'],['calendar','日历','Calendar'],
    ['assets','资产','Assets'],['files','文件','Files']
  ];
  const targets={assets:'.forge-assets-trigger',files:'.forge-files-trigger'};
  let mobileMenu=false;
  function setMenu(open) {
    mobileMenu=open;
    document.body.classList.toggle('forge-studio-menu-open',open);
    menuButton.setAttribute('aria-expanded',String(open));
    scrim.hidden=!open;
  }
  function navigate(key) {
    setMenu(false);
    if (key==='home' || key==='board') {
      const go=()=>document.dispatchEvent(new Event(key==='home'?'forge:project-home':'forge:project-canvas'));
      if (!editor.open) {go();return;}
      editor.addEventListener('close',go,{once:true});
      editor.querySelector('.fc-back')?.click();
    } else if (key==='editor') {
      if (!editor.open) document.dispatchEvent(new Event('forge:open-editor'));
    } else if (key==='codex') document.dispatchEvent(new Event('forge:open-codex'));
    else if(key==='relations') document.dispatchEvent(new Event('forge:open-relations'));
    else if (key==='calendar'||key==='timeline') document.dispatchEvent(new CustomEvent('forge:open-events',{detail:{view:key}}));
    else if (key==='note' || key==='settings') {
      navigate('board');
      const selector=key==='note'?'[data-forge-tool=note]':'#settingsButton';
      document.querySelector(selector)?.click();
    } else document.querySelector(targets[key])?.click();
  }
  function control(key, label, action, text=true) {
    const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);
    b.append(icon(key)); if(text) b.append(document.createTextNode(label));
    b.addEventListener('click',action);return b;
  }
  const menuButton=control('menu',tr('切换工作区','Workspaces'),()=>setMenu(!mobileMenu),false);
  menuButton.className='forge-studio-menu-toggle';menuButton.setAttribute('aria-expanded','false');
  const header=document.createElement('header');header.className='forge-studio-bar';
  const project=control('back',tr('项目首页','Project home'),()=>navigate('home'));
  const crumb=document.createElement('span');crumb.className='forge-studio-crumb';
  const scene=document.createElement('strong');scene.className='forge-studio-scene';
  header.append(menuButton, project, crumb, scene);document.body.append(header);
  const scrim=control('menu',tr('关闭导航','Close navigation'),()=>setMenu(false),false);
  scrim.hidden=true;scrim.className='forge-studio-scrim';document.body.append(scrim);
  const navs=[];
  const projectPhotos=[],projectNames=[];
  for (const [host,inEditor] of [[document.body,false],[editor,true]]) {
    const nav=document.createElement('nav');nav.className='forge-studio-rail';nav.setAttribute('aria-label',tr('工作台','Studio'));
    const strip=document.createElement('div'); strip.className='forge-studio-strip';
    const brand=control('mark','FORGE',()=>navigate('home'),false);brand.className='forge-studio-brand';strip.append(brand);
    const panel=document.createElement('div');panel.className='forge-studio-menu';
    const projectHead=document.createElement('div');projectHead.className='forge-studio-project';
    const thumbnail=document.createElement('img');thumbnail.alt='';thumbnail.hidden=true;projectPhotos.push(thumbnail);
    const projectText=document.createElement('div'),name=document.createElement('strong'),caption=document.createElement('span');
    name.textContent='FORGE';caption.textContent=tr('项目工作室','Project studio');projectNames.push(name);
    projectText.append(name,caption);projectHead.append(thumbnail,projectText);panel.append(projectHead);
    const add=control('plus',tr('添加笔记','New note'),()=>navigate('note'));add.className='forge-studio-add';panel.append(add);
    for(const [key,cn,en] of sections) {
      if(key==='timeline' || key==='assets') panel.append(document.createElement('hr'));
      const label=tr(cn,en);
      const sideButton=control(key,label,()=>navigate(key));sideButton.dataset.module=key;panel.append(sideButton);
      const slimButton=control(key,label,()=>navigate(key),false);slimButton.dataset.module=key;strip.append(slimButton);
    }
    const settings=control('gear',tr('设置','Settings'),()=>navigate('settings'),false);
    settings.className='forge-studio-settings';
    if(!inEditor)strip.append(settings);
    nav.append(strip,panel);host.append(nav);navs.push([nav,inEditor]);
    if(inEditor) {
      const mobileSelect=document.createElement('select');mobileSelect.className='forge-mobile-switcher';
      mobileSelect.setAttribute('aria-label',tr('切换工作区','Switch workspace'));
      for(const [key,cn,en] of sections){const o=document.createElement('option');o.value=key;o.textContent=tr(cn,en);mobileSelect.append(o);}
      mobileSelect.value='editor';mobileSelect.onchange=()=>{const next=mobileSelect.value;mobileSelect.value='editor';navigate(next);};
      editor.querySelector('.fc-header')?.append(mobileSelect);
    }
  }
  function refresh() {
    const mood=document.body.classList.contains('forge-mood-active');
    for(const [nav,inEditor] of navs) {
      const current=inEditor?'editor':mood?'home':'board';
      for(const b of nav.querySelectorAll('[data-module]')) {
        if (b.dataset.module===current) b.setAttribute('aria-current','page');
        else b.removeAttribute('aria-current');
      }
    }
    const title=document.querySelector('#objects [data-forge-flow-part="title"] .text-content')?.textContent?.split(/[·\n]/)[0]?.trim() || document.querySelector('#projectTitle')?.value || 'FORGE';
    for(const n of projectNames)n.textContent=title;
    const photo=document.querySelector('#objects .image-object img')?.getAttribute('src');
    if(photo) for(const n of projectPhotos) {if(n.getAttribute('src')!==photo)n.src=photo;n.hidden=false;}
    scene.textContent=title;crumb.textContent=tr('工作区','Workspace');
  }
  document.body.classList.add('forge-studio-ready'); refresh();
  document.addEventListener('forge:canvas-change',refresh);
  new MutationObserver(refresh).observe(document.body,{attributes:true,attributeFilter:['class']});
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && mobileMenu) setMenu(false);});
  return true;
}
if (!mountStudioNavigation()) {
  const studioObserver=new MutationObserver(()=>{if(mountStudioNavigation()) studioObserver.disconnect();});
  studioObserver.observe(document.body,{childList:true});
}
