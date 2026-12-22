import { audition, playlist } from "./effects-playground.js?v=79";
import { bindPlayground } from "./playground-panel.js?v=79";
import { createPodMemory, LETTERS, reconnectPods } from "./pod-memory.js";
import { savedSlots } from "./field-checks.js?v=36";
import { placementPalette } from "./placement-palette.js";
import { simulatedPod, tapReading } from "./bluetooth.js?v=91";
import { podRadio } from "./pod-kit.js?v=100";
import { lowBattery } from "./pod-health.js";
import { CHECKS, runCheck } from "./harness-checks.js?v=5";

const el = (id) => document.getElementById(id);
const native = document.documentElement.hasAttribute("data-native-ble");
if (native) {
  el("kit-help").textContent = "Wake one pod and close other controllers. Connect it here or reconnect using the letters saved on this device.";
}
const slots = new Map();
const events = [];
const results = [];
const startedAt = new Date().toISOString();
const origin = performance.now();
let source = null;
let connecting = false;
let run = null;
let pendingReview = null;
let nextRun = 1;
let switching = false;
const live = () => [...slots.values()].filter((s) => s.pod);
const memory = createPodMemory({ live });
const radio = podRadio(native, () => memory.ids);
const spec = () => CHECKS.find((c) => c.id === el("check").value);
const stamp = () => Math.round((performance.now() - origin) * 10) / 10;

function record(type, detail = {}, context = run) {
  const event = { hostMs: stamp(), run: context?.number ?? null, check: context?.id ?? null, type, ...detail };
  events.push(event);
  const item = document.createElement("li");
  const fields = Object.entries(detail).map(([key, value]) => `${key}=${Array.isArray(value) ? value.join(",") : value}`);
  item.textContent = `${(event.hostMs / 1000).toFixed(3)} s · ${type} ${fields.join(" · ")}`;
  const list = el("events");
  list.prepend(item);
  if (list.children.length > 80) list.lastElementChild.remove();
}

function paintSlot(slot, rgb, swatch) {
  slot.lamp.style.backgroundColor = swatch ?? `rgb(${rgb.join(",")})`;
  slot.lamp.title = `Last requested RGB ${rgb.join(", ")}`;
}

function deviceDetails(slot) {
  const { info, battery } = slot.pod;
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Pod " + slot.key + " · " + (info.model || slot.pod.name);
  const list = document.createElement("dl");
  const fields = {
    Battery: null,
    Updates: battery.live ? "Subscribed" : "At connection only",
    "Signal at connection": Number.isFinite(info.rssi) && info.rssi !== 127 ? info.rssi + " dBm" : null,
    Manufacturer: info.manufacturer, Model: info.model, Hardware: info.hardware, Firmware: info.firmware,
  };
  for (const [name, value] of Object.entries(fields)) {
    const term = document.createElement("dt");
    const description = document.createElement("dd");
    term.textContent = name;
    description.textContent = value ?? "Unavailable";
    if (name === "Battery") slot.batteryValue = description;
    list.append(term, description);
  }
  details.append(summary, list);
  details.open = live().length === 1;
  return details;
}

function showInfo(slot) {
  const pod = slot.pod;
  const physical = pod && !pod.simulated;
  if (physical) {
    const { level } = pod.battery;
    slot.charge.textContent = level === null ? "Battery unavailable"
      : (lowBattery(level) ? "Low battery · " : "Battery · ") + level + "%";
    slot.charge.classList.toggle("low", lowBattery(level));
    if (!slot.details) {
      slot.details = deviceDetails(slot);
      el("device-info").append(slot.details);
    }
    slot.batteryValue.textContent = level === null ? "Unavailable" : level + "%";
  } else {
    slot.charge.textContent = "";
    slot.details?.remove();
    slot.details = null;
    slot.batteryValue = null;
  }
  el("info-help").hidden = Boolean(el("device-info").childElementCount);
  el("info-help").textContent = source === "simulation" ? "Demo pods have no hardware readings."
    : "Connect a physical pod to see its battery, signal at connection and device revisions.";
}

const playground = bindPlayground({
  start: playEffect,
  stop: () => stop("Effect stopped."),
});

async function playEffect(options) {
  if (run || switching || connecting) return;
  const context = {id:"effects",number:nextRun++,controller:new AbortController(),firstCue:new Map(),...options};
  run = context;
  const {signal} = context.controller;
  const wait=ms=>delay(ms,signal);
  let skipped=0,slowest=0;
  const last=new Map();
  async function paint(colors,index) {
    playground.paint(colors,index);
    if (!options.physical) return;
    // A held color does not need another write. The full selected group
    // still receives an explicit off at the end and on manual Stop.
    const dark=[...colors.values()].every(color=>!color);
    await Promise.all([...colors].map(([key,color])=>{
      if (!dark && last.get(key)===color) return;
      last.set(key,color);
      const rgb=color ? color.slice(1).match(/../g).map(c=>parseInt(c,16)) : [0,0,0];
      return write(slots.get(key),rgb,false,context);
    }));
  }
  refresh();
  try {
    await playlist({...options,signal,wait,async play(name,i) {
      playground.nowPlaying(name,i,options.names.length);
      record("Effect started",{...options,name},context);
      const stats=await audition({...options,name,signal,wait,paint});
      if (signal.aborted) return;
      skipped+=stats.skipped;
      slowest=Math.max(slowest,stats.slowest);
      record("Effect complete",{name,...stats},context);
      if (options.loop || i+1<options.names.length) playground.message("Rest · "+options.rest/1000+" s");
    }});
    if (run===context) {
      run=null;
      refresh();
      playground.message((options.physical ? "Sent to "+options.pods.join(" ") : "Preview complete")+
        " · "+skipped+" skipped frames · Slowest update "+slowest+" ms");
    }
  } catch (error) { fail(context,error); }
}
document.addEventListener("visibilitychange",()=>{
  if (document.hidden && run?.id==="effects") void stop("Effect stopped when the page was hidden.");
});

function refresh() {
  const active = live();
  const check = spec();
  const primary = el("primary");
  const previous = run?.primary ?? primary.value;
  const effect = run?.id==="effects";
  playground.sync(active.filter(s=>!s.pod.simulated).map(s=>s.key).sort(),Boolean(run)||connecting||switching,effect);
  primary.replaceChildren(...active.map((s) => new Option(s.key, s.key)));
  if (active.some((s) => s.key === previous)) primary.value = previous;
  const recovering = run?.id === "reconnect" && run.lostId && !slots.get(run.primary)?.pod;
  const setupLocked = Boolean(run && !recovering) || switching;
  const full = active.length >= 6;
  el("reconnect").hidden = !radio.getDevices || (native && !memory.ids.length);
  el("reconnect").disabled = setupLocked || connecting || full || source === "simulation";
  el("demo-session-notice").hidden = source !== "simulation";
  el("connect").textContent = active.length ? "Add pod" : "Connect pod";
  el("connect").disabled = setupLocked || connecting || full || source === "simulation";
  el("demo").disabled = setupLocked || connecting || full || source === "hardware";
  primary.disabled = connecting || !active.length || Boolean(run) || switching;
  el("check").disabled = connecting || Boolean(run) || switching;
  const keys = active.map(s => s.key).sort();
  let prompt = check.prompt;
  if (full && check.id === "palette") {
    prompt = keys.map((key,i) => key + " " + placementPalette[i].name).join(", ") + ". Check each position, then stop.";
  }
  if (full && check.id === "pairs100") {
    prompt = prompt.replace("A–C and D–F", keys.slice(0,3).join(", ") + " and " + keys.slice(3).join(", "));
  }
  el("instructions").textContent = prompt;
  const needed = check.count ?? 1;
  el("run").disabled = Boolean(run) || connecting || switching || active.length < needed;
  el("off").disabled = connecting || switching || (!run && !active.length);
  for (const button of document.querySelectorAll("[data-verdict]")) {
    button.disabled = effect || switching || connecting || (!run && !pendingReview && button.dataset.verdict !== "Skipped");
  }
  for (const s of slots.values()) {
    s.disconnect.disabled = !s.pod || connecting || switching;
    s.tap.hidden = !s.pod?.simulated;
  }
  if (!run && !switching) el("run-status").textContent = connecting ? "Connecting…" : active.length < needed
    ? `This check needs ${needed} connected ${needed === 1 ? "pod" : "pods"}.` : "Ready to run.";
  const unique = new Set(results.map((r) => r.check));
  el("progress").textContent = `${unique.size} of ${CHECKS.length} checks recorded${source === "simulation" ? " · Simulation session" : ""}.`;
}

function makeSlot(key) {
  const card = document.createElement("div");
  card.className = "slot";
  card.dataset.pod = key;
  card.innerHTML = '<div class="slot-heading"><span class="lamp"></span><strong></strong></div><span class="slot-state"></span><button class="virtual">Tap demo pod</button><button class="release">Disconnect</button>';
  const slot = { key, tail: Promise.resolve(), lamp: card.querySelector(".lamp"), state: card.querySelector(".slot-state"),
    tap: card.querySelector(".virtual"), disconnect: card.querySelector(".release"), pod: null };
  card.querySelector("strong").textContent = `Pod ${key}`;
  slot.charge = document.createElement("span");
  slot.charge.className = "slot-charge";
  slot.charge.setAttribute("role", "status");
  slot.state.after(slot.charge);
  slot.tap.addEventListener("click", () => slot.pod?.tap?.());
  slot.disconnect.addEventListener("click", async () => {
    const pod = slot.pod;
    if (!pod) return;
    slot.disconnect.disabled = true;
    // Release after queued writes; cancel active effects before queuing darkness.
    if (run && run.id !== "reconnect") await stop("Check interrupted by disconnect");
    try { await write(slot, [0, 0, 0], false, null); } catch { /* write failure already logged */ }
    if (slot.pod === pod) {
      await pod.close();
      lost(slot, "Disconnected");
    }
  });
  el("kit").append(card);
  slots.set(key, slot);
  return slot;
}

function lost(slot, reason) {
  slot.pod = null;
  showInfo(slot);
  slot.state.textContent = "Disconnected";
  paintSlot(slot, [0, 0, 0]);
  record(reason, { pod: slot.key });
  if (run?.id === "reconnect" && slot.key === run.primary) {
    run.lostId = slot.id;
    run.reconnected = false;
    el("run-status").textContent = `Reconnect pod ${slot.key}, then tap green.`;
  } else if (run) {
    void stop(`Pod ${slot.key} disconnected. Rerun this check after reconnecting.`);
  }
  refresh();
}

function connectionStatus(message) {
  el("connection-status").textContent = message;
}

async function add(demo, saved = false) {
  if (connecting || switching) return;
  connecting = true;
  refresh();
  try {
    if (!saved) return await openSlot(demo, undefined, connectionStatus);
    connectionStatus("Checking saved pods…");
    const devices = await radio.getDevices();
    const { ids, pending } = memory.read();
    const onlyId = run?.lostId;
    const active = live();
    const candidates = savedSlots(ids, devices, active, onlyId).map(match => match.device);
    // A timed-out picker selection is retryable, but has no letter yet.
    if (!onlyId) {
      const room = 6 - active.length - candidates.length;
      candidates.push(...devices.filter(d => pending.includes(d.id) && !ids.includes(d.id)).slice(0, room));
    }
    // With a larger saved kit, report missing grants only when the harness has room.
    const expected = onlyId ? [onlyId] : (active.length + candidates.length < 6 ? ids : []);
    const message = await reconnectPods({
      ids, devices: candidates, expected, connected: active.map(s => s.id), progress: connectionStatus,
      liveIds: () => live().map(s => s.id),
      connect: (device, status) => openSlot(false, device, status),
    });
    connectionStatus(message);
  } catch (error) {
    record("Connection issue", { message: error.message });
    connectionStatus(error.message);
  } finally {
    connecting = false;
    refresh();
  }
}

async function openSlot(demo, device, status) {
  let slot;
  let pod;
  let disconnected = false;
  try {
    const onTap = (packet, decoded) => { if (pod && slot?.pod === pod) receive(slot, packet, decoded); };
    pod = demo ? simulatedPod(onTap) : await radio.open({
      status, onTap, device, diagnostics: true,
      onBattery(level) {
        if (!pod || slot?.pod !== pod) return;
        showInfo(slot);
        record("Battery changed", { pod: slot.key, percent: level });
      },
      acceptDevice: (id) => {
        if (run?.lostId && run.lostId !== id) throw new Error("Choose the original pod for the reconnect check.");
        return memory.acceptDevice(id);
      },
      onDisconnect: () => {
        disconnected = true;
        if (pod && slot?.pod === pod) lost(slot, "Link lost");
      },
    });
    if (disconnected) throw new Error("Disconnected during setup. Reconnect to try again.");
    const key = demo ? [..."ABCDEF"].find(letter => !slots.get(letter)?.pod) : memory.remember(pod.id);
    slot = slots.get(key) ?? makeSlot(key);
    slot.pod = pod;
    slot.id = demo ? "demo-" + slot.key : pod.id;
    slot.cue = null;
    source = demo ? "simulation" : "hardware";
    slot.state.textContent = demo ? "Simulated" : pod.name;
    record("Connected", { pod: slot.key, device: slot.id, name: pod.name, source });
    showInfo(slot);
    refresh();
    if (!demo) record("Device information", { pod: slot.key, ...pod.info,
      batteryPercent: pod.battery.level, batterySubscribed: pod.battery.live });
    if (!device) status(demo ? "Simulation session. Tap the demo pod buttons during checks." : `Pod ${key} connected.`);
    if (run?.id === "reconnect" && run.lostId === slot.id && run.primary === slot.key) {
      const check = run;
      await write(slot, [0, 160, 0], true, check);
      if (disconnected || slot.pod !== pod) throw new Error("Pod disconnected while relighting. Try again.");
      if (run !== check) return key;
      check.reconnected = true;
      el("run-status").textContent = "Reconnected. Tap the green pod and inspect the packet.";
    }
    return key;
  } catch (error) {
    if (pod) {
      await pod.close();
      if (slot?.pod === pod) lost(slot, "Connection setup failed");
    }
    if (device) record("Connection issue", { pod: LETTERS[memory.ids.indexOf(device.id)] ?? "unassigned", message: error.message });
    throw error;
  }
}

function write(slot, rgb, autoOff, context, swatch) {
  const pod = slot.pod;
  const task = slot.tail.then(async () => {
    if (context?.controller.signal.aborted) return;
    if (!pod || slot.pod !== pod) throw new Error(`Pod ${slot.key} disconnected before write.`);
    const at = stamp();
    if (context && rgb.some(Boolean) && !context.firstCue.has(slot.key)) context.firstCue.set(slot.key, at);
    const cue = { at, context, tappedOff: false };
    slot.cue = cue;
    record("Color requested", { pod: slot.key, rgb, offOnTap: autoOff }, context);
    try {
      await pod.setColor(rgb, autoOff);
      // A notification can arrive before the host write promise resolves.
      if (slot.pod === pod && slot.cue === cue && !cue.tappedOff) paintSlot(slot, rgb, swatch);
      record("Write completed", { pod: slot.key, writeMs: Math.round(stamp() - at) }, context);
    } catch (error) {
      record("Write failed", { pod: slot.key, message: error.message }, context);
      throw error;
    }
  });
  slot.tail = task.catch(() => {});
  return task;
}

function receive(slot, packet, decoded) {
  const at = stamp();
  const reading = decoded ?? tapReading(packet);
  const raw = [...new Uint8Array(packet.buffer, packet.byteOffset, packet.byteLength)]
    .map((b) => b.toString(16).padStart(2, "0")).join(" ");
  const detail = { pod: slot.key, packet: raw, ...reading };
  if (run && slot.cue?.context === run) {
    detail.sinceLastWriteMs = Math.round(at - slot.cue.at);
    if (run.firstCue.has(slot.key)) detail.sinceFirstCueMs = Math.round(at - run.firstCue.get(slot.key));
  }
  record("Notification", detail);
  if (reading.kind === "tap to off") {
    paintSlot(slot, [0, 0, 0]);
    if (slot.cue) slot.cue.tappedOff = true;
  }
  if (run && slot.cue?.context === run) {
    const context = run;
    Promise.resolve(context.onTap?.(slot.key, reading, at)).catch((error) => fail(context, error));
    if (context.id === "reconnect" && context.reconnected && context.primary === slot.key && reading.kind === "tap to off") {
      record("Tap after reconnect", { pod: slot.key });
    }
  }
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, ms);
    function cancel() { clearTimeout(timer); reject(signal.reason); }
    signal.addEventListener("abort", cancel, { once: true });
  });
}

async function stop(message) {
  const previous = run;
  const effect = previous?.id==="effects";
  if (previous && !effect) pendingReview = previous;
  previous?.controller.abort();
  run = null;
  switching = true;
  refresh();
  const affected = effect ? live().filter(s=>previous.physical && previous.pods.includes(s.key)) : live();
  const writes = await Promise.allSettled(affected.map((slot) => write(slot, [0, 0, 0], false, null)));
  const failures = writes.filter((r) => r.status === "rejected").length;
  if (failures) message += ` Off command failed on ${failures} pod(s). See log.`;
  record("Stop", { message }, previous);
  switching = false;
  refresh();
  if (effect) playground.message(message);
  el("run-status").textContent = message;
}

function fail(context, error) {
  if (run === context) void stop(`Check interrupted. ${error.message}`);
}

async function begin() {
  const primary = el("primary").value;
  const context = { id: spec().id, number: nextRun++, primary, firstCue: new Map(), controller: new AbortController() };
  run = context;
  pendingReview = null;
  el("observation").value = "";
  record("Check started", { primary, pods: live().map((s) => s.key) });
  refresh();
  el("run-status").textContent = "Check in progress. Inspect the lights and log, then record your observation.";
  try {
    await runCheck(context.id, { primary, slots: live().map((s) => s.key).sort(),
      write: (key, rgb, autoOff = false, swatch) => write(slots.get(key), rgb, autoOff, context, swatch),
      wait: (ms) => delay(ms, context.controller.signal),
      onTap: (fn) => { context.onTap = fn; },
      log: (type, detail) => {
        record(type, detail, context);
        if (run !== context) return;
        if (type === "Cue") el("run-status").textContent = `Round ${detail.round} of ${detail.rounds}`;
        if (type === "Series complete") el("run-status").textContent =
          `Complete · ${detail.hits} of ${detail.expected} timed responses. Compare your tally and inspect extra packets.`;
      },
    });
  } catch (error) { fail(context, error); }
}

async function verdict(outcome) {
  const check = spec();
  const context = run ?? pendingReview;
  const detail = { check: check.id, run: context?.number ?? null, source, primary: context?.primary ?? el("primary").value,
    outcome, note: el("observation").value.trim(), hostMs: stamp() };
  results.push(detail);
  record("Operator result", detail, context);
  el("check").selectedOptions[0].textContent = `${check.name} · ${outcome}`;
  if (run) await stop(`${check.name} recorded.`);
  pendingReview = null;
  const next = CHECKS.find((c) => !results.some((r) => r.check === c.id));
  if (next) el("check").value = next.id;
  el("observation").value = "";
  refresh();
}

el("check").replaceChildren(...CHECKS.map((c) => new Option(c.name, c.id)));
el("check").addEventListener("change", () => {
  pendingReview = null;
  el("observation").value = "";
  refresh();
});
el("reconnect").addEventListener("click", () => add(false, true));
el("connect").addEventListener("click", () => add(false));
el("demo").addEventListener("click", () => add(true));
el("run").addEventListener("click", begin);
el("off").addEventListener("click", () => stop("Stopped. Check the pods are dark."));
for (const button of document.querySelectorAll("[data-verdict]")) {
  button.addEventListener("click", () => verdict(button.dataset.verdict));
}
document.querySelector('a[href="./"]').addEventListener("click", async (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (connecting || switching) {
    connectionStatus("Wait for the current operation to finish before returning to drills.");
    return;
  }
  const href = event.currentTarget.href;
  await stop("Returning to drills.");
  for (const slot of live()) {
    await slot.pod.close();
    lost(slot, "Released for drills");
  }
  connectionStatus("Pods released. Reconnect to continue.");
  location.assign(href);
});
el("export").addEventListener("click", () => {
  const report = { version: 1, source, startedAt, browser: navigator.userAgent, results, events };
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `blazepod-${source ?? "setup"}-${startedAt.replace(/[:.]/g, "-")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
refresh();
