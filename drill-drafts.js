import { layouts } from "./engine/practice.js?v=100";
import { runScenarios } from "./engine/scenarios.js?v=100";
import { lightColor } from "./engine/visual-cues.js?v=79";
import { validateDefinition } from "./engine/definition.js?v=100";

import {prepare,sourceFor,parseSource} from "./engine/format-4.js?v=100";
import {sourceIssues,repairError} from "./engine/source-diagnostics.js?v=100";
const prefix = "pod-playbook.revision.v3.";

function validated(d) {
  if (d?.version !== 3) throw new Error("version: Paste a Format 4 drill here.");
  return validateDefinition(d);
}

export function parseDraft(text) {
  if (new TextEncoder().encode(text).length > 65536) throw new Error("Shorten the JSON to 64 KiB or less.");
  const fenced = text.trim().match(/^```(?:json)?\s*\n([\s\S]*)\n\s*```$/i);
  if (fenced) text = fenced[1];
  const definition=parseSource(text);
  try{return checked(definition);}
  catch(error){
    if(definition?.version!==4)throw error;
    const problems=sourceIssues(definition);
    if(!problems.length)throw error;
    // Avoid reporting the same field twice. Keep unrelated engine errors
    // (e.g. a bad expression) alongside the structural problems.
    const original=(error.issues??[error.message]).filter(message=>{
      const path=message.replace(/(scenarios\[\d+\]) \(.*?\): settings\./,"$1.settings.")
        .split(":")[0].replace(/^drill\./,"");
      return !problems.some(m=>m.startsWith(path+":") || m.startsWith(path+".") ||
        m.startsWith(path+"[") || path.startsWith(m.split(":")[0]+"."));
    });
    problems.unshift(...original);
    throw problems.length===1 ? new Error(problems[0]) : repairError(problems);
  }
}

function checked(definition) {
  if(definition?.version===4)definition=prepare(definition);
  validated(definition);
  const failures=[];
  for(const [i,layout] of layouts(definition).entries()){
    const prefix=i ? "practice.variants["+(i-1)+"]." : "";
    runScenarios(layout,{onFailure:message=>failures.push(prefix+message)});
  }
  if(failures.length===1)throw new Error(failures[0]);
  if(failures.length)throw repairError(failures);
  return definition;
}

export function saveRevision(storage, definition, parent = null, replaces = null) {
  const revision = { id: crypto.randomUUID(), parent, savedAt: Date.now(), definition: checked(definition) };
  if (replaces) {
    const prior=readRevisions(storage).find(r=>r.id===replaces);
    if (!prior) throw new Error("This drill changed in another tab. Save as new to keep your edits.");
    revision.replaces=replaces;
    revision.drillId=prior.drillId ?? prior.id;
  }
  if(storage.put){
    storage.put("drill","saved-"+(revision.drillId??revision.id),{...revision,definition:sourceFor(revision.definition)});
    return revision;
  }
  storage.setItem(prefix + revision.id, JSON.stringify({...revision,definition:sourceFor(revision.definition)}));
  return revision;
}

export function setRemoved(storage, id, removed) {
  if(storage.put){
    const row=storage.all().find(r=>r.kind==="drill" && r.value?.id===id);
    if(!row)throw Error("Saved drill unavailable.");
    if(removed)storage.remove("drill",row.id);
    else if(row.deleted)storage.restore(row);
    return;
  }
  const key = prefix + id;
  const revision = JSON.parse(storage.getItem(key));
  if (!revision || typeof id !== "string" || revision.id !== id || !Number.isSafeInteger(revision.savedAt)) {
    throw new Error("Saved drill unavailable.");
  }
  checked(revision.definition);
  if (removed) revision.removed = true;
  else delete revision.removed;
  storage.setItem(key, JSON.stringify(revision));
}

function allRevisions(storage) {
  const saved = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const revision = JSON.parse(storage.getItem(key));
      if (typeof revision.id !== "string" || key !== prefix + revision.id || !Number.isSafeInteger(revision.savedAt)) continue;
      revision.definition=checked(revision.definition);
      saved.push(revision);
    } catch {
      // A damaged or newer entry must not block other local drills.
    }
  }
  return saved.sort((a, b) => b.savedAt - a.savedAt);
}

// A remix has a parent. Only an explicit update supersedes its previous card.
export function readRevisions(storage, { removed=false }={}) {
  if(storage.list)return storage.all().filter(r=>r.kind==="drill" && !!r.deleted===removed && r.value)
    .flatMap(r=>{try{return [{...r.value,definition:checked(structuredClone(r.value.definition))}];}catch{return [];}})
    .sort((a,b)=>b.savedAt-a.savedAt);
  const all=allRevisions(storage);
  const replaced=new Set(all.map(r=>r.replaces));
  return all.filter(r=>!replaced.has(r.id) && (r.removed===true)===removed);
}

export function revisionHistory(storage,id) {
  if(storage.list){
    const row=storage.list("drill").find(r=>r.value.id===id);
    return (row?.history??[]).filter(r=>!r.deleted).map(r=>({...r.value,definition:checked(structuredClone(r.value.definition))}));
  }
  const records=new Map(allRevisions(storage).map(r=>[r.id,r]));
  const history=[];
  while(records.has(id)) {
    const prior=records.get(id).replaces;
    records.delete(id);
    if(!records.has(prior)) break;
    history.push(records.get(prior));
    id=prior;
  }
  return history;
}

export function describeState(state, colors, settings) {
  if (!state.after && !state.on[0].record) return {
    cues: [{ color: lightColor(state.lights[0].color, colors), label: "Reset", points: 0 }],
    pace: "Tap the lit pod to continue", timeout: null,
  };
  const cues = state.draw ? [...state.lights, null].map(light => {
    const rule = state.on.find(r => !r.when || r.when.eq[1] === light?.pods);
    return { color: lightColor(light?.color, colors) ?? null, points: rule ? rule.points ?? 0 : null,
      label: !light ? "Dark" : rule?.record === "hit" ? "Hit" : "Decoy" };
  }) : [];
  if(!state.after)return {cues,pace:"Hold until tapped",timeout:null};
  const timer = state.after[0];
  const setting=typeof timer.ms==="string" && timer.ms.startsWith("$settings.") ? settings?.[timer.ms.slice("$settings.".length)] : null;
  const ms = setting ? setting.default : timer.ms;
  if (typeof ms?.if?.[0]==="string") {
    const [option,on,off]=ms.if;
    const branch=value=>describeState({...state,after:[{...timer,ms:value}]},colors);
    const usual=branch(off);
    return {...usual,pace:usual.pace+" · "+option.slice("$settings.".length)+" on: "+branch(on).pace};
  }
  const time=value=>(typeof value==="number" ? value : settings[value.slice(10)].default)/1000;
  const seconds = ms.range ? ms.range.map(n => n/1000).join("–") : ms/1000;
  if (!state.draw) return { cues: [], pace: `Get set for ${seconds} s`, timeout: null };
  const pace = setting ? setting.label+" · "+seconds+" s by default" : typeof ms === "number" || ms.range ? `${seconds} s per cue`
    : `${time(ms.if[2])} s → ${time(ms.if[1])} s after ${ms.if[0].gte[1]} straight hits`;
  return { cues, pace, timeout: timer.points ?? 0 };
}
