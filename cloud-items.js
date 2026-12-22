import {keyOf} from "./personal-library.js?v=100";
import {portableRow,inspectFile,byteLimit} from "./library-files.js?v=100";

const identifier=/^[a-zA-Z0-9_-]{1,160}$/;
const setupKeys=["players","count","layout","style","coach","session","raceStart","autoPods","settings"];
export function portableSetup(options){
  const copy=structuredClone(Object.fromEntries(setupKeys.filter(k=>k in options).map(k=>[k,options[k]])));
  if(copy.settings){
    delete copy.settings.names;
    delete copy.settings.usePods;
    if(["simulate","screen","pods"].includes(copy.settings.mode))delete copy.settings.mode;
  }
  return copy;
}
function strip(row){
  const value=row.value;
  if(!value)return;
  if(row.kind==="setup")row.value=portableSetup(value);
  if(row.kind==="quick")row.value=value.map(portableSetup);
  if(row.kind==="playlist")for(const item of value.items){
    delete item.rememberNames;
    if(item.options)item.options=portableSetup(item.options);
  }
  if(row.kind==="preset"){
    const names=value.rememberNames===true && !value.pin?.source && value.options.settings.names;
    value.options=portableSetup(value.options);
    if(names)value.options.settings.names=names;
    if(value.pin?.options)value.pin.options=portableSetup(value.pin.options);
  }
}
function validateSetup(o){
  if(!o || !o.settings || Array.isArray(o.settings) || typeof o.settings!=="object" ||
     ["players","layout","count"].some(k=>o[k]!=null && (!Number.isInteger(o[k]) || o[k]<0 || o[k]>100)) ||
     Object.entries(o.settings).some(([k,v])=>!["string","number","boolean"].includes(typeof v) &&
       !(k==="tones" && Array.isArray(v) && v.length<=12 && v.every(Number.isInteger))))throw Error("Invalid setup.");
}
// Never pass downloaded data directly to the game engine. Apply the same
// format, ID, history and playable-source checks as local file restore.
export function cloudItem(input,key){
  const raw=JSON.stringify(input);
  if(!raw || new TextEncoder().encode(raw).length>byteLimit)throw Error("Item too large to sync.");
  const row=JSON.parse(raw,(k,v)=>{
    if(["__proto__","prototype","constructor","_sync"].includes(k))throw Error("Invalid library field.");
    return v;
  });
  if(!row || keyOf(row)!==key || !identifier.test(row.id) || !identifier.test(row.version) ||
    typeof row.version!=="string" || typeof row.id!=="string" ||
    !Number.isSafeInteger(row.time) || row.time<0 || !Array.isArray(row.history) || row.history.length>50 ||
    typeof (row.deleted??false)!=="boolean")throw Error("Invalid library record.");
  if(row.deleted && row.value==null)return {...row,history:[],value:null};
  if(row.kind==="setup" || row.kind==="quick"){
    if(row.history.length)throw Error("Invalid settings history.");
    if(row.kind==="setup")validateSetup(portableSetup(row.value));
    else {
      if(!Array.isArray(row.value) || row.value.length>7)throw Error("Invalid quick starts.");
      row.value.forEach(validateSetup);
    }
  }else{
    const active={...row,deleted:false};
    inspectFile({get:()=>null},JSON.stringify({format:"pod-playbook",schema:1,mode:"backup",records:[active]}));
  }
  const result=portableRow(row);
  for(const r of [result,...result.history])strip(r);
  return result;
}
