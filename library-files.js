import {parseDraft} from "./drill-drafts.js?v=100";
import {resolveEntry} from "./playlist-store.js?v=100";
import {keyOf,snapshot} from "./personal-library.js?v=100";

const portable=["drill","preset","playlist","draft","collection","favorite","recent"];
const shareable=["drill","preset","playlist"];
export const byteLimit=32*1024*1024;
function sanitize(r,sharing){
  const v=r.value;
  const entries=!v?[]:r.kind==="preset"?[v]:r.kind==="playlist"?v.items:[];
  for(const e of entries){
    if(sharing || e.rememberNames!==true){
      if(e.options?.settings)delete e.options.settings.names;
      delete e.rememberNames;
    }
  }
  if(sharing)delete r.group;
  for(const old of r.history??[])if(old.value)sanitize(old,sharing);
}
export function portableRow(row,sharing=false){
  const result=structuredClone(row);
  sanitize(result,sharing);
  return result;
}
export function bundle(lib,item){
  if(item?.kind==="preset" && !item.value?.pin)throw Error("Restore this preset’s drill before exporting it.");
  if(item && (!shareable.includes(item.kind) || item.deleted))throw Error("Choose an active drill, preset or playlist.");
  const rows=item?[{...item,history:[]}]:lib.all().filter(r=>portable.includes(r.kind) && !r.deleted);
  const records=rows.map(row=>portableRow(row,!!item));
  if(records.length>20000)throw Error("Library exceeds the 20,000 item transfer limit.");
  const json=JSON.stringify({format:"pod-playbook",schema:1,mode:item?"share":"backup",records});
  if(new TextEncoder().encode(json).length>byteLimit)throw Error("Library exceeds the 32 MiB transfer limit.");
  return json;
}
function requireValue(ok){
  if(!ok)throw Error("Invalid library file. No items were changed.");
}
const id=s=>typeof s==="string" && /^[a-zA-Z0-9_-]{1,160}$/.test(s);
const record=x=>x!==null && typeof x==="object" && !Array.isArray(x);
const name=x=>typeof x==="string" && x.trim() && x.length<=180;
function validate(row,cache,share){
  const {value:v,kind}=row;
  requireValue(portable.includes(kind) && id(row.id) && id(row.version) && !row.deleted &&
    Number.isSafeInteger(row.time) && row.time>=0);
  if(["favorite","recent"].includes(kind))return requireValue(v===true);
  requireValue(record(v));
  if(kind==="drill"){
    requireValue(id(v.id) && row.id==="saved-"+(v.drillId??v.id) && Number.isSafeInteger(v.savedAt));
    parseDraft(JSON.stringify(v.definition));
    return;
  }
  if(kind==="draft"){
    requireValue(["discover","direct","remix"].includes(v.intent) &&
      ["source","brief","reply","text"].every(k=>typeof v[k]==="string"));
    requireValue(v.parent==null || id(v.parent));
    if(v.text)parseDraft(v.text);
    if(v.original)parseDraft(v.original);
    return;
  }
  requireValue(name(v.name));
  if(kind==="collection")return requireValue(Array.isArray(v.ids) && v.ids.every(id));
  requireValue(v.id===row.id);
  function pin(p){
    requireValue(record(p) && id(p.sourceId) && name(p.name));
    requireValue(p.preset==null || name(p.preset));
    if(p.source!==undefined){
      requireValue(typeof p.source==="string");
      if(cache.has(p.source))return;
      cache.add(p.source);
    }
    resolveEntry(p);
  }
  function options(o){
    requireValue(record(o) && record(o.settings) &&
      ["players","count","layout"].every(k=>o[k]==null || Number.isSafeInteger(o[k]) && o[k]>=0 && o[k]<=100));
    for(const [key,value] of Object.entries(o.settings)){
      if(key==="names")continue;
      if(key==="tones")requireValue(Array.isArray(value) && value.length<=12 && value.every(Number.isInteger));
      else requireValue(["string","number","boolean"].includes(typeof value));
    }
    const names=o.settings.names;
    if(names!==undefined)requireValue(Array.isArray(names) && names.length<=12 && names.every(n=>typeof n==="string"));
  }
  if(kind==="preset"){
    // A build 9 preset may refer to a removed drill. Keep it in private backups.
    requireValue(id(v.source));
    if(!v.pin)requireValue(!share);
    else {requireValue(v.source===v.pin.sourceId);pin(v.pin);}
    options(v.options);return;
  }
  requireValue(Array.isArray(v.items) && (v.players==null || Number.isInteger(v.players) && v.players>=1 && v.players<=12));
  const seen=new Set();
  for(const i of v.items){
    pin(i);requireValue(id(i.id) && !seen.has(i.id));seen.add(i.id);
    if(i.options!==undefined)options(i.options);
  }
}

export function inspectFile(lib,text){
  if(new TextEncoder().encode(text).length>byteLimit)throw Error("Choose a file up to 32 MiB.");
  const file=JSON.parse(text,(key,v)=>{
    requireValue(!["__proto__","prototype","constructor"].includes(key));
    return v;
  });
  const share=file.mode==="share";
  requireValue(file.format==="pod-playbook" && file.schema===1 && (share || file.mode==="backup")
    && Array.isArray(file.records) && file.records.length<=20000);
  if(share)requireValue(file.records.length===1 && shareable.includes(file.records[0].kind));
  const add=[],archive=[],seen=new Set(),cache=new Set();
  let skip=0;
  for(const row of file.records){
    requireValue(record(row) && !seen.has(keyOf(row)) && Array.isArray(row.history) && row.history.length<=50);
    seen.add(keyOf(row));
    if(share)requireValue(!row.history.length);
    for(const version of [row,...row.history]){
      requireValue(keyOf(row)===keyOf(version) && (version===row || version.history===undefined));
      validate(version,cache,share);
    }
    sanitize(row,share);
    const local=lib.get(row.kind,row.id);
    if(!local || local.deleted)add.push(row);
    else {
      const ids=new Set([local,...local.history].map(r=>r.version));
      const older=[row,...row.history].filter(r=>!ids.has(r.version) && JSON.stringify(r.value)!==JSON.stringify(local.value));
      if(!older.length || !shareable.includes(row.kind))skip++;
      else archive.push({local,older});
    }
  }
  return {add,archive,skip};
}
export function restoreFile(lib,plan){
  lib.batch(()=>{
    for(const row of plan.add){
      const current=lib.get(row.kind,row.id);
      if(current && !current.deleted)throw Error("Library changed. Preview the file again.");
      if(current)lib.put(row.kind,row.id,row.value,{remember:false});
      else lib.replace(row);
    }
    for(const {local,older} of plan.archive){
      if(lib.get(local.kind,local.id)?.version!==local.version)throw Error("Library changed. Preview the file again.");
      const next=lib.put(local.kind,local.id,local.value,{remember:false});
      lib.replace({...next,history:[...older.map(snapshot),...local.history].slice(0,50)});
    }
  });
}
