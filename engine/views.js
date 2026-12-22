import { arenaView } from "./presentation.js?v=100";
// Separate projections. The virtual court is private to the coach.
export function courtView(snapshot) {
  return snapshot.lanes.flatMap(lane => lane.pods.map(pod => {
    const light = lane.lights.find(l => l.pod === pod);
    if (snapshot.definition.training || snapshot.definition.scope === "match" || snapshot.definition.parallel || lane.feedback) return { lane:lane.id, pod, color:light?.color ?? null, symbol:"",
      cueId:light?.cueId, frames:light?.frames, effect:light?.effect, durationMs:light?.durationMs, enteredMs:light?.enteredMs };
    const state = snapshot.definition.states[lane.state];
    const rule = state?.on?.find(r => !r.when || lane.draw[r.when.eq[1].slice("$draw.".length)] === pod);
    return { lane: lane.id, pod, color: light?.retry ? "#A9B5B6" : light?.color ?? null, cueId: light?.cueId,
      effect:light?.effect, durationMs:light?.durationMs, enteredMs:light?.enteredMs,
      symbol: !light ? "" : light.retry || (rule && !rule.record) ? "↩" : rule?.record === "hit" ? "✓" : "×" };
  }));
}

export function publicView({ continuous, trainingBreak, definition, phase, remaining, elapsedMs, runId, scores, leaders, physical, extra, state, lanes, waiting, instruction, intermission, series, metric, goalMet, repGoal, teamBest, cueOnly }) {
  const ungraded=cueOnly && definition.match.grading;
  const show = ungraded ? [] : definition.scoreboard.show;
  // Project just the active public message, never the source state or other choices.
  function message(name) {
    const instruction = phase === "play" && name && definition.states[name]?.instruction;
    return instruction ? {instruction} : {};
  }
  return {
    title: definition.name, phase, remaining,
    ...(continuous && {continuous:true}),
    elapsedMs: definition.training?.score==="closest" && scores.every(s=>s.tool.order==null) ? 0 : elapsedMs, runId: runId ?? 0,
    ...(repGoal && {repGoal}),
    ...(repGoal && definition.match.repSet.accuracy && {accuracy:true}),
    ...(teamBest!=null && {teamBest}),
    showGo: !waiting && !trainingBreak && definition.match.before === "readySetGo",
    ...(typeof goalMet==="boolean" && !series && {goalMet}),
    ...(physical && { physical: true }),
    ...(definition.scope==="match" && message(state)),
    ...((phase==="play" || (definition.training && phase==="countdown")) && instruction && {instruction}),
    ...(waiting && {waiting:true}),
    ...(intermission && {intermission}),
    ...(definition.scope === "match" && {
      extra: ungraded ? {} : Object.fromEntries(Object.keys(definition.scoreboard.extra ?? {}).map(key => [key,extra[key]])),
      labels: {...definition.scoreboard.labels,...(series && metric && {points:metric})},
    }),
    rows: scores.map(score => ({
      name: score.name,
      ...(score.tool && {tool:score.tool}),
      ...(ungraded && {practiceReps:Number(score.tool.value)}),
      // Only publish an active split. An unfinished rep from a previous heat
      // must never resume when the next group starts.
      ...(score.startedMs!==undefined && !waiting && (!series || score.laneId) &&
        (phase==="play" || phase==="paused") && {repMs:Math.max(0,elapsedMs-score.startedMs)}),
      ...(score.lastRepMs!==undefined && {lastRepMs:score.lastRepMs,bestRepMs:score.bestRepMs}),
      ...(repGoal && score.points>0 && {averageMs:score.totalRepMs/score.points}),
      ...(repGoal && definition.match.repSet.accuracy && {decisions:score.attempts,totalRepMs:score.totalRepMs??0}),
      ...(score.splits && {splits:score.splits}),
      ...(score.multiplier && {multiplier:score.multiplier}),
      ...(definition.scope === "lane" && (!series || score.laneId) && message(lanes?.find(l => l.id === (score.laneId ?? score.id))?.state)),
      ...((!ungraded && series || show.includes("points")) && { points: score.points }),
      ...(!physical && show.includes("bestMs") && { bestMs: score.bestMs }),
      ...(definition.scope === "match" && Object.fromEntries(show.map(key => [key,score[key]]))),
      leading: leaders.includes(score.id),
    })),
  };
}

// Shared matches can expose either a ranked row or just a public counter.
export function scoreSummary(view, row) {
  if(row.tool)return {value:row.tool.value,caption:row.tool.caption};
  if(view.accuracy)return {value:String(row.points),caption:"Correct · "+row.decisions+" / "+view.repGoal+" attempts"};
  if(view.repGoal)return {value:row.averageMs==null ? "—" : (row.averageMs/1000).toFixed(2),caption:"Average (s) · "+row.points+" / "+view.repGoal+" reps"};
  if(row.heldMs!==undefined)return {value:(row.heldMs/1000).toFixed(1),caption:"Seconds held"};
  const labels = {points:"Points", attempts:"Attempts", misses:"Misses", bestStreak:"Best streak",
    hitStreak:"Hit streak", ...view.labels};
  const keys = Object.keys(row).filter(k => k !== "name" && k !== "leading" && k !== "multiplier" && k !== "repMs" && k !== "lastRepMs" && k !== "bestRepMs");
  if (!keys.length) {
    const [caption,value] = Object.entries(view.extra)[0];
    return {caption,value,usedExtra:caption};
  }
  const [main,...others] = keys;
  const singular = { attempts:"Attempt", misses:"Miss" };
  const details = others.map(k => {
    const label = row[k] === 1 && !view.labels[k] && singular[k] || labels[k];
    return row[k] + " " + label.toLowerCase();
  });
  return {value:row[main],caption:[labels[main],...details].join(" · ")};
}

export function resultText(view) {
  if (view.phase === "stopped") return "Stopped";
  if (!["done", "finish"].includes(view.phase)) return "";
  if(view.teamBest!=null)return "Team best · "+(Math.round(view.teamBest/10)/100).toFixed(2)+" s";
  if(view.intermission) return view.intermission;
  if(typeof view.goalMet==="boolean")return view.goalMet ? "You win!" : "Try again";
  const winners = view.rows.filter(row => row.leading);
  if (winners.length > 1) return "Tie game";
  return winners.length && view.rows.length > 1 ? winners[0].name + " wins" : "Match complete";
}

// Only extrapolate presentation time. The runner owns every phase change.
export function viewTime(view, age) {
  const up=view.continuous && !view.waiting;
  const seconds = up ? Math.floor((view.elapsedMs+(view.phase==="play" ? age : 0))/1000) : Math.ceil(Math.max(0, view.remaining - (view.phase === "play" ? age : 0)) / 1000);
  const clock = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const stage = view.waiting && view.phase==="play" ? "Up next" : view.phase === "countdown" ? (age < 1000 ? "Ready" : "Set")
    : view.phase === "play" && view.showGo && view.elapsedMs + age < 650 ? "Go"
    : ({ idle: "Ready", play: "Live", paused: "Paused", stopped: "Stopped", finish: "Finish", done: "Final" })[view.phase];
  return { clock: !up && view.remaining === null ? "" : clock, stage };
}

// Sequence spans all runs within one private channel. Refresh reuses the
// exact frame and time origin, without asking the engine to publish again.
export function scoreboardFeed() {
  let latest, sequence = 0;
  return {
    publish(snapshot, at, settings) {
      latest = { type: "score", sequence: ++sequence, at, view: publicView(snapshot) };
      if (settings) latest.view.arena=arenaView(snapshot,settings);
      return latest;
    },
    hide() { latest = { type: "away" }; return latest; },
    receive(message) { return message?.type === "ready" ? latest : undefined; },
    accept(message) {
      if (message?.type !== "score" || !Number.isSafeInteger(message.sequence) || message.sequence <= sequence) return false;
      sequence = message.sequence;
      return true;
    },
  };
}
