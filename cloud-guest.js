import {cloudItem} from "./cloud-items.js";
import {keyOf} from "./personal-library.js?v=102";
import {quickHistory} from "./quick-setup.js";

const labels={drill:"Drills",draft:"Drafts",playlist:"Playlists",preset:"Presets",collection:"Collections",
  favorite:"Favorites",recent:"Recent activities",setup:"Remembered setups",quick:"Quick Drill history"};
export function guestPlan(guest,target){
  if(guest.owner || !target.owner)throw Error("Only guest items can be imported.");
  const rows=[],counts=new Map();
  for(const r of guest.all()){
    if(r.deleted || !Object.hasOwn(labels,r.kind) || target.get(r.kind,r.id))continue;
    rows.push(cloudItem(r,keyOf(r)));
    const label=labels[r.kind];
    counts.set(label,(counts.get(label)??0)+1);
  }
  const quick=quickHistory().recent();
  if(quick.length && !target.get("quick","recent"))counts.set(labels.quick,quick.length);
  return {owner:target.owner,rows,counts,quick};
}
export function chooseGuest(target,plan,accept){
  if(!target.owner || plan.owner!==target.owner)throw Error("Account changed.");
  target.batch(()=>{
    if(accept){
      for(const r of plan.rows)if(!target.get(r.kind,r.id))target.replace(r);
      if(plan.quick.length && !target.get("quick","recent"))target.put("quick","recent",plan.quick);
    }
    target.put("device","guestChoice",true);
  });
}
