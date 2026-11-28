import {readFile} from 'node:fs/promises';
import {basename, dirname, join, resolve} from 'node:path';

export async function mediaSeed(project, thread, assets, assetUrl) {
  const bindingFile = join(project, '.local','boards',thread,'media-bindings.json');
  let bindings;
  try { bindings = JSON.parse(await readFile(bindingFile, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return {threadId:thread,assets:{}}; throw error; }
  const canvas = JSON.parse(await readFile(join(dirname(assets),'codex-canvas.json'),'utf8'));
  const originals = {};
  for (const [id,objectId] of Object.entries(bindings)) {
    const image = canvas.objects.find(o => o.id === objectId && o.type === 'image');
    if (!image?.assetPath || dirname(resolve(image.assetPath)) !== resolve(assets)) continue;
    const filename = basename(image.assetPath);
    const extension = filename.match(/\.(png|jpe?g|webp)$/i)?.[0];
    if (!extension) continue;
    originals[id] = {name:image.name.replace(/[/\\]/g,'-')+extension,
      url:assetUrl(encodeURIComponent(filename)),sourceObjectId:objectId};
  }
  return {threadId:thread,assets:originals};
}

export async function browserPsdBundle(plugin) {
  const modules = join(plugin,'node_modules');
  const licenses = await Promise.all(['ag-psd','base64-js','pako'].map(async name =>
    '/* '+ name +'\n'+(await readFile(join(modules,name,'LICENSE'),'utf8')).replaceAll('*/','* /')+'\n*/'));
  return licenses.join('\n')+'\n'+await readFile(join(modules,'ag-psd','dist','bundle.js'),'utf8');
}
