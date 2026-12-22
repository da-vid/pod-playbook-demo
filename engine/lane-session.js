import {localTransition} from "./parallel.js?v=100";
import { FINISH_MS } from "./visual-cues.js?v=79";
import { sampleChoice } from "./random-draw.js?v=100";
import { newLane, enter, tapLane, expire } from "./transitions.js?v=100";
import { durationSeconds, repGoal } from "./format-3.js?v=100";

export function createLaneSession(definition, settings, render, clock, choose, nextRunId, session={}) {
  const mode=definition.match.station && session.mode;
  const goal=mode==="continuous" || mode==="time" ? null : repGoal(definition,settings);
  const duration=goal || mode==="continuous" ? Infinity : mode==="time" ? session.seconds*1000 : durationSeconds(definition, settings)*1000;
  const fresh = () => definition.lanes.map(lane => newLane(lane, definition.rows[lane.id]));
  // Resolve pre-run options once. Never mutate the portable drill or change
  // a deadline halfway through a lane.
  const states=structuredClone(definition.states);
  const resolve=value=>{
    if(typeof value!=="string")return value;
    const key=value.slice("$settings.".length);
    return settings[key] ?? definition.settings[key].default;
  };
  for (const state of Object.values(states)) {
    if(state.draw && state.after && definition.match.deadlines && !resolve(definition.match.deadlines)){
      delete state.after;
      for(const light of state.lights)delete light.effect;
      state.hold=true;
    }
    const timer=state.after?.[0];
    if (!timer) continue;
    timer.ms=resolve(timer.ms);
    const condition=timer?.ms?.if?.[0];
    if (typeof condition==="string") {
      const key=condition.slice("$settings.".length);
      const enabled=settings[key] ?? definition.settings[key].default;
      timer.ms=timer.ms.if[enabled ? 1 : 2];
    }
    if(timer.ms?.if){
      const [condition,fast,slow]=timer.ms.if;
      timer.ms.if=[condition,resolve(fast),resolve(slow)];
    }
  }
  const context = {
    states, goal, match: definition.match, start:definition.start,
    choose: choose ?? (request => sampleChoice(request,clock.random())),
  };
  const local=definition.parallel && localTransition(definition,settings,context);
  let lanes = fresh(), phase = "idle", timer, goAt, generation = 0;
  let pausedAt, previousPhase, restart = 0;
  const active = () => ["countdown", "play", "finish", "paused"].includes(phase);

  const elapsed = () => Math.min(duration, Math.max(0, Math.floor(clock.now() - (goAt ?? Infinity))));
  function publish() {
    const scores = lanes.map(l => ({ ...l.score }));
    const best = Math.max(...scores.map(s => s.points));
    const leaders = definition.scoreboard.rankBy ? scores.filter(s => s.points === best).map(s => s.id) : [];
    const effect = phase === "finish" ? "finish" : phase === "countdown" ? "readySetGo" : null;
    const elapsedMs = pausedAt ?? elapsed();
    render({ definition, phase, effect, runId: context.runId, elapsedMs, remaining: !Number.isFinite(duration) ? null : duration - elapsedMs,
      ...(goal && {repGoal:goal}),
      lanes: structuredClone(lanes.map(({resume, mixes, deal, local, ...lane}) => phase === "paused" ? {...lane,lights:[]} : lane)), scores, leaders });
  }

  function cancel() {
    generation++;
    clock.clearTimeout(timer);
  }

  function schedule(dueMs, callback) {
    cancel();
    if(!Number.isFinite(dueMs))return;
    const token = generation;
    timer = clock.setTimeout(() => {
      if (generation === token) callback();
    }, Math.max(0, Math.ceil(goAt + dueMs - clock.now())));
  }

  function clearCues() {
    cancel();
    lanes = lanes.map(({resume, feedback, ...l}) => ({ ...l, lights: [], draw: {}, state: null, dueMs: null }));
  }

  function finish() {
    clearCues();
    phase = definition.match.after ? "finish" : "done";
    if (phase === "finish") schedule((goal ? elapsed() : duration) + FINISH_MS, () => { phase = "done"; publish(); });
    publish();
  }

  function nextDeadline() {
    return Math.min(duration, ...lanes.map(l => l.dueMs ?? duration));
  }

  function stop() {
    if (!active()) return;
    pausedAt ??= elapsed();
    clearCues();
    phase = "stopped";
    publish();
  }

  function changeLanes(transition) {
    // Commit the whole step only if every requested choice was eligible.
    try {
      lanes = lanes.map(transition);
    } catch (error) {
      stop();
      throw error;
    }
  }

  function update(pod, deviceMs, cueId) {
    if (phase !== "play") return;
    const at = clock.now() - goAt;
    const receiver = lanes.find(l => l.pods.includes(pod));
    // Deadlines are logical times. Process equal lane deadlines in declaration
    // order, but never award a miss at the match boundary.
    let due = nextDeadline();
    const expired = due <= at;
    while (due <= at) {
      if (due === duration) return finish();
      changeLanes(l => l.dueMs === due ? (local ? local(l,due,"deadline") : expire(l, context)) : l);
      due = nextDeadline();
    }
    // Identity covers taps delivered before the overdue callback. expiredMs
    // covers a callback that already replaced the cue at this same instant.
    if (receiver && lanes.includes(receiver) && receiver.expiredMs !== at &&
        (cueId === undefined || receiver.lights.some(l => l.pod === pod && l.cueId === cueId))) {
      changeLanes(l => l === receiver ? (local ? local(l,at,"tap",pod) : tapLane(l, pod, deviceMs, at, context)) : l);
    } else if (pod !== undefined && !expired) return;
    if(goal && (definition.match.repSet.accuracy ? lanes[0].score.attempts : lanes[0].score.points)>=goal)return finish();
    schedule(nextDeadline(), update);
    publish();
  }

  function begin() {
    phase = "play";
    changeLanes(l => local ? local(l,0,"start") : enter(l, definition.start, 0, context));
    update();
  }

  return {
    publish,
    advance() {
      if (active()) return;
      pausedAt = undefined;
      context.runId = nextRunId();
      lanes = fresh();
      const delay = definition.match.before ? 3000 : 0;
      goAt = clock.now() + delay;
      if (!delay) return begin();
      phase = "countdown";
      schedule(0, begin);
      publish();
    },
    pause() {
      if (phase !== "play" && phase !== "countdown") return;
      previousPhase = phase;
      pausedAt = elapsed();
      cancel();
      phase = "paused";
      publish();
    },
    resume() {
      if (phase !== "paused") return;
      const at = pausedAt;
      pausedAt = undefined;
      phase = previousPhase;
      if (phase === "countdown") {
        goAt = clock.now()+3000;
        schedule(0,begin);
        return publish();
      }
      goAt = clock.now()-at;
      // A result is already scored. Restart its prepared successor, never
      // re-enter the draw or advance an exact-count set on recovery.
      restart++;
      lanes = lanes.map(current => {
        // Local match deadlines are absolute active time. The pause moved
        // goAt, so only invalidate outstanding radio packets.
        if(local)return {...current,lights:current.lights.map(l=>({...l,cueId:l.cueId+":r"+restart}))};
        const lane = current.resume ?? current;
        const dueMs = lane.dueMs === null ? null : at + (lane.dueMs-lane.enteredMs);
        const lights = lane.lights.map(l => ({
          ...l, cueId:l.cueId+":r"+restart, ...(l.effect && {enteredMs:at}),
        }));
        return {...lane,lights,enteredMs:at,dueMs};
      });
      update();
    },
    tap: update,
    stop,
    dispose: cancel,
  };
}
