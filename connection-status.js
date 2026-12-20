// Only confirmed same-origin locks can identify a different controller.
// System links and fresh radio sightings are separate pieces of evidence.
const states={
  saved:"Saved", searching:"Searching…", connecting:"Nearby · Connecting…",
  silent:"No signal detected", partial:"Incomplete broadcast", failed:"Connection failed",
  busy:"In another Pod Playbook tab", system:"Link detected on this device",
  access:"Check Chrome access", permission:"Bluetooth permission needed",
  off:"Bluetooth is off", lost:"Connection lost", browser:"Bluetooth scanning unavailable",
  stopped:"Search stopped", closing:"Finishing previous attempt",
};
const badges={searching:"Searching",connecting:"Connecting",waiting:"Retrying",retry:"Retry needed",ready:"Ready"};

export function connectionSummary({phase,rows},connected){
  const total=connected+rows.length;
  const spinning=phase==="searching" || phase==="connecting";
  const items=rows.map(({label,state,seen})=>({label,text:states[state],seen,state}));
  const has=state=>items.some(item=>item.state===state);
  let hint="";
  if(has("off"))hint="Turn Bluetooth on in Settings, then retry.";
  else if(has("browser"))hint="Enable Bluetooth advertisement support in Chrome and relaunch it.";
  else if(has("permission"))hint="Allow Bluetooth access for Pod Playbook, then retry.";
  else if(has("busy"))hint="Disconnect in the other Pod Playbook tab.";
  else if(has("system"))hint="Check whether another app on this device is using the pod.";
  else if(has("access"))hint="Use the same Chrome profile and site, or select the pod again.";
  else if(has("failed") || has("partial"))hint="Move closer and close any other app that might be using the pod.";
  else if(has("silent") || has("lost"))hint="Close other controllers. If the pod stays quiet, wake it on the powered dock.";
  else if(spinning)hint="Keep the pods nearby and this page open.";
  return {
    count:rows.length ? connected+"/"+total+" pods" : connected+(connected===1 ? " pod" : " pods"),
    badge:badges[phase] ?? (total ? "Reconnect" : ""),
    spinning,items,hint,phase
  };
}

export function showConnectionBadge(button,summary,low=false){
  button.dataset.phase=summary.phase;
  button.classList.toggle("searching",summary.spinning);
  button.classList.toggle("warning",low || summary.phase==="retry");
  button.querySelector("span").textContent=summary.count+(low ? " · Low" : "");
  button.querySelector("small").textContent=summary.badge;
}

// Refresh the countdown without interrupting screen readers or moving buttons.
export function connectionPanel(list,hint,clock){
  let timer, lastRows;
  return function show(summary,view){
    const key=JSON.stringify(summary.items);
    if(key!==lastRows){
      lastRows=key;
      list.replaceChildren(...summary.items.filter(item=>item.state!=="saved").map(({label,state,text,seen})=>{
        const row=document.createElement("li");
        const letter=document.createElement("b"), description=document.createElement("span");
        letter.textContent=label;
        description.textContent=text;
        row.dataset.state=state;
        row.append(letter,description);
        if(seen!==undefined && state!=="connecting"){
          const when=document.createElement("small");
          when.textContent="Last seen "+new Date(seen).toLocaleTimeString();
          description.append(when);
        }
        return row;
      }));
    }
    if(hint.textContent!==summary.hint)hint.textContent=summary.hint;
    clearTimeout(timer);
    function tick(){
      const now=Date.now(), remaining=end=>Math.ceil((end-now)/1000);
      const parts=[];
      if(view.retryAt>now && (!view.until || view.retryAt<view.until))parts.push("Next try in "+remaining(view.retryAt)+"s");
      if(view.until>now)parts.push(remaining(view.until)+"s left");
      clock.textContent=parts.join(" · ");
      if(parts.length)timer=setTimeout(tick,1000);
    }
    tick();
  };
}
