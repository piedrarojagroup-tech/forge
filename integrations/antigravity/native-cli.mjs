import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export async function antigravityBinary() {
  const candidates = [process.env.FORGE_ANTIGRAVITY_BIN, path.join(os.homedir(), '.local/bin/agy'), '/opt/homebrew/bin/agy', '/usr/local/bin/agy'].filter(Boolean);
  for (const candidate of candidates) {
    if (await fs.access(candidate).then(() => true, () => false)) return candidate;
  }
  return null;
}

export async function verifyAntigravity({ workspace }) {
  const binary = await antigravityBinary();
  if (!binary) throw new Error('Official Antigravity CLI (agy) is not installed. See https://antigravity.google/docs/cli/getting-started/');
  const child = spawn(binary, ['-p', 'Reply with exactly FORGE-AGY-OK. Do not use tools or modify files.'], {
    cwd: workspace,
    env: { HOME: process.env.HOME, PATH: process.env.PATH || '/usr/bin:/bin', TMPDIR: process.env.TMPDIR || '/tmp', LANG: 'en_US.UTF-8' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let response = '';
  child.stdout.on('data', data => { if (response.length < 100000) response += data.toString(); });
  child.stderr.resume();
  const exitCode = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', resolve); });
  return { exit_code: exitCode, response_verified: exitCode === 0 && response.trim() === 'FORGE-AGY-OK', response_length: response.length };
}
