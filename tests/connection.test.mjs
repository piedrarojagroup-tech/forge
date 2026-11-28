import test from 'node:test';
import assert from 'node:assert/strict';
import { describeSession, hasPlanPermission } from '../integrations/siwc/auth.mjs';

const profile = { subject: 'test-subject', client_id: 'test-client', workspace: 'test-workspace', email: 'fixture@example.invalid', scope: 'resource.invoke chatgpt.tokens.use.direct', expires_at: Date.parse('2030-01-01T00:00:00Z'), access_token: 'synthetic-test-value', refresh_token: 'synthetic-test-value' };
const verification = { subject: profile.subject, client_id: profile.client_id, workspace: profile.workspace, model: 'test-model', at: '2026-11-25T00:00:00Z' };

test('identity and plan permission remain distinct, renderer receives no token fields', () => {
  assert.equal(describeSession(null).connected, false);
  for (const scope of ['', 'resource.invoke', 'chatgpt.tokens.use.direct']) {
    assert.equal(hasPlanPermission({ ...profile, scope }), false);
    const state = describeSession({ ...profile, scope }, verification);
    assert.equal(state.connected, true);
    assert.equal(state.sharing, false);
    assert.equal(state.inference_verified, false);
  }
  const state = describeSession(profile, verification);
  assert.equal(state.sharing, true);
  assert.equal(state.inference_verified, true);
  assert.equal(state.selected_model, verification.model);
  assert.equal(state.expires_at, '2030-01-01T00:00:00.000Z');
  assert.doesNotMatch(JSON.stringify(state), /synthetic-test-value|access_token|refresh_token/);
});

test('verification must match account, client, and workspace', () => {
  for (const last of [null, { client_id: profile.client_id, at: verification.at }, ...['client_id', 'workspace', 'subject'].map(field => ({ ...verification, [field]: 'unrelated' }))]) {
    const state = describeSession(profile, last);
    assert.equal(state.inference_verified, false);
    assert.equal(state.last_verified_at, null);
  }
  assert.equal(describeSession(profile, verification).inference_verified, true);
});
