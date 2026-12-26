// LOCAL IMITATION of the IU Arena platform, written from the public guide (iuarena.org/students/studio/guide/v1/ru.md).
// It is NOT the real service. It enforces the limits the guide names and records how much the game sends.
export class Hub {
  constructor() { this.rooms = new Map(); this.saves = new Map(); this.wins = new Set(); this.problems = []; this.codes = 0; }
  // one browser window of one player
  window(player) {
    const hub = this, w = { player, sid: 'p' + Math.random().toString(16).slice(2, 10), frame: null, room: null, names: new Map(), chans: new Set(), sent: [], joins: [], online: true, offers: 0,
      emit: (ev, data) => { if (w.frame) w.frame.evaluate(([e, d]) => globalThis.__iuRecv && globalThis.__iuRecv(e, d), [ev, data]).catch(() => { }); } };
    hub.wins.add(w); if (!hub.saves.has(player)) hub.saves.set(player, { rev: 0, data: {} }); return w;
  }
  roomView(r, w) { return { self: w.sid, players: r.players.map(p => ({ id: p.sid })), host: r.players[0].sid, mode: r.mode || '', limit: r.limit }; }
  tell(r) { for (const p of r.players) p.emit('room', this.roomView(r, p)); }
  bad(w, why) { this.problems.push(`${w.player}: ${why}`); return false; }
  count(w, size, all) { w.sent.push({ t: Date.now(), size }); if (size > (all ? 8192 : 65536)) { this.bad(w, `message too big: ${size}`); return false; } return true; }
  async call(w, op, a) {
    if (op === 'save') { const s = this.saves.get(w.player), d = Object.assign({}, s.data, { [a.k]: a.v });
      if (!/^[\w.-]{1,64}$/.test(a.k) || typeof a.v !== 'string') this.bad(w, 'storage key/value ' + a.k);
      if (Object.keys(d).length > 128 || JSON.stringify(d).length > 512 * 1024) return this.bad(w, 'storage limit');
      s.data = d; s.rev++; for (const o of this.wins) if (o.player === w.player) { if (o !== w) o.emit('__sync', d); } w.emit('saved', { rev: s.rev }); return; }
    if (op === 'code') { this.codes++; return; }
    if (op === 'join') { w.joins.push(a); if (w.room) this.bad(w, 'join while already in a room'); if (a.code !== undefined && !/^[0-9A-F]{12}$/.test(a.code)) this.bad(w, 'bad code ' + a.code);
      if (!w.online) return; const key = JSON.stringify([a.mode || '', a.code || '']); let r = this.rooms.get(key);
      if (!r) this.rooms.set(key, r = { key, mode: a.mode, limit: a.limit || 8, players: [] });
      if (r.players.length >= r.limit) return w.emit('roomError', { reason: 'full' });
      r.players.push(w); w.room = r; return this.tell(r); }
    if (op === 'leave') return this.out(w);
    if (!w.room || !w.online) return;
    const peers = w.room.players;
    if (op === 'send') { if (this.count(w, JSON.stringify({ from: w.sid, data: a.data }).length, true)) for (const p of peers) if (p !== w) p.emit('message', { from: w.sid, data: a.data }); }
    if (op === 'sendTo') { if (this.count(w, JSON.stringify(a.data).length)) peers.find(p => p.sid === a.id)?.emit('message', { from: w.sid, data: a.data }); }
    if (op === 'peer') { if (!/^[\w.-]{1,96}$/.test(a.id)) this.bad(w, 'bad peer name ' + a.id); if (w.names.size >= 4) this.bad(w, 'more than 4 peer names');
      if (peers.some(p => p.names.has(a.id))) return w.emit('__peer', { n: a.n, ev: 'error', arg: { type: 'unavailable-id' } });
      w.names.set(a.id, a.n); w.emit('__peer', { n: a.n, ev: 'open', arg: a.id }); }
    if (op === 'dial') { const to = peers.find(p => p.names.has(a.to)); if (!to) return w.emit('__peer', { n: a.n, ev: 'error', arg: { type: 'peer-unavailable' } });
      const ch = { id: a.ch, a: w, b: to, na: a.from, nb: a.to }; w.chans.add(ch); to.chans.add(ch); if (w.chans.size > 32) this.bad(w, 'more than 32 channels');
      to.emit('__peer', { n: to.names.get(a.to), ev: 'connection', arg: { ch: a.ch, peer: a.from, label: a.label } }); w.emit('__chan', { ch: a.ch, ev: 'open' }); to.emit('__chan', { ch: a.ch, ev: 'open' }); }
    if (op === 'data') { const ch = [...w.chans].find(c => c.id === a.ch); if (ch && this.count(w, JSON.stringify(a.data).length)) (ch.a === w ? ch.b : ch.a).emit('__chan', { ch: a.ch, ev: 'data', arg: a.data }); }
    if (op === 'hang') this.cut(w, c => c.id === a.ch);
    if (op === 'destroy') { this.cut(w, c => (c.a === w ? c.na : c.nb) === a.id); w.names.delete(a.id); }
  }
  cut(w, which) { for (const c of [...w.chans].filter(which)) for (const s of [c.a, c.b]) { s.chans.delete(c); s.emit('__chan', { ch: c.id, ev: 'close' }); } }
  out(w) { const r = w.room; if (!r) return; this.cut(w, () => true); w.names.clear(); r.players = r.players.filter(p => p !== w); w.room = null; if (r.players.length) this.tell(r); else this.rooms.delete(r.key); return r; }
  drop(w) { w.back = this.out(w); w.online = false; w.emit('offline', {}); }                 // the network of one player breaks…
  restore(w) { w.online = true; const r = w.back; if (!r) return; if (!r.players.length) this.rooms.set(r.key, r); r.players.push(w); w.room = r; this.tell(r); } // …and IU brings them back
  close(w) { this.out(w); this.wins.delete(w); w.frame = null; }
  rate(w) { let best = 0; const t = w.sent.map(x => x.t); for (let i = 0, j = 0; i < t.length; i++) { while (t[i] - t[j] >= 1000) j++; best = Math.max(best, i - j + 1); } return { perSecond: best, biggest: Math.max(0, ...w.sent.map(x => x.size)), total: t.length }; }
}
// runs inside the frame before the game, like the object the platform adds
export function mockScript(data, ids) {
  return `(${function (data, ids) {
    const on = {}, peers = new Map(), chans = new Map(); let n = 0; const call = (op, a) => { globalThis.__iuCall(op, JSON.parse(JSON.stringify(a || {}))); };
    const bus = () => { const h = {}; return { on(e, f) { (h[e] = h[e] || []).push(f); return this; }, fire(e, a) { for (const f of (h[e] || []).slice()) f(a); } }; };
    const main = bus();
    const mkChan = (ch, peer, label) => { const b = bus(), c = { peer, connectionId: ch, metadata: undefined, label, open: false, on: b.on, fire: b.fire, send(d) { if (c.open) call('data', { ch, data: d }); }, close() { call('hang', { ch }); } }; chans.set(ch, c); return c; };
    globalThis.__iuRecv = (ev, d) => {
      if (ev === '__sync') { data = d; return; }
      if (ev === '__peer') { const p = peers.get(d.n); if (!p) return; if (d.ev === 'open') p.open = true; p.fire(d.ev, d.ev === 'connection' ? mkChan(d.arg.ch, d.arg.peer, d.arg.label) : d.arg); return; }
      if (ev === '__chan') { const c = chans.get(d.ch); if (!c) return; if (d.ev === 'open') c.open = true; if (d.ev === 'close') { c.open = false; chans.delete(d.ch); } c.fire(d.ev, d.arg); return; }
      main.fire(ev, d); };
    globalThis.IUArena = { gameId: ids.game, playerId: ids.player,
      storage: { getItem: k => k in data ? data[k] : null, setItem(k, v) { data = Object.assign({}, data, { [k]: String(v) }); call('save', { k, v }); } },
      on: (e, f) => main.on(e, f), join: o => call('join', o || {}), leave: () => call('leave'), send: d => call('send', { data: d }), sendTo: (id, d) => call('sendTo', { id, data: d }),
      roomCode() { call('code'); return Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('').toUpperCase(); },
      Peer: function (id) { const b = bus(), me = ++n; Object.assign(this, { id, open: false, destroyed: false, on: b.on, fire: b.fire,
        connect(to, o) { const ch = 'c' + Math.random().toString(36).slice(2); const c = mkChan(ch, to, o && o.label); call('dial', { n: me, ch, from: id, to, label: o && o.label }); return c; },
        reconnect() { }, destroy() { if (this.destroyed) return; this.destroyed = true; peers.delete(me); call('destroy', { id }); } }); peers.set(me, this); call('peer', { n: me, id }); } };
  }})(${JSON.stringify(data)}, ${JSON.stringify(ids)});`;
}
