// Each position has one meaning. The LEDs need different channel ratios
// from sRGB screens, especially for yellow and orange.
export const placementPalette = [
  { name: "red",     screen: "#ff4545", led: "#a00000" },
  { name: "orange",  screen: "#ff8500", led: "#a01800" },
  { name: "yellow",  screen: "#ffea00", led: "#a06e00" },
  { name: "green",   screen: "#26dc64", led: "#00a000" },
  { name: "blue",    screen: "#4285ff", led: "#0000a0" },
  { name: "purple",  screen: "#ed55ff", led: "#a000a0" },
];

// The first six are calibrated. Keep the legacy overflow colors on larger kits.
const overflow=["#00ffff","#ff6900","#ff0088","#3040ff","#aaff00","#ffafaf"];
export const colorAt=i=>placementPalette[i] ?? {name:"",led:overflow[i-6],screen:overflow[i-6]};

export function placementOrder(roles) {
  return roles.every(role=>/^[A-Z]$/.test(role)) ? [...roles].sort() : roles;
}

export function kitColors(labels,assigned) {
  const places=assigned && placementOrder(Object.keys(assigned)).map(key=>assigned[key]);
  const result=new Map();
  for (const label of [...labels].sort()) {
    const i=places ? places.indexOf(label) : label.charCodeAt(0)-65;
    if (i>=0) result.set(label,colorAt(i));
  }
  return result;
}
