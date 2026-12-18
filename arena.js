import { resultText,viewTime } from "./engine/views.js?v=56";

const captions={lastRepMs:"Last",bestRepMs:"Fastest",points:"Points",attempts:"Attempts",bestMs:"Best time",misses:"Misses",bestStreak:"Best streak",hitStreak:"Streak"};
const metric=(k,v)=>v==null ? "—" : k?.endsWith("RepMs") ? (v/1000).toFixed(2)+" s" : k==="bestMs" ? v+" ms" : v;
export function boardModel(v){
  const a=v.arena,extra=v.extra ?? {},labels={...captions,...v.labels};
  const final=["finish","done"].includes(v.phase) && !v.intermission;
  const end=final || v.phase==="stopped";
  const rows=v.rows.map((r,index)=>{
    if(r.heldMs!==undefined){
      const seconds=r.heldMs/1000;
      return {...r,index,points:r.heldMs,value:seconds.toFixed(1),caption:"Seconds held"};
    }
    const keys=Object.keys(r).filter(k=>Object.hasOwn(captions,k)).sort((a,b)=>Number(a.endsWith("RepMs"))-Number(b.endsWith("RepMs")));
    const main=keys.includes(a.primary) && !end ? a.primary : a.ranked && keys.includes("points") ? "points" : keys[0];
    const counter=!main && Object.keys(extra)[0];
    const details=keys.filter(k=>k!==main && k!==a.progress?.metric).map(k=>labels[k]+" "+metric(k,r[k]));
    const streak=a.streaks?.[index];
    if(streak>=2 && !keys.includes("hitStreak"))details.push(streak+" in a row");
    return {...r,index,value:metric(main,main ? r[main] : extra[counter]),caption:labels[main] || counter || "Score",
      details:details.join(" · "),counter};
  });
  const ranks=rows.slice();
  if(a.ranked)ranks.sort((x,y)=>y.points-x.points);
  ranks.forEach((r,i)=>r.rank=i && r.points===ranks[i-1].points ? ranks[i-1].rank : i+1);
  const medals=final && a.ranked && rows.length>2 ? ranks.filter(r=>r.rank<=3) : [];
  const podium=medals.length<=3 ? medals : [];
  const focus=end && rows.length>2 ? podium : !end && a.active.length ? rows.filter(r=>a.active.includes(r.index)) : rows.slice(0,2);
  const k=a.progress?.metric;
  const progress=k && focus.length===1 && {value:focus[0][k] ?? extra[k],total:a.progress.total,label:labels[k] ?? k};
  const margin=ranks.length>1 && a.ranked ? ranks[0].points-ranks[1].points : null;
  const delta=rows[0]?.heldMs===undefined ? margin : (margin/1000).toFixed(margin<10 ? 3 : 2)+" s";
  const gap=margin===null ? "" : margin===0 ? (final ? "Tie game" : "All square") :
    ranks[0].name+(final ? " won by " : " leads by ")+delta;
  // Keep opposing scores at the same scale even as one gains another digit.
  const scoreWidth=Math.max(2,...focus.map(r=>String(r.value).length));
  return {focus,ranks,podium,progress,final,end,gap,scoreWidth};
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
  function tick(){
    if(!clock)return;
    const v=frame.view,age=Math.max(0,performance.timeOrigin+performance.now()-frame.at);
    const {stage,clock:time}=viewTime(v,age);
    const text=stage==="Live" ? time : stage;
    if(clock.textContent!==text)clock.textContent=text;
    clock.classList.toggle("urgent",stage==="Live" && !!time && v.remaining-age<=5000);
  }
  function show(next){
    frame=next;
    const v=next.view,a=v.arena,m=boardModel(v),old=previous;
    previous=m;
    root.dataset.accent=a.accent;
    root.dataset.rival=a.rival;
    const stage=el("stage"),grid=el("grid");
    grid.style.setProperty("--score-width",m.scoreWidth);
    if(m.end || v.phase==="countdown" || a.opening || (v.waiting && a.active.includes(0)))stage.append(el("title",v.title));
    if(resultText(v))stage.append(el("result",resultText(v)));
    if(m.final && v.phase==="done")stage.classList.add("celebrate");
    if(v.phase==="countdown")stage.classList.add("intro");
    clock=null;
    for(const [i,r] of m.focus.entries()){
      const col=el("player"),number=el("number",r.value);
      const before=old?.ranks.find(x=>x.index===r.index);
      if(before && before.value!==r.value && r.heldMs===undefined)number.classList.add("pop");
      col.append(el("name",r.multiplier>1 && !m.end ? r.name+"  ×"+r.multiplier : r.name),number,el("label",m.podium.length ? "#"+r.rank : r.caption));
      if(r.details){
        const detail=el("detail",r.details);
        if(before && r.details!==before.details && a.streaks?.[r.index]>=2)detail.classList.add("pass");
        col.append(detail);
      }
      if(r.instruction)col.append(el("hint",r.instruction));
      grid.append(col);
      if(!i && !m.end && !v.intermission && (v.remaining!=null || ["paused","countdown"].includes(v.phase))){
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
      pot.append(el("label",a.spotlight),el("number",v.extra[a.spotlight]));
      grid.append(pot);
    }
    stage.append(grid);
    if(m.focus.length===2 && a.ranked && !a.active.length && v.rows.length===2){
      const [x,y]=m.focus,d=x.points-y.points,bar=el("balance");
      bar.style.setProperty("--share",50+45*d/(Math.abs(x.points)+Math.abs(y.points)||1)+"%");
      stage.append(bar);
      if(!m.end || (m.final && d)){
        const gap=el("gap",m.gap);
        if(old?.ranks[0]?.index!==m.ranks[0].index && d) gap.classList.add("pass");
        stage.append(gap);
      }
    }
    const extras=Object.entries(v.extra ?? {}).filter(([k])=>k!==a.owner && k!==a.spotlight && !m.focus.some(r=>r.counter===k) && !(m.progress && k===a.progress.metric));
    if(extras.length)stage.append(el("detail",extras.map(([k,n])=>k+" "+n).join("  ·  ")));
    if(v.instruction)stage.append(el("hint",v.instruction));
    if(a.next && !m.end)stage.append(el("next","Up next · "+a.next));
    if(v.rows.length>2 || (!m.end && a.active.length && v.rows.length>1)){
      const list=el("ranks");
      const all=m.end || v.waiting || v.intermission || a.opening;
      for(const r of all ? m.ranks : m.ranks.slice(0,3)){
        const row=el("rank");
        if(!m.end && a.active.includes(r.index))row.classList.add("active");
        row.append(el("place",a.ranked ? "#"+r.rank : ""),el("who",r.name),el("points",a.ranked && r.heldMs===undefined?r.points:r.value));
        list.append(row);
      }
      stage.append(list);
    }
    root.replaceChildren(stage);
    tick();
  }
  return {show,tick,reset(){previous=null;clock=null;}};
}
