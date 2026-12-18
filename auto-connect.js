import { LETTERS } from "./pod-memory.js";

// One foreground pass at a time. Keep successes, including when another
// letter times out. Only the manual flow can grant access or assign letters.
export function autoConnect({kit, list, ready, report, later=setTimeout, cancel=clearTimeout}) {
  let controller, retry, enabled=false, delay=3000;
  const missing = () => kit.savedIds.filter(id => !kit.connectedIds.includes(id));
  const names = ids => ids.map(id => LETTERS[kit.savedIds.indexOf(id)]).sort().join(", ");

  async function search(signal) {
    const stages = new Map(), denied = [];
    let failure;
    function progress() {
      if (signal.aborted) return;
      const parts = [`${kit.connectedIds.length} of ${kit.savedIds.length} ready`];
      for (const stage of ["Searching","Connecting","Retrying","In another tab"]) {
        const ids = [...stages.keys()].filter(id => stages.get(id) === stage);
        if (ids.length) parts.push(stage + " " + names(ids));
      }
      if (denied.length) parts.push(names(denied) + " · Chrome access missing. Choose Add pod or Connect pod.");
      report(parts.join(" · "));
    }
    try {
      const available = new Map((await list()).map(device=>[device.id,device]));
      if (signal.aborted) return;
      for (const id of missing()) {
        if (available.has(id)) stages.set(id,"Searching");
        else denied.push(id);
      }
      progress();
      await Promise.all([...stages.keys()].map(async id=>{
        try {
          await kit.connect(available.get(id),message=>{
            stages.set(id,message.startsWith("Connecting") ? "Connecting" : "Searching");
            progress();
          },signal);
          stages.delete(id);
          if (!signal.aborted) ready();
        } catch (error) {
          stages.set(id,error.name==="PodBusyError" ? "In another tab" : "Retrying");
        }
        progress();
      }));
    } catch (error) {
      failure = "Couldn’t check saved access. " + error.message;
    } finally {
      controller = null;
      if (enabled && missing().length) {
        retry = later(()=>{ retry=null; return sync(true); },signal.aborted ? 0 : delay);
        delay = Math.min(30000,delay*2);
      } else delay=3000;
      if (!enabled || signal.aborted) report("");
      else if (failure) report(failure);
      else progress();
    }
  }
  function sync(active) {
    enabled = active;
    if (!enabled) {
      if (retry) cancel(retry);
      retry=null;
      delay=3000;
      controller?.abort();
      report("");
    } else if (!controller && !retry && missing().length) {
      controller=new AbortController();
      report("Searching for saved pods…");
      return search(controller.signal);
    } else if (!controller && !retry) {
      report(kit.savedIds.length ? kit.labels.length + " of " + kit.savedIds.length + " ready" : "Connect a pod to save it here.");
    }
  }
  return {sync, get running(){return Boolean(controller);}};
}
