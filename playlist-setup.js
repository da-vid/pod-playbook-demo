import {supported} from "./coach-practice.js?v=100";

// A head count suggests how many can play at once. It never signs people
// up for additional heats or turns, or changes how many teams there are.
export function entrySetup(entry,row,players,connected){
  const options=structuredClone(row.options??{settings:{}});
  if(row.override || !players)return options;
  if(entry.tool){
    const kind=options.settings.kind??(entry.tool==="pickup"?"team":"player");
    if(kind==="player")options.players=options.settings.players=players;
    return options;
  }
  const d=entry.definition;
  if(!d.practice || d.practice.kind==="team")return options;
  const fits=supported(d).filter(o=>o.players<=players &&
    (o.width===o.players || d.practice.rotation) &&
    (options.pods===false || !connected || o.pods<=connected));
  if(fits.length){
    const count=Math.max(...fits.map(o=>o.players));
    if(count!==options.players){
      options.players=count;
      options.autoPods=true;
      delete options.layout;
      delete options.count;
    }
  }
  return options;
}
