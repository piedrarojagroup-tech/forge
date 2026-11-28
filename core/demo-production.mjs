import { summarizeDemoBudget } from './demo-budget.mjs';
import { skillMethodsForTask } from './skill-map.mjs';

const axes = ['feeling', 'form', 'texture'];
const treatments = ['reuse', 'adapt', 'original', 'skip'];
const scopes = ['blockout', 'playable', 'portfolio'];
const cameras = ['tactical', 'first', 'third', 'top', 'side', 'sequence'];
const engines = ['web', 'ue5', 'unity', 'godot', 'undecided'];
const engineHandoff = {
  web: ['选择真实输入与交互挂点', '用浏览器验证开始、互动、选择后果、失败与重试'],
  ue5: ['导入独立组件并检查单位、材质、枢轴与碰撞', '在目标 UE5 场景验证开场、触发、相机和两条结果'],
  unity: ['使用项目现有导入和输入设置，在目标场景检查 Prefab、相机与碰撞', '编译并试玩，验交互状态和重置'],
  godot: ['核对项目版本、渲染器与导入格式，在目标场景设置相机、碰撞和输入', '从实际入口试玩并捕捉交互结果'],
  undecided: ['先在可视白盒确认路线和互动点，等选引擎后生成交接清单']
};
const stages = [
  ['layout', '路线白盒', ['gameplay', 'level']],
  ['references', '感受、形式与材质', ['art']],
  ['assets', '资产范围与概念任务', ['assets', 'art']],
  ['build', '概念到可编辑资产', ['model', 'sprite', 'rig', 'lighting', 'vfx']],
  ['runtime', '引擎接入与试玩', ['engine', 'playtest']],
  ['evidence', '交接与作品集证据', ['release']]
];

function nonempty(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Missing ${label}.`);
  return value.trim();
}

function ids(rows, label) {
  if (!Array.isArray(rows)) throw new Error(`Missing ${label}.`);
  const result = new Set();
  for (const row of rows) {
    const id = nonempty(row?.id, `${label} ID`);
    if (!/^[a-z][a-z0-9_-]{0,79}$/i.test(id) || result.has(id)) throw new Error(`Invalid or duplicate ${label} ID: ${id}.`);
    result.add(id);
  }
  return result;
}

function designChecks(budget, route) {
  const at = new Set(route.map(step => step.id));
  for (const item of budget.items) {
    if (!treatments.includes(item.treatment)) throw new Error(`Choose a treatment for ${item.id}.`);
    nonempty(item.reason, `design purpose for ${item.id}`);
    // A project-wide need such as a startup menu may use a location name outside the route.
    if (!item.uses.length && item.treatment !== 'skip') throw new Error(`Name a use for ${item.id}.`);
    for (const step of item.stepIds ?? []) {
      if (!at.has(step)) throw new Error(`Unknown level step ${step} for ${item.id}.`);
    }
    if (item.treatment === 'adapt' || item.treatment === 'original') {
      nonempty(item.method, `specific design work for ${item.id}`);
      nonempty(item.check, `acceptance check for ${item.id}`);
    }
    if (item.treatment === 'reuse' || item.treatment === 'adapt') nonempty(item.source, `reused source for ${item.id}`);
  }
}

/** Compile a proposed plan without changing the project or claiming a build was executed. */
export function compileDemoProduction(board, spec) {
  if (!board?.boardId || !board.briefConfirmed || !board.demoScope) {
    throw new Error('Confirm a game brief and Demo scope first.');
  }
  if (!scopes.includes(board.demoScope.tier)) throw new Error('Choose a known Demo fidelity.');
  for (const key of ['title', 'pitch', 'goal', 'camera', 'cameraMode', 'routeId']) nonempty(spec?.[key], key);
  if (!cameras.includes(spec.cameraMode) || !engines.includes(spec.engine)) throw new Error('Select a supported camera and engine or leave the engine undecided.');
  const routeIds = ids(spec.route, 'level step');
  if (routeIds.size < 2) throw new Error('Show at least an entry and an outcome.');
  for (const step of spec.route) {
    for (const key of ['name', 'action', 'outcome']) nonempty(step[key], `${key} on ${step.id}`);
    if (![step.x, step.y].every(value => Number.isFinite(value) && value >= 0 && value <= 100)) {
      throw new Error(`Place ${step.id} in the 0–100 layout.`);
    }
  }
  if (!Array.isArray(spec.links) || !spec.links.length) throw new Error('Connect the level route.');
  for (const link of spec.links) {
    if (!routeIds.has(link.from) || !routeIds.has(link.to)) throw new Error('A route link points outside this level.');
  }
  const visited = new Set([spec.route[0].id]);
  for (const step of visited) {
    for (const link of spec.links) if (link.from === step) visited.add(link.to);
  }
  if (visited.size !== routeIds.size) throw new Error('Every level step must be reachable from the entry.');
  ids(spec.interactions, 'interaction');
  for (const item of spec.interactions) {
    if (!routeIds.has(item.at)) throw new Error(`Place interaction ${item.id} on a route step.`);
    for (const key of ['input', 'feedback', 'changes']) nonempty(item[key], `${key} on ${item.id}`);
  }
  if (!Array.isArray(spec.references) || spec.references.length !== axes.length ||
      !axes.every(axis => spec.references.some(reference => reference.axis === axis))) {
    throw new Error('Define Feeling, Form and Texture separately.');
  }
  for (const reference of spec.references) {
    nonempty(reference.meaning, `${reference.axis} in this project`);
    if (!Array.isArray(reference.keywords) || !reference.keywords.length) throw new Error(`Add ${reference.axis} search terms.`);
    for (const keyword of reference.keywords) nonempty(keyword, `${reference.axis} keyword`);
  }
  const budget = summarizeDemoBudget(spec.assets, [spec.routeId]);
  designChecks(budget, spec.route);
  const activeIds = new Set(budget.items.filter(item => item.treatment !== 'skip').map(item => item.id));
  const activePlan = {
    ...spec.assets,
    items:budget.items.filter(item => activeIds.has(item.id)),
    selectedRoutes:[spec.routeId],
    references:(spec.assets.references ?? []).flatMap(reference => {
      const targetIds = reference.targetIds.filter(id => activeIds.has(id));
      return targetIds.length ? [{...reference, targetIds}] : [];
    })
  };
  const visibleBudget = summarizeDemoBudget(activePlan);
  const records = Object.fromEntries(treatments.map(treatment => [treatment, budget.items.filter(item => item.treatment === treatment)]));
  const engine = spec.engine === 'undecided' ? null : spec.engine;
  const usedKinds = new Set(visibleBudget.items.map(item => item.kind));
  const has3D = visibleBudget.items.some(item => item.kind === '3d' && item.treatment !== 'reuse');
  const needsSprites = (spec.productionNeeds ?? []).includes('sprite');
  const useBuildTask = discipline => {
    if (discipline === 'model') return has3D;
    if (discipline === 'sprite') return usedKinds.has('2d') && (needsSprites || ['top', 'side'].includes(spec.cameraMode));
    if (discipline === 'rig') return usedKinds.has('animation');
    if (discipline === 'lighting') return (spec.productionNeeds ?? []).includes('lighting');
    return (spec.productionNeeds ?? []).includes('vfx');
  };
  const productionStages = stages.flatMap(([id, name, disciplines]) => {
    if (board.demoScope.tier === 'blockout' && ['build', 'runtime'].includes(id)) return [];
    const selected = id === 'build' ? disciplines.filter(useBuildTask) : disciplines;
    if (!selected.length) return [];
    return [{id, name, disciplines:selected, methods:selected.flatMap(task => skillMethodsForTask(task, engine))}];
  });
  return {
    ...spec, boardId:board.boardId, status:'proposal', scope:board.demoScope, engine,
    interactionCount:spec.interactions.length, budget:visibleBudget.totals,
    handoff:board.demoScope.tier === 'blockout'
      ? {status:'preview-only',checks:engineHandoff.undecided}
      : {status:'planned', checks:engineHandoff[spec.engine]},
    assetDecisions:records, activePlan, productionStages
  };
}
