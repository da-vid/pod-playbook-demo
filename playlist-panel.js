import {quickLabel} from "./quick-setup.js";
import {dragRows} from "./playlist-drag.js?v=92";
import {pinEntry,playlistStore} from "./playlist-store.js?v=100";
import {make,button,iconButton} from "./coach-ui.js?v=100";

export function upwardSwipe(dx,dy){return dy<=-32 && Math.abs(dx)<-dy;}

export function playlistPanel({personal,$,activity,browse,addActivities,show,play,showDialog,dismiss,removed,menu}){
  const store=playlistStore(personal,bar);
  const q=store.queue;
  function bar(){
    const size=q.list.items.length;
    $("queue").hidden=!size || !!q.list.finished || !!q.list.closed;
    $("queue-count").textContent="Playlist · "+(q.list.cursor ? (q.index+1)+" of "+size : size+" "+(size===1?"activity":"activities"));
    $("queue-title").textContent=q.current?.preset ?? q.current?.name ?? "";
    $("queue-go").textContent=q.list.cursor?"Continue →":"Start →";
    $("pl-warning").textContent=store.warning;
  }
  function append(row,feedback){
    function commit(fresh=false){
      q.add(row,{fresh});
      feedback();
    }
    if(!q.list.finished)return commit();
    const warning=q.list.dirty?"Starting fresh discards unsaved changes.":"The saved version stays unchanged.";
    ask("Where should "+row.name+" go?",
      "Continue the finished playlist at this activity or start a new one. "+warning,
      "Continue playlist",()=>commit(),undefined,()=>commit(true),"Start fresh");
  }
  function add(entry,control){
    append(pinEntry(entry),()=>{
      clearTimeout(control.feedback);
      control.textContent="✓";
      control.feedback=setTimeout(()=>control.textContent="+",900);
      if(store.warning)$("notice").textContent=store.warning;
    });
  }
  function detail(item,playlistId,preset,capture){
    const control=$("pl-append"),status=$("pl-added");
    const label=playlistId?"＋ Add again":"＋ Add to playlist";
    function reset(){
      control.textContent=label;
      control.classList.remove("pl-done");
    }
    clearTimeout(control.feedback);
    reset();
    status.textContent="";
    control.hidden=!!item.draft;
    control.onclick=()=>{
      const setup=capture?.();
      if(capture && !setup){
        status.textContent="Check your settings before adding.";
        status.classList.remove("ar-sr");
        return;
      }
      const row=playlistId?q.current:pinEntry({base:item,preset,setup});
      append(row,()=>added(row));
    };
    function added(row){
      clearTimeout(control.feedback);
      control.textContent="✓ Added · #"+q.list.items.length;
      control.classList.add("pl-done");
      control.feedback=setTimeout(reset,1800);
      status.textContent=row.name+" added to playlist at position "+q.list.items.length+".";
      status.classList.toggle("ar-sr",!store.warning);
      if(store.warning)status.textContent+=" "+store.warning;
    }
  }
  function open(){
    show();
    draw();
  }
  const dialog=$("pl-dialog"),input=$("pl-title");
  $("pl-cancel").onclick=()=>dialog.close();
  function ask(title,help,action,commit,name,copy,copyLabel="Save as new"){
    $("pl-question").textContent=title;
    $("pl-help").textContent=help;
    $("pl-confirm").textContent=action;
    $("pl-label").hidden=name===undefined;
    input.value=name??"";
    $("pl-copy").hidden=!copy;
    $("pl-copy").textContent=copyLabel;
    $("pl-error").textContent="";
    function submit(fn){
      try{fn(input.value);}
      catch(error){$("pl-error").textContent=error.message;return;}
      dialog.close();
      if(!$("playlists").hidden)draw();
    }
    $("pl-form").onsubmit=e=>{e.preventDefault();submit(commit);};
    $("pl-copy").onclick=()=>submit(copy);
    showDialog("pl-dialog");
    if(name!==undefined)input.select();
    else $("pl-cancel").focus();
  }
  const host=$("pl-rows");
  const cancelDrag=dragRows(host,move);
  function move(from,to,buttons=false,releaseTop){
    if(from===to || to<0 || to>=q.list.items.length)return;
    const row=q.list.items[from];
    q.move(row.id,to-from);
    draw();
    const next=host.children[to],handle=next.querySelector(".pl-grip");
    if(buttons)handle.click();
    handle.focus({preventScroll:true});
    next.scrollIntoView({block:"nearest"});
    $("pl-speak").textContent=row.name+" moved to position "+(to+1)+" of "+q.list.items.length;
    if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches){
      const dy=releaseTop===undefined ? 0 : releaseTop-next.getBoundingClientRect().top;
      next.animate([
        {transform:"translateY("+dy+"px)",backgroundColor:"#d7efcc",borderRadius:"14px"},
        {transform:"translateY(0)",backgroundColor:"transparent",borderRadius:"14px"}
      ],{duration:320,easing:"cubic-bezier(.2,.8,.3,1)"});
    }
  }
  function entry(row,i){
    const line=make("li",undefined,"pl-row");
    if(row.id===q.current.id)line.setAttribute("aria-current","step");
    const pick=button("",()=>{
      if(drawer.open)dismiss("drawer",()=>play(row.id));
      else play(row.id);
    },"pl-pick");
    const title=make("span");
    const quick=row.sourceId==="quick-drill" && row.options?.settings?.mode;
    const n=row.options?.players;
    const count=n && row.override && n+" "+(n===1?"participant":"participants");
    title.append(make("strong",row.name),make("small",[row.preset,quick?quickLabel(row.options):count,"Setup →"].filter(Boolean).join(" · ")));
    pick.append(make("b",String(i+1)),title);
    const moves=make("div",undefined,"pl-moves");
    moves.hidden=true;
    const grip=button("",()=>{
      moves.hidden=!moves.hidden;
      grip.setAttribute("aria-expanded",String(!moves.hidden));
    },"pl-grip");
    grip.append(make("span"));
    grip.title="Drag to reorder or tap for move buttons";
    grip.disabled=q.list.items.length===1;
    grip.setAttribute("aria-label","Reorder "+(i+1)+" · "+row.name);
    grip.setAttribute("aria-expanded","false");
    grip.setAttribute("aria-describedby","c-pl-hint");
    grip.onkeydown=e=>{
      const to={ArrowUp:i-1,ArrowDown:i+1,Home:0,End:q.list.items.length-1}[e.key];
      if(to===undefined)return;
      e.preventDefault();
      move(i,to);
    };
    const up=button("↑ Move up",()=>move(i,i-1,true),"pl-up");
    const down=button("↓ Move down",()=>move(i,i+1,true),"pl-down");
    up.disabled=i===0;
    down.disabled=i===q.list.items.length-1;
    moves.append(up,down);
    const remove=button("×",()=>{
      q.remove(row.id);
      removed(row.id);
      draw();
      (host.children[Math.min(i,host.children.length-1)]?.querySelector(".pl-pick") ??
        (drawer.open?$("drawer-close"):$("pl-add"))).focus({preventScroll:true});
    },"pl-action pl-remove");
    remove.setAttribute("aria-label","Remove "+(i+1)+" · "+row.name);
    remove.title="Remove from playlist";
    line.append(grip,pick,remove,moves);
    return line;
  }
  function load(saved){
    const select=()=>{store.load(saved.id);draw();window.scrollTo(0,0);};
    const {items,origin,dirty}=q.list;
    if(!dirty || (!items.length && !origin))return select();
    if(origin===saved.id)ask("Restore "+saved.name+"?",
      "Discard your edits and go back to the last saved version.","Restore",select);
    else ask("Replace current playlist?",
      "Your unsaved changes will be lost. Saved playlists will stay as they are.","Replace",select);
  }
  function savedRow(saved){
    const line=make("div",undefined,"pl-template");
    const active=q.list.origin===saved.id;
    const updated=store.newer(saved.id);
    const current=active && !q.list.dirty && !updated;
    const pick=button("",()=>current ? window.scrollTo(0,0) : load(saved),"pl-load");
    const action=current?"Current ↑":updated?"Load updated":active?"Restore saved":"Load →";
    pick.append(make("strong",saved.name),make("small",sizeLabel(saved.items.length)+" · "+action));
    const remove=button("Delete",()=>ask("Delete "+saved.name+"?",
      "This removes the saved playlist. Your current activities will stay in place.","Delete",()=>store.remove(saved.id)),"pl-action");
    remove.setAttribute("aria-label","Delete saved playlist "+saved.name);
    const star=button("",()=>{
      activity.toggle(key);
      paintStar();
    },"lib-star");
    const key="playlist-"+saved.id;
    function paintStar(){
      star.textContent=activity.has(key)?"★":"☆";
      star.setAttribute("aria-pressed",String(activity.has(key)));
    }
    star.setAttribute("aria-label","Favorite "+saved.name);
    paintStar();
    const more=iconButton(button("",()=>menu({id:key,playlist:saved,definition:{name:saved.name}}),"pl-action"),"menu","More options for "+saved.name,true);
    more.setAttribute("aria-haspopup","dialog");
    line.append(star,pick,more,remove);
    return line;
  }
  const sizeLabel=n=>n+" "+(n===1?"activity":"activities");
  const players=$("pl-players");
  for(let n=1;n<=12;n++)players.add(new Option(n,n));
  players.onchange=()=>{q.players(Number(players.value)||null);draw();};
  function draw(){
    cancelDrag();
    players.value=q.list.players??"";
    const {items,cursor,origin,dirty,finished}=q.list;
    const saved=store.saved.find(s=>s.id===origin);
    const n=items.length;
    $("pl-name").textContent=saved?.name??(n?"Current playlist":"Build a playlist");
    $("pl-position").textContent=[finished?"Finished":cursor?"Activity "+(q.index+1)+" of "+n:sizeLabel(n),
      saved && (dirty?"Unsaved changes":store.newer(origin)?"Saved version changed":"Saved")].filter(Boolean).join(" · ");
    $("pl-hint").hidden=n<2;
    $("pl-go").hidden=!n;
    $("pl-clear").hidden=!n && !saved && !q.list.players;
    $("pl-save").hidden=!n && !(saved && dirty);
    $("pl-restore").hidden=!!n || !saved || !dirty;
    $("pl-restore").onclick=()=>load(saved);
    $("pl-empty").textContent=n ? "" : !saved ? "Tap + on a card or Add to playlist on a drill page." :
      dirty && saved.items.length ? "You removed every activity. The saved version still has "+sizeLabel(saved.items.length)+"." :
      "This playlist is empty. Add an activity to get started.";
    $("pl-go").textContent=(q.list.closed?"Resume playlist":cursor?"Continue":finished?"Restart":"Start")+" →";
    const emptying=!n && saved?.items.length>0;
    $("pl-save").textContent=emptying?"Save empty":!saved?"Save playlist":dirty?"Save changes":"Save options";
    $("pl-save").onclick=()=>emptying ? ask("Save "+saved.name+" empty?",
      "Remove all saved activities and keep the playlist name and player settings.","Save empty",()=>store.save(saved.name,origin))
      : ask($("pl-save").textContent,
      !saved?"Reuse these activities and settings on this device.":store.newer(origin)?"The saved version changed. Update replaces it with this practice.":n?"Update the saved playlist or choose a new name for a copy.":"Keep the playlist empty with these player settings.",
      saved?"Update":"Save",name=>store.save(name,origin),saved?.name??"",saved && n && (name=>store.save(name)));
    host.replaceChildren(...items.map(entry));
    if(drawer.open){
      $("drawer-title").textContent=saved?.name??"Playlist";
      $("drawer-empty").hidden=!!n;
      return;
    }
    $("pl-saved").replaceChildren(...store.saved.map(savedRow));
    if(!store.saved.length)$("pl-saved").append(make("p","Save a playlist to use it again. Changes during play stay in your working copy.","pl-hint"));
  }
  $("pl-clear").onclick=()=>ask("Start a new playlist?",
    "Clear the current activities and player count. Unsaved changes will be lost. Saved playlists will stay available.",
    "Start fresh",()=>store.clear());
  $("playlists-tab").onclick=open;

  // Keep a single occurrence editor so the drawer and full page share every
  // drag, keyboard, focus and removal behavior, including duplicate rows.
  const drawer=$("drawer"),view=$("queue-view"),scroll=$("drawer-scroll");
  const anchor=document.createComment("playlist rows");
  const parts=[$("pl-hint"),$("pl-speak"),host];
  parts[0].before(anchor);
  function reveal(){
    if(!q.current || drawer.open)return;
    scroll.append(...parts);
    showDialog("drawer");
    draw();
    scroll.scrollTop=0;
    host.querySelector("[aria-current]")?.scrollIntoView({block:"nearest"});
  }
  drawer.addEventListener("close",()=>{
    cancelDrag();
    anchor.after(...parts);
  });
  $("drawer-close").onclick=()=>drawer.close();
  $("drawer-away").onclick=()=>dismiss("drawer",()=>q.close());
  const header=$("drawer-title").parentElement;
  let drag;
  header.onpointerdown=e=>{
    if(!e.isPrimary || e.button || e.target.closest("button"))return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    header.setPointerCapture(e.pointerId);
  };
  header.onpointercancel=()=>{drag=null;};
  header.onpointerup=e=>{
    if(drag?.id===e.pointerId && upwardSwipe(e.clientX-drag.x,drag.y-e.clientY))drawer.close();
    drag=null;
  };
  $("drawer-manage").onclick=()=>dismiss("drawer",open);
  let touch;
  view.onpointerdown=e=>{
    if(!e.isPrimary || e.button)return;
    touch={x:e.clientX,y:e.clientY,id:e.pointerId};
    view.setPointerCapture(e.pointerId);
  };
  view.onpointercancel=()=>{touch=null;};
  view.onpointerup=e=>{
    if(touch?.id===e.pointerId && upwardSwipe(e.clientX-touch.x,e.clientY-touch.y))reveal();
    touch=null;
  };
  view.onclick=reveal;
  $("pl-back").onclick=browse;
  $("pl-add").onclick=addActivities;
  $("queue-go").onclick=$("pl-go").onclick=()=>play(q.current.id);
  function results(id){
    const next=q.list.items[q.index+1];
    $("pl-next").hidden=!id;
    $("pl-next").textContent=next?"Next drill →":"Restart playlist";
    $("pl-finish").hidden=!id || !!next;
  }
  $("pl-next").onclick=()=>play((q.list.items[q.index+1]??q.list.items[0]).id);
  $("pl-finish").onclick=()=>{q.finish();browse();};
  bar();
  function openSaved(saved){
    open();
    if(q.list.origin!==saved.id)load(saved);
  }
  return {open,openSaved,refresh:draw,get saved(){return store.saved;},add,detail,results,cancelDrag,queue:q};
}
