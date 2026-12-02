const assistantModule = new URL(import.meta.url);
assistantModule.pathname = assistantModule.pathname.replace('workspace-moodboard-chrome.js','workspace-assistant.js');
const {inspectProjectTask,matchProjectCheck,projectCheckFile}=await import(assistantModule.href);
const fileModule = new URL(import.meta.url);
fileModule.pathname = fileModule.pathname.replace('workspace-moodboard-chrome.js','workspace-files.js');
const {fileDownloadUrl}=await import(fileModule.href);
// Navigation for the moodboard uses the same stage buttons and objects as the canvas.
const marks = {
  tune:'M3 7h11m4 0h3M3 17h4m4 0h10M14 4h4v6h-4zM7 14h4v6H7z',
  studio:'M12 2 3 8l9 6 9-6-9-6ZM3 12l9 6 9-6M3 16l9 6 9-6',
  board:'M3 4h11v9H3zM8 16v4h13V9h-4',
  sheet:'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6',
  canvas:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  add:'M12 5v14M5 12h14',
  link:'M10 7l2-2a5 5 0 0 1 7 7l-2 2M14 17l-2 2a5 5 0 0 1-7-7l2-2M9 15l6-6',
  panel:'M3 4h18v16H3zM9 4v16',
  photo:'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5',
  palette:'M3 5h18v14H3zM9 5v14M15 5v14'
};
function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.classList.add('fm-icon');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',marks[name]);
  svg.append(path);
  return svg;
}
export function mountMoodboardChrome({sheet,toolbar,tabs,world,add,linksButton,details,subject,api,t,openEditor,openCanvas}) {
  const make=(tag,cls,text)=>{
    const node=document.createElement(tag);
    node.className=cls;
    if(text)node.textContent=text;
    return node;
  };
  function action(label,name,onClick) {
    const btn=make('button','fm-nav-action');
    btn.type='button';btn.title=label;btn.setAttribute('aria-label',label);
    const symbol={board:'project',sheet:'document',palette:'assets',photo:'canvas',link:'relations',agent:'agent'}[name];
    if(symbol)btn.dataset.arcIcon=symbol;
    btn.append(icon(name==='agent'?'sheet':name),make('span','',label));btn.onclick=onClick;
    return btn;
  }
  const ribbon=make('header','fm-ribbon');
  const brand=make('div','fm-brand','FORGE');brand.prepend(icon('studio'));
  const trail=make('div','fm-trail');
  const coverButton=action(t('项目封面','Project cover'),'board',showCover);
  coverButton.className='fm-project-button';
  coverButton.replaceChildren(subject);delete coverButton.dataset.arcIcon;
  const switcher=make('details','fm-switcher'),switchLabel=make('summary','',t('美术画布','Art board'));
  switchLabel.setAttribute('aria-label',t('切换工作区','Switch workspace'));
  const menu=make('nav','fm-switcher-menu');
  let selectedId;
  world.addEventListener('focusin',e=>{
    const card=e.target.closest('.mood-card[data-key]');
    if(card && !card.classList.contains('fm-palette'))selectedId=card.dataset.key;
  });
  const dispatch=(name,detail)=>document.dispatchEvent(new CustomEvent(name,{detail}));
  const destinations=[
    [t('自由画布','Free canvas'),'canvas',openCanvas],
    [t('项目封面','Project cover'),'board',showCover],
    [t('设计工作室','Design studio'),'sheet',openEditor],
    [t('查看设计原文','View design source'),'sheet',()=>details.click()],
    [t('关联两个对象','Link two objects'),'link',()=>linksButton.click()],
    [t('工作台外观','Workspace settings'),'tune',()=>{appearance.open=true;themes.focus();}],
    [t('对象关系','Object relationships'),'link',()=>dispatch('forge:open-relations',{id:selectedId})],
    [t('视觉图册','Image library'),'photo',()=>dispatch('forge:open-codex',{category:'image'})],
    [t('设定库','Project codex'),'sheet',()=>dispatch('forge:open-codex')],
    [t('制作时间线','Production timeline'),'panel',()=>dispatch('forge:open-events',{view:'timeline'})],
    [t('资产清单','Asset inventory'),'palette',()=>document.querySelector('.forge-assets-trigger')?.click()],
    [t('项目文件','Project files'),'sheet',()=>document.querySelector('.forge-files-trigger')?.click()]
  ];
  for(const [label,mark,open] of destinations)menu.append(action(label,mark,()=>{
    switcher.open=false;switchLabel.focus();open();
  }));
  switcher.append(switchLabel,menu);
  switcher.addEventListener('keydown',e=>{if(e.key==='Escape'){switcher.open=false;switchLabel.focus();e.stopPropagation();}});
  sheet.addEventListener('pointerdown',e=>{if(switcher.open&&!switcher.contains(e.target))switcher.open=false;});
  trail.append(coverButton,make('span','fm-crumb-sep','/'),switcher);
  const editor=action(t('设计工作室','Design studio'),'sheet',openEditor);
  const native=action(t('自由画布','Free canvas'),'canvas',openCanvas);
  const helper=make('dialog','fm-helper');
  const helperTitle=make('h2','',t('制作助手','Production assistant'));
  helper.setAttribute('aria-label',helperTitle.textContent);
  const sourceLabel=make('p','fm-assistant-source');
  const prompt=make('textarea','forge-field');
  prompt.rows=3;prompt.maxLength=600;
  prompt.setAttribute('aria-label',t('想处理什么','What do you want to do?'));
  prompt.placeholder=t('例如：现在和过去的两张图，哪处线索要先检查？','For example: which clue should I check first in these two views?');
  const feedback=make('p','');feedback.setAttribute('role','status');
  const result=make('section','fm-assistant-result');result.hidden=true;
  let taskTarget,report,reportRequest,saved,runSerial=0;
  const reset=()=>{
    runSerial++;
    report=null;saved=null;result.hidden=true;saveResult.hidden=true;feedback.textContent='';
  };
  const run=action(t('检查项目','Check project'),'agent',async()=>{
    const request=prompt.value.trim();
    if(!request){prompt.focus();return;}
    reset();
    const serial=runSerial;
    feedback.textContent=t('正在读取当前项目…','Reading the current project…');
    const config=document.querySelector('script[data-files-url]');
    const state=api.getState();
    const objects=state?.objects || [];
    let files,checked;
    if(config?.dataset.filesUrl){
      try {
        const response=await fetch(config.dataset.filesUrl,{cache:'no-store',signal:AbortSignal.timeout(3500)});
        const index=response.ok && await response.json();
        if(index.boardId===config.dataset.board && index.threadId===config.dataset.thread && Array.isArray(index.files)) files=index.files;
        const checkUrl=fileDownloadUrl(projectCheckFile(files)?.url,location.href);
        if(checkUrl){
          const source=await fetch(checkUrl,{cache:'no-store',signal:AbortSignal.timeout(3500)});
          if(source.ok) checked=await matchProjectCheck({request,targetId:taskTarget,boardId:index.boardId,checks:await source.json(),objects,files,
            readImageDigest:async item=>{
              const url=new URL(api.imageUrl(item),location.href);
              if(url.origin!==location.origin || !url.pathname.startsWith('/assets/')) return;
              const image=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(3500)});
              if(!image.ok)return;
              const hash=await crypto.subtle.digest('SHA-256',await image.arrayBuffer());
              return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
            }});
        }
      } catch {}
    }
    if(serial!==runSerial || !helper.open)return;
    report=inspectProjectTask({request,targetId:taskTarget,objects,edges:api.projectEdges(),files,checked,
      scopeIds:[...world.querySelectorAll('.fm-photo')].map(node=>node.dataset.key),locale:document.documentElement.lang});
    reportRequest=request;
    const heading=make('h3','',report.title),evidence=make('ul','');
    if(report.sources){
      for(const source of report.sources){
        const entry=make('li','');
        const url=source.image ? api.imageUrl(source.image) : fileDownloadUrl(source.file?.url,location.href);
        if(url){
          const link=make('a','',source.name);
          link.href=url;link.target='_blank';link.rel='noopener';
          if(source.file)link.download=source.name;
          entry.append(link);
        }else entry.append(source.name);
        entry.append(' · '+source.observation);
        evidence.append(entry);
      }
    }else for(const fact of report.evidence) evidence.append(make('li','',fact));
    const sources=make('details','fm-assistant-evidence');
    sources.append(make('summary','',t('查看依据','View evidence')),evidence);
    result.replaceChildren(heading);
    if(report.finding)result.append(make('p','',report.finding));
    result.append(make('strong','',report.nextLabel),make('p','',report.guidance));
    if(report.verify)result.append(make('strong','',t('怎么验收','How to verify')),make('p','',report.verify));
    result.append(sources);
    if(report.pair.length){
      const plate=make('figure','fm-assistant-plate'),picture=make('img',''),caption=make('figcaption','');
      const switcher=make('div','fm-assistant-states');
      const buttons=report.pair.map((item,index)=>action(index===0?t('现在','Present'):t('过去','Past'),'photo',()=>view(item)));
      const imageStatus=make('small','fm-assistant-image-status');
      imageStatus.setAttribute('aria-live','polite');
      picture.addEventListener('load',()=>{
        imageStatus.textContent=t('已打开原图 · ','Source image opened · ')+picture.naturalWidth+' × '+picture.naturalHeight;
      });
      picture.addEventListener('error',()=>{imageStatus.textContent=t('原图暂时无法读取。','Source image could not be opened.');});
      function view(item){
        imageStatus.textContent='';
        picture.src=api.imageUrl(item);picture.alt=item.name;caption.textContent=item.name;
        buttons.forEach((button,index)=>button.setAttribute('aria-pressed',String(report.pair[index]===item)));
      }
      switcher.append(...buttons);
      view(report.pair[0]);plate.append(switcher,picture,caption,imageStatus);result.prepend(plate);
    }
    for(const item of report.playable){
      const url=fileDownloadUrl(item.url,location.href);
      if(!url)continue;
      const open=make('a','fm-assistant-launch',item.name);open.href=url;open.target='_blank';open.rel='noopener';
      result.append(open);
    }
    if(report.pending)result.append(make('small','',report.pending));
    result.hidden=false;saveResult.hidden=Boolean(report.requiresCodex);saveResult.disabled=false;
    feedback.textContent=checked?t('已核对来源版本。','Source revisions checked.'):t('已读取本机画板。','Local board read.');
  });
  const saveResult=action(t('保存到原画板','Save to the original board'),'sheet',async()=>{
    if(!report || saveResult.disabled)return;
    const source=report.sources?.find(item=>item.image)?.image.id || taskTarget;
    if(source && !api.getState()?.objects.some(o=>o.id===source)){
      feedback.textContent=t('原对象已移除，请重新选择。','The source object was removed. Choose it again.');return;
    }
    saveResult.disabled=true;
    const current=report, request=reportRequest, serial=runSerial;
    feedback.textContent=t('正在保存检查结果…','Saving the check…');
    try {
      const note=saved || await api.createCard({
        kind:'note',name:current.title+' · '+current.name,
        text:[request,current.finding,current.nextLabel+' · '+current.guidance,current.verify,...current.evidence,current.pending].filter(Boolean).join('\n'),
        forgeAssistantKind:current.route,forgeAssistantSource:source || ''
      },{select:false});
      if(serial===runSerial)saved=note;
      if(source)await api.link(source,note.id);
      if(serial===runSerial)feedback.textContent=t('已保存到原画板。','Saved to the original board.');
    } catch {
      if(serial===runSerial){
        feedback.textContent=saved?t('笔记已保存，重试关联原对象。','Note saved. Retry linking it to the source.'):
          t('原画板暂未保存成功，可以重试。','Could not save to the board. Try again.');
        saveResult.disabled=false;
      }
    }
  });
  saveResult.hidden=true;
  const copyJob=action(t('交给 Codex 继续','Continue in Codex'),'sheet',async()=>{
    const thread=document.querySelector('script[data-files-url]')?.dataset.thread;
    const references=report?.sources?.map(item=>item.file?.path || `${item.name} (${item.image?.id})`)
      || report?.images.map(item=>`${item.name} (${item.id})`) || [];
    const task=[t('继续当前 FORGE 项目，从原画板和文件索引打开相关原图、文稿或模型。',
      'Continue this FORGE project. Open the relevant original image, draft or model from the board and file index.'),
      t('创作者已确认制作时，使用当前项目的工具完成这项改动。涉及玩法时，运行可玩版本，亲自检查玩家动作和游戏结果，再把产物位置与实测结果写回原项目。仍在讨论时，回答具体问题，给出一个可执行的改动和验收方式。',
        'When the creator has approved production, make the change with the current project tools. For gameplay, run the playable build and verify the player action and game outcome. Record the output location and observed results in the original project. During discussion, answer the specific question with one actionable change and a way to verify it.'),
      subject.textContent,thread,taskTarget,prompt.value.trim(),...references].filter(Boolean).join('\n');
    try{await navigator.clipboard.writeText(task);feedback.textContent=t('已复制；可粘贴到当前 Codex 会话。','Copied. Paste in this project’s Codex conversation.');}
    catch {feedback.textContent=task;}
  });
  const closeHelper=action(t('关闭','Close'),'canvas',()=>helper.close());
  const actions=make('div','fm-assistant-actions');
  actions.append(run,saveResult,copyJob,closeHelper);
  helper.append(helperTitle,sourceLabel,prompt,actions,feedback,result);document.body.append(helper);
  prompt.addEventListener('input',reset);
  prompt.addEventListener('keydown',event=>{
    if(event.key==='Enter' && (event.metaKey || event.ctrlKey)){event.preventDefault();run.click();}
  });
  helper.addEventListener('close',()=>{if(!helper.open)runSerial++;});
  const assistant=action(t('制作助手','Assistant'),'agent',()=>{
    taskTarget=selectedId;
    const obj=api.getState()?.objects.find(o=>o.id===taskTarget);
    sourceLabel.textContent=obj ? t('正在处理 · ','Working on · ')+(obj.label||obj.name) : t('正在处理 · 当前项目','Working on · Current project');
    prompt.value='';reset();helper.showModal();prompt.focus();
  });
  const side=make('aside','fm-library');
  const projectTools=make('nav','fm-arcade-nav');
  projectTools.setAttribute('aria-label',t('项目工具','Project tools'));
  const library=action(t('资产库','Asset library'),'palette',()=>dispatch('forge:open-codex',{all:true}));
  const links=action(t('对象关系','Relationships'),'link',()=>dispatch('forge:open-relations',{id:selectedId}));
  const boardMode=action(t('美术画布','Art board'),'photo',()=>{
    tabs.querySelector('[aria-current]')?.focus();
  });
  boardMode.setAttribute('aria-current','page');
  const studioMode=action(t('设计工作室','Design studio'),'sheet',openEditor);
  projectTools.append(action(t('项目','Project'),'board',showCover),boardMode,library,studioMode,links);
  const bottom=make('footer','fm-arcade-dock');
  const projectStatus=make('span','fm-board-status');
  projectStatus.textContent=t('拖动图片排版 · 双击打开详情','Drag to arrange · Double-click to open');
  bottom.append(projectStatus);
  sheet.append(bottom);
  side.append(projectTools);
  const toggle=action(t('目录','Directory'),'panel',()=>{
    sheet.classList.toggle('fm-library-open');
    toggle.setAttribute('aria-expanded',String(sheet.classList.contains('fm-library-open')));
  });
  toggle.classList.add('fm-drawer-toggle');toggle.setAttribute('aria-expanded','false');
  side.addEventListener('click',event=>{
    if(!event.target.closest('button') || !sheet.classList.contains('fm-library-open'))return;
    sheet.classList.remove('fm-library-open');toggle.setAttribute('aria-expanded','false');
  });

  const appearance=make('details','fm-appearance');
  const appearanceLabel=make('summary','');
  const appearanceName=t('工作台外观','Workspace appearance');
  appearanceLabel.title=appearanceName;appearanceLabel.setAttribute('aria-label',appearanceName);
  appearanceLabel.append(icon('tune'));
  const choices=make('div','fm-appearance-menu');
  const label=make('label','fm-theme-label',t('工作台配色','Workspace palette'));
  const themes=make('select','forge-field');
  for(const [value,cn,en] of [['graphite','石墨','Graphite'],['ink','墨蓝','Blue ink'],['umber','暖灰','Warm grey']]){
    const opt=make('option','',t(cn,en));opt.value=value;themes.append(opt);
  }
  const prefKey='forge.studio.surface.'+location.search;
  const applyTheme=value=>{
    themes.value=['ink','umber'].includes(value)?value:'graphite';
    document.documentElement.dataset.forgeSurface=themes.value;
  };
  applyTheme(document.documentElement.dataset.forgeSurface);
  try{applyTheme(localStorage.getItem(prefKey));}catch{}
  themes.onchange=()=>{
    applyTheme(themes.value);
    try{localStorage.setItem(prefKey,themes.value);}catch{}
  };
  window.addEventListener('storage',event=>{
    if(event.key===prefKey || event.key===null)applyTheme(event.newValue);
  });
  label.append(themes);
  const motion=make('button','forge-control',t('减少动态效果','Reduce motion'));
  motion.type='button';motion.dataset.forgeMotionToggle='';
  choices.append(label,motion);appearance.append(appearanceLabel,choices);
  sheet.addEventListener('pointerdown',e=>{if(appearance.open && !appearance.contains(e.target))appearance.open=false;});
  appearance.addEventListener('keydown',e=>{if(e.key==='Escape'){appearance.open=false;appearanceLabel.focus();e.stopPropagation();}});
  const headerActions=make('div','fm-header-actions');
  const addReference=action(t('添加参考图','Add reference'),'photo',()=>add.click());
  const guide=make('dialog','fm-helper fm-guide');
  const guideTitle=t('画板使用教程','Board quick tour');
  guide.setAttribute('aria-label',guideTitle);
  const guideKey='forge.board.guide.v1.'+location.search;
  let sawGuide=false;
  try {sawGuide=localStorage.getItem(guideKey)==='seen';} catch {}
  const guideTrigger=action(t('使用教程','Board guide'),'sheet',showGuide);
  const guideClose=action(t('返回画板','Back to board'),'canvas',()=>guide.close());
  function leaveGuide(next) { guide.close(); next(); }
  const guideSteps=make('ol','fm-guide-steps');
  for(const [title,body,label,go] of [
    [t('放一张自己的图','Bring your own image'),
      t('打开自由画布，把图片拖进去。回到美术画布后，用「添加参考图」把它放进当前章节。','Drop the image on the free canvas. Back in the art board, use Add reference to place it in the current section.'),
      t('打开自由画布','Open free canvas'),openCanvas],
    [t('找图和看关系','Find and connect material'),
      t('从「画板目录」选章节。点图选中，双击图看详情。「连线」打开后，依次点两张卡片建立关联。','Choose a section in Board directory. Click an image to select it and double-click for details. Select Connect, then pick two cards to link them.'),
      t('查看对象关系','View relationships'),()=>links.click()],
    [t('让 FORGE 接手一件事','Give FORGE one task'),
      t('选中相关图片，打开「制作助手」，问一个具体问题。确认要改了，就回到当前 Codex 对话发出制作要求，做完从「文件与下载」找产物。','Select the relevant image and open Assistant to ask one question. Approve the production task in the current Codex conversation, then find saved work in Files & downloads.'),
      t('打开制作助手','Open assistant'),()=>assistant.click()]
  ]) {
    const item=make('li','');
    item.append(make('h3','',title),make('p','',body),
      action(label,'sheet',()=>leaveGuide(go)));
    guideSteps.append(item);
  }
  const toolDetails=make('details','fm-guide-tools');
  const toolStatus=make('ul','');
  toolStatus.setAttribute('aria-live','polite');
  toolDetails.append(make('summary','',t('本机制作工具','Local production tools')),toolStatus);
  toolDetails.addEventListener('toggle',async ()=>{
    if(!toolDetails.open || toolStatus.children.length)return;
    toolStatus.append(make('li','',t('正在读取本机检测结果…','Reading local tool detection…')));
    const url=new URL(import.meta.url);
    url.pathname=url.pathname.replace('workspace-moodboard-chrome.js','Local-Tools.json');
    try {
      const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(3000)});
      if(!response.ok)throw Error();
      const tools=await response.json();
      toolStatus.replaceChildren(...tools.map(({name,status}) => make('li','',name+' · '+
        (status==='detected' ? t('已找到程序，项目运行待验','Found on this machine. Project run unverified.')
          : t('未找到程序','Executable not found')))));
    } catch {
      toolStatus.replaceChildren(make('li','',t('当前画板还没有检测结果。重新打开项目可刷新。','Tool detection is unavailable. Reopen the project to refresh it.')));
    }
  });
  function showGuide() {
    if(guide.open)return;
    sawGuide=true;
    try {localStorage.setItem(guideKey,'seen');} catch {}
    guide.showModal();
    guideClose.focus({preventScroll:true});
  }
  function showGuideOnce() {
    if(!sawGuide && !sheet.hidden && !document.querySelector('dialog[open]'))showGuide();
  }
  guide.append(make('h2','',guideTitle),guideSteps,toolDetails,guideClose);
  document.body.append(guide);
  headerActions.append(addReference,assistant,guideTrigger);
  ribbon.append(brand,toggle,trail,editor,headerActions,appearance);
  const boards=make('section','fm-boards'), objects=make('section','fm-objects');
  const libraryTitle=make('h2','',t('项目画板','Project boards'));
  const elementsTitle=make('h2','',t('画板元素','Board elements'));
  const count=make('small','fm-count');
  elementsTitle.append(count);
  const list=make('div','fm-object-list');
  const outlines=make('details','fm-outline-drawer');
  const outlineLabel=make('summary','',t('画板目录','Board directory'));
  boards.append(libraryTitle,tabs);objects.append(elementsTitle,list);
  outlines.append(outlineLabel,boards,objects);
  side.append(outlines);
  sheet.prepend(ribbon,side);
  for(const [btn,name,label] of [[add,'add',t('添加素材','Add material')],[linksButton,'link',t('连线','Connect')],[details,'sheet',t('查看设计原文','View design source')]]) {
    btn.replaceChildren(icon(name),make('span','',label));
    btn.setAttribute('aria-label',label);btn.title=label;
  }
  toolbar.setAttribute('aria-label',t('画板工具','Board tools'));
  const tools=make('div','fm-arcade-tools');
  const openNames=action(t('原始自由画布','Full free canvas'),'canvas',openCanvas);
  tools.append(linksButton,details,openNames);
  sheet.append(tools);
  function selectPhoto(card){
    if(!card)return;
    world.querySelector('.fm-photo[aria-pressed=true]')?.setAttribute('aria-pressed','false');
    card.setAttribute('aria-pressed','true');
    selectedId=card.dataset.key;
    projectStatus.textContent=card.title;
  }
  world.addEventListener('forge:select-photo',event=>selectPhoto(event.target));
  const cover=make('dialog','fm-cover');
  cover.setAttribute('aria-label',t('项目封面','Project cover'));
  const coverHead=make('header','fm-cover-header'),coverBrand=make('strong','fm-cover-brand','FORGE');
  coverBrand.prepend(icon('studio'));
  const back=action(t('返回工作台','Back to workspace'),'canvas',()=>cover.close());
  coverHead.append(coverBrand,back);
  const coverSurface=make('div','fm-cover-surface'),binder=make('aside','fm-cover-binder');
  const binderTitle=make('h2','',t('项目目录','Project outline')),coverSteps=make('nav','');
  binder.append(binderTitle,coverSteps);
  const spread=make('div','fm-spread'),copy=make('section','fm-cover-copy');
  const title=make('h1',''),currentStep=make('p','fm-cover-stage'),brief=make('p','fm-cover-brief');
  const enter=action(t('打开美术画布','Open art board'),'board',()=>cover.close());
  enter.classList.add('fm-cover-enter');
  const figure=make('figure','fm-cover-figure'),coverImage=make('img',''),caption=make('figcaption','');
  const artFrame=make('div','fm-cover-art-frame');artFrame.append(coverImage);figure.append(artFrame,caption);
  const plates=make('nav','fm-cover-plates');plates.setAttribute('aria-label',t('本画板图像','Images on this board'));
  const artwork=make('section','fm-cover-artwork');artwork.append(figure,plates);
  const entryActions=make('nav','fm-cover-actions');
  entryActions.setAttribute('aria-label',t('项目工具','Project tools'));
  const write=action(t('写设计说明','Edit design document'),'sheet',()=>{cover.close();openEditor();});
  const browse=action(t('查项目资产','Browse assets'),'palette',()=>{cover.close();dispatch('forge:open-codex',{all:true});});
  entryActions.append(enter,write,browse);
  copy.append(title,currentStep,brief,entryActions,binder);
  spread.append(artwork,copy);coverSurface.append(spread);cover.append(coverHead,coverSurface);
  document.body.append(cover);
  // Keep actions beside the actual image. The board keeps its pan and zoom while the proof is open.
  const proof=make('dialog','fm-proof'),proofHead=make('header',''),proofTitle=make('strong','');
  const finish=action(t('返回画板','Back to board'),'board',()=>proof.close());
  proofHead.append(proofTitle,finish);
  const proofPlate=make('div','fm-proof-plate');
  proof.append(proofHead,proofPlate);document.body.append(proof);
  let inspected,overlayFrame;
  const nearby=make('div','fm-nearby');
  nearby.hidden=true;nearby.setAttribute('role','group');nearby.setAttribute('aria-label',t('图像操作','Image actions'));
  function openProof(){
    const img=inspected?.querySelector('img');
    if(!img || proof.open)return;
    proofTitle.textContent=img.alt;
    const full=img.cloneNode(false);full.removeAttribute('style');
    proofPlate.replaceChildren(full);
    const notes=inspected.querySelector('.forge-image-marks');if(notes)proofPlate.append(notes.cloneNode(true));
    proof.showModal();finish.focus({preventScroll:true});
  }
  const inspect=action(t('看原图','View image'),'photo',openProof);
  const relatives=action(t('对象关系','Object relationships'),'link',()=>{
    if(inspected)dispatch('forge:open-relations',{id:inspected.dataset.key});
  });
  nearby.append(inspect,relatives);sheet.append(nearby);
  function placeControls(){
    cancelAnimationFrame(overlayFrame);
    if(sheet.hidden || !inspected?.isConnected){nearby.hidden=true;return;}
    const rect=inspected.getBoundingClientRect(),area=world.parentElement.getBoundingClientRect();
    const right=Math.min(rect.right,area.right),left=Math.max(rect.left,area.left),top=Math.max(rect.top,area.top);
    nearby.hidden=right-left<100 || rect.bottom-top<50;
    if(nearby.hidden)return;
    nearby.style.left=Math.max(left,right-nearby.offsetWidth-5)+'px';nearby.style.top=top+5+'px';
  }
  function inspectAt(event){
    const card=event.target.closest?.('.fm-photo');
    if(!card || !world.contains(card))return;
    inspected=card;placeControls();
  }
  function clearNearby(event){
    const next=event.relatedTarget;
    if(proof.open || (next instanceof Node && (inspected?.contains(next) || nearby.contains(next))))return;
    nearby.hidden=true;
  }
  world.addEventListener('pointerover',inspectAt);
  world.addEventListener('focusin',inspectAt);
  world.addEventListener('pointerout',clearNearby);world.addEventListener('focusout',clearNearby);
  nearby.addEventListener('pointerleave',clearNearby);nearby.addEventListener('focusout',clearNearby);
  world.addEventListener('keydown',event=>{
    if(event.code!=='Space' || !event.target.closest('.fm-photo'))return;
    event.preventDefault();event.stopImmediatePropagation();inspectAt(event);openProof();
  },true);
  proof.addEventListener('close',()=>{inspected?.focus({preventScroll:true});});
  new MutationObserver(()=>{
    if(!nearby.hidden){cancelAnimationFrame(overlayFrame);overlayFrame=requestAnimationFrame(placeControls);}
  }).observe(world,{attributes:true,attributeFilter:['style'],subtree:true,childList:true});
  window.addEventListener('resize',()=>{if(!nearby.hidden)placeControls();});
  let wantsCover=location.hash==='#cover';
  const reduced=()=>document.documentElement.dataset.forgeMotion==='reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let flight,plateTransition;
  function moveArt(source,target,host){
    if(reduced() || !source?.width || !source.height || !target?.animate)return;
    const to=target.getBoundingClientRect();
    if(!to.width || !to.height)return;
    const sprite=artFrame.cloneNode(true);
    sprite.className='fm-art-flight';sprite.setAttribute('aria-hidden','true');
    Object.assign(sprite.style,{left:to.left+'px',top:to.top+'px',width:to.width+'px',height:to.height+'px'});
    const elements=[target];
    if(target.tagName==='IMG'){
      const marks=target.parentElement.querySelector('.forge-image-marks');
      if(marks)elements.push(marks);
    }
    const original=elements.map(el=>el.style.visibility);
    for(const el of elements)el.style.visibility='hidden';
    host.append(sprite);
    const from='translate('+(source.left-to.left)+'px,'+(source.top-to.top)+'px) scale('+(source.width/to.width)+','+(source.height/to.height)+')';
    const animation=sprite.animate([{transform:from},{transform:'none'}],{duration:380,easing:'cubic-bezier(.23,.79,.22,1)'});
    const cleanup=()=>{elements.forEach((el,i)=>{el.style.visibility=original[i];});sprite.remove();if(flight===cancel)flight=null;};
    const cancel=()=>{animation.oncancel=null;animation.cancel();cleanup();};
    animation.onfinish=animation.oncancel=cleanup;
    flight=cancel;
  }
  function showCover(animate=true){
    if(cover.open || sheet.hidden)return;
    flight?.();
    appearance.open=false;
    const stage=tabs.querySelector('[aria-current]');
    const main=world.querySelector('.fm-feature img') || world.querySelector('.fm-photo img');
    const task=world.querySelector('.fm-action');
    coverSteps.replaceChildren(...Array.from(tabs.children,button=>{
      const go=action(button.title?.split('\n')[0] || button.textContent,'board',()=>{
        button.click();returnBox=null;cover.close();
      });
      if(button===stage)go.setAttribute('aria-current','step');
      return go;
    }));
    title.textContent=subject.textContent;
    currentStep.textContent=stage?.querySelector('strong')?.textContent || stage?.textContent || '';
    brief.textContent=Array.from(task?.children || [],n=>n.textContent).join('\n');
    figure.hidden=!main;
    const photos=[...world.querySelectorAll('.fm-photo img')];
    const samples=[...new Map([main,...photos].filter(Boolean).map(photo=>[photo.src,photo])).values()].slice(0,5);
    plates.hidden=samples.length<2;plates.replaceChildren();
    const display=photo=>{
      artFrame.querySelector('.forge-image-marks')?.remove();
      coverImage.src=photo.src;coverImage.alt=photo.alt;caption.textContent=photo.alt;
      const marks=photo.parentElement.querySelector('.forge-image-marks');
      if(marks)artFrame.append(marks.cloneNode(true));
      for(const [index,button] of [...plates.children].entries())button.setAttribute('aria-pressed',String(samples[index].src===photo.src));
    };
    for(const photo of samples){
      const button=make('button','');button.type='button';button.title=photo.alt;button.setAttribute('aria-label',photo.alt);
      const preview=make('img','');preview.alt='';preview.src=photo.src;button.append(preview);
      button.onclick=()=>{
        if(coverImage.src===photo.src)return;
        flight?.();plateTransition?.();
        const previous=artFrame.cloneNode(true);
        display(photo);
        if(reduced() || !previous.animate)return;
        previous.className='fm-old-plate';previous.setAttribute('aria-hidden','true');
        artFrame.append(previous);
        const move=previous.animate([{clipPath:'inset(0 0 0 0)'},{clipPath:'inset(0 0 0 100%)'}],{duration:230,easing:'ease-out'});
        const finish=()=>{previous.remove();if(plateTransition===cancel)plateTransition=null;};
        const cancel=()=>{move.oncancel=null;move.cancel();finish();};
        move.oncancel=move.onfinish=finish;plateTransition=cancel;
      };
      plates.append(button);
    }
    if(main)display(main);
    const source=main?.getBoundingClientRect();
    cover.showModal();enter.focus({preventScroll:true});
    if(animate && main)moveArt(source,artFrame,cover);
    if(location.hash!=='#cover')history.replaceState(history.state,'','#cover');
  }
  let returnBox;
  const rememberBox=()=>{plateTransition?.();flight?.();returnBox=artFrame.getBoundingClientRect();};
  cover.addEventListener('cancel',rememberBox);
  coverHead.addEventListener('click',rememberBox,true);enter.addEventListener('click',rememberBox,true);
  cover.addEventListener('close',()=>{
    const source=returnBox;returnBox=null;
    const target=[...world.querySelectorAll('.fm-photo img')].find(img=>img.src===coverImage.src);
    plateTransition?.();flight?.();
    if(!cover.open && location.hash==='#cover')history.replaceState(history.state,'','#project');
    if(target && target.src===coverImage.src)moveArt(source,target,sheet);
    queueMicrotask(showGuideOnce);
  });
  window.addEventListener('hashchange',()=>{
    if(location.hash==='#project' && cover.open)cover.close();
    if(location.hash==='#cover'){wantsCover=true;requestAnimationFrame(()=>{if(!sheet.hidden){wantsCover=false;showCover();}});}
  });
  tabs.addEventListener('click',dismissDrawer);
  return function update() {
    for(const btn of tabs.children) {
      if(btn.querySelector('.fm-icon'))continue;
      const [name,caption]=(btn.title || btn.textContent).split('\n');
      const labels=make('span','fm-stage-label');
      labels.append(make('strong','',name));
      if(caption)labels.append(make('small','',caption));
      btn.replaceChildren(icon('board'),labels);
    }
    const cards=[...world.querySelectorAll('button.mood-card')].filter(card=>!card.classList.contains('fm-palette'));
    const selection=cards.find(card=>card.dataset.key===selectedId && card.classList.contains('fm-photo')) || world.querySelector('.fm-feature');
    if(selection)selectPhoto(selection);
    else{selectedId=null;projectStatus.textContent=t('选择一项制作资料','Choose a project item');}
    count.textContent=String(cards.length);
    list.replaceChildren();
    for(const card of cards) {
      const thumb=card.querySelector('img');
      const row=action(card.title,thumb?'photo':'sheet',()=>{dismissDrawer();card.click();});
      if(thumb) {
        const img=make('img','');img.src=thumb.src;img.alt='';img.loading='lazy';
        row.firstChild.replaceWith(img);
      }
      list.append(row);
    }
    if(wantsCover){wantsCover=false;queueMicrotask(()=>showCover(false));}
    else if(!sawGuide)requestAnimationFrame(showGuideOnce);
  };
  function dismissDrawer() {
    sheet.classList.remove('fm-library-open');
    toggle.setAttribute('aria-expanded','false');
  }
}
