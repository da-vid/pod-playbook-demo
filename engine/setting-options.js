import {check,fields,id,label,list} from "./checks.js?v=23";

export function visibleSetting({when},values){
  return !when || ("eq" in when ? values[when.key]===when.eq : values[when.key]>when.gt);
}
export function checkVisibility(specs,key){
  const {when}=specs[key],path="settings."+key+".when";
  fields(when,path,["key","eq","gt"]);
  const s=specs[when.key];
  check(typeof when.key==="string" && Object.hasOwn(specs,when.key) && s && !s.when && key!==when.key,path,"reference a different, unconditional setting");
  check(("eq" in when)!==("gt" in when),path,"use either eq or gt");
  const v=when.eq??when.gt;
  check(s.type==="integer" ? Number.isInteger(v) && v>=s.min && v<=s.max :
    "eq" in when && (s.type==="boolean" ? typeof v==="boolean" : s.type==="choice" && s.options?.some?.(x=>x?.value===v)),
    path,"compare an allowed value");
}
export function checkChoice(s,path,value){
  fields(s,path,["type","label","options","default","when"]);
  list(s.options,path+".options",20);
  const seen=new Set();
  for(const opt of s.options){
    fields(opt,path+".options",["value","label"]);
    id(opt.value,path+".options.value");
    label(opt.label,path+".options.label");
    check(!seen.has(opt.value),path,"use distinct options");
    seen.add(opt.value);
  }
  check(seen.size>=2 && seen.has(s.default) && seen.has(value),path,"select one of "+[...seen].join(", "));
}
export function quickProblem(s){
  if(s.timeoutMs!==0 && s.timeoutMs<500)return "Set the target timer to at least 0.5 seconds or turn it off.";
  if(s.mode==="focus" && s.targetColor===s.avoidColor)return "Pick different target and distractor colors.";
  if(s.mode==="homeBase" && s.targetColor===s.homeColor)return "Pick different target and home colors.";
}
export const patterns={random:"Random",homeBase:"Home Base",focus:"Focus",sequence:"Sequence"};

// Continuous hides the restart selector. Only a solo blue home doubles as a starter.
export function quickBlueStart(s,laneCount){
  return s.goalType==="continuous"
    ? s.mode==="homeBase" && s.homeColor==="blue" && laneCount===1
    : s.restart==="blue";
}
