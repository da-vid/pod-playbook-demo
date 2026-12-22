import {resolveEntry,pinEntry} from "./playlist-store.js?v=100";
import {presetStore} from "./presets.js?v=100";
export function presetControls($,activity,open,personal,current){
  const store=presetStore(personal), bar=$("presets"), dialog=$("preset-panel");
  const pick=$("preset-choice"), title=$("preset-name"), error=$("preset-error");
  let source,read,apply,active,last=false;
  function draw(message=""){
    const entries=store.list(source);
    pick.replaceChildren(new Option("Default settings",""),...entries.map(p=>new Option(p.name,p.id)));
    if(activity.last(source))pick.add(new Option("Last played","last"));
    pick.value=active?.id??(last?"last":"");
    pick.hidden=pick.options.length===1;
    $("preset-default").hidden=!pick.hidden;
    $("preset-save").textContent=active ? "Manage preset" : "Save preset";
    $("preset-note").textContent=message;
  }
  pick.onchange=()=>{
    active=store.list(source).find(r=>r.id===pick.value);
    last=pick.value==="last";
    apply(active?.options ?? (last ? activity.last(source) : null));
  };
  $("preset-save").onclick=()=>{
    $("remember-row").hidden=!current().tool;
    $("remember-names").checked=!!active?.rememberNames;
    title.value=active?.name??(source==="best-of-five" ? "Finish Line · Best of "+(read()?.settings.bestOf??5) : "");
    error.textContent="";
    $("preset-update").hidden=$("preset-delete").hidden=!active;
    $("preset-delete").textContent="Delete";
    $("preset-copy").textContent=active?"Save as new":"Save";
    open("preset-panel");
    title.select();
  };
  function done(text){
    dialog.close();
    draw(store.persistent ? text : "Changed for this visit only.");
  }
  function save(id){
    try{
      const options=read();
      if(!options)throw Error("Check your setup before saving.");
      active=store.save(source,title.value,options,id,current(),!!current().tool && $("remember-names").checked);
      last=false;
      done("Saved");
    }catch(e){error.textContent=e.message;}
  }
  $("preset-copy").onclick=()=>save();
  $("preset-update").onclick=()=>save(active.id);
  $("preset-delete").onclick=e=>{
    if(e.target.textContent==="Delete"){
      e.target.textContent="Confirm delete";
      error.textContent="Only this preset will be removed.";
      return;
    }
    store.remove(active.id);
    activity.forget(active.id);
    active=null;
    done("Preset deleted");
  };
  const cache=new WeakMap();
  function pinned(p){
    if(!cache.has(p))cache.set(p,resolveEntry(p.pin));
    return cache.get(p);
  }
  return {
    pinned,
    migrate(rows){
      const byId=new Map(rows.map(r=>[r.id,r]));
      personal.batch(()=>{
        for(const p of store.list())if(!p.pin && byId.has(p.source)){
          p.pin=pinEntry(byId.get(p.source));
          personal.put("preset",p.id,p,{remember:false});
        }
      });
    },
    entries(rows){
      const byId=new Map(rows.map(e=>[e.id,e]));
      return personal.list("preset").flatMap(({value:p})=>{
        try{
          const base=p.pin?pinned(p):byId.get(p.source);
          return base?[{id:p.id,preset:p,base,category:p.name,definition:base.definition}]:[];
        }catch{return [];}
      });
    },
    get id(){return active?.id},
    get active(){return active;},
    reset(preset,useLast=false){active=preset;last=!preset && useLast;},
    mount(host,id,get,load){
      source=id;read=get;apply=load;
      if(active?.source!==source)active=null;
      host.append(bar);
      bar.hidden=!id;
      draw();
    }
  };
}
