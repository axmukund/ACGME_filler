// Minimal Chrome DevTools Protocol harness (no npm dependencies): serves the saved ADS page,
// launches Chrome for Testing with a test copy of the extension, and exposes helpers.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), cp = require('child_process'), crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const SITE = path.join(ROOT, 'site_download');
const PAGE = path.join(SITE, 'ACGME ADS Form.html');
const FILES = path.join(SITE, 'ACGME ADS Form_files');

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = path.join(os.homedir(), '.cache', 'puppeteer', 'chrome');
  const v = fs.readdirSync(base).sort().pop();
  return path.join(base, v, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing');
}

// ---- local server that plays apps.acgme.org --------------------------------
function serve() {
  const hits = { posts: 0, postUrls: [], other: [] };
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (req.method === 'POST') { hits.posts++; hits.postUrls.push(u); res.writeHead(200); return res.end('submitted'); }
    if (u.startsWith('/ads/CaseLogs/CaseEntry/Add') || u === '/page') {
      let html = fs.readFileSync(PAGE, 'utf8');
      // The saved page carries select2 state from the browser session it was saved in (stale
      // data-select2-id values and duplicate widgets). The live site serves none of that.
      html = html.replace('<head>', () => '<head><script>document.addEventListener("DOMContentLoaded",()=>{document.querySelectorAll(".select2-container").forEach(e=>e.remove());document.querySelectorAll("[data-select2-id]").forEach(e=>e.removeAttribute("data-select2-id"));document.querySelectorAll("select.select2-hidden-accessible").forEach(e=>{e.classList.remove("select2-hidden-accessible");e.removeAttribute("aria-hidden");e.removeAttribute("tabindex")})})</script>');
      // Count every submit attempt (and block it) so tests can prove nothing is ever submitted.
      html = html.replace('</body>', () => '<script>window.__submits=0;document.addEventListener("submit",e=>{window.__submits++;e.preventDefault()},true)</script></body>');
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(html);
    }
    const i = u.indexOf('ACGME ADS Form_files/');
    if (i >= 0) {
      const f = path.join(FILES, u.slice(i + 'ACGME ADS Form_files/'.length));
      if (fs.existsSync(f) && fs.statSync(f).isFile()) {
        const ext = path.extname(f);
        res.writeHead(200, { 'content-type': ext === '.css' ? 'text/css' : ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : 'application/javascript' });
        return res.end(fs.readFileSync(f));
      }
    }
    hits.other.push(u);
    res.writeHead(404); res.end();
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, port: server.address().port, hits })));
}

// ---- test copy of the extension -------------------------------------------
// Identical code, except it targets the local server instead of apps.acgme.org and can
// be pointed at a tab with ?tab=<id> (a popup opened as a normal tab has no "active tab").
function buildExtension(port, outDir) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of ['popup.html', 'popup.css', 'popup.js', 'parser.js']) fs.copyFileSync(path.join(ROOT, f), path.join(outDir, f));
  const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const der = publicKey.export({ type: 'spki', format: 'der' });
  const id = [...crypto.createHash('sha256').update(der).digest('hex').slice(0, 32)].map(c => String.fromCharCode(97 + parseInt(c, 16))).join('');
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  m.key = der.toString('base64');
  m.host_permissions = [`http://127.0.0.1:${port}/*`];
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(m));
  let js = fs.readFileSync(path.join(outDir, 'popup.js'), 'utf8');
  const a = "const ADS_URL = /^https:\\/\\/apps\\.acgme\\.org\\/ads\\/CaseLogs\\/CaseEntry\\//;";
  const b = "const getTab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0];";
  if (!js.includes(a) || !js.includes(b)) throw new Error('popup.js environment lines changed; update test/e2e/cdp.js');
  js = js.replace(a, () => `const ADS_URL = /^http:\\/\\/127\\.0\\.0\\.1:${port}\\/ads\\/CaseLogs\\/CaseEntry\\//;`)
    .replace(b, () => `const getTab = async () => { const q = new URLSearchParams(location.search).get('tab'); return q ? chrome.tabs.get(+q) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0]; };`);
  fs.writeFileSync(path.join(outDir, 'popup.js'), js);
  return { id, manifest: m };
}

// ---- CDP client ------------------------------------------------------------
class Browser {
  constructor(ws) { this.ws = ws; this.n = 0; this.pending = new Map(); this.listeners = []; ws.onmessage = e => this.onMsg(JSON.parse(e.data)); }
  onMsg(m) {
    if (m.id && this.pending.has(m.id)) { const { res, rej } = this.pending.get(m.id); this.pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    else this.listeners.forEach(l => l(m));
  }
  send(method, params = {}, sessionId) {
    const id = ++this.n;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((res, rej) => this.pending.set(id, { res, rej }));
  }
  on(f) { this.listeners.push(f); }
}

async function launch({ extDir, devPort = 9333 } = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'acgme-chrome-'));
  const proc = cp.spawn(findChrome(), [
    '--headless=new', `--remote-debugging-port=${devPort}`, `--user-data-dir=${profile}`,
    `--load-extension=${extDir}`, `--disable-extensions-except=${extDir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--force-device-scale-factor=1', 'about:blank',
  ], { stdio: 'ignore' });
  let info;
  for (let i = 0; i < 100; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${devPort}/json/version`)).json(); break; } catch { await new Promise(r => setTimeout(r, 150)); }
  }
  if (!info) { proc.kill(); throw new Error('Chrome did not start'); }
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const br = new Browser(ws);

  const api = {
    br, proc, profile,
    async newPage(url, vp, opts = {}) {
      const { targetId } = await br.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await br.send('Target.attachToTarget', { targetId, flatten: true });
      const page = {
        targetId, sessionId,
        send: (m, p) => br.send(m, p, sessionId),
        async eval(expr) {
          const r = await br.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
          return r.result.value;
        },
        async focus(selector) { await page.eval(`document.querySelector(${JSON.stringify(selector)}).focus()`); },
        async key(key, { ctrl = false, meta = false } = {}) {
          const mod = (ctrl ? 2 : 0) | (meta ? 4 : 0);
          const special = { Enter: 13, Tab: 9, Escape: 27 };
          const base = { key, code: special[key] ? key : 'Key' + key.toUpperCase(), windowsVirtualKeyCode: special[key] || key.charCodeAt(0), modifiers: mod };
          await br.send('Input.dispatchKeyEvent', { type: 'keyDown', ...(mod || key === 'Tab' || key === 'Escape' ? {} : { text: key === 'Enter' ? '\r' : key }), ...base }, sessionId);
          await br.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }, sessionId);
        },
        async type(text) { await br.send('Input.insertText', { text }, sessionId); },
        async clear(selector) { await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value='';e.dispatchEvent(new Event('input',{bubbles:true}))})()`); },
        async click(selector) {
          const r = await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
          if (!r) throw new Error('no element ' + selector);
          for (const type of ['mousePressed', 'mouseReleased']) await br.send('Input.dispatchMouseEvent', { type, x: r[0], y: r[1], button: 'left', clickCount: 1 }, sessionId);
        },
        async shot(file, clip) {
          const { data } = await br.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }, sessionId);
          fs.writeFileSync(file, Buffer.from(data, 'base64'));
        },
        async waitFor(expr, ms = 8000) {
          const t = Date.now();
          while (Date.now() - t < ms) { try { if (await page.eval(expr)) return true; } catch {} await new Promise(r => setTimeout(r, 60)); }
          throw new Error('timeout waiting for: ' + expr);
        },
        close: () => br.send('Target.closeTarget', { targetId }),
      };
      await page.send('Page.enable'); await page.send('Runtime.enable');
      if (opts.clock) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const R = Date, fixed = new R(${opts.clock}).getTime(); class D extends R { constructor(...a) { a.length ? super(...a) : super(fixed); } static now() { return fixed; } } window.Date = D; })()` });
      if (vp) await page.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: false });
      await page.send('Page.navigate', { url });
      await page.waitFor('document.readyState === "complete"', 20000);
      return page;
    },
    async quit() { try { await br.send('Browser.close'); } catch {} proc.kill(); fs.rmSync(profile, { recursive: true, force: true }); },
  };
  return api;
}

module.exports = { serve, buildExtension, launch, ROOT };
