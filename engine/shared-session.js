import { possession } from "./shared-events.js?v=100";
import { FINISH_MS } from "./visual-cues.js?v=79";
import { sampleChoice } from "./random-draw.js?v=100";
import { sharedRules } from "./shared-rules.js?v=100";
import { durationSeconds } from "./format-3.js?v=100";

export function createSharedSession(definition, settings, render, clock, choose, nextRunId, session={}) {
  const rules = sharedRules(definition,settings,choose ?? (request => sampleChoice(request,clock.random())));
  const station=definition.match.station;
  const loop=station && ["continuous","time"].includes(session.mode);
  const initialDuration = loop ? (session.mode==="time" ? session.seconds*1000 : Infinity) : (durationSeconds(definition,settings) ?? Infinity) * 1000;
  const grading=definition.match.grading, gradeKey=grading?.enabled.slice(10);
  const cueOnly=!!grading && !(settings[gradeKey] ?? definition.settings[gradeKey].default);
  const bank=definition.match.timeBank;
  let duration=initialDuration;
  // A drill can have finite bags, counters and formulas. Start a fresh block
  // at its terminal edge, keeping the public totals and the same active clock.
  let totals,arming;
  const optionValue=k=>settings[k] ?? definition.settings[k].default;
  function restartBlock(){
    const row=s.scores[0];
    for(const k of ["points","attempts","misses"])totals[k]+=row[k];
    totals.bestStreak=Math.max(totals.bestStreak,row.bestStreak);
    if(grading)totals.reps+=s.memory[grading.counter];
    for(const [key,ref] of Object.entries(definition.scoreboard.extra??{})){
      if(typeof ref==="string" && ref.startsWith("$memory.") && definition.memory[ref.slice(8)]?.initial===0 && typeof s.extra[key]==="number")
        totals.extra[key]=(totals.extra[key]??0)+s.extra[key];
    }
    // A switchable start needs the gate again only when waiting is on.
    // Otherwise use the authored recovery, then the ordinary start.
    let state=station.repeat;
    if(station.wait && optionValue(station.wait))state=station.ready;
    else if(!station.wait && !state)state=station.ready;
    const seed={...rules.fresh(),entry:s.entry,serial:s.serial};
    s=rules.step(seed,elapsedMs,{type:"start",state});
    s.replacedAt=elapsedMs;
  }
  function apply(input){
    const next=rules.step(s,elapsedMs,input);
    if(s===next)return;
    s=next;
    if(loop && (s.state==="$end" || station.boundary && s.state===station.boundary))restartBlock();
    if(bank && s.awardMs){
      duration=Math.min(bank.limitSeconds*1000,elapsedMs+bank.capSeconds*1000,duration+s.awardMs);
    }
  }
  const candidate=definition.presentation?.goal;
  const option=candidate?.unless?.slice(10);
  const goal=loop || cueOnly || option && (settings[option]??definition.settings[option].default) ? null : candidate;
  const target=typeof goal?.min==="string" ? settings[goal.min.slice(10)] ?? definition.settings[goal.min.slice(10)].default : goal?.min;
  const idle = () => rules.step(rules.fresh(),0,{type:"preview"});
  let s = idle(), phase = "idle", runId = 0, goAt, elapsedMs = 0, timer, generation = 0, error;
  const token = () => runId + ":" + s.entry;
  let previousPhase;
  const active = () => ["countdown","play","finish","paused"].includes(phase);
  const elapsed = () => arming ? 0 : Math.min(duration,Math.max(0,Math.floor(clock.now()-goAt)));

  function cue(pod) {
    const protectedLight=s.lights.find(l=>l.pod===pod && l.effect==="protect");
    if(protectedLight)return token()+":claim:"+protectedLight.enteredMs+":"+pod;
    const active=s.pending?.filter(t=>t.pod===pod).map(t=>t.generation).join(".");
    return (active ? runId+":timer:"+active : token())+":"+pod+":"+s.activation?.[pod];
  }
  function deadline(){
    // Equal times expire in creation order before admitting new targets.
    let first;
    for(const t of s.pending??[])if(!first || t.at<first.at)first=t;
    const at=s.deadlines[0]?.at ?? Infinity;
    return first && first.at<=at ? {at:first.at,type:"expiry",generation:first.generation} : {at,type:"deadline"};
  }
  function publish() {
    const rank = !cueOnly && definition.scoreboard.rankBy;
    const measured = possession(s,elapsedMs);
    const scores = cueOnly ? measured.map(row=>({...row,
      tool:{value:String(s.memory[grading.counter]+(totals?.reps??0)),caption:"Reps",order:null}})) : measured;
    const extra={...s.extra};
    if(loop && totals){
      const row=scores[0]={...scores[0]};
      for(const k of ["points","attempts","misses"])row[k]+=totals[k];
      row.bestStreak=Math.max(row.bestStreak,totals.bestStreak);
      for(const key of Object.keys(extra))extra[key]+=totals.extra[key]??0;
    }
    const best = rank && Math.max(...scores.map(row => row[rank]));
    const leaders = rank ? scores.filter(row => row[rank] === best).map(row => row.id) : [];
    const lanes = definition.lanes.map(({id,pods}) => ({id,pods:[...pods],
      lights:phase === "paused" ? [] : s.lights.filter(l => pods.includes(l.pod)).map(l => ({...l,cueId:cue(l.pod)}))}));
    const complete=goal && (phase==="finish" || phase==="done");
    const amount=complete && (definition.scoreboard.show.includes(goal.metric) ? scores[0][goal.metric] : s.extra[goal.metric]);
    const controls=phase==="paused" ? {} : {...s.controls};
    if(loop && controls.finish==="Finish")controls.finish="Next";
    render({ ...(arming && phase==="play" && {waiting:true}), ...(cueOnly && {cueOnly:true}), ...(complete && {goalMet:amount>=target}), definition, runId, phase, elapsedMs, remaining:arming ? null : Number.isFinite(duration) ? duration-elapsedMs :
        definition.states[s.state]?.showTimer && s.deadlines.length ? Math.max(0,s.deadlines[0].at-elapsedMs) : null,
      ...(phase==="play" && !s.feedback && (s.notice || definition.states[s.state]?.cue) &&
        {cueAge:elapsedMs-s.enteredMs,notice:s.notice}),
      ...(definition.memory?.turn?.public && {turnNumber:s.memory.turn}),
      token:token(), controls, extra, state:s.feedback ? null : s.state, feedback:s.feedback?.result, scores, leaders, lanes,
      choices:structuredClone(s.choices), error });
  }
  function cancel() {
    generation++;
    clock.clearTimeout(timer);
  }
  function schedule(at,fn) {
    cancel();
    if (!Number.isFinite(at)) return;
    const guard = generation;
    timer = clock.setTimeout(() => {
      if (guard === generation) fn();
    }, Math.max(0,Math.ceil(goAt+at-clock.now())));
  }
  function close(stopped) {
    cancel();
    s = {...s, pending:[],feedback:null, state:null, lights:[], controls:{}, deadlines:[], undo:null};
    phase = stopped ? "stopped" : definition.match.after ? "finish" : "done";
    if (phase === "finish") schedule(elapsedMs+FINISH_MS,() => { phase = "done"; publish(); });
    publish();
  }
  function update(input) {
    if (phase !== "play") return;
    const now=arming ? 0 : Math.max(0,Math.floor(clock.now()-goAt));
    const entry=s.entry;
    const beforeCue=input?.type==="tap" && cue(input.pod);
    const active=input?.type==="tap" && s.pending?.find(t=>t.pod===input.pod);
    try {
      // Enter at logical Go (elapsedMs = 0), just like lane sessions. If the
      // countdown callback ran late, drain the opening timers before painting.
      if (input?.type === "start") {
        apply(input);
        input = undefined;
      }
      let count = 0;
      function drain(){
        for(let due=deadline();due.at<=now && due.at<duration;due=deadline()){
          if (++count > 1024) throw new Error("Clock delayed. Restart the drill.");
          elapsedMs = due.at;
          const before = s.entry;
          apply(due);
          if (s.entry !== before) s.replacedAt = elapsedMs;
          if (s.state === "$end") return true;
        }
        return false;
      }
      if(drain())return close(false);
      const at=Math.min(duration,now);
      elapsedMs = at;
      if (at >= duration) return close(false);
      // A different target spawning does not supersede a still-active pod.
      const retained=active && active.since<at && s.pending.some(t=>t.generation===active.generation);
      const tap=input?.type==="tap";
      const eligible=!tap || !definition.match.litOnly || s.lights.some(l=>l.pod===input.pod);
      const current=!tap || (beforeCue===cue(input.pod) && (retained || s.replacedAt!==at));
      if (input && eligible && current && (retained || entry===s.entry)) {
        apply(input);
        // A trim can bring a deadline forward to the current tap.
        if (s.state === "$end" || drain()) return close(false);
      }
      if(arming && s.state!==session.opening){
        arming=false;
        goAt=clock.now();
      }
      if(!arming)schedule(Math.min(duration,deadline().at,definition.zones ? at+500 : Infinity),update);
    } catch (cause) {
      error = "states." + (s.state ?? definition.start) + ": " + cause.message;
      return close(true);
    }
    publish();
  }
  function begin() { phase = "play"; update({type:"start",state:session.opening??session.automatic}); }
  return {
    publish,
    advance() {
      if (active()) return;
      arming=!!session.opening && !definition.states[session.opening].after;
      totals={extra:{},attempts:0,misses:0,points:0,reps:0,bestStreak:0};
      duration=initialDuration;
      s = idle();
      error = undefined;
      runId = nextRunId();
      elapsedMs = 0;
      goAt = clock.now() + (definition.match.before ? 3000 : 0);
      if (!definition.match.before) return begin();
      phase = "countdown";
      schedule(0,begin);
      publish();
    },
    pause() {
      if (phase !== "play" && phase !== "countdown") return;
      previousPhase = phase;
      if (phase === "play") elapsedMs = elapsed();
      cancel();
      phase = "paused";
      s.choices = [];
      publish();
    },
    resume() {
      if (phase !== "paused") return;
      phase = previousPhase;
      if (phase === "countdown") {
        goAt = clock.now()+3000;
        schedule(0,begin);
        return publish();
      }
      goAt = clock.now()-elapsedMs;
      // Keep the private state, previous actions and sampled durations.
      // Invalidate old coach tokens and restart only outstanding cue timers.
      s.entry++;
      for(const t of s.pending??[])t.generation=++s.generation;
      delete s.notice;
      s.replacedAt = null;
      if (s.feedback) {
        s.deadlines = [{at:elapsedMs}];
      } else if(!definition.timers && !definition.zones && !definition.states[s.state]?.showTimer) {
        s.enteredMs = elapsedMs;
        for (const light of s.lights) if (light.effect) light.enteredMs = elapsedMs;
        for (const deadline of s.deadlines) deadline.at = elapsedMs + deadline.ms;
      }
      update();
    },
    tap(pod,ms,cueId) {
      if (definition.states[s.state]?.cue) return;
      const lane = definition.lanes.find(l => l.pods.includes(pod));
      if (lane && (cueId === undefined || cueId === cue(pod))) update({type:"tap",pod,lane:lane.id});
    },
    coach(id,expected = token()) {
      if (expected === token() && Object.hasOwn(s.controls,id)) update({type:"coach."+id});
    },
    stop() {
      if (!active()) return;
      if (phase === "play") elapsedMs = elapsed();
      close(true);
    },
    dispose:cancel,
  };
}
