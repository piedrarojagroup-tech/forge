// Offline media transport. Canvas originals stay in the project. A browser upload
// becomes visible only after its metadata, original and preview commit together.
const byteLimit = 128 * 1024 * 1024;
const validAsset = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
const json = (value, status = 200) => Response.json(value, {status});
const problem = (message, status = 400) => Object.assign(new Error(message), {status});

function database(name) {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(problem('当前浏览器无法保存文件，请在原画布打开。', 503));
    const request = globalThis.indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const versions = db.createObjectStore('versions', {keyPath:'id'});
      versions.createIndex('assetId', 'assetId');
      db.createObjectStore('bytes');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(problem('请关闭此画布的旧窗口，再重新打开素材。', 503));
  });
}

function readRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeVersion(db, version, blob, preview) {
  const tx = db.transaction(['versions','bytes'], 'readwrite');
  const committed = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || problem('文件保存已中止。', 503));
  });
  tx.objectStore('versions').add(version);
  tx.objectStore('bytes').add(blob, version.id + '/original');
  if (preview) tx.objectStore('bytes').add(preview, version.id + '/preview');
  await committed;
}

export function createLocalMediaRequest({thread, project, seedUrl, codecUrl}) {
  if (!thread || !project) throw problem('缺少画布和项目标识。');
  const dbName = 'forge-workspace-media:' + JSON.stringify([project, thread]);
  let dbPromise, manifestPromise;
  const getDb = () => dbPromise ||= database(dbName).catch(error => { dbPromise = null; throw error; });
  const codec = () => import(codecUrl);
  const seeds = new Map();
  const origin = globalThis.location?.origin || new URL(seedUrl).origin;
  function getManifest() {
    if (!manifestPromise) manifestPromise = (async () => {
      if (!seedUrl) return {};
      const response = await fetch(seedUrl, {cache:'no-store'});
      if (response.status === 404) return {};
      if (!response.ok) throw problem('无法读取画布原图目录。', 503);
      const manifest = await response.json();
      if (manifest.threadId !== thread) throw problem('画布原图目录与当前会话不一致。', 409);
      return manifest.assets || {};
    })().catch(error => {manifestPromise = null; throw error;});
    return manifestPromise;
  }

  async function getSeed(assetId) {
    const manifest = await getManifest();
    if (!Object.hasOwn(manifest, assetId)) return null;
    if (!seeds.has(assetId)) {
      const entry = manifest[assetId];
      const pending = (async () => {
        const url = new URL(entry.url, new URL(seedUrl, origin));
        if (url.origin !== origin) throw problem('素材地址与画布来源不一致。', 400);
        const response = await fetch(url);
        if (!response.ok) throw problem('画布原图暂时无法读取。', 503);
        const blob = await response.blob();
        const {analysis,preview} = await (await codec()).inspectBlob(blob,entry.name);
        const version = makeVersion('original', assetId, entry.name, blob, analysis, preview, entry.createdAt || '');
        if (entry.sourceObjectId) version.sourceObjectId = entry.sourceObjectId;
        return {version, blob, preview};
      })().catch(error => {seeds.delete(assetId); throw error;});
      seeds.set(assetId, pending);
    }
    return seeds.get(assetId);
  }

  function makeVersion(id,assetId,name,blob,analysis,preview,createdAt) {
    return {id,assetId,name,size:blob.size,createdAt,kind:analysis.kind,mime:analysis.mime,
      analysis,previewAvailable:Boolean(preview)};
  }

  async function lookup(assetId, versionId, part) {
    if (versionId === 'original') {
      const seed = await getSeed(assetId);
      if (!seed) throw problem('原图不存在。', 404);
      const blob = part === 'original' ? seed.blob : seed.preview;
      if (!blob) throw problem('此文件没有可用的预览。', 404);
      return {version:seed.version, blob};
    }
    const db = await getDb();
    const tx = db.transaction(['versions','bytes'], 'readonly');
    const [version,blob] = await Promise.all([
      readRequest(tx.objectStore('versions').get(versionId)),
      readRequest(tx.objectStore('bytes').get(versionId + '/' + part))
    ]);
    if (!version || version.assetId !== assetId || !blob) throw problem('该版本或预览不存在。', 404);
    return {version, blob};
  }

  return async function request(path, options = {}) {
    try {
      const url = new URL(path, origin);
      if (url.origin !== origin) throw problem('不支持的素材地址。');
      const segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      const [route, assetId, action, versionId, part] = segments;
      const method = (options.method || 'GET').toUpperCase();
      if (route !== 'assets') throw problem('未知的素材路径。', 404);
      if (!assetId && method === 'GET') {
        const manifest = await getManifest();
        const db = await getDb().catch(() => null);
        const assets = new Set(Object.keys(manifest));
        if (db) {
          await new Promise((resolve,reject) => {
            const cursor = db.transaction('versions').objectStore('versions').index('assetId').openKeyCursor(null,'nextunique');
            cursor.onsuccess = () => {if (!cursor.result) return resolve(); assets.add(cursor.result.key); cursor.result.continue();};
            cursor.onerror = () => reject(cursor.error);
          });
        }
        return json({assets:[...assets].map(assetId=>({assetId}))});
      }
      if (!validAsset(assetId)) throw problem('素材标识无效。');
      if (segments.length === 2 && method === 'GET') {
        const seed = await getSeed(assetId);
        const db = await getDb().catch(() => null);
        const versions = db ? await readRequest(db.transaction('versions').objectStore('versions').index('assetId').getAll(assetId)) : [];
        versions.sort((a,b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
        if (seed) {
          for (const version of versions) version.sourceObjectId ||= seed.version.sourceObjectId;
          versions.unshift(seed.version);
        }
        return json({assetId,versions,storageAvailable:Boolean(db)});
      }
      if (segments.length === 2 && method === 'POST') {
        const blob = options.body;
        const name = url.searchParams.get('name') || blob?.name;
        if (!(blob instanceof Blob) || !blob.size || !name || name.length > 255) throw problem('请选择有文件名的素材。');
        if (blob.size > byteLimit) throw problem('请选择 128 MiB 以内的文件。', 413);
        const db = await getDb();
        const {analysis,preview} = await (await codec()).inspectBlob(blob,name);
        const version = makeVersion(crypto.randomUUID(),assetId,name,blob,analysis,preview,new Date().toISOString());
        const manifest = await getManifest().catch(() => ({}));
        if (Object.hasOwn(manifest, assetId) && manifest[assetId].sourceObjectId) {
          version.sourceObjectId = manifest[assetId].sourceObjectId;
        }
        await storeVersion(db, version,blob,preview);
        return json({version},201);
      }
      if (segments.length === 5 && method === 'GET' && action === 'versions' && ['original','preview'].includes(part)) {
        const {version,blob} = await lookup(assetId,versionId,part);
        return new Response(blob,{headers:{'Content-Type':part === 'original' ? version.mime : blob.type || 'image/png'}});
      }
      if (segments.length === 3 && method === 'POST' && action === 'export') {
        const {versionIds} = JSON.parse(options.body);
        if (!Array.isArray(versionIds) || !versionIds.length || versionIds.length > 32 ||
            versionIds.some(id=>typeof id !== 'string') || new Set(versionIds).size !== versionIds.length) {
          throw problem('请选择要导出的不同版本。');
        }
        const rows = await Promise.all(versionIds.map(id=>lookup(assetId,id,'original')));
        if (rows.length > 1 && rows.some(row=>row.version.kind === 'psd')) throw problem('请单独导出已有 PSD，以保留原图层。');
        const blob = rows.length === 1 && rows[0].version.kind === 'psd' ? rows[0].blob :
          await (await codec()).composePsd(rows.map(({version,blob})=>({blob,name:version.name})));
        return new Response(blob,{headers:{'Content-Type':'image/vnd.adobe.photoshop'}});
      }
      throw problem('未知的素材操作。', 404);
    } catch (error) {
      if (error.name === 'QuotaExceededError') return json({error:'浏览器空间不足，文件尚未保存。'},507);
      return json({error:error.message || '素材操作失败。'},error.status || 400);
    }
  };
}
