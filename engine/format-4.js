// Source is portable data. Only the detached, checked execution plan reaches the runner.
import {repairError,limit} from "./source-diagnostics.js?v=100";
import {expandTraining} from "./training.js?v=100";
import {formula,reserved} from './expression.js';
import {check,fields,id} from './checks.js';

import {rememberSource} from "./plan-source.js";
export {sourceFor} from "./plan-source.js";

export function parseSource(text){
  check(new TextEncoder().encode(text).length<=65536,'source','maximum 64 KiB');
  let data;
  try { data=JSON.parse(text); }
  catch(e){throw Error('Check the JSON syntax. '+e.message);}
  // JSON.parse has already established valid syntax. Check keys before a second
  // spelling (including a Unicode escape) can silently replace an earlier rule.
  const stack=[];
  for(const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/g)){
    if(token==='{' || token==='['){
      check(stack.length<32,'source','too deeply nested');
      stack.push(new Set());
    }else if(token==='}' || token===']')stack.pop();
    else if(token.endsWith(':')){
      const key=JSON.parse(token.slice(0,-1));
      check(!Object.hasOwn(Object.prototype,key),'source','reserved key '+key);
      check(!stack.at(-1).has(key),'source','duplicate key '+key);
      stack.at(-1).add(key);
    }
  }
  return data;
}
function inspect(expr,types,path,expected){
  function kind(v){
    if(typeof v==='boolean')return 'boolean';
    if(typeof v==='number')return 'integer';
    if(typeof v==='string'){
      if(v==='$elapsedMs'||v==='$score.hitStreak')return 'integer';
      if(v==='$pods'||v.startsWith('$pending.')||v.startsWith('$lanes.'))return 'list';
      if(v==='$event.pod')return 'pod';
      return types.get(v);
    }
    if(Array.isArray(v)){v.forEach(x=>inspect(x,types,path));return 'list';}
    const [op]=Object.keys(v);
    const args=['length','reverse'].includes(op)?[v[op]]:v[op];
    const wants={if:['boolean'],and:['boolean','boolean'],eq:[],length:['list'],reverse:['list'],remaining:[],percentDrop:['integer','integer','integer'],
      index:['list'],at:['list','integer'],in:[null,'list'],without:['list','list']};
    const requirements=wants[op]??['integer','integer'];
    const results=args.map((x,i)=>inspect(x,types,path,requirements[i]));
    if(op==='if')return results[1]===results[2]?results[1]:undefined;
    if(op==='at')return undefined;
    if(op==='without'||op==='reverse')return 'list';
    return ['and','gte','lt','eq','in'].includes(op)?'boolean':'integer';
  }
  const result=kind(expr);
  check(!expected||!result||expected===result,path,'expected '+expected+', got '+result);
  return result;
}

export function prepare(source){
  const plan=parseSource(JSON.stringify(source));
  check(plan?.version===4,'version','expected Format 4');
  plan.version=3;
  check(plan.scope==='lane'||plan.scope==='match','scope','choose lane or match');
  if(plan.practice?.variants!==undefined)check(Array.isArray(plan.practice.variants),'practice.variants','expected a list');
  if("training" in plan)expandTraining(plan);
  const sections=['match','memory','derive','states','scoreboard','timers','presentation','settings'];
  const errors=[];
  lowerSection(plan,plan,'');
  for(const [i,v] of (plan.practice?.variants??[]).entries()){
    fields(v,'practice.variants['+i+']');
    lowerSection(v,{...plan,...v},'practice.variants['+i+'].');
  }
  if(errors.length===1)throw errors[0];
  if(errors.length)throw repairError(errors.map(e=>e.message));
  rememberSource(plan,source);
  return plan;

  function lowerSection(section,bindings,prefix){
    const names=Object.create(null),types=new Map();
    for(const scope of ['memory','derive']){
      fields(bindings[scope]??{},scope);
      for(const key of Object.keys(bindings[scope]??{})){
        id(key,scope);
        check(!Object.hasOwn(names,key)&&!Object.hasOwn(reserved,key),scope,'reserved or duplicate name '+key);
        names[key]='$'+scope+'.'+key;
      }
    }
    for(const [key,v] of Object.entries(bindings.settings??{}))types.set('$settings.'+key,v?.type);
    for(const [key,v] of Object.entries(bindings.memory??{}))types.set('$memory.'+key,['pods','colors'].includes(v?.type)?'list':v?.type);
    function lower(v,path){
      if(typeof v==='string'){
        if(errors.length>=limit)return v;
        try{
          check(!v.startsWith('$'),path,'use = followed by a Format 4 expression');
          if(!v.startsWith('='))return v;
          const expr=formula(v.slice(1),{names,timers:Object.keys(bindings.timers??{})},path);
          const expected=path.endsWith('.when')?'boolean':/\.(points|by|ms)$/.test(path)?'integer':undefined;
          inspect(expr,types,path,expected);
          return expr;
        }catch(error){
          // Continue through independent expressions but discard the entire plan.
          errors.push(error);
          return v;
        }
      }
      if(Array.isArray(v))return v.map((x,i)=>lower(x,path+'['+i+']'));
      if(v && typeof v==='object'){
        for(const [k,x] of Object.entries(v))if(!['instruction','label','labels'].includes(k))v[k]=lower(x,path+'.'+k);
      }
      return v;
    }
    if(plan.training)return;
    for(const key of sections){
      if(Object.hasOwn(section,key))lower(section[key],prefix+key);
    }
    if(section===plan && plan.practice?.rotation)lower(plan.practice.rotation,'practice.rotation');
  }
}
