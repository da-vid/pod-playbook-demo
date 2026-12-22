import {cloudPanel} from "./cloud-panel.js";
import {savedRow} from "./library-navigation.js?v=100";
import {bundle,inspectFile,restoreFile,byteLimit} from "./library-files.js?v=100";
import {updatePlan,applyUpdates,undoUpdates,groupUpdates} from "./library-refresh.js?v=100";
import {button,make} from "./coach-ui.js?v=100";
import {expand,saveCollection} from "./library-collections.js?v=100";

const title=e=>e.preset?.name??e.definition.name;
const kind=e=>e.playlist?"Playlist":e.preset?"Preset":e.tool?"Game Tool":"Drill";
export function libraryTools({$,cloud,lib,shelf,lists,activity,editor,show,dismiss}){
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
  let before;
  function page(name,back=home){
    if(!panel.open)before=lib.all();
    $("about").hidden=true;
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
  function menu(entry){
    const row=savedRow(lib,entry);
    const leave=fn=>()=>dismiss("vault",fn);
    page(title(entry),null);
    body.append(action(entry.playlist?"Open playlist":"Quick setup",leave(()=>shelf.open(entry,true)),"c-primary"),
      action(activity.has(entry.id)?"Remove from Favorites":"Add to Favorites",()=>{
        activity.toggle(entry.id);
        panel.close();
      }));
    body.append(action("Add to collection",()=>collect(entry)));
    if(!entry.tool && !entry.playlist && !entry.preset){
      if(entry.saved)body.append(action("Edit drill",leave(()=>editor.edit(entry.definition,entry.revisionId))));
      body.append(action("Remix with AI",leave(()=>editor.remix(entry))));
    }
    if(row){
      body.append(action("Export a copy",()=>confirm("Export "+caption(row)+"?",
        "Participant fields and history are excluded. Check names and descriptions before sharing.",
        "Export",()=>download(row),()=>menu(entry))));
      if(row.history.length)body.append(action("Version history",()=>versions(row,()=>menu(entry))));
      if(entry.saved)body.append(action("Remove drill",()=>confirm("Remove "+title(entry)+"?",
        "Recover the drill in Recently Deleted for 30 days.","Remove",()=>{
          lib.remove("drill",row.id);
          panel.close();
        },()=>menu(entry))));
    }
  }
  function home(){
    page("Settings",null);
    body.append(document.querySelector(".pod-kit .pod-brightness").cloneNode(true));
    $("about").hidden=false;
    const link=(name,hint,fn)=>{
      const el=action("",fn,"lib-link");
      el.append(make("strong",name),make("small",hint));
      body.append(el);
    };
    lib.prune();
    if(account)link("Account",account.label(),()=>account.open());
    link("Drill updates","Review saved setups or undo the last update.",()=>updates(home));
    link("Backup & transfer","Save a private backup or import a file.",files);
    link("Recently Deleted","Recover removed items for 30 days.",trash);
  }
  const when=r=>new Date(r.time).toLocaleString();
  const caption=r=>r.kind==="draft"?editor.draftName(r):r.value.name??r.value.definition?.name??r.id;
  function description(r){
    const v=r.value;
    if(r.kind==="draft")return (v.brief || v.reply || v.text).slice(0,240);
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
      action("Save private backup",()=>download(),"c-primary"),input,action("Import a file",()=>input.click()));
  }
  function badge(review=false,plan=updatePlan(lib,shelf.rows)){
    const previous=lib.get("device","reviewed-updates")?.value??[];
    const {groups,seen,unread}=groupUpdates(plan,previous);
    if(review && unread)lib.put("device","reviewed-updates",seen);
    const count=review?0:unread;
    const bell=$("bell");
    bell.hidden=!count;
    bell.title=count?count+" new drill "+(count===1?"update":"updates"):"Drill updates";
    bell.setAttribute("aria-label",bell.title);
    return groups;
  }
  function updates(back=null){
    page("Drill updates",back);
    const plan=updatePlan(lib,shelf.rows),choices=plan.filter(c=>!c.reason);
    const groups=badge(true,plan);
    const problems=plan.length-choices.length;
    body.append(text(plan.length?[choices.length && choices.length+" ready to update",problems && problems+" to check"].filter(Boolean).join(" · ")+". Your working playlist stays as it is.":"No changes to review."));
    const selected=new Set(choices);
    const apply=action("Update all compatible",()=>{
      applyUpdates(lib,[...selected]);
      updates(back);
      note.textContent="Updated "+selected.size+" entries.";
    },"c-primary");
    if(choices.length)body.append(apply);
    const last=[...lib.list("preset"),...lib.list("playlist")].filter(r=>r.group).sort((a,b)=>b.time-a.time)[0];
    if(last){
      const n=lib.all().filter(r=>r.group===last.group).length;
      body.append(action("Undo last update · "+n+" saved "+(n===1?"item":"items"),()=>confirm("Undo update?",when(last)+". Only items unchanged since that update will revert.","Undo",()=>{
        undoUpdates(lib,last.group);updates(back);
      },()=>updates(back))));
    }
    for(const {next,changes} of groups){
      const details=make("details");
      const needsCheck=changes.some(c=>c.reason);
      const count=changes.length;
      details.open=needsCheck;
      details.append(make("summary",next.name+" · "+count+(count===1?" setup":" setups")+(needsCheck?" · Check setup":"")));
      for(const c of changes)choice(details,c);
      body.append(details);
    }
    function choice(details,c){
      const title=c.row.value.name+(c.index===null?" · preset":" · #"+(c.index+1));
      const label=c.from===c.next.name?"":"Was "+c.from;
      if(c.reason){details.append(line(make("strong",title),text(c.reason)));return;}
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
  }
  function versions(r,back){
    page(caption(r),back);
    body.append(text("Restoring makes a new version. The current practice stays as it is."));
    for(const old of [r,...r.history]){
      if(!old.value || old.deleted)continue;
      const header=line(make("strong",(old===r?"Current · ":"")+when(old)));
      if(old!==r)header.append(action("Restore",()=>confirm("Restore "+caption(old)+"?",description(old),"Restore",()=>{
        const restored=lib.restore(old);
        versions(restored,()=>panel.close());
      },()=>versions(r,back))));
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
  panel.addEventListener("close",()=>{
    body.replaceChildren();
    const current=lib.all();
    if(current.length===before?.length && current.every((row,i)=>row===before[i]))return;
    if(!$("playlists").hidden)lists.refresh();
    else if(!$("library").hidden)void shelf.load();
  });
  function drafts(){
    page("Drafts",null);
    const rows=lib.list("draft");
    if(!rows.length)body.append(text("Work in progress will appear here as you create a drill."));
    for(const row of rows){
      const resume=copy=>dismiss("vault",()=>editor.resumeDraft(row.id,copy));
      const link=line(action(editor.draftName(row),()=>resume(false),"lib-link"),action("Duplicate",()=>resume(true)));
      if(row.history.length)link.append(action("Version history",()=>versions(row,drafts)));
      body.append(link);
    }
    body.append(action("Create with AI",()=>dismiss("vault",editor.open),"c-primary"));
  }
  function sourcePresets(item,playlistId,active){
    const control=$("source-presets");
    const matches=playlistId || item.draft ? [] : shelf.activities().filter(e=>e.preset?.source===item.id);
    control.hidden=!matches.length;
    if(!matches.length)return;
    control.textContent=active?"Preset · "+active.name:"Saved presets · "+matches.length;
    control.onclick=()=>{
      page("Saved presets",null);
      for(const entry of matches)body.append(action(title(entry),()=>dismiss("vault",()=>shelf.open(entry)),"lib-link"));
    };
  }
  function collect(entry){
    page("Add to collection",()=>menu(entry));
    for(const row of lib.list("collection")){
      const {ids,name}=row.value,added=ids.includes(entry.id);
      const pick=action(name+(added?" ✓":""),()=>{
        saveCollection(lib,row.id,name,[...ids,entry.id]);
        panel.close();
      });
      pick.disabled=added;
      body.append(pick);
    }
    body.append(action("＋ New collection",()=>edit(null,entry),"c-primary"));
  }
  function collections(){
    page("Collections",null);
    body.append(action("＋ New collection",()=>edit(),"c-primary"));
    const groups=lib.list("collection");
    if(!groups.length)body.append(text("Keep drills, presets and playlists together. An activity can belong to more than one collection."));
    for(const row of groups){
      const pick=action("",()=>view(row),"lib-link");
      pick.append(make("strong",row.value.name),make("small",row.value.ids.length+" items"));
      body.append(pick);
    }
  }
  function edit(row,initial){
    page(row?"Edit collection":"New collection",initial?()=>collect(initial):collections);
    const name=make("input"),search=make("input"),chosen=make("div"),options=make("div");
    name.placeholder="Collection name";name.maxLength=60;name.value=row?.value.name??"";
    search.type="search";search.placeholder="Find drills, presets or playlists";
    for(const field of [name,search])field.setAttribute("aria-label",field.placeholder);
    const ids=initial?[initial.id]:[...row?.value.ids??[]],entries=shelf.activities();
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
      if(initial)panel.close();else collections();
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
      const label=(index+1)+". "+(e?title(e):"Unavailable");
      body.append(line(e?action(label,()=>dismiss("vault",()=>shelf.open(e))):make("strong",label),text(e?kind(e):"Removed")));
      if(e?.playlist)body.append(text(e.definition.instructions||"Empty playlist"));
    }
    body.append(action("Delete collection",()=>confirm("Delete collection?","Your activities will stay in the library.","Delete",()=>{
      lib.remove("collection",row.id);collections();
    },()=>view(row)),"c-link"));
  }
  const account=cloud && cloudPanel({cloud,lib,$,page,action,line,body,text,note,home,confirm});
  return {syncStatus:account?.update,home,updates,badge,collections,menu,view,drafts,sourcePresets};
}
