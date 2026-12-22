// One owner per store. A device row is never part of a portable library.
import {parseDraft} from "./drill-drafts.js?v=100";
import {decode} from "./playlist-store.js?v=100";
export const day=86400000;
export const keyOf=({kind,id})=>kind+":"+id;
export const uuid=()=>crypto.randomUUID();
export const snapshot=({history,...row})=>row;
export const compare=(a,b)=>a.time-b.time || (a.version>b.version?1:a.version===b.version?0:-1);
export function library(initial=[],commit=()=>{},clock=Date.now){
  const rows=new Map(initial.map(row=>[keyOf(row),row]));
  let pending;
  const get=(kind,id)=>rows.get(keyOf({kind,id}));
  const all=()=>[...rows.values()];
  const list=kind=>all().filter(r=>r.kind===kind && !r.deleted).sort((a,b)=>compare(b,a));
  function batch(fn){
    if(pending)return fn();
    const previous=pending=new Map();
    try{
      const result=fn();
      if(previous.size)commit([...previous].map(([key,before])=>({key,before:before?.version,row:rows.get(key)})));
      return result;
    }catch(error){
      for(const [key,prior] of previous)if(prior)rows.set(key,prior);else rows.delete(key);
      throw error;
    }finally{pending=null;}
  }
  function replace(row){
    return batch(()=>{
      const key=keyOf(row);
      if(!pending.has(key))pending.set(key,rows.get(key));
      rows.set(key,structuredClone(row));
    });
  }
  function put(kind,id,value,{time,deleted=false,group,remember=true}={}){
    const old=get(kind,id);
    const keep=remember && ["drill","playlist","preset"].includes(kind);
    const history=!old || (deleted && kind==="draft")?[]:keep?[snapshot(old),...old.history].slice(0,50):old.history;
    const row={kind,id,value,version:uuid(),time:time??Math.max(clock(),(old?.time??0)+1),deleted,history,group};
    replace(row);
    return row;
  }
  function remove(kind,id){
    const old=get(kind,id);
    if(!old || old.deleted)return;
    put(kind,id,kind==="draft"?null:old.value,{deleted:true,remember:false});
  }
  function prune(){
    batch(()=>{
      for(const row of all())if(row.deleted && row.value && clock()-row.time>=30*day)
        replace({...snapshot(row),history:[],value:null});
    });
  }
  function restore(version){
    const {kind,id}=version,head=get(kind,id);
    if(!head?.value || !version.value || (head.deleted && clock()-head.time>=30*day))
      throw Error("Recovery period expired.");
    const value=structuredClone(version.value);
    if(kind==="drill" && !head.deleted){
      value.drillId=head.value.drillId??head.value.id;
      value.replaces=head.value.id;
      value.id=uuid();
      value.savedAt=clock();
    }
    return put(kind,id,value,{remember:!head.deleted});
  }
  return {get,list,all,batch,put,replace,remove,clock,restore,prune};
}

// Legacy keys stay untouched so an interrupted first launch can be retried.
export function migrate(storage,session,report=()=>{}){
  const lib=library(),revisions=[];
  const read=(key,fn,source=storage)=>{
    try{const text=source?.getItem(key);if(text)fn(JSON.parse(text));}
    catch{report("Some build 9 data could not be read. The original data is still on this device.");}
  };
  for(let i=0;i<(storage?.length??0);i++){
    const key=storage.key(i);
    if(key?.startsWith("pod-playbook.revision.v3."))read(key,r=>{
      if(key!=="pod-playbook.revision.v3."+r.id || !r.definition || !Number.isSafeInteger(r.savedAt))throw Error();
      parseDraft(JSON.stringify(r.definition));
      revisions.push(r);
    });
  }
  for(const r of revisions.sort((a,b)=>a.savedAt-b.savedAt)){
    const {removed,...value}=r;
    const id="saved-"+(r.drillId??r.id);
    lib.put("drill",id,value,{time:r.savedAt});
    if(removed)lib.remove("drill",id);
  }
  read("pod-playbook.presets.v1",values=>{
    for(const p of values)if(p?.id && p.options?.settings && p.source && p.name)lib.put("preset",p.id,p);
  });
  read("pod-playbook.playlists.v1",data=>{
    const {working,saved}=decode(JSON.stringify(data));
    for(const p of saved)lib.put("playlist",p.id,p);
    if(working.origin)working.originVersion=lib.get("playlist",working.origin)?.version;
    lib.put("device","queue",working);
  });
  read("pod-playbook.library.activity.v1",({stars=[],played=[],presetRuns=[]})=>{
    const entries=rows=>Array.isArray(rows)?rows.filter(r=>Array.isArray(r) && typeof r[0]==="string" && r[1] && typeof r[1]==="object"):[];
    played=entries(played);
    presetRuns=entries(presetRuns);
    stars=Array.isArray(stars)?stars.filter(id=>typeof id==="string"):[];
    for(const [kind,ids] of [["favorite",stars],["recent",played.map(([id])=>id)]]){
      const start=Date.now()-ids.length;
      ids.forEach((id,i)=>lib.put(kind,id,true,{time:start+i}));
    }
    lib.put("device","activity",{played,presetRuns});
  });
  read("pod-playbook.author.v1",draft=>{
    if(!["discover","direct","remix"].includes(draft.intent) ||
      !["source","brief","reply","text"].every(k=>typeof draft[k]==="string"))throw Error();
    if(draft.text)parseDraft(draft.text);
    if(draft.original)parseDraft(draft.original);
    if(draft.text || draft.brief || draft.reply)lib.put("draft",uuid(),draft);
  },session);
  return lib;
}
