// Named reference boards belong to the native canvas. Each sheet and each manual
// override is an ordinary, undoable native object, so older objects keep their IDs.
const mediaTypes = {
  mp3:'audio/mpeg', m4a:'audio/mp4', wav:'audio/wav', ogg:'audio/ogg', opus:'audio/ogg',
  aac:'audio/aac', flac:'audio/flac', webm:'audio/webm', pdf:'application/pdf',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt:'text/plain', md:'text/plain', csv:'text/plain', json:'text/plain'
};
const isMeta = o => o?.forgeKind === 'board-settings';
const metadata = o => {try { return JSON.parse(o.text); } catch { return {}; }};
function tag(name, text) {
  const el = document.createElement(name);
  if (text != null) el.textContent = text;
  return el;
}
function button(text, title) {
  const el = tag('button',text);
  el.type = 'button';
  if (title) { el.title = title; el.setAttribute('aria-label',title); }
  return el;
}
function selector(label) {
  const el = tag('select');
  el.setAttribute('aria-label',label);
  return el;
}
function fillChoices(select, choices, selected) {
  const signature = JSON.stringify(choices);
  if (select.dataset.choices !== signature) {
    select.replaceChildren(...choices.map(([value,name]) => new Option(name,value)));
    select.dataset.choices = signature;
  }
  select.value = selected;
}

function attachmentStore() {
  const q = new URLSearchParams(location.search);
  const dbName = 'forge-board-attachments:' + JSON.stringify([q.get('project'),q.get('threadId')]);
  const config = document.querySelector('script[data-media-url]');
  const service = config?.dataset.mediaUrl;
  const headers = {Authorization:'Bearer ' + (config?.dataset.mediaToken || '')};
  let db;
  function database() {
    return db ||= new Promise((resolve,reject) => {
      const request = indexedDB.open(dbName,1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(e => { db = null; throw e; });
  }
  async function local(id,file) {
    const databaseHandle = await database();
    return new Promise((resolve,reject) => {
      const tx = databaseHandle.transaction('files',file ? 'readwrite' : 'readonly');
      const store = tx.objectStore('files');
      const req = file ? store.add(file,id) : store.get(id);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error || req.error);
    });
  }
  return {
    async put(file) {
      let id, storage;
      if (service) {
        const r = await fetch(service+'/attachments',{method:'POST',headers,body:file,redirect:'error'});
        // Older running media listeners only support image versions.
        if (r.ok) {id = (await r.json()).id; storage = 'project';}
        else if (r.status !== 404) throw Error((await r.json()).error || r.statusText);
      }
      if (!id) {id = crypto.randomUUID(); await local(id,file); storage = 'browser';}
      return {id,storage,name:file.name,mime:mediaTypes[file.name.split('.').pop().toLowerCase()],size:file.size};
    },
    async get(ref, missing) {
      let blob;
      if (ref.storage === 'project' && service) {
        const response = await fetch(service+'/attachments/'+encodeURIComponent(ref.id),{headers,redirect:'error'});
        if (response.ok) blob = await response.blob();
      } else if (ref.storage === 'browser') blob = await local(ref.id);
      if (!blob) throw Error(missing);
      return blob.slice(0,blob.size,mediaTypes[ref.name.split('.').pop().toLowerCase()] || 'application/octet-stream');
    }
  };
}

export function mountBoardTools(api) {
  const dock = document.querySelector('.tool-dock');
  if (!dock || document.querySelector('.forge-sheets')) return;
  const en = document.documentElement.dataset.forgeLocale === 'en';
  const t = (zh,english) => en ? english : zh;
  const allName = t('主画布','Main canvas');
  const switcher = tag('div'); switcher.className = 'forge-sheets';
  const selectBoard = selector(t('切换参考板','Switch reference board'));
  const addBoard = button('+',t('新建参考板','New reference board'));
  switcher.append(selectBoard,addBoard);
  const insertion = document.querySelector('.board-shell') || document.body;
  const projectHeader = insertion.querySelector('.project-header');
  (projectHeader || insertion).append(switcher);

  const files = button('♫',t('添加音乐或文档','Add music or document'));
  const options = button('⤾',t('旋转或移动选中卡片','Rotate or move selected card'));
  for (const tool of [files,options]) tool.className = 'forge-board-tool';
  dock.append(files,options);
  const picker = tag('input'); picker.type = 'file'; picker.hidden = true;
  picker.accept = Object.keys(mediaTypes).map(ext => '.'+ext).join(',');
  insertion.append(picker);
  const sheetDialog = tag('dialog'); sheetDialog.className = 'forge-board-dialog';
  const sheetForm = tag('form'), sheetTitle = tag('h2',t('新建参考板','New reference board'));
  const sheetName = tag('input'); sheetName.maxLength = 80; sheetName.required = true;
  sheetName.setAttribute('aria-label',t('参考板名称','Board name')); sheetName.placeholder = t('参考板名称','Board name');
  const make = button(t('创建','Create')); make.type = 'submit';
  const cancel = button(t('取消','Cancel'));
  sheetForm.append(sheetTitle,sheetName,cancel,make); sheetDialog.append(sheetForm);
  const cardDialog = tag('dialog'); cardDialog.className = 'forge-board-dialog';
  const title = tag('h2'), moveLabel = tag('label',t('移到参考板','Move to board'));
  const destination = selector(t('移到参考板','Move to board')); moveLabel.append(destination);
  const degreesLabel = tag('label',t('旋转角度','Rotation'));
  const degrees = tag('input'); degrees.type = 'number'; degrees.min = '-180'; degrees.max = '180'; degrees.step = '1'; degrees.required = true;
  degreesLabel.append(degrees);
  const save = button(t('应用','Apply')), closeOptions = button(t('取消','Cancel'));
  const toolsForm = tag('form'); save.type = 'submit';
  toolsForm.append(title,moveLabel,degreesLabel,closeOptions,save); cardDialog.append(toolsForm);
  const fileDialog = tag('dialog'); fileDialog.className = 'forge-board-dialog forge-attachment-dialog';
  const fileTitle = tag('h2'), preview = tag('div'), storageLabel = tag('p');
  const download = tag('a',t('下载原文件','Download original'));
  const closeFile = button(t('关闭','Close'));
  fileDialog.append(fileTitle,storageLabel,preview,download,closeFile);
  const message = tag('div'); message.className = 'forge-board-notice'; message.setAttribute('role','status'); message.hidden = true;
  insertion.append(sheetDialog,cardDialog,fileDialog,message);
  const attachments = attachmentStore();
  const params = new URLSearchParams(location.search);
  const viewKey = 'forge-sheet-view:' + JSON.stringify([params.get('project'),params.get('threadId')]);
  let views;
  try {views = JSON.parse(localStorage.getItem(viewKey)) || {};} catch {views = {};}
  let current = '', initial = true, sheets = [], overrides = new Map(), urls = [], pendingSeq = 0, messageTimer;
  const objects = () => api.getState()?.objects || [];
  const selected = () => objects().find(o => o.id === api.getSelectedId());
  const sheetFor = o => overrides.get(o.id)?.sheet ?? o.forgeSheetId ?? '';
  const activeData = () => [{id:'',name:allName},...sheets];
  const choices = () => activeData().map(o => [o.id,o.name]);
  const storeViews = () => {try {localStorage.setItem(viewKey,JSON.stringify(views));} catch {}};
  function notice(text) {
    message.textContent = text; message.hidden = false;
    clearTimeout(messageTimer); messageTimer = setTimeout(() => {message.hidden = true;},5500);
  }
  function activate(id,rememberPrevious = true) {
    if (!activeData().some(o => o.id === id)) id = '';
    const switching = current !== id;
    if (switching && rememberPrevious) views[current || '_main'] = api.getViewport();
    current = id; views.last = id; document.documentElement.dataset.forgeSheet = id;
    selectBoard.value = id;
    const view = views[id || '_main'];
    if (view && [view.x,view.y,view.zoom].every(Number.isFinite) && view.zoom > 0) api.setViewport(view);
    storeViews();
    if ((switching && rememberPrevious) || (selected() && !api.isVisibleOnSheet(selected()))) api.select(null);
    paint();
    document.dispatchEvent(new CustomEvent('forge:sheet-change',{detail:{id}}));
    document.dispatchEvent(new Event('forge:canvas-change'));
  }
  api.isVisibleOnSheet = o => {
    if (!o || isMeta(o)) return false;
    if (o.forgeFrom && o.forgeTo) {
      const from = objectIndex.get(o.forgeFrom) || objects().find(item => item.id === o.forgeFrom);
      const to = objectIndex.get(o.forgeTo) || objects().find(item => item.id === o.forgeTo);
      return Boolean(from && to && sheetFor(from) === current && sheetFor(to) === current);
    }
    return sheetFor(o) === current;
  };
  api.revealOnSheet = o => {
    if (o && !isMeta(o) && sheetFor(o) !== current) activate(sheetFor(o));
  };
  let objectIndex = new Map();
  function paint() {
    const layer = document.getElementById('objects');
    if (!layer) return;
    for (const el of layer.children) {
      const object = objectIndex.get(el.dataset.id);
      if (!object) continue;
      const hidden = !api.isVisibleOnSheet(object);
      el.classList.toggle('forge-sheet-hidden',hidden);
      if (hidden) continue;
      const angle = overrides.get(object.id)?.angle || 0;
      if (angle) el.style.rotate = angle+'deg'; else if(el.style.rotate) el.style.removeProperty('rotate');
      if (object.forgeAttachment && !el.querySelector('.forge-attachment-open')) {
        const open = button(t('打开','Open')); open.className = 'forge-attachment-open';
        open.addEventListener('pointerdown',e => e.stopPropagation());
        open.addEventListener('click',e => {e.stopPropagation(); openAttachment(object);});
        el.append(open);
      }
    }
    const target = selected();
    options.disabled = !target || !api.isVisibleOnSheet(target) || Boolean(target.layerGroupId || (target.forgeFrom && target.forgeTo));
  }
  let lastObjects;
  function refresh() {
    const state = api.getState();
    if (!state || !Array.isArray(state.objects)) return;
    if (state.objects !== lastObjects) {
      lastObjects = state.objects;
      objectIndex = new Map(lastObjects.map(o => [o.id,o]));
      sheets = lastObjects.filter(o => isMeta(o) && o.forgeSetting === 'sheet');
      overrides = new Map();
      for (const o of lastObjects) {
        if (isMeta(o) && o.forgeSetting === 'member') overrides.set(o.forgeSubject,{...metadata(o),record:o.id});
      }
      fillChoices(selectBoard,choices(),current);
      if (initial && (lastObjects.length || state.updatedAt)) {
        const remembered = views.last || '';
        initial = false;
        if (remembered && sheets.some(o => o.id === remembered)) activate(remembered,false);
      }
      if (current && !sheets.some(o => o.id === current)) activate('');
    }
    paint();
  }
  async function makeMeta(setting,extra) {
    return await api.createCard({kind:'board-settings',forgeKind:'board-settings',forgeSetting:setting,
      width:1,height:1,x:0,y:0,...extra},{select:false});
  }
  const queued = new Map();
  function setMember(id,patch) {
    const previous = queued.get(id) || Promise.resolve();
    const next = previous.catch(()=>{}).then(async () => {
      const record = objects().find(o => isMeta(o) && o.forgeSetting === 'member' && o.forgeSubject === id);
      const data = {...(record ? metadata(record) : {}),...patch};
      const text = JSON.stringify(data);
      if (record) await api.updateObject(record.id,{text});
      else await makeMeta('member',{name:'Board layout',forgeSubject:id,text});
      lastObjects = null; refresh();
    });
    queued.set(id,next);
    return next.finally(()=>{if (queued.get(id) === next) queued.delete(id);});
  }
  selectBoard.addEventListener('change',()=>activate(selectBoard.value));
  addBoard.onclick = () => {sheetName.value = ''; sheetDialog.showModal(); sheetName.focus();};
  cancel.onclick = () => sheetDialog.close();
  sheetForm.onsubmit = async e => {
    e.preventDefault();
    const name = sheetName.value.trim(); if (!name) return;
    make.disabled = true;
    try {
      const record = await makeMeta('sheet',{name,text:name});
      lastObjects = null; refresh();
      activate(record.id || record); sheetDialog.close();
    } catch (error) {notice(error.message);}
    finally {make.disabled = false;}
  };
  let editId;
  options.onclick = () => {
    const o = selected(); if (!o) return;
    editId = o.id; title.textContent = o.name || t('卡片','Card');
    fillChoices(destination,choices(),sheetFor(o)); degrees.value = String(overrides.get(o.id)?.angle || 0);
    cardDialog.showModal();
  };
  closeOptions.onclick = () => cardDialog.close();
  toolsForm.onsubmit = async e => {
    e.preventDefault(); if (!editId) return;
    save.disabled = true;
    try {
      await setMember(editId,{sheet:destination.value,angle:Number(degrees.value)});
      cardDialog.close();
      if (destination.value !== current) api.select(null);
    } catch (error) {notice(error.message);}
    finally {save.disabled = false;}
  };
  files.onclick = () => picker.click();
  let pickedSheet;
  picker.addEventListener('click',()=>{pickedSheet = current;});
  async function addAttachment(file, sheet, point) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!Object.hasOwn(mediaTypes,ext)) throw Error(t('请选择音频、PDF、文本或 Office 文档。','Choose audio, PDF, text or an Office document.'));
    if (!file.size || file.size > 128*1024*1024) throw Error(t('文件需大于零且不超过 128 MiB。','Choose a nonempty file up to 128 MiB.'));
    const ref = await attachments.put(file);
    const kind = ref.mime.startsWith('audio/') ? 'music' : 'document';
    const size = file.size < 1024*1024 ? Math.ceil(file.size/1024)+' KB' : (file.size/(1024*1024)).toFixed(1)+' MB';
    const position = point || api.center();
    await api.createCard({kind,name:file.name,text:ext.toUpperCase()+' · '+size,forgeAttachment:ref,forgeSheetId:sheet,
      x:position.x-125,y:position.y-60,width:250,height:120},{select:sheet===current});
  }
  picker.onchange = async () => {
    const file = picker.files[0], sheet = pickedSheet ?? current; picker.value = ''; if (!file) return;
    files.disabled = true;
    try {await addAttachment(file,sheet);} catch(error) {notice(error.message);}
    finally {files.disabled = false;}
  };
  const board = document.getElementById('board');
  const isAttachment = file => Object.hasOwn(mediaTypes,file.name.split('.').pop().toLowerCase());
  board?.addEventListener('dragover',e => {if ([...e.dataTransfer.types].includes('Files')) e.preventDefault();});
  board?.addEventListener('drop',async e => {
    const input = Array.from(e.dataTransfer.files).filter(isAttachment);
    if (!input.length) return;
    // The image drop handler handles any pictures in the same drop.
    e.preventDefault();
    const sheet = current, point = api.point(e);
    try {for (const [i,file] of input.entries()) await addAttachment(file,sheet,{x:point.x+i*36,y:point.y+i*36});}
    catch(error) {notice(error.message);}
  },true);
  function releaseUrls() {
    urls.forEach(URL.revokeObjectURL); urls = [];
  }
  async function openAttachment(object) {
    const seq = ++pendingSeq;
    const ref = object?.forgeAttachment; if (!ref) return;
    releaseUrls(); fileTitle.textContent = ref.name;
    storageLabel.textContent = ref.storage === 'project' ? t('原件已保存在本机项目。','Original stored in this project.') :
      t('原件保存在此浏览器的当前画布。','Original stored in this browser for this canvas.');
    download.hidden = true; preview.replaceChildren();
    if (!fileDialog.open) fileDialog.showModal();
    try {
      const blob = await attachments.get(ref,t('请从保存原件的本机画布和媒体服务打开。','Open this canvas with the media storage used to save the original.'));
      if (seq !== pendingSeq || !fileDialog.open) return;
      const url = URL.createObjectURL(blob); urls.push(url);
      download.href = url; download.download = ref.name; download.hidden = false;
      if (blob.type.startsWith('audio/')) {
        const audio = tag('audio'); audio.controls = true; audio.src = url; preview.replaceChildren(audio);
      } else if (blob.type === 'application/pdf' && (await blob.slice(0,5).text()) === '%PDF-') {
        if (seq !== pendingSeq || !fileDialog.open) return;
        const embed = tag('object'); embed.type = 'application/pdf'; embed.data = url; embed.setAttribute('aria-label',ref.name);
        embed.textContent = t('可下载 PDF 原件查看。','Download the PDF original to view it.'); preview.replaceChildren(embed);
      } else if (blob.type.startsWith('text/')) {
        const sample = await blob.slice(0,64*1024).text();
        if (seq === pendingSeq && fileDialog.open) preview.replaceChildren(tag('pre',sample+(blob.size>64*1024?'…':'')));
      } else preview.textContent = t('下载后可用本机应用打开。','Download to open in your desktop app.');
    } catch(error) {if (seq===pendingSeq) preview.textContent = error.message;}
  }
  closeFile.onclick = () => fileDialog.close();
  fileDialog.addEventListener('close',()=>{pendingSeq++;preview.replaceChildren();releaseUrls();download.removeAttribute('href');});
  document.addEventListener('forge:open-attachment',e=>openAttachment(objectIndex.get(e.detail?.id)));
  document.addEventListener('forge:object-added',e=>{
    if (e.detail?.id && e.detail.sheetId) setMember(e.detail.id,{sheet:e.detail.sheetId}).catch(err=>notice(err.message));
  });
  document.addEventListener('forge:canvas-change',refresh);
  window.addEventListener('pagehide',()=>{if (!initial) {views[current || '_main'] = api.getViewport();storeViews();}});
  refresh();
}
