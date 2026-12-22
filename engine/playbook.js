import {fieldNames} from "./source-schema.js?v=100";
import { check, fields, id, label, list } from "./checks.js?v=23";

const choices = {
  format:["Solo","Head to head","Partners","Teams","Relay","Group","Turn taking"],
  intensity:["Low","Moderate","High"],
  supervision:["Independent","Supervised","Coach led"],
};
const lists=["designedFor","alsoFor","equipment","skills","audience"];

export function validateTags(tags) {
  if (tags===undefined) return;
  fields(tags,"tags",fieldNames("tags"));
  if ("general" in tags) check(typeof tags.general==="boolean","tags.general","use true or false");
  check(!tags.general || !(tags.designedFor || tags.alsoFor),"tags","general games omit sport lists");
  const sports=new Set();
  for (const key of lists) {
    if (!(key in tags)) continue;
    const path="tags."+key;
    const seen=["designedFor","alsoFor"].includes(key) ? sports : new Set();
    list(tags[key],path,12);
    for (const word of tags[key]) {
      label(word,path);
      check(word===word.trim() && word.length<=48 && !seen.has(word.toLowerCase()),path,"use distinct, trimmed labels up to 48 characters");
      seen.add(word.toLowerCase());
    }
  }
  for (const [key,options] of Object.entries(choices)) {
    if (key in tags) check(options.includes(tags[key]),"tags."+key,"choose "+options.join(", "));
  }
}

export const facing={up:0,right:90,down:180,left:270};
export const routeKinds=["move","return","ball","call","look"];

export function point(layout,xy,path) {
  check(Array.isArray(xy) && xy.length===2 && xy.every(Number.isFinite) &&
    xy[0]>=0 && xy[0]<=layout.width && xy[1]>=0 && xy[1]<=layout.depth,path,"use [x,y] in feet inside the layout");
  return xy;
}

export function endpoint(layout,value,path) {
  if (typeof value!=="string") return point(layout,value,path);
  if (Object.hasOwn(layout.positions,value)) return layout.positions[value];
  check(Object.hasOwn(layout.markers ?? {},value),path,"unknown pod or marker");
  return layout.markers[value].at;
}

export function validateMap(layout) {
  const {markers={},routes,positions,spacing="recommended"}=layout;
  check(["recommended","fixed"].includes(spacing),"layout.spacing","choose recommended or fixed");
  fields(markers,"layout.markers");
  check(Object.keys(markers).length<=24,"layout.markers","use up to 24 markers");
  const used=new Set(Object.values(positions).map(xy=>xy.join()));
  for (const [name,m] of Object.entries(markers)) {
    const path="layout.markers."+name;
    id(name,path);
    check(!Object.hasOwn(positions,name),path,"marker and pod IDs must differ");
    fields(m,path,fieldNames("marker"));
    label(m.label,path+".label");
    check(m.label.length<=50,path+".label","use up to 50 characters");
    check(["player","coach","waiting","ball","equipment"].includes(m.kind),path+".kind","unknown marker type");
    if (!["ball","equipment"].includes(m.kind) || "face" in m)
      check(typeof m.face==="string" && Object.hasOwn(facing,m.face),path+".face","use up, down, left or right");
    const key=point(layout,m.at,path+".at").join();
    check(!used.has(key),path+".at","choose a clear starting spot");
    used.add(key);
  }
  if (routes===undefined) return;
  list(routes,"layout.routes",24);
  routes.forEach((r,i)=>{
    const path="layout.routes["+i+"]";
    fields(r,path,fieldNames("route"));
    check(routeKinds.includes(r.kind),path+".kind","choose "+routeKinds.join(", "));
    const a=endpoint(layout,r.from,path+".from"), b=endpoint(layout,r.to,path+".to");
    check(a.join()!==b.join(),path,"start and end must differ");
    if ("via" in r) point(layout,r.via,path+".via");
  });
}
