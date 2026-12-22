import {quickLabel} from "./quick-setup.js";
import {patterns} from "./engine/setting-options.js";
import {librarySelection} from "./starter-library.js?v=100";
import {bindCardHold,savedDirectory} from "./library-navigation.js?v=100";
import {catalogGroups,catalogShelves,directoryCounts,showCatalog,collectionMatches} from "./library-catalog.js?v=100";
import {playlistCards} from "./playlist-store.js?v=100";
import {catalog as tools,gameMode} from "./game-settings.js?v=97";
import {iconButton,lineIcon,dragShelf,rolesOf,countText,make,button} from "./coach-ui.js?v=100";
import {libraryControls} from "./library-filters.js?v=100";
import {layouts} from "./engine/practice.js?v=100";
import {readRevisions,setRemoved,parseDraft} from "./drill-drafts.js?v=100";
import {cover,toolCover} from "./coach-art.js?v=100";
import {hardwareBlocker} from "./pod-run.js?v=100";

const categories = {
  "green-chase":["Reaction","Two teams"],
  "first-step-showdown":["Footwork","Head to head"],
  "late-call":["Decision making","Coach led"],
  "color-shuffle":["Memory","Solo"],
  "bank-or-bust":["Risk & reward","Head to head"],
};

// Navigation stays with the coach. Browsing, filtering and activating a
// verified catalog are local to the library, including its personal copies.
export function bindLibrary({quickRuns,personal,$,lists,changed,starters,native,labels,activity,presets,openKit,open,add,isVisible,hasDraft,reopen,browse,back,menu,collection}){
  let rows=[],filter="browse",groups;
  function categoriesChanged(){
    controls.options(librarySelection(rows,true));
    changed();
    groups=catalogGroups(rows);
    const offsets=[...$("shortcuts").children].map(el=>el.scrollLeft);
    showCatalog($("shortcuts"),groups,group=>enter(group.sport ? "sport:"+group.sport : group.view));
    [...$("shortcuts").children].forEach((el,i)=>el.scrollLeft=offsets[i]??0);
  }
  const controls=libraryControls($,list);
  const expanded=new Set(),offsets=new Map();
  const activities=()=>[...rows,...tools,...presets.entries([...rows,...tools]),...playlistCards(lists.saved)];
  const showCounts=savedDirectory($("personal"),enter);
  function list() {
    const directory=filter==="directory";
    const extras=presets.entries([...rows,...tools]);
    const source=filter==="presets" ? extras : filter==="games" ? tools :
      filter==="browse" || directory ? [...rows,...tools,...extras,...playlistCards(lists.saved)] : rows;
    const drills=!directory && filter!=="games" && filter!=="presets";
    const available=drills && controls.fits ? labels().length : undefined;
    const subset=groups?.activities.find(group=>group.view===filter)?.ids;
    const candidates=source.filter(({definition:d,saved,id,tool,preset,playlist})=>{
      if(available!=null && (playlist || tool || preset || hardwareBlocker(d) || !layouts(d).some(court=>rolesOf(court).length<=available)))return false;
      if(subset)return subset.has(id);
      if(filter==="saved")return saved;
      return true;
    });
    const results=controls.apply(candidates,available,drills);
    const filtered=$("query").value.trim() || !$("clear").hidden;
    const browse=filter==="browse" && !filtered;
    // Preserve personal shortcuts on Browse. Search and filters can surface
    // a sport-specific variation even when its parent is a general drill.
    const visible=browse || directory ? results : librarySelection(results,!!filtered);
    const matches=collectionMatches(personal.list("collection"),$("query").value,
      filter!=="browse" || !$("clear").hidden || !$("include").hidden);
    const total=visible.length+matches.length;
    $("show-matches").textContent="Show "+total+(total===1 ? " result" : " results");
    function featured(entry){
      const box=make("section",undefined,"c-tile q-feature");
      const heading=button("Quick Drill",()=>open(entry),"q-title");
      bindCardHold(heading,()=>menu(entry));
      const more=iconButton(button("",()=>menu(entry),"n-menu"),"menu","More options for Quick Drill",true);
      more.setAttribute("aria-haspopup","dialog");
      const choices=make("div",undefined,"q-patterns");
      for(const [mode,name] of Object.entries(patterns)){
        const choice=button(name,()=>open(entry,false,{mode}),"q-pattern");
        choice.dataset.pattern=mode;
        const mark=make("span",undefined,"q-symbol");
        mark.setAttribute("aria-hidden","true");
        for(let i=0;i<4;i++)mark.append(make("i"));
        choice.prepend(mark);
        choices.append(choice);
      }
      box.append(heading,more,make("p","Pick a pattern · 2–12 pods"),choices);
      if(filter==="training"){
        const recent=quickRuns.recent();
        if(recent.length){
          const links=make("div",undefined,"q-recents");
          links.append(make("strong","Recent"));
          for(const o of recent)links.append(button(quickLabel(o),()=>open(entry,false,o),"q-recent"));
          box.append(links);
        }
      }
      return box;
    }
    function tile(entry,feature=false){
      if(feature===true && entry.id==="quick-drill")return featured(entry);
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
          copy.append(make("span",d.training?.type==="quick"?quickLabel(o):info.filter(Boolean).join(" · "),"c-summary"));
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
    $("explore").hidden=!browse;
    $("location").hidden=browse || directory;
    $("browse").textContent="← "+title();
    $("personal").hidden=!directory;
    if(directory)showCounts(directoryCounts(source,personal.list("collection").length,hasDraft()));
    $("category").textContent=(filter==="browse"?"Results":$("category").dataset.title)+" · "+total;
    const host=$("list");
    for(const shelf of host.querySelectorAll(".c-shelf")){
      if(shelf.classList.contains("expanded"))expanded.add(shelf.dataset.key);
      else{
        expanded.delete(shelf.dataset.key);
        offsets.set(shelf.dataset.key,shelf.scrollLeft);
      }
    }
    const shelves=filtered ? null : catalogShelves(filter,visible,activity);
    host.classList.toggle("explore",!!shelves);
    host.classList.toggle("gt-cards",filter==="games");
    const cards=shelves ? shelves.map(({title,items})=>{
      if(!items.length){
        const hint=make("section",undefined,"n-no-stars");
        hint.append(make("h2","Favorites"),make("p","Star a drill, game, preset or playlist to keep it here."));
        return hint;
      }
      const section=make("section"),head=make("div",undefined,"c-line");
      const scroller=make("div",undefined,"c-shelf");
      scroller.dataset.key=filter+":"+title;
      scroller.setAttribute("aria-label",title);
      scroller.setAttribute("role","region");
      const more=button("See all · "+items.length,()=>{
        const open=more.getAttribute("aria-expanded")==="true";
        more.setAttribute("aria-expanded",String(!open));
        more.textContent=open ? "See all · "+items.length : "Show less";
        scroller.classList.toggle("expanded",!open);
      },"c-show-all");
      more.setAttribute("aria-expanded","false");
      const category=filter!=="browse" && !directory;
      if(category || expanded.has(scroller.dataset.key))more.click();
      more.hidden=category || items.length<2;
      const heading=make("h2",title);
      section.className="c-shelf-section";
      if(["Favorites","Recently played"].includes(title)){
        const recent=title==="Recently played";
        const icon=lineIcon(recent?"restart":"star");
        if(recent)icon.classList.add("n-recent");
        heading.prepend(icon);
      }
      head.append(heading,more);
      scroller.append(...items.map(entry=>tile(entry,title==="Training Tools")));
      dragShelf(scroller);
      section.append(head,scroller);
      return section;
    }) : visible.map(entry=>tile(entry,filter==="training" && !filtered));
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
    host.replaceChildren(...cards);
    for(const row of host.querySelectorAll(".c-shelf"))row.scrollLeft=offsets.get(row.dataset.key)??0;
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
        const {officialLibrary}=await import("./library-updates.js?v=100");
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
  const positions=new Map();
  const personalView=()=>["directory","saved","presets"].includes(section);
  const title=()=>personalView() ? "Saved" : "Browse";
  const leave=()=>positions.set(section,{top:window.scrollY,filters:controls.snapshot()});
  const returnToList=()=>window.scrollTo(0,positions.get(section)?.top??0);
  function heading(){
    const name=title();
    $("library-title").textContent=name;
    $("library").classList.toggle("n-directory",section==="directory");
    $("query").placeholder=({saved:"Search my drills",presets:"Search presets"})[section]??"Search library";
    $("query").setAttribute("aria-label",$("query").placeholder);
    if(isVisible())document.title=name+" · Pod Playbook";
  }
  function restore(view){
    if(view===section)return false;
    if(isVisible())leave();
    section=view;
    controls.reset();
    const sport=view?.startsWith("sport:") && view.slice(6);
    if(positions.has(view))controls.restore(positions.get(view).filters);
    else if(sport)controls.sport(sport);
    filter=sport || !view ? "browse" : view;
    $("category").dataset.title=groups?.activities.find(g=>g.view===filter)?.title ??
      ({saved:"My drills",presets:"Presets"})[filter] ?? "Results";
    return true;
  }
  function enter(view){
    if(isVisible() && section===view){
      window.scrollTo(0,0);
      return;
    }
    restore(view);
    browse(view);
  }
  $("browse").onclick=()=>{
    if(section && back())return;
    controls.reset();
    restore();
    list();
    $("query").focus({preventScroll:true});
  };
  $("saved-tab").onclick=()=>enter("directory");
  const openBrowse=()=>enter(undefined);
  $("library-tab").onclick=openBrowse;

  return {
    list,load,activities,restore,open,leave,returnToList,heading,
    openBrowse,
    get title(){return title();},
    get personalView(){return personalView();},
    get rows(){return rows;},
    get selected(){return controls.selected;},
    remove,
    reset(){restore();positions.clear();controls.reset();},
    remember(entry){
      const index=rows.findIndex(r=>r.id===entry.id);
      if(index<0)rows.push(entry);
      else rows[index]=entry;
    }
  };
}
