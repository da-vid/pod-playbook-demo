// Decide disputed finishes at the same precision as the board.
export const hundredths=ms=>Math.round(ms/10);
export const seconds=ms=>(hundredths(ms)/100).toFixed(2);

function extreme(lanes,select){
  const time=select(...lanes.map(l=>hundredths(l.time)));
  return lanes.filter(l=>hundredths(l.time)===time);
}

export function settleSeries(lanes,bestOf){
  const first=extreme(lanes,Math.min);
  if(first.length!==1)return {message:"Tied first · Replay this race.",marked:first,color:"attention"};
  const winner=first[0];
  winner.points++;
  const done=2*winner.points>bestOf || wins(lanes)===bestOf;
  return {done,message:winner.name+" wins the race. Reset for the next start.",marked:first,color:"special"};
}
export const wins=lanes=>lanes.reduce((total,l)=>total+l.points,0);

export function settleElimination(lanes,lives,round){
  const active=lanes.filter(l=>!l.out);
  const last=extreme(active,Math.max);
  if(last.length!==1)return {message:"Tied for last · Replay with no life lost.",marked:last,color:"attention"};
  const loser=last[0];
  loser.losses=(loser.losses??0)+1;
  if(loser.losses===lives)loser.out=round;
  const message=loser.name+(loser.out?" is out.":" loses a life.")+" Reset for the next start.";
  return {done:!!loser.out && active.length===2,message,marked:last,color:"avoid"};
}
