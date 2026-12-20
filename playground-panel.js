import { arrangement, sequence } from "./effects-playground.js?v=79";
import { gallery } from "./engine/audition-cues.js?v=35";

const el=id=>document.getElementById("fx-"+id);
const button=(label,action,pressed)=>{
  const b=document.createElement("button");
  b.textContent=label;
  b.onclick=action;
  if (pressed!==undefined) b.setAttribute("aria-pressed",String(pressed));
  return b;
};
const item=id=>gallery.find(c=>c.id===id);
const seconds=(frames,speed)=> (frames.reduce((n,f)=>n+f.ms,0)/speed/1000).toFixed(2)+" s";
const memoryKey="pod-playbook.auditions.v2";

function previewPositions(pods,layout,custom) {
  if (layout==="custom") return custom;
  const {positions}=arrangement(pods,layout==="unknown" ? "rows" : layout);
  const [xs,ys]=[0,1].map(i=>pods.map(p=>positions[p][i]));
  const axis=(v,list)=>Math.max(...list)===Math.min(...list) ? .5 :
    (v-Math.min(...list))/(Math.max(...list)-Math.min(...list));
  const round=pods.length>1 && ["circle","hub"].includes(layout);
  return Object.fromEntries(pods.map((p,i)=>[p,round ?
    [(xs[i]+1)/2,(ys[i]+1)/2] : [axis(xs[i],xs),axis(ys[i],ys)]]));
}

export function bindPlayground({start,stop}) {
  const output=el("output"), count=el("count"), speed=el("speed"), layout=el("layout");
  const grid=el("grid"), status=el("status"), focus=el("focus");
  const physical=()=>output.value==="physical";
  const available=()=>physical() ? hardware : [..."ABCDEF"];
  let hardware=[], pads=new Map(), selected="gridStart", family="Countdown", pinned;
  let customSquare=false;
  let playing=false, locked=false, members=available(), winners=[...members], custom={}, notes={};
  try { notes=JSON.parse(localStorage.getItem(memoryKey)) || {}; } catch {}
  function save(change) {
    notes[selected]={...notes[selected],...change};
    try { localStorage.setItem(memoryKey,JSON.stringify(notes)); }
    catch { status.textContent="Browser storage unavailable. Notes last until you leave."; }
  }
  function candidates() {
    if (family==="Shortlist") return gallery.filter(c=>c.shortlisted);
    if (family==="Favorites") return gallery.filter(c=>notes[c.id]?.star);
    return gallery.filter(c=>c.event===family);
  }
  const settings=()=>({pods:[...members],physical:physical(),speed:Number(speed.value),layout:layout.value,
    brightness:Number(el("gain").value),positions:custom,focus:focus.value,winners:[...winners]});
  function play(names) {
    if(locked || !names.length || !members.length) return;
    start({...settings(),names,rest:Number(el("rest").value),loop:el("loop").checked});
  }
  function controls() {
    for(const field of el("events").parentElement.querySelectorAll("select,button,input")) {
      field.disabled=locked;
    }
    el("stop").disabled=!playing;
    el("compare").disabled=locked || !pinned || pinned===selected;
    el("all").disabled=locked || candidates().length<2;
    output.querySelector('[value="physical"]').disabled=!hardware.length;
  }
  function menu() {
    const events=["Shortlist",...new Set(gallery.map(c=>c.event))];
    if (gallery.some(c=>notes[c.id]?.star)) events.push("Favorites");
    el("events").replaceChildren(...events.map(name=>button(name,()=>{
      family=name;
      el("gallery").scrollTop=0;
      selected=candidates()[0].id;
      render();
    },name===family)));
    const choices=candidates();
    el("gallery").replaceChildren(...choices.map(c=>{
      const b=button(c.title,()=>{selected=c.id;render();},selected===c.id);
      const hint=document.createElement("small");
      hint.textContent=(notes[c.id]?.star ? "★  " : "")+(family==="Shortlist" ? c.event+" · " : "")+
        (c.original ? "Original · " : "")+
        seconds(sequence({...settings(),name:c.id}),Number(speed.value));
      b.append(hint);
      return b;
    }));
    el("all").textContent=choices.length===1 ? "One variation" : "Play all "+choices.length+" variations";
  }
  function describe(id) {
    const c=item(id);
    const frames=sequence({...settings(),name:id});
    el("title").textContent=c.title;
    el("description").textContent=c.description;
    el("duration").textContent=seconds(frames,Number(speed.value))+(c.event==="Countdown" ? " incl. Go" : "");
    el("timeline").replaceChildren(...frames.map(({colors,ms})=>{
      const block=document.createElement("span");
      block.style.flexGrow=ms;
      for (const color of colors.values()) {
        const line=document.createElement("i");
        line.style.background=color || "#24332e";
        block.append(line);
      }
      return block;
    }));
    const list=el("gallery"), choices=candidates();
    for (const [i,b] of [...list.children].entries()) {
      const current=choices[i].id===id;
      b.classList.toggle("auditioning",playing && current);
      if (current) {
        const top=b.getBoundingClientRect().top-list.getBoundingClientRect().top;
        if (top<0) list.scrollTop+=top;
        else if (top+b.offsetHeight>list.clientHeight) list.scrollTop+=top+b.offsetHeight-list.clientHeight;
      }
    }
  }
  function updateGroup(group,pod) {
    if(group.includes(pod) && group.length===1) return group;
    return available().filter(p=>p===pod ? !group.includes(p) : group.includes(p));
  }
  function setMembers(next) {
    const all=winners.length===members.length;
    members=next;
    winners=all ? [...members] : members.filter(p=>winners.includes(p));
    if (!winners.length) winners=[...members];
    if (!members.every(p=>custom[p])) { custom={};customSquare=false; }
    render();
  }
  function drawFloor() {
    const pos=previewPositions(members,layout.value,custom);
    grid.dataset.layout=layout.value==="custom" && customSquare ? "circle" : layout.value;
    grid.dataset.count=members.length;
    pads=new Map(members.map(key=>{
      const pad=button(key,()=>{});
      pad.title="Move "+key+" by dragging or using arrow keys";
      pad.setAttribute("aria-label","Position pod "+key);
      const place=([x,y])=>{
        pad.style.left=x*100+"%";
        pad.style.top=y*100+"%";
      };
      place(pos[key]);
      let drag;
      const move=(x,y)=>{
        if (locked) return;
        const clip=n=>Math.max(0,Math.min(1,n));
        pos[key]=[clip(x),clip(y)];
        customSquare=["circle","hub"].includes(grid.dataset.layout);
        custom=structuredClone(pos);
        layout.value="custom";
        place(pos[key]);
      };
      function finish() {
        drag=null;
        if(layout.value==="custom") { describe(selected);menu();controls(); }
      }
      pad.onpointerdown=e=>{
        if (locked) return;
        drag=grid.getBoundingClientRect();
        pad.setPointerCapture(e.pointerId);
      };
      pad.onpointermove=e=>{
        if (drag) move((e.clientX-drag.left)/drag.width,(e.clientY-drag.top)/drag.height);
      };
      pad.onlostpointercapture=finish;
      pad.onkeydown=e=>{
        const offset={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
        if(!offset) return;
        e.preventDefault();
        move(pos[key][0]+offset[0]*.05,pos[key][1]+offset[1]*.05);
        finish();
      };
      return [key,pad];
    }));
    grid.replaceChildren(...pads.values());
  }
  function render() {
    if (playing) return;
    const keys=available();
    const focal=focus.value;
    focus.replaceChildren(...members.map(k=>new Option(k,k)));
    if (members.includes(focal)) focus.value=focal;
    count.replaceChildren(...keys.map((_,i)=>new Option(String(i+1),String(i+1))));
    count.value=String(members.length);
    if (layout.value==="custom" && !members.every(p=>custom[p])) custom=previewPositions(members,"rows");
    el("members").replaceChildren(...keys.map(key=>button(key,()=>setMembers(updateGroup(members,key)),members.includes(key))));
    el("winners").replaceChildren(...members.map(key=>button(key,()=>{
      winners=updateGroup(winners,key);render();
    },winners.includes(key))));
    el("team").hidden=!candidates().some(c=>c.event==="Victory") && item(pinned)?.event!=="Victory";
    menu();
    drawFloor();
    describe(selected);
    el("play").textContent=physical() ? "▶  Play on pods" : "▶  Play preview";
    el("star").textContent=notes[selected]?.star ? "★ Favorite" : "☆ Favorite";
    el("star").setAttribute("aria-pressed",Boolean(notes[selected]?.star));
    el("note").value=notes[selected]?.text ?? "";
    el("pin").textContent=pinned===selected ? "Clear A" : "Set as A";
    el("pair").textContent=pinned ? "A · "+item(pinned).title+"   /   B · "+item(selected).title : "Pin A, then select another variation.";
    status.textContent=(physical() ? "On pods" : "Simulation")+" · "+members.join(" ")+
      (layout.value==="unknown" ? " · No spatial order" : "");
    controls();
  }
  output.onchange=()=>{
    const keys=available();
    const shared=keys.filter(p=>members.includes(p));
    setMembers(shared.length && members.length!==6 ? shared : [...keys]);
  };
  count.onchange=()=>setMembers(available().slice(0,Number(count.value)));
  for(const field of [speed,focus,el("gain"),layout]) field.onchange=render;
  el("pin").onclick=()=>{pinned=pinned===selected ? undefined : selected;render();};
  el("compare").onclick=()=>play([pinned,selected]);
  el("all").onclick=()=>play(candidates().map(c=>c.id));
  el("star").onclick=()=>{
    save({star:!notes[selected]?.star});
    if(family==="Favorites" && !notes[selected].star) {
      if (candidates().length) selected=candidates()[0].id;
      else family=item(selected).event;
    }
    render();
  };
  el("note").oninput=()=>save({text:el("note").value});
  el("play").onclick=()=>play([selected]);
  el("stop").onclick=stop;
  return {
    paint(colors,index) {
      for (const [key,pad] of pads) {
        const color=colors.get(key);
        pad.style.setProperty("--bulb",color || "#293b36");
        pad.classList.toggle("lit",Boolean(color));
      }
      for (const [i,block] of [...el("timeline").children].entries()) block.classList.toggle("current",index===i);
    },
    nowPlaying(name,i,total) {
      describe(name);
      status.textContent=(physical() ? "On pods" : "Simulation")+" · "+(i+1)+" / "+total+" · "+item(name).title;
    },
    sync(keys,busy,running) {
      const changed=hardware.join("")!==keys.join("");
      const finished=playing && !running;
      hardware=keys;
      locked=busy;
      playing=running;
      if (changed && physical()) {
        if (!keys.length) output.value="simulation";
        const keep=members.filter(k=>available().includes(k));
        setMembers(keep.length ? keep : available());
      } else if (!pads.size || finished) render();
      controls();
    },
    message(text) { status.textContent=text; },
  };
}
