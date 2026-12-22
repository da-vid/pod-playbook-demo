import {pinEntry} from "./playlist-store.js?v=100";
const key="pod-playbook.presets.v1";
const record=x=>x && typeof x==="object" && !Array.isArray(x);
function snapshot({players,count,autoPods,coach,pods,settings,layout,session,raceStart,style}){
  if(!record(settings))throw Error("Choose settings before saving.");
  return structuredClone({players,count,autoPods,coach,pods,settings,layout,session,raceStart,...(style && {style})});
}

export function presetStore(storage){
  const lib=storage?.put && storage;
  const records=new Map();
  const entries=()=>lib?lib.list("preset").map(r=>r.value):[...records.values()];
  let persistent=true;
  try {
    storage??=globalThis.localStorage;
    if(!lib)for(const row of JSON.parse(storage.getItem(key)??"[]")){
      if(record(row) && typeof row.id==="string" && row.id.startsWith("preset-") &&
        typeof row.name==="string" && row.name.trim() && typeof row.source==="string" &&
        record(row.options) && record(row.options.settings))records.set(row.id,row);
    }
  } catch { /* Continue with the valid entries in this visit. */ }
  function persist(){
    try { storage.setItem(key,JSON.stringify([...records.values()])); persistent=true; }
    catch { persistent=false; }
  }
  return {
    get persistent(){return persistent},
    list(source){return structuredClone(entries().filter(r=>!source || r.source===source))},
    save(source,title,options,id,base,rememberNames=false){
      const name=title.trim();
      if(!name || name.length>48)throw Error("Give the preset a name of up to 48 characters.");
      if(id && entries().find(r=>r.id===id)?.source!==source)throw Error("Choose an existing preset.");
      for(const r of entries())if(r.id!==id && r.source===source && r.name.toLowerCase()===name.toLowerCase())
        throw Error("That name is already in use. Choose another name or update the existing preset.");
      const row={id:id??"preset-"+crypto.randomUUID(),source,name,options:snapshot(options)};
      if(!rememberNames)delete row.options.settings.names;
      else row.rememberNames=true;
      if(base)row.pin=pinEntry(base);
      if(lib)lib.put("preset",row.id,row);
      else {records.set(row.id,row);persist();}
      return structuredClone(row);
    },
    remove(id){if(lib)return lib.remove("preset",id);records.delete(id);persist()}
  };
}
