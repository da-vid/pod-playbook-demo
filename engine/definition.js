import { prepare } from "./format-4.js?v=100";
import { validateFormat3 } from "./format-3.js?v=100";

// Validate the same document accepted by the browser preview and the runner.
export const METRICS = {
  points: "Points", bestMs: "Best time", hits: "Hits", early: "False starts",
  wrong: "Wrong taps", misses: "Misses", attempts: "Attempts",
};

function requireValue(condition, path, message) {
  if (!condition) throw new Error(`${path}: ${message}`);
}

function object(value, path, keys) {
  requireValue(value && typeof value === "object" && !Array.isArray(value), path, "expected an object");
  if (keys) for (const key of Object.keys(value)) {
    requireValue(keys.includes(key), `${path}.${key}`, "unknown field");
  }
}

function label(value, path) {
  requireValue(typeof value === "string" && value.trim().length > 0, path, "expected a nonempty name");
}

function integer(value, path, min = 1) {
  requireValue(Number.isSafeInteger(value) && value >= min, path, `expected an integer ≥ ${min}`);
}

function uniqueList(values, path) {
  requireValue(Array.isArray(values) && values.length > 0, path, "expected a nonempty list");
  requireValue(new Set(values).size === values.length, path, "entries must be unique");
}

function milliseconds(ms, path) {
  const range = Array.isArray(ms) ? ms : [ms, ms];
  requireValue(range.length === 2, path, "expected milliseconds or [minimum, maximum]");
  for (const n of range) {
    requireValue(Number.isFinite(n) && n >= 1 && n <= 86_400_000, path, "use 1 to 86400000 milliseconds");
  }
  requireValue(range[0] <= range[1], path, "minimum exceeds maximum");
}

// Match documents share the lane roster and scoreboard with the v1 drills.
// A single state handles each event for the whole match.
function validateMatch(d) {
  object(d.states, "states");
  object(d.controls, "controls");
  const identifier = (name) => /^[A-Za-z][A-Za-z0-9_-]*$/.test(name) && !Object.hasOwn(Object.prototype, name);
  for (const [id, text] of Object.entries(d.controls)) {
    requireValue(identifier(id), "controls", "invalid control name");
    label(text, "controls." + id);
  }
  requireValue(typeof d.start === "string" && Object.hasOwn(d.states, d.start), "start", "unknown match state");
  requireValue(d.lanes.every((lane) => lane.players.length === 1), "lanes", "use one scoring entry per buzzer team");
  if (d.setup !== undefined) {
    object(d.setup, "setup", ["playerCount"]);
    integer(d.setup.playerCount, "setup.playerCount");
    requireValue(d.setup.playerCount <= d.lanes.length, "setup.playerCount", "exceeds the number of defined players");
  }
  if (d.scoreboard !== undefined) {
    object(d.scoreboard, "scoreboard", ["show", "rankBy"]);
    requireValue(Array.isArray(d.scoreboard.show) && d.scoreboard.show.length === 1 && d.scoreboard.show[0] === "points", "scoreboard.show", "match preview supports points");
    requireValue(d.scoreboard.rankBy === undefined || d.scoreboard.rankBy === "points", "scoreboard.rankBy", "use points");
  }
  for (const [id, state] of Object.entries(d.states)) {
    const path = "states." + id;
    requireValue(identifier(id), path, "invalid state name");
    object(state, path, ["light", "prompt", "on"]);
    if (state.prompt !== undefined) label(state.prompt, path + ".prompt");
    if (state.light !== undefined) requireValue(["all", "claimed"].includes(state.light), path + ".light", "choose all or claimed");
    object(state.on, path + ".on");
    for (const [event, rule] of Object.entries(state.on)) {
      const key = path + ".on." + event;
      requireValue(event === "tap" || (event.startsWith("coach.") && Object.hasOwn(d.controls, event.slice(6))), key, "unknown event");
      object(rule, key, ["go", "claim", "points", "saveCall", "undoCall", "question"]);
      requireValue(typeof rule.go === "string" && Object.hasOwn(d.states, rule.go), key + ".go", "unknown state");
      if (rule.claim !== undefined) requireValue(rule.claim === "clear" || (rule.claim === "tapper" && event === "tap"), key + ".claim", "choose clear or claim the tapping team");
      if (rule.points !== undefined) requireValue(Number.isSafeInteger(rule.points), key + ".points", "expected whole points");
      if (rule.question !== undefined) requireValue(rule.question === "next", key + ".question", "use next");
      if (rule.saveCall !== undefined) requireValue(rule.saveCall === true && event !== "tap" && !rule.question, key + ".saveCall", "only coach calls within a question can be saved");
      if (rule.undoCall !== undefined) requireValue(rule.undoCall === true && event !== "tap" && Object.keys(rule).length === 2, key + ".undoCall", "use undoCall with only a go target");
    }
  }
  return d;
}

export function validateDefinition(d, settings) {
  if (d?.version === 4) return validateFormat3(prepare(d),settings);
  if (d?.version === 3) return validateFormat3(d, settings);
  object(d, "drill");
  const match = d.version === 2 && d.scope === "match";
  requireValue(match || d.version === 1, "version", "expected v1, v2 or v3 rules");
  const common = ["version", "name", "instructions", "lanes", "scoreboard", "start", "states"];
  for (const key of ["tapFeedback","pulseChoices"]) {
    if (key in d) requireValue(typeof d[key] === "boolean",key,"expected boolean");
    common.push(key);
  }
  object(d, "drill", common.concat(match ? ["scope", "controls", "setup"] : ["turns", "durationMs"]));
  label(d.name, "name");
  if (d.instructions !== undefined) label(d.instructions, "instructions");
  requireValue(Array.isArray(d.lanes) && d.lanes.length > 0, "lanes", "define at least one lane");
  const pods = new Set();
  const players = new Set();
  d.lanes.forEach((lane, index) => {
    const path = `lanes[${index}]`;
    object(lane, path, ["pods", "players", "color"]);
    for (const [key, used] of [["players", players], ["pods", pods]]) {
      uniqueList(lane[key], `${path}.${key}`);
      for (const name of lane[key]) {
        label(name, `${path}.${key}`);
        requireValue(!used.has(name), `${path}.${key}`, `${name} already belongs to a lane`);
        used.add(name);
      }
    }
    if (lane.color !== undefined) {
      requireValue(typeof lane.color === "string" && /^#[\da-f]{6}$/i.test(lane.color), `${path}.color`, "expected #RRGGBB");
    }
  });
  if (match) return validateMatch(d);
  object(d.states, "states");
  const stateRef = (name, path) => requireValue(typeof name === "string" && Object.hasOwn(d.states, name), path, `unknown state "${name}"`);
  stateRef(d.start, "start");
  if (d.durationMs !== undefined) {
    integer(d.durationMs, "durationMs");
    milliseconds(d.durationMs, "durationMs");
  }
  if (d.turns !== undefined) {
    object(d.turns, "turns", ["perPlayer", "sets", "betweenSets"]);
    integer(d.turns.perPlayer, "turns.perPlayer");
    if (d.turns.sets !== undefined) integer(d.turns.sets, "turns.sets");
    if (d.turns.betweenSets !== undefined) stateRef(d.turns.betweenSets, "turns.betweenSets");
  }
  if (d.scoreboard !== undefined) {
    object(d.scoreboard, "scoreboard", ["show", "rankBy"]);
    uniqueList(d.scoreboard.show, "scoreboard.show");
    for (const key of d.scoreboard.show) requireValue(typeof key === "string" && Object.hasOwn(METRICS, key), "scoreboard.show", `unknown metric "${key}"`);
    if (d.scoreboard.rankBy !== undefined) {
      requireValue(["points", "bestMs"].includes(d.scoreboard.rankBy), "scoreboard.rankBy", "choose points or bestMs");
    }
  }
  function transition(t, path, state, timed) {
    object(t, path, timed ? ["ms", "record", "points", "go"] : ["record", "points", "go"]);
    if (t.go !== "$end") stateRef(t.go, path + ".go");
    if (timed) milliseconds(t.ms, path + ".ms");
    if (t.record !== undefined) {
      requireValue(["hit", "early", "wrong", "miss"].includes(t.record), path + ".record", "unknown outcome");
      requireValue(t.record !== "hit" || state.light !== undefined, path + ".record", "a timed hit requires a light");
    }
    if (t.points !== undefined) requireValue(Number.isSafeInteger(t.points), path + ".points", "expected whole points");
  }
  for (const [name, state] of Object.entries(d.states)) {
    const path = "states." + name;
    requireValue(/^[A-Za-z][A-Za-z0-9_-]*$/.test(name), path, "use a state name starting with a letter");
    object(state, path, ["prompt", "light", "on", "after"]);
    if (state.prompt !== undefined) label(state.prompt, path + ".prompt");
    if (state.light !== undefined) {
      const pick = state.light;
      requireValue(["random", "randomOther"].includes(pick) || d.lanes.every((l) => l.pods.includes(pick)), path + ".light", "choose random, randomOther or a pod in the lane");
      if (pick === "randomOther") requireValue(d.lanes.every((l) => l.pods.length >= 2), path + ".light", "randomOther needs two pods per lane");
    }
    if (state.on !== undefined) {
      object(state.on, path + ".on", ["tap", "targetTap", "otherTap", "ready"]);
      for (const [event, t] of Object.entries(state.on)) {
        if (event === "targetTap" || event === "otherTap") requireValue(state.light, path + ".on." + event, "this event requires a lit target");
        transition(t, path + ".on." + event, state, false);
      }
    }
    if (state.after !== undefined) transition(state.after, path + ".after", state, true);
    requireValue(state.after || Object.keys(state.on ?? {}).length, path, "provide an event or timer");
  }
  return d;
}
