import { stat, readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { collaborationBrief } from './creative-context.mjs';
import { skillMethodsForTask } from './skill-map.mjs';
import { discoverLocalToolchain } from '../integrations/local-toolchain.mjs';
import { modelingMethods } from '../integrations/blender/model-review.mjs';

const disciplines = {
  thinking: {
    skills: ['creative-collaboration', 'visual-communication'],
    checks: ['Restate the decision in the creator’s words. Separate confirmed choices, alternatives and open questions.',
      'Compare options by intended outcome, materials needed and rework. Identify one question or small experiment that would resolve the main uncertainty.']
  },
  assets: {
    skills: ['creative-collaboration'],
    specialist: 'asset-planning',
    checks: ['For each deliverable, connect existing material to its source, purpose, reusable placements and current version.',
      'Separate registered files, proposed adaptations, shared masters and missing pieces. Identify which gap affects the next decision.']
  },
  gameplay: {
    skills: ['level-design', 'input-systems', 'camera-systems'],
    specialist: 'game-design',
    checks: ['Trace the player input, visible feedback, change in the world, and next decision.', 'From the chosen camera, check that the player can read the relevant target, hazard, or feedback. Check recovery when the action can fail.']
  },
  art: {
    skills: ['create-game-assets', 'visual-communication'],
    specialist: 'concept-art', nativeRole: { id: 'forge_concept_artist', file: 'forge-concept-artist' },
    checks: ['Compare silhouette, scale, value and materials against approved references from the chosen gameplay camera.', 'Identify the reusable master and the smallest variant that communicates the new state.']
  },
  environment: {
    skills: ['create-game-assets', 'blender-scene-setup', 'blender-environment-kits', 'blender-geometry-nodes', 'blender-game-optimization'],
    specialist: 'environment-art', nativeRole: { id: 'forge_environment_artist', file: 'forge-environment-artist' },
    checks: ['Separate playable route and encounter layout from terrain, architecture, composition and set dressing.',
      'Check the approved environment concept from its intended camera; label actual reusable pieces, proposed changes and new work.',
      'If 3D placement is in scope, reopen the saved scene and check scale, pivots, module joins, sightlines and player-readable landmarks.']
  },
  engine: {
    skills: [],
    specialist: 'level-building',
    checks: ['Record the selected project, editor version, import scale, materials and placement.', 'Open the target scene, exercise the interaction and record the observed outcome.']
  },
  release: {
    skills: ['game-docs', 'performance-optimization'],
    specialist: 'playtest',
    checks: ['Map the intended audience and delivery target to the playable build, GDD and pitch evidence.', 'Test launch, the full loop and performance on the target. Record build version and observed failures.']
  },
  narrative: { skills: ['gat-story', 'dialogue-systems'], specialist: 'narrative', checks: [
    'Trace when the player learns each fact and walk each relevant choice to a reachable outcome.'
  ] },
  'model-plan': { skills: ['forge-blender-planner', 'blender-core'], specialist: 'asset-planning', checks: [
    'Read the source design and saved model. Name protected features, dimensions, parts, writer ownership and actual acceptance evidence.'
  ] },
  model: { skills: ['forge-blender-planner', 'blender-modeler', 'blender-image-to-3d', 'blender-hardsurface-modeling', 'blender-environment-kits', 'blender-asset-qa', 'blender-core'], specialist: 'modeling', checks: [
    'Review the reference-matched silhouette and examine the clay model from front, side, top, back, and three-quarter views before adding fine detail.',
    'Reopen the editable source, run model-review on the named parts, examine clay and wire views, and record findings and inferred geometry.'
  ] },
  rig: { skills: ['scenario-blender-rigging', 'blender-character-rigging', 'scenario-unreal-animation'], specialist: 'rigging', checks: [
    'Exercise the required poses or clips, inspect contact and deformation, and reopen the exported result when export is in scope.'
  ] },
  sprite: { skills: [], specialist: 'rigging', checks: [
    'Check layered source or frame anchors, export transparency, and verify imported playback in the selected 2D runtime when available.'
  ] },
  level: { skills: ['scenario-unreal-world-building', 'scenario-unreal-pipeline-automation'], specialist: 'level-building', checks: [
    'Inspect the chosen project, then check saved placement, collision, scale and sightlines in its actual editor.'
  ] },
  lighting: { skills: ['scenario-blender-lighting-rendering', 'blender-rendering', 'scenario-unreal-lighting-rendering'], specialist: 'lighting', checks: [
    'Capture comparable gameplay states and check whether the decisive cue remains readable.'
  ] },
  vfx: { skills: ['blender-weather-fx', 'scenario-unreal-vfx'], specialist: 'effects', checks: [
    'Trigger the effect and check timing, readability, cleanup and cost where the runtime supports measurement.'
  ] },
  playtest: { skills: ['game-playtest'], specialist: 'playtest', checks: [
    'Walk the player route and keep runtime results separate from observations of a first-time player.'
  ] },
  'asset-spec': {
    skills: ['game-studios'], specialist: 'asset-planning', workflows: ['asset-spec'], suggestedRole: 'gs-technical-artist',
    checks: ['Give the artist the existing asset ID, its use, construction, materials, reusable parts, required views and states, and an observable acceptance check.']
  },
  'design-change': {
    skills: ['game-studios'], specialist: 'game-design', workflows: ['propagate-design-change'], suggestedRole: 'gs-game-designer',
    checks: ['Trace the accepted rule change to specific affected decisions, asset IDs, implementation and tests. Mark stale evidence and preserve unaffected decisions.']
  },
  handoff: {
    skills: ['game-studios'], specialist: 'design-purpose', workflows: ['create-stories', 'story-readiness'], suggestedRole: 'gs-producer',
    checks: ['Use the existing task record. Identify the owner, source revisions, output paths, unresolved dependencies and observable acceptance criteria.']
  },
  'evidence-review': {
    skills: ['game-studios'], specialist: 'playtest', workflows: ['test-evidence-review'], suggestedRole: 'gs-qa-tester',
    checks: ['Give an independent reviewer the artifact, its version and the original criteria. Record the reviewer’s actual findings, untested claims and required changes.']
  }
};

export const taskDisciplines = Object.freeze(Object.keys(disciplines));

async function bundledWorkflow(name, reference = `skills/forge-creative-partner/references/${name}.md`) {
  const instructions = await readFile(new URL(`../${reference}`, import.meta.url), 'utf8');
  return { name, reference, instructions };
}

async function projectNativeRole(projectRoot, role) {
  if (!role) return undefined;
  const file = path.join(projectRoot, '.codex/agents', `${role.file}.toml`);
  return { id: role.id, file, available: await isFile(file),
    instructions: await isFile(file) ? await readFile(file, 'utf8') : null };
}

function assetProductionWorkflow() {
  return bundledWorkflow('asset-production', 'docs/ASSET_PRODUCTION.md');
}

export function bundledProductionWorkflows() {
  const specialists = Object.values(disciplines).map(route => route.specialist).filter(Boolean);
  const workflows = Array.from(new Set(['design-purpose', ...specialists]), name => bundledWorkflow(name));
  return Promise.all([...workflows, assetProductionWorkflow()]);
}

const engines = {
  ue5: { files: ['integrations/unreal/build_level.py', 'integrations/unreal/ForgeDemo/ForgeDemo.uplugin'], skills: ['unreal-blueprints'], scope: 'Example Unreal editor level builder and gameplay plugin' },
  unity: { files: ['integrations/unity/ENGINE_HANDOFF.md', 'integrations/unity/ForgeDemo/Editor/ForgeSceneBuilder.cs'], skills: [], scope: 'Example Unity import workflow and editor scene builder' },
  web: { files: ['examples/changan-demo/index.html', 'examples/changan-demo/verify.mjs'], skills: [], scope: 'Browser demo fixture and verification example' },
  godot: { files: ['examples/reference-frame/check_gltf.gd'], skills: [], scope: 'Geometry validation example only' }
};

const aliases = new Map([['unreal', 'ue5'], ['unreal engine 5', 'ue5'], ['unreal engine', 'ue5'], ['godot 4', 'godot']]);
async function isFile(file) {
  try { return (await stat(file)).isFile(); }
  catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false; throw error; }
}

async function optionalJson(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
}

const runFile = promisify(execFile);

async function readGameStudios(workflows, skillFile, projectRoot) {
  const result = { workflows, status: 'unavailable' };
  if (!skillFile) return { ...result, reason: 'The game-studios Codex skill was not found in the local skill directories.' };
  const skillRoot = path.dirname(skillFile);
  const adapter = path.join(skillRoot, 'references', 'codex-adapter.md');
  const loader = fileURLToPath(new URL('../integrations/game-studios/read_workflows.py', import.meta.url));
  try {
    const adapterInstructions = await readFile(adapter, 'utf8');
    const { stdout } = await runFile('python3', [loader, skillRoot, ...workflows],
      {cwd: projectRoot, timeout: 30000, maxBuffer: 2 * 1024 * 1024});
    const sources = JSON.parse(stdout);
    return {workflows, status: 'source-loaded', adapter, adapterInstructions, sources};
  } catch (error) {
    return {...result, reason: error.message};
  }
}

export async function readBoardResources(project, thread, withFiles = false) {
  if (!/^[a-zA-Z0-9_-]+$/.test(thread)) throw new Error('Invalid thread.');
  const target = await optionalJson(path.join(project, '.local', 'boards', thread, 'asset-summary-target.json'));
  if (target === undefined) return {};
  if (typeof target !== 'string' || !/^canvas\/threads\/[a-zA-Z0-9_-]+\/assets$/.test(target)) throw new Error('Invalid canvas binding');
  const canvas = await optionalJson(path.join(project, path.dirname(target), 'codex-canvas.json'));
  const fileIndex = withFiles ? await optionalJson(path.join(project, target, 'FORGE-File-Index.json')) : undefined;
  return {canvas, fileIndex};
}

export function partnerContext(board, canvas, discipline, fileIndex) {
  if (!['assets', 'thinking'].includes(discipline) && !disciplines[discipline]?.specialist) return {};
  const thread = board.threadId ?? board.boardId;
  if (fileIndex && (fileIndex.boardId !== board.boardId || fileIndex.threadId !== thread)) {
    throw new Error('File index belongs to another board.');
  }
  const inventory = board.assetSummary?.items ?? [];
  for (const binding of [canvas?.forgeHandoff, canvas?.forgeReferences]) {
    if (binding?.boardId && binding.boardId !== board.boardId) throw new Error('Canvas belongs to another board.');
  }
  const result = {
    referenceImages: (canvas?.objects ?? []).filter(item => item.type === 'image' && item.referenceGroup && item.forgeReferenceStatus !== 'superseded')
      .map(({id, name, referenceGroup, sourceUrl}) => ({id, name, group: referenceGroup, sourceUrl})),
    decisionNodes: (board.nodes ?? []).map(({id, parent, stage, text}) => ({id, parent, stage, text})),
    recentUserInput: (board.messages ?? []).filter(message => message.role === 'user').slice(-5).map(message => message.text),
    assets: inventory.map(({id, name, category, status, uses, reason, source, sourcing}) =>
      ({id, name, category, status, uses, reason, source, sourcing}))
  };
  if (discipline === 'assets' || fileIndex) {
    result.fileIndexAvailable = Boolean(fileIndex);
    result.indexedFiles = (fileIndex?.files ?? []).filter(file => file.latest || file.status === 'missing')
      .map(({name, category, status, path}) => ({name, category, status, path}));
  }
  return result;
}

export async function taskBrief(board, canvas, discipline, engine, projectRoot, skillRoots = [
  path.join(projectRoot, '.agents/skills'), path.join(os.homedir(), '.agents/skills'),
  path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'skills')
], fileIndex) {
  if (!Object.hasOwn(disciplines, discipline)) throw new Error(`Choose a FORGE discipline: ${taskDisciplines.join(', ')}.`);
  const context = collaborationBrief(board, canvas);
  const input = (engine || board.answers?.engine || '').trim().toLowerCase();
  const target = aliases.get(input) ?? input;
  const adapter = Object.hasOwn(engines, target) ? engines[target] : null;
  const route = disciplines[discipline];
  const skillMethods = skillMethodsForTask(discipline, target);
  const relevantEngine = ['gameplay', 'engine', 'release', 'level', 'environment', 'rig', 'lighting', 'vfx', 'playtest'].includes(discipline);
  const files = [];
  for (const file of relevantEngine && adapter ? adapter.files : []) {
    if (await isFile(path.join(projectRoot, file))) files.push(file);
  }
  const installedSkills = [];
  const candidates = [...new Set([...route.skills, ...skillMethods.flatMap(method => method.local),
    ...(adapter && relevantEngine ? adapter.skills : [])])]
    .filter(name => !name.startsWith('scenario-unreal-') || target === 'ue5');
  for (const name of candidates) {
    for (const root of skillRoots) {
      const file = path.join(root, name, 'SKILL.md');
      if (await isFile(file)) { installedSkills.push({ name, file }); break; }
    }
  }
  const usesBlender = ['model-plan', 'model', 'rig', 'lighting', 'vfx'].includes(discipline);
  const [specialistWorkflow, designPurposeWorkflow, assetProduction, gameStudios, localToolchain, modeling, specialistRole] = await Promise.all([
    route.specialist ? bundledWorkflow(route.specialist) : null,
    route.specialist ? bundledWorkflow('design-purpose') : null,
    discipline === 'model' || discipline === 'lighting' ? assetProductionWorkflow() : null,
    route.workflows ? readGameStudios(route.workflows, installedSkills.find(skill => skill.name === 'game-studios')?.file, projectRoot) : null,
    usesBlender || (relevantEngine && adapter) ? discoverLocalToolchain() : null,
    discipline === 'model' ? modelingMethods(installedSkills) : null,
    projectNativeRole(projectRoot, route.nativeRole)
  ]);
  const blenderTeam = usesBlender ? await Promise.all(['planner', 'builder', 'lookdev', 'critic', 'verifier'].map(async role => {
    const file = path.join(projectRoot, '.codex/agents', `forge-blender-${role}.toml`);
    return { role, nativeRole: `forge_blender_${role}`, file, available: await isFile(file), instructions: await isFile(file) ? await readFile(file, 'utf8') : null };
  })) : null;
  const planner = installedSkills.find(skill => skill.name === 'forge-blender-planner');
  const blenderWorkflow = planner ? { file: planner.file, instructions: await readFile(planner.file, 'utf8') } : null;
  return {
    ...context, ...partnerContext(board, canvas, discipline, fileIndex), discipline, engine: target || null, installedSkills,
    specialistWorkflow, designPurposeWorkflow, skillMethods,
    ...(specialistRole ? { specialistRole } : {}),
    ...(assetProduction ? { assetProductionWorkflow: assetProduction } : {}),
    ...(modeling ? { modeling } : {}),
    ...(blenderTeam ? { blenderTeam, blenderWorkflow, blendWritePolicy: "one writer per saved blend revision" } : {}),
    ...(gameStudios ? {gameStudios: {...gameStudios, suggestedRole: route.suggestedRole}} : {}),
    engineReferences: files, engineScope: files.length ? adapter.scope : null,
    localTools: localToolchain?.tools.filter(tool => (usesBlender && tool.id === 'blender') || tool.id === target) || [],
    checksToPerform: route.checks, checksPerformed: [],
    engineStatus: !target ? 'unspecified' : adapter ? 'known-target' : 'no-bundled-adapter'
  };
}
