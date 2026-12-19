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
export const indoorSoccer = [
  "diamond-dribble","diamond-dribble-no-taps","v-pull-and-return","shoulder-check","press-and-cut","save-the-rebound",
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
export const starters = [
  ...sharedCourtGames,
  ...sharedGames,
  ...indoorSoftball,
  ...outdoorSoftball,
  ...indoorFlagFootball,
  ...outdoorFlagFootball,
  ...indoorSoccer,
  ...indoorAgility,
  ...fundamentals,
  "green-chase","first-step-showdown","late-call","color-shuffle","bank-or-bust",
].map(id=>({id,url:"drills/"+id+".json?v=74",...(fundamentals.includes(id) && {collection:"fundamentals"})}));
