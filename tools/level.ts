// A level as the bytes the contract keeps: everything you can hit, sorted into squares of 42 metres, and what the rock grows from.
import type { City } from '../src/city';
class W { b: number[] = []; u16(v: number) { this.b.push(v & 255, v >> 8 & 255); } f(v: number) { this.b.push(...new Uint8Array(new Float64Array([v]).buffer)); } }
export function level(c: City) {
  const w=new W(), cells=new Map<string,number[]>(), m=5.6; let lo=0, hi=0;
  c.boxes.forEach((b,n)=>{for(let i=Math.floor((b.x-b.hx-m)/42);i<=Math.floor((b.x+b.hx+m)/42);i++)for(let j=Math.floor((b.z-b.hz-m)/42);j<=Math.floor((b.z+b.hz+m)/42);j++){lo=Math.min(lo,i,j);hi=Math.max(hi,i,j);const k=i+','+j;(cells.get(k)??cells.set(k,[]).get(k)!).push(n)}});
  const n=hi-lo+1, lists:number[]=[], starts=[0]; for(let i=lo;i<=hi;i++)for(let j=lo;j<=hi;j++){lists.push(...(cells.get(i+','+j)??[]));starts.push(lists.length)}
  const path=(p: City['target'])=>{w.f(p.x);w.f(p.y);w.f(p.z);w.f(p.range);w.f(p.period);w.f(p.phase);w.f(p.axis==='x'?1:0)};
  w.u16(-lo);w.u16(n);w.u16(c.boxes.length);w.u16(lists.length);w.u16(c.winds.length);w.u16(c.helis.length);w.u16(c.sliders.length);w.u16(c.land?1:c.isles?2:0);
  path(c.target); for(const v of c.winds){w.f(v.top);w.f(v.bottom);w.f(v.x);w.f(v.z)}
  for(const h of c.helis){path(h);w.f(h.axis==='x'?5.5:1.8);w.f(1.8);w.f(h.axis==='z'?5.5:1.8)} for(const s of c.sliders){path(s);w.f(s.hx);w.f(s.hy);w.f(s.hz)}
  for(const b of c.boxes)for(const v of [b.x,b.y,b.z,b.hx,b.hy,b.hz])w.f(v);
  for(const s of starts)w.u16(s); for(const l of lists)w.u16(l);
  if(c.land){const {seed,narrow}=c.land;w.f(seed);w.f(narrow)} for(const t of c.isles?.towers??[])for(const v of [t.x,t.z,t.r,t.wall,t.cap,t.k,t.rough,t.calm])w.f(v);
  return Buffer.from(w.b).toString('hex');
}
