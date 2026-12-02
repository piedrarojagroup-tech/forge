// A schedule points to native event IDs. Game dates use the project's calendar;
// production order is a separate editable number, independent of the fiction.
const recordType = 'board-settings';
const element = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
function button(text, action) {
  const b = element('button',text); b.type = 'button'; b.addEventListener('click',action); return b;
}
function namedOptions(rows, selected) {
  return rows.map(([value,label]) => {
    const o = element('option',label); o.value = String(value);
    o.selected = String(value) === String(selected); return o;
  });
}
function dataOf(o, fallback = {}) {
  if (o) {try { return JSON.parse(o.text); } catch {}}
  return fallback;
}
export function worldDay(calendar, date) {
  if (!date || !Number.isInteger(date.era) || !calendar.eras[date.era] ||
      !Number.isInteger(date.year) || date.year < 1 || !Number.isInteger(date.month) || !calendar.months[date.month] ||
      !Number.isInteger(date.day) || date.day < 1 || date.day > calendar.months[date.month].days) return null;
  const daysPerYear = calendar.months.reduce((n,m) => n+m.days,0);
  return (date.year-1)*daysPerYear + calendar.months.slice(0,date.month).reduce((n,m) => n+m.days,0) + date.day-1;
}
export function eventsForDay(calendar, datedEvents, date) {
  const day = worldDay(calendar,date);
  if (day == null) return [];
  return datedEvents.filter(e => {
    const start = worldDay(calendar,e.date);
    return start != null && e.date.era === date.era && start <= day && day < start + (e.duration || 1);
  });
}
export function mountWorkspaceEvents(api) {
  if (document.querySelector('.fw-events')) return;
  const en = document.documentElement.lang.toLowerCase().startsWith('en');
  const t = (zh,eng) => en ? eng : zh;
  const preset = {
    eras:[t('项目纪元','Project era')],
    months:Array.from({length:12},(_,i)=>({name:en?'Month '+(i+1):(i+1)+'月',days:30})),
    weekdays:en?['Mon','Tue','Wed','Thu','Fri','Sat','Sun']:['一','二','三','四','五','六','日'],
    moons:[]
  };
  const dialog = element('dialog',null,'fw-events');
  const header = element('header'), nav = element('nav'), main = element('main');
  const list = element('section',null,'fw-events-content'), side = element('aside'), status = element('output'); status.setAttribute('role','status');
  const tabs = [button(t('事件时间线','Event timeline'),()=>switchView('timeline')),button(t('游戏日历','Game calendar'),()=>switchView('calendar'))];
  nav.append(...tabs);
  const settings = button(t('历法设置','Calendar settings'),()=>editCalendar());
  const add = button(t('＋ 事件','＋ Event'),()=>editEvent(null));
  const close = button('×',()=>dialog.close()); close.setAttribute('aria-label',t('关闭','Close'));
  header.append(nav,add,settings,close); main.append(list,side); dialog.append(header,main,status); document.body.append(dialog);
  let view='timeline', activeId=null, editing=false, displayed={era:0,year:1,month:0,day:1}, busy=false;
  let calendar, events=[], records, byId, edgeRows=[];
  function read() {
    const all=api.getState()?.objects || [];
    byId = new Map(all.map(o=>[o.id,o]));
    records = all.filter(o=>o.forgeKind===recordType);
    calendar = dataOf(records.find(o=>o.forgeSetting==='world-calendar'),preset);
    const schedule = new Map(records.filter(o=>o.forgeSetting==='event-schedule').map(o=>[o.forgeSubject,dataOf(o)]));
    events = all.filter(o=>api.kind(o)==='event').map((o,i)=>({id:o.id,name:o.name,text:o.text,order:i+1,...schedule.get(o.id)}));
    events.sort((a,b)=>a.order-b.order || a.name.localeCompare(b.name));
    edgeRows = all.filter(o=>o.forgeFrom && o.forgeTo);
    if (!calendar.eras[displayed.era]) displayed.era=0;
    if (!calendar.months[displayed.month]) displayed.month=0;
    displayed.day=Math.min(displayed.day,calendar.months[displayed.month].days);
  }
  async function write(type, subject, values) {
    const text=JSON.stringify(values);
    if(text.length>2000) throw Error(t('历法设定过长，请缩短名称。','The calendar exceeds the native record size. Shorten the names.'));
    const old=(api.getState()?.objects||[]).find(o=>o.forgeSetting===type && (o.forgeSubject||'')===(subject||''));
    if(old) return api.updateObject(old.id,{text});
    return api.createCard({kind:recordType,forgeSetting:type,forgeSubject:subject||'',name:type,text,width:1,height:1,x:0,y:0},{select:false});
  }
  function note(s) {status.textContent=s || '';}
  function showSide(...nodes){side.replaceChildren(...nodes);side.hidden=false;}
  function formatDate(date) {
    if (worldDay(calendar,date)==null) return t('待排期','Unscheduled');
    return calendar.eras[date.era]+' · '+(en?'Year '+date.year:date.year+'年')+' · '+calendar.months[date.month].name+' · '+date.day;
  }
  function related(id) {
    return edgeRows.filter(e=>e.forgeFrom===id || e.forgeTo===id).map(e=>{
      const target=byId.get(e.forgeFrom===id?e.forgeTo:e.forgeFrom); return {edge:e,target};
    }).filter(row=>row.target && !['link',recordType].includes(api.kind(row.target)));
  }
  function gotoObject(id){
    const o=byId.get(id); if(!o) return;
    dialog.close(); api.revealOnSheet?.(o); api.select(id); api.frame(id);
  }
  function openEvent(id) {
    editing=false; activeId=id;
    const e=events.find(ev=>ev.id===id); if(!e){side.hidden=true;return;}
    const detail=element('div',null,'fw-event-detail');
    detail.append(element('small',formatDate(e.date)),element('h2',e.name),element('p',e.text===e.name?'':e.text));
    if(e.duration>1) detail.append(element('p',(en?'Duration · ':'持续 · ')+e.duration+t(' 天',' days')));
    if(e.weather) detail.append(element('p',t('环境 · ','Environment · ')+e.weather));
    const refs=related(id);
    if(refs.length){
      detail.append(element('h3',t('关联对象','Linked entries')));
      for(const {target} of refs) detail.append(button(target.name,()=>gotoObject(target.id)));
    }
    detail.append(element('hr'),button(t('编辑事件','Edit event'),()=>editEvent(e)),button(t('在画布定位','Show on canvas'),()=>gotoObject(id)));
    showSide(detail);
  }
  function draggable(el,id) {
    el.draggable=true; el.addEventListener('dragstart',e=>{e.dataTransfer.setData('application/x-forge-event',id);e.dataTransfer.effectAllowed='move';});
    return el;
  }
  function renderTimeline() {
    const lanes=new Map();
    for(const e of events){
      const name=e.lane || t('主线','Main sequence'); if(!lanes.has(name)) lanes.set(name,[]); lanes.get(name).push(e);
    }
    const nodes=[];
    for(const [name,items] of lanes){
      const lane=element('section',null,'fw-event-lane'); lane.append(element('h3',name));
      const cards=element('div',null,'fw-event-cards');
      for(const e of items){
        const card=button('',()=>openEvent(e.id)); card.className='fw-event-card';card.dataset.event=e.id;
        card.append(element('small',t('制作顺序 ','Production ')+e.order),element('strong',e.name),element('span',formatDate(e.date)));
        if(e.text!==e.name) card.append(element('p',e.text));
        const refs=related(e.id).map(({edge,target})=>api.kind(target)==='event'
          ? (edge.forgeTo===e.id?t('接续 ','After '):t('后续 ','Then '))+target.name : target.name).slice(0,4);
        if(refs.length) card.append(element('small',refs.join(' · ')));
        cards.append(draggable(card,e.id));
      }
      lane.append(cards);nodes.push(lane);
    }
    if(!nodes.length) nodes.push(element('p',t('先添加一个玩家会遇到的事件。','Add an event the player will encounter.')));
    const plan=productionOutline();
    list.replaceChildren(...(plan?[plan,element('h2',t('游戏事件','Game events'))]:[]),...nodes);
  }
  function productionOutline() {
    const state=api.getState();
    const sections=new Map((state.forgeCanvasSections||[]).map(section=>[section.stage,section]));
    const steps=(state.forgeWorkflowOverview?.ids||[]).map(id=>byId.get(id))
      .filter(o=>o?.forgeFlowPart==='step' && sections.has(o.forgeFlowTarget));
    if(!steps.length)return null;
    const panel=element('section',null,'fw-production-order');
    panel.append(element('h2',t('项目制作顺序','Production sequence')));
    for(const step of steps){
      const section=sections.get(step.forgeFlowTarget);
      const [title,...description]=(step.text || step.name || '').split('\n');
      const row=button('',()=>{
        dialog.close();
        document.dispatchEvent(new CustomEvent('forge:project-stage',{detail:{stage:section.stage}}));
      });
      const mark=element('span',section.statusLabel || section.statusEn || '');
      if(/当前|current|in progress/i.test(mark.textContent))row.setAttribute('aria-current','step');
      row.append(element('strong',title),element('span',description.join(' ')),mark);
      panel.append(row);
    }
    return panel;
  }
  async function dateDrop(id, date) {
    if(busy) return;
    const e=events.find(item=>item.id===id); if(!e) return;
    markBusy(true);
    try {
      const old=dataOf(records.find(o=>o.forgeSetting==='event-schedule'&&o.forgeSubject===id));
      await write('event-schedule',id,{...old,date,order:e.order}); activeId=id; editing=false; refresh(); note(t('事件日期已保存','Event date saved'));
    }catch(error){note(error.message);}finally{markBusy(false);}
  }
  function shiftMonth(delta) {
    const n=calendar.months.length, target=(displayed.year-1)*n+displayed.month+delta;
    if(target<0)return;
    displayed={...displayed,month:target%n,year:Math.floor(target/n)+1,day:1};renderCalendar();
  }
  function renderCalendar() {
    const toolbar=element('div',null,'fw-calendar-bar'), era=element('select');
    era.replaceChildren(...namedOptions(calendar.eras.map((v,i)=>[i,v]),displayed.era));era.setAttribute('aria-label',t('纪元','Era'));
    era.onchange=()=>{displayed.era=Number(era.value);renderCalendar();};
    const prev=button('‹',()=>shiftMonth(-1)),next=button('›',()=>shiftMonth(1));
    prev.title=t('上个月','Previous month');next.title=t('下个月','Next month');
    const year=element('input');year.type='number';year.min='1';year.max='99999';year.value=String(displayed.year);year.setAttribute('aria-label',t('年份','Year'));
    year.onchange=()=>{if(year.checkValidity()&&year.value){displayed.year=Number(year.value);renderCalendar();}};
    const month=element('select');month.setAttribute('aria-label',t('月份','Month'));month.replaceChildren(...namedOptions(calendar.months.map((m,i)=>[i,m.name]),displayed.month));month.onchange=()=>{displayed.month=Number(month.value);displayed.day=1;renderCalendar();};
    toolbar.append(era,prev,year,month,next);
    const grid=element('div',null,'fw-calendar-grid'), week=calendar.weekdays.length;
    grid.style.setProperty('--week',String(week));
    for (const name of calendar.weekdays) grid.append(element('strong',name));
    const first=worldDay(calendar,{...displayed,day:1})%week;
    for(let i=0;i<first;i++) grid.append(element('i'));
    for(let day=1;day<=calendar.months[displayed.month].days;day++){
      const date={...displayed,day}, cell=element('div',null,'fw-calendar-day'), absolute=worldDay(calendar,date);cell.dataset.day=String(day);
      const head=button(String(day),()=>{displayed.day=day;editEvent(null,date);});head.title=t('在这一天新建事件','Add an event on this date');cell.append(head);
      if(calendar.moons?.length){
        const mark=calendar.moons.map(m=>m.name+' '+Math.floor((absolute%m.period)/m.period*100)+'%').join(' · ');
        cell.title=t('月相周期进度 · ','Lunar cycle · ')+mark;
        if(calendar.moons.some(m=>absolute%m.period===0)) cell.append(element('small',t('新月','New moon')));
      }
      for(const e of eventsForDay(calendar,events,date)) cell.append(draggable(button(e.name,()=>openEvent(e.id)),e.id));
      cell.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('application/x-forge-event'))e.preventDefault();});
      cell.addEventListener('drop',e=>{e.preventDefault();dateDrop(e.dataTransfer.getData('application/x-forge-event'),date);});
      grid.append(cell);
    }
    const inbox=element('div',null,'fw-event-inbox');inbox.append(element('strong',t('待排期','Unscheduled')));
    for(const e of events.filter(e=>!e.date)) inbox.append(draggable(button(e.name,()=>openEvent(e.id)),e.id));
    list.replaceChildren(toolbar,grid,inbox);
  }
  function refresh() {
    read();
    if (view==='calendar')renderCalendar();else renderTimeline();
    if(!editing)openEvent(activeId);
  }
  function switchView(v) {
    view=v;tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===(v==='timeline'?0:1))));
    editing=false;note('');refresh();
  }
  function markBusy(on){busy=on; dialog.setAttribute('aria-busy',String(on));}
  function field(label, control) {
    const row=element('label',label);row.append(control);return row;
  }
  function input(value,type='text',max) {
    const el=element('input');el.type=type;el.value=String(value??'');if(max)el.maxLength=max;return el;
  }
  function number(value,min,max) {
    const el=input(value,'number');el.min=String(min);el.max=String(max);el.required=true;el.step='1';return el;
  }
  function editEvent(e,defaultDate) {
    editing=true;note('');const id=e?.id || null;
    const form=element('form');const name=input(e?.name,'text',120);name.required=true;
    const body=element('textarea');body.maxLength=2000;body.value=e?.text===e?.name?'':(e?.text||'');
    const line=input(e?.lane,'text',48), order=number(e?.order??(Math.max(0,...events.map(ev=>ev.order))+1),1,99999);
    const duration=number(e?.duration||1,1,36500), weather=input(e?.weather,'text',120);
    const date=e?.date || defaultDate || displayed, dated=input('','checkbox');dated.checked=Boolean(e?.date || defaultDate);
    const era=element('select');era.replaceChildren(...namedOptions(calendar.eras.map((item,i)=>[i,item]),date.era));
    const year=number(date.year,1,99999), month=element('select');
    month.replaceChildren(...namedOptions(calendar.months.map((item,i)=>[i,item.name]),date.month));
    const day=number(date.day,1,calendar.months[date.month]?.days||1),dateFields=element('fieldset');
    dateFields.append(field(t('纪元','Era'),era),field(t('年','Year'),year),field(t('月','Month'),month),field(t('日','Day'),day),field(t('持续天数','Duration (days)'),duration));
    dateFields.disabled=!dated.checked;dated.onchange=()=>{dateFields.disabled=!dated.checked;};
    month.onchange=()=>{day.max=String(calendar.months[Number(month.value)].days);};
    const actors=element('fieldset');actors.append(element('legend',t('关联场景与角色','Linked locations and characters')));
    const checked=new Map();
    const candidates=[...byId.values()].filter(o=>['location','character'].includes(api.kind(o)));
    for(const o of candidates){
      const links=related(id).filter(item=>item.target.id===o.id);
      const box=input('','checkbox');box.checked=Boolean(links.length);box.disabled=links.some(item=>item.edge.forgeKind!=='link');
      actors.append(field(o.name,box));checked.set(o.id,box);
    }
    if(!candidates.length)actors.append(element('small',t('画布中的地点、角色卡会出现在这里。','Location and character cards from your canvas appear here.')));
    const prior=element('fieldset');prior.append(element('legend',t('前置事件','Preceding events')));
    const precedes=new Map();
    for(const candidate of events.filter(row=>row.id!==id)){
      const incoming=edgeRows.filter(edge=>edge.forgeFrom===candidate.id && edge.forgeTo===id);
      const outgoing=edgeRows.some(edge=>edge.forgeFrom===id && edge.forgeTo===candidate.id);
      const box=input('','checkbox');box.checked=Boolean(incoming.length);
      box.disabled=outgoing || incoming.some(edge=>edge.forgeKind!=='link');
      prior.append(field(candidate.name,box));precedes.set(candidate.id,box);
    }
    if(!precedes.size)prior.hidden=true;
    const submit=element('button',t('保存事件','Save event'));submit.type='submit';
    form.append(element('h2',e?t('编辑事件','Edit event'):t('新建事件','New event')),
      field(t('事件名','Event name'),name),field(t('事件说明','Description'),body),field(t('剧情分线','Storyline'),line),
      field(t('制作顺序','Production order'),order),field(t('设置游戏内日期','Set game date'),dated),dateFields,
      field(t('场景天气或环境','Scene weather or environment'),weather),actors,prior,submit,button(t('返回','Back'),()=>{editing=false;refresh();}));
    let saveId=id;
    form.onsubmit=async ev=>{
      ev.preventDefault();if(busy || !name.value.trim())return;
      const values={order:Number(order.value),lane:line.value.trim(),date:dated.checked?{era:Number(era.value),year:Number(year.value),month:Number(month.value),day:Number(day.value)}:null,
        duration:dated.checked?Number(duration.value):1,weather:weather.value.trim()};
      if(values.date && worldDay(calendar,values.date)==null){note(t('日期超出了这个月的范围。','This day falls outside the month.'));return;}
      markBusy(true);submit.disabled=true;
      try{
        if(!saveId) saveId=(await api.createCard({kind:'event',name:name.value.trim(),text:body.value.trim()||name.value.trim()})).id;
        else await api.updateObject(saveId,{name:name.value.trim(),text:body.value.trim()||name.value.trim()});
        await write('event-schedule',saveId,values);
        for(const [target,box] of checked){
          const all=api.getState().objects;
          const links=all.filter(row=>(row.forgeFrom===saveId&&row.forgeTo===target)||(row.forgeTo===saveId&&row.forgeFrom===target));
          if(box.checked&&!links.length) await api.link(saveId,target);
          if(!box.checked)for(const row of links)if(row.forgeKind==='link')await api.unlink(row.id);
        }
        for(const [candidate,box] of precedes){
          if(box.disabled)continue;
          const links=api.getState().objects.filter(row=>row.forgeFrom===candidate&&row.forgeTo===saveId);
          if(box.checked&&!links.length)await api.link(candidate,saveId);
          if(!box.checked)for(const row of links)if(row.forgeKind==='link')await api.unlink(row.id);
        }
        activeId=saveId;editing=false;refresh();note(t('事件已保存','Event saved'));
      }catch(error){note(error.message);}finally{markBusy(false);submit.disabled=false;}
    };
    showSide(form);name.focus();
  }
  function editCalendar() {
    editing=true;note('');const form=element('form'),areas={};
    for(const [key,label,value] of [
      ['eras',t('纪元（每行一个）','Eras (one per line)'),calendar.eras.join('\n')],
      ['months',t('月份（名称 | 天数）','Months (name | days)'),calendar.months.map(m=>m.name+' | '+m.days).join('\n')],
      ['weekdays',t('星期名称（每行一个）','Weekdays (one per line)'),calendar.weekdays.join('\n')],
      ['moons',t('卫星（名称 | 周期天数）','Moons (name | cycle in days)'),(calendar.moons||[]).map(m=>m.name+' | '+m.period).join('\n')]]){
      const area=element('textarea');area.value=value;area.rows=key==='months'?5:3;area.dataset.calendarField=key;areas[key]=area;form.append(field(label,area));
    }
    const submit=element('button',t('保存历法','Save calendar'));submit.type='submit';
    form.prepend(element('h2',t('项目历法','Project calendar')));
    form.append(element('small',t('既有日期按纪元和月份的行序对应。','Existing dates use the era and month row positions.')),submit,button(t('返回','Back'),()=>{editing=false;refresh();}));
    const rows=(key)=>areas[key].value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    const unique=(arr)=>new Set(arr).size===arr.length;
    function periods(key,maximum,prop) {
      return rows(key).map(line=>{
        const parts=line.split('|').map(s=>s.trim());const n=Number(parts[1]);
        if(parts.length!==2||!parts[0]||parts[0].length>48||!Number.isInteger(n)||n<1||n>maximum) throw Error(t('请使用「名称 | 正整数」格式。','Use the format “name | positive integer”.'));
        return {name:parts[0],[prop]:n};
      });
    }
    form.onsubmit=async e=>{
      e.preventDefault();if(busy)return;markBusy(true);submit.disabled=true;
      try{
        const next={eras:rows('eras'),months:periods('months',120,'days'),weekdays:rows('weekdays'),moons:periods('moons',5000,'period')};
        if(!next.eras.length||!next.months.length||!next.weekdays.length || next.weekdays.length>16 || next.months.length>48 ||
          !unique(next.eras)||!unique(next.months.map(m=>m.name))||!unique(next.weekdays)||!unique(next.moons.map(m=>m.name)))
          throw Error(t('需要至少一个纪元、月份和星期；各自名称须唯一。最多 48 个月和 16 个星期名。','Supply distinct era, month and weekday names, with up to 48 months and 16 weekdays.'));
        read();
        const invalid=events.find(row=>row.date&&worldDay(next,row.date)==null);
        if(invalid)throw Error(t('先调整此事件的日期：','First reschedule this event: ')+invalid.name);
        await write('world-calendar','',next);editing=false;refresh();note(t('项目历法已保存','Project calendar saved'));
      }catch(err){note(err.message);}finally{markBusy(false);submit.disabled=false;}
    };
    showSide(form);
  }
  document.addEventListener('forge:open-events',e=>{
    if(!dialog.open)dialog.showModal();
    read();
    const selectedId=api.getSelectedId();
    activeId=e.detail?.id || (byId.has(selectedId) && api.kind(byId.get(selectedId))==='event' ? selectedId : null);
    if(activeId){const selected=events.find(item=>item.id===activeId);if(selected?.date) displayed={...selected.date};}
    switchView(e.detail?.view==='calendar'?'calendar':'timeline');
  });
  // Native canvas emits pan/selection events every frame; only rebuild when the stored object list changes.
  let lastObjects;
  document.addEventListener('forge:canvas-change',()=>{
    if(!dialog.open||editing||busy||api.getState()?.objects===lastObjects)return;
    lastObjects=api.getState()?.objects;refresh();
  });
  dialog.addEventListener('close',()=>{editing=false;activeId=null;});
  return dialog;
}
