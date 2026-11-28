import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync, sign } from 'node:crypto';
import { resolveOutput } from '../core/scope.mjs';
import { requireApproval } from '../core/card.mjs';
import { authorizationURL, validateIdentity } from '../integrations/siwc/auth.mjs';

test('out-of-scope paths and symlink escapes are refused', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-scope-'));
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-outside-'));
  try {
    await fs.symlink(outside, path.join(dir, 'link'));
    await assert.rejects(resolveOutput(dir, '../outside.txt'));
    await assert.rejects(resolveOutput(dir, '/tmp/outside.txt'));
    await assert.rejects(resolveOutput(dir, 'link/escape.txt'), /Symlink/);
    assert.equal(await resolveOutput(dir, 'output/manifest.json'), path.join(await fs.realpath(dir), 'output/manifest.json'));
    await assert.rejects(fs.access(path.join(outside, 'escape.txt')));
  } finally { await fs.rm(dir, { recursive: true, force: true }); await fs.rm(outside, { recursive: true, force: true }); }
});

test('ID token validation checks signature, audience, nonce and expiry', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const key = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig' };
  const fetcher = async url => ({ json: async () => url.includes('.well-known') ? { issuer: 'https://auth.openai.com', jwks_uri: 'https://auth.openai.com/jwks' } : { keys: [key] } });
  const token = claims => {
    const encoded = [Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test-key' })).toString('base64url'), Buffer.from(JSON.stringify(claims)).toString('base64url')].join('.');
    return `${encoded}.${sign('RSA-SHA256', Buffer.from(encoded), privateKey).toString('base64url')}`;
  };
  const claims = { iss: 'https://auth.openai.com', aud: 'oaiapp_fixture', nonce: 'fresh', exp: Math.floor(Date.now() / 1000) + 300, sub: 'account' };
  assert.equal((await validateIdentity(token(claims), 'oaiapp_fixture', 'fresh', fetcher)).subject, 'account');
  await assert.rejects(validateIdentity(token(claims), 'other-app', 'fresh', fetcher));
  await assert.rejects(validateIdentity(token(claims), 'oaiapp_fixture', 'wrong-nonce', fetcher));
  await assert.rejects(validateIdentity(token({ ...claims, exp: 1 }), 'oaiapp_fixture', 'fresh', fetcher));
  await assert.rejects(validateIdentity(token(claims).slice(0, -4) + 'abcd', 'oaiapp_fixture', 'fresh', fetcher));
});

test('approval is bound to a specific card revision', () => {
  const card = { status: 'approved', revision: 2, options: ['proxy'], approved_option: 'proxy', approval: { revision: 2, by: 'creator' } };
  assert.doesNotThrow(() => requireApproval(card, 2));
  assert.throws(() => requireApproval({ ...card, approval: { revision: 1 } }, 2));
  assert.throws(() => requireApproval({ ...card, status: 'draft' }, 2));
  assert.throws(() => requireApproval(card, 1));
  assert.throws(() => requireApproval({ ...card, approved_option: 'unreviewed-option' }, 2));
});

test('official registration request includes host, state, nonce and PKCE', () => {
  const url = authorizationURL({ hostId: 'urn:uuid:host', redirectUri: 'http://127.0.0.1:1234/auth/callback', state: 'state', nonce: 'nonce', verifier: 'verifier' });
  assert.equal(url.searchParams.get('client_id'), 'dynamic_agent_client');
  assert.equal(url.searchParams.get('agent_name_hint'), 'forge');
  assert.equal(url.searchParams.get('ext_agent_host_id'), 'urn:uuid:host');
  assert.equal(url.searchParams.get('state'), 'state');
  assert.equal(url.searchParams.get('nonce'), 'nonce');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('scope').includes('chatgpt.tokens.use.direct'), true);
  const again = authorizationURL({ hostId: 'urn:uuid:host', clientId: 'oaiapp_123', redirectUri: 'http://127.0.0.1:1234/auth/callback', state: 'next', nonce: 'fresh', verifier: 'fresh' });
  assert.equal(again.searchParams.has('agent_name_hint'), false);
});
