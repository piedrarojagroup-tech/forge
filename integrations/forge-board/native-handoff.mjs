import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { projectRoadmap } from './roadmap.mjs';
import {boardLocale,decisionDisplayText,readProjectLanguage} from './language.mjs';
import {updateReferenceChange} from './reference-change.mjs';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const titles = {
  direction:['世界观','World'], art:['美术风格','Art direction'], gameplay:['核心玩法','Gameplay'],
  camera:['镜头视角','Camera'], platform:['平台','Platform'], audience:['观众','Audience'],
  goal:['作品目标','Creative goal']
};

function confirmedText(board) {
  const brief = board.confirmedBrief || board.briefSummary;
  const legacyConfirmed = board.briefConfirmed === undefined && board.preparedStage === 'result' && board.review;
  if ((!board.briefConfirmed && !legacyConfirmed) || typeof brief !== 'string' || !brief.trim()) {
    throw new Error('Confirm the creative brief in chat before opening the canvas.');
  }
  return brief;
}

// The native editor limits each text object to 2,000 UTF-16 units.
function chunks(text) {
  const result = [];
  let part = '';
  for (const ch of text) {
    if (part.length + ch.length > 1850) { result.push(part); part = ''; }
    part += ch;
  }
  if (part) result.push(part);
  return result;
}

export function handoff(board, canvas) {
  const brief = confirmedText(board);
  const locale = boardLocale(board);
  const english = locale === 'en';
  const previous = canvas.forgeHandoff;
  if (previous && previous.boardId !== board.boardId) throw new Error('Canvas belongs to another FORGE board.');
  const origin = previous?.origin ?? Math.max(40, ...canvas.objects.map(o => o.x + o.width + 70));
  const objects = new Map(canvas.objects.map(o => [o.id,o]));
  const known = {...previous?.records};
  const changed = [];
  const active = new Set();
  let y = 48;

  // Merge each owned field independently, leaving edits, moves and deletions made on the canvas alone.
  function place(id, fields) {
    active.add(id);
    let object = objects.get(id);
    const saved = known[id];
    if (object && !saved) throw new Error('Native object ID conflict: ' + id);
    if (!saved) {
      object = {id, ...fields};
      objects.set(id, object);
      changed.push(id);
    } else if (object) {
      const updates = Object.fromEntries(Object.entries(fields).filter(([k,v]) => saved[k] !== v && object[k] === saved[k]));
      if (Object.keys(updates).length) {
        objects.set(id, {...object,...updates});
        changed.push(id);
      }
    }
    known[id] = fields;
    return objects.get(id);
  }

  function note(id, label, text, parent, meta) {
    const segments = chunks(text);
    let first, last;
    for (const [i, segment] of segments.entries()) {
      const objectId = i ? id + '-part-' + i : id;
      const content = (i === 0 ? label + '\n' : '') + segment;
      const lines = content.split('\n').reduce((n,line) => n + Math.max(1,Math.ceil(Array.from(line).length / 21)), 0);
      const height = 30 * lines + 12;
      const object = place(objectId, {type:'text', name:label, text:content, x:origin, y, width:500,
        height,fontSize:22,color:meta.forgeStage === 'brief' ? '#2f8069' : '#5d748b', ...meta});
      if (i === 0) first = object;
      last = object;
      y += height + 24;
    }
    if (first && parent) {
      const x1 = parent.x + 14, y1 = parent.y + parent.height + 2, x2 = first.x + 14, y2 = first.y - 5;
      const x = Math.min(x1,x2), yy = Math.min(y1,y2);
      place('forge-link-' + id, {type:'annotation', name:english ? 'Decision link' : '决策连线', annotationKind:'arrow-note',
        label:'',color:'#72887e',strokeWidth:2,x,y:yy,width:Math.max(1,Math.abs(x2-x1)),height:Math.max(1,Math.abs(y2-y1)),
        labelX:x1-x,labelY:y1-yy,tipX:x2-x,tipY:y2-yy,forgeFrom:parent.id,forgeTo:first.id});
    }
    return last;
  }

  const briefLabel = english ? 'Creative brief' : '创意简报';
  const renderedBrief = decisionDisplayText(board,{text:brief},locale);
  const start = note('forge-brief-' + board.boardId, briefLabel, renderedBrief, null, {forgeStage:'brief'});
  const ends = new Map();
  for (const node of board.nodes || []) {
    if (!node.id || typeof node.text !== 'string' || !node.text) continue;
    const label = titles[node.stage]?.[english ? 1 : 0] || (english ? 'Decision' : '创意决定');
    ends.set(node.id, note(node.id, label, decisionDisplayText(board,node,locale), node.parent ? ends.get(node.parent) : start,
      {forgeStage:node.stage || 'decision',forgeParent:node.parent || null}));
  }
  if (board.review?.rows?.length) {
    const {total, rows} = board.review;
    const scores = rows.map(row => (english ? (titles[row.axis]?.[1] || row.axis) : row.dimension) + '  ' + row.total + '/10');
    const label = english ? 'Brief assessment' : '简报初评';
    const detail = english ? 'Equal-weight mean; playtesting pending.' : '各项等权平均；仅据简报估算，等待试玩验证。';
    note('forge-review-' + board.boardId, label, [total + '/100', ...scores, detail].join('\n'), ends.get(board.nodes?.at(-1)?.id), {forgeStage:'review'});
  }
  for (const [id,fields] of Object.entries(known)) {
    if (active.has(id)) continue;
    const object = objects.get(id);
    if (object && Object.entries(fields).every(([key,value]) => object[key] === value)) {
      objects.delete(id);
      changed.push(id);
    }
    // Keep ownership of edited objects so a future revision can reconcile them.
    if (!objects.has(id)) delete known[id];
  }
  const metadata = {boardId:board.boardId,origin,records:known};
  if (!changed.length && JSON.stringify(metadata) === JSON.stringify(previous)) return {write:false,value:{changed:0}};
  const viewport = previous ? canvas.viewport : {x:32-origin*0.72,y:40,zoom:0.72};
  return {state:{...canvas,viewport,objects:[...objects.values()],forgeHandoff:metadata},value:{changed:changed.length}};
}

// The native canvas selects and edits these text objects. Decisions still go through Codex chat.
export function placeLevelStudy(board, canvas, imageId, study) {
  confirmedText(board);
  if (canvas.forgeHandoff?.boardId !== board.boardId) throw new Error('Open this board’s creative brief first.');
  const image = canvas.objects.find(object => object.id === imageId && object.type === 'image');
  if (!image) throw new Error('The level study image is missing.');
  const group = 'forge-study-' + imageId;
  const existing = image.forgeStudyGroup === group;
  if (!(image.naturalWidth > 0 && image.naturalHeight > 0)) throw new Error('The level study needs readable image dimensions.');
  const x = Math.max(40, ...canvas.objects.filter(o => o !== image).map(o => o.x + o.width + 80));
  const y = 80, width = 900, height = Math.round(width * image.naturalHeight / image.naturalWidth);
  const columnX = x + width + 32;
  const meta = {forgeStudyGroup:group, forgeStage:'rough-level', forgeStatus:'draft', contentLocale:study.contentLocale};
  function note(key, text, posX, posY, noteWidth, fontSize, color) {
    const lines = text.split('\n').reduce((count, line) =>
      count + Math.max(1, Math.ceil(Array.from(line).length / Math.max(1, Math.floor(noteWidth / fontSize)))), 0);
    return {id:group + '-' + key, type:'text', name:text.split('\n')[0], text, x:posX, y:posY,
      width:noteWidth, height:Math.ceil(fontSize * 1.5 * lines) + 12, fontSize, color, sourceObjectId:image.id, ...meta};
  }
  const title = note('title', study.title, x, y - 54, width, 30, '#375e68');
  const notes = [title];
  let noteY = y;
  for (const [key,text,size] of [['question',study.question,24],
    ...study.options.map((value,index) => ['choice-' + index,value,20]), ['reply',study.hint,17]]) {
    const object = note(key, text, columnX, noteY, 470, size, '#486675');
    notes.push(object);
    noteY += object.height + 14;
  }
  const illustrated = {...image, ...meta, x, y, width, height, name:study.title,
    prompt:[study.title,study.question,...study.options,study.hint].join('\n')};
  if (existing) {
    const currentNotes = new Map(notes.map(n => [n.id,n]));
    const previous = image.forgeStudyNotes || Object.fromEntries(canvas.objects
      .filter(o => o.forgeStudyGroup === group && o.type === 'text').map(o => [o.id,o.text]));
    let changed = 0;
    const objects = canvas.objects.flatMap(o => {
      if (o === image) return [{...o, prompt:illustrated.prompt, name:study.title, contentLocale:study.contentLocale,
        forgeStudyNotes:Object.fromEntries(notes.map(n => [n.id,n.text]))}];
      if (o.forgeStudyGroup !== group || o.type !== 'text') return [o];
      const next = currentNotes.get(o.id);
      currentNotes.delete(o.id);
      if (o.text !== previous[o.id]) return [o];
      if (!next) { changed++; return []; }
      if (o.text === next.text && o.contentLocale === next.contentLocale) return [o];
      changed++;
      return [{...o,text:next.text,name:next.name,height:next.height,contentLocale:next.contentLocale}];
    });
    for (const n of currentNotes.values()) {
      if (Object.hasOwn(previous,n.id)) continue;
      const nearby = objects.filter(o => o.forgeStudyGroup === group && o.type === 'text' && o.id !== group + '-title');
      const reference = nearby[0];
      if (reference) { n.x = reference.x; n.y = Math.max(...nearby.map(o => o.y + o.height)) + 14; }
      objects.push(n);
      changed++;
    }
    if (!changed && image.prompt === illustrated.prompt && image.name === study.title && image.contentLocale === study.contentLocale) {
      return {write:false,value:{imageId, changed:0}};
    }
    return {state:{...canvas,objects}, value:{imageId,changed:changed + 1}};
  }
  illustrated.forgeStudyNotes = Object.fromEntries(notes.map(n => [n.id,n.text]));
  const zoom = 0.78;
  return {state:{...canvas, objects:[...canvas.objects.map(o => o === image ? illustrated : o),...notes],
    selection:image.id, viewport:{x:24 - x*zoom, y:30 - title.y*zoom, zoom}},
    value:{imageId, changed:notes.length + 1}};
}

function validateStudy(study) {
  if (!study || !['en','zh-Hans'].includes(study.contentLocale) ||
      !Array.isArray(study.options) || !study.options.length || study.options.length > 10 ||
      ![study.title,study.question,...study.options,study.hint].every(s => typeof s === 'string' && s.trim() && s.length <= 2000) ||
      typeof study.image !== 'string' || !study.image.trim()) throw new Error('Invalid level study.');
}

export async function locatePlugin(root = process.env.FORGE_CANVAS_PLUGIN_ROOT) {
  if (root) return resolve(root);
  const codexDir = process.env.CODEX_HOME || join(homedir(), '.codex');
  const cache = join(codexDir, 'plugins/cache/personal/codex-canvas');
  const releases = await readdir(cache, {withFileTypes:true}).catch(() => []);
  const version = releases.filter(e=>e.isDirectory() && /^\d+\.\d+\.\d+$/.test(e.name)).map(e=>e.name)
    .sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0];
  if (!version) throw new Error('Set FORGE_CANVAS_PLUGIN_ROOT to your installed Codex Canvas directory or pass --plugin-root.');
  return join(cache,version);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const {values} = parseArgs({options:{thread:{type:'string'},'plugin-root':{type:'string'},study:{type:'string'},roadmap:{type:'string'},reference:{type:'string'}}});
  const thread = values.thread;
  if (!/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(thread || '')) throw new Error('Pass a valid --thread.');
  const boards = join(project,'.local','boards');
  const saved = JSON.parse(await readFile(join(boards,thread,'state.json'),'utf8'));
  const state = {...saved,languagePreference:await readProjectLanguage(boards) ?? saved.languagePreference};
  if ((state.threadId ?? state.boardId) !== thread || !state.boardId) throw new Error('Wrong FORGE thread.');
  if (state.canvasPreference && state.canvasPreference.provider !== 'open-canvas') {
    throw new Error('This thread uses chat or Miro. Choose Open Canvas in the conversation to sync a local board.');
  }
  confirmedText(state);
  const root = await locatePlugin(values['plugin-root']);
  const {canvasIdForThread} = await import(pathToFileURL(join(root,'src/runtime.mjs')));
  const {transformState,readState,addImage} = await import(pathToFileURL(join(root,'src/store.mjs')));
  const canvasId = canvasIdForThread(thread);
  if (!canvasId) throw new Error('Cannot resolve the thread canvas.');
  const options = {canvasId};
  let result;
  if (values.reference) {
    const request = JSON.parse(await readFile(resolve(values.reference),'utf8'));
    result = await transformState(project, options, current => updateReferenceChange(state,current,request));
  } else if (values.roadmap) {
    const update = JSON.parse(await readFile(resolve(values.roadmap),'utf8'));
    result = await transformState(project, options, current => projectRoadmap(state,current,update));
  } else if (values.study) {
    const studyPath = resolve(values.study);
    const study = JSON.parse(await readFile(studyPath,'utf8'));
    validateStudy(study);
    const canvas = await readState(project,options);
    if (canvas.forgeHandoff?.boardId !== state.boardId) throw new Error('Open this board’s creative brief first.');
    if (study.sourceObjectId !== undefined && !canvas.objects.some(o => o.id === study.sourceObjectId && o.type === 'image')) {
      throw new Error('The source image for this revision is not on the current canvas.');
    }
    const image = await addImage(project,{path:resolve(dirname(studyPath),study.image),name:study.title,sourceObjectId:study.sourceObjectId},options);
    if (study.sourceObjectId && image.sourceObjectId !== study.sourceObjectId) {
      throw new Error('The revision must be a distinct image linked to the original.');
    }
    result = await transformState(project, options, current => placeLevelStudy(state,current,image.id,study));
  } else {
    result = await transformState(project, options, canvas => handoff(state,canvas));
  }
  const {refreshBoundFileIndex} = await import('./file-index.mjs');
  await refreshBoundFileIndex(project,thread);
  console.log(JSON.stringify({threadId:thread,canvasId,...result}));
}
