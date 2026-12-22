import {restartGesture} from "./coach-ui.js?v=100";

// Keep only route data and local occurrence IDs in browser history. Never replay a Start.
export function coachHistory(history,base,activity=()=>undefined) {
  let current;
  function visit(screen,id,pods=false,force=false) {
    const entry=activity();
    const same=current?.screen===screen && current.id===id && current.entry===entry;
    const replace=force || !current || same || ["live","gameplay"].includes(current.screen) ||
      (current.id==="draft" && screen==="detail" && id?.startsWith("saved-"));
    const trail=replace ? current?.trail ?? [] : [...current.trail,current.screen];
    const query=entry ? "" : screen==="classic" ? "?classic" : screen==="author" || id==="draft" ? "?drill=create"
      : id ? "?coach&drill="+encodeURIComponent(id) : "";
    current={screen,id,pods,trail,entry,...(same && current.view ? {view:current.view} : {})};
    history[replace ? "replaceState" : "pushState"](current,"",base+query);
  }
  function back(...screens) {
    const index=current?.trail.findLastIndex(screen=>screens.includes(screen)) ?? -1;
    if (index<0) return false;
    history.go(index-current.trail.length);
    return true;
  }
  function browse(view){
    if(!current)visit("library");
    const trail=[...current.trail,current.screen];
    current={screen:"library",trail,view};
    history.pushState(current,"",base);
  }
  function home(){
    const index=current?.trail.indexOf("library")??-1;
    if(index<0)return false;
    history.go(index-current.trail.length);
    return true;
  }
  return {visit,back,browse,home,replace:(screen,id,pods)=>visit(screen,id,pods,true),restore:state=>{current=state;}};
}

// Leave room below the trigger for controls. On a shallow or scrolled
// window use the top inset instead of pushing actions below the viewport.
export function panelOrigin(trigger,width,w,h){
  const top=trigger.bottom+8;
  return {left:Math.max(16,Math.min(w-width-16,trigger.right-width)),
    top:top>=16 && top<=h-320 ? top : 16};
}

// History entries for overlays must never restart or replace a session.
export function coachOverlays($,openKit){
  const panels={more:"filter-panel",names:"name-panel",guide:"guide-panel"};
  const dialogs=["drawer","vault","devices","preset-panel","pl-dialog",...Object.values(panels)];
  for (const [trigger,id] of Object.entries(panels)) $(trigger).onclick=()=>showDialog(id);
  const anchors={"filter-panel":"more",devices:"kit"};
  function positionPanel(id){
    const dialog=$(id);
    if(!anchors[id] || !dialog.open)return;
    const rect=$(anchors[id]).getBoundingClientRect();
    const {left,top}=panelOrigin(rect,dialog.offsetWidth,innerWidth,innerHeight);
    dialog.style.setProperty("--panel-left",left+"px");
    dialog.style.setProperty("--panel-top",top+"px");
  }
  window.addEventListener("resize",()=>Object.keys(anchors).forEach(positionPanel));
  let closingDialog=false,pending;
  function showDialog(id,remember=true) {
    const previous=dialogs.find(name=>$(name).open);
    if(previous===id)return;
    if(remember){
      const method=previous?"replaceState":"pushState";
      history[method]({...history.state,overlay:id},"",location.href);
    }
    if(previous)$(previous).close();
    $(id).showModal();
    $(id).scrollTop=0;
    positionPanel(id);
  }
  for (const id of dialogs) $(id).addEventListener("close",()=>{
    if (history.state?.overlay===id) {
      closingDialog=true;
      history.back();
    }
  });
  return {
    show:showDialog,
    dismiss(id,action){
      pending=action;
      $(id).close();
    },
    restore(route,afterClose){
      if(closingDialog){
        closingDialog=false;
        afterClose();
        const action=pending;
        pending=undefined;
        action?.();
      }else{
        const opened=dialogs.find(id=>$(id).open);
        if(opened)$(opened).close();
        else if(Object.values(panels).includes(route.overlay))showDialog(route.overlay,false);
        else if(route.overlay==="devices")openKit(false);
        else return false;
      }
      return true;
    }
  };
}

// A dialog may undo only its own temporary pause. Switching apps while
// it is open invalidates that permission, even after returning.
export function playNavigation({$,session,home,launch,screen,paused,pauseForExit,resumeAfterExit,endDrill}){
  $("brand").onclick=event=>{
    if(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return;
    event.preventDefault();
    if(screen()!=="live" && screen()!=="gameplay")return home();
    if(screen()==="live" && endDrill)return endDrill();
    const dialog=$("leave"),from=screen(),stamp=session.generation;
    const resume=pauseForExit();
    if(screen()!==from)return;
    $("leave-note").textContent=(paused() || from==="live" ? "" : "The round is still running. ")+
      "Returning to the drill library ends this game. You won’t be able to resume it.";
    dialog.returnValue="stay";
    dialog.onclose=()=>{
      if(screen()!==from)return;
      if(dialog.returnValue==="leave")return home();
      if(resume && stamp===session.generation && !session.blocked){
        resumeAfterExit();
      }
    };
    dialog.showModal();
  };
  const restart=$("restart"), confirm=$("confirm");
  let wasPlaying=false,confirmationStamp;
  const gesture=restartGesture(()=>{
    restart.classList.remove("holding");
    if(screen()==="live" && !session.blocked && !restart.disabled && !restart.hidden)launch();
  },()=>{
    if(screen()!=="live" || confirm.open)return;
    confirmationStamp=session.generation;
    wasPlaying=pauseForExit();
    confirm.returnValue="cancel";
    confirm.showModal();
  });
  const cancelHold=()=>{gesture.cancel();restart.classList.remove("holding");};
  restart.title="Hold one second to restart, or tap to confirm";
  restart.onpointerdown=e=>{
    if(e.button || !e.isPrimary)return;
    restart.classList.add("holding");
    gesture.down();
  };
  restart.onpointermove=e=>{
    if(!restart.classList.contains("holding"))return;
    const rect=restart.getBoundingClientRect();
    if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom)cancelHold();
  };
  // Touch sends pointerleave between a normal release and its synthesized click.
  restart.onpointerleave=()=>{if(restart.classList.contains("holding"))cancelHold();};
  restart.onpointercancel=cancelHold;
  restart.onpointerup=()=>{gesture.release();restart.classList.remove("holding");};
  restart.oncontextmenu=e=>e.preventDefault();
  restart.onclick=e=>gesture.click(e.detail===0);
  window.addEventListener("blur",cancelHold);
  confirm.onclose=()=>{
    if(screen()!=="live" || session.blocked || session.generation!==confirmationStamp)return;
    if(confirm.returnValue==="restart")launch();
    else if(wasPlaying)resumeAfterExit();
  };
  return {restart,confirm,cancelHold};
}

export function coachSwipe(source,x,dx,dy){
  if(source==="edge" && x<=24 && dx>=64 && dx>2*Math.abs(dy))return "back";
  if(source==="header" && dy>=64 && dy>2*Math.abs(dx))return "close";
}

// Limit dismissal to panels whose edits are already applied. Dialogs with
// explicit Save, Restart or End choices must keep their own exit rules.
export function coachGestures(root,$,native){
  const panels=["filter-panel","guide-panel","devices","name-panel"].map($);
  for(const panel of panels){
    const outside=e=>{
      const box=panel.getBoundingClientRect();
      return e.target===panel && (e.clientX<box.left || e.clientX>box.right ||
        e.clientY<box.top || e.clientY>box.bottom);
    };
    let backdrop=false;
    panel.addEventListener("pointerdown",e=>{backdrop=e.button===0 && outside(e);});
    panel.addEventListener("click",e=>{
      if(backdrop && outside(e))panel.close();
      backdrop=false;
    });
  }
  const backButton=()=> {
    if(!native || root.querySelector("dialog[open]"))return;
    const id={library:"browse",detail:"back",setup:"details",playlists:"pl-back"}[root.dataset.view];
    if(id && $(id).offsetHeight)return $(id);
  };
  let start;
  root.addEventListener("touchstart",event=>{
    start=undefined;
    if(event.touches.length!==1 || event.target.closest("button,a,input,select,textarea,summary,[draggable=true],.n-rail,.c-shelf:not(.expanded),.pl-row"))return;
    const {clientX:x,clientY:y}=event.touches[0];
    const panel=event.target.closest("dialog[open]");
    if(panels.includes(panel) && panel.firstElementChild.contains(event.target)){
      start={x,y,panel};
    }else if(x<=24){
      const back=backButton();
      if(back)start={x,y,back};
    }
  },{passive:true});
  root.addEventListener("touchcancel",()=>{start=undefined;});
  root.addEventListener("touchend",event=>{
    if(!start)return;
    const {x,y,panel,back}=start;
    start=undefined;
    if(event.touches.length)return;
    const end=event.changedTouches[0];
    const action=coachSwipe(panel?"header":"edge",x,end.clientX-x,end.clientY-y);
    if(action==="close" && panel.open)panel.close();
    if(action==="back" && back===backButton())back.click();
  },{passive:true});
  if(native)root.addEventListener("click",event=>{
    if(!event.isTrusted || !event.target.closest("#c-primary button:not([aria-current]),#c-favorite"))return;
    window.webkit?.messageHandlers?.podHaptic?.postMessage("selection")?.catch(()=>{});
  },true);
}
