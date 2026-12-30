// Drives a real Chrome over the DevTools protocol, without dependencies. CHROME_PATH overrides the lookup.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url);

export function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const fixed = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].find((p) => existsSync(p));
  if (fixed) return fixed;
  return ['google-chrome', 'chromium', 'chromium-browser'].find((c) => !spawnSync(c, ['--version']).error) || null;
}

/** Static server for the repo; `/` is an empty page, `/api/*` answers from `api` (path -> handler(req, body)). */
async function serve(api) {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    try {
      if (path.startsWith('/api/')) {
        let body = '';
        for await (const c of req) body += c;
        const [status, data] = api.handler(req.method, path, body);
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(status === 204 ? undefined : JSON.stringify(data));
        return;
      }
      const data = path === '/' ? '<!doctype html><html lang="en"><body></body></html>' : await readFile(new URL('.' + path, ROOT));
      res.writeHead(200, { 'content-type': path.endsWith('.js') ? 'text/javascript' : 'text/html' });
      res.end(data);
    } catch (e) {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
}

export async function launch(chrome) {
  const api = { handler: () => [404, {}] };
  const server = await serve(api);
  const profile = mkdtempSync(join(tmpdir(), 'dayrhythm-'));
  const proc = spawn(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error('Chrome did not start:\n' + log)), 20000);
    proc.stderr.on('data', (d) => {
      log += d;
      const m = /listening on (ws:\S+)/.exec(log);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('error', reject);
    proc.on('exit', () => reject(new Error('Chrome exited:\n' + log)));
  });
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener('open', r));
  let seq = 0;
  const calls = new Map();
  const waiters = [];
  ws.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const c = calls.get(m.id);
      calls.delete(m.id);
      if (m.error) c.reject(new Error(m.error.message)); else c.resolve(m.result);
    } else for (const w of waiters.filter((x) => x.sessionId === m.sessionId && x.method === m.method)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(); }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    calls.set(++seq, { resolve, reject });
    ws.send(JSON.stringify({ id: seq, method, params, sessionId }));
  });

  /** Fresh tab with the library loaded from `lib` ('/src/index.js' or a dist bundle). */
  async function open(lib) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cmd = (method, params) => send(method, params, sessionId);
    await cmd('Page.enable');
    await cmd('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
    const loaded = new Promise((resolve) => waiters.push({ sessionId, method: 'Page.loadEventFired', resolve }));
    await cmd('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    await loaded;
    /** Runs `fn` in the page and returns its (JSON) result; an error in the page rejects. */
    const run = async (fn, ...args) => {
      const r = await cmd('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await run(async (src) => {
      if (src.endsWith('.min.js') && !src.includes('.esm.')) {
        const s = document.createElement('script');
        s.src = src;
        await new Promise((ok, ko) => { s.onload = ok; s.onerror = ko; document.head.append(s); });
      } else await import(src);
      /** Two frames: past the element's microtask renders and its per-frame drag updates. */
      window.settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      window.$ = (sel) => window.el.shadowRoot.querySelector(sel);
      window.$$ = (sel) => [...window.el.shadowRoot.querySelectorAll(sel)];
      window.times = (slots) => slots.map((s) => s.time).join(' ');
      window.mount = async (config, value, setup) => {
        const e = document.createElement('day-rhythm');
        window.el = e;
        window.log = [];
        for (const t of ['change', 'input', 'error', 'slotinvalid', 'slotopen', 'slotclose', 'dayview', 'dayselect', 'daydelete']) {
          e.addEventListener(t, (ev) => window.log.push({ type: t, detail: ev.detail, reason: ev.detail && ev.detail.error && ev.detail.error.message }));
        }
        e.config = { credits: false, locale: 'en', ...config };
        if (value !== undefined) e.value = value;
        if (setup) setup(e);
        document.body.replaceChildren(e);
        await window.settle();
        return e;
      };
      window.events = (type) => window.log.filter((x) => x.type === type);
    }, lib);
    const mouse = (type, x, y) => cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    const settle = () => run(() => window.settle());
    return {
      run,
      settle,
      center: (sel) => run((s) => { const r = window.$(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel),
      down: (p) => mouse('mousePressed', p.x, p.y),
      move: async (p) => { await mouse('mouseMoved', p.x, p.y); await settle(); },
      up: async (p) => { await mouse('mouseReleased', p.x, p.y); await settle(); },
      key: async (key, modifiers = 0) => {
        const codes = { Enter: 13, Escape: 27, Home: 36, End: 35, ArrowLeft: 37, ArrowRight: 39 };
        for (const type of ['keyDown', 'keyUp']) await cmd('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: codes[key], modifiers });
        await settle();
      },
      type: (text) => cmd('Input.insertText', { text }),
      api: (handler) => { api.handler = handler; },
      close: () => send('Target.closeTarget', { targetId }),
    };
  }

  async function close() {
    const gone = new Promise((r) => proc.once('exit', r));
    await send('Browser.close').catch(() => {});
    await gone;
    ws.close();
    server.closeAllConnections();
    server.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
  return { open, close };
}
