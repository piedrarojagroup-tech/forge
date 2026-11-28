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
