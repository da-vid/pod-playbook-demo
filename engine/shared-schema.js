import {fieldNames,actions as actionFields} from "./source-schema.js?v=100";
import {pulsePeriod} from "./feedback.js?v=79";
import { eventSchema,eventAction } from "./shared-events.js?v=100";
import { palette, breakCues, breakMinimum } from "./visual-cues.js?v=79";
import { validateMix, validateRange } from "./random-draw.js?v=100";
import { check, checkInstruction, fields, list, id, label, integer } from "./checks.js?v=23";

export const metrics = ["points","attempts","misses","bestStreak","hitStreak"];
export const rgb = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const arity = { percentDrop:3, plus:2, min:2, without:2, remaining:2, eq: 2, lt: 2, gte: 2, if: 3, in: 2, at: 2, index: 2, reverse: 1, length: 1, and: 2, sub: 2, mul: 2, max: 2, mod: 2 };
const names = (map, path) => {
  fields(map, path);
  check(Object.keys(map).length <= 32, path, "too many entries");
  for (const key of Object.keys(map)) id(key, path + "." + key);
};

export function validateShared(d) {
  const { rows, controls = {}, memory = {}, states, scoreboard: board } = d;
  const pods = Object.keys(d.layout.positions);
  names(rows,"rows");
  list(Object.keys(rows),"rows",12);
  names(controls,"controls");
  for(const [name,map] of Object.entries({rows,controls}))
    for(const [id,value] of Object.entries(map))label(value,name+"."+id);
  names(memory,"memory");
  for (const [key, spec] of Object.entries(memory)) {
    const path = "memory." + key;
    fields(spec,path);
    if (spec.type === "integer") {
      fields(spec,path,fieldNames("integerMemory"));
      check(Number.isSafeInteger(spec.min) && Number.isSafeInteger(spec.max),path,"expected integer bounds");
      if (typeof spec.initial==="string" && spec.initial.startsWith("$settings.")) {
        const source=d.settings?.[spec.initial.slice(10)];
        check(source?.type==="integer" && source.min>=spec.min && source.max<=spec.max,
          path+".initial","choose an integer setting within the memory bounds");
      } else integer(spec.initial,path,spec.min,spec.max);
      check([undefined,true,false].includes(spec.public),path,"expected boolean public flag");
    } else if (["colors","pods"].includes(spec.type)) {
      fields(spec,path,fieldNames("listMemory"));
      integer(spec.maxLength,path+".maxLength",1,32);
      check(Array.isArray(spec.initial) && spec.initial.length <= spec.maxLength && spec.initial.every(v=>spec.type==="colors" ? rgb(v) : pods.includes(v)),path,"expected bounded "+spec.type+" list");
    } else {
      fields(spec,path,fieldNames("podMemory"));
      check(spec.type === "pod" && pods.includes(spec.initial),path,"expected a pod from this layout");
    }
  }
  names(states,"states");
  check(typeof d.start === "string" && Object.hasOwn(states,d.start),"start","unknown state");
  const pools = new Map([["$pods",d.lanes.flatMap(l => l.pods)]]);
  for (const lane of d.lanes) pools.set("$lanes."+lane.id,lane.pods);
  for (const [name,values] of Object.entries(d.constants ?? {})) pools.set("$constants."+name,values);
  const refs = new Set(["$pods","$lastTapped","$elapsedMs"]);
  eventSchema(d,pods,refs);
  const tapRefs=["$event.pod","$event.lane"];
  if(d.zones)tapRefs.push("$event.zone","$event.owner","$event.unlocked");
  if(d.initialOwners && Object.keys(rows).length===2)tapRefs.push("$event.otherOwner");
  for (const key of Object.keys(memory)) refs.add("$memory." + key);
  if (Object.keys(rows).length === 1) for (const key of metrics) refs.add("$score." + key);
  names(d.constants ?? {},"constants");
  for (const [key,value] of Object.entries(d.constants ?? {})) {
    list(value,"constants."+key);
    check(value.every(rgb),"constants."+key,"expected color palette");
    refs.add("$constants."+key);
  }
  const derive = d.derive ?? {};
  names(derive,"derive");
  for (const lane of d.lanes) refs.add("$lanes."+lane.id);
  for (const key of Object.keys(d.settings ?? {})) refs.add("$settings."+key);
  for (const key of Object.keys(derive)) refs.add("$derive."+key);
  const checking = new Set(), validated = new Set();
  function derived(key) {
    if (validated.has(key)) return;
    check(!checking.has(key),"derive."+key,"cyclic reference");
    checking.add(key);
    expr(derive[key],"derive."+key);
    checking.delete(key);
    validated.add(key);
  }
  for (const key of Object.keys(derive)) derived(key);
  function expr(value, path, local = [], depth = 0) {
    check(depth < 24,path,"expression too deep");
    if (typeof value === "string") {
      if (value.startsWith("$lane.")) check(false,"scope","use independent lanes for lane draws");
      if (value.startsWith("$")) check(refs.has(value) || local.includes(value),path,"unknown reference " + value);
      if (value.startsWith("$derive.")) derived(value.slice(8));
      return;
    }
    if (Number.isSafeInteger(value) || typeof value === "boolean") return;
    let args = value;
    if (!Array.isArray(value)) {
      fields(value,path,Object.keys(arity));
      const [op] = Object.keys(value);
      check(Object.keys(value).length === 1,path,"expected one operator");
      if(op==="remaining")check(typeof value[op]?.[0]==="string" && Object.hasOwn(d.timers??{},value[op][0]),path,"unknown timer pool");
      args = arity[op] === 1 ? [value[op]] : value[op];
      check(Array.isArray(args) && args.length === arity[op],path,"wrong operand count");
    }
    list(args,path);
    args.forEach(v => expr(v,path,local,depth+1));
  }
  function actions(items,path,local) {
    if (items === undefined) return;
    list(items,path);
    items.forEach((action,i) => {
      const key = path + "[" + i + "]";
      fields(action,key);
      if("when" in action){
        expr(action.when,key+".when",local);
        const {when,...body}=action;
        action=body;
      }
      if("update" in action){
        fields(action,key,fieldNames("update").filter(k=>k!=="when"));
        fields(action.update,key+".update");
        list(Object.keys(action.update),key+".update",16);
        for(const [name,value] of Object.entries(action.update)){
          check(Object.hasOwn(memory,name),key,"unknown memory field "+name);
          expr(value,key+".update."+name,local);
        }
        return;
      }
      if("awardMs" in action){
        fields(action,key,fieldNames("awardMs").filter(k=>k!=="when"));
        check(d.match.timeBank,key+".awardMs","declare match.timeBank");
        if(typeof action.awardMs==="number")integer(action.awardMs,key+".awardMs",0,120000);
        else expr(action.awardMs,key+".awardMs",local);
        return;
      }
      if("forEach" in action){
        fields(action,key,fieldNames("forEach").filter(k=>k!=="when"));
        check(!local.includes("$item") && Array.isArray(action.do),key,"one loop level only");
        expr(action.forEach,key+".forEach",local);
        actions(action.do,key+".do",[...local,"$item","$index"]);
        return;
      }
      if("clear" in action){
        fields(action,key,fieldNames("clear").filter(k=>k!=="when"));
        const name=action.clear;
        check(typeof name==="string" && (memory[name]?.type==="pods")!==Object.hasOwn(d.timers??{},name),
          key,"choose a pod list or timer with a unique name");
        return;
      }
      if(eventAction(d,action,key,local,expr))return;
      const op = ["add","pick","set","appendPick","append","permute"].find(k => Object.hasOwn(action,k));
      check(op && typeof action[op] === "string" && Object.hasOwn(memory,action[op]),key,"unknown action or memory field");
      const spec = memory[action[op]];
      if (op === "add") check(spec.type === "integer",key,"add requires an integer counter");
      if(op==="permute")check(["colors","pods"].includes(spec.type),key,"expected list");
      if(op==="append")check(spec.type==="pods",key,"expected pods list");
      if (op === "appendPick") check(spec.type==="colors",key,"expected a color list");
      if (op === "set" && typeof action.value === "number") {
        check(spec.type === "integer",key,"expected an integer field");
        integer(action.value,key+".value",spec.min,spec.max);
      }
      const args=Object.keys(actionFields[op]);
      fields(action,key,[op,...args]);
      for (const arg of args) if (arg !== "exclude" || arg in action) expr(action[arg],key+"."+arg,local);
    });
  }
  const edges = new Map();
  for (const [name,state] of Object.entries(states)) {
    const path = "states." + name, local = [], next = new Set();
    edges.set(name,next);
    const ranges = new Map();
    const lists = ["draw","enter","lights","on","after"];
    fields(state,path,[...fieldNames("matchState"),"cue"]);
    if("showTimer" in state)check(state.showTimer===true && state.after?.length===1 && !d.match.durationSeconds,
      path+".showTimer","use a single state deadline without a match clock");
    if ("cue" in state) {
      fields(state,path,fieldNames("cueState"));
      check(breakCues.includes(state.cue),path+".cue","unknown break cue");
      list(state.after,path+".after",1);
      const end=state.after[0];
      fields(end,path+".after[0]",fieldNames("transition"));
      const duration=breakMinimum(state.cue,pods,d.layout.positions);
      check(Number.isInteger(end.ms) && end.ms>=duration,path+".after","allow at least "+duration+" ms for the cue");
      check(typeof end.go==="string" && end.go!=="$stay",path+".after","choose a next state or $end");
    }
    checkInstruction(state,path);
    if("ready" in state){
      const r=state.on?.[0],light=state.lights?.[0];
      check(state.ready===true && !state.after && state.on?.length===1 && r.event==="tap" &&
        !r.record && !r.points && !r.do && state.lights?.length===1 &&
        ["instruction","#0000FF"].includes(light.color) && typeof light.pods==="string" &&
        Object.hasOwn(d.layout.positions,light.pods),path+".ready","use one blue start pod and an unscored tap");
    }
    for (const k of lists) if (k in state) list(state[k],path+"."+k);
    check(state.on || state.after || d.match.durationSeconds,path,"no input or deadline");
    for (const [i,draw] of (state.draw ?? []).entries()) {
      const key = path+".draw["+i+"]";
      fields(draw,key);
      list(draw.as,key+".as");
      const literal = Array.isArray(draw.from) && draw.from.every(v => typeof v !== "object" && !String(v).startsWith("$"));
      if ("range" in draw) {
        validateRange(draw,key);
        ranges.set("$draw."+draw.as[0],draw.range);
      } else {
        fields(draw,key,fieldNames("draw"));
        expr(draw.from,key,local);
        if (draw.exclude !== undefined) expr(draw.exclude,key,local);
        validateMix(draw,literal ? draw.from : pools.get(draw.from),key);
      }
      if (literal) {
        const pool = new Set(draw.from);
        let reserve = 0;
        if (Array.isArray(draw.exclude)) for (const value of draw.exclude) {
          if (typeof value === "object" || String(value).startsWith("$")) reserve++;
          else pool.delete(value);
        }
        check(pool.size >= draw.as.length + reserve,key,"too few choices after exclusions");
      }
      for (const target of draw.as) {
        id(target,key);
        check(!local.includes("$draw."+target),key,"duplicate binding");
        local.push("$draw."+target);
      }
    }
    actions(state.enter,path+".enter",local);
    for (const light of state.lights ?? []) {
      fields(light,path+".lights",fieldNames("light"));
      if("timerKey" in light)check(light.effect==="timerFade" && pods.includes(light.timerKey),path,"choose a timer key on this court");
      if(light.effect==="timerFade" || "timer" in light)check(light.effect==="timerFade" && typeof light.timer==="string" && Object.hasOwn(d.timers??{},light.timer),path,"timerFade requires a timer pool");
      if ("effect" in light && !pulsePeriod(light.effect) && !["dim","steady","timerFade"].includes(light.effect)) check(["fade","flash","countdown"].includes(light.effect) && state.after?.length === 1,
        path+".lights.effect","a light effect needs one deadline");
      if (light.effect === "flash") check(Number.isInteger(state.after[0]?.ms) && state.after[0].ms >= 800,
        path+".lights.effect","use at least 800 ms for two pulses");
      const context = "each" in light ? [...local,"$item","$index"] : local;
      if ("each" in light) expr(light.each,path+".lights.each",local);
      expr(light.pods,path+".lights.pods",context);
      for (const pod of Array.isArray(light.pods) ? light.pods : [light.pods]) {
        if (typeof pod === "string" && !pod.startsWith("$")) check(pods.includes(pod),path+".lights.pods","unknown pod");
      }
      expr(light.color,path+".lights.color",context);
      if (typeof light.color === "string" && !light.color.startsWith("$")) check(rgb(light.color) || Object.hasOwn(palette,light.color),path+".lights.color","invalid RGB");
      if ("when" in light) expr(light.when,path+".lights.when",context);
    }
    function destination(go,key,context,depth=0) {
      check(depth < 24,key,"destination too deep");
      if (typeof go === "string") {
        check(!d.parallel || go!=="$end",key,"parallel copies end together at the horn");
        check(["$end","$stay"].includes(go) || Object.hasOwn(states,go),key,"unknown destination");
        if (go !== "$stay") next.add(go);
        return;
      }
      fields(go,key,["if"]);
      check(Array.isArray(go.if) && go.if.length === 3,key,"expected conditional destination");
      expr(go.if[0],key,context);
      for (const branch of go.if.slice(1)) destination(branch,key,context,depth+1);
    }
    for (const kind of ["after","on"]) (state[kind] ?? []).forEach((r,i) => {
      const key = path+"."+kind+"["+i+"]", timed = kind === "after";
      fields(r,key,[...fieldNames(timed?"after":"on"),"undoCall"]);
      if ("feedback" in r) check(r.event === "tap" && ["correct","wrong","none"].includes(r.feedback),
        key+".feedback","use correct, wrong or none on a tap");
      const coach = Object.keys(controls).some(k => "coach."+k === r.event);
      if (timed) {
        if (r.ms?.range !== undefined) validateRange(r.ms,key+".ms",true);
        else if (typeof r.ms === "number") integer(r.ms,key+".ms",100,120000);
        else {
          check(typeof r.ms === "object" || (typeof r.ms === "string" && r.ms.startsWith("$")),key+".ms","expected delay");
          expr(r.ms,key+".ms",local);
          if (ranges.has(r.ms)) validateRange({range:ranges.get(r.ms)},key+".ms",true);
        }
      }
      else check(coach || Object.keys(d.timers??{}).some(k=>r.event==="expire."+k) || r.event === "tap",key+".event","unsupported event");
      const context = r.event === "tap" ? [...local,...tapRefs] : r.event?.startsWith("expire.") ? [...local,"$event.pod"] : local;
      if ("when" in r) expr(r.when,key+".when",context);
      if ("to" in r) {
        expr(r.to,key+".to",context);
        if (typeof r.to === "string" && !r.to.startsWith("$")) check(Object.hasOwn(rows,r.to),key+".to","unknown row");
      }
      if (Object.keys(rows).length > 1 && ("record" in r || "points" in r)) check("to" in r,key+".to","choose a score row");
      if ("points" in r) expr(r.points,key+".points",context);
      if ("record" in r) check(["correct","miss","wrong"].includes(r.record),key,"unknown outcome");
      if ("undoCall" in r) {
        fields(r,key,fieldNames("undo"));
        check(coach && r.undoCall === true,key,"coach only");
      }
      if ("saveCall" in r) check(!d.zones && !d.timers && !d.match.timeBank && coach && r.saveCall === true && !state.after && r.record && r.go,key,"save a timer-free coach call");
      actions(r.do,key+".do",context);
      if ("go" in r) destination(r.go,key+".go",context);
    });
  }
  const seen = new Set([d.start]);
  for (const name of seen) for (const next of edges.get(name) ?? []) seen.add(next);
  for (const name of Object.keys(states)) check(seen.has(name),"states."+name,"unreachable state");
  check(d.match.durationSeconds || seen.has("$end"),"match","provide a clock or reachable end");
  fields(board,"scoreboard",fieldNames("matchBoard"));
  fields(board.multipliers ?? {},"scoreboard.multipliers",Object.keys(rows));
  for(const ref of Object.values(board.multipliers ?? {})){
    check(Object.entries(memory).some(([key,v])=>v.public && ref==="$memory."+key && v.min>=1 && v.max<=9),
      "scoreboard.multipliers","use a public integer in the range 1–9");
  }
  check(Array.isArray(board.show) && board.show.every(k => metrics.includes(k) || (d.zones && k==="heldMs")) &&
    new Set(board.show).size === board.show.length,"scoreboard.show","unsupported or repeated metric");
  check(!("rankBy" in board) || (["points","heldMs"].includes(board.rankBy) && board.show.includes(board.rankBy)),"scoreboard.rankBy","rank by visible points or possession");
  if(board.show.includes("heldMs"))check(board.show.length===1 && board.rankBy==="heldMs","scoreboard","rank possession on its own");
  fields(board.labels ?? {},"scoreboard.labels",board.show);
  for (const text of Object.values(board.labels ?? {})) label(text,"scoreboard.labels");
  fields(board.extra ?? {},"scoreboard.extra");
  check(Object.keys(board.extra ?? {}).length <= 32,"scoreboard.extra","too many counters");
  check(board.show.length || Object.keys(board.extra ?? {}).length,"scoreboard","show a score or counter");
  for (const [key,value] of Object.entries(board.extra ?? {})) {
    label(key,"scoreboard.extra");
    // A public row selection can depend only on a public integer modulo a fixed roster.
    const source = typeof value === "string" && value.startsWith("$derive.") ? derive[value.slice(8)] : null;
    const [roster,offset] = Array.isArray(source?.at) ? source.at : [];
    const counter = ref => Object.keys(memory).some(k => memory[k].public && ref === "$memory."+k);
    const publicRow = Array.isArray(roster) && roster.every(k => typeof k === "string" && Object.hasOwn(rows,k))
      && counter(offset?.mod?.[0]) && offset.mod[1] === roster.length;
    check(counter(value) || publicRow,
      "scoreboard.extra."+key,"expose only public counters");
  }
  return d;
}
