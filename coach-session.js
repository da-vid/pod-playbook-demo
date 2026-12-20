// One foreground lifetime for the permanent controller. A return to the
// foreground enables Resume, but never starts an activity by itself.
export function sessionLifecycle({interrupt,exit,doc=document,win=window,
  native=win.webkit?.messageHandlers?.podScreen,wake=win.navigator?.wakeLock}){
  let inactive=false,away=false,playing=false,generation=0,request=0,lock;
  const blocked=()=>inactive || !!doc.hidden;
  async function keepAwake(value){
    const id=++request;
    try{
      if(native){
        await native.postMessage(value);
      }else if(!value){
        const held=lock;
        lock=null;
        await held?.release();
      }else if(wake){
        const held=await wake.request("screen");
        if(id!==request || !playing || blocked())await held.release();
        else lock=held;
      }
    }catch{ /* Permission or power policy can deny a wake request. */ }
  }
  function setPlaying(value){
    const next=!!value && !blocked() && !away;
    if(playing===next)return;
    playing=next;
    void keepAwake(next);
  }
  function suspend(){
    if(away)return;
    away=true;
    generation++;
    setPlaying(false);
    interrupt();
  }
  function visibility(){
    if(blocked())suspend();
    else away=false;
  }
  doc.addEventListener("visibilitychange",visibility);
  win.addEventListener("pod-inactive",()=>{inactive=true;visibility();});
  win.addEventListener("pod-active",()=>{inactive=false;visibility();});
  win.addEventListener("pagehide",e=>{
    suspend();
    if(!e.persisted)exit();
  });
  win.addEventListener("pageshow",visibility);
  return {playing:setPlaying,get generation(){return generation;},get blocked(){return blocked() || away;}};
}
