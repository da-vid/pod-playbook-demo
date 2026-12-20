import { pulse, resultLights } from "./feedback.js?v=79";
import { systemClock } from "./clock.js";

function canApply(rule, context, event) {
  if (rule.undoCall) return context.previous?.state === rule.go && context.previous.question === context.question;
  return rule.points === undefined || context.claimant !== null || (rule.claim === "tapper" && event.team !== undefined);
}

function applyRule(state, rule, ctx, event) {
  if (rule.undoCall) {
    const { question, claimant, points } = ctx.previous;
    return { question, claimant, points, previous: null };
  }
  const recipient = rule.claim === "tapper" ? event.team : ctx.claimant;
  const points = ctx.points.map((value, i) => i === recipient ? value + (rule.points ?? 0) : value);
  const previous = rule.saveCall ? { state, question: ctx.question, claimant: ctx.claimant, points: ctx.points } : null;
  return { points, claimant: rule.claim === "clear" ? null : recipient,
    question: ctx.question + (rule.question === "next" ? 1 : 0), previous };
}

export function createMatchSession(definition, render, clock = systemClock) {
  const roster = definition.lanes.slice(0, definition.setup?.playerCount ?? definition.lanes.length);
  const initial = { claimant: null, question: 1, points: roster.map(() => 0), previous: null };
  let state = definition.start, context = initial, phase = "idle";

  let enteredAt = 0, awarded=false;
  function accepts(event) {
    const rule = definition.states[state].on[event.type];
    return Boolean(rule && canApply(rule, context, event));
  }

  function publish() {
    const rules = definition.states[state];
    const playing = phase === "playing";
    const scores = roster.map((l, i) => ({ name: l.players[0], points: context.points[i] }));
    const high = Math.max(...context.points);
    const claimant = context.claimant === null ? null : scores[context.claimant].name;
    render({ definition, phase, remaining: null, scores,
      leaders: definition.scoreboard?.rankBy ? scores.filter((s) => s.points === high).map((s) => s.name) : [],
      match: { state, question: context.question, claimant, prompt: rules.prompt,
        available: playing ? Object.keys(definition.controls).filter((id) => accepts({ type: "coach." + id })) : [] },
      lanes: roster.map((l, i) => {
        const litPods = playing && (rules.light === "all" || (rules.light === "claimed" && context.claimant === i)) ? l.pods : [];
        const acceptsTap = playing && accepts({ type:"tap",team:i });
        const lights = litPods.map(pod => ({pod,color:l.color ?? "#008000",mode:"held",cueId:enteredAt+":"+pod,
          ...(acceptsTap && definition.pulseChoices !== false && pulse(enteredAt))}));
        if (playing && awarded && context.claimant===i && !rules.light && !acceptsTap) {
          lights.push(...resultLights("correct",l.pods,l.pods[0],enteredAt));
        }
        return {player:l.players[0],state:null,played:0,last:null,litPods,acceptsTap,lights};
      }),
    });
  }
  function send(event) {
    if (phase !== "playing" || !accepts(event)) return;
    const rule = definition.states[state].on[event.type];
    awarded=rule.points>0;
    context = applyRule(state, rule, context, event);
    state = rule.go;
    enteredAt = clock.now();
    publish();
  }
  return {
    publish,
    advance() {
      if (phase === "playing") return;
      state = definition.start;
      context = initial;
      awarded=false;
      phase = "playing";
      enteredAt = clock.now();
      publish();
    },
    tap(pod) {
      const team = roster.findIndex((l) => l.pods.includes(pod));
      if (team !== -1) send({ type: "tap", team });
    },
    coach(id) { if (Object.hasOwn(definition.controls, id)) send({ type: "coach." + id }); },
    stop() {
      if (phase !== "playing") return;
      phase = "stopped";
      publish();
    },
  };
}
