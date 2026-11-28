import http from 'node:http';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { readFile, writeFile, rename, rm, mkdir, link } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { publishAssetSummary } from './publish-asset-summary.mjs';
import { nativeTurn } from './model.mjs';
import { renderBoard } from './render.mjs';
import { discover } from './discovery.mjs';
import { renderDemoLevelPreview } from '../../core/demo-level-preview.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const text = v => typeof v === 'string' && v.length > 0;
const locales = ['auto', 'zh-Hans', 'en'];
const fail = (status, message) => Object.assign(new Error(message), { status });
export const projectPath = resolve(here, '../..');

async function optional(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
async function atomic(file, value, initial = false) {
  const tmp = file + '.' + randomUUID();
  try {
    await writeFile(tmp, JSON.stringify(value), {flag:'wx', mode:0o600});
    if (initial) {
      try { await link(tmp, file); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    } else await rename(tmp, file);
  } finally { await rm(tmp, {force:true}); }
}
export async function prepare(thread, project = projectPath, seedFile = 'theme-menu.json') {
  if (!/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(thread || '')) throw new Error('A valid --thread ID is required.');
  const boards = join(project, '.local', 'boards');
  const dir = join(boards, thread), stateFile = join(dir, 'state.json');
  await mkdir(dir, {recursive:true, mode:0o700});
  if (!(await optional(stateFile))) {
    const seed = await optional(join(here, seedFile));
    await atomic(stateFile, {...seed, boardId:thread, threadId:thread, languagePreference:'auto', contentLocale:'zh-Hans', revision:0}, true);
  }
  const capFile = join(dir, 'live-capability.json');
  if (!(await optional(capFile))) await atomic(capFile, {token:randomBytes(32).toString('hex')}, true);
  const {token} = await optional(capFile);
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Invalid board capability.');
  const port = 45000 + (createHash('sha256').update(dir).digest().readUInt16BE() % 15000);
  return {thread, project, dir, boards, stateFile, token, port};
}

function updateLanguage(state, input, pairs) {
  if (!Array.isArray(pairs)) throw new Error('Invalid translations.');
  const translated = Object.fromEntries(pairs.map(pair => {
    if (!text(pair?.source) || !text(pair.value)) throw new Error('Invalid translation.');
    return [pair.source, pair.value];
  }));
  const lang = input.resolvedLocale;
  return {
    ...state, translations:{...state.translations, [lang]:{...state.translations?.[lang], ...translated}},
    resolvedLocale:lang, languagePreference:input.languagePreference,
    revision:(state.revision || 0)+1, lastRequestId:input.requestId
  };
}

export function createBoardHandler(config, generate = nativeTurn) {
  const {stateFile, thread, port, token, boards, project} = config;
  const origin = 'http://127.0.0.1:' + port, base = '/' + token + '/';
  let busy = false;
  async function publicState(state) {
    const preference = (await optional(join(boards, 'language.json')))?.languagePreference;
    const {lastRequestId, ...publicData} = state;
    return {
      boardId:thread, threadId:thread, revision:0, languagePreference:'auto', contentLocale:'zh-Hans', ...publicData,
      ...(preference && {projectLanguagePreference:preference, languagePreference:preference}),
      ...(config.locale && {hostLocaleHint:config.locale}),
      transport:'codex-local', turnEndpoint:'turn', stateEndpoint:'state'
    };
  }
  return async (req, res) => {
    function send(status, data, html = false) {
      res.writeHead(status, {
        'content-type':html ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8',
        'referrer-policy':'no-referrer','cache-control':'no-store','x-content-type-options':'nosniff',
        'content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'"
      });
      res.end(html ? data : JSON.stringify(data));
    }
    try {
      if (req.headers.host !== '127.0.0.1:'+port || !req.url.startsWith(base)) return send(404,{error:'Board not found.'});
      const route = req.url.slice(base.length);
      if (req.method === 'GET' && route === 'demo-preview') {
        const {demoProduction} = await optional(stateFile);
        return demoProduction ? send(200,renderDemoLevelPreview(demoProduction),true) : send(404,{error:'No level preview has been prepared.'});
      }
      if (req.method === 'GET' && (route === '' || route === 'state')) {
        const state = await publicState(await optional(stateFile));
        if (route === 'state') return send(200, {state});
        const page = await renderBoard(state, {live:true});
        return send(200, '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>FORGE</title><style>html,body{margin:0;height:100%;background:#111211}#forge-workspace#forge-workspace{height:100dvh;max-height:none}</style></head><body>'+page+'</body></html>', true);
      }
      if (req.method !== 'POST' || route !== 'turn') return send(404, {error:'Unknown route.'});
      if (req.headers.origin !== origin || req.headers['content-type']?.split(';')[0] !== 'application/json') return send(403, {error:'Invalid request origin.'});
      if (busy) return send(409, {error:'A board turn is already in progress.'});
      busy = true;
      try {
        const chunks = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 96000) throw fail(413, 'Message too long.');
          chunks.push(chunk);
        }
        let input;
        try { input = JSON.parse(Buffer.concat(chunks).toString()); } catch {throw fail(400, 'Invalid JSON.');}
        if (!input || typeof input !== 'object' || !text(input.text?.trim?.()) || !/^[a-z\d_-]{8,100}$/i.test(input.requestId || '')
            || !Number.isSafeInteger(input.revision) || !locales.includes(input.languagePreference) || !['en','zh-Hans'].includes(input.resolvedLocale)) {
          throw fail(400, 'Invalid board input.');
        }
        const state = await optional(stateFile);
        if (state.lastRequestId === input.requestId) {
          await publishAssetSummary(project,thread);
          return send(200, {state:await publicState(state)});
        }
        if ((state.revision || 0) !== input.revision) return send(409, {error:'Board changed; refresh and retry.'});
        let updated;
        if (input.action === 'settings' || input.action === 'translate') {
          const result = input.missing?.length ? await generate(project,state,input) : {translations:[]};
          updated = updateLanguage(state,input,result.translations);
        } else {
          updated = await discover(state,input,project,generate);
        }
        // A native Codex chat turn may have committed while inference was running.
        const { DatabaseSync } = await import('node:sqlite');
        const guard = new DatabaseSync(join(dirname(stateFile),'chat-lock.sqlite'));
        try {
          guard.exec('PRAGMA busy_timeout=2000; BEGIN IMMEDIATE');
          const latest = await optional(stateFile);
          if (latest.lastRequestId === input.requestId) updated = latest;
          else {
            if ((latest.revision || 0) !== input.revision) throw fail(409,'Board changed; refresh and retry.');
            await atomic(stateFile, updated);
            if (input.action === 'settings' || input.preferenceChanged === true) await atomic(join(boards,'language.json'), {languagePreference:input.languagePreference});
          }
          await publishAssetSummary(project,thread);
        } finally { guard.close(); }
        return send(200,{state:await publicState(updated)});
      } finally { busy = false; }
    } catch (error) {
      send(error.status || 502, {error:error.status ? error.message : 'Codex could not update the board. Check the native Codex login and connection, then retry.'});
    }
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const {values} = parseArgs({ options:{thread:{type:'string'}, locale:{type:'string'}} });
  const config = await prepare(values.thread);
  config.locale = values.locale;
  const server = http.createServer(createBoardHandler(config));
  server.on('error', err => { console.error('FORGE board listener:', err.code || err.message); process.exitCode = 1; });
  server.listen(config.port, '127.0.0.1', () => process.send?.({ready:true}));
}
