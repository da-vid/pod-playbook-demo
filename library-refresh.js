import {pinEntry,resolveEntry} from "./playlist-store.js?v=100";
import {supported} from "./coach-practice.js?v=100";
import {validSettings} from "./coach-setup.js?v=100";
import {defaultPlayers,layouts} from "./engine/practice.js?v=100";
import {uuid} from "./personal-library.js?v=100";

function adapt(old,next,options){
  const o=structuredClone(options);
  const players=o?.players??(old.practice?defaultPlayers(old):undefined);
  if((old.practice?.kind??"player")!==(next.practice?.kind??"player") ||
     !!old.practice?.partners!==!!next.practice?.partners)return {reason:"Participant roles changed"};
  const count=o?.count??Object.keys(old.layout.positions).length;
  let layout=0;
  if(next.practice){
    const fits=supported(next).filter(x=>(!players || x.players===players) && x.pods===count);
    if(!fits.length)return {reason:"Check players or pod count"};
    layout=(fits.find(x=>x.layout===(o?.layout??0))??fits[0]).layout;
    if(o && !o.autoPods)o.layout=layout;
  }else if(count!==Object.keys(next.layout.positions).length || !!old.practice)return {reason:"Check the new layout"};
  const before=layouts(old)[options?.layout??0],after=layouts(next)[layout];
  if(!before || !after || before.layout.mount!==after.layout.mount ||
    before.guide?.equipment!==after.guide?.equipment)return {reason:"Equipment changed"};
  if(before.layout.unit!==after.layout.unit || before.layout.width!==after.layout.width ||
    before.layout.depth!==after.layout.depth)return {reason:"Space requirements changed"};
  if(!o)return {};
  const specs=next.settings??{};
  const settings={};
  for(const [key,s] of Object.entries(specs)){
    const v=o.settings[key];
    settings[key]=s.type==="integer" && Number.isInteger(v)?Math.min(s.max,Math.max(s.min,v)):
      typeof v===typeof s.default?v:s.default;
  }
  if(!validSettings(specs,settings))return {reason:"Check the new settings"};
  const notes=[];
  for(const [key,v] of Object.entries(o.settings)){
    const label=specs[key]?.label??old.settings?.[key]?.label??key;
    if(!Object.hasOwn(settings,key))notes.push(label+" removed");
    else if(settings[key]!==v)notes.push(label+" "+v+" → "+settings[key]);
  }
  for(const [key,s] of Object.entries(specs)){
    if(!Object.hasOwn(o.settings,key))notes.push((s.label??key)+" defaults to "+settings[key]);
  }
  o.settings=settings;
  return {options:o,summary:notes.join(" · ")};
}

export function updatePlan(lib,entries){
  const sources=new Map(entries.map(e=>[e.id,e])),pins=new Map(),changes=[];
  function check(row,pin,index,options){
    if(!pin?.source)return;
    const latest=sources.get(pin.sourceId);
    if(!latest || latest.tool)return;
    if(!pins.has(latest.id))pins.set(latest.id,pinEntry(latest));
    const next=pins.get(latest.id);
    if(pin.source===next.source)return;
    const change={row,index,next,from:pin.name};
    try{Object.assign(change,adapt(resolveEntry(pin).definition,latest.definition,options));}
    catch{change.reason="Check the original drill";}
    changes.push(change);
  }
  for(const row of lib.list("preset"))check(row,row.value.pin,null,row.value.options);
  for(const row of lib.list("playlist"))row.value.items.forEach((p,i)=>check(row,p,i,p.options));
  return changes;
}
export function applyUpdates(lib,changes){
  const group=uuid(),copies=new Map();
  for(const {row,index,next,options,reason} of changes){
    if(reason)continue;
    if(lib.get(row.kind,row.id).version!==row.version)throw Error("This list changed. Reopen updates.");
    if(!copies.has(row))copies.set(row,structuredClone(row.value));
    const v=copies.get(row);
    if(index===null){v.pin=next;v.options=options;}
    else {
      const item=v.items[index];
      const {source,revision,name}=next;
      Object.assign(item,{source,revision,name,options});
    }
  }
  lib.batch(()=>{
    for(const [r,value] of copies)lib.put(r.kind,r.id,value,{group});
  });
  return group;
}
export function undoUpdates(lib,group){
  const rows=lib.all().filter(r=>group && r.group===group && !r.deleted && r.history[0]?.value);
  lib.batch(()=>{for(const row of rows)lib.restore(row.history[0]);});
  return rows.length;
}

// Small device-local read markers. A new revision or a new incompatibility
// merits attention. Another copy of the same setup does not.
export function groupUpdates(plan,previous=[]){
  const bySource=new Map();
  for(const change of plan){
    const {next}=change;
    if(!bySource.has(next.sourceId))bySource.set(next.sourceId,{next,changes:[]});
    bySource.get(next.sourceId).changes.push(change);
  }
  const groups=[...bySource.values()],seen=[],known=new Set(previous);
  let unread=0;
  for(const {next,changes} of groups){
    let stamp=0;
    for(let i=0;i<next.source.length;i++)stamp=(Math.imul(stamp,31)+next.source.charCodeAt(i))>>>0;
    const reasons=new Set(changes.map(c=>c.reason??"ready"));
    const keys=[...reasons].map(reason=>JSON.stringify([next.sourceId,stamp,reason]));
    if(keys.some(k=>!known.has(k)))unread++;
    seen.push(...keys);
  }
  return {groups,unread,seen};
}
