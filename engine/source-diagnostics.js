import {actions,forms,trainingOptions,trainingPractice,trainingVariant,turnsPractice} from "./source-schema.js?v=100";
import {trainingPlan} from "./training.js?v=100";

const object=v=>v!==null && typeof v==="object" && !Array.isArray(v);
const text=v=>typeof v==="string" && !!v.trim();
const int=Number.isSafeInteger;
const xy=v=>Array.isArray(v) && v.length===2 && v.every(Number.isFinite);
const scalar=v=>text(v)||int(v)||typeof v==="boolean";
const types={scalar,text,int,bool:v=>typeof v==="boolean",xy,endpoint:v=>text(v)||xy(v),
  choice:v=>text(v)||int(v),expr:v=>scalar(v)||Array.isArray(v)&&v.every(scalar)};
const optionKeys=type=>typeof type==="string" && Object.hasOwn(trainingOptions,type)?trainingOptions[type]:[];
const tips={
  "scoreboard.progress":"move this to presentation.progress beside scoreboard",
  "practice.variants[].name":"remove name from the variant. Name its scenarios instead",
  "progress":"use presentation.progress at the root",
  "grading":"use match.grading"
};
export const limit=24;
const short=s=>s.length>240?s.slice(0,237)+"…":s;

// Only inspect safely parsed source. Never patch or run a rejected document.
// A failure in one branch cannot block the checks on its siblings.
export function sourceIssues(d){
  const issues=[];
  if(d?.version!==4)return issues;
  if(!["match","lane"].includes(d.scope))report("scope","choose lane or match");
  const training=Object.hasOwn(d,"training"),shared=d.scope==="match" || d.parallel===true;
  const root={...forms.root,...(training?{training:"training"}:{...forms.rules,parallel:"bool"}),
    ...(d.scope==="match"&&!training?forms.shared:{})};
  let specs=object(d.settings)?d.settings:{};
  function report(path,message){
    if(issues.length<limit)issues.push(short(path)+": "+short(message));
  }
  const unknown=(path,fields)=>report(path,tips[path.replace(/\[\d+\]/g,"[]")] ??
    "unknown or unsupported field. Allowed here: "+Object.keys(fields).join(", "));
  if(training && object(d.training)){
    try{
      const t={type:d.training.type};
      for(const key of optionKeys(t.type))if(Object.hasOwn(d.training,key))t[key]=d.training[key];
      specs=trainingPlan(t).settings;
    }catch{specs=null;} // The engine reports the invalid training selection.
  }
  function setting(value,key,path){
    if(!specs)return;
    if(!Object.hasOwn(specs,key))return report(path,"unknown setting. Check the declared setting IDs");
    const spec=specs[key];
    if(spec?.type==="integer" && int(spec.min) && int(spec.max)){
      if(!int(value)||value<spec.min||value>spec.max)
        report(path,"use an integer from "+spec.min+" to "+spec.max+" (got "+short(JSON.stringify(value))+")");
      else if(training && d.training?.score==="series" && key==="bestOf" && value%2===0)report(path,"use an odd number");
    }else if(spec?.type==="choice" && !spec.options?.some?.(o=>o?.value===value))report(path,"select a listed choice");
    else if(spec?.type==="boolean" && typeof value!=="boolean")report(path,"expected boolean");
    else if(spec?.type==="text" && (typeof value!=="string"||value.length>60))report(path,"use up to 60 characters");
  }
  function fieldsFor(type,v,path){
    switch(type){
      case "root":return root;
      case "practice":return training?(d.training?.turns?turnsPractice:trainingPractice):
        "group" in v ? {group:"group",maxPlayers:"!int"}:forms.practice;
      case "variant":return training?trainingVariant:forms.variant;
      case "training":{
        const fields={type:"!text",defaults:"values"};
        if(v.type==="signals" && !("mode" in v))report(path+".mode","choose intervals, colors or starts");
        if(v.type==="count" && !("unit" in v))report(path+".unit","choose laps, trips, legs or reps");
        for(const key of optionKeys(v.type))fields[key]=forms.training[key];
        return fields;
      }
      case "board":return shared?forms.matchBoard:forms.laneBoard;
      case "state":return shared?("cue" in v?forms.cueState:forms.matchState):("draw" in v?forms.laneState:forms.pause);
      case "draw":return shared && "range" in v?forms.rangeDraw:forms.draw;
      case "delay":return forms.range;
      case "on":return "undoCall" in v?forms.undo:forms.on;
      case "memory":return v.type==="integer"?forms.integerMemory:v.type==="pod"?forms.podMemory:forms.listMemory;
      case "setting":{
        if(v.type==="choice")return forms.choiceSetting;
        if(v.type==="boolean")return forms.booleanSetting;
        if(v.unit==="ms")return forms.msSetting;
        if(v.unit==="s")return forms.integerSetting;
        const {pace,...keys}=forms.integerSetting;
        return keys;
      }
      case "action":{
        const op=Object.keys(actions).find(k=>Object.hasOwn(v,k));
        if(!op){report(path,"choose one action: "+Object.keys(actions).join(", "));return;}
        if(op==="arm" && ("key" in v)===("pickFrom" in v))report(path,"choose exactly one of key or pickFrom");
        return forms[op];
      }
      default:return forms[type];
    }
  }
  // Maps with IDs supplied by the drill still have closed references. Use
  // each variant's own court, reporting paths against the submitted document.
  function references(path,court){
    const local=path.replace(/^practice\.variants\[\d+\]\./,"");
    const keys=map=>object(map)?Object.keys(map):null;
    if(local==="initialOwners")return keys(court.zones??d.zones);
    if(local==="presentation.sounds")return keys(d.states);
    if(local==="scoreboard.labels")return Array.isArray(d.scoreboard?.show)?d.scoreboard.show:null;
    if(local==="illustration.lights" || local.endsWith(".expect.colors"))return keys(court.layout?.positions);
    if(local.endsWith(".move"))return keys(court.layout?.markers??{});
    if(local.endsWith(".expect.extra"))return keys(d.scoreboard?.extra??{});
    if(local==="scoreboard.multipliers" || /\.expect\.(points|heldMs)$/.test(local))return keys(court.rows);
    if(local.endsWith(".update"))return keys(court.memory??d.memory);
    if(local.endsWith(".expect.lanes") || local==="rows" && d.scope==="lane")
      return Array.isArray(court.lanes)?court.lanes.map(l=>l?.id).filter(text):null;
    return null;
  }
  function walk(v,type,path,court=d){
    if(issues.length===limit)return;
    if(type.startsWith("!"))type=type.slice(1);
    if(type==="variant")court=v;
    if(type==="delay" && (text(v)||int(v)))return;
    if(Object.hasOwn(types,type)){
      if(!types[type](v)){
        const reason=path.startsWith("controls.") ?
          'expected a plain text label. Put when on the coach event in states.<id>.on[]' :
          "expected "+type;
        report(path,reason);
      }
      return;
    }
    if(type.startsWith("[")){
      if(!Array.isArray(v))return report(path,"expected a list");
      v.forEach((item,i)=>walk(item,type.slice(1,-1),path+"["+i+"]",court));
      return;
    }
    if(!object(v))return report(path,"expected an object");
    if(type.startsWith("{") || type==="values"){
      const allowed=references(path,court);
      for(const [key,value] of Object.entries(v)){
        const location=path+"."+key;
        if(type==="values")setting(value,key,location);
        else{
          if(allowed && !allowed.includes(key))report(location,"unknown reference. Check the IDs for this layout");
          walk(value,type.slice(1,-1),location,court);
        }
      }
      return;
    }
    const fields=fieldsFor(type,v,path);
    if(!fields)return;
    for(const [key,value] of Object.entries(v)){
      const location=path?path+"."+key:key;
      if(!Object.hasOwn(fields,key))unknown(location,fields);
      else walk(value,fields[key],location,court);
    }
    for(const [key,kind] of Object.entries(fields)){
      if(kind.startsWith("!") && !Object.hasOwn(v,key))report(path?path+"."+key:key,"missing required field");
    }
    if(type==="scenario" && v.demo && Array.isArray(v.steps)){
      v.steps.forEach((step,i)=>{
        if(object(step) && !("caption" in step))report(path+".steps["+i+"].caption","give each demonstration step a caption");
      });
    }
    if(type==="setting"){
      if(v.type==="integer" && int(v.default))setting(v.default,path.slice("settings.".length),path+".default");
      if(v.type==="integer" && int(v.min) && int(v.max) && v.min>v.max)report(path+".max","must be at least min");
      if(!["integer","boolean","choice"].includes(v.type))report(path+".type","use integer, boolean or choice");
    }
    if(type==="memory" && !["pod","integer","pods","colors"].includes(v.type))report(path+".type","use pod, integer, pods or colors");
    if(type==="marker" && !["ball","equipment"].includes(v.kind) && !("face" in v))report(path+".face","give this marker a facing direction");
  }
  walk(d,"root","");
  return issues;
}

export function repairError(messages){
  const items=messages.slice(0,limit).map(message=>message.length>500?message.slice(0,497)+"…":message);
  const title=items.length===limit?"First "+limit+" issues":items.length+" issues to fix together";
  const error=new Error(title+"\n"+items.map((m,i)=>(i+1)+". "+m).join("\n"));
  error.issues=items;
  return error;
}
