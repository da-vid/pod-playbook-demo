import {bundle,inspectFile,restoreFile,byteLimit} from "./library-files.js";
import {updatePlan,applyUpdates,undoUpdates} from "./library-refresh.js";
import {button,make} from "./coach-ui.js?v=90";
import {expand,saveCollection} from "./library-collections.js";

const title=e=>e.preset?.name??e.definition.name;
const kind=e=>e.playlist?"Playlist":e.preset?"Preset":e.tool?"Game Tool":"Drill";
export function libraryTools({$,lib,shelf,lists,show}){
  const panel=$("vault"),body=$("vault-body"),note=$("vault-note");
  const text=t=>make("p",t,"lib-note");
  const action=(label,fn,style="")=>button(label,async()=>{
    note.textContent="";
    try{await fn();}catch(e){note.textContent=e.message;}
  },style);
  function line(...nodes){
    const el=make("div",undefined,"lib-line");
    el.append(...nodes);
    return el;
  }
  function page(name,back=home){
    $("vault-heading").textContent=name;
    $("vault-back").hidden=!back;
    $("vault-back").onclick=back;
    body.replaceChildren();
    note.textContent="";
    panel.scrollTop=0;
    if(!panel.open)show("vault");
    else $("vault-heading").focus({preventScroll:true});
  }
  function confirm(title,info,label,fn,back){
    page(title,back);
    body.append(text(info),line(action("Cancel",back),action(label,fn,"c-primary")));
  }
  function home(){
    page("Library tools",null);
    const link=(name,hint,fn)=>{
      const el=action("",fn,"lib-link");
      el.append(make("strong",name),make("small",hint));
      body.append(el);
    };
    lib.prune();
    link("Collections","Group activities and add a whole set to practice.",collections);
    const n=updatePlan(lib,shelf.rows).length;
    link("Drill updates"+(n?" · "+n:""),"Check saved presets and playlists. Undo group updates.",updates);
    link("Version history","Review and restore earlier drills, presets and playlists.",history);
    link("Backup & transfer","Save a private backup, export one item or import a file.",files);
    link("Recently Deleted","Recover removed items for 30 days.",trash);
  }
  const when=r=>new Date(r.time).toLocaleString();
  const caption=r=>r.value.name??r.value.definition?.name??r.id;
  function description(r){
    const v=r.value;
    if(r.kind==="drill")return [v.definition.instructions,v.definition.guide?.summary].filter(Boolean).join(" ");
    if(r.kind==="playlist")return v.items.map(e=>e.preset??e.name).join(" → ")||"Empty playlist";
    if(r.kind==="collection")return v.ids.length+" items";
    return Object.entries(v.options.settings).filter(([k])=>!["names","tones"].includes(k)).map(([k,s])=>k+" · "+s).join(", ");
  }
  async function download(row){
    lib.prune();
    const json=bundle(lib,row);
    const native=window.webkit?.messageHandlers?.podFile;
    if(native){
      await native.postMessage({json,shared:!!row});
      return;
    }
    const link=make("a");
    link.download=(row?caption(row).replace(/[^a-z0-9 -]/gi,"_"):"Pod Playbook backup "+new Date().toISOString().slice(0,10))+".json";
    link.href=URL.createObjectURL(new Blob([json],{type:"application/json"}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  function files(){
    page("Backup & transfer");
    const input=make("input");
    input.type="file";input.accept=".json,application/json";input.hidden=true;
    input.onchange=async()=>{
      const file=input.files[0];if(!file)return;
      input.value="";
      try{
        if(file.size>byteLimit)throw Error("File exceeds 32 MiB.");
        const plan=inspectFile(lib,await file.text());
        if(!input.isConnected || !panel.open)return;
        page("Review import",files);
        body.append(text("Your current work and active playlist will stay in place."));
        for(const [label,n] of [["Add or restore",plan.add.length],["Add earlier versions to history",plan.archive.length],["Leave unchanged",plan.skip]])
          body.append(line(make("strong",label),make("b",String(n))));
        const restore=action("Restore",async()=>{
          restore.disabled=true;
          restoreFile(lib,plan);
          if(lib.flush && !await lib.flush())throw Error("Could not persist changes. Keep this window open and export a backup.");
          page("Import complete",files);
          body.append(text("Your library is up to date."),action("Done",()=>panel.close(),"c-primary"));
        },"c-primary");
        restore.disabled=!plan.add.length && !plan.archive.length;
        body.append(line(action("Cancel",files),restore));
      }catch(error){note.textContent=error.message;}
    };
    body.append(text("A private backup includes drafts, version history and names you chose to remember. Keep it private."),
      action("Save private backup",()=>download(),"c-primary"),input,action("Import a file",()=>input.click()),
      make("h3","Export one item"),text("Exports omit participant fields and history. Check names and descriptions before sharing."));
    const search=make("input");
    search.type="search";search.placeholder="Search saved items";search.setAttribute("aria-label",search.placeholder);
    const output=make("div");
    const items=["drill","preset","playlist"].flatMap(kind=>lib.list(kind));
    function find(){
      const results=items.filter(r=>caption(r).toLowerCase().includes(search.value.trim().toLowerCase()));
      output.replaceChildren(...results.map(r=>line(make("strong",caption(r)),text(r.kind),action("Export",()=>download(r)))));
      if(!results.length)output.append(text("No matching saved items."));
    }
    search.oninput=find;find();
    body.append(search,output);
  }
  function updates(){
    page("Drill updates");
    const plan=updatePlan(lib,shelf.rows),choices=plan.filter(c=>!c.reason);
    const problems=plan.length-choices.length;
    body.append(text(plan.length?choices.length+" can update · "+problems+" need review. Your working playlist stays as it is.":"No changes to review."));
    const selected=new Set(choices);
    const apply=action("Update all compatible",()=>{
      applyUpdates(lib,[...selected]);
      updates();
      note.textContent="Updated "+selected.size+" entries.";
    },"c-primary");
    if(choices.length)body.append(apply);
    const last=[...lib.list("preset"),...lib.list("playlist")].filter(r=>r.group).sort((a,b)=>b.time-a.time)[0];
    if(last){
      const n=lib.all().filter(r=>r.group===last.group).length;
      body.append(action("Undo last update · "+n+" saved "+(n===1?"item":"items"),()=>confirm("Undo update?",when(last)+". Only items unchanged since that update will revert.","Undo",()=>{
        undoUpdates(lib,last.group);updates();
      },updates)));
    }
    const details=make("details");
    details.append(make("summary","Choose individual updates"));
    for(const c of plan){
      const title=c.row.value.name+(c.index===null?" · preset":" · #"+(c.index+1));
      const label=c.from===c.next.name?c.from:c.from+" → "+c.next.name;
      if(c.reason){body.append(line(make("strong",title),text(label+" · "+c.reason)));continue;}
      const pick=make("input");
      pick.type="checkbox";pick.checked=true;
      pick.onchange=()=>{
        if(pick.checked)selected.add(c);else selected.delete(c);
        apply.disabled=!selected.size;apply.textContent="Update selected · "+selected.size;
      };
      const option=make("label",undefined,"lib-line");
      option.append(make("strong",title),text([label,c.summary].filter(Boolean).join(" · ")),pick);
      details.append(option);
    }
    if(choices.length)body.append(details);
  }
  function history(){
    page("Version history");
    const rows=lib.all().filter(r=>!r.deleted && r.history.length);
    if(!rows.length)body.append(text("When you update a saved item, earlier versions appear here."));
    for(const r of rows)body.append(action(caption(r)+" · "+r.kind,()=>versions(r),"lib-link"));
  }
  function versions(r){
    page(caption(r),history);
    body.append(text("Restoring makes a new version. The current practice stays as it is."));
    for(const old of [r,...r.history]){
      if(!old.value || old.deleted)continue;
      const header=line(make("strong",(old===r?"Current · ":"")+when(old)));
      if(old!==r)header.append(action("Restore",()=>confirm("Restore "+caption(old)+"?",description(old),"Restore",()=>{
        versions(lib.restore(old));
      },()=>versions(r))));
      body.append(header,text(caption(old)+" · "+description(old)));
    }
  }
  function trash(){
    lib.prune();
    page("Recently Deleted");
    const rows=lib.all().filter(r=>r.deleted && r.value?.name!==undefined || r.deleted && r.value?.definition);
    body.append(text(rows.length?"Removed items can be restored for 30 days.":"Nothing to restore."));
    for(const r of rows)body.append(line(make("strong",caption(r)),text(r.kind+" · "+when(r)),action("Restore",()=>{
      lib.restore(r);trash();note.textContent="Restored "+caption(r);
    })));
  }
  $("vault-open").onclick=home;
  $("vault-close").onclick=()=>panel.close();
  panel.addEventListener("close",()=>{body.replaceChildren();void shelf.load();});
  function collections(){
    page("Collections");
    body.append(action("＋ New collection",()=>edit(),"c-primary"));
    const groups=lib.list("collection");
    if(!groups.length)body.append(text("Keep drills, presets and playlists together. An activity can belong to more than one collection."));
    for(const row of groups){
      const pick=action("",()=>view(row),"lib-link");
      pick.append(make("strong",row.value.name),make("small",row.value.ids.length+" items"));
      body.append(pick);
    }
  }
  function edit(row){
    page(row?"Edit collection":"New collection",collections);
    const name=make("input"),search=make("input"),chosen=make("div"),options=make("div");
    name.placeholder="Collection name";name.maxLength=60;name.value=row?.value.name??"";
    search.type="search";search.placeholder="Find drills, presets or playlists";
    for(const field of [name,search])field.setAttribute("aria-label",field.placeholder);
    const ids=[...row?.value.ids??[]],entries=shelf.activities();
    const bank=new Map(entries.map(e=>[e.id,e]));
    function draw(){
      chosen.replaceChildren(...ids.map((id,i)=>{
        const e=bank.get(id),label=e?title(e):"Unavailable";
        const remove=action("×",()=>{ids.splice(i,1);draw();});
        remove.setAttribute("aria-label","Remove "+label);
        return line(make("strong",(i+1)+". "+label),remove);
      }));
      const query=search.value.trim().toLowerCase();
      options.replaceChildren(...entries.filter(e=>!ids.includes(e.id) && title(e).toLowerCase().includes(query))
        .map(e=>action("＋ "+title(e)+" · "+kind(e),()=>{ids.push(e.id);draw();},"lib-choice")));
      if(!options.childElementCount)options.append(text("No more matches."));
    }
    search.oninput=draw;
    body.append(line(name,action("Save",()=>{
      saveCollection(lib,row?.id,name.value,ids);
      collections();
    },"c-primary")),chosen,search,options);
    draw();name.focus();
  }
  function view(row){
    page(row.value.name,collections);
    const items=shelf.activities(),bank=new Map(items.map(e=>[e.id,e]));
    function append(entries,fresh){
      lib.batch(()=>entries.forEach((e,i)=>lists.queue.add(e,{fresh:fresh && !i})));
      panel.close();
    }
    let entries;
    try{entries=expand(row.value,items);}catch(error){note.textContent=error.message;}
    const add=action("Add all to playlist"+(entries?.length?" · "+entries.length:""),()=>{
      if(!lists.queue.list.finished)return append(entries,false);
      page("Add to finished playlist?",()=>view(row));
      body.append(text("Starting fresh discards unsaved changes."),line(action("Start fresh",()=>append(entries,true)),action("Continue playlist",()=>append(entries,false),"c-primary")));
    },"c-primary");
    add.disabled=!entries?.length;
    body.append(line(add,action("Edit",()=>edit(row))));
    for(const [index,id] of row.value.ids.entries()){
      const e=bank.get(id);
      body.append(line(make("strong",(index+1)+". "+(e?title(e):"Unavailable")),text(e?kind(e):"Removed")));
      if(e?.playlist)body.append(text(e.definition.instructions||"Empty playlist"));
    }
    body.append(action("Delete collection",()=>confirm("Delete collection?","Your activities will stay in the library.","Delete",()=>{
      lib.remove("collection",row.id);collections();
    },()=>view(row)),"c-link"));
  }
  return {home,updates};
}
