import {offerSpectatorWindow} from "../score-display.js?v=100";
import {sequence} from "../effects-playground.js?v=79";
import {gallery} from "../engine/audition-cues.js?v=35";
import {sampleCue} from "../engine/visual-cues.js?v=79";
import {games,preview,advance,script,restLights} from "./games.js?v=2";
import {sounds,preferences,createAudio,samples,rate,takes,readPicks,pickList} from "./sound.js?v=97";
import {clock,drawBoard,lights,illuminate} from "./stage.js";

const $=id=>document.getElementById(id);
const picksKey="pod-playbook.preview.picks.v1";
let picks={};
try{picks=readPicks(JSON.parse(localStorage.getItem(picksKey)));}catch{/* Use session picks. */}
const choice=id=>picks[id]??"A";
const key="pod-playbook.preview.audio.v1";
let saved;
try{saved=JSON.parse(localStorage.getItem(key));}catch{/* Session defaults. */}
const prefs=preferences(saved);
const audio=createAudio(prefs,()=>notice("Audio unavailable. Visual previews are still active."));
let game=preview("duel"),soundMode=false,compact=false,viewer;
let clip="hit",instrument=choice(clip),timer,raf,run;
const muted=()=>prefs.muted || prefs.volume===0;
const notice=text=>{$("status").textContent=text;};
const playbackStatus=group=>muted()?"Muted":!prefs[group]?"Category off":"";
function applyPreferences(){
  $("mute").textContent=prefs.muted?"Unmute":"Mute";
  $("mute").setAttribute("aria-pressed",prefs.muted);
  $("level").value=prefs.volume+"%";
  audio.update();
  try{localStorage.setItem(key,JSON.stringify(prefs));}catch{notice("Settings apply to this visit only.");}
}
for(const field of ["volume","effects","cues"]){
  const el=$(field);
  if(el.type==="checkbox")el.checked=prefs[field];
  else el.value=prefs[field];
  el.oninput=()=>{
    prefs[field]=el.type==="checkbox"?el.checked:el.type==="range"?el.valueAsNumber:el.value;
    applyPreferences();
    $("audio-status").textContent="";
  };
}
$("mute").onclick=()=>{prefs.muted=!prefs.muted;applyPreferences();audio.unlock();};
$("settings").onclick=()=>{$("audio-status").textContent="";$("options").showModal();};
$("test").onclick=()=>{
  const id=prefs.cues?"go":"hit";
  audio.stop();
  $("audio-status").textContent=audio.play(id,choice(id))?sounds[id].label:
    playbackStatus(sounds[id].group)||"Audio unavailable";
};

for(const [id,{name}] of Object.entries(games)){
  for(const host of ["game","sequence"])$(host).add(new Option(name,id));
}
for(let n=2;n<=12;n++)$("players").add(new Option(n,n));
$("players").value=4;
const groups=[
  ["Routine feedback",["hit","error","miss"]],
  ["Gameplay cues",["countdown","go","release","pressure","reset"]],
  ["Milestones",["streak","lead","bonus","bank","bust"]],
  ["Finishes",["win","tie","finish"]],
];
for(const [label,keys] of groups){
  const heading=document.createElement("h3"),grid=document.createElement("div");
  heading.textContent=label;
  heading.className="group";
  grid.className="choices";
  for(const id of keys){
    const cue=sounds[id];
    const b=document.createElement("button");
    b.textContent=cue.label;
    b.dataset.clip=id;
    $("pick").add(new Option(cue.label,id));
    b.onclick=()=>{
      stop();
      $("report").textContent="";
      showClip(id,choice(id));
    };
    grid.append(b);
  }
  $("library").append(heading,grid);
}

$("pick").onchange=()=>document.querySelector('[data-clip="'+$("pick").value+'"]').click();

for(const [letter,label] of Object.entries(takes)){
  const row=document.createElement("div");
  const play=document.createElement("button");
  play.dataset.take=letter;
  play.textContent="▶ "+letter+" · "+label;
  play.onclick=()=>playClip([letter]);
  const star=document.createElement("button");
  star.dataset.star=letter;
  star.onclick=()=>{
    if(picks[clip]===letter)delete picks[clip];
    else picks[clip]=letter;
    try{localStorage.setItem(picksKey,JSON.stringify(picks));}catch{notice("Picks saved for this visit only.");}
    markTakes();
  };
  row.append(play,star);
  $("takes").append(row);
}
function markTakes(){
  for(const play of $("takes").querySelectorAll("[data-take]")){
    play.setAttribute("aria-pressed",play.dataset.take===instrument);
  }
  for(const star of $("takes").querySelectorAll("[data-star]")){
    const selected=star.dataset.star===picks[clip];
    star.textContent=selected?"★":"☆";
    star.setAttribute("aria-pressed",selected);
    star.title=(selected?"Unstar ":"Star ")+sounds[clip].label+" "+star.dataset.star;
    star.setAttribute("aria-label",star.title);
  }
  for(const button of $("library").querySelectorAll("[data-clip]")){
    const id=button.dataset.clip;
    button.textContent=sounds[id].label+(picks[id]?" ★"+picks[id]:"");
  }
  $("review").textContent="Review picks ("+Object.keys(picks).length+")";
}
$("review").onclick=()=>{
  stop();
  $("list").value=pickList(picks);
  $("copy").disabled=!$("list").value;
  $("copied").textContent="";
  $("favorites").showModal();
};
$("copy").onclick=async()=>{
  try{
    await navigator.clipboard.writeText($("list").value);
    $("copied").textContent="Copied";
  }catch{
    $("list").select();
    $("copied").textContent="Text selected. Copy it manually.";
  }
};

function framesFor(id,n=6,action=""){
  const pods="ABCDEF".slice(0,n).split("");
  if(id==="release"){
    const frame=(index,color,ms)=>({colors:new Map([[pods[index],color]]),ms});
    return [frame(0,"#a000a0",900),frame(0,"#ffbf00",900),
      ...pods.map((p,i)=>frame(i,"white",i===5?300:action==="slow"?200:140))];
  }
  return sequence({name:sounds[id].light,pods,layout:n===6?"rows":"line",focus:pods[action.endsWith("2")?3:0]});
}
function length(frames){return frames.reduce((sum,f)=>sum+f.ms,0);}
function drawWave(data,ms,offset){
  const canvas=$("waveform"),ctx=canvas.getContext("2d");
  const {width,height}=canvas;
  ctx.clearRect(0,0,width,height);
  const stride=Math.ceil(ms*rate/1000/200);
  ctx.fillStyle=["A","D"].includes(instrument)?"#ffb287":"#c2f58b";
  for(let i=0;i<200;i++){
    const start=i*stride-offset*rate/1000;
    let peak=0;
    for(let j=start;j<start+stride;j++)peak=Math.max(peak,Math.abs(data[j]||0));
    const h=Math.max(4,peak*height*1.35);
    ctx.fillRect(6*i,(height-h)/2,4,h);
  }
}
function showClip(id,take,action="",count=6){
  const sound=sounds[id];
  clip=id;
  $("pick").value=id;
  instrument=take;
  const frames=framesFor(id,count,action);
  const data=samples(id,take);
  const offset=id==="release"?1800:0;
  const ms=Math.max(length(frames),offset+data.length/rate*1000);
  $("family").textContent=sound.group==="cues"?"Gameplay cue":"Feedback";
  $("track").textContent=sound.label;
  $("pattern").textContent=id==="release"?"Windup and flight":gallery.find(item=>item.id===sound.light).title;
  $("instrument").textContent=take+" · "+takes[take];
  $("duration").textContent=(ms/1000).toFixed(2)+" s";
  $("needle").style.left="0";
  lights($("strip"),count);
  drawWave(data,ms,offset);
  for(const el of document.querySelectorAll("[data-clip]"))el.setAttribute("aria-pressed",el.dataset.clip===id);
  markTakes();
  return {frames,ms,audioMs:offset+data.length/rate*1000};
}

function clearPlayback(){
  clearTimeout(timer);
  cancelAnimationFrame(raf);
  audio.stop();
  illuminate($("strip"),new Map());
  for(const board of boards()){
    const el=board.querySelector(".lights");
    if(el)illuminate(el,restLights(game));
  }
}
function stop(){
  clearPlayback();
  run=null;
  $("stop").disabled=true;
  $("play").textContent=game.done?"▶ Replay example":"▶ Play example";
}
function playClip(order,index=0){
  stop();
  audio.unlock();
  $("stop").disabled=false;
  const take=order[index];
  const {frames,ms,audioMs}=showClip(clip,take);
  const compare=order.length>1;
  const start=performance.now();
  let fired=false;
  $("report").textContent=playbackStatus(sounds[clip].group);
  function tick(){
    const age=performance.now()-start;
    if(!fired && age>=(clip==="release"?1800:0)){
      fired=true;
      audio.play(clip,take);
    }
    illuminate($("strip"),sampleCue(frames,age).colors);
    $("needle").style.left=Math.min(100,age/ms*100)+"%";
    if(age<(compare?audioMs:ms))raf=requestAnimationFrame(tick);
    else if(index+1<order.length||$("loop").checked){
      illuminate($("strip"),new Map());
      timer=setTimeout(()=>playClip(order,(index+1)%order.length),450);
    }
    else $("stop").disabled=true;
  }
  tick();
}
$("compare").onclick=()=>playClip(Object.keys(takes));
$("stop").onclick=()=>{stop();$("report").textContent="Stopped";};
$("practice").onclick=()=>{
  stop();
  audio.unlock();
  $("stop").disabled=false;
  const keys=["hit","hit","error","hit","hit","hit","streak","hit","error","hit","hit","lead"];
  let i=0;
  function beat(){
    const id=keys[i++];
    const take=choice(id);
    const {frames,ms}=showClip(id,take);
    $("report").textContent="Practice · "+i+" of "+keys.length+" "+playbackStatus(sounds[id].group);
    audio.play(id,take);
    const start=performance.now();
    function light(){
      const age=performance.now()-start;
      illuminate($("strip"),sampleCue(frames,age).colors);
      $("needle").style.left=Math.min(100,age/ms*100)+"%";
      if(age<ms)raf=requestAnimationFrame(light);
    }
    light();
    timer=setTimeout(()=>{
      cancelAnimationFrame(raf);
      if(i===keys.length){
        if(!$("loop").checked){stop();return;}
        i=0;
      }
      beat();
    },sounds[id].priority>1?1250:570);
  }
  beat();
};
$("rush").onclick=()=>{
  stop();
  $("stop").disabled=false;
  const keys=["hit","hit","error","hit","hit","go","error","hit","hit","hit","hit","hit"];
  let n=0,played=0;
  function burst(){
    const id=keys[n++];
    showClip(id,choice(id));
    if(audio.play(id,choice(id)))played++;
    illuminate($("strip"),new Map([["ABCDEF"[n%6],id==="error"?"#f33":"#8f5"]]));
    $("report").textContent=n+" events · "+played+" sounds played · "+(n-played)+" suppressed";
    if(n<keys.length)timer=setTimeout(burst,78);
    else timer=setTimeout(stop,480);
  }
  burst();
};

function boards(){
  const result=[$("board")];
  if(viewer && !viewer.closed){
    try{
      const el=viewer.document.getElementById("mirror");
      if(el)result.push(el);
    }catch{viewer=null;}
  }
  return result;
}
$("spectator").hidden=!offerSpectatorWindow(location.protocol==="capacitor:");
$("spectator").onclick=()=>{
  if(viewer && !viewer.closed && boards().length===2){viewer.focus();return;}
  viewer=window.open("","_blank","popup,width=1040,height=720");
  if(!viewer){notice("Allow pop-ups to open the spectator window.");return;}
  notice("");
  const doc=viewer.document;
  doc.title="Spectator preview · Pod Playbook";
  const link=doc.createElement("link");
  link.rel="stylesheet";
  link.href=new URL("preview/playground.css",location.href);
  doc.head.append(link);
  doc.body.className="viewer";
  const mirror=$("board").cloneNode(true);
  mirror.id="mirror";
  doc.body.append(mirror);
  if(compact)drawBoard(mirror,game);
};

function buttons(host,choices){
  const update=choices.map(([action,label])=>action+label).join("|");
  if(host.dataset.signature===update)return;
  host.dataset.signature=update;
  host.replaceChildren(...choices.map(([action,label])=>{
    const b=document.createElement("button");
    b.dataset.action=action;
    b.textContent=label;
    b.onclick=()=>manual(action);
    return b;
  }));
}

function render(){
  const s=game;
  for(const el of boards())drawBoard(el,s,el===$("board")&&compact);
  $("roster").hidden=s.id!=="bank";
  $("hint").textContent=s.done?"Results stay up until you reset or replay.":({
    duel:"Try a close finish or add a point to either side.",
    bank:"Choose a group size above. Grow the pot or pass the turn.",
    pitch:"Watch the flight, then report the swing beneath the score.",
    relay:"Use the coach controls beneath the score to judge the play.",
  })[s.id];
  const calls={
    duel:[["hit","Player 1  +1"],["hit2","Player 2  +1"]],
    bank:s.pot?[["bank","Bank "+s.pot],...(s.pot<10?[["more","Continue +1"]]:[])]:[["more","Start turn +1"]],
    pitch:[["hit","On time +1"],["miss","Miss"]],
    relay:s.signal?[["clean","Clean play +2"],["bobble","Right read, bobble +1"],["wrong","Wrong play"],["skip","No play"]]:[["signal","Show signs"]],
  };
  const events={
    duel:[["lead","Change leader"],["streak","Player 1 streak"],["error","Player 1  −1"],["error2","Player 2  −1"],["warning","Time pressure"]],
    bank:s.pot?[["bust","Bust · lose pot"]]:[],
    pitch:[["fast","Fastball · 700 ms"],["slow","Changeup · 1,000 ms"]],
    relay:[],
  };
  buttons($("calls"),s.done?[]:calls[s.id]);
  buttons($("events"),s.done?[]:events[s.id]);
  buttons($("finishers"),s.done?[]:[...(s.scores.length>1?[["equal","Tie for first"]]:[]),["finish","Finish now"]]);
  $("play").textContent=run?"■ Stop example":s.done?"▶ Replay example":"▶ Play example";
}

function manual(action){
  stop();
  audio.unlock();
  game=advance(game,action);
  render();
  const frames=framesFor(game.cue,games[game.id].pods,action);
  const ms=length(frames),start=performance.now();
  let fired=false;
  function tick(){
    const age=performance.now()-start;
    if(!fired && age>=(game.cue==="release"?1800:0)){
      fired=true;
      audio.play(game.cue,choice(game.cue));
    }
    const colors=age<ms?sampleCue(frames,age).colors:restLights(game);
    for(const el of boards())illuminate(el.querySelector(".lights"),colors);
    if(age<ms)raf=requestAnimationFrame(tick);
  }
  tick();
}
function reset(){
  stop();
  game=preview($("game").value,Number($("players").value));
  render();
}
$("game").onchange=$("players").onchange=$("restart").onclick=reset;
$("minimize").onclick=()=>{
  compact=!compact;
  $("minimize").textContent=compact?"Expand":"Minimize";
  $("minimize").setAttribute("aria-pressed",compact);
  drawBoard($("board"),game,compact);
};
$("look").onchange=()=>{
  for(const el of boards())el.classList.toggle("daylight",$("look").value==="daylight");
};
for(const el of document.querySelectorAll("[data-size]"))el.onclick=()=>{
  $("frame").dataset.size=el.dataset.size;
  for(const b of document.querySelectorAll("[data-size]"))b.setAttribute("aria-pressed",b===el);
};

function playRun(id){
  stop();
  audio.unlock();
  let state=preview(id,Number($("players").value));
  const events=script(id);
  let total=0,index=0,frames=[],ms=0,startAt=0,fired=false;
  for(const step of events)step.at=total+=step.wait;
  const start=performance.now();
  run=true;
  $("stop").disabled=false;
  function tick(){
    const elapsed=performance.now()-start;
    while(index<events.length && elapsed>=events[index].at){
      const {action,at}=events[index++];
      state=advance(state,action);
      startAt=at;
      fired=false;
      const count=games[id].pods;
      if(soundMode){
        ({frames,ms}=showClip(state.cue,choice(state.cue),action,count));
        $("report").textContent=games[id].name+" · "+state.message;
      }else{
        game=state;
        render();
        frames=framesFor(state.cue,count,action);
        ms=length(frames);
      }
    }
    const age=elapsed-startAt;
    if(!fired && age>=(state.cue==="release"?1800:0)){
      fired=true;
      audio.play(state.cue,choice(state.cue));
    }
    const colors=sampleCue(frames,age).colors;
    if(soundMode){
      $("needle").style.left=Math.min(100,age/ms*100)+"%";
      illuminate($("strip"),colors);
    }else{
      for(const el of boards()){
        const timer=el.querySelector("[data-clock]");
        if(timer){
          game.seconds=Math.max(0,Math.min(15,Math.ceil((total-elapsed)/1000)));
          timer.textContent=clock(Math.max(0,game.seconds));
          timer.classList.toggle("urgent",game.seconds<=5&&!game.done);
        }
        illuminate(el.querySelector(".lights"),age<ms?colors:restLights(game));
      }
    }
    if(index<events.length || age<Math.max(ms,1800))raf=requestAnimationFrame(tick);
    else stop();
  }
  tick();
}
$("play").onclick=()=>run?stop():playRun(game.id);
$("reel").onclick=()=>playRun($("sequence").value);

function route(){
  stop();
  soundMode=location.hash==="#sound";
  $("sound-page").hidden=!soundMode;
  $("score-page").hidden=soundMode;
  $("heading").textContent=soundMode?"Sound playground":"Scoreboard playground";
  document.title=$("heading").textContent+" · Pod Playbook";
  for(const a of document.querySelectorAll("nav a")){
    if(a.hash===(soundMode?"#sound":"#scoreboard"))a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  }
  if(soundMode){
    $("report").textContent="";
    showClip(clip,choice(clip));
  }else render();
  window.scrollTo(0,0);
}
window.addEventListener("hashchange",route);
window.addEventListener("pagehide",()=>{
  stop();
  // This preview window has no independent game or feed after its host leaves.
  if(boards().length===2)viewer.close();
});
document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
applyPreferences();
route();
