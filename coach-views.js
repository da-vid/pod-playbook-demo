import {visibleSetting,patterns} from "./engine/setting-options.js";
import {make,button,rolesOf,countText,paceControl} from "./coach-ui.js?v=100";
import {hardwareBlocker,placementColors} from "./pod-run.js?v=100";
import {clockControl,timingControl} from "./coach-setup.js?v=100";
import {practiceSummary} from "./coach-practice.js?v=100";
import {showTags} from "./library-filters.js?v=100";
import {annotate,guideSections,liveMap} from "./playbook-map.js?v=100";
import {toolCover} from "./coach-art.js?v=100";

export function drawCourt($,host,d,{story,usingKit,assigned,plan,simulatedFlash,live,tap}){
  const {positions,width,depth}=d.layout;
  const floor=make("div",undefined,"c-floor");
  const controls=live ? liveMap(d.layout) : null;
  if (controls?.minHeight) floor.style.setProperty("--control-height",controls.minHeight+"px");
  const nodes=new Map();
  const detail=host===$("detail-map");
  const colors=usingKit && !live && !detail ? placementColors(d) : null;
  for (const role of rolesOf(d)) {
    const [x,y]=positions[role];
    const physicalName=!detail && usingKit && assigned?.[role];
    const preview = !detail && simulatedFlash && (physicalName===simulatedFlash || plan?.replacements[role]===simulatedFlash);
    const caption=preview ? simulatedFlash : physicalName || role;
    const pad = live ? button(caption,()=>tap?.(role),"c-puck")
      : make("span",caption,"c-puck");
    const [left,top]=live ? controls.positions[role] : [x/width,y/depth];
    pad.style.left=left*100+"%";
    pad.style.top=top*100+"%";
    pad.title=role+" · "+x+", "+y+" ft";
    pad.style.setProperty("--lit",colors?.get(role) ?? "#75938b");
    if (preview) pad.classList.add("flash");
    if (!live && !detail && simulatedFlash && !preview) pad.style.setProperty("--lit","#415953");
    if (caption!==role) pad.append(make("small",role));
    nodes.set(role,pad);
    floor.append(pad);
  }
  const field=make("div",undefined,"c-field");
  field.style.setProperty("--ratio",Math.max(1.35,Math.min(2,width/depth)));
  field.append(floor);
  const area=width+" × "+depth+" ft";
  const fixed=d.layout.spacing==="fixed";
  if(detail){
    field.append(make("p",(fixed?"Required area · ":"Suggested area · ")+area,"c-diagram-note"));
    host.replaceChildren(field,$("story"));
  }else{
    const caption=live ? (!tap ? "Live pod positions" : "Tap the pods on screen") :
      [area,countText(nodes.size),fixed ? "Fixed spacing" : "Suggested spacing",usingKit && "Placement colors"].filter(Boolean).join(" · ");
    host.replaceChildren(field,make("p",caption,"c-map-label"));
  }
  if (!live) {
    const markers=annotate(host,floor,d.layout);
    if (detail) story.bind(d,{nodes,markers});
  }
  return nodes;
}
function renderGuide($,d) {
  const guide=d.guide ?? {};
  $("instructions").textContent=d.instructions || guide.overview || guide.objective;
  $("rules").textContent=!guide.scoring && guide.overview!==d.instructions ? guide.overview ?? "" : "";
  $("starting").textContent=guide.setup ?? "";
  $("placement").hidden=!guide.setup;
  $("scoring").hidden=!guide.scoring;
  $("scoring").querySelector("p").textContent=guide.scoring ?? "";
  $("guide-title").textContent="Coach guide · "+d.name;
  const notes=guideSections(d);
  if (guide.overview) notes.unshift({title:"How to play",text:guide.overview});
  $("notes").replaceChildren(...notes.flatMap(({title,text})=>[make("h3",title),make("p",text)]));
  $("guide").hidden=!notes.length;
}

export function showDrillDetails($,base,d){
  $("detail").classList.remove("c-tool-detail");
  $("drill-visual").hidden=$("detail-options").hidden=false;
  $("name").textContent=d.name;
  showTags($("tags"),d.tags);
  $("needs").textContent=practiceSummary(base).join(" · ");
  renderGuide($,d);
  $("blocker").textContent=hardwareBlocker(d) ?? "";
}

export function showToolDetails($,item){
  $("detail").classList.add("c-tool-detail");
  $("drill-visual").hidden=$("detail-options").hidden=true;
  $("cover").innerHTML=toolCover(item.tool);
  $("cover").dataset.kind=item.tool;
  $("cover").className="c-custom-art";
  $("cover").hidden=false;
  $("name").textContent=item.definition.name;
  $("needs").textContent="1–12 participants · Pods optional";
  $("instructions").textContent=item.definition.instructions;
  $("blocker").textContent="";
  $("real").disabled=false;
  $("discard-preview").hidden=true;
  $("details").textContent="← Game details";
}

export function renderRoles($,d,plan,busy,flashPod,replace){
  const titleCase = s => s[0].toUpperCase()+s.slice(1);
  const colors=placementColors(d);
  $("roles").replaceChildren(...rolesOf(d).map(role=>{
    const row=make("div",undefined,"c-role");
    const label=plan.assigned[role], spare=plan.replacements[role];
    const offline=plan.missing.includes(role);
    row.classList.toggle("offline",offline);
    const dot=make("i");
    dot.style.background=colors.get(role);
    if (offline) {
      row.append(dot,make("strong",titleCase(role)),make("span",label ? "Pod "+label+" offline" : "Unassigned"));
    }
    const flashId=spare ?? (!offline && label);
    if (flashId) {
      const flash=button("Flash "+flashId,()=>flashPod(flashId),"c-link");
      if (!offline) {
        // The map already labels each spot. Only show a second ID when it differs.
        if (role!==label) flash.prepend(make("strong",titleCase(role)+" →"));
        flash.prepend(dot);
      }
      flash.disabled=busy;
      row.append(flash);
    }
    if (spare) {
      const confirm=button("Use "+spare,()=>replace(role,spare));
      confirm.disabled=busy;
      row.append(confirm);
    }
    return row;
  }));
}

// Inputs write through to this setup's settings. Selection, placement and
// starting a session remain coach actions.
export function renderSettings($,base,practice,settings,setupStatus){
  const specs=()=>practice.plan.definition.settings ?? {};
  // Keep the direct movement interval beside pod count during setup.
  // Pace-managed and linked pitch settings stay with their other controls.
  function intervalControl() {
    const spec=specs().moveMs;
    if(!base.practice || spec?.unit!=="ms" || spec.pace || spec.intervals || spec.addedTo) return;
    const timing=timingControl(spec,settings.moveMs);
    timing.refresh(settings);
    $("interval").replaceChildren(timing.group);
    return timing;
  }
  $("settings").replaceChildren();
  $("interval").replaceChildren();
  if (practice.plan.session || Object.keys(specs()).length) {
    const quick=base.training?.type==="quick", tracked=quick && practice.plan.groups.length>1;
    if(tracked && settings.goalType==="continuous")settings.goalType="time";
    const title=make("h2","Drill settings");
    $("settings").append(title);
    const advanced=make("details",undefined,"q-options");
    if(quick)advanced.append(make("summary","Timing, colors & challenge"));
    const timings=[], paced=new Map(), conditional=new Map();
    const byMode=new Map(), grading=practice.plan.definition.match.grading;
    function showRelevant(){
      if(quick)title.textContent=patterns[settings.mode]+" settings";
      for(const [key,group] of byMode){
        const spec=specs()[key];
        if(spec.when || quick){
          group.hidden=!visibleSetting(spec,settings) || (quick && settings.goalType==="continuous" &&
            ["cycles","restSeconds","restart","restartSeconds"].includes(key));
          if(group.hidden && !group.querySelector("input:invalid"))continue;
          if(group.hidden){
            settings[key]=spec.default;
            group.querySelector("input:invalid").value=spec.default;
          }
        }
      }
      if(grading)for(const [key,group] of byMode){
        if(!grading.scoredOnly?.includes(key) && !grading.practiceOnly?.includes(key))continue;
        const hide=settings[grading.enabled.slice(10)] ? grading.practiceOnly : grading.scoredOnly;
        group.hidden=hide?.includes(key)??false;
        const input=group.querySelector("input");
        if(group.hidden && input && !input.validity.valid)input.value=settings[key]=specs()[key].default;
      }
      const gate=practice.plan.definition.match.deadlines;
      if(gate)for(const node of paceNodes)node.hidden=!settings[gate.slice(10)];
      for(const [key,{group,input}] of conditional){
        group.hidden=key==="count" ? settings.timed : key==="seconds" ? !settings.timed :
          key==="lives" ? settings.stay : settings.manual;
        if(group.hidden && !input.validity.valid)input.value=settings[key]=specs()[key].default;
      }
    }
    function updateSetting(key,value) {
      settings[key]=value;
      if(quick){
        const other=settings.mode==="focus"?"avoidColor":settings.mode==="homeBase"?"homeColor":null;
        if(other && settings[other]===settings.targetColor){
          const adjust=key===other?"targetColor":other;
          settings[adjust]=specs()[adjust].options.find(o=>o.value!==settings[other]).value;
          byMode.get(adjust).querySelector("select").value=settings[adjust];
        }
      }
      syncLimits();
      showRelevant();
      for (const timing of timings) timing.refresh(settings);
      setupStatus();
    }
    const course=practice.plan.definition.match.repSet;
    const modeKey=course?.fixed.slice("$settings.".length);
    const limits=new Map();
    const {session,definition}=practice.plan;
    const countKey=course?.count.slice(10) ?? definition.match.station?.count;
    const clockKey=typeof definition.match.durationSeconds==="string" && definition.match.durationSeconds.slice(10);
    let customClock;
    function syncLimits(){
      if(!session)return;
      if(modeKey)settings[modeKey]=session.mode==="reps";
      for(const [key,{group,input}] of limits){
        group.hidden=session.mode!==(key===countKey?"reps":"time");
        if(group.hidden && !input.validity.valid)input.value=settings[key]=specs()[key].default;
      }
      if(customClock)customClock.hidden=session.mode!=="time";
      if(clockKey)session.seconds=settings[clockKey];
    }
    if(session){
      const row=make("label",undefined,"c-setting"),select=make("select");
      if(!session.tracked)select.add(new Option("Continuous","continuous"));
      if(countKey)select.add(new Option(course?.accuracy?"Attempts":"Reps","reps"));
      select.add(new Option("Time","time"));
      select.value=session.mode;
      row.append(make("span","Session length"),select);
      $("settings").append(row);
      if(practice.plan.startPod && !definition.match.station.ready && !session.tracked){
        const row=make("label",undefined,"c-setting"), arm=make("input");
        arm.type="checkbox";arm.checked=session.arm;
        arm.onchange=()=>{session.arm=arm.checked;setupStatus();};
        row.append(make("span","Tap blue "+practice.plan.startPod+" to start"),arm);
        $("settings").append(row);
      }
      if(!clockKey){
        const field=make("label",undefined,"c-setting"),input=make("input");
        const spec={label:"Time",min:1,max:3600};
        Object.assign(input,{type:"number",min:1,max:3600,required:true,value:session.seconds});
        input.oninput=()=>{session.seconds=input.valueAsNumber;setupStatus();};
        field.append(make("span","Time (seconds)"),input);
        customClock=clockControl(field,input,spec);
        $("settings").append(customClock);
      }
      select.onchange=()=>{session.mode=select.value;syncLimits();setupStatus();};
    }else if(course){
      const row=make("label",undefined,"c-setting");
      const format=make("select");
      format.append(new Option(course.accuracy?"Fixed attempts · Accuracy first":"Fixed reps · Lowest average wins","fixed"),
        new Option("Timed · Most completed reps","timed"));
      format.value=settings[modeKey] ? "fixed" : "timed";
      row.append(make("span","Format"),format);
      $("settings").append(row);
      format.onchange=()=>{
        for(const [key,{group,input}] of limits){
          group.hidden=(course.count==="$settings."+key)!==(format.value==="fixed");
          // Don't let a cleared field in the inactive format block Start.
          if(group.hidden && !input.validity.valid){
            input.value=specs()[key].default;
            input.dispatchEvent(new Event("input"));
          }
        }
        updateSetting(modeKey,format.value==="fixed");
      };
    }
    for (const [key,spec] of Object.entries(specs())) {
      if(key===practice.plan.group?.setting || key===modeKey)continue;
      const host=quick && ["targetColor","avoidColor","homeColor","challenge","delayMs","timeoutMs"].includes(key)?advanced:$("settings");
      if(spec.type==="choice"){
        const row=make("label",undefined,"c-setting");
        const select=make("select");
        for(const o of spec.options){
          if(key==="goalType" && tracked && o.value==="continuous")continue;
          select.add(new Option(o.label,o.value));
        }
        select.value=settings[key];
        select.onchange=()=>updateSetting(key,select.value);
        row.append(make("span",spec.label),select);
        byMode.set(key,row);
        host.append(row);
        continue;
      }
      if(practice.plan.definition.training?.score==="series" && key==="bestOf"){
        const row=make("label",undefined,"c-setting"),select=make("select");
        for(let n=spec.min;n<=spec.max;n+=2)select.add(new Option(n+" · "+((n+1)/2)+" to clinch",n));
        select.value=settings[key];
        select.onchange=()=>updateSetting(key,Number(select.value));
        row.append(make("span",spec.label),select);
        $("settings").append(row);
        continue;
      }
      if (spec.unit==="ms") {
        const direct=key==="moveMs" && intervalControl();
        const help=quick && key==="delayMs" ? {zeroLabel:"None",hint:"After the feedback flash, the pods stay dark for this long."}
          : quick && key==="timeoutMs" ? {zeroLabel:"Unlimited",hint:"The timer starts when the target lights up."} : undefined;
        const timing=direct || timingControl(spec,settings[key],help);
        timing.input.oninput=()=>{
          if(quick && key==="timeoutMs" && timing.input.valueAsNumber<500)
            timing.input.value=timing.input.valueAsNumber>settings[key]?500:0;
          updateSetting(key,timing.input.valueAsNumber/(spec.intervals ?? 1));
        };
        timing.refresh(settings);
        timings.push(timing);
        byMode.set(key,timing.group);
        if(practice.plan.definition.training && key==="resetMs")conditional.set(key,timing);
        if(spec.pace)paced.set(key,timing);
        else if(!direct) host.append(timing.group);
        continue;
      }
      const row=make("label",undefined,"c-setting");
      const input=make("input");
      if(spec.type==="text"){
        input.type="text";input.maxLength=60;input.value=settings[key];
      }else if (spec.type==="boolean") {
        input.type="checkbox";
        input.checked=settings[key];
      } else {
        const max=quick && key==="distractors"?practice.plan.definition.lanes[0].pods.length-1:spec.max;
        if(max!==spec.max)settings[key]=Math.min(settings[key],max);
        Object.assign(input,{type:"number",min:spec.min,max,step:1,required:true,value:settings[key]});
        input.inputMode="numeric";
      }
      row.append(make("span",spec.label+(spec.type==="integer" ? " ("+spec.min+"–"+input.max+(spec.unit ? " "+spec.unit : "")+")" : "")),input);
      input.oninput=()=>updateSetting(key,input.type==="checkbox" ? input.checked : input.type==="text" ? input.value : input.valueAsNumber);
      const tool=practice.plan.definition.training;
      const clock=practice.plan.definition.match?.durationSeconds==="$settings."+key || (tool && key==="seconds");
      const group=clock || spec.unit==="s" ? clockControl(row,input,spec,clock) : row;
      byMode.set(key,group);
      if((tool?.type==="count" && ["count","seconds"].includes(key)) || (tool?.type==="pace" && key==="lives"))
        conditional.set(key,{group,input});
      if((course || session) && (clock || key===countKey)){
        group.hidden=clock===settings[modeKey];
        limits.set(key,{input,group});
      }
      if(spec.pace)paced.set(key,{input,group});
      else host.append(group);
    }
    if(quick){
      const reset=make("button","Reset pattern settings","c-link");
      reset.type="button";
      reset.onclick=()=>{
        for(const [key,s] of Object.entries(specs()))if(key!=="mode")settings[key]=s.default;
        renderSettings($,base,practice,settings,setupStatus);
        setupStatus();
        $("settings").querySelector("select").focus();
      };
      advanced.append(reset);
      $("settings").append(advanced);
    }
    const paceNodes=paceControl(specs(),settings,paced);
    $("settings").append(...paceNodes);
    syncLimits();
    showRelevant();

  }
}
