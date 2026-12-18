import { check, fields, integer } from "./checks.js?v=23";

// Format 3 authors select public components. State-to-sound bindings stay local.
export function validatePresentation(d) {
  const p=d.presentation;
  if (p===undefined) return;
  fields(p,"presentation",["goal","primary","accent","rival","spotlight","progress","streakEvery","sounds"]);
  const {show,extra={}}=d.scoreboard;
  const numeric=key=>typeof key==="string" && Object.hasOwn(extra,key) && extra[key].startsWith("$memory.");
  if ("goal" in p) {
    fields(p.goal,"presentation.goal",["metric","min","unless"]);
    if("unless" in p.goal)check(Object.entries(d.settings??{}).some(([k,s])=>s.type==="boolean" && p.goal.unless==="$settings."+k),"presentation.goal.unless","choose a boolean setting");
    const {metric,min}=p.goal;
    check(d.scope==="match" && Object.keys(d.rows).length===1 && (numeric(metric) || show.includes(metric)),
      "presentation.goal.metric","choose a single team's public count");
    if(typeof min==="string")check(Object.entries(d.settings??{}).some(([k,s])=>
      min==="$settings."+k && s.type==="integer" && !s.unit),"presentation.goal.min","choose a count setting");
    else integer(min,"presentation.goal.min",1,1000000);
  }
  if ("primary" in p) check(show.includes(p.primary),"presentation.primary","choose a shown row metric");
  for(const key of ["accent","rival"])if(key in p)check(["lime","gold","ice","violet"].includes(p[key]),"presentation."+key,"unknown accent");
  if ("spotlight" in p) check(numeric(p.spotlight),"presentation.spotlight","choose a public counter");
  if ("streakEvery" in p) integer(p.streakEvery,"presentation.streakEvery",2,100);
  if ("progress" in p) {
    fields(p.progress,"presentation.progress",["metric","total"]);
    const {metric,total}=p.progress;
    check(show.includes(metric) || numeric(metric),"presentation.progress.metric","choose a public metric");
    if (typeof total==="string") {
      check(Object.entries(d.settings ?? {}).some(([k,s])=>total==="$settings."+k && s.type==="integer" && !s.unit),
        "presentation.progress.total","choose a count setting");
    } else integer(total,"presentation.progress.total",1,3600);
  }
  if ("sounds" in p) {
    check(d.scope==="match","presentation.sounds","use shared states");
    fields(p.sounds,"presentation.sounds",Object.keys(d.states));
    for (const [key,value] of Object.entries(p.sounds))
      check(["release","reset","go","bonus","bank","bust","miss"].includes(value),"presentation.sounds."+key,"unknown cue");
  }
}

export function arenaView(snapshot,settings) {
  const {definition:d,turn}=snapshot,p=d.presentation ?? {};
  const arena={rival:p.rival ?? "coral",accent:p.accent ?? "lime",ranked:!!(snapshot.series || d.scoreboard.rankBy),
    active:turn?.active ?? [],next:turn?.next,owner:turn?.owner,opening:turn?.opening};
  if (p.primary && !(snapshot.physical && p.primary==="bestMs")) arena.primary=p.primary;
  if (p.spotlight) arena.spotlight=p.spotlight;
  if (p.progress && !(snapshot.physical && p.progress.metric==="bestMs")) {
    const {metric,total}=p.progress;
    const k=typeof total==="string" && total.slice(10);
    arena.progress={metric,total:k ? settings[k] ?? d.settings[k].default : total};
  }
  if (p.streakEvery) arena.streaks=snapshot.scores.map(row=>row.hitStreak ?? 0);
  return arena;
}
