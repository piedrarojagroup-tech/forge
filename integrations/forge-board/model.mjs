import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CODEX } from '../codex/app-server.mjs';

import { bundledProductionWorkflows, partnerContext, readBoardResources } from '../../core/task-brief.mjs';
import { collaborationBrief } from '../../core/creative-context.mjs';
import { formatSkillMap } from '../../core/skill-map.mjs';

const schema = fileURLToPath(new URL('./turn-schema.json', import.meta.url));

const role = await readFile(new URL('../../.codex/agents/forge-creative-partner.toml', import.meta.url), 'utf8');
const start = role.indexOf('Portfolio workflow,');
const end = role.indexOf('End of portfolio workflow.', start);
if (start < 0 || end < start) throw new Error('FORGE portfolio workflow is missing from the creative-partner role.');
const workflow = role.slice(start, end);
const productionMethods = (await bundledProductionWorkflows())
  .map(method => method.instructions.trim()).join('\n\n');
const capabilityCatalog = await readFile(new URL('../../skills/forge-creative-partner/references/capabilities.md', import.meta.url), 'utf8');
const skillMap = formatSkillMap();
const guidedActions = new Set(['translate', 'settings', 'assess', 'keywords', 'synthesize', 'select', 'more']);

const planDemo = [
  'The creator has explicitly selected the Demo fidelity. Prepare exactly one proposed playable slice from that scope and the confirmed genre, gameplay, look and camera. No change of confirmed direction. Produce demoProduction and a concise explanation. Use intent discuss, no new menu, and leave assetSummaryPatch empty. This is a planning output, not production approval, gameplay evidence or asset procurement.',
  'When the tier is blockout, use layout cues and placeholders and avoid bespoke polish or engine implementation tasks. When it is playable prioritize one complete loop with input, outcome and retry. When it is portfolio, add only art and presentation work that shows the approved design purpose or player experience.',
  'Write one player-facing pitch and one observable goal. Put the first step at the entry. Give the proposed spatial route positions x and y on a 0–100 grid and connect each step by links from the entry. Make each decisive interaction explicit: its place, input, visible feedback and change to the situation. Show branching only where supported by the design. Use cameraMode tactical, first, third, top, side or sequence according to the confirmed camera. Select the engine only if already chosen. Use undecided otherwise.',
  'Define one project-specific reference brief for each of feeling (player emotion and visual mood), form (silhouette, proportions or spatial construction), and texture (surface, material, wear and cues). Supply useful search keywords and actual source URLs only when supplied in evidence. Use null for a missing source. Keep one route ID for the proposed scope. List unique assets and deliverables. Count distinct 2D and 3D output sets separately from locations, characters, components and placements. Use stable IDs on revisions. Assign reuse, adapt, original or skip and give the reason. For reuse and adapt name the available source. For adapt and original name exactly what to design, what is handed off and the observable check. Link affected items to route steps and uses. Skip unneeded assets and unnecessary polish. Use lighting and vfx production needs only when they change readability or the approved presentation.',
  'For every action other than plan-demo return demoProduction:null. Do not reopen settled decisions merely to fill this schema.'
].join('\n');

export function boardPrompt(state, input, resources = {}) {
  const directive = input.action === 'keywords'
    ? 'The creator has explicitly requested keyword extraction. Return intent discuss. In reply show a concise table of Feeling, Form and Texture drawn from their confirmed brief, relating each to a player action and visible camera scale. Label any proposed details. Leave options empty. Do not claim reference research or produce assets.'
    : input.action === 'assess'
    ? 'The creator explicitly confirmed the brief. Read the attached review rows, weakest axis, evidence confidence, and test. In reply give a specific critique citing their actual creative choices: why the weakest link matters and how to test it. Keep the canonical components and totals unchanged. Do not simulate observed players or market results. Return intent discuss; the board already contains the choices and rubric.'
    : input.action === 'synthesize'
    ? 'The creator just confirmed multiple parts together as ONE creative decision. For synthesisParts, copy each supplied canonical part label exactly and explain its distinct purpose in the selected language. In reply, show how all parts work together in one specific playable example. Respect their order and retain their choices, including original custom terms. Draw from earlier world, art, gameplay or camera choices as available. No new choice, score or question. Do not write to nodes. Return intent discuss; the board has already advanced once.'
    : 'The creator is still working on this board. Do not produce numeric ratings or assessments. When a previously confirmed review is supplied you may explain it. Use intent commit for unambiguous new decisions, edit for revision, compare for differences, more for additional options, discuss otherwise. For commit or edit give decisionText, a concise choice in the creator’s words; for an edit give the corresponding decisionAxis. Capture any additional choices the creator explicitly settles in confirmedAnswers. For an explicit combination in direction, art, gameplay or camera, return every component as a separate string in decisionParts or confirmedAnswers[].parts, preserving their intent and order. Otherwise use an empty parts array. In reply, explain what each selected component contributes to a concrete shared result; never split this into separate questions. Use empty strings/arrays when fields do not apply. On menus, decisionText must be the exact existing label of the action the user selected. Explain comparisons without advancing questions. For more game directions give ten distinct broad settings on the same axis, never specific plot premises. For more, give fresh options for this stage with explanations and game examples, taking account of previously shown/rejected options. Never reopen settled axes except on user request.';
  const evidence = [];
  if (resources.canvas || resources.fileIndex) {
    const {referenceImages, indexedFiles, fileIndexAvailable} = partnerContext(state, resources.canvas, 'assets', resources.fileIndex);
    evidence.push(JSON.stringify({referenceImages, indexedFiles, fileIndexAvailable}));
  }
  return [
    'You are FORGE. Keep discovery in ordinary Codex chat. On confirmation use the same thread’s Miro-style native free canvas. Use only the supplied context; do not call tools or read files. The application controls board decisions, links, scoring math and navigation.',
    state.boardId ? JSON.stringify(collaborationBrief(state, resources.canvas)) : 'This input has no bound board. Keep it in chat until its thread is identified.',
    ...evidence,
    workflow,
    ...(!guidedActions.has(input.action) ? [
      'For design and production discussions, apply Design purpose and handoff first. Use the relevant bundled methods below as needed for the same decision. Gameplay defines the action and consequence, narrative grounds the world logic, and asset planning checks reuse. Apply concept art, modeling, rigging, level building, lighting, effects and playtest only where the intended result warrants that work. Omit unsupported design assignments from the active demo plan and from requests to the creator. The methods are guidance, not permission to execute their tools or evidence that any check was run.',
      productionMethods,
      'When the creator asks what FORGE can do, use the capability checklist below to describe the relevant functions and what is verified or conditional. Return intent discuss, preserve the current plan and choices, and use an empty asset patch. The checklist describes FORGE itself. It is not a list of tasks for the creator.',
      capabilityCatalog,
      'Apply the following FORGE methods on the matching step and skip unrelated methods. Named upstream sources are references for the bundled method. Optional local skills require verification in the tool-enabled task brief. This conversation has no tool execution. Keep engine-specific work on the selected engine and do not claim imported or tested status from a method alone.',
      skillMap
    ] : []),
    directive,
    'Choose workFocus from the actual user request, including on a first free-text turn. Use thinking for independent idea development or comparing creative directions, assets for organizing source files, visual references, versions and reuse, game for the established game discovery or production flow. A general project or collection of materials need not have a game, player, camera or engine. For thinking and assets, the game menu, game-axis commit rules and ten-game-directions instruction above do not apply. Respond to the actual objective using the existing board evidence, with at most one next question and optional relevant options. Keep the same workFocus on short follow-ups, comparisons, option selections and requests for more. Return to game only when the creator wants to resume it. Use intent commit only for an explicit selection or decision, echo its canonical text in decisionText. Edit a partner decision with its targeted nodeId. Treat possibilities and suggestions as discussion. For assets, update the existing assetSummaryPatch from supplied evidence. Do not invent files or infer production approval. For translation or other internal game actions use the current focus or game default.',
    'Use resolvedLocale for your reply. For translation actions translate each supplied missing string, returning exact source and translated value; preserve original content. Briefly explain your response in reply. For ordinary turns with no translation request use an empty translations array.',
    'Before recommending new 3D work consider existing stock assets, their fit at the agreed camera and uses, and any bespoke detail. Record external candidates only with a real known provider and specific asset listing URL from supplied or inspected evidence. Never invent a URL, free price, license, download, approval or compatibility. Use item.sourcing={provider,url,license,licenseUrl,decision}. Unknown license fields may be null for candidate only. Use adapt/adopt once the creator chooses it with an identified license and official terms URL. Cite any verified price/format and remaining work in reason or source. Preserve previous sourcing on unrelated revisions; pass null when an item has no source or an external candidate is explicitly dropped. Keep external sourcing independent of the reusable/focus distinction.',
    'Track grounded changes to the asset inventory in assetSummaryPatch. Use the board’s assetSummary.items and the actual discussion. For unrelated menus, requests for more options, synthesis, assessment, keyword extraction or translation alone return {upsert:[],remove:[],demoPlan:null}. For each new or changed asset supply the complete record, preserving its existing ASCII id across renames, category and status changes. Give a concise source identifying the relevant decision, note or user statement, a reason, and named placements in uses. Use reusable for a shared master with concrete placements, focus for a distinctive clue/interaction/silhouette that merits dedicated design, undecided when evidence is insufficient. Keep candidates proposed. Confirmed requires explicit approval, verified requires actual documented verification. Remove an existing item when the user withdraws it. Retain unrelated items. Write new display text in resolvedLocale, preserving original user wording and contentLocale for retained text.',
    'When the discussion establishes or revises an actual demo scope, put the complete revised plan in assetSummaryPatch.demoPlan. Read the previously saved demoPlan first and retain stable resource and route IDs. Use its canonical language and write display translations separately. Plan each whole playable route and what the creator personally wants to make. Count one row per unique resource, sheet, model or task; mark shared resources with empty routes and name placements in uses. A reference requires its design target IDs and search keywords; an unknown source is null. Do not present a search phrase as a checked asset. Use selectedRoutes=null while comparing, route IDs for confirmed scope. Do not infer selection from a comparison. Omit ungrounded quantities; describe assumptions in the reply. Use demoPlan=null when the plan is unchanged, including unrelated or translation turns. Empty routes and items clear a plan only when explicitly withdrawn.',
    input.action === 'plan-demo' ? planDemo : 'The demoProduction field must be null on this turn.',
    JSON.stringify({state, input})
  ].join('\n');
}

export async function nativeTurn(workspace, state, input) {
  const thread = state.threadId ?? state.boardId;
  const resources = thread && input.action !== 'translate' ? await readBoardResources(workspace, thread, true) : {};
  const prompt = boardPrompt(state, input, resources);
  const binary = process.env.FORGE_CODEX_BIN || (existsSync(DEFAULT_CODEX) ? DEFAULT_CODEX : 'codex');
  const args = ['exec', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check', '-s', 'read-only', '--output-schema', schema, '--json', '-'];
  const child = spawn(binary, args, {
    cwd: workspace, stdio: ['pipe', 'pipe', 'pipe'],
    env: { HOME: process.env.HOME, PATH: process.env.PATH, TMPDIR: process.env.TMPDIR || '/tmp', LANG: 'en_US.UTF-8',
      ...(process.env.CODEX_HOME ? { CODEX_HOME: process.env.CODEX_HOME } : {}) }
  });
  const lines = createInterface({input:child.stdout});
  let answer, completed = false, timedOut = false;
  lines.on('line', line => {
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if (event.type === 'item.completed' && event.item?.type === 'agent_message') answer = event.item.text;
    if (event.type === 'turn.completed') completed = true;
  });
  child.stderr.resume();
  child.stdin.on('error', () => {});
  const ended = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  const timeout = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, 150000);
  const terminate = setTimeout(() => child.kill('SIGKILL'), 155000);
  try {
    child.stdin.end(prompt);
    const code = await ended;
    if (timedOut) throw new Error('Codex response timed out.');
    if (code !== 0 || !completed || !answer) throw new Error('Codex did not return a response. Check the native Codex login and connection.');
    return JSON.parse(answer);
  } finally { clearTimeout(timeout); clearTimeout(terminate); }
}
