// Writes recorded jumps from all fifteen race levels and how the game says they ended, for contract/tests to compare against.
import { makeCity, rng } from '../src/city';
import { NO_PULL, pack } from '../src/duel';
import { PLACES } from '../src/levels';
import { makeBots, settle } from '../src/race';
import { Playback, replay, Sim, type Recording } from '../src/sim';
import { writeFileSync } from 'node:fs';
import { level } from './level';
const OUT = process.argv[2];
const bits=(v:number)=>{const d=new DataView(new ArrayBuffer(8));d.setFloat64(0,v);return d.getBigUint64(0).toString(16)};
const lines:string[]=[]; const seen:Record<string,number>={};
PLACES.forEach(({name,levels})=>levels.forEach((l,i)=>{const c=makeCity(l);lines.push('L '+level(c));
  const jumps:[string,Recording][]=[]; for(let s=1;s<=4;s++)for(const b of makeBots(c,s,i))jumps.push([b.name,b.rec]);
  // Wild jumps: random steering, tricks and pull heights, to reach crashes, roofs, walls and streets.
  for(let s=0;s<40;s++){const r=rng(s*77+i), sim=new Sim(c), aim=[(r()-.5)*2,(r()-.5)*2], pull=20+r()*r()*500; let inp={sx:0,sz:0,dive:false,trick:0 as any};
    while(!sim.landed&&sim.phase!=='crashed'&&sim.tick<7200){if(sim.tick%20===0)inp={sx:aim[0]+(r()-.5),sz:aim[1]+(r()-.5),dive:r()<.4,trick:r()<.3?1+Math.floor(r()*4):0};sim.step(inp,sim.phase==='falling'&&sim.y<pull?r():null)} jumps.push(['wild',sim.rec]);}
  // Rock: come down like a bot, then lean on the walls under the parachute.
  if(name!=='City')for(let s=0;s<24;s++){const r=rng(s*31+i), b=makeBots(c,s+20,i)[s%3].rec, p=new Playback(c,{moves:b.moves,pull:null}), sim=p.sim, pull=18+r()*22; let inp={sx:0,sz:0,dive:false};
    while(sim.phase==='falling'&&sim.y>pull)p.step(); while(!sim.landed&&sim.phase!=='crashed'&&sim.tick<7200){if(sim.tick%90===0||!inp.sx)inp={sx:r()<.5?-1:1,sz:(r()-.5)*2,dive:false};sim.step(inp,sim.phase==='falling'?r():null)} jumps.push(['hug',sim.rec]);}
  // Keys only, straight ahead and back: down the exact line between two squares of the map, where most people fly.
  for(let s=0;s<16;s++){const r=rng(s*53+i), sim=new Sim(c), pull=9+r()*27, home=s%4===0?0:(r()-.5)*(s%2?24:120); let inp={sx:0,sz:0,dive:false};
    while(!sim.landed&&sim.phase!=='crashed'&&sim.tick<7200){if(sim.tick%12===0){const off=home-sim.z-sim.vz*.6;inp={sx:0,sz:Math.abs(off)<2?0:Math.sign(off),dive:s%3===1&&sim.y>200};}sim.step(inp,sim.phase==='falling'&&sim.y<pull?r():null)} jumps.push(['straight',sim.rec]);}
  for(const [who,rec] of jumps){const s=replay(c,rec), {end}=settle(c,rec), how=s.phase==='crashed'?'crash':s.onRoof?'roof':s.landed?'street'+s.ring:'none'; seen[how]=(seen[how]??0)+1;
    lines.push(['J',who,Buffer.from(pack(rec).moves).toString('hex'),rec.pull?rec.pull[0]:NO_PULL,rec.pull?bits(rec.pull[1]):'0',s.tick,s.phase==='crashed'?0:1,s.landed?1:0,s.onRoof?1:0,s.ring,bits(s.landT),bits(s.height??0),bits(s.x),bits(s.y),bits(s.z),end.time===null?0:1,bits(end.time??0),end.off].join(' '))}
}));
writeFileSync(OUT,lines.join('\n')); console.log(seen, lines.length);
