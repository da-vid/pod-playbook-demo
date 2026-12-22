import {patterns} from "./setting-options.js";
import {trainingOptions,trainingVariant,trainingPractice,turnsPractice} from "./source-schema.js?v=100";
import {check,fields,integer} from "./checks.js";

// A portable preset generates the controller settings. The public source
// stays small and cannot smuggle in another state machine or timer.
const number=(label,min,max,value,unit)=>({type:"integer",label,min,max,default:value,...(unit && {unit})});
const flag=(label,value=false)=>({type:"boolean",label,default:value});
const text=(label,value="")=>({type:"text",label,default:value});
const rounds=()=>number("Races",1,30,1);
export function trainingPlan(t){
  const options=typeof t?.type==="string" && Object.hasOwn(trainingOptions,t.type)?trainingOptions[t.type]:[];
  fields(t,"training",["type","defaults",...options]);
  const settings={};
  let ranked=true, countdown=true;
  switch(t.type){
    case "quick": {
      const choice=(label,options,value=Object.keys(options)[0])=>({type:"choice",label,
        options:Object.entries(options).map(([value,label])=>({value,label})),default:value});
      const colors={green:"Green",blue:"Blue",yellow:"Yellow",purple:"Purple",red:"Red"};
      const show=(s,key,eq)=>({...s,when:{key,eq}});
      Object.assign(settings,{
        mode:choice("Pattern",patterns),
        goalType:choice("Goal",{continuous:"Continuous",time:"Time",hits:"Hits"}),
        seconds:show(number("Work time",5,300,30,"s"),"goalType","time"),
        hits:show(number("Target hits",1,100,10),"goalType","hits"),
        cycles:number("Sets",1,20,1),
        restSeconds:{...number("Rest",5,120,15,"s"),when:{key:"cycles",gt:1}},
        restart:choice("Start each round",{blue:"Tap blue",coach:"Coach",auto:"Automatic"}),
        restartSeconds:show(number("Between rounds",3,120,10,"s"),"restart","auto"),
        sequenceOrder:show(choice("Order",{forward:"Forward",reverse:"Reverse",outAndBack:"Out and back"}),"mode","sequence"),
        distractors:show(number("Distractors",1,11,1),"mode","focus"),
        delayMs:number("Pause before next target",0,3000,0,"ms"),
        timeoutMs:number("Time to tap",0,10000,0,"ms"),
        targetColor:choice("Target",colors),
        homeColor:show(choice("Home",colors,"blue"),"mode","homeBase"),
        avoidColor:show(choice("Distractors",colors,"red"),"mode","focus"),
      });
      break;
    }
    case "race":
      if(t.score==="series")settings.bestOf=number("Best of",1,15,5);
      else if(t.score==="elimination")settings.lives=number("Lives per player",1,5,1);
      else if(t.score==="personal"){
        ranked=false;
        Object.assign(settings,{rounds:number("Runs including baseline",2,30,5),showPace:flag("Fade green toward your best time",true)});
      }
      else if(t.score==="pursuit")Object.assign(settings,{rounds:number("Races including baseline",2,10,2),showDelay:flag("Show head starts",true)});
      else if(t.score==="closest")Object.assign(settings,{target:number("Target time",1,300,10,"s"),hideTimes:flag("Hide times until everyone finishes",true)});
      else{
        check(t.score===undefined,"training.score","choose series, personal, elimination, pursuit, closest or omit");
        Object.assign(settings,{rounds:rounds(),allTogether:flag("One team · beat the last finish")});
      }
      break;
    case "watch":
      for(const k of ["pair","turns"])if(k in t)check(typeof t[k]==="boolean","training."+k,"expected boolean");
      countdown=false;
      Object.assign(settings,{attempts:number("Attempts each",1,30,1),...(!t.pair && {guardMs:number("Ignore double taps",200,2000,400,"ms")})});
      break;
    case "count":
      check(["laps","trips","legs","reps"].includes(t.unit),"training.unit","use laps, trips, legs or reps");
      for(const k of ["pair","teams"])if(k in t)check(typeof t[k]==="boolean","training."+k,"expected boolean");
      if(!t.pair)settings.guardMs=number("Ignore repeat taps",300,3000,300,"ms");
      Object.assign(settings,{timed:flag("Count until time runs out"),
        count:number("Target "+t.unit,1,100,5),seconds:number("Time limit",5,600,30,"s")});
      break;
    case "signals":
      ranked=false;
      countdown=t.mode==="intervals";
      if(countdown){
        settings.cycles=number("Work periods",1,60,4);
        settings.workMs=number("Work",2000,120000,20000,"ms");
        settings.restMs=number("Rest",2000,120000,10000,"ms");
      }else{
        settings.calls=number("Signals",1,100,10);
        if(t.mode==="starts"){
          settings.waitMs=number("Longest random wait",1000,15000,4000,"ms");
          settings.manual=flag("Coach starts each new wait");
          settings.resetMs=number("Recovery",1000,60000,5000,"ms");
        }else{
          check(t.mode==="colors","training.mode","choose intervals, starts or colors");
          settings.intervalMs=number("Time between calls",800,30000,3000,"ms");
          for(const color of ["Green","Blue","Yellow","Purple","Red"]){
            const key=color.toLowerCase();
            settings[key+"Text"]=text(color+" action",color);
            settings[key]=number(color+" weight",0,100,key==="red"?0:1);
          }
        }
      }
      break;
    case "interval":
      ranked=false;
      Object.assign(settings,{seconds:number("Start a set every",5,600,60,"s"),cycles:number("Sets",1,60,5)});
      break;
    case "pace":
      Object.assign(settings,{firstMs:number("First interval",1000,60000,6000,"ms"),
        dropMs:number("Shorten each interval by",0,2000,250,"ms"),
        lives:number("Lives per player",1,10,1),limit:number("Maximum rounds",1,100,20),
        stay:flag("Keep playing after a miss")});
      break;
    case "pool":
      ranked=false;
      Object.assign(settings,{goal:number("Team target",1,1000,100),seconds:number("Time limit",5,600,120,"s"),
        guardMs:number("Minimum time between taps on one pod",300,2000,400,"ms")});
      break;
    default: check(false,"training.type","unknown training pattern");
  }
  if(t.mode!=="colors")settings.challenge=text("Challenge (optional)");
  if("defaults" in t)fields(t.defaults,"training.defaults",Object.keys(settings));
  for(const [k,v] of Object.entries(t.defaults??{}))settings[k]={...settings[k],default:v};
  return {settings,match:{...(countdown && {before:"readySetGo"}),after:ranked?"podium":"finish"},
    start:"active",states:{active:{}},scoreboard:{show:["points"],...(ranked && {rankBy:"points"})}};
}

export function expandTraining(d){
  for(const key of ["settings","match","start","states","scoreboard"])
    check(!(key in d),key,"use training.defaults or an explicit state machine");
  Object.assign(d,trainingPlan(d.training));
  if(d.training.turns)check(d.practice?.startPod===d.lanes?.[0]?.pods?.[0] && !!d.practice?.startPod,
    "practice.startPod","start turns on the first pod");
  if(d.practice){
    fields(d.practice,"practice",Object.keys(d.training.turns?turnsPractice:trainingPractice));
    if(!d.training.turns && d.training.type!=="quick"){
      const widths=[d,...(d.practice.variants??[])].map(v=>v?.lanes?.length);
      check(d.practice.maxPlayers===Math.max(...widths),"practice.maxPlayers","include a layout for the largest roster");
    }
  }
  for(const variant of d.practice?.variants??[]){
    fields(variant,"practice.variants",Object.keys(trainingVariant));
    if(!("instructions" in variant))variant.instructions=d.instructions;
  }
}

export function validateTraining(d){
  check(d.scope==="lane" && !("parallel" in d),"training","use independent lanes");
  const expected=trainingPlan(d.training);
  for(const [k,v] of Object.entries(expected))
    check(JSON.stringify(d[k])===JSON.stringify(v),k,"use the generated training plan");
  if(["signals","pool"].includes(d.training.type)){
    check(d.lanes.length===1,"training","use one shared lane");
    return;
  }
  if(d.training.type==="quick"){
    integer(d.lanes.length,"training.lanes",1,2);
    const size=d.lanes[0].pods.length;
    integer(size,"training.lane",2,12/d.lanes.length);
    check(d.lanes.every(l=>l.pods.length===size),"training.lane","use equal lane sizes");
    return;
  }
  const size=d.training.pair ? 2 : 1;
  if(["series","pursuit","elimination"].includes(d.training.score))check(d.lanes.length>1,"training.score","use at least two players");
  if(d.training.turns)check(d.lanes.length===1,"training.turns","use one lane");
  for(const l of d.lanes)integer(l.pods.length,"training.lane",size,size);
}
