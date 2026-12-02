import fs from 'node:fs/promises';

function browserModule(name, source) {
  const body = source.replace(/^export \{ [\w, ]+ \};$/m, '');
  return 'const ' + name + ' = (() => {\n' + body + '\nreturn ' + name + ';\n})();';
}

export async function webPage() {
  const read = file => fs.readFile(new URL(file, import.meta.url), 'utf8');
  const [page, review, panel, preview, workbench, storage, brief, start, startScript, reuseScript, reuse, canvas, canvasCss, tokens, canvasModel, canvasScript, studioScript, arcadeCss, assistantScript] = await Promise.all([
    read('index.html'), read('../../core/design-review.mjs'), read('design-workbench.html'), read('design-preview.html'),
    read('design-workbench.js'), read('browser-store.js'),
    read('../../core/production-brief.mjs'), read('production-start.html'), read('production-start.js'),
    read('reuse-preview.js'), read('../../examples/courtyard-slice/reuse-layouts.json'),
    read('canvas.html'), read('canvas.css'), read('../../integrations/forge-board/workspace-design-system.css'), read('canvas-model.js'), read('canvas.js'), read('canvas-studio.js'), read('arcade.css'), read('../../integrations/forge-board/workspace-assistant.js')
  ]);
  const logic = [browserModule('designReview', review), browserModule('productionBrief', brief), browserModule('inspectProjectTask', assistantScript),
    'const courtyardReuse = ' + reuse.trim() + ';'].join('\n');
  return page.replace('<!-- FORGE_CANVAS_STYLE -->', () => '<style>\n' + tokens + '\n' + canvasCss + '\n' + arcadeCss + '\n</style>')
    .replace('<!-- FORGE_DESIGN_LOGIC -->', () => '<script>\n' + logic + '\n' + canvasModel + '\n</script>')
    .replace('<!-- FORGE_CANVAS -->', () => canvas)
    .replace('<!-- FORGE_PRODUCTION_START -->', () => start)
    .replace('<!-- FORGE_DESIGN_WORKBENCH -->', () => panel.replace('<!-- FORGE_DESIGN_PREVIEW -->', () => preview))
    .replace('<!-- FORGE_BROWSER_SCRIPTS -->', () => '<script>\n' + [workbench, startScript, reuseScript, studioScript, canvasScript].join('\n') + '\n</script>')
    .replace('<!-- FORGE_BROWSER_STORAGE -->', () => '<script>\n' + storage + '\n</script>');
}
