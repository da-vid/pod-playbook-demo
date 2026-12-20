import {catalog,gameMode} from "./game-settings.js?v=83";
import {gameController} from "./game-controller.js?v=85";
import {presetControls} from "./preset-controls.js?v=84";
import { showConnectionBadge } from "./connection-status.js?v=79";
import { iconButton, paceControl, restartGesture, libraryActivity, isTrainingTool, collections, dragShelf } from "./coach-ui.js?v=83";
import { arenaDisplay } from "./arena.js?v=79";
import { coachAudio } from "./live-sound.js?v=81";
import { kitColors } from "./placement-palette.js";
import { coachHistory } from "./coach-navigation.js?v=83";
import { walkthrough } from "./walkthrough.js?v=84";
import { libraryControls, showTags } from "./library-filters.js?v=85";
import { annotate, guideSections, liveMap } from "./playbook-map.js?v=79";
import { showResponse } from "./pod-effects.js?v=79";
import { matchCue, sampleCue } from "./engine/visual-cues.js?v=79";
import { createPracticeRunner } from "./engine/practice-runner.js?v=81";
import { practiceControls, practiceSummary } from "./coach-practice.js?v=84";
import { layouts } from "./engine/practice.js?v=79";
import { courtView, resultText } from "./engine/views.js?v=79";
import { readRevisions, setRemoved, parseDraft } from "./drill-drafts.js?v=81";
import { animateLight } from "./rehearsal.js?v=81";
import { bindCoachAuthor } from "./coach-author.js?v=81";
import { createPodRun, hardwareBlocker, placementColors, guardPodClock } from "./pod-run.js?v=83";
import { spectatorLink, timestamp } from "./score-display.js?v=81";
import { clockControl, timingControl, planAssignments, validSettings, coachPreferences } from "./coach-setup.js?v=79";
import { cover, toolCover } from "./coach-art.js?v=83";

const categories = {
  "green-chase":["Reaction","Two teams"],
  "first-step-showdown":["Footwork","Head to head"],
  "late-call":["Decision making","Coach led"],
  "color-shuffle":["Memory","Solo"],
  "bank-or-bust":["Risk & reward","Head to head"],
};
const rolesOf = d => d.lanes.flatMap(l=>l.pods);
const countText = n => n+" pod"+(n===1 ? "" : "s");
const make = (tag,text,cls) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
function button(text,action,cls) {
  const el = make("button",text,cls);
  el.type = "button";
  el.onclick = action;
  return el;
}
const titleCase = s => s[0].toUpperCase()+s.slice(1);
const demoKit = [..."ABCDEF"];

export function bindCoach({kit,refresh,identify,panel,starters,leave,native=false}) {
  const root = document.getElementById("coach");
  const $ = id => root.querySelector("#c-"+id);
  if (native) {
    $("version").textContent="iPhone & iPad · Bluetooth trial";
    $("project").hidden=$("final-project").hidden=true;
  }
  for (const [id,icon,name] of [
    ["restart","restart","Restart"],["adjust","controls","Settings"],["home","back","Library"],
    ["stop","stop","Stop"],["pause","pause","Pause"],["resume","play","Resume"],
    ["project","screen","Spectator"],["final-project","screen","Spectator"],
    ["sound","controls","Sound settings"],["again","restart","Run again"],
    ["real","play","Play with pods"],["start","play","Start game"]
  ]) iconButton($(id),icon,name);
  const prefs = coachPreferences();
  const link = spectatorLink();
  const anchor = document.createComment("pod panel");
  panel.before(anchor);
  const demoAssignments = new Map();
  let rows=[], item, screen, filter="browse", busy=false, usingKit=false, demo=false;
  let settings, assigned, plan, pads, snapshot, frame, flashTimer, timer, heartbeat;
  let toolSetup=false, previewPods="";
  let demoOnline=new Set(demoKit), low=[], pauseReason="", simulatedFlash, placement=false;
  const labels = () => demo ? [...demoOnline].sort() : kit.labels;
  const real = () => usingKit && !demo;
  const practice=practiceControls($,()=>labels().length,()=>{
    stopPlacement();
    if(screen==="setup") {
      assigned=item.draft ? {} : remembered();
      setupStatus();
    } else detailInfo();
  });
  const current = () => practice.plan.definition;
  const assignmentKey=()=>item.id+(practice.plan.layout ? "-court-"+practice.plan.layout : "");
  const specs = () => current().settings ?? {};
  const roles = () => rolesOf(current());
  const acceptsTaps = () => current().training ? current().training.type!=="signals" : Object.values(current().states).some(s=>s.on?.some(r=>r.event==="tap"));
  const remembered = () => demo ? demoAssignments.get(assignmentKey()) ?? {} : prefs.restore(assignmentKey(),roles(),kit.savedIds);
  const missing = () => usingKit ? roles().filter(role=>!labels().includes(assigned[role])) : [];
  const clock = guardPodClock(()=>run.active && snapshot.phase!=="finish",()=>pause("The coach clock was interrupted."));
  const game = createPracticeRunner(render,clock);
  const run = createPodRun(kit,game);
  const board=make("div");
  const display=arenaDisplay(board),audio=coachAudio(root);
  $("sound").onclick=()=>{
    const options=$("audio-options");
    options.hidden=!options.hidden;
    $("sound").setAttribute("aria-expanded",String(!options.hidden));
  };
  function compact(small){
    board.classList.toggle("small",small);
    iconButton($("compact"),small ? "expand":"compact",small ? "Expand" : "Compact");
    $("compact").setAttribute("aria-pressed",String(small));
  }
  const nav=coachHistory(history,location.pathname);
  const sessionMode=$("session-mode");
  const modes=Object.fromEntries([...sessionMode.querySelectorAll("input")].map(input=>[input.value,input]));
  const playMode=()=>sessionMode.querySelector("input:checked").value;
  const currentMode=()=>item?.tool ? playMode() : usingKit;
  let restoring=false;
  const goLibrary=()=>nav.back("library") || library();
  const editor=bindCoachAuthor({$,native,rows:()=>rows,connected:()=>kit.labels.length,change,library:goLibrary,select,back:nav.back});

  const story=walkthrough($);
  function change(next) {
    if ($("leave").open) $("leave").close("stay");
    if (next!=="detail") story.close();
    editor.cancelCopy();
    const writing=next==="author" || (item?.draft && next!=="library");
    if (!restoring && !history.state?.overlay) nav.visit(next,["library","author"].includes(next) ? undefined : item?.id,currentMode());
    document.title=(writing ? "Create with AI" : "Drill library")+" · Pod Playbook";
    for (const section of root.querySelectorAll(".c-content > section")) section.hidden = section.id !== "c-"+next;
    screen=next;
    if(next!=="live" && next!=="results" && next!=="gameplay") audio.reset();
    const toolbar=$(next).querySelector(".ar-tools");
    (toolbar ?? $("before")).append($("audio"));
    $("audio-options").hidden=true;
    $("sound").setAttribute("aria-expanded","false");
    $("message").textContent="";
    window.scrollTo(0,0);
    const title = $(next).querySelector("h1");
    title.tabIndex=-1;
    title.focus({preventScroll:true});
  }
  function stopPlacement() {
    clearTimeout(flashTimer);
    simulatedFlash=null;
    placement=false;
    previewPods="";
    void run.cancelPlacement();
  }
  function exit() {
    if (busy || screen==="live") return;
    story.close();
    if (!restoring) nav.visit("classic");
    stopPlacement();
    link.hide();
    clearInterval(timer);
    clearInterval(heartbeat);
    anchor.after(panel);
    root.hidden=true;
    document.body.classList.remove("coaching");
    document.title="BlazePod · Tests and drills";
    leave();
    window.scrollTo(0,0);
  }

  let connection;
  function status() {
    $("kit").classList.toggle("online",labels().length>0);
    showConnectionBadge($("kit"),demo || !connection ? {
      count:(demo ? "Demo · " : "")+countText(labels().length),badge:"",phase:"idle",spinning:false
    } : connection,!demo && !!low.length);
  }
  const activity=libraryActivity();
  const presets=presetControls($,activity,showDialog);
  const tools=catalog;
  const games=gameController({$,kit,labels,virtual:()=>demo,activity,presets,change,link,audio,mode:playMode,refresh,native,
    prepare(){
      stopLineup();
      stopPlacement();
      if(screen==="results")nav.replace("gameplay",item.id,currentMode());
    },changed(){
      if(placement)stopPlacement();
      setupStatus();
    }});
  function openTool(base,preset,quick=false){
    stopPlacement();
    item=base;
    assigned=undefined;
    usingKit=false;
    toolSetup=false;
    const options=preset?.options??activity.last(base.id);
    presets.reset(preset,!!options);
    if(quick || preset)return setupTool(gameMode(options,labels().length),options??null);
    toolDetail();
  }
  function openSpecial(entry,quick=false){
    const base=entry.base??entry;
    if(base.tool)return openTool(base,entry.preset,quick);
    select(base,entry.preset);
    applyPreset(entry.preset.options);
  }
  const controls=libraryControls($,list);
  function list() {
    $("create").textContent=editor.pending ? "Continue draft" : "Create with AI";
    $("create").classList.toggle("c-new",!editor.pending);
    const extras=presets.entries([...rows,...tools]);
    const source=filter==="presets" ? extras : filter==="games" ? tools :
      filter==="browse" ? [...rows,...tools,...extras] : rows;
    const drills=filter!=="games" && filter!=="presets";
    const available=drills && controls.fits ? labels().length : undefined;
    const candidates=source.filter(({definition:d,saved,id,tool,preset})=>{
      if(available!=null && (tool || preset || hardwareBlocker(d) || !layouts(d).some(court=>rolesOf(court).length<=available)))return false;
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
      const card=button("",()=>special ? openSpecial(entry) : select(entry),"c-card");
      const art=make("div",undefined,"c-art");
      if(special){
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
        card.append(art,copy,make("span","→","c-arrow"));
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
        card.append(art,copy,make("span","→","c-arrow"));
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
      box.append(card,star);
      if(quick)box.append(iconButton(button("",()=>{
        if(special)return openSpecial(entry,true);
        select(entry);
        const last=activity.last(entry.id);
        setup(last?.pods!==false && !hardwareBlocker(current()));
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
      if (available!=null) empty.append(button("Manage pods",openKit));
      cards.push(empty);
    }
    host.replaceChildren(...cards);
    for(const row of host.querySelectorAll(".c-shelf"))row.scrollLeft=offsets.get(row.ariaLabel)??0;
    $("removed").hidden = filter !== "saved" || !$("restore").childElementCount;
  }
  async function changeRemoval(id, removed) {
    try { setRemoved(localStorage, id, removed); }
    catch {
      $(removed ? "remove-status" : "notice").textContent = "Couldn’t update this saved drill. Check browser storage and retry.";
      return;
    }
    await library();
    if (!$("notice").textContent) $("notice").textContent = removed
      ? "Drill removed. Restore it under My drills → Removed drills." : "Drill restored.";
  }
  $("remove").onclick = () => {
    if (item?.saved) void changeRemoval(item.revisionId, true);
  };
  // A library refresh can only replace cards. Setup, live play, results,
  // the author and their selected definitions keep their original objects.
  const idle=()=>!root.hidden && screen==="library" && !document.hidden;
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
  async function library() {
    games.stop();
    stopPlacement();
    link.hide();
    change("library");
    status();
    list();
    const {entries,failed}=await (opening??=loadStarters());
    official?.activate();
    rows=official ? official.rows() : [...entries];
    $("notice").textContent=failed.length ? "Could not load "+failed.join(", ")+". Refresh to retry." : "";
    try {
      const revisions=readRevisions(localStorage);
      const removed=readRevisions(localStorage,{removed:true});
      $("restore").replaceChildren(...removed.map(r => {
        const line=make("div",undefined,"c-role");
        line.append(make("span",r.definition.name+" · "+new Date(r.savedAt).toLocaleString()),
          button("Restore",()=>void changeRemoval(r.id,false),"c-link"));
        return line;
      }));
      for (const r of revisions) rows.push({id:"saved-"+(r.drillId ?? r.id),revisionId:r.id,savedAt:r.savedAt,saved:true,definition:r.definition,
        category:"My drill",style:new Date(r.savedAt).toLocaleDateString()});
    } catch { $("notice").textContent="Local drills unavailable in this browser."; }
    controls.options(rows);
    list();
    if(native && window.top===window)void checkUpdates();
  }
  $("query").oninput=list;
  function chooseView(view){
    filter=view;
    for(const tab of $("filters").children)tab.setAttribute("aria-pressed",tab.dataset.filter===view);
  }
  for(const tab of $("filters").children)tab.onclick=()=>{chooseView(tab.dataset.filter);list();};
  function home(){
    controls.reset();
    chooseView("browse");
    if(screen==="library"){
      list();
      window.scrollTo(0,0);
      $("library").querySelector("h1").focus({preventScroll:true});
    }else goLibrary();
  }
  $("brand").onclick=event=>{
    if(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return;
    event.preventDefault();
    if(screen!=="live" && screen!=="gameplay")return home();
    const dialog=$("leave"),from=screen;
    const drill=screen==="live",pickup=item.tool==="pickup";
    const resume=drill ? snapshot.phase!=="paused" : games.pauseForExit();
    if(drill && resume)pause();
    if(screen!==from)return;
    $("leave-note").textContent=(drill || pickup ? "" : "The round is still running. ")+
      "Returning to the drill library ends this game. You won’t be able to resume it.";
    dialog.returnValue="stay";
    dialog.onclose=()=>{
      if(screen!==from)return;
      if(dialog.returnValue==="leave")return home();
      if(resume && !document.hidden){
        if(drill)$("resume").click();
        else games.resumeAfterExit();
      }
    };
    dialog.showModal();
  };
  $("classic").onclick=exit;
  $("back").onclick=goLibrary;
  $("home").onclick=()=>item.draft ? nav.back("detail") || returnToDetail() : goLibrary();

  function drawMap(host, live=false) {
    const d=current(), {positions,width,depth}=d.layout;
    const floor=make("div",undefined,"c-floor");
    const controls=live ? liveMap(d.layout) : null;
    if (controls?.minHeight) floor.style.setProperty("--control-height",controls.minHeight+"px");
    const nodes=new Map();
    const colors=usingKit && !live ? placementColors(d) : null;
    for (const role of roles()) {
      const [x,y]=positions[role];
      const physicalName=usingKit && assigned?.[role];
      const preview = simulatedFlash && (physicalName===simulatedFlash || plan?.replacements[role]===simulatedFlash);
      const caption=preview ? simulatedFlash : physicalName || role;
      const pad = live ? button(caption,()=>{if (!real() && snapshot.phase==="play") game.tap(role);},"c-puck")
        : make("span",caption,"c-puck");
      const [left,top]=live ? controls.positions[role] : [x/width,y/depth];
      pad.style.left=left*100+"%";
      pad.style.top=top*100+"%";
      pad.title=role+" · "+x+", "+y+" ft";
      pad.style.setProperty("--lit",colors?.get(role) ?? "#75938b");
      if (preview) pad.classList.add("flash");
      if (!live && simulatedFlash && !preview) pad.style.setProperty("--lit","#415953");
      if (caption!==role) pad.append(make("small",role));
      nodes.set(role,pad);
      floor.append(pad);
    }
    const field=make("div",undefined,"c-field");
    field.style.setProperty("--ratio",Math.max(1.35,Math.min(2,width/depth)));
    field.append(floor);
    const area=width+" × "+depth+" ft";
    const fixed=d.layout.spacing==="fixed";
    const detail=host===$("detail-map");
    if(detail){
      field.append(make("p",(fixed?"Required area · ":"Suggested area · ")+area,"c-diagram-note"));
      host.replaceChildren(field,$("story"));
    }else{
      const caption=live ? (real() || !acceptsTaps() ? "Live pod positions" : "Tap the pods on screen") :
        [area,countText(nodes.size),fixed ? "Fixed spacing" : "Suggested spacing",usingKit && "Placement colors"].filter(Boolean).join(" · ");
      host.replaceChildren(field,make("p",caption,"c-map-label"));
    }
    if (!live) {
      const markers=annotate(host,floor,d.layout);
      if (detail) story.bind(d,{nodes,markers});
    }
    return nodes;
  }
  function renderGuide(d) {
    const guide=d.guide ?? {};
    $("instructions").textContent=d.instructions || guide.overview || guide.objective;
    $("rules").textContent=!guide.scoring && guide.overview!==d.instructions ? guide.overview ?? "" : "";
    $("starting").textContent=guide.setup ?? "";
    $("placement").hidden=!guide.setup;
    $("scoring").hidden=!guide.scoring;
    $("scoring").querySelector("p").textContent=guide.scoring ?? "";
    $("guide-title").textContent="Coach guide · "+d.name;
    const notes=guideSections(d);
    if (guide.overview) notes.unshift({title:"How to play",text:guide.overview});
    $("notes").replaceChildren(...notes.flatMap(({title,text})=>[make("h3",title),make("p",text)]));
    $("guide").hidden=!notes.length;
  }

  function select(entry,preset) {
    stopPlacement();
    if (item?.id!==entry.id) assigned=undefined;
    item=entry;
    usingKit=false;
    if (entry.saved) {
      const index=rows.findIndex(r=>r.id===entry.id);
      if(index<0) rows.push(entry);
      else rows[index]=entry;
    }
    const last=!entry.draft && activity.last(entry.id);
    presets.reset(preset,!!last);
    const filters=last ? {players:String(last.players),pods:last.autoPods ? "" : String(last.count),coach:last.coach} :
      entry.draft ? {} : controls.selected;
    if(last && !last.autoPods)filters.layout=last.layout;
    practice.select(entry.definition,filters,last?.pods===false);
    settings=prefs.get(item.id,specs());
    if(last?.settings && validSettings(specs(),last.settings))Object.assign(settings,
      Object.fromEntries(Object.keys(specs()).map(key=>[key,last.settings[key]])));
    detailInfo(last?.pods===false);
    $("remove").hidden=!entry.saved;
    $("remove-status").textContent="";
    $("real").disabled=!!hardwareBlocker(current());
    $("cover").classList.remove("c-custom-art");
    delete $("cover").dataset.kind;
    editor.detail(entry);
    $("details").textContent=entry.draft ? "← Draft preview" : "← Drill details";
    iconButton($("home"),"back",entry.draft ? "Back to draft" : "Library");
    change("detail");
  }
  // Keep the direct movement interval beside pod count during setup.
  // Pace-managed and linked pitch settings stay with their other controls.
  function intervalControl() {
    const spec=specs().moveMs;
    if(!item.definition.practice || spec?.unit!=="ms" || spec.pace || spec.intervals || spec.addedTo) return;
    const timing=timingControl(spec,settings.moveMs);
    timing.refresh(settings);
    $("interval").replaceChildren(timing.group);
    return timing;
  }
  function detailInfo(simulation=false) {
    practice.mount($("setup-practice"),simulation);
    $("detail").classList.remove("c-tool-detail");
    $("drill-visual").hidden=$("detail-options").hidden=false;
    const d=current();
    $("name").textContent=d.name;
    showTags($("tags"),d.tags);
    $("needs").textContent=practiceSummary(item.definition).join(" · ");
    renderGuide(d);
    $("blocker").textContent=hardwareBlocker(d) ?? "";
    drawMap($("detail-map"));
  }
  function toolDetail(){
    stopPlacement();
    $("detail").classList.add("c-tool-detail");
    $("drill-visual").hidden=$("detail-options").hidden=true;
    $("cover").innerHTML=toolCover(item.tool);
    $("cover").dataset.kind=item.tool;
    $("cover").className="c-custom-art";
    $("cover").hidden=false;
    $("name").textContent=item.definition.name;
    $("needs").textContent="1–12 participants · Pods optional";
    $("instructions").textContent=item.definition.instructions;
    $("blocker").textContent="";
    $("real").disabled=false;
    $("discard-preview").hidden=true;
    $("details").textContent="← Game details";
    change("detail");
  }
  $("sim").onclick=()=>item.tool ? setupTool("simulate") : setup(false);
  $("real").onclick=()=>item.tool ? setupTool("pods") : setup(true);
  function returnToDetail() {
    if(item.tool)return toolDetail();
    stopPlacement();
    usingKit=false;
    link.hide();
    detailInfo(playMode()==="simulate");
    change("detail");
    refresh();
  }
  $("details").onclick=()=>nav.back("detail") || returnToDetail();

  function captureDrill(){
    if(!validSettings(specs(),settings))return null;
    return {players:practice.plan.players,count:roles().length,autoPods:practice.autoPods,
      layout:practice.plan.layout,pods:usingKit,coach:$("coach-start").checked,settings};
  }
  function applyPreset(o){
    stopPlacement();
    const physical=o?.pods??usingKit;
    practice.select(item.definition,o ? {players:String(o.players),pods:o.autoPods?"":String(o.count),
      layout:o.autoPods?undefined:o.layout,coach:o.coach} : {},!physical);
    settings=Object.fromEntries(Object.entries(specs()).map(([k,s])=>[k,s.default]));
    const valid=o && validSettings(specs(),o.settings);
    if(valid)for(const key of Object.keys(settings))settings[key]=o.settings[key];
    setup(physical);
    if(o && (!valid || practice.plan.players!==o.players || (!o.autoPods && roles().length!==o.count)))
      $("preset-note").textContent="Setup adjusted for this kit or drill. Check before starting.";
  }

  function showSetupMode(mode){
    modes.screen.closest("label").hidden=modes.screen.disabled=!item.tool;
    modes.pods.disabled=!item.tool && !!hardwareBlocker(current());
    modes[mode].checked=true;
    $("mode").textContent=modeLabel()+" · Setup";
    $("setup-practice").hidden=$("settings").hidden=!!item.tool;
    $("game-fields").hidden=!item.tool;
  }

  function setupTool(mode,options){
    stopPlacement();
    usingKit=mode==="pods";
    showSetupMode(mode);
    if(!toolSetup || options!==undefined){
      games.setup(item,options===undefined ? activity.last(item.id) : options);
      toolSetup=true;
    }
    $("setup-title").textContent=item.definition.name;
    $("setup-map").hidden=true;
    $("identify").setAttribute("aria-expanded","false");
    presets.mount($("setup-presets"),item.id,games.read,o=>setupTool(gameMode(o,labels().length),o));
    change("setup");
    setupStatus();
    refresh();
  }
  sessionMode.onchange=({target})=>{
    stopPlacement();
    if(item.tool)setupTool(playMode());
    else setup(playMode()==="pods");
    target.focus({preventScroll:true});
  };

  function setup(pods,replay=false) {
    usingKit=pods;
    practice.mount($("setup-practice"),!usingKit);
    if (!replay) assigned=item.draft ? {} : remembered();
    showSetupMode(usingKit?"pods":"simulate");
    $("setup-title").textContent=current().name;
    if (!validSettings(specs(),settings)) settings=prefs.get(item.id,specs());
    $("assign").hidden=!usingKit;
    $("setup-map").hidden=!usingKit;
    $("identify").setAttribute("aria-expanded","false");
    presets.mount($("setup-presets"),item.draft?null:item.id,captureDrill,applyPreset);
    $("settings").replaceChildren();
    $("interval").replaceChildren();
    if (Object.keys(specs()).length) {
      $("settings").append(make("h2","Drill settings"));
      const more=make("details",undefined,"c-more-settings");
      more.append(make("summary","More settings"));
      const timings=[], paced=new Map(), conditional=new Map();
      function showRelevant(){
        for(const [key,{group,input}] of conditional){
          group.hidden=key==="count" ? settings.timed : key==="seconds" ? !settings.timed :
            key==="lives" ? settings.stay : settings.manual;
          if(group.hidden && !input.validity.valid)input.value=settings[key]=specs()[key].default;
        }
      }
      function updateSetting(key,value) {
        settings[key]=value;
        showRelevant();
        for (const timing of timings) timing.refresh(settings);
        setupStatus();
      }
      const course=current().match.repSet;
      const modeKey=course?.fixed.slice("$settings.".length);
      const limits=new Map();
      if(course){
        const row=make("label",undefined,"c-setting");
        const format=make("select");
        format.append(new Option("Fixed reps · Lowest average wins","fixed"),
          new Option("Timed · Most completed reps","timed"));
        format.value=settings[modeKey] ? "fixed" : "timed";
        row.append(make("span","Format"),format);
        $("settings").append(row);
        format.onchange=()=>{
          for(const [key,{group,input}] of limits){
            group.hidden=(course.count==="$settings."+key)!==(format.value==="fixed");
            // Don't let a cleared field in the inactive format block Start.
            if(group.hidden && !input.validity.valid){
              input.value=specs()[key].default;
              input.dispatchEvent(new Event("input"));
            }
          }
          updateSetting(modeKey,format.value==="fixed");
        };
      }
      for (const [key,spec] of Object.entries(specs())) {
        if(key===practice.plan.group?.setting || key===modeKey)continue;
        if(current().training?.score==="series" && key==="bestOf"){
          const row=make("label",undefined,"c-setting"),select=make("select");
          for(let n=spec.min;n<=spec.max;n+=2)select.add(new Option(n+" · "+((n+1)/2)+" to clinch",n));
          select.value=settings[key];
          select.onchange=()=>updateSetting(key,Number(select.value));
          row.append(make("span",spec.label),select);
          $("settings").append(row);
          continue;
        }
        if (spec.unit==="ms") {
          const direct=key==="moveMs" && intervalControl();
          const timing=direct || timingControl(spec,settings[key]);
          timing.input.oninput=()=>updateSetting(key,timing.input.valueAsNumber/(spec.intervals ?? 1));
          timing.refresh(settings);
          timings.push(timing);
          if(current().training && key==="resetMs")conditional.set(key,timing);
          if(spec.pace)paced.set(key,timing);
          else if(!direct) (current().training ? $("settings") : more).append(timing.group);
          continue;
        }
        const row=make("label",undefined,"c-setting");
        const input=make("input");
        if(spec.type==="text"){
          input.type="text";input.maxLength=60;input.value=settings[key];
        }else if (spec.type==="boolean") {
          input.type="checkbox";
          input.checked=settings[key];
        } else {
          Object.assign(input,{type:"number",min:spec.min,max:spec.max,step:1,required:true,value:settings[key]});
          input.inputMode="numeric";
        }
        row.append(make("span",spec.label+(spec.type==="integer" ? " ("+spec.min+"–"+spec.max+(spec.unit ? " "+spec.unit : "")+")" : "")),input);
        input.oninput=()=>updateSetting(key,input.type==="checkbox" ? input.checked : input.type==="text" ? input.value : input.valueAsNumber);
        const tool=current().training;
        const clock=current().match?.durationSeconds==="$settings."+key || (tool && key==="seconds");
        const group=clock || spec.unit==="s" ? clockControl(row,input,spec,clock) : row;
        if((tool?.type==="count" && ["count","seconds"].includes(key)) || (tool?.type==="pace" && key==="lives"))
          conditional.set(key,{group,input});
        if(course && (clock || course.count==="$settings."+key)){
          group.hidden=clock===settings[modeKey];
          limits.set(key,{input,group});
        }
        if(spec.pace)paced.set(key,{input,group});
        else $("settings").append(group);
      }
      showRelevant();
      $("settings").append(...paceControl(specs(),settings,paced));
      if(more.childElementCount>1)$("settings").append(more);
    }
    change("setup");
    setupStatus();
    refresh();
  }
  function modeLabel() {
    if(usingKit)return demo ? "Demo kit" : "Physical pods";
    return item?.tool && playMode()==="screen" ? "Screen only" : "Simulator";
  }
  $("identify").onclick=()=>{
    $("identify").setAttribute("aria-expanded",String($("identify").getAttribute("aria-expanded")!=="true"));
    setupStatus();
  };
  function setupStatus() {
    if (screen!=="setup") return;
    if (item.tool) return toolSetupStatus();
    const valid=validSettings(specs(),settings);
    plan=planAssignments(roles(),labels(),assigned);
    if (usingKit) assigned=plan.assigned;
    const ready=!usingKit || plan.ready;
    $("start").disabled=busy || !ready || !valid;
    showPlacementControl(ready);
    $("ready").textContent=!valid ? current().training?.mode==="colors" ? "Give at least one color a positive weight and check the ranges." : "Choose settings within the allowed range." :
      !ready ? "Waiting for "+countText(plan.missing.length)+". Connect or confirm replacements." :
      placement ? "Match the colors to the diagram, then tap Start." : "Ready when you are.";
    if (usingKit) {
      $("identify").hidden=!ready;
      $("roles").hidden=ready && $("identify").getAttribute("aria-expanded")!=="true";
      const colors=placementColors(current());
      $("roles").replaceChildren(...roles().map(role=>{
        const row=make("div",undefined,"c-role");
        const label=assigned[role], spare=plan.replacements[role];
        const offline=plan.missing.includes(role);
        row.classList.toggle("offline",offline);
        const dot=make("i");
        dot.style.background=colors.get(role);
        if (offline) {
          row.append(dot,make("strong",titleCase(role)),make("span",label ? "Pod "+label+" offline" : "Unassigned"));
        }
        const flashId=spare ?? (!offline && label);
        if (flashId) {
          const flash=button("Flash "+flashId,()=>flashPod(flashId),"c-link");
          if (!offline) {
            // The map already labels each spot. Only show a second ID when it differs.
            if (role!==label) flash.prepend(make("strong",titleCase(role)+" →"));
            flash.prepend(dot);
          }
          flash.disabled=busy;
          row.append(flash);
        }
        if (spare) {
          const confirm=button("Use "+spare,()=>{
            if (busy || !labels().includes(spare)) return;
            stopPlacement();
            assigned[role]=spare;
            setupStatus();
          });
          confirm.disabled=busy;
          row.append(confirm);
        }
        return row;
      }));
    }
    drawMap($("setup-map"));
  }
  function toolSetupStatus(){
    games.sync();
    const preview=games.preview();
    const bound=preview.labels;
    if(placement && previewPods!==bound.join(""))stopPlacement();
    $("assign").hidden=!usingKit;
    $("start").disabled=usingKit && (busy || !bound.length);
    showPlacementControl(bound.length>0);
    $("identify").hidden=!bound.length;
    $("ready").textContent=!usingKit ? preview.mode==="simulate" ? "Tap virtual pods on screen." : "Play on this screen." :
      !bound.length ? "Connect pods, or choose Screen only or Simulate." :
      placement ? "Match each pod to its seat color before starting." :
      countText(bound.length)+(bound.length===preview.players ? " ready." : " · "+(preview.players-bound.length)+" on screen.");
    if(!usingKit)return;
    const identifyPods=$("identify").getAttribute("aria-expanded")==="true";
    $("roles").hidden=false;
    $("roles").replaceChildren(...preview.names.map((name,i)=>{
      const label=bound[i], row=make("div",undefined,"c-role gt-role");
      const dot=make("i");
      dot.style.background=simulatedFlash===label && label ? "white" : preview.colors[i].screen;
      row.append(dot,make("strong",name),make("span",label ? "Pod "+label : "Screen only"));
      if(label && identifyPods){
        const flash=button("Flash "+label,()=>flashPod(label),"c-link");
        flash.disabled=busy;
        row.append(flash);
      }
      return row;
    }));
  }
  function showPlacementControl(ready) {
    const control=$("place");
    control.hidden=!usingKit;
    control.disabled=busy || !ready;
    control.textContent=placement ? "Turn lights off" : "Light placement colors";
    control.toggleAttribute("data-lit",placement);
  }
  async function flashPod(label) {
    stopPlacement();
    if (!demo) return identify(label);
    simulatedFlash=label;
    setupStatus();
    $("ready").textContent="Flashing demo pod "+label;
    flashTimer=setTimeout(()=>{simulatedFlash=null;setupStatus();},800);
  }
  $("place").onclick=()=>{
    if (placement) stopPlacement();
    else {
      if(item.tool){
        const preview=games.preview();
        previewPods=preview.labels.join("");
        if(real())void run.placeColors(new Map(preview.labels.map((label,i)=>[label,preview.colors[i].led])));
      }else if(real())run.place({definition:current()},undefined,assigned);
      placement=true;
    }
    setupStatus();
    refresh();
  };
  function launch(){
    if(item.tool){
      if(usingKit && busy)return;
      if(screen==="results" && !games.canReplay())return adjust();
      return games.start();
    }
    if (busy || !validSettings(specs(),settings) || missing().length) {
      if(screen==="results")return adjust();
      if(screen==="live")return recovery();
      return setupStatus();
    }
    stopLineup();
    stopPlacement();
    try {
      pauseReason="";
      game.load(practice.plan,settings,practice.names);
      if (real()) run.start(snapshot,item.draft ? null : item.id,assigned);
      if (!item.draft && real()) prefs.remember(assignmentKey(),assigned,kit.savedIds);
      else if (!item.draft && usingKit) demoAssignments.set(assignmentKey(),{...assigned});
      $("live-title").textContent=current().name;
      audio.reset();
      audio.unlock();
      display.reset();
      compact(false);
      $("game-map").hidden=real();
      $("board-content").append(board);
      pads=drawMap($("game-map"),true);
      if(screen==="results")nav.replace("live",item.id,usingKit);
      change("live");
      game.advance();
      if(!item.draft)activity.launch(presets.id??item.id,captureDrill(),item.id);
    } catch (error) {
      game.stop();
      $("message").textContent=error.message;
    }
  }
  const adjust=()=>{
    if(nav.back("setup"))return;
    if(item.tool){games.stop();return setupTool(playMode());}
    setup(usingKit,true);
  };
  $("adjust").onclick=adjust;
  $("start").onclick=$("again").onclick=launch;
  const restart=$("restart"), confirm=$("confirm");
  let wasPlaying=false;
  const gesture=restartGesture(()=>{
    restart.classList.remove("holding");
    if(screen==="live" && !document.hidden && !restart.disabled && !restart.hidden)launch();
  },()=>{
    if(screen!=="live" || confirm.open)return;
    wasPlaying=snapshot.phase!=="paused";
    if(wasPlaying)pause();
    confirm.returnValue="cancel";
    confirm.showModal();
  });
  const cancelHold=()=>{gesture.cancel();restart.classList.remove("holding");};
  restart.title="Hold one second to restart, or tap to confirm";
  restart.onpointerdown=e=>{
    if(e.button || !e.isPrimary)return;
    restart.classList.add("holding");
    gesture.down();
  };
  restart.onpointermove=e=>{
    if(!restart.classList.contains("holding"))return;
    const rect=restart.getBoundingClientRect();
    if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom)cancelHold();
  };
  // Touch sends pointerleave between a normal release and its synthesized click.
  restart.onpointerleave=()=>{if(restart.classList.contains("holding"))cancelHold();};
  restart.onpointercancel=cancelHold;
  restart.onpointerup=()=>{gesture.release();restart.classList.remove("holding");};
  restart.oncontextmenu=e=>e.preventDefault();
  restart.onclick=e=>gesture.click(e.detail===0);
  window.addEventListener("blur",cancelHold);
  confirm.onclose=()=>{
    if(screen!=="live")return;
    if(confirm.returnValue==="restart")launch();
    else if(wasPlaying && !document.hidden)$("resume").click();
  };

  let breakFrames;
  function tick() {
    if (screen!=="live" || !frame) return;
    const age=timestamp()-frame.at;
    if(snapshot.remaining!=null) audio.tick(snapshot.remaining-age);
    if (breakFrames) {
      const {colors}=sampleCue(breakFrames,age+(snapshot.cueAge ?? 0));
      for (const [pod,pad] of pads) {
        const color=colors.get(pod);
        pad.style.setProperty("--lit",color || "#344d49");
        pad.classList.toggle("dark",!color);
      }
    }
    display.tick();
  }
  function render(next) {
    snapshot=next;
    if (next.phase==="idle" || screen!=="live") return;
    if (real()) void run.apply(next);
    breakFrames=matchCue(next);
    frame=link.publish({...next,physical:real()},settings);
    audio.show(next);
    const view=frame.view;
    display.show(frame);
    if (["done","stopped"].includes(next.phase)) {
      cancelHold();
      confirm.close();
      compact(false);
      $("devices").close();
      $("result").textContent=resultText(view);

      $("error").textContent=next.error ?? "";
      $("final").replaceChildren(board);
      $("final-undo").hidden=true;
      change("results");
      refresh();
      return;
    }
    const paused=next.phase==="paused";
    restart.hidden=next.phase==="finish";
    $("pause").hidden=paused || next.phase==="finish";
    $("recovery").hidden=!paused;
    $("game-map").querySelector(".c-map-label").hidden=paused;
    $("fix").hidden=!usingKit;
    const calls=Object.entries(next.controls ?? {});
    $("calls").replaceChildren(...calls.map(([id,label],i)=>button(label,()=>{
      if (!clock.interrupted()) game.coach(id,next.token);
    },i===0 ? "c-primary" : "")));
    const lights=courtView(next);
    for (const [pod,pad] of pads) {
      if(lights.some(l=>l.pod===pod)) continue;
      pad.disabled=true;
      pad.setAttribute("aria-label","Pod "+pod+" unused");
      pad.style.setProperty("--lit","#344d49");
      pad.classList.add("dark");
      animateLight(pad);
      showResponse(pad,{},0);
    }
    for (const p of lights) {
      const pad=pads.get(p.pod);
      const label=usingKit ? assigned[p.pod] : p.pod;
      const color=p.color;
      pad.style.setProperty("--lit",color || "#344d49");
      pad.classList.toggle("dark",!color);
      pad.setAttribute("aria-label","Pod "+label+(label===p.pod ? "" : " · "+p.pod)+(breakFrames ? " · "+(next.phase==="play" ? "transition" : next.phase) : p.symbol==="↩" && next.definition.match.repSet ? " · Tap to restart rep" : color ? " lit "+color : " dark"));
      pad.disabled=real() || Boolean(breakFrames) || next.phase!=="play" || !(next.waiting ? p.color : acceptsTaps());
      animateLight(pad,p.effect,p.cueId,p.durationMs,next.elapsedMs-p.enteredMs);
      showResponse(pad,p,next.elapsedMs,"--lit","#344d49","dark");
    }
    tick();
    recovery();
    refresh();
  }
  function recovery() {
    if(screen==="live"){
      restart.disabled=busy || !!missing().length;
      if(restart.disabled || restart.hidden)cancelHold();
    }
    if (screen!=="live" || snapshot.phase!=="paused") return;
    const absent=missing().map(role=>"Pod "+assigned[role]+" ("+role+")");
    $("lost").textContent=absent.length ? absent.join(", ")+" disconnected. Reconnect to restart this cue." :
      (pauseReason ? pauseReason+" " : "")+"Ready to restart the current cue. Your score is safe.";
    $("resume").disabled=!!absent.length || busy;
  }
  function pause(reason="") {
    if (screen!=="live") return;
    pauseReason=reason;
    game.pause();
  }
  $("pause").onclick=()=>pause();
  $("resume").onclick=()=>{
    if (busy || missing().length) return;
    pauseReason="";
    game.resume();
  };
  $("stop").onclick=()=>game.stop();
  const panels={more:"filter-panel",names:"name-panel",guide:"guide-panel"};
  const dialogs=["devices","preset-panel",...Object.values(panels)];
  for (const [trigger,id] of Object.entries(panels)) $(trigger).onclick=()=>showDialog(id);
  let closingDialog=false;
  function showDialog(id,remember=true) {
    if (remember) history.pushState({...history.state,overlay:id},"",location.href);
    $(id).showModal();
    $(id).scrollTop=0;
  }
  for (const id of dialogs) $(id).addEventListener("close",()=>{
    if (history.state?.overlay===id) {
      closingDialog=true;
      history.back();
    }
  });
  $("compact").onclick=()=>compact(!board.classList.contains("small"));
  $("final-project").onclick=$("project").onclick=()=>{
    $("message").textContent=link.open() ? "" : "Allow pop-ups to open the spectator window.";
  };

  function loss(label) {
    if(item?.tool){
      if(screen==="setup" && placement){stopPlacement();setupStatus();}
      return;
    }
    if (!usingKit || !Object.values(assigned ?? {}).includes(label)) return;
    if (placement) stopPlacement();
    if (screen==="live") {
      pauseReason="";
      if (demo) game.pause();
      else run.lost(label,true);
    }
    recovery();
  }
  let lineup;
  const lineupColors=()=>{
    if(screen!=="setup" || !usingKit)return kitColors(labels());
    if(!item.tool)return kitColors(labels(),assigned);
    const preview=games.preview();
    return new Map(preview.labels.map((label,i)=>[label,preview.colors[i]]));
  };
  function stopLineup() {
    if (!lineup) return;
    if (!demo) for (const label of lineup.keys()) void kit.light(label,null);
    lineup=null;
  }
  $("devices").addEventListener("close",stopLineup);
  $("colors").onclick=()=>{
    if (lineup) stopLineup();
    else if (!busy && screen!=="live") {
      lineup=lineupColors();
      if (!demo) for (const [label,color] of lineup) void kit.light(label,color.led);
    }
    kitPanel();
  };
  function kitPanel() {
    const colors=lineupColors();
    if (lineup && [...colors.keys()].join("")!==[...lineup.keys()].join("")) stopLineup();
    $("lineup").hidden=!colors.size || screen==="live" || games.active;
    $("colors").disabled=busy && !lineup;
    $("colors").textContent=lineup ? "Turn off colors" : screen==="setup" && usingKit ? "Light assigned pods" : "Light by color";
    $("colors").setAttribute("aria-pressed",String(!!lineup));
    $("swatches").hidden=!lineup;
    $("swatches").replaceChildren(...[...colors].map(([label,color])=>{
      const tag=make("span",label+" "+color.name);
      tag.style.setProperty("--swatch",color.screen);
      return tag;
    }));
    $("physical-kit").hidden=demo;
    $("demo-panel").hidden=!!kit.labels.length || (!demo && screen==="live");
    $("demo-toggle").disabled=screen==="live" || games.active || busy;
    $("demo-toggle").textContent=demo ? "Use physical kit" : "Use demo kit";
    $("demo-hint").textContent=demo ? "Tap a demo pod to disconnect or reconnect it." :
      "Practice setup with six virtual pods.";
    $("demo-list").replaceChildren(...(demo ? demoKit.map(label=>{
      const online=demoOnline.has(label);
      const b=button(label,()=>{
        if (online) {
          demoOnline.delete(label);
          loss(label);
        } else demoOnline.add(label);
        refresh();
      });
      b.setAttribute("aria-label",(online ? "Disconnect" : "Reconnect")+" demo pod "+label);
      b.setAttribute("aria-pressed",online);
      return b;
    }) : []));
  }
  function openKit(remember=true) {
    stopPlacement();
    refresh();
    kitPanel();
    showDialog("devices",remember);
  }
  $("kit").onclick=$("manage").onclick=$("fix").onclick=()=>openKit();
  $("demo-toggle").onclick=()=>{
    if (screen==="live" || busy || kit.labels.length) return;
    stopLineup();
    demo=!demo;
    if (demo) demoOnline=new Set(demoKit);
    if (screen==="setup") {
      if(!item.tool)assigned=remembered();
      $("mode").textContent=modeLabel()+" · Setup";
    }
    refresh();
  };
  document.addEventListener("visibilitychange",()=>{
    if (root.hidden || !document.hidden) return;
    cancelHold();
    stopLineup();
    if (placement) { stopPlacement(); refresh(); }
    if (run.active) pause("Coach screen was hidden.");
  });
  window.addEventListener("pagehide",()=>{
    if (!root.hidden) { games.stop(); stopLineup(); stopPlacement(); game.stop(); link.hide(); }
  });

  return {
    classicEntry() {
      const route={screen:"classic",trail:[]};
      history.replaceState(route,"",location.href);
      nav.restore(route);
    },
    lineupColor(label) { return lineup?.get(label)?.led ?? null; },
    backToLibrary() { return nav.back("library"); },
    restore(route) {
      if (!Array.isArray(route.trail)) return;
      if (closingDialog) {
        closingDialog=false;
        if (screen==="results" && ["live","gameplay"].includes(route.screen)) nav.replace("results",item.id,currentMode());
        return;
      }
      const opened=dialogs.find(id=>$(id).open);
      if (opened) return $(opened).close();
      if (Object.values(panels).includes(route.overlay)) return showDialog(route.overlay,false);
      if (route.overlay==="devices") return openKit(false);
      restoring=true;
      try {
        story.close();
        stopPlacement();
        games.stop();
        if (screen==="live") game.stop();
        link.hide();
        nav.restore(route);
        if (route.screen==="classic") return exit();
        if (route.screen==="library") return void library();
        const tool=tools.find(t=>t.id===route.id);
        if(tool) {
          if(item!==tool)openTool(tool);
          if(route.screen==="detail")return toolDetail();
          const mode=typeof route.pods==="string" ? route.pods : gameMode(activity.last(tool.id),labels().length);
          setupTool(mode);
          if(route.screen!=="setup")nav.replace("setup",tool.id,mode);
          return;
        }
        if (route.screen==="author" && editor.pending) return editor.compose();
        if (route.id==="draft" && editor.hasPreview) editor.preview();
        else {
          const entry=rows.find(r=>r.id===route.id);
          if (!entry) {
            nav.replace("library");
            return void library();
          }
          if (item!==entry) select(entry);
          // Going straight back to simulator setup must keep its virtual court.
          else if (route.screen==="detail") returnToDetail();
        }
        if (["setup","live","results"].includes(route.screen)) {
          setup(route.pods,Boolean(assigned));
          if (route.screen!=="setup") nav.replace("setup",route.id,route.pods);
        }
      } finally { restoring=false; }
    },
    get simulating() { return !root.hidden && demo; },
    get visible() { return !root.hidden; },
    get locked() { return !root.hidden && (placement || (screen==="live" && snapshot.phase!=="paused")); },
    show(create=false,sourceId,route) {
      root.hidden=false;
      document.body.classList.add("coaching");
      document.title="Drill library · Pod Playbook";
      $("physical-kit").append(panel);
      if (kit.labels.length) demo=false;
      timer=setInterval(tick,90);
      heartbeat=setInterval(()=>link.heartbeat(),1000);
      if (route) {
        nav.restore(route);
        restoring=true;
      }
      const loaded=library();
      restoring=false;
      void loaded.then(()=>{
        if (route && route.screen!=="library" && history.state?.screen===route.screen) {
          this.restore(route);
          return;
        }
        if (root.hidden || screen!=="library") return;
        const tool=tools.find(t=>t.id===sourceId);
        if(tool)return openTool(tool);
        const starter=rows.find(row=>row.id===sourceId);
        if (!create) { if(starter) select(starter); return; }
        if (starter && !editor.pending) editor.remix(starter);
        else editor.open();
      });
      refresh();
    },
    sync(connecting) {
      if (root.hidden) return;
      busy=connecting;
      status();
      $("classic").disabled=$("create").disabled=busy;
      if ($("devices").open) kitPanel();
      if (screen==="library") list();
      if (!busy && !item?.tool && (screen==="detail" || (screen==="setup" && usingKit && !placement))) practice.refit();
      if (screen==="setup") setupStatus();
      recovery();
    },
    connection(summary) { connection=summary; status(); },
    batteries(values) { low=values; status(); },
    lost(label) { if (!demo) loss(label); },
    event(packet) { if(games.active)return games.event(packet); if (packet.type!=="packet" || !clock.interrupted()) run.event(packet); },
  };
}
