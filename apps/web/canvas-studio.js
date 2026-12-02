// The portable studio edits the existing creative canvas and its stable node IDs.
function forgeCanvasStudio(api) {
  const entityKinds = ['location', 'character', 'event'];
  const editableKinds = new Set([...entityKinds, 'palette', 'memo', 'task']);
  const groups = ['task', ...entityKinds, 'asset', 'palette', 'memo', 'note', 'draft', 'answer', 'check', 'question', 'ai'];
  const editor = $('studioEditor');
  const addDialog = $('studioAdd');
  const linkDialog = $('studioRelate');
  let currentId = null;
  let previewId = null;
  let editingId = null;
  let newKind = null;
  let linkId = null;
  let chosenLinks = new Set();

  function button(label, action) {
    const element = textEl('button', label);
    element.type = 'button';
    element.onclick = action;
    return element;
  }
  function label(node) { return api.labels[node.kind]; }
  function relevant(node, includeMentions = true) {
    const linked = new Set();
    for (const [a, b] of api.board().links || []) {
      if (a === node.id) linked.add(b);
      if (b === node.id) linked.add(a);
    }
    if (includeMentions) {
      const body = node.body || '';
      for (const other of api.board().nodes) {
        if (entityKinds.includes(other.kind) && other.id !== node.id && body.includes(other.text)) linked.add(other.id);
      }
    }
    return linked;
  }
  function swatches(colors) {
    const strip = textEl('div', '', 'studio-swatches');
    for (const color of colors) {
      const item = textEl('div', '', 'studio-swatch');
      const chip = document.createElement('i');
      chip.style.background = color;
      item.append(chip, textEl('small', color.toUpperCase()));
      strip.append(item);
    }
    return strip;
  }
  function decorate(container, node) {
    if (node.kind === 'palette') container.append(swatches(node.colors));
    if (node.body) container.append(textEl('p', node.body, 'studio-excerpt'));
  }
  function showMedia(container, node) {
    container.replaceChildren();
    if (node.kind === 'asset') api.renderImage(container, node.assetId);
    if (node.kind === 'palette') container.append(swatches(node.colors));
  }
  function readCard(node) {
    const peek = $('studioPeek');
    previewId = node?.id || null;
    peek.hidden = !node;
    peek.replaceChildren();
    if (!node) return;
    const head = textEl('header', '');
    const close = button('×', () => readCard(null));
    close.setAttribute('aria-label', '关闭资料预览');
    head.append(textEl('span', label(node)), close);
    const media = textEl('div', '');
    showMedia(media, node);
    peek.append(head, textEl('h3', node.text), media, textEl('p', node.body || ''));
  }
  function drawContext() {
    const node = api.getNode(currentId);
    const links = $('studioLinks');
    links.replaceChildren();
    $('studioAddLink').disabled = !node;
    if (!node) { readCard(null); return; }
    const ids = relevant(node);
    for (const kind of groups) {
      const matches = api.board().nodes.filter(item => item.kind === kind && ids.has(item.id));
      if (!matches.length) continue;
      links.append(textEl('h3', api.labels[kind] + ' · ' + matches.length));
      for (const item of matches) links.append(button(item.text, () => readCard(item)));
    }
    if (!ids.size) links.append(textEl('p', '在正文中提到地点、角色或事件名，或点 ＋ 关联参考资料。', 'studio-hint'));
    readCard(ids.has(previewId) ? api.getNode(previewId) : null);
  }
  function drawTree() {
    const tree = $('studioTree');
    tree.replaceChildren();
    const query = $('studioFilter').value.toLowerCase().trim();
    for (const kind of groups) {
      const entries = api.board().nodes.filter(node => node.kind === kind && node.text.toLowerCase().includes(query));
      if (!entries.length) continue;
      tree.append(textEl('h3', api.labels[kind]));
      for (const node of entries) {
        const entry = button(node.text, () => openEditor(node));
        entry.setAttribute('aria-current', String(node.id === currentId));
        tree.append(entry);
      }
    }
  }
  function refresh() {
    if (editor.hidden) return;
    const node = api.getNode(currentId);
    $('studioPage').hidden = !node;
    $('studioPaperEmpty').hidden = Boolean(node);
    if (node) {
      $('studioKind').textContent = label(node);
      $('studioTitle').textContent = node.text;
      if ($('studioBody').value !== (node.body || '')) $('studioBody').value = node.body || '';
      showMedia($('studioPageMedia'), node);
    }
    drawTree();
    drawContext();
  }
  function openEditor(node) {
    currentId = node?.id || null;
    previewId = null;
    editor.hidden = false;
    $('view-canvas').classList.add('studio-editing');
    $('studioBoardMode').setAttribute('aria-pressed', 'false');
    $('studioEditorMode').setAttribute('aria-pressed', 'true');
    $('studioSaved').textContent = '';
    refresh();
  }
  function openBoard() {
    editor.hidden = true;
    $('view-canvas').classList.remove('studio-editing');
    $('studioBoardMode').setAttribute('aria-pressed', 'true');
    $('studioEditorMode').setAttribute('aria-pressed', 'false');
    api.render();
    const active = api.getNode(currentId);
    if (active) { api.select(active); api.focusNode(active); }
  }
  function addColor(value) {
    const row = textEl('div', '', 'studio-color-editor');
    const input = document.createElement('input');
    input.type = 'color';
    input.value = value;
    input.setAttribute('aria-label', '选择颜色');
    const hex = document.createElement('input');
    hex.type = 'text';
    hex.pattern = '#[0-9a-fA-F]{6}';
    hex.required = true;
    hex.value = value;
    hex.setAttribute('aria-label', 'HEX 色值');
    input.oninput = () => { hex.value = input.value.toUpperCase(); };
    hex.oninput = () => { if (hex.validity.valid) input.value = hex.value; };
    const remove = button('×', () => { if ($('studioSwatches').children.length > 1) row.remove(); });
    remove.setAttribute('aria-label', '移除颜色');
    row.append(input, hex, remove);
    $('studioSwatches').append(row);
  }
  function form(kind, node = null) {
    if (!api.ready()) return;
    newKind = kind;
    editingId = node?.id || null;
    const entity = kind === 'entity' || entityKinds.includes(kind);
    $('studioFormTitle').textContent = (node ? '编辑' : '添加') + (entity ? '游戏设定' : api.labels[kind]);
    $('studioTypeLabel').hidden = !entity;
    $('studioType').value = entityKinds.includes(kind) ? kind : 'location';
    $('studioName').value = node?.text || '';
    $('studioNote').value = node?.body || '';
    $('studioColors').hidden = kind !== 'palette';
    $('studioSwatches').replaceChildren();
    if (kind === 'palette') for (const color of node?.colors || ['#756287', '#B99B78', '#52655D']) addColor(color);
    addDialog.showModal();
    $('studioName').focus();
  }
  $('studioAddColor').onclick = () => { if ($('studioSwatches').children.length < 12) addColor('#858585'); };
  $('studioCancel').onclick = () => addDialog.close();
  $('studioAddForm').onsubmit = event => {
    event.preventDefault();
    const text = $('studioName').value.trim();
    if (!text) return $('studioName').focus();
    const kind = $('studioTypeLabel').hidden ? newKind : $('studioType').value;
    const options = { body: $('studioNote').value.trim() };
    if (kind === 'palette') options.colors = Array.from($('studioSwatches').querySelectorAll('input[type="color"]'), input => input.value.toUpperCase());
    try {
      let node = api.getNode(editingId);
      if (node) Object.assign(node, options, {text, kind});
      else node = api.add(kind, text, null, options);
      api.board().active = node.id;
      api.render(); api.select(node); api.focusNode(node); api.save();
      addDialog.close();
      if (kind === 'task' || !editor.hidden) openEditor(node);
    } catch (error) { $('studioName').setCustomValidity(error.message); $('studioName').reportValidity(); }
  };
  $('studioName').oninput = () => $('studioName').setCustomValidity('');
  function drawOptions() {
    const options = $('studioLinkOptions');
    options.replaceChildren();
    const query = $('studioLinkSearch').value.trim().toLowerCase();
    for (const node of api.board().nodes) {
      if (node.id === linkId || !node.text.toLowerCase().includes(query)) continue;
      const row = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox'; box.checked = chosenLinks.has(node.id);
      box.onchange = () => { if (box.checked) chosenLinks.add(node.id); else chosenLinks.delete(node.id); };
      row.append(box, textEl('span', label(node)), document.createTextNode(node.text));
      options.append(row);
    }
    if (!options.children.length) options.append(textEl('p', '没有其他匹配的对象。'));
  }
  function link(node) {
    if (!node) return;
    linkId = node.id;
    chosenLinks = relevant(node, false);
    $('studioRelateTitle').textContent = '关联到「' + node.text.slice(0,60) + '」';
    $('studioLinkSearch').value = '';
    drawOptions();
    linkDialog.showModal();
  }
  $('studioLinkSearch').oninput = drawOptions;
  $('studioCancelLinks').onclick = () => linkDialog.close();
  linkDialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    const links = (api.board().links || []).filter(pair => !pair.includes(linkId));
    for (const id of chosenLinks) links.push([linkId, id]);
    if (links.length > 10000) { $('studioRelateTitle').textContent = '画布已达到 10,000 条关联上限'; return; }
    api.board().links = links;
    linkDialog.close(); api.render(); api.save();
  };
  for (const tool of $('studioRail').querySelectorAll('button')) tool.onclick = () => tool.dataset.tool === 'asset' ? api.upload() : form(tool.dataset.tool);
  $('studioEditorMode').onclick = () => openEditor(api.getNode(currentId) || api.target());
  $('studioBoardMode').onclick = openBoard;
  $('studioNew').onclick = $('studioFirstDoc').onclick = () => form('task');
  $('studioAddLink').onclick = () => link(api.getNode(currentId));
  $('studioFilter').oninput = drawTree;
  $('studioBody').oninput = () => {
    const node = api.getNode(currentId);
    if (!node) return;
    node.body = $('studioBody').value;
    $('studioSaved').textContent = '保存中…';
    drawContext(); api.save();
  };
  return { refresh, decorate, link, edit(node) {
    if (!editableKinds.has(node.kind)) return false;
    if (node.kind === 'task') openEditor(node); else form(node.kind, node);
    return true;
  }, saved(error) {
    if (!editor.hidden) $('studioSaved').textContent = error || '已保存';
  } };
}
