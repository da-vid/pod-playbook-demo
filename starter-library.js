// The coach library can grow independently of the classic test buttons.
// IDs also key local assignments, links and searches for previous names.
export const indoorAgility = [
  "four-corners","short-shuttle","t-shuttle","switch-chase","odd-one-out","repeat-the-route",
];
export const fundamentals = [
  "first-flash","fast-feet-pair","split-step-start","green-among-red","shuffle-home",
  "double-cut","v-shuffle","box-circuit","crossing-eights","y-break",
  "sprint-return","distance-ladder","l-sprint","zigzag-sprint","short-or-deep",
];
export const indoorVolleyball = ["eyes-up-wall-target","color-call-setter","block-and-peel"];
export const indoorSoccer = [
  "diamond-dribble","v-pull-and-return","shoulder-check","press-and-cut","save-the-rebound",
];
export const indoorFlagFootball = [
  "pocket-escape","qb-progression","snap-count",
  "route-break","double-move","sideline-catch",
  "mirror-and-pull","jump-the-route","contain-the-edge",
];
export const outdoorFlagFootball = ["rollout-pass","option-route","flag-pull-alley"];
export const indoorSoftball = [
  "read-the-changeup","wall-ball-streak","charge-or-set","drop-step","block-or-receive",
  "hunt-your-pitch","two-strike-battle","changeup-timing",
  "dirt-ball-read","tag-up","round-first",
];
export const outdoorSoftball = ["dive-before-dark","pitchers-corners","double-play-feed","outfield-relay"];
export const sharedGames=["rescue-relay","three-flags","high-water"];
export const sharedCourtGames=[
  "steal-the-streak","defend-the-castle","build-a-route","hit-the-jackpot",
  "fire-department","the-floor-is-lava","beat-the-clock-together","musical-lights",
];
export const trainingTools=[
  "quick-drill",
  "finish-line",
  "start-to-finish",
  "out-and-back",
  "lap-counter",
  "most-reps",
  "relay-race",
  "time-trial",
  "back-and-forth",
  "work-and-rest",
  "random-start",
  "color-call",
  "keep-up",
  "team-target",
  "the-chase",
  "closest-to-ten",
  "best-of-five","beat-your-best","every-minute","last-one-standing"
];
export const starters = [
  ...trainingTools,
  "diamond-dribble-no-taps",
  ...sharedCourtGames,
  ...sharedGames,
  ...indoorSoftball,
  ...outdoorSoftball,
  ...indoorFlagFootball,
  ...outdoorFlagFootball,
  ...indoorSoccer,
  ...indoorVolleyball,
  ...indoorAgility,
  ...fundamentals,
  "green-chase","first-step-showdown","late-call","color-shuffle","bank-or-bust",
].map(id=>({id,url:"drills/"+id+".json?v=100",...(fundamentals.includes(id) && {collection:"fundamentals"})}));

// Keep stable IDs for direct links, pins and saved practice. Group only the
// discovery surface so each variation can keep its own equipment and rules.
export const retired=new Set(["charge-or-set","snap-count","sideline-catch"]);
export const variationParents=Object.freeze({
  "best-of-five":"finish-line","last-one-standing":"finish-line",
  "changeup-timing":"first-flash","diamond-dribble":"diamond-dribble-no-taps",
  "tag-up":"dirt-ball-read"
});
export function librarySelection(rows,includeVariations=false){
  const ids=new Set(rows.map(r=>r.id));
  return rows.filter(({id})=>!retired.has(id) && (includeVariations || !ids.has(variationParents[id])));
}
export function variations(rows,id){
  const root=variationParents[id]??id;
  return rows.filter(r=>r.id!==id && (r.id===root || variationParents[r.id]===root));
}
