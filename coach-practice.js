import { practiceOptions, defaultPlayers, resolvePractice } from "./engine/practice.js?v=100";
import { participantName, practiceRoster } from "./engine/roster.js";

import {raceCourt} from "./engine/practice-runner.js?v=100";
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

export function practiceMenu(d,{players=defaultPlayers(d),connected=0,layout,simulate=false,style}={}) {
  let all=practiceOptions(d,players);
  if(d.training?.type==="quick" && style && all.some(o=>o.mode===style))all=all.filter(o=>o.mode===style);
  const options=simulate ? all : all.filter(o=>o.pods<=connected);
  // Keep a diagram and a connection requirement even if no size is playable.
  const preferred=d.practice?.variants?.some(v=>v.ready) && all.find(o=>o.layout===0 && (!connected || o.pods<=connected));
  const split=d.training?.type==="quick" && !connected && style==="simultaneous" && all.find(o=>o.pods===6);
  const fit=preferred || split || bestFit(all,connected);
  return {options,fit,bySize:sizeOnly(all),selected:options.find(o=>o.layout===layout) ?? fit};
}

export function choosePractice(d,{players=defaultPlayers(d),connected,layout,coach=false}={}) {
  // Explicit layouts are also used by offline previews. The menu filters
  // physical choices before handing a selected layout to this resolver.
  const {selected}=practiceMenu(d,{players,connected,layout,simulate:true});
  return resolvePractice(d,{players,layout:selected.layout,coach});
}

// Run choices belong to this setup. They never change an authored scenario.
export function stationOptions(plan,prior={}) {
  const {station,repSet}=plan.definition.match;
  if(!station)return;
  const tracked=!plan.partners && (plan.players>1 || prior?.tracked===true);
  const count=station.count || repSet;
  const finite=count?"reps":"time";
  const mode=prior?.mode==="time" ? "time" : tracked || prior?.mode==="reps" ? finite : "continuous";
  const seconds=prior?.seconds;
  return {tracked,mode,arm:!!plan.startPod && !station.ready && !tracked && prior?.arm===true,seconds:Number.isInteger(seconds) && seconds>=1 && seconds<=3600 ? seconds : 60};
}

export function practiceControls($,connected,refresh) {
  const roster=practiceRoster();
  const panel=$("practice"), count=$("participants"), format=$("format"), coach=$("coach-start");
  let source, plan, menu, automatic, lastCount, simulate=false;
  let session,quickStyle;
  const style=$("quick-style");
  const quick=()=>source.training?.type==="quick";
  function resolve(players=defaultPlayers(source),layout) {
    lastCount=connected();
    menu=practiceMenu(source,{players,layout,connected:lastCount,simulate,style:quickStyle});
    if(layout!==menu.selected.layout) automatic=true;
    plan=choosePractice(source,{players,layout:menu.selected.layout,coach:coach.checked});
    plan.session=stationOptions(plan,session);
    // Kit updates that keep the same layout retain the mounted settings bindings.
    if(plan.session)plan.session=session=Object.assign(session??{},plan.session);
    const race=source.training?.type==="race";
    const spare=race && plan.pods<12 && (simulate || lastCount>plan.pods);
    $("race-start").parentElement.hidden=!spare;
    if(spare && $("race-start").checked){
      plan.raceStart=[..."ABCDEFGHIJKL"].find(p=>!Object.hasOwn(plan.definition.layout.positions,p));
      plan.court=raceCourt(plan.definition,plan.raceStart);
    }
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
    panel.hidden=!source.practice && !plan.session;
    if(panel.hidden) return;
    const {players,layout,groups,kind,rotation}=plan;
    const open=plan.session && !plan.session.tracked;
    $("station").hidden=!source.match.station;
    $("station-title").textContent=open ? "Open station" : "Tracked players";
    $("tracking").hidden=!!plan.partners || !source.practice || source.practice.maxPlayers===1;
    $("tracking").textContent=open ? "Track players" : "Use open station";
    if(!source.practice){
      count.parentElement.hidden=format.parentElement.hidden=coach.parentElement.hidden=$("names").parentElement.hidden=true;
      $("rotation").textContent="";
      return;
    }
    style.parentElement.hidden=!quick();
    if(quick()){
      const kinds=[["solo","Solo"],["simultaneous","Head to head"],["turns","Track turns"]];
      style.replaceChildren(...kinds.filter(([mode])=>(mode==="solo" || source.practice.maxPlayers>=2) && practiceOptions(source,mode==="solo"?1:2).some(o=>o.mode===mode))
        .map(([value,name])=>new Option(name,value)));
      style.value=plan.mode;
      style.parentElement.hidden=style.options.length<2;
    }
    const options=supported(source);
    const counts=[...new Set(options.filter(o=>!source.training || simulate || !lastCount ||
      o.pods<=lastCount || o.players===players).map(o=>o.players))];
    count.replaceChildren(...counts.filter(n=>!quick() || n>1).map(n=>new Option(n,n)));
    count.value=players;
    count.parentElement.hidden=quick() && plan.mode!=="turns" || open || counts.length===1 || !!(plan.group && !plan.group.setting);
    $("who").textContent=kind==="team" ? "Teams" : "Players";
    const {options:available,bySize,fit}=menu;
    $("format-title").textContent=bySize ? "Pods" : "Play style";
    if(bySize && source.practice.variants?.some(v=>v.ready)){
      format.replaceChildren(...available.slice().reverse().map(o=>new Option(o.pods+" pods · "+(source.practice.variants[o.layout-1]?.ready || source.match.station?.ready ? "Blue start":"Automatic"),o.layout)));
      automatic=false;
    }else if(bySize && available.length) {
      format.replaceChildren(new Option("Auto · "+fit.pods+" pods","auto"),
        ...available.slice().reverse().map(o=>new Option(o.pods+" pods",o.layout)));
    } else {
      format.replaceChildren(...available.map(o=>new Option(modes[o.mode]+" · "+o.pods+" pods",o.layout)));
    }
    format.value=bySize && automatic ? "auto" : layout;
    format.parentElement.hidden=format.options.length<2;
    coach.parentElement.hidden=!source.practice.startPod || !!plan.definition.match.station?.ready || (!rotation && groups.length===1);
    $("rotation").textContent=groups.length>1 ?
      groups.length+(plan.mode==="heats" ? " heats" : " turns")+" · "+
      (plan.definition.match.station?.ready ? "Follow the start signal." : plan.startPod ? "Tap blue to start each one." : "Coach starts each one.") :
      rotation ? (typeof source.practice.rotation.rounds==="number" ? source.practice.rotation.rounds+" turns each · " : "")+(plan.startPod ? "Tap blue to start." : "Coach starts each turn.") : "";
    if(quick())$("rotation").textContent=plan.width===2 ? (plan.pods/2)+" pods each" : "";
    $("names").parentElement.hidden=quick() && players===1 || open || !!source.practice.group || ["signals","pool"].includes(source.training?.type);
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
  $("tracking").onclick=()=>{
    const tracked=!plan.session || !plan.session.tracked;
    session={tracked};
    update(tracked && source.practice.maxPlayers>=2 && practiceOptions(source,2).length ? 2 : 1);
  };
  style.onchange=()=>{
    quickStyle=style.value;
    automatic=true;
    update(quickStyle==="solo"?1:2);
  };
  count.onchange=()=>update(Number(count.value),automatic ? undefined : plan.layout);
  format.onchange=()=>{
    automatic=format.value==="auto";
    update(plan.players,automatic ? undefined : Number(format.value));
  };
  $("race-start").onchange=()=>update(plan.players,plan.layout);
  coach.onchange=()=>update(plan.players,plan.layout);
  $("reset-names").onclick=()=>{roster.reset();draw();};
  return {
    select(d,filters={},simulation=false) {
      source=d;
      session=filters.session && {...filters.session};
      $("race-start").checked=filters.raceStart===true;
      simulate=simulation;
      coach.checked=filters.coach===true;
      const filtered=d.practice ? matchingOptions(d,filters) : [];
      if(quick() && filters.style){
        const styleChoices=supported(d).filter(o=>o.players===Number(filters.players) && o.mode===filters.style);
        if(styleChoices.length)filtered.splice(0,filtered.length,...styleChoices);
      }
      const usable=d.training && connected() && !simulation ? filtered.filter(o=>o.pods<=connected()) : filtered;
      if(quick() && !usable.length)usable.push(...filtered);
      const preferred=usable.filter(o=>o.players===defaultPlayers(d));
      const choices=preferred.length ? preferred : usable;
      const preferredLayout=filters.layout ?? (d.practice?.variants?.some(v=>v.ready) ? 0 : undefined);
      const choice=choices.find(o=>o.layout===preferredLayout) ?? bestFit(choices,connected());
      quickStyle=quick() ? filters.style ?? choice?.mode : undefined;
      automatic=!filters.pods && (!filters.format || sizeOnly(choices));
      resolve(choice?.players,choice?.layout);
      draw();
    },
    get autoPods(){return automatic && menu.bySize;},
    refit(){
      if(!source || simulate || connected()===lastCount) return;
      const before=plan.layout,oldStart=plan.raceStart;
      resolve(plan.players,automatic && menu.bySize ? undefined : before);
      draw();
      if(plan.layout!==before || oldStart!==plan.raceStart) refresh();
    },
    get plan(){return plan;},
    get names(){
      if(quick() && plan.players===1)return ["Open station"];
      if(plan.session && !plan.session.tracked)return plan.partners ? ["Open","station"] : ["Open station"];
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
