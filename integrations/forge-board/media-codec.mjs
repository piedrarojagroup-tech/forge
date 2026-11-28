import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script = fileURLToPath(new URL('./media-codec.py', import.meta.url));

function run(args, input = '') {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [script, ...args], {stdio:['pipe', 'pipe', 'pipe']});
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 90000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-2048); });
    child.stdin.on('error', () => {});
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(stderr.trim() || '图像处理未完成。'));
      try { resolve(JSON.parse(stdout)); } catch (error) { reject(error); }
    });
    child.stdin.end(input);
  });
}

export function analyzeMedia(inputPath, previewPath) {
  return run(['inspect', inputPath, ...(previewPath ? [previewPath] : [])]);
}

export function exportLayeredPsd(layers, outputPath) {
  return run(['export', outputPath], JSON.stringify({layers}));
}
