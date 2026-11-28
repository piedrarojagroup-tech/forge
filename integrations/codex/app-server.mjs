import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import fs from 'node:fs/promises';
import { accessSync, constants } from 'node:fs';
import path from 'node:path';
import { localData } from '../siwc/auth.mjs';

const installedName = process.platform === 'win32' ? 'codex.exe' : 'codex';
const bundledCodex = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex';
const candidates = (process.env.PATH || '').split(path.delimiter)
  .filter(directory => path.isAbsolute(directory)).map(directory => path.join(directory, installedName));
if (process.platform === 'darwin') candidates.unshift(bundledCodex);
export const DEFAULT_CODEX = candidates.find(candidate => {
  try { accessSync(candidate, constants.X_OK); return true; }
  catch { return false; }
}) || installedName;

export class AppServer {
  constructor({ binary = process.env.FORGE_CODEX_BIN || DEFAULT_CODEX, token, workspace, onEvent = () => {} }) {
    this.binary = binary; this.token = token; this.workspace = workspace; this.onEvent = onEvent;
    this.nextId = 1; this.pending = new Map(); this.terminal = null; this.completions = new Map();
  }

  async start() {
    const dataDir = await localData();
    const codexHome = path.join(dataDir, 'codex-home');
    await fs.mkdir(codexHome, { recursive: true, mode: 0o700 });
    const args = ['app-server', '--listen', 'stdio://',
      '-c', 'model_provider="openai_chatgpt_plan"',
      '-c', 'model_providers.openai_chatgpt_plan.name="ChatGPT plan"',
      '-c', 'model_providers.openai_chatgpt_plan.base_url="https://api.openai.com/v1"',
      '-c', 'model_providers.openai_chatgpt_plan.env_key="ACCESS_TOKEN"',
      '-c', 'model_providers.openai_chatgpt_plan.wire_api="responses"',
      '-c', 'model_providers.openai_chatgpt_plan.requires_openai_auth=false',
      '-c', 'model_providers.openai_chatgpt_plan.supports_websockets=false',
      '-c', 'shell_environment_policy.exclude=["ACCESS_TOKEN"]'];
    const env = { PATH: process.env.PATH || '/usr/bin:/bin', HOME: process.env.HOME, TMPDIR: process.env.TMPDIR || '/tmp', LANG: 'en_US.UTF-8', CODEX_HOME: codexHome, ACCESS_TOKEN: this.token };
    this.child = spawn(this.binary, args, { cwd: this.workspace, env, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.on('error', error => this.failAll(error));
    this.child.stdin.on('error', error => this.failAll(error));
    this.child.on('exit', (code, signal) => this.failAll(new Error(`App Server exited (${code ?? signal})`)));
    const lines = createInterface({ input: this.child.stdout });
    lines.on('line', line => {
      let message; try { message = JSON.parse(line); } catch { return; }
      if (message.id !== undefined && (message.result !== undefined || message.error !== undefined)) {
        const pending = this.pending.get(message.id); this.pending.delete(message.id);
        if (!pending) return;
        if (message.error) pending.reject(new Error(`App Server ${pending.method}: ${message.error.message}`));
        else pending?.resolve(message.result);
      } else if (message.id !== undefined && message.method) {
        // Refuse unsolicited server tool approvals. No silent escalation.
        this.send({ id: message.id, error: { code: -32000, message: 'FORGE refuses unreviewed tool approval' } });
      } else if (message.method) {
        this.onEvent(message);
        if (message.method === 'turn/completed') {
          const turn = message.params?.turn;
          if (this.terminal?.turnId === turn?.id) this.terminal.resolve(turn);
          else if (turn?.id) this.completions.set(turn.id, turn);
        }
      }
    });
    // stderr can contain provider errors or other private data; it is intentionally neither logged nor saved.
    this.child.stderr.resume();
    await this.request('initialize', { clientInfo: { name: 'forge', title: 'FORGE', version: '0.1.0' }, capabilities: { experimentalApi: false } });
    this.send({ method: 'initialized' });
  }

  send(message) { this.child.stdin.write(JSON.stringify(message) + '\n'); }
  request(method, params, timeout = 30000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`App Server ${method} timeout`)); }, timeout);
      this.pending.set(id, { method, resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
      this.send({ id, method, params });
    });
  }
  failAll(error) { for (const pending of this.pending.values()) pending.reject(error); this.pending.clear(); this.terminal?.resolve({ status: 'failed', error: { message: error.message } }); }
  async thread(savedId, sandbox = 'workspace-write') {
    if (!['workspace-write', 'read-only'].includes(sandbox)) throw new Error('Unsupported sandbox');
    const params = { cwd: this.workspace, sandbox, approvalPolicy: 'never' };
    const result = savedId ? await this.request('thread/resume', { ...params, threadId: savedId }) : await this.request('thread/start', params);
    this.selectedModel = typeof result.model === 'string' ? result.model : null;
    return result.thread.id;
  }
  async run(threadId, prompt, { onStarted = () => {}, timeout = 180000 } = {}) {
    const input = typeof prompt === 'string' ? [{ type: 'text', text: prompt }] : prompt;
    if (!Array.isArray(input) || input.length === 0 || !input.every(item => (item?.type === 'text' && typeof item.text === 'string') || (item?.type === 'localImage' && typeof item.path === 'string' && path.isAbsolute(item.path)))) throw new Error('Invalid App Server input');
    const result = await this.request('turn/start', { threadId, input });
    const turnId = result.turn.id;
    await onStarted(turnId);
    const turn = await new Promise((resolve, reject) => {
      if (this.completions.has(turnId)) { const completed = this.completions.get(turnId); this.completions.delete(turnId); resolve(completed); return; }
      const timer = setTimeout(async () => { await this.interrupt(threadId, turnId).catch(() => {}); reject(new Error('Turn timed out and was interrupted')); }, timeout);
      this.terminal = { turnId, resolve: value => { clearTimeout(timer); this.terminal = null; resolve(value); } };
    });
    return { threadId, turnId, status: turn?.status, error: turn?.error?.message || null };
  }
  async interrupt(threadId, turnId) { return this.request('turn/interrupt', { threadId, turnId }); }
  close() { this.child?.kill('SIGTERM'); }
}
