// The files that go to Arena: size, paths, forbidden things, and that the game inside is the same game.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { build } from '../tools/build-arena.mjs'; import { ok, root, ORIGINAL } from './lib.mjs';
const read = p => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
export default function (test) {
  test('arena/ is built from the current index.html', () => { const want = build(read('index.html')); for (const f in want) ok(read('arena/' + f) === want[f], `arena/${f} is out of date: npm run build`); });
  test('only local files, names and size', () => { const html = read('arena/index.html'), files = ['index.html', ...[...html.matchAll(/<(?:script|link|img)[^>]+(?:src|href)="([^"$]+)"/g)].map(m => m[1])]; let size = 0;
    for (const f of files) { ok(/^[\w./-]+$/.test(f) && !f.startsWith('/') && !f.includes('..') && !f.includes('//'), 'path ' + f); ok(fs.readdirSync(path.join(root, 'arena', path.dirname(f))).includes(path.basename(f)), 'exact file name ' + f); size += fs.statSync(path.join(root, 'arena', f)).size; }
    ok(files.length === fs.readdirSync(path.join(root, 'arena')).length, 'no unused files'); ok(files.length <= 96 && size < 12 * 1024 * 1024, 'size'); ok(!/\b(async|defer)\b[^<]*src=|type="module"/.test(html), 'plain scripts'); });
  test('same Three.js as the site', () => { const v = read('vendor/three.r128.min.js'), a = read('arena/three.min.js'); ok(v.includes('const e="128"') || /"128"/.test(v), 'r128'); ok(Math.abs(v.length - a.length) < 100, 'only the network calls are taken out'); });
  test('game code: graphics, rules, rewards and worlds are the ones of the original', () => {
    const old = execFileSync('git', ['show', `${ORIGINAL}:index.html`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r\n/g, '\n').split('\n'), now = read('arena/index.html').split('\n');
    // lines of the original from the noise functions to the multiplayer block that are not in the Arena file any more
    const have = new Set(now), a = old.findIndex(l => l.startsWith('// gradient noise')), z = old.findIndex(l => l.startsWith('// ===') && l.includes('multiplayer (PeerJS)')), gone = old.slice(a, z).filter(l => l.trim() && !have.has(l));
    const allowed = /localStorage|EventListener\(|const deser|sleep|toast\(`🛏️|confirm\(|time: Date\.now\(\)|function updateRotateHint/; const odd = gone.filter(l => !allowed.test(l)); ok(!odd.length, 'changed game lines:\n' + odd.map(l => l.slice(0, 160)).join('\n')); });
}
