import { pulsePeriod, screenBrightness } from "./feedback.js?v=79";
import { createDrillRunner } from "./runner.js?v=100";
import { courtView, publicView } from "./views.js?v=100";
import { sampleChoice } from "./random-draw.js?v=100";
import { check } from "./checks.js?v=23";

// A private, bounded clock. No browser timers, radio writes or spectator messages.
function virtualClock() {
  let now=0, budget=512;
  const tasks=new Map();
  return {
    now:()=>now, random:()=>0,
    setTimeout(fn,ms) { tasks.set(fn,now+ms); return fn; },
    clearTimeout(fn) { tasks.delete(fn); },
    advance(ms) {
      const end=now+ms;
      while (tasks.size) {
        const [fn,due]=[...tasks].sort((a,b)=>a[1]-b[1])[0];
        if (due>end) break;
        if (--budget<0) throw new Error("Too many timer events. Shorten this scenario.");
        tasks.delete(fn);
        now=due;
        fn();
      }
      now=end;
    }
  };
}

function compare(snapshot,expected,lights) {
  const actual={
    phase:snapshot.phase,state:snapshot.state,extra:snapshot.extra,
    heldMs:Object.fromEntries(snapshot.scores.map(row=>[row.id,row.heldMs])),
    points:Object.fromEntries(snapshot.scores.map(row=>[row.id,row.points])),
    lanes:Object.fromEntries(snapshot.lanes.map(l=>[l.id,l.state])),
    colors:Object.fromEntries(lights.filter(l=>l.color).map(l=>[l.pod,l.color.toLowerCase()])),
  };
  const equal=(key,value,observed)=>check(value===observed,"expect."+key,
    "expected "+value+", got "+(observed ?? "nothing"));
  for (const [key,value] of Object.entries(expected)) {
    if (key==="lit") equal(key,[...value].sort().join(", "),Object.keys(actual.colors).sort().join(", "));
    else if (typeof value==="object") {
      for (const [id,want] of Object.entries(value)) equal(key+"."+id,key==="colors" ? want.toLowerCase() : want,actual[key]?.[id]);
    } else equal(key,value,actual[key]);
  }
}

function run(d,s,inspect) {
  const clock=virtualClock(), picks=[...s.choices ?? []];
  const choose=request=>picks.length ? picks.shift() : sampleChoice(request,0);
  const positions=Object.fromEntries(Object.entries(d.layout.markers ?? {}).map(([key,m])=>[key,m.at]));
  let last;
  const game=createDrillRunner(frame=>{last=frame;},clock,{choose});
  game.load(d,s.settings ?? {});
  game.advance();
  const lead=last.phase==="countdown" ? 3000 : 0;
  clock.advance(lead);
  const frames=s.steps.map((step,index)=>{
    try {
      clock.advance(step.ms ?? 0);
      if (step.tap || step.coach) check(last.phase==="play","action","game is not in play");
      // Optional synchronous observation for authoring checks. The public
      // demo and spectator frames never receive internal scoring or timing data.
      if(inspect && s.demo && step.tap)inspect(s,index,last,positions);
      if (step.tap) game.tap(step.tap);
      if (step.coach) {
        check(Object.hasOwn(last.controls,step.coach),"coach",step.coach+" is unavailable");
        game.coach(step.coach);
      }
      clock.advance(step.afterMs ?? 0);
      if (last.error) throw new Error(last.error);
      Object.assign(positions,step.move);
      const elapsed=clock.now()-lead;
      const lights=courtView(last).map(({pod,color,effect,enteredMs,durationMs})=>{
        const age=elapsed-enteredMs;
        const brightness=pulsePeriod(effect) || effect==="dim" || age<durationMs ? screenBrightness(effect,age/durationMs) : 1;
        return {pod,color,...(pulsePeriod(effect) ? {rhythm:effect} : brightness<1 && {brightness})};
      });
      compare(last,step.expect ?? {},lights);
      return {caption:step.caption,positions:{...positions},lights,view:publicView(last)};
    } catch (e) { throw new Error("steps["+index+"]: "+e.message); }
  });
  check(!picks.length,"choices","unused random choices");
  return {name:s.name,demo:s.demo ?? false,frames};
}

// Caller supplies a structurally validated definition. Runner validation does not recurse into playback.
export function runScenarios(d,{inspect,onFailure}={}) {
  return (d.scenarios ?? []).map((s,i)=>{
    try { return run(d,s,inspect); }
    catch (e) {
      const message="scenarios["+i+"] ("+s.name+"): "+e.message;
      if(!onFailure)throw new Error(message);
      onFailure(message);
    }
  });
}
