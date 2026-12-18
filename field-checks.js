import { LETTERS } from "./pod-memory.js";

// Keep the coach's letters even when getDevices returns a different order.
export function savedSlots(ids, devices, live, onlyId) {
  return ids.flatMap((id, i) => {
    if (onlyId && id !== onlyId) return [];
    const key = LETTERS[i];
    const device = devices.find(d => d.id === id);
    return device && !live.some(s => s.key === key || s.id === id) ? [{ key, device }] : [];
  }).slice(0, Math.max(0, 6 - live.length));
}

function shuffledRow(row) {
  let bag = [];
  return () => {
    if (!bag.length) bag = [...row];
    return bag.splice(Math.floor(Math.random() * bag.length), 1)[0];
  };
}

// Only count a timed packet once per lit slot. Raw notifications, including
// extras and late arrivals, remain in the session log for independent review.
export async function runSeries(paired, { slots, primary, write, wait, onTap, log }) {
  if (paired && slots.length !== 6) throw new Error("Connect six pods first.");
  const north = shuffledRow(slots.slice(0, 3));
  const south = shuffledRow(slots.slice(3));
  const rounds = paired ? 50 : 20;
  const pending = new Set();
  let hits = 0;
  onTap((key, reading) => {
    if (reading.kind === "tap to off" && pending.delete(key)) hits++;
    else log("Extra packet", { pod: key, kind: reading.kind });
  });
  for (let round = 1; round <= rounds; round++) {
    await wait(round === 1 ? 1200 : round % 10 === 1 ? 2500 : 600);
    const targets = paired ? [north(), south()] : [primary];
    log("Cue", { round, rounds, targets });
    await Promise.all(targets.map(key => {
      pending.add(key);
      return write(key, [0, 160, 0], true);
    }));
    for (let tick = 0; pending.size && tick < 50; tick++) await wait(100);
    if (pending.size) log("Timeout", { round, missing: [...pending] });
    pending.clear();
    await Promise.all(targets.map(key => write(key, [0, 0, 0], false)));
  }
  const expected = paired ? 100 : 20;
  log("Series complete", { hits, misses: expected - hits, expected });
}
