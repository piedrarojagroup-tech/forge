import { publishAssetSummary } from './publish-asset-summary.mjs';
import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { prepare, projectPath } from './live-server.mjs';
import { partnerMenu, restoreGameMenu } from './discovery.mjs';
import { gameDiscoveryStages, preparedForgeStep } from './prepared-flow.js';
import { computeForgeReview } from './review.js';
import { applyAssetSummaryPatch, emptyAssetSummary } from './asset-summary.mjs';
import {readProjectLanguage} from './language.mjs';
import { compileDemoProduction } from '../../core/demo-production.mjs';

const readable = value => typeof value === 'string' && !!value.trim();
const optionLabel = option => option.label || option;
const requireThat = (condition, message) => { if (!condition) throw new Error(message); };

function mergeTranslations(...tables) {
  const result = {};
  for (const table of tables) {
    for (const [locale, entries] of Object.entries(table || {})) {
      requireThat(['en','zh-Hans'].includes(locale) && entries && typeof entries === 'object' &&
        !Array.isArray(entries) && Object.values(entries).every(readable), 'Invalid translations');
      result[locale] = {...result[locale], ...entries};
    }
  }
  return result;
}

function chooseCanvas(board, turn) {
  const provider = turn.provider;
  requireThat(['chat', 'open-canvas', 'miro'].includes(provider), 'Choose chat, Open Canvas or Miro.');
  const canvasPreference = { provider };
  if (turn.boardUrl !== undefined) {
    requireThat(provider === 'miro' && readable(turn.boardUrl), 'Provide an HTTPS Miro board URL.');
    const url = URL.parse(turn.boardUrl);
    requireThat(url && url.origin === 'https://miro.com' && !url.username && !url.password &&
      /^\/app\/board\/[a-z0-9_=-]+\/?$/i.test(url.pathname), 'Provide an HTTPS Miro board URL.');
    canvasPreference.url = 'https://miro.com' + url.pathname.replace(/\/$/, '') + '/';
  } else if (provider === 'miro' && board.canvasPreference?.provider === 'miro' && board.canvasPreference.url) {
    canvasPreference.url = board.canvasPreference.url;
  }
  return { ...board, canvasPreference, revision: (board.revision || 0) + 1, lastRequestId: turn.requestId };
}

export function applyChatTurn(board, turn) {
  requireThat(readable(turn.requestId) && readable(turn.text), 'Missing request ID or user text');
  if (turn.requestId === board.lastRequestId) return board;
  requireThat((board.revision || 0) === turn.revision, 'Revision changed; reread the board');
  if (turn.action === 'chooseCanvas') return chooseCanvas(board, turn);
  const locale = board.languagePreference && board.languagePreference !== 'auto' ? board.languagePreference :
    turn.resolvedLocale || board.resolvedLocale || board.contentLocale || 'zh-Hans';
  requireThat(['zh-Hans','en'].includes(locale), 'Unsupported prompt locale');
  const focus = turn.workFocus ?? board.workFocus ?? 'game';
  requireThat(['game','thinking','assets'].includes(focus), 'Unknown creative focus');
  if (focus === 'game' && board.workFocus) board = restoreGameMenu(board);
  const stages = gameDiscoveryStages(board);
  const stage = board.preparedStage || stages.find(key => !board.answers?.[key]) || 'reviewBrief';
  const axis = turn.axis || stage;
  const parts = turn.parts;
  let next = {...board}, prepared;
  let assetSummaryPatch = turn.assetSummaryPatch;
  if (focus !== 'game') {
    requireThat(['discuss','compare','more','commit','edit'].includes(turn.action), 'Invalid creative conversation action');
    if (['commit','edit'].includes(turn.action)) {
      requireThat(readable(turn.decisionText) && (turn.action !== 'edit' || readable(turn.nodeId)), 'Identify the creative decision');
    }
    next = partnerMenu(board,focus,{...turn,intent:turn.action},locale);
  } else if (['draft','commit','edit'].includes(turn.action)) {
    requireThat(stages.includes(axis) && (turn.action === 'edit' ? !!board.answers?.[axis] : axis === stage),
      'Choose the current stage or edit a confirmed decision');
    requireThat(Array.isArray(parts) && parts.every(readable) && new Set(parts).size === parts.length, 'Invalid choices');
    if (turn.action === 'draft') {
      next.draftParts = {...board.draftParts,[axis]:parts};
    } else {
      requireThat(parts.length > 0, 'A confirmed decision needs a choice');
      const choice = parts.join('＋');
      prepared = preparedForgeStep({...board,preparedStage:axis},choice,parts);
      const existing = board.nodes.find(n => n.stage === axis) ||
        (board.answers?.[axis] && board.nodes.find((n,i) => !n.stage && stages[i] === axis && n.text === board.answers[axis]));
      const decision = {stage:axis,text:choice,parts,author:'user'};
      const nodes = existing ? board.nodes.map(n => n === existing ? {...n,...decision} : n) :
        [...board.nodes,{id:randomUUID(),parent:board.nodes.at(-1)?.id || null,...decision}];
      next = {...board,...prepared,nodes,review:null,briefConfirmed:false,confirmedBrief:null,
        contentLocale:'zh-Hans',shownOptions:[],draftParts:{...board.draftParts},
        ...(board.demoProduction && {previousDemoProduction:board.demoProduction,demoProduction:null,demoScope:null})};
      delete next.draftParts[axis];
      delete next.decisionStage;
    }
  } else if (turn.action === 'setDemoScope') {
    requireThat(board.briefConfirmed && ['result','keywords','demoPlanning','complete'].includes(stage), 'Confirm the brief before selecting Demo fidelity');
    prepared = preparedForgeStep({...board,preparedStage:'result'},turn.scopeLabel);
    requireThat(prepared?.demoScope, 'Choose one of the prepared levels of Demo fidelity');
    next = {...board,...prepared};
  } else if (turn.action === 'planDemo') {
    requireThat(stage === 'demoPlanning', 'Select Demo fidelity before writing a production proposal');
    next.demoProduction = compileDemoProduction(board,turn.demoProduction);
    next.previousDemoProduction = board.demoProduction ?? board.previousDemoProduction;
    prepared = preparedForgeStep(next,'重新生成制作提案');
    next.options=prepared.options;
  } else if (turn.action === 'acceptDemoPlan') {
    requireThat(stage === 'demoPlanning' && board.demoProduction?.status === 'proposal', 'Prepare the Demo proposal before accepting it');
    next.demoProduction={...board.demoProduction,status:'accepted'};
    prepared=preparedForgeStep(next,'重新生成制作提案');
    next.options=prepared.options;
    assetSummaryPatch={...assetSummaryPatch,demoPlan:next.demoProduction.activePlan};
  } else if (turn.action === 'confirmBrief') {
    requireThat(stage === 'reviewBrief' && stages.every(key=>readable(board.answers?.[key])) &&
      readable(board.briefSummary) && turn.briefSummary === undefined, 'Confirmation requires the previously presented complete brief');
    prepared = preparedForgeStep(board,'确认简报并评分');
    next = {...board,...prepared,contentLocale:'zh-Hans',briefConfirmed:true,confirmedBrief:board.briefSummary,
      briefSummary:board.briefSummary,review:computeForgeReview(board)};
  } else {
    requireThat(['more','compare','discuss'].includes(turn.action), 'Unknown chat action');
  }
  if (turn.briefSummary !== undefined) {
    requireThat(next.preparedStage === 'reviewBrief' && readable(turn.briefSummary), 'A summary needs all decisions');
    next.briefSummary = turn.briefSummary;
    next.briefContentLocale = locale;
  }
  if (focus === 'game' && turn.options !== undefined) {
    requireThat(Array.isArray(turn.options) && turn.options.length && turn.options.every(o=>readable(o.label) && readable(o.description)), 'Invalid options');
    next.options = turn.options.map(o=>({...o,contentLocale:locale}));
  }
  if (focus === 'game' && turn.action === 'more') {
    const offered = new Set([...(board.shownOptions || []),...board.options].map(optionLabel));
    const newLabels = (turn.options || []).map(optionLabel);
    requireThat(newLabels.length && new Set(newLabels).size === newLabels.length && newLabels.every(label=>!offered.has(label)), 'More needs fresh options for the current question');
    if (stage === 'direction') requireThat(newLabels.length === 10, 'Offer ten distinct game directions in this batch');
    next.shownOptions = [...offered];
    next.optionBatches = [];
  }
  if (turn.question !== undefined) {
    requireThat(readable(turn.question), 'Empty question');
    next.question = turn.question;
    next.contentLocale = locale;
  }
  next.translations = mergeTranslations(board.translations,prepared?.translations,turn.translations);
  if (next.preparedStage === 'reviewBrief' && next.briefSummary && !turn.briefSummary && prepared) next.briefContentLocale = 'zh-Hans';
  next.assetSummary = applyAssetSummaryPatch(board.assetSummary, assetSummaryPatch, locale);
  if (turn.rejectedVisual !== undefined) {
    requireThat(turn.action === 'discuss' && readable(turn.rejectedVisual), 'Invalid visual rejection');
    next.rejectedVisuals = [...new Set([...(board.rejectedVisuals || []), turn.rejectedVisual])];
  }
  next.resolvedLocale = locale;
  next.revision = (board.revision || 0)+1;
  next.lastRequestId = turn.requestId;
  next.messages = [...(board.messages || []),{role:'user',text:turn.text}];
  if (readable(turn.reply)) next.messages.push({role:'assistant',text:turn.reply,contentLocale:locale});
  return next;
}

export async function chatState(thread, turn, project = projectPath, seedFile = 'theme-menu.json') {
  const {stateFile, boards} = await prepare(thread,project,seedFile);
  const load = async () => {
    const state = JSON.parse(await readFile(stateFile,'utf8'));
    state.languagePreference = await readProjectLanguage(boards) ?? state.languagePreference;
    state.assetSummary ??= emptyAssetSummary();
    return state;
  };
  if (!turn) return load();
  // The OS releases SQLite's writer lock even if Codex exits during a turn.
  const { DatabaseSync } = await import('node:sqlite');
  const guard = new DatabaseSync(join(dirname(stateFile),'chat-lock.sqlite'));
  const temporary = stateFile+'.'+randomUUID();
  try {
    guard.exec('PRAGMA busy_timeout=2000; BEGIN IMMEDIATE');
    const original = await load();
    const updated = applyChatTurn(original, turn);
    if (updated !== original) {
      await writeFile(temporary, JSON.stringify(updated,null,2),{flag:'wx',mode:0o600});
      await rename(temporary,stateFile);
    }
    await publishAssetSummary(project, thread);
    return updated;
  } finally {
    guard.close();
    await rm(temporary,{force:true});
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const {values} = parseArgs({options:{thread:{type:'string'},apply:{type:'boolean'}}});
  let turn;
  if (values.apply) {
    let text = '';
    for await (const chunk of process.stdin) text += chunk;
    turn = JSON.parse(text);
  }
  console.log(JSON.stringify(await chatState(values.thread,turn,projectPath,'chat-first.json')));
}
