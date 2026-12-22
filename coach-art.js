import { validateIllustration } from "./engine/illustration.js?v=100";

// All geometry is local. The only user-supplied strings rendered are checked RGB colors.
const markings = {
  plain:"",
  grid:Array.from({length:11},(_,i)=>`M${i*32} 0v140`).join("")+"M0 35h320M0 70h320M0 105h320",
  court:"M-25 9H285L353 133H35Z M-15 70H342 M130 0L205 140 M103 70a62 37 0 1 0 124 0a62 37 0 1 0 -124 0 M-10 32L38 32L81 111H-10 M340 32H245L286 111H340",
  softball:"M-16 22L160 130L336 22 M160 130L58 67L160 4L262 67Z M18 43Q160 -49 302 43 M140 67a20 12 0 1 0 40 0a20 12 0 1 0 -40 0 M151 125v-6h18v6l-9 5Z M50 67l8 -5 8 5 -8 5Z M152 5l8 -5 8 5 -8 5Z M254 67l8 -5 8 5 -8 5Z",
  soccer:"M5 6H315V134H5Z M160 6V134 M130 70a30 24 0 1 0 60 0a30 24 0 1 0 -60 0 M5 24H65V116H5 M5 47H26V93H5 M65 51q22 19 0 38 M315 24H255V116H315 M315 47H294V93H315 M255 51q-22 19 0 38",
  basketball:"M6 6H314V134H6Z M160 6V134 M140 70a20 20 0 1 0 40 0a20 20 0 1 0 -40 0 M6 12H38a58 58 0 0 1 0 116H6 M314 12H282a58 58 0 0 0 0 116H314 M6 49H60V91H6 M314 49H260V91H314 M60 49a21 21 0 0 1 0 42 M260 49a21 21 0 0 0 0 42",
  tennis:"M12 5H308V135H12Z M12 21H308 M12 119H308 M160 0V140 M76 21V119 M244 21V119 M76 70H244",
};
const automatic = ["#439bff","#85fc51","#ffffff","#ffcf25"];
const round = n => Math.round(n*100)/100;

function puck([x,y],color,ink,scale) {
  return `<g class="pod" transform="translate(${x} ${y}) scale(${scale})">
    ${color ? `<ellipse cy="-3" rx="29" ry="21" fill="none" stroke="${ink}" opacity=".34" stroke-width="1.6"/>` : ""}
    <ellipse cx="3" cy="6" rx="23" ry="14" fill="${ink}" opacity=".28"/>
    <path d="M-21 -4v7a21 14 0 0 0 42 0v-7" fill="#102d30"/>
    <ellipse cy="-4" rx="21" ry="14" fill="#254748" stroke="#102d30" stroke-width="1.5"/>
    <ellipse cy="-5" rx="16" ry="10.5" fill="${color ?? "#57716b"}" stroke="#0d2728" stroke-width="2"/>
    <path d="M-11 -9Q-3 -16 8 -12" fill="none" stroke="white" opacity=".65" stroke-width="2" stroke-linecap="round"/>
  </g>`;
}

export function toolCover(tool) {
  const ink="#7ea89a";
  const art={
    pickup:`<rect x="115" y="38" width="90" height="49" rx="9" fill="#102d30" stroke="${ink}" stroke-width="3"/>
      <text x="160" y="70" text-anchor="middle" font-size="25" font-weight="bold" fill="#c7f681">12 : 9</text>
      ${puck([113,101],"#83bcff",ink,.75)}${puck([207,101],"#ffc391",ink,.75)}`,
    buzzer:`${puck([120,76],"#c7f681",ink,1.35)}${puck([197,81],"#85c6ff",ink,1.35)}
      <path d="M112 34l-6-9m16 6V20m10 15 6-9" fill="none" stroke="#c7f681" stroke-width="3" stroke-linecap="round"/>`,
    quiz:`<rect x="128" y="24" width="63" height="61" rx="12" fill="#ece1fd" transform="rotate(-8 159 55)"/>
      <text x="159" y="68" text-anchor="middle" font-weight="bold" font-size="37" fill="#52377d">?</text>
      ${puck([160,106],"#ccabff",ink,1.1)}`,
    fastest:`<path d="M150 28h20m-10 0v8m20 4 7-7" fill="none" stroke="#ffc08a" stroke-width="4" stroke-linecap="round"/>
      <circle cx="160" cy="65" r="29" fill="#442a2a" stroke="#ffc08a" stroke-width="4"/>
      <path d="M160 49v17l11 6" fill="none" stroke="#ffc08a" stroke-width="4" stroke-linecap="round"/>
      ${puck([160,111],"#ffc08a",ink,1)}`,
  };
  return `<svg viewBox="0 0 320 140" aria-hidden="true" preserveAspectRatio="xMidYMid meet"
    font-family="system-ui,sans-serif"><path d="${markings.grid}" fill="none" stroke="#b7dfc6" opacity=".12"/>
    ${art[tool]}</svg>`;
}

function player([x,y],ink) {
  return `<g class="player" transform="translate(${x} ${y})">
    <circle r="11" fill="${ink}" stroke="#fff" stroke-width="1.6"/>
    <circle cy="-3.5" r="3.2" fill="#fff"/>
    <path d="M-6 5q0 -5 6 -5t6 5q-6 4 -12 0" fill="#fff"/>
  </g>`;
}

function route(path,project,ink) {
  const [x,y]=project(path.from), [u,v]=project(path.to);
  const [a,b]=path.via ? project(path.via) : [(x+u)/2,(y+v)/2];
  const line=`<path d="M${x} ${y} Q${a} ${b} ${u} ${v}" stroke="${ink}" fill="none" stroke-dasharray="4 5" stroke-width="2.6" stroke-linecap="round"/>`;
  if (path.arrow===false) return line;
  // Point along the quadratic at its midpoint so a pod won't cover the arrowhead.
  const midX=round((x+2*a+u)/4), midY=round((y+2*b+v)/4);
  const angle=round(Math.atan2(v-y,u-x)*180/Math.PI);
  return line+`<path class="arrow" transform="translate(${midX} ${midY}) rotate(${angle})" fill="${ink}" d="M7 0L-6 -6L-3 0L-6 6Z"/>`;
}

// Legacy "court" also draws a basketball key and center circle.
const sports={court:["basketball"],basketball:["basketball"],softball:["softball","baseball"],
  tennis:["tennis"],soccer:["soccer"]};

export function cover({layout,tags,illustration={}}) {
  validateIllustration(illustration,layout);
  const {width,depth,positions}=layout;
  const {background="#d8e4ca",ink="#4d7341",court="grid",lights,players=[],paths=[]}=illustration;
  const field=sports[court];
  const surface=!field || tags?.designedFor?.some(s=>field.includes(s.toLowerCase())) ? court : "grid";
  function project(point) {
    const [x,y]=typeof point==="string" ? positions[point] : point;
    return [round(30+260*x/width),round(25+94*y/depth)];
  }
  const pods=Object.keys(positions).map((role,i)=>({
    xy:project(role),color:lights ? lights[role] : automatic[i%automatic.length],
  }));
  let scale=1;
  for (const [i,{xy:[x,y]}] of pods.entries()) {
    for (const {xy:[u,v]} of pods.slice(i+1)) scale=Math.min(scale,Math.hypot((x-u)/53,(y-v)/40));
  }
  scale=round(Math.max(.44,scale));
  return `<svg viewBox="0 0 320 140" aria-hidden="true" preserveAspectRatio="xMidYMid meet" style="background:${background}">
    <path d="${markings[surface]}" fill="none" stroke="${ink}" opacity=".24" stroke-width="1.6"/>
    ${paths.map(path=>route(path,project,ink)).join("")}
    ${pods.map(p=>puck(p.xy,p.color,ink,scale)).join("")}
    ${players.map(xy=>player(project(xy),ink)).join("")}
  </svg>`;
}
