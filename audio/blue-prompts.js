import {systemClock} from "../engine/clock.js";

// Only explicit ready gates speak. The cue color alone is ambiguous.
export function bluePrompts(say,cancel,clock=systemClock){
  let lastTurn,token,timer,lastRound;
  function clear(){
    if(token!==undefined)cancel();
    clock.clearTimeout(timer);
    token=undefined;
  }
  return {
    reset(){clear();lastTurn=lastRound=undefined;},
    show(frame){
      if(!frame.promptBlue || frame.phase!=="play")return clear();
      if(token===frame.token)return;
      clear();
      token=frame.token;
      const turn=frame.turn?.active?.join(",") ?? "open";
      const round=frame.promptRound;
      if(turn!==lastTurn || round!==lastRound){
        const next=lastTurn!==undefined && (turn!==lastTurn || frame.turn?.next);
        say(next?"next":"start");
      }
      lastRound=round;
      lastTurn=turn;
      const current=token;
      timer=clock.setTimeout(()=>{if(token===current)say("start");},5000);
    },
  };
}

// The native bridge accepts only known phrases. Chrome uses an installed
// English voice when available. No drill text is sent to speech services.
export function startVoice(p,native,failed){
  let speaking=false;
  function cancel(){
    if(!speaking)return;
    speaking=false;
    if(native)native.postMessage({action:"silence"}).catch(failed);
    else globalThis.speechSynthesis?.cancel();
  }
  function say(key){
    if(!p.speech || p.muted || !p.volume)return;
    try{
      cancel();
      speaking=true;
      if(native)return native.postMessage({action:"prompt",key,volume:p.volume/100}).catch(failed);
      const synth=globalThis.speechSynthesis;
      const voice=synth?.getVoices().find(v=>v.localService && /^en[-_]/i.test(v.lang));
      if(!voice){failed();return;}
      const line=new SpeechSynthesisUtterance(key==="next"?"Next player. Tap blue.":"Tap blue to start.");
      line.voice=voice;
      line.volume=p.volume/100;
      synth.speak(line);
    }catch{failed();}
  }
  if(!native)globalThis.speechSynthesis?.getVoices();
  return {say,cancel,...bluePrompts(say,cancel)};
}
