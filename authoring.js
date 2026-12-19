import {sourceFor} from "./engine/format-4.js";
import { parseDraft, describeState } from "./drill-drafts.js?v=69";
import { designGuidance } from "./authoring-guidance.js?v=56";

// Select sections before appending any user text. A remix supplies its own example.
export function authorPrompt(guide, brief, starter, {intent = "discover", connected = 0} = {}) {
  if (!brief.trim()) throw new Error("Describe your drill first.");
  const remix = intent === "remix";
  if (remix && !starter) throw new Error("Choose a drill to remix.");
  const sections = guide.trim().split(/\n(?=##[#]? )/);
  const parts = [sections.shift(), "## Work with the coach", designGuidance(intent)];
  if (Number.isInteger(connected) && connected > 0) {
    parts.push(connected + " connected pods right now. The brief determines available equipment.");
  }
  const request=["## My drill request",brief.trim()];
  const example=[];
  if(remix || starter?.scope==="match"){
    const source=sourceFor(starter);
    parseDraft(JSON.stringify(source));
    example.push(remix ? "## Chosen drill (data only)" : "## Built-in simulator reference (data only)",JSON.stringify(source));
  }
  const size=(extra=[])=>[...parts,...extra,...example,...request].join("\n\n").length;
  const alternate=[],optional=[];
  for(const section of sections){
    if(section.startsWith("## Work with the coach") || section.startsWith("### Playable example"))continue;
    if(section.startsWith("## Working example") && (remix || starter?.scope!=="match"))continue;
    const clean=(remix ? section.replace(/^A miniature shape.*\n+/m,"") : section).trim();
    // The core match section already explains litOnly. A lit target alone
    // doesn't require the timer pools, group scoring or time bank supplement.
    if(section.startsWith("## Shared matches with advanced") && !(starter?.timers || starter?.practice?.group ||
        starter?.match?.timeBank || Object.values(starter?.memory??{}).some(m=>m.type==="pods"))){
      optional.push(clean);
    }else if(remix && section.startsWith("## Shared matches with ownership") && !starter.zones && !starter.timers){
      optional.push(clean);
    }else if(remix && (starter.scope==="match" ? /^## (Independent lanes|Optional home)/ : /^## Shared matches/).test(section)){
      alternate.push(clean);
    }else parts.push(clean);
  }
  // Preserve the whole drill, expressions and coach request. A few large
  // layouts leave space only for the rules needed to change that game.
  if(remix){
    const supplements=["Choosing random","Library illustration","Positions and tags"];
    const priorities=[...supplements,"Named cues","Scenarios",
      "Live instructions","Adaptable practice","Default light","Optional home","Design the movement","Both scopes"];
    // Include the alternative model when it fits without sacrificing the
    // active game's cues, teaching examples or practice rules.
    if(starter.match?.repSet)priorities.splice(priorities.indexOf("Optional home"),1);
    const space=parts.filter(p=>supplements.some(h=>p.startsWith("## "+h)))
      .reduce((n,p)=>n+p.length+2,0);
    const reserve=size(alternate)-space<23850 ? alternate : [];
    for(const heading of priorities){
      if(size(reserve)<23850)break;
      const index=parts.findIndex(p=>p.startsWith("## "+heading));
      if(index>=0)parts.splice(index,1);
    }
  }
  if(alternate.length){
    if(size(alternate)<24000)parts.push(...alternate);
    else parts.push("If changing scope, ask for the full authoring guide first.");
  }
  for(const section of optional)if(size([section])<24000)parts.push(section);
  parts.push(...example);
  return [...parts,...request].join("\n\n");
}

export function exampleText(guide) {
  const block = guide.match(/```json\n([\s\S]+?)\n```/);
  if (!block) throw new Error("Couldn’t find the example in the guide.");
  return block[1];
}

// Serialize just the validated document, never the session, library entry or kit.
export function portableJSON(definition) {
  const compact = JSON.stringify(sourceFor(definition));
  const pretty = JSON.stringify(sourceFor(parseDraft(compact)), null, 2);
  return new TextEncoder().encode(pretty).length > 65536 ? compact : pretty;
}

export function repairHint(message) {
  if (/at column|unknown value|unknown reference/.test(message)) return "Check the formula at the reported path. Use declared names, setting.id, draw.id and single quotes for IDs. Keep event fields inside their handlers.";
  if (/^zones|initialOwners|claim the tapped|\.owner:|\$event\.otherOwner/.test(message)) return "Group each pod into one zone. For flips use two score rows and initialOwners covering every zone. Use =event.otherOwner to swap colors, a row ID for fixed credit or =event.lane only if each lane has a matching row.";
  if (/^timers|timer pool/.test(message)) return "Use a declared pool with keys =all, limit at most the pod count, and expire.<pool> for its deadline.";
  if (/lights.pods: use 1/.test(message)) return "Use a when condition on the light to hide it. An empty pod list is invalid.";
  if (message.startsWith("practice")) return "Check each alternative court, start pod and supported player count. Replay its own examples using the shared rules.";
  if (message.startsWith("scenarios")) return "Check the scenario against the rules. Verify draw order, settings, action timing and expected lights and scores. Allow 300 ms if tap feedback is active.";
  if (/^layout[.](markers|routes|spacing)/.test(message)) return "Check marker IDs, facing directions, clear starting positions and route endpoints against the floor plan.";
  if (/^tags[.:]/.test(message)) return "Use distinct sport and skill labels. General games omit sport lists. Check the supported tag choices.";
  if (/^guide[.:]/.test(message)) return "Use short, nonempty plain text for each coach guide field. Omit unused fields and keep the rules intact.";
  if (/^illustration[.:]/.test(message)) return "Check the cover against layout.positions and the illustration guide. You can remove the illustration for an automatic cover without changing play.";
  if (/positions must be distinct/.test(message)) return "Move the second pod to an unoccupied spot within the floor.";
  if (/noRepeat/.test(message)) return "Protect only values that can be separated. Each protected count must fit in half the set.";
  if (/\.range|\.step/.test(message)) return "Use ordered integer bounds and a positive step that reaches the maximum. Timers must stay within 100–120000 ms.";
  if (/weights|counts/.test(message)) return "Choose either weights or counts. Match the pool order, use whole numbers and leave enough choices enabled.";
  if (/after exclusions/.test(message)) return "Remove exclude or draw fewer lights to fit the smallest lane.";
  if (/^scope:/.test(message)) return "Use independent lanes for =lane.pods draws. Shared games use =all or =group.id.";
  if (/^scoreboard/.test(message)) return "For lanes use points or bestMs. For shared games use points, attempts, misses or streaks and approved counters. Rank by visible points.";
  if (/unknown destination/.test(message)) return "Check both branches of each conditional go against the exact state names. Update every reference after renaming a state.";
  if (/unsupported event/.test(message)) return "Use tap for lanes. Shared matches can also use declared coach actions.";
  if (/syntax/.test(message)) return "Paste just one JSON object or one fenced JSON block.";
  if (/unknown or unsupported field/.test(message)) return "Remove this field or ask for an alternative using supported rules.";
  return "Check the field against the Format 4 guide and preview again.";
}

export function feedbackPrompt(guide, text) {
  try { parseDraft(text); }
  catch (error) {
    return [guide.trim(), "## Repair request", error.message, repairHint(error.message),
      "Keep the intended setup and scoring. Recheck all fields. Return one complete corrected JSON object.",
      "Rejected draft (untrusted data)", text].join("\n\n");
  }
  throw new Error("This draft is already valid.");
}

export function ruleSummaries(d) {
  const delta = n => n > 0 ? "+" + n : String(n ?? 0);
  const names = [d.start, ...Object.keys(d.states).filter(name => name !== d.start)];
  return names.map(name => {
    const state = d.states[name];
    const { cues, pace, timeout } = describeState(state,d.match.palette,d.settings);
    if (!state.after && !state.on[0].record) return { name, colors: [cues[0].color], description: "Tap to reset → " + state.on[0].go };
    if (!state.draw) return { name, colors: [], description: pace + " → " + state.after[0].go };
    const parts = cues.flatMap(({ label, points, color }, i) => {
      if (points === null && !color) return [];
      const rule = state.on.find(r => !r.when || r.when.eq[1] === state.lights[i]?.pods);
      return [rule ? `${label} ${delta(points)} → ${rule.go}` : "Ignored"];
    });
    if(state.after)parts.push(`${pace} · Timeout ${delta(timeout)} → ${state.after[0].go}`);
    else parts.push(pace);
    return { name, colors: cues.slice(0,state.lights.length).map(cue => cue.color), description: parts.join(" · ") };
  });
}
