import {reviewDrill,groupFindings,reviewPrompt} from "./drill-quality.js?v=72";
import { confirmDiscard } from "./coach-ui.js?v=66";
import { bindCopy } from "./coach-copy.js?v=61";
import { authorSession } from "./author-session.js?v=72";
import { exampleText, feedbackPrompt, portableJSON, promptAttachment, repairHint } from "./authoring.js?v=72";
import { cover } from "./coach-art.js?v=46";

const hints = {
  discover: ["Describe your players, space and goal", "Share the pods, equipment and space you have. Your AI will suggest a few games and work through a round with you.", "Two softball players, six floor pods, 12 × 10 ft. I want a competition that trains a quick first step."],
  direct: ["Describe your rules", "Include the setup, what players do, how they score and when the drill ends.", "Three pods, one player. Light a random target every two seconds. Score a point for each hit in 30 seconds."],
  remix: ["What would you change?", "The prompt includes the full drill. Your changes will be saved as a separate copy.", "Keep the layout and scoring. Give players another second to react."],
};

export function bindCoachAuthor({$,rows,connected,change,library,select,back,native=false}) {
  const session=authorSession();
  const download=$("download-prompt");
  const brief=$("brief"), reply=$("reply"), json=$("json");
  let guide, entry, generation=0;
  async function readGuide() {
    if (!guide) {
      const response=await fetch("drills/authoring.md?v=72");
      if (!response.ok) throw new Error("Couldn’t load the guide. Check the local server and retry.");
      guide=await response.text();
    }
    return guide;
  }

  function cancelCopy() {
    generation++;
    $("manual").hidden=true;
    $("copy-text").value="";
  }
  async function copy(target,makeText,message) {
    cancelCopy();
    const token=generation;
    let text;
    try { text=await makeText(); }
    catch (error) { if (generation===token) target.textContent=error.message; return; }
    if (generation!==token) return;
    try {
      await navigator.clipboard.writeText(text);
      if (generation===token) target.textContent=message;
    } catch {
      if (generation!==token) return;
      $("manual").hidden=false;
      $("copy-text").value=text;
      $("copy-text").focus();
      $("copy-text").select();
      target.textContent="Copy the selected text below.";
    }
  }

  function controls() {
    const state=session.state;
    $("discard").hidden=!session.pending;
    $("preview").disabled=!reply.value.trim();
    $("example").hidden=Boolean(reply.value.trim() || session.definition || state.intent==="remix");
    $("copy-prompt").disabled=!brief.value.trim() || (state.intent==="remix" && !session.remixSource(rows()));
    download.hidden=native || !guide || $("copy-prompt").disabled;
    $("retention").textContent=session.backedUp
      ? "Drafts stay in this tab until you save or discard them. Only paste information you want to share."
      : "Tab storage is unavailable. Save or copy your draft before reloading.";
  }
  function path() {
    const {intent}=session.state;
    const [label,hint,example]=hints[intent];
    for (const button of $("paths").children) button.setAttribute("aria-pressed",button.dataset.intent===intent);
    $("brief-label").textContent=label;
    $("guidance").textContent=session.state.replaces ? "Describe the changes. Preview them before saving this revision or a new copy." : hint;
    brief.placeholder=example;
    $("paths").hidden=intent==="remix";
    $("copy-status").textContent="Nothing is sent automatically.";
    cancelCopy();
    controls();
  }
  function resetCheck() {
    $("check").textContent="";
    $("repair").hidden=true;
    reply.removeAttribute("aria-invalid");
  }
  function compose() {
    const remix=session.state.intent==="remix";
    const source=session.remixSource(rows());
    brief.value=session.state.brief;
    reply.value=session.state.reply;
    $("author-back").textContent=session.definition ? "← Back to preview" : "← Drill library";
    $("author").querySelector("h1").textContent=session.definition ? "Revise with AI" : remix ? "Remix with AI" : "Create with AI";
    const intro=$("author").querySelector(".c-lede");
    if (!remix) intro.textContent="Use your own AI chat to design a drill. Try it here before you save it.";
    else if (!source) intro.textContent="This drill is unavailable. Open a drill in the library and choose Remix with AI.";
    else intro.textContent=session.definition ? "Revising your draft of "+source.name : "Starting from "+source.name;
    resetCheck();
    path();
    change("author");
    // Resolve the local guide before the user clicks the browser download link.
    // Copy still retries a failed fetch and reports the error.
    if(!native && !guide)void readGuide().then(controls).catch(()=>{});
  }
  function preview() {
    select({id:"draft",draft:true,category:"Draft preview",style:"Unsaved",definition:session.definition});
  }
  function open() {
    // Leaving an untouched remix must not change the next fresh Create action.
    if (!session.pending) session.clear();
    if (session.state.preview) preview();
    else compose();
  }
  async function discard() {
    if (session.pending && !await confirmDiscard()) return false;
    session.clear();
    return true;
  }
  async function remix(row) {
    if (!await discard()) return;
    session.update({intent:"remix",source:row.id});
    compose();
  }
  $("create").onclick=open;
  $("discard").onclick=async()=>{ if (await discard()) compose(); };
  $("discard-preview").onclick=async()=>{ if (await discard()) library(); };
  $("author-back").onclick=()=>{
    if (!session.definition) return library();
    session.back();
    if (!back("detail")) preview();
  };
  for (const button of $("paths").children) button.onclick=()=>{
    session.update({intent:button.dataset.intent});
    path();
  };
  brief.oninput=()=>{session.update({brief:brief.value});path();};
  reply.oninput=()=>{
    cancelCopy();
    session.update({reply:reply.value});
    resetCheck();
    controls();
  };
  const makePrompt=manual=>session.prompt(manual,rows(),connected());
  download.onclick=event=>{
    cancelCopy();
    try{
      const url=URL.createObjectURL(promptAttachment(makePrompt(guide)));
      download.href=url;
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      $("copy-status").textContent='Attach the file to your AI chat and say “Follow the attached guide and my drill request at the end.”';
    }catch(error){
      event.preventDefault();
      $("copy-status").textContent=error.message;
    }
  };
  $("copy-prompt").onclick=()=>copy($("copy-status"),async()=>makePrompt(await readGuide()),
    "Prompt copied. Paste it into your AI chat, then bring the finished drill back here.");
  $("feedback").onclick=()=>copy($("feedback-status"),
    async ()=>feedbackPrompt(await readGuide(),reply.value),
    "Feedback copied. Replace the reply with the corrected drill.");
  function checkReply() {
    try { session.accept(reply.value,rows()); }
    catch (error) {
      reply.setAttribute("aria-invalid","true");
      $("check").textContent=error.message.replace(/\.?$/, ". ")+repairHint(error.message);
      $("feedback-status").textContent="Includes the rejected reply. Remove private details before sharing.";
      $("repair").hidden=false;
      return;
    }
    preview();
  }
  $("preview").onclick=checkReply;
  $("example").onclick=async ()=>{
    const token=generation;
    try {
      const text=exampleText(await readGuide());
      if (token!==generation || $("example").hidden) return;
      reply.value=text;
      checkReply();
    } catch (error) { if (token===generation) $("check").textContent=error.message; }
  };

  async function edit(definition) {
    if(!await discard()) return;
    session.edit(definition,entry.revisionId);
    preview();
    $("copy-panel").open=true;
    $("copy-panel").scrollIntoView({block:"start"});
    $("copy-fields").querySelector("textarea").focus({preventScroll:true});
  }
  $("edit").onclick=()=>edit(entry.definition);
  const copyPanel=bindCopy($,edit,text=>{
    json.value=text;
    session.update({edits:text});
    pendingEdits();
  },()=>applyChanges(),()=>resetChanges());

  // Review only the last validated draft. Never block play, save or revision
  // when an advisory check cannot inspect a new language feature.
  function showReview(){
    $("quality").hidden=!entry.draft;
    $("copy-quality").hidden=true;
    $("copy-quality").onclick=null;
    $("quality-notes").replaceChildren();
    $("quality-copy-status").textContent="";
    if(!entry.draft)return;
    const {definition}=entry;
    try{
      const result=reviewDrill(definition),groups=groupFindings(result);
      const coverage=result.layouts===1 ? "1 layout" : result.layouts+" layouts";
      $("quality-summary").textContent="Checked "+coverage+" · "+(groups.length
        ? "Suggestions only. You can play or save as is."
        : "No issues flagged. Try a full turn in the simulator.");
      for(const group of groups){
        const note=document.createElement("article"),title=document.createElement("h3");
        note.className=group.level;
        title.textContent=group.title;
        note.append(title);
        for(const detail of group.details){
          const line=document.createElement("p");
          line.textContent=detail;
          note.append(line);
        }
        const suggestion=document.createElement("p"),where=document.createElement("small");
        suggestion.textContent=group.advice;
        where.textContent=[group.states.join(", "),...group.courts].filter(Boolean).join(" · ");
        note.append(suggestion,where);
        $("quality-notes").append(note);
      }
      if(!groups.length)return;
      $("copy-quality").hidden=false;
      $("copy-quality").onclick=()=>copy($("quality-copy-status"),
        async()=>reviewPrompt(await readGuide(),definition,result),
        "Review and full draft copied. Paste them into your AI chat, then preview the revised drill.");
    }catch{
      $("quality-summary").textContent="Review unavailable. You can still simulate and save this draft.";
    }
  }
  function resetJSON() {
    showReview();
    json.value=portableJSON(entry.definition);
    $("copy-error").textContent="";
    if(entry.draft) copyPanel.fill(entry.definition);
    $("preview-copy").disabled=$("reset-copy").disabled=true;
    $("save-as").disabled=false;
    $("apply").disabled=$("revert").disabled=true;
    $("export").disabled=false;
    $("json-status").textContent="";
    $("sim").disabled=$("save-draft").disabled=$("remix").disabled=false;
    $("real").disabled=Boolean($("blocker").textContent);
  }
  function detail(row) {
    entry=row;
    $("edit").hidden=!!row.draft;
    $("copy-panel").hidden=!row.draft;
    $("copy-panel").open=false;
    copyPanel.history(row);
    $("save-as").hidden=!row.draft || !session.state.replaces;
    $("save-draft").textContent=session.state.replaces ? "Save changes" : "Save to My drills";
    $("review").textContent=row.draft && session.state.review ?
      "Rules or setup changed. Review the instructions and demonstration captions for outdated details before sharing." : "";
    $("cover").hidden=$("save-draft").hidden=$("discard-preview").hidden=!row.draft;
    $("sim").classList.toggle("c-primary",Boolean(row.draft));
    $("real").classList.toggle("c-primary",!row.draft);
    $("remix").textContent=row.draft ? "Revise with AI" : "Remix with AI";
    $("advanced").hidden=!row.draft;
    $("advanced").open=false;
    json.readOnly=!row.draft;
    $("apply").hidden=$("revert").hidden=!row.draft;
    if (row.draft) $("cover").innerHTML=cover(row.definition);
    resetJSON();
    if (row.draft && session.state.edits!==null) {
      json.value=session.state.edits;
      $("advanced").open=true;
      $("copy-fields").disabled=true;
      pendingEdits();
    }
  }
  $("remix").onclick=()=>{
    if (!entry.draft) return remix(entry);
    session.revise();
    compose();
  };
  $("save-draft").onclick=()=>save(false);
  $("save-as").onclick=()=>save(true);
  function save(asNew) {
    let saved;
    try { saved=session.save(localStorage,asNew); }
    catch(error) { $("remove-status").textContent=error.message.includes("changed") ? error.message : "Couldn’t save here. Your draft is still open. Copy the JSON before leaving."; return; }
    const row={id:"saved-"+(saved.drillId ?? saved.id),revisionId:saved.id,savedAt:saved.savedAt,saved:true,
      definition:saved.definition,category:"My drill",style:new Date(saved.savedAt).toLocaleDateString()};
    select(row);
    $("remove-status").textContent="Saved to My drills in this browser.";
  };
  function pendingEdits() {
    cancelCopy();
    $("quality").hidden=true;
    $("copy-quality").onclick=null;
    $("apply").disabled=$("revert").disabled=false;
    $("preview-copy").disabled=$("reset-copy").disabled=false;
    $("save-as").disabled=true;
    $("export").disabled=$("sim").disabled=$("real").disabled=$("save-draft").disabled=$("remix").disabled=true;
    $("json-status").textContent="Preview your changes or reset them before playing.";
  }
  json.oninput=()=>{
    $("copy-fields").disabled=true;
    $("copy-error").textContent="Preview or reset the JSON changes before editing details.";
    session.update({edits:json.value});
    pendingEdits();
  };
  $("apply").onclick=applyChanges;
  function applyChanges() {
    try { session.applyEdits(); }
    catch (error) { $("copy-error").textContent=$("json-status").textContent=error.message.replace(/\.?$/, ". ")+repairHint(error.message); return; }
    preview();
  };
  $("revert").onclick=resetChanges;
  function resetChanges() {session.update({edits:null});resetJSON();}
  $("export").onclick=()=>copy($("json-status"),()=>portableJSON(entry.definition),"Drill JSON copied.");
  return {open,remix,detail,cancelCopy,compose,
    get hasPreview(){return Boolean(session.definition);},
    preview(){ session.back(); preview(); },
    get pending(){return session.pending;}};
}
