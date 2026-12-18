// Closed grammar for data expressions only. Emit the runner's existing bounded
// operators. Never evaluate source, access host properties or call host code.
const precedence = new Map([
  ['||',1],['&&',2],['==',3],['!=',3],['<',4],['<=',4],['>',4],['>=',4],
  ['+',5],['-',5],['*',6],['%',6],
]);
const operators = {'+':'plus','-':'sub','*':'mul','%':'mod','==':'eq','<':'lt','>=':'gte','&&':'and'};
export const reserved = {lastTapped:'$lastTapped',item:'$item',index:'$index',end:'$end',stay:'$stay',pod:'$event.pod',all:'$pods',elapsed:'$elapsedMs',streak:'$score.hitStreak',true:true,false:false};
const scopes = {event:'event',score:'score',lane:'lane',owners:'owners',zones:'zones',lockedUntil:'lockedUntil',constants:'constants',setting:'settings',group:'lanes',pending:'pending',draw:'draw'};
const invert = x=>({if:[x,false,true]});
function binary(op,a,b){
  if(op==='!=')return invert({eq:[a,b]});
  if(op==='>')return {lt:[b,a]};
  if(op==='<=')return {gte:[b,a]};
  if(op==='||')return {if:[a,true,b]};
  return {[operators[op]]:[a,b]};
}

export function formula(source,{names={},timers=[]}={},path='formula'){
  let offset=0, token, column=0, count=0;
  const fail=reason=>{throw Error(path+' at column '+(column+1)+': '+reason);};
  if(source.length>512)fail('maximum 512 characters');
  const lex=/[a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)*|\d+|'[a-zA-Z0-9#_-]+'|==|!=|>=|<=|&&|\|\||[!+*%?:,()[\]<>-]/y;
  function next(){
    const current=token;
    while(offset<source.length && /\s/.test(source[offset]))offset++;
    column=offset;
    if(offset===source.length){token='';return current;}
    lex.lastIndex=offset;
    const m=lex.exec(source);
    if(!m)fail('invalid token');
    if(++count>128)fail('too many tokens');
    offset=lex.lastIndex;
    token=m[0];
    return current;
  }
  function requireToken(expected){
    if(token!==expected)fail('expected '+expected);
    next();
  }
  function call(name,args){
    const [a,b]=args;
    if(name==='percentDrop' && args.length===3)return {percentDrop:args};
    if(args.length===2){
      if(['min','max','at','index','remaining'].includes(name))return {[name]:args};
      if(name==='includes')return {in:[b,a]};
      if(name==='without')return {without:args};
    }
    if(args.length===1){
      if(name==='reverse')return {reverse:a};
      if(name==='count')return {length:a};
      if(name==='free')return timers.reduce((left,k)=>({without:[left,'$pending.'+k]}),a);
    }
    fail('unsupported call '+name+' with '+args.length+' arguments');
  }
  function sequence(close,depth){
    const items=[];
    if(token!==close){
      for(;;){
        items.push(read(0,depth+1));
        if(token!==',')break;
        next();
      }
    }
    requireToken(close);
    return items;
  }
  function atom(depth){
    const word=next();
    if(word==='('){const inner=read(0,depth+1);requireToken(')');return inner;}
    if(word==='[')return sequence(']',depth);
    if(word==='!')return invert(read(7,depth+1));
    if(word==='-'){const n=read(7,depth+1);return typeof n==='number'?-n:{sub:[0,n]};}
    if(/^\d/.test(word)){
      if(!Number.isSafeInteger(Number(word)))fail('integer out of range');
      return Number(word);
    }
    if(word.startsWith("'"))return word.slice(1,-1);
    if(token==='('){next();return call(word,sequence(')',depth));}
    if(Object.hasOwn(reserved,word))return reserved[word];
    if(Object.hasOwn(names,word))return names[word];
    if(/^lane[.]groups[.][a-zA-Z][a-zA-Z0-9]*$/.test(word))return '$'+word;
    if(word.split('.').length>2)fail('unknown scope');
    const [scope,key]=word.split('.');
    if(key && Object.hasOwn(scopes,scope) && !Object.hasOwn(Object.prototype,key))return '$'+scopes[scope]+'.'+key;
    fail('unknown value '+(word||'at end of input'));
  }
  function read(minimum,depth){
    if(depth>=24)fail('expression too deep');
    let result=atom(depth);
    while(precedence.has(token) && precedence.get(token)>=minimum){
      const op=next();
      result=binary(op,result,read(precedence.get(op)+1,depth+1));
    }
    if(minimum===0 && token==='?'){
      next();
      const yes=read(0,depth+1);
      requireToken(':');
      result={if:[result,yes,read(0,depth+1)]};
    }
    return result;
  }
  next();
  const result=read(0,0);
  if(token)fail('unexpected '+token);
  return result;
}
