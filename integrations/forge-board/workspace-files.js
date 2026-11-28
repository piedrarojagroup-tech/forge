const text = {
  'zh-Hans': {
    categories:{brief:'创意简报',references:'参考素材',level:'关卡与地形','assets-2d':'2D 设计','assets-3d':'3D 资产',engine:'引擎交付',demo:'可玩 Demo',documents:'文档与提案',canvas:'画布',media:'媒体文件'},
    states:{saved:'已保存',missing:'文件缺失'},latest:'最新版本',older:'历史版本',localOnly:'仅暂存在浏览器的媒体，需先导出并登记，才会出现在这里。',
    title:'文件与下载', close:'返回画布', root:'项目文件夹', download:'下载', refresh:'刷新',
    empty:'当前项目还没有登记文件。', error:'文件清单暂时无法读取。请刷新重试。', loading:'正在读取文件清单…'
  },
  en: {
    categories:{brief:'Creative brief',references:'References',level:'Level design','assets-2d':'2D design','assets-3d':'3D assets',engine:'Engine handoff',demo:'Playable demo',documents:'Documents & pitch',canvas:'Canvas',media:'Media files'},
    states:{saved:'Saved',missing:'File missing'},latest:'Latest version',older:'Earlier version',localOnly:'Export and register browser-only media to include it in this file list.',
    title:'Files & downloads', close:'Back to canvas', root:'Project folder', download:'Download', refresh:'Refresh',
    empty:'This project has no registered files yet.', error:'The file index could not be loaded. Refresh to retry.', loading:'Loading files…'
  }
};

export function fileDownloadUrl(candidate, pageUrl) {
  if (!candidate || typeof candidate !== 'string') return null;
  const page = new URL(pageUrl);
  const project = page.searchParams.get('project');
  const thread = page.searchParams.get('threadId');
  if (!project || !thread || candidate.includes('#') || candidate.includes('\\')) return null;
  const match = /^(?:\/assets\/)?([^/?#]+)(?:\?([^#]*))?$/.exec(candidate);
  if (!match) return null;
  let filename;
  try { filename = decodeURIComponent(match[1]); } catch { return null; }
  if (filename === '.' || filename === '..' || /[\\/:%\u0000-\u001f]/u.test(filename)) return null;
  if (match[2] !== undefined) {
    const incoming = new URLSearchParams(match[2]);
    if (incoming.size !== 2 || incoming.get('project') !== project || incoming.get('threadId') !== thread) return null;
  }
  const target = new URL('/assets/' + encodeURIComponent(filename), page.origin);
  target.searchParams.set('project',project);
  target.searchParams.set('threadId',thread);
  return target.href;
}

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function renderFiles(container, snapshot, copy, pageUrl) {
  const fragment = document.createDocumentFragment();
  fragment.append(element('h3',copy.root), element('code',snapshot.libraryPath,'ff-path'));
  if (!snapshot.files.length) fragment.append(element('p',copy.empty));
  const groups = new Map();
  for (const file of snapshot.files) {
    if (!groups.has(file.category)) groups.set(file.category,[]);
    groups.get(file.category).push(file);
  }
  for (const [category, files] of groups) {
    const section = element('section');
    section.append(element('h3',(copy.categories[category] || category) + ' · ' + files.length));
    for (const file of files) {
      const item = element('article');
      const head = element('div',null,'ff-head');
      head.append(element('strong',file.name));
      const href = file.status === 'missing' ? null : fileDownloadUrl(file.url,pageUrl);
      if (href) {
        const link = element('a',copy.download);
        link.href = href;
        link.download = file.path.split(/[\\/]/).pop();
        head.append(link);
      }
      item.append(head,element('code',file.path,'ff-path'));
      const labels = [copy.states[file.status] || file.status];
      if (typeof file.latest === 'boolean') labels.push(file.latest ? copy.latest : copy.older);
      item.append(element('small',labels.filter(Boolean).join(' · ')));
      section.append(item);
    }
    fragment.append(section);
  }
  fragment.append(element('p',copy.localOnly));
  container.replaceChildren(fragment);
}

export function mountFileIndex(settings, pageUrl) {
  const page = new URL(pageUrl);
  if (page.searchParams.get('threadId') !== settings.thread || document.querySelector('.forge-files-trigger')) return;
  const boundUrl = new URL(settings.filesUrl,page);
  if (boundUrl.origin !== page.origin || boundUrl.searchParams.get('project') !== page.searchParams.get('project') ||
      boundUrl.searchParams.get('threadId') !== settings.thread) return;
  const copy = text[document.documentElement.dataset.forgeLocale] || text.en;
  const button = element('button',copy.title,'forge-files-trigger');
  button.type = 'button';
  button.setAttribute('aria-haspopup','dialog');
  button.setAttribute('aria-controls','forge-files-dialog');
  const dialog = element('dialog');
  dialog.id = 'forge-files-dialog';
  dialog.setAttribute('aria-labelledby','forge-files-title');
  const head = element('header');
  const title = element('h2',copy.title);
  title.id = 'forge-files-title';
  const refresh = element('button',copy.refresh);
  const close = element('button',copy.close);
  head.append(title,refresh,close);
  const status = element('p',null,'ff-message');
  status.setAttribute('role','status');
  const list = element('div',null,'ff-list');
  dialog.append(head,status,list);
  document.body.append(button,dialog);

  let active;
  async function load() {
    active?.abort();
    const request = new AbortController();
    active = request;
    status.textContent = copy.loading;
    try {
      const response = await fetch(boundUrl,{cache:'no-store',signal:request.signal});
      if (!response.ok) throw new Error('Unavailable');
      const snapshot = await response.json();
      if (snapshot.boardId !== settings.board || snapshot.threadId !== settings.thread ||
          typeof snapshot.libraryPath !== 'string' || !Array.isArray(snapshot.files)) throw new Error('Invalid file index');
      if (!request.signal.aborted) {
        renderFiles(list,snapshot,copy,page.href);
        status.textContent = '';
      }
    } catch {
      if (!request.signal.aborted) {
        list.replaceChildren();
        status.textContent = copy.error;
      }
    }
  }
  button.addEventListener('click',()=>{dialog.showModal();close.focus();load();});
  close.addEventListener('click',()=>dialog.close());
  refresh.addEventListener('click',load);
  dialog.addEventListener('close',()=>{active?.abort();button.focus({preventScroll:true});});
  dialog.addEventListener('click',event=>{if (event.target===dialog) dialog.close();});
  dialog.addEventListener('keydown',event=>event.stopPropagation());
}

if (typeof document !== 'undefined') {
  const script = document.querySelector('script[data-files-url][data-thread][data-board]');
  if (script) mountFileIndex(script.dataset, location.href);
}
