import {keyOf,compare,snapshot,day} from "./personal-library.js?v=100";
import {cloudItem} from "./cloud-items.js";

const kinds=new Set(["drill","playlist","preset","draft","collection","favorite","recent","setup","quick"]);
// The local sync receipt and its document share one IndexedDB value. A crash
// can never leave a new version behind with an old 'uploaded' flag.
export function outbox(records){
  const tags=new Map(),dirty=new Set();
  let accepting;
  const rows=records.filter(r=>r.kind).map(({_sync,...row})=>{
    if(_sync?.tag)tags.set(keyOf(row),_sync.tag);
    if(_sync?.pending)dirty.add(keyOf(row));
    return row;
  });
  return {
    rows,pending:()=>dirty.size,
    keys:()=>[...dirty],
    dirty:key=>dirty.has(key),
    tag:key=>tags.get(key),
    store(row){
      if(!kinds.has(row.kind))return row;
      const key=keyOf(row);
      if(accepting?.key===key){
        tags.set(key,accepting.tag);dirty.delete(key);
      }else dirty.add(key);
      return {...row,_sync:{tag:tags.get(key),pending:dirty.has(key)}};
    },
    accept(lib,row,tag){
      accepting={key:keyOf(row),tag};
      try{lib.replace(row);}finally{accepting=null;}
    }
  };
}
function merge(local,remote,competing){
  if(!local)return remote;
  if(!remote)return local;
  if(local.version===remote.version){
    // Pruning changes the payload, never the original deletion time.
    return local.deleted && !local.value && remote.value ? local : remote;
  }
  const [winner,other]=compare(local,remote)>0?[local,remote]:[remote,local];
  if(!competing || winner.deleted || other.deleted ||
     !["drill","playlist","preset","draft"].includes(winner.kind))return winner;
  const unique=new Map();
  for(const version of [...winner.history,other,...other.history]){
    if(!version.deleted && version.version!==winner.version)unique.set(version.version,snapshot(version));
  }
  const history=[...unique.values()].sort((a,b)=>compare(b,a)).slice(0,50);
  if(history.length===winner.history.length && history.every((v,i)=>winner.history[i].version===v.version))return winner;
  return {...winner,history};
}
export async function synchronize(lib,remote,current=()=>true){
  const q=lib.queue;
  function check(){
    if(!lib.owner || !current())throw Error("Account changed. Sync stopped.");
  }
  async function flush(){
    check();
    if(!await lib.flush())throw Error("Local save failed. Export a backup before reloading.");
    check();
  }
  await flush();
  const index=await remote.index();
  check();
  const keys=new Set(q.keys());
  for(const [key,tag] of index)if(tag!==q.tag(key))keys.add(key);
  let changed=false;
  const invalid=[];
  for(const key of keys){
    for(let attempt=1;attempt<=3;attempt++){
      await flush();
      const [kind,id]=key.split(":");
      const before=lib.get(kind,id);
      let local,other;
      try{local=before && cloudItem(before,key);}
      catch{invalid.push(key);break;}
      const stored=index.has(key) || attempt>1 ? await remote.read(key) : undefined;
      check();
      if(before!==lib.get(kind,id))break;
      try{
        if(!kinds.has(kind))throw Error("Unsupported item.");
        other=stored && cloudItem(stored.document,key);
      }catch{invalid.push(key);break;}
      let winner=merge(local,other,q.dirty(key) && stored?.tag!==q.tag(key));
      if(!winner)break;
      // A new device may be the first to check in after recovery expired.
      if(winner.deleted && winner.value!=null && lib.clock()-winner.time>=30*day)
        winner={...winner,value:null,history:[]};
      const tag=winner===other?stored.tag:await remote.save(key,winner,stored?.tag);
      check();
      if(before!==lib.get(kind,id))break;
      if(!tag){
        if(attempt===3)throw Error("Library changed. Retrying shortly.");
        continue;
      }
      q.accept(lib,winner===local?before:winner,tag);
      changed ||= winner.version!==before?.version;
      break;
    }
  }
  await flush();
  if(invalid.length){
    const error=Error(invalid.length+" incompatible library item(s). Update the app or check your backup.");
    error.changed=changed;
    throw error;
  }
  return changed;
}
