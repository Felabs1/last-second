// Every sound in a jump is made here, live, so it can follow your speed. The menu music is a file, written by tools/music.py.
const LOOP = [0.5, 77.3] as const; // the track is repeated a little at both ends; between these two seconds it joins up exactly
export class Sound {
  private ctx?: AudioContext; private out!: GainNode;
  private wind!: GainNode; private windF!: BiquadFilterNode; private rush!: GainNode; private rushF!: BiquadFilterNode; private engine!: GainNode;
  private noise!: AudioBuffer; private beatAt = 0; private beepAt = 0; muted = false;
  private song!: GainNode; private playing = false;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext();
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.9;
    const limit = c.createDynamicsCompressor(); this.out.connect(limit).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type: BiquadFilterType, f: number, q: number): [GainNode, BiquadFilterNode] => {
      const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true;
      fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(this.out); s.start(0, Math.random() * 2); return [g, fl];
    };
    [this.wind, this.windF] = loop('lowpass', 300, 0.4); [this.rush, this.rushF] = loop('bandpass', 900, 0.8);
    this.engine = c.createGain(); this.engine.gain.value = 0; const lp = c.createBiquadFilter(); lp.frequency.value = 260;
    for (const f of [58, 61, 117]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); } lp.connect(this.engine).connect(this.out);
    this.song = c.createGain(); this.song.gain.value = 0; this.song.connect(this.out); this.music(this.playing);
    void fetch(`${import.meta.env.BASE_URL}audio/menu.mp3`).then(r => r.arrayBuffer()).then(b => c.decodeAudioData(b)).then(b => {
      const s = c.createBufferSource(); s.buffer = b; s.loop = true; [s.loopStart, s.loopEnd] = LOOP; s.connect(this.song); s.start(0, LOOP[0]);
    }).catch(() => { /* no music, but the game goes on */ });
  }
  /** The menu music: comes up gently, and is gone by the time you leave the plane. */
  music(on: boolean) { this.playing = on; if (this.ctx) this.song.gain.setTargetAtTime(on ? 0.42 : 0, this.ctx.currentTime, on ? 0.5 : 0.25); }
  mute(m: boolean) { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.03); }
  pause(p: boolean) { if (this.ctx) void (p ? this.ctx.suspend() : this.ctx.resume()); }

  /** speed in m/s, wall 0..1, focus 0..1 is the last-seconds hush */
  update(speed: number, wall: number, focus: number, engine: number, height: number, gust = 0) {
    if (!this.ctx) return; const t = this.ctx.currentTime, s = Math.min(1.4, speed / 55);
    this.wind.gain.setTargetAtTime(s * s * 0.8 * (1 - focus * 0.88), t, 0.07);
    this.windF.frequency.setTargetAtTime((180 + s * s * 2300) * (1 - focus * 0.8), t, 0.07);
    this.rush.gain.setTargetAtTime(Math.max(wall, gust * 0.7) * s * 0.9 * (1 - focus * 0.6), t, 0.04); this.rushF.frequency.setTargetAtTime(500 + wall * 1100, t, 0.04);
    this.engine.gain.setTargetAtTime(engine * 0.16, t, 0.25);
    // Heartbeat from the rooftops down, racing as the ground comes up.
    const fear = height > 0 ? Math.min(1, Math.max(0, 1 - height / 480)) : 0;
    if (fear > 0 && t > this.beatAt) { this.beatAt = t + 0.85 - fear * 0.5; const v = 0.35 + fear * 0.75; this.thump(62, v, 0.14, 0); this.thump(50, v * 0.7, 0.14, 0.13); }
    // Skydivers wear an altitude alarm in their helmet. This is ours.
    if (height > 0 && height < 330 && t > this.beepAt) { const near = 1 - height / 330; this.beepAt = t + 0.42 - near * 0.35; this.beep(1500 + near * 900, 0.05 + near * 0.13, 0.05); }
  }
  private beep(f: number, v: number, len: number) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.setValueAtTime(v, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.01); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02);
  }
  /** Three, two, one, go. */
  count(go: boolean) { this.beep(go ? 1320 : 660, 0.12, go ? 0.35 : 0.12); }
  /** Something big going past your ear. */
  pass(v: number) { this.burst(3200, 1.5 * v, 0.45, 'bandpass'); this.thump(85, 1.1 * v, 0.28, 0); }
  private thump(f: number, v: number, len: number, wait: number) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + wait, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02);
  }
  private burst(f: number, v: number, len: number, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx; if (!c) return; const t = c.currentTime, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; fl.type = type;
    fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(f * 0.15, t + len); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(fl).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + len);
  }
  coin(n: number) { const c = this.ctx; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = 520 * Math.pow(2, Math.min(n, 14) / 12); g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.23); }
  trick(combo: number) { this.burst(1800, 0.7, 0.3, 'bandpass'); this.coin(3 + combo * 2); }
  target(ring: number) { for (let k = 0; k <= ring; k++) setTimeout(() => this.coin(4 + k * 4), k * 90); }
  near() { this.burst(2600, 0.5, 0.28, 'bandpass'); }
  crack() { this.burst(7000, 1.6, 0.16); this.burst(900, 1.3, 0.5); this.thump(70, 1, 0.3, 0.02); }
  splat() { this.burst(500, 2, 0.3); this.thump(45, 1.2, 0.4, 0); }
}
