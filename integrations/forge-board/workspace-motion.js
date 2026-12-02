// User preferences are local. Project feedback follows confirmed objects from
// the native canvas, including changes arriving from another project client.
export function mountWorkspaceMotion(api) {
  const root=document.documentElement;
  const zh=root.lang.startsWith('zh');
  const storageKey='forge.workspace.reduceMotion';
  const system=matchMedia('(prefers-reduced-motion: reduce)');
  const nativeMenu=document.querySelector('#settingsMenu .settings-menu-section');
  if(nativeMenu && !nativeMenu.querySelector('[data-forge-motion-toggle]')){
    const button=document.createElement('button');
    button.type='button';button.className='settings-menu-row forge-motion-preference';
    button.dataset.forgeMotionToggle='';
    button.textContent=zh?'减少动态效果':'Reduce motion';
    nativeMenu.append(button);
  }
  let manual=false;
  function readPreference(){try{manual=localStorage.getItem(storageKey)==='reduce';}catch{}}
  function syncPreference(){
    const reduced=system.matches||manual;
    root.dataset.forgeMotion=reduced?'reduced':'full';
    for(const button of document.querySelectorAll('[data-forge-motion-toggle]')){
      button.setAttribute('aria-pressed',String(reduced));
      button.setAttribute('aria-disabled',String(system.matches));
      button.title=system.matches?(zh?'已跟随系统减少动态效果':'Reduced motion is enabled in system settings')
        :(zh?'减少工作台的动态效果':'Reduce motion in the workspace');
    }
  }
  readPreference();syncPreference();
  system.addEventListener('change',syncPreference);
  window.addEventListener('storage',e=>{if(!e.key || e.key===storageKey){readPreference();syncPreference();}});
  document.addEventListener('click',e=>{
    const button=e.target.closest?.('[data-forge-motion-toggle]');
    if(!button || system.matches)return;
    manual=!manual;
    try{localStorage.setItem(storageKey,manual?'reduce':'auto');}catch{}
    syncPreference();
  },true);
  // The project appearance popover can be created lazily. Initialise its
  // toggle whenever the user opens an actual popover or disclosure.
  document.addEventListener('toggle',syncPreference,true);
  document.addEventListener('focusin',e=>{if(e.target.matches?.('[data-forge-motion-toggle]'))syncPreference();});

  const status=document.createElement('output');
  status.className='forge-motion-announcement';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  document.body.append(status);
  let previous, previousObjects;
  const marks=new WeakMap();
  function mark(node) {
    clearTimeout(marks.get(node));node.dataset.forgeChanged='';
    marks.set(node,setTimeout(()=>{delete node.dataset.forgeChanged;},root.dataset.forgeMotion==='reduced'?1200:680));
  }
  function inspect(){
    const objects=api.getState()?.objects;
    if(!Array.isArray(objects) || objects===previousObjects)return;
    previousObjects=objects;
    const snap=new Map(objects.map(o=>[o.id,o]));
    if(!previous){previous=snap;return;}
    const affected=new Set();
    let label='';
    for(const o of objects){
      const old=previous.get(o.id);
      if(old && ['name','text','src','label','forgeFrom','forgeTo','forgeStatus','forgeTimestamp'].every(k=>old[k]===o[k]))continue;
      if(o.forgeKind==='board-settings' && !o.forgeSubject)continue;
      for(const id of [o.forgeSubject || o.id,o.forgeFrom,o.forgeTo].filter(Boolean))affected.add(id);
      if(!label)label=snap.get(o.forgeSubject || o.forgeTo || o.id)?.name || '';
    }
    for(const [id,old] of previous){
      if(snap.has(id) || (old.forgeKind==='board-settings' && !old.forgeSubject))continue;
      for(const target of [old.forgeSubject || id,old.forgeFrom,old.forgeTo].filter(Boolean))affected.add(target);
      if(!label)label=old.name || '';
    }
    previous=snap;
    if(!affected.size)return;
    status.textContent=affected.size===1 && label
      ? (zh?'画布更新 · ':'Canvas updated · ')+label
      : (zh?'画布已更新，涉及 '+affected.size+' 个对象':affected.size+' canvas objects updated');
    // Avoid styling offscreen native cards as a substitute for feedback inside a panel.
    const surface=document.querySelector('dialog[open]') || document.querySelector('.fm-mood:not([hidden])') || api.board;
    if(surface.matches('.forge-context-dialog')){
      // The editor owns its save/error text. The accent follows the completed
      // state change without replacing the editor's more specific message.
      const output=surface.querySelector('.fc-status');
      if(output?.textContent && !output.dataset.error)mark(output);
    }
    for(const node of surface.querySelectorAll('[data-id],[data-key],[data-entry-id]')){
      if(affected.has(node.dataset.id || node.dataset.key || node.dataset.entryId))mark(node);
    }
  }
  inspect();
  document.addEventListener('forge:canvas-change',inspect);
}
