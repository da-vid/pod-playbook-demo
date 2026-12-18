// Durations are presentation time. No timers, scoring or hardware in this module.
export const palette = Object.freeze({
  target:"#00FF00", avoid:"#FF0000", attention:"#FFBF00",
  instruction:"#0000FF", special:"#A000A0", emphasis:"#FFFFFF",
});
export function lightColor(value, overrides) {
  return typeof value==="string" && Object.hasOwn(palette,value) ? overrides?.[value] ?? palette[value] : value;
}

export const cueNames = Object.freeze({
  readySetGo:"Ready, Set, Go", chase:"Runway chase", correct:"Correct tap", wrong:"Wrong tap",
  timeout:"Too late", streak:"Hot streak", bonus:"Bonus unlocked", urgency:"Time running out",
  round:"Round complete", break:"Intermission", victory:"Victory lap", defeat:"Defeat",
  tie:"Tie game", best:"Personal best", finish:"Drill complete",
});

export function cueFrames(name,pods,{positions,focus=pods[0],colors}={}) {
  const {target,avoid,attention,instruction,special,emphasis}={...palette,...colors};
  const frame=(ms,paint)=>({ms,colors:new Map(pods.map(pod=>[pod,typeof paint==="function" ? paint(pod) : paint]))});
  const beats=(...pairs)=>pairs.map(([ms,color])=>frame(ms,color));
  // Players in parallel rows see the same sweep. Missing geometry gives
  // synchronized color changes even on a single pod.
  const xs=pods.map(p=>positions?.[p]?.[0]);
  const columns=xs.every(Number.isFinite) ? [...new Set(xs)].sort((a,b)=>a-b) : [];
  function sweep(ms,head,trail) {
    if (columns.length<2) return beats([ms/2,head],[ms/2,trail]);
    return columns.map(x=>frame(ms/columns.length,p=>positions[p][0]===x ? head : trail));
  }
  switch (name) {
    case "readySetGo": return [
      frame(280,attention),...sweep(720,emphasis,attention),
      ...beats([340,emphasis],[160,null],[320,attention],[180,null],[320,attention],[180,null],[300,emphasis],[200,null]),
    ];
    case "chase": return [...sweep(1100,emphasis,instruction),...sweep(1100,special,instruction).reverse()];
    case "correct": return beats([70,null],[230,target]);
    case "wrong": return beats([70,null],[230,p=>p===focus ? avoid : null]);
    case "timeout": return beats([200,avoid],[200,null],[200,avoid],[200,null]);
    case "streak": return [...sweep(900,emphasis,target),frame(380,target)];
    case "bonus": return [...sweep(960,special,instruction),...beats([250,emphasis],[520,special])];
    case "urgency": return [610,470,340,230].flatMap(ms=>beats([ms,attention],[160,null]));
    case "round": return beats([300,emphasis],[350,instruction],[300,emphasis],[550,instruction]);
    case "break": return [...sweep(1500,instruction,null),...sweep(1500,instruction,null).reverse()];
    case "victory": return [...sweep(960,emphasis,target),...sweep(960,special,target).reverse(),frame(550,target)];
    case "defeat": return [...sweep(1100,avoid,null).reverse(),frame(400,avoid)];
    case "tie": return beats([230,emphasis],[170,null],[350,special]);
    case "best": return [...sweep(1050,attention,special),...beats([300,emphasis],[400,special],[550,target])];
    case "finish": return beats([230,emphasis],[170,null],[350,instruction]);
    default: throw new Error("Unknown visual cue");
  }
}

export function sampleCue(frames,age) {
  let end=0;
  for (const frame of frames) {
    end+=frame.ms;
    if (age<end) return {colors:frame.colors,nextMs:end-age};
  }
  return {colors:new Map(),nextMs:Infinity};
}
