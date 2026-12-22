import {fieldNames} from "./source-schema.js?v=100";
import { check, fields, integer, label, list } from "./checks.js?v=23";
import { point } from "./playbook.js?v=100";

function text(value,path,max) {
  label(value,path);
  check(value.length<=max,path,"maximum "+max+" characters");
}
function expectation(d,e,path) {
  fields(e,path,fieldNames("expect"));
  check(Object.keys(e).length,path,"provide an expectation");
  const pods=Object.keys(d.layout.positions);
  if ("lit" in e) check(Array.isArray(e.lit) && new Set(e.lit).size===e.lit.length &&
    e.lit.every(p=>typeof p==="string" && pods.includes(p)),path+".lit","use distinct pod IDs");
  if ("phase" in e) check(["play","finish","done"].includes(e.phase),path+".phase","unknown phase");
  if ("state" in e) check(d.scope==="match" && typeof e.state==="string" && Object.hasOwn(d.states,e.state),path+".state","unknown shared state");
  for (const [key,allowed] of Object.entries({heldMs:d.zones ? Object.keys(d.rows) : [],colors:pods,points:Object.keys(d.rows),
    extra:Object.keys(d.scoreboard.extra ?? {}),lanes:d.scope==="lane" ? d.lanes.map(l=>l.id) : []})) {
    if (!(key in e)) continue;
    const name=path+"."+key;
    fields(e[key],name,allowed);
    check(Object.keys(e[key]).length,name,"provide values");
    for (const v of Object.values(e[key])) {
      const valid=key==="colors" ? typeof v==="string" && /^#[0-9a-f]{6}$/i.test(v)
        : key==="lanes" ? typeof v==="string" && Object.hasOwn(d.states,v)
        : Number.isSafeInteger(v) || (key==="extra" && typeof v==="string");
      check(valid,name,"invalid expected value");
    }
  }
}

export function validateScenarios(d) {
  if (!("scenarios" in d)) return;
  list(d.scenarios,"scenarios",6);
  const names=new Set();
  d.scenarios.forEach((s,i)=>{
    const path="scenarios["+i+"]";
    fields(s,path,fieldNames("scenario"));
    text(s.name,path+".name",80);
    check(!names.has(s.name),path+".name","use a unique name");
    names.add(s.name);
    if ("demo" in s) check(typeof s.demo==="boolean",path+".demo","use true or false");
    if ("settings" in s) fields(s.settings,path+".settings",Object.keys(d.settings ?? {}));
    if ("choices" in s) {
      list(s.choices,path+".choices",128);
      check(s.choices.every(v=>typeof v==="string" || Number.isSafeInteger(v)),path+".choices","use strings or integers");
    }
    list(s.steps,path+".steps",32);
    let elapsed=0;
    s.steps.forEach((step,j)=>{
      const key=path+".steps["+j+"]";
      fields(step,key,fieldNames("step"));
      if (s.demo || "caption" in step) text(step.caption,key+".caption",380);
      for (const field of ["ms","afterMs"]) if (field in step) {
        integer(step[field],key+"."+field,0,120000);
        elapsed+=step[field];
      }
      check(elapsed<=120000,key,"maximum two minutes per scenario");
      if ("tap" in step) check(typeof step.tap==="string" && Object.hasOwn(d.layout.positions,step.tap) && !("coach" in step),key,"use one known tap or coach action");
      if ("coach" in step) check(typeof step.coach==="string" && (Object.hasOwn(d.controls ?? {},step.coach) ||
        (step.coach==="nextSet" && (d.training?.type==="quick" || d.training?.mode==="intervals")) ||
        (step.coach==="next" && (d.training?.type==="race" || d.training?.mode==="starts"))),key,"unknown coach action");
      if ("move" in step) {
        fields(step.move,key+".move",Object.keys(d.layout.markers ?? {}));
        for (const [name,xy] of Object.entries(step.move)) point(d.layout,xy,key+".move."+name);
      }
      if ("expect" in step) expectation(d,step.expect,key+".expect");
    });
    check(s.steps.some(step=>step.expect),path,"include at least one expected outcome");
  });
}
