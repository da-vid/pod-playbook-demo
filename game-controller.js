import {buzzer} from "./engine/buzzer.js?v=86";
import {pickup,publicBoard} from "./engine/game-tools.js?v=83";
import {action,gameBoard} from "./game-board.js?v=83";
import {gameSettings} from "./game-settings.js?v=97";
import {iconButton} from "./coach-ui.js?v=97";

const pad=n=>String(n).padStart(2,"0");
function clock(ms,round=Math.ceil){
  const seconds=round(ms/1000);
  return Math.floor(seconds/60)+":"+pad(seconds%60);
}
const dim=(hex,f)=>"#"+hex.slice(1).match(/../g).map(n=>Math.round(parseInt(n,16)*f).toString(16).padStart(2,"0")).join("");
function pickupView(g,c,now){
  const playing=g.phase==="running",age=now-g.at;
  const message=({paused:"Paused",expired:"Time’s up",ended:"Final score"})[g.phase]??"Period "+g.period;
  const rows=c.names.map((name,index)=>{
    const color=c.colors[index],since=now-g.last[index];
    const flash=since<140,locked=since<c.guard;
    let light=null;
    if(playing){
      const pulse=.85+.15*Math.cos(Math.floor(now/160)*Math.PI/8);
      light=flash?"#ffffff":locked?dim(color.led,.08):
        g.sound==="pressure" && age<500?"#ffbf00":dim(color.led,pulse);
    }else if(g.phase==="expired" && now-g.expiredAt<850)light=(now-g.expiredAt)%400<200?"#ffbf00":null;
    return {index,name,color:color.screen,score:g.scores[index],correct:true,light,
      tap:"tap",tapLabel:"Score a point",disabled:!playing,
      detail:c.labels[index]?"Pod "+c.labels[index]:"",bonus:playing && since<700?"+"+g.streak[index]:""};
  });
  return {message,clock:c.seconds?clock(g.time):c.elapsed?clock(g.time,Math.floor):"",rows};
}
function pickupActions(g,c){
  const actions=[];
  if(g.phase==="expired" || g.phase==="paused"){
    actions.push(["+30 s","extend",30],["+1 min","extend",60]);
    if(g.time)actions.push(["−30 s","extend",-30]);
    actions.push(["New period","period"]);
  }
  return actions;
}

function buzzerView(g,c,now){
  const name=c.names[g.claim];
  const state=g.phase,quiz=g.mode==="quiz",waiting=state==="set";
  const msg={set:c.release==="random"?"Wait for green":"Wait for the coach",open:"Buzz now!",
    settling:"Checking the finish…",excluded:"All locked out · Replay",tie:"Tie · Replay this round",
    claim:name+" buzzed first",ended:"Game over",timeout:name+" · Time’s up",
    correct:name+" · Correct!",wrong:name+" · Incorrect"};
  const rows=c.names.map((name,index)=>{
    const color=c.colors[index],hit=g.hits.find(h=>h.index===index);
    const winner=g.claim===index,blocked=g.out.has(index);
    let light=null;
    if(state!=="ended"){
      if(state==="correct")light=now-g.at<160?"#ffffff":now-g.at<750?"#00ff00":winner?color.led:null;
      else if(state==="wrong" && winner)light=now-g.at<550?"#ff0000":null;
      else if(blocked)light=now-g.at<450?"#ff0000":dim(color.led,.06);
      else if(state==="set")light="#ffbf00";
      else if((state==="open" || state==="settling") && !hit)light=dim("#00ff00",.8+.2*Math.cos(Math.floor(now/150)*Math.PI/8));
      else if(state==="tie" && hit)light="#ffbf00";
      else if(hit)light=now-g.at<180?"#ffffff":color.led;
      else light=dim(color.led,.06);
    }
    const enabled=!hit && !blocked && (["open","settling"].includes(state) || (waiting && c.early));
    const instruction=blocked?"Locked":g.pausedAt!=null?"":waiting?"Wait":enabled?"Buzz":"";
    const score=quiz?g.scores[index]:winner?"1st":state==="tie" && hit?"Tie":blocked?"Out":instruction||"—";
    return {index,name,color:color.screen,light,highlight:winner,score,tap:"tap",tapLabel:"Buzz",disabled:!enabled,correct:quiz && state!=="ended",
      detail:[c.labels[index]?"Pod "+c.labels[index]:"",quiz && instruction].filter(Boolean).join(" · ")};
  });
  if(state==="tie" && quiz)for(const r of rows)if(g.hits.some(h=>h.index===r.index)){
    r.highlight=true;
    r.detail="Tied";
  }
  const timer=quiz && state==="claim" && c.answer && Number.isFinite(g.deadline)?" · "+clock(g.deadline-now):"";
  if(g.mode==="fastest")return fastestView(g,c,now,rows,msg[state]);
  return {message:msg[state],clock:(quiz?"Question ":"Round ")+g.round+timer,rows};
}
function fastestView(g,c,now,rows,message){
  const done=g.phase==="results" || g.phase==="ended";
  const total=g.phase==="ended" && c.series!=="off";
  const time=ms=>(ms/1000).toFixed(3)+" s";
  const summary=i=>c.series==="points"?g.scores[i]+" pts":time(g.scores[i]);
  const hits=g.hits;
  for(const row of rows){
    const h=hits.find(r=>r.index===row.index);
    const age=now-g.at;
    if(h && !done){
      row.score="✓";
      row.light=age<160 && h===hits.at(-1)?"#ffffff":dim(c.colors[row.index].led,.12);
    }
    if(!done)continue;
    row.tap=null;
    row.highlight=h?.place===1;
    row.score=total?summary(row.index):h?time(h.ms):"—";
    row.detail=total?"":h?"#"+h.place+(h.gap?" · +"+time(h.gap):""):"No response";
    if(!total && c.series!=="off")row.detail+=" · "+summary(row.index);
    row.order=total?(c.series==="points"?-1:1)*g.scores[row.index]:h?.place??Infinity;
    row.light=null;
    if(g.phase==="results" && h){
      if(h.place===1 && age<1000)row.light=age%360<180?"#ffffff":"#00ff00";
      else if(age>=1000+(h.place-1)*190 && age<1190+(h.place-1)*190)row.light=c.colors[row.index].led;
    }
  }
  if(done){
    rows.sort((a,b)=>a.order-b.order);
    if(total)for(const r of rows){
      r.highlight=r.order===rows[0].order;
      r.detail="#"+(rows.findIndex(x=>x.order===r.order)+1);
    }
    message=total?(c.series==="points"?"Final points":"Average reaction time"):hits.length?"Round results":"No responses";
  }
  const remaining=g.phase==="open" && c.limit==="timed"?" · "+clock(g.deadline-now):"";
  return {message,clock:"Round "+g.round+(c.series!=="off"?" of "+c.rounds:"")+remaining,rows};
}
function buzzerActions(g,c){
  const a=[];
  if(g.phase==="set" && c.release==="coach")a.push(["Open buzzers","open"]);
  if(g.mode==="fastest"){
    if(g.phase==="open")a.push(["End round","close"]);
    if(g.phase==="excluded")a.push(["Replay","replay"]);
    if(g.phase==="results")a.push(c.series!=="off" && g.round>=c.rounds?["Final standings","total"]:["Next round","next"]);
    return a;
  }
  if(g.mode==="quiz"){
    if(["claim","timeout"].includes(g.phase))a.push(["✓ Correct","correct"],["✕ Incorrect","wrong"]);
    if(g.phase==="wrong" && c.reopen!=="end" && g.out.size<c.players)a.push(["Reopen","reopen"]);
    if(g.phase==="tie" || g.phase==="excluded")a.push(["Replay","replay"]);
    if(["correct","wrong"].includes(g.phase))a.push(["Next question","next"]);
    else a.push(["Skip","skip"]);
    return a;
  }
  if(g.phase==="claim")a.push(["Next round","next"]);
  if(g.phase!=="settling")a.push(["Replay round","replay"]);
  return a;
}

export function projectGame(g,c,now){
  if(!g.mode)return pickupView(g,c,now);
  const view=buzzerView(g,c,g.pausedAt??now);
  if(g.pausedAt!=null){
    view.message=["set","open","settling"].includes(g.phase)?"Paused · Resume to continue":"Paused · "+view.message;
    for(const row of view.rows)Object.assign(row,{light:null,disabled:true,correct:false});
  }
  return view;
}
// A seat can stay lit from "wait" through "go". Only reuse its token
// within one response window, including pulse frames and the tie window.
export function gameRadio(kit,c,send){
  const cues=new Map();
  return {
    lost(label){cues.delete(label);},
    paint(row,g){
      const label=c.labels[row.index];
      if(!label)return;
      let cue=cues.get(label);
      if(!row.light || !row.tap || row.disabled){
        cues.delete(label);
        cue=null;
      }else if(!cue || cue.window!==g.window){
        cue={seat:row.index,window:g.window};
        cues.set(label,cue);
      }
      return kit.light(label,row.light,false,cue);
    },
    event(p){
      const cue=cues.get(p.label);
      if(!cue || cue!==p.cue)return;
      if(p.type==="write"){
        cue.firstWrite??=p.at;
        return;
      }
      if(p.type!=="packet" || p.kind!=="lit tap" || (p.pending && !p.brightnessOnly))return;
      // Held lights can be refreshed by a pulse. Bound the device interval
      // by the first write of this cue, never the most recent pulse.
      if(cue.firstWrite==null || p.at<cue.firstWrite || p.deviceMs>Math.ceil(p.at-cue.firstWrite))return;
      send("tap",cue.seat,p.at);
    }
  };
}

export function gameController({$,session,kit,labels,virtual,activity,presets,change,link,audio,mode,prepare,changed,refresh,native}){
  let entry,form,g,c,radio,board,timer,seen,lastView,buttons,confirming=false;
  const live=$("gameplay"),actions=$("game-actions"),host=$("game-board");
  const pause=$("game-pause"),finish=$("game-finish"),undo=$("game-undo"),finalUndo=$("final-undo");

  function setup(base,options){
    stop();
    entry=base;
    form=gameSettings($("game-fields"),entry.tool,options,mode,labels,changed);
  }
  function stop(){
    clearInterval(timer);
    if(!g)return;
    session.playing(false);
    if(c.mode==="pods" && !virtual() && c.labels.length)void kit.dark();
    audio.reset();
    link.hide();
    g=null;
  }
  function start(){
    const options=form.read();
    if(!options)return;
    const config=form.config(options);
    if(config.mode==="pods" && !config.labels.length){changed();return;}
    stop();
    prepare();
    c=config;
    radio=gameRadio(kit,c,send);
    audio.reset();audio.unlock();
    const {names,...preferences}=options.settings;
    activity.launch(presets.id??entry.id,{...options,settings:preferences},entry.id);
    g=entry.tool==="pickup"?pickup(c,performance.now()):buzzer(entry.tool,c,performance.now());
    lastView=buttons="";
    confirming=false;
    seen=0;
    board=gameBoard(host,send,c.mode==="simulate");
    live.append(host);
    live.dataset.tool=entry.tool;
    live.classList.toggle("gt-many",c.players>4);
    $("game-live-title").textContent=entry.definition.name;
    undo.hidden=!["pickup","quiz"].includes(entry.tool);
    change("gameplay");
    refresh();
    render();
    timer=setInterval(render,50);
  }
  function send(type,value,now=performance.now()){
    if(!g || (session.blocked && type!=="pause"))return;
    if(type!=="tap")confirming=false;
    g.send(type,value,now);
    if(type==="pause")audio.reset();
    render();
  }
  function render(){
    if(!g)return;
    const now=performance.now();
    g.tick(now);
    const paused=g.phase==="paused" || g.pausedAt!=null;
    session.playing(!paused && !["ended","expired"].includes(g.phase));
    if(g.serial!==seen){
      seen=g.serial;
      if(g.sound && !session.blocked)audio.cue(g.sound,g.streak?.[g.seat]);
    }
    const view=projectGame(g,c,now);
    view.title=entry.definition.name;
    view.mode=c.mode==="pods" && virtual()?"Demo kit":c.mode==="pods"?"Physical pods":c.mode==="simulate"?"Simulation":"Screen only";
    if(c.mode==="simulate")for(const row of view.rows){
      row.pod=c.labels[row.index];
      row.detail=row.detail.replace(/^Pod [A-L](?: · )?/,"");
    }
    if(session.blocked)for(const row of view.rows)row.light=null;
    const data=publicBoard(view);
    const online=labels();
    for(const row of view.rows){
      const label=c.labels[row.index];
      if(c.mode!=="pods")continue;
      if(!label){
        row.detail=[row.detail,"On screen"].filter(Boolean).join(" · ");
        continue;
      }
      if(!online.includes(label))row.detail="Pod "+label+" offline · use screen";
      else if(!virtual())radio.paint(row,g)?.catch(()=>{});
    }
    board(view);
    const key=JSON.stringify(data);
    if(key!==lastView){link.tool(data);lastView=key;}
    undo.disabled=finalUndo.disabled=g.pausedAt!=null || !g.canUndo || (entry.tool==="quiz" && g.phase==="ended");
    if(g.phase==="ended"){
      if(host.parentElement!==$("final")){
        clearInterval(timer);
        finalUndo.hidden=entry.tool!=="pickup";
        $("result").textContent=view.title+" results";
        $("error").textContent="";
        $("final").replaceChildren(host);
        change("results");
        refresh();
      }
      return;
    }
    const pauseLabel=paused?"Resume":"Pause";
    if(pause.getAttribute("aria-label")!==pauseLabel)iconButton(pause,paused?"play":"pause",pauseLabel);
    pause.hidden=(!paused && entry.tool!=="pickup") || g.phase==="expired";
    const options=entry.tool==="pickup"?pickupActions(g,c):paused?[]:buzzerActions(g,c);
    const signature=JSON.stringify([options,confirming]);
    if(signature===buttons)return;
    buttons=signature;
    const items=confirming ? [action("Keep playing",()=>{confirming=false;render();finish.focus();}),
      action("End game",()=>send("end"),"gt-end")] :
      options.map(([label,type,value],i)=>action(label,()=>send(type,value),i?"":"c-primary"));
    actions.replaceChildren(...items);
    if(confirming)items[0].focus();
  }

  iconButton(finish,"stop","Finish");
  iconButton(undo,"undo","Undo");
  iconButton(finalUndo,"undo","Undo");
  iconButton($("game-project"),"screen","Spectator");
  pause.onclick=()=>send(g.phase==="paused" || g.pausedAt!=null?"resume":"pause");
  finish.onclick=()=>{confirming=!confirming;render();};
  undo.onclick=finalUndo.onclick=()=>send("undo");
  $("game-project").hidden=native;
  $("game-project").onclick=()=>{$("message").textContent=link.open()?"":"Allow pop-ups to open the spectator window.";};
  return {
    setup,stop,start,get active(){return !!g},
    get paused(){return g?.phase==="paused" || g?.pausedAt!=null;},
    interrupt(){
      if(!g || g.phase==="ended")return;
      confirming=false;
      send("pause");
      if(c.mode==="pods" && !virtual())void kit.dark();
    },
    lost(label){radio?.lost(label);},
    pauseForExit(){
      if(entry.tool!=="pickup" || g?.phase!=="running")return false;
      send("pause");
      return g.phase==="paused";
    },
    resumeAfterExit(){if(g?.phase==="paused")send("resume");},
    canReplay(){return c.mode!=="pods" || form.config(form.read(false)).labels.join("")===c.labels.join("");},
    preview(){return form.config(form.read(false));},
    read(report=true){return form.read(report);},
    sync(){form?.update();},
    event(p){if(g && c.mode==="pods" && !virtual())radio.event(p);}
  };
}
