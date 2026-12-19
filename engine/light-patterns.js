// Coordinates are in floor units. Only the preview scales them to pixels.
export function arrangement(pods,layout,custom) {
  const n=pods.length;
  const columns=layout==="rows" ? Math.ceil(n/2) : layout==="grid" ? Math.min(2,n) : n;
  const irregular=[[.1,.45],[.34,0],[.29,1],[.63,.42],[1,.1],[.92,.95]];
  function point(p,i) {
    if (layout==="custom" && custom?.[p]) return custom[p];
    if (layout==="irregular") return irregular[i];
    if (layout==="circle" || layout==="hub") {
      const hub=layout==="hub";
      if (hub && !i) return [0,0];
      const angle=2*Math.PI*(i-Number(hub))/(n-Number(hub))-Math.PI/2;
      return [Math.cos(angle),Math.sin(angle)];
    }
    return [i%columns,Math.floor(i/columns)];
  }
  const positions=layout==="unknown" ? undefined : Object.fromEntries(pods.map((p,i)=>[p,point(p,i)]));
  return {columns,positions};
}

const distance=([x,y],[a,b])=>Math.hypot(x-a,y-b);
const center=(pods,pos)=>[0,1].map(i=>pods.reduce((sum,p)=>sum+pos[p][i],0)/pods.length);

export function pathFor(pods,pos,layout) {
  if (!pos) return [...pods];
  if (layout==="circle" || layout==="hub") {
    const middle=center(pods,pos);
    const angle=([x,y])=>(Math.atan2(x-middle[0],middle[1]-y)+2*Math.PI)%(2*Math.PI);
    return [...pods].sort((a,b)=>angle(pos[a])-angle(pos[b]));
  }
  // Start at the top left, walking to the nearest unvisited neighbor.
  const remaining=[...pods].sort((a,b)=>pos[a][1]-pos[b][1] || pos[a][0]-pos[b][0]);
  const path=[];
  while (remaining.length) {
    const last=path.at(-1);
    if (last) remaining.sort((a,b)=>distance(pos[a],pos[last])-distance(pos[b],pos[last]));
    path.push(remaining.shift());
  }
  return path;
}

export function mix(a,b,fraction) {
  return a.replace(/[\da-f]{2}/gi,(hex,offset)=>{
    const start=parseInt(hex,16),end=parseInt(b.slice(offset,offset+2),16);
    return Math.round(start+(end-start)*fraction).toString(16).padStart(2,"0");
  }).toUpperCase();
}

export const COUNTDOWN_HOLD=.4;
// Same physical brightness samples for gameplay and side-by-side auditions.
export function fadeLevel(progress,{hold=0,peak=1,power=2.5,floor=0}={}){
  const left=Math.min(1,Math.max(0,(1-progress)/(1-hold)));
  return floor+(peak-floor)*left**power;
}

export function dim(color,factor) {
  if (!color || factor<=0) return null;
  if (factor===1) return color;
  return color.replace(/[\da-f]{2}/gi,hex=>{
    const v=parseInt(hex,16);
    return (v ? Math.max(1,Math.round(v*factor)) : 0).toString(16).padStart(2,"0");
  }).toUpperCase();
}

// Each group is one beat of a wave. Equal distances illuminate together.
function bands(pods,metric) {
  const groups=new Map();
  for(const pod of pods) {
    const key=Math.round(metric(pod)*1000);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(pod);
  }
  return [...groups].sort(([a],[b])=>a-b).map(([,group])=>group);
}

export function patterns(pods,positions,layout) {
  const spatial=pods.length>1 && pods.every(p=>positions?.[p]?.every(Number.isFinite));
  const path=pathFor(pods,spatial ? positions : null,layout);
  const order=path.map(p=>[p]);
  // Opposing fronts follow the long axis of a court. A serpentine chase
  // would otherwise start both fronts on the same side of parallel rows.
  const court=spatial && !["circle","hub"].includes(layout);
  const axes=court ? [0,1].map(i=>path.map(p=>positions[p][i])) : [];
  const span=xs=>Math.max(...xs)-Math.min(...xs);
  const projection=court ? (span(axes[0])>=span(axes[1]) ? axes[0] : axes[1]) : path.map((_,i)=>i);
  const lo=Math.min(...projection),hi=Math.max(...projection);
  const along=p=>projection[path.indexOf(p)];
  const mirror=bands(path,p=>Math.min(along(p)-lo,hi-along(p)));
  const fromStart=p=>along(p)<=(lo+hi)/2;
  const radial=origin=>spatial ? bands(pods,p=>distance(positions[p],origin)) : [pods];
  const outward=spatial ? radial(center(pods,positions)) : [pods];
  // A ring has no center bulb. Split the burst around the top of the ring.
  const burst=spatial && outward.length===1 ? radial(positions[path[0]]) : outward;
  const ripple=p=>spatial ? radial(positions[p]) : [pods];
  const frames=[];
  function beat(ms,paint=null) {
    frames.push({ms,colors:new Map(pods.map(p=>[p,typeof paint==="function" ? paint(p,path.indexOf(p)) : paint]))});
  }
  function rhythm(...pairs) { for (const [ms,color] of pairs) beat(ms,color); }
  function steps(groups,ms,paint) {
    groups.forEach((group,i)=>{
      const time=Math.round(ms*(i+1)/groups.length)-Math.round(ms*i/groups.length);
      beat(time,p=>paint(groups.findIndex(g=>g.includes(p)),i,p));
    });
  }
  function fill(groups,ms,color,ground=null) {
    steps(groups,ms,(j,i)=>j<=i ? color : ground);
  }
  function run(groups,ms,head,ground=null,trail=[]) {
    steps(groups,ms,(j,i)=>j===i ? head : trail[i-j-1] ?? ground);
  }
  function spectrum(ms,colors,reverse=false) {
    const n=colors.length;
    for(let i=0;i<n;i++) beat(Math.round((i+1)*ms/n)-Math.round(i*ms/n),
      (p,j)=>colors[(j+(reverse ? i : n-i)+colors.length)%colors.length]);
  }
  function sparkle(times,colors,ground=null) {
    // A fixed off-beat order keeps A/B comparisons reproducible.
    const skip=[0,3,1,5,2,4].filter(i=>i<path.length);
    times.forEach((ms,i)=>beat(ms,(p,j)=>j===skip[i%skip.length] ? colors[i%colors.length] : ground));
  }
  return {spatial,path,order,mirror,fromStart,burst,ripple,frames,beat,rhythm,fill,run,spectrum,sparkle};
}
