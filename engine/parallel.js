import {sharedRules} from "./shared-rules.js?v=100";

// One rule set bound to the first lane's logical pod IDs. Map inputs and
// outputs at the boundary so a quoted state, label or color is never rewritten.
export function localPlan(d){
  const [lane]=d.lanes;
  return {...d,scope:"match",lanes:[lane],rows:{[lane.id]:d.rows[lane.id]},
    layout:{...d.layout,positions:Object.fromEntries(lane.pods.map(p=>[p,d.layout.positions[p]]))}};
}
export function localTransition(d,settings,context){
  const plan=localPlan(d),keys=plan.lanes[0].pods;
  const engines=new Map(d.lanes.map(({id})=>[id,sharedRules(plan,settings,
    request=>context.choose({...request,lane:id}))]));
  return (lane,at,type,pod)=>{
    const rules=engines.get(lane.id);
    const local=rules.step(lane.local??rules.fresh(),at,{type,lane:plan.lanes[0].id,pod:keys[lane.pods.indexOf(pod)]});
    const lights=local.lights.map(light=>{
      const pod=lane.pods[keys.indexOf(light.pod)];
      return {...light,pod,cueId:[context.runId,lane.id,local.entry,pod].join(":")};
    });
    return {...lane,local,lights,state:local.feedback?null:local.state,entry:local.entry,
      feedback:local.feedback?.result,dueMs:local.deadlines[0]?.at??null,
      expiredMs:type==="deadline"?at:null,score:{...local.scores[0],id:lane.id,name:lane.score.name}};
  };
}
