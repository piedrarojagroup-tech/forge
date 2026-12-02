import http from 'node:http';
import {spawn} from 'node:child_process';
import {createHash, randomBytes, randomUUID, timingSafeEqual} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {link, mkdir, readFile, readdir, rename, rm, stat, writeFile, open} from 'node:fs/promises';
import {basename, dirname, extname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {pipeline} from 'node:stream/promises';
import {parseArgs} from 'node:util';
import {analyzeMedia, exportLayeredPsd} from './media-codec.mjs';

const LIMIT = 128 * 1024 * 1024;
const key = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const uuid = /^[0-9a-f-]{36}$/;
const fail = (status, message) => Object.assign(new Error(message), {status});
const validTypes = new Set(['.png','.jpg','.jpeg','.webp','.psd']);
const fileName = name => typeof name === 'string' && name.length <= 200 && name === basename(name) &&
  !/[\\/\x00-\x1f\x7f]/.test(name) && validTypes.has(extname(name).toLowerCase());
async function maybe(path) {
  try { return JSON.parse(await readFile(path,'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}
function json(res, status, data) {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
async function sendFile(res,path,mime,name) {
  const info=await stat(path);
  const headers={'Content-Type':mime,'Content-Length':info.size};
  if(name) headers['Content-Disposition']="attachment; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()]/g,c=>'%'+c.charCodeAt(0).toString(16));
  res.writeHead(200,headers);
  await pipeline(createReadStream(path),res);
}
function locations(projectDir,thread,origin) {
  if(!key.test(thread) || !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/.test(origin)) throw Error('Invalid media window context');
  const board=join(resolve(projectDir),'.local','boards',thread);
  const data=join(board,'media');
  const suffix=createHash('sha256').update(origin).digest('hex').slice(0,16);
  return {board,data,store:join(data,'assets'),config:join(data,'listener-'+suffix+'.json'),secret:join(data,'secret-'+suffix+'.json')};
}
async function directories(path) {
  const entries=await readdir(path,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  return entries.filter(e=>e.isDirectory()&&key.test(e.name)).map(e=>e.name);
}
async function writeLimited(req, path, max) {
  if(Number(req.headers['content-length'])>max) throw fail(413,'文件超过 128 MB 上限');
  const file=await open(path,'wx',0o600);
  let total=0;
  try {
    for await(const chunk of req){total+=chunk.length;if(total>max)throw fail(413,'文件超过 128 MB 上限');await file.writeFile(chunk);}
  } finally{await file.close();}
  if(!total)throw fail(400,'文件为空');
  return total;
}
async function getToken(secret) {
  const current=await maybe(secret);
  if(current) return current.token;
  const token=randomBytes(32).toString('hex'), tmp=secret+'.'+randomUUID();
  try {
    await writeFile(tmp,JSON.stringify({token}),{flag:'wx',mode:0o600});
    try {await link(tmp,secret);}catch(e){if(e.code!=='EEXIST')throw e;}
  }finally{await rm(tmp,{force:true});}
  return (await maybe(secret)).token;
}
async function versionList(dir) {
  const ids=(await directories(dir)).filter(i=>uuid.test(i));
  return (await Promise.all(ids.map(i=>maybe(join(dir,i,'version.json'))))).filter(Boolean)
    .sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
}
function original(dir,v){return join(dir,v.id,'original'+extname(v.name).toLowerCase());}
async function addVersion(dir,name,write,createdAt=new Date().toISOString(),id=randomUUID()) {
  await mkdir(dir,{recursive:true,mode:0o700});
  const tmp=join(dir,'.incoming-'+randomUUID());
  await mkdir(tmp,{mode:0o700});
  try {
    const input=join(tmp,'original'+extname(name).toLowerCase());
    const size=await write(input);
    let analysis;
    try {analysis=await analyzeMedia(input,join(tmp,'preview.png'));}
    catch {throw fail(422,'无法解析此图像或 PSD。请检查文件格式、尺寸和压缩方式。');}
    const version={id,name,createdAt,size,kind:analysis.kind,mime:analysis.mime,analysis};
    await writeFile(join(tmp,'version.json'),JSON.stringify(version),{mode:0o600});
    try {await rename(tmp,join(dir,id));}catch(e){if(!['ENOTEMPTY','EEXIST'].includes(e.code))throw e;}
    return (await maybe(join(dir,id,'version.json')));
  } finally{await rm(tmp,{recursive:true,force:true});}
}
async function seedSketch(ctx,assetId,dir) {
  const target=await maybe(join(ctx.board,'asset-summary-target.json'));
  if(!target || !/^canvas\/threads\/[\w-]+\/assets$/.test(target))return;
  const state=await maybe(join(ctx.board,'state.json'));
  const item=state?.assetSummary?.items?.find(v=>v.id===assetId);
  if(!item) return;
  const assetDir=join(ctx.projectDir,target);
  const canvas=await maybe(join(dirname(assetDir),'codex-canvas.json'));
  if(canvas?.forgeHandoff?.boardId!==ctx.thread)return;
  const sketch=canvas.objects?.find(o=>o.type==='image'&&o.forgeStage==='asset-study'&&
    (o.name===item.name||o.name===o.forgeAssetKey+' · '+item.name));
  if(!sketch?.src)return;
  const filename=basename(sketch.src), ext=extname(filename).toLowerCase();
  if(!validTypes.has(ext)||ext==='.psd')return;
  const digest=createHash('sha256').update(sketch.id).digest('hex');
  const id=[digest.slice(0,8),digest.slice(8,12),digest.slice(12,16),digest.slice(16,20),digest.slice(20,32)].join('-');
  if(await maybe(join(dir,id,'version.json')))return;
  const src=join(assetDir,filename),name=item.name.replace(/[\\/\x00-\x1f]/g,'_')+ext;
  await addVersion(dir,name,async path=>{const info=await stat(src);if(info.size>LIMIT)throw fail(413,'画布图像过大');await pipeline(createReadStream(src), (await import('node:fs')).createWriteStream(path,{flags:'wx',mode:0o600}));return info.size;},sketch.createdAt||new Date().toISOString(),id);
}
async function refreshPublishedFiles(projectDir, thread, board) {
  const target = await maybe(join(board,'asset-summary-target.json'));
  if (!target || !/^canvas\/threads\/[a-zA-Z0-9_-]+\/assets$/.test(target)) return;
  const {publishFileIndex} = await import('./file-index.mjs');
  await publishFileIndex(projectDir,thread,join(projectDir,target));
}
export function createMediaHandler(ctx) {
  const pendingSeeds=new Map();
  return async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    try {
      const caller=req.headers.origin;
      if(caller && caller!==ctx.origin)throw fail(403,'Origin denied');
      if(caller){res.setHeader('Access-Control-Allow-Origin',caller);res.setHeader('Vary','Origin');}
      if(req.method==='OPTIONS'){
        res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Private-Network','true');
        res.writeHead(204);res.end();return;
      }
      const got=Buffer.from(req.headers.authorization||''),want=Buffer.from('Bearer '+ctx.token);
      if(got.length!==want.length || !timingSafeEqual(got,want))throw fail(403,'Invalid media capability');
      const url=new URL(req.url,'http://127.0.0.1');
      if(req.method==='GET'&&url.pathname==='/health')return json(res,200,{thread:ctx.thread,origin:ctx.origin});
      if (url.pathname === '/attachments' && req.method === 'POST') {
        const id = randomUUID();
        const directory = join(ctx.data, 'attachments');
        await mkdir(directory, {recursive:true, mode:0o700});
        const target = join(directory, id);
        try {
          const size = await writeLimited(req, target, LIMIT);
          return json(res, 201, {id, size});
        } catch (error) {
          await rm(target, {force:true});
          throw error;
        }
      }
      if (req.method === 'GET' && url.pathname.startsWith('/attachments/')) {
        const id = url.pathname.slice('/attachments/'.length);
        if (!uuid.test(id)) throw fail(404,'找不到附件');
        try {
          return await sendFile(res,join(ctx.data,'attachments',id),'application/octet-stream',id);
        } catch (error) {
          if (error.code === 'ENOENT') throw fail(404,'找不到附件');
          throw error;
        }
      }
      if(req.method==='GET'&&url.pathname==='/assets'){
        const s=await maybe(join(ctx.board,'state.json'));
        const names=new Map(s?.assetSummary?.items?.map(v=>[v.id,v.name]));
        const ids=await directories(ctx.store);
        return json(res,200,{assets:ids.map(assetId=>({assetId,name:names.get(assetId)||assetId}))});
      }
      const [,prefix,assetId,action,versionId,part,...tail]=url.pathname.split('/');
      if(prefix!=='assets'||!key.test(assetId||'')||tail.length)throw fail(404,'未找到素材');
      const dir=join(ctx.store,assetId);
      if(!action && req.method==='GET') {
        if(!pendingSeeds.has(assetId)) pendingSeeds.set(assetId,seedSketch(ctx,assetId,dir).finally(()=>pendingSeeds.delete(assetId)));
        await pendingSeeds.get(assetId);
        return json(res,200,{assetId,versions:await versionList(dir)});
      }
      if(!action && req.method==='POST'){
        const name=url.searchParams.get('name');
        if(!fileName(name))throw fail(400,'支持 PNG、JPEG、WebP、PSD，请保留原扩展名');
        const version = await addVersion(dir,name,p=>writeLimited(req,p,LIMIT));
        // Keep the upload receipt even if its independent files projection needs retry.
        try { await refreshPublishedFiles(ctx.projectDir,ctx.thread,ctx.board); }
        catch { return json(res,201,{version,fileIndexRefresh:'pending'}); }
        return json(res,201,{version});
      }
      if(action==='versions'&&uuid.test(versionId||'')&&['original','preview'].includes(part)&&req.method==='GET'){
        const v=await maybe(join(dir,versionId,'version.json'));
        if(!v)throw fail(404,'找不到此版本');
        if(part==='original')return await sendFile(res,original(dir,v),v.mime,v.name);
        if(v.analysis.preview)return await sendFile(res,join(dir,versionId,'preview.png'),'image/png');
        if(v.kind==='image')return await sendFile(res,original(dir,v),v.mime);
        throw fail(422,'此 PSD 没有可读取的合成预览');
      }
      if(action==='export'&&!versionId && req.method==='POST'){
        let text='';
        for await(const c of req){text+=c;if(text.length>4096)throw fail(413,'图层选择过多');}
        let ids;try{ids=JSON.parse(text).versionIds;}catch{throw fail(400,'无效图层清单');}
        if(!Array.isArray(ids)||!ids.length||ids.length>32||ids.some(i=>typeof i!=='string'||!uuid.test(i))||new Set(ids).size!==ids.length)
          throw fail(400,'请选择 1 至 32 个不同版本');
        const versions=await Promise.all(ids.map(i=>maybe(join(dir,i,'version.json'))));
        if(versions.some(v=>!v))throw fail(404,'找不到所选版本');
        const v=versions[0];
        if(versions.length===1&&v.kind==='psd')return await sendFile(res,original(dir,v),v.mime,v.name);
        if(versions.some(v=>v.kind==='psd'))throw fail(422,'原始 PSD 可单独下载；多图合成请选图像版本。');
        const output=join(ctx.data,'.export-'+randomUUID()+'.psd');
        try {
          await exportLayeredPsd(versions.map(v=>({path:original(dir,v),name:basename(v.name,extname(v.name))})),output)
            .catch(()=>{throw fail(422,'无法按这些尺寸导出分层 PSD。');});
          const downloadName=basename(v.name,extname(v.name))+'-分层.psd';
          const {registerOutput}=await import('./register-output.mjs');
          await registerOutput(ctx.projectDir,ctx.thread,'assets-2d',output,{name:downloadName,publish:false});
          try {await refreshPublishedFiles(ctx.projectDir,ctx.thread,ctx.board);}
          catch {res.setHeader('X-Forge-Index-Refresh','pending');}
          return await sendFile(res,output,'image/vnd.adobe.photoshop',downloadName);
        }finally{await rm(output,{force:true});}
      }
      throw fail(404,'未找到素材');
    }catch(error){
      if(res.headersSent){res.destroy();return;}
      json(res,error.status||500,{error:error.status?error.message:'素材窗口读写失败'});
    }
  };
}

export async function ensureMediaServer({projectDir,thread,origin}) {
  const paths=locations(projectDir,thread,origin);
  await mkdir(paths.data,{recursive:true,mode:0o700});
  const token=await getToken(paths.secret);
  async function connect(){
    const saved=await maybe(paths.config);
    if(!saved || !/^http:\/\/127\.0\.0\.1:\d+$/.test(saved.baseUrl))return;
    try {
      const reply=await fetch(saved.baseUrl+'/health',{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(550)});
      const health=reply.ok&&await reply.json();
      if(health?.thread===thread&&health.origin===origin) return {baseUrl:saved.baseUrl,token};
    }catch{}
  }
  const existing=await connect();
  if(existing)return existing;
  const proc=spawn(process.execPath,[fileURLToPath(import.meta.url),'--serve','--thread',thread,'--project',resolve(projectDir),'--origin',origin],
    {detached:true,stdio:['ignore','ignore','ignore','ipc']});
  let timer;
  try {
    await Promise.race([new Promise((resolve,reject)=>{
      proc.once('error',reject);proc.once('exit',()=>reject(Error('Local media listener unavailable')));
      proc.once('message',v=>v.ready?resolve():reject(Error(v.error||'Local media listener unavailable')));
    }),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Media listener startup timed out')),5000);})]);
  }catch(error){if(proc.pid)proc.kill('SIGTERM');throw error;}
  finally{clearTimeout(timer);if(proc.connected)proc.disconnect();proc.unref();}
  return await connect()||Promise.reject(Error('Local media listener did not respond'));
}

export async function importOriginal({projectDir,thread,assetId,path,name=basename(path)}) {
  const ctx=locations(projectDir,thread,'http://127.0.0.1:1');
  if(!key.test(assetId)||!fileName(name))throw Error('Invalid media asset or filename');
  const version=await addVersion(join(ctx.store,assetId),name,async target=>{
    const info=await stat(path);
    if(!info.isFile()||info.size>LIMIT)throw fail(413,'Invalid source size');
    await pipeline(createReadStream(path),(await import('node:fs')).createWriteStream(target,{flags:'wx',mode:0o600}));
    return info.size;
  });
  try { await refreshPublishedFiles(projectDir,thread,ctx.board); }
  catch { return {...version,fileIndexRefresh:'pending'}; }
  return version;
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const {values:v}=parseArgs({options:{serve:{type:'boolean'},thread:{type:'string'},project:{type:'string'},origin:{type:'string'},import:{type:'string'},asset:{type:'string'}}});
  const projectDir=resolve(v.project||'.');
  if(v.import){
    console.log(JSON.stringify(await importOriginal({projectDir,thread:v.thread,assetId:v.asset,path:resolve(v.import)})));
  }else if(v.serve){
    const paths=locations(projectDir,v.thread,v.origin);
    await mkdir(paths.data,{recursive:true,mode:0o700});
    const ctx={...paths,projectDir,thread:v.thread,origin:v.origin,token:await getToken(paths.secret)};
    const server=http.createServer(createMediaHandler(ctx));
    server.requestTimeout=180000;
    try {
      await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
      const tmp=paths.config+'.'+randomUUID();
      await writeFile(tmp,JSON.stringify({baseUrl:'http://127.0.0.1:'+server.address().port}),{flag:'wx',mode:0o600});
      await rename(tmp,paths.config);
      process.send?.({ready:true});
    }catch(e){process.send?.({error:e.code||'Startup failed'});process.exitCode=1;server.close();}
  }else{
    throw Error('Specify --import <file> --asset <id> or --serve');
  }
}
