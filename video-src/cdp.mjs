/** 极简 CDP 客户端：启动无头 Edge，提供截图与逐帧渲染能力 */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

export async function launch({ port = 9333, width = 1920, height = 1080, scale = 1 } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'edge-cdp-'));
  const proc = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--disable-extensions', '--disable-background-networking', '--mute-audio',
    '--allow-file-access-from-files',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    'about:blank'
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find(t => t.type === 'page');
      if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 250));
  }
  if (!wsUrl) throw new Error('无法连接 Edge CDP');

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method && listeners.has(msg.method)) {
      for (const fn of listeners.get(msg.method)) fn(msg.params);
    }
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const waitEvent = (method, timeout = 30000) => new Promise((resolve, reject) => {
    const arr = listeners.get(method) || [];
    const timer = setTimeout(() => reject(new Error('timeout waiting ' + method)), timeout);
    const fn = (p) => { clearTimeout(timer); listeners.set(method, arr.filter(x => x !== fn)); resolve(p); };
    arr.push(fn); listeners.set(method, arr);
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });

  const api = {
    send,
    async goto(url, waitMs = 1500) {
      const loaded = waitEvent('Page.loadEventFired', 20000).catch(() => null);
      await send('Page.navigate', { url });
      await loaded;
      await new Promise(r => setTimeout(r, waitMs));
    },
    async eval(expression, awaitPromise = true) {
      const res = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
      if (res.exceptionDetails) throw new Error('JS error: ' + JSON.stringify(res.exceptionDetails.exception?.description || res.exceptionDetails.text));
      return res.result?.value;
    },
    async screenshot(file) {
      const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      writeFileSync(file, Buffer.from(res.data, 'base64'));
    },
    async close() {
      try { await send('Browser.close'); } catch { /* ignore */ }
      try { ws.close(); } catch { /* ignore */ }
      try { proc.kill(); } catch { /* ignore */ }
    }
  };
  return api;
}