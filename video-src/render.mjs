/** 逐帧渲染 scene.html：node render.mjs --start 0 --end 1800 --port 9360 --out frames */
import { launch } from './cdp.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const fps = 30;
const start = Number(arg('start', 0));
const end = Number(arg('end', 1800));
const port = Number(arg('port', 9360));
const outDir = resolve(arg('out', 'frames'));
mkdirSync(outDir, { recursive: true });

const api = await launch({ port, width: 1920, height: 1080, scale: 1 });
try {
  await api.goto('file:///C:/Users/xb111/Music/ai-musume/video-src/scene.html', 500);
  await api.eval('window.sceneReady');
  await new Promise(r => setTimeout(r, 400));
  const t0 = Date.now();
  for (let f = start; f < end; f++) {
    const t = f / fps;
    await api.eval(`window.setTime(${t})`);
    const res = await api.send('Page.captureScreenshot', {
      format: 'jpeg', quality: 95, optimizeForSpeed: true, fromSurface: true
    });
    writeFileSync(join(outDir, `f_${String(f).padStart(4, '0')}.jpg`), Buffer.from(res.data, 'base64'));
    if ((f - start) % 100 === 0) {
      console.log(`[${start}-${end}] frame ${f} t=${t.toFixed(2)} elapsed=${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
  }
  console.log(`[${start}-${end}] DONE in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
} finally {
  await api.close();
}