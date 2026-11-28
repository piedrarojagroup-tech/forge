const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[character]);

const viewNames = {
  tactical:'俯视路线与高差', first:'入口视线与可达路线', third:'跟随路线与遮挡点',
  top:'顶视分区与行走范围', side:'横版剖面与落脚区', sequence:'镜头顺序与互动点'
};

/** Render the proposed level relationships. The plan has no collision or gameplay runtime. */
export function renderDemoLevelPreview(plan) {
  const entries = new Map(plan.route.map((step, index) => [step.id, { ...step, index }]));
  const outgoing = new Set(plan.links.map(link => link.from));
  const branches = new Set(plan.route.filter(step => plan.links.filter(link => link.from === step.id).length > 1).map(step => step.id));
  const xScale = 10;
  const yScale = 5;
  const mapWidth = 100 * xScale;
  const mapHeight = 100 * yScale;
  const edges = plan.links.map(link => {
    const from = entries.get(link.from), to = entries.get(link.to);
    const dx = (to.x-from.x)*xScale, dy = (to.y-from.y)*yScale;
    const length = Math.hypot(dx,dy)/xScale, degrees = Math.atan2(dy,dx)*180/Math.PI;
    return `<span class="edge" title="${escape(link.label)}" style="--x:${from.x}%;--y:${from.y}%;--length:${length}%;--angle:${degrees}deg"></span>`;
  }).join('');
  const points = plan.route.map((step,index) => {
    const linkedInteractions = plan.interactions.filter(item => item.at === step.id);
    const tone = index === 0 ? 'entry' : branches.has(step.id) ? 'branch' : !outgoing.has(step.id) ? 'finish' : 'step';
    return {
      node:`<a class="node ${tone}" href="#spot-${index+1}" style="--x:${step.x}%;--y:${step.y}%"><span>${index+1}</span>${escape(step.name)}</a>`,
      detail:`<li id="spot-${index+1}"><h3>${escape(step.name)}</h3><p>${escape(step.action)}</p><p class="result">${escape(step.outcome)}</p>${linkedInteractions.map(item => `<div class="interaction"><strong>${escape(item.input)}</strong><span>${escape(item.feedback)}</span><small>${escape(item.changes)}</small></div>`).join('')}</li>`
    };
  });
  const english = plan.assets?.contentLocale === 'en';
  const label = (zh,en) => english ? en : zh;
  const byKind = plan.budget?.byKind ?? {};
  const treatments = [ ['reuse','复用','Reuse'], ['adapt','局部改造','Adapt'], ['original','原创','Original'], ['skip','跳过','Skip'] ];
  const budgets = treatments.map(([key, zh, en]) => `<dt>${label(zh,en)}</dt><dd>${plan.assetDecisions?.[key]?.length ?? 0}</dd>`).join('');
  const refLabels = {feeling:'Feeling · 感受',form:'Form · 形式',texture:'Texture · 材质'};
  const referenceCards = (plan.references ?? []).map(reference => `<article><h3>${english ? escape(reference.axis) : refLabels[reference.axis]}</h3><p>${escape(reference.meaning)}</p><small>${reference.keywords.map(escape).join(' / ')}</small></article>`).join('');
  const assetCards = treatments.flatMap(([key,zh,en]) => (plan.assetDecisions?.[key] ?? []).map(item =>
    `<article><small>${label(zh,en)}</small><h3>${escape(item.name)}</h3><p>${escape(item.reason)}</p>${item.method ? `<p>${escape(item.method)}</p>` : ''}${item.check ? `<small>${label('验收','Check')} · ${escape(item.check)}</small>` : ''}</article>`)).join('');
  return `<!doctype html><html lang="${english?'en':'zh-Hans'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(plan.title)}</title><style>
  :root{color-scheme:dark;font-family:system-ui,sans-serif;background:#181b1a;color:#f1eee2;--muted:#c1c9bf;--line:#3b4842;--highlight:#e7bb77;--accent:#9ed2bd}*{box-sizing:border-box}body{margin:0}main{max-width:1260px;margin:auto;padding:clamp(18px,4vw,60px)}h1,h2,h3,p{margin-top:0}h1{font-size:clamp(28px,5vw,54px);line-height:1.12;margin-bottom:14px}p{line-height:1.55}header p{max-width:65ch}small,.muted{color:var(--muted)}.layout{display:grid;grid-template-columns:minmax(0,2.4fr) minmax(240px,1fr);gap:24px;align-items:start;margin-top:32px}.field{min-width:0}.map-scroller{overflow:auto;border:1px solid var(--line);border-radius:10px}.map{position:relative;aspect-ratio:${mapWidth}/${mapHeight};min-width:570px;background-color:#202723;background-image:linear-gradient(#798b7a26 1px,transparent 1px),linear-gradient(90deg,#798b7a26 1px,transparent 1px);background-size:5% 10%}.map:after{content:'';position:absolute;inset:4%;border:1px solid #9ed2bd40;pointer-events:none}.edge{position:absolute;z-index:1;height:2px;background:#bac4a3;left:var(--x);top:var(--y);width:var(--length);transform:rotate(var(--angle));transform-origin:left center}.edge:after{content:'';position:absolute;right:22%;top:-3px;width:6px;height:6px;border-right:2px solid #e2e8ce;border-top:2px solid #e2e8ce;transform:rotate(45deg)}.node{position:absolute;z-index:2;left:var(--x);top:var(--y);display:flex;gap:6px;align-items:center;transform:translate(-50%,-50%);padding:5px 8px 5px 5px;border:1px solid #86998a;border-radius:8px;box-shadow:0 3px 10px #1119;background:#272f2a;color:#f1eee2;text-decoration:none;white-space:nowrap;font-size:clamp(12px,1.3vw,16px)}.node span{display:grid;place-items:center;border-radius:4px;background:#b9c9ad;color:#192019;width:1.45em;height:1.45em;font-weight:700}.node.branch span{background:var(--highlight)}.node.entry span,.node.finish span{background:var(--accent)}.node:focus-visible,.node:hover{outline:2px solid var(--highlight);outline-offset:3px}.route{padding-left:24px;margin-top:0}.route li{padding:10px 12px;border-top:1px solid var(--line);scroll-margin-top:12px}.route li:target{background:#35382d}.route h3{font-size:16px;margin-bottom:5px}.route p{font-size:14px;margin-bottom:3px}.result{color:var(--accent)}.interaction{margin-top:8px;padding-left:8px;border-left:2px solid var(--highlight);display:grid;gap:3px;font-size:13px}.interaction span{color:var(--muted)}.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px 12px;border-top:1px solid var(--line);padding-top:12px}.stats dt{grid-row:1;color:var(--muted)}.stats dd{grid-row:2;margin:0;font-weight:700;font-size:20px}.legend{margin-top:10px;font-size:14px;color:var(--muted)}@media(max-width:900px){.layout{grid-template-columns:1fr}}@media print{:root{color-scheme:light;background:white;color:black}.map-scroller,.route li{break-inside:avoid}}
  .detail-group{margin-top:30px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:12px}.cards article{padding:14px;border:1px solid var(--line);border-radius:8px}.cards article h3{margin:4px 0 8px}.cards article p{margin-bottom:7px}
  </style></head><body><main><header><small>${plan.status==='accepted' ? label('关卡白盒示意 · 已确认范围','Level blockout diagram · accepted scope') : label('关卡白盒示意 · 制作提案','Level blockout diagram · production draft')}</small><h1>${escape(plan.title)}</h1><p>${escape(plan.pitch)}</p><p class="muted">${escape(plan.goal)}</p></header><div class="layout"><section class="field"><h2>${english?'Spatial overview':viewNames[plan.cameraMode] ?? '空间路线'}</h2><p class="muted">${escape(plan.camera)}</p><div class="map-scroller"><div class="map" aria-label="${label('玩家路线图','Player route map')}">${edges}${points.map(point=>point.node).join('')}</div></div><p class="legend">${label('绿色标记为入口或终点，橙色标记为岔路。点位置查看玩家动作和反馈。','Green marks the entry or endpoint. Amber marks a branch. Select a location to read its action and feedback.')}</p><h2>${label('首轮资产范围','First-pass asset scope')}</h2><p>${plan.interactionCount} ${label('个互动点','interactions')} · 2D ${byKind['2d']??0} · 3D ${byKind['3d']??0}</p><dl class="stats">${budgets}</dl></section><section><h2>${label('玩家怎么走','What the player does')}</h2><ol class="route">${points.map(point=>point.detail).join('')}</ol></section></div>
  <section class="detail-group"><h2>${label('参考要解决什么','Reference goals')}</h2><div class="cards">${referenceCards}</div></section><section class="detail-group"><h2>${label('逐项资产判断','Asset decisions')}</h2><div class="cards">${assetCards}</div></section></main></body></html>`;
}
