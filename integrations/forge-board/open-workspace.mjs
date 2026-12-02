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
import { discoverLocalToolchain } from '../local-toolchain.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const project = resolve(here, '../..');
const pageName = 'FORGE-Workspace.html';

function replaceNative(source, needle, replacement) {
  if (!source.includes(needle) || source.indexOf(needle) !== source.lastIndexOf(needle)) {
    throw new Error('The native Canvas editor has changed. Review the FORGE integration before opening this version.');
  }
  return source.replace(needle, () => replacement);
}

function extendEditor(source, asset) {
  const moduleUrl = asset('FORGE-workspace-nav.js');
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
  js = replaceNative(js, '    objectLayer.append(element);\n  }', `    decorateCollectionObject(element, object);
    if (object.type === 'text' && object.forgeKind && object.forgeKind !== 'board-settings' && isSelectedObject && selectedIds.size === 1) {
      const handles = renderResizeHandles(object);
      for (const handle of handles.children) handle.title = document.documentElement.lang.startsWith('zh') ? '调整卡片大小' : 'Resize card';
      element.append(handles);
    }
    objectLayer.append(element);\n  }`);
  for (const hook of ['function applyViewport() {','function updateSelectionUi() {','function moveDrag(event) {','function moveResize(event) {']) {
    js = replaceNative(js, hook, hook + '\n  scheduleCollectionChange();');
  }
  const marquee = '(object.type || "image") === "image" && rectsIntersect(rect, object)';
  js = replaceNative(js, marquee, 'forgeObjectOnSheet(object) && '+marquee);
  const groups = 'const groupMembers = useLayerGroup ? layerGroupMembers(object.layerGroupId) : [];';
  js = replaceNative(js, groups, groups.replace('layerGroupMembers(object.layerGroupId)','layerGroupMembers(object.layerGroupId).filter(forgeObjectOnSheet)'));
  const multi = 'const multiMembers = isMultiSelectionDrag ? selectedObjects() : [];';
  js = replaceNative(js, multi, multi.replace('selectedObjects()','selectedObjects().filter(forgeObjectOnSheet)'));
  js = replaceNative(js, 'function isAutoFocusableObject(object) {', 'function isAutoFocusableObject(object) {\n  if (object && !forgeObjectOnSheet(object)) return false;');
  const deletion = 'const deleteIds = groupId ? layerGroupMembers(groupId).map((object) => object.id) : ids;';
  js = replaceNative(js, deletion, `const candidateIds = groupId ? layerGroupMembers(groupId).map(o=>o.id) : ids;
  const deleteIds = state.objects.filter(o=>candidateIds.includes(o.id) && forgeObjectOnSheet(o)).map(o=>o.id);
  if (!deleteIds.length) return;
  for (const edge of state.objects) {
    if (edge.forgeKind === 'link' && (deleteIds.includes(edge.forgeFrom) || deleteIds.includes(edge.forgeTo))) deleteIds.push(edge.id);
  }`);
  js = replaceNative(js, 'function uploadImageFiles(files) {',"function uploadImageFiles(files, dropAt = null) {\n  const sheetId = document.documentElement.dataset.forgeSheet || '';");
  js = replaceNative(js, 'const position = uploadPosition(displaySize, nextX);', `const position = dropAt
      ? {x:nextX ?? Math.round(dropAt.x-displaySize.width/2), y:Math.round(dropAt.y-displaySize.height/2)}
      : uploadPosition(displaySize, nextX);`);
  js = replaceNative(js, 'lastObject = object;', `lastObject = object;
        if (sheetId) document.dispatchEvent(new CustomEvent('forge:object-added', {detail:{id:object.id,sheetId}}));`);
  // The project switcher's destination may have no FORGE artifacts.
  const switchLocation = 'window.location.href = \`\${url.pathname}\${url.search}\`;';
  js = replaceNative(js, switchLocation, 'window.location.href = "/" + url.search;');
  // The native server resolves assets by project id first. An old tab with a mismatched
  // thread must never attach editing handlers to another conversation's canvas.
  const guard = `
let forgeWorkspace;
function forgeObjectOnSheet(object) { return forgeWorkspace?.isVisibleOnSheet?.(object) !== false; }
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
import { mountWorkspaceMotion } from ${JSON.stringify(asset('FORGE-workspace-motion.js'))};
import { mountProjectRelations } from ${JSON.stringify(asset('FORGE-workspace-relations.js'))};
import { mountProjectCodex } from ${JSON.stringify(asset('FORGE-workspace-codex.js'))};
import { mountWorkspaceEvents } from ${JSON.stringify(asset('FORGE-workspace-events.js'))};
import { mountWorkspaceNav, frameObjects } from ${JSON.stringify(moduleUrl)};
import { mountWorkspaceCollection, decorateCollectionObject, scheduleCollectionChange, createWorkspaceApi } from ${JSON.stringify(asset('FORGE-workspace-collection.js'))};
import { mountWorkspaceContext } from ${JSON.stringify(asset('FORGE-workspace-context.js'))};
import { mountBoardTools } from ${JSON.stringify(asset('FORGE-workspace-board-tools.js'))};
import { mountMoodboard } from ${JSON.stringify(asset('FORGE-workspace-moodboard.js'))};
import { mountMoodboardChrome } from ${JSON.stringify(asset('FORGE-workspace-moodboard-chrome.js'))};
import { bindProjectGestures } from ${JSON.stringify(asset('FORGE-workspace-moodboard-gestures.js'))};
import { mountProjectPages } from ${JSON.stringify(asset('FORGE-workspace-project.js'))};
import { mountWorkspaceOverview } from ${JSON.stringify(asset('FORGE-workspace-overview.js'))};
import { compileDocument } from ${JSON.stringify(asset('FORGE-workspace-document-export.js'))};
import { mountEditorTools } from ${JSON.stringify(asset('FORGE-workspace-editor-tools.js'))};
forgeWorkspace = createWorkspaceApi({
  board, assetUrl, uploadImageFiles, pointerToWorld, screenToWorld, frameCanvasObject,
  selectObject, setActiveTool, showToast,
  canvasHistory, currentCanvasScopeMeta, captureSelectionSnapshot, selectionSnapshotForIds,
  restoreSelectionSnapshot, restoreCanvasObjects, restoreEntriesLocally, patchCanvasObjects,
  replaceLocalObjects, deleteObjectsById, refreshKnownObjectIds, render,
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
forgeWorkspace.frameObjects = frameObjects;
forgeWorkspace.compileDocument = compileDocument;
forgeWorkspace.mountEditorTools = mountEditorTools;
mountBoardTools(forgeWorkspace);
mountWorkspaceNav(forgeWorkspace);
mountWorkspaceCollection(forgeWorkspace);
mountWorkspaceContext(forgeWorkspace);
mountWorkspaceOverview(forgeWorkspace);
forgeWorkspace.bindProjectGestures = bindProjectGestures;
forgeWorkspace.mountMoodboardChrome = mountMoodboardChrome;
mountProjectPages(forgeWorkspace, mountMoodboard);
mountProjectCodex(forgeWorkspace);
mountWorkspaceEvents(forgeWorkspace);
mountProjectRelations(forgeWorkspace);
mountWorkspaceMotion(forgeWorkspace);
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
  const names = ['workspace-design-system.css','workspace.css', 'workspace-skin.js', 'workspace-nav.css', 'workspace-nav.js', 'workspace-assets.css', 'workspace-assets.js',
    'workspace-files.css', 'workspace-files.js', 'workspace-media.css', 'workspace-media.js', 'workspace-media-store.js', 'workspace-media-codec.js','workspace-media-handoff.js',
    'workspace-collection.js','workspace-collection.css','workspace-context.js','workspace-context.css',
    'workspace-board-tools.js','workspace-board-tools.css','workspace-overview.js','workspace-overview.css','workspace-project.js','workspace-project.css',
    'workspace-codex.js','workspace-codex.css','workspace-events.js','workspace-events.css',
    'workspace-document-export.js','workspace-editor-tools.js','workspace-editor-tools.css',
    'workspace-moodboard.js','workspace-moodboard-gestures.js','workspace-moodboard-chrome.js','workspace-assistant.js',
    'workspace-moodboard.css','workspace-moodboard-fidelity.css','workspace-relations.css','workspace-relations.js','workspace-motion.js','workspace-motion.css','workspace-arcade.css'];
  const [index, app, license, ...pieces] = await Promise.all([
    readFile(join(plugin, 'public/index.html'), 'utf8'), readFile(join(plugin, 'public/app.js'), 'utf8'),
    readFile(join(plugin,'LICENSE'), 'utf8'), ...names.map(name => readFile(join(here, name), 'utf8'))
  ]);
  const [bundle, seed, {tools}] = await Promise.all([
    browserPsdBundle(plugin), mediaSeed(projectDir,thread,assets,asset), discoverLocalToolchain()
  ]);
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
  // Resolve the saved finish before the browser paints the native canvas shell.
  html = replaceNative(html, '<head>', `<head>
<meta name="color-scheme" content="dark">
<script>
try {
  const root=document.documentElement;
  const surface=localStorage.getItem('forge.studio.surface.'+location.search);
  root.dataset.forgeSurface=['ink','umber'].includes(surface)?surface:'graphite';
  if(localStorage.getItem('forge.workspace.reduceMotion')==='reduce')root.dataset.forgeMotion='reduced';
} catch {}
if(['','#cover','#project'].includes(location.hash)){
  document.documentElement.dataset.forgeOpening='';
  setTimeout(()=>{delete document.documentElement.dataset.forgeOpening},2000);
}
</script>`);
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
  const edited = notice + extendEditor(app, asset);
  await mkdir(assets, { recursive:true });
  if (saved.demoProduction?.boardId === saved.boardId) {
    const demoPage = 'FORGE-Demo-Level.html';
    const label = pageLocale === 'en' ? 'Level preview' : '关卡白盒预览';
    const hook = '<button id="settingsButton"';
    html = replaceNative(html,hook,`<a class="forge-demo-level" href="${attr(asset(demoPage))}" target="_blank" rel="noopener">${label}</a>\n`+hook);
    await writeChanged(join(assets,demoPage),renderDemoLevelPreview(saved.demoProduction));
  }
  await Promise.all([writeChanged(join(assets,'FORGE-ag-psd.js'),bundle),
    writeChanged(join(assets,'FORGE-media-seed.json'),JSON.stringify(seed)),
    writeChanged(join(assets,'FORGE-Local-Tools.json'), JSON.stringify(tools.map(({id,name,status}) => ({id,name,status}))))]);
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
