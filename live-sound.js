import {startVoice} from "./audio/blue-prompts.js?v=97";
import { iconButton } from "./coach-ui.js?v=100";
import { createAudio, preferences, sounds } from "./audio/sound.js?v=97";

// Fixed production mix. Playground stars and audition settings are independent.
export const arcade=Object.freeze({error:"B",countdown:"B",release:"B",bust:"D"});
const final=s=>["finish","done"].includes(s?.phase);
export function soundEvent(prev,s) {
  if (final(s)) {
    if (final(prev)) return;
    if (s.intermission) return "reset";
    if(typeof s.goalMet==="boolean" && !s.series)return s.goalMet ? "win" : "bust";
    return s.leaders.length>1 ? "tie" : s.leaders.length ? "win" : "finish";
  }
  if (s.phase==="countdown") return prev?.phase!=="countdown" ? "countdown" : undefined;
  if (s.phase!=="play" || prev?.phase==="paused") return;
  if(prev?.promptBlue && !s.promptBlue)return "go";
  if(s.trainingSound)return s.trainingSound;
  if (s.waiting) return prev?.phase==="play" && !prev.waiting ? "reset" : undefined;
  const p=s.definition.presentation;
  const cue=p?.sounds?.[s.state];
  if (cue && s.token!==prev?.token) return cue;
  if (!prev || prev.phase!=="play" || prev.waiting) return;
  const pot=p?.spotlight;
  const changes=s.scores.flatMap((row,i)=>{
    const old=prev.scores[i];
    if (!old) return [];
    if (pot && row.points>old.points && s.extra[pot]<prev.extra[pot]) return ["bank"];
    if (row.misses>old.misses) return ["miss"];
    if (row.points<old.points || row.wrong>old.wrong) return ["error"];
    if (row.hitStreak>old.hitStreak && !(row.hitStreak%(p?.streakEvery ?? 5))) return ["streak"];
    if (row.points>old.points || row.hitStreak>old.hitStreak) return ["hit"];
    if (row.attempts>old.attempts) return ["error"];
    return [];
  });
  if (changes.includes("bank")) return "bank";
  if (s.feedback==="wrong" && prev.token!==s.token) return "error";
  if (pot && s.extra[pot]>prev.extra[pot]) return "bonus";
  if (changes.includes("streak")) return "streak";
  if (s.leaders.length===1 && prev.leaders.length===1 && prev.leaders[0]!==s.leaders[0]) return "lead";
  if (s.feedback==="correct" && prev.token!==s.token) return "hit";
  return changes.includes("error") ? "error" : changes[0];
}

// Observation only. No timers, callbacks to the runner or pending sounds.
export function liveSound(audio,failed=()=>{}) {
  let previous,warned,leader;
  function play(key) {
    try { if (key) audio.play(key,arcade[key] ?? "A"); }
    catch { failed(); }
  }
  function stop() {
    try { audio.stop(); } catch { failed(); }
  }
  return {
    reset(){previous=null; leader=null; warned=false; stop();},
    show(s) {
      if (s.phase==="paused" || s.phase==="stopped") stop();
      if (s.waiting || s.phase==="countdown") warned=false;
      let event=soundEvent(previous,s);
      if (s.phase==="play" && !s.waiting && s.leaders?.length===1) {
        const now=s.leaders[0];
        if (leader && leader!==now && (!event || event==="hit")) event="lead";
        leader=now;
      }
      if (s.waiting) leader=null;
      play(event);
      previous=s;
    },
    tick(ms) {
      if (!warned && previous?.phase==="play" && !previous.trainingBreak && ms>0 && ms<=5000) {
        warned=true;
        play("pressure");
      }
    },
  };
}

export function coachAudio(root) {
  const key="pod-playbook.audio.v1";
  let saved;
  try { saved=JSON.parse(localStorage.getItem(key)); } catch {}
  const p=preferences(saved);
  const get=id=>root.querySelector("#c-"+id);
  const failed=()=>{get("audio-status").textContent="Audio unavailable. You can keep playing.";};
  const native=globalThis.webkit?.messageHandlers?.podAudio;
  const audio=createAudio(p,failed,native),live=liveSound(audio,failed);
  const voice=startVoice(p,native,()=>{get("audio-status").textContent="Spoken cues need an installed English voice.";});
  function sync(){
    iconButton(get("mute"),p.muted ? "mute":"sound",p.muted ? "Unmute":"Mute");
    get("mute").setAttribute("aria-pressed",String(p.muted));
    for (const group of ["effects","cues","speech"]) get(group).checked=p[group];
    get("volume").value=p.volume;
    get("volume-label").textContent=p.volume+"%";
    get("listen").disabled=p.muted || !p.volume || !(p.cues || p.effects);
    get("test-voice").disabled=p.muted || !p.volume || !p.speech;
  }
  function update(){
    if(!p.speech || p.muted || !p.volume)voice.cancel();
    sync();
    try { localStorage.setItem(key,JSON.stringify(p)); } catch {}
    try { audio.update(); audio.unlock(); } catch { failed(); }
  }
  get("mute").onclick=()=>{p.muted=!p.muted; update();};
  for (const group of ["effects","cues","speech"]) get(group).onchange=e=>{p[group]=e.target.checked; update();};
  get("volume").oninput=e=>{p.volume=Number(e.target.value); update();};
  get("test-voice").onclick=()=>voice.say("start");
  get("listen").onclick=()=>{
    get("audio-status").textContent="";
    try {
      audio.stop();
      audio.play(p.effects ? "hit" : "go","A",1,false,output=>{
        get("audio-status").textContent=output;
      });
    } catch { failed(); }
  };
  sync();
  const keys=Object.keys(sounds);
  function warm(){
    const k=keys.shift();
    try { audio.prepare(k,arcade[k] ?? "A"); } catch { failed(); }
    if (keys.length) window.requestIdleCallback(warm);
  }
  if (!native && window.requestIdleCallback) window.requestIdleCallback(warm);
  return {...live,
    reset(){voice.reset();live.reset();},
    show(frame){voice.show(frame);live.show(frame);},
    unlock:audio.unlock,cue(key,streak=1){
    try {
      if(key==="horn")audio.play("pressure","A",1,true);
      else audio.play(key,arcade[key]??"A",key==="hit"?Math.min(1.75,1+.17*(streak-1)):1);
    }catch{failed();}
  }};
}
