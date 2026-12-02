import {execFile} from 'node:child_process';
import {constants} from 'node:fs';
import {access, readdir, stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const run = promisify(execFile);
const tools = {
  codex: {name:'Codex', override:'FORGE_CODEX_BIN', commands:['codex']},
  blender: {name:'Blender', override:'BLENDER_BIN', commands:['blender']},
  ue5: {name:'Unreal Engine 5', override:'FORGE_UNREAL_BIN', commands:['UnrealEditor-Cmd', 'UnrealEditor']},
  godot: {name:'Godot', override:'FORGE_GODOT_BIN', commands:['godot4', 'godot']},
  unity: {name:'Unity', override:'FORGE_UNITY_BIN', commands:['Unity', 'unity']}
};

async function versions(root, pattern) {
  if (!root) return [];
  const names = await readdir(root).catch(() => []);
  return names.filter(name => pattern.test(name))
    .sort((a,b) => b.localeCompare(a, 'en', {numeric:true}))
    .map(name => path.join(root, name));
}

async function standardLocations(platform, env) {
  if (platform === 'darwin') {
    const appRoots = ['/Applications', path.join(homedir(), 'Applications')];
    const apps = (name, binary = name) => appRoots.map(root => path.join(root, `${name}.app/Contents/MacOS/${binary}`));
    const godot = (await Promise.all(appRoots.map(root => versions(root, /^Godot(?:[ ._-].*)?\.app$/i)))).flat();
    const ue = await versions('/Users/Shared/Epic Games', /^UE_5(?:[._]|$)/);
    const unity = await versions('/Applications/Unity/Hub/Editor', /^\d/);
    return {
      codex: appRoots.flatMap(root => [
        path.join(root, 'ChatGPT.app/Contents/Resources/codex-cli/bin/codex'),
        path.join(root, 'Codex.app/Contents/Resources/codex')
      ]),
      blender: apps('Blender'),
      godot: godot.flatMap(app => ['Godot','godot'].map(name => path.join(app, 'Contents/MacOS', name))),
      ue5: ue.map(root => path.join(root, 'Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor')),
      unity: unity.map(root => path.join(root, 'Unity.app/Contents/MacOS/Unity'))
    };
  }
  if (platform === 'win32' && env.ProgramFiles) {
    const ue = await versions(path.join(env.ProgramFiles, 'Epic Games'), /^UE_5(?:[._]|$)/);
    const blender = await versions(path.join(env.ProgramFiles, 'Blender Foundation'), /^Blender(?:\s|$)/);
    const unity = await versions(path.join(env.ProgramFiles, 'Unity', 'Hub', 'Editor'), /^\d/);
    return {
      ue5: ue.map(root => path.join(root,'Engine/Binaries/Win64/UnrealEditor-Cmd.exe')),
      blender: blender.map(root => path.join(root, 'blender.exe')),
      unity: unity.map(root => path.join(root, 'Editor/Unity.exe'))
    };
  }
  return {};
}

async function executable(candidates) {
  for (const file of new Set(candidates.filter(file => file && path.isAbsolute(file)))) {
    try {
      if (!(await stat(file)).isFile()) continue;
      await access(file, constants.X_OK);
      return file;
    } catch {}
  }
}

export async function discoverLocalToolchain({env = process.env, platform = process.platform} = {}) {
  const locations = await standardLocations(platform, env);
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const backgroundPython = path.join(project, '.local/forge-blender-stack/bpy-env', platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const backgroundRunner = path.join(project, 'integrations/blender/run_background.py');
  const runtime = await executable([backgroundPython]);
  const runnerAvailable = await stat(backgroundRunner).then(info => info.isFile()).catch(() => false);
  const directories = (env.PATH || env.Path || '').split(path.delimiter).filter(dir => path.isAbsolute(dir));
  const rows = Object.entries(tools).map(async ([id, {name, override, commands}]) => {
    const fromPath = directories.flatMap(dir => commands.map(command => path.join(dir, command + (platform === 'win32' ? '.exe' : ''))));
    const binary = await executable([env[override], ...fromPath, ...(locations[id] || [])]);
    return {
      id, name, status:binary ? 'detected' : 'not-found', binary:binary || null, override,
      ...(id === 'blender' && runtime && runnerAvailable ? {
        backgroundRuntime: {python: runtime, runner: backgroundRunner, status: 'installed'}
      } : {})
    };
  });
  return {model:'current-codex-session', tools:await Promise.all(rows)};
}

export async function verifyLocalTool(id) {
  const {tools: discovered} = await discoverLocalToolchain();
  const tool = discovered.find(item => item.id === id);
  if (!tool) throw new Error(`Choose one of: ${Object.keys(tools).join(', ')}.`);
  if (!tool.binary) return tool;
  if (id === 'ue5' || id === 'unity') return {...tool, status:'needs-project-check'};
  try {
    const {stdout} = await run(tool.binary, ['--version'], {timeout:12000, maxBuffer:64 * 1024, windowsHide:true});
    const version = stdout.trim().split(/\r?\n/)[0];
    return {...tool, status:version ? 'version-verified' : 'probe-failed', version:version || null};
  } catch (error) {
    return {...tool, status:'probe-failed', reason:error.killed ? 'timeout' : error.code || 'execution failed'};
  }
}
