#!/usr/bin/env python3
"""视频转场与交互音效（与画面时间轴对齐）"""
import os, wave
import numpy as np

SR = 48000
DUR = 60.0
N = int(SR * DUR)
L = np.zeros(N, dtype=np.float32)
R = np.zeros(N, dtype=np.float32)
rng = np.random.default_rng(42)


def add(sig, t0, gain=1.0, pan=0.0):
    i0 = int(t0 * SR)
    n = min(len(sig), N - i0)
    if n <= 0:
        return
    s = sig[:n].astype(np.float32) * gain
    L[i0:i0 + n] += s * np.sqrt((1 - pan) / 2)
    R[i0:i0 + n] += s * np.sqrt((1 + pan) / 2)


def bandpass(sig, lo, hi):
    spec = np.fft.rfft(sig)
    freqs = np.fft.rfftfreq(len(sig), 1 / SR)
    return np.fft.irfft(spec * ((freqs >= lo) & (freqs <= hi)), n=len(sig))


def whoosh(dur=0.62):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    # 分段带通混合：低频噪声 + 高频噪声，包络先升后降
    lo = bandpass(x, 180, 900)
    hi = bandpass(rng.standard_normal(n), 1200, 6000)
    prog = np.sin(np.pi * t / dur) ** 2
    env = np.sin(np.pi * t / dur) ** 2.2
    return (lo * (1 - prog) * 0.8 + hi * prog) * env


def click():
    dur = 0.06
    t = np.arange(int(dur * SR)) / SR
    return (np.sin(2 * np.pi * 1450 * t) * 0.6 + np.sin(2 * np.pi * 2600 * t) * 0.35) * np.exp(-t * 110)


def ding():
    dur = 1.4
    t = np.arange(int(dur * SR)) / SR
    a = np.sin(2 * np.pi * 1046.5 * t) * np.exp(-t * 4.5)
    b = np.where(t > 0.11, np.sin(2 * np.pi * 1568 * (t - 0.11)) * np.exp(-(t - 0.11) * 4.2), 0)
    c = np.sin(2 * np.pi * 523.25 * t) * np.exp(-t * 5.5) * 0.35
    return (a * 0.7 + b * 0.55 + c) * np.minimum(t / 0.004, 1.0)


def pop():
    dur = 0.16
    t = np.arange(int(dur * SR)) / SR
    f = 520 + 380 * np.exp(-t * 45)
    phase = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(phase) * np.exp(-t * 32)


# 转场 whoosh
for t0 in (5.2, 15.4, 25.1, 33.8, 44.8, 51.1):
    add(whoosh(), t0 - 0.34, gain=0.11, pan=0.0)

# S3：点击“复制”按钮 + toast
add(click(), 22.06, gain=0.15, pan=0.18)
add(pop(), 22.18, gain=0.10, pan=0.18)

# S5：审核台点击“通过并发布” + 成功提示
add(click(), 40.92, gain=0.22, pan=0.1)
add(ding(), 41.06, gain=0.16, pan=0.0)

# S6：安装应用按钮点击 + 已安装 / 离线就绪
add(click(), 47.68, gain=0.16, pan=0.12)
add(pop(), 47.82, gain=0.12, pan=0.12)
add(pop(), 48.72, gain=0.08, pan=-0.15)

# S1：品牌标题落定轻铃声
add(ding(), 0.85, gain=0.055, pan=0.0)

stereo = np.stack([L, R], axis=1)
pcm = np.clip(stereo * 32767, -32768, 32767).astype(np.int16)
out_path = os.path.join(os.path.dirname(__file__), 'audio', 'sfx.wav')
with wave.open(out_path, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print('wrote', out_path, 'peak', float(np.max(np.abs(stereo))))