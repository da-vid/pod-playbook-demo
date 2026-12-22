import {sourceFor} from "./engine/format-4.js?v=100";
import { revisionHistory } from "./drill-drafts.js?v=100";
import { guideLimits } from "./engine/format-3.js?v=100";

// Work against a detached draft. All edits still pass the same JSON preview gate.
export function bindCopy($,edit,change,apply,reset,personal) {
  const form=$("copy-fields");
  function field(host,object,key,title,required=false,limit) {
    const label=document.createElement("label"), input=document.createElement("textarea");
    input.value=object[key] ?? "";
    input.rows=Math.min(10,Math.max(1,Math.ceil(input.value.length/75)+1));
    if(limit) input.maxLength=limit;
    input.oninput=()=>{
      if(!required && !input.value.trim()) delete object[key];
      else object[key]=input.value;
    };
    label.append(title,input);
    host.append(label);
  }
  $("preview-copy").onclick=apply;
  $("reset-copy").onclick=reset;
  function fill(source) {
    const d=sourceFor(source);
    form.replaceChildren();
    form.disabled=false;
    form.oninput=()=>{
      const text=JSON.stringify(d,null,2);
      change(new TextEncoder().encode(text).length>65536 ? JSON.stringify(d) : text);
    };
    field(form,d,"name","Drill name",true);
    for(const [i,v] of [d,...d.practice?.variants ?? []].entries()) {
      const group=document.createElement("details"), title=document.createElement("summary");
      title.textContent=(i ? "Alternative "+i : "Main layout")+" · "+Object.keys(v.layout.positions).length+" pods";
      group.append(title);
      group.open=!i;
      if(!i || !d.training || v.instructions)field(group,v,"instructions","Short instructions",true);
      v.guide ??= {};
      for(const key of Object.keys(guideLimits)) field(group,v.guide,key,key[0].toUpperCase()+key.slice(1),false,guideLimits[key]);
      for(const s of v.scenarios ?? []) if(s.demo) {
        for(const [j,step] of s.steps.entries()) field(group,step,"caption",s.name+" · Step "+(j+1),true,380);
      }
      form.append(group);
    }
  }
  function history(entry) {
    const host=$("versions");
    host.replaceChildren();
    $("history").hidden=true;
    if(!entry.saved) return;
    try {
      for(const r of revisionHistory(personal,entry.revisionId)) {
        const button=document.createElement("button");
        button.textContent="Preview "+r.definition.name+" · "+new Date(r.savedAt).toLocaleString();
        button.onclick=()=>edit(r.definition);
        host.append(button);
      }
      $("history").hidden=!host.childElementCount;
    } catch { $("remove-status").textContent="Couldn’t read previous versions."; }
  }
  return {fill,history};
}
