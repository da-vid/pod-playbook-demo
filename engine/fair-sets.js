import {check,list} from "./checks.js?v=23";

// A fixed route is an ordered list of lit targets. Validate every edge
// before practice, including the first edge on an immediate home restart.
export function validateSet(d,pool){
  const {routes,accuracy}=d.match.repSet;
  const path="match.repSet";
  if(accuracy!==undefined){
    check(accuracy===true && !routes,path,"use accuracy true on single-decision sets");
    for(const state of Object.values(d.states))if(state.draw)
      check(state.rep==="start" && state.on.every(r=>r.rep===(r.record==="wrong"?"cancel":"finish")),
        path,"accuracy needs one decision per rep");
  }
  if(routes===undefined)return;
  list(routes,path+".routes");
  const starts=Object.values(d.states).filter(s=>s.rep==="start");
  check(starts.length===1,path,"routes require one start");
  for(const route of routes){
    list(route,path+".routes");
    let state=starts[0];
    for(const [i,pod] of route.entries()){
      const draw=state?.draw?.[0],rule=state?.on?.[0];
      check(draw && draw.as.length===1 && !draw.weights && !draw.counts && !draw.noRepeat &&
        state.on.length===1 && rule.record==="hit" && pool(d.lanes[0],draw.from).includes(pod) &&
        (!draw.exclude?.length || i>0 && route[i-1]!==pod) &&
        (i===route.length-1 ? rule.rep==="finish" : !rule.rep),
        path+".routes","follow the course from start to finish using plain single-target draws");
      state=d.states[rule.go];
    }
  }
}

// Pick from an equal multiset for every turn. Narrow by the observed prefix
// so existing scenario choices are still pod IDs. Only a finish consumes a trip.
export function routeStep(lane,routes,goal,start,choose){
  const index=lane.score.points;
  const same=lane.deal?.index===index;
  const remaining=same ? lane.deal.remaining : lane.deal?.next ?? Array.from({length:goal},(_,i)=>routes[i%routes.length]);
  const step=start ? 0 : lane.deal.step+1;
  const prefix=same ? lane.deal.prefix.slice() : [];
  const candidates=remaining.filter(r=>prefix.every((p,i)=>r[i]===p));
  const eligible=[...new Set(candidates.map(r=>r[step]))];
  const weights=eligible.map(p=>candidates.filter(r=>r[step]===p).length);
  const pod=choose({eligible,weights});
  check(eligible.includes(pod),"routes","ineligible route choice");
  prefix[step]=pod;
  const selected=candidates.find(r=>r[step]===pod);
  const next=remaining.slice();
  next.splice(next.indexOf(selected),1);
  return {pod,deal:{index,step,prefix,remaining,next}};
}

export function setOrder(a,b){
  return b.points-a.points || (a.totalRepMs??0)-(b.totalRepMs??0);
}
