import {rangeValue} from "./random-draw.js?v=100";
import {check} from "./checks.js";

// Each step schedules a single logical deadline. All visible pods share
// that cue and the same instruction, including a gap for repeated colors.
const colors={green:"target",blue:"instruction",yellow:"attention",purple:"special",red:"avoid"};
export function signalStep(mode,opts,l,at,choose){
  let {step="first",index=0}=l;
  const cue=(next,delay,color,message,sound)=>{
    l.step=next;
    l.index=index;
    l.due=at+delay;
    return {color,message,sound};
  };
  if(mode==="intervals"){
    if(step==="warn")return cue(l.working?"rest":"work",1000,"attention",l.working?"Finish this set":"Get ready");
    l.working=step!=="rest";
    if(!l.working && index===opts.cycles)return {done:true};
    if(l.working)index++;
    const duration=l.working?opts.workMs:opts.restMs;
    l.until=at+duration;
    return l.working?cue("warn",duration-1000,"target","Work","go"):cue("warn",duration-1000,"instruction","Rest","reset");
  }
  if(mode==="starts"){
    if(step==="go")return cue("reset",1000,"target","Go!","go");
    if(step==="reset"){
      if(index===opts.calls)return {done:true};
      return cue("wait",opts.manual?Infinity:opts.resetMs,"instruction",opts.manual?"Wait for the coach":"Reset","reset");
    }
    index++;
    return cue("go",rangeValue({range:[Math.ceil(opts.waitMs/2),opts.waitMs]},choose),"attention","Get set");
  }
  if(step==="gap")return cue("pick",200,null,"");
  if(index===opts.calls)return {done:true};
  index++;
  const eligible=Object.keys(colors).filter(k=>opts[k]>0);
  const key=choose({eligible:[...eligible],weights:eligible.map(k=>opts[k])});
  check(eligible.includes(key),"colors","choose an enabled color");
  return cue("gap",opts.intervalMs-200,colors[key],opts[key+"Text"].trim() || key,"release");
}
