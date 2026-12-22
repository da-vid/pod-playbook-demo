import {measure} from "./rep.js";
import { freshEvents,applyEvent,eventEffect,zoneTap } from "./shared-events.js?v=100";
import { lightColor } from "./visual-cues.js?v=79";
import { drawValues, rangeValue } from "./random-draw.js?v=100";
import { FEEDBACK_MS, pulsePeriod, pulse, resultLights, tapResult } from "./feedback.js?v=79";
import { check, integer } from "./checks.js";
import { rgb } from "./shared-schema.js?v=100";

const whole = v => {
  check(Number.isSafeInteger(v),"number","expected safe integer");
  return v;
};
const bool = v => {
  check(typeof v === "boolean","condition","expected boolean");
  return v;
};
const array = v => {
  check(Array.isArray(v),"list","expected list");
  return v;
};

export function sharedRules(d, settings, choose) {
  const pods = d.lanes.flatMap(l => l.pods);
  const lanes = Object.fromEntries(d.lanes.map(l => [l.id,l.pods]));
  const options = Object.fromEntries(Object.entries(d.settings ?? {}).map(([k,v]) => [k,settings[k] ?? v.default]));
  const ungraded=d.match.grading && !options[d.match.grading.enabled.slice(10)];
  const rows = Object.keys(d.rows);
  const initial = Object.fromEntries(Object.entries(d.memory ?? {}).map(([k,v]) =>
    [k,v.type==="integer" && typeof v.initial==="string" ? options[v.initial.slice(10)] : v.initial]));
  const score = id => ({ id, name: d.rows[id], ...(d.zones && {heldMs:0}), points:0, attempts:0, misses:0, hitStreak:0, bestStreak:0, bestMs:null });
  function fresh() {
    return { ...freshEvents(d),state:null, entry:0, memory:structuredClone(initial), scores:rows.map(score),
      draw:{}, mixes:{}, deadlines:[], lastTapped:null, undo:null, lights:[], choices:[], controls:{}, extra:{} };
  }

  // All writes stay on the candidate until expressions, lights and public counters succeed.
  function step(previous, at, input) {
    if (previous.feedback && input.type !== "deadline") return previous;
    let s = structuredClone(previous), budget = 1024;
    s.choices = [];
    s.awardMs=0;
    let event = input, index = 0, item, itemIndex;
    if(input.type==="tap" && d.zones)event=zoneTap(d,s,input,at);
    function read(v) {
      check(--budget >= 0,"expression","operation limit exceeded");
      if (Array.isArray(v)) return v.map(read);
      if (typeof v === "string" && v.startsWith("$")) {
        if (v === "$elapsedMs") return at;
        if (v === "$lastTapped") return s.lastTapped;
        if (v === "$index") return itemIndex;
        if (v === "$item") return item;
        if (v === "$pods") return pods;
        if (v === "$stay" || v === "$end") return v;
        const [scope,key] = v.slice(1).split(".");
        if (scope === "derive") return read(d.derive[key]);
        if(scope==="pending")return s.pending.filter(t=>t.pool===key).map(t=>t.pod);
        const map = { zones:d.zones,owners:s.owners,lockedUntil:s.lockedUntil,constants:d.constants, lanes, settings:options, memory:s.memory, draw:s.draw, score:s.scores[0], event }[scope];
        check(map && Object.hasOwn(map,key),v,"unavailable reference");
        return map[key];
      }
      if (!v || typeof v !== "object") return v;
      const [op] = Object.keys(v);
      if (op === "length") return array(read(v[op])).length;
      if (op === "reverse") return [...array(read(v[op]))].reverse();
      const [a,b,c] = v[op];
      switch (op) {
        case "if": return bool(read(a)) ? read(b) : read(c);
        case "and": return bool(read(a)) && bool(read(b));
        case "percentDrop": {
          const ms=whole(read(a)), percent=whole(read(b)), floor=whole(read(c));
          integer(percent,"percentDrop",0,100);
          return Math.max(floor,Math.round(whole(ms*(100-percent))/100));
        }
        case "plus": return whole(whole(read(a))+whole(read(b)));
        case "min": return Math.min(whole(read(a)),whole(read(b)));
        case "without": {
          const exclude=array(read(b));
          return array(read(a)).filter(v=>!exclude.includes(v));
        }
        case "remaining": {
          const key=read(b);
          const timer=s.pending.find(t=>t.pool===a && t.pod===key);
          return timer ? Math.max(0,timer.at-at) : 0;
        }
        case "sub": return whole(whole(read(a))-whole(read(b)));
        case "mul": return whole(whole(read(a))*whole(read(b)));
        case "max": return Math.max(whole(read(a)),whole(read(b)));
        case "mod": {
          const x = whole(read(a)), n = whole(read(b));
          check(n > 0,"mod","expected positive divisor");
          return x % n < 0 ? x % n + n : x % n;
        }
        case "in": return array(read(b)).includes(read(a));
        case "index": {
          const index = array(read(a)).indexOf(read(b));
          check(index >= 0,"index","value not found");
          return index;
        }
        case "at": {
          const values = array(read(a)), offset = whole(read(b));
          integer(offset,"at",0,values.length-1);
          return values[offset];
        }
        case "eq": return read(a) === read(b);
        case "gte": return whole(read(a)) >= whole(read(b));
        case "lt": return whole(read(a)) < whole(read(b));
        default: throw new Error("Unknown operator " + op);
      }
    }
    const matches = rule => !("when" in rule) || bool(read(rule.when));
    function request(spec) {
      const choice = {lane:"match",entry:s.entry,index:index++,...spec};
      const value = choose(choice);
      s.choices.push({ ...choice, value });
      return value;
    }
    function pick(pool,excluded=[]) {
      return drawValues({as:["value"]},array(pool),array(excluded),{},0,request).value;
    }
    function act(action) {
      check(--budget>=0,"action","operation limit exceeded");
      if(!matches(action))return;
      if("update" in action){
        const writes=Object.entries(action.update).map(([key,expr])=>[key,read(expr)]);
        for(const [key,value] of writes)store(key,value);
        return;
      }
      if("awardMs" in action){
        const amount=read(action.awardMs);
        integer(amount,"awardMs",0,120000);
        s.awardMs+=amount;
        return;
      }
      if("forEach" in action){
        const values=array(read(action.forEach));
        check(values.length<=32,"forEach","iteration limit exceeded");
        for([itemIndex,item] of values.entries())action.do.forEach(act);
        item=itemIndex=undefined;
        return;
      }
      if(action.clear){
        if(Object.hasOwn(d.timers??{},action.clear))s.pending=s.pending.filter(t=>t.pool!==action.clear);
        else s.memory[action.clear]=[];
        return;
      }
      if(action.claim || action.arm || action.cancel || action.trim)return applyEvent(d,s,action,event,at,read,pick);
      const key = action.set ?? action.pick ?? action.add ?? action.appendPick ?? action.append ?? action.permute;

      let value;
      if(action.append)value=[...s.memory[key],read(action.value)];
      else if (action.permute) {
        const palette = array(read(action.from));
        value = [];
        if (bool(read(action.shuffle))) {
          for (const _ of palette) value.push(pick(palette,value));
        } else value = [...palette];
      } else if (action.appendPick) value = [...array(s.memory[key]),pick(read(action.from))];
      else if (action.pick) value = pick(read(action.from),read(action.exclude));
      else if (action.add) value = whole(s.memory[key]) + whole(read(action.by));
      else value = read(action.value);
      store(key,value);
    }
    function store(key,value){
      const spec=d.memory[key];
      if (spec.type === "integer") integer(value,"memory."+key,spec.min,spec.max);
      else if(spec.type==="pods")check(array(value).length<=spec.maxLength && value.every(v=>pods.includes(v)),"memory."+key,"pod list out of bounds");
      else if (spec.type === "colors") check(array(value).length <= spec.maxLength && value.every(rgb),"memory."+key,"color list out of bounds");
      else check(pods.includes(value),"memory."+key,"unknown pod");
      s.memory[key] = value;
    }
    function enter(name) {
      s.state = name;
      s.replacedAt = null;
      s.entry++;
      s.draw = {};
      s.deadlines = [];
      if (name === "$end") return;
      const state = d.states[name];
      if(state.rep)s.scores[0]=measure(s.scores[0],state.rep,at);
      for (const [i,draw] of (state.draw ?? []).entries()) {
        if (draw.range) s.draw[draw.as[0]] = rangeValue(draw,request);
        else Object.assign(s.draw,drawValues(draw,array(read(draw.from)),array(read(draw.exclude ?? [])),
          s.mixes,name+":"+i,request));
      }
      state.enter?.forEach(act);
      s.enteredMs = at;
      const delays = new Map();
      for (const [i,r] of (state.after ?? []).entries()) {
        const ms = r.ms?.range ? rangeValue(r.ms,request) : read(r.ms);
        integer(ms,"after["+i+"].ms",100,120000);
        if (!delays.has(ms)) delays.set(ms,{at:at+ms,ms,indexes:[]});
        delays.get(ms).indexes.push(i);
      }
      s.deadlines = [...delays.values()].sort((a,b) => a.at-b.at);
    }
    function handle(r) {
      delete s.notice;
      if (r.undoCall) {
        if (s.undo) s = { ...s.undo, entry:s.entry+1, choices:[] };
        return;
      }
      s.undo = null;
      if (r.saveCall) s.undo = structuredClone(s);
      if(r.rep)s.scores[0]=measure(s.scores[0],r.rep,at);
      if (!ungraded && (r.record || "points" in r)) {
        const id = "to" in r ? read(r.to) : rows[0];
        const row = s.scores.find(score => score.id === id);
        check(row,"to","unknown score row");
        row.points = whole(row.points + whole(read(r.points ?? 0)));
        if (r.record) {
          row.attempts++;
          if (r.record === "miss") row.misses++;
          row.hitStreak = r.record === "correct" ? row.hitStreak+1 : 0;
          row.bestStreak = Math.max(row.bestStreak,row.hitStreak);
        }
      }
      if (event.type === "tap") s.lastTapped = event.pod;
      r.do?.forEach(act);
      const go = read(r.go ?? "$stay");
      const result = event.type === "tap" && d.match.tapFeedback !== false && tapResult(r);
      if (result && result !== "none") {
        s.feedback = { go, result, pod:event.pod, deadlines:s.deadlines };
        s.deadlines = [{at:at+FEEDBACK_MS}];
        s.entry++;
      } else if (go !== "$stay") {
        enter(go);
        // A recorded call or miss can use an otherwise blank review. A new
        // instruction or Undo always replaces it immediately.
        const next=d.states[go];
        if (next && !next.cue && !next.lights && !next.on?.some(rule=>rule.event==="tap")
            && d.match.tapFeedback !== false && (!s.deadlines.length || s.deadlines[0].ms>=300)) {
          if (r.record==="miss") s.notice="miss";
          else if (r.record==="correct" && event.type.startsWith("coach.")) s.notice="laneHit";
        }
      }
    }
    if (s.feedback) {
      const { go, deadlines } = s.feedback;
      delete s.feedback;
      if (go === "$stay") {
        // Retain the draw, including repeated colors in a memory sequence.
        s.deadlines = deadlines.map(t => ({...t, at:t.at+FEEDBACK_MS}));
        s.enteredMs += FEEDBACK_MS;
        s.entry++;
      } else enter(go);
    } else if (input.type === "start") enter(input.state ?? d.start);
    else if (s.state && input.type !== "preview") {
      const state = d.states[s.state];
      let rule;
      if(input.type==="expiry"){
        const i=s.pending.findIndex(t=>t.generation===input.generation);
        if(i<0)return previous;
        const [expired]=s.pending.splice(i,1);
        event={...input,pod:expired.pod};
        rule=state.on?.find(r=>r.event==="expire."+expired.pool && matches(r));
      }else if (input.type === "deadline") {
        const { indexes } = s.deadlines.shift();
        rule = indexes.map(i => state.after[i]).find(matches);
      } else rule = state.on?.find(r => r.event === input.type && matches(r));
      if (rule) handle(rule);
    }
    event = null;
    const current = s.feedback ? null : d.states[s.state];
    s.lights = s.feedback ? resultLights(s.feedback.result,pods,s.feedback.pod,at,d.match.palette) : [];
    const waiting = d.match.pulseChoices !== false && !current?.after && current?.on?.some(r => r.event === "tap");
    for (const light of current?.lights ?? []) {
      const values = "each" in light ? array(read(light.each)) : [null];
      for ([itemIndex,item] of values.entries()) {
        if (!matches(light)) continue;
        const ids = read(light.pods), color = lightColor(read(light.color),d.match.palette);
        check(rgb(color),"lights.color","invalid color");
        for (const pod of Array.isArray(ids) ? ids : [ids]) {
          check(pods.includes(pod) && !s.lights.some(l => l.pod === pod),"lights.pods","unknown or conflicting pod");
          const period=pulsePeriod(light.effect);
          const animation=period ? {effect:light.effect,durationMs:period,enteredMs:s.enteredMs}
            : light.effect==="dim" ? {effect:"dim",enteredMs:s.enteredMs,durationMs:1}
            : light.effect==="steady" ? {}
            : light.effect==="timerFade" ? eventEffect(s,"$pending."+light.timer,light.timerKey??pod)
            : light.effect && s.deadlines.length
              ? {effect:light.effect,durationMs:s.deadlines[0].ms,enteredMs:s.enteredMs}
              : eventEffect(s,light.pods,pod) ?? (waiting && pulse(s.enteredMs));
          s.lights.push({pod,color,mode:"held",...animation});
        }
      }
    }
    for(const row of s.scores){
      const factor=d.scoreboard.multipliers?.[row.id];
      if(factor)row.multiplier=read(factor);
    }
    // Preserve other live targets on an immediate redraw. A pod that
    // disappeared and came back must reject packets from its earlier cue.
    s.activation={};
    s.serial=previous.serial ?? 0;
    for(const light of s.lights){
      const prior=previous.lights.find(l=>l.pod===light.pod);
      const same=prior && prior.color===light.color && prior.effect===light.effect;
      s.activation[light.pod]=same ? previous.activation[light.pod] : ++s.serial;
      if(pulsePeriod(light.effect))light.enteredMs=same ? prior.enteredMs : at;
    }
    s.controls = {};
    for (const rule of current?.on ?? []) if (rule.event.startsWith("coach.") && matches(rule) && (!rule.undoCall || s.undo)) {
      const id = rule.event.slice(6);
      s.controls[id] = d.controls[id];
    }
    s.extra = Object.fromEntries(Object.entries(d.scoreboard.extra ?? {}).map(([key,v]) => [key,read(v)]));
    return s;
  }
  return { fresh, step };
}
