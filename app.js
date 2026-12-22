import {openLibrary} from "./cloud-session.js";
import {cloudConfig} from "./cloud-config.js";
import {prepare} from "./engine/format-4.js?v=100";
import { starters } from "./starter-library.js?v=100";
import { autoConnect } from "./auto-connect.js?v=79";
import { connectionPanel, connectionSummary } from "./connection-status.js?v=79";
import { reconnectPods } from "./pod-memory.js";
import { offerSpectatorWindow } from "./score-display.js?v=100";
import { bindCoach } from "./coach.js?v=102";
import { effectFrame } from "./pod-effects.js?v=100";
import { bindRehearsal } from "./rehearsal.js?v=100";
import { createPodKit, podRadio, renderLights } from "./pod-kit.js?v=100";
import { choosePod, reactionMs, simulatedPod } from "./bluetooth.js?v=91";
import { lowBattery } from "./pod-health.js";
import { bindSimulator } from "./drill-simulator.js?v=100";
import { bindSoftball } from "./softball.js?v=100";

const openedLibrary=await openLibrary(cloudConfig,message=>document.getElementById("c-storage-warning").textContent=message);
// Otherwise the account recovery screen owns the page.
if(openedLibrary)await startApp(openedLibrary);
async function startApp({personal,cloud}){
const connection = document.querySelector("#connection");
const result = document.querySelector("#result");
const status = document.querySelector("#status");
const connect = document.querySelector("#connect");
const demo = document.querySelector("#demo");
const light = document.querySelector("#light");
const disconnect = document.querySelector("#disconnect");
const cue = document.querySelector("#cue");
const cueLabel = document.querySelector("#cue-label");
const singleTest = document.querySelector("#single-test");
const author = document.querySelector("#author-drill");
const modes = [...document.querySelectorAll("[data-mode]")];
const drillPanel = document.querySelector("#drill");

const drills = bindSimulator(drillPanel, (...args) => softball.render(...args), renderDrill,
  pasted => selectMode(modes.find(mode => mode.dataset.mode === "green-chase"), pasted));
const softball = bindSoftball(document.querySelector("#softball"), drills);
const loadStatus = document.querySelector("#drill-load-status");
let selection = 0;
const main = document.querySelector("main");

const reconnect = document.querySelector("#reconnect");
const findKit = document.querySelector("#find-kit");
const access = document.querySelector("#pod-access");
const report = document.querySelector("#access-report");
const checkAccess = document.querySelector("#check-access");
const cleanupPanel = document.querySelector("#letter-cleanup");
const letterPreview = document.querySelector("#letter-preview");
const compact = document.querySelector("#compact-letters");
let letterPlan;
const endDemo = document.querySelector("#end-demo");
const kitStatus = document.querySelector("#kit-status");
const letters = document.querySelector("#kit-letters");
const warning = document.querySelector("#battery-warning");
const batteryHelp = document.querySelector("#battery-help");
const enableBattery = document.querySelector("#enable-battery");
const autoToggle = document.querySelector("#auto-connect");
const showSearch=connectionPanel(document.querySelector("#kit-pending"),
  document.querySelector("#auto-status"),document.querySelector("#kit-clock"));
const preference = "pod-playbook.auto-connect.v1";
const native = document.documentElement.hasAttribute("data-native-ble");
const radio = podRadio(native, () => kit.savedIds);
const supported = Boolean(radio.getDevices);
if (native) {
  document.getElementById("browser-access").hidden = true;
}
if (offerSpectatorWindow(native)) {
  for (const button of document.querySelectorAll("[data-spectator-window]")) button.hidden=false;
}
try { autoToggle.checked = supported && localStorage.getItem(preference) === "on"; } catch {}
let leaving = false;
let busy = false;
let pairing = false;
let physical = false;
let notice = "";
let approvedCandidates = false;
let roles = ["A"];
let state = null;
let demoPod = null;
let trial = null;

const kit = createPodKit({
  open: radio.open,
  onBattery: showBatteries,
  onEvent: event => coach.visible ? coach.event(event) : rehearsal.event(event),
  onTap(label, ms) {
    if (coach.visible || busy || !physical || main.classList.contains("is-rehearsal")) return;
    const role = assignments().get(label);
    if (!role) return;
    if (!singleTest.hidden) {
      if (ms !== null) trial?.finish(ms);
    } else if (state?.phase === "playing") {
      drills.physicalTap(role, ms);
    }
  },
  onLoss(label, reason) {
    auto.lost(label);
    notice = coach.visible ? "" : `Pod ${label} ${reason}. Wake it and reconnect.`;
    if (coach.visible) coach.lost(label);
    else if (main.classList.contains("is-rehearsal")) {
      rehearsal.lost(label);
      notice += " Check its light manually.";
    } else {
      cancelTrial();
      drills.stop();
    }
    refresh();
  },
});

function reflectBrightness(){
  for(const button of document.querySelectorAll("[data-brightness]")){
    button.setAttribute("aria-pressed",String(button.dataset.brightness===kit.brightness));
  }
}
document.addEventListener("click",event=>{
  const value=event.target.closest("[data-brightness]")?.dataset.brightness;
  if(value){
    void kit.setBrightness(value);
    reflectBrightness();
  }
});
reflectBrightness();

const auto = autoConnect({
  kit, list: radio.getDevices,
  ready() {
    physical = true;
    notice = "";
    if (!trial && !demoPod && !singleTest.hidden) status.textContent = "Select Light pod to begin.";
    refresh();
  },
  report:updatePairButtons,
});

function lockedForPlay() {
  return state?.phase === "playing" || Boolean(trial) || rehearsal.locked || coach.locked;
}
function updatePairButtons(view=auto.view()) {
  const locked = busy || lockedForPlay();
  const summary=connectionSummary(pairing ? {...view,phase:"connecting"} : view,kit.labels.length);
  coach.connection(summary);
  showSearch(summary,view);
  const searching=auto.running || view.manual;
  reconnect.disabled = locked || (auto.running && !view.manual);
  reconnect.textContent=view.manual ? "Cancel search" :
    view.phase==="retry" ? "Retry connection" : view.phase==="waiting" ? "Retry now" : "Reconnect saved pods";
  connect.disabled = findKit.disabled = locked || searching;
  compact.disabled = locked || searching || coach.visible;
  if(!native && view.rows.some(r=>r.state==="access"))findKit.hidden=false;
  if(!view.rows.length)findKit.hidden=true;
}
function setAuto(value) {
  autoToggle.checked = value;
  try { localStorage.setItem(preference, value ? "on" : "off"); } catch {}
  refresh();
}
autoToggle.onchange = () => setAuto(autoToggle.checked);
window.addEventListener("storage", event => {
  if (event.key === preference) {
    autoToggle.checked = supported && event.newValue === "on";
    refresh();
  }
});
document.addEventListener("visibilitychange", () => {
  if (native && document.hidden && physical && trial) cancelTrial();
  refresh();
});
window.addEventListener("pagehide", () => { leaving = true; auto.sync(false); });
window.addEventListener("pageshow", () => { leaving = false; refresh(); });

const rehearsal = bindRehearsal(document.querySelector("#rehearsal"), kit, refresh, personal);

const classicHome = document.querySelector("#classic-home");
const openCoach = document.querySelector("#open-coach");
const coach = bindCoach({personal,cloud,
  kit, refresh, identify, panel:document.querySelector(".pod-kit"),
  starters, native,
  leave() {
    access.open = false;
    main.hidden = false;
    openCoach.focus({preventScroll:true});
    refresh();
  },
});
async function showLibrary(create=false,sourceId,route) {
  if (busy || rehearsal.locked || state?.phase === "playing") return;
  if (main.classList.contains("is-rehearsal") && !await rehearsal.confirmSwitch("coach")) {
    if (route) history.forward();
    return;
  }
  if (trial || demoPod) cancelTrial();
  // Switching back to Single tap releases the editor and the diagnostic loop.
  await selectMode(modes[0]);
  access.open = false;
  main.hidden = true;
  coach.show(create,sourceId,route);
}
classicHome.onclick = openCoach.onclick = () => { if (!coach.backToLibrary()) showLibrary(); };

function showBatteries() {
  const low = [], blocked = [], snapshots = [], missing = [];
  for (const button of letters.children) {
    const label = button.dataset.label;
    const battery = kit.battery(label);
    if (!battery) continue;
    const { level, live, needsPermission } = battery;
    const reading = level === null ? "—" : level + "%";
    const value = button.querySelector(".charge");
    if (value.textContent !== reading) {
      value.textContent = reading;
      value.style.setProperty("--level", (level ?? 0) + "%");
    }
    button.classList.toggle("low", lowBattery(level));
    button.setAttribute("aria-label", "Flash pod " + label + ", battery " + (level === null ? "unavailable" : reading));
    if (lowBattery(level)) low.push(label + " " + reading);
    if (needsPermission) blocked.push(label);
    else if (level === null) missing.push(label);
    else if (!live) snapshots.push(label);
  }
  coach.batteries(low);
  const message = low.length ? "Low battery · " + low.join(", ") + ". Charge before practice." : "";
  if (warning.textContent !== message) warning.textContent = message;
  const help = [
    blocked.length && "Choose " + blocked.join(", ") + " in Chrome, one at a time. If missing, disconnect and use Connect pod.",
    missing.length && "Battery unavailable for " + missing.join(", ") + ".",
    snapshots.length && "Battery at connection only for " + snapshots.join(", ") + ".",
  ].filter(Boolean).join(" ");
  enableBattery.hidden = !blocked.length;
  batteryHelp.hidden = !help;
  batteryHelp.querySelector("span").textContent = help;
}

// Fill roles in label order so any two awake pods can run a two-player quiz.
// Connection changes stop play before the next roster takes effect.
function assignments(activeRoles = roles) {
  const labels = kit.labels;
  return new Map(labels.slice(0, activeRoles.length).map((label, index) => [label, activeRoles[index]]));
}

function refresh() {
  const labels = kit.labels;
  const chase = main.classList.contains("is-rehearsal");
  rehearsal.sync(physical, busy, auto.running);
  const activeRoles = chase ? rehearsal.roles : roles;
  const assigned = assignments(activeRoles);
  const missing = activeRoles.length - assigned.size;
  const playing = state?.phase === "playing";
  const locked = busy || lockedForPlay();
  classicHome.disabled = openCoach.disabled = busy || rehearsal.locked || playing;
  coach.sync(busy);
  const single = !singleTest.hidden;
  const count = labels.length;
  connection.textContent = count ? `${count} pod${count === 1 ? "" : "s"} connected`
    : physical ? "Disconnected" : single && !demoPod ? "Disconnected" : "Simulation";
  const saved = kit.savedIds.length;
  document.getElementById("kit-count").textContent = count ? connection.textContent : "No pods connected";
  document.getElementById("kit-saved").textContent = saved ? saved+" saved" : "";
  // With no local letters, a previous Chrome grant can still be recovered
  // through Connection help, including an interrupted first connection.
  reconnect.hidden = count === 12 || !supported || (saved<=count && !approvedCandidates);
  document.getElementById("auto-options").hidden = !supported || (!saved && !autoToggle.checked);
  reconnect.classList.toggle("primary", !reconnect.hidden && kit.savedIds.length > count);
  author.disabled = locked;
  autoToggle.disabled = locked;
  auto.sync(autoToggle.checked,!locked && !leaving && !document.hidden && !demoPod && !coach.simulating);
  updatePairButtons();
  checkAccess.disabled = busy;
  if (count === 12) findKit.hidden = true;
  connect.hidden = count === 12;
  connect.textContent = count ? "Add pod" : "Connect pod";
  connect.classList.toggle("primary", !count && (reconnect.hidden || !kit.savedIds.length));
  disconnect.hidden = !physical && !autoToggle.checked;
  disconnect.textContent = count ? (autoToggle.checked ? "Disconnect all & turn off auto-connect" : "Disconnect all") :
    autoToggle.checked ? "Turn off auto-connect" : "Use simulation";
  disconnect.disabled = locked;
  if (letters.dataset.labels !== labels.join("")) {
    letters.dataset.labels = labels.join("");
    letters.replaceChildren(...labels.map(label => {
      const button = document.createElement("button");
      button.textContent = label;
      button.type = "button";
      button.dataset.label = label;
      const charge = document.createElement("span");
      charge.className = "charge";
      button.append(charge);
      button.addEventListener("click", () => identify(label));
      return button;
    }));
    showBatteries();
  }
  for (const button of letters.children) button.disabled = locked;
  enableBattery.disabled = locked;
  let hint = "";
  if (chase && !activeRoles.length) {
    hint = count ? "Kit connected. This simulation leaves your pods idle." : "";
  } else if (physical && missing && !busy && count) {
    hint = `Add ${missing} more ${missing === 1 ? "pod" : "pods"} to start (${assigned.size} of ${activeRoles.length} ready).`;
  } else if (count && !busy) {
    const mapping = [...assigned].map(([label, role]) => label === role || single ? label : `${label} as ${role}`);
    hint = `Using ${mapping.join(", ")}.`;
    if (!locked) hint += " Tap a letter to flash that pod.";
  } else if (!physical && !single && !playing && !busy) {
    hint = `Simulate now or connect ${activeRoles.length} pod${activeRoles.length === 1 ? "" : "s"} to play.`;
  }
  if (coach.visible) {
    hint = count || (saved && supported) ? "" : "Wake a pod, then select it to connect.";
  }
  document.getElementById("kit-flash-help").hidden = !coach.visible || !count || locked;
  kitStatus.textContent = playing ? "" : notice || hint;
  drills.setInput(physical, !busy && (!physical || !missing));
  demo.hidden = physical || Boolean(demoPod);
  demo.disabled = busy;
  endDemo.hidden = !demoPod;
  light.hidden = !count && !demoPod;
  light.disabled = busy;
  light.textContent = trial ? "Stop test" : "Light pod";
  cue.classList.toggle("is-lit", Boolean(trial));
  cue.disabled = !trial || !demoPod;
  cueLabel.textContent = cue.disabled ? "" : "Tap here";
}

let drillAnimation;
function renderDrill(snapshot, activePods) {
  clearTimeout(drillAnimation);
  state = snapshot;
  roles = activePods;
  refresh();
  if (!physical) return;
  function paint() {
    if (state !== snapshot || !physical) return;
    const {frame,nextMs} = effectFrame(snapshot,performance.now());
    void renderLights(kit,frame,assignments());
    if (Number.isFinite(nextMs)) drillAnimation = setTimeout(paint,Math.ceil(nextMs));
  }
  paint();
}

function cancelTrial() {
  trial?.finish(null);
  trial = null;
  demoPod?.close();
  demoPod = null;
  result.textContent = "—";
  status.textContent = kit.labels.length ? "Select Light pod to begin." : "Connect one pod or try a simulated tap.";
  void kit.dark();
}

async function startTrial() {
  const label = kit.labels[0];
  let finish;
  const tap = new Promise(resolve => { finish = resolve; });
  const current = { finish };
  trial = current;
  result.textContent = "—";
  status.textContent = demoPod ? "Tap the green circle." : "Tap the green light on the pod.";
  notice = "";
  refresh();
  if (demoPod) cue.focus();
  const timer = setTimeout(() => finish("timeout"), 20_000);
  try {
    if (demoPod) await demoPod.setLight(true);
    else await kit.light(label, "#008000", true);
    const elapsed = await tap;
    if (trial !== current) return;
    if (typeof elapsed === "number") {
      result.textContent = `${elapsed} ms`;
      status.textContent = "Tap recorded. Light the pod again for another try.";
    } else {
      status.textContent = elapsed === "timeout" ? "No tap within 20 seconds. Try again." : "Test stopped.";
    }
  } catch (error) {
    if (trial === current) status.textContent = error.message;
  } finally {
    clearTimeout(timer);
    if (trial === current) {
      trial = null;
      void kit.dark();
      void demoPod?.setLight(false);
      refresh();
      light.focus();
    }
  }
}

async function identify(label) {
  busy = true;
  notice = `Flashing ${label}…`;
  refresh();
  try {
    await kit.light(label, "#ffffff");
    await new Promise(resolve => setTimeout(resolve, 700));
    await kit.light(label, coach.lineupColor(label),false,null,true);
    notice = "";
  } catch (error) {
    notice = error.message;
  } finally {
    busy = false;
    refresh();
  }
}

async function checkSavedAccess() {
  cleanupPanel.hidden = true;
  letterPlan = null;
  if (!radio.getDevices || native) {
    report.textContent = "This browser can’t check saved permissions. Select each pod to connect.";
    return;
  }
  try {
    const { saved, matched, candidates, cleanup } = await kit.inspectAccess(radio);
    approvedCandidates = candidates.length>0;
    reconnect.hidden = kit.labels.length===12 || (saved<=kit.labels.length && !approvedCandidates);
    report.textContent = saved
      ? `Chrome has permission for ${matched} of ${saved} saved pods on this site. ` +
        (matched < saved ? "Use the same Chrome profile and site address as before." :
          kit.labels.length<saved ? "A saved pod may still be asleep." : "")
      : candidates.length ? "Chrome remembers pods here. Try Reconnect saved pods." : "Connect a pod to save it on this site.";
    if (cleanup) {
      letterPlan = cleanup;
      const count = cleanup.removed;
      letterPreview.textContent = coach.visible
        ? "Unused letters? Open Settings → Pod diagnostics to review and reassign them."
        : `Remove ${count} old ${count === 1 ? "letter" : "letters"} without permission. ` +
          cleanup.moves.join(", ") + " Only do this if all your current pods are accounted for.";
      compact.hidden = coach.visible;
      cleanupPanel.hidden = false;
    }
  } catch (error) {
    report.textContent = "Chrome could not list devices. " + error.message;
  }
}
access.ontoggle = () => { if (access.open && !native) void checkSavedAccess(); };
checkAccess.onclick = checkSavedAccess;

compact.onclick = async () => {
  if (compact.disabled || !letterPlan) return;
  const preview = letterPlan;
  busy = true;
  refresh();
  try {
    const { cleanup } = await kit.inspectAccess(radio);
    if (JSON.stringify(cleanup) !== JSON.stringify(preview)) {
      notice = "The kit changed. Review the updated letter assignments.";
      return;
    }
    kit.compactLetters(cleanup);
    auto.reset();
    notice = "Letters updated. Bluetooth permissions are unchanged.";
    findKit.hidden = true;
  } catch (error) {
    notice = error.message;
  } finally {
    busy = false;
    refresh();
    void checkSavedAccess();
  }
};

async function pair(restore, scan = false) {
  pairing = busy = true;
  approvedCandidates = false;
  notice = scan ? "Wait for your pods to appear, then select one." :
    restore ? "Wake your pods. Reconnecting…" : native ? "Choose a nearby BlazePod." : "Choose a pod in Chrome.";
  refresh();
  try {
    if (restore) {
      const candidates = await kit.reconnectCandidates(radio, scan && !native ? choosePod : undefined);
      notice = await reconnectPods({
        ids: kit.savedIds, devices: candidates, connected: kit.connectedIds,
        liveIds: () => kit.connectedIds, connect: kit.connect, progress(message) { notice = message; refresh(); },
      });
      findKit.hidden = native || kit.savedIds.length <= kit.labels.length || candidates.length > 0;
      if (!candidates.length) return;
    } else {
      const label = await kit.connect(undefined, message => { kitStatus.textContent = message; });
      notice = `Pod ${label} connected.`;
    }
    if (physical || kit.labels.length) {
      physical = true;
      cancelTrial();
      if (!restore) findKit.hidden = true;
    }
  } catch (error) {
    notice = (native && /cancel/i.test(error.message)) || (error.name === "NotFoundError" && /chooser/i.test(error.message))
      ? "No pod selected. Wake it and try again." : error.message;
  } finally {
    pairing = busy = false;
    refresh();
    if (access.open && !native) void checkSavedAccess();
  }
}

connect.addEventListener("click", () => pair(false));

// An ordinary same-tab handoff releases the radio before the other page opens.
document.querySelector("#open-harness").addEventListener("click", async event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (busy) {
    kitStatus.textContent = "Wait for the current operation to finish before opening the harness.";
    return;
  }
  const href = event.currentTarget.href;
  if (!await rehearsal.confirmSwitch("harness")) return;
  busy = true;
  leaving = true;
  notice = "Turning off and releasing pods…";
  refresh();
  clearTimeout(drillAnimation);
  cancelTrial();
  drills.hide();
  rehearsal.hide();
  await kit.disconnect();
  // Leave a usable page if Chrome restores it from the back/forward cache.
  physical = busy = false;
  notice = "";
  await selectMode(modes[0]);
  refresh();
  location.assign(href);
});
findKit.addEventListener("click", () => pair(true, true));
enableBattery.addEventListener("click", async () => {
  busy = true;
  notice = "";
  refresh();
  try {
    await kit.enableBattery();
    showBatteries();
  } catch (error) {
    if (error.name !== "NotFoundError") notice = error.message;
  } finally {
    busy = false;
    refresh();
  }
});
reconnect.addEventListener("click", () => {
  if(auto.view().manual){auto.stop();return;}
  // Chrome can also recover a previously granted pod with no saved letter.
  if(kit.savedIds.length<=kit.labels.length)return pair(true);
  notice="";
  approvedCandidates=false;
  kitStatus.textContent="";
  void auto.manual();
});
disconnect.addEventListener("click", async () => {
  busy = true;
  setAuto(false);
  await kit.disconnect();
  auto.reset();
  physical = false;
  busy = false;
  notice = "";
  cancelTrial();
  refresh();
  connect.focus();
});

demo.addEventListener("click", () => {
  demoPod = simulatedPod(packet => trial?.finish(reactionMs(packet)));
  void startTrial();
});
endDemo.addEventListener("click", () => { cancelTrial(); refresh(); });
light.addEventListener("click", () => {
  if (trial) trial.finish("stopped");
  else void startTrial();
});
cue.addEventListener("click", () => demoPod?.tap());
refresh();

for (const mode of modes) {
  mode.addEventListener("click", () => selectMode(mode));
}

async function selectMode(mode, pasted) {
  if (mode.getAttribute("aria-pressed") === "true" && loadStatus.hidden) return;
  if ((mode.hasAttribute("data-lanes") || main.classList.contains("is-rehearsal")) &&
      !await rehearsal.confirmSwitch(mode.dataset.mode)) return;
  const request = ++selection;
  for (const button of modes) button.setAttribute("aria-pressed", String(button === mode));

  cancelTrial();
  rehearsal.hide();
  drills.hide();
  softball.hide();
  loadStatus.hidden = true;
  const selected = mode.dataset.mode;
  singleTest.hidden = selected !== "single";
  main.classList.toggle("is-rehearsal", mode.hasAttribute("data-lanes"));
  main.classList.toggle("is-softball", selected === "softball");
  state = null;
  roles = ["A"];
  if (!busy) notice = "";
  refresh();
  if (selected === "single") return;
  try {
    const response = await fetch(mode.dataset.definition);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const raw = await response.json();
    const definition = raw.version===4 ? prepare(raw) : raw;
    if (selection !== request) return;
    if (mode.hasAttribute("data-lanes")) return rehearsal.show(definition, pasted, selected);
    const useFloor = selected === "softball";
    document.querySelector(useFloor ? "#softball-play" : "#drill-home").append(drillPanel);
    if (useFloor) softball.show(definition);
    else drills.show(definition);
  } catch (error) {
    if (selection !== request) return;
    loadStatus.textContent = `Couldn’t load the drill. ${error.message}. Select the drill to retry.`;
    loadStatus.hidden = false;
  }
}

author.onclick = () => showLibrary(true,main.classList.contains("is-rehearsal") ? rehearsal.mode : undefined);

// Preserve old rehearsal links. The coach library owns the plain URL.
const example = new URLSearchParams(location.search).get("drill");
const requested = modes.find((button) => button.dataset.mode === example && button.dataset.definition);
if (new URLSearchParams(location.search).has("coach")) showLibrary(false,example);
else if (example === "create") showLibrary(true);
else if (!requested && !new URLSearchParams(location.search).has("classic")) showLibrary();
else {
  main.hidden=false;
  coach.classicEntry();
  if (requested) {
    selectMode(requested).then(() => {
      if (requested.getAttribute("aria-pressed") === "true" && !drillPanel.hidden && location.hash === "#rules") {
        const rules = document.querySelector("#rules");
        rules.open = true;
        rules.scrollIntoView();
      }
    });
  }
}
window.addEventListener("popstate",({state:route})=>{
  const discard=document.getElementById("discard-dialog");
  if (discard.open) { discard.close("keep"); history.forward(); return; }
  if (!route?.screen) return;
  if (!coach.visible && route.screen!=="classic") {
    showLibrary(false,undefined,route);
    return;
  }
  coach.restore(route);
});
}
