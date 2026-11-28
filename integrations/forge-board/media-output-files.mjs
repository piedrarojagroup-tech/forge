// Recover media that actually exists on this project's disk. Browser-only versions
// remain accessible through the original Images & PSD workspace.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { registerOutput } from './register-output.mjs';

const identifier = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const mediaName = value => typeof value === 'string' && value === basename(value) &&
  !/[\\/\x00-\x1f\x7f]/.test(value) && /\.(png|jpe?g|webp|psd)$/i.test(value);

async function safePath(root, parts, directory = false) {
  let path = root;
  for (const [index, piece] of parts.entries()) {
    if (!piece || piece === '.' || piece === '..' || /[\\/\x00-\x1f]/.test(piece)) throw Error('Invalid media path');
    path = join(path, piece);
    let stat;
    try { stat = await lstat(path); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    if (stat.isSymbolicLink() || ((index < parts.length - 1 || directory) ? !stat.isDirectory() : !stat.isFile())) return null;
  }
  return path;
}
async function digest(path) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex');
}
async function subdirectories(path, pattern) {
  return (await readdir(path,{withFileTypes:true})).filter(dir => dir.isDirectory() && pattern.test(dir.name)).map(dir => dir.name).sort();
}

export async function registerDiskMedia(project, thread, canvas) {
  if (!identifier.test(thread)) throw Error('Invalid media thread');
  const root = await realpath(project);
  const board = ['.local','boards',thread];
  const media = [...board,'media','assets'];
  const store = await safePath(root,media,true);
  const indexed = [];
  if (store) {
    for (const asset of await subdirectories(store,identifier)) {
      for (const id of await subdirectories(join(store,asset),uuid)) {
        const version = [...media,asset,id];
        const metadata = await safePath(root,[...version,'version.json']);
        if (!metadata) continue;
        const row = JSON.parse(await readFile(metadata,'utf8'));
        if (row.id !== id || !mediaName(row.name)) continue;
        const ext = extname(row.name).toLowerCase();
        const source = await safePath(root,[...version,'original'+ext]);
        if (!source) continue;
        // Include the immutable media ID, so reading older versions on refresh
        // cannot alternate the contents of a single logical delivery.
        const name = basename(row.name,extname(row.name)).slice(0,65)+'-'+id+ext;
        indexed.push(await registerOutput(root,thread,'assets-2d',source,{name,publish:false}));
      }
    }
  }

  const receipt = await safePath(root,[...board,'media-export-receipts.json']);
  if (!receipt || !canvas?.forgeHandoff?.boardId) return indexed;
  const record = JSON.parse(await readFile(receipt,'utf8'));
  if (record.boardId !== canvas.forgeHandoff.boardId || record.threadId !== thread) return indexed;
  for (const row of record.exports) {
    if (!mediaName(row.filename) || !uuid.test(row.versionId) || !identifier.test(row.assetId) ||
        !/^[0-9a-f]{64}$/.test(row.sha256)) continue;
    const notes = canvas.objects.filter(o => o.type === 'text' &&
      o.annotationSessionId === 'forge-media:'+row.assetId+':'+row.versionId &&
      o.annotationTargetId === row.sourceObjectId && o.text?.split('\n')[1] === row.filename);
    if (notes.length !== 1 || !canvas.objects.some(o=>o.type==='image' && o.id===row.sourceObjectId)) continue;
    const source = await safePath(root,['.local','exports',row.filename]);
    if (!source || await digest(source) !== row.sha256) continue;
    indexed.push(await registerOutput(root,thread,'assets-2d',source,{name:row.filename,publish:false}));
  }
  return indexed;
}
