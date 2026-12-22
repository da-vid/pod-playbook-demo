import { confirmDiscard } from "./coach-ui.js?v=100";
import {sourceFor} from "./engine/format-4.js?v=100";
import { pulsePeriod, screenBrightness, COUNTDOWN_HOLD } from "./engine/feedback.js?v=79";
import { showResponse } from "./pod-effects.js?v=100";
import { matchCue, sampleCue } from "./engine/visual-cues.js?v=79";
import { cover } from "./coach-art.js?v=100";
import { exampleText, feedbackPrompt, portableJSON, repairHint, ruleSummaries } from "./authoring.js?v=100";
import { createDrillRunner } from "./engine/runner.js?v=100";
import { durationSeconds } from "./engine/format-3.js?v=100";
import { courtView, viewTime } from "./engine/views.js?v=100";
import { parseDraft, readRevisions, saveRevision, describeState } from "./drill-drafts.js?v=100";
import { scoreDisplay, spectatorLink, timestamp } from "./score-display.js?v=100";
import { createPodRun, guardPodClock, hardwareBlocker, placementRows } from "./pod-run.js?v=100";

// Light effects are presentation only. Repainting the same activation must not restart its clock.
export function animateLight(pad,effect,id,duration,age) {
  const animationKey=effect && [effect,id,duration].join(":");
  if(pad.effectId===animationKey)return;
  pad.effectId=animationKey;
  pad.lightAnimation?.cancel();
  if(effect==="steady")return;
  if(effect==="dim"){duration=0;age=0;}
  // A fixed lock indicator still matters with motion reduced.
  if (!effect || (effect!=="dim" && effect!=="protect" && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
  if(pulsePeriod(effect)){
    const frames=Array.from({length:25},(_,i)=>({filter:"brightness("+screenBrightness(effect,i/24)+")"}));
    pad.lightAnimation=pad.animate(frames,{duration,iterations:Infinity,delay:-age});
    return;
  }
  if (effect === "pulse") {
    pad.lightAnimation = pad.animate([{filter:"brightness(1)"},{filter:"brightness(.38)"},{filter:"brightness(1)"}],
      {duration,iterations:Infinity,delay:-age,easing:"ease-in-out"});
    return;
  }
  if (effect === "ack") return;
  const flash = effect === "flash";
  const offsets = effect==="countdown" ? [0,COUNTDOWN_HOLD,1] : [0,1];
  const frames = flash
    ? [{filter:"brightness(1)"},{filter:"brightness(1)",offset:.46},{filter:"brightness(.14)",offset:.54},{filter:"brightness(.14)"}]
    : offsets.map(offset=>({offset,filter:"brightness("+screenBrightness(effect,offset)+")"}));
  const iterations = flash ? 2 : 1;
  pad.lightAnimation = pad.animate(frames,{duration:duration/iterations,iterations,delay:-age,fill:effect==="protect" ? "none" : "forwards"});
}

export function bindRehearsal(panel, kit, refresh, personal) {
  const find = selector => panel.querySelector(selector);
  const duration = find("#match-duration"), start = find("#match-start"), stop = find("#match-stop");
  const editor = find("#draft-json"), status = find("#draft-status"), library = find("#revision");
  const form = find("#draft-form"), edit = find("#edit-draft"), cue = find("#court-cue");
  const repair = find("#repair"), example = find("#try-example");
  const libraryStatus = find("#library-status"), manual = find("#manual-copy");
  const save = find("#save-revision"), copy = find("#copy-drill");
  let guideText, unsaved = false, baseId = "", mode = "green-chase";
  const display = scoreDisplay(find(".score-display"));
  const link = spectatorLink();
  const clock = guardPodClock(() => run.active, () => interrupt("Coach clock delayed. Check the pods and restart."));
  const game = createDrillRunner(render, clock);
  const run = createPodRun(kit, game);
  const screen = find("#use-screen"), hardware = find("#use-kit"), place = find("#place-kit");
  const physicalStatus = find("#physical-status"), download = find("#save-log");
  const pads = new Map(), toggles = new Map();
  const shared = () => draft?.scope === "match";
  const acceptsTaps = () => Object.values(draft.states).some(state => state.on?.some(r => r.event === "tap"));
  const actions = find("#coach-actions");
  let physical = false, connected = false, busy = false, interruption = "";
  let sample, revisions = [], draft, setting, snapshot, frame, ticker, heartbeat;
  let dirty = false;
  const playing = () => ["countdown", "play", "finish"].includes(snapshot?.phase);

  function drawFloor(d) {
    const { width, depth, positions } = d.layout;
    pads.clear();
    const padList = d.lanes.flatMap((lane, index) => lane.pods.map(pod => {
      const pad = document.createElement("button");
      const [x, y] = positions[pod];
      pad.type = "button";
      pad.dataset.team = index % 2;
      pad.style.left = x / width * 100 + "%";
      pad.style.top = y / depth * 100 + "%";
      pad.textContent = pod;
      pad.title = `${d.rows[lane.id] ?? lane.id} · ${pod} · ${x}, ${y} ft`;
      pads.set(pod, pad);
      return pad;
    }));
    find("#court-pads").replaceChildren(...padList);
    find("#court-size").textContent = `${width} × ${depth} ft · ${pads.size} pods`;
  }

  function tap(pod) {
    if (physical || snapshot?.phase !== "play") return;
    game.tap(pod);
  }

  document.addEventListener("keydown", e => {
    if (physical || panel.hidden || snapshot?.phase !== "play" || e.ctrlKey || e.metaKey || e.altKey ||
        e.target.closest("textarea, input, select, [contenteditable=true]")) return;
    if (e.repeat && (e.key === "Enter" || e.key === " ")) return e.preventDefault();
    const pod = pads.has(e.key) ? e.key : e.key.toUpperCase();
    if (!e.repeat && pads.has(pod)) {
      e.preventDefault();
      tap(pod);
    }
  });

  function guide(state) {
    if (shared()) {
      for (const id of ["#cue-key","#match-pace","#state-guide"]) find(id).hidden = true;
      return;
    }
    const { cues, pace, timeout } = describeState(state,draft.match.palette,draft.settings);
    const steps = find("#state-guide");
    steps.hidden = Object.keys(draft.states).length === 1 && timeout !== null;
    find("#cue-key").hidden = find("#match-pace").hidden = !steps.hidden;
    if (!steps.hidden) steps.replaceChildren(...ruleSummaries(draft).map(({ name, colors, description }) => {
      const row = document.createElement("p"), title = document.createElement("strong");
      title.textContent = name;
      for (const color of colors) {
        const dot = document.createElement("i");
        dot.style.background = color;
        title.append(dot);
      }
      row.append(title, description);
      return row;
    }));
    find("#cue-key").replaceChildren(...cues.map(({ color, label, points }) => {
      const row = document.createElement("li");
      row.style.setProperty("--light", color ?? "transparent");
      const score = document.createElement("b");
      score.textContent = points === null ? "Ignored" : (points > 0 ? "+" : "") + points;
      row.append(label, score);
      return row;
    }));
    find("#match-pace").textContent = pace + ". Timeout " + (timeout > 0 ? "+" : "") + timeout + ".";
  }

  let breakFrames;
  function tick() {
    if (!frame) return;
    display.tick();
    const age = timestamp() - frame.at;
    if (breakFrames) {
      const {colors}=sampleCue(breakFrames,age+(snapshot.cueAge ?? 0));
      for (const [pod,pad] of pads) {
        const color=colors.get(pod);
        pad.style.setProperty("--light",color || "transparent");
        pad.classList.toggle("lit",Boolean(color));
      }
    }
    const { stage } = viewTime(frame.view, age);
    const text = snapshot.phase === "countdown" ? stage + " · " + Math.max(1, 3 - Math.floor(age / 1000))
      : stage === "Finish" || (stage === "Go" && !shared()) ? stage : "";
    if (cue.textContent !== text) cue.textContent = text;
  }

  function render(next) {
    const wasPlaying = playing();
    snapshot = next;
    breakFrames=matchCue(next);
    run.apply(next);
    frame = link.publish({ ...next, physical });
    display.show(frame);
    panel.dataset.phase = next.phase;
    const colors = run.placement;
    showRows();
    const labels = physical && (colors || run.active) ? run.labelsByRole : null;
    for (const light of courtView(next)) {
      const { lane, pod, color: gameColor, symbol, effect, cueId, enteredMs, durationMs }=light;
      const color = colors ? colors.get(pod) : gameColor;
      const pad = pads.get(pod);
      const letter = labels?.get(pod);
      const label = letter && letter !== pod ? letter + " · " + pod : pod;
      pad.textContent = label;
      pad.classList.toggle("long-name",label.length > 2);
      const [x, y] = next.definition.layout.positions[pod];
      const laneName = next.definition.rows[lane] ?? lane;
      pad.title = `${laneName} · ${label} · ${x}, ${y} ft`;
      pad.disabled = !colors && (physical || Boolean(breakFrames) || next.phase !== "play");
      pad.onclick = colors ? () => locate([pod]) : () => tap(pod);
      pad.dataset.symbol = symbol;
      pad.style.setProperty("--light", color ?? "transparent");
      pad.classList.toggle("lit", Boolean(color));
      animateLight(pad,effect,cueId,durationMs,next.elapsedMs-enteredMs);
      showResponse(pad,light,next.elapsedMs,"--light","transparent","lit");
      pad.setAttribute("aria-label", `${laneName} pod ${label}, ${colors ? "show position" : breakFrames ? (next.phase==="play" ? "transition" : next.phase) : !color ? "dark" : effect === "ack" ? (next.feedback || next.lanes.find(l=>l.id===lane).feedback) : shared() ? "lit " + color : symbol === "↩" ? "reset" : symbol === "✓" ? "target" : "decoy"}`);
    }
    const active = playing();
    start.hidden = active;
    start.textContent = next.phase === "idle" ? "Start match" : "Play again";
    stop.hidden = !active;
    for (const node of [library, edit, editor, ...form.querySelectorAll("button")]) node.disabled = active || run.placing;
    actions.replaceChildren(...Object.entries(next.controls ?? {}).map(([id,label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.onclick = () => {
        if (!clock.interrupted()) game.coach(id,next.token);
      };
      return button;
    }));
    find("#lane-status").replaceChildren(...(shared() ? [] : next.lanes).map((l, index) => {
      const row = document.createElement("div");
      row.dataset.team = index % 2;
      const name = document.createElement("strong");
      name.textContent = l.score.name;
      const current = next.definition.states[l.state];
      const message = current && !current.after ? "Tap to reset"
        : current && !current.draw ? "Get set"
        : l.last?.outcome === "hit" ? `${physical ? "Hit" : l.last.ms + " ms"} · ${l.score.hitStreak} in a row`
        : l.last?.outcome === "wrong" ? "Wrong tap" : l.last ? "Time out" : current ? "Go" : "Waiting";
      row.append(name, message);
      if (next.phase === "play" && !l.feedback && l.dueMs !== null) {
        const windowMs = l.dueMs - l.enteredMs;
        row.append(" · " + windowMs / 1000 + " s");
      }
      return row;
    }));
    controls();
    tick();
    if (!panel.hidden && (active !== wasPlaying || next.phase === "idle")) refresh();
    if (wasPlaying && !active && !panel.hidden) start.focus({ preventScroll: true });
  }

  function controls() {
    const fixed = !setting;
    const locked = playing() || dirty;
    save.disabled = copy.disabled = locked || run.placing;
    example.disabled = (dirty && Boolean(editor.value.trim())) || unsaved || playing() || run.placing;
    find("#preview-draft").disabled = playing() || run.placing || !editor.value.trim();
    duration.disabled = fixed || locked;
    find("#less").disabled = fixed || locked || duration.valueAsNumber <= Number(duration.min);
    find("#more").disabled = fixed || locked || duration.valueAsNumber >= Number(duration.max);
    const invalid = !fixed && !duration.validity.valid;
    const missing = Math.max(0, pads.size - kit.labels.length);
    const unsupported = hardwareBlocker(draft);
    const blocked = physical && (missing > 0 || unsupported);
    start.disabled = locked || invalid || busy || blocked;
    screen.disabled = hardware.disabled = busy || playing() || run.placing;
    if (unsupported) hardware.disabled = true;
    for (const input of toggles.values()) input.disabled = locked;
    screen.setAttribute("aria-pressed", String(!physical));
    hardware.setAttribute("aria-pressed", String(physical));
    place.hidden = !physical || playing();
    place.disabled = busy || blocked || dirty;
    place.textContent = run.placing ? "Turn off placement lights" : "Light for placement";
    download.hidden = !run.log || run.active;
    physicalStatus.hidden = !physical && !unsupported;
    const taps = acceptsTaps();
    physicalStatus.textContent = interruption || unsupported || (missing
      ? `Connect ${missing} more ${missing === 1 ? "pod" : "pods"} above to play.`
      : run.placing ? "Select a group or a spot on the diagram to light it white."
      : !taps ? "Watch the pod signals and use the coach buttons."
      : draft.controls ? "Tap the physical pods. Use the coach buttons between turns."
      : "Tap the physical pods. Device times stay in the log until verified.");
    find("#court-help").textContent = run.placing ? "Select a spot to light it white"
      : !taps ? "Use the coach buttons" : physical ? "Tap the physical pods"
      : [...pads.keys()].every(k => /^[a-z]$/i.test(k)) ? "Click a pod or press its letter" : "Click a pod to tap";
    const error = find("#setup-error");
    error.hidden = !(invalid || dirty || snapshot?.error);
    error.textContent = snapshot?.error || (dirty ? "Preview your JSON edits before starting." :
      `Use a whole number from ${duration.min} to ${duration.max} seconds.`);
  }

  function loadDraft(d) {
    draft = d;
    dirty = false;
    find("#draft-cover-art").innerHTML = cover(d);
    find("#draft-cover").hidden = false;
    find("#match-title").textContent = d.name;
    find("#match-instructions").textContent = d.instructions;
    setting = typeof d.match.durationSeconds === "string" ? d.match.durationSeconds.slice("$settings.".length) : null;
    const spec = d.settings?.[setting];
    if (hardwareBlocker(d)) physical = false;
    const seconds = durationSeconds(d, {}) ?? spec?.default ?? null;
    find('label[for="match-duration"]').hidden = find(".duration-control").hidden = seconds === null;
    toggles.clear();
    const options = find("#match-options");
    options.replaceChildren();
    for (const [key,option] of Object.entries(d.settings ?? {})) {
      if (option.type !== "boolean") continue;
      const input = document.createElement("input"), label = document.createElement("label");
      input.type = "checkbox";
      input.checked = option.default;
      input.onchange = () => game.load(draft,overrides());
      label.append(input,option.label);
      options.append(label);
      toggles.set(key,input);
    }
    duration.min = spec?.min ?? seconds;
    duration.max = spec?.max ?? seconds;
    duration.value = seconds ?? "";
    find("#duration-range").textContent = spec ? `${spec.min}–${spec.max} s` : "Fixed";
    drawFloor(d);
    guide(d.states[d.start]);
    game.load(d);
  }

  function selected() {
    return revisions.find(r => r.id === baseId)?.definition ?? sample;
  }

  function reset() {
    const d = selected();
    unsaved = false;
    options(baseId);
    libraryStatus.textContent = "";
    repair.hidden = manual.hidden = true;
    editor.value = portableJSON(d);
    status.textContent = "";
    editor.removeAttribute("aria-invalid");
    loadDraft(d);
  }

  function options(id) {
    library.replaceChildren(new Option(sample.name + " · Original", ""), ...revisions.map(r =>
      new Option(`${r.definition.name} · ${new Date(r.savedAt).toLocaleString()}`, r.id)));
    baseId = id;
    library.value = baseId;
  }

  function preview() {
    manual.hidden = repair.hidden = true;
    try {
      const d = parseDraft(editor.value);
      physical = false;
      interruption = "";
      unsaved = true;
      options(baseId);
      const current = new Option("Unsaved · " + d.name, "preview");
      current.disabled = true;
      library.prepend(current);
      current.selected = true;
      loadDraft(d);
      editor.removeAttribute("aria-invalid");
      status.textContent = "Valid draft. Try it in the simulator, then save a new revision.";
      libraryStatus.textContent = "Unsaved preview · " + d.name + ". Save a new revision to keep it.";
      return true;
    } catch (error) {
      dirty = true;
      find("#draft-cover").hidden = true;
      controls();
      editor.setAttribute("aria-invalid", "true");
      const pod = error.message.match(/^layout\.positions\.([A-Za-z0-9]+)/)?.[1];
      for (const [key, pad] of pads) pad.classList.toggle("problem", pod === key);
      status.textContent = error.message + ". " + repairHint(error.message) + " The court still shows the last valid layout.";
      repair.hidden = false;
      find("#repair-status").textContent = "Includes the full draft and error. Remove private details first.";
      return false;
    }
  }

  function showEditor(open) {
    if (!open && draft && !dirty && !unsaved && !editor.value) {
      editor.value = portableJSON(draft);
      status.textContent = "";
    }
    find("#draft-cover").hidden = dirty || !editor.value.trim();
    form.hidden = !open;
    edit.setAttribute("aria-expanded", String(open));
    edit.textContent = open ? "Hide editor" : "Paste or edit JSON";
  }

  async function readGuide() {
    if (!guideText) {
      const response = await fetch("drills/authoring.md?v=100");
      if (!response.ok) throw new Error("Couldn’t load the guide. Check the local server and retry.");
      guideText = await response.text();
    }
    return guideText;
  }

  async function copyText(target, makeText, success) {
    manual.hidden = true;
    let text;
    try { text = await makeText(); }
    catch (error) { target.textContent = error.message; return; }
    try {
      await navigator.clipboard.writeText(text);
      target.textContent = success;
    } catch {
      manual.hidden = false;
      const field = find("#copy-text");
      field.value = text;
      field.focus();
      field.select();
      target.textContent = "Select and copy the text below the court.";
    }
  }

  find("#copy-feedback").onclick = () => copyText(find("#repair-status"),
    async () => feedbackPrompt(await readGuide(), editor.value), "Feedback copied. Paste it into your AI chat, then replace the draft here.");
  copy.onclick = () => copyText(libraryStatus, () => portableJSON(draft),
    "Drill JSON copied. Paste it into another editor to use the same rules and layout.");
  function checkAndShow() {
    if (preview()) find("#draft-cover").scrollIntoView({ block: "start" });
  }
  example.onclick = async () => {
    try {
      const text = exampleText(await readGuide());
      if (example.disabled || form.hidden || panel.hidden) return;
      editor.value = text;
      checkAndShow();
    } catch (error) { status.textContent = error.message; }
  };
  find("#close-editor").onclick = () => { showEditor(false); edit.focus(); };
  library.onchange = () => {
    baseId = library.value;
    reset();
  };
  edit.onclick = () => {
    showEditor(form.hidden);
    if (!form.hidden) { controls(); editor.focus(); editor.select(); }
  };
  editor.oninput = () => {
    dirty = true;
    find("#draft-cover").hidden = true;
    repair.hidden = manual.hidden = true;
    libraryStatus.textContent = "";
    status.textContent = "Preview to check this draft.";
    editor.removeAttribute("aria-invalid");
    controls();
  };
  find("#reset-draft").onclick = reset;
  find("#preview-draft").onclick = checkAndShow;
  save.onclick = () => {
    if (dirty || playing() || run.placing) return;
    try {
      const saved = saveRevision(personal, draft, baseId || null);
      revisions.unshift(saved);
      options(saved.id);
      unsaved = false;
      controls();
      libraryStatus.textContent = status.textContent = "Saved in My drills on this browser. Earlier revisions are unchanged.";
    } catch {
      libraryStatus.textContent = status.textContent = "Couldn’t save in this browser. Copy your JSON to keep it. You can still simulate.";
    }
  };

  const overrides = () => ({
    ...(setting ? { [setting]: duration.valueAsNumber } : {}),
    ...Object.fromEntries([...toggles].map(([key,input]) => [key,input.checked])),
  });
  duration.oninput = () => {
    controls();
    if (!dirty && duration.validity.valid) game.load(draft, overrides());
  };
  function adjust(delta) {
    duration.value = Math.min(+duration.max, Math.max(+duration.min, (duration.valueAsNumber || +duration.min) + delta));
    duration.oninput();
  }
  find("#less").onclick = () => adjust(-5);
  find("#more").onclick = () => adjust(5);
  start.onclick = () => {
    if (playing() || start.disabled) return;
    showEditor(false);
    interruption = "";
    game.load(draft, overrides());
    if (physical) run.start(snapshot, unsaved ? null : baseId || null);
    game.advance();
    stop.focus({ preventScroll: true });
    find(".court-card").scrollIntoView({ block: "nearest" });
  };
  stop.onclick = () => game.stop();

  function usePods(value) {
    if (playing() || run.placing || physical === value || (value && draft && hardwareBlocker(draft))) return;
    physical = value;
    interruption = "";
    if (!panel.hidden && draft) game.load(draft, (!setting || duration.validity.valid) ? overrides() : {});
  }
  screen.onclick = () => usePods(false);
  hardware.onclick = () => usePods(true);
  function showRows() {
    const rows = find("#placement-rows");
    if (run.placing && !rows.hidden) return;
    rows.hidden = !run.placing;
    if (rows.hidden) return;
    const buttons = placementRows(draft, kit.labels).map(({ name, pods }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Show " + name;
      button.onclick = () => locate(pods.map(pod => pod.role));
      const labels = document.createElement("small");
      labels.textContent = pods.map(p => p.role === p.label ? p.label : p.label + " (" + p.role + ")").join(" · ");
      button.append(labels);
      return button;
    });
    const all = document.createElement("button");
    all.type = "button";
    all.textContent = "All colors";
    all.onclick = () => locate();
    rows.replaceChildren(...buttons, all);
  }

  function locate(roles) {
    void run.place(snapshot, roles);
    render(snapshot);
  }

  place.onclick = () => {
    interruption = "";
    if (run.placing) void run.cancelPlacement();
    else void run.place(snapshot);
    render(snapshot);
    refresh();
    if (run.placing) find(".court-card").scrollIntoView({ block: "nearest" });
  };
  download.onclick = () => {
    const blob = new Blob([JSON.stringify(run.log, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "pod-playbook-" + run.log.started.replaceAll(":", "-") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  function interrupt(message) {
    if (!run.active && !run.placing) return;
    interruption = message;
    if (run.active) game.stop();
    else {
      void run.cancelPlacement();
      render(snapshot);
      refresh();
    }
  }
  window.addEventListener("pagehide", () => interrupt("Session interrupted. Check the lights before restarting."));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) interrupt("Coach page hidden. Check placement and start a new match.");
  });
  find("#spectate").onclick = () => {
    const warning = find("#board-error");
    warning.hidden = link.open();
    warning.textContent = "Allow pop-ups for this page, then open the scoreboard again.";
  };

  return {
    get mode() { return mode; },
    async confirmSwitch(next) {
      if (mode === next || !(dirty || unsaved)) return true;
      if (!await confirmDiscard()) return false;
      // The same diagnostic can reopen without reloading its definition.
      reset();
      showEditor(false);
      return true;
    },
    get roles() { return connected && !physical ? [] : [...pads.keys()]; },
    get locked() { return !panel.hidden && (playing() || run.placing); },
    event(packet) {
      if (packet.type !== "packet" || !clock.interrupted()) run.event(packet);
    },
    lost(label) {
      if (!run.lost(label)) return;
      interruption = `Pod ${label} lost. Check its light, reconnect and verify placement before restarting.`;
      render(snapshot);
    },
    sync(hasKit, connecting, automatic) {
      busy = connecting;
      if (connected !== hasKit) {
        connected = hasKit;
        // A late radio must not take over an open simulator or AI preview.
        if (!connected || !automatic || panel.hidden) usePods(connected);
      }
      if (!panel.hidden && draft) controls();
    },
    show(definition, pasted, selected) {
      panel.hidden = false;
      try { revisions = readRevisions(personal); } catch { revisions = []; }
      if (!sample || mode !== selected || (baseId && !revisions.some(r => r.id === baseId) && !dirty && !unsaved)) {
        mode = selected;
        baseId = "";
        interruption = "";
        showEditor(false);
        sample = definition;
        reset();
      } else {
        if (!dirty && !unsaved) options(baseId);
        game.load(draft, (!setting || duration.validity.valid) ? overrides() : {});
      }
      if (pasted) {
        editor.value = JSON.stringify(sourceFor(pasted), null, 2);
        showEditor(true);
        preview();
      }
      ticker = setInterval(tick, 80);
      heartbeat = setInterval(() => link.heartbeat(), 1000);
    },
    hide() {
      if (panel.hidden) return;
      panel.hidden = true;
      void run.cancelPlacement();
      game.stop();
      link.hide();
      clearInterval(ticker);
      clearInterval(heartbeat);
    },
  };
}
