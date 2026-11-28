import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { DEFAULT_CODEX } from './app-server.mjs';

export function nativeLoginStatus() {
  try {
    const result = spawnSync(process.env.FORGE_CODEX_BIN || DEFAULT_CODEX, ['login', 'status'], { encoding: 'utf8' });
    return result.status === 0 && `${result.stdout}${result.stderr}`.includes('Logged in using ChatGPT') ? 'ChatGPT login present in first-party Codex' : 'No confirmed ChatGPT login';
  } catch { return 'Login status unavailable'; }
}

export async function runNativeCodex({ workspace, prompt, onEvent = () => {} }) {
  const binary = process.env.FORGE_CODEX_BIN || DEFAULT_CODEX;
  const args = ['exec', '--ignore-user-config', '--ephemeral', '--skip-git-repo-check', '-C', workspace, '-s', 'workspace-write', '--json', prompt];
  const env = { HOME: process.env.HOME, PATH: process.env.PATH || '/usr/bin:/bin', TMPDIR: process.env.TMPDIR || '/tmp', LANG: 'en_US.UTF-8' };
  const child = spawn(binary, args, { cwd: workspace, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let completed = false;
  let failed = false;
  let events = 0;
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => {
    try {
      const event = JSON.parse(line);
      events++;
      if (event.type === 'turn.completed') completed = true;
      if (event.type === 'turn.failed') failed = true;
      onEvent({ type: event.type, item_type: event.item?.type || null });
    } catch { /* Do not include unknown output in evidence */ }
  });
  child.stderr.resume();
  const onSignal = () => child.kill('SIGINT');
  process.on('SIGINT', onSignal);
  try {
    const exitCode = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', resolve); });
    return { exit_code: exitCode, completed, failed, event_count: events };
  } finally { process.off('SIGINT', onSignal); }
}
