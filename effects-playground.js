import { palette, sampleCue } from "./engine/visual-cues.js?v=79";
import { arrangement, dim } from "./engine/light-patterns.js";
import { compose, gallery } from "./engine/audition-cues.js?v=35";
export { arrangement };

export function sequence({name,pods,layout,positions,focus=pods[0],brightness=1,winners,colors}) {
  const floor=arrangement(pods,layout,positions);
  const frames=compose(name,pods,{...floor,layout,focus,winners,colors});
  // Audition the first actionable target after blackout. Games supply their own.
  if (gallery.find(item=>item.id===name)?.event==="Countdown") {
    frames.push({ms:650,colors:new Map(pods.map(p=>[p,p===focus ? colors?.target ?? palette.target : null]))});
  }
  if (brightness!==1) for(const frame of frames) {
    for (const [p,color] of frame.colors) frame.colors.set(p,dim(color,brightness));
  }
  return frames;
}

export async function audition({speed=1,paint,wait,signal,now=()=>performance.now(),...options}) {
  const frames=sequence(options);
  const start=now();
  let index=0,skipped=0,slowest=0;
  while (!signal?.aborted) {
    const age=(now()-start)*speed;
    const {colors,nextMs}=sampleCue(frames,age);
    const current=Number.isFinite(nextMs) ? frames.findIndex(f=>f.colors===colors) : frames.length;
    skipped+=Math.max(0,current-index);
    index=current+1;
    const issued=now();
    await paint(new Map(options.pods.map(p=>[p,colors.get(p) ?? null])),current,frames.length);
    slowest=Math.max(slowest,now()-issued);
    if (signal?.aborted || !Number.isFinite(nextMs)) break;
    const delay=(age+nextMs)/speed-(now()-start);
    if (delay>0) await wait(Math.ceil(delay));
  }
  return {skipped,slowest:Math.round(slowest),frames:frames.length};
}

export async function playlist({names,loop,rest,signal,play,wait}) {
  do {
    for(const [index,name] of names.entries()) {
      if (signal.aborted) return;
      await play(name,index);
      if (signal.aborted) return;
      if (loop || index<names.length-1) await wait(rest);
    }
  } while (loop && !signal.aborted);
}
