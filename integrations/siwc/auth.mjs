import fs from 'node:fs/promises';
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync, unlinkSync, chmodSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { randomUUID, randomBytes, createHash, createPublicKey, verify } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const AUTH = 'https://auth.openai.com';
const RESOURCE = 'https://api.openai.com/v1';
const SCOPE = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const DATA_DIR = process.env.FORGE_DATA_DIR || path.join(os.homedir(), 'Library', 'Application Support', 'FORGE');
const sourceDir = path.dirname(fileURLToPath(import.meta.url));
const keychainBinary = path.join(DATA_DIR, 'keychain');
const protectedFile = path.join(DATA_DIR, 'credentials.json');
const verificationFile = path.join(DATA_DIR, 'verification.json');

export async function localData() {
  await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  return DATA_DIR;
}

async function metadata() {
  await localData();
  try { return JSON.parse(await fs.readFile(path.join(DATA_DIR, 'host.json'), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

async function saveHost(data) {
  await localData();
  const tmp = path.join(DATA_DIR, `host-${randomUUID()}.tmp`);
  await fs.writeFile(tmp, JSON.stringify(data) + '\n', { mode: 0o600, flag: 'wx' });
  await fs.rename(tmp, path.join(DATA_DIR, 'host.json'));
}

export async function host() {
  const previous = await metadata();
  if (previous) return previous;
  const fresh = { ext_agent_host_id: `urn:uuid:${randomUUID()}`, client_id: null };
  await saveHost(fresh);
  return fresh;
}

function keychain(operation, value) {
  if (process.platform !== 'darwin') throw new Error('OS credential store is not implemented on this platform');
  if (operation === 'read' && !existsSync(DATA_DIR)) return null;
  mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  try { execFileSync('test', ['-x', keychainBinary]); }
  catch {
    execFileSync('swiftc', [path.join(sourceDir, 'keychain.swift'), '-o', keychainBinary], { stdio: 'pipe' });
  }
  try { return execFileSync(keychainBinary, [operation], { input: value, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch (error) {
    if (operation === 'read' && error.status === 4) return null;
    throw new Error(`macOS Keychain ${operation} failed (exit ${error.status ?? 'unknown'})`);
  }
}

export function loadProfile() {
  if (existsSync(protectedFile)) return JSON.parse(readFileSync(protectedFile, 'utf8'));
  let data;
  try { data = keychain('read'); }
  catch (error) {
    if (process.env.FORGE_ALLOW_FILE_CREDENTIALS === '1') return null;
    throw error;
  }
  return data ? JSON.parse(data) : null;
}

function saveProfile(profile) {
  const serialized = JSON.stringify(profile);
  try { keychain('write', serialized); if (existsSync(protectedFile)) unlinkSync(protectedFile); }
  catch (error) {
    if (process.env.FORGE_ALLOW_FILE_CREDENTIALS !== '1') throw new Error(`${error.message}. To explicitly allow the owner-only 0600 file fallback, set FORGE_ALLOW_FILE_CREDENTIALS=1.`);
    mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    const temp = `${protectedFile}.${randomUUID()}.tmp`;
    writeFileSync(temp, serialized, { mode: 0o600, flag: 'wx' });
    renameSync(temp, protectedFile);
    chmodSync(protectedFile, 0o600);
  }
}

export function credentialStore() { return existsSync(protectedFile) ? 'owner-only local file (Keychain unavailable)' : 'macOS Keychain (when available)'; }

export function authorizationURL({ hostId, clientId, redirectUri, state, nonce, verifier, idTokenHint }) {
  const url = new URL('/api/accounts/authorize', AUTH);
  for (const [key, value] of Object.entries({
    client_id: clientId || 'dynamic_agent_client',
    agent_name_hint: clientId ? undefined : 'forge',
    ext_agent_host_id: hostId,
    id_token_hint: idTokenHint,
    response_type: 'code', redirect_uri: redirectUri, scope: SCOPE, resource: RESOURCE,
    state, nonce, code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url')
  })) if (value) url.searchParams.set(key, value);
  return url;
}

function decodeJwt(token) {
  const segments = token.split('.');
  if (segments.length !== 3) throw new Error('Invalid ID token');
  return { header: JSON.parse(Buffer.from(segments[0], 'base64url')), claims: JSON.parse(Buffer.from(segments[1], 'base64url')), signature: Buffer.from(segments[2], 'base64url'), signed: Buffer.from(segments[0] + '.' + segments[1]) };
}

export async function validateIdentity(token, clientId, nonce, fetcher = fetch) {
  const jwt = decodeJwt(token);
  if (jwt.header.alg !== 'RS256' || !jwt.header.kid) throw new Error('Unsupported ID token signature');
  const configuration = await (await fetcher(`${AUTH}/.well-known/openid-configuration`)).json();
  if (configuration.issuer !== AUTH || new URL(configuration.jwks_uri).origin !== AUTH) throw new Error('Unexpected identity provider');
  const jwks = await (await fetcher(configuration.jwks_uri)).json();
  const key = jwks.keys.find(item => item.kid === jwt.header.kid && item.kty === 'RSA' && (!item.use || item.use === 'sig'));
  if (!key || !verify('RSA-SHA256', jwt.signed, createPublicKey({ key, format: 'jwk' }), jwt.signature)) throw new Error('Invalid ID token signature');
  const c = jwt.claims;
  if (c.iss !== AUTH || !(c.aud === clientId || (Array.isArray(c.aud) && c.aud.includes(clientId))) || c.nonce !== nonce || typeof c.exp !== 'number' || c.exp <= Date.now() / 1000 || !c.sub) throw new Error('ID token claims invalid');
  return { subject: c.sub, email: c.email || null, workspace: c['https://api.openai.com/auth']?.chatgpt_account_id || null };
}

async function tokenRequest(parameters) {
  const response = await fetch(`${AUTH}/api/accounts/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(parameters), signal: AbortSignal.timeout(30000) });
  const body = await response.json();
  if (!response.ok) throw new Error(`OAuth token exchange failed: ${body.error || response.status}`);
  return body;
}

export async function signIn({ openBrowser = true } = {}) {
  const registration = await host();
  const previous = loadProfile();
  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const callback = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/auth/callback') { res.writeHead(404).end(); return; }
      if (url.searchParams.get('state') !== state) { res.writeHead(400).end('State mismatch'); return; }
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end('FORGE received the sign-in result. You may return to the terminal.');
      clearTimeout(timer); server.close(); resolve({ params: url.searchParams, redirectUri: server.redirectUri });
    });
    const timer = setTimeout(() => { server.close(); reject(new Error('Sign-in timed out')); }, 180000);
    server.listen(0, '127.0.0.1', () => {
      const redirectUri = `http://127.0.0.1:${server.address().port}/auth/callback`;
      const url = authorizationURL({ hostId: registration.ext_agent_host_id, clientId: registration.client_id, redirectUri, state, nonce, verifier, idTokenHint: previous?.id_token });
      // The full URL can contain an ID-token hint; never print it or log child arguments.
      server.redirectUri = redirectUri;
      if (openBrowser) {
        const browser = spawn('open', [url.toString()], { stdio: 'ignore' });
        const launchFailed = () => {
          clearTimeout(timer); server.close();
          reject(new Error('Could not open the system browser for ChatGPT consent. Reopen FORGE on your local Mac and retry authorization.'));
        };
        browser.once('error', launchFailed);
        browser.once('exit', code => { if (code !== 0) launchFailed(); });
        browser.unref();
      }
      process.stdout.write('Waiting for consent in the browser, up to three minutes.\n');
    });
    server.on('error', error => { clearTimeout(timer); reject(error); });
    server.once('close', () => { /* settled by callback or timeout */ });
  });
  if (callback.params.get('error')) throw new Error(`Sign-in declined: ${callback.params.get('error')}`);
  const issued = callback.params.get('client_id') || registration.client_id;
  if (!issued || issued === 'dynamic_agent_client' || (registration.client_id && issued !== registration.client_id)) throw new Error('Invalid issued client ID');
  if (issued !== registration.client_id) await saveHost({ ...registration, client_id: issued });
  // Use the exact redirect URI from this attempt, not a newly selected port.
  const data = await tokenRequest({ grant_type: 'authorization_code', client_id: issued, code: callback.params.get('code'), code_verifier: verifier, redirect_uri: callback.redirectUri, resource: RESOURCE });
  if (!data.id_token || !data.access_token || !data.refresh_token || !Number.isFinite(data.expires_in) || data.expires_in <= 0 || typeof data.scope !== 'string') throw new Error('Incomplete OAuth token response');
  const identity = await validateIdentity(data.id_token, issued, nonce);
  if (previous && previous.subject !== identity.subject) throw new Error('Returning account identity mismatch');
  const profile = { ...identity, client_id: issued, id_token: data.id_token, access_token: data.access_token, refresh_token: data.refresh_token, scope: data.scope, expires_at: Date.now() + data.expires_in * 1000 };
  saveProfile(profile);
  if (existsSync(verificationFile)) unlinkSync(verificationFile);
  return publicSession();
}

export function hasPlanPermission(profile) {
  const scopes = typeof profile?.scope === 'string' ? profile.scope.split(/\s+/) : [];
  return scopes.includes('resource.invoke') && scopes.includes('chatgpt.tokens.use.direct');
}

// Pure projection used by the trusted server; never serializes credential fields.
export function describeSession(profile, last = null) {
  if (!profile) return { connected: false, sharing: false, inference_verified: false, expires_at: null };
  const sharing = hasPlanPermission(profile);
  const verified = sharing && !!profile.subject && !!profile.client_id && !!last && last.client_id === profile.client_id && last.subject === profile.subject && last.workspace === profile.workspace && typeof last.at === 'string';
  return { connected: true, email: profile.email, workspace: profile.workspace, sharing,
    inference_verified: verified, selected_model: verified ? last.model || 'not recorded' : 'not recorded',
    last_verified_at: verified ? last.at : null,
    expires_at: Number.isFinite(new Date(profile.expires_at).getTime()) && Number.isFinite(profile.expires_at) ? new Date(profile.expires_at).toISOString() : null };
}

export function publicSession() {
  let profile;
  try { profile = loadProfile(); }
  catch (error) { return { ...describeSession(null), credential_error: error.message }; }
  let last = null;
  try { last = JSON.parse(readFileSync(verificationFile, 'utf8')); } catch { /* no completed inference */ }
  return describeSession(profile, last);
}

export function recordVerification(model = null) {
  const profile = loadProfile();
  if (!hasPlanPermission(profile)) throw new Error('No active authorized ChatGPT plan');
  const temp = `${verificationFile}.${randomUUID()}.tmp`;
  writeFileSync(temp, JSON.stringify({ client_id: profile.client_id, subject: profile.subject, workspace: profile.workspace, model, at: new Date().toISOString() }), { mode: 0o600, flag: 'wx' });
  renameSync(temp, verificationFile);
}

let tokenRefresh = null;
export async function accessToken() {
  if (tokenRefresh) return tokenRefresh;
  let profile = loadProfile();
  if (!hasPlanPermission(profile)) throw new Error('ChatGPT plan permission is required. Reauthorize FORGE in the browser.');
  if (profile.expires_at - Date.now() >= 120000) return profile.access_token;
  tokenRefresh = (async () => {
    const data = await tokenRequest({ grant_type: 'refresh_token', client_id: profile.client_id, refresh_token: profile.refresh_token, resource: RESOURCE });
    if (typeof data.access_token !== 'string' || !data.access_token || !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw new Error('Incomplete token refresh response. Reauthorize FORGE.');
    profile = { ...profile, access_token: data.access_token, refresh_token: data.refresh_token || profile.refresh_token, scope: data.scope ?? profile.scope, expires_at: Date.now() + data.expires_in * 1000 };
    saveProfile(profile);
    if (!hasPlanPermission(profile)) throw new Error('ChatGPT plan permission is no longer granted. Reauthorize FORGE.');
    return profile.access_token;
  })();
  try { return await tokenRefresh; } finally { tokenRefresh = null; }
}

export async function signOut() {
  const profile = loadProfile();
  let revoked = false;
  if (profile?.refresh_token) {
    try {
      const configuration = await (await fetch(`${AUTH}/.well-known/openid-configuration`)).json();
      if (configuration.issuer !== AUTH || new URL(configuration.revocation_endpoint).origin !== AUTH) throw new Error('Unexpected revocation endpoint');
      const response = await fetch(configuration.revocation_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: profile.refresh_token, token_type_hint: 'refresh_token', client_id: profile.client_id }), signal: AbortSignal.timeout(30000) });
      revoked = response.ok;
    } catch { /* report remote revocation unknown */ }
  }
  if (existsSync(protectedFile)) unlinkSync(protectedFile);
  if (existsSync(verificationFile)) unlinkSync(verificationFile);
  try { keychain('delete'); } catch { /* report actual local state below */ }
  const remaining = publicSession();
  return { signed_out: !remaining.connected && !remaining.credential_error, remote_revocation_confirmed: revoked };
}
