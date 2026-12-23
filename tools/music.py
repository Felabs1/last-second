"""Writes the menu music, public/audio/menu.mp3: a night-drive synth loop in A minor, made from nothing but maths.
   python3 tools/music.py   (needs numpy, scipy and ffmpeg)
Everything is laid on a circle, echoes and all, so the end runs into the beginning without a seam."""
import subprocess, tempfile, os
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io import wavfile
SR, BPM, BARS = 44100, 100, 32
beat = 60 / BPM; N = round(BARS * 4 * beat * SR); rng = np.random.default_rng(7); EDGE = 0.5 # seconds repeated either side of the loop
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
bus = lambda: np.zeros((2, N))
def put(b, at, s, gain=1.0, pan=0.0):
    i = (round(at * beat * SR) + np.arange(len(s))) % N; a = (pan + 1) * np.pi / 4
    np.add.at(b[0], i, s * gain * np.cos(a)); np.add.at(b[1], i, s * gain * np.sin(a))
def saw(f, t, cut, soft=1.0):
    """A saw wave built from its harmonics, fading out above `cut`, so it never rings falsely."""
    out = np.zeros_like(t); p = rng.random() * 6.28
    for k in range(1, max(2, int(min(cut * 2.5, 15000) / f))): out += np.sin(2 * np.pi * f * k * t + p * k) / k / (1 + (f * k / cut) ** 4) ** 0.5
    return out * soft
def env(n, a, d, s, r):
    t = np.arange(n) / SR; e = np.minimum(1, t / a) * (s + (1 - s) * np.exp(-t / d)); m = min(n, int(r * SR)); e[-m:] *= np.linspace(1, 0, m) ** 1.5; return e
def low(x, f, kind='low', order=2): return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x)

# Chords, one a bar: the root for the bass, then the notes above it
AM, F, C, G, EM, DM = (45, (57, 60, 64, 71)), (41, (57, 60, 65, 67)), (48, (55, 60, 64, 71)), (43, (55, 59, 62, 69)), (40, (55, 59, 64, 66)), (50, (57, 62, 65, 69))
song = [AM, F, C, G] * 2 + [AM, F, C, G, AM, F, C, EM] + [F, G, AM, C, F, G, AM, EM] + [DM, AM, F, G, DM, AM, F, G]
part = lambda bar: bar // 8  # 0 sets off, 1 tune, 2 lift, 3 breathe and build

pads, arps, bass, lead, drums, hits = bus(), bus(), bus(), bus(), bus(), bus()
for bar, (root, notes) in enumerate(song):
    at, n = bar * 4, round((4 * beat + 0.9) * SR); t = np.arange(n) / SR; e = env(n, 0.35, 3, 0.8, 0.9); bright = [900, 1300, 1900, 1100][part(bar)]
    for k, m in enumerate(notes):
        for off, pan in [(-0.07, -0.7), (0.0, 0.0), (0.08, 0.7)]: put(pads, at, saw(hz(m + off), t, bright) * e, 0.055, pan * (0.6 + 0.1 * k))
    # Sixteenths climbing through the chord
    steps = [0, 1, 2, 3, 2, 1, 3, 2]; q = round(0.32 * SR); tq = np.arange(q) / SR
    for s in range(16):
        if part(bar) == 3 and bar < 28 and s % 2: continue
        m = notes[steps[s % 8]] + 12 + (12 if s % 8 == 6 else 0); open_ = 1500 + 1500 * (0.5 + 0.5 * np.sin(2 * np.pi * (bar * 16 + s) / 256))
        put(arps, at + s / 4, saw(hz(m), tq, open_) * np.exp(-tq * 11) * np.minimum(1, tq / 0.003), 0.10 * (1 if s % 4 == 0 else 0.72), 0.5 if s % 2 else -0.5)
    # Bass in eighths, an octave up on the last of every four
    if part(bar) != 3 or bar >= 28:
        w = round(beat / 2 * 0.92 * SR); tw = np.arange(w) / SR
        for s in range(8):
            m = root - 12 + (12 if s % 4 == 3 else 0); m += 12 if m < 31 else 0; put(bass, at + s / 2, (np.tanh(saw(hz(m), tw, 420) * 1.2) * 0.6 + np.sin(2 * np.pi * hz(m) * tw) * 0.6) * env(w, 0.004, 0.25, 0.55, 0.04), 0.30)
    else:
        w = round(4 * beat * SR); tw = np.arange(w) / SR; put(bass, at, np.sin(2 * np.pi * hz(root - 12 if root > 43 else root) * tw) * env(w, 0.03, 3, 0.7, 0.3), 0.30)

# The tune: (beat, length, note). First time as written, then again an answer higher up.
tune = [(0, 1.5, 76), (1.5, .5, 74), (2, 2, 72), (4, 1.5, 72), (5.5, .5, 74), (6, 1, 76), (7, 1, 69), (8, 3, 67), (11, 1, 72), (12, 2, 74), (14, 2, 71),
        (16, 1.5, 76), (17.5, .5, 79), (18, 2, 76), (20, 1.5, 77), (21.5, .5, 76), (22, 2, 72), (24, 3, 79), (27, 1, 76), (28, 3.5, 74)]
lift = [(0, 1, 72), (1, 1, 77), (2, 2, 81), (4, 1.5, 79), (5.5, .5, 77), (6, 2, 74), (8, 1, 76), (9, 1, 81), (10, 2, 84), (12, 1.5, 83), (13.5, .5, 81), (14, 2, 79),
        (16, 1, 81), (17, 1, 79), (18, 2, 77), (20, 1.5, 79), (21.5, .5, 81), (22, 2, 83), (24, 3, 81), (27, 1, 76), (28, 3.5, 79)]
def sing(start, line, gain):
    for b, d, m in line:
        n = round((d * beat + 0.25) * SR); t = np.arange(n) / SR; shake = 0.12 * np.clip((t - 0.25) * 3, 0, 1) * np.sin(2 * np.pi * 5.3 * t); ph = 2 * np.pi * np.cumsum(hz(m + shake)) / SR
        s = sum(np.sin(ph * k) / k ** 1.25 / (1 + (hz(m) * k / 2600) ** 4) ** 0.5 for k in range(1, 12)); s = s + 0.6 * sum(np.sin(ph * k * 1.004) / k ** 1.4 for k in range(1, 7)); put(lead, start + b, s * env(n, 0.02, 0.8, 0.65, 0.25), gain, 0.08)
sing(32, tune, 0.095); sing(64, lift, 0.09)

# Drums
def kick(): t = np.arange(round(.34 * SR)) / SR; return np.sin(2 * np.pi * (47 * t + 26 * (1 - np.exp(-t * 34)) / 8.5)) * np.exp(-t * 9.5) + rng.normal(0, .25, len(t)) * np.exp(-t * 420)
def snare(): t = np.arange(round(.42 * SR)) / SR; return low(rng.normal(0, 1, len(t)), (900, 9000), 'band') * np.exp(-t * 12) * .75 + np.sin(2 * np.pi * 185 * t) * np.exp(-t * 24) * .7
def hat(d): t = np.arange(round(d * 5 * SR)) / SR; return low(rng.normal(0, 1, len(t)), 7500, 'high') * np.exp(-t / d)
duck = np.ones(N)
for b in range(BARS * 4):
    bar = b // 4; soft = part(bar) == 3 and bar < 28
    if not soft and (part(bar) or b % 2 == 0 or bar >= 4):
        put(drums, b, kick(), .62); i = (round(b * beat * SR) + np.arange(round(.42 * SR))) % N; duck[i] = np.minimum(duck[i], 1 - .55 * np.exp(-np.arange(len(i)) / SR * 8))
    if b % 4 in (1, 3) and not soft and bar >= 4: put(hits, b, snare(), .26)
    if not soft and bar >= 2:
        for s in range(4): put(drums, b + s / 4, hat(.05 if s == 2 else .018), .10 if s == 2 else .05, .25)
for k in range(16): put(hits, 124 + k / 4, snare(), .05 + .012 * k) # a roll back round to the top
t = np.arange(round(8 * beat * SR)) / SR; put(pads, 120, low(rng.normal(0, 1, len(t)), (1500, 9000), 'band') * (t / t[-1]) ** 3, .10)
t = np.arange(round(3 * SR)) / SR
for b in (0, 32, 64): put(pads, b, low(rng.normal(0, 1, len(t)), 3500, 'high') * np.exp(-t * 1.7), .09)

def room(x, secs, dark):
    n = round(secs * SR * 1.5); t = np.arange(n) / SR; out = np.zeros_like(x)
    for c in range(2): h = np.zeros(N); h[:n] = low(rng.normal(0, 1, n), dark) * np.exp(-t * 6.9 / secs) * np.minimum(1, t / .015); h /= np.sqrt((h ** 2).sum()); out[c] = np.fft.irfft(np.fft.rfft(x[c]) * np.fft.rfft(h), N)
    return out
def echo(x, beats, back):
    out = np.zeros_like(x); d = round(beats * beat * SR)
    for k in range(1, 6): out += np.roll(x[::-1] if k % 2 else x, d * k, 1) * back ** k
    return out
arps += echo(arps, .75, .42); lead += echo(lead, .75, .36)
mix = (pads * .62 + arps * 1.7 + bass * .72) * duck + lead * 1.75 + drums * .85 + hits + room(pads + arps * .8 + lead * 1.3 + hits * .9, 2.6, 5200) * .30 * (0.4 + 0.6 * duck)
spec = np.fft.rfft(mix); f = np.fft.rfftfreq(N, 1 / SR); mix = np.fft.irfft(spec * (f ** 4 / (f ** 4 + 28 ** 4)), N) # nothing below what speakers can do
mix = np.tanh(mix / np.percentile(np.abs(mix), 99.7) * .8) * .84
edge = round(EDGE * SR); out = np.concatenate([mix[:, -edge:], mix, mix[:, :edge]], 1)
w = tempfile.mktemp('.wav'); wavfile.write(w, SR, (out.T * 32767).astype('int16')); os.makedirs('public/audio', exist_ok=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', w, '-c:a', 'libmp3lame', '-b:a', '128k', 'public/audio/menu.mp3'], check=True); os.remove(w)
print('loop', N / SR, 'seconds, seam step', abs(mix[:, 0] - mix[:, -1]).max().round(4), 'biggest step', abs(np.diff(mix)).max().round(3))
for b, (n, x) in zip(range(9), [('pads', pads), ('arps', arps), ('bass', bass), ('lead', lead), ('drums', drums), ('hits', hits)]): print(n, 'rms', np.sqrt((x ** 2).mean()).round(4))
