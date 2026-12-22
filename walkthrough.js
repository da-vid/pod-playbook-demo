import { runScenarios } from "./engine/scenarios.js?v=100";
import { pulsePeriod, screenBrightness } from "./engine/feedback.js?v=79";
import { position } from "./playbook-map.js?v=100";

export function playback(count,draw) {
  let index=0;
  function seek(next) {
    index=Math.min(count-1,Math.max(0,next));
    draw(index);
  }
  return {seek,back:()=>seek(index-1),next:()=>seek((index+1)%count)};
}

export function demoScores(view,names={}) {
  if(view.rows[0]?.practiceReps!==undefined)return [{name:"Reps",value:view.rows[0].practiceReps}];
  const scores=view.rows.filter(row=>row.points!==undefined || row.heldMs!==undefined).map(row=>
    row.heldMs!==undefined ? {name:row.name,value:(row.heldMs/1000).toFixed(1),unit:"s"} : ({
    name:row.multiplier>1 ? row.name+" ×"+row.multiplier : row.name, value:row.points, unit:view.labels?.points ?? (Math.abs(row.points)===1 ? "pt" : "pts"),
  }));
  for (const [name,value] of Object.entries(view.extra ?? {})) {
    scores.push({name,value:Object.hasOwn(names,value) ? names[value] : value});
  }
  return scores;
}

function scoreBadge({name,value,unit}) {
  const entry=document.createElement("span");
  const badge=document.createElement("strong");
  badge.textContent=value;
  if (unit) {
    const label=document.createElement("small");
    label.textContent=unit;
    badge.append(" ",label);
  }
  entry.append(name+" ",badge);
  return entry;
}

// Size the slot for every frame at its actual width, including after rotation.
function reserveSpace(current,layouts) {
  const samples=layouts.map(contents=>{
    const sample=document.createElement("p");
    sample.className=current.className;
    sample.setAttribute("aria-hidden","true");
    sample.append(...contents);
    return sample;
  });
  current.parentElement.replaceChildren(current,...samples);
}

// Keep the old lights, score and caption visible until all moving markers arrive.
// Seeking, closing or rebinding the map supersedes any pending result.
export function moveMarkers(markers,positions,layout,animate,commit) {
  const moves=[];
  for (const [id,node] of markers) {
    const before={left:node.style.left,top:node.style.top};
    position(node,positions[id],layout);
    const after={left:node.style.left,top:node.style.top};
    if (animate && (before.left!==after.left || before.top!==after.top)) {
      moves.push(node.animate([before,after],{duration:850,easing:"ease-in-out"}));
    }
  }
  let active=true;
  if (!moves.length) commit();
  else Promise.allSettled(moves.map(m=>m.finished)).then(()=>{ if (active) commit(); });
  return ()=>{ active=false; for (const m of moves) m.cancel(); };
}

// Paint prechecked engine snapshots. Only a reader action advances the story.
export function walkthrough($) {
  let player, map, definition, demos, cancelMove;
  const host=$("detail-map");
  const rhythms=[];
  function stopRhythms(){
    for(const animation of rhythms)animation.cancel();
    rhythms.length=0;
  }
  const close=()=>{
    cancelMove?.();
    stopRhythms();
    player=null;
    $("story").hidden=true;
    $("stories").hidden=true;
    $("step-count").textContent="";
    host.classList.remove("pb-playing");
    if (!map) return;
    for (const [id,node] of map.markers) position(node,definition.layout.markers[id].at,definition.layout);
    for (const node of map.nodes.values()) node.style.removeProperty("--game");
  };
  function start() {
    close();
    const selected=$("stories").selectedIndex;
    const {frames}=demos[selected];
    const {steps}=definition.scenarios.filter(s=>s.demo)[selected];
    const scores=frames.map(frame=>demoScores(frame.view,definition.rows));
    const scoreLayouts=new Map(scores.map(rows=>[JSON.stringify(rows),rows]));
    reserveSpace($("demo-score"),[...scoreLayouts.values()].map(rows=>rows.map(scoreBadge)));
    reserveSpace($("caption"),[...new Set(frames.map(frame=>frame.caption))].map(caption=>[caption]));
    $("story").hidden=false;
    $("stories").hidden=demos.length<2;
    host.classList.add("pb-playing");
    let previous=-1;
    player=playback(frames.length,index=>{
      const frame=frames[index];
      cancelMove?.();
      const forward=previous>=0 && index===previous+1;
      previous=index;
      const animate=forward && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      const paint=()=>{
        stopRhythms();
        for (const {pod,color,brightness,rhythm} of frame.lights) {
          if(rhythm && !matchMedia("(prefers-reduced-motion: reduce)").matches){
            const keys=Array.from({length:25},(_,i)=>({filter:"brightness("+screenBrightness(rhythm,i/24)+")"}));
            rhythms.push(map.nodes.get(pod).animate(keys,{duration:pulsePeriod(rhythm),iterations:Infinity}));
          }
          const ink=brightness ? "color-mix(in srgb,"+color+" "+brightness*100+"%,black)" : color;
          map.nodes.get(pod).style.setProperty("--game",ink ?? "#415953");
        }
        $("step-count").textContent="Step "+(index+1)+" of "+frames.length;
        $("caption").textContent=frame.caption;
        $("demo-score").replaceChildren(...scores[index].map(scoreBadge));
      };
      // A switch or a missed deadline can happen during travel. Only contact
      // and coach decisions depend on arrival.
      const contact=steps[index].tap || steps[index].coach;
      if (!contact) paint();
      cancelMove=moveMarkers(map.markers,frame.positions,definition.layout,animate,contact ? paint : ()=>{});
      $("prev").disabled=index===0;
      $("next").textContent=index===frames.length-1 ? "Start over" : "Next step →";
    });
    $("prev").onclick=player.back;
    $("next").onclick=player.next;
    $("next").hidden=$("prev").hidden=frames.length<2;
    // Show the opening cue without starting a clock, moving focus or scrolling.
    player.seek(0);
  }
  $("stories").onchange=start;
  return {close,bind(d,drawing) {
    close();
    definition=d;
    map=drawing;
    demos=[];
    $("demo-error").textContent="";
    try { demos=runScenarios(d).filter(s=>s.demo); }
    catch (error) { $("demo-error").textContent="Demonstration unavailable. "+error.message; }
    $("stories").replaceChildren(...demos.map(s=>new Option(s.name)));
    if (demos.length) start();
  }};
}
