import {sourceFor} from "./engine/format-4.js?v=100";
import { showResponse } from "./pod-effects.js?v=100";
import { parseDraft } from "./drill-drafts.js?v=100";
import { createDrillRunner } from "./engine/runner.js?v=100";
import { METRICS } from "./engine/definition.js?v=100";

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function resultText(last) {
  if (!last) return "";
  const result = { hit: `${last.ms} ms`, early: "False start", wrong: "Wrong pod", miss: "Missed" };
  return `${last.player} · ${result[last.outcome]}`;
}

export function bindSimulator(panel, renderFloor, onState, openDraft) {
  const find = (selector) => panel.querySelector(selector);
  const start = find("#drill-start"), stop = find("#drill-stop");
  const board = find("#virtual-lanes"), scores = find("#drill-scores");
  const editor = find("#definition-text"), feedback = find("#definition-status");
  const count = find("#player-count"), coach = find("#coach-controls");
  let activePods = [];
  let hardware = false;
  let original, snapshot, laneViews = [], scoreViews = [], layoutPods = [];

  function build(d, roster) {
    find("#drill-title").textContent = d.name;
    find("#drill-instructions").textContent = d.instructions ?? "";
    activePods = roster.flatMap((lane) => lane.pods);
    find("#player-setup").hidden = !d.setup;
    if (d.setup) {
      count.replaceChildren(...d.lanes.map((_, i) => new Option(String(i + 1), String(i + 1))));
      count.value = String(d.setup.playerCount);
      find("#assigned-pods").textContent = `${activePods.length === 1 ? "Pod" : "Pods"} ${activePods.join(", ")}`;
    }
    board.classList.toggle("many-buzzers", Boolean(d.setup) && roster.length > 2);
    board.hidden = d.scope !== "match" && layoutPods.length > 0 && layoutPods.length === activePods.length && layoutPods.every((p) => activePods.includes(p));
    laneViews = roster.map((config) => {
      const section = element("section", "", "team-lane");
      const player = element("h3", "");
      const group = element("div", "", "team-pods");
      const pads = config.pods.map((pod) => {
        const button = element("button", pod);
        button.type = "button";
        button.style.setProperty("--pod-color", config.color ?? "#a1f9b0");
        button.addEventListener("click", () => virtualTap(pod));
        button.addEventListener("keydown", (e) => {
          if (e.repeat && ["Enter", " "].includes(e.key)) e.preventDefault();
        });
        group.append(button);
        return button;
      });
      const message = element("p", "", "lane-message");
      section.append(player, group, message);
      return { section, player, pads, message };
    });
    board.replaceChildren(...laneViews.map((v) => v.section));
    scoreViews = [];
    scores.replaceChildren();
    scores.hidden = !d.scoreboard;
    if (d.scoreboard) for (const name of roster.flatMap((l) => l.players)) {
      const card = element("div", "", "score-card");
      card.append(element("h3", name));
      const dl = element("dl", "", "drill-scores");
      const cells = d.scoreboard.show.map((key) => {
        const entry = element("div", "");
        const value = element("dd", "");
        entry.append(element("dt", METRICS[key]), value);
        dl.append(entry);
        return { key, value };
      });
      card.append(dl);
      scores.append(card);
      scoreViews.push(cells);
    }
    coach.hidden = d.scope !== "match";
    coach.replaceChildren(...Object.entries(d.controls ?? {}).map(([id, label]) => {
      const button = element("button", label);
      button.type = "button";
      button.dataset.call = id;
      button.addEventListener("click", () => game.coach(id));
      return button;
    }));
    editor.value = JSON.stringify(sourceFor(d), null, 2);
  }

  function render(s) {
    if (snapshot?.definition !== s.definition) build(s.definition, s.definition.lanes.slice(0, s.lanes.length));
    snapshot = s;
    onState(s, activePods);
    const { definition: d, phase } = s;
    const playing = phase === "playing";
    count.disabled = playing;
    const ready = [];
    const messages = [];
    let played = 0;
    s.lanes.forEach((lane, i) => {
      const state = lane.state === null ? null : d.states[lane.state];
      const { player, pads, message } = laneViews[i];
      player.textContent = lane.player;
      const hint = state?.prompt ?? (lane.target ? `Tap pod ${lane.target}.` : "");
      message.textContent = [resultText(lane.last), hint].filter(Boolean).join(" · ");
      if (board.hidden && message.textContent) messages.push([resultText(lane.last), hint && `${lane.player} · ${hint}`].filter(Boolean).join(" · "));
      if (state?.on?.ready) ready.push(lane.player);
      played += lane.played;
      pads.forEach((pad, j) => {
        const pod = d.lanes[i].pods[j], light = lane.lights.find(l => l.pod === pod);
        const lit = Boolean(light);
        pad.style.setProperty("--pod-color", light?.effect === "ack" ? light.color : d.lanes[i].color ?? "#a1f9b0");
        pad.classList.toggle("pulse-choice",light?.effect === "pulse");
        pad.classList.toggle("is-lit", lit);
        showResponse(pad,light,performance.now(),"--pod-color","transparent","is-lit");
        pad.setAttribute("aria-label", `Pod ${pod}, ${lit ? "lit" : "dark"}`);
        // Keep keyboard focus on the pad across an automatic next cue.
        pad.setAttribute("aria-disabled", String(hardware || !(lane.acceptsTap ?? (playing && (state?.on?.tap || state?.on?.targetTap || state?.on?.otherTap)))));
      });
    });
    s.scores.forEach((row, i) => {
      for (const { key, value } of scoreViews[i] ?? []) {
        value.textContent = row[key] === null ? "—" : key === "bestMs" ? `${row[key]} ms` : row[key];
      }
    });
    const progress = [];
    if (s.match) {
      progress.push(`Question ${s.match.question}`);
      if (playing) messages.push([s.match.claimant && `${s.match.claimant} has the floor.`, s.match.prompt].filter(Boolean).join(" "));
      for (const button of coach.children) button.disabled = !s.match.available.includes(button.dataset.call);
    }
    if (s.remaining !== null) progress.push(`${Math.ceil(s.remaining / 1000)} s`);
    if (d.turns) {
      const count = d.turns.perPlayer * s.scores.length * (d.turns.sets ?? 1);
      progress.push(`${played} of ${count} attempts`);
      if ((d.turns.sets ?? 1) > 1 && d.lanes.length === 1) {
        const set = Math.min(d.turns.sets, 1 + Math.floor(played / (d.turns.perPlayer * s.scores.length)));
        progress.push(`Set ${set} of ${d.turns.sets}`);
      }
    }
    find("#drill-progress").textContent = progress.join(" · ");
    if (phase === "finished") {
      messages.push("Drill complete.");
      if (s.leaders.length > 1) messages.push(`Tie between ${s.leaders.join(" and ")}.`);
      else if (s.leaders.length) messages.push(`${s.leaders[0]} wins.`);
      else if (d.scoreboard?.rankBy === "bestMs") messages.push("No valid taps.");
    }
    if (phase === "stopped") messages.push("Drill stopped.");
    find("#drill-status").textContent = messages.join(" ");
    start.hidden = playing && !ready.length;
    start.textContent = ready.length ? `Ready · ${ready.join(", ")}` : phase === "idle" ? (s.match ? "Open first question" : "Start drill") : "Play again";
    stop.hidden = !playing;
    if (layoutPods.length) renderFloor(s, board.hidden, hardware);
    if (!start.hidden && document.activeElement?.closest("#virtual-lanes, .softball-floor")) start.focus({ preventScroll: true });
  }

  const game = createDrillRunner(render, undefined, { maxVersion: 2 });
  count.addEventListener("change", () => {
    const { definition, phase } = snapshot;
    if (!definition.setup || phase === "playing") return;
    const draft = editor.value;
    const hasDraft = draft !== JSON.stringify(sourceFor(definition), null, 2);
    game.load({ ...definition, setup: { ...definition.setup, playerCount: Number(count.value) } });
    if (hasDraft) {
      editor.value = draft;
      feedback.textContent = "Roster updated. Run your JSON draft to apply its own settings.";
    } else {
      feedback.textContent = "";
    }
  });

  function virtualTap(pod) {
    if (!hardware) game.tap(pod);
  }
  function advance() {
    if (start.disabled) return;
    game.advance();
    if (!start.hidden || hardware) return;
    const target = board.hidden ? document.querySelector(".softball-floor") : laneViews[0]?.pads[0];
    target?.focus({ preventScroll: true });
  }
  start.addEventListener("click", advance);
  stop.addEventListener("click", () => { game.stop(); start.focus(); });
  document.addEventListener("keydown", (e) => {
    if (hardware || panel.hidden || snapshot?.phase !== "playing" || e.repeat || e.altKey || e.ctrlKey || e.metaKey ||
        e.target.closest("input, textarea, select, [contenteditable=true]")) return;
    const pod = activePods.find((p) => p === e.key || p === e.key.toUpperCase());
    if (pod) { e.preventDefault(); game.tap(pod); }
  });
  find("#definition-run").addEventListener("click", () => {
    try {
      const document = JSON.parse(editor.value);
      if ([3,4].includes(document?.version)) return openDraft(parseDraft(editor.value));
      game.load(document);
      feedback.textContent = start.disabled ? "Definition loaded. Finish connecting the required pods to start." : "Running this definition.";
      advance();
    } catch (error) {
      feedback.textContent = error.message;
    }
  });
  find("#definition-restore").addEventListener("click", () => {
    game.load(original);
    feedback.textContent = "Original definition restored.";
  });

  return {
    show(definition, floorPods = []) {
      original = definition;
      layoutPods = floorPods;
      feedback.textContent = "";
      panel.hidden = false;
      game.load(definition);
    },
    hide() {
      game.stop();
      layoutPods = [];
      panel.hidden = true;
    },
    setInput(physical, ready) {
      hardware = physical;
      for (const lane of laneViews) for (const pad of lane.pads) pad.disabled = physical;
      start.disabled = !ready;
    },
    stop: game.stop,
    tap: virtualTap,
    physicalTap: (pod, ms) => game.tap(pod, ms),
  };
}
