import {librarySelection} from "./starter-library.js?v=100";
// Shared line icons. All paths are local constants. Button names remain available
// when the compact toolbar hides its text.
export const paths={
  settings:"M10 3h4l.7 2.6 1.9 1.1 2.6-.7 2 3.4-1.9 1.9v1.5l1.9 1.9-2 3.4-2.6-.7-1.9 1.1L14 21h-4l-.7-2.5-1.9-1.1-2.6.7-2-3.4 1.9-1.9v-1.5l-1.9-1.9 2-3.4 2.6.7 1.9-1.1zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  books:"M3 4h4v16H3zM10 4h3v16h-3zM16 5l3-1 3 15-3 1z",
  plus:"M12 4v16M4 12h16",
  menu:"M5 12h.1M12 12h.1M19 12h.1",
  bell:"M4 17h16l-2-3V9a6 6 0 1 0-12 0v5zM10 20q2 2 4 0",
  folder:"M3 5h7l2 2h9v12H3z",
  edit:"M4 20l1-5L17 3l4 4L9 19zM14 6l4 4",
  grid:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  list:"M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1",
  pause:"M7 5v14M17 5v14",
  stop:"M5 5h14v14H5z",
  play:"M6 4l13 8-13 8z",
  restart:"M3 4v6h6M3.5 10a9 9 0 1 1 1 7",
  sound:"M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 5q7 7 0 14",
  mute:"M3 9h4l5-4v14l-5-4H3zM16 9l6 6M22 9l-6 6",
  star:"m12 2 3 6.5 7 .9-5.1 5 1.3 7-6.2-3.3-6.2 3.3 1.3-7-5.1-5 7-.9z",
  expand:"M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5",
  compact:"M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5",
  undo:"M3 10h11a5 5 0 0 1 0 10h-3M8 5l-5 5 5 5",
  screen:"M3 4h18v13H3zM12 17v4M8 21h8",
  controls:"M3 6h4m4 0h10M3 18h10m4 0h4M7 3v6h4V3zM13 15v6h4v-6z",
  equalizer:"M3 10v4m4-9v14m5-17v20m5-15v10m4-8v6",
  back:"M20 12H4m7-7-7 7 7 7"
};
export function lineIcon(icon){
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("aria-hidden","true");
  const line=document.createElementNS(svg.namespaceURI,"path");
  line.setAttribute("d",paths[icon]);
  svg.append(line);
  return svg;
}

export function iconButton(button,icon,name,only=false){
  const svg=lineIcon(icon);
  const label=document.createElement("span");
  label.textContent=name;
  button.classList.add("c-icon");
  button.title=name;
  button.setAttribute("aria-label",name);
  button.replaceChildren(svg);
  if(!only)button.append(label);
  return button;
}

export function libraryActivity(storage){
  const key="pod-playbook.library.activity.v1";
  if(storage?.put){
    const local=storage.get("device","activity")?.value;
    const played=new Map(local?.played),runs=new Map(local?.presetRuns);
    const has=id=>!!storage.get("favorite",id)?.value && !storage.get("favorite",id).deleted;
    const record=()=>storage.put("device","activity",{played:[...played],presetRuns:[...runs]});
    return {
      has, favorites:()=>storage.list("favorite").map(r=>r.id),
      recent:()=>storage.list("recent").slice(0,10).map(r=>r.id),
      last(id){
        const prior=runs.get(id)??played.get(id);
        const synced=storage.get("setup",id);
        if(!synced || synced.deleted)return prior;
        const options=structuredClone(synced.value);
        if(prior?.pods!=null)options.pods=prior.pods;
        if(["screen","simulate","pods"].includes(prior?.settings?.mode))options.settings.mode=prior.settings.mode;
        return options;
      },
      toggle(id){if(has(id))storage.remove("favorite",id);else storage.put("favorite",id,true);},
      forget(id){storage.batch(()=>{storage.remove("favorite",id);storage.remove("recent",id);storage.remove("setup",id);played.delete(id);runs.delete(id);record();});},
      launch(id,options,source=id){
        storage.batch(()=>{
          storage.put("recent",id,true);
          if(!options)return;
          storage.put("setup",id,structuredClone(options));
          if(source!==id)storage.put("setup",source,structuredClone(options));
          played.set(id,structuredClone(options));
          if(source===id)runs.delete(source);else runs.set(source,structuredClone(options));
          record();
        });
      }
    };
  }
  let stars=new Set(),played=new Map(),presetRuns=new Map();
  try {
    storage??=globalThis.localStorage;
    const data=JSON.parse(storage.getItem(key));
    if(Array.isArray(data?.stars))stars=new Set(data.stars.filter(k=>typeof k==="string"));
    if(Array.isArray(data?.played))played=new Map(data.played);
    if(Array.isArray(data?.presetRuns))presetRuns=new Map(data.presetRuns);
  } catch { /* Private sessions still have in-memory collections. */ }
  function persist(){
    try { storage.setItem(key,JSON.stringify({stars:[...stars],played:[...played],presetRuns:[...presetRuns]})); } catch {}
  }
  return {
    favorites:()=>[...stars].reverse(), recent:()=>[...played.keys()].reverse().slice(0,10),
    last:id=>presetRuns.get(id)??played.get(id), has:id=>stars.has(id),
    forget(id){stars.delete(id);played.delete(id);presetRuns.delete(id);persist();},
    toggle(id){if(!stars.delete(id))stars.add(id);persist();},
    launch(id,options,source=id){
      played.delete(id);
      const setup=structuredClone(options);
      played.set(id,setup);
      presetRuns.delete(source);
      if(source!==id)presetRuns.set(source,setup);
      if(played.size>100)played.delete(played.keys().next().value);
      if(presetRuns.size>100)presetRuns.delete(presetRuns.keys().next().value);
      persist();
    }
  };
}

// Follow Green uses the original shared-match runtime but belongs with
// the movement-neutral tools. Keep its ID for links and saved settings.
export const isTrainingTool=e=>!!e.definition.training || e.id==="diamond-dribble-no-taps";
export function collections(entries,activity){
  const sections=[], lookup=new Map(entries.map(e=>[e.id,e]));
  function add(title,items,quick=false){
    if(items.length)sections.push({title,items,quick});
  }
  const find=ids=>ids.map(id=>lookup.get(id)).filter(Boolean);
  add("Favorites",find(activity.favorites()),true);
  add("Recently played",find(activity.recent()),true);
  const games=entries.filter(e=>e.tool);
  entries=librarySelection(entries.filter(e=>!e.preset && !e.tool && !e.playlist));
  const select=fn=>entries.filter(e=>!isTrainingTool(e) && fn(e.definition.tags??{}));
  add("What’s New",entries.filter(e=>e.fresh));
  add("Training Tools",entries.filter(isTrainingTool),true);
  add("Game Tools",games,true);
  add("Agility fundamentals",entries.filter(e=>e.collection==="fundamentals"));
  add("Competitive games",select(t=>["Head to head","Teams","Turn taking"].includes(t.format)));
  const sports=new Set(entries.flatMap(e=>e.definition.tags?.designedFor??[]));
  for(const sport of sports)add(sport,select(t=>t.designedFor?.includes(sport)));
  for(const [title,pattern] of [["Agility & footwork",/agility|footwork|first step|lateral|change of direction/i],
      ["Reaction & decisions",/reaction|decision|awareness/i],["Memory",/memory/i],
      ["Teamwork",/teamwork|communication|relay/i]]){
    add(title,select(t=>t.skills?.some(s=>pattern.test(s))));
  }
  const shown=new Set(sections.filter(s=>!s.quick && s.title!=="What’s New").flatMap(s=>s.items));
  add("More to try",entries.filter(e=>!isTrainingTool(e) && !shown.has(e)));
  return sections;
}

// A pointer may deliver a click *after* the long press has already fired.
export function restartGesture(restart,ask,clock=globalThis){
  let timer,consumed=false;
  function release(){clock.clearTimeout(timer);}
  return {
    down(){
      release();
      consumed=false;
      timer=clock.setTimeout(()=>{consumed=true;restart();},1000);
    },
    cancel(){release();consumed=true;},
    release,
    click(keyboard=false){if(keyboard || !consumed)ask();}
  };
}

export function paceValues(specs,level){
  const values={};
  for(const [key,s] of Object.entries(specs)){
    if(!s.pace)continue;
    const end=s.pace[level<0 ? 0 : 1];
    const step=s.unit==="ms" && s.max>=1800 && [s.min,s.max,s.default,...s.pace].every(n=>n%50===0) ? 50 : 1;
    values[key]=Math.round((s.default+(end-s.default)*Math.abs(level)/100)/step)*step;
  }
  return values;
}

// Do not offer a dead half of the slider when Standard is already a limit.
export function paceBounds(specs){
  const paced=Object.values(specs).filter(s=>s.pace);
  return {
    min:paced.some(s=>s.pace[0]>s.default) ? -100 : 0,
    max:paced.some(s=>s.pace[1]<s.default) ? 100 : 0
  };
}

export function paceControl(specs,settings,fields){
  if(!fields.size)return [];
  const group=document.createElement("div"), title=document.createElement("label");
  const slider=document.createElement("input"), output=document.createElement("strong");
  const toggle=document.createElement("button"), bounds=document.createElement("div");
  const panel=document.createElement("div");
  group.className="c-duration c-pace";
  title.className="c-setting";
  title.htmlFor="c-pace";
  title.append("Pace",output);
  const {min,max}=paceBounds(specs);
  Object.assign(slider,{id:"c-pace",type:"range",min,max,step:10,value:0});
  slider.setAttribute("aria-label","Pace");
  for(const text of [min<0 && "Relaxed","Standard",max>0 && "Intense"].filter(Boolean)){
    const label=document.createElement("span");
    label.textContent=text;
    bounds.append(label);
  }
  group.append(title,slider,bounds);
  toggle.className="c-link";
  toggle.textContent="Fine-tune timing";
  panel.id="c-pace-details";
  toggle.setAttribute("aria-controls",panel.id);
  function expand(on){
    panel.hidden=!on;
    toggle.setAttribute("aria-expanded",String(on));
  }
  toggle.onclick=()=>expand(panel.hidden);
  function sync(){
    const matches=level=>Object.entries(paceValues(specs,level)).every(([key,value])=>settings[key]===value);
    const level=matches(slider.valueAsNumber) ? slider.valueAsNumber :
      Array.from({length:(max-min)/10+1},(_,i)=>min+10*i).find(matches);
    if(level!=null)slider.value=level;
    output.textContent=level==null ? "Custom" : level===0 ? "Standard" :
      (level<0?"Relaxed":"Intense")+(Math.abs(level)===100 ? "" : " · "+Math.abs(level)+"%");
    slider.setAttribute("aria-valuetext",output.textContent);
    return level==null;
  }
  for(const field of fields.values())panel.append(field.group);
  panel.oninput=sync;
  slider.oninput=()=>{
    const level=slider.valueAsNumber;
    for(const [key,value] of Object.entries(paceValues(specs,level))){
      const {input}=fields.get(key);
      input.value=value;
      input.dispatchEvent(new Event("input"));
    }
    slider.value=level;
    sync();
  };
  const standard=document.createElement("button");
  standard.textContent="Restore standard pace";
  standard.onclick=()=>{slider.value=0;slider.oninput();};
  panel.append(standard);
  if(fields.size===1){sync();return [group,panel];}
  expand(sync());
  return [group,toggle,panel];
}

// Leave touch scrolling and taps to the browser. Capture a mouse only after
// deliberate horizontal movement, including when it starts on a card button.
export function dragShelf(el) {
  let start,dragging=false;
  el.addEventListener("pointerdown",event=>{
    if(event.pointerType!=="mouse" || event.button!==0 || el.classList.contains("expanded") ||
        el.scrollWidth<=el.clientWidth) return;
    start={id:event.pointerId,x:event.clientX,y:event.clientY,left:el.scrollLeft};
  });
  el.addEventListener("pointermove",event=>{
    if(start?.id!==event.pointerId)return;
    const delta=start.x-event.clientX;
    if(!dragging){
      if(Math.abs(delta)<6 || Math.abs(delta)<Math.abs(start.y-event.clientY))return;
      el.setPointerCapture(start.id);
      el.classList.toggle("dragging",true);
      dragging=true;
    }
    el.scrollLeft=start.left+delta;
  });
  function end(event){
    if(start?.id!==event.pointerId)return;
    start=null;
    el.classList.toggle("dragging",false);
    if(dragging && event.type==="pointerup"){
      const block=click=>{
        if(!click.detail)return;
        click.preventDefault();
        click.stopPropagation();
      };
      el.addEventListener("click",block,{capture:true,once:true});
      setTimeout(()=>el.removeEventListener("click",block,true),0);
    }
    dragging=false;
  }
  for(const name of ["pointerup","pointercancel","lostpointercapture"])el.addEventListener(name,end);
  el.addEventListener("dragstart",e=>{if(start)e.preventDefault();});
}

// Only the destructive submit button accepts. Escape, Back and close() cancel.
export function confirmDiscard(dialog=document.getElementById("discard-dialog")) {
  if(dialog.open)return Promise.resolve(false);
  dialog.returnValue="";
  return new Promise(resolve=>{
    dialog.addEventListener("close",()=>resolve(dialog.returnValue==="discard"),{once:true});
    dialog.showModal();
  });
}

export const rolesOf = d => d.lanes.flatMap(l=>l.pods);
export const countText = n => n+" pod"+(n===1 ? "" : "s");
export const make = (tag,text,cls) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
export function button(text,action,cls) {
  const el = make("button",text,cls);
  el.type = "button";
  el.onclick = action;
  return el;
}
