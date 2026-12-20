import {element,action} from "./game-board.js?v=81";
import {participantName} from "./engine/roster.js";
import {colorAt} from "./placement-palette.js";

export const catalog=[
  ["pickup","Pickup Scoreboard","12 : 9","Tap a score or a team’s pod. Play with a clock or keep going as long as you like."],
  ["buzzer","Simple Buzzer","◎","First to buzz gets the floor. Reset when you’re ready for the next round."],
  ["quiz","Quiz Game","?","Read a question. The first player to buzz gets to answer. Judge the answer or reopen for another try."],
  ["fastest","Fastest Finger","0.24","Wait for green. Buzz once to see your time, place and gap behind the leader."]
].map(([tool,name,glyph,instructions])=>({tool,id:"game-"+tool,glyph,definition:{name,instructions,tags:{general:true}}}));

const number=(label,initial,min,max)=>({label,initial,min,max});
const choice=(label,initial,values)=>({label,initial,values});
const flag=(label,initial)=>({label,initial});
const pickupFields={
  timed:choice("Clock","timed",{timed:"Countdown",open:"Open play"}),
  duration:number("Period length (minutes)",10,1,180),
  elapsed:flag("Show elapsed time",true),
  scoring:choice("Scoring","single",{single:"Single points",multi:"Rapid taps · one point each"}),
  singleGuard:number("Ignore repeat taps for (ms)",400,0,3000),
  rapidGuard:number("Minimum tap spacing (ms)",100,0,400),
  warning:number("Warning before zero (seconds, 0 for off)",10,0,60),
  horn:flag("Horn at zero",true)
};
const buzzerFields={
  release:choice("Open buzzers","coach",{coach:"Coach release",instant:"Immediately",random:"After a random delay"}),
  early:flag("Lock out false starts for this round",false),
  tie:number("Tie window (ms, 0 for first received)",0,0,500)
};
const quizFields={
  ...buzzerFields,
  reopen:choice("After a wrong answer","others",{others:"Reopen to others",all:"Reopen to everyone",end:"End the question"}),
  award:number("Points for correct answer",1,1,100),
  penalty:number("Points to deduct for a miss",0,0,100),
  answer:number("Seconds to answer (0 for off)",0,0,120)
};
function fieldsFor(tool){
  if(tool==="fastest")return {...buzzerFields,release:{...buzzerFields.release,initial:"random"},
    limit:choice("End each round","timed",{timed:"Time limit",all:"Everyone responds",places:"First finishers"}),
    window:number("Time limit (seconds)",5,1,120),
    places:number("Number of finishers",1,1,12),
    series:choice("Competition","off",{off:"Single rounds",points:"Points by place",average:"Average time · timed rounds"}),
    rounds:number("Rounds",5,2,100)
  };
  if(tool==="quiz")return quizFields;
  return tool==="pickup"?pickupFields:buzzerFields;
}
function shown(key,c){
  if(key==="window")return c.limit==="timed";
  if(key==="places")return c.limit==="places";
  if(key==="rounds")return c.series!=="off";
  if(key==="early")return c.release!=="instant";
  if(["duration","warning","horn"].includes(key))return c.timed==="timed";
  if(key==="elapsed")return c.timed==="open";
  if(key==="singleGuard")return c.scoring==="single";
  if(key==="rapidGuard")return c.scoring==="multi";
  return true;
}
const colors=Array.from({length:12},(_,i)=>colorAt([4,0,3,2,5,1][i]??i));
const safe=(v,n)=>Number.isInteger(v)&&v>=0&&v<n;
export function gameSettings(host,tool,options,connected){
  const source=options?.settings??{};
  const fields={
    players:number("Participants",2,1,12),
    kind:choice("Scoring for",tool==="pickup"?"team":"player",{team:"Teams",player:"Players"}),
    usePods:flag("Use connected pods",connected().length>0),
    ...fieldsFor(tool)
  };
  const c={},inputs={},names=[],tones=[];
  const form=element("div","gt-fields"), roster=element("div","gt-roster"),hint=element("p","gt-note");
  function field(key,spec){
    const input=element(spec.values?"select":"input",""),label=element("label","gt-field",spec.label);
    inputs[key]=input;
    const v=source[key];
    if(spec.values){
      for(const [id,name] of Object.entries(spec.values))input.add(new Option(name,id));
      input.value=c[key]=Object.hasOwn(spec.values,v)?v:spec.initial;
    }else if(typeof spec.initial==="boolean"){
      input.type="checkbox";
      input.checked=c[key]=typeof v==="boolean"?v:spec.initial;
    }else{
      Object.assign(input,{type:"number",inputMode:"numeric",min:spec.min,max:spec.max,required:true});
      input.value=c[key]=Number.isInteger(v)&&v>=spec.min&&v<=spec.max?v:spec.initial;
    }
    input.oninput=()=>{
      if(input.checkValidity())c[key]=input.type==="number"?input.valueAsNumber:input.type==="checkbox"?input.checked:input.value;
      update();
    };
    label.append(input);
    form.append(label);
  }
  for(const [key,spec] of Object.entries(fields))field(key,spec);
  for(let i=0;i<12;i++){
    const row=element("div","gt-line"),name=element("input",""),tone=element("select","");
    name.value=typeof source.names?.[i]==="string"?source.names[i].slice(0,32):"";
    name.maxLength=32;
    colors.forEach(({name},j)=>tone.add(new Option(name||"Color "+(j+1),j)));
    tone.value=safe(source.tones?.[i],12)?source.tones[i]:i;
    tone.onchange=()=>tone.style.borderLeft="10px solid "+colors[tone.value].screen;
    tone.onchange();
    names.push(name);tones.push(tone);
    row.append(element("b",""),name,tone);
    roster.append(row);
  }
  const edit=action("Names & colors",()=>{
    roster.hidden=!roster.hidden;
    edit.setAttribute("aria-expanded",String(!roster.hidden));
  });
  roster.hidden=true;
  const header=element("div","gt-line");
  header.append(edit,hint);
  host.replaceChildren(form,header,roster);
  function update(){
    if(tool==="fastest"){
      if(c.series==="average")inputs.limit.value=c.limit="timed";
      inputs.limit.disabled=c.series==="average";
      inputs.places.max=c.players;
      if(c.places>c.players)inputs.places.value=c.places=c.players;
    }
    for(const [key,input] of Object.entries(inputs))input.parentElement.hidden=!shown(key,c);
    const labels=c.usePods?connected():[];
    const connectedCount=Math.min(labels.length,c.players);
    hint.textContent=!c.usePods?"Screen only":!connectedCount?"No pods connected. Use the screen or connect pods before starting.":
      labels.slice(0,c.players).map(l=>"Pod "+l).join(" · ")+(labels.length<c.players?" · Use the screen for the others.":"");
    names.forEach((name,i)=>{
      name.parentElement.hidden=i>=c.players;
      name.parentElement.firstChild.textContent=labels[i]??String(i+1);
      name.placeholder=participantName(i,c.kind);
      name.setAttribute("aria-label",name.placeholder+" name");
      tones[i].setAttribute("aria-label",name.placeholder+" color");
    });
  }
  update();
  function read(){
    for(const input of Object.values(inputs)){
      if(!input.parentElement.hidden && !input.reportValidity())return null;
    }
    const seats=names.slice(0,c.players).map(n=>n.value.trim());
    return {players:c.players,settings:{...c,names:seats,tones:tones.slice(0,c.players).map(t=>Number(t.value))}};
  }
  function config(options){
    const v=options.settings;
    return {...v,seconds:v.timed==="timed"?v.duration*60:0,guard:v.scoring==="multi"?v.rapidGuard:v.singleGuard,
      names:v.names.map((n,i)=>n||participantName(i,v.kind)),colors:v.tones.map(i=>colors[i]),
      labels:v.usePods?connected().slice(0,v.players):[]};
  }
  return {read,config,update};
}
