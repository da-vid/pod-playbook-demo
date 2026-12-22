import {fieldNames} from "./source-schema.js?v=100";
import { check, fields, integer, list } from "./checks.js?v=23";

export function validateRange(spec, path, timer = false) {
  fields(spec,path,fieldNames(timer?"range":"rangeDraw"));
  const bounds = spec.range;
  check(Array.isArray(bounds) && bounds.length === 2,path+".range","provide [minimum, maximum]");
  const limit = timer ? 120000 : 1000000000;
  integer(bounds[0],path+".range[0]",timer ? 100 : -limit,limit);
  integer(bounds[1],path+".range[1]",bounds[0],limit);
  const step = "step" in spec ? spec.step : 1;
  integer(step,path+".step",1,2000000000);
  check((bounds[1]-bounds[0]) % step === 0,path+".step","step must land on the upper bound");
  if (!timer) check(spec.as.length === 1,path+".as","a range binds one value");
}

const sum = values => values.reduce((a,b) => a+b,0);
const restricted = (rule,value) => rule === true || !!rule?.includes(value);

export function validateMix(draw, pool, path) {
  if (!("counts" in draw || "weights" in draw || "noRepeat" in draw)) return;
  check(Array.isArray(pool) && new Set(pool).size === pool.length,path+".from","use a fixed list of distinct values");
  check(!("counts" in draw && "weights" in draw),path,"choose weights or counts");
  const key = "counts" in draw ? "counts" : "weights";
  const amounts = key in draw ? draw[key] : pool.map(() => 1);
  check(Array.isArray(amounts) && amounts.length === pool.length,path+"."+key,"provide one amount per choice");
  amounts.forEach((n,i) => integer(n,path+"."+key+"["+i+"]",0,1000000));
  const total = sum(amounts);
  check(total > 0,path+"."+key,"enable at least one choice");
  if ("counts" in draw || "noRepeat" in draw) {
    check(draw.as.length === 1 && !("exclude" in draw),path,"counts or noRepeat require one binding without exclude");
  } else {
    check(!("exclude" in draw) || Array.isArray(draw.exclude),path+".exclude","use a list of exclusions");
    const active = new Set(pool.filter((_,i) => amounts[i]));
    let reserve = 0;
    for (const v of draw.exclude ?? []) {
      if (typeof v === "object" || String(v).startsWith("$")) reserve++;
      else active.delete(v);
    }
    check(active.size >= draw.as.length+reserve,path+".weights","too few enabled choices after exclusions");
  }
  if (!("noRepeat" in draw)) return;
  if (draw.noRepeat !== true) {
    list(draw.noRepeat,path+".noRepeat");
    check(draw.noRepeat.every(v => pool.includes(v)),path+".noRepeat","name only values in the source pool");
  }
  pool.forEach((v,i) => {
    if (!restricted(draw.noRepeat,v)) return;
    check(draw.counts ? amounts[i]*2 <= total : amounts[i] < total,
      path+".noRepeat","impossible to separate these choices across repeated sets");
  });
}

// Draw one ticket without expanding a numeric range or a multiset.
export function sampleChoice(request, random) {
  const { range, step, eligible, weights } = request;
  if (range) return range[0] + step*Math.floor(random*((range[1]-range[0])/step+1));
  if (!weights) return eligible[Math.floor(random*eligible.length)];
  let ticket = random*sum(weights);
  for (let i=0;i<weights.length;i++) {
    ticket -= weights[i];
    if (ticket < 0) return eligible[i];
  }
  return eligible.at(-1);
}

export function rangeValue({range,step=1}, choose) {
  const value = choose({range:[...range],step});
  check(Number.isSafeInteger(value) && value >= range[0] && value <= range[1] && (value-range[0]) % step === 0,
    "range","ineligible choice");
  return value;
}

// After picking i, every restricted value needs enough other values to separate
// its remaining copies. Only a value different from i can occupy the first slot.
function canFinish(pool, counts, total, rule, i) {
  return pool.every((v,j) => {
    if (!restricted(rule,v)) return true;
    const left = counts[j] - (i === j ? 1 : 0);
    return left <= total-1-left + (i === j ? 0 : 1);
  });
}

export function drawValues(draw, pool, excluded, mixes, key, choose) {
  const previous = mixes[key];
  const amounts = previous?.remaining ?? draw.counts ?? draw.weights;
  const total = amounts && sum(amounts);
  const values = {};
  const used = new Set(excluded);
  for (const name of draw.as) {
    const eligible = [], weights = [];
    const seen = new Set(used);
    pool.forEach((v,i) => {
      if (seen.has(v) || amounts?.[i] === 0) return;
      if (draw.noRepeat) {
        if (previous?.last === v && restricted(draw.noRepeat,v)) return;
        if (draw.counts && !canFinish(pool,amounts,total,draw.noRepeat,i)) return;
      }
      seen.add(v);
      eligible.push(v);
      if (amounts) weights.push(amounts[i]);
    });
    check(eligible.length,"draw","not enough eligible choices");
    const value = choose({eligible:[...eligible],...(amounts && {weights})});
    check(eligible.includes(value),"draw","Ineligible choice for draw");
    values[name] = value;
    used.add(value);
    if (draw.noRepeat || draw.counts) {
      const history = {last:value};
      if (draw.counts && total > 1) {
        history.remaining = [...amounts];
        history.remaining[pool.indexOf(value)]--;
      }
      mixes[key] = history;
    }
  }
  return values;
}
