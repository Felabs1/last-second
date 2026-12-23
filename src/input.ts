import type { Input, Trick } from './sim';

const KEYS: Record<string, Trick> = { KeyQ: 1, KeyE: 2, KeyR: 3, KeyF: 4 };
const STEER = /^(Arrow(Up|Down|Left|Right)|Key[WASD])$/;
const typing = (e: Event) => e.target instanceof HTMLInputElement;

/** One set of controls for thumbs, mice and keyboards. */
export class Controls {
  private keys = new Set<string>(); private mouse = { x: 0, z: 0 }; private drag = { x: 0, z: 0 };
  private touches = new Map<number, { x: number; y: number }>(); private lead: number | null = null; private mouseUsed = false; private parked = { x: 0, y: 0 }; private raw = { x: 0, y: 0 }; private home = { x: 0, y: 0 }; private homeAt = -1e9;

  private flicks = new Map<number, { x: number; y: number; at: number }>(); private want: Trick = 0; private wantAt = 0;

  constructor(canvas: HTMLCanvasElement, private onPress: (at: number, how: 'touch' | 'mouse' | 'key') => void) {
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') { if (e.button === 0) onPress(e.timeStamp, 'mouse'); return; }
      canvas.setPointerCapture(e.pointerId); this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.lead === null) { this.lead = e.pointerId; this.drag = { x: 0, z: 0 }; } else this.flicks.set(e.pointerId, { x: e.clientX, y: e.clientY, at: e.timeStamp });
      onPress(e.timeStamp, 'touch');
    });
    canvas.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') { this.raw = { x: e.clientX, y: e.clientY }; if (!this.mouseUsed && Math.hypot(this.raw.x - this.parked.x, this.raw.y - this.parked.y) > 30) this.mouseUsed = true; return; }
      const fl = this.flicks.get(e.pointerId); // a quick flick of the second finger is a trick; holding it is a dive
      if (fl) { const fx = e.clientX - fl.x, fy = e.clientY - fl.y; if (e.timeStamp - fl.at > 280) this.flicks.delete(e.pointerId); else if (Math.hypot(fx, fy) > 34) { this.flicks.delete(e.pointerId); this.touches.delete(e.pointerId); this.ask(Math.abs(fx) > Math.abs(fy) ? (fx < 0 ? 1 : 2) : fy < 0 ? 3 : 4); } return; }
      const o = this.touches.get(e.pointerId); if (!o || e.pointerId !== this.lead) return;
      const R = 62; let dx = e.clientX - o.x, dy = e.clientY - o.y; const d = Math.hypot(dx, dy);
      if (d > R) { o.x += dx * (1 - R / d); o.y += dy * (1 - R / d); dx *= R / d; dy *= R / d; } // the stick follows your thumb
      this.drag = { x: dx / R, z: -dy / R };
    });
    const up = (e: PointerEvent) => { this.flicks.delete(e.pointerId); this.touches.delete(e.pointerId); if (e.pointerId === this.lead) { this.lead = null; this.drag = { x: 0, z: 0 }; } };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('keydown', e => {
      if (typing(e)) return; if (KEYS[e.code] && !e.repeat) this.ask(KEYS[e.code]);
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); if (!e.repeat) this.onPress(e.timeStamp, 'key'); }
      if (STEER.test(e.code)) { this.mouseUsed = false; this.parked = { ...this.raw }; } // on the keys now: a mouse left lying about must not steer until it is really moved
      if (e.code.startsWith('Arrow')) e.preventDefault(); this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.touches.clear(); this.lead = null; this.drag = { x: 0, z: 0 }; });
  }
  private ask(t: Trick) { this.want = t; this.wantAt = performance.now(); }
  /** The trick asked for has begun. */
  done() { this.want = 0; }
  /** Start each jump neutral wherever the mouse is, then ease back to steering from the middle. */
  settle() { this.want = 0; this.home = { ...this.raw }; this.homeAt = performance.now(); }
  read(): Input {
    const f = Math.max(0, 1 - (performance.now() - this.homeAt) / 3000), span = Math.min(innerWidth, innerHeight) * 0.36, cx = innerWidth / 2, cy = innerHeight / 2;
    this.mouse = { x: (this.raw.x - cx - (this.home.x - cx) * f) / span, z: -(this.raw.y - cy - (this.home.y - cy) * f) / span };
    const k = (...c: string[]) => (c.some(x => this.keys.has(x)) ? 1 : 0);
    let x = k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA'), z = k('ArrowUp', 'KeyW') - k('ArrowDown', 'KeyS');
    if (!x && !z) {
      if (this.lead !== null) ({ x, z } = this.drag);
      else if (this.mouseUsed) { ({ x, z } = this.mouse); const d = Math.hypot(x, z), dead = 0.09; if (d < dead) x = z = 0; else { const s = (d - dead) / (1 - dead) / d; x *= s; z *= s; } }
    }
    const d = Math.hypot(x, z); if (d > 1) { x /= d; z /= d; }
    const trick = performance.now() - this.wantAt < 350 ? this.want : 0; // pressed a moment early still counts
    return { trick, sx: x, sz: z, dive: this.touches.size > 1 || k('ShiftLeft', 'ShiftRight') === 1 };
  }
}
