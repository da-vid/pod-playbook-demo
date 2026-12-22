import {accounts} from "./cloud-auth.js";
import {cloudStore} from "./cloud-store.js";
import {synchronize} from "./cloud-sync.js";
import {guestPlan} from "./cloud-guest.js";
import {openPersonal,removePrivate} from "./library-db.js?v=102";

export function syncStatus({online,pending,ready,busy,error}){
  const status=error?"Check sync":busy?"Syncing…":ready?"Ready offline":online?"Sync now":"Offline";
  return status+(pending?" · "+pending+" pending":"");
}

export function onlineSync(lib,{online,run,update=()=>{},applied=()=>{}}){
  let flight,last=lib.get("device","lastSync")?.value,error="";
  const state=()=>({online:online(),pending:lib.queue.pending(),busy:!!flight,ready:!!last,last,error});
  async function work(){
    lib.prune();
    if(!online())return;
    const changed=await run();
    last=Date.now();
    lib.put("device","lastSync",last);
    if(changed)await applied();
  }
  function now(){
    if(!flight){
      error="";
      flight=Promise.resolve().then(work).catch(async e=>{
        if(e.changed)await applied();
        error=e.changed!==undefined || e.message?.startsWith("Sign in again")?e.message:"Couldn’t finish syncing. Your local library is still available.";
      }).finally(()=>{flight=null;update();});
      update();
    }
    return flight;
  }
  return {now,state,label:()=>syncStatus(state())};
}

async function cacheShell(){
  try{
    if(navigator.serviceWorker.controller){
      void navigator.serviceWorker.register("./sync-offline.js").catch(()=>{});
      return true;
    }
    await navigator.serviceWorker.register("./sync-offline.js");
    return await Promise.race([navigator.serviceWorker.ready.then(()=>true),
      new Promise(resolve=>setTimeout(()=>resolve(false),15000))]);
  }catch{return false;}
}

export async function openLibrary(config,warn){
  if(!config)return {personal:await openPersonal(warn)};
  // Native builds bundle the shell. The loopback web preview must cache it
  // before promising a cold offline start.
  const shell=config.offline ? cacheShell() : Promise.resolve(true);
  let auth,account;
  try{
    auth=accounts(config,config.storage ? await config.storage() : localStorage);
    account=auth.current();
  }catch{
    warn(config.storage ? "Couldn’t open Keychain. Reopen the app after unlocking to sync. Showing the guest library." : "Sync needs storage permission. Using the local guest library.");
    return {personal:await openPersonal(warn)};
  }
  const id=account?.id;
  const current=()=>auth.current()?.id===id;
  function reset(){
    document.body.hidden=true;
    location.replace(location.pathname);
  }
  function check(){if(!current())reset();}
  window.addEventListener("storage",e=>{if(e.key===auth.key || e.key===null)check();});
  window.addEventListener("pageshow",check);
  document.addEventListener("visibilitychange",check);
  let personal;
  try{
    personal=await openPersonal(warn,id);
  }catch(error){
    if(!id)throw error;
    // Do not initialize the coach UI against an empty or guest store.
    const panel=document.createElement("main");
    panel.className="cloud-form";
    const title=document.createElement("h2"),note=document.createElement("p");
    title.textContent="Can’t open your private library";
    note.textContent="Check that this device allows site storage. Signing out keeps saved work on this device.";
    const retry=document.createElement("button"),leave=document.createElement("button");
    retry.textContent="Try again";
    retry.onclick=()=>location.reload();
    leave.textContent="Sign out and use guest library";
    leave.onclick=async()=>{
      try{if(current())await auth.signOut();reset();}
      catch{note.textContent="Couldn’t sign out. Unlock the device and try again.";}
    };
    panel.append(title,note,retry,leave);
    document.body.replaceChildren(panel);
    return null;
  }
  const remote=id && cloudStore(config,auth,id);
  let removing=false;
  const cloud={auth,account,config,reset,current,
    async remove(){
      if(!id || !current())throw Error("Account changed.");
      removing=true;
      await personal.flush();
      try{await auth.signOut();}catch(error){removing=false;throw error;}
      personal.close();
      try{await removePrivate(id);}finally{reset();}
    },
    async guest(){
      const guest=await openPersonal(warn);
      try{return guestPlan(guest,personal);}finally{guest.close?.();}
    }
  };
  cloud.start=(update,applied,available,editing)=>{
    if(!id)return;
    const sync=cloud.sync=onlineSync(personal,{online:()=>navigator.onLine,update,applied,
      run:async()=>{
        const changed=await synchronize(personal,remote,()=>!removing && current());
        if(!await shell)throw Object.assign(Error("Library synced. Keep this tab open until offline setup succeeds."),{changed});
        return changed;
      }});
    let timer;
    const refresh=()=>{
      if(!removing && current() && !document.hidden && (available() || editing()))void sync.now().then(async()=>{
        if(!personal.get("device","guestChoice") && !sync.state().error && sync.state().ready && current() && available()){
          try{
            const plan=await cloud.guest();
            if(!current() || !available() || personal.get("device","guestChoice"))return;
            if(plan.counts.size && !cloud.offer(plan))return;
            personal.put("device","guestChoice",true);
          }catch{warn("Guest items remain on this device. Open Account to retry.");}
        }
      });
    };
    cloud.refresh=refresh;
    personal.onEdit=()=>{
      update();
      clearTimeout(timer);
      timer=setTimeout(refresh,1700);
    };
    window.addEventListener("pod-active",refresh);
    window.addEventListener("online",refresh);
    window.addEventListener("offline",update);
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("pageshow",refresh);
    setInterval(refresh,35000);
    setTimeout(refresh,0);
  };
  return {personal,cloud};
}
