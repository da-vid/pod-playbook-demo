import { COUNTDOWN_HOLD } from "./light-patterns.js";
import { lightColor } from "./visual-cues.js?v=35";
import { compose } from "./audition-cues.js?v=35";
// A result owns its lane (or the shared court) briefly. It never consumes
// the next target's response window or lets its lights score another tap.
export const FEEDBACK_MS = 300;
export const PULSE_MS = 2000;

export { COUNTDOWN_HOLD };
const periods={slowPulse:1200,fastPulse:600,doublePulse:1200};
export const pulsePeriod=effect=>Object.hasOwn(periods,effect) ? periods[effect] : 0;
export function rhythm(effect,progress){
  const t=progress%1;
  if(effect==="doublePulse" && t>=.6)return 0;
  return .5+.5*Math.cos(Math.PI*2*(effect==="doublePulse" ? t/.4 : t));
}
export const changesBrightness = effect => !!pulsePeriod(effect) || ["fade","protect","pulse","countdown"].includes(effect);

// Interpolate up to the last frame. The renderer releases the filter on unlock.
export function screenBrightness(effect,progress) {
  if(pulsePeriod(effect))return .3+.7*rhythm(effect,progress);
  if (effect==="dim" || effect==="protect") return .32;
  if (effect==="countdown") return 1-.76*Math.max(0,(progress-COUNTDOWN_HOLD)/(1-COUNTDOWN_HOLD));
  if (effect==="fade") return 1-.88*progress;
  return 1;
}

export function tapResult(rule) {
  if (rule.feedback !== undefined) return rule.feedback;
  if (["correct","hit"].includes(rule.record)) return "correct";
  if (["wrong","early"].includes(rule.record)) return "wrong";
}

export function resultLights(outcome, pods, tapped, at, colors) {
  if (!pods.includes(tapped)) return [];
  const [cue,color]=outcome==="miss" ? ["miss","attention"] :
    outcome==="correct" ? ["impact","target"] : ["echoRed","avoid"];
  const frames=compose(cue,[tapped],{colors});
  return [{pod:tapped, color:lightColor(color,colors), mode:"held",
    effect:"ack", enteredMs:at, durationMs:FEEDBACK_MS, frames}];
}

export function pulse(at) {
  return {effect:"pulse",enteredMs:at,durationMs:PULSE_MS};
}
