// Personal progress through the LOCAL IMITATION of IUArena.storage.
import * as L from './lib.mjs'; import { Hub } from './iu-mock.mjs';
const { ok, until, peek } = L; const prog = x => x.f.evaluate(() => IUArenaTest.progress());
const full = x => peek(x.f, ['inv', 'coins', 'dayNum', 'settings', 'digLog', 'WORLD_SEED', 'isTouch'], v => ({ inv: v.inv.filter(Boolean).map(i => JSON.stringify(i.traits) + i.power), coins: v.coins, day: v.dayNum, set: v.settings, digs: v.digLog.length, seed: v.WORLD_SEED, touch: v.isTouch }));
export default function (test, browser) {
  test('save, new window, second account, other device', async () => {
    const hub = new Hub(), a = await L.openArena(browser, hub, 'ann'); const fresh = await prog(a); await a.press('#playBtn'); ok(await a.f.evaluate(() => IUArenaTest.save()), 'save()'); const saved = await prog(a); ok(saved !== fresh && !saved.includes('no bed'), 'the checkpoint differs from a new game: ' + saved); await a.close();
    const p = await L.openArena(browser, hub, 'ann', true); ok(await prog(p) === saved, 'the same progress on another device before the first tap: ' + await prog(p)); ok((await p.f.locator('#playBtn').innerText()).includes('Continue'), 'Continue button');
    const b = await L.openArena(browser, hub, 'bob'); ok((await prog(b)).includes('no bed') && await prog(b) !== saved, 'another player sees only their own game'); ok(Object.keys(hub.saves.get('bob').data).length === 0, 'nothing is written for bob'); ok(![...p.issues, ...b.issues, ...hub.problems].length, 'issues ' + [...p.issues, ...b.issues, ...hub.problems]); await p.close(); await b.close();
  });
  test('items, coins and holes come back exactly once; phone settings stay on the phone', async () => {
    const hub = new Hub(); hub.saves.set('ann', { rev: 5, data: { 'progress.v1': L.save({ day: 7, coins: 777, digs: [[3, 9, 2, 2], [3, 9, 2, 2]], bed: { x: 0, y: 40, z: 0 } }) } });
    const a = await L.openArena(browser, hub, 'ann'), A = await full(a); ok(A.day === 7 && A.coins === 777 && A.inv.length === 5 && A.digs === 2 && A.seed === 424242, JSON.stringify(A)); await a.press('#startSettings'); await a.f.locator('#sTouch').selectOption('off'); await a.f.locator('#sSens').fill('2'); await a.press('#closeSettings'); await a.close();
    const p = await L.openArena(browser, hub, 'ann', true), P = await full(p); ok(P.touch && P.set.sens === 1, 'the phone keeps its own settings and joystick'); await p.press('#startSettings'); await p.f.locator('#sSens').fill('0.5'); await p.press('#closeSettings'); await p.close();
    const c = await L.openArena(browser, hub, 'ann'), C = await full(c); ok(C.set.sens === 2 && JSON.stringify(C.inv) === JSON.stringify(A.inv) && C.coins === 777 && C.digs === 2, 'nothing doubled, nothing lost'); await c.close();
  });
  test('an old tab cannot overwrite newer progress', async () => {
    const hub = new Hub(); hub.saves.set('ann', { rev: 1, data: { 'progress.v1': L.save({ bed: { x: 0, y: 40, z: 0 } }) } }); const old = await L.openArena(browser, hub, 'ann'), now = await L.openArena(browser, hub, 'ann'); await old.press('#playBtn'); await now.press('#playBtn');
    ok(await now.f.evaluate(() => IUArenaTest.save()), 'the new tab saves'); const good = hub.saves.get('ann').data['progress.v1']; ok(!(await old.f.evaluate(() => IUArenaTest.save())), 'the old tab must not save'); ok(hub.saves.get('ann').data['progress.v1'] === good, 'newer progress is safe'); ok((await old.f.locator('#toasts').innerText()).includes('another tab'), 'the player is told'); await old.close(); await now.close();
  });
  test('New World asks first, broken saves do not break the game', async () => {
    const hub = new Hub(); hub.saves.set('ann', { rev: 1, data: { 'progress.v1': L.save() } }); const a = await L.openArena(browser, hub, 'ann'); await a.press('#newWorldBtn'); await a.press('#askNo'); ok((await full(a)).seed === 424242, 'Cancel keeps the world');
    await a.press('#newWorldBtn'); await a.press('#askYes'); await until(async () => (await full(a)).seed !== 424242, 30000, 'a new world'); await a.f.evaluate(() => IUArenaTest.state()); ok(!(await a.f.locator('#newWorldBtn').isVisible()), 'no old save left'); await a.press('#playBtn'); await until(async () => (await a.f.evaluate(() => IUArenaTest.state())).startsWith('play'), 9000, 'the new world can be played'); ok(!a.issues.length, a.issues.join()); await a.close();
    for (const [n, v] of [['not json', '{oops'], ['old version', '{"v":0,"seed":5}'], ['wrong types', JSON.stringify({ v: 1, seed: 5, day: 'x', coins: -5, bed: { x: 0, y: 40, z: 0 }, inv: [{ t: { nosuchitem: 2, sword: 'NaN' } }, 7, { t: { sword: 1 }, p: 'a', r: 0 }], digs: [[1], 'x'], opened: ['a', 999999], lairs: 'no', disc: [1] })]]) {
      hub.saves.set('eve', { rev: 1, data: { 'progress.v1': v } }); const e = await L.openArena(browser, hub, 'eve'); ok(!e.issues.length, n + ': ' + e.issues.join()); const E = await full(e); ok(E.coins >= 0 && E.day >= 1, n); await e.press('#playBtn'); await until(async () => (await e.f.evaluate(() => IUArenaTest.state())).startsWith('play'), 20000, n + ' plays'); ok(await e.f.evaluate(() => IUArenaTest.save()), n + ': a new save replaces the broken one'); ok(!e.issues.length, n + ': ' + e.issues.join()); await e.close(); }
  });
}
