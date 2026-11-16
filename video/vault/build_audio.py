"""Synthesize score + SFX, process voiceover, duck music under VO, write build/mix.wav."""
import json, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

OUT = sys.argv[1] if len(sys.argv) > 1 else "build"
SR = 44100
tl = json.load(open(f"{OUT}/timeline.json"))
N = int((tl["duration"] + 0.5) * SR)
S = {s["id"]: s for s in tl["scenes"]}
rng = np.random.default_rng(7)

def lp(x, f, o=2): return sosfilt(butter(o, f, "low", fs=SR, output="sos"), x, axis=0)
def hp(x, f, o=2): return sosfilt(butter(o, f, "high", fs=SR, output="sos"), x, axis=0)
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], "band", fs=SR, output="sos"), x, axis=0)
def tt(d): return np.arange(int(d * SR)) / SR
def add(buf, x, at, gain=1.0, pan=0.0):
    i = int(at * SR)
    if i >= len(buf): return
    x = x[: len(buf) - i]
    if x.ndim == 1:
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        x = np.stack([x * l, x * r], 1) * np.sqrt(2)
    buf[i:i + len(x)] += x * gain
def env_adsr(n, a, r):
    e = np.ones(n); na, nr = int(a * SR), int(r * SR)
    if na: e[:na] = np.linspace(0, 1, na)
    if nr: e[-nr:] *= np.linspace(1, 0, nr)
    return e
def saw(f, t, ph=0.0): return 2 * ((f * t + ph) % 1) - 1
def noise(d): return rng.standard_normal(int(d * SR))
def midi(m): return 440 * 2 ** ((m - 69) / 12)

def reverb(x, secs=2.2, wet=0.25, damp=3000):
    n = int(secs * SR); ir = rng.standard_normal((n, 2)) * np.exp(-np.linspace(0, 7, n))[:, None]
    ir = lp(ir, damp); ir /= np.abs(ir).sum(0) ** .5 * 6
    y = np.stack([fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], 1)
    return x * (1 - wet) + y * wet

# ---------------- MUSIC ----------------
music = np.zeros((N, 2))
BPM = 96; beat = 60 / BPM; bar = 4 * beat
chords = [(50, [62, 65, 69]), (46, [62, 65, 70]), (43, [62, 67, 70]), (45, [61, 64, 69])]  # Dm Bb Gm A
s7 = S[7]; SW_BASE, SW_STEP = 5.2, 0.55
lights_off = s7["start"] + SW_BASE                    # first switch
music_end = s7["end"]
groove_start = S[2]["start"]
nbars = int(music_end / bar) + 1
for b in range(nbars):
    t0 = b * bar
    if t0 > music_end: break
    root, tones = chords[b % 4]
    # strings pad: detuned saws, slow attack
    d = bar + 0.6; t = tt(d)
    pad = np.zeros((len(t), 2))
    for m in tones + [tones[0] - 12]:
        for k, det in enumerate([-0.11, -0.04, 0.03, 0.09]):
            v = saw(midi(m) * 2 ** (det / 12), t, rng.random())
            pad[:, k % 2] += v
    pad = lp(pad, 1400 if t0 > S[3]["start"] else 900, 2) * env_adsr(len(t), 0.9, 0.7)[:, None] * 0.035
    add(music, pad, t0)
    # sub-bass pulse (8ths) once the groove starts, stop at lights off
    for k in range(8):
        tb = t0 + k * beat / 2
        if tb < groove_start - 0.01 or tb > lights_off: continue
        tq = tt(beat / 2)
        bs = (np.sin(2 * np.pi * midi(root - 12) * tq) + 0.5 * lp(saw(midi(root - 12), tq), 400)) * np.exp(-tq * 7)
        add(music, bs * 0.22 * (1.0 if k % 2 == 0 else 0.7), tb)
    # kick on beats (scenes 3-6), arp 16ths (scenes 2-6)
    for k in range(4):
        tb = t0 + k * beat
        if S[3]["start"] <= tb < lights_off:
            tq = tt(0.4); f = 50 + 90 * np.exp(-tq * 30)
            add(music, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tq * 9) * 0.32, tb)
    arp = tones + [tones[1] + 12]
    for k in range(16):
        tb = t0 + k * beat / 4
        if not (groove_start <= tb < lights_off): continue
        tq = tt(beat / 4 + 0.1); m = arp[k % 4] + 12
        v = lp(saw(midi(m), tq) + saw(midi(m) * 1.005, tq), 2600) * np.exp(-tq * 14)
        add(music, v * 0.045, tb, pan=0.5 if k % 2 else -0.5)
# final low strings swell under end card
t = tt(4.5); fin = np.zeros((len(t), 2))
for m in [38, 50, 57, 62, 65]:
    for k, det in enumerate([-0.08, 0.07]): fin[:, k] += saw(midi(m) * 2 ** (det / 12), t)
fin = lp(fin, 700) * env_adsr(len(t), 1.2, 2.5)[:, None] * 0.05
add(music, fin, s7["end"] - 4.5)
music = reverb(music, 2.8, 0.3)

# ---------------- SFX ----------------
sfx = np.zeros((N, 2))
def boom(d=2.8, f0=70, f1=28, g=0.9):
    t = tt(d); f = f1 + (f0 - f1) * np.exp(-t * 2.5)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.6) + lp(noise(d), 200) * np.exp(-t * 12) * 0.6) * g
def whir(d, f0, f1, g):
    t = tt(d); f = np.linspace(f0, f1, len(t))
    tone = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.4 * np.sin(2 * np.pi * np.cumsum(f * 2.01) / SR)
    return (tone * 0.5 + bp(noise(d), 200, 1200) * 0.6) * env_adsr(len(t), 0.4, 0.6) * g
def hiss(d, g, lo=1500, hi=9000):
    t = tt(d); return bp(noise(d), lo, hi) * np.exp(-t * 3.0) * env_adsr(len(t), 0.01, 0.2) * g
def thud(g=0.8, f=55):
    t = tt(1.2); return (np.sin(2 * np.pi * f * t) * np.exp(-t * 5) + lp(noise(1.2), 300) * np.exp(-t * 20)) * g
def click(g=0.5):
    t = tt(0.06); return hp(noise(0.06), 2000) * np.exp(-t * 120) * g
def beep(f, d=0.07, g=0.15):
    t = tt(d); return np.sin(2 * np.pi * f * t) * env_adsr(len(t), 0.003, 0.02) * g
def whoosh(d, g):
    t = tt(d); e = np.sin(np.pi * t / d) ** 2; return bp(noise(d), 300, 3000) * e * g

# Scene 1: bass drop + hydraulic platform whir
add(sfx, boom(), 0.02)
s = S[1]; d = s["end"] - s["start"]
add(sfx, whir(d * 0.65, 140, 90, 0.18), s["start"] + d * 0.27)
add(sfx, whoosh(1.0, 0.25), s["end"] - 0.6)
# Scene 2: low machinery hum + passing lights
s = S[2]; d = s["end"] - s["start"]; t = tt(d)
hum = (np.sin(2 * np.pi * 50 * t) + .5 * np.sin(2 * np.pi * 100 * t) + .25 * np.sin(2 * np.pi * 150 * t)) * 0.12 + lp(noise(d), 150) * 0.25
add(sfx, hum * env_adsr(len(t), 0.4, 0.6), s["start"])
for k in np.arange(0.4, d, 700 / 520): add(sfx, whoosh(0.7, 0.12), s["start"] + k, pan=rng.uniform(-.6, .6))
# Scene 3: doors open (pneumatic + slide), cavern air
s = S[3]; d = s["end"] - s["start"]
add(sfx, hiss(1.2, 0.25), s["start"] + 0.15); add(sfx, whir(1.4, 70, 55, 0.15), s["start"] + 0.2)
t = tt(d); add(sfx, bp(noise(d), 80, 400) * env_adsr(len(t), 1.0, 1.0) * 0.05, s["start"])
# Scene 4: scan chirps, access granted, vault door release
s = S[4]; d = s["end"] - s["start"]; split = .55
for k in np.arange(0.3, d * split * .62, 0.42): add(sfx, beep(1900 + 300 * (int(k / .42) % 2), 0.05, 0.08), s["start"] + k)
g_at = s["start"] + d * split * .62
add(sfx, beep(1320, 0.12, 0.14), g_at); add(sfx, beep(1760, 0.22, 0.14), g_at + 0.12)
door_at = s["start"] + d * (split + (1 - split) * .25)
add(sfx, thud(0.6, 45), door_at - 0.35); add(sfx, hiss(1.6, 0.35, 800, 7000), door_at - 0.3)
add(sfx, whir(2.4, 60, 40, 0.22), door_at)
# Scene 5: ice clinks + warm room tone
s = S[5]; d = s["end"] - s["start"]
for at in [0.9, 1.25, 3.1]:
    t = tt(0.5); cl = sum(np.sin(2 * np.pi * f * t) * np.exp(-t * dd) for f, dd in [(2630, 18), (3950, 25), (5210, 30), (1810, 14)])
    add(sfx, cl * 0.05, s["start"] + at, pan=-0.3)
t = tt(d); add(sfx, lp(noise(d), 500) * env_adsr(len(t), 0.5, 0.5) * 0.03, s["start"])
# Scene 6: soft atmospheric drone
s = S[6]; d = s["end"] - s["start"]; t = tt(d)
drone = (np.sin(2 * np.pi * 73.4 * t) + np.sin(2 * np.pi * 110.2 * t) * .6) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.2 * t)) * 0.07
add(sfx, drone * env_adsr(len(t), 1.0, 1.0), s["start"]); add(sfx, whoosh(2.5, 0.12), s["start"] + 0.2)
# Scene 7: switches snap off far->near, final vault thud
s = S[7]
for k in range(8):
    at = s["start"] + SW_BASE + k * SW_STEP
    add(sfx, click(0.45), at, pan=rng.uniform(-.4, .4)); add(sfx, thud(0.35 + 0.04 * k, 70), at)
add(sfx, boom(3.5, 60, 25, 1.0), s["end"] - 2.7)
sfx = reverb(sfx, 2.5, 0.35, 4000)  # big underground space

# ---------------- VOICEOVER ----------------
vo = np.zeros((N, 2))
for s in tl["scenes"]:
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", s["vo"], "-af",
        "highpass=f=90,equalizer=f=180:t=q:w=1:g=3,equalizer=f=3500:t=q:w=1.5:g=2,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,aresample=44100",
        "-f", "f32le", "-ac", "1", "-"])
    x = np.frombuffer(raw, np.float32).astype(np.float64)
    x = x / (np.abs(x).max() + 1e-9) * 0.8
    add(vo, x, s["vo_start"])
vo = reverb(vo, 1.2, 0.12, 5000)

# ducking: music/drones dip under narration
envv = np.abs(vo).mean(1); envv = lp(envv, 4, 1); envv = np.clip(envv / (envv.max() + 1e-9) * 3, 0, 1)
duck = 1 - 0.5 * envv
mix = music * duck[:, None] * 0.9 + sfx * (1 - 0.25 * envv)[:, None] + vo * 1.0
mix = hp(mix, 25)
mix /= np.abs(mix).max() / 0.89
pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
import wave
with wave.open(f"{OUT}/mix.wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print("wrote", f"{OUT}/mix.wav", round(N / SR, 2), "s")
