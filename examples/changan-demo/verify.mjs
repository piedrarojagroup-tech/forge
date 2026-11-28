import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { once } from 'node:events';

const directory = await mkdtemp('/tmp/forge-changan-run-');
const chrome = spawn(process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless', '--no-first-run', '--disable-background-networking',
  '--remote-debugging-pipe', '--window-size=1440,900', '--user-data-dir=' + directory, 'about:blank'
], { stdio: ['ignore','ignore','pipe','pipe','pipe'] });

let sequence = 0;
let buffer = '';
let stderr = '';
const replies = new Map();
const runtimeErrors = [];
chrome.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-5000); });
chrome.stdio[4].setEncoding('utf8');
chrome.stdio[4].on('data', chunk => {
  buffer += chunk;
  let end;
  while ((end = buffer.indexOf('\0')) !== -1) {
    const message = JSON.parse(buffer.slice(0, end));
    buffer = buffer.slice(end + 1);
    const reply = replies.get(message.id);
    if (reply) {
      replies.delete(message.id);
      if (message.error) reply.reject(new Error(message.error.message));
      else reply.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') runtimeErrors.push(message.params.exceptionDetails.text);
  }
});
const command = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++sequence;
  replies.set(id, { resolve, reject });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0', error => { if (error) reject(error); });
});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const deadline = setTimeout(() => {
  console.error('Browser check timed out', stderr);
  chrome.kill();
  process.exit(1);
}, 22000);

try {
  const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params) => command(method, params, sessionId);
  const evaluate = async expression => {
    const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, awaitPromise:true, returnByValue:true });
    if (exceptionDetails) throw new Error(result.description || exceptionDetails.text);
    return result.value;
  };
  async function until(expression) {
    for (let attempt = 0; attempt < 100; attempt++) {
      try { if (await evaluate(expression)) return; } catch {}
      await delay(35);
    }
    throw new Error('Timed out waiting for ' + expression);
  }
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width:1440,height:900,deviceScaleFactor:1,mobile:false });
  const page = new URL('./index.html', import.meta.url).href;
  await cdp('Page.navigate',{url:page});
  await until("document.querySelector('#actions button')");
  async function press(caption, keyboard=false) {
    const info = await evaluate(`(() => {
      const nodes = [...document.querySelectorAll('#actions button')];
      const index = nodes.findIndex(b=>b.textContent===${JSON.stringify(caption)});
      if(index<0)return null;
      const r=nodes[index].getBoundingClientRect();
      return {x:r.x+r.width/2,y:r.y+r.height/2,key:String(index+1)};
    })()`);
    assert.ok(info,'Missing action: '+caption);
    if(keyboard) {
      await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:info.key,code:'Digit'+info.key});
      await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:info.key,code:'Digit'+info.key});
    } else {
      for(const type of ['mousePressed','mouseReleased'])
        await cdp('Input.dispatchMouseEvent',{type,x:info.x,y:info.y,button:'left',clickCount:1});
    }
  }
  async function checkRoute(withStrap) {
    await press('Take the case from the guard',true);
    await press('Go down to the market');
    if(withStrap)await press('Follow the drag marks into the alley');
    await press('Follow the hoofprints to the yard');
    await press('Question the driver');
    if(withStrap && process.argv.includes('--capture')){
      const shot=await cdp('Page.captureScreenshot',{format:'png',fromSurface:true,clip:{x:0,y:0,width:1440,height:850,scale:1}});
      await writeFile(new URL('./gameplay.png',import.meta.url), Buffer.from(shot.data,'base64'));
    }
    await press('Stand where the driver stood',true);
    await press('Record the blocked sightline');
    await press('Return to the market');
    await press('Return to the gate');
    await press('Report to the guard');
    await press('The cart carried the silk away');
    assert.equal(await evaluate("document.getElementById('speaker').textContent"),'Your conclusion needs more evidence');
    await press('Report to the guard');
    await press('The driver could not see the crate. Search the side passage.');
    assert.equal(await evaluate("document.getElementById('speaker').textContent"),withStrap?'Case closed · Cargo found':'Case closed · Cargo still missing');
    assert.equal(await evaluate("document.querySelectorAll('#notes li').length"),withStrap?4:3);
    await press('Start again');
    assert.equal(await evaluate("document.getElementById('zone').textContent"),'District Gate');
  }
  await checkRoute(true);
  await checkRoute(false);
  assert.deepEqual(runtimeErrors,[]);
  console.log('PASS: mouse and keyboard controls, optional clue, sightline, retry, both endings, reset; zero runtime exceptions.');
} finally {
  clearTimeout(deadline);
  if(chrome.exitCode===null){const closed=once(chrome,'exit');chrome.kill();await closed;}
  await rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:100});
}
