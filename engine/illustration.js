import {fieldNames} from "./source-schema.js?v=100";
import { check, fields } from "./checks.js?v=23";

const courts = ["plain","grid","court","softball","soccer","basketball","tennis"];
const color = (value,path) => check(typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value),path,"use #RRGGBB");

// Cover data is inert. No SVG, CSS, external assets or rule expressions are accepted.
export function validateIllustration(art,layout) {
  if (art === undefined) return;
  const root="illustration";
  fields(art,root,fieldNames("illustration"));
  for (const key of ["background","ink"]) if (key in art) color(art[key],root+"."+key);
  if ("court" in art) check(courts.includes(art.court),root+".court","choose "+courts.join(", "));
  function pod(id,path) {
    check(Object.hasOwn(layout.positions,id),path,"unknown pod. Use a name from layout.positions");
    return layout.positions[id];
  }
  function point(xy,path) {
    check(Array.isArray(xy) && xy.length===2 && xy.every(Number.isFinite) &&
      xy[0]>=0 && xy[0]<=layout.width && xy[1]>=0 && xy[1]<=layout.depth,
      path,"use [x,y] in feet inside the layout");
    return xy;
  }
  function endpoint(value,path) {
    return typeof value==="string" ? pod(value,path) : point(value,path);
  }
  if ("lights" in art) {
    fields(art.lights,root+".lights");
    for (const [role,fill] of Object.entries(art.lights)) {
      const key=root+".lights."+role;
      pod(role,key);
      color(fill,key);
    }
  }
  for (const [key,max] of [["players",12],["paths",16]]) {
    if (key in art) check(Array.isArray(art[key]) && art[key].length<=max,root+"."+key,"use up to "+max+" items");
  }
  art.players?.forEach((xy,i)=>point(xy,root+".players["+i+"]"));
  art.paths?.forEach((path,i)=>{
    const key=root+".paths["+i+"]";
    fields(path,key,fieldNames("path"));
    const a=endpoint(path.from,key+".from");
    const b=endpoint(path.to,key+".to");
    check(a[0]!==b[0] || a[1]!==b[1],key,"start and end must differ");
    if ("via" in path) point(path.via,key+".via");
    if ("arrow" in path) check(typeof path.arrow==="boolean",key+".arrow","use true or false");
  });
}
