export function lowBattery(level) {
  return Number.isInteger(level) && level >= 0 && level <= 20;
}

export function percentage(value) {
  if (value?.byteLength !== 1) return null;
  const level = value.getUint8(0);
  return level <= 100 ? level : null;
}

// Complete optional GATT setup before the first light write. During play only
// listen for changes, so battery checks never compete with timed cues.
export async function monitorBattery(server, onChange = () => {}) {
  let characteristic;
  const monitor = {
    level: null, live: false, needsPermission: false,
    close() {
      if (monitor.live) characteristic.removeEventListener("characteristicvaluechanged", changed);
      monitor.live = false;
    },
  };
  function changed(event) {
    const level = percentage(event.target.value);
    if (level === null || level === monitor.level) return;
    monitor.level = level;
    onChange(level);
  }

  try {
    const service = await server.getPrimaryService("battery_service");
    characteristic = await service.getCharacteristic("battery_level");
  } catch (error) {
    monitor.needsPermission = error.name === "SecurityError";
    return monitor;
  }
  try {
    monitor.level = percentage(await characteristic.readValue());
  } catch {
    // A notification may still supply the first usable reading.
  }
  if (characteristic.properties?.notify) {
    characteristic.addEventListener("characteristicvaluechanged", changed);
    try {
      await characteristic.startNotifications();
      monitor.live = true;
    } catch {
      characteristic.removeEventListener("characteristicvaluechanged", changed);
    }
  }
  return monitor;
}

export async function readDeviceInfo(server) {
  const info = {};
  let service;
  try {
    service = await server.getPrimaryService("device_information");
  } catch {
    return info;
  }
  const fields = {
    manufacturer: "manufacturer_name_string", model: "model_number_string",
    hardware: "hardware_revision_string", firmware: "firmware_revision_string",
  };
  for (const [field, id] of Object.entries(fields)) {
    try {
      const characteristic = await service.getCharacteristic(id);
      const value = new TextDecoder().decode(await characteristic.readValue()).replaceAll("\0", "").trim();
      if (value) info[field] = value;
    } catch {
      // Older pods may expose just a subset of these optional fields.
    }
  }
  return info;
}
