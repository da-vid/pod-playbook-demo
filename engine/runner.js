import {createTrainingSession} from "./training-session.js?v=100";
import { finale } from "./visual-cues.js?v=79";
import { compose } from "./audition-cues.js?v=35";
import { FEEDBACK_MS, pulse, resultLights, tapResult } from "./feedback.js?v=79";
import { createSharedSession } from "./shared-session.js?v=100";
import { createLaneSession } from "./lane-session.js?v=100";
import { systemClock } from "./clock.js";
import { createMatchSession } from "./match.js?v=79";
import { validateDefinition } from "./definition.js?v=100";

function freezeTree(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return;
  Object.freeze(value);
  Object.values(value).forEach(freezeTree);
}

function delay(ms, clock) {
  return Array.isArray(ms) ? ms[0] + Math.floor(clock.random() * (ms[1] - ms[0])) : ms;
}

function newLane(config) {
  return {
    config, state: null, target: null, previous: null, deadline: Infinity, enteredAt: 0,
    done: false, played: 0, last: null,
    scores: config.players.map((name) => ({ name, points: 0, attempts: 0, hits: 0, misses: 0, early: 0, wrong: 0, bestMs: null })),
  };
}

// Each instance runs one versioned document. A lane only receives taps on its own pods.
export function createDrillRunner(render, clock = systemClock, { choose, maxVersion = 3 } = {}) {
  let session, runId = 0;
  let definition, lanes = [], phase = "idle", matchEnd = Infinity, remaining = null, timer;

  function laneLights(lane,ending) {
    const frames=ending ?? lane.notice;
    if (frames) return lane.config.pods.map(pod=>({
      pod,mode:"held",effect:"ack",frames,enteredMs:lane.enteredAt,
      color:frames[0].colors.get(pod),durationMs:frames.reduce((n,f)=>n+f.ms,0),
    }));
    if (lane.feedback) return lane.feedback.lights;
    if (!lane.target) return [];
    const choice = lane.deadline === Infinity && definition.pulseChoices !== false;
    return [{pod:lane.target, color:lane.config.color ?? "#008000", mode:choice ? "held" : "timed",
      cueId:lane.enteredAt+":"+lane.target, ...(choice && pulse(lane.enteredAt))}];
  }

  function publish() {
    const scores = lanes.flatMap((lane) => lane.scores.map((s) => ({ ...s })));
    const rank = definition.scoreboard?.rankBy;
    const ranked = scores.filter((s) => rank && s[rank] !== null);
    const values = ranked.map((s) => s[rank]);
    const best = rank === "bestMs" ? Math.min(...values) : Math.max(...values);
    const leaders = ranked.filter((s) => s[rank] === best).map((s) => s.name);
    const ending=phase==="finished" ? finale(lanes.flatMap(l=>l.config.pods),{
      tie:leaders.length>1,
      winners:lanes.filter(l=>l.config.players.includes(leaders[0])).flatMap(l=>l.config.pods),
    }) : null;
    render({ definition, phase, remaining, scores, leaders, lanes: lanes.map((l) => ({
      lights:laneLights(l,ending), state: l.state, target: l.target, deadline: l.deadline, done: l.done, played: l.played,
      player: l.config.players[l.played % l.config.players.length], last: l.last && { ...l.last },
    })) });
  }

  function enter(lane, name, now) {
    lane.notice = null;
    lane.enteredAt = now;
    lane.feedback = null;
    lane.state = name;
    lane.target = null;
    lane.deadline = Infinity;
    if (name === null) return;
    const state = definition.states[name];
    if (state.light) {
      const choices = state.light === "randomOther" ? lane.config.pods.filter((p) => p !== lane.previous) : lane.config.pods;
      lane.target = ["random", "randomOther"].includes(state.light) ? choices[Math.floor(clock.random() * choices.length)] : state.light;
      lane.previous = lane.target;
    }
    if (state.after) lane.deadline = now + delay(state.after.ms, clock);
  }

  function transition(lane, rule, now, deviceMs, pod) {
    if (!rule) return;
    const score = lane.scores[lane.played % lane.scores.length];
    score.points += rule.points ?? 0;
    let next = rule.go;
    if (rule.record) {
      const ms = rule.record === "hit" ? (deviceMs ?? Math.round(now - lane.enteredAt)) : null;
      const metric = { hit: "hits", early: "early", wrong: "wrong", miss: "misses" }[rule.record];
      score[metric]++;
      score.attempts++;
      if (ms !== null) score.bestMs = score.bestMs === null ? ms : Math.min(score.bestMs, ms);
      lane.last = { player: score.name, outcome: rule.record, ms };
      lane.played++;
      const turns = definition.turns;
      if (turns) {
        const perSet = turns.perPlayer * lane.scores.length;
        if (lane.played >= perSet * (turns.sets ?? 1)) next = "$end";
        else if (next !== "$end" && lane.played % perSet === 0 && turns.betweenSets) next = turns.betweenSets;
      }
    }
    const result = pod && definition.tapFeedback !== false && tapResult(rule);
    if (result) {
      enter(lane,null,now);
      lane.feedback = {next,lights:resultLights(result,lane.config.pods,pod,now)};
      lane.deadline = now + FEEDBACK_MS;
    } else {
      lane.done = next === "$end";
      enter(lane, lane.done ? null : next, now);
      const waiting=definition.states[lane.state];
      if (rule.record==="miss" && definition.tapFeedback!==false && waiting && !lane.target &&
          !waiting.on?.tap && lane.deadline-now>=290) {
        lane.notice=compose("miss",lane.config.pods);
      }
    }
  }

  function finish(reason, now) {
    phase = reason;
    remaining = Number.isFinite(matchEnd) ? Math.max(0, matchEnd - now) : null;
    clock.clearTimeout(timer);
    for (const lane of lanes) enter(lane, null, now);
    publish();
  }

  function update(event, pod, deviceMs) {
    if (phase !== "playing") return;
    const now = clock.now();
    if (now >= matchEnd) return finish("finished", now);
    for (const lane of lanes) {
      if (lane.done) continue;
      if (lane.feedback) {
        if (now >= lane.deadline) {
          const {next} = lane.feedback;
          lane.done = next === "$end";
          enter(lane,lane.done ? null : next,now);
        }
        continue;
      }
      const state = definition.states[lane.state];
      // A late tap cannot also score the replacement cue in this lane.
      if (now >= lane.deadline) transition(lane, state.after, now);
      else if (event === "ready") transition(lane, state.on?.ready, now);
      else if (event === "tap" && lane.config.pods.includes(pod)) {
        const specific = lane.target && state.on?.[pod === lane.target ? "targetTap" : "otherTap"];
        // A pulsing light restarts the pod clock, so time it on the host.
        const pulsing = lane.deadline === Infinity && definition.pulseChoices !== false;
        transition(lane, specific || state.on?.tap, now, pulsing ? undefined : deviceMs, pod);
      }
    }
    if (lanes.every((l) => l.done)) return finish("finished", now);
    remaining = Number.isFinite(matchEnd) ? matchEnd - now : null;
    const tick = remaining === null ? Infinity : now + (remaining % 1000 || 1000);
    const wake = Math.min(tick, matchEnd, ...lanes.map((l) => l.deadline));
    clock.clearTimeout(timer);
    if (Number.isFinite(wake)) timer = clock.setTimeout(() => update(), Math.max(0, wake - now));
    publish();
  }

  return {
    load(document, settings = {}, sessionOptions = {}) {
      const next = validateDefinition(structuredClone(document), settings);
      if (next.version > maxVersion) throw new Error("This preview does not support v" + next.version + " yet.");
      let prepared = null;
      if (next.version === 3) {
        const create = next.training ? createTrainingSession : next.scope === "match" ? createSharedSession : createLaneSession;
        freezeTree(next);
        prepared = create(next, settings, render, clock, choose, () => ++runId, sessionOptions);
      } else if (next.scope === "match") {
        prepared = createMatchSession(next, render, clock);
      }
      clock.clearTimeout(timer);
      phase = "idle";
      session?.dispose?.();
      session = prepared;
      if (session) {
        session.publish();
        return;
      }
      definition = next;
      lanes = definition.lanes.map(newLane);
      matchEnd = Infinity;
      remaining = definition.durationMs ?? null;
      phase = "idle";
      publish();
    },
    advance() {
      if (session) return session.advance();
      if (!definition) return;
      if (phase === "playing") return update("ready");
      lanes = definition.lanes.map(newLane);
      phase = "playing";
      const now = clock.now();
      matchEnd = now + (definition.durationMs ?? Infinity);
      for (const lane of lanes) enter(lane, definition.start, now);
      update();
    },
    tap(pod, deviceMs, cueId) { if (session) session.tap(pod, deviceMs, cueId); else update("tap", pod, deviceMs); },
    pause() { return session?.pause?.(); },
    resume() { return session?.resume?.(); },
    coach(id, token) { session?.coach?.(id, token); },
    stop() { if (session) return session.stop(); if (phase === "playing") finish("stopped", clock.now()); },
  };
}
