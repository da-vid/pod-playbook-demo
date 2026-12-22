import { pulsePeriod, changesBrightness } from "./engine/feedback.js?v=79";
import { matchCue, sampleCue } from "./engine/visual-cues.js?v=79";
import { renderLights } from "./pod-kit.js?v=100";
import { effectFrame } from "./pod-effects.js?v=100";
import { systemClock } from "./engine/clock.js";
import { colorAt, placementOrder } from "./placement-palette.js";

export function placementColors(definition, channel = "screen") {
  const roles=placementOrder(definition.lanes.flatMap(l=>l.pods));
  return new Map(roles.map((role,i)=>[role,colorAt(i)[channel]]));
}

export function placementRows(definition, labels) {
  const colors = placementColors(definition);
  let index = 0;
  return definition.lanes.map(lane => ({
    name: definition.rows[lane.id] ?? lane.id,
    pods: lane.pods.map(role => ({ role, label: labels[index++], color: colors.get(role) })),
  }));
}

// The runner has already validated the rules. Only device-facing primitives
// and the public score display affect whether this kit can play the draft.
export function hardwareBlocker(definition) {
  const { scoreboard, match, states } = definition;
  if (scoreboard.show.includes("bestMs") && scoreboard.show.length === 1 && !Object.keys(scoreboard.extra ?? {}).length) {
    return "Timing-only scores need the simulator until device timing is verified.";
  }
  if ((match.before && match.before !== "readySetGo") || (match.after && !["finish","podium"].includes(match.after))) {
    return "This cue preset is unavailable on pods.";
  }
  for (const state of Object.values(states)) {
    for (const light of state.lights ?? []) {
      if (![undefined,"held","timed"].includes(light.mode)) return "Unsupported pod light mode.";
      if (light.effect && ((!pulsePeriod(light.effect) && !["fade","flash","countdown","dim","steady","timerFade"].includes(light.effect)) || light.mode === "timed")) {
        return "This light effect needs a supported held light.";
      }
    }
  }
  return null;
}

// Only the engine's next deadline can interrupt play. A coach decision or
// untimed tap can wait indefinitely. Output animation uses a separate clock.
export function guardPodClock(isLive, interrupt, clock = systemClock, wall = Date.now) {
  let pending;
  function interrupted() {
    if (!pending || !isLive() || wall() <= pending.deadline + 500) return false;
    interrupt();
    return true;
  }
  return {
    ...clock, interrupted,
    clearTimeout(id) {
      if (pending?.id === id) pending = undefined;
      clock.clearTimeout(id);
    },
    setTimeout(fn, delay) {
      const next = { deadline: wall() + delay };
      pending = next;
      next.id = clock.setTimeout(() => {
        if (pending !== next || interrupted()) return;
        pending = undefined;
        fn();
      }, delay);
      return next.id;
    },
  };
}

// The radio supplies a packet type and (sometimes) an interval, never a cue ID.
// Compare it with the current command before passing a logical activation to the runner.
export function ignoredReason(packet, light) {
  const changingBrightness = changesBrightness(light?.effect) && packet.brightnessOnly && packet.cue === light.cueId;
  if (packet.pending && !changingBrightness) return "write pending";
  const timed = light?.mode === "timed";
  const expected = !light ? "dark tap" : timed ? "tap to off" : "lit tap";
  if (packet.kind !== expected) return "unexpected packet type";
  if (timed && packet.cue !== light.cueId) return "superseded command";
  if (timed && packet.deviceMs > Math.ceil(packet.at - packet.issued)) return "interval predates command";
}

export function createPodRun(kit, game, clock = systemClock) {
  let bindings, snapshot, log, setTimer, placement;
  let placing = false, active = false;

  function bind(next, assigned) {
    const reason = hardwareBlocker(next.definition);
    if (reason) throw new Error(reason);
    const labels = kit.labels;
    const pods = placementRows(next.definition, labels).flatMap(row => row.pods);
    if (labels.length < pods.length) throw new Error("Connect " + pods.length + " pods before starting.");
    const map = new Map(pods.map(({label,role}) => [assigned ? assigned[role] : label,role]));
    if (map.size !== pods.length || [...map.keys()].some(label => !labels.includes(label))) {
      throw new Error("Check pod assignments. Use a different connected pod for each position.");
    }
    return map;
  }

  function flood(color) {
    return Promise.allSettled([...bindings].map(([label, role]) =>
      kit.light(label, typeof color === "string" ? color : color.get(role) ?? null,false,null,placing)));
  }

  function record(event) {
    if (log.events.length < 20000) log.events.push(event);
    else log.truncated = true;
  }

  function event(packet) {
    if (!active || !bindings.has(packet.label)) return;
    const role = bindings.get(packet.label);
    if (packet.type !== "packet") return record({ ...packet, role });
    const lane = snapshot.lanes.find(l => l.pods.includes(role));
    if (!lane) return; // Unused position in the last heat.
    const light = lane.lights.find(l => l.pod === role);
    const ignored = snapshot.phase !== "play" ? snapshot.phase : snapshot.cueAge !== undefined ? "decoration"
      : snapshot.feedback || lane.feedback ? "feedback" : ignoredReason(packet, light);
    record({ ...packet, role, ignored });
    // A repeated green may reset the device clock without a visible change.
    const timed = light?.mode === "timed" && !packet.rearmed;
    if (!ignored) game.tap(role, timed ? packet.deviceMs : null, light?.cueId);
  }

  // This output timer never advances the drill. The engine owns the transition
  // at the deadline and invalidates every old timer when publishing a frame.
  function playLights(next) {
    const origin = clock.now() - next.elapsedMs;
    function paint() {
      if (!active || snapshot !== next) return;
      const { frame, nextMs } = effectFrame(next, clock.now() - origin);
      if (Number.isFinite(nextMs)) setTimer = clock.setTimeout(paint, Math.ceil(nextMs));
      return renderLights(kit, frame, bindings);
    }
    return paint();
  }

  function apply(next) {
    if (!active) return;
    snapshot = next;
    const { phase, runId, elapsedMs, scores, lanes } = next;
    record({ type: "frame", at: clock.now(), phase, runId, elapsedMs, scores,
      state: next.state, extra: next.extra, choices: next.choices,
      lanes: lanes.map(({ id, entry, draw, dueMs, last }) => ({ id, entry, draw, dueMs, last })) });
    clock.clearTimeout(setTimer);
    if (phase === "paused") return kit.dark();
    const frames = matchCue(next);
    if (frames) {
      const origin = clock.now() - (next.cueAge ?? 0);
      function paint() {
        if (!active || snapshot !== next) return;
        const {colors,nextMs} = sampleCue(frames,clock.now()-origin);
        if (Number.isFinite(nextMs)) setTimer=clock.setTimeout(paint,Math.ceil(nextMs));
        return flood(colors);
      }
      return paint();
    }
    if (phase === "play") return playLights(next);
    active = false;
    return kit.dark();
  }

  function cancelPlacement() {
    if (!placing) return;
    placing = false;
    return kit.dark();
  }

  return {
    event, apply, cancelPlacement,
    silence(){
      if(!active)return;
      clock.clearTimeout(setTimer);
      return kit.dark();
    },
    get active() { return active; },
    get placing() { return placing; },
    get labelsByRole() { return new Map([...bindings].map(([label, role]) => [role, label])); },
    get placement() { return placing ? placement : null; },
    get log() { return log; },
    placeColors(colors) {
      bindings=new Map([...colors.keys()].map(label=>[label,label]));
      placing=true;
      placement=colors;
      return flood(colors);
    },
    place(next, selected, assigned) {
      bindings = bind(next, assigned);
      placing = true;
      placement = selected ? new Map(selected.map(role => [role, "#ffffff"])) : placementColors(next.definition);
      return flood(selected ? placement : placementColors(next.definition, "led"));
    },
    start(next, revision = null, assigned) {
      bindings = bind(next, assigned);
      placing = false;
      snapshot = next;
      active = true;
      log = { started: new Date().toISOString(), originMs: clock.now(), revision,
        definition: next.definition, durationMs: next.remaining, bindings: Object.fromEntries(bindings), events: [] };
    },
    lost(label, recover = false) {
      if ((!active && !placing) || !bindings.has(label)) return false;
      if (active) {
        record({ type: "loss", at: clock.now(), label });
        if (recover && snapshot.phase !== "finish") game.pause();
        else game.stop();
      }
      cancelPlacement();
      return true;
    },
  };
}
