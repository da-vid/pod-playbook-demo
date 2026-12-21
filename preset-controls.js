import {presetStore} from "./presets.js?v=81";
export function presetControls($,activity,open){
  const store=presetStore(), bar=$("presets"), dialog=$("preset-panel");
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
    title.value=active?.name??"";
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
      active=store.save(source,title.value,options,id);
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
  return {
    entries(rows){
      const byId=new Map(rows.map(e=>[e.id,e]));
      return store.list().filter(p=>byId.has(p.source)).map(p=>({
        id:p.id,preset:p,base:byId.get(p.source),category:p.name,definition:byId.get(p.source).definition
      }));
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
