const baseStages = [
  ['direction', '游戏方向', 'Game direction', 0, 0],
  ['art', '美术表现', 'Art direction', 1, 0],
  ['gameplay', '核心玩法', 'Gameplay', 2, 0],
  ['camera', '玩法与镜头', 'Gameplay camera', 3, 0],
  ['brief', '简报与评分', 'Brief and review', 3, 1],
  ['keywords', '关键词', 'Visual keywords', 2, 1],
  ['references', '三组参考', 'Reference board', 1, 1],
  ['supplement', 'A · 自己补参考', 'A · Add references', 0, 1],
  ['level', 'B · 整关设计', 'B · Level study', 0, 2],
  ['assets', '确认后拆资产', 'Asset breakdown', 1, 2],
  ['blender', '定稿图与 Blender', 'Art to Blender', 2, 2],
  ['engine', '引擎与地编', 'Engine and level art', 3, 2]
];
const edges = [
  ['direction','art'], ['art','gameplay'], ['gameplay','camera'], ['camera','brief'],
  ['brief','keywords'], ['keywords','references'], ['references','supplement'],
  ['references','level'], ['supplement','level'], ['level','assets'], ['assets','blender'], ['blender','engine']
];
const portfolioStages = [
  ['demo','可玩循环原型','Playable loop',0,-1],
  ['coding','代码与技术交接','Code handoff',1,-1],
  ['gdd','完整 GDD','Game design document',2,-1],
  ['pitch','Pitch Deck','Pitch deck',3,-1]
];
const portfolioEdges = [['level','demo'],['demo','coding'],['brief','gdd'],['gdd','pitch'],['demo','pitch']];
const states = {
  done:['已完成','Done','#337b63'], current:['进行中','Current','#ad4d25'],
  waiting:['待补充','Needs input','#986015'], optional:['可随时补充','Optional','#5c7486'],
  pending:['待开始','Upcoming','#53687c']
};
const checked = value => typeof value === 'string' && value.length <= 360;
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

export function projectRoadmap(board, canvas, update = {}) {
  const before = canvas.forgeRoadmap;
  if (canvas.forgeHandoff?.boardId !== board.boardId || (before && before.boardId !== board.boardId))
    throw new Error('Roadmap requires the matching native board.');
  const locale = (board.languagePreference === 'auto' ? board.resolvedLocale : board.languagePreference) || 'zh-Hans';
  const en = locale === 'en';
  const source = canvas.objects.filter(o => !o.forgeRoadmapPart);
  const ids = new Set(source.map(o => o.id));
  if ('portfolio' in update && typeof update.portfolio !== 'boolean') throw new Error('Invalid portfolio setting.');
  const portfolio = before?.portfolio || update.portfolio === true;
  const stages = portfolio ? [...baseStages,...portfolioStages] : baseStages;
  const rows = new Map(stages.map(([key]) => [key,{}]));
  for (const [key, changed] of Object.entries(update.stages || {})) {
    if (!rows.has(key) || !changed || typeof changed !== 'object') throw new Error('Unknown roadmap stage: ' + key);
    if (Object.keys(changed).some(f => !['status','summary','gap','next','sourceIds'].includes(f)) ||
        ('status' in changed && !Object.hasOwn(states,changed.status)) ||
        ['gap','summary','next'].some(k => k in changed && !checked(changed[k])) ||
        ('sourceIds' in changed && (!Array.isArray(changed.sourceIds) || changed.sourceIds.some(id => !ids.has(id)))))
      throw new Error('Invalid roadmap update: ' + key);
  }
  const reviews = structuredClone(before?.reviews || {});
  const validStages = keys => Array.isArray(keys) && keys.every(key => rows.has(key)) && new Set(keys).size === keys.length;
  if ('resolveReview' in update) {
    if (!validStages(update.resolveReview)) throw new Error('Unknown stage in review resolution.');
    for (const stage of update.resolveReview) delete reviews[stage];
  }
  if ('revisit' in update) {
    const revision = update.revisit;
    if (!revision || !rows.has(revision.stage) || !checked(revision.reason) || !revision.reason.trim() ||
        !validStages(revision.affected)) throw new Error('Invalid roadmap revision.');
    for (const stage of revision.affected) {
      const entries = reviews[stage] || {};
      entries[revision.stage] = revision.reason.trim();
      reviews[stage] = entries;
    }
  }
  const overrides = structuredClone(before?.overrides || {});
  for (const [key, patch] of Object.entries(update.stages || {})) {
    overrides[key] = {...overrides[key],...patch};
  }
  const scene = source.find(o => o.forgeStage === 'rough-level' && o.type === 'image');
  const anchor = before?.anchor || {x:scene?.x ?? 40, y:Math.min(0,...source.map(o => o.y)) - 910};
  const objects = new Map(canvas.objects.map(o => [o.id,o]));
  const records = {};
  const previous = before?.records || {};
  const prefix = 'forge-map-' + board.boardId + '-';
  function place(key, fields) {
    const id = prefix + key;
    const desired = {forgeRoadmapPart:true, ...fields};
    records[id] = desired;
    const old = objects.get(id);
    if (!previous[id]) {
      if (old) throw new Error('Roadmap ID conflict: ' + id);
      objects.set(id,{id,...desired});
    } else if (old) {
      const patch = Object.fromEntries(Object.entries(desired).filter(([k,v]) =>
        !same(previous[id][k],v) && same(old[k],previous[id][k])));
      if (Object.keys(patch).length) objects.set(id,{...old,...patch});
    }
    return objects.get(id);
  }
  function text(key, name, body, x, y, w, h, size, color, metadata = {}) {
    return place(key,{type:'text',name,text:body,x,y,width:w,height:h,fontSize:size,color,contentLocale:locale,...metadata});
  }
  function arrow(key, from, to, a, b) {
    if (!from || !to) return;
    const x=Math.min(a[0],b[0]), y=Math.min(a[1],b[1]);
    place(key,{type:'annotation',name:en?'Stage connection':'阶段连线',annotationKind:'arrow-note',label:'',
      color:'#82968f',strokeWidth:2,x,y,width:Math.max(1,Math.abs(a[0]-b[0])),height:Math.max(1,Math.abs(a[1]-b[1])),
      labelX:a[0]-x,labelY:a[1]-y,tipX:b[0]-x,tipY:b[1]-y,forgeFrom:from.id,forgeTo:to.id});
  }
  const cards = new Map();
  const specs = [];
  for (const [key, zh, english, col, row] of stages) {
    let linked = [];
    if (key === 'brief') linked = source.filter(o => ['brief','review','platform','audience','goal'].includes(o.forgeStage));
    else if (key === 'keywords') linked = source.filter(o => /^forge-ref-.+-words$/.test(o.id));
    else if (key === 'references' || key === 'supplement') linked = source.filter(o => o.id === 'forge-ref-title' || (o.type === 'image' && o.batchId));
    else linked = source.filter(o => o.forgeStage === ({level:'rough-level',assets:'asset-study'}[key] || key));
    let status = 'pending';
    if (['direction','art','gameplay','camera','brief','keywords','references'].includes(key) && linked.length) status = 'done';
    if (key === 'supplement') status = 'optional';
    if (key === 'level' && scene) status = 'current';
    const info = {status,sourceIds:linked.map(o => o.id),...overrides[key]};
    const title = en ? english : zh;
    const labels = states[info.status];
    const reviewSources = Object.entries(reviews[key] || {}).map(([stage,reason]) => ({stage,reason}));
    const reviewLine = reviewSources.length && (en?'Review pending · ':'待复核 · ')+reviewSources.map(entry => entry.reason).join(en?' / ':'／');
    const body = [labels[en?1:0]+'  ·  '+title,info.summary,info.gap && (en?'Need · ':'待补 · ')+info.gap,reviewLine].filter(Boolean).join('\n');
    const lines = body.split('\n').reduce((n,line) => n + Math.max(1,Math.ceil(Array.from(line).reduce((w,c) => w + (c.charCodeAt(0)>255?1:0.58),0)*23/340)),0);
    const height = Math.max(128,Math.ceil(lines*29)+20);
    specs.push({key,col,row,title,body,height,info,reviewSources,color:labels[2]});
    rows.set(key,{...info,title});
  }
  const rowY = [anchor.y+211];
  for (let i=0; i<2; i++) {
    const heights = specs.filter(s => s.row === i).map(s => s.height);
    rowY.push(rowY[i]+Math.max(142,...heights)+37);
  }
  const portfolioY = anchor.y - Math.max(142,...specs.filter(s => s.row === -1).map(s => s.height)) - 74;
  for (const {key,col,row,title,body,height,info,color,reviewSources} of specs) {
    cards.set(key,text(key,title,body,anchor.x + col*402,row === -1 ? portfolioY : rowY[row],360,height,23,color,
      {forgeRoadmapStage:key,forgeStatus:info.status,forgeSourceIds:info.sourceIds,forgeGap:info.gap || '',forgeNext:info.next || '',forgeReviewSources:reviewSources}));
  }
  const active = [...rows.values()].filter(r => r.status==='current' || r.status==='waiting');
  const working = [active.find(r => r.status==='current') || active[0]].filter(Boolean);
  const headline = en?'FORGE · Workflow':'FORGE · 创作路线板';
  text('title',headline,headline,anchor.x,anchor.y,1500,52,38,'#365952');
  const status = working.map(r => [(en?'Current · ':'当前 · ')+r.title,r.gap && (en?'Need · ':'待补 · ')+r.gap,
    r.next && (en?'Next · ':'接下来 · ')+r.next].filter(Boolean).join('\n')).join('\n');
  const header = text('focus',en?'Current stage':'当前位置',status || (en?'Review the stage nodes below.':'查看下方阶段节点。'),
    anchor.x,anchor.y+60,1550,Math.max(118,working.length*96),25,'#a24926');
  for (const [left,right] of portfolio ? [...edges,...portfolioEdges] : edges) {
    const a = cards.get(left), b = cards.get(right);
    if (!a || !b) continue;
    if (a.y === b.y) {
      const forward = b.x > a.x;
      arrow(left+'-'+right,a,b,[forward?a.x+a.width:a.x,a.y+27],[forward?b.x-5:b.x+b.width+5,b.y+27]);
    } else {
      const down = b.y > a.y;
      arrow(left+'-'+right,a,b,[a.x+a.width/2,down?a.y+a.height:a.y],[b.x+b.width/2,down?b.y-6:b.y+b.height+6]);
    }
  }
  const l = cards.get('level');
  if (l && scene) arrow('level-material',l,scene,[l.x+l.width/2,l.y+l.height],
    [scene.x+Math.min(l.width/2,scene.width/2),scene.y-56]);
  for (const [id, fields] of Object.entries(previous)) {
    const object=objects.get(id);
    if (!records[id] && object && Object.entries(fields).every(([k,v]) => same(object[k],v))) objects.delete(id);
  }
  const forgeRoadmap = {boardId:board.boardId,anchor,overrides,records,reviews,portfolio:Boolean(portfolio)};
  const zoom=.72;
  let viewport=update.focus ? {x:32-anchor.x*zoom,y:42-anchor.y*zoom,zoom} : canvas.viewport;
  if (update.focusStage) {
    const card = cards.get(update.focusStage);
    if (!card) throw new Error('Unknown roadmap focus stage.');
    const linked = source.filter(o => card.forgeSourceIds.includes(o.id));
    if (update.sourceId && !linked.some(o => o.id === update.sourceId)) throw new Error('Material is not linked to this stage.');
    const targets = update.sourceId ? linked.filter(o => o.id === update.sourceId) : linked.length ? linked : [card];
    const x = Math.min(...targets.map(o => o.x)), y = Math.min(...targets.map(o => o.y));
    const w = Math.max(...targets.map(o => o.x+o.width))-x;
    const h = Math.max(...targets.map(o => o.y+o.height))-y;
    const scale = Math.min(1.8,1120/Math.max(1,w),600/Math.max(1,h));
    viewport = {x:640-(x+w/2)*scale,y:360-(y+h/2)*scale,zoom:scale};
  }
  const all = [...objects.values()];
  if (same(all,canvas.objects) && same(forgeRoadmap,before) && same(viewport,canvas.viewport)) return {write:false,value:{changed:0}};
  return {state:{...canvas,objects:all,viewport,forgeRoadmap},value:{nodes:stages.length,focus:header?.id}};
}
