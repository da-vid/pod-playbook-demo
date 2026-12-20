export function element(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;
  if(text!=null)node.textContent=text;
  return node;
}
export function action(label,click,cls=""){
  const button=element("button",cls,label);
  button.type="button";
  button.onclick=click;
  return button;
}

// The public board gets no dispatch function and creates no buttons.
export function gameBoard(host,dispatch){
  const surface=element("div","gt-board"), time=element("strong","gt-clock"),
    message=element("div","gt-message"), grid=element("div","gt-grid");
  message.setAttribute("role","status");
  surface.append(time,message,grid);
  host.replaceChildren(surface);
  let old="";
  return frame=>{
    if(time.textContent!==frame.clock)time.textContent=frame.clock;
    time.hidden=!frame.clock;
    if(message.textContent!==frame.message)message.textContent=frame.message;
    // Brightness-only frames must never replace a button mid-contact.
    function leds(){
      if(!dispatch)return;
      frame.rows.forEach((r,i)=>grid.children[i]?.style.setProperty("--led",r.light??"transparent"));
    }
    const key=JSON.stringify(frame.rows, (k,v)=>k==="light"?undefined:v);
    if(old===key)return leds();
    old=key;
    const n=frame.rows.length;
    grid.dataset.count=n;
    grid.style.setProperty("--cols",n<3?n:n<=4?2:n<=9?3:4);
    grid.style.setProperty("--rows",Math.ceil(n/(n<3?n:n<=4?2:n<=9?3:4)));
    grid.replaceChildren(...frame.rows.map(r=>{
      const box=element("div","gt-seat");
      box.style.setProperty("--team",r.color);
      box.classList.toggle("gt-highlight",!!r.highlight);
      const label=element("strong","gt-name",r.name);
      const score=dispatch && r.tap ? action(r.score,()=>dispatch(r.tap,r.index),"gt-value") : element("div","gt-value",r.score);
      if(String(r.score).length>3)score.classList.add("gt-long");
      if(score.tagName==="BUTTON"){
        score.setAttribute("aria-label",r.name+" · "+r.tapLabel);
        score.disabled=r.disabled;
      }
      if(dispatch)label.prepend(element("i","gt-dot"));
      box.append(label,score,element("div","gt-detail",r.detail));
      if(r.bonus)box.append(element("b","gt-bonus",r.bonus));
      if(dispatch && r.correct){
        const controls=element("div","gt-adjust");
        for(const [text,type] of [["−","minus"],["+","plus"]]){
          const b=action(text,()=>dispatch(type,r.index));
          b.setAttribute("aria-label",(type==="plus"?"Add point to ":"Subtract point from ")+r.name);
          controls.append(b);
        }
        box.append(controls);
      }
      return box;
    }));
    leds();
  };
}
