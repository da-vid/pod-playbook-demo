// Whole trips use active session time, never a single pod's reaction interval.
export function measure(score,mark,at){
  if(mark==="start")return {...score,startedMs:at};
  if(!mark || score.startedMs===undefined)return score;
  const {startedMs,...rest}=score;
  if(mark==="cancel")return rest;
  const ms=Math.round(at-startedMs);
  return {...rest,lastRepMs:ms,bestRepMs:Math.min(ms,rest.bestRepMs??ms)};
}
