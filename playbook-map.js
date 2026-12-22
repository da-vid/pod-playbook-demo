import { endpoint, facing } from "./engine/playbook.js?v=100";

const paths={
  move:["Movement","#c6fb91",""],return:["Return","#c6fb91","7 5"],
  ball:["Ball path","#ffd16e","6 4"],call:["Spoken call","#e5bfff","2 5"],look:["Look","#a4e8ff","3 5"],
};
const letters={coach:"C",player:"P",waiting:"W",ball:"●",equipment:"E"};
export function mapPlan(layout) {
  const counts={};
  const markers=Object.entries(layout.markers ?? {}).map(([id,m])=>{
    const n=counts[m.kind]=(counts[m.kind] ?? 0)+1;
    return {...m,id,angle:facing[m.face],symbol:letters[m.kind]+(m.kind==="player" || n>1 ? n : "")};
  });
  return {markers,paths:(layout.routes ?? []).map(r=>{
    const [label,color,dash]=paths[r.kind];
    return {...r,label,color,dash,from:endpoint(layout,r.from),to:endpoint(layout,r.to)};
  })};
}

// Live controls can zoom in on a tight cluster. The setup and story still use
// the full field, including any empty space for movement or a ball in flight.
export function liveMap({width,depth,positions}) {
  // Fold long finish lines onto several rows of reachable simulator buttons.
  const keys=Object.keys(positions);
  const levels=new Set(Object.values(positions).map(p=>p[1])).size;
  if((keys.length>=6 && levels===1) || (keys.length>8 && levels===2)){
    const cols=keys.length===6 ? 3 : 4,rows=Math.ceil(keys.length/cols);
    return {positions:Object.fromEntries(keys.map((k,i)=>[k,[(i%cols)/(cols-1),Math.floor(i/cols)/(rows-1)]])),minHeight:(rows-1)*56};
  }
  // Stack wide paired courts on the live pad. Keep each row in its own
  // coordinate system so the two sets of controls retain usable separation.
  if(width>2*depth && Object.keys(positions).length===6){
    const groups=[[],[]];
    for(const pair of Object.entries(positions))groups[Number(pair[1][0]>=width/2)].push(pair);
    if(groups.every(g=>g.length===3)){
      const mapped=groups.flatMap((g,i)=>g.map(([pod,[x,y]])=>[pod,[x*2/width-i,(i+y/depth)/2]]));
      const separate=mapped.every(([,p],i)=>mapped.slice(i+1).every(([,q])=>Math.hypot((p[0]-q[0])*212,(p[1]-q[1])*360)>=48));
      if(separate)return {positions:Object.fromEntries(mapped),minHeight:360};
    }
  }
  const points=Object.entries(positions).map(([pod,[x,y]])=>[pod,x/width,y/depth]);
  const bounds=i=>{
    const values=points.map(p=>p[i]);
    return [Math.min(...values),Math.max(...values)];
  };
  const [left,right]=bounds(1), [top,bottom]=bounds(2);
  let gap=1;
  for (const [i,[,x,y]] of points.entries()) {
    for (const [,a,b] of points.slice(i+1)) gap=Math.min(gap,Math.hypot(x-a,y-b));
  }
  const dense=gap>0 && gap<0.32;
  const zoom=dense ? Math.min(0.32/gap,1/(right-left),1/(bottom-top)) : 1;
  const scale=(v,min,max)=>zoom>1 ? 0.5+(v-(min+max)/2)*zoom : v;
  // On narrow screens six in-line buttons cannot fit across 212px.
  // Stagger the live tap pads only. The physical setup remains a straight line.
  const stagger=top===bottom && points.length>5 && gap*zoom*212<48;
  const vertical=left===right && points.length>5;
  const pads=points.map(([pod,x,y],i)=>[pod,[
    vertical ? (i%2 ? .63 : .37) : Math.max(0,Math.min(1,scale(x,left,right))),
    stagger ? (i%2 ? .63 : .37) : Math.max(0,Math.min(1,scale(y,top,bottom)))
  ]]);
  // Two reset pods can be close together on a wide field. Spread crowded
  // horizontal rows in the simulator without moving the setup or demo.
  const spacing=52/212;
  const rows=[...new Set(pads.map(([,p])=>p[1]))].sort((a,b)=>a-b);
  let spread=false;
  for(const y of rows){
    const row=pads.map(([,p])=>p).filter(p=>p[1]===y).sort((a,b)=>a[0]-b[0]);
    if(!row.some(([x],i)=>i && x-row[i-1][0]<spacing))continue;
    const span=(row.length-1)*spacing;
    if(span>1)continue;
    spread=true;
    const center=(row[0][0]+row.at(-1)[0])/2;
    const start=Math.max(0,Math.min(1-span,center-span/2));
    row.forEach((p,i)=>{p[0]=start+i*spacing;});
  }
  // Use the full pad height for nearby wings instead of pushing the
  // scoreboard offscreen to preserve empty margins around the field.
  if(spread && rows.length>1){
    for(const [,p] of pads)p[1]=rows.indexOf(p[1])/(rows.length-1);
  }
  // Only reserve the vertical separation a pair still needs after accounting
  // for its horizontal distance on the narrowest court.
  let minHeight=0;
  for (const [i,[,[x,y]]] of pads.entries()) {
    for (const [,[a,b]] of pads.slice(i+1)) {
      const dx=(x-a)*212;
      if (Math.abs(dx)<48 && y!==b) {
        minHeight=Math.max(minHeight,Math.ceil(Math.sqrt(48**2-dx**2)/Math.abs(y-b)));
      }
    }
  }
  return {positions:Object.fromEntries(pads),minHeight:Math.min(300,minHeight)};
}

export function guideSections({guide={}}) {
  return [["equipment","Equipment"],["setup","Setup and spacing"],["briefing","What to say to players"],
    ["example","Example round"],["scoring","Scoring and timing"],["coaching","What to watch for"],
    ["variation","Try a variation"],["adaptation","Adapting the space"]]
    .filter(([key])=>guide[key]).map(([key,title])=>({title,text:guide[key]}));
}

function el(tag,cls,text) {
  const node=document.createElement(tag);
  node.className=cls;
  if (text) node.textContent=text;
  return node;
}
function svg(tag,attrs) {
  const node=document.createElementNS("http://www.w3.org/2000/svg",tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  return node;
}
export function position(node,[x,y],layout) {
  node.style.left=x/layout.width*100+"%";
  node.style.top=y/layout.depth*100+"%";
}

export function annotate(host,floor,layout) {
  const plan=mapPlan(layout), markers=new Map(), legend=el("div","pb-key");
  if (!plan.markers.length && !plan.paths.length) return markers;
  floor.classList.add("pb-map");
  const {width,depth}=layout;
  floor.style.aspectRatio=width/depth;
  const scale=440/Math.max(width,depth);
  const layer=svg("svg",{viewBox:"0 0 "+width*scale+" "+depth*scale,"aria-hidden":true,class:"pb-routes"});
  const unique=new Set();
  for (const {from:[x,y],to:[u,v],via,color,dash,label} of plan.paths) {
    const [a,b]=via ?? [(x+u)/2,(y+v)/2];
    const path="M"+x*scale+" "+y*scale+" Q"+a*scale+" "+b*scale+" "+u*scale+" "+v*scale;
    const turn=Math.atan2(v-y,u-x)*180/Math.PI;
    layer.append(svg("path",{d:path,fill:"none",stroke:color,"stroke-width":2.8,"stroke-dasharray":dash,"stroke-linecap":"round"}),
      svg("path",{d:"M8 0L-6 -6L-3 0L-6 6Z",fill:color,
        transform:"translate("+(x+2*a+u)*scale/4+" "+(y+2*b+v)*scale/4+") rotate("+turn+")"}));
    if (!unique.has(label)) {
      const row=el("span","pb-item"), swatch=el("i","pb-route");
      swatch.style.borderColor=color;
      swatch.style.borderTopStyle=dash ? "dashed" : "solid";
      row.append(swatch,label);
      legend.append(row);
      unique.add(label);
    }
  }
  floor.prepend(layer);
  const people=el("div","pb-key");
  for (const m of plan.markers) {
    const badge=el("span","pb-token pb-"+m.kind,m.symbol);
    const key=el("span","pb-item");
    key.append(badge.cloneNode(true),m.label);
    people.append(key);
    badge.classList.add("pb-marker");
    if (m.face) {
      badge.classList.add("pb-oriented");
      badge.style.setProperty("--angle",m.angle+"deg");
    }
    badge.setAttribute("aria-label",m.label+(m.face ? ", facing "+m.face : "")+", "+m.at.join(", ")+" ft");
    badge.title=badge.getAttribute("aria-label");
    position(badge,m.at,layout);
    floor.append(badge);
    markers.set(m.id,badge);
  }
  host.append(people,legend);
  return markers;
}
