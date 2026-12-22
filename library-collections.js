import {pinEntry} from "./playlist-store.js?v=100";
import {uuid} from "./personal-library.js?v=100";

export function saveCollection(lib,id,title,ids){
  const name=title.trim();
  if(!name || name.length>60)throw Error("Enter a collection name up to 60 characters.");
  if(lib.list("collection").some(c=>c.id!==id && c.value.name.toLowerCase()===name.toLowerCase()))
    throw Error("Choose a different collection name.");
  const value={name,ids:[...new Set(ids)]};
  lib.put("collection",id??uuid(),value);
  return value;
}
export function expand(collection,activities){
  const map=new Map(activities.map(a=>[a.id,a]));
  return collection.ids.flatMap(id=>{
    const entry=map.get(id);
    if(!entry)throw Error("Restore or remove unavailable items before adding this collection.");
    return entry.playlist?structuredClone(entry.playlist.items):[pinEntry(entry)];
  });
}
