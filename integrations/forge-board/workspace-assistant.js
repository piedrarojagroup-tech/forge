// Local specialist checks. Each result distinguishes board evidence from a step that still needs a human or runtime.
const routes = [
  {id:'playtest', matches:/试玩|实机|跑一遍|playtest|replay|test.*build/i, cn:'试玩与复验', en:'Playtest and recheck'},
  {id:'reuse', matches:/复用|重用|库存|资产清单|reuse|inventory/i, cn:'资产复用', en:'Asset reuse'},
  {id:'lighting', matches:/补光|灯光|照明|太暗|太亮|亮度|lighting|fill light|too dark|too bright/i, cn:'灯光检查', en:'Lighting review'},
  {id:'readability', matches:/对照|能不能看|读不清|可读|看得|看清|明不明|镜头|轮影|车辙|compare|readab|silhouette|camera|clue/i, cn:'画面与玩法可读性', en:'Visual and gameplay readability'},
  {id:'handoff', matches:/交接|拆解|先做|计划|下一步|handoff|plan|next step/i, cn:'制作交接', en:'Production handoff'}
];

const normalize = value => value.normalize('NFKC').toLowerCase();
const indexed = file => file.status === 'saved' && file.latest !== false;

function projectCheckFile(files = []) {
  return files.find(file=>indexed(file) && file.category === 'documents' && /^FORGE-Project-Checks\.v\d+\.json$/.test(file.name));
}

async function matchProjectCheck({request, targetId, boardId, checks, objects, files=[], readImageDigest}) {
  if (!boardId || checks?.boardId !== boardId || !Array.isArray(checks.entries)) return;
  const question = normalize(request);
  const hasText = value => typeof value === 'string' && value.trim().length > 0;
  const matches = checks.entries.filter(entry=>
    [entry?.title,entry?.finding,entry?.change,entry?.verify].every(hasText) &&
    Array.isArray(entry.terms) && entry.terms.length && entry.terms.every(group=>
      Array.isArray(group) && group.some(term=>hasText(term) && question.includes(normalize(term)))));
  // A question that matches several saved findings stays open for a fresh check.
  if (matches.length !== 1) return;
  const [entry] = matches;
  if (!Array.isArray(entry.sources) || !entry.sources.length || entry.sources.length > 8) return;
  const selectedImage = objects.find(object=>object.id === targetId)?.src;
  if (selectedImage && !entry.sources.some(source=>objects.some(object=>object.id === source?.assetId && object.src === selectedImage))) return;
  const sources = await Promise.all(entry.sources.map(async source=>{
    if (!hasText(source?.observation)) return;
    if (source.assetId) {
      const image = objects.find(object=>object.id === source.assetId && object.src);
      if (image && /^[a-f0-9]{64}$/.test(source.digest) && await readImageDigest(image) === source.digest) {
        return {image,name:image.name,observation:source.observation};
      }
    } else if (source.name && source.url) {
      const file = files.find(file=>indexed(file) && file.name === source.name && file.url === source.url);
      if (file) return {file,name:file.name,observation:source.observation};
    }
  }));
  if (sources.some(source=>!source)) return;
  return {title:entry.title,finding:entry.finding,change:entry.change,verify:entry.verify,sources};
}

function inspectProjectTask({request, targetId, objects, edges, files, scopeIds=[], locale='', checked}) {
  const t=(cn,en)=>locale.startsWith('en')?en:cn;
  const route=routes.find(item=>item.matches.test(request)) || {id:'design',cn:'设计核对',en:'Design review'};
  const title=t(route.cn,route.en);
  const target=objects.find(object=>object.id===targetId);
  const attached=target ? edges.flatMap(edge=>edge.from===target.id?[edge.to]:edge.to===target.id?[edge.from]:[]) : [];
  const byId=new Map(objects.map(object=>[object.id,object]));
  const related=[...new Set(attached)].map(id=>byId.get(id)).filter(Boolean).slice(0,8);
  const name=target?.label || target?.name || t('当前项目','Current project');
  const registeredName=(target?.name || '').replace(/[\/:*?"<>|]/g,'_').trim();
  const versions=files?.filter(file=>file.status!=='missing' && (file.assetId===target?.id ||
    (registeredName && file.name?.startsWith(registeredName+'.v')))) || [];
  const scoped=scopeIds.map(id=>byId.get(id)).filter(object=>object?.src);
  const before=scoped.find(object=>/雨后现在|现在态|present/i.test(object.name || ''));
  const after=scoped.find(object=>/过去影子|过去态|past/i.test(object.name || ''));
  const pair=route.id==='readability' && before && after ? [before,after] : [];
  const playtestPrefix=target?.id ? '试玩-'+target.id.replace(/[^a-z0-9._-]/gi,'-').replace(/^\.+/,'').slice(0,100)+'.v' : '';
  const priorTests=files?.filter(file=>playtestPrefix && file.status!=='missing' &&
    file.category==='documents' && file.name?.startsWith(playtestPrefix)) || [];
  const playable=files?.filter(file=>file.status!=='missing' && file.latest!==false && file.category==='demo' && /\.html$/i.test(file.name || '')) || [];
  const evidence=[];
  if(target) {
    evidence.push(t('原对象：','Source object: ')+name);
    const excerpt=(target.text || '').trim().slice(0,180);
    if(excerpt) evidence.push(t('现有内容：','Existing note: ')+excerpt);
    if(related.length) evidence.push(t('已关联：','Linked: ')+related.map(o=>o.label||o.name).join('、'));
    if(versions.length) evidence.push(t('已登记的文件：','Registered files: ')+versions.slice(0,4).map(f=>f.name).join('、'));
    else if(!files) evidence.push(t('文件索引暂不可用，本次保留画板证据。','File index unavailable. This check uses board evidence.'));
  } else {
    evidence.push(t('当前任务针对整个项目。选中图或文稿可缩小范围。','This task covers the current project. Select an image or draft to narrow it down.'));
  }

  const needsVisualJudgment=['readability','lighting','design'].includes(route.id);
  const guidance={
    playtest:t('先打开当前登记的网页版本，复现用户指定的动作。记录预期反馈、真实结果和能否重试。','Open the registered Web build and reproduce the requested action. Record expected feedback, observed results, and whether retry works.'),
    reuse:t('先核对原文件与所需用途。保留能直接使用的部件，再明确一个最小改动，注明使用位置和需要检查的比例、接点或材质。','Compare the source with the intended use. Identify reusable parts and the smallest adaptation, with placement, scale, joints, or materials to check.'),
    readability:t('用当前游戏机位打开原图，请 Codex 指出问题里的部位在哪一段开始读不清，并给一个能在同一机位复查的改法。','Open the original at the gameplay camera. Ask Codex where the feature in your question stops reading clearly and for one change you can check from the same view.'),
    lighting:t('用当前机位对照目标位置和附近的主光。请 Codex 判断是遮挡、材质还是光线造成，再选一个最小光照改动做前后对照。','Use the current view to compare the area in question with the nearest key light. Ask Codex to check occlusion, material and lighting, then choose one lighting change to compare.'),
    handoff:t('先写接手人要交的一个结果，再标出源对象、要保留的部分和一个能当场检查的验收动作。','Name the one outcome the next person should deliver, the source object, what to preserve, and one observable acceptance check.'),
    design:t('在当前 Codex 会话打开对应的原图、文稿或模型，再判断问题里的这一处。','Open the relevant original image, draft or model in your current Codex conversation to review this specific issue.')
  }[route.id];
  if(route.id==='playtest') evidence.push(playable.length?t('找到可打开的本地试玩条目：','Found local playable entries: ')+playable.slice(0,3).map(f=>f.name).join('、'):t('文件索引中未找到可打开的 HTML 试玩。','No playable HTML was found in the file index.'));
  if(priorTests.length && route.id==='playtest') evidence.push(t('此对象有已保存的试玩记录。','This object has a saved playtest record.'));
  if(pair.length) evidence.push(t('从当前画板找到两张可对照的图：','Two views from this board: ')+pair.map(o=>o.name).join(' ↔ '));
  const images = [...new Map([target,...related,...scoped].filter(o=>o?.src).map(o=>[o.src,o])).values()].slice(0,5);
  if (checked) return {route:route.id,name,related,pair:[],playable:[],images,
    title:checked.title,finding:checked.finding,guidance:checked.change,verify:checked.verify,sources:checked.sources,
    evidence:checked.sources.map(source=>source.name+' · '+source.observation),nextLabel:t('先改这一处','First change')};
  return {route:route.id,title,name,evidence,guidance,related,pair,images,playable:route.id==='playtest'?[...priorTests].reverse().slice(0,1).concat(playable.slice(0,2)):[],
    nextLabel:t('下一步验证','Next check'),requiresCodex:needsVisualJudgment,pending:needsVisualJudgment
      ? t('当前素材没有与这个问题匹配的已核对证据。可把问题和来源交给当前 Codex 会话继续判断。','There is no verified finding for this question and source revision. Continue in your current Codex conversation with the question and sources.')
      : t('以上是本机项目检查。玩家表现、原始模型与引擎结果需要实际验证。','This check reads the local project. Player behavior, source geometry, and engine results need direct verification.')};
}

export { inspectProjectTask, matchProjectCheck, projectCheckFile };
