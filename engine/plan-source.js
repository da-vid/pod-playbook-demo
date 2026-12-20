// Keep the source registry shared across versioned and unversioned compiler
// imports. A plan passed to the editor must always round-trip as Format 4.
const originals=new WeakMap();
export const rememberSource=(plan,source)=>originals.set(plan,structuredClone(source));
export const sourceFor=plan=>structuredClone(originals.get(plan) ?? plan);
