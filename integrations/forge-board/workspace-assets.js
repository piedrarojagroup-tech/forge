// Read-only view of the agent's projection for the current canvas thread.
const labels = {
  'zh-Hans': {
    button:'总结资产清单', title:'资产清单', close:'返回画布', reusable:'可复用', focus:'值得重点设计',
    undecided:'待判断', proposed:'提案', confirmed:'已确认', verified:'已验证',
    candidate:'候选素材', adapt:'改造使用', adopt:'直接采用', license:'许可', licensePending:'许可待核',
    uses:'用途', source:'查看讨论依据', loading:'正在读取清单…', empty:'这段讨论还没有具体的资产。讨论到场景、道具或交互时，清单会在这里更新。',
    groupEmpty:'暂无条目', failure:'暂时无法读取最新清单，正在重试。'
  },
  en: {
    button:'Summarize assets', title:'Asset list', close:'Back to canvas', reusable:'Reusable', focus:'Design priorities',
    undecided:'To assess', proposed:'Proposed', confirmed:'Confirmed', verified:'Verified',
    candidate:'Library candidate', adapt:'Adapt for use', adopt:'Use directly', license:'License', licensePending:'License unverified',
    uses:'Uses', source:'Discussion evidence', loading:'Loading assets…', empty:'No assets have come up yet. This list updates as the discussion identifies locations, props and interactions.',
    groupEmpty:'No items yet', failure:'Could not refresh the asset list. Retrying…'
  }
};

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function sourceLink(text, address) {
  if (!URL.canParse(address)) return element('span', text);
  const url = new URL(address);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return element('span', text);
  const link = element('a', text);
  link.href = url.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

const budgetLabels = {
  'zh-Hans': {
    title:'Demo 制作预算', combined:'备选路线合并估算', baseline:'共用部分', scope:'当前范围', personal:'你亲自做',
    routes:'比较路线', additional:'比共用部分新增', work:'查看具体工作', refs:'参考与关键词', none:'暂无',
    kinds:{character:'角色',location:'场景',module:'地编模块',prop:'道具',variant:'变体',decal:'贴花',
      '2d':'2D 图稿','3d':'3D 工作',animation:'动作',interaction:'交互',document:'文档'}
  },
  en: {
    title:'Demo production budget', combined:'All proposed routes combined', baseline:'Shared work', scope:'Current scope', personal:'Your own work',
    routes:'Compare routes', additional:'Additional to shared work', work:'View work items', refs:'References & keywords', none:'None',
    kinds:{character:'Characters',location:'Locations',module:'Environment modules',prop:'Props',variant:'Variants',decal:'Decals',
      '2d':'2D sheets','3d':'3D tasks',animation:'Animations',interaction:'Interactions',document:'Documents'}
  }
};

function renderBudget(budget, locale, translated, expanded) {
  const copy = budgetLabels[locale];
  const counts = kinds => Object.entries(kinds).filter(([, count]) => count > 0)
    .map(([kind, count]) => copy.kinds[kind] + ' ' + count).join(' · ') || copy.none;
  const section = element('section', '', 'forge-asset-group');
  section.append(element('h3', copy.title));
  const scope = budget.selectedRoutes === null ? copy.combined
    : budget.byRoute.filter(route => budget.selectedRoutes.includes(route.id)).map(route => translated(route.name)).join(' + ') || copy.baseline;
  section.append(element('p', copy.scope + ' · ' + scope), element('p', counts(budget.totals.byKind)));
  section.append(element('p', copy.personal + ' · ' + counts(budget.totals.personalByKind)));
  function group(key, title) {
    const details = element('details');
    details.dataset.assetId = 'budget.' + key;
    details.open = expanded.has(details.dataset.assetId);
    details.append(element('summary', title));
    section.append(details);
    return details;
  }
  if (budget.byRoute.length > 1) {
    const detail = group('routes', copy.routes);
    for (const route of budget.byRoute) {
      detail.append(element('h4', translated(route.name)), element('p', counts(route.total.byKind)),
        element('p', copy.additional + ' · ' + counts(route.added.byKind)));
    }
  }
  if (budget.items.length) {
    const detail = group('work', copy.work);
    for (const item of budget.items) {
      const parts = [translated(item.name), copy.kinds[item.kind]];
      if (item.owner === 'creator') parts.push(copy.personal);
      if (item.method) parts.push(translated(item.method));
      if (item.uses.length) parts.push(item.uses.map(translated).join(' / '));
      detail.append(element('p', parts.join(' · ')));
    }
  }
  if (budget.references.length) {
    const detail = group('references', copy.refs);
    const names = new Map(budget.items.map(item => [item.id, translated(item.name)]));
    for (const ref of budget.references) {
      const row = element('p', [ref.targetIds.map(id => names.get(id)).join(' / '), translated(ref.name),
        ...(ref.keywords || []).map(translated)].join(' · '));
      if (ref.source) row.append(document.createTextNode(' · '), sourceLink(translated(ref.source), ref.source));
      detail.append(row);
    }
  }
  return section;
}

function renderList(container, snapshot, locale) {
  const copy = labels[locale];
  const translated = value => snapshot.translations?.[locale]?.[value] || value;
  const expanded = new Set(Array.from(container.querySelectorAll('details[open]'), node => node.dataset.assetId));
  const content = document.createDocumentFragment();
  if (snapshot.budget) content.append(renderBudget(snapshot.budget, locale, translated, expanded));
  if (!snapshot.budget && !snapshot.items.length) content.append(element('p', copy.empty, 'forge-asset-empty'));
  for (const category of ['reusable', 'focus', 'undecided']) {
    const rows = snapshot.items.filter(item => item.category === category);
    if (!snapshot.items.length) break;
    const section = element('section', '', 'forge-asset-group');
    section.dataset.category = category;
    const heading = element('h3', copy[category]);
    heading.append(element('span', String(rows.length), 'forge-asset-count'));
    section.append(heading);
    if (!rows.length) section.append(element('p', copy.groupEmpty, 'forge-asset-empty'));
    for (const item of rows) {
      const card = element('article', '', 'forge-asset-card');
      const head = element('div', '', 'forge-asset-card-head');
      head.append(element('h4', translated(item.name)), element('span', copy[item.status] || item.status, 'forge-asset-status'));
      card.append(head, element('p', translated(item.reason)));
      if (item.uses.length) {
        const uses = element('p', '', 'forge-asset-uses');
        uses.append(element('strong', copy.uses + ' (' + item.uses.length + ') · '), document.createTextNode(item.uses.map(translated).join(' / ')));
        card.append(uses);
      }
      if (item.sourcing) {
        const {provider, url, license, licenseUrl, decision} = item.sourcing;
        const sources = element('div', '', 'forge-asset-library');
        sources.append(element('strong', copy[decision] || copy.candidate),
          sourceLink(provider, url), sourceLink(license ? copy.license + ' · ' + license : copy.licensePending, licenseUrl));
        card.append(sources);
      }
      if (item.source) {
        const details = element('details');
        details.dataset.assetId = item.id;
        details.open = expanded.has(item.id);
        details.append(element('summary', copy.source), element('p', translated(item.source)));
        card.append(details);
      }
      if (document.querySelector('script[data-media-url],script[data-media-config]')) {
        const media = element('button', locale === 'zh-Hans' ? '图片与 PSD' : 'Images & PSD', 'forge-asset-media-link');
        media.type = 'button';
        media.setAttribute('aria-label', (locale === 'zh-Hans' ? '打开图片与 PSD：' : 'Open images and PSD for ') + translated(item.name));
        media.addEventListener('click', () => document.dispatchEvent(new CustomEvent('forge:asset-media', {
          detail:{id:item.id, name:translated(item.name)}
        })));
        card.append(media);
      }
      section.append(card);
    }
    content.append(section);
  }
  container.replaceChildren(content);
}

export function mountAssetSummary(url, thread, locale) {
  if (document.querySelector('.forge-assets-trigger')) return;
  const copy = labels[locale] || labels.en;
  const trigger = element('button', copy.button, 'forge-assets-trigger');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.setAttribute('aria-controls','forge-assets-dialog');
  const dialog = element('dialog');
  dialog.id = 'forge-assets-dialog';
  dialog.setAttribute('aria-labelledby','forge-assets-title');
  const head = element('header');
  const title = element('h2', copy.title);
  title.id = 'forge-assets-title';
  const close = element('button', copy.close);
  close.type = 'button';
  head.append(title, close);
  const status = element('p', '', 'forge-assets-message');
  status.setAttribute('role','status');
  const list = element('div', '', 'forge-assets-list');
  dialog.append(head, status, list);
  document.body.append(trigger,dialog);
  let timer, controller, revision = -1, translationKey = '';
  async function refresh() {
    if (!dialog.open || document.hidden || controller) return;
    const request = new AbortController();
    controller = request;
    try {
      const response = await fetch(url, {cache:'no-store',signal:request.signal});
      if (!response.ok) throw new Error('Could not read asset list');
      const snapshot = await response.json();
      if ((snapshot.threadId ?? snapshot.boardId) !== thread || !Array.isArray(snapshot.items)
          || !Number.isInteger(snapshot.revision)) throw new Error('Invalid asset list');
      if (!dialog.open || request.signal.aborted) return;
      const nextTranslations = JSON.stringify(snapshot.translations?.[locale] || {});
      if (snapshot.revision !== revision || nextTranslations !== translationKey) {
        renderList(list, snapshot, locale);
        revision = snapshot.revision;
        translationKey = nextTranslations;
      }
      status.textContent = '';
    } catch {
      if (!request.signal.aborted) status.textContent = copy.failure;
    } finally {
      if (controller === request) controller = null;
    }
  }
  trigger.addEventListener('click', () => {
    dialog.showModal();
    if (revision < 0) status.textContent = copy.loading;
    close.focus();
    refresh();
    timer = setInterval(refresh, 1500);
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    clearInterval(timer);
    controller?.abort();
    controller = null;
    trigger.focus({preventScroll:true});
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('focus',refresh);
}

if (typeof document !== 'undefined') {
  const script = document.querySelector('script[data-summary-url][data-thread]');
  if (script && new URL(location.href).searchParams.get('threadId') === script.dataset.thread) {
    mountAssetSummary(script.dataset.summaryUrl, script.dataset.thread, document.documentElement.dataset.forgeLocale || (document.documentElement.lang.startsWith('zh') ? 'zh-Hans' : 'en'));
  }
}
