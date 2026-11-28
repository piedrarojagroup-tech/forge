import {createHash,randomUUID} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {copyFile,link,lstat,mkdir,readFile,readdir,realpath,rm} from 'node:fs/promises';
import {basename,dirname,extname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

export const outputCategories={brief:'01-brief',references:'02-references',level:'03-level','assets-2d':'04-assets-2d','assets-3d':'05-assets-3d',engine:'06-engine',demo:'07-demo',documents:'08-documents'};
async function hash(path){
  const digest=createHash('sha256');
  for await(const bytes of createReadStream(path))digest.update(bytes);
  return digest.digest('hex');
}
export async function registerOutput(project,thread,category,input,{name=basename(input)}={}){
  project=await realpath(project);
  if(!/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(thread)||!Object.hasOwn(outputCategories,category))throw Error('Invalid output category or thread');
  if(!name||name!==basename(name)||/[\\/:*?"<>|\x00-\x1f]/.test(name)||name.startsWith('.')||Buffer.byteLength(name)>230)throw Error('Invalid output filename');
  if(!(await lstat(input)).isFile())throw Error('Source must be a regular file');
  let dest=project;
  for(const part of ['outputs',thread,outputCategories[category]]){
    dest=join(dest,part);
    try{await mkdir(dest);}catch(error){if(error.code!=='EEXIST')throw error;}
    if(!(await lstat(dest)).isDirectory()||await realpath(dest)!==dest)throw Error('Unsafe output directory');
  }
  const ext=extname(name), stem=basename(name,ext);
  const tmp=join(dest,'.incoming-'+randomUUID());
  try{
    await copyFile(input,tmp); const sha256=await hash(tmp);
    for(;;){
      let max=0;
      for(const entry of await readdir(dest,{withFileTypes:true})){
        if(!entry.name.startsWith(stem+'.v')||!entry.name.endsWith(ext))continue;
        const n=entry.name.slice(stem.length+2,ext? -ext.length:undefined);
        if(!/^\d+$/.test(n))continue;
        if(!entry.isFile())throw Error('Unexpected object in version history');
        const version=Number(n);max=Math.max(max,version);const path=join(dest,entry.name);
        if(await hash(path)===sha256)return {path,relativePath:relative(project,path),category,version,sha256,reused:true};
      }
      const version=max+1,path=join(dest,stem+'.v'+String(version).padStart(3,'0')+ext);
      try{await link(tmp,path);}catch(error){if(error.code==='EEXIST')continue;throw error;}
      return {path,relativePath:relative(project,path),category,version,sha256,reused:false};
    }
  }finally{await rm(tmp,{force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {values:v}=parseArgs({options:Object.fromEntries(['project','thread','category','input','name'].map(k=>[k,{type:'string'}]))});
  const project=v.project||resolve(dirname(fileURLToPath(import.meta.url)),'../..');
  const result=await registerOutput(project,v.thread,v.category,v.input,{name:v.name});
  const {refreshBoundFileIndex}=await import('./file-index.mjs');await refreshBoundFileIndex(project,v.thread);
  console.log(JSON.stringify(result));
}
