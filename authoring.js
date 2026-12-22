import {sourceFor} from "./engine/format-4.js?v=100";
import { parseDraft, describeState } from "./drill-drafts.js?v=100";
import { designGuidance } from "./authoring-guidance.js?v=100";

const crossScopeBudget=47000;

// Filter only trusted guide sections. Never split or shorten the coach's
// request, the selected drill or a rejected reply using Markdown headings.
function referenceSections(guide,includeExample=false) {
  return guide.trim().split(/\n(?=##[#]? )/).filter(section=>
    !section.startsWith("### Playable example") &&
    (includeExample || !section.startsWith("## Working example")));
}

export function authorPrompt(guide, brief, starter, {intent = "discover", connected = 0} = {}) {
  if (!brief.trim()) throw new Error("Describe your drill first.");
  const remix = intent === "remix";
  if (remix && !starter) throw new Error("Choose a drill to remix.");
  const sections=referenceSections(guide,!remix && starter?.scope==="match");
  // Keep the preset reference with tools and fresh timing/counting requests.
  const training=starter?.training || /\b(quick drills?|home base|focus|sequence|random|training tools?|race\w*|tim(?:e\w*|ing)|stopwatch|finish\w*|laps?|count\w*|reps?|relay\w*|interval\w*|signals?|pace|colors?|pursuit|work and rest|keep up|team target|chase|best of|beat your best|personal best|every minute|emom|last one standing|elimination|series|buzzers?|quiz|fastest finger|pickup|scorekeepers?)\b/i.test(brief);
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
  // Never drop teaching, visual conventions or rules for the active scope.
  // Only cross-scope references compete for the optional space in a remix.
  const alternate=[];
  const otherScope=starter?.scope==="match"
    ? /^## (Independent lanes|Optional home)/ : /^## Shared matches/;
  let review;
  for(const section of sections){
    if(section.startsWith("## Work with the coach"))continue;
    if(section.startsWith("### Quick Drill") && starter?.training?.type!=="quick" &&
       !/quick drill|home base|focus|sequence|random target/i.test(brief))continue;
    if(section.startsWith("### Training settings") && starter?.training?.type==="quick")continue;
    if(section.startsWith("## Optional home") && !remix && !/home|reset|route|shuttle|rep set|course|return|average|retry/i.test(brief))continue;
    if(section.startsWith("### Game Tools") && !/\b(buzzers?|quiz|fastest finger|pickup|scorekeepers?|game tools?|scoreboard)\b/i.test(brief))continue;
    if(!training && (section.startsWith("### Training settings") ||
        (remix && section.startsWith("## Training Tools"))))continue;
    if(section.startsWith("## Before returning JSON")){
      review=section.trim();
      continue;
    }
    const clean=remix ? section.replace(/^A miniature shape.*\n+/m,"").trim() : section.trim();
    (remix && otherScope.test(section) ? alternate : parts).push(clean);
  }
  const ending=[...example,...(review ? [review] : [])];
  if(alternate.length){
    const complete=[...parts,...alternate,...ending,...request].join("\n\n");
    if(complete.length<=crossScopeBudget)return complete;
    parts.push("If changing scope, ask for the full authoring guide first.");
  }
  parts.push(...ending);
  return [...parts,...request].join("\n\n");
}

export function promptAttachment(prompt) {
  return new Blob([prompt],{type:"text/markdown;charset=utf-8"});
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
  if(/^(?:First )?\d+ issues/.test(message))return "Check the whole draft against the field index. Fix all listed issues together and recheck every demo.";
  if(message.startsWith("controls."))return "Use plain text labels. Put when on the state’s on handler for coach.<id>.";
  if(message.startsWith("scoreboard.progress"))return "Put progress under presentation at the root.";
  if(/^practice\.variants\[\d+\]\.name:/.test(message))return "Omit name from a variant. Name the demonstration instead.";
  if (/at column|unknown value|unknown reference/.test(message)) return "Check the formula at the reported path. Use declared names, setting.id, draw.id and single quotes for IDs. Keep event fields inside their handlers.";
  if (/^zones|initialOwners|claim the tapped|\.owner:|\$event\.otherOwner/.test(message)) return "Group each pod into one zone. For flips use two score rows and initialOwners covering every zone. Use =event.otherOwner to swap colors, a row ID for fixed credit or =event.lane only if each lane has a matching row.";
  if (/^timers|timer pool/.test(message)) return "Use a declared pool with keys =all, limit at most the pod count, and expire.<pool> for its deadline.";
  if (/lights.pods: use 1/.test(message)) return "Use a when condition on the light to hide it. An empty pod list is invalid.";
  if (message.startsWith("match.station")) return "Use count for an integer rep setting or supply durationSeconds. Point ready to an untimed blue tap state, wait to a boolean setting and repeat to a fresh start state. Omit unused keys.";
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
    return [...referenceSections(guide), "## Repair request", error.message, repairHint(error.message),
      "Keep the intended setup, scoring and light conventions. Audit every key against its parent, including all layouts and demo settings. Recheck the first cue through recovery and finish. Return one complete corrected JSON object.",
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
