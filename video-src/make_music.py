#!/usr/bin/env python3
"""AI娘图鉴介绍视频配乐：60 秒、96 BPM、F–G–Em–Am 王道进行，纯本地合成。"""
import os, wave
import numpy as np

SR = 48000
DUR = 60.0
BPM = 96.0
BEAT = 60.0 / BPM
BAR = BEAT * 4
N = int(SR * DUR)
rng = np.random.default_rng(20261220)

dryL = np.zeros(N, dtype=np.float32)
dryR = np.zeros(N, dtype=np.float32)
wetL = np.zeros(N, dtype=np.float32)
wetR = np.zeros(N, dtype=np.float32)


def midi_freq(m):
    return 440.0 * 2 ** ((m - 69) / 12.0)


def add(sig, t0, pan=0.0, gain=1.0, wet=0.0):
    i0 = int(t0 * SR)
    if i0 >= N:
        return
    n = min(len(sig), N - i0)
    if n <= 0:
        return
    s = sig[:n].astype(np.float32) * gain
    gl = np.sqrt((1 - pan) / 2)
    gr = np.sqrt((1 + pan) / 2)
    if wetL is not None and wet > 0:
        wetL[i0:i0 + n] += s * gl * wet
        wetR[i0:i0 + n] += s * gr * wet
    dryL[i0:i0 + n] += s * gl
    dryR[i0:i0 + n] += s * gr


def bandpass(sig, lo, hi):
    spec = np.fft.rfft(sig)
    freqs = np.fft.rfftfreq(len(sig), 1 / SR)
    mask = (freqs >= lo) & (freqs <= hi)
    return np.fft.irfft(spec * mask, n=len(sig))


def epiano(f, dur):
    t = np.arange(int(dur * SR)) / SR
    idx = 1.7 * np.exp(-t * 3.6) + 0.12
    sig = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * 2 * t))
    sig = sig + 0.3 * np.sin(2 * np.pi * f * 1.003 * t)
    env = np.minimum(t / 0.006, 1.0) * (0.22 + 0.78 * np.exp(-t * 2.4))
    rel = np.clip((dur - t) / 0.14, 0, 1)
    return sig * env * rel


def bell(f, dur=0.75, bright=1.0):
    t = np.arange(int(dur * SR)) / SR
    idx = 1.9 * bright * np.exp(-t * 9)
    sig = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * 3.01 * t))
    sig += 0.22 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 7)
    env = np.minimum(t / 0.003, 1.0) * np.exp(-t * 5.2)
    rel = np.clip((dur - t) / 0.06, 0, 1)
    return sig * env * rel


def lead(f, dur):
    t = np.arange(int((dur + 0.25) * SR)) / SR
    sig = np.sin(2 * np.pi * f * t + 0.32 * np.sin(2 * np.pi * 5.1 * t))
    sig += 0.28 * np.sin(2 * np.pi * 2 * f * t + 0.22 * np.sin(2 * np.pi * 5.1 * t))
    env = np.minimum(t / 0.025, 1.0) * (0.55 + 0.45 * np.exp(-t * 3.2))
    rel = np.clip((dur + 0.25 - t) / 0.25, 0, 1)
    return sig * env * rel


def pad(f, dur):
    total = dur + 1.4
    t = np.arange(int(total * SR)) / SR
    sig = np.zeros_like(t)
    for det, ph in ((-0.004, 0.0), (0.0, 0.8), (0.004, 1.7)):
        ff = f * (1 + det)
        for k in range(1, 7):
            sig += np.sin(2 * np.pi * ff * k * t + k * 0.65 + ph) / (k ** 1.75)
    env = np.minimum(t / 0.55, 1.0) * np.clip((total - t) / 1.4, 0, 1)
    return sig * env * 0.22


def bass(f, dur):
    t = np.arange(int(dur * SR)) / SR
    x = np.sin(2 * np.pi * f * t) + 0.38 * np.sin(2 * np.pi * 2 * f * t) + 0.12 * np.sin(2 * np.pi * 3 * f * t)
    x = np.tanh(x * 1.25) * 0.82
    env = np.minimum(t / 0.012, 1.0) * (0.62 + 0.38 * np.exp(-t * 4.5)) * np.clip((dur - t) / 0.06, 0, 1)
    return x * env


def kick():
    dur = 0.36
    t = np.arange(int(dur * SR)) / SR
    phase = 2 * np.pi * (44 * t + (130 - 44) * 0.032 * (1 - np.exp(-t / 0.032)))
    body = np.sin(phase) * np.exp(-t * 13.5)
    click = bandpass(rng.standard_normal(len(t)), 1500, 6000) * np.exp(-t * 260) * 0.18
    return body + click


def clap():
    dur = 0.34
    t = np.arange(int(dur * SR)) / SR
    noise = bandpass(rng.standard_normal(len(t)), 900, 5200)
    env = np.exp(-t * 17)
    for d in (0.0, 0.011, 0.023):
        env = env + np.where(t >= d, np.exp(-(t - d) * 85) * 0.55, 0.0) * (t >= d)
    body = np.sin(2 * np.pi * 190 * t) * np.exp(-t * 45) * 0.35
    return noise * env * 0.55 + body


def hat(open_hat=False):
    dur = 0.24 if open_hat else 0.075
    t = np.arange(int(dur * SR)) / SR
    n = rng.standard_normal(len(t))
    hp = np.diff(n, prepend=0.0)
    hp = np.diff(hp, prepend=0.0)
    hp = bandpass(hp, 5500, 15000)
    env = np.exp(-t * (16 if open_hat else 85))
    return hp * env


def shaker():
    dur = 0.12
    t = np.arange(int(dur * SR)) / SR
    n = bandpass(rng.standard_normal(len(t)), 4200, 11000)
    env = np.minimum(t / 0.012, 1.0) * np.exp(-t * 36)
    return n * env


def rim():
    dur = 0.09
    t = np.arange(int(dur * SR)) / SR
    return (np.sin(2 * np.pi * 1750 * t) + 0.5 * np.sin(2 * np.pi * 920 * t)) * np.exp(-t * 60)


def crash():
    dur = 1.8
    t = np.arange(int(dur * SR)) / SR
    n = bandpass(rng.standard_normal(len(t)), 2500, 12000)
    return n * np.exp(-t * 3.2) * np.minimum(t / 0.01, 1.0)


# ---------------- 和声 ----------------
CHORDS = {
    'F':  {'notes': [53, 57, 60, 64], 'bass': 41, 'arp': [65, 69, 72, 76]},
    'G':  {'notes': [55, 59, 62, 65], 'bass': 43, 'arp': [67, 71, 74, 77]},
    'Em': {'notes': [52, 55, 59, 62], 'bass': 40, 'arp': [64, 67, 71, 74]},
    'Am': {'notes': [57, 60, 64, 67], 'bass': 45, 'arp': [69, 72, 76, 79]},
    'C':  {'notes': [48, 52, 55, 59, 62], 'bass': 36, 'arp': [60, 64, 67, 71, 74]},
}

def chord_at(bar):
    if bar <= 19:
        return ['F', 'G', 'Em', 'Am'][bar % 4]
    if bar == 20:
        return 'F'
    if bar == 21:
        return 'G'
    return 'C'


def bt(bar, beat=0.0):
    return bar * BAR + beat * BEAT


# ---------------- 铺底 Pad ----------------
for bar in range(24):
    name = chord_at(bar)
    ch = CHORDS[name]
    dur = BAR if bar < 23 else 2.5
    g = 0.095
    if bar < 2:
        g = 0.11
    if bar >= 18 and bar < 21:
        g = 0.12
    if bar == 23:
        g = 0.13
    for m in ch['notes']:
        f = midi_freq(m)
        add(pad(f, dur), bt(bar), pan=-0.35, gain=g, wet=0.35)
        add(pad(f * 1.0015, dur), bt(bar), pan=0.35, gain=g * 0.9, wet=0.35)

# ---------------- 电钢琴和弦 ----------------
for bar in range(2, 23):
    ch = CHORDS[chord_at(bar)]
    notes = ch['notes']
    for beat, dur, vel in ((0.0, 1.15, 1.0), (1.5, 0.52, 0.62), (3.0, 0.82, 0.8)):
        if bar >= 18 and bar < 21 and beat == 1.5:
            continue
        g = 0.075 * vel
        for i, m in enumerate(notes):
            add(epiano(midi_freq(m + 12), dur), bt(bar, beat) + i * 0.004, pan=-0.28 + i * 0.16, gain=g, wet=0.3)

# ---------------- 贝斯 ----------------
for bar in range(2, 23):
    ch = CHORDS[chord_at(bar)]
    root = ch['bass']
    if bar < 6:
        pattern = [(0.0, 1.5, 0), (2.5, 1.0, 0)]
    elif bar < 18:
        pattern = [(0.0, 1.1, 0), (1.5, 0.42, 0), (2.5, 0.8, 0), (3.5, 0.38, 12)]
    else:
        pattern = [(0.0, 1.6, 0), (2.5, 0.9, 0)]
    for beat, dur, off in pattern:
        add(bass(midi_freq(root + off), dur * BEAT), bt(bar, beat), gain=0.34)

# ---------------- 琶音 Arp ----------------
for bar in range(24):
    ch = CHORDS[chord_at(bar)]
    tones = ch['arp']
    if bar < 2:
        steps = [(i * 0.5, i, 0.55) for i in range(8)]
        seq = [0, 1, 2, 3, 2, 1, 2, 3]
        step_len = 0.32
    elif bar < 6:
        steps = [(i * 0.5, i, 0.8) for i in range(8)]
        seq = [0, 1, 2, 3, 2, 1, 2, 3]
        step_len = 0.26
    elif bar < 23:
        steps = [(i * 0.25, i, 0.95) for i in range(16)]
        seq = [0, 1, 2, 3, 1, 2, 3, 1, 0, 1, 2, 3, 2, 1, 2, 3]
        step_len = 0.2
    else:
        steps = [(i * 0.5, i, 0.55) for i in range(6)]
        seq = [0, 1, 2, 3, 4, 3]
        step_len = 0.55
    for idx, (beat, si, vel) in enumerate(steps):
        note = tones[seq[si % len(seq)] % len(tones)] + (12 if si % 8 >= 4 and bar >= 6 else 0)
        g = 0.062 * vel
        pan = -0.5 if idx % 2 == 0 else 0.5
        if bar >= 18 and bar < 21:
            g *= 0.85
        sig = bell(midi_freq(note), dur=step_len * 2.4, bright=0.85)
        t0 = bt(bar, beat)
        add(sig, t0, pan=pan, gain=g, wet=0.42)
        if bar >= 6:
            add(sig, t0 + BEAT * 0.75, pan=-pan, gain=g * 0.26, wet=0.5)
            add(sig, t0 + BEAT * 1.5, pan=pan, gain=g * 0.09, wet=0.5)

# ---------------- 主旋律 ----------------
MEL_A = [
    [(0, 1, 76), (1, 0.5, 79), (1.5, 0.5, 81), (2, 1, 79), (3, 0.5, 76), (3.5, 0.5, 72)],
    [(0, 1, 74), (1, 0.5, 76), (1.5, 0.5, 74), (2, 1.5, 71), (3.5, 0.5, 67)],
    [(0, 1, 76), (1, 0.5, 79), (1.5, 0.5, 83), (2, 1, 81), (3, 1, 79)],
    [(0, 0.5, 76), (0.5, 0.5, 74), (1, 1, 72), (2, 1, 74), (3, 1, 76)],
]
MEL_B = [
    [(0, 1, 81), (1, 0.5, 79), (1.5, 0.5, 76), (2, 1, 79), (3, 1, 81)],
    [(0, 1, 83), (1, 0.5, 81), (1.5, 0.5, 79), (2, 1.5, 74), (3.5, 0.5, 79)],
    [(0, 0.5, 83), (0.5, 0.5, 81), (1, 1, 79), (2, 0.5, 76), (2.5, 0.5, 79), (3, 1, 83)],
    [(0, 1, 81), (1, 0.5, 79), (1.5, 0.5, 76), (2, 1, 74), (3, 1, 76)],
]
MEL_END = [
    [(0, 0.5, 81), (0.5, 0.5, 84), (1, 0.5, 81), (1.5, 0.5, 79), (2, 1, 76), (3, 1, 79)],
    [(0, 0.5, 74), (0.5, 0.5, 79), (1, 1, 83), (2, 0.5, 81), (2.5, 0.5, 79), (3, 0.5, 74), (3.5, 0.5, 76)],
    [(0, 1, 72), (1, 1, 76), (2, 1, 79), (3, 1, 84)],
]

def play_melody(bar, phrase, gain=0.13, octave=0):
    for beat, dur, m in phrase:
        f = midi_freq(m + octave)
        sig = lead(f, dur * BEAT * 0.92)
        sig2 = bell(f, dur * BEAT * 2.2, bright=0.7)
        t0 = bt(bar, beat)
        add(sig, t0, pan=-0.12, gain=gain, wet=0.38)
        add(sig2, t0, pan=0.15, gain=gain * 0.55, wet=0.45)
        add(sig, t0 + BEAT * 0.75, pan=0.45, gain=gain * 0.2, wet=0.5)

for i, bar in enumerate(range(10, 18)):
    phrase = MEL_A[i % 4] if i < 4 else MEL_B[i % 4]
    play_melody(bar, phrase, gain=0.115)
for i, bar in enumerate(range(18, 21)):
    phrase = MEL_A[i % 4]
    play_melody(bar, phrase, gain=0.085)
for i, bar in enumerate(range(21, 24)):
    play_melody(bar, MEL_END[i], gain=0.13)

# ---------------- 鼓组 ----------------
for bar in range(2, 23):
    t_bar = bt(bar)
    full = 10 <= bar < 18 or 21 <= bar <= 22
    light = 2 <= bar < 6 or 18 <= bar < 21
    mid = 6 <= bar < 10
    if full:
        kicks = [(0, 1.0), (1.5, 0.72), (2.5, 0.9), (3.5, 0.55) if bar >= 14 else (0, 0)]
        hats16 = True
        open_at = [1.5, 3.25]
    elif mid:
        kicks = [(0, 1.0), (2.0, 0.85), (2.75, 0.5)]
        hats16 = True
        open_at = [1.5]
    else:
        kicks = [(0, 0.95), (2.0, 0.75)]
        hats16 = False
        open_at = []
    for beat, vel in kicks:
        if vel > 0:
            add(kick(), bt(bar, beat), gain=0.5 * vel)
    # 拍手 / 军鼓
    clap_gain = 0.22 if full else (0.16 if mid else 0.11)
    for beat in (1.0, 3.0):
        add(clap(), bt(bar, beat), pan=0.05, gain=clap_gain, wet=0.22)
    # 踩镲
    steps = 16 if hats16 else 8
    for s in range(steps):
        beat = s * (4.0 / steps)
        acc = 1.0 if s % (4 if hats16 else 2) == 0 else (0.72 if s % 2 == 0 else 0.45)
        add(hat(), bt(bar, beat), pan=0.25 if s % 2 else -0.25, gain=0.055 * acc)
    for beat in open_at:
        add(hat(True), bt(bar, beat), pan=0.3, gain=0.055)
    # 沙锤
    for s in range(8):
        beat = s * 0.5
        if s % 2 == 1:
            add(shaker(), bt(bar, beat), pan=-0.3, gain=0.07 if full else 0.05)
    # 边击
    if light or full:
        add(rim(), bt(bar, 2.5 if full else 1.0), pan=0.2, gain=0.06)

# 段落过渡的镲片
for t0, g in ((bt(10), 0.12), (bt(14), 0.1), (bt(21), 0.1)):
    add(crash(), t0, pan=0.0, gain=g, wet=0.3)

# 最后一小节：轻收尾
add(kick(), bt(23, 0), gain=0.32)
add(bell(midi_freq(84), 2.4, bright=0.6), bt(23, 0), pan=0.2, gain=0.12, wet=0.6)
add(bell(midi_freq(79), 2.4, bright=0.6), bt(23, 1), pan=-0.2, gain=0.1, wet=0.6)
add(bell(midi_freq(88), 2.4, bright=0.6), bt(23, 2), pan=0.15, gain=0.09, wet=0.6)

# ---------------- 混响 ----------------
def make_ir(decay=2.1, seed=1):
    r = np.random.default_rng(seed)
    m = int(decay * SR)
    t = np.arange(m) / SR
    ir = r.standard_normal(m) * np.exp(-t * (6.2 / decay))
    ir = bandpass(ir, 180, 6500)
    ir[:int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))
    ir /= np.sqrt(np.sum(ir ** 2))
    return ir

def fft_convolve(sig, ir):
    n = len(sig) + len(ir) - 1
    nfft = 1 << (n - 1).bit_length()
    out = np.fft.irfft(np.fft.rfft(sig, nfft) * np.fft.rfft(ir, nfft), nfft)[:len(sig)]
    return out.astype(np.float32)

irL = make_ir(2.0, 11)
irR = make_ir(2.0, 23)
revL = fft_convolve(wetL, irL) * 0.55
revR = fft_convolve(wetR, irR) * 0.55

mixL = dryL + revL
mixR = dryR + revR

# 轻总线压缩感（软削波）+ 归一化
peak = max(np.max(np.abs(mixL)), np.max(np.abs(mixR)))
print('pre-normalize peak', round(float(peak), 3))
mixL = np.tanh(mixL / peak * 1.35) / np.tanh(1.35)
mixR = np.tanh(mixR / peak * 1.35) / np.tanh(1.35)

# 首尾淡入淡出
t_all = np.arange(N) / SR
fade_in = np.minimum(t_all / 0.6, 1.0)
fade_out = np.clip((DUR - t_all) / 2.8, 0, 1) ** 1.4
mixL *= fade_in * fade_out * 0.86
mixR *= fade_in * fade_out * 0.86

stereo = np.stack([mixL, mixR], axis=1)
pcm = np.clip(stereo * 32767, -32768, 32767).astype(np.int16)
out_path = os.path.join(os.path.dirname(__file__), 'audio', 'music.wav')
os.makedirs(os.path.dirname(out_path), exist_ok=True)
with wave.open(out_path, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())

rms = np.sqrt(np.mean(stereo.astype(np.float64) ** 2))
print(f'wrote {out_path}  dur={N/SR:.2f}s  peak={np.max(np.abs(stereo)):.3f}  rms={20*np.log10(rms):.1f} dBFS')
for a, b, name in ((0, 5, 'intro'), (5, 15, 'verseA'), (15, 25, 'verseB'), (25, 34, 'lift'), (34, 45, 'chorus'), (45, 51, 'bridge'), (51, 60, 'finale')):
    seg = stereo[int(a*SR):int(b*SR)]
    print(f'  {name:6s} rms={20*np.log10(np.sqrt(np.mean(seg.astype(np.float64)**2)) + 1e-9):6.1f} dBFS')