import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

// Read-only IndexedDB test double. Native browser behavior is tested separately.
test('standalone store reopens all immutable card snapshots without mutating stored revisions', async () => {
  const id = 'CARD-1234567890123';
  const other = 'CARD-2234567890123';
  const records = [
    { key: `${id}:1`, card: { card_id: id, revision: 1, status: 'draft', intent: 'First' } },
    { key: `${other}:1`, card: { card_id: other, revision: 1, status: 'draft' } },
    { key: `${id}:3`, card: { card_id: id, revision: 3, status: 'approved', intent: 'First', approval: { revision: 3 } } },
    { key: `${id}:2`, card: { card_id: id, revision: 2, status: 'reviewed', intent: 'First' } },
    { key: `${id}:4`, card: { card_id: id, revision: 4, status: 'draft', intent: 'Edited', approval: null } }
  ];
  const original = structuredClone(records);
  const db = { transaction(name) {
    assert.equal(name, 'cards');
    return { objectStore() { return { getAll() {
      const request = {};
      queueMicrotask(() => { request.result = structuredClone(records); request.onsuccess(); });
      return request;
    } }; } };
  } };
  const indexedDB = { open() {
    const request = {};
    queueMicrotask(() => { request.result = db; request.onsuccess(); });
    return request;
  } };
  const context = vm.createContext({ indexedDB, URL, console });
  vm.runInContext(await fs.readFile(new URL('../apps/web/browser-store.js', import.meta.url), 'utf8'), context);
  const store = context.forgeBrowserStore;
  const history = await store.request(`/api/cards/history?id=${id}`);
  const plain = JSON.parse(JSON.stringify(history));
  assert.equal(plain.card_id, id);
  assert.equal(plain.latest_revision, 4);
  assert.deepEqual(plain.revisions.map(row => row.revision), [4, 3, 2, 1]);
  assert.deepEqual(plain.revisions.map(row => row.status), ['draft', 'approved', 'reviewed', 'draft']);
  assert.equal(plain.revisions[1].approval.revision, 3);
  assert.deepEqual(records, original);
  await assert.rejects(store.request('/api/cards/history?id=invalid'), /ID 无效/);
  await assert.rejects(store.request('/api/cards/history?id=CARD-9999999999'), /找不到制作卡/);
  await assert.rejects(store.request(`/api/cards/history?id=${id}`, {}), /此操作尚不可用/);
  records[0].key = `${id}:15`;
  await assert.rejects(store.request(`/api/cards/history?id=${id}`), /历史版本格式无效/);
});
