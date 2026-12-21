// All coordinates are relative to the original, untransformed rows. Swapping
// on the moving edge avoids oscillation when a long title wraps to two lines.
export function dropIndex(boxes,from,dy){
  const mid=b=>(b.top+b.bottom)/2;
  let i=from;
  while(i+1<boxes.length && boxes[from].bottom+dy>mid(boxes[i+1]))i++;
  while(i>0 && boxes[from].top+dy<mid(boxes[i-1]))i--;
  return i;
}
export function edgeSpeed(y,top,bottom){
  const edge=Math.min(72,(bottom-top)/4);
  const speed=distance=>Math.max(0,Math.min(1,1-distance/edge))**2;
  return 900*(speed(bottom-y)-speed(y-top));
}

// The handle owns the pointer. Keep real DOM order and storage untouched
// through the preview. Only pointerup can commit a move.
export function dragRows(host,move){
  let drag,frame;
  function viewport(){
    const container=host.closest("#c-drawer-scroll");
    return container ? {container,...boundsOf(container)} : {container:window,start:0,end:window.innerHeight};
  }
  function boundsOf(container){
    const {top,bottom}=container.getBoundingClientRect();
    return {start:top,end:bottom};
  }
  function preview(){
    const {rows,boxes,from,y,offset}=drag;
    const first=boxes[0],last=boxes.at(-1),box=boxes[from];
    const top=host.getBoundingClientRect().top;
    // Keep the lifted title readable even while the finger scrolls at an edge.
    const desired=y-offset+box.top;
    const {start,end}=viewport();
    const visible=Math.max(start+4,Math.min(end-box.height-4,desired));
    const dy=Math.max(first.top-box.top,Math.min(last.bottom-box.bottom,visible-top-box.top));
    const to=dropIndex(boxes,from,dy);
    const row=rows[from];
    row.style.transform="translateY("+dy+"px)";
    if(drag.to===to)return;
    drag.to=to;
    row.querySelector("b").textContent=to+1;
    host.style.setProperty("--slot-top",(to>from?boxes[to].bottom-box.height:boxes[to].top)+"px");
    for(const [i,other] of rows.entries()){
      if(i===from)continue;
      const shift=i>from && i<=to?-1:i<from && i>=to?1:0;
      other.style.transform="translateY("+shift*box.height+"px)";
      other.querySelector("b").textContent=i+1+shift;
    }
  }
  function scroll(now){
    if(!drag || !drag.active)return;
    const {container,start,end}=viewport();
    const speed=edgeSpeed(drag.y,start,end);
    const bounds=host.getBoundingClientRect();
    if((speed<0 && bounds.top<start) || (speed>0 && bounds.bottom>end)){
      container.scrollBy(0,speed*Math.min(now-drag.time,32)/1000);
      preview();
    }
    drag.time=now;
    frame=requestAnimationFrame(scroll);
  }
  function finish(commit=false){
    if(!drag)return;
    const {rows,from,to,active,handle,pointer}=drag;
    drag=null;
    if(handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer);
    if(!active)return;
    cancelAnimationFrame(frame);
    const releaseTop=rows[from].getBoundingClientRect().top;
    host.classList.remove("pl-dragging");
    host.style.removeProperty("--slot-top");
    host.style.removeProperty("--slot-height");
    rows[from].classList.remove("pl-lift");
    for(const [i,row] of rows.entries()){
      row.style.removeProperty("transform");
      row.querySelector("b").textContent=i+1;
    }
    if(commit && to!==from)move(from,to,false,releaseTop);
  }
  let swallowClick=false;
  host.addEventListener("click",e=>{
    if(swallowClick && e.detail){
      e.preventDefault();
      e.stopPropagation();
    }
    swallowClick=false;
  },true);
  host.addEventListener("pointerdown",e=>{
    swallowClick=false;
    const handle=e.target.closest(".pl-grip");
    if(!handle || handle.disabled || !e.isPrimary || e.button!==0 || drag)return;
    const rows=[...host.children],from=rows.indexOf(handle.closest(".pl-row"));
    for(const row of rows)for(const animation of row.getAnimations())animation.cancel();
    const top=host.getBoundingClientRect().top;
    const boxes=rows.map(row=>{
      const b=row.getBoundingClientRect();
      return {top:b.top-top,bottom:b.bottom-top,height:b.height};
    });
    handle.setPointerCapture(e.pointerId);
    drag={handle,rows,boxes,from,pointer:e.pointerId,offset:e.clientY-top,y:e.clientY};
  });
  host.addEventListener("pointermove",e=>{
    if(!drag || drag.pointer!==e.pointerId)return;
    if(!drag.active){
      if(Math.abs(e.clientY-drag.y)<5)return;
      const {rows,from,boxes,handle}=drag;
      drag.active=true;
      drag.time=performance.now();
      host.classList.add("pl-dragging");
      host.style.setProperty("--slot-height",boxes[from].height+"px");
      rows[from].classList.add("pl-lift");
      // A drag ending over its own handle must not also open the move menu.
      swallowClick=true;
      frame=requestAnimationFrame(scroll);
    }
    drag.y=e.clientY;
    preview();
  });
  host.addEventListener("pointerup",e=>{
    if(drag?.pointer!==e.pointerId)return;
    if(drag.active){drag.y=e.clientY;preview();}
    finish(true);
  });
  const cancel=()=>finish();
  for(const type of ["pointercancel","lostpointercapture"])host.addEventListener(type,e=>{
    if(drag?.pointer===e.pointerId)cancel();
  });
  window.addEventListener("keydown",e=>{if(e.key==="Escape")cancel();});
  for(const type of ["resize","blur","pod-inactive","pagehide"])window.addEventListener(type,cancel);
  document.addEventListener("visibilitychange",cancel);
  return cancel;
}
