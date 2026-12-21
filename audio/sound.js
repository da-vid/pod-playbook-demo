import {synthesize,takes,rate} from "./auditions.js";
export {takes,rate};

// Notes are [onset ms, pitch Hz, length ms, end pitch Hz].
const cue=(label,light,notes,group="effects",priority=1)=>({label,light,notes,group,priority});
export const sounds={
  countdown:cue("Ready, set, go","gridStart",[[220,330,190],[1300,440,190],[2350,660,190],[3000,880,430],[3000,1320,360]],"cues",3),
  go:cue("Go","laneHit",[[0,440,70],[55,880,200]],"cues",3),
  release:cue("Pitch release","impact",[[0,620,115,1240],[45,310,110]],"cues",3),
  pressure:cue("Time running out","pressure",[[0,330,155],[560,415,150],[990,494,145],[1310,659,130]],"cues",3),
  reset:cue("Next turn","reset",[[0,494,175],[130,740,175],[260,587,175]],"cues",3),
  hit:cue("Correct tap","impact",[[0,660,95],[45,990,155]]),
  error:cue("Wrong tap","echoRed",[[0,296,95,196],[112,196,125,130]]),
  miss:cue("Time expired","miss",[[0,392,130,330],[120,262,210,130]]),
  streak:cue("On a streak","onFire",[[0,523,155],[68,659,155],[136,784,155],[204,1046,155],[272,1318,155]],"effects",2),
  lead:cue("Lead change","collision",[[0,392,165],[76,587,165],[152,784,165],[228,1175,165]],"effects",2),
  bonus:cue("Pot grows","purpleBurst",[[0,659,165],[64,880,165],[128,1318,165]]),
  bank:cue("Jackpot","jackpot",[[0,330,210],[77,415,210],[154,494,210],[231,659,210],[308,831,210],[385,988,210],[500,1318,410],[500,659,520]],"effects",2),
  bust:cue("Bust","powerDown",[[0,440,210],[85,370,210],[170,294,210],[255,220,210],[340,110,210]],"effects",2),
  win:cue("Victory","rainbow",[[0,392,230],[125,523,230],[250,659,230],[375,784,230],[500,659,230],[625,784,230],[800,523,760],[800,784,760],[800,1046,760]],"effects",4),
  tie:cue("Dead even","deadEven",[[0,440,225],[0,660,225],[315,440,300],[315,660,300]],"effects",4),
  finish:cue("Set complete","curtain",[[0,1046,370],[146,784,370],[292,659,370],[438,523,370]],"effects",4),
};

export function samples(key,take="A"){
  if(key==="horn")return synthesize("pressure",[[0,196,940],[0,246,940],[0,392,940]],"A");
  return synthesize(key,sounds[key].notes,take);
}

export function readPicks(saved){
  return Object.fromEntries(Object.keys(sounds).filter(k=>
    typeof saved?.[k]==="string" && Object.hasOwn(takes,saved[k])).map(k=>[k,saved[k]]));
}

export function pickList(picks){
  return Object.entries(readPicks(picks)).map(([k,take])=>
    sounds[k].label+" — "+take+" ("+takes[take]+")").join("\n");
}

export function preferences(saved){
  const p={effects:true,cues:true,speech:true,muted:false,volume:55};
  for(const k of ["effects","cues","speech","muted"])if(typeof saved?.[k]==="boolean")p[k]=saved[k];
  if(Number.isInteger(saved?.volume) && saved.volume>=0 && saved.volume<=100)p.volume=saved.volume;
  return p;
}

// Never queue stale hits behind a more important call.
export function admit(key,p,last,now){
  const cue=sounds[key];
  if(p.muted || !p.volume || !p[cue.group])return false;
  if(!last)return true;
  const elapsed=now-last.time,prev=sounds[last.key];
  if(cue.priority>prev.priority)return true;
  if(cue.priority<prev.priority && elapsed<420)return false;
  return elapsed>=140;
}

export function createAudio(p,onError,native){
  // The device handles one voice. Keep priority and preferences in the shared mixer.
  function send(message,report){
    try { native.postMessage(message).then(report,onError); }
    catch(error){onError(error);}
  }
  let ctx,output,last,voice;
  const cache=new Map();
  function unlock(){
    if(native || p.muted)return;
    try {
      if (typeof document !== "undefined" && document.documentElement.hasAttribute("data-native-ble")) {
        // Reassert after interruptions. Older WebKit falls back to the native session.
        try {
          if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback";
        } catch { /* AudioContext can still run. */ }
      }
      if(!ctx || ctx.state==="closed"){
        cache.clear();
        voice=null;
        ctx=new AudioContext();
        output=ctx.createGain();
        output.gain.value=p.volume/100;
        output.connect(ctx.destination);
      }
      if(ctx.state!=="running")ctx.resume().catch(onError);
    }catch{onError();}
  }
  function stop(){
    if(native && last)send({action:"stop"});
    last=null;
    if(!voice)return;
    const {gain,source}=voice;
    const t=ctx.currentTime;
    gain.gain.setTargetAtTime(0,t,.004);
    source.stop(t+.024);
    voice=null;
  }
  const dataCache=new Map();
  function prepare(key,take){
    const id=take+key;
    if(!dataCache.has(id))dataCache.set(id,samples(key,take));
    return dataCache.get(id);
  }
  function play(key,take="A",speed=1,horn=false,report){
    if(horn)stop();
    const now=performance.now();
    if(!admit(key,p,last,now))return false;
    if(native){
      last={key,time:now};
      send({action:"play",key:horn?"horn":key,volume:p.volume/100,speed},report);
      return true;
    }
    unlock();
    if(!ctx)return false;
    const id=horn?"period-horn":take+key;
    if(!cache.has(id)){
      const data=horn?samples("horn"):prepare(key,take);
      const buffer=ctx.createBuffer(1,data.length,rate);
      buffer.copyToChannel(data,0);
      cache.set(id,buffer);
    }
    stop();
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=cache.get(id);
    if(source.playbackRate)source.playbackRate.value=speed;
    source.connect(gain).connect(output);
    source.onended=()=>{source.disconnect();gain.disconnect();if(voice?.source===source)voice=null;};
    source.start();
    voice={source,gain};
    last={key,time:now};
    return true;
  }
  return {unlock,play,stop,prepare,update(){
    if(output)output.gain.setTargetAtTime(p.volume/100,ctx.currentTime,.01);
    if(p.muted || !p.volume || (last && !p[sounds[last.key].group]))stop();
    else if(native && last)send({action:"volume",volume:p.volume/100});
  }};
}
