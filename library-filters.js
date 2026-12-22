import { sportPicker } from "./sport-picker.js?v=97";
import { supported, matchingOptions } from "./coach-practice.js?v=100";
import { durationSeconds } from "./engine/format-3.js?v=100";

const facets={sport:"Sport",players:"Players",pods:"Pods",skills:"Skill",format:"Game type",
  intensity:"Intensity",duration:"Default match clock",supervision:"Coach involvement",
  equipment:"Equipment",audience:"Audience"};
function values(d,key) {
  const tags=d.tags ?? {};
  if(d.practice && key==="format") return supported(d).map(o=>o.format);
  if (d.practice && ["pods","players"].includes(key)) return supported(d).map(o=>
    key==="pods" ? String(o.pods) : o.players+(o.players===1 ? " player" : " players"));
  if (key==="sport") return [...tags.designedFor ?? [],...tags.alsoFor ?? []];
  if (key==="pods") return d.layout ? [String(Object.keys(d.layout.positions).length)] : [];
  if (key==="duration" && d.match) {
    const seconds=durationSeconds(d,{});
    return [seconds ? seconds+" seconds" : "No match clock"];
  }
  if (key==="players") {
    const count=Object.values(d.layout?.markers ?? {}).filter(m=>["player","waiting"].includes(m.kind)).length;
    if (count) return [count===1 ? "1 player" : count+" players"];
    return d.guide?.players ? [d.guide.players] : [];
  }
  return [tags[key] ?? []].flat();
}
export function filterOptions(rows,key) {
  const options=new Map();
  for (const {definition:d} of rows) for (const value of values(d,key)) options.set(value.toLowerCase(),value);
  return [...options.values()].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
}
const includes=(entries=[],text)=>entries.some(word=>word.toLowerCase()===text.toLowerCase());
function rank(tags={},sport) {
  if (includes(tags.designedFor,sport)) return 0;
  if (includes(tags.alsoFor,sport)) return 1;
  return tags.general ? 2 : 3;
}
function searchNames({id,definition,saved,preset}) {
  const names=preset?[preset.name,definition.name]:[definition.name];
  if (!saved && id) {
    names.push(id.replaceAll("-"," "));
    if (id==="diamond-dribble-no-taps") names.push("Dribble to Green");
    if (id==="rescue-relay") names.push("Green to Blue Relay");
    if (id==="fast-feet-pair") names.push("Fast Feet Pair");
  }
  return names;
}
export function filterLibrary(rows,query,filters) {
  const text=query.trim().toLowerCase();
  const sport=filters.sport || filterOptions(rows,"sport").find(v=>v.toLowerCase()===text);
  const matches=rows.filter(row=>{
    const {definition:d,category,style}=row;
    if (d.practice && !matchingOptions(d,filters).length) return false;
    if (sport && rank(d.tags,sport)>(filters.general ? 2 : 1)) return false;
    for (const key of Object.keys(facets)) {
      if (d.practice && ["players","pods","format"].includes(key)) continue;
      if (key!=="sport" && filters[key] && !includes(values(d,key),filters[key])) return false;
    }
    return !text || text===sport?.toLowerCase() || [...searchNames(row),category,style,d.instructions,...Object.values(d.guide ?? {}),
      ...Object.values(d.tags ?? {}).flat(),d.tags?.general && "general purpose"]
      .some(t=>typeof t==="string" && t.toLowerCase().includes(text));
  });
  if (sport) return matches.sort((a,b)=>rank(a.definition.tags,sport)-rank(b.definition.tags,sport));
  if (!text) return matches;
  const exact=row=>includes(searchNames(row),text);
  return matches.sort((a,b)=>Number(exact(b))-Number(exact(a)));
}

export function libraryControls($,refresh) {
  const selects={};
  for (const [key,label] of Object.entries(facets)) {
    const select=document.createElement("select");
    select.setAttribute("aria-label",label);
    select.onchange=refresh;
    if (key==="sport") $("sports").append(select);
    else {
      const field=document.createElement("label");
      field.append(label,select);
      $("facets").append(field);
    }
    selects[key]=select;
  }
  const sports=sportPicker(selects.sport);
  $("general").onchange=refresh;
  const fit=$("fits"),queryField=$("query"),clearQuery=$("clear-query");
  fit.onclick=()=>{
    fit.setAttribute("aria-pressed",String(fit.getAttribute("aria-pressed")!=="true"));
    refresh();
  };
  $("reset-filters").onclick=()=>{
    resetFilters();
    refresh();
  };
  function resetFilters(){
    for (const select of Object.values(selects)) select.value="";
    $("general").checked=false;
    fit.setAttribute("aria-pressed","false");
  }
  $("clear").onclick=()=>{
    resetFilters();
    refresh();
    queryField.focus({preventScroll:true});
  };
  clearQuery.onclick=()=>{
    queryField.value="";
    refresh();
    queryField.focus({preventScroll:true});
  };
  return {
    sport(name){selects.sport.value=name;},
    reset(){resetFilters();queryField.value="";},
    snapshot(){
      return {query:queryField.value,values:Object.fromEntries(Object.entries(selects).map(([k,s])=>[k,s.value])),
        general:$("general").checked,fits:fit.getAttribute("aria-pressed")};
    },
    restore(state){
      queryField.value=state.query;
      for(const [key,value] of Object.entries(state.values))selects[key].value=value;
      $("general").checked=state.general;
      fit.setAttribute("aria-pressed",state.fits);
    },
    get selected() { return {players:selects.players.value,pods:selects.pods.value,format:selects.format.value}; },
    options(rows) {
      for (const [key,select] of Object.entries(selects)) {
        const previous=select.value, options=filterOptions(rows,key);
        select.replaceChildren(new Option(key==="sport" ? "All sports" : "Any",""),
          ...options.map(v=>new Option(key==="pods" ? v+" pods" : v,v)));
        if (options.includes(previous)) select.value=previous;
        select.parentElement.hidden=!options.length;
      }
      sports.build();
    },
    get fits(){return fit.getAttribute("aria-pressed")==="true";},
    apply(rows,available,drills=true) {
      const filters=drills ? Object.fromEntries(Object.entries(selects).map(([key,select])=>[key,select.value])) : {};
      const query=queryField.value.trim();
      const sport=drills && (filters.sport || [...selects.sport.options].find(o=>o.value.toLowerCase()===query.toLowerCase())?.value);
      $("sports").hidden=!drills;
      sports.sync();
      $("more").hidden=fit.hidden=!drills;
      $("include").hidden=!sport;
      if (drills && !sport) $("general").checked=false;
      const active=Object.keys(filters).filter(key=>filters[key]);
      if(available!=null)active.push("fits");
      const n=active.length;
      $("filter-count").hidden=!n;
      $("filter-count").textContent=n;
      $("reset-filters").disabled=!n;
      $("active").replaceChildren(...active.map(key=>{
        const chip=document.createElement("button");
        const text=key==="fits" ? "Fits my kit" : selects[key].selectedOptions[0].textContent;
        chip.textContent=text+" ×";
        chip.setAttribute("aria-label","Remove "+(facets[key]??"kit")+" filter, "+text);
        chip.onclick=()=>{
          if(key==="fits")fit.setAttribute("aria-pressed","false");
          else selects[key].value="";
          refresh();
          $("more").focus();
        };
        return chip;
      }));
      clearQuery.hidden=!queryField.value;
      $("clear").hidden=!(n || filters.sport || available!=null || (sport && $("general").checked));
      return filterLibrary(rows,query,{...filters,available,sport,general:$("general").checked});
    }
  };
}

export function headlineTags(tags={}) {
  return [tags.general && "General purpose",
    tags.designedFor && "Designed for "+tags.designedFor.join(", "),
    tags.alsoFor && "Also useful for "+tags.alsoFor.join(", "),
    ...tags.skills ?? []].filter(Boolean);
}

export function showTags(host,tags) {
  host.replaceChildren(...headlineTags(tags).map(text=>{
    const tag=document.createElement("span");
    tag.textContent=text;
    return tag;
  }));
}
