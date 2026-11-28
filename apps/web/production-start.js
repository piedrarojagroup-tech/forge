(() => {
  'use strict';
  const storageKey = 'forge-production-start-v1';
  const inputIds = { idea:'startIdea', goal:'startGoal', camera:'startCamera', look:'startLook', check:'startCheck', sources:'startSources' };
  const stepButtons = document.querySelectorAll('[data-start-step]');
  const panels = document.querySelectorAll('[data-start-panel]');
  let draft = { ...productionBrief.blank };
  let confirmed = null;
  let stage = 'idea';
  let startingCard = false;

  const notice = text => { $('startStatus').textContent = text; };
  try {
    const record = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (record) {
      draft = productionBrief.normalize(record.draft);
      if (record.confirmed?.brief && !productionBrief.missing(record.confirmed.brief).length) {
        confirmed = { brief: productionBrief.normalize(record.confirmed.brief), source: record.confirmed.source || null };
      }
      stage = record.stage;
    }
  } catch { notice('上次的草案无法读取。你可以从这里开始一份新草案。'); }

  const hasIdea = () => Boolean(draft.idea.trim() && productionBrief.deliverables[draft.type]);
  const matchesConfirmation = () => confirmed && productionBrief.signature(draft) === productionBrief.signature(confirmed.brief);
  function persist() {
    try { localStorage.setItem(storageKey, JSON.stringify({ draft, confirmed, stage })); return true; }
    catch { notice('浏览器当前无法保存。制作方向保留在这个页面里。'); return false; }
  }

  for (const [value, label] of Object.entries(productionBrief.cameras)) $('startCamera').append(new Option(label,value));
  for (const [key, definition] of Object.entries(productionBrief.deliverables)) {
    const button = textEl('button',definition.label,'quiet');
    button.type = 'button';
    button.dataset.startType = key;
    button.onclick = () => {
      draft.type = key;
      if (key !== 'level') draft.kit = '';
      render();
      persist();
    };
    $('startTypes').append(button);
  }
  for (const [field,id] of Object.entries(inputIds)) {
    $(id).oninput = () => {
      draft[field] = $(id).value;
      renderButtons();
      persist();
    };
  }

  function setInputs() {
    for (const [field,id] of Object.entries(inputIds)) $(id).value = draft[field];
  }

  function renderButtons() {
    const missing = productionBrief.missing(draft);
    $('startNext').disabled = !hasIdea();
    $('startConfirm').disabled = Boolean(missing.length);
    $('startRestore').hidden = !confirmed || matchesConfirmation();
    $('startConfirmHelp').textContent = missing.length ? '还需要定一下 ' + missing.join('、') :
      '对齐后再确认。改变目标、视角或验收方式时，会重新核对素材表。';
    $('startTypeHelp').textContent = productionBrief.deliverables[draft.type]?.hint || '选第一件作品的范围。后面可以再调整。';
    for (const button of $('startTypes').children) {
      const active = button.dataset.startType === draft.type;
      button.classList.toggle('primary',active);
      button.setAttribute('aria-pressed', String(active));
    }
    stepButtons.forEach(button => {
      const value = button.dataset.startStep;
      button.disabled = value === 'brief' ? !hasIdea() : value === 'plan' ? !matchesConfirmation() : false;
      button.classList.toggle('primary',value === stage);
      button.setAttribute('aria-pressed', String(value === stage));
    });
  }

  function planRow(title, cells, id) {
    const row = document.createElement('tr');
    const heading = textEl('th',title);
    heading.scope = 'row';
    if (id) heading.append(textEl('small',id));
    row.append(heading);
    for (const [label,value] of cells) {
      const cell = textEl('td',value);
      cell.dataset.label = label;
      row.append(cell);
    }
    return row;
  }

  function renderPlacements(scenes) {
    $('startPlacementDetails').hidden = !scenes.length;
    $('startPlacements').replaceChildren(...scenes.map(scene => {
      const section = document.createElement('section');
      const list = document.createElement('ul');
      list.append(...scene.entries.map(item => textEl('li',
        item.name + ' · ' + item.id + ' · (' + [item.x,item.y,item.z].map(n => n.toFixed(2)).join(', ') + ') · ' + item.angle + '°')));
      section.append(textEl('h3',scene.name),list);
      return section;
    }));
  }

  function renderPlan() {
    const brief = confirmed.brief;
    const plan = productionBrief.buildPlan(brief, courtyardReuse);
    $('startConfirmed').textContent = productionBrief.sourceText(brief);
    $('startExplanation').textContent = plan.explanation;
    $('startScope').replaceChildren(...plan.scope.map(metric => {
      const item = document.createElement('div');
      item.append(textEl('dt',metric.label),textEl('dd',metric.value));
      return item;
    }));
    $('startImageRows').replaceChildren(...plan.images.map((image,index) => planRow(
      (index+1) + '. ' + image.title, [['镜头',image.view],['怎么出图',image.compose],['验收',image.check]]
    )));
    $('startPlanInstruction').textContent = plan.instruction;
    $('startAssetRows').replaceChildren(...plan.items.map(asset => planRow(
      asset.name, [['用什么',asset.source],['怎么做',asset.make],['复用与验收',asset.reuse + ' ' + asset.check]],asset.id
    )));
    $('startLayoutRows').replaceChildren(...plan.layout.map(item => planRow(
      item.step, [['首版',item.a],['对照版',item.b],['验证',item.check]]
    )));
    renderPlacements(plan.placements);
    $('startKit').hidden = brief.kit !== 'courtyard';
    $('startToDesign').hidden = brief.kit !== 'courtyard';
    $('startToCard').disabled = startingCard;
  }

  function render() {
    if (stage === 'plan' && !matchesConfirmation()) stage = 'brief';
    if (stage === 'brief' && !hasIdea()) stage = 'idea';
    if (!['idea','brief','plan'].includes(stage)) stage = 'idea';
    panels.forEach(panel => { panel.hidden = panel.dataset.startPanel !== stage; });
    renderButtons();
    if (stage === 'plan') renderPlan();
  }

  function go(next) {
    stage = next;
    render();
    persist();
  }

  stepButtons.forEach(button => { button.onclick = () => go(button.dataset.startStep); });
  $('startNext').onclick = () => go('brief');
  $('startSample').onclick = () => {
    draft = { ...productionBrief.sample };
    setInputs();
    notice('灰线庭院已经填为示范草案。确认前可以按自己的方向修改。');
    go('brief');
  };
  $('startTalk').onclick = () => {
    if (!$('idea').value.trim() && !state.selected && draft.idea.trim()) $('idea').value = draft.idea;
    switchView('explore');
    $('idea').focus();
  };
  $('startConfirm').onclick = () => {
    if (!hasIdea() || productionBrief.missing(draft).length) return;
    if (!matchesConfirmation()) confirmed = { brief: productionBrief.normalize(draft), source: null };
    notice('方向已确认。可以继续看素材和试做。');
    go('plan');
  };
  $('startRevise').onclick = () => go('brief');
  $('startRestore').onclick = () => {
    draft = { ...confirmed.brief };
    setInputs();
    go('plan');
  };
  $('startToDesign').onclick = () => switchView('design');
  $('startToCard').onclick = async () => {
    if (startingCard || state.busy || !matchesConfirmation()) return;
    if (state.cardDirty) { notice('制作卡里已有未保存的编辑。先处理那份草稿，再带入这里的方向。'); return; }
    startingCard = true;
    render();
    const record = confirmed;
    try {
      const brief = record.brief;
      if (!record.source) {
        const { intake } = await api('/api/intakes',{ idea:productionBrief.sourceText(brief) });
        record.source = intake.id;
        state.intakes = [intake, ...state.intakes.filter(item => item.id !== intake.id)];
        persist();
        renderMaterials();
      }
      if (state.cardDirty || confirmed !== record || !matchesConfirmation()) {
        notice('制作方向或制作卡在准备期间发生了变化。请回到当前版本后再带入。');
        return;
      }
      const plan = productionBrief.buildPlan(brief,courtyardReuse);
      renderCard(null);
      $('cardSource').value = record.source;
      $('intent').value = brief.idea;
      $('playerValue').value = brief.goal;
      $('gddText').value = [
        '视角 · ' + productionBrief.cameras[brief.camera], '画面 · ' + brief.look,
        '已有素材 · ' + (brief.sources || '待盘点'),
        '首轮建议 · ' + plan.scope.map(item => item.label + ' ' + item.value).join(' / '),
        ...plan.images.map(item => '图件 · ' + item.title + ' · ' + item.view + ' · ' + item.compose),
        ...plan.items.map(item => '素材 · ' + item.name + ' · ' + item.make + ' ' + item.reuse),
        ...plan.layout.map(item => '配置 · ' + item.step + ' · 首版 ' + item.a + ' · 对照版 ' + item.b)
      ].join('\n');
      $('acceptance').value = [...new Set([brief.check, ...[...plan.images, ...plan.items, ...plan.layout].map(item => item.check)])].join('\n');
      state.cardDirty = true;
      renderImpactPreview();
      switchView('production');
      notices('已关联确认的制作方向，并填入素材做法、复用方式和验收。可审查后保存草稿。');
    } catch (error) { notice('制作卡准备未完成。' + error.message); }
    finally { startingCard = false; render(); }
  };

  setInputs();
  render();
})();
