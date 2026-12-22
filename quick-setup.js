import {patterns,quickBlueStart,visibleSetting} from "./engine/setting-options.js";

export function quickBrief(s,laneCount){
  const blue=quickBlueStart(s,laneCount);
  if(s.mode==="homeBase"){
    const start=blue?"Tap blue to start.":"Start at home and wait for Go.";
    return start+" Tap "+s.targetColor+" and return to "+s.homeColor+" for one trip.";
  }
  const action={
    random:"Tap "+s.targetColor+". Find the next light as soon as you hit it.",
    focus:"Tap "+s.targetColor+" and ignore "+s.avoidColor+". Each decoy you touch counts as a miss.",
    sequence:"Tap "+s.targetColor+" in "+({forward:"letter order",reverse:"reverse letter order",outAndBack:"letter order and back"})[s.sequenceOrder]+".",
  }[s.mode];
  return blue?"Tap blue to start. "+action:"On Go, "+action[0].toLowerCase()+action.slice(1);
}

// The walkthrough uses the live pattern, colors and court. Remove target deadlines
// while teaching the movement and use the scenario runner's deterministic draw.
export function quickExample(d,s){
  const {pods}=d.lanes[0],pos=d.layout.positions;
  const home=s.mode==="homeBase",reverse=s.mode==="sequence" && s.sequenceOrder==="reverse";
  const [a,b]=reverse?pods.slice().reverse():pods;
  const tap=(pod,caption)=>({tap:pod,caption,ms:900,move:{p1start:pos[pod]}});
  const steps=[{ms:0,caption:quickBrief(s,d.lanes.length)}];
  if(quickBlueStart(s,d.lanes.length))steps.push(tap(pods[0],"Tap blue to start. Find the "+s.targetColor+" light."));
  const one=home || s.goalType==="hits" && s.hits===1;
  if(!home)steps.push(tap(a,"Tap "+a+" for your first hit."));
  if(!one)steps.push({ms:350,caption:"Find the "+s.targetColor+" light on "+b+"."});
  if(home || !one)steps.push(tap(b,home?"Tap "+b+", then turn back toward home.":"Tap "+b+" for your second hit."));
  if(home)steps.push({ms:350,caption:"Home is ready again."},tap(a,"Tap "+a+" to finish your first trip."));
  steps.at(-1).expect={points:{[d.lanes[0].id]:one?1:2}};
  const settings={...s,delayMs:0,timeoutMs:0};
  return {...d,scenarios:[{name:patterns[s.mode],demo:true,settings,steps}]};
}

export function quickLabel({settings:s,count,players,style}){
  const target=s.goalType==="continuous"?"Continuous":(s.cycles>1?s.cycles+" × ":"")+
    (s.goalType==="time"?s.seconds+" sec":s.hits+(s.hits===1?" hit":" hits"));
  return [patterns[s.mode],players>1 && (style==="turns"?players+" turns":"Head to head"),count+" pods",target].filter(Boolean).join(" · ");
}

// Signed-in coaches have their own private recent starts. Guests keep the local record.
export function quickHistory(storage){
  const lib=storage?.put && storage;
  const key="pod-playbook.quick.v1";
  let rows=[];
  const current=()=>lib ? lib.get("quick","recent")?.value??[] : rows;
  try{
    storage??=globalThis.localStorage;
    const saved=JSON.parse(storage?.getItem(key)??"[]");
    if(Array.isArray(saved))rows=saved.filter(o=>o?.settings && Object.hasOwn(patterns,o.settings.mode)).slice(0,7);
  }catch{}
  return {
    last:mode=>structuredClone(current().find(o=>o.settings.mode===mode)),
    recent:()=>structuredClone(current().slice(0,3)),
    record({players,count,layout,autoPods,style,settings},specs){
      const values={};
      for(const [k,s] of Object.entries(specs)){
        const hidden=!visibleSetting(s,settings) || settings.goalType==="continuous" &&
          ["cycles","restSeconds","restart","restartSeconds"].includes(k);
        values[k]=hidden?s.default:settings[k];
      }
      const item={players,count,layout,autoPods,style,settings:values};
      const id=JSON.stringify(item);
      const latest=new Set();
      rows=[item,...current().filter(o=>JSON.stringify(o)!==id)].filter((o,i)=>{
        const keep=i<3 || !latest.has(o.settings.mode);
        latest.add(o.settings.mode);
        return keep;
      });
      if(lib){lib.put("quick","recent",rows);return;}
      try{ storage?.setItem(key,JSON.stringify(rows)); }catch{}
    },
  };
}
