import {library,migrate,keyOf} from "./personal-library.js?v=100";

function connect(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open("pod-playbook.personal",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("guest");
    request.onerror=request.onblocked=()=>reject(Error("Library unavailable"));
    request.onsuccess=()=>resolve(request.result);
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
export async function openPersonal(warn){
  let db,rows;
  try{
    db=await connect();
    rows=await transact(db,"readonly",s=>s.getAll());
    if(!rows.length){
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
    warn("Library storage is unavailable. Changes will last only for this visit. Export a backup before leaving.");
    try{return migrate(localStorage,sessionStorage,warn);}catch{return library();}
  }
  let writes=Promise.resolve(),blocked=false;
  const lib=library(rows.filter(r=>r.kind),changes=>{
    // Start immediately. IndexedDB serializes read-write transactions across tabs.
    if(blocked)return;
    writes=transact(db,"readwrite",(s,tx)=>{
      for(const {key,before,row} of changes){
        const request=s.get(key);
        request.onsuccess=()=>{
          if(request.result?.version!==before){tx.abort();return;}
          s.put(row,key);
        };
      }
    }).catch(()=>{
      blocked=true;
      warn("Couldn’t save this library. Another tab may have edited it or storage is full. Export a backup before reloading.");
    });
  });
  lib.prune();
  lib.flush=async()=>{await writes;return !blocked;};
  return lib;
}
