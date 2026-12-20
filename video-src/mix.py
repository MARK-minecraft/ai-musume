#!/usr/bin/env python3
"""混音：旁白按时间轴放置 + 配乐侧链闪避 + 音效 + 响度归一化 → audio/mix.wav"""
import os, subprocess, sys

base = os.path.dirname(os.path.abspath(__file__))
os.chdir(base)
audio = os.path.join(base, "audio")

# (文件名, 起始秒)
vo = [
    ("line1.wav", 0.55), ("line2.wav", 5.72), ("line3.wav", 15.85), ("line4.wav", 25.55),
    ("line5.wav", 34.25), ("line6.wav", 45.20), ("line7.wav", 51.80),
]

cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
for name, _ in vo:
    cmd += ["-i", os.path.join(audio, name)]
cmd += ["-i", os.path.join(audio, "music.wav")]
cmd += ["-i", os.path.join(audio, "sfx.wav")]

fc = []
for i, (_, t0) in enumerate(vo):
    ms = int(round(t0 * 1000))
    fc.append(f"[{i}:a]aresample=48000,adelay={ms}:all=1,aformat=channel_layouts=stereo[v{i+1}]")
n = len(vo)
fc.append("[" + "][".join(f"v{i+1}" for i in range(n)) + f"]amix=inputs={n}:normalize=0:duration=longest,"
          "highpass=f=70,acompressor=threshold=0.06:ratio=2.5:attack=6:release=140:makeup=1.6,"
          "apad=whole_dur=60,atrim=0:60,asplit=2[vo][vo_sc]")
fc.append(f"[{n}:a]aresample=48000,volume=0.40[musv]")
fc.append("[musv][vo_sc]sidechaincompress=threshold=0.045:ratio=3.5:attack=20:release=320:makeup=1.0[mus]")
fc.append(f"[{n+1}:a]volume=1.15[sfx1]")
fc.append("[vo][mus][sfx1]amix=inputs=3:normalize=0:duration=longest,"
          "loudnorm=I=-15:TP=-1.2:LRA=9,"
          "afade=t=in:st=0:d=0.25,afade=t=out:st=58.85:d=1.15,atrim=0:60[a]")

out = os.path.join(audio, "mix.wav")
cmd += ["-filter_complex", ";".join(fc), "-map", "[a]", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", out]
print("running ffmpeg mix ...")
subprocess.run(cmd, check=True)
print("wrote", out, os.path.getsize(out) // 1024, "KB")