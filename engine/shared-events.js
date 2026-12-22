import {fieldNames} from "./source-schema.js?v=100";
import {check,fields,integer,id} from "./checks.js";

// Zones group physical positions. Score rows identify who earns possession.
export function eventSchema(d,pods,refs) {
  const {zones,timers,initialOwners}=d;
  if (initialOwners!==undefined) {
    check(zones,"initialOwners","define zones first");
    fields(initialOwners,"initialOwners",Object.keys(zones));
    for (const zone of Object.keys(zones)) {
      const owner=initialOwners[zone];
      check(typeof owner==="string" && Object.hasOwn(d.rows,owner),
        "initialOwners."+zone,"give every zone a starting score row");
    }
  }
  if (zones || timers) check(d.match.tapFeedback===false,"match.tapFeedback","expected false for concurrent input");
  if (zones!==undefined) {
    fields(zones,"zones");
    const groups=Object.values(zones);
    check(groups.every(g=>Array.isArray(g) && g.length>0) && groups.flat().length===pods.length &&
      pods.every(p=>groups.flat().includes(p)),"zones","partition all pods once");
    for(const k of Object.keys(zones)){
      id(k,"zones");
      for(const root of ["zones","owners","lockedUntil"])refs.add("$"+root+"."+k);
    }
  }
  if(timers!==undefined){
    fields(timers,"timers");
    const entries=Object.entries(timers);
    integer(entries.length,"timers",1,8);
    for(const [k,t] of entries){
      id(k,"timers");
      fields(t,"timers."+k,fieldNames("timer"));
      check(t.keys==="$pods","timers."+k,"use $pods");
      integer(t.limit,"timers."+k,1,pods.length);
      refs.add("$pending."+k);
    }
  }
}

// A tap identifies a physical location. Who earns credit depends on the rules.
// Snapshot the previous owner before any actions in this handler can change it.
export function zoneTap(d,s,input,at) {
  const zone=Object.keys(d.zones).find(k=>d.zones[k].includes(input.pod));
  const owner=s.owners[zone];
  const event={...input,zone,owner,unlocked:at>=s.lockedUntil[zone]};
  if(d.initialOwners && s.scores.length===2) {
    event.otherOwner=s.scores.find(row=>row.id!==owner).id;
  }
  return event;
}

export function eventAction(d,a,path,local,expr){
  if ("claim" in a){
    fields(a,path,fieldNames("claim").filter(k=>k!=="when"));
    check(d.zones && local.includes("$event.zone") && a.claim==="$event.zone" &&
      (!("alternate" in a)||typeof a.alternate==="boolean"),path,"claim the tapped zone");
    if(a.owner==="$event.lane"){
      check(d.lanes.every(l=>Object.hasOwn(d.rows,l.id)),path+".owner","lane claims require matching score rows");
    }else if(a.owner==="$event.otherOwner"){
      check(local.includes(a.owner),path+".owner","flips require two score rows and initialOwners for every zone");
    }else{
      check(typeof a.owner==="string" && Object.hasOwn(d.rows,a.owner),path+".owner","choose a score row");
    }
    if(typeof a.lockMs==="string"){
      check(Object.entries(d.settings??{}).some(([k,s])=>a.lockMs==="$settings."+k && s.unit==="ms" && s.min>=100),
        path,"choose a lock in ms");
    }else integer(a.lockMs,path,100,120000);
    return true;
  }
  const op=["arm","cancel","trim"].find(k=>k in a);
  if(!op)return false;
  check(typeof a[op]==="string" && Object.hasOwn(d.timers??{},a[op]),path,"unknown timer pool");
  const source=op==="arm" && "pickFrom" in a ? "pickFrom" : "key";
  fields(a,path,[op,source,...(op==="arm" ? ["ifFull","ms"] : op==="trim" ? ["ms"] : [])]);
  if(op==="arm")check(a.ifFull==="skip",path,"skip a full pool");
  expr(a[source],path+"."+source,local);
  if(source==="key" && typeof a.key==="string" && !a.key.startsWith("$"))
    check(Object.hasOwn(d.layout.positions,a.key),path,"unknown timer pod");
  if(op!=="cancel"){
    if(typeof a.ms==="number")integer(a.ms,path,op==="arm"?100:1,120000);
    else expr(a.ms,path+".ms",local);
  }
  return true;
}

export function freshEvents(d){
  const init=(map,value)=>Object.fromEntries(Object.keys(map).map(k=>[k,value]));
  return {
    ...(d.zones && {owners:d.initialOwners ? {...d.initialOwners} : init(d.zones,""),claimedAt:init(d.zones,0),lockedUntil:init(d.zones,0),lastClaim:init(d.rows,""),settled:0}),
    ...(d.timers && {pending:[],generation:0}),
  };
}
// Lights bound directly to a timer or zone follow its clock across redraws.
export function eventEffect(s,source,pod){
  if(typeof source!=="string")return;
  if(source.startsWith("$pending.")){
    const timer=s.pending.find(t=>t.pool===source.slice(9) && t.pod===pod);
    if(timer)return {effect:"fade",enteredMs:timer.since,durationMs:timer.at-timer.since};
  }
  if(source.startsWith("$zones.")){
    const zone=source.slice(7);
    if(!s.lockedUntil[zone])return {};
    const enteredMs=s.claimedAt[zone];
    return {effect:"protect",enteredMs,durationMs:s.lockedUntil[zone]-enteredMs};
  }
}
export function possession(s,at){
  const scores=structuredClone(s.scores);
  if(s.owners)for(const owner of Object.values(s.owners)){
    if(owner)scores.find(row=>row.id===owner).heldMs+=at-s.settled;
  }
  return scores;
}
export function applyEvent(d,s,a,event,at,read,pick){
  if(a.claim){
    const {zone}=event, owner=read(a.owner);
    if(s.owners[zone]===owner || at<s.lockedUntil[zone] || (a.alternate && s.lastClaim[owner]===zone))return;
    s.scores=possession(s,at);
    s.settled=at;
    s.owners[zone]=owner;
    s.lastClaim[owner]=zone;
    s.claimedAt[zone]=at;
    s.lockedUntil[zone]=at+read(a.lockMs);
    return;
  }
  const pool=a.arm ?? a.cancel ?? a.trim;
  const keys=s.pending.filter(t=>t.pool===pool).map(t=>t.pod);
  let pod;
  if("pickFrom" in a){
    const candidates=read(a.pickFrom);
    check(Array.isArray(candidates) && candidates.every(k=>Object.hasOwn(d.layout.positions,k)),"timer","expected a pod list");
    if(keys.length>=d.timers[pool].limit || candidates.every(k=>keys.includes(k)))return;
    pod=pick(candidates,keys);
  }else pod=read(a.key);
  check(typeof pod==="string" && Object.hasOwn(d.layout.positions,pod),"timer","unknown pod");
  const existing=s.pending.find(t=>t.pool===pool && t.pod===pod);
  if(a.trim){
    const ms=read(a.ms);
    integer(ms,"trim.ms",1,120000);
    if(existing)existing.at=Math.max(at,existing.at-ms);
    return;
  }
  if(!existing && keys.length>=d.timers[pool].limit)return;
  if(a.cancel){
    if(existing)s.pending.splice(s.pending.indexOf(existing),1);
    return;
  }
  // A replacement can use the remaining time of the original activation.
  const ms=read(a.ms);
  integer(ms,"arm.ms",100,120000);
  if(existing)s.pending.splice(s.pending.indexOf(existing),1);
  s.pending.push({pool,pod,since:at,at:at+ms,generation:++s.generation});
}
