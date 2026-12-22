import {sportPath} from "./sport-picker.js?v=97";
import {button,make,dragShelf,collections} from "./coach-ui.js?v=100";

const shortcuts=[
  ["Training Tools","Training Tools","training","training"],["Agility","Agility & footwork","agility"],["Reaction","Reaction & decisions","reaction"],
  ["Competition","Competitive games","competition"],
  ["Memory","Memory","memory"],["Teamwork","Teamwork","teamwork"]
];

export function catalogGroups(rows){
  const shelves=collections(rows,{recent:()=>[],favorites:()=>[]});
  const activities=[{title:"All drills",view:"all",art:"all"},{title:"Game Tools",view:"games",art:"game"}];
  for(const [title,name,art,view=name] of shortcuts){
    const group=shelves.find(g=>g.title===name);
    if(group)activities.push({title,view,art,ids:new Set(group.items.map(e=>e.id))});
  }
  const sports=[...new Set(rows.flatMap(e=>e.definition.tags?.designedFor??[]))].sort((a,b)=>{
    const priority=s=>["softball","soccer","flag football"].includes(s.toLowerCase())?0:1;
    return priority(a)-priority(b) || a.localeCompare(b);
  })
    .map(title=>({title,sport:title}));
  return {activities,sports};
}

// The roots share card identities. Recently played belongs only to Browse.
export function catalogShelves(view,items,activity){
  if(view==="directory"){
    const byId=new Map(items.map(item=>[item.id,item]));
    return [{title:"Favorites",items:activity.favorites().map(id=>byId.get(id)).filter(Boolean)}];
  }
  if(view==="browse")return collections(items,activity).filter(s=>s.title!=="Agility fundamentals");
  if(view==="Agility & footwork")return [
    {title:"Agility fundamentals",items:items.filter(item=>item.collection==="fundamentals")},
    {title:"More agility & footwork",items:items.filter(item=>item.collection!=="fundamentals")}
  ].filter(group=>group.items.length);
  return null;
}

export function directoryCounts(items,collections,drafts){
  return {collections,presets:items.filter(e=>e.preset).length,
    saved:items.filter(e=>e.saved && !e.preset).length,drafts};
}

const artwork={
  all:["#184a3d","#cff78c",
    '<g fill="none" stroke="currentColor" stroke-width="3.4"><rect x="16" y="14" width="18" height="17" rx="4"/><rect x="44" y="14" width="18" height="17" rx="4"/><rect x="16" y="40" width="18" height="17" rx="4"/><rect x="44" y="40" width="18" height="17" rx="4"/></g>'],
  agility:["#1f536d","#8be1f8",
    '<g stroke="currentColor" stroke-width="3.5" fill="none" stroke-linecap="round"><path d="M14 56L27 14M42 56L55 14M18 46H45M22 34H49M26 22H53"/><path stroke="#fff" d="M61 53L66 34L72 53ZM58 55H74"/></g>'],
  training:["#925526","#ffe094",
    '<g fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"><circle cx="40" cy="39" r="20"/><path d="M34 11H46M40 11V19M55 24L60 18M40 39L49 31M27 39H28M40 51V52"/></g>'],
  game:["#375085","#bddcff",
    '<rect x="9" y="16" width="62" height="39" rx="7" fill="none" stroke="currentColor" stroke-width="3"/><path d="M40 20V51M20 28H31V35H20V43H31M54 43V28L49 31" fill="none" stroke="currentColor" stroke-width="3.3"/>'],
  competition:["#8d3757","#ffd3ae",
    '<path d="M23 13H57C57 33 52 44 40 44C28 44 23 33 23 13" fill="currentColor"/><path d="M24 19H13Q13 36 30 36M56 19H67Q67 36 50 36M40 43V55M29 57H51" fill="none" stroke="currentColor" stroke-width="4"/>'],
  reaction:["#185965","#c6ff91",
    '<path d="M44 5 16 41h19l-4 24 31-39H42Z" fill="currentColor"/>'],
  memory:["#644887","#f2cfff",
    '<path d="M12 24l25-11 14 34-25 11zm26-8 25-4 6 35-13 2" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="32" cy="35" r="7" fill="currentColor"/>'],
  teamwork:["#246169","#a8f6e5",
    '<g fill="none" stroke="currentColor" stroke-width="4"><circle cx="27" cy="24" r="9"/><circle cx="54" cy="24" r="9"/><path d="M9 55Q27 19 45 55M35 55Q54 19 71 55"/></g>'],
};

export function showCatalog(host,groups,choose){
  host.replaceChildren();
  for(const [label,items] of [["Activities",groups.activities],["Sports",groups.sports]]){
    if(!items.length)continue;
    const rail=make("div",undefined,"n-rail");
    rail.setAttribute("aria-label",label);
    rail.setAttribute("role","group");
    for(const item of items){
      const control=button("",()=>choose(item),"n-category");
      if(item.view)control.dataset.filter=item.view;
      // Only local, fixed artwork goes into SVG. Sport names come from author data.
      if(item.sport){
        control.classList.add("n-sport");
        control.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+sportPath(item.sport)+'"/></svg>';
      }else{
        const [tone,tint,shape]=artwork[item.art];
        control.style.setProperty("--tone",tone);
        control.style.setProperty("--tint",tint);
        control.innerHTML='<svg viewBox="0 0 80 70" aria-hidden="true">'+shape+'</svg>';
      }
      control.append(make("span",item.title));
      rail.append(control);
    }
    dragShelf(rail);
    host.append(rail);
  }
}

export function collectionMatches(rows,query,restricted){
  const text=query.trim().toLowerCase();
  if(!text || restricted)return [];
  return rows.filter(r=>r.value.name.toLowerCase().includes(text));
}
