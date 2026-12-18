import {games,standings,restLights} from "./games.js";

export function lights(el,count){
  el.replaceChildren();
  for(const id of "ABCDEF".slice(0,count)){
    const pod=document.createElement("span");
    pod.textContent=id;
    el.append(pod);
  }
}

export function illuminate(el,colors){
  for(const pod of el.children){
    const color=colors.get(pod.textContent);
    pod.style.setProperty("--light",color || "transparent");
    pod.classList.toggle("lit",!!color);
  }
}

function points(label,score,index){
  return `<div class="score team${index}"><span>${label}</span><strong data-score="${index}">${score}</strong></div>`;
}

function duel(s){
  const [a,b]=s.scores;
  return `<div class="duel">
    ${points("Player 1",a,0)}
    <div class="timer"><span>${s.done?"Final":"Time left"}</span><b data-clock>${clock(s.seconds)}</b></div>
    ${points("Player 2",b,1)}
  </div>
  <div class="balance"><i style="width:${50+Math.min(47,Math.max(-47,(a-b)*50/(Math.abs(a)+Math.abs(b)||1)))}%"></i></div>
  <div class="margin">${a===b?"All square":"Player "+(a>b?1:2)+" leads by "+Math.abs(a-b)}</div>`;
}

export const clock=seconds=>"0:"+String(seconds).padStart(2,"0");

function podium(s){
  const rows=standings(s);
  // Don't cut a tied medal group in half.
  const winners=rows.filter(r=>r.rank<=3);
  if(winners.length>3)return "";
  return `<div class="podium">${winners.map(({index,rank,score})=>
    `<div class="place${rank}">Player ${index+1}<b>${score}</b><span>#${rank}</span></div>`).join("")}</div>`;
}

function ranking(s){
  return `<ol class="ranks">${standings(s).map(({index,score,rank})=>
    `<li class="${index===s.active&&!s.done?"active":""}" data-player="${index}">
     <small>${rank}</small>Player ${index+1}<b>${score}</b></li>`).join("")}</ol>`;
}
function bank(s){
  const amount=s.pot;
  const [leader,second]=standings(s);
  const leading=second.rank===1?"Tied at "+leader.score:"Leading · Player "+(leader.index+1)+" with "+leader.score;
  return `<div class="pot" style="--power:${amount/10}">
    <div>Player ${s.active+1}<strong>${s.scores[s.active]}</strong>banked</div>
    <div class="risk">${amount?"At risk":"Ready"}<strong data-score="pot">${amount}</strong>
    <div class="ticks">${Array.from({length:10},(_,i)=>`<i class="${i<amount?"gold":""}"></i>`).join("")}</div></div>
    <div>Up next<strong>P${1+(s.active+1)%s.scores.length}</strong>of ${s.scores.length}</div>
  </div>
  <div class="margin">${leading} banked</div>`;
}
function reps(s){
  const pitch=s.id==="pitch",total=pitch?8:6;
  const n=s.history.length;
  return `<div class="reps">
    ${points(pitch?"On time":"Team points",s.scores[0],0)}
    <div class="progress">
      <span>${pitch?"Pitches":"Plays"} completed</span>
      <b>${n} <small>/ ${total}</small></b>
      <div class="ticks">${Array.from({length:total},(_,i)=>{
        const v=s.history[i];
        return `<i class="${v==null?"":v?"good":"bad"}">${v??""}</i>`;
      }).join("")}</div>
    </div>
  </div>`;
}

// All labels and messages here come from the local sample games.
export function drawBoard(root,s,compact=false){
  const game=games[s.id], ranked=s.scores.length>1, showRanks=s.id==="bank"&&!compact;
  const oldScores=new Map(Array.from(root.querySelectorAll("[data-score]"),el=>[el.dataset.score,el.textContent]));
  const oldRanks=new Map(Array.from(root.querySelectorAll("[data-player]"),el=>
    [el.dataset.player,[el.offsetLeft,el.offsetTop]]));
  const content=s.id==="duel"?duel(s):s.id==="bank"?bank(s):reps(s);
  const summary=s.id==="bank"?(s.done?"Final standings":"P"+(s.active+1)+" · "+s.pot+" at risk"):
    s.id==="duel"?s.scores.join(" – "):s.scores[0]+" pts";
  const result=ranked&&s.done;
  root.innerHTML=`<div class="stage ${s.done?"finished":""} ${compact?"compact":""}">
    <div class="row board-head"><span class="eyebrow">${game.name}</span><span class="tag">${s.done?"Final":game.style}</span></div>
    ${compact?`<b class="summary">${summary}</b>`:s.done&&s.id==="bank"?"":content}
    <div class="prompt ${s.cue??""}">${result?"<span>✦</span> ":""}${s.message}</div>
    <div class="lights" aria-hidden="true"></div>
    ${showRanks&&s.done?podium(s):""}
    ${showRanks?ranking(s):""}
  </div>`;
  lights(root.querySelector(".lights"),game.pods);
  illuminate(root.querySelector(".lights"),restLights(s));
  if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  for(const el of root.querySelectorAll("[data-score]")){
    const before=oldScores.get(el.dataset.score);
    if(before!=null && before!==el.textContent)el.animate(
      [{transform:"scale(.92)"},{transform:"scale(1.14)",offset:.38},{transform:"scale(1)"}],
      {duration:340,easing:"ease-out"});
  }
  for(const el of root.querySelectorAll("[data-player]")){
    const [x,y]=oldRanks.get(el.dataset.player)??[];
    if(y!=null && (x!==el.offsetLeft || y!==el.offsetTop) && !s.done)el.animate(
      [{transform:"translate("+(x-el.offsetLeft)+"px,"+(y-el.offsetTop)+"px)"},{transform:"none"}],
      {duration:360,easing:"ease-out"});
  }
}
