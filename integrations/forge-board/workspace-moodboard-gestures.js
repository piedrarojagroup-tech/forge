// Pin positions are local to this presentation of an existing stage. Its source objects
// retain their original arrangement in the full production canvas.
export function bindProjectGestures({viewport,world,mini,stage,scope,width,height,fitButton,zoomOut,zoomIn,zoomLabel,onMove}) {
  const key='forge.mood.layout.'+scope+'.'+stage;
  let saved={};
  try { saved=JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  const items=world.querySelectorAll('.mood-card');
  const positions=saved.positions || {};
  for (const card of items) {
    const p=positions[card.dataset.key];
    if (p?.length===2 && p.every(Number.isFinite)) {
      card.style.left=p[0]+'px';card.style.top=p[1]+'px';
    }
  }
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const point=(e,target)=>{const r=target.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
  let x=0,y=0,scale=1, mapScale, mapX, mapY, drag, blockUntil=0;
  let anchored=false;
  function save(){
    try {localStorage.setItem(key,JSON.stringify({positions,view:anchored?[x,y,scale]:null}));} catch {}
  }
  function bounds(){
    let left=0,top=0,right=width,bottom=height;
    for (const card of items) {
      left=Math.min(left,card.offsetLeft);top=Math.min(top,card.offsetTop);
      right=Math.max(right,card.offsetLeft+card.offsetWidth);bottom=Math.max(bottom,card.offsetTop+card.offsetHeight);
    }
    return {left,top,w:right-left,h:bottom-top};
  }
  const mapFrame=document.createElement('i');
  const markers=Array.from(items,()=>document.createElement('b'));
  mini.replaceChildren(...markers,mapFrame);
  function paint(){
    world.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
    zoomLabel.textContent=Math.round(scale*100)+'%';
    const b=bounds(),mw=mini.clientWidth,mh=mini.clientHeight;
    if (!mw || !mh) return;
    mapScale=Math.min((mw-8)/b.w,(mh-8)/b.h);
    mapX=(mw-mapScale*b.w)/2-b.left*mapScale;mapY=(mh-mapScale*b.h)/2-b.top*mapScale;
    const rectangle=(el,l,t,w,h)=>Object.assign(el.style,{left:l+'px',top:t+'px',width:w+'px',height:h+'px'});
    items.forEach((card,i)=>rectangle(markers[i],mapX+mapScale*card.offsetLeft,mapY+mapScale*card.offsetTop,mapScale*card.offsetWidth,mapScale*card.offsetHeight));
    rectangle(mapFrame,mapX-x/scale*mapScale,mapY-y/scale*mapScale,viewport.clientWidth/scale*mapScale,viewport.clientHeight/scale*mapScale);
  }
  function fit(includeAll=false){
    const b=includeAll?bounds():{left:0,top:0,w:width,h:height};
    scale=clamp(Math.min(viewport.clientWidth/b.w,viewport.clientHeight/b.h),0.12,1.6);
    x=(viewport.clientWidth-scale*b.w)/2-b.left*scale;
    y=Math.min(68,(viewport.clientHeight-scale*b.h)/2)-b.top*scale;
    anchored=false;paint();
  }
  function zoomAt(factor,px=viewport.clientWidth/2,py=viewport.clientHeight/2){
    const next=clamp(scale*factor,.12,4);
    x=px-(px-x)*next/scale;y=py-(py-y)*next/scale;scale=next;
    anchored=true;paint();save();
  }
  const chinese=document.documentElement.lang.startsWith('zh');
  const help=chinese
    ? '方向键平移，Shift 加方向键移动聚焦的素材，＋或－缩放，0 查看全图。'
    : 'Arrow keys pan. Shift and an arrow move a focused item. Plus or minus zoom. Zero fits the board.';
  viewport.tabIndex=0;
  viewport.setAttribute('role','region');
  viewport.setAttribute('aria-label',chinese?'灵感板画布':'Moodboard canvas');
  viewport.setAttribute('aria-description',help);
  viewport.title=help;
  const movementHistory=[],redoHistory=[];
  function applyPosition(card,left,top){
    card.style.left=left+'px';card.style.top=top+'px';
    positions[card.dataset.key]=[left,top];
    onMove?.();paint();
  }
  function rememberMove(card,from,to){
    if(from[0]===to[0] && from[1]===to[1])return;
    movementHistory.push({card,from,to});
    if(movementHistory.length>100)movementHistory.shift();
    redoHistory.length=0;
  }
  const events=new AbortController(),opts={signal:events.signal};
  const listen=(node,name,fn,extra={})=>node.addEventListener(name,fn,{...opts,...extra});
  listen(fitButton,'click',()=>{fit(true);save();});
  listen(zoomOut,'click',()=>zoomAt(.8));listen(zoomIn,'click',()=>zoomAt(1.25));
  listen(viewport,'keydown',e=>{
    const card=e.target.closest('.mood-card');
    if(e.altKey)return;
    if(e.ctrlKey || e.metaKey){
      if(e.key.toLowerCase()!=='z')return;
      const [source,target]=e.shiftKey?[redoHistory,movementHistory]:[movementHistory,redoHistory];
      const move=source.pop();
      if(!move)return;
      e.preventDefault();applyPosition(move.card,...(e.shiftKey?move.to:move.from));target.push(move);
      move.card.focus({preventScroll:true});save();return;
    }
    if(e.key==='+' || e.key==='=' || e.key==='-'){
      e.preventDefault();zoomAt(e.key==='-'?.8:1.25);return;
    }
    if(e.key==='0'){e.preventDefault();fit(true);save();return;}
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!delta)return;
    e.preventDefault();
    const [dx,dy]=delta;
    if(card && e.shiftKey){
      const from=[card.offsetLeft,card.offsetTop],to=[from[0]+dx*8,from[1]+dy*8];
      rememberMove(card,from,to);applyPosition(card,...to);
    }else{
      x-=dx*48;y-=dy*48;anchored=true;paint();
    }
    save();
  });
  listen(viewport,'focusin',e=>{
    const card=e.target.closest('.mood-card');
    if(!card || !card.matches(':focus-visible'))return;
    viewport.scrollLeft=0;viewport.scrollTop=0;
    const shell=viewport.getBoundingClientRect(),r=card.getBoundingClientRect();
    if(r.right>shell.right || r.left<shell.left || r.top<shell.top || r.bottom>shell.bottom){
      x=viewport.clientWidth/2-(card.offsetLeft+card.offsetWidth/2)*scale;
      y=viewport.clientHeight/2-(card.offsetTop+card.offsetHeight/2)*scale;
      anchored=true;paint();
    }
  });
  listen(viewport,'wheel',e=>{
    e.preventDefault();const [px,py]=point(e,viewport);
    if(e.shiftKey){x-=e.deltaY+e.deltaX;anchored=true;paint();save();return;}
    zoomAt(Math.exp(-clamp(e.deltaY,-180,180)*.003),px,py);
  },{passive:false});
  listen(viewport,'pointerdown',e=>{
    if(e.button!==0 || drag) return;
    const card=e.target.closest('.mood-card');
    drag={id:e.pointerId,card,px:e.clientX,py:e.clientY,x:card?card.offsetLeft:x,y:card?card.offsetTop:y,moved:false};
  });
  listen(viewport,'pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    const dx=e.clientX-drag.px,dy=e.clientY-drag.py;
    if(!drag.moved && Math.hypot(dx,dy)<4)return;
    if(!drag.moved){
      drag.moved=true;viewport.setPointerCapture(e.pointerId);viewport.dataset.dragging='true';
      if(drag.card)drag.card.dataset.forgeDragged='true';
    }
    if(drag.card){
      drag.card.style.left=(drag.x+dx/scale)+'px';drag.card.style.top=(drag.y+dy/scale)+'px';
      onMove?.();
    } else {x=drag.x+dx;y=drag.y+dy;anchored=true;}
    paint();
  });
  function finish(e){
    if(drag?.id!==e.pointerId)return;
    if(drag.moved){
      if(drag.card){
        const to=[drag.card.offsetLeft,drag.card.offsetTop];
        positions[drag.card.dataset.key]=to;rememberMove(drag.card,[drag.x,drag.y],to);
        delete drag.card.dataset.forgeDragged;
      }
      blockUntil=performance.now()+180;save();
    }
    if(viewport.hasPointerCapture(e.pointerId))viewport.releasePointerCapture(e.pointerId);
    drag=null;delete viewport.dataset.dragging;
  }
  listen(viewport,'pointerup',finish);
  listen(viewport,'pointercancel',finish);
  listen(viewport,'pointerleave',e=>{if(!drag?.moved && drag?.id===e.pointerId)drag=null;});
  listen(viewport,'click',e=>{if(performance.now()<blockUntil){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
  listen(mini,'pointerdown',e=>{
    if(!mapScale)return;
    const [px,py]=point(e,mini);
    x=viewport.clientWidth/2-(px-mapX)/mapScale*scale;
    y=viewport.clientHeight/2-(py-mapY)/mapScale*scale;
    anchored=true;paint();save();
  });
  if(saved.view?.length===3 && saved.view.every(Number.isFinite) && saved.view[2]>=.12 && saved.view[2]<=4){
    [x,y,scale]=saved.view;anchored=true;paint();
  } else fit();
  function startView(){
    fit();
    if(viewport.clientWidth>=600)return;
    const lead=world.querySelector('.fm-feature') || world.querySelector('.fm-action');
    if(!lead)return;
    scale=clamp(viewport.clientWidth/(lead.offsetWidth+80),.5,1.2);
    x=viewport.clientWidth/2-(lead.offsetLeft+lead.offsetWidth/2)*scale;
    y=70-lead.offsetTop*scale;
    paint();
  }
  const resize=new ResizeObserver(()=>anchored?paint():startView());resize.observe(viewport);
  return ()=>{
    events.abort();resize.disconnect();
    if(drag?.card)delete drag.card.dataset.forgeDragged;
    delete viewport.dataset.dragging;
  };
}
