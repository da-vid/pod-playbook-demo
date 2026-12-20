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

// Keep a seat's controls mounted as its score changes and give the public
// board the same display without any input controls.
export function gameBoard(host,dispatch,simulate=false){
  const surface=element("div","gt-board"), title=element("div","gt-title"),
    time=element("strong","gt-clock"), message=element("div","gt-message"), grid=element("div","gt-grid");
  const status=element("div","gt-status");
  message.setAttribute("role","status");
  status.append(title,time,message);
  surface.append(status,grid);
  host.replaceChildren(surface);
  const seats=new Map();
  function text(node,value){
    if(node.textContent!==String(value??""))node.textContent=value??"";
  }
  function seat(row){
    const box=element("div","gt-seat"), label=element("strong","gt-name"),
      name=element("span",""), value=element("div","gt-value"),
      detail=element("div","gt-detail"), bonus=element("b","gt-bonus");
    let tap,dot,adjust;
    if(dispatch){
      dot=element("i","gt-dot");
      label.append(dot);
      tap=action("",()=>dispatch("tap",row.index),simulate?"gt-virtual":"gt-value");
      adjust=element("div","gt-adjust");
      for(const [mark,type] of [["−","minus"],["+","plus"]]){
        adjust.append(action(mark,()=>dispatch(type,row.index)));
      }
    }
    label.append(name);
    box.append(label,value);
    if(tap && !simulate)box.append(tap);
    box.append(detail,bonus);
    if(simulate && tap){
      const controls=element("div","gt-sim-controls");
      controls.append(tap,adjust);
      box.append(controls);
    }else if(adjust)box.append(adjust);
    return {box,name,value,detail,bonus,tap,adjust};
  }
  return frame=>{
    text(title,[frame.title,frame.mode].filter(Boolean).join(" · "));
    title.hidden=!title.textContent;
    text(time,frame.clock);
    time.hidden=!frame.clock;
    text(message,frame.message);
    const n=frame.rows.length, cols=n<3?n:n<=4?2:n<=9?3:4;
    grid.dataset.count=n;
    grid.style.setProperty("--cols",cols);
    grid.style.setProperty("--rows",Math.ceil(n/cols));
    frame.rows.forEach((r,i)=>{
      const id=r.index??i;
      if(!seats.has(id))seats.set(id,seat(r));
      const {box,name,value,detail,bonus,tap,adjust}=seats.get(id);
      if(grid.children[i]!==box)grid.insertBefore(box,grid.children[i]??null);
      box.style.setProperty("--team",r.color);
      box.style.setProperty("--led",r.light??"transparent");
      box.classList.toggle("gt-highlight",!!r.highlight);
      text(name,r.name);
      text(value,r.score);
      text(detail,r.detail);
      text(bonus,r.bonus);
      bonus.hidden=!r.bonus;
      const long=String(r.score).length>3;
      value.classList.toggle("gt-long",long);
      value.hidden=!!tap && !simulate && !!r.tap;
      if(tap){
        tap.hidden=!r.tap;
        tap.disabled=!!r.disabled;
        tap.classList.toggle("gt-long",!simulate && long);
        text(tap,simulate?r.pod:r.score);
        tap.setAttribute("aria-label",simulate?"Virtual pod "+r.pod+" · "+r.name+" · "+r.tapLabel:r.name+" · "+r.tapLabel);
        adjust.hidden=!r.correct;
        adjust.firstElementChild.setAttribute("aria-label","Subtract point from "+r.name);
        adjust.lastElementChild.setAttribute("aria-label","Add point to "+r.name);
      }
    });
    while(grid.children.length>n)grid.lastElementChild.remove();
  };
}
