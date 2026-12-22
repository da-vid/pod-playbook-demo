import {iconButton,make} from "./coach-ui.js?v=100";

export function libraryChrome(screen,draft=false){
  return {nav:["library","author","playlists"].includes(screen),
    bar:screen==="library" || (screen==="detail" && !draft)};
}

export function libraryNavigation(root,$){
  const links=[["library-tab","library","grid","Browse"],["playlists-tab","playlists","list","Playlists"],
    ["saved-tab","directory","star","Saved"],["create","author","plus","Create"]];
  for(const [id,,icon,name] of links)iconButton($(id),icon,name);
  for(const id of ["playlists-tab","create"])$(id).addEventListener("click",event=>{
    if($(id).hasAttribute("aria-current"))event.stopImmediatePropagation();
  },true);
  return {
    show(screen,draft,saved=false){
      const {nav,bar}=libraryChrome(screen,draft);
      root.dataset.view=screen;
      root.classList.toggle("with-nav",nav);
      $("primary").hidden=!nav;
      $("queue-slot").hidden=!bar;
      for(const [id,destination] of links){
        if(destination===(screen==="library" && saved ? "directory" : screen))$(id).setAttribute("aria-current","page");
        else $(id).removeAttribute("aria-current");
      }
    }
  };
}

const directory=[
  ["collections","folder","Collections","Drills and games grouped together"],
  ["presets","controls","Presets","Drills and games with your settings"],
  ["saved","books","My drills","Drills you’ve created or remixed"],
  ["drafts","edit","Drafts","Drills still in progress"]
];

export function savedDirectory(host,enter){
  const entries=directory.map(([key,icon,label,hint])=>{
    const row=host.querySelector("[data-filter="+key+"], #c-"+key);
    iconButton(row,icon,label,true);
    row.removeAttribute("aria-label");
    row.removeAttribute("title");
    const copy=make("span"),count=make("span",0,"n-total");
    copy.append(make("strong",label),make("small",hint));
    row.append(copy,count);
    if(row.dataset.filter)row.onclick=()=>enter(key);
    return [key,count];
  });
  return counts=>{
    for(const [key,node] of entries)node.textContent=counts[key];
  };
}

export function cardHold(open,clock=globalThis){
  let x,y,timer,held=false;
  function end(){clock.clearTimeout(timer);}
  return {
    start(left,top){
      end();
      x=left;y=top;held=false;
      timer=clock.setTimeout(()=>{held=true;open();},520);
    },
    move(left,top){if(Math.hypot(left-x,top-y)>7)end();},
    end,
    consume(){const prevent=held;held=false;return prevent;}
  };
}

export function bindCardHold(card,open){
  const hold=cardHold(()=>{if(card.isConnected && card.getClientRects().length)open();});
  card.onpointerdown=e=>{
    if(e.button || !e.isPrimary)return hold.end();
    hold.start(e.clientX,e.clientY);
  };
  card.onpointermove=e=>hold.move(e.clientX,e.clientY);
  card.onpointerup=card.onpointerleave=card.onpointercancel=hold.end;
  card.oncontextmenu=e=>e.preventDefault();
  card.addEventListener("click",e=>{
    if(hold.consume() && e.detail){
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },true);
}

export function savedRow(lib,entry){
  if(entry.playlist)return lib.get("playlist",entry.playlist.id);
  if(entry.preset)return lib.get("preset",entry.id);
  if(entry.saved)return lib.get("drill",entry.id);
}

export function favoriteTarget(item,preset,available=true){
  if(item.draft || !available)return null;
  return preset ?? {id:item.id,name:item.definition.name};
}
export function showFavorite(control,activity,item,preset,available){
  const target=favoriteTarget(item,preset,available);
  control.hidden=!target;
  if(!target)return;
  iconButton(control,"star","Favorite "+target.name,true);
  const paint=()=>control.setAttribute("aria-pressed",String(activity.has(target.id)));
  control.onclick=()=>{activity.toggle(target.id);paint();};
  paint();
}
