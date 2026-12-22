import {outbox} from "./cloud-sync.js";
import {library,migrate,keyOf} from "./personal-library.js?v=102";

import {validOwner} from "./cloud-auth.js";

export function libraryName(owner){
  if(owner==null)return "pod-playbook.personal";
  if(!validOwner(owner))throw Error("Invalid library owner");
  return "pod-playbook.personal."+owner;
}
function connect(owner){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(libraryName(owner),1);
    request.onupgradeneeded=()=>request.result.createObjectStore("guest");
    request.onerror=request.onblocked=()=>reject(Error("Library unavailable"));
    request.onsuccess=()=>{
      request.result.onversionchange=()=>request.result.close();
      resolve(request.result);
    };
  });
}
function transact(db,mode,request){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("guest",mode);
    tx.onabort=()=>reject(tx.error??Error("Another window changed the library"));
    let result;
    try{result=request(tx.objectStore("guest"),tx);}
    catch(error){tx.abort();reject(error);return;}
    tx.oncomplete=()=>resolve(result?.result);
  });
}
export function removePrivate(owner){
  if(!validOwner(owner))throw Error("Choose an account.");
  return new Promise((resolve,reject)=>{
    const op=indexedDB.deleteDatabase(libraryName(owner));
    op.onerror=()=>reject(Error("Couldn’t remove the local library."));
    op.onsuccess=()=>resolve();
  });
}
export async function openPersonal(warn,owner){
  let db,rows;
  try{
    db=await connect(owner);
    rows=await transact(db,"readonly",s=>s.getAll());
    if(!owner && !rows.length){
      const initial=migrate(localStorage,sessionStorage,warn);
      // Two windows can see an empty store. Only the first writer migrates it.
      const existing=await transact(db,"readwrite",s=>{
        const current=s.getAll();
        current.onsuccess=()=>{
          if(current.result.length)return;
          s.add({schema:1},"schema");
          for(const row of initial.all())s.add(row,keyOf(row));
        };
        return current;
      });
      rows=existing.length?existing:initial.all();
    }
  }catch{
    if(owner)throw Error("Couldn’t open your private library. Reopen the app to retry.");
    warn("Library storage is unavailable. Changes will last only for this visit. Export a backup before leaving.");
    try{return migrate(localStorage,sessionStorage,warn);}catch{return library();}
  }
  let writes=Promise.resolve(),blocked=false;
  const queue=owner && outbox(rows);
  const lib=library(queue?.rows??rows.filter(r=>r.kind),changes=>{
    // Start immediately. IndexedDB serializes read-write transactions across tabs.
    if(blocked)return;
    if(queue && changes.some(c=>c.row.kind!=="device"))queueMicrotask(()=>lib.onEdit?.());
    writes=transact(db,"readwrite",(s,tx)=>{
      for(const {key,before,row} of changes){
        const saved=queue?queue.store(row):row;
        const request=s.get(key);
        request.onsuccess=()=>{
          if(request.result?.version!==before){tx.abort();return;}
          s.put(saved,key);
        };
      }
    }).catch(()=>{
      blocked=true;
      warn("Couldn’t save this library. Another tab may have edited it or storage is full. Export a backup before reloading.");
    });
  });
  lib.queue=queue;
  lib.owner=owner;
  lib.close=()=>db.close();
  lib.prune();
  lib.flush=async()=>{await writes;return !blocked;};
  return lib;
}
