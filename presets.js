const key="pod-playbook.presets.v1";
const record=x=>x && typeof x==="object" && !Array.isArray(x);
function snapshot({players,count,autoPods,coach,pods,settings,layout}){
  if(!record(settings))throw Error("Choose settings before saving.");
  return structuredClone({players,count,autoPods,coach,pods,settings,layout});
}

export function presetStore(storage){
  const records=new Map();
  let persistent=true;
  try {
    storage??=globalThis.localStorage;
    for(const row of JSON.parse(storage.getItem(key)??"[]")){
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
    list(source){return structuredClone([...records.values()].filter(r=>!source || r.source===source))},
    save(source,title,options,id){
      const name=title.trim();
      if(!name || name.length>48)throw Error("Give the preset a name of up to 48 characters.");
      if(id && records.get(id)?.source!==source)throw Error("Choose an existing preset.");
      for(const r of records.values())if(r.id!==id && r.source===source && r.name.toLowerCase()===name.toLowerCase())
        throw Error("That name is already in use. Choose another name or update the existing preset.");
      const row={id:id??"preset-"+crypto.randomUUID(),source,name,options:snapshot(options)};
      records.set(row.id,row);
      persist();
      return structuredClone(row);
    },
    remove(id){records.delete(id);persist()}
  };
}
