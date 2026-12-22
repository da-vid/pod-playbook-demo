import { changesBrightness } from "./engine/feedback.js?v=79";
import { choosePod, connectPod, tapReading } from "./bluetooth.js?v=91";
import { createPodMemory, LETTERS } from "./pod-memory.js";

// Only the installed app packages this module. Loading the library and playing
// a simulation must never initialize the native Bluetooth manager.
export function podRadio(native, savedIds, web = globalThis.navigator?.bluetooth) {
  if (!native) return { open:connectPod, getDevices:web?.getDevices && (() => web.getDevices()) };
  return {
    getDevices:async () => savedIds().map(id => ({id})),
    open:async options => (await import("./native-ble.js")).openPod(options),
  };
}

export function createPodKit({ onTap, onLoss, onBattery, onEvent, now = () => performance.now(), open = connectPod, storage }) {
  const slots = new Map();
  const preference="pod-playbook.brightness.v1";
  let brightness="bright";
  try {
    storage ??= globalThis.localStorage;
    if(storage?.getItem(preference)==="indoor")brightness="indoor";
  } catch {}
  function setBrightness(value){
    brightness=value==="indoor" ? value : "bright";
    try { storage?.setItem(preference,brightness); } catch {}
    return Promise.allSettled([...slots.values()].filter(s=>s.placement && s.color && !s.autoOff)
      .map(s=>light(s.label,s.color,false,s.cue,true)));
  }
  const memory = createPodMemory({
    storage, live: () => [...slots].map(([key, slot]) => ({ key, id: slot.pod.id })),
  });

  function lost(slot, message) {
    if (slots.get(slot.label) !== slot) return;
    slots.delete(slot.label);
    slot.pod.close();
    onLoss(slot.label, message);
  }

  async function connect(device, status, signal) {
    let slot, dropped = false;
    const pod = await open({
      device, status, signal,
      onBattery() {
        if (slot && slots.get(slot.label) === slot) onBattery?.(slot.label);
      },
      acceptDevice: memory.acceptDevice,
      onDisconnect() {
        dropped = true;
        if (slot) lost(slot, "disconnected");
      },
      onTap(packet, decoded) {
        if (!slot || slots.get(slot.label) !== slot) return;
        const pending = slot.sent !== slot.request;
        // During a fade or pulse only RGB changes. After the first successful write the
        // same held cue remains tappable while later steps are in flight.
        const brightnessOnly = pending && !slot.autoOff && slot.cue != null && slot.cue === slot.sentCue;
        const { kind, deviceMs } = decoded ?? tapReading(packet);
        const raw = new Uint8Array(packet.buffer, packet.byteOffset, packet.byteLength);
        onEvent?.({ type: "packet", at: now(), label: slot.label, kind, deviceMs, pending, brightnessOnly,
          issued: slot.issued, cue: slot.cue, rearmed: slot.rearmed,
          hex: Array.from(raw, b => b.toString(16).padStart(2, "0")).join("") });
        if ((pending && !brightnessOnly) || kind === "unknown" || Boolean(slot.color) !== (deviceMs !== null)) return;
        onTap(slot.label, deviceMs);
      },
    });
    let label;
    try {
      signal?.throwIfAborted();
      if (dropped) throw new Error("Pod disconnected during setup. Wake it and retry.");
      // Keep this link out of assignments until its first write succeeds.
      await pod.setColor([0,0,0],false);
      signal?.throwIfAborted();
      if (dropped) throw new Error("Pod disconnected during setup. Wake it and retry.");
      label = memory.remember(pod.id);
    } catch (error) {
      await pod.close();
      throw error;
    }
    slot = { label, pod, tail: Promise.resolve(), request: 0, sent: 0, color:null, cue:null, autoOff:false };
    slots.set(label, slot);
    return label;
  }

  // Keep writes ordered per radio. A late completion must never relight a stopped cue.
  function light(label, color, autoOff = false, cue = null, placement = false) {
    const slot = slots.get(label);
    if (!slot) return;
    // Only placement can be refreshed without a new game command.
    const changed=slot.level!==brightness;
    slot.placement=placement;
    if (slot.color === color && slot.cue === cue && slot.autoOff === autoOff && !(placement && changed)) return slot.tail;
    slot.level=brightness;
    slot.color = color;
    slot.cue = cue;
    slot.autoOff = autoOff;
    const request = ++slot.request;
    const write = slot.tail.then(async () => {
      if (slots.get(label) !== slot || slot.request !== request) return;
      const rgb = color ? color.slice(1).match(/../g).map(channel => parseInt(channel, 16)) : [0, 0, 0];
      if(slot.level==="indoor")for(const [i,value] of rgb.entries()){
        if(value)rgb[i]=Math.max(1,Math.round(value*.25));
      }
      slot.issued = now();
      onEvent?.({ type: "write", at: slot.issued, label, color, autoOff, cue, request });
      await slot.pod.setColor(rgb, autoOff);
      slot.rearmed = autoOff && slot.lastTimedColor === color;
      slot.lastTimedColor = autoOff ? color : null;
      slot.sentCue = cue;
      slot.sent = request;
    });
    slot.tail = write.catch(error => lost(slot, "light failed. " + error.message));
    return write;
  }

  function dark() {
    return Promise.allSettled([...slots.keys()].map(label => light(label, null)));
  }

  async function disconnect() {
    await dark();
    const closing = [...slots.values()].map(slot => slot.pod.close());
    slots.clear();
    await Promise.allSettled(closing);
  }

  async function inspectAccess(bluetooth, selected) {
    const devices = await bluetooth.getDevices();
    const {ids, pending} = memory.read();
    const connected = new Set([...slots.values()].map(slot => slot.pod.id));
    const available = new Map();
    if (selected && !connected.has(selected.id)) available.set(selected.id, selected);
    for (const device of devices) {
      if (connected.has(device.id) || available.has(device.id)) continue;
      if (ids.includes(device.id) || pending.includes(device.id) || /^(BlazePod|BP-)/.test(device.name)) available.set(device.id, device);
    }
    const permitted = new Set(devices.map(d => d.id));
    const matched = ids.filter(id => permitted.has(id)).length;
    const keep = ids.filter(id => permitted.has(id) || connected.has(id));
    const moves = keep.flatMap((id, i) => {
      const from = ids.indexOf(id);
      return from === i ? [] : [LETTERS[from] + " → " + LETTERS[i]];
    });
    return {
      saved: ids.length, returned: devices.length, matched,
      ...(matched && keep.length < ids.length && {
        cleanup: { before: [...ids], keep, removed: ids.length - keep.length, moves },
      }),
      candidates: [...available.values()].slice(0, LETTERS.length - slots.size),
    };
  }

  return {
    get brightness(){return brightness;}, setBrightness,
    connect, light, dark, disconnect, inspectAccess,
    compactLetters(plan) {
      const live = [...slots.values()];
      memory.compact(plan);
      const ids = memory.ids;
      slots.clear();
      for (const slot of live) {
        slot.label = LETTERS[ids.indexOf(slot.pod.id)];
        slots.set(slot.label, slot);
      }
    },
    battery(label) { return slots.get(label)?.pod.battery; },
    async enableBattery() {
      const device = await choosePod();
      const slot = [...slots.values()].find(s => s.pod.id === device.id);
      if (!slot) throw new Error("Choose a connected pod with a missing battery reading.");
      await slot.pod.enableBattery();
      if (slot.pod.battery.needsPermission) throw new Error("Reconnect the pod to apply the new permission.");
    },
    async reconnectCandidates(bluetooth, choose) {
      // Start the chooser in the button gesture. A scan may make previously
      // approved devices visible to Chrome's adapter-backed getDevices().
      const selected = choose ? await choose() : undefined;
      return (await inspectAccess(bluetooth, selected)).candidates;
    },
    get labels() { return [...slots.keys()].sort(); },
    get savedIds() { return memory.ids; },
    get connectedIds() { return [...slots.values()].map(slot => slot.pod.id); },
  };
}

// Mirror the engine's existing lane targets and match-wide lights. Only a new
// cue should restart a device timer, even if the scoreboard updates every second.
export function renderLights(kit, snapshot, assignments) {
  if (snapshot.lanes.every(l => l.lights)) {
    if (!["play","playing","finished"].includes(snapshot.phase)) return kit.dark();
    const lights = new Map(snapshot.lanes.flatMap(l => l.lights.map(light => [light.pod, light])));
    return Promise.allSettled(kit.labels.map(label => {
      const light = lights.get(assignments.get(label));
      if (!light?.color) return kit.light(label, null);
      const timed = light.mode === "timed";
      return kit.light(label, light.color, timed, timed || changesBrightness(light.effect) ? light.cueId : null);
    }));
  }
  if (snapshot.phase !== "playing") return kit.dark();
  const cues = new Map();
  snapshot.lanes.forEach((lane, index) => {
    const color = snapshot.definition.lanes[index].color ?? "#008000";
    for (const role of lane.litPods ?? [lane.target]) {
      if (role) cues.set(role, { color, deadline: lane.deadline });
    }
  });
  return Promise.allSettled(kit.labels.map(label => {
    const cue = cues.get(assignments.get(label));
    return cue ? kit.light(label, cue.color, !snapshot.match, cue.deadline) : kit.light(label, null);
  }));
}
