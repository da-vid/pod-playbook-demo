import { monitorBattery, readDeviceInfo } from "./pod-health.js";
import { Controller, bytes } from "./pod-ble/controller.js";
import { contact, initialize, light } from "./pod-ble/messages.js";

// Endpoint identifiers from sasodoma's BlazePod protocol notes.
const COYOTTA = 0x09d7;
const UART = ["6e400001-b5a3-f393-e0a9-e50e24dcca9e", "6e400002-b5a3-f393-e0a9-e50e24dcca9e"];
const COLOR = ["50c97bfa-4cb8-4c84-b745-0e58a0280cd6", "50c912a2-4cb8-4c84-b745-0e58a0280cd6"];
const TAP = ["50c928bd-4cb8-4c84-b745-0e58a0280cd6", "50c9727e-4cb8-4c84-b745-0e58a0280cd6"];
const GREEN = [0, 128, 0];
const DARK = [0, 0, 0];
export const POD_GATT = { company:COYOTTA, uart:UART, color:COLOR, tap:TAP };

export function colorBytes([red, green, blue], offOnTap = false) {
  return light(red, green, blue, offOnTap);
}

function reading(event) {
  if (event.kind === "lit") return { kind: event.off ? "tap to off" : "lit tap", deviceMs: event.ms };
  return { kind: event.kind === "dark" ? "dark tap" : "unknown", deviceMs: null };
}

export function tapReading(packet) {
  return reading(contact(packet && bytes(packet)));
}

export function handshakePayload(advertisement) {
  const payload = initialize(bytes(advertisement));
  if (!payload) throw new Error("The pod broadcast was too short.");
  return payload;
}

// One independent session per radio. Keep raw packets for the hardware log and
// pass the decoded result to the kit so scoring never needs to parse it again.
export async function startPodSession(transport, onTap) {
  const controller = new Controller(undefined, (event, packet) => onTap(packet, reading(event)));
  await controller.start(transport);
  return {
    setColor: ([red, green, blue], offOnTap = false) => controller.light(red, green, blue, offOnTap),
    setLight: lit => controller.light(...(lit ? GREEN : DARK), lit),
    close: () => controller.end(),
  };
}

export function reactionMs(packet) {
  return tapReading(packet).deviceMs;
}

// Split the original twelve-second deadline into two independent watches.
// Reuse the existing permission. A timeout is recoverable, a denied watch isn't.
export async function readAdvertisement(device, status, signal) {
  let heard = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) status("Trying again… Keep the pod nearby and close other controllers.");
    signal?.throwIfAborted();
    const watch = new AbortController();
    let timer;
    try {
      const packet = await new Promise((resolve, reject) => {
        signal?.addEventListener("abort", () => reject(signal.reason), { once:true, signal:watch.signal });
        device.addEventListener("advertisementreceived", (event) => {
          heard = true;
          const data = event.manufacturerData?.get(COYOTTA);
          if (data?.byteLength >= 5) resolve({ data, rssi: event.rssi });
          else status("Nearby · Waiting for a complete broadcast…","partial");
        }, { signal: watch.signal });
        timer = setTimeout(() => resolve(null), 6000);
        device.watchAdvertisements({ signal: watch.signal }).catch(reject);
      });
      if (packet) return packet;
    } finally {
      clearTimeout(timer);
      watch.abort();
    }
  }
  throw new DOMException(heard
    ? "Chrome detected the pod without usable connection data. Retry first. If this repeats, select it with Connect pod or Add pod to refresh access."
    : "No Bluetooth broadcast received. Move closer, close other controllers and retry. If still missing, try the powered dock.",
    heard ? "PodPartialError" : "PodSilentError");
}

async function characteristic(server, [serviceId, characteristicId]) {
  const service = await server.getPrimaryService(serviceId);
  return service.getCharacteristic(characteristicId);
}

export function choosePod(diagnostics = false) {
  // Keep the chooser inside the Connect button's click. The company permission
  // is needed even when the user selects a match based on a name or service.
  return navigator.bluetooth.requestDevice({
    filters: [
      { manufacturerData: [{ companyIdentifier: COYOTTA }] },
      { namePrefix: "BlazePod" },
      { namePrefix: "BP-" },
      { services: [COLOR[0]] },
      { services: [TAP[0]] },
    ],
    optionalServices: [UART[0], COLOR[0], TAP[0], "battery_service", ...(diagnostics ? ["device_information"] : [])],
    optionalManufacturerData: [COYOTTA],
  });
}

export async function connectPod({ status, onTap, onDisconnect, onBattery, diagnostics = false,
  signal, acceptDevice = () => true, device: savedDevice }) {
  if (!navigator.bluetooth) throw new Error("Open this local page in Google Chrome for Bluetooth control.");
  if (typeof globalThis.BluetoothDevice?.prototype.watchAdvertisements !== "function") {
    throw new DOMException("Enable Experimental Web Platform features in chrome://flags, then relaunch Chrome.", "PodBrowserError");
  }

  const device = savedDevice ?? await choosePod(diagnostics);
  if (!acceptDevice(device.id)) throw new Error("That pod is already assigned. Choose a different pod.");
  // Claim the radio before watching. Another Pod Playbook tab can keep its
  // current connection without a second controller changing its lights.
  if (!navigator.locks) return setupPod(device, {status,onTap,onDisconnect,onBattery,diagnostics,signal});
  return new Promise((resolve,reject)=>{
    // Allow the previous owner's close() to finish releasing its lock.
    const waiting = new AbortController();
    const timeout = setTimeout(()=>waiting.abort(new DOMException("This pod is in use in another Pod Playbook tab.","PodBusyError")),500);
    navigator.locks.request("pod-playbook.radio."+device.id, {signal:waiting.signal}, async ()=>{
      clearTimeout(timeout);
      let release;
      const held = new Promise(done=>{ release=done; });
      const pod = await setupPod(device,{status,onTap,onDisconnect,onBattery,diagnostics,signal,release});
      resolve(pod);
      await held;
    }).catch(error=>{ clearTimeout(timeout); reject(error); });
  });
}

async function setupPod(device, {status,onTap,onDisconnect,onBattery,diagnostics,signal,release}) {
  status("Waiting for the pod’s Bluetooth broadcast…");
  const { data, rssi } = await readAdvertisement(device, status, signal);
  signal?.throwIfAborted();
  status("Connecting to the pod…","connecting");

  let server, uart, color, taps, battery, info, onNotification, lostConnection;
  let closed = false;
  function checkLink() {
    signal?.throwIfAborted();
    if (closed || !device.gatt.connected) throw new Error("The pod disconnected during setup.");
  }
  const session = await startPodSession({
    advertisement: () => data,
    async connect(drop) {
      signal?.throwIfAborted();
      server = await device.gatt.connect();
      checkLink();
      lostConnection = () => { drop(); onDisconnect(); };
      device.addEventListener("gattserverdisconnected", lostConnection);
      uart = await characteristic(server, UART);
      color = await characteristic(server, COLOR);
      taps = await characteristic(server, TAP);
      if (!uart.properties.write || !taps.properties.notify) {
        throw new Error("The device does not have the expected BlazePod controls.");
      }
      if (!color.properties.writeWithoutResponse && !color.properties.write) {
        throw new Error("The pod’s light control does not accept writes.");
      }
      checkLink();
    },
    initialize: payload => uart.writeValueWithResponse(payload),
    async subscribe(notify) {
      checkLink();
      onNotification = event => notify(event.target.value);
      taps.addEventListener("characteristicvaluechanged", onNotification);
      await taps.startNotifications();
      checkLink();
      battery = await monitorBattery(server, onBattery);
      if (closed) battery.close();
      checkLink();
      if (diagnostics) info = { ...await readDeviceInfo(server), rssi };
      checkLink();
    },
    write(value) {
      return color.properties.writeWithoutResponse
        ? color.writeValueWithoutResponse(value) : color.writeValueWithResponse(value);
    },
    close() {
      closed = true;
      battery?.close();
      if (onNotification) taps.removeEventListener("characteristicvaluechanged", onNotification);
      if (lostConnection) device.removeEventListener("gattserverdisconnected", lostConnection);
      if (device.gatt.connected) device.gatt.disconnect();
      release?.();
    },
  }, onTap);

  return {
    ...session, id:device.id, name:device.name || "BlazePod", info,
    get battery() { return battery; },
    async enableBattery() {
      if (!battery.needsPermission || closed) return;
      battery = await monitorBattery(server, onBattery);
      if (closed) battery.close();
    },
  };
}

export function simulatedPod(onTap, now = () => performance.now()) {
  let litAt = null;
  let autoOff = false;
  async function setColor(rgb, offOnTap = false) {
    litAt = rgb.some((channel) => channel > 0) ? now() : null;
    autoOff = offOnTap;
  }
  return {
    name: "Demo mode",
    simulated: true,
    setColor,
    setLight(lit) { return setColor(lit ? GREEN : DARK, lit); },
    tap() {
      const notification = new DataView(new ArrayBuffer(8));
      if (litAt !== null) {
        notification.setUint8(0, autoOff ? 0x25 : 0x21);
        notification.setUint32(1, Math.round(now() - litAt), true);
        if (autoOff) litAt = null;
      }
      onTap(notification);
    },
    close() { litAt = null; },
  };
}
