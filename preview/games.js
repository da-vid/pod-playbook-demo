// Illustrative snapshots for design review. They have no connection to a running match.
export const games={
  duel:{name:"Tap Green, Avoid Red",style:"Head to head",pods:6},
  bank:{name:"Bank or Bust",style:"Taking turns",pods:5},
  pitch:{name:"Read the Changeup",style:"Solo timing",pods:6},
  relay:{name:"Outfield Relay",style:"Coach calls",pods:2},
};

export function preview(id,count=4){
  const base={id,active:0,done:false,history:[],cue:null,action:"",message:"",pot:0,streak:0};
  switch(id){
    case "duel":return {...base,scores:[8,7],seconds:15,streak:2,message:"Tap green. Avoid red."};
    case "bank":return {...base,scores:[5,8,4,7,1,4,3,6,2,5,1,3].slice(0,count),
      pot:4,message:"Tap gold to bank or green to continue."};
    case "pitch":return {...base,scores:[3],history:[1,1,0,1],message:"Set on purple. Load on yellow. Meet white at F."};
    case "relay":return {...base,scores:[3],history:[2,1],message:"Roll the ball, then show signs."};
  }
}

export function standings({scores}){
  const rows=scores.map((score,index)=>({index,score})).sort((a,b)=>b.score-a.score);
  let rank=1;
  return rows.map((row,i)=>{
    if(i && row.score!==rows[i-1].score)rank=i+1;
    return {...row,rank};
  });
}

export function restLights(s){
  if(s.done)return new Map();
  if(s.id==="bank"){
    if(!s.pot)return new Map([["D","#0000ff"]]);
    const options=new Map();
    if(s.pot<10)options.set("D","#00ff00");
    return options.set("E","#ffbf00");
  }
  if(s.id==="duel")return new Map([["A","#00ff00"],["B","#ff0000"],["D","#ff0000"],["F","#00ff00"]]);
  if(s.id==="relay" && s.signal)return new Map([["A","#00ff00"],["B","#00ff00"]]);
  return new Map();
}

function finish(s){
  const [top,next]=standings(s);
  const tie=next?.rank===1;
  const solo=s.scores.length===1;
  const message=solo ? "Set complete" : tie ? "Dead even" : "Player "+(top.index+1)+" wins";
  return {...s,done:true,seconds:0,pot:0,signal:false,message,cue:solo?"finish":tie?"tie":"win"};
}

export function advance(s,action){
  if(s.done)return s;
  const scores=[...s.scores];
  const next=(cue,message,props={})=>({...s,scores,action,cue,message,...props});
  if(action==="finish")return finish({...s,action});
  if(action==="start")return next("countdown","Ready · Set · Go");
  if(action==="warning")return next("pressure","Final seconds",{seconds:5});
  if(action==="equal" && scores.length>1){
    const [a,b]=standings(s);
    scores[b.index]=a.score;
    return next("tie","Tied for first");
  }
  if(s.id==="duel"){
    if(action==="lead"){
      const i=scores[0]>=scores[1]?1:0;
      scores[i]=scores[1-i]+1;
      return next("lead","Player "+(i+1)+" takes the lead",{active:i,streak:1});
    }
    const i=action.endsWith("2")?1:0;
    const error=action.startsWith("error");
    const streak=error ? 0 : action==="streak"?Math.max(3,s.streak+1):s.active===i?s.streak+1:1;
    scores[i]+=error?-1:1;
    const lead=s.scores[i]<=s.scores[1-i] && scores[i]>scores[1-i];
    const cue=error?"error":lead?"lead":streak>=3?"streak":"hit";
    const label=error?"−1":lead?"takes the lead":streak>=3?streak+" in a row":"+1";
    return next(cue,"Player "+(i+1)+" · "+label,{active:i,streak});
  }
  if(s.id==="bank"){
    if(action==="more"){
      if(s.pot>=10)return s;
      const pot=s.pot+1;
      return next(pot>=5?"bonus":"hit",pot===10?"Tap gold to bank ten.":"Tap gold to bank or green to continue.",{pot});
    }
    if(!s.pot)return s;
    if(action==="bank")scores[s.active]+=s.pot;
    const active=(s.active+1)%scores.length;
    return next(action==="bank"?"bank":"bust",action==="bank"?s.pot+" banked · Next player taps blue":"Bust · Next player taps blue",{active,pot:0});
  }
  if(s.id==="relay"){
    if(action==="signal")return s.signal?s:next("go","Going! Throw home.",{signal:true});
    if(!s.signal)return s;
  }
  if(action==="fast"||action==="slow")return next("release","Stay back. Meet white at F.");
  const value={hit:1,miss:0,clean:2,bobble:1,wrong:0,skip:0}[action];
  if(value===undefined)return s;
  scores[0]+=value;
  const message=s.id==="relay"?"Roll the next grounder.":"Reset for the next pitch.";
  const history=[...s.history,value];
  const frame=next(value?"hit":"error",message,{history,signal:false});
  return history.length===(s.id==="relay"?6:8)?finish(frame):frame;
}

// Each reel starts mid-session so the coach can audition a finish in seconds.
export function script(id){
  const beats={
    duel:[["start",0],["hit",3600],["hit2",1600],["lead",2100],["equal",2100],["lead",2100],["warning",1500],["finish",5000]],
    bank:[["more",0],["more",1600],["bank",1400],["more",2200],["bust",1300],["more",1800],["bank",1400],["finish",1600]],
    pitch:[["fast",0],["hit",4500],["slow",1200],["miss",4800],["slow",1200],["hit",4800],["fast",1200],["hit",4500]],
    relay:["clean","bobble","wrong","clean"].flatMap((result,i)=>[["signal",i?1450:0],[result,2000]]),
  };
  return beats[id].map(([action,wait])=>({action,wait}));
}
