import {quickBlueStart} from "./setting-options.js";
import {quickSets} from "./training-quick.js";
import {sampleChoice} from "./random-draw.js?v=100";
import {signalStep} from "./training-signals.js?v=100";
import {FINISH_MS,palette} from "./visual-cues.js?v=79";
import {resultLights,FEEDBACK_MS,pulse} from "./feedback.js?v=79";

import {seconds,hundredths,settleSeries,settleElimination,wins} from "./training-races.js?v=79";
const best=(current,value)=>Math.min(current??Infinity,value);

// One monotonic timebase for all lanes. Device intervals restart on a light
// write, so never use them to order simultaneous finishes.
export function createTrainingSession(d,values,render,clock,choose,nextId,{quickTurn,turnReleased=false}={}){
  const opts=Object.fromEntries(Object.entries(d.settings).map(([k,s])=>[k,values[k]??s.default]));
  const {type,score:rule}=d.training;
  const draw=choose ?? (request=>sampleChoice(request,clock.random()));
  const fresh=()=>d.lanes.map(({id,pods})=>({id,pods,name:d.rows[id],points:0,splits:[],lights:[],due:Infinity}));
  let lanes=fresh(), phase="idle", origin=0, at=0, round=1, end=Infinity, runId=0;
  let timer,generation=0,serial=0,previous,waiting=false,instruction="",goalMet;
  let teamBest,sound,resetting=false;
  const quick=type==="quick" && quickSets(opts,draw,()=>++serial);
  const blueStart=quick && quickBlueStart(opts,lanes.length);
  let replay=false,arming=false,nextSet=false;
  function armQuick(){
    arming=true;
    phase="play";at=0;origin=clock.now();
    instruction="Tap blue to start";
    light(lanes[0],[lanes[0].pods[0]],"instruction",pulse(0));
    publish();
  }
  function replayWait(){
    phase="play";replay=true;at=now();
    const blue=opts.restart==="blue";
    end=opts.restart==="auto"?at+opts.restartSeconds*1000:Infinity;
    instruction=blue?"Tap blue to start":opts.restart==="coach"?"Wait for the coach":"Next round";
    if(blue)light(lanes[0],[lanes[0].pods[0]],"instruction",pulse(at));
    else if(Number.isFinite(end))for(const l of lanes)light(l,l.pods,"instruction",{effect:"dim"});
    if(opts.restart==="auto" && opts.restartSeconds===3)return repeat();
    schedule(end-3000,repeat);
    publish();
  }
  function repeat(){
    cancel();replay=false;
    if(quickTurn==="next"){phase="done";return publish();}
    lanes=fresh();runId=nextId();end=Infinity;
    startRound();
  }
  // Stay full through most of the exercise. Reopening a target cannot reset the warning.
  const warning=()=>Number.isFinite(end) && (type==="count" || type==="pool") ?
    {effect:"countdown",enteredMs:end-5000,durationMs:5000} : {};
  const now=()=>Math.max(0,Math.floor(clock.now()-origin));
  const token=()=>runId+":"+round+":"+serial;
  function light(l,pods,color,effect){
    l.lights=pods.map(pod=>({pod,mode:"held",color:palette[color],cueId:++serial,...warning(),...effect}));
  }
  function clear(l){
    l.lights=[];
    l.due=Infinity;
  }
  function acknowledge(l,pod,time){
    l.lights=resultLights("correct",l.pods,pod,time);
    l.due=time+FEEDBACK_MS;
  }
  function score(l){
    const result=phase==="done" || phase==="finish" || waiting;
    const useBest=result && rule!=="pursuit" && !opts.allTogether;
    const time=useBest ? l.best : l.time;
    const row={id:l.id,name:l.name,points:l.points};
    if(quick){
      const tool=quick.score(l);
      if(lanes.length===1 && !quickTurn)tool.order=null;
      return {...row,tool};
    }
    const live=l.start!=null && l.time==null && !waiting;
    if(live)row.startedMs=l.start;
    const tool={order:time==null || opts.allTogether ? null : -Math.round(time/10),
      value:time==null ? "—" : seconds(time),caption:useBest && round>1 ? "Best (s)" : "Time (s)"};
    if(type==="interval"){
      const label=result?"Sets complete":l.hit?"Rest":"Sets complete";
      const last=l.last==null?"":" · Last "+seconds(l.last)+" s";
      return {...row,tool:{value:l.points+"/"+opts.cycles,caption:label,order:null,
        details:(l.misses??0)+" missed"+last}};
    }
    if(type==="pool")return {...row,tool:{value:String(opts.goal-l.points),caption:"To go · "+l.points+" of "+opts.goal,order:null}};
    if(type==="pace")return {...row,tool:{value:String(l.points),caption:result?"Reps":l.out?"Out":l.hit?"Ready for next":"Reps",
      details:opts.stay ? (l.misses??0)+" missed" : (opts.lives-(l.misses??0))+(opts.lives-(l.misses??0)===1?" life":" lives"),order:l.points}};
    if(rule==="elimination"){
      const left=opts.lives-(l.losses??0);
      tool.value=String(left);
      tool.caption=l.out?"Out":left===1?"Life":"Lives";
      tool.order=l.out ? l.out-round-1 : left;
      if(l.out)tool.details="Race "+l.out;
      else if(l.time!=null)tool.details=seconds(l.time)+" s";
    }
    if(rule==="personal"){
      tool.order=null;
      tool.caption=result?"Best (s)":"Time (s)";
      const gain=hundredths(l.baseline)-hundredths(l.best);
      tool.details=l.best==null?"Set your time":result?
        "Last "+seconds(l.time)+" s · "+(gain>0?(gain/100).toFixed(2)+" s faster":"Baseline "+seconds(l.baseline)+" s"):
        "Beat "+seconds(l.best)+" s";
    }
    if(rule==="series"){
      tool.value=String(l.points);
      tool.caption=l.points===1?"Win":"Wins";
      tool.order=l.points;
      if(l.time!=null)tool.details=seconds(l.time)+" s";
    }
    if(rule==="closest"){
      if(opts.hideTimes && !result){
        delete row.startedMs;
        tool.value=l.time==null?"—":"✓";tool.caption=l.time==null?"Aim for "+opts.target+" s":"Finished";
        tool.order=null;
      }else if(time!=null){
        const offset=Math.round(time/10)-opts.target*100;
        tool.order=-Math.abs(offset);
        tool.details=offset===0?"Exact":(Math.abs(offset)/100).toFixed(2)+" s "+(offset<0?"early":"late");
        tool.caption="Finish in seconds";
      }
    }
    if(rule==="pursuit" && round>1){
      tool.caption="Race time (s)";
      if(l.start==null)tool.caption="Wait for green";
      else if(l.time!=null)tool.details="Own time "+seconds(l.time-l.start)+" s";
      if(opts.showDelay && l.delay && l.time==null)tool.details="Start +"+seconds(l.delay)+" s";
      if(l.start!=null && l.time==null)row.startedMs=0;
    }
    if(type==="signals")return {...row,tool:{value:String(l.index??0),caption:(opts.cycles?"Set":"Call")+" of "+(opts.cycles??opts.calls),order:null}};
    if(type==="count"){
      const {unit}=d.training;
      const last=l.splits.at(-1);
      tool.splits=l.splits.slice();
      tool.details=[last!=null && "Last "+seconds(last)+" s",!opts.timed && l.points+"/"+opts.count+" "+unit].filter(Boolean).join(" · ");
      if(opts.timed){
        delete row.startedMs;
        tool.order=l.points;tool.value=String(l.points);tool.caption=unit;
      }
    }
    if(type==="watch" && opts.attempts>1){
      tool.details=l.points+"/"+opts.attempts+" · Best "+(l.best==null?"—":seconds(l.best)+" s");
      if(result)tool.caption="Best (s)";
      tool.order=l.best==null ? null : -Math.round(l.best/10);
    }
    return {...row,tool};
  }
  const resting=()=>type==="signals" && d.training.mode==="intervals" && lanes[0].working===false;
  function publish(){
    const scores=lanes.map(score);
    const top=Math.max(...scores.map(r=>r.tool.order??-Infinity));
    const leaders=scores.filter(r=>r.tool.order===top).map(r=>r.id);
    const left=quick && !replay && !arming?quick.until:type==="signals"?lanes[0].until:end;
    const blue=arming || replay && opts.restart==="blue";
    const prompt=[opts.challenge?.trim(),quick && !replay && !arming && phase!=="countdown" ? quick.instruction : instruction].filter(Boolean).join(" · ");
    const rearm=type==="signals" && opts.manual && lanes[0].step==="wait";
    render({definition:d,phase,elapsedMs:at,runId,remaining:!resetting && Number.isFinite(left) && phase==="play"?Math.max(0,left-at):null,
      lanes:lanes.map(l=>({id:l.id,pods:l.pods,state:"active",...(l.retired && {retired:true}),...(l.delay && phase==="countdown" && {delayed:true}),lights:phase==="play"?l.lights:[],dueMs:Number.isFinite(l.due)?l.due:null})),
      scores,leaders,goalMet,trainingSound:sound,instruction:prompt,teamBest,token:token(),
      ...(quick && {continuous:opts.goalType==="continuous" && !arming,
        promptBlue:phase==="play" && blue,
        ...(blue && {promptRound:arming?runId:runId+1}),
        trainingBreak:arming || replay || quick.resting}),
      controls:phase==="play" && arming ? {startRound:"Start now"} : phase==="play" && replay ? {nextRound:"Start now"} :
        phase==="play" && (resting() || quick.resting) ? {nextSet:"Start next set"} : phase==="play" && (waiting || rearm) ? {next:rearm?"Arm next start":"Next race"}:{}});
    sound=undefined;
  }
  function cancel(){
    generation++;
    clock.clearTimeout(timer);
  }
  function schedule(time,action){
    cancel();
    if(!Number.isFinite(time))return;
    const stamp=generation;
    timer=clock.setTimeout(()=>{if(generation===stamp)action();},Math.max(0,Math.ceil(origin+time-clock.now())));
  }
  function finish(){
    lanes.forEach(clear);
    waiting=false;
    phase="finish";
    schedule(at+FINISH_MS,()=>{
      if(quick && quickTurn!=="last" && (opts.restart!=="coach" || quickTurn==="next"))return replayWait();
      phase="done";publish();
    });
  }
  function between({done,message,marked=[],color}){
    if(done)return finish();
    waiting=true;
    instruction=message;
    lanes.forEach(clear);
    for(const l of marked)light(l,l.pods,color);
  }
  function conclude(){
    if(rule==="personal"){
      const marked=lanes.filter(l=>l.improved);
      return between({done:round===opts.rounds,marked,color:"special",
        message:round===1?"Times set · Reset for the next run.":marked.length?"Purple marks a new best. Reset for the next run.":"Reset and try again."});
    }
    if(rule==="elimination")return between(settleElimination(lanes,opts.lives,round));
    if(rule==="series")return between(settleSeries(lanes,opts.bestOf));
    if(opts.allTogether)teamBest=best(teamBest,Math.max(...lanes.map(l=>l.time)));
    if(round<(opts.rounds??1)){
      if(rule==="pursuit"){
        const slowest=Math.max(...lanes.map(l=>l.time-l.start));
        for(const l of lanes)l.delay=slowest-(l.time-l.start);
      }
      waiting=true;
      instruction="Race "+round+" complete · Reset for the next start.";
      lanes.forEach(clear);
    }else finish();
  }
  function arm(l,time){
    clear(l);
    l.start=null;
    light(l,[l.pods[0]],"instruction",pulse(time));
  }
  function signal(l,time){
    const cue=signalStep(d.training.mode,opts,l,time,draw);
    if(cue.done)return finish();
    instruction=cue.message;
    sound=cue.sound;
    if(cue.color)light(l,l.pods,cue.color);
    else l.lights=[];
  }
  function begin(){
    phase="play";
    at=0;
    if(quick){
      if(nextSet)quick.work(lanes,0);
      else quick.start(lanes);
      nextSet=false;
      return update();
    }
    if(type==="signals"){signal(lanes[0],0);return update();}
    if(type==="pool"){
      const l=lanes[0];
      end=opts.seconds*1000;
      instruction="One tap per rep. Reach the team target.";
      light(l,l.pods,"target");
      return update();
    }
    if(type==="pace"){pace(0);return update();}
    if(type==="interval"){interval(0);return update();}
    instruction="Tap your pod to finish.";
    if(rule==="personal")instruction="Run "+round+" of "+opts.rounds+" · "+(round===1?"Set your time.":opts.showPace?"Beat the fade. Finish even on yellow.":"Beat your best.");
    if(rule==="elimination")instruction="Race "+round+" · Last to finish loses a life.";
    if(rule==="series")instruction="Race "+(wins(lanes)+1)+" of "+opts.bestOf+" · "+((opts.bestOf+1)/2)+" wins to clinch.";
    if(rule==="pursuit")instruction=round===1?"Baseline · Tap to finish.":"Go only when your pod turns green.";
    if(rule==="closest")instruction="Aim for "+opts.target+" seconds. Tap to finish.";
    if(type==="count"){
      instruction=d.training.teams ? "Tap to release your next teammate." :
        d.training.pair ? "Tap the green end each trip." : "Tap once after each "+d.training.unit.slice(0,-1)+".";
      if(opts.timed)end=opts.seconds*1000;
    }
    if(type==="watch")instruction="Tap blue to start your clock. Tap green to finish.";
    for(const l of lanes){
      if(l.retired)continue;
      if(type==="watch"){arm(l,0);continue;}
      if(l.delay){
        light(l,l.pods,"instruction",{effect:"dim"});
        l.due=l.delay;
        continue;
      }
      l.start=0;
      if(rule==="personal" && opts.showPace && l.best!=null){
        l.due=l.best;
        light(l,l.pods,"target",{effect:"countdown",enteredMs:0,durationMs:l.best});
      }else light(l,[l.pods[0]],"target");
    }
    update();
  }
  function startRound(continuing=false){
    nextSet=continuing;
    arming=false;
    waiting=false;
    at=0;
    instruction="";
    for(const l of lanes){
      clear(l);
      if(l.out)l.retired=true;
      l.start=l.time=null;
    }
    origin=clock.now();
    if(!d.match.before || blueStart && !nextSet)return begin();
    phase="countdown";
    origin+=3000;
    schedule(0,begin);
    publish();
  }
  // The next set starts on the shared cadence, regardless of the order
  // of finishes or how much rest any one person earned.
  function interval(time){
    if(time){
      for(const l of lanes)if(!l.hit)l.misses=(l.misses??0)+1;
      if(round===opts.cycles){at=time;return finish();}
      round++;
    }
    end=time+opts.seconds*1000;
    instruction="Set "+round+" of "+opts.cycles+" · Tap once after your set.";
    for(const l of lanes){
      clear(l);
      l.hit=false;
      light(l,l.pods,"target",{effect:"countdown",enteredMs:end-5000,durationMs:5000});
    }
  }
  function rest(l,time){
    clear(l);
    const ready=round<opts.cycles && time>=end-1000;
    light(l,l.pods,ready?"attention":"instruction");
    if(!ready && round<opts.cycles)l.due=end-1000;
  }
  function pace(time){
    if(time>0 && !resetting){
      // Give the whole group the same reset beat. No part of a miss animation
      // spends the next player's response time, even at the one-second floor.
      for(const l of lanes){
        clear(l);
        if(l.out || l.hit)continue;
        l.misses=(l.misses??0)+1;
        l.out=!opts.stay && l.misses>=opts.lives;
        l.lights=resultLights("miss",l.pods,l.pods[0],time);
        sound="miss";
      }
      resetting=true;
      instruction="Reset";
      end=time+FEEDBACK_MS;
      return;
    }
    if(resetting){
      resetting=false;
      lanes.forEach(clear);
      if(round>=opts.limit || lanes.every(l=>l.out))return finish();
      round++;
    }
    const span=Math.max(1000,opts.firstMs-(round-1)*opts.dropMs);
    instruction="Round "+round+" · "+seconds(span)+" s · Tap once before dark.";
    end=time+span;
    for(const l of lanes)if(!l.out){
      l.hit=false;
      clear(l);
      light(l,l.pods,"target",{effect:"fade",enteredMs:time,durationMs:span});
    }
  }
  function poolTap(l,pod){
    l.points++;
    if(l.points===opts.goal){goalMet=true;return finish();}
    const ack=resultLights("correct",l.pods,pod,at)[0];
    l.lights=l.lights.map(x=>x.pod===pod?ack:x);
    l.due=Math.min(l.due,at+opts.guardMs);
  }
  function rearmPool(l,time){
    l.due=Infinity;
    l.lights=l.lights.map(x=>{
      if(x.effect!=="ack")return x;
      const wake=x.enteredMs+opts.guardMs;
      if(wake<=time)return {pod:x.pod,mode:"held",color:palette.target,cueId:++serial,...warning()};
      l.due=Math.min(l.due,wake);
      return x;
    });
  }
  function tap(l,pod){
    if(quick){sound=quick.tap(l,pod,at);return;}
    if(type==="interval"){
      if(l.hit)return;
      l.points++;
      l.hit=true;
      l.last=at-(end-opts.seconds*1000);
      if(round===opts.cycles && lanes.every(x=>x.hit))return finish();
      acknowledge(l,pod,at);
      return;
    }
    if(type==="pool")return poolTap(l,pod);
    if(type==="pace"){
      if(resetting || l.hit || l.out)return;
      l.points++;l.hit=true;
      acknowledge(l,pod,at);
      return;
    }
    if(type==="count"){
      l.splits.push(at-(l.last??0));
      l.last=at;l.points++;
      acknowledge(l,pod,at);
      if(!opts.timed && l.points===opts.count){
        l.time=l.best=at;
        if(lanes.every(x=>x.time!=null))conclude();
      }
      return;
    }
    if(type==="watch"){
      if(l.start==null){
        l.start=at;l.time=null;
        light(l,[l.pods.at(-1)],"target",d.training.pair ? {} :
          {effect:"protect",enteredMs:at,durationMs:opts.guardMs});
        return;
      }
      if(!d.training.pair && at-l.start<opts.guardMs)return;
    }
    if(l.time!=null || l.start==null)return;
    l.time=rule==="pursuit" ? at : at-l.start;
    if(rule==="personal"){
      l.baseline??=l.time;
      l.improved=l.best!=null && hundredths(l.time)<hundredths(l.best);
    }
    l.best=best(l.best,l.time);
    if(rule!=="series")l.points++;
    acknowledge(l,pod,at);
    if(type==="watch"){
      if(lanes.every(x=>x.points===opts.attempts))conclude();
    }else if(lanes.every(x=>x.retired || x.time!=null))conclude();
  }
  function due(){
    return Math.min(end,quick?quick.deadline:Infinity,...lanes.map(l=>l.due));
  }
  function update(pod,deviceMs,cueId){
    if(phase!=="play" || waiting || (type==="signals" && pod!=null))return;
    at=now();
    const lane=lanes.find(l=>l.pods.includes(pod));
    const before=lane?.lights.find(x=>x.pod===pod);
    if(arming){
      if(lane===lanes[0] && before?.cueId!=null && (cueId==null || cueId===before.cueId))startRound();
      return;
    }
    if(replay){
      if(at>=end-3000 || (opts.restart==="blue" && lane===lanes[0] && before?.cueId!=null &&
          (cueId==null || cueId===before.cueId)))repeat();
      return;
    }
    while(due()<=at && phase==="play"){
      const time=due();
      if(quick && time===quick.deadline){
        if(quick.resting)return startRound(true);
        sound=quick.boundary(lanes,time);
        if(quick.done){at=time;finish();break;}
        continue;
      }
      if(time===end){
        if(type==="interval"){interval(time);continue;}
        if(type==="pace"){pace(time);continue;}
        if(type==="pool")goalMet=false;
        at=end;finish();break;
      }
      for(const l of lanes)if(l.due===time){
        if(rule==="pursuit" && l.start==null){
          clear(l);l.start=time;light(l,l.pods,"target");
        }else if(rule==="personal" && l.time==null){
          // Same open gate on both sides of the target time, including a tap
          // that wakes the scheduler before its timer callback.
          const {pod,mode,cueId}=l.lights[0];
          l.lights=[{pod,mode,cueId,color:palette.attention}];
          l.due=Infinity;
        }else if(quick){
          sound=quick.tick(l,lanes,time)??sound;
          if(quick.done){at=time;finish();break;}
        }
        else if(type==="interval")rest(l,time);
        else if(type==="pool")rearmPool(l,time);
        else if(type==="signals")signal(l,time);
        else if(type==="watch" && l.points<opts.attempts)arm(l,time);
        else if(type==="count" && l.time==null){
          clear(l);
          if(opts.guardMs && time<l.last+opts.guardMs){
            // Acknowledge once, then dim without an active cue until rearmed.
            l.lights=[{pod:l.pods[0],mode:"held",color:palette.target,effect:"dim"}];
            l.due=l.last+opts.guardMs;
          }else light(l,[l.pods[l.points%l.pods.length]],"target");
        }else clear(l);
      }
    }
    if(phase==="play" && before?.cueId!=null && lane.lights.some(x=>x.cueId===before.cueId) &&
        (cueId==null || cueId===before.cueId))tap(lane,pod);
    if(phase==="play" && !waiting)schedule(due(),update);
    else if(waiting)cancel();
    publish();
  }
  return {
    publish,dispose:cancel,tap:update,
    advance(){
      if(!["idle","done","stopped"].includes(phase))return;
      lanes=fresh();runId=nextId();replay=false;round=1;resetting=false;end=Infinity;goalMet=teamBest=undefined;
      if(blueStart && !turnReleased)return armQuick();
      startRound();
    },
    coach(action,expected=token()){
      if(quick && phase==="play" && expected===token()){
        if(arming && action==="startRound")return startRound();
        if(replay && action==="nextRound")return repeat();
        if(quick.resting && action==="nextSet" && now()<quick.until){
          return startRound(true);
        }
      }
      if(action==="nextSet" && phase==="play" && resting() && expected===token() && now()<lanes[0].until){
        lanes[0].step="work";
        lanes[0].due=now();
        return update();
      }
      if(action==="next" && phase==="play" && opts.manual && lanes[0].step==="wait" && (expected==null || expected===token())){
        lanes[0].due=now();
        return update();
      }
      if(action==="next" && phase==="play" && waiting && (expected==null || expected===token())){
        round++;
        startRound();
      }
    },
    pause(){
      if(!["play","countdown"].includes(phase))return;
      if(!waiting)at=now();
      previous=phase;
      cancel();phase="paused";publish();
    },
    resume(){
      if(phase!=="paused")return;
      if(previous==="countdown")return startRound(nextSet);
      phase="play";origin=clock.now()-at;
      for(const l of lanes)l.lights=l.lights.map(x=>x.cueId==null ? x : {...x,cueId:++serial});
      if(arming)publish();
      else if(replay){schedule(end-3000,repeat);publish();}
      else if(waiting)publish();else update();
    },
    stop(){
      if(["done","idle","stopped"].includes(phase))return;
      cancel();
      if(phase==="play" && !waiting)at=now();
      phase="stopped";publish();
    },
  };
}
