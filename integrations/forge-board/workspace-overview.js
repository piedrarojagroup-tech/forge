// A spatial index of this canvas. Moving the view never edits an object.
export function overviewGeometry(objects, view, width, height, mapWidth, mapHeight) {
  if (!(view?.zoom > 0 && width > 0 && height > 0 && mapWidth > 12 && mapHeight > 12)) return null;
  const camera = {x: -view.x / view.zoom, y: -view.y / view.zoom, width: width / view.zoom, height: height / view.zoom};
  let x = camera.x, y = camera.y, right = x + camera.width, bottom = y + camera.height;
  const cards = [];
  for (const obj of objects || []) {
    if (![obj.x, obj.y, obj.width, obj.height].every(Number.isFinite) || obj.width <= 0 || obj.height <= 0) continue;
    cards.push(obj);
    x = Math.min(x, obj.x);
    y = Math.min(y, obj.y);
    right = Math.max(right, obj.x + obj.width);
    bottom = Math.max(bottom, obj.y + obj.height);
  }
  const scale = Math.min((mapWidth - 12) / (right - x), (mapHeight - 12) / (bottom - y));
  return {cards, camera, scale, dx: (mapWidth - (right - x)*scale)/2 - x*scale,
    dy: (mapHeight - (bottom - y)*scale)/2 - y*scale};
}

export function mountWorkspaceOverview(api) {
  const board = document.getElementById('board');
  if (!board || document.querySelector('.forge-overview')) return;
  const zh = !document.documentElement.lang.startsWith('en');
  const root = document.createElement('details');
  root.className = 'forge-overview';
  root.open = !matchMedia('(max-width: 700px)').matches;
  const summary = document.createElement('summary');
  summary.textContent = zh ? '小地图' : 'Minimap';
  const map = document.createElement('canvas');
  map.tabIndex = 0;
  map.setAttribute('aria-label', zh ? '画布小地图，点击或拖动定位，方向键平移' : 'Canvas minimap. Click or drag to navigate, or use the arrow keys.');
  root.append(summary, map);
  board.parentElement.append(root);
  let frame = 0, geometry, drag;
  function draw() {
    frame = 0;
    if (!root.open || !map.clientWidth || !map.clientHeight) return;
    const w = map.clientWidth, h = map.clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (map.width !== Math.round(w*ratio) || map.height !== Math.round(h*ratio)) {
      map.width = Math.round(w*ratio);
      map.height = Math.round(h*ratio);
    }
    const state = api.getState();
    const visible = state?.objects?.filter(card => card.forgeKind !== 'board-settings' && card.forgeKind !== 'link' && api.isVisibleOnSheet?.(card) !== false);
    geometry = overviewGeometry(visible, api.getViewport(), board.clientWidth, board.clientHeight, w, h);
    const ctx = map.getContext('2d');
    if (!ctx || !geometry) return;
    const {cards, camera, scale, dx, dy} = geometry;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const palette = getComputedStyle(map);
    const imageInk = palette.getPropertyValue('--forge-muted').trim();
    const nodeInk = palette.getPropertyValue('--forge-rule').trim();
    const focusInk = palette.getPropertyValue('--forge-focus').trim();
    for (const card of cards) {
      ctx.fillStyle = card.type === 'image' ? imageInk : nodeInk;
      ctx.fillRect(dx+card.x*scale, dy+card.y*scale, Math.max(1, card.width*scale), Math.max(1, card.height*scale));
    }
    const vx = dx+camera.x*scale, vy = dy+camera.y*scale;
    ctx.fillStyle = focusInk;
    ctx.strokeStyle = focusInk;
    ctx.globalAlpha = 0.12;
    ctx.lineWidth = 1.25;
    ctx.fillRect(vx, vy, camera.width*scale, camera.height*scale);
    ctx.globalAlpha = 1;
    ctx.strokeRect(vx, vy, Math.max(1,camera.width*scale), Math.max(1,camera.height*scale));
  }
  function schedule() { if (!frame && root.open) frame = requestAnimationFrame(draw); }
  function move(event, mapping) {
    const rect = map.getBoundingClientRect(), view = api.getViewport();
    api.setViewport({...view, x: board.clientWidth/2-(event.clientX-rect.left-mapping.dx)/mapping.scale*view.zoom,
      y: board.clientHeight/2-(event.clientY-rect.top-mapping.dy)/mapping.scale*view.zoom});
  }
  map.addEventListener('pointerdown', event => {
    if (!geometry || event.button !== 0) return;
    drag = {pointer: event.pointerId, mapping: geometry};
    map.setPointerCapture(event.pointerId);
    move(event, drag.mapping);
  });
  map.addEventListener('pointermove', event => { if (drag?.pointer === event.pointerId) move(event, drag.mapping); });
  map.addEventListener('lostpointercapture', () => { drag = null; });
  map.addEventListener('keydown', event => {
    const shift = {ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key];
    if (!shift) return;
    event.preventDefault();
    const view = api.getViewport();
    api.setViewport({...view,x:view.x+shift[0]*board.clientWidth/4,y:view.y+shift[1]*board.clientHeight/4});
  });
  new MutationObserver(schedule).observe(document.documentElement, {attributes:true, attributeFilter:['data-forge-surface','data-surface']});
  root.addEventListener('toggle', schedule);
  document.addEventListener('forge:canvas-change', schedule);
  document.addEventListener('forge:sheet-change', schedule);
  new ResizeObserver(schedule).observe(board);
  schedule();
}
