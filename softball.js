import { showResponse } from "./pod-effects.js?v=100";
import {
  AI_PROMPT, DEPTH, LEGACY_KEY, NUMBERS, PODS, POINTS, SAMPLE, WIDTH,
  parseDrill, readLibrary, saveDrill, validateDrill,
} from "./softball-drill.js";

// The library stores the coach's layout and settings. Apply them to the shared rules template.
function rulesForDesign(template, design) {
  const rules = structuredClone(template);
  rules.name = design.name;
  rules.turns.perPlayer = design.attempts_per_player_per_set;
  rules.turns.sets = design.sets;
  rules.states.rest.after.ms = design.rest_seconds * 1000;
  rules.states.waiting.after.ms = [design.cue_delay_min_seconds * 1000, design.cue_delay_max_seconds * 1000];
  rules.states.lit.after.ms = design.tap_timeout_seconds * 1000;
  return rules;
}

export function bindSoftball(panel, simulator) {
  let template;
  const find = (selector) => panel.querySelector(selector);
  const floor = find(".softball-floor");
  const markers = [find(".player-start"), ...floor.querySelectorAll("[data-pod]")];
  const title = find("#softball-title");
  const librarySelect = find("#softball-library");
  const importer = find("#softball-import");
  const importFields = find("#softball-import-fields");
  const paste = find("#softball-paste");
  const importStatus = find("#softball-import-status");
  const prompt = find("#softball-prompt");
  const editor = find("#softball-editor");
  const form = find("#softball-form");
  const fields = find("#softball-fields");
  const errors = find("#softball-errors");
  const save = find("#softball-save");
  const saveStatus = find("#softball-save-status");

  find("#softball-coordinates").innerHTML = POINTS.map(([key, label]) => `
    <tr><th scope="row">${label}</th>
      <td><input name="${key}.x_ft" aria-label="${label} X in feet" type="number" min="2" max="10" step="1" required></td>
      <td><input name="${key}.y_ft" aria-label="${label} Y in feet" type="number" min="2" max="8" step="1" required></td>
    </tr>`).join("");

  let library = new Map();
  try {
    library = readLibrary(localStorage);
  } catch {
    // Editing and simulation also work when browser storage is blocked.
  }
  const drafts = new Map();
  let selected = library.has(LEGACY_KEY) ? LEGACY_KEY : "sample";
  let design = library.get(selected) ?? SAMPLE;
  let problems = validateDrill(design);

  function render(state, useFloor, hardware) {
    const playing = state.phase === "playing";
    fields.disabled = importFields.disabled = librarySelect.disabled = playing;
    markers.slice(1).forEach((button) => {
      const pod = button.dataset.pod;
      const index = state.definition.lanes.findIndex((lane) => lane.pods.includes(pod));
      const light = useFloor && state.lanes[index]?.lights.find(l => l.pod === pod);
      const lit = Boolean(light);
      button.classList.toggle("pulse-choice",light?.effect === "pulse");
      const events = state.definition.states[state.lanes[index]?.state]?.on;
      const accepting = useFloor && playing && (events?.tap || events?.otherTap || events?.targetTap);
      button.disabled = hardware || !accepting;
      button.classList.toggle("is-lit", lit);
      button.style.setProperty("--floor-color", light?.effect === "ack" ? light.color : state.definition.lanes[index]?.color ?? "#a1f9b0");
      showResponse(button,light,performance.now(),"--floor-color","transparent","is-lit");
      button.setAttribute("aria-label", `Pod ${pod}, ${lit ? "lit" : "dark"}`);
    });
  }

  function preview() {
    title.textContent = design.name || "Untitled drill";
    const cue = find("#softball-cue");
    cue.textContent = design.coaching_cue;
    cue.hidden = !design.coaching_cue;
    const plan = find("#softball-plan");
    plan.hidden = ![design.sets, design.attempts_per_player_per_set, design.rest_seconds].every(Number.isFinite);
    plan.textContent =
      `${design.sets} sets · ${design.attempts_per_player_per_set} attempts per player per set · ${design.rest_seconds} s between sets`;
    const flagged = new Set(problems.flatMap((issue) => issue.points));
    POINTS.forEach(([key, label], index) => {
      const { x_ft: x, y_ft: y } = design[key];
      const marker = markers[index];
      const onFloor = Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= WIDTH && y >= 0 && y <= DEPTH;
      marker.hidden = !onFloor;
      if (onFloor) {
        marker.style.left = `${x / WIDTH * 100}%`;
        marker.style.bottom = `${y / DEPTH * 100}%`;
        marker.title = `${index === 0 ? label : `Pod ${label}`} (${x}, ${y}) ft`;
      }
      marker.classList.toggle("has-layout-error", flagged.has(key));
      for (const axis of ["x_ft", "y_ft"]) {
        form.elements.namedItem(`${key}.${axis}`).setAttribute("aria-invalid", String(flagged.has(key)));
      }
    });
    find("#softball-unplotted").hidden = !markers.some((marker) => marker.hidden);
    errors.replaceChildren(...problems.map(({ message }) => {
      const item = document.createElement("li");
      item.textContent = message;
      return item;
    }));
    errors.hidden = problems.length === 0;

    save.disabled = problems.length > 0;
    if (problems.length) {
      simulator.hide();
      markers.slice(1).forEach((button) => { button.disabled = true; });
    } else {
      simulator.show(rulesForDesign(template, design), PODS);
    }
  }

  function fillForm(drill) {
    for (const key of ["name", "coaching_cue"]) {
      form.elements.namedItem(key).value = typeof drill[key] === "string" ? drill[key] : "";
    }
    const setNumber = (key, value) => { form.elements.namedItem(key).value = Number.isFinite(value) ? value : ""; };
    for (const [key] of NUMBERS) setNumber(key, drill[key]);
    for (const [key] of POINTS) {
      for (const axis of ["x_ft", "y_ft"]) setNumber(`${key}.${axis}`, drill[key]?.[axis]);
    }
  }

  function updateDraft() {
    const number = (key) => form.elements.namedItem(key).valueAsNumber;
    const draft = {
      name: form.elements.namedItem("name").value.trim(),
      coaching_cue: form.elements.namedItem("coaching_cue").value.trim(),
    };
    for (const [key] of NUMBERS) draft[key] = number(key);
    for (const [key] of POINTS) draft[key] = { x_ft: number(`${key}.x_ft`), y_ft: number(`${key}.y_ft`) };
    problems = validateDrill(draft);
    design = draft;
    drafts.set(selected, draft);
    saveStatus.hidden = true;
    preview();
  }

  function refreshLibrary() {
    const options = [new Option(`${SAMPLE.name} (sample)`, "sample")];
    for (const [id, drill] of library) options.push(new Option(drill.name, id));
    if (drafts.has("import")) options.push(new Option("Imported draft", "import"));
    librarySelect.replaceChildren(...options);
    librarySelect.value = selected;
    save.textContent = library.has(selected) ? "Save changes" : "Save as new drill";
  }

  function openDrill(id) {
    selected = id;
    fillForm(drafts.get(id) ?? library.get(id) ?? SAMPLE);
    refreshLibrary();
    updateDraft();
  }

  refreshLibrary();
  fillForm(design);
  librarySelect.addEventListener("change", () => openDrill(librarySelect.value));
  find("#softball-import-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (importFields.disabled) return;
    try {
      drafts.set("import", parseDrill(paste.value));
    } catch (error) {
      importStatus.textContent = error.message;
      importStatus.hidden = false;
      return;
    }
    importStatus.hidden = true;
    importer.open = false;
    editor.open = true;
    openDrill("import");
    title.focus();
  });
  paste.addEventListener("input", () => { importStatus.hidden = true; });
  prompt.value = AI_PROMPT;
  find("#softball-copy").addEventListener("click", async () => {
    const status = find("#softball-copy-status");
    try {
      await navigator.clipboard.writeText(AI_PROMPT);
      status.textContent = "Prompt copied.";
    } catch {
      prompt.select();
      status.textContent = "The prompt is selected. Copy it with your keyboard.";
    }
    status.hidden = false;
  });

  form.addEventListener("input", updateDraft);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (fields.disabled || problems.length > 0) return;
    try {
      const previousKey = selected;
      const existingKey = library.has(selected) ? selected : null;
      const key = saveDrill(localStorage, existingKey, design);
      library.set(key, design);
      drafts.delete(previousKey);
      selected = key;
      refreshLibrary();
      saveStatus.textContent = existingKey ? "Changes saved on this browser." : "New drill saved on this browser.";
    } catch {
      saveStatus.textContent = "Browser storage is unavailable. You can still simulate this edit.";
    }
    saveStatus.hidden = false;
  });
  find("#softball-restore").addEventListener("click", () => {
    drafts.delete("sample");
    openDrill("sample");
  });
  floor.addEventListener("click", (event) => {
    const pod = event.target.closest("[data-pod]");
    if (pod) simulator.tap(pod.dataset.pod);
  });

  return {
    render,
    show(definition) {
      template = definition;
      panel.hidden = false;
      preview();
    },
    hide() { panel.hidden = true; },
  };
}
