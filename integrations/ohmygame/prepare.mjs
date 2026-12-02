import fs from 'node:fs/promises';
import { createReadStream, constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import path from 'node:path';

const github = 'https://github.com/WhiteTowerAI/ohmygame';
const extensions = new Set([
  '.html', '.htm', '.css', '.js', '.mjs', '.wasm', '.json', '.png', '.jpg', '.jpeg',
  '.webp', '.avif', '.gif', '.svg', '.ico', '.mp3', '.ogg', '.wav', '.m4a', '.webm',
  '.mp4', '.woff', '.woff2', '.ttf', '.glb', '.gltf', '.bin', '.ktx2', '.txt',
]);
const ignored = new Set(['node_modules', 'package.json', 'package-lock.json', 'ohmygame.json',
  'forge-playtest.json', 'playtest.md', 'agents.md']);

async function buildFiles(root, relative = '') {
  const entries = await fs.readdir(path.join(root, relative), {withFileTypes: true});
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.') || ignored.has(entry.name.toLowerCase())) continue;
    const name = path.join(relative, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Remove the symbolic link from the selected Web build: ' + name);
    if (entry.isDirectory()) files.push(...await buildFiles(root, name));
    if (entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase())) {
      files.push({source: path.join(root, name), name});
    }
  }
  return files;
}

async function digest(filename) {
  const hash = createHash('sha256');
  for await (const data of createReadStream(filename)) hash.update(data);
  return hash.digest('hex');
}
const json = value => JSON.stringify(value, null, 2) + '\n';

export async function prepareOhMyGame({source, output, brief}) {
  const origin = await fs.realpath(source);
  const dest = path.join(await fs.realpath(path.dirname(path.resolve(output))), path.basename(path.resolve(output)));
  const info = await fs.stat(origin);
  let files;
  if (info.isDirectory()) {
    if (dest === origin || dest.startsWith(origin + path.sep)) throw new Error('Choose a new folder outside the source build.');
    files = await buildFiles(origin);
  } else {
    if (!info.isFile() || !/\.html?$/i.test(origin)) throw new Error('Select a Web build folder with index.html or a self-contained .html build.');
    files = [{source: origin, name: 'index.html'}];
  }
  if (!files.some(it => it.name === 'index.html')) throw new Error('The build folder must contain index.html at its root.');
  if (brief && !(await fs.stat(brief)).isFile()) throw new Error('Select a Markdown file for the playtest brief.');
  const checks = brief ? await fs.readFile(brief, 'utf8') : '';
  await fs.mkdir(dest, {mode: 0o700});
  try {
    const artifacts = [];
    for (const {source: file, name} of files) {
      const target = path.join(dest, name);
      await fs.mkdir(path.dirname(target), {recursive: true, mode: 0o700});
      await fs.copyFile(file, target, constants.COPYFILE_EXCL);
      artifacts.push({path: name.split(path.sep).join('/'), sha256: await digest(target)});
    }
    const status = {
      format: 'FORGE-ohmygame-playtest', version: 1, status: 'prepared', entry: 'index.html',
      upstream: github, artifacts,
    };
    await fs.writeFile(path.join(dest, 'ohmygame.json'), json({type: 'general'}), { mode: 0o600 });
    await fs.mkdir(path.join(dest, '.ohmygame'), {mode: 0o700});
    await fs.writeFile(path.join(dest, '.ohmygame', 'settings.json'), json({version: 1, kind: 'web-game', name: path.basename(dest)}), { mode: 0o600 });
    await fs.writeFile(path.join(dest, 'PLAYTEST.md'), [
      '# FORGE local playtest',
      'Open this folder using OhMyGame’s Import folder action. In OhMyGame, start its Web preview.',
      'In the connected Codex conversation, identify this exact project folder, then use the ohmygame-studio tool game_use.',
      'Open the game, try the expected player action, capture the result and close the session.',
      'Record expected behavior, observed behavior and evidence. Keep source changes in the original project and prepare another snapshot after revisions.',
      'This handoff is for local playtesting. Project changes, generation calls and publishing are outside this task.',
      checks ? '## Project’s playtest checklist\n\n' + checks : 'Confirm the intended game interaction with the creator before calling the test complete.',
    ].join('\n\n') + '\n', { mode: 0o600 });
    await fs.writeFile(path.join(dest, 'forge-playtest.json'), json(status), { mode: 0o600 });
    return {...status, folder: dest};
  } catch (error) {
    await fs.rm(dest, {recursive: true, force: true});
    throw error;
  }
}

export async function ohMyGameStatus() {
  const isAccessible = file => fs.access(file).then(() => true, () => false);
  const apps = process.platform === 'darwin' ? [
    '/Applications/OhMyGame.app', path.join(homedir(), 'Applications', 'OhMyGame.app'),
  ] : [];
  const launcher = process.platform === 'darwin' ?
    path.join(homedir(), 'Library', 'Application Support', 'OhMyGame', 'bin', 'ohmygame-mcp') : null;
  const detected = (await Promise.all(apps.map(isAccessible))).some(Boolean);
  return {github, desktopApp: detected ? 'found' : apps.length ? 'not_found_in_standard_locations' : 'unverified',
    mcpLauncher: launcher && await isAccessible(launcher) ? 'found' : 'unverified', mcp: 'ohmygame-studio',
    setup: 'OhMyGame → Settings → MCP Server → Connect → use the Codex command shown there'};
}
