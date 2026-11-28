import { createHash, randomUUID } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { copyFile, link, lstat, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { outputCategories, registerOutput } from './register-output.mjs';
import { registerDiskMedia } from './media-output-files.mjs';
import {boardLocale,decisionDisplayText,readProjectLanguage} from './language.mjs';

const labels = {brief:'项目简报',references:'参考图与来源',level:'关卡、地形与路线','assets-2d':'2D 设计与 PSD','assets-3d':'3D 模型与交换文件',engine:'引擎交接',demo:'可玩 Demo',documents:'文案、GDD 与提案'};
const englishLabels = {brief:'Brief',references:'References and credits',level:'Level and routes','assets-2d':'2D art and PSD','assets-3d':'3D models and exports',engine:'Engine handoff',demo:'Playable prototype',documents:'Writing and design documents'};
const clean = value => String(value).replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').replace(/^\.+/,'').trim().slice(0,90) || 'asset';
async function actualFile(path) {
  try { return (await lstat(path)).isFile(); }
  catch (e) { if (e.code === 'ENOENT') return false; throw e; }
}
async function replaceText(path, value) {
  try { if (await readFile(path,'utf8') === value) return; }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  const temp = path+'.'+randomUUID()+'.tmp';
  try { await writeFile(temp,value,{flag:'wx',mode:0o600}); await rename(temp,path); }
  finally { await rm(temp,{force:true}); }
}
async function downloadAlias(file, assets, key) {
  const hash = createHash('sha256').update(key).update('\0');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const tag = hash.digest('hex');
  const alias = 'FORGE-download-'+tag+'.bin';
  const dest = join(assets,alias);
  try { await link(file,dest); }
  catch (e) {
    if (e.code === 'EEXIST' && await actualFile(dest)) return alias;
    if (!['EXDEV','ENOTSUP','EPERM'].includes(e.code)) throw e;
    const tmp = dest+'.'+randomUUID()+'.tmp';
    try { await copyFile(file,tmp,constants.COPYFILE_FICLONE); await rename(tmp,dest); }
    finally { await rm(tmp,{force:true}); }
  }
  return alias;
}
export async function publishFileIndex(project, thread, assets) {
  project = resolve(project); assets = resolve(assets);
  if (!/^[\w-]{1,128}$/.test(thread)) throw new Error('Invalid thread.');
  const boardDir = join(project,'.local','boards',thread);
  const saved = JSON.parse(await readFile(join(boardDir,'state.json'),'utf8'));
  const bound = JSON.parse(await readFile(join(boardDir,'asset-summary-target.json'),'utf8'));
  if ((saved.threadId ?? saved.boardId) !== thread || !/^canvas\/threads\/[\w-]+\/assets$/.test(bound)
      || relative(project,assets)!==bound || await realpath(assets)!==join(await realpath(project),bound)) throw new Error('File index board binding mismatch.');
  const {DatabaseSync} = await import('node:sqlite');
  const lock = new DatabaseSync(join(boardDir,'file-index-lock.sqlite'));
  try {
    const deadline = Date.now()+60000;
    for (;;) {
      try { lock.exec('BEGIN IMMEDIATE'); break; }
      catch (error) {
        if (error.errcode !== 5 || Date.now()>=deadline) throw error;
        await delay(30);
      }
    }
    return await projectFiles(project,thread,assets,boardDir,saved);
  } finally { lock.close(); }
}
async function projectFiles(project,thread,assets,boardDir,saved) {
  const canvasFile = join(dirname(assets),'codex-canvas.json');
  const canvas = await actualFile(canvasFile) ? JSON.parse(await readFile(canvasFile,'utf8')) : {};
  if (canvas.forgeHandoff && canvas.forgeHandoff.boardId!==saved.boardId) throw new Error('File index canvas mismatch.');
  const locale = boardLocale(saved,await readProjectLanguage(dirname(boardDir)));
  const english = locale === 'en';
  const missing = [];
  const images = (canvas.objects || []).filter(o=>o.type==='image' && !o.forgeReferencePreview);
  for (const image of images) {
    if (!/^\/assets\/[^/?#]+$/.test(image.src || '')) continue;
    const filename = decodeURIComponent(image.src.slice(8));
    if (basename(filename)!==filename || !/\.(png|jpe?g|webp|gif|avif)$/i.test(filename)) continue;
    const file = join(assets,filename);
    const category = image.referenceGroup ? 'references' : image.forgeStage==='rough-level' ? 'level' : 'assets-2d';
    const name = clean(image.name || image.id);
    if (!await actualFile(file)) {missing.push({name,path:file,category,url:null,status:'missing'}); continue;}
    const duplicate = images.filter(o=>o.name===image.name).length>1;
    const logicalName = name+(duplicate ? '-'+clean(image.id) : '')+extname(filename);
    await registerOutput(project,thread,category,file,{name:logicalName});
  }
  async function registerText(category, name, content) {
    const temp = join(boardDir,'.file-index-'+randomUUID()+'.md');
    try {
      await writeFile(temp,content,{flag:'wx',mode:0o600});
      await registerOutput(project,thread,category,temp,{name});
    } finally { await rm(temp,{force:true}); }
  }
  if (saved.briefConfirmed && saved.confirmedBrief) {
    await registerText('brief',english?'Creative Brief.md':'已确认的创意简报.md',
      (english?'# Creative brief':'# 创意简报')+'\n\n'+decisionDisplayText(saved,{text:saved.confirmedBrief},locale)+'\n');
  }
  const credits = images.filter(image=>image.referenceGroup && image.sourceUrl)
    .map(image=>'## '+image.name+'\n\n'+[image.sourceCredit,image.sourceUrl].filter(Boolean).join('\n\n'));
  if (credits.length) await registerText('references',english?'Reference Credits.md':'参考图来源.md',
    [english?'# Reference credits':'# 参考图来源',...credits].join('\n\n')+'\n');
  const demo = join(assets,'FORGE-Playtest.html');
  if (await actualFile(demo)) await registerOutput(project,thread,'demo',demo,{name:english?'Canvas Playtest.html':'画布已有试玩样例.html'});
  await registerDiskMedia(project,thread,canvas);
  const root = join(project,'outputs',thread);
  for (const dir of [join(project,'outputs'),root]) {
    await mkdir(dir,{recursive:true});
    if (await realpath(dir)!==join(await realpath(project),relative(project,dir))) throw new Error('Unsafe output directory.');
  }
  const grouped = [];
  const files = [];
  for (const [category,folder] of Object.entries(outputCategories)) {
    const dir=join(root,folder);
    await mkdir(dir,{recursive:true});
    if (!(await lstat(dir)).isDirectory()) throw new Error('Unsafe output category.');
    const entries=(await readdir(dir,{withFileTypes:true})).filter(e=>e.isFile()&&!e.name.startsWith('.')&&/\.v\d+(?:\.|$)/.test(e.name))
      .map(e=>e.name).sort((a,b)=>a.localeCompare(b,'zh-Hans',{numeric:true}));
    const newest=new Map();
    for (const name of entries) newest.set(name.replace(/\.v\d+(?=\.|$)/,''),name);
    for (const name of entries) {
      const path=join(dir,name);
      const url=await downloadAlias(path,assets,relative(root,path));
      files.push({name,path,category,url,status:'saved',latest:newest.get(name.replace(/\.v\d+(?=\.|$)/,''))===name});
    }
    grouped.push('## '+folder+' · '+(english?englishLabels:labels)[category], '',
      ...(entries.length?entries.map(n=>'- ['+n.replace(/[[\]]/g,'\\$&')+'](./'+folder+'/'+encodeURIComponent(n)+')'):[english?'No files yet.':'暂无文件。']), '');
  }
  const index={threadId:thread,boardId:saved.boardId,libraryPath:root,files:[...files,...missing]};
  const indexHeading = english?'# FORGE project files':'# FORGE 项目文件';
  const indexNote = english?'Open a file to see that version. Browser-only uploads are available under Images & PSD.':
    '同名文件按版本保存。点击文件名打开相应版本。浏览器中单独保存的上传版本可在画布「图片与 PSD」查看。';
  await replaceText(join(root,english?'File Index.md':'文件总览.md'),[indexHeading,'',root,'',indexNote,'',...grouped].join('\n'));
  await replaceText(join(assets,'FORGE-File-Index.json'),JSON.stringify(index));
  return index;
}

export async function refreshBoundFileIndex(project,thread) {
  if (!/^[\w-]{1,128}$/.test(thread)) throw new Error('Invalid thread.');
  const binding=join(project,'.local','boards',thread,'asset-summary-target.json');
  if (!await actualFile(binding)) return;
  const target=JSON.parse(await readFile(binding,'utf8'));
  return publishFileIndex(project,thread,join(project,target));
}
