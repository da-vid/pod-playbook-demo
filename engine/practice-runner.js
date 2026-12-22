import {setOrder} from "./fair-sets.js";
import { createDrillRunner } from "./runner.js?v=100";
import { pulse } from "./feedback.js?v=79";
import { participantName } from "./roster.js";

// A race starter belongs on the placement diagram, never in the score rows.
export function raceCourt(d,pod){
  if(!pod)return d;
  if(d.training?.type!=="race" || Object.hasOwn(d.layout.positions,pod))throw Error("Choose a spare race starter.");
  const court=structuredClone(d), layout=court.layout;
  layout.positions[pod]=[layout.width/2,layout.depth*.75];
  court.lanes.push({id:"starter",pods:[pod]});
  return court;
}

// One scheduler around the ordinary runner. A handoff has no game clock.
export function createPracticeRunner(render,clock) {
  const game=createDrillRunner(receive,clock);
  let opening, raceNext, court, ready;
  let plan, names, settings, cueOnly, index, completed, idle, waiting, paused, started, generation=0;
  const group=()=>plan.groups[index];
  const series=()=>plan.groups.length>1;
  const quickTurns=()=>series() && plan.definition.training?.type==="quick";
  const players=()=>group().map(i=>names[i]).join(" & ");
  const token=()=>"start-"+generation;

  function prepare() {
    const d=structuredClone(plan.definition);
    if (series() && d.scope==="lane" && group().length<d.lanes.length) {
      d.lanes=d.lanes.slice(0,group().length);
      const active=new Set(d.lanes.flatMap(l=>l.pods));
      d.rows=Object.fromEntries(d.lanes.map(l=>[l.id,d.rows[l.id]]));
      for(const pod in d.layout.positions) if(!active.has(pod)) delete d.layout.positions[pod];
      // The coach map retains the complete layout. Runtime effects use active positions only.
      delete d.layout.routes;
      delete d.illustration;
      delete d.scenarios;
    }
    if(d.training?.type==="race")d.lanes.forEach((l,i)=>{d.rows[l.id]=names[i] ?? d.rows[l.id];});
    const options=plan.session ?? {};
    if(options.mode==="continuous" && (series() || options.tracked))throw Error("Use a finite turn for tracked players.");
    if(options.mode==="time" && !(Number.isInteger(options.seconds) && options.seconds>=1 && options.seconds<=3600))
      throw Error("Choose a time from 1 to 3600 seconds.");
    const station=d.match.station;
    const key=station?.wait;
    opening=plan.session && station?.ready && (!key || (settings[key]??d.settings[key].default)) ? station.ready : null;
    if(opening) delete d.match.before;
    court=raceCourt(d,plan.raceStart);
    const automatic=plan.session && key && !opening && station.ready===d.start ? station.repeat : undefined;
    const quickTurn=quickTurns() ? index+1<plan.groups.length ? "next" : "last" : undefined;
    // A tracked turn needs an endpoint even when opened from a continuous preset.
    const values=quickTurn && (settings.goalType??d.settings.goalType.default)==="continuous"
      ? {...settings,goalType:"time"} : settings;
    game.load(d,values,{...options,opening,automatic,quickTurn,turnReleased:index>0});
  }
  function handoff(phase="play") {
    const pod=plan.raceStart??plan.startPod;
    const lanes=idle.lanes.map(l=>({...l,lights:phase==="play" && l.pods.includes(pod)
      ? [{pod,mode:"held",color:"#0000FF",cueId:token(),...pulse(0)}] : []}));
    const instruction=(plan.raceStart || plan.session && !plan.session.tracked ? "" : players()+" · ")+(pod ? "Tap blue to start." : "Wait for the coach to start.");
    publish({...idle,phase,lanes,waiting:true,remaining:null,elapsedMs:0,token:token(),
      controls:phase!=="play" ? {} : {startTurn:pod ? "Start now" : "Start turn"},instruction});
  }
  function scoresFor(frame) {
    return frame.scores.map((score,i)=>{
      const seat=group()[i];
      const name=plan.session && !plan.session.tracked ? "Open station" : plan.group || ["signals","pool"].includes(plan.definition.training?.type) ? score.name : plan.partners ? names.join(" & ") : names[seat] ?? score.name;
      if (!series()) return {...score,name};
      return {...score,id:"seat"+seat,laneId:score.id,name,
        points:plan.metric ? frame.extra[plan.metric] : score.points};
    });
  }
  function publish(frame) {
    const gate=frame.waiting && plan.startPod || frame.state &&
      (frame.definition.states[frame.state]?.ready || frame.state===frame.definition.match.station?.ready || plan.startPod && plan.starts?.includes(frame.state));
    let promptBlue=frame.promptBlue || frame.phase==="play" && !!gate &&
      frame.lanes.some(lane=>lane.lights.some(light=>light.color==="#0000FF"));
    if(plan.raceStart){
      const pod=plan.raceStart;
      raceNext=frame.phase==="play" && frame.controls?.next ? frame.token : null;
      promptBlue=frame.phase==="play" && (frame.waiting || raceNext!=null);
      const starter={id:"starter",pods:[pod],retired:!promptBlue,lights:promptBlue?
        [{pod,mode:"held",color:"#0000FF",cueId:raceNext??token(),...pulse(frame.elapsedMs)}]:[]};
      frame={...frame,definition:court,lanes:[...frame.lanes,starter],
        ...(raceNext!=null && {waiting:true,instruction:"Tap blue for the next race."})};
    }

    // Only an explicit readiness state may be released by the coach.
    // A blue game target (for example a return to home) still needs a tap.
    ready=null;
    if(promptBlue && frame.state && gate){
      const light=frame.lanes.flatMap(l=>l.lights).find(l=>l.color==="#0000FF");
      if(light){
        ready={token:frame.token,light};
        frame={...frame,controls:{...frame.controls,$ready:"Start now"}};
      }
    }
    const scores=[...completed,...scoresFor(frame)];
    let leaders=frame.leaders;
    if(cueOnly) leaders=[];
    else if(series()) {
      const eligible=frame.waiting ? completed : scores;
      if(frame.definition.training){
        const best=Math.max(...eligible.map(r=>r.tool.order??-Infinity));
        leaders=eligible.filter(r=>r.tool.order===best).map(r=>r.id);
      }else if(frame.repGoal){
        const finished=eligible.filter(s=>(frame.definition.match.repSet.accuracy?s.attempts:s.points)===frame.repGoal);
        const best=finished.slice().sort(setOrder)[0];
        leaders=finished.filter(s=>setOrder(s,best)===0).map(s=>s.id);
      }else{
        const best=Math.max(...eligible.map(s=>s.points));
        leaders=eligible.filter(s=>s.points===best).map(s=>s.id);
      }
    } else if(scores.length===1) leaders=[];
    const extra={...frame.extra};
    if(plan.rotation) {
      for(const key in extra) extra[key]=scores.find(s=>s.id===extra[key])?.name ?? extra[key];
    }
    const round=plan.mode==="heats" ? "Heat" : "Turn";
    const owner=plan.starts?.includes(frame.state) && scores.find(s=>s.id===frame.extra[plan.ownerKey]);
    const action=frame.definition.states[frame.state]?.instruction;
    let instruction=frame.instruction;
    if (owner) instruction=owner.name+" · "+(action ?? "Tap blue to start.");
    else if(series() && frame.phase==="play" && !frame.waiting) {
      instruction=(frame.controls?.nextRound ? names[plan.groups[index+1][0]] : players())+" · "+(action ?? frame.instruction ?? round+" "+(index+1)+" of "+plan.groups.length);
    }
    const intermission=frame.phase==="finish" && index+1<plan.groups.length ? round+" complete" : undefined;
    let turn;
    if (series()) turn={active:group(),next:plan.groups[index+1]?.map(i=>names[i]).join(" & ")};
    if (plan.rotation && plan.ownerKey) {
      const seat=scores.findIndex(s=>s.id===frame.extra[plan.ownerKey]);
      const key=typeof plan.rounds==="string" && plan.rounds.slice(10);
      const rounds=key ? settings[key] ?? plan.definition.settings[key].default : plan.rounds;
      if (seat>=0) turn={active:[seat],owner:plan.ownerKey,opening:frame.state===plan.definition.start,
        next:scores.length>1 && frame.turnNumber+1<rounds*scores.length ? scores[(seat+1)%scores.length].name : undefined};
    }
    render({...frame,promptBlue,...(plan.session?.mode==="continuous" && {continuous:true}),scores,leaders,extra,turn,instruction,intermission,series:series(),metric:plan.metric,cueOnly});
  }
  function receive(frame) {
    if(frame.phase==="idle") { idle=frame; return; }
    if(frame.phase==="done" && index+1<plan.groups.length) {
      completed.push(...scoresFor(frame).map(({laneId,...score})=>score));
      index++;
      prepare();
      if(opening || quickTurns())begin();else wait();
      return;
    }
    publish(frame);
  }
  function wait() {
    waiting=true;
    generation++;
    handoff();
  }
  function begin() {
    waiting=false;
    game.advance();
    if(series() && plan.definition.training?.turns)game.tap(plan.definition.lanes[0].pods[0]);
  }
  return {
    load(next,values={},roster) {
      plan=next;
      // Practice and hands-free signals count reps even at a turn boundary.
      // They do not award a win or tie for following the same number of cues.
      const gradeKey=plan.definition.match.grading?.enabled.slice(10);
      cueOnly=gradeKey ? !(values[gradeKey]??plan.definition.settings[gradeKey].default) :
        !!plan.metric && Object.values(plan.definition.states).every(s=>!s.on);
      names=roster ?? Array.from({length:plan.players},(_,i)=>participantName(i,plan.kind));
      settings=plan.group?.setting ? {...values,[plan.group.setting]:plan.players} : values;
      completed=[];
      index=0;
      started=waiting=paused=false;
      prepare();
      publish(idle);
    },
    advance() {
      if(started) return;
      started=true;
      if(plan.raceStart || !opening && !quickTurns() && (series() || plan.session?.arm && plan.startPod))wait();
      else begin();
    },
    tap(pod,ms,cueId) {
      if(plan.raceStart && pod===plan.raceStart){
        if(waiting && !paused && (cueId===undefined || cueId===token()))begin();
        else if(raceNext!=null && (cueId===undefined || cueId===raceNext))game.coach("next",raceNext);
        return;
      }
      if(!waiting) return game.tap(pod,ms,cueId);
      if(!paused && plan.startPod && pod===plan.startPod && (cueId===undefined || cueId===token())) begin();
    },
    coach(id,expected) {
      if(id==="$ready"){
        if(ready && ready.token===expected)game.tap(ready.light.pod,undefined,ready.light.cueId);
        return;
      }
      if(!waiting) return game.coach(id,expected);
      if(!paused && id==="startTurn" && expected===token()) begin();
    },
    pause() {
      if(!waiting) return game.pause();
      paused=true;
      handoff("paused");
    },
    resume() {
      if(!waiting) return game.resume();
      if(paused) { paused=false; wait(); }
    },
    stop() {
      if(!waiting) return game.stop();
      waiting=false;
      handoff("stopped");
    },
  };
}
