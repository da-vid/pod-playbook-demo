import { parseDraft, saveRevision } from "./drill-drafts.js?v=100";
import { authorPrompt, portableJSON } from "./authoring.js?v=100";

const key = "pod-playbook.author.v1";
const empty = () => ({intent:"discover", source:"", brief:"", reply:"", text:"", edits:null, parent:null, replaces:null, review:false, preview:false});

// Keep incomplete replies away from the only definition that can play or save.
export function authorSession(storage) {
  let state=empty(), definition=null, backedUp=true;
  try {
    storage ??= globalThis.sessionStorage;
    const saved=JSON.parse(storage.getItem(key) ?? "null");
    if (saved && ["discover","direct","remix"].includes(saved.intent)
      && ["source","brief","reply","text"].every(k=>typeof saved[k]==="string")
      && (saved.parent===null || typeof saved.parent==="string")) {
      definition=saved.text ? parseDraft(saved.text) : null;
      state={...saved,preview:Boolean(definition && saved.preview),
        edits:definition && typeof saved.edits==="string" ? saved.edits : null};
    }
  } catch { /* A damaged draft must not prevent a fresh start. */ }

  function update(patch) {
    state={...state,...patch};
    try {
      storage.setItem(key,JSON.stringify(state));
      backedUp=true;
    } catch { backedUp=false; }
  }
  function clear() {
    state=empty();
    definition=null;
    try { storage.removeItem(key); } catch { backedUp=false; }
  }
  function remixSource(rows) {
    if (state.intent!=="remix") return null;
    return state.source==="draft" ? definition : state.original ? parseDraft(state.original) : rows.find(r=>r.id===state.source)?.definition ?? null;
  }
  function rules({name,guide,instructions,illustration,tags,scenarios,practice,...rest}) {
    return JSON.stringify({...rest,practice:practice && {...practice,variants:practice.variants?.map(rules)}});
  }
  function applyEdits() {
    const next=parseDraft(state.edits);
    const review=!!state.review || rules(next)!==rules(definition);
    definition=next;
    update({text:portableJSON(next),edits:null,review});
  }
  return {
    get state() { return state; },
    get definition() { return definition; },
    get backedUp() { return backedUp; },
    get pending() { return Boolean(definition || state.brief || state.reply); },
    update, clear, applyEdits, remixSource,
    edit(source,revisionId=null) {
      const text=portableJSON(source);
      definition=parseDraft(text);
      update({...empty(),intent:"remix",source:"draft",text,preview:true,parent:revisionId,replaces:revisionId});
    },
    prompt(guide,rows,connected) {
      return authorPrompt(guide,state.brief,remixSource(rows),{intent:state.intent,connected});
    },
    accept(text,rows=[]) {
      const next=parseDraft(text);
      const source=rows.find(r=>r.id===state.source);
      const parent=state.intent!=="remix" ? null : state.source==="draft" ? state.parent : state.originRevision ?? source?.revisionId ?? null;
      const review=!!state.review || !!definition && rules(next)!==rules(definition);
      definition=next;
      update({error:null,request:state.request||state.brief,text:portableJSON(next),review,preview:true,edits:null,reply:"",parent,brief:"",source:"draft",intent:"remix"});
    },
    revise() {
      if (definition) update({preview:false,intent:"remix",source:"draft"});
    },
    back() {
      if (definition) update({preview:true});
    },
    save(library,asNew=false) {
      if (!definition || !state.preview || state.edits!==null) throw new Error("Preview a valid drill first.");
      const saved=saveRevision(library,definition,state.parent,asNew ? null : state.replaces);
      clear();
      return saved;
    },
  };
}
