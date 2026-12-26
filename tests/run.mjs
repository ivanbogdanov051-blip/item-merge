// npm test            everything that works without internet
// npm test -- net     only the parts whose file name contains "net"
// npm test -- online  the author's site with the real PeerJS service (needs internet)
import { chromium } from 'playwright';
import * as L from './lib.mjs';
const want = process.argv.slice(2).filter(a => !a.startsWith('--')), only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
const parts = ['package', 'launch', 'progress', 'parity', 'net', 'online'].filter(p => want.length ? want.includes(p) : p !== 'online');
const browser = await L.launch(chromium); let bad = 0, n = 0;
for (const p of parts) { const list = []; (await import(`./${p}.mjs`)).default((name, f) => list.push([name, f]), browser);
  for (const [name, f] of list) { if (only && !name.includes(only)) continue; n++; const t = Date.now(); let timer;
    try { await Promise.race([f(), new Promise((_, no) => timer = setTimeout(() => no(Error('test took longer than 12 minutes')), 720000))]); console.log(`✔ ${p}: ${name} (${((Date.now() - t) / 1000).toFixed(0)} s)`); }
    catch (e) { bad++; console.log(`✘ ${p}: ${name}\n    ${e.stack.split('\n').slice(0, 6).join('\n    ')}`); }
    clearTimeout(timer); for (const c of browser.contexts()) await c.close().catch(() => { }); } }
await browser.close(); console.log(bad ? `\n${bad} of ${n} checks FAILED` : `\nAll ${n} checks passed`); process.exit(bad ? 1 : 0);
