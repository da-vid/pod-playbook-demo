import { runScenarios } from "./engine/scenarios.js?v=62";
import { pulsePeriod, screenBrightness } from "./engine/feedback.js?v=62";
import { position } from "./playbook-map.js?v=56";

export function playback(count,draw,clock=globalThis) {
  let index=0, timer, generation=0;
  function dispose() {
    generation++;
    clock.clearTimeout(timer);
  }
  function show(next,running) {
    dispose();
    index=Math.min(count-1,Math.max(0,next));
    running=running && index<count-1;
    const token=generation;
    draw(index,running);
    if (running) timer=clock.setTimeout(()=>{
      if (token===generation) show(index+1,true);
    },4800);
  }
  return {play:()=>show(index===count-1 ? 0 : index,true),pause:()=>show(index,false),
    seek:next=>show(next,false),dispose};
}

export function demoScores(view,names={}) {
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

// Paint prechecked engine snapshots. The only clock here is for reading the story.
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
    player?.dispose();
    player=null;
    $("story").hidden=true;
    $("diagram").textContent="Show demo";
    $("stories").hidden=true;
    host.classList.remove("pb-playing");
    if (!map) return;
    for (const [id,node] of map.markers) position(node,definition.layout.markers[id].at,definition.layout);
    for (const node of map.nodes.values()) node.style.removeProperty("--game");
    map.caption.textContent=map.original;
  };
  function start() {
    close();
    const selected=$("stories").selectedIndex;
    const {frames,name}=demos[selected];
    const {steps}=definition.scenarios.filter(s=>s.demo)[selected];
    $("story").hidden=false;
    $("diagram").textContent="Setup diagram";
    $("stories").hidden=demos.length<2;
    host.classList.add("pb-playing");
    let previous=-1;
    player=playback(frames.length,(index,running)=>{
      const frame=frames[index];
      cancelMove?.();
      const forward=previous>=0 && index===previous+1;
      previous=index;
      const animate=forward && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      const paint=()=>{
        stopRhythms();
        for (const {pod,color,brightness,rhythm} of frame.lights) {
          if(running && rhythm && !matchMedia("(prefers-reduced-motion: reduce)").matches){
            const keys=Array.from({length:25},(_,i)=>({filter:"brightness("+screenBrightness(rhythm,i/24)+")"}));
            rhythms.push(map.nodes.get(pod).animate(keys,{duration:pulsePeriod(rhythm),iterations:Infinity}));
          }
          const ink=brightness ? "color-mix(in srgb,"+color+" "+brightness*100+"%,black)" : color;
          map.nodes.get(pod).style.setProperty("--game",ink ?? "#415953");
        }
        map.caption.textContent=name+" · Step "+(index+1)+" of "+frames.length;
        $("caption").textContent=frame.caption;
        $("demo-score").replaceChildren(...demoScores(frame.view,definition.rows).map(scoreBadge));
      };
      // A switch or a missed deadline can happen during travel. Only contact
      // and coach decisions depend on arrival.
      const contact=steps[index].tap || steps[index].coach;
      if (!contact) paint();
      cancelMove=moveMarkers(map.markers,frame.positions,definition.layout,animate,contact ? paint : ()=>{});
      $("prev").disabled=index===0;
      $("next").disabled=index===frames.length-1;
      $("play").toggleAttribute("data-playing",running);
      $("play").textContent=running ? "Pause" : index===frames.length-1 ? "Replay" : "Play demo";
      $("play").onclick=()=>running ? player.pause() : player.play();
      $("prev").onclick=()=>player.seek(index-1);
      $("next").onclick=()=>player.seek(index+1);
    });
    $("play").hidden=frames.length<2;
    // Show the opening cue without starting a clock, moving focus or scrolling.
    player.seek(0);
  }
  $("stories").onchange=start;
  $("diagram").onclick=()=>player ? close() : start();
  return {close,pause:()=>player?.pause(),bind(d,drawing) {
    close();
    definition=d;
    map=drawing;
    map.original=map.caption.textContent;
    demos=[];
    $("demo-error").textContent="";
    try { demos=runScenarios(d).filter(s=>s.demo); }
    catch (error) { $("demo-error").textContent="Demonstration unavailable. "+error.message; }
    $("stories").replaceChildren(...demos.map(s=>new Option(s.name)));
    $("demo-tools").hidden=!demos.length;
    if (demos.length) start();
  }};
}
