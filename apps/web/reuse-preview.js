(() => {
  'use strict';
  const svg = $('startKitImage'), drawing = svg.querySelector('g');
  const sceneButtons = document.querySelectorAll('[data-kit-scene]');
  const ns = 'http://www.w3.org/2000/svg';
  const kinds = { 'ENV-WALL-01':'var(--kit-wall)', 'ENV-STEP-01':'var(--kit-step)', 'MEC-GATE-01':'var(--kit-gate)' };
  let sceneKey = 'A', step = 0, opened = false;
  const scene = () => courtyardReuse.scenes[sceneKey];
  const route = () => scene().routes[$('startKitRoute').value];

  function element(tag, props) {
    const node = document.createElementNS(ns,tag);
    Object.entries(props).forEach(([key,value]) => node.setAttribute(key,value));
    drawing.append(node);
    return node;
  }
  function rotate(x,y,angle) {
    const a = angle * Math.PI / 180;
    return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
  }
  function screen([x,y,z]) {
    return [360+(x+y-11.6)*29, 178+(x-y)*15-z*31];
  }
  function polygon(points,fill,stroke='var(--kit-edge)') {
    const coords = points.map(screen).map(p => p.join(',')).join(' ');
    element('polygon',{points:coords,fill,stroke,'stroke-width':1,'stroke-linejoin':'round'});
  }

  function box(part, instance, opens, tone) {
    const [x,y,z,w,d,h] = part;
    const [,ox,oy,oz,angle] = instance;
    const base = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j]) => {
      let px = x+i*w/2, py = y+j*d/2;
      if (opens) {
        const [rx,ry] = rotate(px+.87,py-.01,82);
        px = rx-.87; py = ry+.01;
      }
      const [rx,ry] = rotate(px,py,angle);
      return [ox+rx,oy+ry,oz+z];
    });
    const top = base.map(([px,py,pz]) => [px,py,pz+h]);
    const side = i => {
      const j = (i+1)%4;
      return { points:[base[i],base[j],top[j],top[i]], tone };
    };
    const faces = [
      { points:top,tone },
      ...base.flatMap((_,i) => {
        const next = base[(i+1)%4];
        const dx = next[0]-base[i][0], dy = next[1]-base[i][1];
        return dy+dx < -.001 ? [side(i)] : [];
      })
    ];
    return faces;
  }

  function paintModule(instance) {
    const [id] = instance;
    const module = courtyardReuse.modules[id];
    return module.parts.flatMap((part,i) => box(part,instance,opened && module.movingPart === i,
      module.movingPart === i ? 'var(--kit-door)' : kinds[id]));
  }

  function draw() {
    const current = scene();
    const points = route();
    drawing.replaceChildren();
    const ground = current.ground.map(([x,y]) => [x,y,0]);
    polygon(ground,'var(--kit-ground)');
    const lower = current.terrace.map(([x,y]) => [x,y,0]);
    const upper = lower.map(([x,y]) => [x,y,.6]);
    lower.forEach((p,i) => {
      const next = (i+1)%lower.length;
      polygon([p,lower[next],upper[next],upper[i]],'var(--kit-side)');
    });
    polygon(upper,'var(--kit-platform)');

    const trace = points.slice(0,points.length-1).map(([x,y,z]) => screen([x,y,z+.026]).join(',')).join(' ');
    element('polyline',{points:trace,fill:'none',stroke:'var(--kit-route)','stroke-opacity':.88,'stroke-width':2,'stroke-dasharray':'6 5'});
    const { point:[cx,cy,cz],angle } = current.clue;
    const cluePoints = [[-.64,.34],[.64,.34],[.64,.45],[-.64,.45]].map(pair => {
      const [x,y] = rotate(...pair,angle);
      return [cx+x,cy+y,cz];
    });
    polygon(cluePoints,'var(--kit-ash)','var(--kit-ash)');
    [0,-.20,-.39].forEach(distance => {
      const [rx,ry] = rotate(0,distance,angle);
      const [x,y] = screen([cx+rx,cy+ry,cz]);
      element('ellipse',{cx:x,cy:y,rx:2.6,ry:1.8,fill:'var(--kit-print)'});
    });

    const depth = face => face.points.reduce((sum,[x,y]) => sum+x-y,0)/face.points.length;
    current.instances.flatMap(paintModule).sort((a,b) => depth(a)-depth(b))
      .forEach(face => polygon(face.points,face.tone));
    const [x,y,z] = points[step];
    const [px,py] = screen([x,y,z+.045]);
    element('circle',{cx:px,cy:py,r:6,fill:'var(--kit-player)',stroke:'var(--kit-player-edge)','stroke-width':2});
    drawing.dataset.frame = String(step);
    drawing.dataset.door = opened ? 'open' : 'closed';
    drawing.dataset.scene = sceneKey;
    const atGate = step === points.length-2;
    const atClue = Math.hypot(x-cx,y-cy) < .025;
    const finished = step === points.length-1;
    $('startKitEvent').textContent = finished ? '已通过门组。切换布局，看看同一批部件摆在哪儿。' :
      opened ? '门组已打开。接着往前走一步。' :
      atGate ? '到达门前，下一步触发开门。' :
      atClue ? '走到线索点，脚印在灰带前停住。' :
      step === 0 ? '绿色点是玩家位置。虚线是当前的预演路线。' :
      '走位 ' + step + ' / ' + (points.length-1);
    $('startKitStep').disabled = finished;
    $('startKitStep').textContent = atGate && !opened ? '打开门' : '走一步';
  }

  function reset() { step = 0; opened = false; draw(); }
  function loadScene(key) {
    sceneKey = key;
    $('startKitRoute').replaceChildren(...Object.keys(scene().routes).map(name => new Option(name,name)));
    $('startKitDescription').textContent = scene().notes;
    $('startKitCounts').textContent = Object.entries(kinds).map(([id]) =>
      scene().instances.filter(([asset]) => asset === id).length + ' × ' + courtyardReuse.modules[id].name + ' ' + id
    ).join(' · ');
    sceneButtons.forEach(button => {
      const active = button.dataset.kitScene === key;
      button.classList.toggle('primary',active);
      button.setAttribute('aria-pressed',String(active));
    });
    reset();
  }
  sceneButtons.forEach(button => { button.onclick = () => loadScene(button.dataset.kitScene); });
  $('startKitRoute').onchange = reset;
  $('startKitReset').onclick = reset;
  $('startKitStep').onclick = () => {
    const atGate = step === route().length-2;
    if (atGate && !opened) opened = true;
    else if (step < route().length-1) step += 1;
    draw();
  };
  loadScene('A');
})();
