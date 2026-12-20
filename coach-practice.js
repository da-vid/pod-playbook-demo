import { practiceOptions, defaultPlayers, resolvePractice } from "./engine/practice.js?v=79";
import { participantName, practiceRoster } from "./engine/roster.js";

const modes={solo:"Solo",simultaneous:"Together",turns:"Take turns",heats:"Heats"};
export function supported(d) {
  return Array.from({length:d.practice.maxPlayers},(_,i)=>i+1)
    .flatMap(players=>practiceOptions(d,players).map(option=>({...option,players})));
}

function countChoices(values,noun) {
  const counts=[...new Set(values)].sort((a,b)=>a-b);
  const first=counts[0],last=counts.at(-1);
  if(counts.length===1)return first+" "+noun+(first===1?"":"s");
  const choices=last-first===counts.length-1 ? first+"–"+last :
    counts.slice(0,-1).join(", ")+" or "+last;
  return choices+" "+noun+"s";
}

export function practiceSummary(d) {
  const options=d.practice ? supported(d) : [];
  if(!options.length)return [d.guide?.players,countChoices([Object.keys(d.layout.positions).length],"pod")].filter(Boolean);
  const noun=d.practice.kind==="team" ? "team" : "player";
  const perSeat=options[0].pods/options[0].players;
  const pods=options.length>1 && Number.isInteger(perSeat) && options.every(o=>o.pods===o.players*perSeat) ?
    countChoices([perSeat],"pod")+" per "+noun : countChoices(options.map(o=>o.pods),"pod");
  return [countChoices(options.map(o=>o.players),noun),pods];
}

export function matchingOptions(d,filters) {
  return supported(d).filter(o=>(!filters.players || o.players===Number.parseInt(filters.players)) &&
    (!filters.pods || o.pods===Number(filters.pods)) && (!filters.format || o.format===filters.format) &&
    (filters.available==null || o.pods<=filters.available));
}

// Only offer automatic resizing when the player roles stay the same.
function sizeOnly(options) {
  return options.length>1 && options.every(o=>o.mode===options[0].mode && o.width===options[0].width);
}

function bestFit(options,connected) {
  if(!connected) return options.find(o=>o.layout===0) ?? options[0];
  return options.find(o=>o.pods<=connected) ?? (sizeOnly(options) ? options.at(-1) : options[0]);
}

export function practiceMenu(d,{players=defaultPlayers(d),connected=0,layout,simulate=false}={}) {
  const all=practiceOptions(d,players);
  const options=simulate ? all : all.filter(o=>o.pods<=connected);
  // Keep a diagram and a connection requirement even if no size is playable.
  const fit=bestFit(all,connected);
  return {options,fit,bySize:sizeOnly(all),selected:options.find(o=>o.layout===layout) ?? fit};
}

export function choosePractice(d,{players=defaultPlayers(d),connected,layout,coach=false}={}) {
  // Explicit layouts are also used by offline previews. The menu filters
  // physical choices before handing a selected layout to this resolver.
  const {selected}=practiceMenu(d,{players,connected,layout,simulate:true});
  return resolvePractice(d,{players,layout:selected.layout,coach});
}

export function practiceControls($,connected,refresh) {
  const roster=practiceRoster();
  const panel=$("practice"), count=$("participants"), format=$("format"), coach=$("coach-start");
  let source, plan, menu, automatic, lastCount, simulate=false;
  function resolve(players=defaultPlayers(source),layout) {
    lastCount=connected();
    menu=practiceMenu(source,{players,layout,connected:lastCount,simulate});
    if(layout!==menu.selected.layout) automatic=true;
    plan=choosePractice(source,{players,layout:menu.selected.layout,coach:coach.checked});
  }
  function update(players,layout) {
    resolve(players,layout);
    draw();
    refresh();
  }
  function showNames() {
    const {players,kind}=plan;
    const names=roster.names(players,kind);
    const custom=names.some((n,i)=>n!==participantName(i,kind));
    const title=kind==="team" ? "Team names" : "Player names";
    $("name-title").textContent=title;
    $("name-action").textContent=(custom ? "Edit " : "Add ")+title.toLowerCase();
    $("name-summary").textContent=custom ? names.join(" · ") : "Optional";
  }
  function draw() {
    panel.hidden=!source.practice;
    if(panel.hidden) return;
    const {players,layout,groups,kind,rotation}=plan;
    const options=supported(source);
    const counts=[...new Set(options.filter(o=>!source.training || simulate || !lastCount ||
      o.pods<=lastCount || o.players===players).map(o=>o.players))];
    count.replaceChildren(...counts.map(n=>new Option(n,n)));
    count.value=players;
    count.parentElement.hidden=counts.length===1 || !!(plan.group && !plan.group.setting);
    $("who").textContent=kind==="team" ? "Teams" : "Players";
    const {options:available,bySize,fit}=menu;
    $("format-title").textContent=bySize ? "Pods" : "Play style";
    if(bySize && available.length) {
      format.replaceChildren(new Option("Auto · "+fit.pods+" pods","auto"),
        ...available.slice().reverse().map(o=>new Option(o.pods+" pods",o.layout)));
    } else {
      format.replaceChildren(...available.map(o=>new Option(modes[o.mode]+" · "+o.pods+" pods",o.layout)));
    }
    format.value=bySize && automatic ? "auto" : layout;
    format.parentElement.hidden=format.options.length<2;
    coach.parentElement.hidden=!source.practice.startPod || (!rotation && groups.length===1);
    $("rotation").textContent=groups.length>1 ?
      groups.length+(plan.mode==="heats" ? " heats" : " turns")+" · "+
      (plan.startPod ? "Tap blue to start each one." : "Coach starts each one.") :
      rotation ? (typeof source.practice.rotation.rounds==="number" ? source.practice.rotation.rounds+" turns each · " : "")+(plan.startPod ? "Tap blue to start." : "Coach starts each turn.") : "";
    $("names").parentElement.hidden=!!source.practice.group || ["signals","pool"].includes(source.training?.type);
    if(source.practice.group)return;
    showNames();
    $("name-fields").replaceChildren(...roster.names(players,kind).map((name,i)=>{
      const label=document.createElement("label"), input=document.createElement("input");
      input.placeholder=participantName(i,kind);
      input.value=name===input.placeholder ? "" : name;
      input.maxLength=32;
      input.autocomplete="off";
      label.append(input.placeholder,input);
      input.oninput=()=>{roster.set(i,input.value,kind); showNames();};
      return label;
    }));
  }
  count.onchange=()=>update(Number(count.value),automatic ? undefined : plan.layout);
  format.onchange=()=>{
    automatic=format.value==="auto";
    update(plan.players,automatic ? undefined : Number(format.value));
  };
  coach.onchange=()=>update(plan.players,plan.layout);
  $("reset-names").onclick=()=>{roster.reset();draw();};
  return {
    select(d,filters={},simulation=false) {
      source=d;
      simulate=simulation;
      coach.checked=filters.coach===true;
      const filtered=d.practice ? matchingOptions(d,filters) : [];
      const usable=d.training && connected() && !simulation ? filtered.filter(o=>o.pods<=connected()) : filtered;
      const preferred=usable.filter(o=>o.players===defaultPlayers(d));
      const choices=preferred.length ? preferred : usable;
      const choice=choices.find(o=>o.layout===filters.layout)??bestFit(choices,connected());
      automatic=!filters.pods && (!filters.format || sizeOnly(choices));
      resolve(choice?.players,choice?.layout);
      draw();
    },
    get autoPods(){return automatic && menu.bySize;},
    refit(){
      if(!source || simulate || connected()===lastCount) return;
      const before=plan.layout;
      resolve(plan.players,automatic && menu.bySize ? undefined : before);
      draw();
      if(plan.layout!==before) refresh();
    },
    get plan(){return plan;},
    get names(){
      if(source.practice) return roster.names(plan.players,plan.kind);
      return source.scope==="lane" ? source.lanes.map(l=>source.rows[l.id]) : Object.values(source.rows);
    },
    mount(host,simulation=false){
      if(simulate!==simulation){
        simulate=simulation;
        resolve(plan.players,plan.layout);
        draw();
      }
      if(panel.parentElement!==host) host.append(panel);
    },
  };
}
