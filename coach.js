import {patterns} from "./engine/setting-options.js";
import {quickBrief,quickExample,quickHistory} from "./quick-setup.js";
import {variations} from "./starter-library.js?v=100";
import {libraryNavigation,showFavorite} from "./library-navigation.js?v=100";
import {libraryTools} from "./library-tools.js?v=102";
import {resolveEntry} from "./playlist-store.js?v=100";
import {entrySetup} from "./playlist-setup.js?v=100";
import {playlistPanel} from "./playlist-panel.js?v=100";
import {drawCourt,showDrillDetails,showToolDetails,renderRoles,renderSettings} from "./coach-views.js?v=100";
import {bindLibrary} from "./coach-library.js?v=100";
import {sessionLifecycle} from "./coach-session.js?v=86";
import {catalog,gameMode} from "./game-settings.js?v=97";
import {gameController} from "./game-controller.js?v=100";
import {presetControls} from "./preset-controls.js?v=100";
import { showConnectionBadge } from "./connection-status.js?v=79";
import { iconButton, libraryActivity, rolesOf, countText, make, button } from "./coach-ui.js?v=102";
import { arenaDisplay } from "./arena.js?v=100";
import { coachAudio } from "./live-sound.js?v=100";
import { kitColors } from "./placement-palette.js";
import { coachGestures, coachHistory, coachOverlays, playNavigation } from "./coach-navigation.js?v=100";
import { walkthrough } from "./walkthrough.js?v=100";
import { showResponse } from "./pod-effects.js?v=100";
import { matchCue, sampleCue } from "./engine/visual-cues.js?v=79";
import { createPracticeRunner } from "./engine/practice-runner.js?v=100";
import { practiceControls } from "./coach-practice.js?v=100";
import { courtView, resultText } from "./engine/views.js?v=100";
import { animateLight } from "./rehearsal.js?v=100";
import { bindCoachAuthor } from "./coach-author.js?v=102";
import { createPodRun, hardwareBlocker, guardPodClock } from "./pod-run.js?v=100";
import { spectatorLink, timestamp } from "./score-display.js?v=100";
import { planAssignments, validSettings, coachPreferences } from "./coach-setup.js?v=100";

const demoKit = [..."ABCDEF"];

export function bindCoach({personal,cloud,kit,refresh,identify,panel,starters,leave,native=false}) {
  const root = document.getElementById("coach");
  const $ = id => root.querySelector("#c-"+id);
  if (native) {
    $("version").textContent="iPhone & iPad · Bluetooth trial";
  }
  for (const [id,icon,name] of [
    ["restart","restart","Restart"],["adjust","controls","Settings"],["home","back","Browse"],
    ["live-settings","controls","Settings"],["stop","stop","End"],["pause","pause","Pause"],["resume","play","Resume"],
    ["project","screen","Spectator"],["final-project","screen","Spectator"],
    ["sound","equalizer","Sound settings"],["again","restart","Run again"],
    ["real","play","Play with pods"],["start","play","Start game"]
  ]) iconButton($(id),icon,name);
  iconButton($("vault-open"),"settings","Settings",true);
  iconButton($("bell"),"bell","Drill updates",true);
  const prefs = coachPreferences(personal.owner ? {
    getItem:key=>personal.get("device",key)?.value??null,
    setItem:(key,value)=>personal.put("device",key,value)
  } : undefined);
  const link = spectatorLink();
  const anchor = document.createComment("pod panel");
  panel.before(anchor);
  const demoAssignments = new Map();
  let playlistId, item, screen, busy=false, usingKit=false, demo=false;
  let settings, assigned, plan, pads, snapshot, frame, flashTimer, timer, heartbeat;
  let toolSetup=false, previewPods="";
  let demoOnline=new Set(demoKit), low=[], pauseReason="", simulatedFlash, placement=false;
  const labels = () => demo ? [...demoOnline].sort() : kit.labels;
  const real = () => usingKit && !demo;
  const combined=()=>root.classList.contains("combined");
  const configuring=()=>screen==="setup" || combined();
  // Sticky only when the whole panel fits. Taller settings use page scrolling.
  const measureSetup=()=>{
    const panel=$("setup");
    const clearance=parseFloat(getComputedStyle(root).getPropertyValue("--island-inset")) || 12;
    panel.classList.toggle("fits-window",combined() &&
      panel.offsetHeight+($("queue").hidden?32:110)+clearance<=window.innerHeight);
  };
  const layoutObserver=new ResizeObserver(measureSetup);
  layoutObserver.observe($("setup"));
  layoutObserver.observe($("queue"));
  window.addEventListener("resize",measureSetup);
  const practice=practiceControls($,()=>labels().length,()=>{
    stopPlacement();
    if(configuring()) {
      if(combined())detailInfo(!usingKit);
      renderSettings($,item.definition,practice,settings,setupStatus);
      assigned=item.draft ? {} : remembered();
      setupStatus();
    } else detailInfo();
  });
  const current = () => practice.plan.court ?? practice.plan.definition;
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
  const quickRuns=quickHistory(personal.owner?personal:undefined);
  const nav=coachHistory(history,location.pathname,()=>playlistId);
  const sessionMode=$("session-mode");
  const modes=Object.fromEntries([...sessionMode.querySelectorAll("input")].map(input=>[input.value,input]));
  const playMode=()=>sessionMode.querySelector("input:checked").value;
  const currentMode=()=>item?.tool ? playMode() : usingKit;
  let restoring=false;
  const goLibrary=()=>nav.back("library") || library();
  const editor=bindCoachAuthor({personal,$,native,rows:()=>shelf.rows,connected:()=>kit.labels.length,change,libraryTitle:()=>shelf.title,library:goLibrary,select,back:nav.back});

  const story=walkthrough($);
  const chrome=libraryNavigation(root,$);
  coachGestures(root,$,native);
  function change(next,navigating=false) {
    if(screen==="library" && next!=="library")shelf.leave();
    root.classList.toggle("q-detail",item?.definition.training?.type==="quick");
    const together=next==="detail" && !playlistId && !item.draft && !item.tool;
    if(combined() && next!=="detail" && placement)stopPlacement();
    root.classList.toggle("combined",together);
    // Placement temporarily replaces the walkthrough without losing its step.
    $(together?"detail-map":"assign").before($("setup-map"));
    chrome.show(next,item?.draft,shelf.personalView);
    if(screen==="playlists")lists.cancelDrag();
    if ($("leave").open) $("leave").close("stay");
    if (next!=="detail") story.close();
    editor.cancelCopy();
    if(["playlists","library","author"].includes(next))playlistId=undefined;
    root.classList.toggle("in-playlist",!!playlistId);
    $("pl-edit").hidden=!playlistId;
    $("back").textContent=playlistId?"← Back to setup":"← "+shelf.title;
    if(next==="detail"){
      lists.detail(item,playlistId,presets.active,!playlistId && item.id==="quick-drill" ? captureDrill : undefined);
      const family=playlistId || item.draft || item.tool || item.saved ? [] : variations(shelf.rows,item.id);
      const options=$("variations");
      options.hidden=!family.length;
      options.replaceChildren(make("span","Also try","c-hint"),...family.map(entry=>
        button(entry.definition.name,()=>select(entry),"c-link")));
      const available=!playlistId || item.tool || shelf.rows.some(row=>row.id===item.id);
      showFavorite($("favorite"),activity,item,presets.active,available);
      vault.sourcePresets(item,playlistId,presets.active);
    }
    if(playlistId)$("pl-edit").textContent="Playlist · "+(lists.queue.index+1)+" of "+lists.queue.list.items.length;
    if(playlistId && lists.queue.list.origin && ["live","gameplay"].includes(next))
      activity.launch("playlist-"+lists.queue.list.origin);
    if(next==="results")lists.results(playlistId);
    const writing=next==="author" || (item?.draft && next!=="library");
    if (!navigating && !restoring && !history.state?.overlay) nav.visit(next,["library","author","playlists"].includes(next) ? undefined : item?.id,currentMode());
    document.title=(writing ? "Create with AI" : "Drill library")+" · Pod Playbook";
    for (const section of root.querySelectorAll(".c-content > section")) section.hidden = section.id !== "c-"+next;
    screen=next;
    if(together){
      $("setup").hidden=false;
      prepareSetup(usingKit);
      setupStatus();
    }
    if(next==="library")shelf.heading();
    if(next==="playlists")$("pl-back").textContent="← "+shelf.title;
    if(!["live","gameplay"].includes(next))session.playing(false);
    if(next!=="live" && next!=="results" && next!=="gameplay") audio.reset();
    const toolbar=$(next).querySelector(".ar-tools");
    // Keep the full accessible name when space is shared with game actions.
    $("sound").querySelector("span").textContent=toolbar && next!=="live" ? "Sound" : "Sound settings";
    if(next==="live"){
      $("stop").before($("mute"));
      $("live-audio").append($("audio"));
    }else{
      $("audio").prepend($("mute"));
      (toolbar ?? $("before")).append($("audio"));
    }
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
  const activity=libraryActivity(personal);
  const overlays=coachOverlays($,openKit);
  const presets=presetControls($,activity,overlays.show,personal,()=>item);
  const tools=catalog;
  const session=sessionLifecycle({
    interrupt(){
      if(root.hidden)return;
      cancelHold();
      stopLineup();
      stopPlacement();
      audio.reset();
      if(screen==="gameplay")games.interrupt();
      if(screen==="live"){
        if(snapshot.phase==="finish")run.silence();
        else if(snapshot.phase!=="paused")pause("Play interrupted.");
      }
      refresh();
    },
    exit(){
      if(!root.hidden){
        games.stop();
        if(screen==="live")game.stop();
        link.hide();
      }
    }
  });
  const games=gameController({$,session,kit,labels,virtual:()=>demo,activity,presets,change,link,audio,mode:playMode,refresh,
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
    iconButton($("home"),"back",shelf.title);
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
  const lists=playlistPanel({personal,$,activity,browse:goLibrary,addActivities:()=>shelf.openBrowse(),play:openActivity,showDialog:overlays.show,dismiss:overlays.dismiss,
    menu:entry=>vault.menu(entry),
    removed(id){
      if(playlistId!==id || screen!=="detail")return;
      playlistId=undefined;
      root.classList.remove("in-playlist");
      $("back").textContent="← "+shelf.title;
      lists.detail(item,null,presets.active);
    },
    show(){
    stopPlacement();
    games.stop();
    link.hide();
    change("playlists");
  }});
  function openActivity(id){
    const q=lists.queue,row=q.list.items.find(r=>r.id===id);
    if(!row)return lists.open();
    let base;
    try{base=resolveEntry(row);}
    catch{
      lists.open();
      $("pl-warning").textContent="Couldn’t open "+row.name+". Remove this entry or add the latest version.";
      return;
    }
    games.stop();
    stopPlacement();
    link.hide();
    playlistId=id;
    q.choose(id);
    item=base;
    assigned=undefined;
    presets.reset();
    const options=entrySetup(item,row,q.list.players,labels().length);
    $("details").textContent=item.tool?"Game details":"Drill details";
    iconButton($("home"),"list","Playlist");
    if(item.tool)return setupTool(gameMode(options,labels().length),options);
    usingKit=options.pods??(labels().length>0 && !hardwareBlocker(item.definition));
    practice.select(item.definition,{style:options.style,players:options.players,pods:options.autoPods?undefined:options.count,
      layout:options.autoPods?undefined:options.layout,coach:options.coach,session:options.session,raceStart:options.raceStart},!usingKit);
    settings=Object.fromEntries(Object.entries(specs()).map(([k,s])=>[k,s.default]));
    if(validSettings(specs(),options.settings))for(const k of Object.keys(settings))settings[k]=options.settings[k];
    setup(usingKit);
  }
  $("pl-edit").onclick=lists.open;
  function rememberActivity(event){
    if(!playlistId || screen!=="setup")return;
    const options=item.tool?games.read(false):captureDrill();
    if(!options)return;
    const target=event?.target;
    const override=target===$("quick-style") || target===$("participants") || target===$("tracking") || target===$("preset-choice") ||
      (item.tool && target===$("game-fields").querySelector("input"));
    lists.queue.configure(playlistId,options,override);
  }
  $("setup").addEventListener("change",rememberActivity);
  $("setup").addEventListener("input",rememberActivity);
  $("setup").addEventListener("click",event=>{
    // Restore standard pace updates several inputs without bubbling their events.
    if(event.target.closest("#c-pace-details button, #c-tracking"))rememberActivity(event);
  });

  const shelf=bindLibrary({quickRuns,personal,$,lists,changed:()=>vault.badge(),starters,native,labels,activity,presets,openKit,add:lists.add,
    collection:row=>vault.view(row),menu:entry=>vault.menu(entry),back:()=>nav.back("library"),
    browse(view){
      nav.browse(view);
      if(screen!=="library")return void library(true);
      chrome.show("library",false,shelf.personalView);
      shelf.heading();
      shelf.list();
      shelf.returnToList();
      ($("location").hidden ? $("library-title") : $("browse")).focus({preventScroll:true});
    },
    hasDraft:()=>editor.pending,isVisible:()=>!root.hidden && screen==="library",reopen:library,
    open(entry,quick,configuration){
      if(entry.playlist)return lists.openSaved(entry.playlist);
      if(entry.preset || entry.tool)return openSpecial(entry,quick);
      const setupChoice=configuration?.mode ? quickRuns.last(configuration.mode) ?? configuration : configuration;
      select(entry,undefined,labels().length>0,setupChoice);
      if(quick)setup(activity.last(entry.id)?.pods!==false && !hardwareBlocker(current()));
    }
  });
  const vault=libraryTools({$,cloud,lib:personal,shelf,lists,activity,editor,show:overlays.show,dismiss:overlays.dismiss});
  cloud?.start(vault.syncStatus,async()=>{
    if(screen==="library" || screen==="playlists")await shelf.load();
    if(screen==="playlists")lists.refresh();
  },()=>screen==="library" || screen==="playlists",()=>screen==="author");
  $("bell").onclick=$("related").onclick=()=>vault.updates();
  $("collections").onclick=vault.collections;
  $("drafts").onclick=vault.drafts;
  $("remove").onclick=()=>{if(item?.saved)void shelf.remove(item.revisionId);};
  function library(navigating=false){
    games.stop();
    stopPlacement();
    link.hide();
    change("library",navigating);
    if(cloud?.sync && personal.queue.pending())cloud.refresh();
    status();
    return shelf.load().then(()=>{if(screen==="library")shelf.returnToList();});
  }
  function home(){
    shelf.reset();
    if(nav.home())return;
    if(screen==="library"){
      chrome.show("library");
      shelf.heading();
      shelf.list();
      window.scrollTo(0,0);
      $("library").querySelector("h1").focus({preventScroll:true});
    }else goLibrary();
  }
  $("classic").onclick=()=>overlays.dismiss("vault",exit);
  $("back").onclick=()=>playlistId ? nav.back("setup") || openActivity(playlistId) : goLibrary();
  $("home").onclick=()=>playlistId ? lists.open() : item.draft ? nav.back("detail") || returnToDetail() : goLibrary();

  let exampleKey;
  function drawMap(host,live=false){
    let court=current();
    if(host===$("detail-map") && item.id==="quick-drill" && validRun()){
      exampleKey=JSON.stringify([practice.plan.layout,settings]);
      court=quickExample(court,settings);
    }
    return drawCourt($,host,court,{story,usingKit,assigned,plan,simulatedFlash,live,
      tap:real() || !live ? null : role=>{
        if(!session.blocked && snapshot.phase==="play")game.tap(role);
      }});
  }
  function select(entry,preset,pods=labels().length>0,configuration) {
    stopPlacement();
    if (item?.id!==entry.id) assigned=undefined;
    item=entry;
    usingKit=false;
    if(entry.saved && !preset)shelf.remember(entry);
    const last=configuration?.settings ? configuration : !entry.draft && !configuration && activity.last(entry.id);
    presets.reset(preset,!!last && !configuration);
    const filters=last ? {style:last.style,players:String(last.players),pods:last.autoPods ? "" : String(last.count),coach:last.coach,session:last.session,raceStart:last.raceStart} :
      entry.draft ? {} : shelf.selected;
    if(last && !last.autoPods)filters.layout=last.layout;
    practice.select(entry.definition,filters,last?.pods===false);
    settings=prefs.get(item.id,specs());
    if(last?.settings && validSettings(specs(),last.settings))Object.assign(settings,
      Object.fromEntries(Object.keys(specs()).map(key=>[key,last.settings[key]])));
    if(configuration?.mode){
      settings=Object.fromEntries(Object.entries(specs()).map(([k,s])=>[k,s.default]));
      settings.mode=configuration.mode;
    }
    if(entry.draft)detailInfo(last?.pods===false);
    else usingKit=pods && !hardwareBlocker(current());
    $("related").hidden=true;
    $("remove").hidden=!entry.saved;
    $("remove-status").textContent="";
    $("real").disabled=!!hardwareBlocker(current());
    $("cover").classList.remove("c-custom-art");
    delete $("cover").dataset.kind;
    editor.detail(entry);
    $("details").textContent=entry.draft ? "← Draft preview" : "← Drill details";
    iconButton($("home"),"back",entry.draft ? "Back to draft" : shelf.title);
    change("detail");
  }
  function detailInfo(simulation=false) {
    practice.mount($("setup-practice"),simulation);
    showDrillDetails($,item.definition,current());
    drawMap($("detail-map"));
  }
  function toolDetail(){
    stopPlacement();
    showToolDetails($,item);
    change("detail");
  }
  $("sim").onclick=()=>item.tool ? setupTool("simulate") : setup(false);
  $("real").onclick=()=>item.tool ? setupTool("pods") : setup(true);
  function returnToDetail(pods=usingKit) {
    if(item.tool)return toolDetail();
    stopPlacement();
    usingKit=!item.draft && pods && !hardwareBlocker(current());
    link.hide();
    if(item.draft)detailInfo(playMode()==="simulate");
    change("detail");
    refresh();
  }
  $("details").onclick=()=>{
    if(!playlistId)return nav.back("detail") || returnToDetail();
    stopPlacement();
    if(item.tool)showToolDetails($,item);
    else{
      $("cover").hidden=true;
      $("discard-preview").hidden=true;
      showDrillDetails($,item.definition,current());
      drawMap($("detail-map"));
    }
    change("detail");
  };

  function captureDrill(){
    if(!validRun())return null;
    return {...(current().training?.type==="quick" && {style:practice.plan.mode}),players:practice.plan.players,count:practice.plan.pods,raceStart:!!practice.plan.raceStart,autoPods:practice.autoPods,
      layout:practice.plan.layout,session:practice.plan.session,pods:usingKit,coach:$("coach-start").checked,settings};
  }
  function applyPreset(o){
    if(!playlistId){
      const base=presets.active?.pin ? presets.pinned(presets.active) : shelf.rows.find(r=>r.id===item.id);
      if(base)item=base;
    }
    stopPlacement();
    const physical=o?.pods??usingKit;
    practice.select(item.definition,o ? {style:o.style,players:String(o.players),pods:o.autoPods?"":String(o.count),
      layout:o.autoPods?undefined:o.layout,coach:o.coach,session:o.session,raceStart:o.raceStart} : {},!physical);
    settings=Object.fromEntries(Object.entries(specs()).map(([k,s])=>[k,s.default]));
    const valid=o && validSettings(specs(),o.settings);
    if(valid)for(const key of Object.keys(settings))settings[key]=o.settings[key];
    setup(physical);
    if(o && (!valid || practice.plan.players!==o.players || (!o.autoPods && practice.plan.pods!==o.count)))
      $("preset-note").textContent="Setup adjusted for this kit or drill. Check before starting.";
  }

  function showSetupMode(mode){
    modes.screen.closest("label").hidden=modes.screen.disabled=!item.tool;
    modes.pods.disabled=!item.tool && !!hardwareBlocker(current());
    modes[mode].checked=true;
    $("mode").textContent=modeLabel()+" · Setup";
    iconButton($("start"),"play",mode==="simulate" ? "Start simulation" : item.tool ? "Start game" : "Start drill");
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
    if(combined()){
      prepareSetup(playMode()==="pods");
      nav.replace("detail",item.id,usingKit);
      setupStatus();
      refresh();
    }else if(item.tool)setupTool(playMode());
    else setup(playMode()==="pods");
    target.focus({preventScroll:true});
  };

  function prepareSetup(pods,replay=false) {
    usingKit=pods;
    if(combined())detailInfo(!usingKit);
    else practice.mount($("setup-practice"),!usingKit);
    if (!replay) assigned=item.draft ? {} : remembered();
    showSetupMode(usingKit?"pods":"simulate");
    $("setup-title").textContent=current().name;
    if (!validSettings(specs(),settings)) settings=prefs.get(item.id,specs());
    $("assign").hidden=!usingKit;
    $("setup-map").hidden=!usingKit;
    $("identify").setAttribute("aria-expanded","false");
    presets.mount($("setup-presets"),item.draft?null:item.id,captureDrill,applyPreset);
    renderSettings($,item.definition,practice,settings,setupStatus);
  }
  function setup(pods,replay=false) {
    // A separate screen is still used for playlist entries, presets and replay.
    root.classList.remove("combined");
    prepareSetup(pods,replay);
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
  function validRun(){
    const s=practice.plan.session;
    return (current().training?.type!=="quick" || settings.distractors<current().lanes[0].pods.length) &&
      validSettings(specs(),settings) && (s?.mode!=="time" ||
      Number.isInteger(s.seconds) && s.seconds>=1 && s.seconds<=3600);
  }
  function setupStatus() {
    if (!configuring()) return;
    if (item.tool) return toolSetupStatus();
    if(item.id==="best-of-five")$("setup-title").textContent="Finish Line · Best of "+settings.bestOf;
    const valid=validRun();
    if(combined() && item.id==="quick-drill" && valid){
      $("name").textContent=patterns[settings.mode];
      $("needs").textContent="Quick Drill · "+practice.plan.pods+" pods · "+
        (settings.goalType==="continuous"?"Continuous":(settings.cycles>1?settings.cycles+" × ":"")+
          (settings.goalType==="hits"?settings.hits+(settings.hits===1?" hit":" hits"):settings.seconds+" sec"));
      $("instructions").textContent=quickBrief(settings,current().lanes.length);
      if(exampleKey!==JSON.stringify([practice.plan.layout,settings]))drawMap($("detail-map"));
    }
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
      renderRoles($,current(),plan,busy,flashPod,(role,spare)=>{
        if(busy || !labels().includes(spare))return;
        stopPlacement();
        assigned[role]=spare;
        setupStatus();
      });
    }
    $("setup-map").hidden=!usingKit || (combined() && !placement && $("roles").hidden);
    if(!$("setup-map").hidden)drawMap($("setup-map"));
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
    if(session.blocked)return;
    if(item.tool){
      if(usingKit && busy)return;
      if(screen==="results" && !games.canReplay())return adjust();
      return games.start();
    }
    if (busy || !validRun() || missing().length) {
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
      if(item.id==="quick-drill")quickRuns.record(captureDrill(),specs());
      if(!item.draft)activity.launch(presets.id??item.id,captureDrill(),item.id);
    } catch (error) {
      game.stop();
      $("message").textContent=error.message;
    }
  }
  const adjust=()=>{
    if(!playlistId && (item.tool || item.draft ? nav.back("setup") : nav.back("setup","detail")))return;
    if(item.tool){games.stop();return setupTool(playMode());}
    setup(usingKit,true);
  };
  $("adjust").onclick=adjust;
  $("start").onclick=$("again").onclick=launch;
  const {restart,confirm,cancelHold}=playNavigation({
    $,session,home,launch,endDrill,screen:()=>screen,
    paused:()=>screen==="live" ? snapshot.phase==="paused" : games.paused,
    pauseForExit(){
      if(screen==="gameplay")return games.pauseForExit();
      if(snapshot.phase==="paused")return false;
      pause();
      return true;
    },
    resumeAfterExit(){
      if(screen==="gameplay")games.resumeAfterExit();
      else $("resume").click();
    }
  });

  let breakFrames;
  function tick() {
    if (screen!=="live" || !frame) return;
    const age=timestamp()-frame.at;
    if(!session.blocked && snapshot.remaining!=null) audio.tick(snapshot.remaining-age);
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
    if(session.blocked && ["play","countdown"].includes(next.phase))return pause("Play interrupted.");
    session.playing(["play","countdown","finish"].includes(next.phase));
    if (real()) void run.apply(next);
    breakFrames=matchCue(next);
    frame=link.publish({...next,physical:real()},settings);
    if(!session.blocked)audio.show(next);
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
    $("stop").disabled=next.phase==="finish";
    $("pause").disabled=$("live-settings").disabled=next.phase==="finish";
    iconButton($("pause"),paused?"play":"pause",paused?"Resume":"Pause");
    $("resume").hidden=true;
    $("recovery").hidden=!paused;
    const mapLabel=$("game-map").querySelector(".c-map-label");
    mapLabel.hidden=paused;
    mapLabel.textContent=next.promptBlue ? "Tap blue on the map" :
      next.controls?.nextSet ? "Rest until the next set" :
      acceptsTaps() ? "Tap the pods on screen" : "Live pod positions";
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
      restart.disabled=snapshot.phase==="finish" || busy || !!missing().length;
      if(restart.disabled || restart.hidden)cancelHold();
    }
    if (screen!=="live" || snapshot.phase!=="paused") return;
    const absent=missing().map(role=>"Pod "+assigned[role]+" ("+role+")");
    $("lost").textContent=absent.length ? absent.join(", ")+" disconnected. Reconnect to restart this cue." :
      (pauseReason ? pauseReason+" " : "")+"Ready to restart the current cue. Your score is safe.";
    $("pause").disabled=$("resume").disabled=!!absent.length || busy;
  }
  function pause(reason="") {
    if (screen!=="live") return;
    pauseReason=reason;
    game.pause();
  }
  $("pause").onclick=()=>snapshot.phase==="paused" ? $("resume").click() : pause();
  $("resume").onclick=()=>{
    if (session.blocked || busy || missing().length) return;
    pauseReason="";
    game.resume();
  };
  // Only undo a pause owned by this panel. A device interruption or missing
  // pod must never allow automatic resumption.
  function livePanel(id){
    const dialog=$(id),pending=snapshot.phase!=="paused",stamp=session.generation;
    if(pending)pause();
    dialog.onclose=()=>{
      dialog.onclose=null;
      if(pending && screen==="live" && stamp===session.generation && !session.blocked)$("resume").click();
    };
    dialog.showModal();
    dialog.scrollTop=0;
    return action=>{
      dialog.onclose=null;
      dialog.close();
      action();
    };
  }
  function endDrill(){
    if(screen!=="live" || snapshot.phase==="finish" || $("end").open)return;
    const next=playlistId && lists.queue.list.items[lists.queue.index+1];
    $("end-next").hidden=!next;
    if(next)$("end-next").textContent="Next drill → "+next.name;
    $("end-status").textContent=item.definition.name;
    $("end-stay").textContent=snapshot.phase==="paused"?"Stay paused":"Resume";
    const choose=livePanel("end");
    $("end-stay").onclick=()=>$("end").close();
    $("end-results").onclick=()=>choose(()=>game.stop());
    $("end-library").onclick=()=>choose(()=>{game.stop();home();});
    $("end-next").onclick=()=>choose(()=>{game.stop();openActivity(next.id);});
  }
  $("stop").onclick=endDrill;
  $("live-settings").onclick=()=>{
    const draft={...settings},plan={...practice.plan,session:structuredClone(practice.plan.session)};
    $("audio-options").hidden=true;
    $("sound").setAttribute("aria-expanded","false");
    const choose=livePanel("edit-live");
    const field=id=>$(id==="settings"?"edit-fields":"edit-interval");
    const blocked=()=>session.blocked || busy || missing().length;
    function check(){
      const valid=(current().training?.type!=="quick" || draft.distractors<current().lanes[0].pods.length) && validSettings(specs(),draft) && (plan.session?.mode!=="time" ||
        Number.isInteger(plan.session.seconds) && plan.session.seconds>=1 && plan.session.seconds<=3600);
      $("edit-apply").disabled=!valid;
      $("edit-note").textContent=valid?"":"Check the highlighted values before restarting.";
    }
    renderSettings(field,item.definition,{plan},draft,check);
    // Avoid duplicate Pace IDs with the background setup page.
    const fields=$("edit-fields");
    for(const node of fields.querySelectorAll("[id], [for], [aria-controls]")){
      for(const key of ["id","for","aria-controls"])if(node.hasAttribute(key))node.setAttribute(key,"edit-"+node.getAttribute(key));
    }
    check();
    $("edit-cancel").onclick=()=>$("edit-live").close();
    $("edit-setup").onclick=()=>choose(()=>{game.stop();setup(usingKit,true);});
    $("edit-apply").onclick=()=>{
      if(blocked() || $("edit-apply").disabled){
        $("edit-note").textContent="Reconnect missing pods before restarting.";
        return;
      }
      choose(()=>{
        settings=draft;
        if(plan.session)Object.assign(practice.plan.session,plan.session);
        if(playlistId)lists.queue.configure(playlistId,captureDrill(),false);
        launch();
      });
    };
  };
  $("compact").onclick=()=>compact(!board.classList.contains("small"));
  $("final-project").onclick=$("project").onclick=()=>{
    $("message").textContent=link.open() ? "" : "Allow pop-ups to open the spectator window.";
  };

  function loss(label) {
    if(item?.tool){
      if(screen==="gameplay")games.lost(label);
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
    if(!configuring() || !usingKit)return kitColors(labels());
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
      if (!demo) for (const [label,color] of lineup) void kit.light(label,color.led,false,null,true);
    }
    kitPanel();
  };
  function kitPanel() {
    const colors=lineupColors();
    if (lineup && [...colors.keys()].join("")!==[...lineup.keys()].join("")) stopLineup();
    $("lineup").hidden=!colors.size || screen==="live" || games.active;
    $("colors").disabled=busy && !lineup;
    $("colors").textContent=lineup ? "Turn off colors" : configuring() && usingKit ? "Light assigned pods" : "Light by color";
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
    overlays.show("devices",remember);
  }
  $("kit").onclick=$("manage").onclick=$("fix").onclick=()=>openKit();
  $("demo-toggle").onclick=()=>{
    if (screen==="live" || busy || kit.labels.length) return;
    stopLineup();
    demo=!demo;
    if (demo) demoOnline=new Set(demoKit);
    if (configuring()) {
      if(!item.tool)assigned=remembered();
      $("mode").textContent=modeLabel()+" · Setup";
    }
    refresh();
  };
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
      if(overlays.restore(route,()=>{
        if(screen==="results" && ["live","gameplay"].includes(route.screen))nav.replace("results",item.id,currentMode());
      }))return;
      if(screen==="live"){
        // Back has already popped our live entry. Restore it before asking
        // so a cancellation leaves the same history and active session.
        nav.restore(route);
        nav.visit("live",item.id,currentMode());
        const open=["end","edit-live","confirm"].map($).find(d=>d.open);
        if(open)open.close("cancel");
        else endDrill();
        return;
      }
      restoring=true;
      try {
        story.close();
        stopPlacement();
        games.stop();
        link.hide();
        nav.restore(route);
        const wasPlaylist=playlistId;
        playlistId=undefined;
        if(route.entry){
          openActivity(route.entry);
          if(!playlistId)return nav.replace("playlists");
          if(route.screen==="detail")$("details").click();
          else if(route.screen!=="setup")nav.replace("setup",item.id,currentMode());
          return;
        }
        if(wasPlaylist)item=undefined;
        if (route.screen==="classic") return exit();
        if (route.screen==="library"){
          shelf.restore(route.view);
          return void library();
        }
        if (route.screen==="playlists") return lists.open();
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
          const entry=shelf.rows.find(r=>r.id===route.id);
          if (!entry) {
            nav.replace("library");
            return void library();
          }
          if (item!==entry && !(presets.active && item?.id===entry.id)) select(entry,undefined,route.pods);
          // Going straight back to simulator setup must keep its virtual court.
          else if (route.screen==="detail") returnToDetail(route.pods);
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
      if(route?.view)void loaded.then(()=>{
        if(screen==="library" && shelf.restore(route.view)){
          chrome.show("library",false,shelf.personalView);
          shelf.heading();
          shelf.list();
        }
      });
      restoring=false;
      void loaded.then(()=>{
        if (route && route.screen!=="library" && history.state?.screen===route.screen) {
          this.restore(route);
          return;
        }
        if (root.hidden || screen!=="library") return;
        const tool=tools.find(t=>t.id===sourceId);
        if(tool)return openTool(tool);
        const starter=shelf.rows.find(row=>row.id===sourceId);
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
      if (screen==="library") shelf.list();
      if (!busy && !item?.tool && (screen==="detail" || (screen==="setup" && usingKit && !placement))) practice.refit();
      if (configuring()) setupStatus();
      recovery();
    },
    connection(summary) { connection=summary; status(); },
    batteries(values) { low=values; status(); },
    lost(label) { if (!demo) loss(label); },
    event(packet) { if(session.blocked && packet.type==="packet")return; if(games.active)return games.event(packet); if (packet.type!=="packet" || !clock.interrupted()) run.event(packet); },
  };
}
