import { practiceOptions, defaultPlayers, resolvePractice } from "./engine/practice.js?v=74";
import { participantName, practiceRoster } from "./engine/roster.js";

const modes={solo:"Solo",simultaneous:"Together",turns:"Take turns",heats:"Heats"};
export function supported(d) {
  return Array.from({length:d.practice.maxPlayers},(_,i)=>i+1)
    .flatMap(players=>practiceOptions(d,players).map(option=>({...option,players})));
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

export function choosePractice(d,{players=defaultPlayers(d),connected,layout,coach=false}={}) {
  const options=practiceOptions(d,players);
  const selected=options.find(o=>o.layout===layout) ??
    bestFit(options,connected);
  return resolvePractice(d,{players,layout:selected.layout,coach});
}

export function practiceControls($,connected,refresh) {
  const roster=practiceRoster();
  const panel=$("practice"), count=$("participants"), format=$("format"), coach=$("coach-start");
  let source, plan, automatic, lastCount;
  function update(players,layout) {
    lastCount=connected();
    plan=choosePractice(source,{players,layout,connected:lastCount,coach:coach.checked});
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
    const counts=[...new Set(options.map(o=>o.players))];
    count.replaceChildren(...counts.map(n=>new Option(n,n)));
    count.value=players;
    count.parentElement.hidden=counts.length===1 || !!(plan.group && !plan.group.setting);
    $("who").textContent=kind==="team" ? "Teams" : "Players";
    const available=options.filter(o=>o.players===players);
    const bySize=sizeOnly(available);
    $("format-title").textContent=bySize ? "Pods" : "Play style";
    if(bySize) {
      const fit=bestFit(available,lastCount);
      format.replaceChildren(new Option("Auto · "+fit.pods+" pods","auto"),
        ...available.reverse().map(o=>new Option(o.pods+" pods",o.layout)));
    } else {
      format.replaceChildren(...available.map(o=>new Option(modes[o.mode]+" · "+o.pods+" pods",o.layout)));
    }
    format.value=bySize && automatic ? "auto" : layout;
    format.parentElement.hidden=available.length<2;
    coach.parentElement.hidden=!source.practice.startPod || (!rotation && groups.length===1);
    $("rotation").textContent=groups.length>1 ?
      groups.length+(plan.mode==="heats" ? " heats" : " turns")+" · "+
      (plan.startPod ? "Tap blue to start each one." : "Coach starts each one.") :
      rotation ? (typeof source.practice.rotation.rounds==="number" ? source.practice.rotation.rounds+" turns each · " : "")+(plan.startPod ? "Tap blue to start." : "Coach starts each turn.") : "";
    $("names").parentElement.hidden=!!source.practice.group;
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
    select(d,filters={}) {
      source=d;
      coach.checked=filters.coach===true;
      const filtered=d.practice ? matchingOptions(d,filters) : [];
      const preferred=filtered.filter(o=>o.players===defaultPlayers(d));
      const choices=preferred.length ? preferred : filtered;
      lastCount=connected();
      const choice=bestFit(choices,lastCount);
      automatic=!filters.pods && (!filters.format || sizeOnly(choices));
      plan=choosePractice(d,{connected:lastCount,players:choice?.players,layout:choice?.layout,coach:coach.checked});
      draw();
    },
    get autoPods(){return automatic && format.value==="auto";},
    refit(){
      if(!source || connected()===lastCount) return;
      lastCount=connected();
      const options=practiceOptions(source,plan.players);
      if(!sizeOnly(options)) return;
      if(automatic && bestFit(options,lastCount).layout!==plan.layout) update(plan.players);
      else format.options[0].textContent="Auto · "+bestFit(options,lastCount).pods+" pods";
    },
    get plan(){return plan;},
    get names(){
      if(source.practice) return roster.names(plan.players,plan.kind);
      return source.scope==="lane" ? source.lanes.map(l=>source.rows[l.id]) : Object.values(source.rows);
    },
    mount(host){if(panel.parentElement!==host) host.append(panel);},
  };
}
