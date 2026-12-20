import { palette, cueFrames } from "./classic-cues.js?v=35";
import { compose } from "./audition-cues.js?v=35";
import { dim, pathFor } from "./light-patterns.js";

export { palette, lightColor, cueNames, cueFrames, sampleCue } from "./classic-cues.js?v=35";

// Semantic names remain valid for saved drills. The gallery can still play
// the original scores, while new drills can request the specific motion.
const defaults=Object.freeze({
  chase:"comet", timeout:"lost", streak:"onFire", bonus:"jackpot", urgency:"pressure",
  round:"reset", break:"farewell", victory:"rainbow", defeat:"powerDown",
  tie:"deadEven", best:"rainbow", finish:"curtain",
});
const variants=["comet","bounce","collision","ripple","rainbow","jackpot","purpleBurst",
  "onFire","lost","miss","pressure","reset","powerDown","deadEven","curtain","farewell"];
export const breakCues=Object.freeze([...Object.keys(defaults),...variants]);
const duration=frames=>frames.reduce((sum,f)=>sum+f.ms,0);

export function breakMinimum(name,pods,positions) {
  // Keep the original minimum for each established semantic name.
  return duration(Object.hasOwn(defaults,name) ? cueFrames(name,pods) : compose(name,pods,{positions}));
}

function fit(frames,budget) {
  const total=duration(frames);
  if (total<=budget) return frames;
  // Preserve enough time to see short accents. Use absolute boundaries
  // so rounding cannot push a final frame into the next instruction.
  const floor=Math.min(60,Math.floor(budget/frames.length));
  const scale=(budget-floor*frames.length)/(total-floor*frames.length);
  let end=0;
  return frames.map(({colors,ms})=>{
    const start=Math.round(end);
    end+=floor+(ms-floor)*scale;
    return {colors,ms:Math.round(end)-start};
  });
}

export const FINISH_MS=750;
export function finale(pods,{positions,colors,winners,tie}={}) {
  const options={positions,colors};
  if (tie) return fit(compose("deadEven",pods,options),FINISH_MS);
  const {attention,emphasis,instruction,special,target,avoid}={...palette,...colors};
  const spatial=pods.length>1 && pods.every(p=>positions?.[p]);
  const path=pathFor(pods,spatial ? positions : null);
  const frames=[];
  const beat=(ms,paint)=>frames.push({ms,colors:new Map(pods.map(p=>[p,paint(p)]))});
  if (!winners?.length) {
    // Short Curtain call. With no geometry use a synchronized farewell.
    beat(150,()=>emphasis);
    for (let i=0;i<3;i++) beat(140,p=>!spatial || path.indexOf(p)*3/path.length<i+1 ? instruction : null);
    beat(180,()=>null);
  } else {
    // Three readable runway beats and a green hold. Only separately
    // assigned losers power down. A shared court celebrates together.
    const order=path.filter(p=>winners.includes(p));
    const spectrum=[special,instruction,attention];
    for (let i=0;i<3;i++) beat(140,p=>winners.includes(p)
      ? spectrum[(i+(spatial ? order.indexOf(p) : 0))%3]
      : dim(avoid,[.65,.12,0][i]));
    beat(330,p=>winners.includes(p) ? target : null);
  }
  return frames;
}

export function matchCue({phase,definition,lanes,leaders=[],state,notice,intermission,series,goalMet}) {
  const cue=phase==="play" && definition.scope==="match" && definition.states[state]?.cue;
  if (!cue && !(phase==="play" && notice) && phase!=="countdown" && phase!=="finish") return null;
  const pods=lanes.flatMap(l=>l.retired?[]:l.pods);
  const options={positions:definition.layout.positions,colors:definition.match.palette};
  if (cue) {
    const budget=definition.states[state].after[0].ms;
    return fit(compose(defaults[cue] ?? cue,pods,options),budget);
  }
  if (phase==="play") return compose(notice,pods,options);
  if (phase==="countdown") {
    const frames=compose("gridStart",pods,options);
    // A staggered start only launches the first group. A delayed lane
    // stays on its dim wait signal through the entire common countdown.
    for(const lane of lanes)if(lane.delayed){
      for(const frame of frames)for(const pod of lane.pods)frame.colors.set(pod,dim(palette.instruction,.02));
    }
    return frames;
  }
  if(typeof goalMet==="boolean" && !series)return fit(compose(goalMet ? "rainbow" : "powerDown",pods,options),FINISH_MS);
  const ranked=!intermission && definition.match.after==="podium" && leaders.length>0;
  const winners=ranked ? !series && definition.scope==="lane" ? lanes.find(l=>l.id===leaders[0])?.pods : pods : null;
  return finale(pods,{...options,winners,tie:ranked && leaders.length>1});
}
