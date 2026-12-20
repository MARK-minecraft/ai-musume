import { launch } from './cdp.mjs';

const api = await launch({ port: 9341, width: 1600, height: 1000, scale: 2 });
try {
  await api.goto('http://127.0.0.1:5173/#/claude/jk');
  await api.eval(`new Promise(r => { const ok = () => document.querySelector('#detail')?.open ? r(true) : setTimeout(ok, 100); ok(); })`);
  await new Promise(r => setTimeout(r, 900));
  await api.screenshot('C:/Users/xb111/Music/ai-musume/video-src/shots/detail.png');
  console.log('detail captured');
} finally {
  await api.close();
}