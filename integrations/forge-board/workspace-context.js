// The editor reads the active native board. Looking up a reference never moves the canvas.
const copy = {
  zh: {editor:'设计工作室',canvas:'返回画布',outline:'项目目录',search:'搜索项目对象',related:'相关设定',read:'阅读',edit:'编辑',save:'保存',saving:'正在保存…',saved:'已保存到画布',dirty:'有未保存的修改',empty:'在画布上添加制作任务或笔记后，可在这里编辑。',none:'没有匹配的对象',noRefs:'这份文稿还没有关联设定。',linked:'画布关联',mentioned:'正文提及',section:'同一章节',source:'关联来源',choose:'关联已有对象…',link:'关联',note:'添加笔记',noteTitle:'笔记标题',noteBody:'笔记内容',add:'添加',cancel:'取消',back:'返回相关设定',body:'制作正文',conflict:'画布中的正文已经改变。你的草稿仍在这里，请复制后重新打开该对象。',gone:'此对象已从画布移除。',unsaved:'请先保存正文。',newDoc:'新建文稿',title:'文稿标题',open:'打开',draftNote:'新笔记',dismiss:'收起',lookup:'查看设定',noText:'尚无正文',all:'其他对象',groups:{location:'地点',character:'角色',event:'事件',task:'制作任务',document:'文稿',note:'笔记',palette:'色板',image:'参考图',music:'音乐',prop:'道具'}},
  en: {editor:'Production editor',canvas:'Back to canvas',outline:'Project outline',search:'Search project objects',related:'Scene context',read:'Read',edit:'Edit',save:'Save',saving:'Saving…',saved:'Saved to canvas',dirty:'Unsaved changes',empty:'Add a production task or a note on the canvas to edit it here.',none:'No matching objects',noRefs:'No context linked to this document yet.',linked:'Canvas links',mentioned:'Mentioned in the text',section:'In this section',source:'Linked source',choose:'Link an existing object…',link:'Link',note:'Add note',noteTitle:'Note title',noteBody:'Note text',add:'Add',cancel:'Cancel',back:'Back to context',body:'Production text',conflict:'The text on the board has changed. Copy your draft before reopening this object.',gone:'This object was removed from the board.',unsaved:'Save the text first.',newDoc:'New document',title:'Document title',open:'Open',draftNote:'New note',dismiss:'Close',lookup:'View entry',noText:'No text yet',all:'Other objects',groups:{location:'Locations',character:'Characters',event:'Events',task:'Production tasks',document:'Documents',note:'Notes',palette:'Palettes',image:'References',music:'Music',prop:'Props'}}
};

function editorObjects(state, api) {
  return (state?.objects || []).filter(o => !['board-settings','link'].includes(api.kind(o)) &&
    api.isVisibleOnSheet?.(o) !== false && (o.type === 'text' || o.src || o.forgeKind));
}

function titleOf(object) {
  return (object.name || object.text || object.label || object.id).split('\n')[0];
}

// Match longest names first and enforce word boundaries for Latin-script names.
// Chinese names can appear directly next to other Han characters.
export function mentionSpans(text, objects, ownerId) {
  const byName = new Map();
  for (const object of objects) {
    if (!object.name || object.id === ownerId) continue;
    const name = object.name.trim();
    if (name.length < 2) continue;
    const key = name.toLowerCase();
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(object.id);
  }
  if (!byName.size) return [];
  const escaped = [...byName.keys()].sort((a,b) => b.length-a.length).map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(escaped.join('|'), 'giu');
  const spans = [];
  const word = c => /[\p{Script=Latin}\d_]/u.test(c || '');
  for (const match of text.matchAll(pattern)) {
    const name = match[0], start = match.index, end = start + name.length;
    if ((word(name[0]) && word(text[start-1])) || (word(name.at(-1)) && word(text[end]))) continue;
    spans.push({start, end, ids:byName.get(name.toLowerCase())});
  }
  return spans;
}

export function contextEntries(state, object, text, api) {
  if (!object) return [];
  const all = editorObjects(state,api);
  const byId = new Map(all.map(item => [item.id, item]));
  const ids = new Map();
  const add = (id, reason) => { if (id !== object.id && byId.has(id) && !ids.has(id)) ids.set(id,reason); };
  for (const edge of api.edges()) {
    if (edge.from === object.id) add(edge.to,'linked');
    if (edge.to === object.id) add(edge.from,'linked');
  }
  for (const id of object.forgeSourceIds || []) add(id,'source');
  for (const section of state.forgeCanvasSections || []) {
    if (section.startIds?.includes(object.id) || (section.stage && [object.forgeRoadmapStage, object.forgeFlowTarget].includes(section.stage))) {
      for (const id of section.startIds || []) add(id,'section');
    }
  }
  for (const span of mentionSpans(text,all,object.id)) for (const id of span.ids) add(id,'mentioned');
  return [...ids].map(([id,reason]) => ({object:byId.get(id),reason}));
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

export function mountWorkspaceContext(api) {
  const dock = document.querySelector('.tool-dock');
  if (!dock || document.querySelector('.forge-context-dialog')) return;
  const t = document.documentElement.dataset.forgeLocale?.startsWith('en') ? copy.en : copy.zh;
  function button(label, handle, className) {
    const b = element('button',className,label);
    b.type = 'button';
    b.addEventListener('click', handle);
    return b;
  }
  const trigger = button(t.editor, () => open());
  trigger.className = 'forge-context-trigger';
  trigger.title = trigger.dataset.tooltip = t.editor;
  trigger.setAttribute('aria-label',t.editor);
  trigger.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 4h18v16H3zM8 4v16m8-16v16M10 8h4m-4 4h4"/></svg>';
  dock.append(trigger);

  const dialog = element('dialog','forge-context-dialog');
  dialog.setAttribute('aria-label', t.editor);
  const header = element('header','fc-header');
  const back = button('← '+t.canvas, () => closeEditor(),'fc-back');
  const projectName = element('span','fc-project');
  const headTitle = element('strong','',t.editor);
  const status = element('output','fc-status');
  status.setAttribute('aria-live','polite');
  const english = t === copy.en;
  const copyLink = button(english ? 'Copy document link' : '复制文稿链接', async () => {
    if (!find(currentId)) return;
    const url = new URL(location.href);
    url.hash = 'editor/' + encodeURIComponent(currentId);
    try {
      await navigator.clipboard.writeText(url.href);
      feedback(english ? 'Link copied' : '已复制文稿链接');
    } catch {
      window.prompt(english ? 'Copy this document link' : '复制这个文稿链接', url.href);
    }
  },'fc-back');
  header.append(back, projectName, headTitle, copyLink, status);
  const layout = element('div','fc-layout');
  const outline = element('nav','fc-outline');
  outline.setAttribute('aria-label',t.outline);
  const search = element('input','fc-search');
  search.type = 'search';
  search.placeholder = t.search;
  search.setAttribute('aria-label',t.search);
  const list = element('div','fc-tree');
  const newDocument = button('+ '+t.newDoc, () => itemForm('document'),'fc-new');
  outline.append(element('h2','',t.outline),search,list,newDocument);

  const main = element('section','fc-document');
  const docHead = element('div','fc-doc-head');
  const kindLabel = element('span','fc-category');
  const mode = button(t.edit, () => changeMode(),'fc-edit');
  docHead.append(kindLabel, mode);
  const heading = element('h1');
  const prose = element('div','fc-prose');
  const editor = element('textarea','fc-text');
  editor.maxLength = 2000;
  editor.setAttribute('aria-label',t.body);
  const plates = element('section','fc-plates');
  plates.setAttribute('aria-label',english ? 'Images for this document' : '当前文稿的配图');
  main.append(docHead,heading,prose,editor,plates);
  const side = element('aside','fc-related');
  const mobile = element('nav','fc-mobile');
  const mobileItems = [[t.outline,'outline'],[t.body,'document'],[t.related,'related']];
  for (const [label,pane] of mobileItems) mobile.append(button(label, () => showPane(pane)));
  layout.append(outline,main,side);
  dialog.append(header,mobile,layout);
  document.body.append(dialog);
  let currentId = null, baseText = '', editing = false, saving = null, timer = 0;
  let previewId = null, focusBefore = null, formOpen = false;
  const state = () => api.getState();
  const all = () => editorObjects(state(),api);
  const find = id => all().find(o => o.id === id);
  const kind = o => api.kind(o) || (o.src ? 'image' : 'note');
  const group = o => t.groups[kind(o)] || t.all;
  function showPane(pane) {
    dialog.dataset.pane = pane;
    [...mobile.children].forEach((el,i) => el.setAttribute('aria-pressed',String(mobileItems[i][1] === pane)));
  }
  function error(message) { status.textContent = message; status.dataset.error = 'true'; }
  function feedback(message) { status.textContent = message; delete status.dataset.error; }
  document.addEventListener('forge:sheet-change', () => {
    if (dialog.open && !editing) {currentId = find(currentId)?.id || all()[0]?.id || null; loadDoc();}
  });
  function open(id) {
    if (dialog.open) { if (id && currentId !== id) chooseDoc(id); return; }
    focusBefore = document.activeElement;
    const st = state(), allObjects = all();
    const titleIds=new Set(st?.forgeWorkflowOverview?.ids || []);
    const titleCard=allObjects.find(o=>titleIds.has(o.id) && o.forgeFlowPart==='title');
    projectName.textContent = titleCard?.text?.split(/ · |\n/)[0] || st?.title || 'FORGE';
    const activeSection = st?.forgeCanvasSections?.find(s => /当前|current|in progress/i.test(s.statusLabel || s.statusEn || ''));
    const pref = allObjects.find(o => o.forgeKind === 'task' || o.forgeKind === 'document') || allObjects.find(o => o.forgeRoadmapStage && o.forgeRoadmapStage === activeSection?.stage);
    currentId = (find(id) || find(api.getSelectedId()) || find(currentId) || pref || allObjects[0])?.id || null;
    dialog.showModal();
    loadDoc();
    back.focus({preventScroll:true});
  }
  async function closeEditor() {
    if (editing && !(await flush())) return;
    dialog.close();
    if (location.hash.startsWith('#editor/')) history.replaceState(history.state, '', location.pathname + location.search);
    if (focusBefore?.isConnected) focusBefore.focus({preventScroll:true});
  }
  dialog.addEventListener('cancel',e => {e.preventDefault(); closeEditor();});
  dialog.addEventListener('keydown',e => {
    e.stopPropagation(); // Native canvas delete, pan and undo must not fire from this view.
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {e.preventDefault(); if (editing) flush();}
  });
  dialog.addEventListener('keyup',e => e.stopPropagation());
  document.addEventListener('forge:open-editor', e => open(e.detail?.id));
  const expandedGroups = new Set();
  function renderOutline() {
    const query = search.value.trim().toLocaleLowerCase();
    const matches = all().filter(o => !query || (titleOf(o)+' '+(o.text || '')).toLocaleLowerCase().includes(query));
    const groups = new Map();
    const sectionById = new Map(), sectionByStage = new Map();
    for (const section of state()?.forgeCanvasSections || []) {
      const label = section.name || section.stage;
      if (!label) continue;
      sectionByStage.set(section.stage, label);
      for (const id of section.startIds || []) if (!sectionById.has(id)) sectionById.set(id, label);
      groups.set(label, []);
    }
    for (const o of matches) {
      const key = sectionById.get(o.id) || sectionByStage.get(o.forgeRoadmapStage || o.forgeFlowTarget) || group(o);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    }
    list.replaceChildren();
    for (const [label,items] of groups) {
      if (!items.length) continue;
      const details = element('details');
      details.open = Boolean(query || expandedGroups.has(label) || (items.length <= 60 && items.some(o => o.id === currentId)));
      details.addEventListener('toggle', () => {
        if (!details.isConnected || query) return;
        if (details.open) expandedGroups.add(label); else expandedGroups.delete(label);
      });
      details.append(element('summary','',label+' · '+items.length));
      for (const item of items) {
        const b = button(titleOf(item), () => chooseDoc(item.id),'fc-item');
        b.title = titleOf(item);
        if (item.id === currentId) b.setAttribute('aria-current','page');
        details.append(b);
      }
      list.append(details);
    }
    if (!matches.length) list.append(element('p','fc-muted',t.none));
  }
  search.addEventListener('input',renderOutline);
  async function chooseDoc(id) {
    if (editing && !(await flush())) return;
    currentId = id; loadDoc();
  }
  function loadDoc() {
    clearTimeout(timer);
    editing = false; previewId = null; formOpen = false;
    const o = find(currentId);
    baseText = o?.text || '';
    feedback('');
    kindLabel.textContent = o ? group(o) : '';
    heading.textContent = o ? titleOf(o) : t.editor;
    editor.hidden = true;
    editor.value = baseText;
    mode.hidden = !o || o.type !== 'text';
    mode.textContent = t.edit;
    prose.hidden = false;
    prose.replaceChildren();
    if (o) renderBody(prose,o,true);
    else prose.append(element('p','fc-muted',t.empty));
    const entries = o ? contextEntries(state(),o,baseText,api) : [];
    renderPlates(o,entries);
    renderOutline(); renderSide(entries); showPane('document');
    main.scrollTop = side.scrollTop = 0;
    dialog.dispatchEvent(new Event('forge:document-change'));
  }
  async function flush() {
    clearTimeout(timer);
    if (saving) { if (!(await saving)) return false; }
    if (!editing || baseText === editor.value) return true;
    const id = currentId, value = editor.value, object = find(id);
    if (!object) {error(t.gone); return false;}
    if ((object.text || '') !== baseText) {error(t.conflict); return false;}
    if (!value.trim()) {error(t.noText); return false;}
    feedback(t.saving);
    const job = api.saveText(id,value).then(() => {
      baseText = find(id)?.text ?? value;
      if (editor.value === value) editor.value = baseText;
      feedback(editor.value === baseText ? t.saved : t.dirty);
      return true;
    }).catch(e => {error(e.message); return false;});
    saving = job;
    const ok = await job;
    if (saving === job) saving = null;
    if (ok && editor.value !== baseText) return flush();
    return ok;
  }
  async function changeMode() {
    if (editing) {
      if (!(await flush())) return;
      loadDoc(); feedback(t.saved); mode.focus();
    } else {
      editing = true; prose.hidden = true; editor.hidden = false; plates.hidden = true; mode.textContent = t.read;
      editor.focus(); renderSide();
    }
  }
  editor.addEventListener('input', () => {
    feedback(t.dirty); clearTimeout(timer);
    dialog.dispatchEvent(new Event('forge:document-input'));
    timer = setTimeout(flush, 900);
    if (!previewId && !formOpen) renderSide();
  });
  function renderBody(dest,o,mentions) {
    if (o.src) {
      const img = element('img','fc-image');
      img.src = api.imageUrl(o); img.alt = titleOf(o); dest.append(img);
    }
    const source = o.text || o.label || '';
    const lines = source.split('\n');
    const text = lines[0].trim() === titleOf(o).trim() ? lines.slice(1).join('\n') : source;
    if (kind(o) === 'palette') {
      const colors = [...new Set(text.match(/#[\da-fA-F]{6}\b/g) || [])];
      if (colors.length) {
        const strip = element('div','fc-swatches');
        for (const color of colors) {
          const swatch = element('span','fc-swatch',color.toUpperCase());
          swatch.style.setProperty('--swatch',color); strip.append(swatch);
        }
        dest.append(strip);
        if (!text.replace(/#[\da-fA-F]{6}\b/g, '').trim()) return;
      }
    }
    if (o.forgeAttachment) dest.append(button(t.open+' · '+(o.forgeAttachment.name || titleOf(o)),() => {
      document.dispatchEvent(new CustomEvent('forge:open-attachment',{detail:{id:o.id}}));
    }));
    if (!text) return;
    const p = element('p','fc-body-text');
    let start = 0;
    for (const span of mentions ? mentionSpans(text,all(),o.id) : []) {
      p.append(document.createTextNode(text.slice(start,span.start)));
      const label = text.slice(span.start,span.end);
      p.append(button(label, () => {
        if (span.ids.length === 1) preview(span.ids[0]);
        else {
          showPane('related'); side.replaceChildren(element('h2','',label));
          for (const id of span.ids) { const obj = find(id); if (obj) side.append(entityRow(obj,group(obj)+' · '+id)); }
        }
      },'fc-mention'));
      start = span.end;
    }
    p.append(document.createTextNode(text.slice(start))); dest.append(p);
  }
  // Bring the section's original artwork to the reading surface; links resolve back
  // to native board IDs and stay out of the stored manuscript and its export.
  function renderPlates(owner,entries) {
    plates.replaceChildren();
    const pictures = owner && !owner.src ? entries.filter(e=>e.object.src) : [];
    plates.hidden = !pictures.length;
    if (plates.hidden) return;
    const list = element('div','fc-image-strip');
    for (const {object,reason} of pictures) {
      const title = titleOf(object);
      const tile = button('',()=>preview(object.id),'fc-plate');
      tile.setAttribute('aria-label',t.lookup+' · '+title);
      const img = element('img');
      img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.src = api.imageUrl(object);
      const caption = element('span','fc-plate-caption');
      caption.append(element('small','',t[reason]),element('strong','',title));
      tile.append(img,caption); list.append(tile);
    }
    plates.append(list);
  }
  function entityRow(o, label) {
    const row = button('', () => preview(o.id),'fc-entry');
    row.dataset.objectId = o.id;
    if (o.src) {
      const img = element('img'); img.loading='lazy'; img.alt=''; img.src=api.imageUrl(o); row.append(img);
    }
    const lines=element('span');
    lines.append(element('strong','',titleOf(o)),element('small','',label || group(o)));
    row.append(lines); return row;
  }
  function preview(id) {
    const origin = document.activeElement;
    const o = find(id);
    if (!o) return;
    previewId = id; formOpen = false;
    const backToContext = button('← '+t.back,()=>{
      renderSide();
      if (origin?.isConnected) {
        showPane(main.contains(origin) ? 'document' : 'related');
        origin.focus({preventScroll:true});
      } else {
        showPane('related');
        (side.querySelector('[data-object-id="'+CSS.escape(id)+'"]') || side.querySelector('button'))?.focus({preventScroll:true});
      }
    },'fc-back');
    side.replaceChildren(backToContext);
    side.append(element('span','fc-category',group(o)),element('h2','fc-detail-title',titleOf(o)));
    const detail = element('div','fc-detail');
    renderBody(detail,o,false); side.append(detail);
    showPane('related'); side.scrollTop=0; backToContext.focus({preventScroll:true});
  }
  function renderSide(knownEntries) {
    formOpen = false; previewId = null;
    side.replaceChildren(element('h2','',t.related));
    const o=find(currentId);
    if (!o) return;
    const entries = knownEntries || contextEntries(state(),o,editing ? editor.value : baseText,api);
    if (!entries.length) side.append(element('p','fc-muted',t.noRefs));
    for (const reason of ['linked','mentioned','source','section']) {
      const rows=entries.filter(entry=>entry.reason===reason);
      if (!rows.length) continue;
      const group=element('details','fc-context-group');
      group.open=reason!=='section' || entries.every(entry=>entry.reason==='section');
      group.append(element('summary','',t[reason]+' · '+rows.length));
      for (const entry of rows)group.append(entityRow(entry.object));
      side.append(group);
    }
    const bar=element('div','fc-related-actions');
    bar.append(button(t.choose,linkForm),button('+ '+t.note,()=>itemForm('note')));
    side.append(bar);
  }
  function linkForm() {
    const linked = new Set(api.edges().filter(e=>e.from===currentId||e.to===currentId).map(e=>e.from===currentId?e.to:e.from));
    const select = element('select');
    select.setAttribute('aria-label',t.choose);
    for (const o of all().filter(o=>o.id!==currentId&&!linked.has(o.id))) {
      const option=element('option','',group(o)+' · '+titleOf(o)); option.value=o.id; select.append(option);
    }
    const submit=button(t.link,async () => {
      submit.disabled=true;
      try {await api.link(currentId,select.value); renderSide();} catch(e) {error(e.message); submit.disabled=false;}
    });
    submit.disabled=!select.length;
    formOpen=true;
    side.replaceChildren(element('h2','',t.choose),select,submit,button(t.cancel,renderSide)); select.focus();
  }
  function itemForm(type) {
    formOpen = true;
    const name=element('input'), body=element('textarea');
    name.required=true; name.maxLength=300; body.maxLength=2000;
    const titleLabel=type==='note' ? t.noteTitle : t.title;
    name.setAttribute('aria-label',titleLabel); name.placeholder=titleLabel;
    body.setAttribute('aria-label',type==='note'?t.noteBody:t.body); body.placeholder=type==='note'?t.noteBody:t.body;
    const form=element('form','fc-form');
    const submit=element('button','',t.add); submit.type='submit';
    form.append(name,body,submit,button(t.cancel,renderSide));
    let created;
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      if (!name.value.trim() || submit.disabled) return;
      submit.disabled=true;
      try {
        if (!created) created=await api.createCard({kind:type,name:name.value.trim(),text:body.value.trim() || name.value.trim()},{select:false});
        if (type==='note') { await api.link(currentId,created.id); renderOutline(); renderSide(); }
        else await chooseDoc(created.id);
      } catch(err) {error(err.message);}
      finally {submit.disabled=false;}
    });
    side.replaceChildren(element('h2','',type==='note'?t.note:t.newDoc),form);
    showPane('related'); name.focus();
  }
  const tools = {api, dialog, header, main, getObject:() => find(currentId), getText:() => editing ? editor.value : baseText,
    selectDocument:chooseDoc, flush, feedback};
  api.mountEditorTools?.(tools);
  document.dispatchEvent(new CustomEvent('forge:editor-mounted',{detail:tools}));
  let pendingRoute = location.hash;
  function resolveRoute() {
    if (!pendingRoute.startsWith('#editor/')) return;
    let id;
    try { id = decodeURIComponent(pendingRoute.slice(8)); } catch { pendingRoute = ''; return; }
    const item = state()?.objects?.find(o => o.id === id);
    if (!item) return;
    pendingRoute = '';
    api.revealOnSheet?.(item);
    if (find(id)) open(id);
  }
  window.addEventListener('hashchange', () => {pendingRoute = location.hash; resolveRoute();});
  document.addEventListener('forge:canvas-change', resolveRoute);
  resolveRoute();
}
