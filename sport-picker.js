// Local line art. Custom sport names are always text, never SVG markup.
const ball="M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0Z";
const trophy="M6 3h12v5a6 6 0 0 1-12 0ZM6 5H2v1q0 6 5 6m11-7h4v1q0 6-5 6m-5 2v4m-5 3h10m-8 0 1-3h4l1 3";
const paths=new Map([
  ["baseball",ball+"M5 6q7 6 0 12M19 6q-7 6 0 12M6 10l2-1m-2 5 2 1m8-6 2 1m-2 5 2-1"],
  ["basketball",ball+"M12 3v18M3 12h18M5.5 5q7 7 0 14M18.5 5q-7 7 0 14"],
  ["flag football","M3 21Q1 1 21 3Q23 23 3 21ZM4 13l7 7M13 4l7 7M9 15l6-6m-6 3 3 3m0-6 3 3"],
  ["soccer",ball+"M12 7l5 3-2 6H9l-2-6ZM12 7V3M7 10 3 9m6 7-2 4m8-4 2 4m0-10 4-1"],
  ["softball","M3 9V3h18v6L12 21ZM8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0Z"],
  ["volleyball",ball+"M12 12Q11 7 7 4M12 12Q17 11 21 9M12 12Q10 17 6 19M3 9Q7 7 11 8M17 4Q17 8 15 11M12 21Q16 17 16 11"],
  ["beach volleyball",ball+"M12 12 7 4M12 12 21 9M12 12 6 19M3 10Q7 8 10 9M17 4 15 11"],
  ["tennis",ball+"M3 14Q15 15 14 3M10 21Q9 9 21 10"]
]);
export const sportPath=value=>paths.get(value.toLowerCase())??trophy;

function contents(option) {
  const icon=document.createElementNS("http://www.w3.org/2000/svg","svg");
  icon.setAttribute("aria-hidden","true");
  icon.setAttribute("viewBox","0 0 24 24");
  const path=document.createElementNS(icon.namespaceURI,"path");
  path.setAttribute("d",sportPath(option.value));
  icon.append(path);
  const label=document.createElement("span");
  label.textContent=option.text;
  return [icon,label];
}

// Keep the select as the filter value and as a fallback on older WebViews.
export function sportPicker(select) {
  const host=select.parentElement;
  const menu=document.createElement("div");
  if(!menu.showPopover)return {build(){},sync(){}};
  const trigger=document.createElement("button");
  trigger.type="button";
  trigger.id="c-sport-choice";
  menu.id="c-sport-menu";
  menu.popover="auto";
  menu.setAttribute("role","menu");
  menu.setAttribute("aria-label","Sport");
  trigger.setAttribute("popovertarget",menu.id);
  trigger.setAttribute("aria-haspopup","menu");
  host.prepend(trigger,menu);
  select.hidden=true;

  function sync(){
    const option=select.selectedOptions[0];
    if(!option)return;
    if(trigger.value!==option.value || !trigger.firstChild){
      trigger.value=option.value;
      trigger.replaceChildren(...contents(option));
      trigger.setAttribute("aria-label","Sport, "+option.text);
    }
    for(const item of menu.children)item.setAttribute("aria-checked",String(item.value===option.value));
  }
  function build(){
    if(menu.matches(":popover-open"))menu.hidePopover();
    menu.replaceChildren(...Array.from(select.options,option=>{
      const item=document.createElement("button");
      item.type="button";
      item.tabIndex=-1;
      item.value=option.value;
      item.setAttribute("role","menuitemradio");
      item.append(...contents(option));
      item.onclick=()=>{
        menu.hidePopover();
        select.value=item.value;
        select.dispatchEvent(new Event("change",{bubbles:true}));
        trigger.focus({preventScroll:true});
      };
      return item;
    }));
    sync();
  }
  menu.ontoggle=()=>{
    if(menu.matches(":popover-open"))menu.querySelector('[aria-checked="true"]')?.focus();
  };
  trigger.onkeydown=e=>{
    if(["ArrowDown","ArrowUp"].includes(e.key)){
      e.preventDefault();
      trigger.click();
    }
  };
  menu.onkeydown=e=>{
    const items=[...menu.children],i=items.indexOf(e.target);
    if(e.key==="Tab"){menu.hidePopover();trigger.focus();return;}
    const next={ArrowDown:(i+1)%items.length,ArrowUp:(i+items.length-1)%items.length,Home:0,End:items.length-1};
    const target=items[next[e.key]] ?? (e.key.length===1 && !e.ctrlKey && !e.metaKey &&
      [...items.slice(i+1),...items.slice(0,i+1)].find(b=>b.textContent.toLowerCase().startsWith(e.key.toLowerCase())));
    if(target){e.preventDefault();target.focus();}
  };
  return {build,sync};
}
