export function check(ok, path, message) {
  if (!ok) throw new Error(`${path}: ${message}`);
}

export function fields(value, path, allowed) {
  check(value && typeof value === "object" && !Array.isArray(value), path, "expected an object");
  if (allowed) for (const key of Object.keys(value)) {
    check(allowed.includes(key), `${path}.${key}`, "unknown or unsupported field");
  }
}

export function list(value, path, max = 32) {
  check(Array.isArray(value) && value.length && value.length <= max, path, `use 1–${max} items`);
}

export function id(value, path) {
  check(typeof value === "string" && /^[A-Za-z][A-Za-z0-9]*$/.test(value)
    && !Object.hasOwn(Object.prototype, value), path, "invalid identifier");
}

export function label(value, path) {
  check(typeof value === "string" && value.trim(), path, "expected text");
}

export function integer(value, path, min, max) {
  check(Number.isSafeInteger(value) && value >= min && value <= max, path, `use an integer from ${min} to ${max}`);
}


export function checkInstruction(state, path) {
  if (!Object.hasOwn(state, "instruction")) return;
  const key = path + ".instruction";
  label(state.instruction, key);
  check(!state.instruction.trimStart().startsWith("$"), key, "use public text, not a reference");
}
