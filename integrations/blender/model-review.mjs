import { execFile } from 'node:child_process';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { discoverLocalToolchain } from '../local-toolchain.mjs';

const run = promisify(execFile);
const methods = [
  { phase: 'reference', skill: 'blender-image-to-3d',
    scripts: ['review_render.py', 'world_gate.py'] },
  { phase: 'model', skill: 'blender-hardsurface-modeling', scripts: ['apply_stack.py', '_bpyx.py'] },
  { phase: 'review', skill: 'blender-asset-qa', scripts: ['qa_check.py', 'review_shots.py', '_bpyx.py'] },
  { phase: 'runtime', skill: 'blender-core', scripts: ['run_in_blender.py'] }
];

async function regularFile(file) {
  try { return (await stat(file)).isFile(); }
  catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false;
    throw error;
  }
}

export async function modelingMethods(installedSkills) {
  return Promise.all(methods.map(async ({ phase, skill, scripts }) => {
    const guide = installedSkills.find(item => item.name === skill)?.file ?? null;
    const steps = await Promise.all(scripts.map(async name => {
      const candidate = guide && path.join(path.dirname(guide), 'scripts', name);
      return [name, candidate && await regularFile(candidate) ? candidate : null];
    }));
    return { phase, skill, guide, scripts: Object.fromEntries(steps),
      available: Boolean(guide && steps.every(([, file]) => file)) };
  }));
}

async function runBlender(binary, script, args, source) {
  try {
    const { stdout } = await run(binary, [
      '--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
      ...(source ? [source] : []), '--python', script, '--', ...args
    ], { timeout: 180000, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
    return stdout;
  } catch (error) {
    const reported = error.stdout?.split('\n').find(line => line.startsWith('@@JSON@@'));
    const detail = reported ?? error.stderr?.trim().split('\n').at(-1) ?? error.signal ?? error.code;
    throw new Error(`Blender ${path.basename(script)} failed${detail ? `: ${detail}` : ''}.`);
  }
}

const views = ['front', 'side', 'top', 'back', 'threequarter'];

function blenderReport(stdout) {
  const result = stdout.split('\n').find(line => line.startsWith('@@JSON@@'));
  return result && JSON.parse(result.slice('@@JSON@@'.length));
}

async function clayViews(binary, script, source, output, objects, referenceCamera) {
  const args = ['--blend', source, '--out', output, '--mode', 'clay', '--only', objects.join(','),
    '--views', views.join(','), '--engine', 'cycles', '--samples', '8', '--res', '600'];
  if (referenceCamera) args.push('--ref-cam', ...referenceCamera);
  await runBlender(binary, script, args);
  const shots = await Promise.all([...views, ...(referenceCamera ? ['ref'] : [])].map(async view => {
    const image = path.join(output, `clay_${view}.png`);
    if (!await regularFile(image)) throw new Error(`Blender did not produce ${path.basename(image)}.`);
    return { view, image };
  }));
  return shots;
}

async function wireViews(binary, script, source, output, objects) {
  const sheet = path.join(output, 'wire.png');
  const order = ['front', 'right', 'top', 'back', 'three_quarter'];
  const result = blenderReport(await runBlender(binary, script,
    ['--objects', ...objects, '--mode', 'wire', '--views', ...order, '--out', sheet], source));
  if (!result?.ok || result.views?.length !== order.length || !await regularFile(sheet)) {
    throw new Error('Blender did not produce a complete wireframe review sheet.');
  }
  const shots = await Promise.all(result.views.map(async (image, index) => {
    if (!await regularFile(image)) throw new Error(`Blender did not produce ${path.basename(image)}.`);
    return { view: order[index], image };
  }));
  return { sheet, shots };
}

export async function reviewBlenderModel(projectRoot, { source, output, objects, profile = 'render', referenceCamera }) {
  if (!source || !output || !objects?.length || objects.some(name => !name.trim() || name.includes(',') || name.startsWith('-'))) {
    throw new Error('Provide a .blend, a new output folder and explicit object names without commas or leading hyphens.');
  }
  if (!['blockout', 'render', 'game'].includes(profile)) throw new Error('Choose the blockout, render or game review profile.');
  if (referenceCamera && !/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,\d+(?:\.\d+)?$/.test(referenceCamera)) {
    throw new Error('Use --ref-camera=azimuth,elevation,lens, with 0 for an orthographic lens.');
  }
  const input = path.resolve(source);
  const destination = path.resolve(output);
  if (path.extname(input).toLowerCase() !== '.blend' || !await regularFile(input)) throw new Error('The Blender source file is missing or invalid.');
  const installed = await Promise.all(methods.map(async ({ skill: name }) => {
    const file = path.join(projectRoot, '.agents/skills', name, 'SKILL.md');
    return await regularFile(file) ? { name, file } : null;
  }));
  const [reference, , quality] = await modelingMethods(installed.filter(Boolean));
  if (!reference.available || !quality.available) throw new Error('The project Blender review skills are incomplete.');
  const { tools } = await discoverLocalToolchain();
  const blender = tools.find(tool => tool.id === 'blender').binary;
  if (!blender) throw new Error('Blender executable not found. Use FORGE tools or set BLENDER_BIN.');

  await mkdir(destination);
  const report = { source: input, profile, status: 'running', geometry: null, visualOnlyObjects: [],
    images: {}, referenceComparison: 'requires visual review' };
  const reportFile = path.join(destination, 'review.json');
  try {
    const chosen = [...new Set(objects)];
    const args = ['--objects', ...chosen, '--profile', profile === 'blockout' ? 'render' : profile];
    if (profile === 'blockout') args.push('--no-uv');
    const stdout = await runBlender(blender, quality.scripts['qa_check.py'], args, input);
    const geometry = blenderReport(stdout);
    if (!geometry?.ok || typeof geometry.pass !== 'boolean' || !Object.keys(geometry.objects ?? {}).length) {
      throw new Error('Blender did not return a valid mesh QA report.');
    }
    // The pinned QA script treats unassigned material slots as errors for every
    // profile. An untextured blockout is valid, but keep those findings visible.
    if (profile === 'blockout') {
      const missingMaterial = finding => finding.includes(': faces use empty/missing material slot(s)');
      geometry.deferredUntilMaterials = geometry.errors.filter(missingMaterial);
      geometry.errors = geometry.errors.filter(finding => !missingMaterial(finding));
      geometry.pass = geometry.errors.length === 0;
    }
    report.geometry = geometry;
    const meshes = Object.keys(geometry.objects);
    report.visualOnlyObjects = chosen.filter(name => !Object.hasOwn(geometry.objects, name));
    const camera = referenceCamera?.split(',');
    report.images.clay = await clayViews(blender, reference.scripts['review_render.py'], input, destination, chosen, camera);
    const wire = await wireViews(blender, quality.scripts['review_shots.py'], input, destination, meshes);
    report.images.wire = wire.shots;
    report.wireSheet = wire.sheet;
    report.status = geometry.pass ? 'ready-for-visual-review' : 'geometry-issues';
    return { ...report, reportFile };
  } catch (error) {
    report.status = 'failed';
    report.error = error.message;
    throw error;
  } finally {
    await writeFile(reportFile, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  }
}
