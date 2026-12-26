// Two and more players through the LOCAL IMITATION of IU rooms (tests/iu-mock.mjs), real buttons and keys, the exact arena/ files.
import { chromium } from 'playwright';
import * as L from './lib.mjs'; import { Hub } from './iu-mock.mjs';
const { ok, until, sleep, peek } = L;
const net = x => peek(x.f, ['NET', 'WORLD_SEED', 'player', 'state'], v => ({ role: v.NET.role, lost: !!v.NET.lost, seed: v.WORLD_SEED, state: v.state, ff: v.NET.ff, conns: v.NET.conns.size, x: v.player.pos.x, z: v.player.pos.z, hp: v.player.hp, actions: v.NET.actions,
  others: [...v.NET.others.values()].map(o => ({ id: o.id, name: o.name, x: o.tx, z: o.tz, u: o.u, vis: o.vis })) }));
const status = x => x.f.locator('#mpStatus').innerText();
export async function host(x) { await x.press('#hostBtn'); await until(async () => (await x.f.locator('#mpStatus .code').count()) && (await net(x)).role === 'host', 30000, 'room created'); return (await x.f.locator('#mpStatus .code').innerText()).trim(); }
export async function join(x, code, playing = true) { await x.f.locator('#joinCode').fill(code); await x.press('#joinBtn'); await until(async () => (await net(x)).role === 'guest', 90000, 'guest joined');
  if (playing) { ok((await x.f.locator('#playBtn').innerText()).includes('friends'), 'the button should say "Play with friends"'); await x.press('#playBtn'); } }
const hold = async (x, key, ms) => { await x.page.keyboard.down(key); await sleep(ms); await x.page.keyboard.up(key); };
const digs = x => peek(x.f, ['digLog', 'H'], v => { let s = 0; for (const h of v.H) s += h; return { n: v.digLog.length, sum: Math.round(s * 10) / 10 }; });

export default function (test, browser) {
  const near = { x: 7, y: 40, z: -10 }; // in front of the first chest, looking at it
  test('room by code: create, join, play together, return', async () => {
    const hub = new Hub(); hub.saves.set('ann', { rev: 1, data: { 'progress.v1': L.save({ bed: near, inv: [{ t: { pickaxe: 1 }, p: 5, r: 1 }, { t: { sword: 3 }, p: 60, r: 3 }] }), 'name.v1': 'Ann' } });
    hub.saves.set('bob', { rev: 1, data: { 'progress.v1': L.save({ seed: 777, coins: 1234 }), 'name.v1': 'Bob' } });
    const a = await L.openArena(browser, hub, 'ann'), b = await L.openArena(browser, hub, 'bob', true); // a computer and a phone
    const code = await host(a); ok(code.replace(/ /g, '').match(/^[0-9A-F]{12}$/), 'code is 12 characters: ' + code); ok(hub.codes === 1, 'roomCode is called once');
    ok(JSON.stringify(a.w.joins) === JSON.stringify([{ code: code.replace(/ /g, ''), limit: 8 }]), 'join({code,limit:8})'); await a.page.screenshot({ path: L.out + '/net-host-lobby.png' });
    await a.press('#playBtn'); await join(b, code.toLowerCase()); ok(JSON.stringify(b.w.joins) === JSON.stringify(a.w.joins), 'the guest joins the same room once');
    ok((await net(b)).seed === 424242, "the guest is in the host's world");
    await until(async () => (await net(a)).others.length === 1 && (await net(b)).others.length === 1, 30000, 'players see each other');
    ok((await net(b)).others[0].name === 'Ann' && (await net(a)).others[0].name === 'Bob', 'names');
    // movement
    const p0 = await net(a); await hold(a, 'KeyS', 500); await until(async () => { const m = await net(a), s = (await net(b)).others[0]; return Math.hypot(m.x - p0.x, m.z - p0.z) > 1 && Math.hypot(m.x - s.x, m.z - s.z) < .3; }, 20000, "the guest sees the host's steps");
    // shared chest and loot (host opens; loot appears for both; one item goes to one player only)
    const chests = x => peek(x.f, ['chests', 'loot'], v => ({ open: v.chests.filter(c => c.open).length, loot: v.loot.map(l => l.lid).sort().join() }));
    const c0 = await chests(b); await a.page.keyboard.down('KeyW'); await until(async () => (await chests(a)).open > 0, 25000, 'host opens a chest'); await a.page.keyboard.up('KeyW'); await until(async () => (await chests(b)).open === c0.open + 1, 20000, 'chest is open for the guest');
    await until(async () => (await chests(a)).loot === (await chests(b)).loot, 30000, 'same loot on both sides');
    // digging the shared ground, then a broken line on both sides: nothing is dug twice
    await a.page.keyboard.press('Digit1'); for (let i = 0; i < 3; i++) { const n = (await digs(a)).n; await a.page.mouse.move(640, 400 + i * 40); await a.page.keyboard.press('KeyF'); await sleep(900); if ((await digs(a)).n === n) { await peek(a.f, ['camPitch'], v => v.camPitch); } }
    const same = async why => until(async () => { const p = await digs(a), q = await digs(b); return p.n === q.n && Math.abs(p.sum - q.sum) < .5; }, 25000, why + ' ' + JSON.stringify([await digs(a), await digs(b)])); await same('same ground');
    for (const [who, w] of [['guest', b], ['host', a]]) { hub.drop(w.w); await sleep(2500); hub.restore(w.w);
      await until(async () => { const p = await net(a), q = await net(b); return p.role === 'host' && q.role === 'guest' && !q.lost && p.conns === 1; }, 25000, who + ' comes back'); await until(async () => (await net(a)).others.length === 1 && (await net(b)).others.length === 1, 30000, 'players see each other after ' + who + ' came back'); await same('ground after ' + who + ' came back'); }
    await a.page.screenshot({ path: L.out + '/net-host.png' }); await b.page.screenshot({ path: L.out + '/net-guest-phone.png' });
    // leave and come back with the same code; the own save is untouched
    await b.press('#pauseBtn'); await b.press('[data-net="leave"]'); await until(async () => (await net(b)).seed === 777, 20000, 'back in the own world'); ok((await b.f.evaluate(() => IUArenaTest.progress())).includes('coins 1234'), 'own progress is still there');
    await until(async () => (await net(a)).others.length === 0, 20000, 'the host sees that the guest left');
    await join(b, code); await until(async () => (await net(a)).others.length === 1, 30000, 'the guest is back with the same code');
    // the host closes the room: the guest is told and keeps playing
    await a.page.keyboard.press('KeyP'); await a.press('[data-net="leave"]'); await until(async () => (await net(b)).role === null, 30000, 'guest learns that the host left'); ok((await net(b)).state === 'play', 'the guest can keep playing'); await until(() => hub.rooms.size === 0, 15000, 'the room is empty');
    ok(!hub.problems.length, hub.problems.join()); ok(!a.issues.length && !b.issues.length, [...a.issues, ...b.issues].join()); await a.close(); await b.close();
  });

  test('night fight together: shared monsters, one reward, friendly fire', async () => {
    const hub = new Hub(); hub.saves.set('ann', { rev: 1, data: { 'progress.v1': L.save({ tod: .56, bed: { x: 0, y: 40, z: 0 }, baseMax: 5000, inv: [{ t: { stick: 1 }, p: 4, r: 1 }] }) } });
    const a = await L.openArena(browser, hub, 'ann'), b = await L.openArena(browser, hub, 'bob'); const code = await host(a); await a.f.locator('#ffChk').check(); await a.press('#playBtn'); await join(b, code);
    const mons = x => peek(x.f, ['monsters'], v => v.monsters.filter(m => !m.dead).map(m => ({ nid: m.nid, hp: Math.ceil(m.hp), type: m.type })));
    await until(async () => { const p = (await mons(a)).map(m => m.nid), q = (await mons(b)).map(m => m.nid); return p.length && q.length && q.every(n => p.includes(n)); }, 200000, 'both players see the same monsters'); await b.page.screenshot({ path: L.out + '/net-fight-guest.png' });
    // friendly fire: the players stand on the same spot, so any swing reaches the friend
    ok((await net(b)).ff, 'friendly fire is switched on for the guest'); const h0 = (await net(a)).hp, act = (await net(a)).actions;
    await until(async () => { await b.page.keyboard.press('KeyF'); await sleep(200); return (await peek(a.f, ['player'], v => v.player.hurtT)) < 3 && (await net(a)).actions > act; }, 15000, "the guest's hit reaches the host"); ok((await net(a)).hp < h0, 'the host lost some health');
    // repeated packets are ignored: replay everything the guest sent
    const before = await net(a); const chan = [...a.w.chans][0]; ok(chan, 'channel'); for (let i = 0; i < 5; i++) a.w.emit('__chan', { ch: chan.id, ev: 'data', arg: { q: 1, m: [{ t: 'st', id: 'x', s: 1, n: 'Again', x: 0, y: 0, z: 0 }, { t: 'hit', to: 'host', dmg: 1e5 }] } }); await sleep(400);
    const after = await net(a); ok(after.others.length === before.others.length && after.others[0].name !== 'Again', 'a repeated message must change nothing');
    ok(!hub.problems.length, hub.problems.join()); ok(!a.issues.length && !b.issues.length, [...a.issues, ...b.issues].join());
    for (const x of [a, b]) { const r = hub.rate(x.w); console.log('    traffic', x.w.player, JSON.stringify(r)); ok(r.perSecond <= 22, 'not more than about 20 messages a second'); } await a.close(); await b.close();
  });

  test('wrong code, two separate rooms', async () => {
    const hub = new Hub(), a = await L.openArena(browser, hub, 'ann'), b = await L.openArena(browser, hub, 'bob'), c = await L.openArena(browser, hub, 'cat');
    await c.f.locator('#joinCode').fill('12AB'); await c.press('#joinBtn'); ok((await status(c)).includes('12-character'), 'short code is refused'); ok(!c.w.joins.length, 'no room for a short code');
    await c.f.locator('#joinCode').fill('000000000000'); await c.press('#joinBtn'); await until(async () => (await status(c)).includes('No game found'), 20000, 'wrong code message'); await until(() => !c.w.room, 3000, 'wrong room is left');
    const k1 = await host(a), k2 = await host(b); ok(k1 !== k2, 'different codes'); await join(c, k2); await a.press('#playBtn'); await b.press('#playBtn'); await until(async () => (await net(b)).others.length === 1, 30000, 'cat is in the second room'); await sleep(1500);
    ok((await net(a)).others.length === 0 && (await net(a)).conns === 0, 'the first room stays empty'); ok(!hub.problems.length, hub.problems.join()); for (const x of [a, b, c]) { ok(!x.issues.length, x.issues.join()); await x.close(); }
  });

  test('full room: 8 players play, the 9th is told', async () => {
    const hub = new Hub(), all = []; hub.saves.set('p1', { rev: 1, data: { 'progress.v1': L.save({ bed: { x: 0, y: 40, z: 0 } }) } });
    const more = [browser, await L.launch(chromium, true), await L.launch(chromium, true)]; // 9 full-size games do not fit into one browser process
    for (let i = 1; i <= 9; i++) all.push(await L.openArena(more[i % 3], hub, 'p' + i, i > 2));
    const code = await host(all[0]); await all[0].press('#playBtn'); for (const x of all.slice(1, 8)) await join(x, code);
    await until(async () => (await net(all[0])).others.length === 7, 90000, 'the host sees 7 friends'); for (const x of all.slice(1, 8)) await until(async () => (await net(x)).others.length === 7, 90000, 'a guest sees everybody');
    const ninth = all[8]; await ninth.f.locator('#joinCode').fill(code); await ninth.press('#joinBtn'); await until(async () => (await status(ninth)).includes('full'), 20000, 'the 9th player is told that the room is full');
    all[0].w.sent.length = 0; const p0 = await net(all[0]); await all[0].page.keyboard.down('KeyD'); await until(async () => { const m = await net(all[0]); return Math.hypot(m.x - p0.x, m.z - p0.z) > 1; }, 60000, 'the host walks'); await all[0].page.keyboard.up('KeyD');
    await until(async () => { const m = await net(all[0]), s = (await net(all[7])).others.find(o => o.id === 'host'); return Math.hypot(m.x - s.x, m.z - s.z) < .3; }, 60000, "the 8th player sees the host's steps");
    await sleep(3000); const r = hub.rate(all[0].w); console.log('    traffic of the host with 7 friends', JSON.stringify(r)); ok(r.perSecond <= 22, 'not more than about 20 messages a second'); await all[0].page.screenshot({ path: L.out + '/net-8-players.png' });
    ok(!hub.problems.length, hub.problems.join()); for (const x of all) { ok(!x.issues.length, x.issues.join()); await x.close(); } await more[1].close(); await more[2].close();
  });

  test('IU test hooks: join, send, received in two windows', async () => {
    const hub = new Hub(), a = await L.openArena(browser, hub, 'ann'), b = await L.openArena(browser, hub, 'bob', true); await a.press('#playBtn'); await b.press('#playBtn');
    ok((await Promise.all([a, b].map(x => x.f.evaluate(() => IUArenaTest.join())))).every(Boolean), 'join'); ok(hub.codes === 0 && hub.rooms.size === 1, 'one common test room');
    for (const [x, y] of [[a, b], [b, a]]) { const n = await y.f.evaluate(() => IUArenaTest.received()); ok(await x.f.evaluate(() => IUArenaTest.send()), 'send'); await until(async () => (await y.f.evaluate(() => IUArenaTest.received())) === n + 1, 15000, 'the other window handled the action'); }
    ok(!a.issues.length && !b.issues.length, [...a.issues, ...b.issues].join()); await a.close(); await b.close();
  });
}
