import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { prepare } from './live-server.mjs';

const {values} = parseArgs({options:{thread:{type:'string'},locale:{type:'string'}}});
const {port, token, thread} = await prepare(values.thread);
const url = 'http://127.0.0.1:' + port + '/' + token + '/';
async function running() {
  try {
    const response = await fetch(url + 'state', {signal:AbortSignal.timeout(600), redirect:'error'});
    return response.ok && (await response.json()).state?.threadId === thread;
  } catch { return false; }
}
if (!(await running())) {
  const args = [fileURLToPath(new URL('./live-server.mjs', import.meta.url)), '--thread', thread];
  if (values.locale) args.push('--locale', values.locale);
  const child = spawn(process.execPath, args, {stdio:['ignore','ignore','ignore','ipc'], detached:true});
  let status;
  const started = new Promise(resolve => {
    child.once('message', msg => resolve(msg.ready === true));
    child.once('error', error => { status = error.code; resolve(false); });
    child.once('exit', code => { status = code; resolve(false); });
  });
  const timer = AbortSignal.timeout(4500);
  const timeout = new Promise(resolve => timer.addEventListener('abort', () => resolve(false), {once:true}));
  const ready = await Promise.race([started, timeout]);
  if (child.connected) child.disconnect();
  if (child.exitCode === null && child.pid && !ready) child.kill('SIGTERM');
  child.unref();
  // Two activations may race. Check whether the other one owns the verified board.
  if (!ready) await delay(80);
  if (!(await running())) throw new Error('FORGE could not open its loopback listener (status '+(status ?? 'unavailable')+').');
}
console.log(url);
