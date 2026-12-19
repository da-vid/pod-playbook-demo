import { cueFrames, cueNames, palette } from "./classic-cues.js?v=35";
import { COUNTDOWN_HOLD, fadeLevel, dim, mix, patterns } from "./light-patterns.js";

// Experimental scores stay outside the drill validator. The first edition
// remains selectable and follows the production cue definitions exactly.
const fades={
  liveFade:{},
  earlyFall:{power:4},
  lowPeak:{peak:.35},
  liveCountdown:{hold:COUNTDOWN_HOLD,floor:.025},
  shortHold:{hold:.1,floor:.025},
  lowCountdown:{hold:.1,peak:.35,floor:.025,power:3.5}
};
const families={
  Dimming:[
    ["liveFade","Live fade","Bank or Bust. Full green falls immediately with the current 2.5 curve."],
    ["earlyFall","Earlier drop","Full brightness with a steeper curve. Look for a difference in the first second."],
    ["lowPeak","Lower peak","Start at 35% and keep the live fade curve."],
    ["liveCountdown","Live countdown","Hold full brightness for 40%, then fade to a visible floor."],
    ["shortHold","Short hold","Same countdown curve with only 10% at full brightness."],
    ["lowCountdown","Lower and earlier","35% peak, 10% hold and a 3.5 curve. Check visibility at a distance."]],
  Countdown:[
    ["gridStart","Racing grid","Yellow builds one position at a time. Two stronger beats, silence, then the first green target."],
    ["pincerStart","Closing grid","Two fronts charge inward before the final starting beats."],
    ["charge","Powering up","Three rising surges gather into white. Release on green."],
    ["classic","Three-beat classic","Three measured marks leave a clear gap before Go."],["readySetGo"]],
  Motion:[
    ["comet","Electric comet","A white head pulls a diminishing blue and violet tail around the course."],
    ["bounce","Bumper bounce","A traveling light ricochets off both ends, picking up speed."],
    ["collision","Collision","Blue and purple close in, collide in white and throw a wave back out."],
    ["explosion","Supernova","A violet spark expands from the middle, followed by a wider ring of white."],
    ["ripple","Echo ripple","The selected pod sends out a blue wave and a softer echo."],["chase"]],
  Victory:[
    ["stadium","Stadium celebration","The field erupts in white. Green expands across the winners, then a comet leads the parade."],
    ["fireworks","Fireworks","Three staggered blooms burst from different positions. A white finale lands on green."],
    ["rainbow","Rainbow runway","A full spectrum races out and back, accelerates and collapses into white."],["victory"]],
  Bonus:[
    ["jackpot","Jackpot","Scattered purple sparks become a color chase. White announces a double purple payoff."],
    ["purpleBurst","Purple explosion","A violet ring breaks through a white center and fills the court."],
    ["sparkles","Lucky stars","Irregular pinball pops settle into a field of purple."],["bonus"]],
  Streak:[
    ["onFire","On fire","Green accumulates. Two increasingly fast white comets race over it."],
    ["blaze","Overdrive","A mirrored ignition launches three bright runs, each faster than the last."],["streak"]],
  Correct:[
    ["impact","White-green impact","Equal beats of white and green mark contact on the focal pod."],
    ["greenHit","Green impact","One clean green mark on the tapped pod."],
    ["laneHit","Lane acknowledgment","A synchronized green response on the entire selected lane."],["correct"]],
  Wrong:[
    ["doubleRed","Double rejection","Two quick red knocks separated by darkness on the focal pod."],
    ["reject","Red impact","A single emphatic red stamp on the offending pod."],
    ["echoRed","Red echo","A strong first red beat trails off into a softer second one."],["wrong"]],
  Timeout:[
    ["lost","Opportunity lost","Yellow slips away one pod at a time. A red beat closes the window."],
    ["miss","Short miss","Hold yellow just long enough to register, then close with a shorter red beat."],["timeout"]],
  Urgency:[["pressure","Countdown pressure","Yellow beats tighten and heat up to a decisive red stop."],["urgency"]],
  Round:[["reset","Reset","A white punctuation mark, an expanding blue field and a quiet rest."],["round"],["break"]],
  Defeat:[
    ["powerDown","Power down","Red drains away. The last pod gives a faint parting beat."],
    ["reverseDrain","Reverse drain","The lights collapse in reverse order, slowing to a stop."],
    ["heart","Fading heartbeat","Double knocks grow softer and further apart."],["defeat"]],
  Tie:[
    ["photoFinish","Photo finish","Two white comets cross the line together in parallel rows. The field freezes in blue and white."],
    ["deadEven","Dead even","Two identical blue beats, each capped in white. Everyone finishes together."],
    ["standoff","Standoff","Rival colors trade sides, meet in white and share a purple finish."],["tie"]],
  Record:[["record","Record broken","Gold rises, white races through it and sparks crown a new best."],["best"]],
  Finish:[
    ["curtain","Curtain call","A white acknowledgment and a rolling blue wave exit into darkness."],
    ["closing","Closing sweep","Blue and white make a final pass in opposite directions."],
    ["farewell","Synchronized farewell","Two broad blue chords fade in deliberate steps to black."],["finish"]],
};
// The shared audition shortlist is independent of each browser's private stars.
const shortlist=new Set([
  "gridStart","comet","bounce","collision","ripple","rainbow","jackpot","purpleBurst",
  "onFire","impact","echoRed","lost","miss","pressure","reset","powerDown","deadEven","curtain","farewell",
]);
export const gallery=Object.entries(families).flatMap(([event,items])=>items.map(([id,title,description])=>({
  id,event,title:title ?? cueNames[id],original:!title,shortlisted:shortlist.has(id),
  description:description ?? "First edition · Compare the original timing and colors with the new candidates.",
})));

export function compose(id,pods,{positions,layout,focus=pods[0],winners=pods,colors}={}) {
  const event=gallery.find(item=>item.id===id)?.event;
  const chosen=event==="Victory" ? pods.filter(p=>winners.includes(p)) : pods;
  const team=chosen.length ? chosen : pods;
  const {target:g,avoid:r,attention:y,instruction:b,special:v,emphasis:w}={...palette,...colors};
  const rainbow=[r,mix(r,y,.35),y,g,b,v];
  const {frames,spatial,path,order,mirror,fromStart,burst,ripple,beat,rhythm,fill,run,spectrum,sparkle}=patterns(team,positions,layout);
  const reverse=[...order].reverse();
  const contact=color=>p=>p===focus ? color : null;
  const comet=(groups,ms,ground)=>run(groups,ms,w,ground,[dim(b,.7),dim(v,.22),dim(v,.04)]);
  const charge=(color,ms)=>rhythm([ms*.4,dim(color,.045)],[ms*.33,dim(color,.26)],[ms*.27,color]);
  const fall=(color,ms)=>rhythm([ms*.35,color],[ms*.3,dim(color,.21)],[ms*.35,dim(color,.025)]);
  function exchange(ms,a,c) {
    beat(ms,(p,i)=>!spatial || i%2===0 ? a : c);
    beat(ms,(p,i)=>!spatial || i%2===0 ? c : a);
  }
  function streak(ms,back) {
    if (spatial) run(back ? reverse : order,ms,w,dim(g,.24),[g,dim(g,.6)]);
    else rhythm([ms*.3,w],[ms*.7,g]);
  }
  function bloom(origin,color,echo) {
    if (!spatial) return rhythm([230,color],[170,dim(color,.12)],[300,echo],[150,dim(echo,.06)]);
    const rings=ripple(origin);
    const step=Math.round(900/(rings.length+1));
    for(let i=0;i<=rings.length;i++) beat(step,p=>{
      const radius=rings.findIndex(group=>group.includes(p));
      if (radius===i) return i ? color : w;
      if (radius===i-1) return dim(color,.18);
      return p===echo ? dim(v,.5) : null;
    });
  }
  if(Object.hasOwn(fades,id)){
    // Cap combined writes near the live budget on large kits.
    const count=Math.floor(3000/Math.max(60,30*pods.length));
    for(let i=0;i<count;i++){
      const ms=Math.round((i+1)*3000/count)-Math.round(i*3000/count);
      beat(ms,dim(g,fadeLevel(i/count,fades[id])));
    }
    return frames;
  }
  if (Object.hasOwn(cueNames,id)) frames.push(...cueFrames(id,team,{positions,focus,colors}));
  else switch (id) {
    case "gridStart": case "pincerStart":
      beat(220);
      if (spatial) fill(id==="gridStart" ? order : mirror,1080,dim(y,.65));
      else if (id==="gridStart") charge(y,1080);
      else rhythm([460,dim(y,.15)],[220,dim(y,.04)],[400,dim(y,.7)]);
      rhythm([350,y],[230],[250,dim(y,.62)],[220],[390,y],[260]);
      break;
    case "charge":
      rhythm([320,dim(y,.03)],[470,dim(y,.22)],[260,dim(y,.05)],[370,dim(y,.56)],
        [200,dim(y,.08)],[290,y],[210,dim(w,.14)],[180,dim(w,.45)],[380,w],[320]);
      break;
    case "classic": rhythm([460,dim(y,.28)],[540],[510,dim(y,.6)],[490],[640,y],[360]); break;
    case "comet":
      if (spatial) {
        comet(order,1200,null);
        for (const i of [1,2,3]) beat(170,(p,j)=>[b,dim(v,.22),dim(v,.04)][path.length-j+i-2] ?? null);
      } else rhythm([320,w],[310,b],[430,dim(b,.27)],[520,dim(v,.085)],[360,dim(v,.02)]);
      break;
    case "bounce":
      if (spatial) {
        run(order,1100,b,null);run(reverse,880,v,null);run(order,690,y,null);
      } else rhythm([510,b],[190,dim(b,.08)],[430,v],[150,dim(v,.1)],[340,y],[260,w]);
      break;
    case "photoFinish": {
      // Race only matched pairs. On an uneven or unknown floor nobody trails.
      if (spatial && team.length>=4 && team.length%2===0 && ["rows","grid"].includes(layout)) {
        const axis=layout==="rows" ? 0 : 1;
        const pairs=Array.from({length:team.length/2},(_,i)=>team.filter(p=>positions[p][axis]===i));
        comet(pairs,780,null);
      } else charge(b,780);
      rhythm([180,w],[540,dim(b,.5)],[210,w]);
      break;
    }
    case "deadEven":
      for (let i=0;i<2;i++) rhythm([300,b],[150,w],[210]);
      break;
    case "collision": case "standoff":
      if (id==="standoff") { exchange(390,b,v);exchange(310,b,v); }
      if (spatial) {
        for (const pair of mirror) beat(1050/mirror.length,p=>pair.includes(p) ? (fromStart(p) ? b : v) : null);
      } else { exchange(350,b,v); beat(300,dim(v,.12)); }
      rhythm([160],[320,w]);
      if (id==="collision") {
        if (spatial) run([...mirror].reverse(),850,y,null,[dim(r,.32)]);
        else fall(y,850);
      } else beat(710,v);
      break;
    case "explosion": case "purpleBurst": case "ripple": {
      const wave=id==="ripple" ? ripple(focus) : burst;
      const color=id==="ripple" ? b : v;
      if (spatial) {
        run(wave,860,color,null,[dim(color,.17)]);
        beat(180);
        run(wave,1050,id==="ripple" ? dim(b,.6) : w,null,[dim(color,.4)]);
      } else { charge(color,800); rhythm([210,w],[220]);fall(color,820); }
      if (id==="purpleBurst") beat(610,v);
      break;
    }
    case "onFire": case "blaze":
      if (spatial) fill(id==="blaze" ? mirror : order,780,g); else charge(g,780);
      streak(970,false);streak(740,true);
      if (id==="blaze") streak(600,false);
      beat(490,g);break;
    case "impact": rhythm([150,contact(w)],[150,contact(g)]);break;
    case "greenHit": beat(220,contact(g));break;
    case "laneHit": beat(280,g);break;
    case "reject": beat(270,contact(r));break;
    case "doubleRed": rhythm([105,contact(r)],[90],[105,contact(r)]);break;
    case "echoRed": rhythm([140,contact(r)],[70],[90,contact(dim(r,.16))]);break;
    case "lost":
      beat(320,y);
      if(spatial) fill(order,980,null,y); else fall(y,980);
      rhythm([230],[340,r],[180]);break;
    case "miss": rhythm([180,y],[110,r]);break;
    case "jackpot": case "sparkles":
      if (spatial) sparkle([330,275,235,190,165,145,130,115],[v,dim(v,.55),w,v],dim(v,.04));
      else rhythm([390,dim(v,.16)],[290,v],[250,dim(v,.08)],[200,w],[340,v]);
      if (id==="jackpot") {
        if (spatial) spectrum(1080,rainbow); else rhythm([300,b],[320,y],[350,v]);
        rhythm([360,w],[180],[275,v],[220]);
      }
      beat(740,v);break;
    case "pressure":
      for (const [ms,color] of [[820,y],[700,y],[590,mix(y,r,.5)],[490,mix(y,r,.75)],[430,r]]) {
        rhythm([ms*.57,color],[ms*.43,null]);
      }
      beat(340,r);break;
    case "reset": case "curtain":
      rhythm([320,w],[200]);
      if (spatial) {
        fill(id==="reset" ? burst : order,950,b);
        beat(id==="reset" ? 230 : 490,b);
        fill(id==="reset" ? reverse : order,1080,null,b);
      } else { charge(b,970);fall(b,1160); }
      beat(id==="reset" ? 390 : 620);break;
    case "stadium":
      rhythm([320,w],[170]);
      if (spatial) { fill(burst,930,g);streak(1000,false);spectrum(1320,rainbow); }
      else { charge(g,950);rhythm([310,w],[470,g],[420,b],[380,v],[460,y]); }
      rhythm([210,w],[870,g]);break;
    case "fireworks": {
      const origins=[path[0],path.at(-1),path[Math.floor(path.length/2)]];
      for (const [i,color] of [v,y,b].entries()) {
        bloom(origins[i],color,spatial ? origins[(i+1)%3] : [b,v,y][i]);
        beat(150);
      }
      if (spatial) fill(burst,940,w); else charge(w,940);
      rhythm([230,w],[850,g]);break;
    }
    case "rainbow":
      if (spatial) {
        spectrum(1350,rainbow);spectrum(1100,rainbow,true);spectrum(800,rainbow);
        fill(mirror,750,w,v);
      } else { for (const color of rainbow) beat(390,color); charge(w,820); }
      rhythm([310,w],[890,g]);break;
    case "powerDown": case "reverseDrain": {
      const route=id==="powerDown" ? path : [...path].reverse();
      beat(410,r);
      if (spatial) route.forEach((pod,i)=>beat(160+55*i,p=>route.indexOf(p)>i ? dim(r,1-.12*i) : null));
      else { fall(r,id==="powerDown" ? 1320 : 1800);beat(280); }
      rhythm([240,spatial ? p=>p===route.at(-1) ? dim(r,.08) : null : dim(r,.08)],[490]);break;
    }
    case "heart":
      for(const [gain,rest] of [[1,360],[.32,510],[.07,740]]) rhythm([160,dim(r,gain)],[140],[200,dim(r,gain*.65)],[rest]);
      break;
    case "record":
      if (spatial) {
        fill(order,1010,y);run(reverse,990,w,y,[dim(y,.32)]);
        sparkle([280,240,185,155,125,115],[w,y],dim(y,.12));
      } else { charge(y,1130); exchange(440,w,y); exchange(300,w,y); }
      rhythm([360,w],[210],[370,y],[240,w],[650,y]);break;
    case "closing":
      if (spatial) {run(order,1250,b,null,[dim(b,.24)]);run(reverse,1250,w,null,[dim(b,.3)]);}
      else {charge(b,1050);fall(w,1140);}
      beat(350);break;
    case "farewell": rhythm([420,b],[340,dim(b,.12)],[530,b]);fall(b,1150);beat(350);break;
    default: throw new Error("Unknown audition");
  }
  if (event==="Victory" && team.length!==pods.length) {
    // Give the other participants one soft acknowledgment, then cede the field.
    for(const [i,frame] of frames.entries()) {
      frame.colors=new Map(pods.map(p=>[p,frame.colors.has(p) ? frame.colors.get(p) : i===0 ? dim(b,.15) : null]));
    }
  }
  return frames;
}
