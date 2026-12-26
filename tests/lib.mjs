import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mockScript } from './iu-mock.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ORIGINAL = 'cf9375d'; // the author's version before the Arena work: the reference for all comparisons
export const DESKTOP = { width: 1280, height: 720 }, PHONE = { width: 390, height: 844 };
export const out = path.join(root, 'test-results'); fs.mkdirSync(out, { recursive: true });
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const ok = (v, what) => { if (!v) throw Error(what); };
export async function until(f, ms, what) { const end = Date.now() + ms; for (; ;) { let v; try { v = await f(); } catch (e) { if (Date.now() > end) throw e; } if (v) return v; if (Date.now() > end) throw Error('Timed out: ' + (typeof what === 'function' ? what() : what)); await sleep(150); } }

// the exact Arena files put into one HTML string, as the platform does
export function arenaHtml(extra = '') {
  const dir = path.join(root, 'arena'), html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:">`;
  return html.replace('<head>', () => '<head>' + csp + (extra ? `<script>${extra}</script>` : ''))
    .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => '<script>' + fs.readFileSync(path.join(dir, f), 'utf8').replace(/<\/script/gi, '<\\/script') + '</script>');
}
// http server: /original/ = the author's commit, / = this working copy (so /arena/ is the Arena package)
export async function serve() {
  const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    try { const body = p.startsWith('/original/') ? execFileSync('git', ['show', `${ORIGINAL}:${p.slice(10)}`], { cwd: root, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }) : fs.readFileSync(path.join(root, path.normalize(p)));
      r.writeHead(200, { 'content-type': type[path.extname(p)] || 'application/octet-stream' }); r.end(body); } catch (e) { r.writeHead(404); r.end(); } });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() };
}
export function watch(page, issues) { page.on('pageerror', e => issues.push('pageerror ' + e.message)); page.on('console', m => { if (m.type() === 'error') issues.push('console ' + m.text()); }); page.on('dialog', d => { issues.push('dialog'); d.dismiss().catch(() => { }); }); }

// open the Arena package in a sandboxed frame with the imitation of IU
export async function openArena(browser, hub, player, touch = false) {
  const viewport = touch ? PHONE : DESKTOP, ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' }), page = await ctx.newPage(), issues = []; page.setDefaultTimeout(90000);
  watch(page, issues); await ctx.route('**/*', r => { issues.push('external ' + r.request().url().slice(0, 80)); return r.abort(); });
  const w = hub.window(player); await page.exposeBinding('__iuCall', async (_, op, a) => { await hub.call(w, op, a); });
  await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><iframe sandbox="allow-scripts allow-pointer-lock" style="border:0;width:100vw;height:100vh;display:block"></iframe>');
  const [f] = await Promise.all([page.waitForEvent('framenavigated', { predicate: x => x.url() === 'about:srcdoc' }), page.locator('iframe').evaluate((f, code) => { f.srcdoc = code; }, arenaHtml(mockScript(hub.saves.get(player).data, { game: 'g', player })))]);
  w.frame = f; await f.waitForLoadState(); await f.evaluate(() => IUArenaTest.state());
  return { page, f, w, issues, touch, press: sel => touch ? f.locator(sel).tap() : f.locator(sel).click(), close: async () => { hub.close(w); await ctx.close(); } };
}

// Look inside a running game without changing it: Chromium's debugger protocol reads the variables of the game's own functions.
export async function peek(target, names, fn) {
  const page = target.page ? target.page() : target, ctx = page.context(); let cdp;
  try { cdp = await ctx.newCDPSession(target); } catch (e) { cdp = await ctx.newCDPSession(page); }
  try {
    let contextId; // a frame inside the page: find its own context
    if (target.page) { const all = []; cdp.on('Runtime.executionContextCreated', e => all.push(e.context)); await cdp.send('Runtime.enable'); await sleep(30);
      for (const c of all) if (c.auxData?.isDefault && (await cdp.send('Runtime.evaluate', { contextId: c.id, expression: `!!document.getElementById('playBtn')` })).result.value) contextId = c.id; }
    const own = `(${fn})({${names.join(',')}})`, direct = await cdp.send('Runtime.evaluate', { expression: own, returnByValue: true, contextId });
    if (!direct.exceptionDetails) return direct.result.value; // the original: plain page variables
    await cdp.send('Debugger.enable'); const btn = await cdp.send('Runtime.evaluate', { expression: `document.getElementById('playBtn').onclick`, contextId });
    const { internalProperties } = await cdp.send('Runtime.getProperties', { objectId: btn.result.objectId, ownProperties: true });
    const scopes = await cdp.send('Runtime.getProperties', { objectId: internalProperties.find(p => p.name === '[[Scopes]]').value.objectId, ownProperties: true });
    const found = {}; for (const sc of scopes.result) if (sc.value && sc.value.objectId && /^\d+$/.test(sc.name)) for (const v of (await cdp.send('Runtime.getProperties', { objectId: sc.value.objectId, ownProperties: true })).result) if (names.includes(v.name) && !(v.name in found) && v.value) found[v.name] = v.value;
    for (const n of names) if (!found[n]) throw Error('peek: no variable ' + n);
    const r = await cdp.send('Runtime.callFunctionOn', { objectId: btn.result.objectId, returnByValue: true, functionDeclaration: `function(...a){const v={};${JSON.stringify(names)}.forEach((n,i)=>v[n]=a[i]);return (${fn})(v)}`,
      arguments: names.map(n => found[n].objectId ? { objectId: found[n].objectId } : { value: found[n].value }) });
    if (r.exceptionDetails) throw Error('peek: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value;
  } finally { await cdp.detach().catch(() => { }); }
}

// a save made the way the game itself writes it — used to start the same episode in several versions
export const save = (o = {}) => JSON.stringify(Object.assign({ v: 1, seed: 424242, day: 1, tod: .1, coins: 5000, kills: 3, merges: 2, baseMax: 100, bed: { x: 0, y: 30, z: 0 },
  inv: [{ t: { sword: 2, fire: 1 }, p: 30, r: 2 }, { t: { bow: 1 }, p: 7, r: 1 }, { t: { potion: 1 }, p: 2, r: 1 }, { t: { stick: 1 }, p: 4, r: 1 }, { t: { rock: 1 }, p: 5, r: 1 }], armor: {}, sel: 0, disc: [], book: false, digs: [], opened: [], lairs: [], realms: [0, 0], hellEnt: null, time: 1 }, o));

export async function checkLaunch(browser, html, touch) { // from the IU guide, unchanged
  const viewport = touch ? {width:390,height:844} : {width:1280,height:720}
  const ctx = await browser.newContext({viewport, hasTouch:touch, isMobile:touch, offline:true, serviceWorkers:'block'})
  try {
    const page = await ctx.newPage(), issues = []
    page.setDefaultTimeout(5000)
    page.on('pageerror', e => issues.push(e.name))
    page.on('dialog', d => { issues.push('dialog'); d.dismiss().catch(()=>{}) })
    await ctx.route('**/*', route => { issues.push('external'); return route.abort() })
    await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><iframe sandbox="allow-scripts allow-pointer-lock" style="border:0;width:100vw;height:100vh"></iframe>')
    const [f] = await Promise.all([
      page.waitForEvent('framenavigated', {predicate: frame => frame.url()==='about:srcdoc'}),
      page.locator('iframe').evaluate((f, code) => { f.srcdoc = code }, html)
    ])
    await f.waitForLoadState()
    const state = () => f.evaluate(async () => {
      const value = await globalThis.IUArenaTest.state()
      if (!['string','number','boolean'].includes(typeof value)) throw Error('state')
      return String(value).slice(0,512)
    })
    const before = await state()
    const start = f.locator('[data-iu-start]').first()
    const r = await start.count() ? await start.boundingBox() : null
    const x = r ? r.x+r.width/2 : viewport.width/2
    const y = r ? r.y+r.height/2 : viewport.height/2
    if (touch) await page.touchscreen.tap(x,y)
    else { await page.mouse.click(x,y); await page.keyboard.press('ArrowRight') }
    await page.waitForTimeout(700)
    if (before === await state()) issues.push('input')
    if (await f.evaluate(() => document.documentElement.scrollWidth > innerWidth+5)) issues.push('width')
    if (issues.length) throw Error(viewport.width+' '+issues.join(', '))
  } finally { await ctx.close() }
}
export async function checkParity(original, arena) { // from the IU task, unchanged
  async function inspect(page) {
    const controls = await page.evaluate(() => Array.from(
      document.querySelectorAll('button,select,[role="button"]')
    ).filter(e => e.checkVisibility({visibilityProperty:true,opacityProperty:true}))
      .map(e => (e.id || e.getAttribute('aria-label') || e.innerText.trim()) +
        (e.options ? '/' + e.options.length : '') + (e.disabled ? '/disabled' : '')));
    // Observe live contexts without calling getContext() or changing the game.
    const cdp = await page.context().newCDPSession(page);
    const gl = [];
    try {
      for (const type of ['WebGLRenderingContext','WebGL2RenderingContext']) {
        const {result} = await cdp.send('Runtime.evaluate',{expression:'window.'+type+'?.prototype'});
        if (!result.objectId) continue;
        const {objects} = await cdp.send('Runtime.queryObjects',{prototypeObjectId:result.objectId});
        const list = await cdp.send('Runtime.callFunctionOn',{
          objectId:objects.objectId,returnByValue:true,
          functionDeclaration:'function(){return this.filter(g => !g.isContextLost() && g.canvas?.isConnected && g.canvas.checkVisibility({visibilityProperty:true,opacityProperty:true})).map(g => g.canvas.id || "canvas")}'
        });
        if (list.exceptionDetails) throw Error('Cannot inspect WebGL');
        gl.push(...list.result.value.map(id => type + '/' + id));
      }
    } finally { await cdp.detach(); }
    return [...gl,...controls];
  }
  const expected = await inspect(original), actual = await inspect(arena);
  if (!expected.length) throw Error('Add checks for this scene');
  const missing = expected.filter(key => {
    const i = actual.indexOf(key);
    if (i < 0) return true;
    actual.splice(i,1);
    return false;
  });
  if (missing.length) throw Error('Compare with original: ' + missing.join(', '));
}

// Hardware graphics when there are any: the game's picture is never simplified for tests, and software WebGL needs ~3 s per frame.
export async function launch(chromium, quiet) {
  const hw = process.platform === 'win32' ? ['--use-angle=d3d11'] : [], b = await chromium.launch({ args: [...hw, '--enable-gpu', '--ignore-gpu-blocklist'] });
  const srv = await serve(), p = await (await b.newContext({ viewport: DESKTOP })).newPage(); await p.goto(srv.url + '/arena/', { timeout: 90000 }); await p.evaluate(() => IUArenaTest.state()); await sleep(4000); // warm up the graphics process
  const gpu = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); }); await p.context().close(); srv.close();
  if (!quiet) console.log('graphics:', gpu); return b;
}

// a lava pool of the test world
export async function lava(browser) { const hub = new (await import('./iu-mock.mjs')).Hub(); hub.saves.set('m', { rev: 1, data: { 'progress.v1': save({ bed: { x: 0, y: 40, z: 0 } }) } }); const m = await openArena(browser, hub, 'm'); try { return await peek(m.f, ['lavaPools'], v => { const l = v.lavaPools[0]; /* a shallow one in the lava cavern */ return { x: l.x, y: l.y, z: l.z }; }); } finally { await m.close(); } }
// two ordinary pages (not frames): the author's version with localStorage, and the Arena files with the imitation of IU
export async function openPair(browser, url, saved, touch, { offline = true } = {}) {
  const viewport = touch ? PHONE : DESKTOP, three = fs.readFileSync(path.join(root, 'vendor', 'three.r128.min.js')), res = [], issues = [];
  const { Hub } = await import('./iu-mock.mjs'), hub = new Hub(); if (saved) hub.saves.set('ann', { rev: 1, data: { 'progress.v1': saved } });
  for (const kind of ['original', 'arena']) { const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' }), p = await ctx.newPage(); p.setDefaultTimeout(120000); watch(p, issues);
    if (kind === 'original') { await ctx.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ contentType: 'text/javascript', body: three })); if (offline) await ctx.route('https://unpkg.com/**', r => r.fulfill({ contentType: 'text/javascript', body: '' }));
      if (saved) { await p.goto(url + '/original/manifest.webmanifest'); await p.evaluate(s => localStorage.setItem('mq-save-v1', s), saved); } }
    else { const w = hub.window('ann'); w.frame = p.mainFrame(); await p.exposeBinding('__iuCall', async (_, op, a) => { await hub.call(w, op, a); }); await p.addInitScript(mockScript(hub.saves.get('ann').data, { game: 'g', player: 'ann' })); p.iuWindow = w; }
    await p.goto(`${url}/${kind}/`, { timeout: 120000 }); await p.waitForFunction(() => { const b = document.getElementById('playBtn'); return b && !b.disabled; }, null, { timeout: 120000 }); res.push(p); }
  return { o: res[0], a: res[1], hub, issues, both: f => Promise.all(res.map(f)), close: () => Promise.all(res.map(p => p.context().close())) };
}
// average difference of two screenshots, 0…255
export async function pixels(browser, a, b) { const ctx = await browser.newContext(), p = await ctx.newPage(); try { return await p.evaluate(async list => { const d = []; for (const s of list) { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); d.push(x.getImageData(0, 0, i.width, i.height).data); }
  let s = 0; for (let k = 0; k < d[0].length; k++) s += Math.abs(d[0][k] - d[1][k]); return s / (d[0].length * .75); }, [a.toString('base64'), b.toString('base64')]); } finally { await ctx.close(); } }
