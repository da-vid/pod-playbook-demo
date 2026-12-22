import {parseDraft} from './drill-drafts.js?v=100';
import {layouts} from './engine/practice.js?v=100';

const origin='https://da-vid.github.io/pod-playbook-demo/';
const capabilities=new Set(['format-4','lane','match','rep-clock','rep-set','fair-sets','optional-deadlines','optional-grading','stations','pace','extended-layouts','training','quick-drill','coach-ready','setting-choices']);
const indexLimit=128*1024;
function requireValid(ok){
  if(!ok)throw Error('Invalid or incompatible official library');
}

function validate(index){
  requireValid(index?.schema===1 && Number.isSafeInteger(index.released) && index.released>=0 &&
    Array.isArray(index.drills) && index.drills.length>0 && index.drills.length<=256);
  const seen=new Set();
  let size=0;
  for(const {id,url,sha256,bytes,format,requires,collection,notes} of index.drills){
    requireValid(typeof id==='string' && /^[a-z][a-z0-9-]{0,63}$/.test(id) &&
      !id.startsWith('saved-') && !['draft','create'].includes(id) && !seen.has(id) && url==='drills/'+id+'.json' &&
      typeof sha256==='string' && /^[a-f0-9]{64}$/.test(sha256) &&
      Number.isInteger(bytes) && bytes>0 && bytes<=65536 && format===4 &&
      Array.isArray(requires) && requires.includes('format-4') && requires.every(key=>capabilities.has(key)) &&
      (collection===undefined || collection==='fundamentals') &&
      (notes===undefined || typeof notes==='string' && notes.length<=240));
    seen.add(id);
    size+=bytes;
  }
  requireValid(size<=8*1024*1024);
}

export async function fetchOfficial(path,limit,request=fetch){
  requireValid(path==='library.json' || /^drills\/[a-z0-9-]+\.json\?v=[a-f0-9]{64}$/.test(path));
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  try{
    const response=await request(origin+path,{credentials:'omit',cache:'no-store',redirect:'error',
      referrerPolicy:'no-referrer',signal:controller.signal});
    requireValid(response.ok && Number(response.headers.get('Content-Length'))<=limit);
    const reader=response.body.getReader();
    const bytes=new Uint8Array(limit);
    let size=0;
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.length;
      requireValid(size<=limit);
      bytes.set(value,size-value.length);
    }
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,size));
  }finally{clearTimeout(timer);controller.abort();}
}

async function verify(file,entry){
  const raw=new TextEncoder().encode(file);
  requireValid(raw.length===entry.bytes);
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',raw));
  requireValid(Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')===entry.sha256);
}

function read(file){
  // parseDraft also executes the authored scenarios on every court.
  requireValid(JSON.parse(file).version===4);
  const d=parseDraft(file);
  requireValid(layouts(d).every(c=>c.scenarios?.some(s=>s.demo)));
  return d;
}

// One transaction replaces the entire official release. Personal revisions,
// activity and settings have separate storage and are never written here.
function store(){
  function access(value){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('pod-playbook.official',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('catalog');
      open.onerror=()=>reject(open.error);
      open.onblocked=()=>reject(Error('Catalog busy'));
      open.onsuccess=()=>{
        const db=open.result;
        const tx=db.transaction('catalog',value?'readwrite':'readonly');
        const table=tx.objectStore('catalog');
        const op=value?table.put(value,'active'):table.get('active');
        tx.oncomplete=()=>resolve(op.result);
        tx.onabort=()=>reject(tx.error);
        db.close();
      };
    });
  }
  return {read:()=>access(),write:access};
}

export function officialLibrary({cache=store(),load=fetchOfficial,idle}){
  let current,pending;
  const activate=()=>{
    if(!pending || !idle())return false;
    current=pending;
    pending=null;
    return true;
  };
  async function open(index,files){
    validate(index);
    try{
      const saved=await cache.read();
      if(saved?.index?.released>index.released){
        validate(saved.index);
        requireValid(Array.isArray(saved.files) && saved.files.length===saved.index.drills.length &&
          Array.isArray(saved.changes));
        await Promise.all(saved.index.drills.map((e,i)=>verify(saved.files[i],e)));
        current={...saved,plans:saved.files.map(read)};
        return;
      }
    }catch{ /* Use the signed bundle when storage is unavailable or corrupted. */ }
    current={index,files,plans:files.map(read),changes:[]};
  }
  function rows(){
    return current.index.drills.map(({id,collection,notes},i)=>({
      id,collection,notes,category:'Starter',style:'Practice',definition:current.plans[i],fresh:current.changes.includes(id)
    }));
  }
  async function update(){
    if(!idle() || !current)return false;
    if(activate())return true;
    const index=JSON.parse(await load('library.json',indexLimit));
    validate(index);
    if(index.released<=current.index.released)return false;
    if(JSON.stringify(index.drills)===JSON.stringify(current.index.drills))return false;
    const old=new Map(current.index.drills.map((d,i)=>[d.id,i]));
    const files=[],plans=[],changes=[];
    for(const entry of index.drills){
      if(!idle())return false;
      const i=old.get(entry.id);
      if(current.index.drills[i]?.sha256===entry.sha256){
        requireValid(current.index.drills[i].bytes===entry.bytes);
        files.push(current.files[i]);
        plans.push(current.plans[i]);
      }else{
        const file=await load(entry.url+'?v='+entry.sha256,entry.bytes);
        await verify(file,entry);
        if(!idle())return false;
        plans.push(read(file));
        changes.push(entry.id);
        files.push(file);
      }
    }
    if(!idle())return false;
    const snapshot={index,files,changes};
    await cache.write(snapshot);
    pending={...snapshot,plans};
    return activate();
  }
  return {open,rows,update,activate};
}
