// Keep only screen names and catalog IDs in browser history. Never replay a Start.
export function coachHistory(history,base) {
  let current;
  function visit(screen,id,pods=false,force=false) {
    const same=current?.screen===screen && current.id===id;
    const replace=force || !current || same || ["live","gameplay"].includes(current.screen) ||
      (current.id==="draft" && screen==="detail" && id?.startsWith("saved-"));
    const trail=replace ? current?.trail ?? [] : [...current.trail,current.screen];
    const query=screen==="classic" ? "?classic" : screen==="author" || id==="draft" ? "?drill=create"
      : id ? "?coach&drill="+encodeURIComponent(id) : "";
    current={screen,id,pods,trail};
    history[replace ? "replaceState" : "pushState"](current,"",base+query);
  }
  function back(screen) {
    const index=current?.trail.lastIndexOf(screen) ?? -1;
    if (index<0) return false;
    history.go(index-current.trail.length);
    return true;
  }
  return {visit,back,replace:(screen,id,pods)=>visit(screen,id,pods,true),restore:state=>{current=state;}};
}
