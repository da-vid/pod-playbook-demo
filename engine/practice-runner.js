import {setOrder} from "./fair-sets.js";
import { createDrillRunner } from "./runner.js?v=95";
import { pulse } from "./feedback.js?v=79";
import { participantName } from "./roster.js";

// One scheduler around the ordinary runner. A handoff has no game clock.
export function createPracticeRunner(render,clock) {
  const game=createDrillRunner(receive,clock);
  let plan, names, settings, cueOnly, index, completed, idle, waiting, paused, started, generation=0;
  const group=()=>plan.groups[index];
  const series=()=>plan.groups.length>1;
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
    game.load(d,settings);
  }
  function handoff(phase="play") {
    const pod=plan.startPod;
    const lanes=idle.lanes.map(l=>({...l,lights:phase==="play" && l.pods.includes(pod)
      ? [{pod,mode:"held",color:"#0000FF",cueId:token(),...pulse(0)}] : []}));
    const instruction=players()+" · "+(pod ? "Tap blue to start." : "Wait for the coach to start.");
    publish({...idle,phase,lanes,waiting:true,remaining:null,elapsedMs:0,token:token(),
      controls:pod || phase!=="play" ? {} : {startTurn:"Start turn"},instruction});
  }
  function scoresFor(frame) {
    return frame.scores.map((score,i)=>{
      const seat=group()[i];
      const name=plan.group || ["signals","pool"].includes(plan.definition.training?.type) ? score.name : plan.partners ? names.join(" & ") : names[seat] ?? score.name;
      if (!series()) return {...score,name};
      return {...score,id:"seat"+seat,laneId:score.id,name,
        points:plan.metric ? frame.extra[plan.metric] : score.points};
    });
  }
  function publish(frame) {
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
      instruction=players()+" · "+(action ?? frame.instruction ?? round+" "+(index+1)+" of "+plan.groups.length);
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
    render({...frame,scores,leaders,extra,turn,instruction,intermission,series:series(),metric:plan.metric,cueOnly});
  }
  function receive(frame) {
    if(frame.phase==="idle") { idle=frame; return; }
    if(frame.phase==="done" && index+1<plan.groups.length) {
      completed.push(...scoresFor(frame).map(({laneId,...score})=>score));
      index++;
      prepare();
      wait();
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
      if(series()) wait();
      else begin();
    },
    tap(pod,ms,cueId) {
      if(!waiting) return game.tap(pod,ms,cueId);
      if(!paused && plan.startPod && pod===plan.startPod && (cueId===undefined || cueId===token())) begin();
    },
    coach(id,expected) {
      if(!waiting) return game.coach(id,expected);
      if(!paused && !plan.startPod && id==="startTurn" && expected===token()) begin();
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
