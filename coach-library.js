import {playlistCards} from "./playlist-store.js?v=90";
import {catalog as tools,gameMode} from "./game-settings.js?v=83";
import {iconButton,isTrainingTool,collections,dragShelf,rolesOf,countText,make,button} from "./coach-ui.js?v=90";
import {libraryControls} from "./library-filters.js?v=85";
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
export function bindLibrary({personal,$,lists,starters,native,labels,activity,presets,openKit,open,add,isVisible,hasDraft,reopen}){
  let rows=[],filter="browse";
  const controls=libraryControls($,list);
  const activities=()=>[...rows,...tools,...presets.entries([...rows,...tools]),...playlistCards(lists.saved)];
  function list() {
    $("create").textContent=hasDraft() ? "Create · "+hasDraft()+(hasDraft()===1?" draft":" drafts") : "Create with AI";
    $("create").classList.toggle("c-new",!hasDraft());
    const extras=presets.entries([...rows,...tools]);
    const source=filter==="presets" ? extras : filter==="games" ? tools :
      filter==="browse" ? [...rows,...tools,...extras,...playlistCards(lists.saved)] : rows;
    const drills=filter!=="games" && filter!=="presets";
    const available=drills && controls.fits ? labels().length : undefined;
    const candidates=source.filter(({definition:d,saved,id,tool,preset,playlist})=>{
      if(available!=null && (playlist || tool || preset || hardwareBlocker(d) || !layouts(d).some(court=>rolesOf(court).length<=available)))return false;
      if(filter==="training")return isTrainingTool({definition:d,id});
      if(filter==="saved")return saved;
      return true;
    });
    const visible=controls.apply(candidates,available,drills);
    $("show-matches").textContent="Show "+visible.length+(visible.length===1 ? " result" : " results");
    const filtered=$("query").value.trim() || !$("clear").hidden;
    function tile(entry,quick=false){
      const box=make("div",undefined,"c-tile");
      const {definition:d,category,style,saved}=entry;
      const special=entry.preset || entry.tool;
      const name=entry.preset?.name??d.name;
      const card=button("",()=>open(entry),"c-card");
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
      const star=iconButton(button("",()=>{
        activity.toggle(entry.id);
        list();
        const replacement=[...$("list").querySelectorAll(".c-star")].find(b=>b.dataset.drill===entry.id);
        replacement?.focus({preventScroll:true});
      },"c-star"),"star","Favorite "+name,true);
      star.dataset.drill=entry.id;
      star.setAttribute("aria-pressed",String(activity.has(entry.id)));
      const plus=button("+",()=>add(entry,plus),"c-add");
      plus.dataset.id=entry.id;
      plus.title="Add to playlist";
      plus.setAttribute("aria-label","Add "+name+" to playlist");
      box.append(card,star);
      if(!entry.playlist)box.append(plus);
      if(quick && !entry.playlist)box.append(iconButton(button("",()=>{
        open(entry,true);
      },"c-quick"),"play","Quick setup "+name,true));
      return box;
    }
    const browse=filter==="browse" && !filtered;
    const host=$("list");
    const expanded=new Set([...host.querySelectorAll(".c-shelf.expanded")].map(s=>s.ariaLabel));
    const offsets=new Map([...host.querySelectorAll(".c-shelf")].map(s=>[s.ariaLabel,s.scrollLeft]));
    host.classList.toggle("explore",browse);
    host.classList.toggle("gt-cards",filter==="games");
    const cards=browse ? collections(visible,activity).map(({title,items,quick})=>{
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
      scroller.append(...items.map(e=>tile(e,quick)));
      dragShelf(scroller);
      section.append(head,scroller);
      return section;
    }) : visible.map(entry=>tile(entry,filter==="training" || filter==="games" || !!entry.preset));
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
    host.replaceChildren(...cards);
    for(const row of host.querySelectorAll(".c-shelf"))row.scrollLeft=offsets.get(row.ariaLabel)??0;
    $("removed").hidden = filter !== "saved" || !$("restore").childElementCount;
  }
  async function changeRemoval(id, removed) {
    try { setRemoved(personal, id, removed); }
    catch {
      $(removed ? "remove-status" : "notice").textContent = "Couldn’t update this saved drill. Check browser storage and retry.";
      return;
    }
    await reopen();
    if (!$("notice").textContent) $("notice").textContent = removed
      ? "Drill removed. Restore it under My drills → Removed drills." : "Drill restored.";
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
    try{
      const changed=await official.update();
      if(idle()){
        checkedAt=Date.now();
        if(changed){
          rows=[...official.rows(),...rows.filter(r=>r.saved)];
          controls.options(rows);
          list();
        }
        if(manual || changed)$("notice").textContent=changed ? "Drill library updated." : "Your library is up to date.";
      }
    }catch{
      if(manual && idle())$("notice").textContent="Couldn’t update. Your offline drills are still available.";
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
    list();
    const {entries,failed}=await (opening??=loadStarters());
    official?.activate();
    rows=official ? official.rows() : [...entries];
    $("notice").textContent=failed.length ? "Could not load "+failed.join(", ")+". Refresh to retry." : "";
    try {
      personal.prune();
      const revisions=readRevisions(personal);
      const removed=readRevisions(personal,{removed:true});
      $("restore").replaceChildren(...removed.map(r => {
        const line=make("div",undefined,"c-role");
        line.append(make("span",r.definition.name+" · "+new Date(r.savedAt).toLocaleString()),
          button("Restore",()=>void changeRemoval(r.id,false),"c-link"));
        return line;
      }));
      for (const r of revisions) rows.push({id:"saved-"+(r.drillId ?? r.id),revisionId:r.id,savedAt:r.savedAt,saved:true,definition:r.definition,
        category:"My drill",style:new Date(r.savedAt).toLocaleDateString()});
    } catch { $("notice").textContent="Local drills unavailable in this browser."; }
    presets.migrate([...rows,...tools,...readRevisions(personal,{removed:true}).map(r=>({
      id:"saved-"+(r.drillId??r.id),revisionId:r.id,definition:r.definition
    }))]);
    controls.options(rows);
    list();
    if(native && window.top===window)void checkUpdates();
  }
  $("query").oninput=list;
  function chooseView(view){
    filter=view;
    for(const tab of $("filters").querySelectorAll("[data-filter]"))tab.setAttribute("aria-pressed",tab.dataset.filter===view);
  }
  for(const tab of $("filters").querySelectorAll("[data-filter]"))tab.onclick=()=>{chooseView(tab.dataset.filter);list();};

  return {
    list,load,activities,
    get rows(){return rows;},
    get selected(){return controls.selected;},
    remove(id){return changeRemoval(id,true);},
    reset(){controls.reset();chooseView("browse");},
    remember(entry){
      const index=rows.findIndex(r=>r.id===entry.id);
      if(index<0)rows.push(entry);
      else rows[index]=entry;
    }
  };
}
