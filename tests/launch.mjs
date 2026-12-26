// The launch check from the IU guide, and one real episode on both screens.
import * as L from './lib.mjs'; import { Hub } from './iu-mock.mjs';
const { ok, until, sleep, peek } = L;
const playing = x => x.f.evaluate(() => document.documentElement.dataset.iuPlaying), st = x => peek(x.f, ['state', 'alive', 'player', 'camYaw', 'dayNum', 'coins', 'actx', 'music'], v => ({ state: v.state, alive: v.alive, x: v.player.pos.x, z: v.player.pos.z, hp: v.player.hp, yaw: v.camYaw, sound: v.actx && v.actx.state, t: v.actx && v.actx.currentTime, step: v.music.step }));
export default function (test, browser) {
  for (const touch of [false, true]) {
    test(`IU launch check ${touch ? '390×844 touch' : '1280×720 mouse'}`, () => L.checkLaunch(browser, L.arenaHtml(), touch));
    test(`episode ${touch ? 'on a phone' : 'on a computer'}: play, move, look, pause, defeat, again`, async () => {
      const hub = new Hub(); hub.saves.set('ann', { rev: 1, data: { 'progress.v1': L.save({ tod: .56, dayNum: 1, baseMax: 100, bed: { x: 0, y: 40, z: 0 } }) } }); const x = await L.openArena(browser, hub, 'ann', touch);
      ok(await playing(x) === 'false', 'not playing in the menu'); await x.press('#playBtn'); await until(async () => await playing(x) === 'true', 9000, 'iuPlaying is true'); await until(async () => { const m = await st(x); return m.sound === 'running' && m.t > .3 && m.step > 0; }, 20000, 'music and sounds are running');
      const a = await st(x); if (touch) { const j = await x.f.locator('#joy').boundingBox(); const cdp = await x.page.context().newCDPSession(x.page), at = (t, p) => cdp.send('Input.dispatchTouchEvent', { type: t, touchPoints: p });
        await at('touchStart', [{ x: j.x + 55, y: j.y + 55 }]); await at('touchMove', [{ x: j.x + 55, y: j.y + 8 }]); await until(async () => { const b = await st(x); return Math.hypot(b.x - a.x, b.z - a.z) > 1; }, 20000, 'joystick moves the player'); await at('touchEnd', []);
        await at('touchStart', [{ x: 200, y: 420 }]); for (let i = 1; i < 8; i++) await at('touchMove', [{ x: 200 + i * 15, y: 420 }]); await at('touchEnd', []); await until(async () => Math.abs((await st(x)).yaw - a.yaw) > .3, 9000, 'dragging turns the camera'); }
      else { await x.page.keyboard.down('ArrowRight'); await until(async () => { const b = await st(x); return Math.hypot(b.x - a.x, b.z - a.z) > 1; }, 20000, 'arrow keys move the player'); await x.page.keyboard.up('ArrowRight');
        const lock = () => x.f.evaluate(() => !!document.pointerLockElement); ok(await lock(), 'mouse is captured');
        const y0 = (await st(x)).yaw; await x.page.mouse.move(640, 360); await x.page.mouse.move(1279, 360, { steps: 5 }); await sleep(200); const y1 = (await st(x)).yaw; await x.page.mouse.move(1, 360, { steps: 5 }); await sleep(200); const y2 = (await st(x)).yaw; ok(y1 < y0 && y2 > y1, 'the mouse turns the camera both ways');
        await x.f.evaluate(() => document.exitPointerLock()); await until(async () => !(await lock()), 5000, 'mouse is free'); await sleep(1500); await x.page.mouse.click(640, 400); await until(lock, 8000, 'a click captures the mouse again'); }
      if (touch) await x.press('#pauseBtn'); else await x.page.keyboard.press('KeyP'); await until(async () => await playing(x) === 'false', 9000, 'paused'); await x.press('#resumeBtn'); await until(async () => await playing(x) === 'true', 9000, 'resumed');
      ok(!x.issues.length, x.issues.join()); await x.close(); return defeat(browser, touch); });
  }
}
async function defeat(browser, touch) { // the same player wakes up in the lava of the volcano
      const hub = new Hub(); hub.saves.set('ann', { rev: 1, data: { 'progress.v1': L.save({ bed: await L.lava(browser) }) } }); const x = await L.openArena(browser, hub, 'ann', touch); await x.press('#playBtn');
      await until(async () => !(await st(x)).alive, 60000, 'defeat in the lava'); await until(async () => await playing(x) === 'false', 9000, 'not playing after a defeat'); ok(await x.f.locator('#deadScreen').isVisible(), 'defeat screen'); await sleep(400); ok(!(await x.f.locator('#rotateHint').isVisible()), 'nothing covers the Respawn button'); await x.page.screenshot({ path: `${L.out}/dead-${touch ? 'phone' : 'computer'}.png` });
      await x.press('#respawnBtn'); await until(async () => await playing(x) === 'true' && (await st(x)).alive, 9000, 'playing again'); ok(!x.issues.length, x.issues.join()); ok(!hub.problems.length, hub.problems.join()); await x.close();
}
