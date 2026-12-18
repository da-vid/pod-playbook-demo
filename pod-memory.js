const LEGACY_KEY = "pod-playbook.devices.v1";
const KEY = "pod-playbook.devices.v2";
export const LETTERS = "ABCDEFGHIJKL";

// Both pages use the same browser-origin mapping. Only successful connections
// take letters. A chooser grant alone stays pending until the handshake works.
export function createPodMemory({ storage, live }) {
  let ids = [], pending = [], memoryOnly = false;

  function refresh() {
    if (memoryOnly) return;
    try {
      storage ??= globalThis.localStorage;
      const data = JSON.parse(storage.getItem(KEY) ?? "null") ??
        { ids: JSON.parse(storage.getItem(LEGACY_KEY) ?? "[]"), pending: [] };
      const valid = list => Array.isArray(list) && list.every(id => typeof id === "string" && id);
      if (!valid(data.ids) || !valid(data.pending)) return;
      // An idle tab can follow another tab's cleanup. Never relabel a live kit implicitly.
      for (const {key, id} of live()) {
        if (data.ids[LETTERS.indexOf(key)] !== id) return false;
      }
      ids = [...new Set(data.ids)].slice(0, LETTERS.length);
      pending = data.pending;
    } catch {
      memoryOnly = true;
    }
  }
  function read() {
    if (refresh() === false) throw new Error("Pod letters changed in another tab. Disconnect and reload.");
    return { ids: [...ids], pending: [...pending] };
  }
  read();

  function save(next = ids) {
    try {
      storage.setItem(KEY, JSON.stringify({ ids: next, pending }));
      return true;
    } catch {
      memoryOnly = true;
      return false;
    }
  }

  function acceptDevice(id) {
    read();
    if (live().some(slot => slot.id === id)) return false;
    // Keep the browser ID even if the advertisement or handshake times out.
    // Only a successful connection earns a letter.
    if (!ids.includes(id) && !pending.includes(id)) {
      pending = [...pending, id].slice(-LETTERS.length);
      save();
    }
    return true;
  }

  function remember(id) {
    read();
    if (live().some(slot => slot.id === id)) throw new Error("That pod is already connected.");
    if (!ids.includes(id)) {
      if (ids.length >= LETTERS.length) throw new Error("All twelve letters are assigned. Check Saved pod access before adding another pod.");
      ids.push(id);
      pending = pending.filter(other => other !== id);
      save();
    }
    return LETTERS[ids.indexOf(id)];
  }

  function compact(plan) {
    if (refresh() === false || !plan || JSON.stringify(ids) !== JSON.stringify(plan.before) ||
        live().some(slot => !plan.keep.includes(slot.id))) {
      throw new Error("The kit changed. Check again before updating letters.");
    }
    if (!save(plan.keep)) throw new Error("Couldn’t save the new letters. No letters changed.");
    ids = [...plan.keep];
  }

  return { read, acceptDevice, remember, compact, get ids() { return [...ids]; } };
}

// Candidate order comes from Chrome and can change every time. Keep the original
// mapping for diagnostics while independent connections finish in any order.
export async function reconnectPods({ ids, devices, connected, connect, liveIds, expected = ids, progress = () => {} }) {
  const name = id => LETTERS[ids.indexOf(id)];
  const describe = labels => (labels.length === 1 ? "Pod " : "Pods ") + labels.sort().join(", ");
  const unavailable = expected.filter(id => !connected.includes(id) && !devices.some(d => d.id === id)).map(name);
  const messages = [];
  if (devices.length) {
    const restored = new Map();
    const waiting = new Set(devices.map(d => name(d.id)).filter(Boolean));
    const failures = new Map();
    function update(detail) {
      const pending = waiting.size ? " Waiting for " + [...waiting].sort().join(", ") + "." : "";
      progress(`${restored.size} of ${devices.length} reconnected.${pending} ${detail}`.trim());
    }
    update("Keep the pods nearby.");
    await Promise.all(devices.map(async device => {
      const label = name(device.id);
      try {
        const assigned = await connect(device, message => update(label ? `${label} · ${message}` : message));
        restored.set(device.id, assigned ?? label);
      } catch (error) {
        const reason = error.message || "Try reconnecting.";
        if (!failures.has(reason)) failures.set(reason, []);
        failures.get(reason).push(label ?? "(unassigned)");
      }
      waiting.delete(label);
      update("");
    }));
    // A fast pod can drop while another is still waiting for its second broadcast.
    const online = new Set(liveIds ? liveIds() : [...connected, ...restored.keys()]);
    const dropped = [...connected, ...restored.keys()].filter(id => !online.has(id));
    const ready = [...restored.keys()].filter(id => online.has(id)).length;
    messages.push(`${ready} of ${devices.length} reconnected.`);
    if (dropped.length) {
      messages.push(describe(dropped.map(id => restored.get(id) ?? name(id))) + " disconnected. Try Reconnect saved pods again.");
    }
    for (const [reason, labels] of failures) messages.push(describe(labels) + " couldn’t reconnect. " + reason);
  }
  if (unavailable.length) {
    messages.push(describe(unavailable) + " missing from Chrome’s saved access. Use Connect pod or Add pod to select again.");
  }
  return messages.join(" ") || (connected.length ? "All saved pods are already connected."
    : "No saved pods available here. Use Connect pod to select one.");
}
