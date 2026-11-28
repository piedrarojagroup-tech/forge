import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createIntake } from '../core/intake.mjs';
import { createStudioCard, loadStudioCard, listStudioCardHistory, transitionStudioCard } from '../core/studio.mjs';

test('human cards preserve old revisions, require review and reject stale approvals', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-studio-'));
  try {
    const intake = await createIntake(dir, 'An original spatial interaction');
    const card = await createStudioCard(dir, { intake_id: intake.id, intent: 'Test one interaction', player_value: 'Choose a different route', gdd_text: 'One action changes one object state', option: 'proxy', acceptance: 'State changes\nPlayer can reset' });
    const request = { card_id: card.card_id, revision: card.revision };
    await assert.rejects(transitionStudioCard(dir, { ...request, action: 'approve' }), /先审阅/);
    const reviewed = await transitionStudioCard(dir, { ...request, action: 'review' });
    const approved = await transitionStudioCard(dir, { ...request, revision: reviewed.revision, action: 'approve' });
    assert.equal(approved.approval.revision, approved.revision);
    assert.equal(approved.approved_option, 'proxy');
    await assert.rejects(transitionStudioCard(dir, { ...request, action: 'approve' }), /版本已经变化/);
    const revised = await transitionStudioCard(dir, { ...request, revision: approved.revision, action: 'revise' });
    assert.equal(revised.status, 'draft');
    assert.equal(revised.approval, null);
    const original = JSON.parse(await fs.readFile(path.join(dir, 'cards', card.card_id, '1.json')));
    assert.equal(original.status, 'draft');
    assert.equal((await loadStudioCard(dir, card.card_id)).revision, revised.revision);
    const edited = await createStudioCard(dir, { card_id: card.card_id, revision: revised.revision, intent: 'Change the exit route', player_value: card.player_value, gdd_text: card.gdd_text, option: 'experimental', acceptance: 'Route change is reversible' });
    assert.equal(edited.card_id, card.card_id);
    assert.equal(edited.revision, revised.revision + 1);
    assert.equal(edited.approval, null);
    assert.equal(edited.intent, 'Change the exit route');
    const history = await listStudioCardHistory(dir, card.card_id);
    assert.equal(history.card_id, card.card_id);
    assert.equal(history.latest_revision, 5);
    assert.deepEqual(history.revisions.map(row => row.revision), [5, 4, 3, 2, 1]);
    assert.deepEqual(history.revisions.map(row => row.status), ['draft', 'draft', 'approved', 'reviewed', 'draft']);
    assert.deepEqual(history.revisions[2].approval, approved.approval);
    assert.deepEqual(history.revisions[4], original);
    await assert.rejects(listStudioCardHistory(dir, 'invalid'), /ID 无效/);
    await assert.rejects(listStudioCardHistory(dir, 'CARD-1234567890'), /找不到制作卡/);
    const savedFile = path.join(dir, 'cards', card.card_id, `${edited.revision}.json`);
    await fs.writeFile(savedFile, JSON.stringify({ ...edited, intent: 'Silent modification' }));
    await assert.rejects(loadStudioCard(dir, card.card_id), /内容校验失败/);
    await assert.rejects(listStudioCardHistory(dir, card.card_id), /内容校验失败/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
