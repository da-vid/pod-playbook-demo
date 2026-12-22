import {fieldNames} from "./source-schema.js?v=100";
import { check, fields, integer, list, id } from "./checks.js";
import { participantName } from "./roster.js";

// Alternatives inherit mechanics, never references to missing people or pods.
export function layouts({practice,...base}) {
  const {illustration,guide,scenarios,...common}=base;
  const variants=(practice?.variants??[]).map(({ready,...v})=>({
    ...common,...v,
    ...(ready!==undefined && {match:{...base.match,station:{...base.match.station,ready}}}),
    ...(guide || v.guide ? {guide:{...guide,...v.guide}} : {}),
    ...(v.parallel && {scope:"lane",scoreboard:{show:["points"],rankBy:"points"}}),
  }));
  for(const v of variants)if(v.match?.station && (v.parallel || Object.keys(v.rows).length>1)){
    v.match={...v.match};
    delete v.match.station;
  }
  return [base,...variants];
}

export function defaultPlayers(d) {
  if(d.practice?.group)return d.practice.group.default;
  if (d.practice?.partners) return 2;
  return Object.keys(d.rows).length;
}

// Rotating drills count turns from zero. The same expression works on the
// base court, a resized court and in a replay with a different round count.
function lastTurn(players,rounds) {
  return typeof rounds==="number" ? players*rounds-1 : {sub:[{mul:[players,rounds]},1]};
}

export function validatePractice(d,validate) {
  const p=d.practice;
  if (p===undefined) return;
  fields(p,"practice",fieldNames("practice"));
  if("group" in p){
    fields(p,"practice",["group","maxPlayers"]);
    fields(p.group,"practice.group",fieldNames("group"));
    check(d.scope==="match" && Object.keys(d.rows).length===1,"practice.group","use one shared score");
    integer(p.maxPlayers,"practice.maxPlayers",1,12);
    integer(p.group.min,"practice.group.min",1,p.maxPlayers);
    integer(p.group.default,"practice.group.default",p.group.min,p.maxPlayers);
    if("setting" in p.group){
      const spec=d.settings?.[p.group.setting];
      check(typeof p.group.setting==="string" && spec?.type==="integer" && !spec.unit &&
        spec.min===p.group.min && spec.max===p.maxPlayers && spec.default===p.group.default,
        "practice.group.setting","match the group size and default to one player-count setting");
    }
    return;
  }
  integer(p.maxPlayers,"practice.maxPlayers",defaultPlayers(d),12);
  if (d.scope==="lane") check(d.scoreboard.show.includes("points"),"practice","lane competition needs points");
  if ("partners" in p) check(p.partners===true && d.scope==="match" && p.maxPlayers===2 &&
    Object.keys(d.rows).length===1 && !p.rotation && !p.metric && !p.startPod,
    "practice.partners","use two partners with a single shared score");
  if ("kind" in p) check(["team","player"].includes(p.kind),"practice.kind","use team or player");
  if ("startPod" in p) id(p.startPod,"practice.startPod");
  if ("variants" in p) {
    list(p.variants,"practice.variants",d.training?.type==="quick"?15:11);
    for(const [i,v] of p.variants.entries()) {
      const path="practice.variants["+i+"]";
      fields(v,path,fieldNames("variant"));
      if("ready" in v)check(d.match.station && !v.parallel && Object.keys(v.rows??{}).length===1,path+".ready","use a single station");
      if("guide" in v) fields(v.guide,path+".guide");
      if("parallel" in v) check(v.parallel===true && d.scope==="match" && !p.rotation && !p.partners &&
        defaultPlayers(d)===1 && d.lanes.length===1 && v.lanes?.[0]?.pods?.join()===d.lanes[0].pods.join(),
        path,"copy the solo lane first");
      for(const key of ["layout","lanes","rows","instructions","scenarios"]) check(key in v,path,"missing "+key);
    }
  }
  if ("metric" in p) check(d.scope==="match" && !p.rotation && typeof p.metric==="string" &&
    d.scoreboard.show.length===0 && Object.hasOwn(d.scoreboard.extra ?? {},p.metric) &&
    d.scoreboard.extra[p.metric].startsWith("$memory."),"practice.metric","choose a public numeric counter");
  if ("rotation" in p) {
    fields(p.rotation,"practice.rotation",fieldNames("rotation"));
    const {rounds}=p.rotation;
    if (typeof rounds==="string") {
      const spec=d.settings?.[rounds.slice("$settings.".length)];
      check(rounds.startsWith("$settings.") && spec?.type==="integer" && spec.max<=32 &&
        d.memory?.turn?.max>=defaultPlayers(d)*spec.max-1,"practice.rotation.rounds","use a bounded rounds setting and allow enough turns");
    } else integer(rounds,"practice.rotation.rounds",1,32);
    list(p.rotation.starts,"practice.rotation.starts");
    check(d.scope==="match" && p.startPod && d.memory?.turn?.type==="integer" && d.memory.turn.public &&
      d.memory.turn.initial===0 && Object.hasOwn(d.derive ?? {},"active") && Object.hasOwn(d.derive,"lastTurn") &&
      !Object.hasOwn(d.controls ?? {},"startTurn"),"practice.rotation","use a public turn counter, active and lastTurn");
    check(d.scoreboard.show.includes("points") &&
      JSON.stringify(d.derive.lastTurn)===JSON.stringify(lastTurn(defaultPlayers(d),rounds)),
      "practice.rotation","include points and the zero-based lastTurn");
    for (const key of p.rotation.starts) {
      id(key,"practice.rotation.starts");
      const state=d.states[key];
      check(state?.on?.length===1 && state.on[0].event==="tap" && state.lights?.[0]?.pods===p.startPod &&
        !state.after && typeof state.on[0].go==="string" &&
        Object.keys(state.on[0]).every(k=>["go","when","event"].includes(k)),"practice.rotation.starts","expected a tap start state");
    }
  } else if(d.scope==="match" && !p.partners && defaultPlayers(d)>1) {
    check(p.maxPlayers===defaultPlayers(d) && !p.startPod && !p.metric,
      "practice","use one participant per simultaneous score row");
  } else if(d.scope==="match" && !p.partners) {
    check(defaultPlayers(d)===1 && (p.metric || d.scoreboard.show.includes("points")),
      "practice","shared turns need one score row and points or metric");
  }
  const seen=new Set();
  for(const [i,layout] of layouts(d).entries()) {
    if (i) {
      try { validate(layout); }
      catch(e) { throw new Error("practice.variants["+(i-1)+"]."+e.message); }
    }
    const width=layout.scope==="lane" ? layout.lanes.length : 1;
    const signature=width+"/"+Object.keys(layout.layout.positions).length;
    check(!seen.has(signature) && width<=p.maxPlayers,"practice.variants","use distinct supported sizes");
    seen.add(signature);
    if (p.startPod) check((layout.scope==="lane" ? layout.lanes[0].pods : Object.keys(layout.layout.positions)).includes(p.startPod),
      "practice.startPod","choose a pod available to the first player in every layout");
    if (layout.scope==="match") check(Object.keys(layout.rows).join()===Object.keys(d.rows).join(),"practice.rows","keep shared score IDs");
    if(p.rotation) {
      for(const count of new Set([1,p.maxPlayers])) validate(rotate(structuredClone(layout),p,count,true));
    }
  }
}

export function practiceOptions(d,players=defaultPlayers(d)) {
  integer(players,"players",1,d.practice?.maxPlayers ?? defaultPlayers(d));
  if(d.practice?.group){
    if(players<d.practice.group.min)return [];
    return [{layout:0,mode:players===1?"solo":"simultaneous",width:players,
      format:players===1?"Solo":d.tags?.format ?? "Group",pods:Object.keys(d.layout.positions).length}];
  }
  const options=[];
  for(const [layout,game] of layouts(d).entries()) {
    const width=d.practice?.partners ? 2 : game.scope==="lane" ? game.lanes.length : d.practice?.rotation ? 1 : Object.keys(game.rows).length;
    if (d.training?.type==="quick"){
      if(width===2 && players!==2)continue;
    }else if (d.training && !d.practice?.startPod && width!==players)continue;
    if (width>players || (!d.practice && players!==defaultPlayers(d))) continue;
    const mode=players===1 ? "solo" : d.practice?.rotation ? "turns" :
      width===players ? "simultaneous" : width===1 ? "turns" : "heats";
    const format=d.practice?.partners ? "Partners" : d.practice?.kind==="team" ? "Teams" :
      ({solo:"Solo",turns:"Turn taking",heats:"Group",simultaneous:"Head to head"})[mode];
    options.push({layout,mode,width,format,pods:Object.keys(game.layout.positions).length});
  }
  return options.sort((a,b)=>Number(a.mode==="heats")-Number(b.mode==="heats") || b.width-a.width || b.pods-a.pods);
}

// Shared pot games keep their own transitions and interleave rounds.
function rotate(game,p,count,coach) {
  const rows=Object.keys(game.rows);
  const ids=Array.from({length:count},(_,i)=>rows[i] ?? "seat"+(i+1));
  check(new Set(ids).size===count,"practice.rotation","reserved seat ID in use");
  game.rows=Object.fromEntries(ids.map((key,i)=>[key,participantName(i,p.kind)]));
  game.derive.active={at:[ids,{mod:["$memory.turn",count]}]};
  const {rounds}=p.rotation;
  game.derive.lastTurn=lastTurn(count,rounds);
  game.memory.turn.max=count*(typeof rounds==="number" ? rounds : game.settings[rounds.slice("$settings.".length)].max)-1;
  if(count===1) {
    for(const [key,m] of Object.entries(game.layout.markers ?? {})) {
      if(m.kind==="waiting") {
        delete game.layout.markers[key];
        if(game.layout.routes) {
          game.layout.routes=game.layout.routes.filter(r=>r.from!==key && r.to!==key);
          if(!game.layout.routes.length) delete game.layout.routes;
        }
      }
    }
  }
  if(coach) {
    for (const scenario of game.scenarios ?? []) {
      const first=scenario.steps.find(step=>step.tap || step.coach);
      if(first?.tap===p.startPod && p.rotation.starts.includes(game.start)) {
        delete first.tap;
        first.coach="startTurn";
        delete first.move;
      }
    }
    game.controls={...game.controls,startTurn:"Start turn"};
    for(const key of p.rotation.starts) {
      const state=game.states[key];
      delete state.lights;
      state.instruction="Wait for the coach to start.";
      state.on=[{event:"coach.startTurn",go:state.on[0].go}];
    }
  }
  return game;
}

export function resolvePractice(d,{players=defaultPlayers(d),layout,coach=false}={}) {
  const p=d.practice;
  const options=practiceOptions(d,players);
  const option=layout===undefined ? options[0] : options.find(o=>o.layout===layout);
  check(option,"layout","choose a supported layout for this group");
  const game=structuredClone(layouts(d)[option.layout]);
  const groups=[];
  const width=p && !p.rotation ? option.width : players;
  for(let i=0;i<players;i+=width) groups.push(Array.from({length:Math.min(width,players-i)},(_,j)=>i+j));
  if(p?.rotation) rotate(game,p,players,coach);
  if(p && !p.partners && !p.group && !["signals","pool"].includes(d.training?.type)) {
    game.tags={...game.tags,format:option.format};
    const hasCoach=Object.values(game.layout.markers ?? {}).some(m=>m.kind==="coach");
    game.guide={...game.guide,players:players+" "+(p.kind ?? "player")+(players===1 ? "" : "s")+(hasCoach ? " + coach" : "")};
  }
  const ownerKey=Object.entries(game.scoreboard.extra ?? {}).find(([,v])=>v==="$derive.active")?.[0];
  return {...option,players,definition:game,groups,group:p?.group,metric:p?.metric,kind:p?.kind,ownerKey,starts:p?.rotation?.starts,
    rounds:p?.rotation?.rounds,partners:!!p?.partners,rotation:!!p?.rotation,startPod:coach ? null : p?.startPod ?? null};
}
