import {playlist} from "./playlists.js?v=97";
import {parseDraft} from "./drill-drafts.js?v=100";
import {sourceFor} from "./engine/plan-source.js";
import {catalog} from "./game-settings.js?v=97";

export function playlistCards(saved){
  return saved.map(list=>({
    id:"playlist-"+list.id,playlist:list,category:"Playlist",
    definition:{name:list.name,instructions:list.items.map(r=>r.preset??r.name).join(" · ")}
  }));
}

export function pinEntry(entry){
  const {preset,setup}=entry,base=entry.base??entry;
  return {sourceId:base.id,name:base.definition.name,revision:base.revisionId,
    source:base.tool ? undefined : JSON.stringify(sourceFor(base.definition)),
    preset:preset?.name,rememberNames:preset?.rememberNames,options:structuredClone(setup??preset?.options),override:!!(setup || preset)};
}
export function resolveEntry(row){
  if(typeof row.source==="string")return {id:row.sourceId,revisionId:row.revision,definition:parseDraft(row.source)};
  const tool=catalog.find(t=>t.id===row.sourceId);
  if(!tool)throw Error("This activity is unavailable.");
  return tool;
}

// Build 9 kept one shared source pool. Decode that format for migration.
const key="pod-playbook.playlists.v1";
function encode(working,saved){
  const pool=new Map();
  function pack(list){
    return {...list,items:list.items.map(row=>{
      if(!row.source)return row;
      if(!pool.has(row.source))pool.set(row.source,pool.size);
      return {...row,source:pool.get(row.source)};
    })};
  }
  return JSON.stringify({working:pack(working),saved:saved.map(pack),sources:[...pool.keys()]});
}
const record=x=>x!==null && typeof x==="object" && !Array.isArray(x);
export function decode(raw){
  const {working,saved,sources}=JSON.parse(raw);
  if(!Array.isArray(sources) || !Array.isArray(saved))throw Error();
  for(const list of [working,...saved]){
    const ids=new Set();
    if(!Array.isArray(list.items) || (list.players!=null &&
      (!Number.isInteger(list.players)||list.players<1||list.players>12)))throw Error();
    for(const row of list.items){
      if(typeof row.id!=="string" || ids.has(row.id) || typeof row.name!=="string" ||
        typeof row.sourceId!=="string")throw Error();
      if(row.options!==undefined && (!record(row.options) || !record(row.options.settings)))throw Error();
      ids.add(row.id);
      if(row.source===undefined)continue;
      if(!Number.isInteger(row.source) || typeof sources[row.source]!=="string")throw Error();
      row.source=sources[row.source];
    }
    if(!ids.has(list.cursor))delete list.cursor;
  }
  if(saved.some(s=>typeof s.name!=="string" || typeof s.id!=="string"))throw Error();
  return {working,saved};
}

export function playlistStore(storage,onChange=()=>{}){
  const lib=storage?.put && storage;
  let working,saved=[],raw,warning="",blocked=false;
  if(lib)working=structuredClone(lib.get("device","queue")?.value);
  else try{
    storage??=globalThis.localStorage;
    raw=storage.getItem(key);
    if(raw!==null)({working,saved}=decode(raw));
  }catch{
    blocked=true;
    warning="Couldn’t open saved playlists. Changes will last only for this visit.";
  }
  const queue=playlist(working,persist);
  function templates(){return lib?lib.list("playlist").map(r=>r.value):saved;}
  function persist(){
    if(lib){lib.put("device","queue",queue.list);onChange();return;}
    if(!blocked)try{
      if(storage.getItem(key)!==raw){
        blocked=true;
        warning="Playlists changed in another window. Changes here will last only for this visit.";
      }else{
        const next=encode(queue.list,saved);
        storage.setItem(key,next);
        raw=next;
        warning="";
      }
    }catch{warning="Couldn’t save on this device. Changes will last only for this visit.";}
    onChange();
  }
  function template(id){
    const row=templates().find(s=>s.id===id);
    if(!row)throw Error("Playlist unavailable.");
    return row;
  }
  return {
    queue,newer(id){
      return !!lib && queue.list.origin===id && queue.list.originVersion!==lib.get("playlist",id)?.version;
    },get saved(){return templates();},get warning(){return warning;},
    save(title,id){
      const name=title.trim();
      if(!name || name.length>60)throw Error("Enter a name of up to 60 characters.");
      if(!queue.list.items.length && (!id || id!==queue.list.origin))throw Error("Add a drill first.");
      if(templates().some(s=>s.id!==id && s.name.toLowerCase()===name.toLowerCase()))throw Error("Choose a different name or update the original.");
      const copy={id:id??crypto.randomUUID(),name,players:queue.list.players,items:structuredClone(queue.list.items)};
      for(const item of copy.items)if(!item.rememberNames && item.options?.settings)delete item.options.settings.names;
      if(lib){
        if(id)template(id);
        lib.batch(()=>{
          queue.list.originVersion=lib.put("playlist",copy.id,copy).version;
          queue.list.origin=copy.id;
          queue.list.dirty=false;
          persist();
        });
        return copy;
      }
      if(id)Object.assign(template(id),copy);
      else saved.push(copy);
      queue.list.origin=copy.id;
      queue.list.dirty=false;
      persist();
      return copy;
    },
    load(id){
      const row=template(id);
      queue.replace({origin:id,...(lib?{originVersion:lib.get("playlist",id).version}:{}),players:row.players,items:row.items.map(item=>({...structuredClone(item),id:crypto.randomUUID()}))});
    },
    clear(){queue.replace({items:[]});},
    remove(id){
      if(lib)lib.remove("playlist",id);
      saved=saved.filter(s=>s.id!==id);
      if(queue.list.origin===id){
        delete queue.list.origin;
        delete queue.list.originVersion;
        queue.list.dirty=true;
      }
      persist();
    }
  };
}
