(() => {
  'use strict';
  const root = $('view-design');
  const local = { revision: 0, title: '原案', layout: designReview.original };
  const thread = [];
  const editFields = new Map();
  let history = [local];
  let pending = null;
  let showPending = false;
  let working = false;
  let ready = false;
  let database;

  function store() {
    database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('forge-design-workbench-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('designs');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return database;
  }

  async function readHistory(append) {
    const db = await store();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('designs', append ? 'readwrite' : 'readonly');
      const rows = tx.objectStore('designs');
      const request = rows.get('ash-courtyard');
      let revisions;
      let failure;
      tx.oncomplete = () => resolve(revisions);
      tx.onabort = () => reject(failure || tx.error);
      request.onsuccess = () => {
        const saved = request.result || [];
        revisions = [local, ...saved];
        if (!append) return;
        if (revisions.at(-1).revision !== append.expected) {
          failure = new Error('另一个窗口保存了新版本。已刷新，请重新比较当前版再保存。');
          tx.abort();
          return;
        }
        revisions.push(append.record);
        rows.put(revisions.slice(1), 'ash-courtyard');
      };
    });
  }

  const current = () => history.at(-1);
  const notice = text => { $('designStatus').textContent = text; };
  const option = (value, text) => new Option(text, value);

  for (const [key, field] of Object.entries(designReview.fields)) {
    const label = textEl('label', field.label);
    const select = document.createElement('select');
    select.setAttribute('aria-label', field.label);
    select.append(...Object.entries(field.values).map(([value, text]) => option(value, text)));
    select.onchange = () => {
      const layout = { ...(pending?.layout || current().layout), [key]: select.value };
      preview({ title: '手动调整', layout, check: '从原来的机位比较空间和线索，再检查两条路仍能走通。' });
    };
    label.append(select);
    $('designEdits').append(label);
    editFields.set(key, select);
  }

  function versionName(record) {
    return record.revision ? 'v' + record.revision + ' · ' + record.title : '原案';
  }

  function changeList(layout) {
    return designReview.changes(current().layout, layout);
  }

  function updateLayout() {
    const saved = current();
    $('designVersion').textContent = '灰线庭院 · ' + versionName(saved);
    $('designHistory').replaceChildren(...[...history].reverse().map(record => option(record.revision, versionName(record))));
    $('designHistory').value = String(pending?.sourceRevision ?? saved.revision);
    $('designCompareCurrent').classList.toggle('primary', !showPending);
    $('designCompareDraft').classList.toggle('primary', showPending);
    $('designCompareCurrent').setAttribute('aria-pressed', String(!showPending));
    $('designCompareDraft').setAttribute('aria-pressed', String(showPending));
    $('designCompareDraft').disabled = !pending;
    $('designDiscard').disabled = !pending || working;
    $('designSave').disabled = !pending || working || !ready || changeList(pending.layout).length === 0;
    $('designCard').disabled = !saved.revision || working;
    $('designHistory').disabled = working;
    for (const [key, select] of editFields) {
      select.value = (pending?.layout || saved.layout)[key];
      select.disabled = working;
    }
    const diff = pending ? changeList(pending.layout) : [];
    $('designDiff').replaceChildren(...diff.map(item => textEl('li', item.label + ' · ' + item.before + ' → ' + item.after)));
    if (pending && !diff.length) $('designDiff').append(textEl('li', '这个方案和现行版的空间设置相同。'));
    const layout = showPending && pending ? pending.layout : saved.layout;
    root.dataset.previewLayout = JSON.stringify(layout);
    root.dispatchEvent(new CustomEvent('forge:design-preview', { detail: layout }));
    updateAdvisor();
  }

  function preview(idea) {
    pending = idea;
    showPending = true;
    $('designConsent').checked = false;
    notice('正在预览「' + idea.title + '」。可切回现行版，用同一机位比较。');
    updateLayout();
  }

  function clearPreview(message) {
    pending = null;
    showPending = false;
    $('designConsent').checked = false;
    notice(message);
    updateLayout();
  }

  function savePreview() {
    const idea = pending;
    if (working || !ready || !idea || !changeList(idea.layout).length) return;
    working = true;
    const expected = current().revision;
    const record = {
      revision: expected + 1, title: idea.title, layout: idea.layout,
      reason: idea.reason || '', check: idea.check || '',
      previous: expected, restoredFrom: idea.sourceRevision ?? null
    };
    updateLayout();
    readHistory({ expected, record }).then(saved => {
      history = saved;
      $('designOptions').replaceChildren();
      clearPreview('已保存 ' + versionName(record) + '。此前的版本仍可预览和恢复。');
    }).catch(async error => {
      try { history = await readHistory(); } catch { /* retain the visible state if storage is also unavailable */ }
      notice('保存未完成。' + error.message);
    }).finally(() => { working = false; updateLayout(); });
  }

  function outgoing() {
    return {
      message: $('designMessage').value.trim(),
      current: current().layout,
      preview: pending?.layout || null,
      recent: thread.slice(-4)
    };
  }

  function updateAdvisor() {
    const connected = canDiscuss();
    const context = outgoing();
    $('designLocalAsk').disabled = working;
    $('designMessage').disabled = working;
    $('designSendDetails').hidden = !connected;
    $('designModelAsk').disabled = working || !connected || !$('designConsent').checked || context.message.length < 2;
    $('designModelStatus').textContent = connected ? '模型讨论使用下方确认过的文字和布局。' :
      '本地方案可直接试。自由讨论在本地服务完成 ChatGPT 授权后可用。';
    $('designSendContext').textContent = JSON.stringify({
      ...context, recent: context.recent.map(turn => ({ role: turn.role === '创作者' ? turn.role : '顾问', text: turn.text.slice(0, 700) }))
    }, null, 2);
  }

  function addTurn(role, text, contextText = text) {
    const bubble = textEl('div', '', role === '创作者' ? 'bubble creator' : 'bubble');
    bubble.append(textEl('span', role, 'speaker'), textEl('div', text));
    $('designThread').append(bubble);
    $('designThread').scrollTop = $('designThread').scrollHeight;
    thread.push({ role, text: contextText });
  }

  function showAdvice(message, advice, source) {
    addTurn('创作者', message);
    const recap = advice.options.map((idea, index) => (index + 1) + '. ' + idea.title + ' ' + JSON.stringify(idea.layout));
    addTurn(source, advice.reply, [advice.reply, ...recap].join('\n'));
    const box = $('designOptions');
    box.replaceChildren();
    advice.options.forEach(idea => {
      const article = textEl('article', '', 'design-proposal');
      const button = textEl('button', '在图上预览', 'quiet small');
      button.type = 'button';
      button.setAttribute('aria-label', '预览：' + idea.title);
      button.onclick = () => preview(idea);
      article.append(textEl('h3', idea.title), textEl('p', idea.reason),
        textEl('p', '取舍 · ' + idea.tradeoff, 'muted'),
        textEl('p', '怎么检查 · ' + idea.check, 'muted'), button);
      box.append(article);
    });
    $('designMessage').value = '';
    $('designConsent').checked = false;
    updateAdvisor();
  }

  async function ask(useModel) {
    const context = outgoing();
    if (working) return;
    if (context.message.length < 2) { notice('说一下你想改变哪一段，或者希望玩家感觉到什么。'); $('designMessage').focus(); return; }
    if (!useModel) {
      const basis = context.preview || context.current;
      showAdvice(context.message, designReview.localAdvice(context.message, basis), '本地设计建议');
      return;
    }
    if (!canDiscuss() || !$('designConsent').checked) return;
    working = true;
    updateLayout();
    notice('正在读取 ChatGPT 的设计建议…');
    try {
      const result = await api('/api/design-review', { ...context, consent: true });
      showAdvice(context.message, result.advice, 'ChatGPT');
      notice('模型建议已返回。选中一项就能试摆。');
    } catch (error) {
      notice('讨论未完成。' + error.message);
    } finally {
      $('designConsent').checked = false;
      working = false;
      updateLayout();
    }
  }

  $('designCompareCurrent').onclick = () => { showPending = false; updateLayout(); };
  $('designCompareDraft').onclick = () => { showPending = true; updateLayout(); };
  $('designDiscard').onclick = () => clearPreview('已回到现行版。');
  $('designSave').onclick = savePreview;
  $('designHistory').onchange = () => {
    const record = history.find(item => item.revision === Number($('designHistory').value));
    if (!record || record.revision === current().revision) clearPreview('正在查看现行版。');
    else preview({ ...record, title: '恢复' + versionName(record), sourceRevision: record.revision });
  };
  $('designLocalAsk').onclick = () => ask(false);
  $('designModelAsk').onclick = () => ask(true);
  $('designConsent').onchange = updateAdvisor;
  $('designMessage').oninput = () => { $('designConsent').checked = false; updateAdvisor(); };
  onAccountChange = updateAdvisor;

  $('designCard').onclick = () => {
    if (state.cardDirty) { notice('制作卡有尚未保存的改动。先处理当前草稿，再带入设计版本。'); return; }
    const version = current();
    renderCard(null);
    $('cardSource').value = '';
    $('intent').value = '灰线庭院 · ' + versionName(version) + '\n' +
      Object.entries(designReview.fields).map(([key, field]) => field.label + '：' + field.values[version.layout[key]]).join('\n');
    $('playerValue').value = version.reason || '让玩家能根据环境线索判断走中庭还是走外廊。';
    $('gddText').value = '两条主路线在同一门台汇合。先用白盒检验视线、通路和小队尺度。';
    $('acceptance').value = version.check || '从前庭及调查机位复查线索与路线可读性。';
    state.cardDirty = true;
    renderImpactPreview();
    switchView('production');
    notices('已带入现行设计版本。选择关联创作资料后可以保存制作卡草稿。');
  };

  updateLayout();
  readHistory().then(saved => {
    history = saved;
    $('designConsent').checked = false;
    ready = true;
    updateLayout();
  }).catch(error => notice('本地版本无法读取。' + error.message));
})();
