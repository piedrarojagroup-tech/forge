import { randomUUID } from 'node:crypto';
import { applyAssetSummaryPatch } from './asset-summary.mjs';
import { preparedForgeStep } from './prepared-flow.js';
import { compileDemoProduction } from '../../core/demo-production.mjs';

const axes = new Set(['genre','direction','art','gameplay','camera','platform','audience','goal']);
const mixable = new Set(['genre','direction','art','gameplay','camera']);
const protectedMenus = new Set(['reviewBrief','result','revise','demoPlanning']);

function translations(before = {}, after = {}) {
  return Object.fromEntries([...new Set([...Object.keys(before),...Object.keys(after)])].map(lang =>
    [lang, {...before[lang], ...after[lang]}]));
}

function record(before, after, input, reply) {
  return {
    ...after, revision:(before.revision || 0)+1, lastRequestId:input.requestId,
    languagePreference:input.languagePreference, resolvedLocale:input.resolvedLocale,
    messages:[...(before.messages || []), {role:'user',text:input.text},
      ...(reply ? [{role:'assistant',text:reply,contentLocale:input.resolvedLocale}] : [])],
    previousOptions:[...(before.previousOptions || []),{question:before.question,options:before.options}]
  };
}

function advance(board, label, parts) {
  const stage = board.preparedStage || 'direction';
  if (!mixable.has(stage)) parts = undefined;
  const change = preparedForgeStep(board, label, parts);
  if (!change?.question || !Array.isArray(change.options)) return null;
  const {decisionStage, ...next} = change;
  let nodes = board.nodes;
  const modelSynthesis = {...board.modelSynthesis};
  if (decisionStage) {
    const chosen = change.answers?.[decisionStage] || label;
    const existing = nodes.find(n => n.stage === decisionStage);
    const details = {stage:decisionStage,text:chosen,parts:change.answerParts?.[decisionStage] || [chosen]};
    delete modelSynthesis[decisionStage];
    nodes = existing ? nodes.map(n => n.id === existing.id ? {...n,...details} : n)
      : [...nodes,{id:randomUUID(),...details,parent:nodes.at(-1)?.id || null,author:'user'}];
  }
  return {...board,shownOptions:[],optionBatches:[],...next,nodes,modelSynthesis,
    ...(axes.has(decisionStage) && {briefConfirmed:false,confirmedBrief:null,
      ...(board.demoProduction && {previousDemoProduction:board.demoProduction,demoProduction:null,demoScope:null})}),contentLocale:'zh-Hans',
    translations:translations(board.translations, change.translations)};
}

function checkedParts(board, input) {
  const stage = board.preparedStage || 'direction';
  const invalid = () => Object.assign(new Error('Invalid selection for the current question.'), {status:422});
  const raw = input.selections;
  if (input.action !== 'select' || !Array.isArray(raw) || !raw.length
      || raw.some(v => typeof v !== 'string' || !v.trim())) throw invalid();
  const parts = raw.map(v => v.trim());
  if (new Set(parts).size !== parts.length || (parts.length > 1 && !mixable.has(stage))) throw invalid();
  const custom = input.customSelections ?? [];
  if (!Array.isArray(custom) || custom.some(v => typeof v !== 'string' || !parts.includes(v.trim()))) throw invalid();
  const visible = [...(board.shownOptions || []),...board.options].map(o => typeof o === 'string' ? o : o.label);
  const previous = board.revisingStage === stage ? board.answerParts?.[stage] || [] : [];
  const allowed = new Set([...visible,...previous,...custom.map(v=>v.trim())]);
  if (parts.some(v => !allowed.has(v))) throw invalid();
  return parts;
}

const partnerFocuses = new Set(['thinking', 'assets']);
const menuFields = ['question', 'options', 'shownOptions', 'optionBatches', 'contentLocale', 'creativeSynthesis'];

export function restoreGameMenu(board) {
  if (!board.pausedGameMenu) return board;
  const { workFocus, pausedGameMenu, ...rest } = board;
  for (const key of menuFields) delete rest[key];
  return { ...rest, ...pausedGameMenu };
}

export function partnerMenu(board, focus, turn, locale) {
  if (!partnerFocuses.has(focus)) throw new Error('Unknown creative focus.');
  const sameFocus = board.workFocus === focus;
  const offered = sameFocus ? board.options || [] : [];
  const shown = sameFocus ? board.shownOptions || [] : [];
  const more = turn.intent === 'more';
  const seen = more ? new Set([...shown, ...offered.map(o => o.label || o)]) : new Set();
  const options = [];
  for (const option of turn.options || []) {
    if (!option?.label?.trim() || !option.description?.trim()) throw new Error('Invalid creative option.');
    if (!seen.has(option.label)) options.push({ ...option, contentLocale: locale });
    seen.add(option.label);
  }
  if (more && !options.length) throw new Error('A request for more needs a fresh creative option.');
  const titles = locale === 'en' ? {thinking:'Creative directions', assets:'Asset planning'} :
    {thinking:'梳理创作思路', assets:'统筹项目资产'};
  const nodes = [...board.nodes];
  if (turn.intent === 'commit' && turn.decisionText?.trim()) {
    nodes.push({id:randomUUID(), stage:focus, author:'user', parent:nodes.at(-1)?.id || null,
      text:turn.decisionText.trim(), contentLocale:locale});
  }
  if (turn.intent === 'edit' && turn.nodeId && turn.decisionText?.trim()) {
    const index = nodes.findIndex(n => n.id === turn.nodeId && n.stage === focus);
    if (index < 0) throw new Error('Choose an existing creative decision to edit.');
    nodes[index] = {...nodes[index], text:turn.decisionText.trim(), contentLocale:locale};
  }
  return {...board, workFocus:focus, nodes, pausedGameMenu:board.pausedGameMenu ||
      Object.fromEntries(menuFields.filter(k => Object.hasOwn(board,k)).map(k => [k,board[k]])),
    question:titles[focus], options:turn.intent === 'compare' && !options.length ? offered : options,
    contentLocale:locale, shownOptions:more ? [...new Set([...shown,...offered.map(o => o.label || o)])] : [],
    optionBatches:[], creativeSynthesis:''};
}

async function synthesize(board, next, input, project, generate, parts) {
  const axis = board.preparedStage || 'direction';
  try {
    const result = await generate(project,next,{...input,action:'synthesize',decisionAxis:axis,selections:parts});
    const roles = result?.synthesisParts;
    if (!Array.isArray(roles) || roles.length !== parts.length || !result.reply?.trim()) throw new Error('Incomplete synthesis.');
    const purposes = new Map(roles.map(r => [r.part,r.purpose]));
    if (!parts.every(part => typeof purposes.get(part) === 'string' && purposes.get(part).trim())) throw new Error('Missing component.');
    const locale = input.resolvedLocale;
    const narrative = parts.map(part => (next.translations?.[locale]?.[part] || part)+' — '+purposes.get(part)).concat(result.reply).join('\n');
    const modelSynthesis = {...next.modelSynthesis,[axis]:{locale,parts:parts.map(part=>({part,purpose:purposes.get(part)})),example:result.reply}};
    const rendered = next.creativeSynthesis
      ? translations(next.translations,{[locale]:{[next.creativeSynthesis]:narrative}}) : next.translations;
    return record(board,{...next,modelSynthesis,translations:rendered},input,narrative);
  } catch {
    const reply = next.translations?.[input.resolvedLocale]?.[next.creativeSynthesis] || next.creativeSynthesis;
    return record(board,next,input,reply);
  }
}

function selectedLabel(board, input) {
  if (!['select','message',undefined].includes(input.action)) return;
  const key = input.selection || input.text.trim();
  for (const option of board.options) {
    const label = typeof option === 'string' ? option : option.label;
    if (label === key || option.id === key || board.translations?.[input.resolvedLocale]?.[label] === key) return label;
  }
}

function moreOptions(board) {
  let batches = board.optionBatches || [];
  let strings = board.translations;
  if (!batches.length) {
    const extra = preparedForgeStep(board, null);
    batches = extra?.optionBatches || [];
    strings = translations(strings, extra?.translations);
  }
  const seen = new Set([...(board.shownOptions || []),...board.options.map(o => o.label || o)]);
  const remaining = batches.map(batch => (batch.options || batch).filter(o => !seen.has(o.label || o))).filter(b=>b.length);
  if (!remaining.length) return;
  const [options,...rest] = remaining;
  return {...board,options,optionBatches:rest,shownOptions:[...seen],translations:strings};
}

function assessmentReady(board, next) {
  return board.preparedStage === 'reviewBrief' && next?.preparedStage === 'result' && !!next.review;
}

async function settle(board, next, input, project, generate, reply = '') {
  if (next.preparedStage === 'demoPlanning' && next.demoScope) {
    if (next.demoProduction?.status==='accepted' && board.demoProduction?.status==='proposal') {
      const assetSummary=applyAssetSummaryPatch(board.assetSummary,{demoPlan:next.demoProduction.activePlan},input.resolvedLocale);
      const accepted = preparedForgeStep(next,'重新生成制作提案');
      const {decisionStage, ...menu} = accepted;
      const message = input.resolvedLocale === 'en' ? 'Route and asset scope saved. Start from the level preview.' : '已保存路线和资产范围。先从关卡预览确认布局和互动位置。';
      return record(board,{...next,...menu,assetSummary,translations:translations(next.translations,menu.translations)},input,message);
    }
    try {
      const proposed = await generate(project,next,{...input,action:'plan-demo'});
      const demoProduction = compileDemoProduction(next,proposed?.demoProduction);
      const prepared=preparedForgeStep({...next,demoProduction},'重新生成制作提案');
      return record(board,{...next,options:prepared.options,translations:translations(next.translations,prepared.translations),
        previousDemoProduction:board.demoProduction ?? next.previousDemoProduction, demoProduction},input,proposed.reply?.trim());
    } catch {
      const message = input.resolvedLocale === 'en'
        ? 'Your Demo fidelity is saved. A valid level and asset draft is not available yet. Select Regenerate draft plan to retry.'
        : 'Demo 完成程度已保存。这轮没能生成可用的关卡和资产草案，点「重新生成制作提案」重试。';
      return record(board,next,input,message);
    }
  }
  if (board.preparedStage === 'result' && next.preparedStage === 'keywords') {
    const result = await generate(project,next,{...input,action:'keywords'});
    if (!result?.reply?.trim()) throw new Error('Missing keyword analysis.');
    reply = result.reply;
  }
  if (assessmentReady(board,next)) {
    next = {...next,briefConfirmed:true,confirmedBrief:board.briefSummary,briefSummary:board.briefSummary};
    try {
      const critique = await generate(project, next, {...input,action:'assess'});
      if (typeof critique?.reply !== 'string' || !critique.reply.trim()) throw new Error('Missing assessment.');
      // The model explains the confirmed rubric; the displayed components and total come from the shared scorer.
      next = {...next,review:{...next.review,analysis:critique.reply,analysisStatus:'ready'}};
      reply = critique.reply;
    } catch {
      reply = input.resolvedLocale === 'en'
        ? 'Your virtual rubric is ready. The additional Codex interpretation is currently unavailable.'
        : '虚拟评分已完成。本轮暂时无法取得 Codex 的补充解读。';
      next = {...next,review:{...next.review,analysisStatus:'unavailable'}};
    }
  }
  return record(board,next,input,reply);
}

export async function discover(board,input,project,generate) {
  board = {...board,resolvedLocale:input.resolvedLocale};
  if (!board.workFocus && Object.hasOwn(input,'selections')) {
    const parts = checkedParts(board,input);
    const label = parts.join('＋');
    const next = advance(board,label,parts);
    if (!next) throw Object.assign(new Error('Selection is not available on this stage.'), {status:422});
    if (parts.length > 1) return synthesize(board,next,input,project,generate,parts);
    return settle(board,next,input,project,generate);
  }
  const label = !board.workFocus && selectedLabel(board,input);
  if (label) {
    const next = advance(board,label);
    if (next) return settle(board,next,input,project,generate);
  }
  if (!board.workFocus && input.action === 'more') {
    const next = moreOptions(board);
    if (next) return record(board,next,input,'');
  }
  const model = await generate(project,board,input);
  if (!model || !['commit','edit','compare','more','discuss'].includes(model.intent)) throw new Error('Invalid decision intent.');
  board = {...board,assetSummary:applyAssetSummaryPatch(board.assetSummary,model.assetSummaryPatch,input.resolvedLocale)};
  const focus = model.workFocus || board.workFocus || 'game';
  if (partnerFocuses.has(focus)) {
    if (typeof model.reply !== 'string' || !Array.isArray(model.options)) throw new Error('Invalid creative response.');
    const next = partnerMenu(board,focus,{...model,nodeId:input.nodeId,
      intent:input.action === 'more' ? 'more' : model.intent},input.resolvedLocale);
    return record(board,next,input,model.reply);
  }
  if (board.workFocus) board = restoreGameMenu(board);
  const stage = board.preparedStage || 'direction';
  const confirmed = typeof model.decisionText === 'string' && model.decisionText.trim();
  if (confirmed && model.intent === 'commit' && input.action !== 'more') {
    if (stage === 'reviewBrief' && model.decisionText.trim() === '确认简报并评分') {
      // The estimate is shown only after an explicit confirmation in this turn.
      const confirmation = /^(?:确认(?:简报)?(?:并评分)?|可以评分(?:了)?|确认评分|确认开始评分|yes(?:,? (?:score it|confirm))?|confirm(?: brief)?(?: and score)?|score it)[.!。！\s]*$/i;
      if (!confirmation.test(input.text.trim())) return record(board,board,input,model.reply);
    }
    let next = advance(board,model.decisionText.trim(),model.decisionParts);
    if (next && axes.has(stage) && Array.isArray(model.confirmedAnswers)) {
      // Accept extra, explicitly settled decisions without restarting their stages.
      for (const axis of axes) {
        const extra = model.confirmedAnswers.find(item => item?.axis === axis);
        const choice = extra?.choice;
        if (axis === stage || next.answers?.[axis] || typeof choice !== 'string' || !choice.trim()) continue;
        next = advance({...next,preparedStage:axis}, choice.trim(),extra.parts) || next;
      }
    }
    if (next) return settle(board,next,input,project,generate,model.reply);
  }
  if (confirmed && model.intent === 'edit' && input.action !== 'more') {
    const targeted = input.nodeId && board.nodes.find(n=>n.id===input.nodeId);
    const axis = targeted?.stage || model.decisionAxis;
    if (axes.has(axis) && board.answers?.[axis]) {
      // A completed brief changes only after the creator edits a settled answer. Return to its confirmation stage.
      const revised = advance({...board,preparedStage:axis,revisingStage:axis,review:null},model.decisionText.trim(),model.decisionParts);
      if (revised?.answers) return settle(board,revised,input,project,generate,model.reply);
    }
  }
  if (typeof model.reply !== 'string' || !Array.isArray(model.options)
      || !model.options.every(o => typeof o.label==='string' && typeof o.description==='string')) throw new Error('Invalid creative response.');
  // Comparisons and exploratory replies retain the pending choice and every confirmed answer.
  let next = board;
  if (model.intent === 'more' || input.action === 'more') {
    const offered = new Set([...(board.shownOptions || []),...board.options.map(o=>o.label || o)]);
    const fresh = new Map();
    function collect(items) {
      for (const item of items || []) {
        if (typeof item?.label !== 'string' || typeof item.description !== 'string') continue;
        const label = item.label.trim();
        if (label && item.description.trim() && !offered.has(label) && !fresh.has(label)) fresh.set(label,{...item,label,contentLocale:input.resolvedLocale});
      }
    }
    collect(model.options);
    if (stage === 'direction' && fresh.size < 10) {
      const followup = await generate(project,{...board,shownOptions:[...offered,...fresh.keys()]},{...input,action:'more'});
      collect(followup?.options);
      if (fresh.size < 10) throw new Error('The additional game directions did not form a complete batch.');
    }
    const options = [...fresh.values()];
    if (options.length && !protectedMenus.has(stage)) next = {...board,options:stage==='direction'?options.slice(0,10):options,shownOptions:[...offered],optionBatches:[]};
  }
  return record(board,next,input,model.reply);
}
