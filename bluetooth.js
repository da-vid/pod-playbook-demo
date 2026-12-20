import { monitorBattery, readDeviceInfo } from "./pod-health.js";

// UUIDs and packet layout from the sasodoma BlazePod protocol notes.
const COYOTTA = 0x09d7;
const UART = ["6e400001-b5a3-f393-e0a9-e50e24dcca9e", "6e400002-b5a3-f393-e0a9-e50e24dcca9e"];
const COLOR = ["50c97bfa-4cb8-4c84-b745-0e58a0280cd6", "50c912a2-4cb8-4c84-b745-0e58a0280cd6"];
const TAP = ["50c928bd-4cb8-4c84-b745-0e58a0280cd6", "50c9727e-4cb8-4c84-b745-0e58a0280cd6"];
const GREEN = [0, 128, 0];
const DARK = [0, 0, 0];
export const POD_GATT = { company:COYOTTA, uart:UART, color:COLOR, tap:TAP };

export function colorBytes([red, green, blue], offOnTap = false) {
  return offOnTap ? Uint8Array.of(green, blue, red, 1) : Uint8Array.of(green, blue, red);
}

export function tapReading(packet) {
  if (packet?.byteLength !== 8) return { kind: "unknown", deviceMs: null };
  const kind = { 0x00: "dark tap", 0x21: "lit tap", 0x25: "tap to off" }[packet.getUint8(0)] ?? "unknown";
  const timed = kind === "lit tap" || kind === "tap to off";
  return { kind, deviceMs: timed ? packet.getUint32(1, true) : null };
}

export function handshakePayload(advertisement) {
  if (advertisement.byteLength < 5) throw new Error("The pod broadcast was too short.");

  const offset = advertisement.byteLength - 5;
  const polynomial = 0xedb88321 + advertisement.getUint8(offset) % 50;
  let checksum = 0xffffffff;
  for (let index = offset + 1; index < advertisement.byteLength; index += 1) {
    checksum ^= advertisement.getUint8(index);
    for (let bit = 0; bit < 8; bit += 1) {
      const stepPolynomial = checksum & 1 ? polynomial : 0;
      checksum = (checksum >>> 1) ^ stepPolynomial;
    }
  }

  checksum ^= 0xffffffff;
  checksum = Math.imul(checksum, 9);
  checksum ^= checksum >>> 11;
  checksum = Math.imul(checksum, 32769);

  const payload = Uint8Array.of(0x73, 0x65, 0x61, 0, 0, 0, 0);
  new DataView(payload.buffer).setUint32(3, checksum, true);
  return payload;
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
  const payload = handshakePayload(data);
  status("Connecting to the pod…","connecting");

  const onNotification = (event) => onTap(event.target.value);
  let taps, battery;
  let closed = false;
  function close() {
    closed = true;
    battery?.close();
    taps?.removeEventListener("characteristicvaluechanged", onNotification);
    device.removeEventListener("gattserverdisconnected", lostConnection);
    if (device.gatt.connected) device.gatt.disconnect();
    release?.();
  }
  function lostConnection() {
    close();
    onDisconnect();
  }

  try {
    const server = await device.gatt.connect();
    signal?.throwIfAborted();
    const uart = await characteristic(server, UART);
    const color = await characteristic(server, COLOR);
    taps = await characteristic(server, TAP);
    if (!uart.properties.write || !taps.properties.notify) {
      throw new Error("The device does not have the expected BlazePod controls.");
    }
    if (!color.properties.writeWithoutResponse && !color.properties.write) {
      throw new Error("The pod’s light control does not accept writes.");
    }

    signal?.throwIfAborted();
    await uart.writeValueWithResponse(payload);
    taps.addEventListener("characteristicvaluechanged", onNotification);
    await taps.startNotifications();
    battery = await monitorBattery(server, onBattery);
    const info = diagnostics ? { ...await readDeviceInfo(server), rssi } : undefined;
    signal?.throwIfAborted();
    if (!device.gatt.connected) throw new Error("The pod disconnected during setup.");
    device.addEventListener("gattserverdisconnected", lostConnection);

    async function setColor(rgb, offOnTap = false) {
      const value = colorBytes(rgb, offOnTap);
      if (color.properties.writeWithoutResponse) await color.writeValueWithoutResponse(value);
      else await color.writeValueWithResponse(value);
    }

    return {
      id: device.id,
      name: device.name || "BlazePod",
      info,
      get battery() { return battery; },
      async enableBattery() {
        if (!battery.needsPermission || closed) return;
        battery = await monitorBattery(server, onBattery);
        if (closed) battery.close();
      },
      setColor,
      setLight(lit) { return setColor(lit ? GREEN : DARK, lit); },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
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
