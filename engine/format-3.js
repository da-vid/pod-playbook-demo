import {checkChoice,checkVisibility,quickProblem} from "./setting-options.js";
import {fieldNames} from "./source-schema.js?v=100";
import {validateSet} from "./fair-sets.js";
import {validateTraining} from "./training.js?v=100";
import {localPlan} from "./parallel.js?v=100";
import { validatePresentation } from "./presentation.js?v=100";
import { validatePractice } from "./practice.js?v=100";
import { validateScenarios } from "./scenario-schema.js?v=100";
import { point, validateMap, validateTags } from "./playbook.js?v=100";
import { palette } from "./visual-cues.js?v=79";
import { validateIllustration } from "./illustration.js?v=100";
import { validateMix, validateRange } from "./random-draw.js?v=100";
import { check, checkInstruction, fields, list, id, label, integer } from "./checks.js?v=23";
import { validateShared } from "./shared-schema.js?v=100";

export function repGoal(d,settings={}) {
  const set=d.match.repSet;
  if(!set)return null;
  const value=ref=>{
    const key=ref.slice("$settings.".length);
    return settings[key] ?? d.settings[key].default;
  };
  return value(set.fixed) ? value(set.count) : null;
}

export function durationSeconds(d, settings) {
  if(repGoal(d,settings))return null;
  const duration = d.match.durationSeconds;
  if (duration === undefined) return null;
  if (typeof duration === "number") return duration;
  const name = duration.slice("$settings.".length);
  return Object.hasOwn(settings, name) ? settings[name] : d.settings[name].default;
}

function validateMatch(d, settings) {
  fields(d.match, "match", fieldNames("match"));
  if ("station" in d.match) {
    const spec=d.match.station;
    fields(spec,"match.station",fieldNames("station"));
    check(!d.training && !d.timers && !d.zones && !d.match.timeBank && !d.parallel &&
      Object.keys(d.rows??{}).length===1,"match.station","use a single practice score");
    if(spec.count!==undefined){
      id(spec.count,"match.station.count");
      const count=d.settings?.[spec.count];
      check(d.scope==="match" && count?.type==="integer" && !count.unit && count.min>=1,
        "match.station.count","choose a rep count setting");
    }else check(d.match.durationSeconds,"match.station","declare a count or duration");
    for(const key of ["ready","repeat","boundary"])if(key in spec){
      id(spec[key],"match.station."+key);
      check(d.scope==="match" && Object.hasOwn(d.states??{},spec[key]),"match.station."+key,"choose an existing state");
    }
    if(spec.boundary){
      const state=d.states[spec.boundary];
      check(spec.count && !state.enter && !state.after && state.on?.length===1 &&
        state.on[0].event==="coach.finish" && state.on[0].go==="$end" && !state.on[0].do && !state.on[0].record && !("points" in state.on[0]),
        "match.station.boundary","use a finish-only confirmation state");
    }
    if(spec.ready){
      const gate=d.states[spec.ready];
      check(!gate.after && Array.isArray(gate.on) && gate.on.some(rule=>rule.event==="tap"),
        "match.station.ready","choose an untimed tap state");
    }
    if("wait" in spec)check(spec.ready && typeof spec.wait==="string" &&
      d.settings?.[spec.wait]?.type==="boolean","match.station.wait","pair ready with a boolean setting");
  }
  for (const key of ["tapFeedback","pulseChoices","litOnly"]) {
    if (key in d.match) check(typeof d.match[key] === "boolean", "match."+key, "expected boolean");
  }
  check([undefined, "readySetGo"].includes(d.match.before), "match.before", "unsupported countdown");
  if ("litOnly" in d.match) check(d.scope==="match","match.litOnly","use a shared match");
  if ("grading" in d.match) {
    const g=d.match.grading;
    fields(g,"match.grading",fieldNames("grading"));
    const ref=g.enabled, counter=d.memory?.[g.counter];
    const hidden=new Set();
    for(const k of ["scoredOnly","practiceOnly"])if(k in g){
      list(g[k],"match.grading."+k);
      for(const key of g[k]){
        check(typeof key==="string" && Object.hasOwn(d.settings??{},key) && "$settings."+key!==ref &&
          !d.settings[key].pace && !hidden.has(key),"match.grading."+k,"use distinct supporting settings without Pace");
        hidden.add(key);
      }
    }
    check(d.scope==="match" && !d.parallel && !d.zones && !d.practice?.rotation && Object.keys(d.rows).length===1 &&
      typeof ref==="string" && ref.startsWith("$settings.") && d.settings?.[ref.slice(10)]?.type==="boolean" &&
      typeof g.counter==="string" && counter?.type==="integer" && counter.public===true && counter.min>=0 && counter.initial===0,
      "match.grading","use a boolean setting and the name of a public integer rep counter in a single-row match");
  }
  if ("deadlines" in d.match) {
    const ref=d.match.deadlines;
    check(d.scope==="lane" && !d.parallel && !d.match.repSet && typeof ref==="string" && ref.startsWith("$settings.") &&
      d.settings?.[ref.slice(10)]?.type==="boolean","match.deadlines","use a boolean setting for a timed lane");
  }
  if ("palette" in d.match) {
    fields(d.match.palette,"match.palette",Object.keys(palette));
    for (const [key,value] of Object.entries(d.match.palette)) {
      check(typeof value==="string" && /^#[0-9a-f]{6}$/i.test(value) && value!=="#000000",
        "match.palette."+key,"use a lit #RRGGBB color");
    }
  }
  if (d.match.after==="podium") check(d.scoreboard?.rankBy==="points",
    "match.after","podium requires points ranking");
  check([undefined, "finish", "podium"].includes(d.match.after), "match.after", "unsupported finish effect");
  const specs = d.settings === undefined ? {} : d.settings;
  fields(specs, "settings");
  fields(settings, "settings", Object.keys(specs));
  for (const [key, spec] of Object.entries(specs)) {
    const path = "settings." + key;
    id(key, path);
    if(spec?.when!==undefined)checkVisibility(specs,key);
    if(spec?.type==="choice"){
      label(spec.label,path+".label");
      checkChoice(spec,path,Object.hasOwn(settings,key)?settings[key]:spec.default);
      continue;
    }
    const keys=fieldNames(spec?.unit==="ms"?"msSetting":"integerSetting");
    fields(spec,path,spec?.unit==="s" || spec?.unit==="ms" ? keys : keys.filter(k=>k!=="pace"));
    label(spec.label, path + ".label");
    if (d.training && spec.type==="text"){
      for(const value of [spec.default,...(Object.hasOwn(settings,key)?[settings[key]]:[])])
        check(typeof value==="string" && value.length<=60,path,"use up to 60 characters");
      continue;
    }
    if (spec.type === "boolean") {
      fields(spec,path,fieldNames("booleanSetting"));
      check(typeof spec.default === "boolean" && (!Object.hasOwn(settings,key) || typeof settings[key] === "boolean"),path,"expected boolean");
      continue;
    }
    check(spec.type === "integer" && [undefined, "s", "ms"].includes(spec.unit), path, "use an integer with optional s or ms");
    if (spec.unit==="ms") {
      if ("intervals" in spec) integer(spec.intervals,path+".intervals",1,32);
      if ("addedTo" in spec) {
        id(spec.addedTo,path+".addedTo");
        const base=specs[spec.addedTo];
        check(base?.unit==="ms" && !("addedTo" in base) && (base.intervals ?? 1)===(spec.intervals ?? 1),
          path+".addedTo","choose a base ms setting with matching intervals");
      }
    }
    integer(spec.min, path + ".min", d.training ? 0 : 1, spec.unit==="ms" ? 120000 : 3600);
    integer(spec.max, path + ".max", spec.min, spec.unit==="ms" ? 120000 : 3600);
    integer(spec.default, path + ".default", spec.min, spec.max);
    if ("pace" in spec) {
      const pair=spec.pace;
      check(Array.isArray(pair) && pair.length===2 && pair[0]!==pair[1] &&
        d.match.durationSeconds!=="$settings."+key && !spec.intervals && !spec.addedTo,
        path+".pace","choose two different timing anchors for movement or recovery");
      integer(pair[0],path+".pace[0]",spec.default,spec.max);
      integer(pair[1],path+".pace[1]",spec.min,spec.default);
    }
    if (Object.hasOwn(settings, key)) integer(settings[key], path, spec.min, spec.max);
  }
  const ref = d.match.durationSeconds;
  if("timeBank" in d.match){
    const bank=d.match.timeBank;
    check(d.scope==="match" && ref!==undefined,"match.timeBank","use a timed shared match");
    fields(bank,"match.timeBank",fieldNames("timeBank"));
    integer(bank.capSeconds,"match.timeBank.capSeconds",1,3600);
    integer(bank.limitSeconds,"match.timeBank.limitSeconds",bank.capSeconds,3600);
    const initial=typeof ref==="string" ? specs[ref.slice(10)]?.max : ref;
    check(initial<=bank.capSeconds,"match.timeBank","starting time exceeds balance cap");
  }
  if ((d.training || d.scope === "match") && ref === undefined) return;
  if (typeof ref === "string") {
    check(Object.keys(specs).some(key => specs[key].type === "integer" && specs[key].unit!=="ms" && ref === "$settings." + key), "match.durationSeconds", "unknown setting");
  } else integer(ref, "match.durationSeconds", 1, 3600);
}

function validateLayout({ layout, lanes, rows, scope }) {
  fields(layout, "layout", fieldNames("layout"));
  check(layout.mount === "floor" && layout.unit === "ft", "layout", "use floor positions in feet");
  for (const dimension of ["width", "depth"]) integer(layout[dimension], "layout." + dimension, 1, Number.MAX_SAFE_INTEGER);
  fields(layout.positions, "layout.positions");
  const occupied = new Map(), assigned = new Set(), teams = new Set();
  for (const [pod, xy] of Object.entries(layout.positions)) {
    const path = "layout.positions." + pod;
    id(pod, path);
    point(layout, xy, path);
    check(!occupied.has(xy.join()), path, "positions must be distinct. Move this pod away from " + occupied.get(xy.join()));
    occupied.set(xy.join(), pod);
  }
  list(lanes, "lanes", 12);
  fields(rows, "rows");
  lanes.forEach((lane, i) => {
    const path = `lanes[${i}]`;
    fields(lane, path, fieldNames("lane"));
    id(lane.id, path + ".id");
    check(!teams.has(lane.id), path + ".id", "duplicate lane");
    teams.add(lane.id);
    if (scope === "lane") label(rows[lane.id], "rows." + lane.id);
    list(lane.pods, path + ".pods", 12);
    if (lane.groups !== undefined) {
      fields(lane.groups, path + ".groups");
      for (const [name, members] of Object.entries(lane.groups)) {
        const key = path + ".groups." + name;
        id(name, key);
        list(members, key, 12);
        check(new Set(members).size === members.length && members.every(pod => lane.pods.includes(pod)),
          key, "choose distinct pods from this lane");
      }
    }
    for (const pod of lane.pods) {
      id(pod, path + ".pods");
      check(Object.hasOwn(layout.positions, pod) && !assigned.has(pod), path + ".pods", "use distinct pods from the layout");
      assigned.add(pod);
    }
  });
  check(assigned.size === occupied.size && assigned.size <= 12, "layout.positions", "assign every position once, up to 12 pods");
  if (scope === "lane") fields(rows, "rows", [...teams]);
}

function validateDelay(ms, path, settings) {
  if (typeof ms === "number") return integer(ms, path, 100, 120000);
  if (typeof ms==="string" && ms.startsWith("$settings.")) {
    const spec=settings?.[ms.slice("$settings.".length)];
    check(spec?.unit==="ms" && spec.min>=100,path,"choose an ms setting with a minimum of 100 ms or more");
    return;
  }
  if (ms?.range !== undefined) return validateRange(ms,path,true);
  fields(ms, path, ["if"]);
  check(Array.isArray(ms.if) && ms.if.length === 3, path, "expected if with two delays");
  const [condition, fast, slow] = ms.if;
  if (typeof condition==="string") {
    check(condition.startsWith("$settings.") && settings?.[condition.slice("$settings.".length)]?.type==="boolean",
      path+".if[0]","choose a boolean setting");
    // Permit one outer setting switch around fixed or streak-based deadlines.
    for (const [i,branch] of [fast,slow].entries()) {
      check(typeof branch==="number" || branch?.if?.[0]?.gte,path,"use a fixed or streak delay");
      validateDelay(branch,path+".if["+(i+1)+"]");
    }
    return;
  }
  fields(condition, path + ".if[0]", ["gte"]);
  const args = condition.gte;
  check(Array.isArray(args) && args.length === 2 && args[0] === "$score.hitStreak", path, "use a streak threshold");
  integer(args[1], path + ".if[0].gte[1]", 0, Number.MAX_SAFE_INTEGER);
  for(const [i,delay] of [fast,slow].entries()){
    check(typeof delay==="number" || typeof delay==="string",path,"use a fixed or configured streak window");
    validateDelay(delay,path+".if["+(i+1)+"]",settings);
  }
}

// No arbitrary property traversal. Both validation and execution resolve the same pool.
export function drawPool(lane, from) {
  if (from === "$lane.pods") return lane.pods;
  const group = from.slice("$lane.groups.".length);
  return lane.groups && Object.hasOwn(lane.groups, group) ? lane.groups[group] : undefined;
}

function validateState(state, path, d) {
  fields(state, path, fieldNames("laneState"));
  checkInstruction(state, path);
  // Timer-only pauses cannot score or consume taps. A miss may use the first 300 ms for local feedback.
  if (state.draw === undefined) {
    fields(state, path, fieldNames("pause"));
    list(state.after, path + ".after", 1);
    const timer = state.after[0], key = path + ".after[0]";
    fields(timer, key, fieldNames("transition"));
    if (timer.ms?.range !== undefined) validateRange(timer.ms,key+".ms",true);
    else if(typeof timer.ms==="string") validateDelay(timer.ms,key+".ms",d.settings);
    else integer(timer.ms, key + ".ms", 100, 120000);
    check(typeof timer.go === "string" && Object.hasOwn(d.states, timer.go), key + ".go", "unknown state");
    return;
  }
  list(state.draw, path + ".draw", 1);
  const [draw] = state.draw;
  const base = path + ".draw[0]";
  fields(draw, base, fieldNames("draw"));
  if (draw.from !== "$lane.pods") {
    check(typeof draw.from === "string" && draw.from.startsWith("$lane.groups."),
      base + ".from", "use $lane.pods or $lane.groups.name");
    id(draw.from.slice("$lane.groups.".length), base + ".from");
  }
  const exclude = draw.exclude === undefined ? [] : draw.exclude;
  check(Array.isArray(exclude) && (!exclude.length || (exclude.length === 1 && exclude[0] === "$lastTapped")),
    base + ".exclude", "only the last tap can be excluded");
  list(draw.as, base + ".as", 12);
  draw.as.forEach(key => id(key, base + ".as"));
  check(new Set(draw.as).size === draw.as.length, base + ".as", "duplicate draw name");
  const required = draw.as.length + exclude.length;
  d.lanes.forEach((lane, i) => {
    const pool = drawPool(lane, draw.from);
    const key = `lanes[${i}].` + draw.from.slice("$lane.".length);
    check(pool, key, `define this group for ${base}.from`);
    validateMix(draw,pool,base);
    check(pool.length >= required, key,
      `${lane.id} needs at least ${required} pods for ${base} after exclusions`);
  });

  list(state.lights, path + ".lights", 12);
  const modes = new Map();
  state.lights.forEach((light, i) => {
    const key = `${path}.lights[${i}]`;
    fields(light, key, fieldNames("laneLight"));
    check(draw.as.some(name => light.pods === "$draw." + name) && !modes.has(light.pods),
      key + ".pods", "use a distinct draw reference");
    check(typeof light.color === "string" && (Object.hasOwn(palette,light.color) || /^#[0-9a-f]{6}$/i.test(light.color)), key + ".color", "expected a cue name or #RRGGBB");
    check([undefined, "held", "timed"].includes(light.mode), key + ".mode", "expected held or timed");
    if ("effect" in light) check(light.effect==="countdown" && light.mode!=="timed" && state.after,
      key+".effect","use countdown on a held light with a deadline");
    modes.set(light.pods, light.effect ?? light.mode);
  });

  function outcome(rule, key) {
    check(typeof rule.go === "string" && Object.hasOwn(d.states, rule.go), key + ".go", "unknown state");
    if (rule.points !== undefined) integer(rule.points, key + ".points", -1000000, 1000000);
  }

  if(d.match.deadlines && state.after)check(state.lights.every(l=>l.mode!=="timed"),path,"optional deadlines require held targets");
  const course=!!d.match.repSet;
  if(course)check(!state.after && state.lights.every(l=>l.mode!=="timed"),
    path,"rep sets use held targets without deadlines");
  const gate = !course && state.after === undefined;
  if (gate) check(state.lights.length === 1 && state.lights[0].mode !== "timed", path + ".after",
    "only a single held reset light may wait without a deadline");
  list(state.on, path + ".on", gate ? 1 : 32);
  state.on.forEach((rule, i) => {
    const key = `${path}.on[${i}]`;
    fields(rule, key, fieldNames("laneTap"));
    check(rule.event === "tap", key + ".event", "unsupported event");
    if (rule.when !== undefined) {
      fields(rule.when, key + ".when", ["eq"]);
      const args = rule.when.eq;
      check(Array.isArray(args) && args.length === 2 && args[0] === "$event.pod" && modes.has(args[1]),
        key + ".when", "compare the tapped pod with a light's draw reference");
    } else check(i === state.on.length - 1, key, "put the default tap last");
    if (gate) {
      check(rule.when && rule.record === undefined && rule.points === undefined, key,
        "a reset needs a guarded tap without points or record");
      return outcome(rule, key);
    }
    if(course){
      check(rule.when && (rule.record==="hit" || rule.record==="wrong" && rule.rep==="cancel"),
        key,"guard each held hit or cancel a wrong tap");
      check((rule.points??0)===(rule.rep==="finish"?1:0),key,"award one point only at the finish");
      return outcome(rule,key);
    }
    check(rule.record === "wrong" || (rule.record === "hit" && ["timed","countdown"].includes(modes.get(rule.when?.eq[1]))),
      key + ".record", "use wrong or a hit on a timed or countdown light");
    outcome(rule, key);
  });
  if(course)check(new Set(state.on.map(rule=>rule.when.eq[1])).size===state.on.length &&
    state.on.length===state.lights.length,path,"give each target exactly one tap rule");
  if (gate || course) return;
  list(state.after, path + ".after", 1);
  const [timer] = state.after;
  const key = path + ".after[0]";
  fields(timer, key, fieldNames("laneDelay"));
  validateDelay(timer.ms, key + ".ms", d.settings);
  check(timer.record === "miss", key + ".record", "expected miss");
  outcome(timer, key);
}

export const guideLimits = {
  overview: 2000, equipment: 600, scoring: 900, adaptation: 700,
  summary: 140, players: 60, objective: 180, setup: 450,
  briefing: 350, example: 430, coaching: 350, variation: 300,
};

function validateGuide(guide) {
  fields(guide, "guide", Object.keys(guideLimits));
  for (const [key, text] of Object.entries(guide)) {
    const path = "guide." + key;
    label(text, path);
    check(text.length <= guideLimits[key], path, "maximum " + guideLimits[key] + " characters");
  }
}

function validateRepSet(d) {
  const set=d.match.repSet,path="match.repSet";
  fields(set,path,fieldNames("repSet"));
  check(d.scope==="lane" && !d.parallel && d.lanes.length===1 && d.match.tapFeedback===false &&
    d.match.durationSeconds && d.scoreboard?.rankBy==="points" && Array.isArray(d.scoreboard.show) &&
    d.scoreboard.show.length===1 && d.scoreboard.show[0]==="points",
    path,"use one lane with a match clock, points ranking and tapFeedback false");
  const spec=ref=>Object.entries(d.settings??{}).find(([k])=>ref==="$settings."+k)?.[1];
  const count=spec(set.count);
  check(spec(set.fixed)?.type==="boolean" && count?.type==="integer" && !count.unit &&
    count.max<=100 && !count.pace && typeof d.match.durationSeconds==='string' && set.count!==d.match.durationSeconds,
    path,"choose a boolean mode and a separate 1–100 rep count");
  if("home" in set)check(d.lanes[0].pods.includes(set.home),path+".home","choose a pod in the lane");
}

// Every state must be entered consistently either inside a rep or between reps.
function checkCourse(d){
  const active=new Map([[d.start,false]]);
  let finish=false;
  for(const [name,running] of active){
    const state=d.states[name],path="states."+name;
    check(!running || !state.rep,path,"finish or cancel before restarting");
    const started=running || state.rep==="start";
    check(!!state.draw===started,path,"start on the first target and keep recovery outside the rep");
    for(const rule of state.on??state.after){
      if(rule.rep==="finish")finish=true;
      const next=started && !rule.rep;
      check(!active.has(rule.go) || active.get(rule.go)===next,path,"ambiguous rep start");
      active.set(rule.go,next);
    }
  }
  check(finish,"match.repSet","need a complete rep");
}

export function validateFormat3(d, settings = {}) {
  const shared = d.scope === "match";
  check(shared || d.scope === "lane", "scope", "choose lane or match");
  check(new TextEncoder().encode(JSON.stringify(d)).length <= 65536, "drill", "maximum size is 64 KiB");
  fields(d,"drill",[...fieldNames("root"),...fieldNames("rules"),"training","parallel",
    ...(shared ? fieldNames("shared") : [])]);
  label(d.name, "name");
  label(d.instructions, "instructions");
  if ("guide" in d) validateGuide(d.guide);
  validateMatch(d, settings);
  validateLayout(d);
  if("repSet" in d.match)validateRepSet(d);
  validateMap(d.layout);
  validateTags(d.tags);
  validateIllustration(d.illustration,d.layout);
  for(const [key,state] of Object.entries(d.states??{})){
    const path="states."+key;
    const permitted=d.match.tapFeedback===false && (!shared || Object.keys(d.rows).length===1);
    if(state?.rep!==undefined)check(permitted && state.rep==="start",path,"rep needs start, independent scores and tapFeedback false");
    for(const rules of [state?.on,state?.after])if(Array.isArray(rules))for(const rule of rules){
      if(rule?.rep!==undefined)check(permitted && ["finish","cancel"].includes(rule.rep),path,"use finish or cancel with tapFeedback false");
    }
  }
  if("training" in d){
    validateTraining(d);
    if(d.training.type==="quick"){
      const defaults=Object.fromEntries(Object.entries(d.settings).map(([k,s])=>[k,s.default]));
      const issue=quickProblem(defaults) || quickProblem({...defaults,...settings});
      check(!issue,"settings",issue);
    }
    if(d.training.score==="series")check(d.settings.bestOf.default%2===1 && (settings.bestOf??1)%2===1,
      "training.defaults.bestOf","use an odd number of races");
    if(d.training.mode==="colors")check(["green","blue","yellow","purple","red"].some(k=>(settings[k]??d.settings[k].default)>0),
      "training.defaults","set at least one color weight above zero");
    validatePresentation(d);
    validateScenarios(d);
    validatePractice(d,validateFormat3);
    return d;
  }
  if("parallel" in d){
    check(!shared && d.parallel===true && d.match.durationSeconds && d.lanes.every(l=>l.pods.length===d.lanes[0].pods.length)
      && d.scoreboard?.show?.join()==="points" && !d.scoreboard.extra && !d.scoreboard.multipliers,
      "parallel","use equal lanes, a match clock and points");
    validateShared(localPlan(d));
    validatePresentation(d);
    validateScenarios(d);
    validatePractice(d,validateFormat3);
    return d;
  }
  if (shared) {
    validateShared(d);
    validatePresentation(d);
    validateScenarios(d);
    validatePractice(d,validateFormat3);
    return d;
  }
  fields(d.scoreboard, "scoreboard", fieldNames("laneBoard"));
  list(d.scoreboard.show, "scoreboard.show");
  check(d.scoreboard.show.every(key => ["points", "bestMs"].includes(key)), "scoreboard.show", "unsupported metric");
  check([undefined, "points"].includes(d.scoreboard.rankBy), "scoreboard.rankBy", "rank by points");
  validatePresentation(d);
  fields(d.states, "states");
  const names = Object.keys(d.states);
  list(names, "states");
  check(names.includes(d.start), "start", "unknown state");
  for (const name of names) {
    id(name, "states." + name);
    validateState(d.states[name], "states." + name, d);
  }
  const reachable = new Set([d.start]);
  for (const name of reachable) {
    const state = d.states[name];
    for (const rule of [...(state.on ?? []), ...(state.after ?? [])]) reachable.add(rule.go);
  }
  for (const name of names) check(reachable.has(name), "states." + name, "unreachable state");
  if(d.match.repSet){checkCourse(d);validateSet(d,drawPool);}
  validateScenarios(d);
  validatePractice(d,validateFormat3);
  return d;
}
