import { LETTERS } from "./pod-memory.js";

// One foreground search for both modes. Manual gets a wall-clock deadline,
// including discovery, setup and backoff. Auto keeps retrying while idle.
export const manualWindow = 45000;
export function autoConnect({kit, list, ready, report, later=setTimeout, cancel=clearTimeout}) {
  let controller, retry, retryAt, deadline, until, enabled=false, delay=3000, attempted=false;
  const records=new Map(), opening=new Set();
  const missing=()=>kit.savedIds.filter(id=>!kit.connectedIds.includes(id));

  function view(){
    const online=kit.connectedIds;
    const rows=kit.savedIds.flatMap((id,i)=>online.includes(id) ? [] :
      [{label:LETTERS[i],state:"saved",...records.get(id)}]);
    const phase=!rows.length ? (online.length ? "ready" : "idle") :
      controller ? (rows.some(r=>r.state==="connecting") ? "connecting" : "searching") :
      retry!=null ? "waiting" : attempted ? "retry" : "idle";
    return {rows,phase,manual:deadline!=null,until,retryAt};
  }
  const publish=()=>report(view());
  function clearTimers(){
    if(retry!=null)cancel(retry);
    if(deadline!=null)cancel(deadline);
    retry=retryAt=deadline=until=undefined;
    delay=3000;
  }
  function stop(expired=false){
    clearTimers();
    const pass=controller;
    controller=null;
    pass?.abort();
    for(const row of records.values()){
      if(row.state==="connecting")row.state=expired ? "failed" : "stopped";
      if(row.state==="searching")row.state=expired ? "silent" : "stopped";
    }
    publish();
  }
  function lost(label){
    const id=kit.savedIds[LETTERS.indexOf(label)];
    if(!id)return;
    attempted=true;
    records.set(id,{state:"lost",seen:Date.now()});
    publish();
  }
  function reset(){
    attempted=false;
    records.clear();
    stop();
  }

  async function connect(device,signal){
    const id=device.id;
    // Some platforms cannot cancel an outstanding GATT call. Never overlap
    // it with a second setup for that same device.
    if(opening.has(id)){
      records.get(id).state="closing";
      return;
    }
    opening.add(id);
    const record=records.get(id);
    try{
      await kit.connect(device,(_message,stage)=>{
        if(signal.aborted)return;
        if(stage==="partial" || stage==="connecting"){
          record.seen=Date.now();
          record.state=stage==="partial" ? "partial" : "connecting";
          publish();
        }
      },signal);
      if(!signal.aborted){
        records.delete(id);
        ready();
      }
    }catch(error){
      if(signal.aborted)return;
      record.state=error.name==="PodBusyError" ? "busy" :
        error.name==="PodSystemLinkError" ? "system" :
        error.name==="PodRadioOffError" ? "off" :
        error.name==="PodBrowserError" ? "browser" :
        error.name==="PodSilentError" ? "silent" :
        ["SecurityError","NotAllowedError","PodPermissionError"].includes(error.name) ? "permission" :
        record.state==="partial" ? "partial" : "failed";
    }finally{
      opening.delete(id);
      if(!signal.aborted)publish();
    }
  }

  async function search(){
    if(controller || retry!=null || (!enabled && deadline==null))return;
    if(!missing().length){clearTimers();publish();return;}
    attempted=true;
    controller=new AbortController();
    const {signal}=controller;
    for(const id of missing())records.set(id,{state:"searching",seen:records.get(id)?.seen});
    publish();
    try{
      const available=new Map((await list()).map(device=>[device.id,device]));
      if(signal.aborted)return;
      await Promise.all(missing().map(id=>{
        if(available.has(id))return connect(available.get(id),signal);
        records.get(id).state="access";
      }));
    }catch{
      if(!signal.aborted)for(const id of missing())records.set(id,{state:"access",seen:records.get(id)?.seen});
    }finally{
      if(!signal.aborted){
        controller=null;
        const pending=missing();
        const blocked=id=>["permission","access","browser","off"].includes(records.get(id)?.state);
        if(!pending.length || (!enabled && pending.every(blocked)))clearTimers();
        else {
          retryAt=Date.now()+delay;
          retry=later(()=>{retry=retryAt=undefined;return search();},delay);
          delay=Math.min(enabled ? 30000 : 6000,delay*2);
        }
        publish();
      }
    }
  }

  function manual(){
    if(controller || deadline!=null || !missing().length)return;
    clearTimers();
    if(!enabled){
      until=Date.now()+manualWindow;
      deadline=later(()=>stop(true),manualWindow);
    }
    return search();
  }
  function sync(active,allowed=active){
    const turningOff=enabled && !active;
    enabled=active && allowed;
    if(!allowed || turningOff){
      if(controller || retry!=null || deadline!=null)stop();
      return;
    }
    if(enabled && deadline!=null){
      cancel(deadline);
      deadline=until=undefined;
    }
    if(enabled && !controller && retry==null && missing().length)return search();
  }
  return {sync,manual,view,stop,lost,reset,get running(){return Boolean(controller);}};
}
