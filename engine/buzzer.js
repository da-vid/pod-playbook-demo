import {scoreLedger} from "./game-tools.js?v=81";

// Receipt order is the only independent clock shared by the pods.
// Close a tie window before processing a tap at its exact deadline.
export function buzzer(mode,c,start,random=Math.random){
  const ledger=scoreLedger(c.players);
  const quiz=mode==="quiz",fast=mode==="fastest";
  const totals=Array(c.players).fill(0);
  const g={mode,round:1,serial:0,window:0,scores:ledger.scores,tick,send,
    get canUndo(){return ledger.canUndo}
  };
  function phase(next,now,sound){
    Object.assign(g,{phase:next,at:now,sound,serial:g.serial+1});
  }
  function prepare(now){
    g.window++;
    g.hits=[];g.claim=null;g.out=new Set();g.openAt=Infinity;
    phase("set",now);
    if(c.release==="instant")open(now);
    if(c.release==="random")g.openAt=now+1200+Math.floor(random()*2800);
  }
  function open(now){
    g.window++;
    g.openAt=now;
    if(fast)g.deadline=c.limit==="timed"?now+c.window*1000:Infinity;
    phase("open",now,"go");
  }
  function rankRound(now){
    if(g.phase!=="open")return;
    let firstInGroup=0;
    for(const [i,h] of g.hits.entries()){
      if(h.ms-g.hits[firstInGroup].ms>=c.tie)firstInGroup=i;
      h.place=firstInGroup+1;
      h.gap=h.ms-g.hits[0].ms;
    }
    for(let i=0;i<c.players;i++){
      const h=g.hits.find(r=>r.index===i);
      if(c.series==="points" && h)g.scores[i]+=c.players+1-h.place;
      if(c.series==="average"){
        totals[i]+=h?.ms??c.window*1000;
        g.scores[i]=Math.round(totals[i]/g.round);
      }
    }
    phase("results",now,!g.hits.length?"miss":g.hits[1]?.place===1?"tie":"win");
  }
  function settle(now){
    if(g.hits.length>1)return phase("tie",now,"tie");
    g.claim=g.hits[0].index;
    if(quiz && c.answer)g.deadline=now+c.answer*1000;
    phase("claim",now,"hit");
  }
  function tick(now){
    if(g.pausedAt!=null)return;
    // A delayed wake starts the reaction clock when the cue is issued.
    if(g.phase==="set" && now>=g.openAt)open(now);
    if(fast && g.phase==="open" && now>=g.deadline)rankRound(now);
    if(g.phase==="settling" && now>=g.deadline)settle(now);
    if(quiz && g.phase==="claim" && c.answer && now>=g.deadline)phase("timeout",now,"miss");
  }
  function tap(index,now){
    if(!Number.isInteger(index) || index<0 || index>=c.players || g.out.has(index) ||
      g.hits.some(h=>h.index===index))return;
    if(g.phase==="set" && c.early){
      g.out.add(index);
      phase(g.out.size===c.players?"excluded":"set",now,"error");
      return;
    }
    if(!["open","settling"].includes(g.phase))return;
    g.hits.push({index,ms:Math.round(now-g.openAt)});
    if(fast){
      const n=g.hits.length;
      if(n+g.out.size===c.players)return rankRound(now);
      if(c.limit==="places" && n===c.places){
        if(!c.tie)return rankRound(now);
        g.deadline=now+c.tie;
      }
      return phase("open",now,"hit");
    }
    if(!c.tie)return settle(now);
    if(g.hits.length===1){
      g.deadline=now+c.tie;
      phase("settling",now);
    }
  }
  function judge(correct,now){
    const {claim,round,hits,phase:previous,openAt}=g;
    const out=new Set(g.out);
    // A correction returns to judging. Never replay a countdown or an award.
    ledger.add(claim,correct?c.award:-c.penalty,()=>{
      Object.assign(g,{claim,round,hits,out,openAt,deadline:Infinity});
      phase(previous,0);
    });
    if(!correct && c.reopen==="others")g.out.add(claim);
    phase(correct?"correct":"wrong",now,correct?"bonus":"error");
  }
  function end(now){
    // Only completed rounds count. Discard unranked contacts.
    if(fast && g.phase!=="results")g.hits=[];
    phase("ended",now);
  }
  function send(type,index,now){
    // Preserve the race and all adjudication. Shift both ends of its
    // time base, leaving recorded response intervals unchanged.
    if(type==="resume"){
      if(g.pausedAt==null)return;
      const away=Math.max(0,now-g.pausedAt);
      for(const key of ["openAt","deadline","at"])if(Number.isFinite(g[key]))g[key]+=away;
      g.pausedAt=null;
      g.window++;
      return;
    }
    if(g.pausedAt!=null){
      if(type!=="end")return;
      g.pausedAt=null;
      return end(now);
    }
    const awaiting=g.phase==="set";
    tick(now);
    if(awaiting && g.phase==="open" && type==="tap")return;
    if(g.phase==="ended")return;
    if(type==="pause"){
      g.pausedAt=now;
      g.sound=null;
      return;
    }
    if(fast){
      if(type==="close")return rankRound(now);
      if(type==="total" && g.phase==="results")return phase("ended",now);
      if(type==="replay" && g.phase!=="excluded")return;
      if(type==="next" && (g.phase!=="results" || (c.series!=="off" && g.round>=c.rounds)))return;
    }
    if(quiz){
      if(type==="undo"){
        if(ledger.undo()){g.at=now;g.sound=null;g.serial++;}
        return;
      }
      if(type==="plus" || type==="minus"){
        ledger.add(index,type==="plus"?1:-1);
        return;
      }
      if(type==="skip"){g.round++;return prepare(now);}
      if((type==="correct" || type==="wrong") && ["claim","timeout"].includes(g.phase))
        return judge(type==="correct",now);
      if(type==="reopen" && g.phase==="wrong" && c.reopen!=="end" && g.out.size<c.players){
        g.hits=[];g.claim=null;
        return open(now);
      }
    }
    if(type==="end")return end(now);
    if(type==="tap")return tap(index,now);
    if(type==="open" && g.phase==="set" && c.release==="coach")return open(now);
    if(type==="replay")return prepare(now);
    if(type==="next"){g.round++;prepare(now);}
  }
  prepare(start);
  return g;
}
