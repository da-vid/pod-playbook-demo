import {palette} from "./visual-cues.js?v=79";
import {FEEDBACK_MS,pulse,resultLights} from "./feedback.js?v=79";
import {patterns} from "./setting-options.js";
import {check} from "./checks.js";

const colors={green:"target",blue:"instruction",yellow:"attention",purple:"special",red:"avoid"};
const sequence=(pods,order)=>order==="reverse"?pods.slice().reverse():
  order==="outAndBack"?pods.concat(pods.slice(1,-1).reverse()):pods;

// Each lane owns one response window. Only the session runner schedules time.
export function quickPattern(opts,draw,nextCue){
  const home=opts.mode==="homeBase";
  function pick(pool,last){
    const eligible=pool.length>1?pool.filter(p=>p!==last):pool;
    const pod=draw({eligible});
    check(eligible.includes(pod),"choices","pick an available Quick Drill pod");
    return pod;
  }
  function open(l,t){
    const pods=l.pods;
    const atHome=home && l.step!=="out";
    const pod=atHome?pods[0]:opts.mode==="sequence"?l.route[l.index]:
      pick(home?pods.slice(1):pods,l.previous);
    if(!atHome)l.previous=pod;
    const timer=home && l.step==="ready" ? 0 : opts.timeoutMs;
    const light=(pod,color)=>({pod,color:palette[colors[color]],mode:"held",cueId:nextCue(),
      ...(timer ? {effect:"countdown",enteredMs:t,durationMs:timer} : pulse(t))});
    l.target=pod;
    l.lights=[light(pod,atHome?opts.homeColor:opts.targetColor)];
    if(opts.mode==="focus"){
      const pool=pods.filter(p=>p!==pod);
      while(pool.length && l.lights.length<=opts.distractors){
        const decoy=pick(pool);
        l.lights.push(light(decoy,opts.avoidColor));
        pool.splice(pool.indexOf(decoy),1);
      }
    }
    l.due=timer?t+timer:Infinity;
  }
  function result(l,pod,t,outcome){
    if(outcome==="correct"){
      if(!home || l.step==="return"){l.points++;l.hits++;}
      if(home)l.step=l.step==="out"?"return":"out";
    }else{
      l.misses++;
      if(home)l.step="ready";
    }
    if(opts.mode==="sequence")l.index=(l.index+1)%l.route.length;
    l.lights=resultLights(outcome,l.pods,pod,t);
    l.due=t+FEEDBACK_MS;
    l.target=null;
    return outcome==="miss"?"miss":outcome==="wrong"?"error":"hit";
  }
  return {
    instruction:patterns[opts.mode]+" · "+(home
      ? [opts.homeColor,opts.targetColor,opts.homeColor].join(" → ")
      : "Tap "+opts.targetColor+(opts.mode==="focus"?" · Avoid "+opts.avoidColor:"")),
    start(l,t){
      Object.assign(l,{step:home?"out":"ready",index:0,hits:0,misses:l.misses??0,previous:null,
        route:sequence(l.pods,opts.sequenceOrder)});
      open(l,t);
    },
    tick(l,t){
      if(l.target)return result(l,l.target,t,"miss");
      if(l.lights.length && opts.delayMs){
        l.lights=[];l.due=t+opts.delayMs;
      }else open(l,t);
    },
    tap(l,pod,t){
      return result(l,pod,t,pod===l.target?"correct":"wrong");
    },
    score(l){
      const misses=l.misses??0;
      return {value:String(l.points),caption:home?"Trips":"Hits",order:l.points-misses/(misses+1),
        details:misses+(misses===1?" miss":" misses")};
    },
  };
}

// Synchronized sets share deadlines. Finishing one lane never starts the
// other athlete's rest clock or inflates the finisher's recorded time.
export function quickSets(opts,draw,nextCue){
  const pattern=quickPattern(opts,draw,nextCue);
  const timed=opts.goalType==="time",race=opts.goalType==="hits";
  const count=timed || race ? opts.cycles : 1;
  let stage="idle",set=0,started,until,deadline=Infinity;
  const rest=l=>{
    l.due=Infinity;
    l.lights=l.pods.map(pod=>({pod,mode:"held",color:palette.instruction,effect:"dim"}));
  };
  function work(lanes,t){
    stage="work";started=t;set++;
    deadline=until=timed?t+opts.seconds*1000:Infinity;
    for(const l of lanes){
      l.finished=false;
      pattern.start(l,t);
    }
  }
  function boundary(lanes,t){
    if(set===count){stage="finish";deadline=until=Infinity;return;}
    stage="rest";
    until=t+opts.restSeconds*1000;
    // The final three seconds belong to the shared Ready, Set, Go cue.
    deadline=until-3000;
    lanes.forEach(rest);
    return "reset";
  }
  return {
    start(lanes){set=0;work(lanes,0);},
    get deadline(){return deadline;},
    get until(){return until;},
    get done(){return stage==="finish";},
    get resting(){return stage==="rest";},
    get instruction(){
      if(this.resting)return "Rest · Next set "+(set+1)+" of "+count;
      return (count>1?"Set "+set+" of "+count+" · ":"")+pattern.instruction;
    },
    work,boundary,
    tap(l,pod,t){
      const sound=pattern.tap(l,pod,t);
      if(race && l.hits===opts.hits){
        l.finished=true;
        l.total=(l.total??0)+t-started;
      }
      return sound;
    },
    tick(l,lanes,t){
      if(!l.finished)return pattern.tick(l,t);
      rest(l);
      if(lanes.every(x=>x.finished && x.due===Infinity))return boundary(lanes,t);
    },
    score(l){
      const info=pattern.score(l);
      if(!race)return info;
      const complete=l.finished && set===count;
      const time=(Math.round((l.total??0)/10)/100).toFixed(2);
      return {value:complete?time:(l.hits??0)+"/"+opts.hits,
        caption:complete?"Work time (s)":l.finished?"Set complete":info.caption,
        details:info.details+(l.total && !complete?" · "+time+" s":""),
        order:complete?-Math.round(l.total/10):null};
    }
  };
}
