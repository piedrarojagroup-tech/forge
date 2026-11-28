import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { locatePlugin } from './native-handoff.mjs';
import { browserPsdBundle, mediaSeed } from './workspace-media-setup.mjs';
import { publishFileIndex } from './file-index.mjs';
import { registerAssetSummary } from './publish-asset-summary.mjs';
import {boardLocale,readProjectLanguage} from './language.mjs';
import { renderDemoLevelPreview } from '../../core/demo-level-preview.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const project = resolve(here, '../..');
const pageName = 'FORGE-Workspace.html';

function replaceNative(source, needle, replacement) {
  if (!source.includes(needle) || source.indexOf(needle) !== source.lastIndexOf(needle)) {
    throw new Error('The native Canvas editor has changed. Review the FORGE integration before opening this version.');
  }
  return source.replace(needle, () => replacement);
}

function extendEditor(source, moduleUrl) {
  const historyImport = 'from "./canvas-history.js"';
  let js = replaceNative(source, historyImport, 'from "/canvas-history.js"');
  js = replaceNative(js, 'function loadLanguage() {', `function loadLanguage() {
  const forgeLanguage = document.documentElement.dataset.forgeLocale;
  if (forgeLanguage === "en" || forgeLanguage === "zh-Hans") return forgeLanguage === "en" ? "en" : "zh";`);
  const idHook = 'element.dataset.id = object.id;';
  js = replaceNative(js, idHook, idHook + `
    for (const key of ['forgeRoadmapStage', 'forgeStatus', 'forgeStage', 'forgeFrom', 'forgeTo', 'forgeRoadmapPart', 'forgeFlowPart', 'forgeFlowTarget']) {
      if (object[key] != null) element.dataset[key] = String(object[key]);
    }
    if (object.referenceGroup) element.dataset.forgeRefGroup = object.referenceGroup;
  `);
  // The project switcher's destination may have no FORGE artifacts.
  const switchLocation = 'window.location.href = \`\${url.pathname}\${url.search}\`;';
  js = replaceNative(js, switchLocation, 'window.location.href = "/" + url.search;');
  // The native server resolves assets by project id first. An old tab with a mismatched
  // thread must never attach editing handlers to another conversation's canvas.
  const guard = `
const forgeBound = new URL(${JSON.stringify(moduleUrl)}, location.origin).searchParams;
const forgeRequested = new URLSearchParams(location.search);
if (['project','threadId'].some(key => forgeRequested.get(key) !== forgeBound.get(key))) {
  document.body.textContent = document.documentElement.lang.startsWith('zh')
    ? '此画布链接与会话不匹配。请从原 Codex 会话重新打开。'
    : 'This canvas link belongs to another conversation. Reopen it from its Codex thread.';
  throw new Error('Mismatched FORGE canvas link.');
}
`;
  return guard + js + `
import { mountWorkspaceNav } from ${JSON.stringify(moduleUrl)};
mountWorkspaceNav({
  getState: () => state,
  getViewport: () => ({ ...viewport }),
  getTool: () => activeTool,
  getSelectedId: () => selectedId,
  setViewport: next => {
    viewport = { ...next };
    applyViewport();
    updateSelectionUi();
    scheduleViewportSave();
  }
});
`;
}

async function writeChanged(path, content) {
  const old = await readFile(path, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (old === content) return;
  const scratch = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(scratch, content);
    await rename(scratch, path);
  } finally {
    await rm(scratch, { force: true });
  }
}

export async function prepareWorkspace({ projectDir = project, thread, pluginRoot, nativeUrl, mediaService = false }) {
  if (!/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(thread || '')) throw new Error('Pass a valid FORGE thread id.');
  const plugin = await locatePlugin(pluginRoot);
  const [{ canvasIdForThread }, { assetsDirFor, runtimePathFor }] = await Promise.all([
    import(pathToFileURL(join(plugin, 'src/runtime.mjs'))),
    import(pathToFileURL(join(plugin, 'src/paths.mjs')))
  ]);
  // open_canvas resolves the canonical project id and native server for the thread.
  const runtime = nativeUrl ? null : JSON.parse(await readFile(runtimePathFor(projectDir), 'utf8'));
  const native = new URL(nativeUrl || runtime.url);
  if (native.protocol !== 'http:' || !['127.0.0.1','localhost','[::1]'].includes(native.hostname)
      || native.username || native.password || native.pathname !== '/' || !native.searchParams.get('project')
      || native.searchParams.get('threadId') !== thread || (runtime && resolve(runtime.projectDir) !== resolve(projectDir))) {
    throw new Error('Open the native canvas for this project and thread first, then pass its URL with --native-url.');
  }
  const assets = assetsDirFor(projectDir, canvasIdForThread(thread));
  const asset = name => '/assets/' + name + native.search;
  const attr = value => value.replaceAll('&', '&amp;').replaceAll('"','&quot;');
  const names = ['workspace.css', 'workspace-skin.js', 'workspace-nav.css', 'workspace-nav.js', 'workspace-assets.css', 'workspace-assets.js',
    'workspace-files.css', 'workspace-files.js', 'workspace-media.css', 'workspace-media.js', 'workspace-media-store.js', 'workspace-media-codec.js','workspace-media-handoff.js'];
  const [index, app, license, ...pieces] = await Promise.all([
    readFile(join(plugin, 'public/index.html'), 'utf8'), readFile(join(plugin, 'public/app.js'), 'utf8'),
    readFile(join(plugin,'LICENSE'), 'utf8'), ...names.map(name => readFile(join(here, name), 'utf8'))
  ]);
  const [bundle, seed] = await Promise.all([browserPsdBundle(plugin), mediaSeed(projectDir,thread,assets,asset)]);
  const service = mediaService ? await (await import('./media-server.mjs')).ensureMediaServer({
    projectDir, thread, origin:native.origin
  }) : {baseUrl:'',token:''};
  const mediaAttrs = Object.entries({
    thread, 'media-url':service.baseUrl, 'media-token':service.token,
    'summary-url':asset('FORGE-Asset-Summary.json'), 'store-url':asset('FORGE-workspace-media-store.js'),
    'codec-url':asset('FORGE-workspace-media-codec.js'), 'seed-url':asset('FORGE-media-seed.json'),
    'handoff-url':asset('FORGE-workspace-media-handoff.js')
  }).map(([key,value]) => 'data-'+key+'="'+attr(value)+'"').join(' ');
  const boards = join(projectDir,'.local','boards');
  const saved = JSON.parse(await readFile(join(boards,thread,'state.json'),'utf8'));
  if ((saved.threadId ?? saved.boardId) !== thread) throw new Error('The saved FORGE board belongs to another thread.');
  const pageLocale = boardLocale(saved,await readProjectLanguage(boards));
  let html = replaceNative(index, '<html lang="en">', '<html lang="' + pageLocale + '" data-forge-locale="' + pageLocale + '">');
  html = replaceNative(html, '<body>', '<body class="forge-workspace">');
  html = replaceNative(html, '<title>Codex-Canvas</title>', '<title>FORGE · Open Canvas</title>');
  const css = names.filter(name => name.endsWith('.css')).map(name =>
    '<link rel="stylesheet" href="' + attr(asset('FORGE-' + name)) + '">').join('\n');
  html = replaceNative(html, '</head>', css + '\n</head>');
  html = replaceNative(html, '<script src="/app.js" type="module"></script>', [
    '<script src="'+attr(asset('FORGE-ag-psd.js'))+'"></script>',
    '<script type="module" src="'+attr(asset('FORGE-workspace-files.js'))+'" data-files-url="'+
      attr(asset('FORGE-File-Index.json'))+'" data-thread="'+attr(thread)+'" data-board="'+attr(saved.boardId)+'"></script>',
    '<script type="module" '+mediaAttrs+' src="'+attr(asset('FORGE-workspace-media.js'))+'"></script>',
    '<script type="module" src="' + attr(asset('FORGE-editor.js')) + '"></script>',
    '<script type="module" src="' + attr(asset('FORGE-workspace-skin.js')) + '"></script>',
    '<script type="module" src="' + attr(asset('FORGE-workspace-assets.js')) + '" data-summary-url="' +
      attr(asset('FORGE-Asset-Summary.json')) + '" data-thread="' + attr(thread) + '"></script>'
  ].join('\n'));
  const notice = '/*\n' + license.replaceAll('*/','* /') + '\n*/\n';
  const edited = notice + extendEditor(app, asset('FORGE-workspace-nav.js'));
  await mkdir(assets, { recursive:true });
  if (saved.demoProduction?.boardId === saved.boardId) {
    const demoPage = 'FORGE-Demo-Level.html';
    const label = pageLocale === 'en' ? 'Level preview' : '关卡白盒预览';
    const hook = '<button id="settingsButton"';
    html = replaceNative(html,hook,`<a class="forge-demo-level" href="${attr(asset(demoPage))}" target="_blank" rel="noopener">${label}</a>\n`+hook);
    await writeChanged(join(assets,demoPage),renderDemoLevelPreview(saved.demoProduction));
  }
  await Promise.all([writeChanged(join(assets,'FORGE-ag-psd.js'),bundle),
    writeChanged(join(assets,'FORGE-media-seed.json'),JSON.stringify(seed))]);
  await registerAssetSummary(projectDir,thread,assets);
  await publishFileIndex(projectDir,thread,assets);
  await Promise.all(names.map((name, i) => writeChanged(join(assets, 'FORGE-' + name), pieces[i])));
  await writeChanged(join(assets, 'FORGE-editor.js'), edited);
  await writeChanged(join(assets, pageName), html);
  return new URL(asset(pageName), native.origin).href;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const {values} = parseArgs({options:{thread:{type:'string'},'plugin-root':{type:'string'},'native-url':{type:'string'},'media-service':{type:'boolean'}}});
  console.log(await prepareWorkspace({thread:values.thread,pluginRoot:values['plugin-root'],nativeUrl:values['native-url'],mediaService:values['media-service']}));
}
