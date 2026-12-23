// Keeps the picture moving. If frames come too slowly, it is drawn a little less
// sharply, step by step, and the device is remembered. If that does not help, it is put back.
const WINDOW = 36, SLOW = 20.5; // frames looked at together, and the milliseconds that are too many: under 50 a second

export class Smooth {
  private times: number[] = []; private skip = 0; private before = 0; private from: number; private useless = 0; private done = false;
  constructor(private steps: number, public step: number, private apply: (step: number) => void) { this.from = this.step = Math.min(steps - 1, Math.max(0, step)); apply(this.step); }
  /** Milliseconds since the last frame, while playing. */
  frame(ms: number) {
    if (this.done || ms > 250) return; if (this.skip > 0) { this.skip--; return; } this.times.push(ms); if (this.times.length < WINDOW) return;
    const usual = this.times.sort((a, b) => a - b)[WINDOW >> 1]; this.times = [];
    if (this.before) { // did the last step help?
      if (usual > this.before * 0.93) this.useless++; else { this.useless = 0; this.from = this.step; }
      if (this.useless > 1) { this.done = true; if (this.step !== this.from) this.apply(this.step = this.from); return; } // some phones hold themselves to 30 to save the battery
    }
    if (usual < SLOW || this.step === this.steps - 1) { this.before = 0; return; }
    this.before = usual; this.skip = 12; this.apply(++this.step);
  }
}
