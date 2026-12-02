const labels = {
  zh:{board:'制作看板',back:'返回文稿',state:'文稿状态',draft:'草稿',review:'修订中',final:'定稿',blocked:'受阻',versions:'版本',snapshot:'保留此版本',versionsEmpty:'还没有保留的版本。',copy:'打开为副本',export:'导出文稿',print:'打印 / 存为 PDF',count:'字',empty:'暂无文稿',history:'文稿版本',close:'关闭',copied:'副本',same:'当前内容已有版本。'},
  en:{board:'Production board',back:'Back to document',state:'Document status',draft:'Draft',review:'Revising',final:'Final',blocked:'Blocked',versions:'Versions',snapshot:'Save a version',versionsEmpty:'No saved versions yet.',copy:'Open as a copy',export:'Export document',print:'Print / save PDF',count:'words',empty:'No documents',history:'Document versions',close:'Close',copied:'Copy',same:'This version is already saved.'}
};
const stages = ['draft','review','final','blocked'];
const nameOf = o => o?.name || o?.text?.split('\n')[0] || 'FORGE';
export function mountEditorTools({api, dialog, header, main, getObject, getText, selectDocument, flush, feedback}) {
  const zh = !document.documentElement.lang.startsWith('en'), t = zh ? labels.zh : labels.en;
  const entityLabels=zh?{character:'角色',location:'地点',event:'事件',prop:'道具'}:{character:'Character',location:'Location',event:'Event',prop:'Prop'};
  const documentKind = o => o?.type === 'text' && ['task','document','note'].includes(api.kind(o));
  const metadata = (id, type) => (api.getState()?.objects || []).filter(o =>
    o.forgeKind === 'board-settings' && o.forgeSubject === id && o.forgeSetting === type);
  const stageOf = id => metadata(id,'document-status').at(-1)?.text || '';
  const addRecord = (obj, type, fields) => api.createCard({
    kind:'board-settings', forgeSetting:type, forgeSubject:obj.id, x:0,y:0,width:1,height:1,...fields
  },{select:false});
  const el = (tag, text) => { const e=document.createElement(tag); if(text) e.textContent=text; return e; };
  const tools = el('div'); tools.className='fc-manuscript-tools';
  const footer = el('div'); footer.className='fc-document-meta';
  const panel = el('section'); panel.className='fc-editor-overlay'; panel.hidden=true;
  const board = addButton(tools, t.board, () => openPanel('board'));
  const versions = addButton(tools,t.versions,() => openPanel('versions'));
  const exportMd = addButton(tools,t.export,() => openPanel('export'));
  async function download(format) {
    const obj=getObject();
    if (!obj || !(await flush())) return;
    const file=await api.compileDocument(format,nameOf(obj),getText(),document.documentElement.lang);
    const url=URL.createObjectURL(file);
    const a=el('a'); a.href=url; a.download=(nameOf(obj).replace(/[\\/:*?"<>|]/g,'_').slice(0,100)||'FORGE')+'.'+format;
    a.click(); setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function printDocument() {
    const paper=el('article'); paper.className='fc-print-page';
    paper.append(el('h1',nameOf(getObject())),el('p',getText()));
    dialog.append(paper);
    try { window.print(); } finally { paper.remove(); }
  }
  function addButton(container, text, handler) {
    const b=el('button',text); b.type='button';
    b.addEventListener('click', async () => {
      b.disabled=true;
      try { await handler(); } catch(err) {feedback(err.message);} finally {b.disabled=false;}
    });
    container.append(b); return b;
  }
  const status=el('select');
  status.setAttribute('aria-label',t.state);
  const unknown=el('option',zh?'未设状态':'Unassigned');unknown.value='';unknown.disabled=true;status.append(unknown);
  for (const stage of stages) {const opt=el('option',t[stage]); opt.value=stage; status.append(opt);}
  async function changeStatus(obj,value) {
    if (!obj || !stages.includes(value) || !await flush()) return;
    const existing=metadata(obj.id,'document-status').at(-1);
    if (existing) await api.updateObject(existing.id,{text:value});
    else await addRecord(obj,'document-status',{name:t.state,text:value});
  }
  status.addEventListener('change',async () => {
    status.disabled=true;
    try {await changeStatus(getObject(),status.value);} catch(err) {feedback(err.message);}
    finally {status.disabled=false; refresh();}
  });
  const count=el('output');
  footer.append(status,count); main.append(footer); header.append(tools); dialog.append(panel);
  const words = typeof Intl.Segmenter === 'function' && !zh ? new Intl.Segmenter('en',{granularity:'word'}) : null;
  function refresh() {
    const obj=getObject(), content=getText() || '';
    const n=zh ? Array.from(content.replace(/\s/gu,'')).length : words ? [...words.segment(content)].filter(i=>i.isWordLike).length : (content.trim().match(/\S+/g)||[]).length;
    count.textContent=n.toLocaleString()+' '+t.count;
    status.hidden=!documentKind(obj);
    status.value=obj ? stageOf(obj.id) : 'draft';
    versions.hidden=!documentKind(obj); exportMd.hidden=!obj || obj.type!=='text';
  }
  function closePanel() {
    const owner=panel.dataset.view==='board'?board:panel.dataset.view==='export'?exportMd:versions;
    panel.hidden=true; owner.focus();
  }
  async function openPanel(view) {
    if (!(await flush())) return;
    panel.replaceChildren(); panel.hidden=false; panel.dataset.view=view;
    const bar=el('div'); bar.className='fc-panel-head';
    const title=el('h2',view==='board'?t.board:view==='export'?t.export:t.history);
    bar.append(title); const back=addButton(bar,t.back,closePanel); panel.append(bar); back.focus();
    if (view==='export') {
      const formats=el('div'); formats.className='fc-export-types';
      for (const [fmt,title] of [['docx','Word (.docx)'],['epub','EPUB'],['md','Markdown']]) addButton(formats,title,()=>download(fmt));
      addButton(formats,t.print,printDocument);
      panel.append(formats,el('h3',nameOf(getObject())),el('pre',getText())); return;
    }
    if (view==='board') {
      const docs=(api.getState()?.objects || []).filter(o=>documentKind(o) && api.isVisibleOnSheet?.(o)!==false);
      const statuses=new Map((api.getState()?.objects || []).filter(o=>o.forgeSetting==='document-status').map(o=>[o.forgeSubject,o.text]));
      const tracked=docs.filter(o=>statuses.has(o.id) || ['task','document'].includes(api.kind(o)));
      const unassigned=tracked.filter(o=>!stages.includes(statuses.get(o.id)));
      const cols=el('div'); cols.className='fc-status-columns';
      for (const stage of stages) {
        const col=el('section'), items=tracked.filter(o=>statuses.get(o.id)===stage);
        col.append(el('h3',t[stage]+' · '+items.length));
        if (!items.length) col.append(el('p',t.empty));
        for (const obj of items) addButton(col,nameOf(obj),async () => {closePanel(); await selectDocument(obj.id);});
        cols.append(col);
      }
      if(unassigned.length){
        const group=el('section');group.className='fc-unassigned';
        group.append(el('h3',(zh?'待设状态':'Unassigned')+' · '+unassigned.length));
        for(const obj of unassigned)addButton(group,nameOf(obj),async()=>{closePanel();await selectDocument(obj.id);});
        cols.prepend(group);
      }
      panel.append(cols);
      const entities=(api.getState()?.objects || []).filter(o=>Object.hasOwn(entityLabels,api.kind(o)) && api.isVisibleOnSheet?.(o)!==false);
      if (entities.length) {
        const section=el('section'), choose=el('select'), results=el('div');
        section.className='fc-presence';
        const label=el('label',zh?'查看设定在哪些文稿中出现':'Find an entry across production documents');
        label.append(choose); section.append(label,results); panel.append(section);
        for(const item of entities) {
          const opt=el('option',entityLabels[api.kind(item)]+' · '+nameOf(item));opt.value=item.id;choose.append(opt);
        }
        const show=()=>{
          const subject=entities.find(o=>o.id===choose.value);
          if(!subject)return;
          const linked=new Set(api.edges().flatMap(edge=>edge.from===subject.id?[edge.to]:edge.to===subject.id?[edge.from]:[]));
          const names=[nameOf(subject)];
          const rows=docs.filter(doc=>linked.has(doc.id) || doc.forgeSourceIds?.includes(subject.id) || names.some(name=>name && (doc.text || '').includes(name)));
          results.replaceChildren();
          if(!rows.length) results.append(el('p',zh?'尚未关联或提及':'No links or mentions yet'));
          for(const doc of rows) addButton(results,nameOf(doc),async()=>{closePanel();await selectDocument(doc.id);});
        };
        choose.addEventListener('change',show);show();
      }
      return;
    }
    const obj=getObject(); if (!obj) return closePanel();
    const history=metadata(obj.id,'document-version');
    addButton(panel,t.snapshot,async () => {
      const current=getObject(), text=getText(), versions=current ? metadata(current.id,'document-version') : [];
      if (!current) return;
      if (versions.at(-1)?.text===text && versions.at(-1)?.name===nameOf(current)) {feedback(t.same); return;}
      await addRecord(current,'document-version',{forgeTimestamp:new Date().toISOString(),name:nameOf(current),text});
      await openPanel('versions');
    });
    if (!history.length) panel.append(el('p',t.versionsEmpty));
    for (const version of [...history].reverse()) {
      const item=el('details');
      item.append(el('summary',new Date(version.forgeTimestamp).toLocaleString()+' · '+version.name),el('pre',version.text));
      addButton(item,t.copy,async () => {
        const c=await api.createCard({kind:'document',name:(version.name+' · '+t.copied).slice(0,240),text:version.text},{select:false});
        closePanel(); await selectDocument(c.id);
      });
      panel.append(item);
    }
  }
  dialog.addEventListener('keydown',e=>{
    if (e.key==='Escape' && !panel.hidden) {e.preventDefault(); e.stopImmediatePropagation(); closePanel();}
  },true);
  dialog.addEventListener('close',()=>{panel.hidden=true;});
  dialog.addEventListener('forge:document-change',refresh);
  dialog.addEventListener('forge:document-input',refresh);
  refresh();
}
