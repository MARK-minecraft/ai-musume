# 介绍视频源码（60 秒 · 1920×1080 · 30fps）

成片：[`docs/ai-musume-intro.mp4`](../docs/ai-musume-intro.mp4)

整支视频完全可编程复现：真实网站截图 + HTML/CSS/JS 时间轴动画 + Edge 无头 CDP 逐帧渲染 + ffmpeg 合成，旁白为 edge-tts，配乐由 numpy 合成，音效由 numpy 合成。

## 时间轴

| 时间 | 场景 | 内容 |
| --- | --- | --- |
| 0.0–5.2s | S1 Hook | 把各家 AI 的少女形象收进一本图鉴 |
| 5.2–15.4s | S2 收录与浏览 | 6 位 AI 娘 / 18 套形象 / 4 种画风，筛选与随机抽卡 |
| 15.4–25.1s | S3 设定与详情 | 性格设定、外貌锚点、品牌配色、提示词一键复制 |
| 25.1–33.8s | S4 提示词分层 | 身份层 + 形象层 + 画风层，换装还是同一个人 |
| 33.8–44.8s | S5 社区协作 | 投稿表单、审核台 diff、点一下通过并发布、Actions 自动更新 |
| 44.8–51.1s | S6 离线可用 | 纯静态、零依赖、PWA 安装、深色主题 |
| 51.1–60.0s | S7 Outro | 品牌落版与网址 |

## 文件

- `scene.html`：全部场景与 `window.setTime(t)` 确定性时间轴，浏览器直接打开可拖动调试（控制台调用 `setTime(秒)`）。
- `make_vo.py` / `make_music.py` / `make_sfx.py` / `mix.py`：旁白、原创配乐、音效、混音。
- `cdp.mjs` / `preview.mjs` / `render.mjs`：Edge 无头 CDP 截图、预览关键帧、逐帧渲染。
- `crop_shots.py`：从 2x 截图中裁出弹窗与审核卡片。
- `shots/`、`audio/`、`frames/`、`previews/` 为生成物，已忽略。

## 重新生成

```powershell
# 1. 依赖：pip install edge-tts numpy Pillow；本机需安装 Edge 与 ffmpeg
# 2. 本地预览站点点亮 5173 端口后，截取 shots/*.png（见上方截图为 1600 宽 @2x），再裁切：
python crop_shots.py
# 3. 音频
python make_vo.py
python make_music.py
python make_sfx.py
python mix.py
# 4. 逐帧渲染（1800 帧，约 3 分钟）
node render.mjs --start 0 --end 1800 --port 9361 --out frames
# 5. 合成成片
ffmpeg -y -framerate 30 -i frames/f_%04d.jpg -i audio/mix.wav `
  -vf "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p" `
  -c:v libx264 -preset slow -crf 17 -profile:v high -level 4.1 `
  -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 `
  -c:a aac -b:a 192k -ar 48000 -t 60 -movflags +faststart ../docs/ai-musume-intro.mp4
```