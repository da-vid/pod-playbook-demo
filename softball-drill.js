export const WIDTH = 12;
export const DEPTH = 10;
export const PODS = ["A", "B", "C", "D"];
export const POINTS = [["start", "Start"], ...PODS.map((pod) => [`pod_${pod.toLowerCase()}`, pod])];
export const SAMPLE = {
  name: "Read, Shuffle, Reset",
  start: { x_ft: 6, y_ft: 5 },
  pod_a: { x_ft: 2, y_ft: 5 },
  pod_b: { x_ft: 4, y_ft: 6 },
  pod_c: { x_ft: 8, y_ft: 6 },
  pod_d: { x_ft: 10, y_ft: 5 },
  sets: 2,
  attempts_per_player_per_set: 6,
  rest_seconds: 30,
  cue_delay_min_seconds: 0.7,
  cue_delay_max_seconds: 1.8,
  tap_timeout_seconds: 3,
  coaching_cue: "Start low with your weight centered, then push off the foot opposite your first step and keep your feet from crossing.",
};

export const NUMBERS = [
  ["sets", "Sets", 2, 3, true],
  ["attempts_per_player_per_set", "Attempts per player per set", 4, 6, true],
  ["rest_seconds", "Rest between sets", 15, 45, true],
  ["cue_delay_min_seconds", "Shortest cue delay", 0.5, 2, false],
  ["cue_delay_max_seconds", "Longest cue delay", 0.5, 2, false],
  ["tap_timeout_seconds", "Tap timeout", 2, 4, false],
];

export const AI_PROMPT = `Design a softball infielder's first-step drill for a clear ${WIDTH} × ${DEPTH} ft area, two alternating players, and four floor pods A–D. Return a single JSON object using the exact field names and types in the example below. Choose a name, positions, timings, and a short coaching cue. The app handles turn order, lighting the target, and scoring.

Measure from the near-left corner. Use whole-foot coordinates for the start and all pods, with x from 2 through 10 and y from 2 through 8. All five positions must differ. A and B go left of the start, C and D go right. Each pod must be 2–4 ft sideways from the start and no more than 1 ft forward or back.

Use 2 or 3 sets, 4–6 attempts per player per set, and 15–45 seconds of rest between sets. Use a random cue delay with both endpoints from 0.5 through 2 seconds and a strictly shorter minimum. Use a 2–4 second tap timeout. Check the positions and timings before responding.

${JSON.stringify(SAMPLE, null, 2)}`;

export function validateDrill(drill) {
  const issues = [];
  const flag = (message, ...points) => issues.push({ message, points });
  for (const [key, label] of [["name", "Drill name"], ["coaching_cue", "Coaching cue"]]) {
    if (typeof drill[key] !== "string" || !drill[key].trim()) flag(`Enter a ${label.toLowerCase()}.`);
  }
  for (const [key, label, min, max, whole] of NUMBERS) {
    const value = drill[key];
    if (!Number.isFinite(value) || value < min || value > max || (whole && !Number.isInteger(value))) {
      flag(`${label} must be ${whole ? "a whole number " : ""}from ${min} to ${max}.`);
    }
  }
  if (drill.cue_delay_min_seconds >= drill.cue_delay_max_seconds) {
    flag("The shortest cue delay must be shorter than the longest delay.");
  }

  const occupied = new Map();
  for (const [key, name] of POINTS) {
    const label = key === "start" ? name : `Pod ${name}`;
    const { x_ft: x, y_ft: y } = drill[key] ?? {};
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 2 || x > WIDTH - 2 || y < 2 || y > DEPTH - 2) {
      flag(`${label} needs whole-foot coordinates. X must be 2–10 and Y must be 2–8.`, key);
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const coordinate = `${x},${y}`;
    if (occupied.has(coordinate)) {
      const [otherKey, otherLabel] = occupied.get(coordinate);
      flag(`${label} overlaps ${otherLabel}.`, key, otherKey);
    } else {
      occupied.set(coordinate, [key, label]);
    }
    if (key === "start" || !Number.isFinite(drill.start?.x_ft) || !Number.isFinite(drill.start?.y_ft)) continue;
    const left = name === "A" || name === "B";
    const dx = left ? drill.start.x_ft - x : x - drill.start.x_ft;
    if (dx < 2 || dx > 4 || Math.abs(y - drill.start.y_ft) > 1) {
      flag(`${label} must be 2–4 ft ${left ? "left" : "right"} of Start and within 1 ft of its depth.`, key);
    }
  }
  return issues;
}

export function parseDrill(text) {
  const input = text.trim();
  if (!input) throw new Error("Paste a drill from ChatGPT or Apple first.");

  let drill;
  try {
    drill = JSON.parse(input);
  } catch {
    const blocks = [...input.matchAll(/^[ \t]*```(?:json)?[ \t]*\r?\n([\s\S]*?)^[ \t]*```[ \t]*\r?$/gim)];
    if (blocks.length === 1) {
      try {
        drill = JSON.parse(blocks[0][1]);
      } catch {
        throw new Error("The pasted code block contains invalid JSON. Copy the full response and try again.");
      }
    } else {
      throw new Error("Paste a single JSON object or a single JSON code block.");
    }
  }

  const keys = [...POINTS.slice(1).map(([key]) => key), "attempts_per_player_per_set"];
  if (!drill || typeof drill !== "object" || Array.isArray(drill) || !keys.some((key) => Object.hasOwn(drill, key))) {
    throw new Error("This JSON does not match the four-pod softball format. Use the prompt below to get a compatible drill.");
  }
  return drill;
}

export const LEGACY_KEY = "blazepod.softball.v1";
const DRILL_PREFIX = "blazepod.softball.drill.";

function readRecord(storage, key) {
  try {
    const drill = JSON.parse(storage.getItem(key));
    return drill && validateDrill(drill).length === 0 ? drill : null;
  } catch {
    return null;
  }
}

export function readLibrary(storage) {
  const library = new Map();
  const legacy = readRecord(storage, LEGACY_KEY);
  if (legacy && Object.keys(SAMPLE).some((key) => JSON.stringify(legacy[key]) !== JSON.stringify(SAMPLE[key]))) {
    library.set(LEGACY_KEY, legacy);
  }
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(DRILL_PREFIX)) continue;
    const drill = readRecord(storage, key);
    if (drill) library.set(key, drill);
  }
  return library;
}

export function saveDrill(storage, existingKey, drill) {
  const key = existingKey ?? `${DRILL_PREFIX}${crypto.randomUUID()}`;
  storage.setItem(key, JSON.stringify(drill));
  return key;
}
