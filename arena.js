import {setOrder} from "./engine/fair-sets.js";
import { resultText,viewTime } from "./engine/views.js?v=100";

const captions={practiceReps:"Reps",lastRepMs:"Last",bestRepMs:"Fastest",points:"Points",attempts:"Attempts",bestMs:"Best time",misses:"Misses",bestStreak:"Best streak",hitStreak:"Streak"};
const metric=(k,v)=>v==null ? "—" : k?.endsWith("RepMs") ? (v/1000).toFixed(2)+" s" : k==="bestMs" ? v+" ms" : v;
// The display can advance between snapshots. Only the engine records a finish.
export function repTime(view,row,age) {
  if(row.repMs==null || !["play","paused"].includes(view.phase))return null;
  const delta=view.phase==="play" ? Math.max(0,Math.min(age,view.remaining ?? Infinity)) : 0;
  return ((row.repMs+delta)/1000).toFixed(2);
}

export function boardModel(v){
  const a=v.arena,extra=v.extra ?? {},labels={...captions,...v.labels};
  const final=["finish","done"].includes(v.phase) && !v.intermission;
  const end=final || v.phase==="stopped";
  const closeFinish=end && v.rows.some((r,i)=>r.heldMs!=null && v.rows.slice(i+1).some(other=>
    other.heldMs!==r.heldMs && (other.heldMs/1000).toFixed(1)===(r.heldMs/1000).toFixed(1)));
  const goal=v.repGoal;
  const closeAverage=goal && v.rows.some((r,i)=>r.averageMs!=null && v.rows.slice(i+1).some(other=>
    other.averageMs!=null && other.averageMs!==r.averageMs && metricSeconds(other)===metricSeconds(r)));
  function metricSeconds(r,places=2){return (r.averageMs/1000).toFixed(places);}
  const rows=v.rows.map((r,index)=>{
    if(r.tool)return {...r,index,...r.tool,...(r.practiceReps!=null && a.progress &&
      {caption:"of "+a.progress.total+" reps"})};
    if(r.heldMs!==undefined){
      const seconds=r.heldMs/1000;
      return {...r,index,points:r.heldMs,value:seconds.toFixed(closeFinish ? 3 : 1),caption:"Seconds held"};
    }
    const keys=Object.keys(r).filter(k=>Object.hasOwn(captions,k)).sort((a,b)=>Number(a.endsWith("RepMs"))-Number(b.endsWith("RepMs")));
    const main=keys.includes(a.primary) && !end ? a.primary : a.ranked && keys.includes("points") ? "points" : keys[0];
    const counter=!main && Object.keys(extra)[0];
    const details=keys.filter(k=>k!==main && k!==a.progress?.metric).map(k=>labels[k]+" "+metric(k,r[k]));
    const streak=a.streaks?.[index];
    if(streak>=2 && !keys.includes("hitStreak"))details.push(streak+" in a row");
    if(v.accuracy)return {...r,index,value:String(r.points),caption:"Correct",details:r.averageMs==null?"":metricSeconds(r,closeAverage ? 5 : 2)+" s average"};
    if(r.splits && end)for(const [route,s] of Object.entries(r.splits))
      details.push(route+" "+(s.total/s.count/1000).toFixed(2)+" s");
    if(goal)return {...r,index,value:r.averageMs==null ? "—" : metricSeconds(r,closeAverage ? 3+Math.ceil(Math.log10(goal)) : 2),
      caption:"Average (s)",details:details.join(" · ")};
    return {...r,index,value:metric(main,main ? r[main] : extra[counter]),caption:labels[main] || counter || "Score",
      details:details.join(" · "),counter};
  });
  // Identity is the seat in the original roster, independent of name or rank.
  const tones=["var(--lime)","var(--coral)","#cbb6ff","#ffdb72","#80ddff","#ffacd8",
    "#63ebc6","#fdbb7c","#91baff","#d1e769","#ff909f","#e5dcbd"];
  for(const row of rows)row.tone=tones[row.index%tones.length];
  const winners=rows.filter(r=>r.leading);
  const winnerTone=final && rows.length>1 && winners.length===1 && v.goalMet==null ? winners[0].tone : "neutral";
  const ranks=rows.slice();
  // Incomplete turns show a running average but cannot earn a place.
  const result=r=>r.tool ? r.order : !goal ? r.points : r.points===goal ? -r.averageMs : null;
  const incomplete=r=>v.accuracy ? r.decisions!==goal : result(r)===null;
  const compare=(x,y)=>v.accuracy ? Number(incomplete(x))-Number(incomplete(y)) || setOrder(x,y)
    : (result(y)??-Infinity)-(result(x)??-Infinity);
  if(a.ranked)ranks.sort(compare);
  ranks.forEach((r,i)=>r.rank=incomplete(r) ? null : i && compare(r,ranks[i-1])===0 ? ranks[i-1].rank : i+1);
  if(rows[0]?.tool && ranks[0]?.order!=null)for(const r of ranks){
    if(r.order!=null && r.order<ranks[0].order && r.caption.endsWith("(s)"))
      r.details=[r.details,"+"+((ranks[0].order-r.order)/100).toFixed(2)+" s"].filter(Boolean).join(" · ");
  }
  const medals=final && a.ranked && rows.length>2 ? ranks.filter(r=>r.rank && r.rank<=3) : [];
  const podium=medals.length<=3 ? medals : [];
  const focus=end && rows.length>2 ? podium : !end && a.active.length ? rows.filter(r=>a.active.includes(r.index)) : rows.slice(0,2);
  const k=a.progress?.metric;
  const progress=goal && !v.waiting && focus.length===1
    ? {label:v.accuracy?"Attempts":"Reps",value:focus[0].decisions??focus[0].points,total:goal}
    : k && !a.hiddenExtras?.includes(k) && focus.length===1 &&
      {value:focus[0][k] ?? extra[k],total:a.progress.total,label:labels[k] ?? k};
  const margin=!rows[0]?.tool && !goal && ranks.length>1 && a.ranked ? ranks[0].points-ranks[1].points : null;
  const delta=rows[0]?.heldMs===undefined ? margin : (margin/1000).toFixed(margin<10 ? 3 : 2)+" s";
  const gap=margin===null ? "" : margin===0 ? (final ? "Tie game" : "All square") :
    ranks[0].name+(final ? " won by " : " leads by ")+delta;
  // Keep opposing scores at the same scale even as one gains another digit.
  const scoreWidth=Math.max(2,...focus.map(r=>String(r.value).length));
  const pot=a.bank ? extra[a.spotlight] : undefined;
  const bankTotal=a.canBank && focus.length===1 && v.phase==="play" && pot>0 ? focus[0].points+pot : undefined;
  const standings=rows.length===2 ? rows : ranks;
  const extras=Object.entries(extra).filter(([k])=>k!==a.lives && k!==a.owner && k!==a.spotlight &&
    !a.hiddenExtras?.includes(k) && !focus.some(r=>r.counter===k) && !(progress && k===a.progress?.metric));
  return {focus,ranks,standings,extras,podium,progress,final,end,gap,scoreWidth,winnerTone,pot,bankTotal,run:v.runId};
}

export function settlement(old,next){
  if(!old?.pot || next.pot!==0 || old.run!==next.run || old.focus.length!==1)return;
  const before=old.focus[0],after=next.ranks.find(r=>r.index===before.index);
  // Never animate a transfer over a different player's score on an instant handoff.
  if(after && next.focus.length===1 && next.focus[0].index===before.index && !next.end)
    return {name:before.name,amount:old.pot,banked:after.points>before.points};
}

function el(cls,text){
  const e=document.createElement("div");
  e.className="ar-"+cls;
  if(text!=null)e.textContent=text;
  return e;
}
export function arenaDisplay(root){
  root.classList.add("arena");
  let frame,clock,previous;
  const splits=new Map();
  function tick(){
    if(!clock && !splits.size)return;
    const v=frame.view,age=Math.max(0,performance.timeOrigin+performance.now()-frame.at);
    for(const [node,row] of splits){
      const text=repTime(v,row,age);
      if(node.textContent!==text)node.textContent=text;
    }
    if(!clock)return;
    const {stage,clock:time}=viewTime(v,age);
    const text=stage==="Live" ? time : stage;
    if(clock.textContent!==text)clock.textContent=text;
    clock.classList.toggle("urgent",stage==="Live" && !!time && !v.continuous && v.remaining-age<=5000);
  }
  function show(next){
    frame=next;
    const v=next.view,a=v.arena,m=boardModel(v);
    const old=previous?.run===m.run ? previous : null;
    previous=m;
    root.dataset.accent=a.accent;
    root.dataset.rival=a.rival;
    const stage=el("stage"),grid=el("grid");
    grid.style.setProperty("--score-width",m.scoreWidth);
    if(m.end || v.phase==="countdown" || a.opening || (v.waiting && a.active.includes(0)))stage.append(el("title",v.title));
    if(resultText(v)){
      const result=el("result",resultText(v));
      if(m.winnerTone!=="neutral")result.style.color=m.winnerTone;
      stage.append(result);
    }
    if(m.final && v.phase==="done")stage.classList.add("celebrate");
    if(v.phase==="countdown")stage.classList.add("intro");
    clock=null;
    splits.clear();
    if(v.rows[0]?.tool){
      const lanes=el("lanes");
      if(!m.end && (v.continuous || v.remaining!=null || ["countdown","paused"].includes(v.phase))){
        clock=el("clock");stage.append(clock);
      }
      if(v.instruction && v.phase!=="paused")stage.append(el("hint",v.instruction));
      for(const r of m.ranks){
        const seat=el("seat");
        seat.style.setProperty("--seat",r.tone);
        const number=el("time",r.value);
        if(r.repMs!=null && !m.end){
          number.textContent=repTime(v,r,0);
          splits.set(number,r);
        }
        const title=el("name",r.name);
        if(r.rank)title.prepend(el("place","#"+r.rank));
        seat.append(title,number,el("label",r.repMs!=null && !m.end ? "Running (s)" : r.caption));
        if(r.details)seat.append(el("detail",r.details));
        if(m.end && r.splits?.length){
          const splits=el("detail",r.splits.map((t,i)=>(i+1)+" · "+(t/1000).toFixed(2)+" s").join("    "));
          splits.classList.add("ar-history");
          seat.append(splits);
        }
        lanes.append(seat);
      }
      stage.append(lanes);
      root.replaceChildren(stage);
      tick();
      return;
    }
    for(const [i,r] of m.focus.entries()){
      const col=el("player"),number=el("number",r.value);
      col.style.setProperty("--seat",r.tone);
      const before=old?.ranks.find(x=>x.index===r.index);
      if(before && before.caption===r.caption && before.value!==r.value && r.heldMs===undefined)number.classList.add("pop");
      const name=el("name",r.name);
      if(r.multiplier>1 && !m.end)name.append(el("multiplier","×"+r.multiplier));
      const label=el("label",m.podium.length ? "#"+r.rank+(v.accuracy ? " · Correct" : v.repGoal ? " · Average (s)" : "") : r.caption);
      if(r.repMs!=null && !m.end){
        col.classList.add("ar-timed");
        const split=el("split",repTime(v,r,0));
        splits.set(split,r);
        label.textContent=r.caption+" "+r.value;
        col.append(name,split,label);
      }else if(a.bank && !m.end){
        label.classList.add("ar-secured");
        col.append(name,label,number);
      }else col.append(name,number,label);
      if(r.details){
        const detail=el("detail",r.details);
        if(before && r.details!==before.details && a.streaks?.[r.index]>=2)detail.classList.add("pass");
        col.append(detail);
      }
      if(r.instruction)col.append(el("hint",r.instruction));
      grid.append(col);
      if(!i && !m.end && !v.intermission && (v.continuous || v.remaining!=null || ["paused","countdown"].includes(v.phase))){
        clock=el("clock"); grid.append(clock);
      }
    }
    if(m.progress){
      const {label,value,total}=m.progress,box=el("progress");
      const meter=document.createElement("progress");
      meter.max=total;meter.value=value;meter.setAttribute("aria-label",label);
      box.append(el("label",label),el("count",value+" / "+total),meter);
      grid.append(box);
    }
    if(a.spotlight && !m.end){
      const pot=el("pot");
      pot.style.setProperty("--score-width",Math.max(2,String(v.extra[a.spotlight]).length));
      const risk=v.extra[a.spotlight];
      if(a.bank)pot.classList.add("ar-risk");
      pot.append(el("label",a.spotlight),el("number",a.bank && risk>0 ? "+"+risk : risk));
      if(a.bank)pot.style.setProperty("--score-width",Math.max(2,String(risk).length+1));
      grid.append(pot);
    }
    stage.append(grid);
    if(m.bankTotal!=null)stage.append(el("offer","Bank now for "+m.bankTotal+(m.bankTotal===1 ? " point" : " points")));
    const transfer=settlement(old,m);
    if(transfer && v.phase!=="stopped"){
      const note=el("transfer",transfer.name+(transfer.banked ? " banked +" : " lost ")+transfer.amount);
      note.classList.add(transfer.banked ? "saved":"bust");
      grid.append(note);
    }
    if(!v.repGoal && m.focus.length===2 && a.ranked && !a.active.length && v.rows.length===2){
      const [x,y]=m.focus,d=x.points-y.points,bar=el("balance");
      bar.style.setProperty("--share",50+45*d/(Math.abs(x.points)+Math.abs(y.points)||1)+"%");
      stage.append(bar);
      if(!m.end || (m.final && d)){
        const gap=el("gap",m.gap);
        if(old && old.ranks[0]?.index!==m.ranks[0].index && d) gap.classList.add("pass");
        stage.append(gap);
      }
    }
    if(a.lives)stage.append(el("lives","♥ "+a.lives+" · "+v.extra[a.lives]));
    if(m.extras.length)stage.append(el("detail",m.extras.map(([k,n])=>k+" "+n).join("  ·  ")));
    if(v.instruction)stage.append(el("hint",v.instruction));
    if(a.next && !m.end)stage.append(el("next","Up next · "+a.next));
    if(v.rows.length>2 || (!m.end && a.active.length && v.rows.length>1)){
      const list=el("ranks");
      const all=m.end || v.waiting || v.intermission || a.opening;
      for(const r of all ? m.standings : m.standings.slice(0,3)){
        const row=el("rank");
        row.style.setProperty("--seat",r.tone);
        if(!m.end && a.active.includes(r.index))row.classList.add("active");
        const score=v.accuracy ? r.value : v.repGoal ? r.value+(r.averageMs==null ? "" : " s")
          : a.ranked && r.heldMs===undefined ? r.points : r.value;
        row.append(el("place",a.ranked && r.rank ? "#"+r.rank : ""),el("who",r.name),el("points",score));
        list.append(row);
      }
      stage.append(list);
    }
    root.replaceChildren(stage);
    tick();
  }
  return {show,tick,reset(){previous=null;clock=null;splits.clear();}};
}
