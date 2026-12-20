// Corrections are independent of the running clock. A quiz call can also
// restore the question the host was judging.
export function scoreLedger(players){
  const scores=Array(players).fill(0),history=[];
  return {
    scores,get canUndo(){return history.length>0},
    add(seat,points,restore){
      if(!Number.isInteger(seat) || seat<0 || seat>=players || !Number.isInteger(points))return;
      history.push({seat,points,restore});
      if(history.length>200)history.shift();
      scores[seat]+=points;
    },
    undo(){
      const entry=history.pop();
      if(!entry)return false;
      scores[entry.seat]-=entry.points;
      entry.restore?.();
      return true;
    },
  };
}

export function publicBoard({title,mode,clock,message,rows}){
  return {title,mode,clock,message,rows:rows.map(({name,color,score,detail,highlight,bonus})=>
    ({name,color,score,detail,highlight,bonus}))};
}

export function pickup(config,start){
  const {players,seconds,guard,warning,horn}=config;
  const ledger=scoreLedger(players);
  const initial=seconds*1000;
  let origin=start,base=initial,warned=false;
  const g={
    phase:"running",period:1,time:base,scores:ledger.scores,serial:0,
    last:Array(players).fill(-Infinity),streak:Array(players).fill(0),
    get canUndo(){return ledger.canUndo},
    tick(now){
      if(g.phase!=="running")return;
      const elapsed=Math.max(0,now-origin);
      g.time=initial ? Math.max(0,base-elapsed) : base+elapsed;
      if(initial && !g.time){
        g.phase="expired";
        g.expiredAt=now;
        signal(horn?"horn":null,now);
      }else if(initial && warning && !warned && g.time<=warning*1000){
        warned=true;
        signal("pressure",now);
      }
    },
    send(type,value,now){
      g.tick(now);
      if(type==="undo" && ledger.undo()){
        g.last.fill(-Infinity);
        signal(null,now);
        return;
      }
      if(type==="minus" || type==="plus"){
        if(type==="plus" || g.scores[value]>0)ledger.add(value,type==="plus"?1:-1);
        g.last[value]=-Infinity;
        signal(null,now);
        return;
      }
      if(g.phase==="ended")return;
      switch(type){
        case "tap": {
          const gap=now-g.last[value];
          if(g.phase!=="running" || !(gap>=guard))return;
          g.streak[value]=gap<=700 ? g.streak[value]+1 : 1;
          g.last[value]=now;
          ledger.add(value,1);
          signal("hit",now,value);
          return;
        }
        case "end":g.phase="ended";break;
        case "pause":if(g.phase!=="running")return;g.phase="paused";break;
        case "resume":if(g.phase!=="paused")return;g.phase="running";break;
        case "period":g.time=initial;g.period++;g.phase="paused";warned=false;break;
        case "extend":
          if(!Number.isInteger(value))return;
          g.time=Math.max(0,Math.min(86400000,g.time+value*1000));
          if(initial && g.time===0)g.phase="expired";
          else if(g.phase==="expired")g.phase="paused";
          warned=g.time<=warning*1000;
          break;
        default:return;
      }
      base=g.time;
      origin=now;
      signal(type==="resume"?"go":null,now);
    }
  };
  function signal(sound,now,seat){
    Object.assign(g,{sound,at:now,seat,serial:g.serial+1});
  }
  return g;
}
