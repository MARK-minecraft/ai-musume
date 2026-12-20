import { launch } from './cdp.mjs';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const times = process.argv.slice(2).map(Number).filter(x => !Number.isNaN(x));
const list = times.length ? times : [0.6, 2.6, 4.0, 5.7, 7.9, 9.9, 12.1, 14.0, 16.1, 18.0, 19.4, 21.1, 22.4, 23.8, 25.8, 27.7, 29.9, 31.2, 32.9, 34.6, 37.2, 39.4, 40.6, 41.3, 43.2, 45.3, 47.0, 48.1, 49.5, 51.7, 53.6, 55.3, 57.6, 59.4];
const outDir = resolve('previews');
mkdirSync(outDir, { recursive: true });
const url = 'file:///C:/Users/xb111/Music/ai-musume/video-src/scene.html';
const api = await launch({ port: 9351, width: 1920, height: 1080, scale: 1 });
try {
  await api.goto(url, 600);
  await api.eval('window.sceneReady');
  await new Promise(r => setTimeout(r, 600));
  for (const t of list) {
    await api.eval(`window.setTime(${t})`);
    await new Promise(r => setTimeout(r, 70));
    await api.screenshot(`${outDir}/t_${t.toFixed(2).padStart(5, '0')}.png`);
    console.log('shot', t);
  }
} finally {
  await api.close();
}