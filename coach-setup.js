import {quickProblem} from "./engine/setting-options.js";
// A missing role keeps its letter. Suggestions never silently reassign a physical position.
export function planAssignments(roles, connected, previous = {}) {
  const claimed = new Set();
  const assigned = Object.fromEntries(roles.map(role => {
    const label = previous[role];
    if (typeof label !== "string" || !/^[A-L]$/.test(label) || claimed.has(label)) return [role,null];
    claimed.add(label);
    return [role,label];
  }));
  const online = new Set(connected);
  const spares = [...online].filter(label => !claimed.has(label)).sort();
  for (const role of roles) assigned[role] ??= spares.shift() ?? null;
  const missing = roles.filter(role => !online.has(assigned[role]));
  const replacements = Object.fromEntries(missing.slice(0,spares.length).map((role,i) => [role,spares[i]]));
  return {assigned,missing,replacements,ready:!missing.length};
}

export function validSettings(specs, settings) {
  if(!settings || typeof settings!=="object")return false;
  if(specs.mode?.type==="choice" && specs.timeoutMs && specs.homeColor && quickProblem(settings))return false;
  if(specs.bestOf?.label==="Best of" && settings.bestOf%2!==1)return false;
  if(specs.purpleText?.type==="text" && !["green","blue","yellow","purple","red"].some(k=>settings[k]>0))return false;
  return Object.entries(specs).every(([key,spec]) => spec.type==="choice" ? spec.options.some(o=>o.value===settings[key]) : spec.type==="text" ? typeof settings[key]==="string" && settings[key].length<=60 :
    spec.type === "boolean"
    ? typeof settings[key] === "boolean"
    : Number.isInteger(settings[key]) && settings[key] >= spec.min && settings[key] <= spec.max);
}

// Read pre-slider preferences for built-ins without rewriting stored drafts.
function oldPace(id,specs,saved) {
  if (!saved || id.startsWith("saved-")) return saved;
  const values={...saved};
  if (values.extra || values.longer || values.outdoors) {
    for (const key of ["moveMs","crossMs","streakMs","startMs"]) {
      if (specs[key] && values[key]===undefined) values[key]=specs[key].default+(values.extra ? 1000 : 2000);
    }
  }
  if (specs.moveMs && values.moveMs===undefined) {
    const flag=["drop-step","charge-or-set","block-or-receive"].includes(id) ? "challenge"
      : id==="snap-count" ? "fast" : id==="double-move" ? "tight" : "quick";
    if (!specs[flag] && values[flag]===true) values.moveMs=specs.moveMs.min;
  }
  if (id==="high-water" && values.slow===true && values.gapMs===undefined) values.gapMs=2500;
  if (["high-water","the-floor-is-lava","fire-department"].includes(id) &&
      Number.isInteger(values.seconds) && values.seconds>=15 && values.seconds<specs.seconds?.min) {
    values.seconds=specs.seconds.min;
  }
  return values;
}

export function coachPreferences(storage) {
  const prefix = "pod-playbook.coach.v1.";
  const cache = new Map();
  const letters = "ABCDEFGHIJKL";
  const bindings = new Map();
  return {
    // Device references stay in this browser, separate from portable drill JSON.
    remember(id,assigned,ids) {
      const devices = Object.fromEntries(Object.entries(assigned).map(([role,letter])=>[role,ids[letters.indexOf(letter)]]));
      bindings.set(id,devices);
      try {
        storage ??= globalThis.localStorage;
        storage.setItem(prefix+"pods."+id,JSON.stringify(devices));
      } catch { /* Remember for this visit. */ }
    },
    restore(id,roles,ids) {
      let saved = bindings.get(id);
      try {
        storage ??= globalThis.localStorage;
        saved ??= JSON.parse(storage.getItem(prefix+"pods."+id));
      } catch { /* Fall back to the current kit. */ }
      const assigned = {};
      for (const role of roles) {
        const index = ids.indexOf(saved?.[role]);
        if (index >= 0) assigned[role] = letters[index];
      }
      return assigned;
    },
    get(id,specs) {
      let values = cache.get(id);
      try {
        storage ??= globalThis.localStorage;
        values ??= JSON.parse(storage.getItem(prefix+id));
      } catch { /* A private session still has per-visit settings. */ }
      values=oldPace(id,specs,values);
      // Adding a control to a starter must not reset other saved preferences.
      return Object.fromEntries(Object.entries(specs).map(([k,s])=>
        [k,values && validSettings({[k]:s},values) ? values[k] : s.default]));
    },
    save(id,specs,values) {
      if (!validSettings(specs,values)) return false;
      cache.set(id,{...values});
      try {
        storage ??= globalThis.localStorage;
        storage.setItem(prefix+id,JSON.stringify(values));
        return true;
      } catch { return false; }
    },
  };
}

// Keep precise pitch intervals in ms. Show movement windows in seconds.
function timeText(spec,ms) {
  return !spec.intervals && spec.max>=2000 ? ms/1000+" s" : ms+" ms";
}
export function timingLabel(spec,value,settings) {
  const n=spec.intervals ?? 1;
  const ms=value*n;
  return spec.addedTo ? "+"+ms+" ms · "+(ms+settings[spec.addedTo]*n)+" ms total" : timeText(spec,ms);
}

export function timingControl(spec,value,{zeroLabel,hint}={}) {
  const group=document.createElement("div"), row=document.createElement("div");
  const label=document.createElement("span"), output=document.createElement("strong");
  const input=document.createElement("input"), bounds=document.createElement("div");
  const n=spec.intervals ?? 1;
  group.className="c-duration";
  row.className="c-setting";
  label.textContent=spec.label;
  row.append(label,output);
  const step=!spec.intervals && spec.max>=1800 && [spec.min,spec.max,spec.default,value,...(spec.pace ?? [])].every(v=>v%50===0) ? 50 : n;
  Object.assign(input,{type:"range",min:spec.min*n,max:spec.max*n,step,value:value*n});
  input.setAttribute("aria-label",spec.label);
  for (const t of [spec.min,spec.max]) {
    const end=document.createElement("span");
    end.textContent=t===0 && zeroLabel ? zeroLabel : timeText(spec,t*n);
    bounds.append(end);
  }
  group.append(row,input,bounds);
  if(hint){
    const text=document.createElement("p");
    text.className="q-help";
    text.textContent=hint;
    input.setAttribute("aria-description",hint);
    group.append(text);
  }
  return {group,input,refresh(settings) {
    output.textContent=input.valueAsNumber===0 && zeroLabel ? zeroLabel : timingLabel(spec,input.valueAsNumber/n,settings);
    input.setAttribute("aria-valuetext",output.textContent);
  }};
}

// The slider offers quick choices. The number field owns the exact setting.
export function durationStops({min,max}) {
  const end=Math.min(max,120);
  if (min>=end) return [];
  const stops=[min];
  for (let t=(Math.floor(min/15)+1)*15;t<end;t+=15) stops.push(t);
  return [...stops,end];
}

// A per-action time needs finer steps than a whole round.
export function secondStops({min,max}) {
  if (max<=min || max-min>120) return [];
  return Array.from({length:max-min+1},(_,i)=>min+i);
}

export function clockControl(row,input,spec,matchClock=true) {
  const stops=matchClock ? durationStops(spec) : secondStops(spec);
  if (!stops.length) return row;
  const group=document.createElement("div"), slider=document.createElement("input");
  const bounds=document.createElement("div");
  group.className="c-duration";
  Object.assign(slider,{type:"range",min:0,max:stops.length-1,step:1});
  slider.setAttribute("aria-label",spec.label+" shortcuts");
  for (const seconds of [stops[0],stops.at(-1)]) {
    const label=document.createElement("span");
    label.textContent=seconds%60 ? seconds+" sec" : seconds/60+" min";
    bounds.append(label);
  }
  function sync() {
    if (!input.validity.valid) return;
    const value=input.valueAsNumber;
    const index=stops.reduce((best,t,i)=>Math.abs(t-value)<Math.abs(stops[best]-value) ? i : best,0);
    slider.value=index;
    slider.setAttribute("aria-valuetext",stops[index]+" seconds");
  }
  slider.oninput=()=>{
    input.value=stops[slider.value];
    input.dispatchEvent(new Event("input"));
  };
  input.addEventListener("input",sync);
  sync();
  group.append(row,slider,bounds);
  return group;
}
