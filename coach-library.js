import {bindCardHold} from "./library-navigation.js?v=92";
import {catalogGroups,showCatalog,collectionMatches} from "./library-catalog.js?v=92";
import {playlistCards} from "./playlist-store.js?v=90";
import {catalog as tools,gameMode} from "./game-settings.js?v=83";
import {iconButton,collections,dragShelf,rolesOf,countText,make,button} from "./coach-ui.js?v=92";
import {libraryControls} from "./library-filters.js?v=92";
import {layouts} from "./engine/practice.js?v=79";
import {readRevisions,setRemoved,parseDraft} from "./drill-drafts.js?v=90";
import {cover,toolCover} from "./coach-art.js?v=83";
import {hardwareBlocker} from "./pod-run.js?v=86";

const categories = {
  "green-chase":["Reaction","Two teams"],
  "first-step-showdown":["Footwork","Head to head"],
  "late-call":["Decision making","Coach led"],
  "color-shuffle":["Memory","Solo"],
  "bank-or-bust":["Risk & reward","Head to head"],
};

// Navigation stays with the coach. Browsing, filtering and activating a
// verified catalog are local to the library, including its personal copies.
export function bindLibrary({personal,$,lists,changed,starters,native,labels,activity,presets,openKit,open,add,isVisible,hasDraft,reopen,browse,back,menu,collection}){
  let rows=[],filter="browse",groups;
  function categoriesChanged(){
    controls.options(rows);
    changed();
    groups=catalogGroups(rows);
    const offsets=[...$("shortcuts").children].map(el=>el.scrollLeft);
    showCatalog($("shortcuts"),groups,group=>enter(group.sport ? "sport:"+group.sport : group.view));
    [...$("shortcuts").children].forEach((el,i)=>el.scrollLeft=offsets[i]??0);
  }
  const controls=libraryControls($,list);
  const expanded=new Set(),offsets=new Map();
  const activities=()=>[...rows,...tools,...presets.entries([...rows,...tools]),...playlistCards(lists.saved)];
  function list() {
    const pending=hasDraft();
    $("drafts").textContent="Drafts"+(pending?" · "+pending:"");
    const extras=presets.entries([...rows,...tools]);
    const source=filter==="presets" ? extras : filter==="games" ? tools :
      filter==="browse" ? [...rows,...tools,...extras,...playlistCards(lists.saved)] : rows;
    const drills=filter!=="games" && filter!=="presets";
    const available=drills && controls.fits ? labels().length : undefined;
    const subset=groups?.activities.find(group=>group.view===filter)?.ids;
    const candidates=source.filter(({definition:d,saved,id,tool,preset,playlist})=>{
      if(available!=null && (playlist || tool || preset || hardwareBlocker(d) || !layouts(d).some(court=>rolesOf(court).length<=available)))return false;
      if(subset)return subset.has(id);
      if(filter==="saved")return saved;
      return true;
    });
    const visible=controls.apply(candidates,available,drills);
    const matches=collectionMatches(personal.list("collection"),$("query").value,
      filter!=="browse" || !$("clear").hidden || !$("include").hidden);
    const total=visible.length+matches.length;
    $("show-matches").textContent="Show "+total+(total===1 ? " result" : " results");
    const filtered=$("query").value.trim() || !$("clear").hidden;
    function tile(entry){
      const box=make("div",undefined,"c-tile");
      const {definition:d,category,style,saved}=entry;
      const special=entry.preset || entry.tool;
      const name=entry.preset?.name??d.name;
      const card=button("",()=>open(entry),"c-card");
      bindCardHold(card,()=>menu(entry));
      const art=make("div",undefined,"c-art");
      if(entry.playlist){
        art.classList.add("lib-stack");
        const n=entry.playlist.items.length;
        art.append(make("span","Playlist","c-count"));
        const copy=make("span",undefined,"c-copy");
        copy.append(make("strong",name),make("span",n+(n===1?" activity":" activities")),make("span",d.instructions,"c-summary"));
        card.append(art,copy);
      }else if(special){
        const tool=(entry.base??entry).tool;
        if(tool){
          art.classList.add("c-custom-art");
          art.dataset.kind=tool;
          art.innerHTML=toolCover(tool);
        }else{
          art.innerHTML=cover(d);
          art.style.background=art.firstElementChild.style.background;
        }
        art.append(make("span",entry.preset ? "Preset" : "Game Tool","c-count"));
        const copy=make("span",undefined,"c-copy");
        copy.append(make("strong",name),make("span",entry.preset ? d.name : d.instructions));
        if(entry.preset){
          const o=entry.preset.options;
          const who=o.settings.kind==="team"?"team":"player";
          const mode=tool ? {pods:"Pods",simulate:"Simulation",screen:"Screen only"}[gameMode(o,false)] :
            o.pods===false ? "Simulation" : "Pods";
          const info=[mode,o.players && o.players+" "+who+(o.players===1?"":"s"),
            o.settings.timed==="timed" && o.settings.duration+" min",o.settings.timed==="open" && "Open play",
            tool==="fastest" && (o.settings.series==="off" ? "Single rounds" : o.settings.rounds+" rounds"),
            o.count && (o.autoPods?"Auto":o.count+" pods"),
            o.settings.seconds && o.settings.seconds+" s",o.settings.moveMs && o.settings.moveMs/1000+" s per light"];
          copy.append(make("span",info.filter(Boolean).join(" · "),"c-summary"));
        }
        card.append(art,copy);
      }else{
        art.innerHTML=cover(d);
        art.style.background=art.firstElementChild.style.background;
        const sizes=[...new Set(layouts(d).map(court=>rolesOf(court).length))].sort((a,b)=>a-b);
        const range=sizes.length>2 && sizes.at(-1)-sizes[0]===sizes.length-1;
        const badge=make("span",range ? sizes[0]+"–"+sizes.at(-1)+" pods" :
          sizes.length===1 ? countText(sizes[0]) : sizes.join(" / ")+" pods","c-count");
        art.append(badge);
        const copy=make("span",undefined,"c-copy");
        copy.append(make("strong",d.name),make("span",d.tags?.format ? [d.tags.skills?.[0],d.tags.format].filter(Boolean).join(" · ") : category+" · "+style));
        if (d.guide?.summary) copy.append(make("span",d.guide.summary,"c-summary"));
        if (entry.fresh && entry.notes) copy.append(make("span",entry.notes));
        card.append(art,copy);
      }
      if (saved) card.classList.add("c-saved");
      const more=iconButton(button("",()=>menu(entry),"n-menu"),"menu","More options for "+name,true);
      more.setAttribute("aria-haspopup","dialog");
      const plus=button("+",()=>add(entry,plus),"c-add");
      plus.dataset.id=entry.id;
      plus.title="Add to playlist";
      plus.setAttribute("aria-label","Add "+name+" to playlist");
      box.append(card,more);
      if(activity.has(entry.id)){
        const star=make("span","★","n-star");
        star.setAttribute("aria-label","Favorite");
        box.append(star);
      }
      if(!entry.playlist)box.append(plus);
      return box;
    }
    const browse=filter==="browse" && !filtered;
    $("explore").hidden=!browse;
    $("location").hidden=browse;
    $("category").textContent=(filter==="browse"?"Results":$("category").dataset.title)+" · "+total;
    const host=$("list");
    for(const shelf of host.querySelectorAll(".c-shelf")){
      if(shelf.classList.contains("expanded"))expanded.add(shelf.ariaLabel);
      else{
        expanded.delete(shelf.ariaLabel);
        offsets.set(shelf.ariaLabel,shelf.scrollLeft);
      }
    }
    host.classList.toggle("explore",browse);
    host.classList.toggle("gt-cards",filter==="games");
    const cards=browse ? collections(visible,activity).map(({title,items})=>{
      const section=make("section"),head=make("div",undefined,"c-line");
      const scroller=make("div",undefined,"c-shelf");
      scroller.setAttribute("aria-label",title);
      scroller.setAttribute("role","region");
      const more=button("See all · "+items.length,()=>{
        const open=more.getAttribute("aria-expanded")==="true";
        more.setAttribute("aria-expanded",String(!open));
        more.textContent=open ? "See all · "+items.length : "Show less";
        scroller.classList.toggle("expanded",!open);
      },"c-show-all");
      more.setAttribute("aria-expanded","false");
      if(expanded.has(title))more.click();
      more.hidden=items.length<2;
      head.append(make("h2",title),more);
      scroller.append(...items.map(tile));
      dragShelf(scroller);
      section.append(head,scroller);
      return section;
    }) : visible.map(tile);
    cards.unshift(...matches.map(row=>iconButton(button("",()=>collection(row),"n-collection"),"folder",row.value.name+" · Collection")));
    if (!cards.length) {
      const empty=make("div",undefined,"c-empty");
      const hint = available!=null ? "No matching drills fit this kit. Connect more pods or clear the filters." :
        filtered ? "No matches in this view." :
        filter==="presets" ? "Choose Save preset in a drill or game setup to keep it here." :
        filter==="saved" ? "Save a drill in Create with AI to see it here." : "Loading drills…";
      empty.append(make("p",hint));
      if (available!=null) empty.append(button("Manage pods",()=>openKit()));
      cards.push(empty);
    }
    // Keep the first playable shelf close to search on a phone.
    const personalLinks=$("personal");
    if(browse)cards.splice(1,0,personalLinks);
    else $("explore").append(personalLinks);
    host.replaceChildren(...cards);
    for(const row of host.querySelectorAll(".c-shelf"))row.scrollLeft=offsets.get(row.ariaLabel)??0;
  }
  async function remove(id) {
    try { setRemoved(personal,id,true); }
    catch {
      $("remove-status").textContent="Couldn’t update this saved drill. Check browser storage and retry.";
      return;
    }
    await reopen();
    if (!$("notice").textContent) $("notice").textContent="Drill removed. Restore it under Settings → Recently Deleted.";
  }
  // A library refresh can only replace cards. Setup, live play, results,
  // the author and their selected definitions keep their original objects.
  const idle=()=>isVisible() && !document.hidden;
  let official,opening,checking=false,checkedAt=0;
  async function checkUpdates(manual=false){
    if(!official || checking || !idle() || (!manual && Date.now()-checkedAt<600000))return;
    checking=true;
    $("update").disabled=true;
    $("update").textContent="Checking…";
    const feedback=message=>{
      if(manual && $("vault").open && !$("about").hidden)$("vault-note").textContent=message;
      else $("notice").textContent=message;
    };
    try{
      const changed=await official.update();
      if(idle()){
        checkedAt=Date.now();
        if(changed){
          rows=[...official.rows(),...rows.filter(r=>r.saved)];
          categoriesChanged();
          list();
        }
        if(manual || changed)feedback(changed ? "Drill library updated." : "Your library is up to date.");
      }
    }catch{
      if(manual && idle())feedback("Couldn’t update. Your offline drills are still available.");
    }finally{
      checking=false;
      $("update").disabled=false;
      $("update").textContent="Check for updates";
    }
  }
  if(native && window.top===window){
    $("update").disabled=true;
    $("update").hidden=false;
    $("update").onclick=()=>checkUpdates(true);
    window.addEventListener("online",()=>checkUpdates());
    document.addEventListener("visibilitychange",()=>checkUpdates());
  }
  async function loadStarters(){
    const raw=await Promise.allSettled(starters.map(async ({url})=>{
      const response=await fetch(url);
      if (!response.ok) throw new Error("Drill unavailable");
      return response.text();
    }));
    if(native && raw.every(r=>r.status==="fulfilled")){
      try{
        const {officialLibrary}=await import("./library-updates.js?v=81");
        const library=officialLibrary({idle});
        await library.open(await (await fetch("library.json")).json(),raw.map(r=>r.value));
        official=library;
        $("update").disabled=false;
        return {entries:library.rows(),failed:[]};
      }catch{
        $("update").hidden=true;
      }
    }
    const entries=[],failed=[];
    raw.forEach((result,i)=>{
      const {id,collection}=starters[i];
      try{
        if(result.status==="rejected")throw result.reason;
        const [category,style]=categories[id] ?? ["Starter","Practice"];
        entries.push({id,collection,category,style,definition:parseDraft(result.value)});
      }catch(error){failed.push(id+" ("+(error?.message ?? "unavailable")+")");}
    });
    return {entries,failed};
  }
  async function load() {
    const {entries,failed}=await (opening??=loadStarters());
    official?.activate();
    rows=official ? official.rows() : [...entries];
    $("notice").textContent=failed.length ? "Could not load "+failed.join(", ")+". Refresh to retry." : "";
    try {
      personal.prune();
      const revisions=readRevisions(personal);
      for (const r of revisions) rows.push({id:"saved-"+(r.drillId ?? r.id),revisionId:r.id,savedAt:r.savedAt,saved:true,definition:r.definition,
        category:"My drill",style:new Date(r.savedAt).toLocaleDateString()});
    } catch { $("notice").textContent="Local drills unavailable in this browser."; }
    presets.migrate([...rows,...tools,...readRevisions(personal,{removed:true}).map(r=>({
      id:"saved-"+(r.drillId??r.id),revisionId:r.id,definition:r.definition
    }))]);
    categoriesChanged();
    list();
    if(native && window.top===window)void checkUpdates();
  }
  $("query").oninput=list;
  let section;
  function restore(view){
    if(view===section)return false;
    section=view;
    controls.reset();
    const sport=view?.startsWith("sport:") && view.slice(6);
    if(sport)controls.sport(sport);
    filter=sport || !view ? "browse" : view;
    $("category").dataset.title=groups?.activities.find(g=>g.view===filter)?.title ??
      ({saved:"My drills",presets:"Presets"})[filter] ?? "Results";
    return true;
  }
  function enter(view){
    browse(view);
    restore(view);
    list();
    window.scrollTo(0,0);
    $("browse").focus({preventScroll:true});
  }
  $("browse").onclick=()=>{
    if(section && back())return;
    controls.reset();
    restore();
    list();
    $("query").focus({preventScroll:true});
  };
  for(const tab of $("personal").querySelectorAll("[data-filter]"))tab.onclick=()=>enter(tab.dataset.filter);

  return {
    list,load,activities,restore,open,
    get rows(){return rows;},
    get selected(){return controls.selected;},
    remove,
    reset(){controls.reset();restore();},
    remember(entry){
      const index=rows.findIndex(r=>r.id===entry.id);
      if(index<0)rows.push(entry);
      else rows[index]=entry;
    }
  };
}
