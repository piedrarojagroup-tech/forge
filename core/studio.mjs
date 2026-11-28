import fs from 'node:fs/promises';
import path from 'node:path';
import { randomInt, createHash } from 'node:crypto';
import { loadIntake } from './intake.mjs';

const options = ['proxy', 'production', 'experimental'];
const cardPattern = /^CARD-[0-9]{10,24}$/;
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const cardDigest = card => digest({ ...card, content_hash: undefined, approval: undefined });
function text(value, label, max = 12000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${label}不能为空，且不能超过 ${max} 字`);
  return value.trim();
}
function cardFolder(dataDir, id) {
  if (!cardPattern.test(id || '')) throw Object.assign(new Error('制作卡 ID 无效'), { httpStatus: 400 });
  return path.join(dataDir, 'cards', id);
}
async function saveRevision(dataDir, card) {
  const folder = cardFolder(dataDir, card.card_id);
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  card.content_hash = cardDigest(card);
  if (card.approval) card.approval.content_hash = card.content_hash;
  const temp = path.join(folder, `${card.revision}-${randomInt(100000, 1000000)}.tmp`);
  try {
    await fs.writeFile(temp, JSON.stringify(card, null, 2), { flag: 'wx', mode: 0o600 });
    await fs.link(temp, path.join(folder, `${card.revision}.json`));
  } finally { await fs.rm(temp, { force: true }); }
}
async function revisionNumbers(folder) {
  let entries;
  try { entries = await fs.readdir(folder, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') throw Object.assign(new Error('找不到制作卡'), { httpStatus: 404 }); throw error; }
  const revisions = entries.filter(entry => entry.isFile() && /^[1-9][0-9]*\.json$/.test(entry.name)).map(entry => Number(entry.name.slice(0, -5))).filter(Number.isSafeInteger).sort((a, b) => b - a);
  if (!revisions.length) throw Object.assign(new Error('找不到制作卡'), { httpStatus: 404 });
  return revisions;
}
async function readRevision(folder, id, revision) {
  const card = JSON.parse(await fs.readFile(path.join(folder, `${revision}.json`), 'utf8'));
  if (card.card_id !== id || card.revision !== revision || card.content_hash !== cardDigest(card) || (card.approval && card.approval.content_hash !== card.content_hash)) throw new Error('制作卡内容校验失败，请检查本地文件');
  return card;
}
export async function loadStudioCard(dataDir, id) {
  const folder = cardFolder(dataDir, id);
  const [latest] = await revisionNumbers(folder);
  return readRevision(folder, id, latest);
}
export async function listStudioCardHistory(dataDir, id) {
  const folder = cardFolder(dataDir, id);
  const numbers = await revisionNumbers(folder);
  const revisions = [];
  // Read exactly the immutable files that existed when the listing began.
  // A later revision may be committed concurrently without altering this view.
  for (const number of numbers) revisions.push(await readRevision(folder, id, number));
  return { card_id: id, latest_revision: numbers[0], revisions };
}
export async function listStudioCards(dataDir) {
  let entries;
  try { entries = await fs.readdir(path.join(dataDir, 'cards')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const cards = await Promise.all(entries.filter(id => cardPattern.test(id)).map(id => loadStudioCard(dataDir, id)));
  return cards.sort((a, b) => b.created_at.localeCompare(a.created_at));
}
export async function createStudioCard(dataDir, request) {
  if (request.card_id) return editStudioCard(dataDir, request);
  const intake = await loadIntake(dataDir, request.intake_id);
  if (!options.includes(request.option)) throw new Error('请选择代理验证、正式制作或研发实验');
  const id = `CARD-${Date.now()}${randomInt(1000, 10000)}`;
  const gdd = text(request.gdd_text, '玩法规则');
  const card = {
    schema_version: 1, card_id: id, revision: 1, project_id: 'creative',
    created_at: new Date().toISOString(), source: 'human_authored',
    intent: text(request.intent, '制作意图'), player_value: text(request.player_value, '玩家价值'),
    intake_id: intake.id, input_versions: [{ id: intake.id, revision: intake.revision }],
    source_hash: digest({ idea: intake.idea, revision: intake.revision, image: intake.image }),
    gdd_text: gdd, gdd_refs: [`RULE-${id}`],
    options, selected_option: request.option, approved_option: null,
    constraints: { new_paid_spend: 0 },
    allowed_outputs: [`production/${id}/`],
    acceptance: text(request.acceptance, '验收条件').split('\n').map(line => line.trim()).filter(Boolean),
    dependencies: [
      { id: intake.id, type: 'creative_intent', revision: intake.revision },
      { id: `RULE-${id}`, type: 'gameplay_rule', revision: 1 },
      { id: `ASSET-${id}`, type: 'asset', state: 'unscoped' },
      { id: `TEST-${id}`, type: 'test', state: 'proposed' }
    ],
    status: 'draft', approval: null, evidence: [],
    limitations: ['人工填写的制作卡；AI 未审查可行性。', '通用制作执行尚未实现；批准此卡不会自动启动执行。']
  };
  await saveRevision(dataDir, card);
  return card;
}

// Serialize changes in the trusted process so two clicks cannot approve the
// same revision concurrently. Each transition leaves a new immutable file.
let transitions = Promise.resolve();
export function editStudioCard(dataDir, request) {
  const task = transitions.then(async () => {
    const card = await loadStudioCard(dataDir, request.card_id);
    if (!Number.isInteger(request.revision) || card.revision !== request.revision) throw new Error('制作卡版本已经变化，请重新打开后再操作');
    if (!options.includes(request.option)) throw new Error('请选择一种有效制作路径');
    const intake = await loadIntake(dataDir, card.intake_id);
    const next = { ...card, revision: card.revision + 1, updated_at: new Date().toISOString(),
      intent: text(request.intent, '制作意图'), player_value: text(request.player_value, '玩家价值'),
      gdd_text: text(request.gdd_text, '玩法规则'), selected_option: request.option,
      acceptance: text(request.acceptance, '验收条件').split('\n').map(line => line.trim()).filter(Boolean),
      source_hash: digest({ idea: intake.idea, revision: intake.revision, image: intake.image }),
      status: 'draft', approval: null, approved_option: null, evidence: [] };
    next.dependencies = card.dependencies.map(node => node.type === 'gameplay_rule' ? { ...node, revision: next.revision } : node);
    await saveRevision(dataDir, next);
    return next;
  });
  transitions = task.catch(() => {});
  return task;
}
export function transitionStudioCard(dataDir, request) {
  const task = transitions.then(async () => {
    const card = await loadStudioCard(dataDir, request.card_id);
    if (!Number.isInteger(request.revision) || card.revision !== request.revision) throw new Error('制作卡版本已经变化，请重新打开后再操作');
    const intake = await loadIntake(dataDir, card.intake_id);
    if (card.source_hash !== digest({ idea: intake.idea, revision: intake.revision, image: intake.image })) throw new Error('创意输入已经变化，请先重建制作卡');
    const next = { ...card, revision: card.revision + 1, updated_at: new Date().toISOString() };
    if (request.action === 'review') {
      if (card.status !== 'draft') throw new Error('只有草稿可以送审');
      next.status = 'reviewed';
    } else if (request.action === 'approve') {
      if (card.status !== 'reviewed') throw new Error('请先审阅制作卡，再批准当前版本');
      next.status = 'approved'; next.approved_option = card.selected_option;
      next.approval = { by: 'local_creator', revision: next.revision, reviewed_revision: card.revision, at: next.updated_at };
    } else if (request.action === 'revise') {
      next.status = 'draft'; next.approval = null; next.approved_option = null;
    } else if (request.action === 'reject') {
      next.status = 'rejected'; next.approval = null; next.approved_option = null;
    } else throw new Error('不支持这个制作卡操作');
    await saveRevision(dataDir, next);
    return next;
  });
  transitions = task.catch(() => {});
  return task;
}
