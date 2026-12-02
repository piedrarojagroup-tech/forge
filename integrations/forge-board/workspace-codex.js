// Project index over native canvas IDs. Only the small editable profile is additional data.
const labels={
  zh:{library:'项目资料库',back:'返回',canvas:'返回画布',all:'全部',find:'搜索名称、别名、标签或正文',tag:'标签',allTags:'所有标签',none:'没有匹配条目',more:'更多条目',links:'相关条目',tasks:'关联制作任务',images:'参考图',open:'在画布定位',edit:'编辑条目',aliases:'别名',use:'游戏用途',category:'分类',save:'保存',cancel:'取消',shared:'使用逗号分隔',saved:'已保存',from:'来源',group:{character:'角色',location:'地点',prop:'道具',event:'事件',task:'制作任务',document:'文稿',note:'笔记',palette:'色板',image:'参考图',music:'音乐'}},
  en:{library:'Project codex',back:'Back',canvas:'Back to canvas',all:'All',find:'Search names, aliases, tags, or text',tag:'Tags',allTags:'All tags',none:'No matching entries',more:'More entries',links:'Related entries',tasks:'Linked production tasks',images:'Reference images',open:'Show on canvas',edit:'Edit entry',aliases:'Aliases',use:'Gameplay use',category:'Category',save:'Save',cancel:'Cancel',shared:'Separate with commas',saved:'Saved',from:'Source',group:{character:'Characters',location:'Locations',prop:'Props',event:'Events',task:'Production tasks',document:'Documents',note:'Notes',palette:'Palettes',image:'References',music:'Music'}}
};
const types=Object.keys(labels.en.group);
const kindFor=(object,kind)=>{
  const value=kind(object);
  return types.includes(value)?value:object.type==='image'?'image':'note';
};
const splitList=value=>[...new Set(String(value||'').split(/[,，、;；\n]/u).map(x=>x.trim()).filter(Boolean))].slice(0,15);
function cleanList(value){return Array.isArray(value)?value.filter(s=>typeof s==='string').slice(0,15):[];}
function profile(record) {
  let data={};
  try{data=JSON.parse(record?.text || '{}') || {};}catch{}
  return {category:types.includes(data.category)?data.category:'',aliases:cleanList(data.aliases),tags:cleanList(data.tags),use:typeof data.use==='string'?data.use:''};
}
export function projectIndex(state,kind,edges) {
  const objects=state?.objects||[], records=new Map();
  for(const o of objects)if(o.forgeKind==='board-settings' && o.forgeSetting==='codex-entry')records.set(o.forgeSubject,o);
  const entries=new Map(),relations=new Map();
  for(const o of objects){
    if(o.forgeKind==='board-settings' || (o.forgeFrom && o.forgeTo) || !['image','text'].includes(o.type || 'image'))continue;
    const record=records.get(o.id), fields=profile(record);
    const category=fields.category || kindFor(o,kind);
    const name=o.name || o.text?.split('\n')[0] || o.id;
    entries.set(o.id,{id:o.id,name,object:o,record,fields,category,search:[name,o.label,o.text,fields.use,...fields.aliases,...fields.tags].filter(Boolean).join('\n').toLocaleLowerCase()});
    relations.set(o.id,new Map());
  }
  function connect(a,b,description){
    if(a===b || !entries.has(a) || !entries.has(b))return;
    if(!relations.get(a).has(b))relations.get(a).set(b,description);
    if(!relations.get(b).has(a))relations.get(b).set(a,description);
  }
  for(const e of edges || [])connect(e.from,e.to,{label:e.label||''});
  for(const {id,object:o} of entries.values()){
    for(const source of o.forgeSourceIds || [])connect(id,source,{source:true});
    if(o.forgeParent)connect(id,o.forgeParent,{source:true});
    if(o.sourceObjectId)connect(id,o.sourceObjectId,{source:true});
  }
  return {entries,relations};
}
export function filterIndex(index,category,tag,query){
  const words=query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  return [...index.entries.values()].filter(e=>(!category||e.category===category)&&(!tag||e.fields.tags.includes(tag))&&words.every(q=>e.search.includes(q)));
}
export function mountProjectCodex(api) {
  if(document.querySelector('.forge-project-codex'))return;
  const t=document.documentElement.lang.startsWith('en')?labels.en:labels.zh;
  function el(tag,className,text){
    const n=document.createElement(tag);
    if(className)n.className=className;if(text!=null)n.textContent=text;return n;
  }
  function button(title,handler,cls){
    const b=el('button',cls,title);b.type='button';b.addEventListener('click',handler);return b;
  }
  const dialog=el('dialog','forge-project-codex');dialog.setAttribute('aria-label',t.library);
  const header=el('header','fpx-header'),title=el('h1','',t.library),back=button('← '+t.canvas,()=>dialog.close(),'fpx-exit');
  header.append(back,title);
  const toolbar=el('div','fpx-filters');
  const search=el('input');search.type='search';search.placeholder=t.find;search.setAttribute('aria-label',t.find);
  const tagFilter=el('select');tagFilter.setAttribute('aria-label',t.tag);toolbar.append(search,tagFilter);
  const layout=el('div','fpx-layout'),categories=el('nav','fpx-categories'),page=el('section','fpx-page');layout.append(categories,page);
  const status=el('output','fpx-status');status.setAttribute('aria-live','polite');
  dialog.append(header,toolbar,layout,status);document.body.append(dialog);
  let index,category='',tag='',active='',history=[],editing=false,limit=32,sourceObjects=null,focusBefore;
  function rebuild(){
    const state=api.getState();
    index=projectIndex(state,api.kind,api.projectEdges());sourceObjects=state?.objects;
  }
  function sectionName(id){
    return api.getState()?.forgeCanvasSections?.find(section=>section.startIds?.includes(id))?.name;
  }
  function locationLabel(entry){
    const section=sectionName(entry.id);if(section)return section;
    const seen=new Set([entry.id]);let source=entry.object,depth=0;
    while(source.sourceObjectId && !seen.has(source.sourceObjectId)){
      const parent=index.entries.get(source.sourceObjectId);
      if(!parent)break;
      seen.add(parent.id);source=parent.object;depth++;
    }
    if(t===labels.zh)return depth?'原画布 · 引用 '+depth+' 层':'原画布 · 来源图';
    return depth?'Canvas · reference depth '+depth:'Canvas · source image';
  }
  function cover(entry){
    if(entry.object.src)return entry.object;
    for(const id of index.relations.get(entry.id)?.keys()||[]){
      const o=index.entries.get(id)?.object;if(o?.src)return o;
    }
  }
  function thumb(o){
    const img=el('img');img.src=api.imageUrl(o);img.alt=o.label||o.name||'';img.loading='lazy';img.decoding='async';return img;
  }
  function card(entry,info){
    const b=button('',()=>openEntry(entry.id),'fpx-card');b.dataset.entryId=entry.id;
    const img=cover(entry);if(img){const slot=el('span','fpx-thumb');slot.append(thumb(img));b.append(slot);}
    const text=el('span','fpx-card-text');text.append(el('small','',info?.label || (info?.source?t.from:t.group[entry.category])),el('strong','',entry.name));if(category==='image' && entry.object.src){
      const where=locationLabel(entry);
      text.append(el('span','fpx-location',where));b.title=entry.name+' · '+where+' · '+entry.id;
    }
    b.append(text);return b;
  }
  function openEntry(id){
    if(!index.entries.has(id))return;
    if(active!==id)history.push(active);
    active=id;editing=false;paint();page.scrollTop=0;
  }
  function showList(){
    active='';history=[];editing=false;limit=32;paint();page.scrollTop=0;
  }
  function updateFilters(){
    const counts=new Map(),tags=new Set();
    for(const e of index.entries.values()){
      counts.set(e.category,(counts.get(e.category)||0)+1);for(const s of e.fields.tags)tags.add(s);
    }
    categories.replaceChildren();
    for(const kind of ['',...types]){
      if(kind && !counts.has(kind) && !['character','location','prop','event','task'].includes(kind))continue;
      const b=button(kind?t.group[kind]:t.all,()=>{category=kind;showList()},'fpx-category');
      b.dataset.category=kind;b.setAttribute('aria-pressed',String(category===kind));b.append(el('small','',kind?counts.get(kind)||0:index.entries.size));categories.append(b);
    }
    if(tag && !tags.has(tag))tag='';
    tagFilter.replaceChildren(...['',...[...tags].sort()].map(s=>{const o=el('option','',s||t.allTags);o.value=s;return o;}));
    tagFilter.value=tag;
  }
  function grid(items){
    const g=el('div','fpx-grid');g.append(...items);return g;
  }
  function listPage(){
    const results=filterIndex(index,category,tag,search.value);
    page.replaceChildren(el('h2','',category?t.group[category]:t.all));
    if(!results.length){page.append(el('p','fpx-empty',t.none));return;}
    page.append(grid(results.slice(0,limit).map(e=>card(e))));
    if(limit<results.length)page.append(button(t.more,()=>{limit+=32;listPage()},'fpx-more'));
  }
  function detail(entry){
    page.replaceChildren();
    const goBack=button('← '+t.back,()=>{active=history.pop()||'';editing=false;paint()},'fpx-back');
    const actions=el('div','fpx-actions');
    actions.append(goBack,button(t.open,async()=>{
      if(!api.getState()?.objects.some(o=>o.id===entry.id))return;
      dialog.close();document.dispatchEvent(new Event('forge:project-canvas'));api.revealOnSheet?.(entry.object);
      try{await api.select(entry.id);api.frame(entry.id);}catch(error){api.showToast(error.message);}
    }),button(t.edit,()=>edit(entry),'fpx-primary'));
    page.append(actions);
    const sheet=el('article','fpx-sheet'),info=el('section','fpx-profile');
    const zh=t===labels.zh;
    info.append(el('small','fpx-kind',t.group[entry.category]),el('h2','',entry.name));
    const fields=el('dl','fpx-facts');
    const field=(label,value)=>{
      if(!value)return;
      fields.append(el('dt','',label),el('dd','',value));
    };
    field(t.category,t.group[entry.category]);
    field(zh?'所在制作章节':'Project section',sectionName(entry.id));
    field(t.aliases,entry.fields.aliases.join(' / '));
    if(entry.object.sourceObjectId){
      const src=index.entries.get(entry.object.sourceObjectId);
      if(src)field(t.from,src.name);
    }
    const annotationLabels=api.getState().objects.filter(o=>o.annotationTargetId===entry.id && o.label).map(o=>o.label);
    field(zh?'原图标注':'Image annotations',annotationLabels.join(' · '));
    if(entry.fields.use)field(t.use,entry.fields.use);
    info.append(fields);sheet.append(info);
    if(entry.fields.tags.length){
      const tags=el('div','fpx-tags');
      for(const value of entry.fields.tags)tags.append(button(value,()=>{tag=value;category='';search.value='';showList()}));info.append(tags);
    }
    if(entry.object.src){
      const hero=el('figure','fpx-image'),img=thumb(entry.object);
      const figcaption=el('figcaption','',entry.object.label || entry.name);
      const meta=el('small','forge-meta');
      const dimensions=()=>{if(img.naturalWidth)meta.textContent=img.naturalWidth+' × '+img.naturalHeight+' px';};
      img.addEventListener('load',dimensions,{once:true});dimensions();
      hero.append(img,figcaption,meta);sheet.append(hero);
    }
    if(entry.object.type==='text' && entry.object.text && entry.object.text!==entry.name)info.append(el('p','fpx-body',entry.object.text));
    page.append(sheet);
    const related=[...index.relations.get(entry.id)].map(([id,info])=>[index.entries.get(id),info]);
    for(const [title,match] of [[t.images,e=>Boolean(e.object.src)],[t.tasks,e=>e.category==='task' && !e.object.src],[t.links,e=>!e.object.src&&e.category!=='task']]){
      const items=related.filter(([e])=>match(e));
      if(items.length)page.append(el('h3','',title),grid(items.map(([e,info])=>card(e,info))));
    }
  }
  function edit(entry){
    editing=true;search.disabled=true;tagFilter.disabled=true;
    for(const control of categories.querySelectorAll('button'))control.disabled=true;
    page.replaceChildren(el('h2','',entry.name));
    const form=el('form','fpx-form');
    const field=(s,control)=>{const l=el('label','',s);l.append(control);form.append(l);return control;};
    const kind=field(t.category,el('select'));
    for(const k of types){const o=el('option','',t.group[k]);o.value=k;kind.append(o);}kind.value=entry.category;
    const aliases=field(t.aliases,el('input')),tags=field(t.tag,el('input')),use=field(t.use,el('textarea'));
    aliases.value=entry.fields.aliases.join(', ');tags.value=entry.fields.tags.join(', ');use.value=entry.fields.use;
    for(const i of [aliases,tags]){i.maxLength=320;i.placeholder=t.shared;}use.maxLength=800;use.rows=4;
    const actions=el('div','fpx-actions');
    const cancel=button(t.cancel,()=>{editing=false;paint()}),save=el('button','fpx-primary',t.save);save.type='submit';actions.append(cancel,save);form.append(actions);
    form.addEventListener('submit',async evt=>{
      evt.preventDefault();save.disabled=true;cancel.disabled=true;
      try{
        const text=JSON.stringify({category:kind.value,aliases:splitList(aliases.value),tags:splitList(tags.value),use:use.value.trim()});
        if(text.length>2000)throw Error(t===labels.zh?'字段内容过长，请缩短后保存':'Shorten the entry fields before saving.');
        const existing=api.getState().objects.findLast(o=>o.forgeSetting==='codex-entry' && o.forgeSubject===entry.id);
        if(existing)await api.updateObject(existing.id,{text});
        else await api.createCard({kind:'board-settings',forgeSetting:'codex-entry',forgeSubject:entry.id,name:t.library,text,x:0,y:0,width:1,height:1},{select:false});
        editing=false;rebuild();paint();status.textContent=t.saved;
      }catch(error){status.textContent=error.message;save.disabled=false;cancel.disabled=false;}
    });
    page.append(form);aliases.focus();
  }
  function paint(){
    if(!index || editing)return;
    search.disabled=false;tagFilter.disabled=false;updateFilters();const entry=index.entries.get(active);
    if(entry)detail(entry);else {active='';listPage();}
  }
  search.addEventListener('input',()=>{if(!editing)showList();});
  tagFilter.addEventListener('change',()=>{tag=tagFilter.value;showList();});
  document.addEventListener('forge:open-codex',event=>{
    if(!dialog.open){focusBefore=document.activeElement;dialog.showModal();}
    editing=false;active='';history=[];status.textContent='';rebuild();
    if(event.detail?.all){category='';tag='';search.value='';}
    if(event.detail?.category && types.includes(event.detail.category)){category=event.detail.category;tag='';search.value='';}
    if(event.detail?.id && index.entries.has(event.detail.id))openEntry(event.detail.id);
    else {showList();search.focus();}
  });
  document.addEventListener('forge:canvas-change',()=>{
    if(!dialog.open || editing || api.getState()?.objects===sourceObjects)return;
    // Native polling can replace the whole object array without changing its contents.
    // Refresh the model now; keep focus and the user's reading position on the current page.
    const previous=index;rebuild();
    const signature=model=>[...model.entries.values()].map(e=>[e.id,e.search,e.category,e.object.src]).concat([...model.relations].map(([id,m])=>[id,...m]));
    if(JSON.stringify(signature(previous))!==JSON.stringify(signature(index)))paint();
  });
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.addEventListener('close',()=>{editing=false;focusBefore?.focus?.({preventScroll:true});});
}
