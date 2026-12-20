import asyncio, json, os, subprocess
import edge_tts

OUT = os.path.join(os.path.dirname(__file__), "audio")
VOICE = "zh-CN-XiaoyiNeural"
RATE = "+8%"
PITCH = "+2Hz"
LINES = [
    "把各家 AI 的少女形象，收进一本图鉴。",
    "这里收录了六位主流 AI 娘，十八套形象，按厂商、服装、画风自由筛选，还能一键随机抽卡。",
    "点开任意一套形象，性格设定、外貌锚点、品牌配色一目了然，完整提示词一键就能复制。",
    "提示词按身份层、形象层、画风层拼装，换了 JK、礼服，还是同一个人。",
    "想改设定，或者补一位新的 AI 娘？在站内投稿，审核台逐字段对比，点一下通过并发布，网站自动更新。",
    "纯静态、零依赖，还能安装到桌面，断网也能继续浏览。",
    "AI娘图鉴，一本持续生长的 AI 娘设定集，欢迎来收录你心中的 AI 娘。",
]

async def synth(i, text):
  for attempt in range(5):
   try:
    return await synth_once(i, text)
   except Exception as e:
    print(f'retry {i+1} attempt {attempt+1}: {e}')
    await asyncio.sleep(2 + attempt * 2)
  raise RuntimeError('tts failed')

async def synth_once(i, text):
    mp3 = os.path.join(OUT, f"line{i+1}.mp3")
    comm = edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH)
    await comm.save(mp3)
    wav = os.path.join(OUT, f"line{i+1}.wav")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", mp3, "-ar", "48000", "-ac", "1", wav], check=True)
    d = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav]).decode().strip()
    return float(d)

async def main():
    meta = []
    total = 0.0
    for i, text in enumerate(LINES):
        d = await synth(i, text)
        total += d
        meta.append({"idx": i + 1, "text": text, "duration": round(d, 3)})
        print(f"L{i+1}: {d:.2f}s  ({len(text)} chars)")
    print(f"TOTAL VO: {total:.2f}s")
    with open(os.path.join(OUT, "vo_meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)

asyncio.run(main())

