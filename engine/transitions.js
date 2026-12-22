import {routeStep} from "./fair-sets.js";
import {measure} from "./rep.js";
import { lightColor } from "./visual-cues.js?v=79";
import { drawValues, rangeValue } from "./random-draw.js?v=100";
import { FEEDBACK_MS, pulse, resultLights, tapResult } from "./feedback.js?v=79";
import { drawPool } from "./format-3.js?v=100";

// Format 3 lane rules. All times in a lane are relative to Go.
export function newLane({ id, pods, groups }, name) {
  return {
    id, pods, ...(groups && { groups }), state: null, draw: {}, lights: [], entry: 0, dueMs: null, lastTapped: null, last: null,
    score: { id, name, points: 0, attempts: 0, hits: 0, wrong: 0, misses: 0, hitStreak: 0, bestStreak: 0, bestMs: null, bestSource: null },
  };
}

export function enter(lane, name, at, { states, choose, runId, match, goal }) {
  const state = states[name];
  if(state.rep)lane={...lane,score:measure(lane.score,state.rep,at)};
  const entry = lane.entry + 1;
  let index = 0;
  const request = spec => choose({lane:lane.id,entry,index:index++,...spec});
  const ms = state.after?.[0].ms;
  const delay = () => ms?.range ? rangeValue(ms,request)
    : ms?.if ? ms.if[lane.score.hitStreak >= ms.if[0].gte[1] ? 1 : 2] : ms;
  if (!state.draw) {
    const duration=delay();
    // Borrow only an authored pause. A new target or reset always wins.
    // Never flash a decoy or guess which of several answers was missed.
    let lights=[];
    if (lane.last?.outcome==="miss" && match.tapFeedback!==false && duration>=FEEDBACK_MS) {
      const hits=states[lane.state].on.filter(r=>r.record==="hit");
      if(hits.length===1) {
        const target=lane.draw[hits[0].when.eq[1].slice("$draw.".length)];
        lights=resultLights("miss",lane.pods,target,at,match.palette);
      }
    }
    return { ...lane, state: name, entry, draw: {}, lights, enteredMs: at, dueMs: at + duration };
  }
  const [draw] = state.draw;
  const mixes = { ...lane.mixes };
  let choices;
  if(goal && match.repSet.routes){
    const {pod,deal}=routeStep(lane,match.repSet.routes,goal,state.rep==="start",request);
    lane={...lane,deal};
    choices={[draw.as[0]]:pod};
  }else choices = drawValues(draw,drawPool(lane,draw.from),draw.exclude?.length ? [lane.lastTapped] : [],
    mixes,name,request);
  const durationMs=ms === undefined ? null : delay();
  const lights = state.lights.map(({ pods, color, mode = "held", effect }) => {
    const pod = choices[pods.slice("$draw.".length)];
    return { pod, color:lightColor(color,match.palette), mode, ...(effect && {effect,enteredMs:at,durationMs}),
      ...(!state.after && !state.hold && !match.repSet && match.pulseChoices !== false && pulse(at)), cueId: `${runId}:${lane.id}:${entry}:${pod}` };
  });
  // A low white light lets us listen for lit taps instead of dark taps. Never replace a real
  // target or decoy with a retry, even on an intermediate home crossing.
  const home=match.repSet?.home;
  if(home && !lights.some(l=>l.pod===home)){
    lights.push({pod:home,color:"#030303",mode:"held",retry:true,cueId:runId+":"+lane.id+":"+entry+":"+home});
  }
  return { ...lane, state: name, draw: choices, mixes, entry, lights, enteredMs: at, dueMs: durationMs === null ? null : at + durationMs };
}

export function tapLane(lane, pod, deviceMs, at, context) {
  if (lane.feedback) return lane;
  const state = context.states[lane.state];
  const rule = state.on?.find(({ when }) => !when || lane.draw[when.eq[1].slice("$draw.".length)] === pod);
  if(!rule && lane.lights.some(l=>l.pod===pod && l.retry)){
    // A second packet from a required home crossing must not erase the trip.
    if(lane.lastTapped===pod && at-lane.enteredMs<300)return lane;
    return enter({...lane,last:null,lastTapped:null,score:measure(lane.score,"cancel",at)},context.start,at,context);
  }
  if (!rule) return lane;
  return resolve({ ...lane, lastTapped: pod }, rule, deviceMs, at, context);
}

export function expire(lane, context) {
  if (lane.feedback) return lane.resume;
  const [timer] = context.states[lane.state].after;
  return resolve({ ...lane, expiredMs: lane.dueMs }, timer, null, lane.dueMs, context);
}

function resolve(lane, rule, deviceMs, at, context) {
  if(rule.rep)lane={...lane,score:measure(lane.score,rule.rep,at)};
  if (!rule.record) return enter({ ...lane, last: null }, rule.go, at, context);
  const score = { ...lane.score };
  if(rule.rep==="finish" && context.match.repSet){
    score.totalRepMs=(score.totalRepMs??0)+score.lastRepMs;
    if(lane.deal){
      const route=lane.deal.prefix.join("–");
      const {count=0,total=0}=score.splits?.[route]??{};
      score.splits={...score.splits,[route]:{count:count+1,total:total+score.lastRepMs}};
    }
  }
  score.attempts++;
  score.points += rule.points ?? 0;
  const last = { outcome: rule.record, ms: null, source: null };
  if (rule.record === "hit") {
    score.hits++;
    score.hitStreak++;
    score.bestStreak = Math.max(score.bestStreak, score.hitStreak);
    // Only omitted timing denotes a virtual tap. Null is a physical tap
    // without a trustworthy interval.
    if (deviceMs === undefined) {
      last.ms = Math.round(at - lane.enteredMs);
      last.source = "virtual";
    } else if (Number.isSafeInteger(deviceMs) && deviceMs >= 0) {
      last.ms = deviceMs;
      last.source = "device";
    }
    if (last.ms !== null && (score.bestMs === null || last.ms < score.bestMs)) {
      score.bestMs = last.ms;
      score.bestSource = last.source;
    }
  } else {
    if (rule.record === "miss") score.misses++;
    else score.wrong++;
    score.hitStreak = 0;
  }
  const result = context.match.tapFeedback !== false && tapResult(rule);
  if (!result) return enter({ ...lane, score, last }, rule.go, at, context);
  // Validate the next draw atomically, but expose it only after feedback.
  const dueMs = at + FEEDBACK_MS;
  const resume = enter({ ...lane, score, last }, rule.go, dueMs, context);
  return { ...lane, score, last, feedback:result, resume, enteredMs:at, dueMs,
    state:null, draw:{}, lights:resultLights(result,lane.pods,lane.lastTapped,at,context.match.palette) };
}
