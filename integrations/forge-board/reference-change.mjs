import {boardLocale} from './language.mjs';
import {projectRoadmap} from './roadmap.mjs';

const groups = new Set(['feel','form','texture']);
const targetStages = new Set(['level','assets','blender','engine','demo','coding','gdd','pitch']);
const idPattern = /^[a-z0-9_-]{1,78}$/i;
const short = value => typeof value==='string' && Boolean(value.trim()) && value.length<=200;

function publicSource(value) {
  const url = new URL(value);
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password) throw new Error('Use a public reference source URL.');
  return url.href;
}

export function updateReferenceChange(board,canvas,request) {
  if (canvas.forgeHandoff?.boardId!==board.boardId || !canvas.forgeRoadmap || !idPattern.test(request?.id || '')) {
    throw new Error('Reference change needs the current FORGE board and a change ID.');
  }
  const history = canvas.forgeReferenceChanges || {};
  const existing = history[request.id];
  const map = new Map(canvas.objects.map(object=>[object.id,object]));
  const cardId = 'forge-reference-change-'+request.id;
  const english = boardLocale(board)==='en';
  const reviewing = english?'Proposed reference change':'参考变更 · 待确认';
  const approved = english?'Approved reference change':'参考变更 · 已确认';
  if (request.action==='approve') {
    if (existing?.status==='approved') return {write:false,value:{id:request.id,status:'approved'}};
    if (existing?.status!=='proposed') throw new Error('Open the proposed reference change first.');
    const candidate = map.get(existing.candidateId), previous = map.get(existing.previousId);
    if (!candidate || !map.has(cardId) || (existing.previousId && (!previous?.referenceGroup || previous.forgeReferenceStatus==='superseded')) ||
        existing.checks.some(check=>!map.has(check.targetId))) throw new Error('The reference or its downstream work changed. Review again.');
    const affected = [...new Set(existing.checks.map(check=>check.stage))];
    const objects = canvas.objects.map(object=>{
      if (object.id===candidate.id) return {...object,referenceGroup:existing.group,sourceUrl:existing.url,
        sourceCredit:existing.credit,batchId:cardId,forgeReferenceStatus:'active'};
      if (object.id===previous?.id) return {...object,forgeReferenceStatus:'superseded',forgeReplacedBy:candidate.id};
      if (object.id===cardId) return {...object,text:object.text.replace(reviewing,approved),name:approved,forgeStatus:'done'};
      return object;
    });
    const next = {...canvas,objects,
      forgeReferenceChanges:{...history,[request.id]:{...existing,status:'approved'}}};
    const reason = existing.purpose + (english?' (see the reference comparison).':'（见新旧参考对照）。');
    const linked = canvas.forgeRoadmap.overrides?.references?.sourceIds || [];
    const update = {stages:{references:{sourceIds:[...new Set([...linked,cardId,candidate.id])]}},
      ...(affected.length && {revisit:{stage:'references',reason,affected}})};
    return {state:projectRoadmap(board,next,update).state || next,value:{id:request.id,status:'approved',affected}};
  }
  if (request.action!=='propose' || existing || map.has(cardId)) throw new Error('Use a new proposal ID.');
  const candidate = map.get(request.candidateId), previous = map.get(request.previousId);
  if (candidate?.type!=='image' || candidate.forgeReferencePreview || candidate.id===previous?.id ||
      (request.previousId && (!previous?.referenceGroup || previous.forgeReferenceStatus==='superseded'))) {
    throw new Error('Choose an uploaded candidate and, for replacement, an active original reference.');
  }
  const {group=previous?.referenceGroup,purpose,credit,checks=[]} = request;
  const url=publicSource(request.url || candidate.sourceUrl);
  if (!groups.has(group) || !short(purpose) || !short(credit) || !Array.isArray(checks) || checks.length>6 ||
      checks.some(check=>!targetStages.has(check.stage)||!map.has(check.targetId)||!short(check.note))) {
    throw new Error('Specify the reference purpose, credit, and exact checks for downstream work.');
  }
  const anchor=canvas.objects.find(object=>object.forgeRoadmapStage==='reference-update');
  const x=anchor ? anchor.x+anchor.width+100 : Math.max(40,...canvas.objects.map(object=>object.x+object.width+80));
  const y=(anchor?.y || 80)+Object.keys(history).length*860;
  const headline = english?'Original / candidate':'旧图／候选图';
  const lines=[reviewing,headline+': '+(previous?.name || (english?'New addition':'补充'))+' / '+candidate.name,
    purpose,credit+' · '+url,...checks.map(check=>map.get(check.targetId).name+' → '+check.note)];
  const cardHeight=160+checks.length*65;
  const images=(previous?[previous,candidate]:[candidate]).map((object,i)=>{
    const {referenceGroup: _group,batchId: _batch,...visual}=object;
    return {...visual,id:cardId+'-'+i,x:x+i*490,y:y+cardHeight+14,width:470,height:300,
      sourceObjectId:object.id,forgeReferencePreview:true};
  });
  const record={status:'proposed',candidateId:candidate.id,previousId:previous?.id,group,purpose,credit,url,checks};
  const card={id:cardId,type:'text',name:reviewing,text:lines.join('\n'),x,y,width:960,height:cardHeight,
    color:'#26382f',fontSize:20,contentLocale:boardLocale(board),forgeFlowPart:'step',forgeStatus:'waiting',
    forgeRoadmapStage:cardId,forgeSourceIds:[cardId,...images.map(image=>image.id)]};
  const objects = canvas.objects.map(object=>object===anchor?{...object,forgeFlowTarget:cardId}:object);
  return {state:{...canvas,objects:[...objects,card,...images],
    forgeReferenceChanges:{...history,[request.id]:record},
    viewport:{x:82-x*.93,y:92-y*.93,zoom:.93}},value:{id:request.id,status:'proposed',cardId}};
}
