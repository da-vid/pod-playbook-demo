import { fadeLevel } from "./engine/light-patterns.js";
import { pulsePeriod, rhythm, changesBrightness, COUNTDOWN_HOLD } from "./engine/feedback.js?v=79";
import { sampleCue } from "./engine/visual-cues.js?v=79";

// Sample effects against the engine's original cue deadline. A slow radio can
// skip intermediate levels without extending play or replaying missed flashes.
function scaled(color, level) {
  // The diffuser still looks bright at 10/255. Reach the lowest lit
  // command before the deadline without switching to dark-tap reporting.
  const channel = hex => {
    const value = parseInt(hex, 16);
    return (value ? Math.max(1, Math.round(value * level)) : 0).toString(16).padStart(2, "0");
  };
  return "#" + color.slice(1).replace(/../g, channel);
}

function pulseColor(color, age, period) {
  // The darkest step stays lit. Keep the color ratios of multi-channel cues.
  const wave = (1 + Math.cos(2 * Math.PI * age / period)) / 2;
  return scaled(color, .045 + .955 * wave ** 2.5);
}

export function effectFrame(snapshot, elapsed) {
  let nextMs = Infinity;
  const moving = snapshot.lanes.reduce((n, lane) => n + lane.lights.filter(l =>
    l.effect!=="protect" && changesBrightness(l.effect) && (pulsePeriod(l.effect) || l.effect==="pulse" || elapsed<l.enteredMs+l.durationMs)).length, 0);
  // Bound the total update rate when several pods fade together.
  const step = 30 * Math.max(1, moving);
  function sample(light) {
    if (!light.effect || light.effect==="steady") return light;
    const age = Math.max(0, elapsed - light.enteredMs);
    // Hold a low, steady color while unavailable. Wake once at unlock.
    if (light.effect==="protect" || light.effect==="dim") {
      if (light.effect==="protect") {
        if (age>=light.durationMs) return light;
        nextMs=Math.min(nextMs,light.durationMs-age);
      }
      return {...light,color:scaled(light.color,.02)};
    }
    if(pulsePeriod(light.effect)){
      const interval=Math.max(60,step);
      nextMs=Math.min(nextMs,interval-age%interval);
      const level=rhythm(light.effect,age/light.durationMs);
      return {...light,color:scaled(light.color,.04+.96*level**2.5)};
    }
    if (light.effect === "pulse") {
      const interval = Math.max(80,step);
      nextMs = Math.min(nextMs, interval - age % interval);
      return {...light,color:pulseColor(light.color,age,light.durationMs)};
    }
    if (light.effect === "ack") {
      const sample=sampleCue(light.frames,age);
      nextMs=Math.min(nextMs,sample.nextMs);
      return {...light,color:sample.colors.get(light.pod) ?? null};
    }
    // Keep the initial read crisp. A countdown stays visible through the
    // response window. Protection ends with a return to steady color.
    if (light.effect==="countdown") {
      const hold=COUNTDOWN_HOLD*light.durationMs;
      if(age<hold){
        nextMs=Math.min(nextMs,hold-age);
        return light;
      }
      if(age>=light.durationMs)return {...light,color:null};
      const remaining=light.durationMs-age;
      nextMs=Math.min(nextMs,step,remaining);
      return {...light,color:scaled(light.color,fadeLevel(age/light.durationMs,{hold:COUNTDOWN_HOLD,floor:.025}))};
    }
    if (age >= light.durationMs) return { ...light, color:null };
    const flash = light.effect === "flash";
    const interval = flash ? light.durationMs / 4 : step;
    const frame = Math.floor(age / interval);
    const next = (frame + 1) * interval;
    if (next < light.durationMs) nextMs = Math.min(nextMs, next - age);
    const color = flash ? (frame % 2 ? null : light.color) : scaled(light.color, fadeLevel(age/light.durationMs));
    return { ...light, color };
  }
  const lanes = snapshot.lanes.map(lane => ({ ...lane, lights:lane.lights.map(sample) }));
  return { frame:{ ...snapshot, lanes }, nextMs };
}

// The coach, rehearsal and classic pages use different CSS variables. Sample
// the same result frames as the radio and retire them on every replacement.
const pending = new WeakMap();
export function showResponse(pad, light, elapsed, property, dark, litClass) {
  clearTimeout(pending.get(pad));
  pending.delete(pad);
  if (!light?.frames) return;
  const origin=performance.now()-(elapsed-light.enteredMs);
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  function paint() {
    const age=Math.max(0,performance.now()-origin);
    const {colors,nextMs}=sampleCue(light.frames,age);
    const color=reduced && age<light.durationMs ? light.color : colors.get(light.pod);
    pad.style.setProperty(property,color || dark);
    pad.classList.toggle(litClass,litClass==="dark" ? !color : Boolean(color));
    if (Number.isFinite(nextMs)) pending.set(pad,setTimeout(paint,Math.ceil(nextMs)));
    else pending.delete(pad);
  }
  paint();
}
