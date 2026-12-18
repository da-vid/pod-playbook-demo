import { runSeries } from "./field-checks.js?v=36";
import { placementPalette } from "./placement-palette.js";
// Each sequence uses the documented solid-color write. The browser times every frame.
const off = [0, 0, 0];
const red = [180, 0, 0];
const green = [0, 160, 0];
const blue = [0, 0, 180];
const white = [128, 128, 128];

export const CHECKS = [
  { id: "colors", name: "Color, brightness and off", prompt: "Watch the selected pod. Look for red, green, blue, dim white, bright white and then darkness." },
  { id: "palette", count: 6, name: "Six placement colors", prompt: "A red, B blue, C yellow, D green, E magenta, F orange. Check each against its position, then stop." },
  { id: "lit20", name: "20 timed taps", prompt: "Tap green once per cue. Count your taps. Wait through the halfway pause." },
  { id: "pairs100", count: 6, name: "50 pairs · 100 timed taps", prompt: "One player per row (A–C and D–F). Tap both greens once per round. Count separately. Pause every ten rounds." },
  { id: "held", name: "Stay lit across taps", prompt: "Tap the steady green pod twice. Look for two lit-tap packets and check whether the light stays on." },
  { id: "timed", name: "Tap to off and reaction time", prompt: "Wait for green, then tap once. Check that the pod goes dark. Compare its reported milliseconds with cue-to-notification time on the host." },
  { id: "dark", name: "Tap while dark", prompt: "With the pod dark, tap it five times. Check for five dark packets and zero timed responses." },
  { id: "timeout", name: "Cue without a tap", prompt: "Leave the light alone. Watch it go dark after the browser’s two-second deadline. Then tap and check the packet type." },
  { id: "recolor", name: "Timing across color changes", prompt: "Wait through green. Tap after it changes to blue at 1.5 seconds. Compare the pod time with elapsed time since the first and most recent color commands." },
  { id: "effects", name: "Fade, pulse and rainbow", prompt: "Look for a green fade up and down, three slow pulses, then a rainbow. Judge smoothness on the physical pod. Chrome sends each step." },
  { id: "relay", name: "Tap one pod to light another", count: 2, prompt: "Tap the selected pod when green. It should go dark and the second pod should turn blue. Tap blue to finish the relay." },
  { id: "paired", name: "Concurrent lights and taps", count: 2, prompt: "Watch two cues start together. Tap both pods nearly together. Compare the labeled packets, host arrival gap and device times. Video can check actual light onset." },
  { id: "group", name: "All connected pods", count: 2, prompt: "Watch all assigned pods light together. Tap them in a known order and compare the labels and arrival times in the log." },
  { id: "reconnect", name: "Disconnect and recover", prompt: "Run to light the selected pod. Disconnect it with its slot button, reconnect the same pod, then tap the new green cue. Check its label and timing." },
];

async function fadeGreen(light, wait, now) {
  const duration = 2400;
  const frameMs = 25;
  let elapsed = 0;
  let previous;
  for (;;) {
    const frameStart = now();
    // Ease in and out, with finer brightness changes near darkness.
    const intensity = Math.sin(Math.PI * elapsed / duration) ** 2;
    const level = elapsed === 0 || elapsed === duration ? 0 : Math.max(1, Math.round(green[1] * intensity));
    if (level !== previous) {
      await light([0, level, 0]);
      previous = level;
    }
    if (elapsed === duration) return;
    // Include write time in the interval. After a stall, advance at most two
    // frames so the light never jumps abruptly to catch up with the clock.
    const interval = Math.min(frameMs, duration - elapsed);
    await wait(Math.max(0, interval - (now() - frameStart)));
    const step = Math.min(2 * frameMs, Math.max(interval, now() - frameStart));
    elapsed = Math.min(duration, elapsed + step);
  }
}

export async function runCheck(id, { slots, primary, write, wait, onTap, log, now = () => performance.now() }) {
  const light = (rgb, autoOff = false) => write(primary, rgb, autoOff);
  const other = slots.find((slot) => slot !== primary);
  switch (id) {
    case "palette": return Promise.all(slots.map((key, i) => {
      const { led, screen } = placementPalette[i];
      return write(key, led.slice(1).match(/../g).map(channel => parseInt(channel, 16)), false, screen);
    }));
    case "lit20":
    case "pairs100": return runSeries(id === "pairs100", { slots, primary, write, wait, onTap, log });
    case "colors":
      for (const rgb of [red, green, blue, [16, 16, 16], white]) {
        await light(rgb);
        await wait(650);
      }
      return light(off);
    case "dark": return light(off);
    case "held": return light(green);
    case "timed":
      await wait(800);
      return light(green, true);
    case "timeout":
      await light(blue);
      await wait(2000);
      await light(off);
      return log("Host deadline reached");
    case "recolor":
      await light(green);
      await wait(1500);
      return light(blue, true);
    case "effects":
      await fadeGreen(light, wait, now);
      await wait(200);
      for (let pulse = 0; pulse < 3; pulse++) {
        await light(green);
        await wait(450);
        await light(off);
        await wait(450);
      }
      for (const rgb of [red, [160, 75, 0], [150, 150, 0], green, blue, [110, 0, 150]]) {
        await light(rgb);
        await wait(350);
      }
      return light(off);
    case "relay": {
      let stage = 0;
      onTap(async (slot, reading) => {
        if (reading.kind !== "tap to off") return;
        if (stage === 0 && slot === primary) {
          stage = 1;
          await write(other, blue, true);
        } else if (stage === 1 && slot === other) {
          stage = 2;
          log("Relay completed");
        }
      });
      return light(green, true);
    }
    case "paired":
    case "group": {
      const targets = id === "group" ? slots : [primary, other];
      const arrivals = new Map();
      onTap((slot, reading, at) => {
        if (!targets.includes(slot) || reading.kind !== "tap to off" || arrivals.has(slot)) return;
        arrivals.set(slot, at);
        if (arrivals.size === targets.length) {
          const times = [...arrivals.values()];
          log("Tap arrival spread", { order: [...arrivals.keys()], hostGapMs: Math.round(Math.max(...times) - Math.min(...times)) });
        }
      });
      return Promise.all(targets.map((slot, i) => write(slot, i % 2 ? blue : green, true)));
    }
    case "reconnect": return light(green, true);
    default: throw new Error("Unknown check");
  }
}
