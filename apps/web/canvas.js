(() => {
  const root = $('view-canvas');
  const viewport = $('canvasViewport');
  const nodes = $('canvasNodes');
  const input = $('canvasInput');
  const fileInput = $('canvasFileInput');
  const menu = $('canvasMenu');
  const { fields, labels, empty, trail, direction, draftText } = forgeCanvasModel;
  const cardWidth = 322;
  const view = { x: 0, y: 0, scale: 1 };
  const imageURLs = new Map();
  let board = empty();
  let savedRevision = 0;
  let pendingSave = Promise.resolve();
  let selected = null;
  let editing = null;
  let aiRequest = null;
  let aiRunning = false;
  let ready = false;
  let uploading = false;
  let movement = null;
  let swallowClick = false;
  let attachedBounds = null;
  let saveFailed = false;

  const getNode = id => board.nodes.find(node => node.id === id);
  const nodeEl = id => id ? $(`canvas-node-${id}`) : null;
  const latest = () => getNode(board.active);
  const target = () => getNode(selected) || latest();
  const status = (message = '', error = false) => {
    $('canvasStatus').textContent = message;
    $('canvasStatus').classList.toggle('is-error', error);
  };

  let studio;
  function save() {
    const snapshot = structuredClone(board);
    pendingSave = pendingSave.then(async () => {
      const saved = await window.forgeBrowserStore.saveCanvas(snapshot, savedRevision);
      savedRevision = saved.revision;
      saveFailed = false;
      studio?.saved();
    }).catch(error => { saveFailed = true; status(error.message, true); studio?.saved(error.message); });
  }

  function nodeHeight(node) {
    if (!node) return 0;
    return nodeEl(node.id)?.offsetHeight || ({ note: 105, answer: 98, question: 176, draft: 216, asset: 265, check: 155, ai: 175 })[node.kind] || 140;
  }

  function add(kind, text, parent, options = {}) {
    if (board.nodes.length >= 500) throw new Error('画布已有 500 个节点。请先导出项目。');
    const column = cardWidth + 60;
    let x = parent?.x ?? 0;
    let y = parent?.y ?? 0;
    if (parent) {
      if (kind === 'answer' && parent.kind === 'question') {
        const branching = board.nodes.some(node => node.parent === parent.id && node.kind === 'answer');
        const lead = getNode(parent.parent);
        x += branching ? column : -column;
        const pairedHeight = lead?.y === parent.y ? nodeHeight(lead) : 0;
        y += Math.max(nodeHeight(parent), pairedHeight) + 42;
      } else if (['question', 'draft', 'asset', 'check', 'ai'].includes(kind)) {
        x += column;
      } else {
        y += nodeHeight(parent) + 42;
      }
    }
    const data = {
      id: crypto.randomUUID(), parent: parent?.id || null, kind, text: text.slice(0, 12000),
      x, y, ...options
    };
    if (options.x === undefined) {
      const margin = 30;
      const height = nodeHeight(data);
      for (;;) {
        const conflicts = board.nodes.filter(node => Math.abs(node.x - data.x) < cardWidth + margin &&
          node.y < data.y + height + margin && node.y + nodeHeight(node) + margin > data.y);
        if (!conflicts.length) break;
        data.y = Math.max(...conflicts.map(node => node.y + nodeHeight(node) + margin));
      }
    }
    board.nodes.push(data);
    return data;
  }

  function next(parent) {
    const progress = direction(board, parent?.id);
    if (progress.drafted) return parent;
    const key = Object.keys(fields).find(field => !progress.answers[field]);
    if (key) return add('question', fields[key].question, parent, { field: key });
    return add('draft', draftText(board, parent.id), parent);
  }

  function check(parent) {
    const progress = direction(board, parent?.id);
    const missing = Object.entries(fields).filter(([key]) => !progress.answers[key]).map(([, field]) => field.label);
    const branchIds = new Set(trail(board, parent?.id).map(node => node.id));
    const hasReference = board.nodes.some(node => node.kind === 'asset' && (node.parent === null || branchIds.has(node.id) || branchIds.has(node.parent)));
    const lines = [];
    if (missing.length) lines.push('待定 · ' + missing.join('、'));
    if (!hasReference) lines.push('参考图 · 可加一张草图，标出想保留的地方。');
    lines.push('试玩 · 写下玩家开场做的第一个动作，以及怎样判断它值得做下去。');
    return add('check', lines.join('\n\n'), parent);
  }

  function finish(node, keepDraft = false) {
    if (!node) return;
    board.active = node.id;
    selected = null;
    if (!keepDraft) input.value = '';
    render();
    focusNode(node);
    save();
  }

  function send(text, parent = target()) {
    const message = text.trim();
    if (!ready || !message) return;
    if (board.nodes.length > 498) return status('画布节点即将用满。请先导出项目。', true);
    status();
    const answered = parent?.kind === 'question';
    const node = add(answered ? 'answer' : 'note', message, parent, answered ? { field: parent.field } : {});
    const continuation = next(node);
    finish(continuation);
    input.focus({ preventScroll: true });
  }

  function getBranchParent(node) {
    if (node.kind !== 'asset') return node;
    return getNode(node.parent) || latest();
  }

  function drawEdges() {
    const svg = $('canvasEdges');
    svg.replaceChildren();
    const edges = board.nodes.filter(node => node.parent).map(node => [node.parent, node.id, false]);
    for (const [a, b] of board.links || []) edges.push([a, b, true]);
    for (const [from, to, linked] of edges) {
      const node = getNode(to);
      const parent = getNode(from);
      const source = nodeEl(from);
      const destination = nodeEl(node.id);
      if (!parent || !source || !destination) continue;
      const horizontal = Math.abs(node.x - parent.x) > cardWidth + 25;
      const right = node.x > parent.x;
      const x1 = parent.x + (horizontal ? (right ? cardWidth : 0) : cardWidth / 2);
      const y1 = parent.y + (horizontal ? source.offsetHeight / 2 : source.offsetHeight);
      const x2 = node.x + (horizontal ? (right ? 0 : cardWidth) : cardWidth / 2);
      const y2 = node.y + (horizontal ? destination.offsetHeight / 2 : 0);
      const offset = horizontal ? Math.max(38, Math.abs(x2 - x1) * .55) * (right ? 1 : -1) : Math.max(35, Math.abs(y2 - y1) * .52);
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', horizontal
        ? `M ${x1} ${y1} C ${x1 + offset} ${y1}, ${x2 - offset} ${y2}, ${x2} ${y2}`
        : `M ${x1} ${y1} C ${x1} ${y1 + offset}, ${x2} ${y2 - offset}, ${x2} ${y2}`);
      if (linked || node.kind === 'asset') path.setAttribute('class', linked ? 'entity-link' : 'reference');
      svg.append(path);
    }
  }

  function changeView() {
    $('canvasWorld').style.transform = `translate(${view.x}px,${view.y}px) scale(${view.scale})`;
    viewport.style.backgroundPosition = `${view.x}px ${view.y}px`;
    viewport.style.backgroundSize = `${24 * view.scale}px ${24 * view.scale}px`;
    $('canvasFit').textContent = Math.round(view.scale * 100) + '%';
  }

  function focusNode(node) {
    if (!node || !viewport.clientWidth) return;
    if (view.scale < .58) view.scale = viewport.clientWidth < 520 ? .78 : .9;
    const parent = getNode(node.parent);
    const pair = parent?.y === node.y && (Math.abs(node.x - parent.x) + cardWidth) * view.scale < viewport.clientWidth - 60;
    const center = pair ? (node.x + parent.x + cardWidth) / 2 : node.x + cardWidth / 2;
    const height = Math.max(nodeHeight(node), pair ? nodeHeight(parent) : 0);
    view.x = viewport.clientWidth / 2 - center * view.scale;
    view.y = Math.max(16, (viewport.clientHeight - 155 - height * view.scale) / 2) - node.y * view.scale;
    changeView();
  }

  function zoom(scale, x, y) {
    const nextScale = Math.max(.09, Math.min(2.25, scale));
    view.x = x - (x - view.x) / view.scale * nextScale;
    view.y = y - (y - view.y) / view.scale * nextScale;
    view.scale = nextScale;
    changeView();
  }

  function fit() {
    if (!board.nodes.length) return zoom(1, viewport.clientWidth / 2, viewport.clientHeight / 2);
    const left = Math.min(...board.nodes.map(node => node.x));
    const right = Math.max(...board.nodes.map(node => node.x + cardWidth));
    const top = Math.min(...board.nodes.map(node => node.y));
    const bottom = Math.max(...board.nodes.map(node => node.y + nodeHeight(node)));
    const height = Math.max(100, viewport.clientHeight - 140);
    view.scale = Math.max(.03, Math.min(1, (viewport.clientWidth - 60) / (right - left), (height - 36) / (bottom - top)));
    view.x = (viewport.clientWidth - (left + right) * view.scale) / 2;
    view.y = (height - (top + bottom) * view.scale) / 2;
    changeView();
  }

  async function renderImage(element, assetId) {
    const image = document.createElement('img');
    image.alt = '参考图';
    image.onload = drawEdges;
    try {
      if (!imageURLs.has(assetId)) {
        imageURLs.set(assetId, (async () => {
          const blob = fileMode ? await window.forgeBrowserStore.image(assetId) : await fetch('/api/image?id=' + encodeURIComponent(assetId), {
            headers: { 'x-forge-session': token }
          }).then(response => {
            if (!response.ok) throw new Error('图片无法读取');
            return response.blob();
          });
          return URL.createObjectURL(blob);
        })().catch(error => {
          imageURLs.delete(assetId);
          throw error;
        }));
      }
      image.src = await imageURLs.get(assetId);
      element.prepend(image);
    } catch {
      element.prepend(textEl('p', '图片无法读取', 'muted'));
    }
  }

  function renderFiles() {
    const list = $('canvasFiles');
    const assets = board.nodes.filter(node => node.kind === 'asset');
    list.replaceChildren();
    for (const asset of assets) {
      const button = textEl('button', asset.text);
      button.type = 'button';
      button.onclick = () => {
        menu.open = false;
        select(asset);
        focusNode(asset);
      };
      list.append(button);
    }
    if (!assets.length) list.append(textEl('p', '还没有添加参考图。'));
  }

  function updateComposer() {
    const parent = target();
    const reply = $('canvasReplyTo');
    reply.hidden = !selected;
    if (selected && parent) {
      reply.replaceChildren(textEl('span', '接在 ' + (fields[parent.field]?.label || labels[parent.kind]) + ' 后面 '));
      const clear = textEl('button', '×');
      clear.type = 'button';
      clear.setAttribute('aria-label', '回到最新节点');
      clear.onclick = () => {
        selected = null;
        render();
        focusNode(latest());
        input.focus();
      };
      reply.append(clear);
    }
    input.placeholder = parent?.kind === 'question' ? '选一个方向，或者说你的想法…' : parent ? '继续聊，或者从一个旧节点展开…' : '说说你想做的游戏…';
    $('canvasCheck').hidden = !parent;
    $('canvasAI').hidden = !parent || !canDiscuss();
    $('canvasAI').disabled = aiRunning;
    $('canvasConnect').hidden = fileMode;
    $('canvasConnect').textContent = canDiscuss() ? '账号设置' : '连接 ChatGPT';
    $('canvasExport').hidden = !fileMode && !board.nodes.length;
    $('canvasExport').textContent = fileMode ? '导出项目' : '导出路线板';
    $('canvasImport').hidden = !fileMode;
    $('canvasSend').disabled = !ready;
    $('canvasExplore').disabled = !ready;
    $('canvasAttach').disabled = !ready || uploading;
  }

  function select(node) {
    selected = node.id;
    for (const element of nodes.children) element.classList.toggle('is-selected', element.id === 'canvas-node-' + node.id);
    updateComposer();
  }

  function render() {
    nodes.replaceChildren();
    $('canvasEmpty').hidden = board.nodes.length > 0;
    for (const node of board.nodes) {
      const article = textEl('article', '', 'canvas-node');
      article.id = 'canvas-node-' + node.id;
      article.dataset.kind = node.kind;
      article.tabIndex = 0;
      article.setAttribute('aria-label', fields[node.field]?.label || labels[node.kind]);
      article.style.left = node.x + 'px';
      article.style.top = node.y + 'px';
      article.classList.toggle('is-selected', (selected || board.active) === node.id);
      article.onclick = () => { if (!swallowClick) select(node); };
      article.onkeydown = event => {
        if (event.target === article && event.key === 'Enter') {
          select(node);
          edit(node);
        }
      };
      article.onfocus = () => { if (!article.matches(':hover') && document.activeElement === article) focusNode(node); };
      const heading = textEl('div', '', 'canvas-node-head');
      const title = node.kind === 'question' ? fields[node.field].label : labels[node.kind];
      heading.append(textEl('span', title + (node.stale ? ' · 来源已修改' : '')));
      heading.onpointerdown = event => {
        if (!event.target.closest('button')) startMovement(event, node);
      };
      if (node.kind !== 'question') {
        const editButton = textEl('button', '编辑');
        editButton.type = 'button';
        editButton.setAttribute('aria-label', '编辑' + title);
        editButton.onclick = event => { event.stopPropagation(); edit(node); };
        heading.append(editButton);
      }
      const relate = textEl('button', '关联');
      relate.type = 'button';
      relate.setAttribute('aria-label', '关联' + node.text.slice(0, 50));
      relate.onclick = event => { event.stopPropagation(); studio.link(node); };
      heading.append(relate);
      const content = textEl('div', '', 'canvas-node-body');
      content.append(textEl('p', node.text));
      studio?.decorate(content, node);
      if (node.kind === 'asset') renderImage(content, node.assetId);
      if (node.kind === 'question') {
        const options = textEl('div', '', 'canvas-node-options');
        const chosen = board.nodes.filter(child => child.parent === node.id && child.kind === 'answer');
        for (const choice of fields[node.field].choices) {
          const button = textEl('button', choice);
          button.type = 'button';
          const previous = chosen.find(answer => answer.text === choice);
          button.setAttribute('aria-pressed', String(Boolean(previous)));
          button.onclick = event => {
            event.stopPropagation();
            if (previous) {
              select(previous);
              focusNode(previous);
            } else send(choice, node);
          };
          options.append(button);
        }
        content.append(options);
      }
      article.append(heading, content);
      nodes.append(article);
    }
    drawEdges();
    studio?.refresh();
    renderFiles();
    updateComposer();
  }

  function edit(node) {
    if (studio.edit(node)) return;
    if (node.kind === 'question') return input.focus();
    editing = node.id;
    $('canvasEditLabel').textContent = '编辑' + labels[node.kind];
    $('canvasEditText').value = node.text;
    $('canvasEdit').showModal();
    $('canvasEditText').focus();
  }

  $('canvasEditForm').onsubmit = event => {
    event.preventDefault();
    const node = getNode(editing);
    const value = $('canvasEditText').value.trim();
    if (!node || !value) return;
    if (node.text !== value) {
      node.text = value;
      node.edited = true;
      node.stale = false;
      if (['note', 'answer', 'draft'].includes(node.kind)) {
        for (const child of board.nodes) {
          if (!trail(board, child.parent).some(ancestor => ancestor.id === node.id)) continue;
          if (child.kind === 'draft' && !child.edited) child.text = draftText(board, child.parent);
          else if (['draft', 'ai', 'check'].includes(child.kind)) child.stale = true;
        }
      }
      save();
    }
    $('canvasEdit').close();
    selected = node.id;
    render();
    nodeEl(node.id)?.focus({ preventScroll: true });
  };
  $('canvasCancelEdit').onclick = () => $('canvasEdit').close();

  function startMovement(event, node) {
    if (event.button !== 0) return;
    movement = { id: event.pointerId, node, x: event.clientX, y: event.clientY, startX: node?.x ?? view.x, startY: node?.y ?? view.y, moved: false };
    viewport.setPointerCapture(event.pointerId);
  }
  viewport.onpointerdown = event => {
    if (!event.target.closest('.canvas-node, button')) startMovement(event);
  };
  viewport.onpointermove = event => {
    if (movement?.id !== event.pointerId) return;
    const { node, x, y, startX, startY } = movement;
    const dx = event.clientX - x;
    const dy = event.clientY - y;
    if (!movement.moved && Math.hypot(dx, dy) < 4) return;
    movement.moved = true;
    viewport.classList.add('is-moving');
    if (node) {
      const coordinate = value => Math.max(-1000000, Math.min(1000000, Math.round(value)));
      node.x = coordinate(startX + dx / view.scale);
      node.y = coordinate(startY + dy / view.scale);
      nodeEl(node.id).style.left = node.x + 'px';
      nodeEl(node.id).style.top = node.y + 'px';
      drawEdges();
    } else {
      view.x = startX + dx;
      view.y = startY + dy;
      changeView();
    }
  };
  function endMovement(event) {
    if (movement?.id !== event.pointerId) return;
    if (movement.moved) {
      swallowClick = true;
      setTimeout(() => { swallowClick = false; }, 0);
      if (movement.node) save();
    } else if (movement.node) select(movement.node);
    viewport.classList.remove('is-moving');
    movement = null;
  }
  viewport.onpointerup = endMovement;
  viewport.onpointercancel = endMovement;
  viewport.onlostpointercapture = endMovement;
  viewport.addEventListener('wheel', event => {
    if (event.target.closest('.canvas-node-body p') && !event.ctrlKey && !event.metaKey) {
      const paragraph = event.target.closest('p');
      if (paragraph.scrollHeight > paragraph.clientHeight) return;
    }
    event.preventDefault();
    const box = viewport.getBoundingClientRect();
    zoom(view.scale * Math.exp(-event.deltaY * .0016), event.clientX - box.left, event.clientY - box.top);
  }, { passive: false });
  $('canvasRecent').onclick = () => {
    selected = null;
    render();
    focusNode(latest());
  };
  $('canvasFit').onclick = fit;
  $('canvasZoomIn').onclick = () => zoom(view.scale * 1.2, viewport.clientWidth / 2, viewport.clientHeight / 2);
  $('canvasZoomOut').onclick = () => zoom(view.scale / 1.2, viewport.clientWidth / 2, viewport.clientHeight / 2);
  viewport.addEventListener('dblclick', event => {
    const article = event.target.closest('.canvas-node');
    if (article && !event.target.closest('button')) edit(getNode(article.id.slice('canvas-node-'.length)));
  });

  function imageData(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('图片无法读取'));
      reader.readAsDataURL(file);
    });
  }

  async function attach(files, point) {
    if (!ready || !files.length || uploading) return;
    if (board.nodes.length + files.length + Number(!board.active) > 500) return status('画布节点即将用满。请先导出项目。', true);
    const types = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
    if (files.some(file => !types[file.type] || !file.size || file.size > 15 * 1024 * 1024)) {
      return status('请选择不超过 15 MB 的 PNG、JPEG 或 WebP 图片。', true);
    }
    const parent = target();
    uploading = true;
    updateComposer();
    let last;
    let failure;
    try {
      for (const [index, file] of files.entries()) {
        const image = { name: file.name.replace(/\.[^.]+$/, '').slice(0, 120) + '.' + types[file.type], data: await imageData(file) };
        const { intake } = await api('/api/intakes', { idea: '', image });
        const position = point ? { x: point.x + index * 36, y: point.y + index * 75 } : {};
        last = add('asset', file.name || image.name, parent, { assetId: intake.id, ...position });
        if (!board.active) {
          const question = next(last);
          board.active = question.id;
        }
      }
    } catch (error) {
      failure = error.message;
    } finally {
      uploading = false;
      if (last) {
        render();
        focusNode(parent ? last : latest());
        save();
        refresh().catch(error => status(error.message, true));
      } else updateComposer();
      status(failure || '参考图已保存到画布。', Boolean(failure));
    }
  }

  root.addEventListener('dragover', event => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    viewport.classList.add('is-drop');
  });
  root.addEventListener('dragleave', event => {
    if (!root.contains(event.relatedTarget)) viewport.classList.remove('is-drop');
  });
  root.addEventListener('drop', event => {
    event.preventDefault();
    viewport.classList.remove('is-drop');
    const { left, top } = viewport.getBoundingClientRect();
    const point = viewport.contains(event.target) ? { x: (event.clientX - left - view.x) / view.scale, y: (event.clientY - top - view.y) / view.scale } : null;
    attach([...event.dataTransfer.files], point);
  });
  input.onpaste = event => {
    const files = [...event.clipboardData.files];
    if (files.length) {
      event.preventDefault();
      attach(files);
    }
  };
  $('canvasAttach').onclick = $('canvasAddFile').onclick = () => { menu.open = false; fileInput.click(); };
  fileInput.onchange = () => { attach([...fileInput.files]); fileInput.value = ''; };
  $('canvasExplore').onclick = () => finish(next(null));
  $('canvasCheck').onclick = () => {
    if (board.nodes.length >= 500) return status('画布已有 500 个节点。请先导出项目。', true);
    finish(check(target()), true);
  };
  $('canvasLocalCheck').onclick = () => {
    const request = input.value.trim();
    if (!request) { input.focus(); return status('写一句你想检查什么。'); }
    if (board.nodes.length >= 500) return status('画布已有 500 个节点。请先导出项目。', true);
    const parent = target();
    const objects = board.nodes.map(node => ({...node, name: node.title || node.text?.split('\n')[0]}));
    const edges = board.nodes.filter(node => node.parent).map(node => ({from:node.parent,to:node.id}));
    const report = inspectProjectTask({request,targetId:parent?.id,objects,edges,locale:'zh-Hans'});
    if (report.requiresCodex) return status(report.pending);
    const note = [report.title+' · '+report.name,request,...report.evidence,report.nextLabel+' · '+report.guidance,report.pending].join('\n');
    finish(add('note', note, parent));
    status('本机检查已加入画布。');
  };
  $('canvasComposer').onsubmit = event => {
    event.preventDefault();
    const parent = target();
    send(input.value, parent ? getBranchParent(parent) : null);
  };
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      $('canvasComposer').requestSubmit();
    }
  };

  $('canvasAI').onclick = async () => {
    if (!canDiscuss() || aiRunning) return;
    if (board.nodes.length > 498) return status('画布节点即将用满。请先导出项目。', true);
    const parent = target();
    if (!parent) return;
    const question = input.value.trim();
    const lines = trail(board, parent.id).filter(node => node.kind !== 'asset').map(node => labels[node.kind] + '：' + node.text).join('\n\n');
    const text = (lines ? lines.slice(-8500) + '\n\n' : '') + '本轮想讨论：' + (question || '请指出一个能推进当前设计的具体问题，并给两个可以考虑的方向。').slice(0, 3000);
    aiRunning = true;
    updateComposer();
    status('正在整理发送内容…');
    try {
      const { intake } = await api('/api/intakes', { idea: text });
      const context = await api('/api/context?id=' + encodeURIComponent(intake.id));
      aiRequest = { id: intake.id, parent, question };
      $('canvasAIContext').textContent = context.text;
      $('canvasAIReview').showModal();
      status();
    } catch (error) {
      status(error.message, true);
    } finally {
      aiRunning = false;
      updateComposer();
    }
  };
  $('canvasAICancel').onclick = () => $('canvasAIReview').close();
  $('canvasAIForm').onsubmit = async event => {
    event.preventDefault();
    if (!aiRequest || aiRunning) return;
    const { id, question, parent } = aiRequest;
    aiRequest = null;
    $('canvasAIReview').close();
    aiRunning = true;
    updateComposer();
    status('等待 ChatGPT 回复…');
    try {
      const { intake } = await api('/api/analyze', { id });
      if (!intake.analysis?.text) throw new Error('ChatGPT 没有返回可加入画布的文字。');
      if (board.nodes.length > 498) throw new Error('画布已满。可在项目资料中查阅此次回复。');
      const questionNode = question ? add('note', question, parent) : parent;
      finish(add('ai', intake.analysis.text, questionNode), input.value.trim() !== question);
      status();
      refresh().catch(error => status(error.message, true));
    } catch (error) {
      status(error.message, true);
    } finally {
      aiRunning = false;
      updateComposer();
    }
  };
  $('emptyAddReference').onclick = () => $('canvasAddFile').click();
  $('canvasConnect').onclick = () => { menu.open = false; switchView('explore'); $('mobileConnect').focus(); };
  $('canvasExport').onclick = async () => {
    menu.open = false;
    await pendingSave;
    if (fileMode && !saveFailed) return $('exportProject').click();
    if (fileMode) {
      try {
        const bundle = await window.forgeBrowserStore.export();
        download(bundle, 'FORGE-project-recovery.json', { ...board, revision: savedRevision });
        status('已导出这次编辑的备份。原有项目未被覆盖。');
      } catch (error) {
        status(error.message, true);
      }
      return;
    }
    download(board, 'FORGE-canvas.json');
    status('已导出路线板。图片原件仍在项目资料。');
  };
  function download(data, filename, canvas) {
    const contents = canvas ? { ...data, canvas } : data;

    const blob = new Blob([JSON.stringify(contents, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('canvasImport').onclick = () => { menu.open = false; $('importProject').click(); };
  root.addEventListener('click', event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  const refreshControls = onAccountChange;
  onAccountChange = () => { refreshControls(); updateComposer(); };

  async function load() {
    ready = false;
    updateComposer();
    try {
      await pendingSave;
      board = await window.forgeBrowserStore.loadCanvas() || empty();
      selected = null;
      savedRevision = board.revision;
      saveFailed = false;
      ready = true;
      render();
      focusNode(latest());
    } catch (error) {
      status('无法打开本地画布：' + error.message, true);
    }
  }
  document.addEventListener('forge-project-imported', load);
  document.addEventListener('forge-view-change', event => {
    if (event.detail === 'canvas') requestAnimationFrame(() => {
      drawEdges();
      if (!attachedBounds || attachedBounds !== viewport.clientWidth) focusNode(target());
      attachedBounds = viewport.clientWidth;
    });
  });
  studio = forgeCanvasStudio({ board: () => board, ready: () => ready, target, getNode, add, save, render, focusNode,
    select, renderImage, upload: () => fileInput.click(), status, labels });
  load();
})();
