// Temporary comparison material. These are recordings synthesized locally
// from note events, not new themes or fields in an authored drill.
export const takes={A:"Original Arcade",B:"Pinball",C:"Percussion",D:"Synth"};
const run=(notes,gap,ms)=>notes.map((hz,i)=>[i*gap,hz,ms]);
const chord=(at,hz,ms)=>hz.map(f=>[at,f,ms]);
const options={
  // A bell strike, a springy double knock and a rising electronic scoop.
  hit:{
    B:[[0,784,198],[32,1568,135]],
    C:[[0,530,88,475],[56,890,103,816]],
    D:[[0,392,80,784],[70,988,112,1047]],
  },
  error:{
    B:[[0,415,110],[65,247,145]],
    C:[[0,340,102,185],[85,242,125,133]],
    D:[[0,370,140,174],[105,185,107,123]],
  },
  countdown:{
    B:[[220,659,285],[1300,659,285],[2350,659,285],...chord(3000,[880,1318],510)],
    C:[[220,247,235,185],[1300,330,235,247],[2350,440,235,330],[3000,880,350],[3000,440,270]],
    D:[[220,392,235,494],[1300,494,235,587],[2350,587,235,740],[3000,784,360,1175]],
  },
  go:{
    B:chord(0,[740,1109],290),
    C:[[0,350,110,210],[22,1047,195]],
    D:[[0,523,205,1175]],
  },
  release:{
    B:[[0,932,146]],
    C:[[0,960,118,390],[17,302,92,180]],
    D:[[0,1046,102,523]],
  },
  pressure:{
    B:[[0,587,200],[560,659,185],[990,784,175],[1310,988,190]],
    C:[[0,320,194,180],[560,320,180,180],[990,320,180,180],[1310,438,190,270]],
    D:[[0,330,195,415],[560,415,184,523],[990,523,157,659],[1310,659,157,831]],
  },
  reset:{
    B:run([740,988],170,245),
    C:run([392,523,392],96,180),
    D:[[0,523,160,392],[175,784,180,659]],
  },
  miss:{
    B:run([494,330,247],102,165),
    C:[[0,400,110],[125,260,225,145]],
    D:[[0,622,275,156]],
  },
  streak:{
    B:run([659,988,1318],94,215),
    C:run([330,494,659,988],70,159),
    D:[[0,330,122,660],[102,660,115,990],[205,990,185,1320]],
  },
  lead:{
    B:[[0,587,182],...chord(136,[784,1175],255)],
    C:run([311,466,622],97,188),
    D:run([392,494,740,988],60,148),
  },
  bonus:{
    B:run([784,1047,1568],58,172),
    C:[[0,360,130,470],[80,640,190,830]],
    D:[[0,554,105,831],[86,1109,177,1244]],
  },
  bank:{
    B:[...run([523,784,1047,1318],89,255),...chord(420,[659,988,1318],620)],
    C:[...run([294,440,587,740,880],90,230),[550,1175,430],[550,294,310,147]],
    D:[...run([392,494,587,784,988,1175,1568],62,180),[530,784,390,988]],
  },
  bust:{
    B:run([494,349,294,165],119,235),
    C:[[0,380,173,226],[150,280,228,148],[356,174,320,95]],
    D:[[0,440,463,98],[140,247,380,82]],
  },
  win:{
    B:[...run([523,659,784,1047],123,344),...chord(620,[659,988],330),...chord(890,[523,784,1047],855)],
    C:[...run([294,370,440,587,740,880],115,241),[756,587,270],[905,880,320],...chord(1130,[440,1175],670)],
    D:[...run([330,494,659,831,988],84,185),[550,740,174],[770,831,165],...chord(985,[494,659,988],690)],
  },
  tie:{
    B:[...chord(0,[587,880],255),...chord(370,[587,880],255)],
    C:[[0,380,90],[65,570,190],[380,380,90],[445,570,190]],
    D:[[0,440,235,659],[300,659,235,440]],
  },
  finish:{
    B:run([988,740,494],200,500),
    C:run([660,440,330,220],148,348),
    D:[...run([784,587,494],105,262),...chord(390,[196,392],475)],
  },
};

export const rate=24000;
const tau=2*Math.PI;
function tone(take,phase,t){
  switch(take){
    case "A":return Math.sin(phase+.9*Math.exp(-30*t)*Math.sin(phase*2.01))
      +.26*Math.sin(.5*phase)+.12*Math.sin(phase*3);
    case "B":return Math.sin(phase)+.44*Math.sin(phase*2.003)*Math.exp(-9*t)
      +.26*Math.sin(phase*3.63)*Math.exp(-23*t)+.13*Math.sin(phase*1.016);
    case "C":return Math.sin(phase+.85*Math.exp(-55*t)*Math.sin(phase*3.1))
      +.52*Math.sin(phase*1.49)*Math.exp(-22*t)+.38*Math.sin(phase*4.25)*Math.exp(-65*t);
    case "D":return Math.tanh(1.45*Math.sin(phase)+.36*Math.sin(phase/2))
      +.19*Math.sin(phase*2.01+Math.sin(t*34));
  }
}

function render(notes,take){
  const data=new Float32Array(Math.max(...notes.map(([at,,ms])=>at+ms))*rate/1000);
  for(const [at,hz,ms,end=hz] of notes){
    const length=ms*rate/1000, offset=at*rate/1000;
    for(let i=0;i<length;i++){
      const t=i/rate,u=i/length;
      const phase=tau*t*(hz+(end-hz)*u/2);
      const attack=Math.min(1,t/(take==="C" ? .0015 : .004));
      const release=Math.min(1,(length-i-1)/(rate*.022));
      const envelope=attack*release*Math.exp(-u*({A:2.85,B:2.4,C:3.3,D:1.6})[take]);
      data[offset+i]+=envelope*tone(take,phase,t)*.35;
    }
  }
  return data;
}

const energy=data=>data.reduce((sum,v)=>sum+v*v,0);
function matchLevel(data,level){
  const peak=data.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
  const factor=Math.min(.75/peak,level);
  if(factor!==1)for(let i=0;i<data.length;i++)data[i]*=factor;
  return data;
}

export function synthesize(key,reference,take){
  const original=matchLevel(render(reference,"A"),1);
  if(take==="A")return original;
  const alt=render(options[key][take],take);
  return matchLevel(alt,Math.sqrt(energy(original)/energy(alt)));
}
