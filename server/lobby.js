'use strict';
// ---------------------------------------------------------------------------
// The lobby: who is online, invites, and shared worlds ("rooms").
// It does not run the game. The host's computer runs the world; this only
// passes messages between the players of one room.
// Used by server.js (Node) and by the local test page.
// ---------------------------------------------------------------------------
function createLobby() {
  const clients = new Map(), rooms = new Map(); let next = 1; const MAX = 4;
  const send = (c, m) => { if (c && c.open) c.send(JSON.stringify(m)); };
  const list = () => [...clients.values()].filter(c => c.name).map(c => ({ id: c.id, name: c.name, room: c.room || 0, host: !!(c.room && rooms.get(c.room) && rooms.get(c.room).host === c.id), n: c.room && rooms.get(c.room) ? rooms.get(c.room).members.size : 0 }));
  const all = () => { const l = list(); for (const c of clients.values()) if (c.name) send(c, { t: 'list', players: l }); };
  const roomMsg = r => ({ t: 'room', id: r.id, host: r.host, members: [...r.members].map(id => ({ id, name: clients.get(id) ? clients.get(id).name : '?' })) });
  const tellRoom = r => { const m = roomMsg(r); for (const id of r.members) send(clients.get(id), m); };
  function leave(c, quiet) {
    const r = c.room && rooms.get(c.room); c.room = 0; if (!r) return;
    r.members.delete(c.id);
    if (r.host === c.id || !r.members.size) { for (const id of r.members) { const o = clients.get(id); if (o) { o.room = 0; send(o, { t: 'closed', reason: 'The host left' }); } } rooms.delete(r.id); }
    else { for (const id of r.members) send(clients.get(id), { t: 'gone', id: c.id }); tellRoom(r); }
    if (!quiet) all();
  }
  const clean = s => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
  return {
    // conn: { send(text), open }
    connect(conn) { const c = { id: next++, name: '', room: 0, send: t => conn.send(t), get open() { return conn.open; } }; clients.set(c.id, c); return c; },
    disconnect(c) { if (!clients.has(c.id)) return; leave(c, true); clients.delete(c.id); all(); },
    message(c, text) {
      let m; try { m = JSON.parse(text); } catch (e) { return; } if (!m || typeof m.t !== 'string') return;
      const o = clients.get(+m.to);
      switch (m.t) {
        case 'hello': c.name = clean(m.name) || 'Player ' + c.id; send(c, { t: 'welcome', id: c.id, name: c.name }); all(); break;
        case 'invite': {
          if (!c.name || !o || !o.name || o === c) return;
          const r = c.room && rooms.get(c.room);
          if (r && r.host !== c.id) { send(c, { t: 'note', text: 'Only the host can invite people' }); return; }
          if (r && r.members.size >= MAX) { send(c, { t: 'note', text: 'Your world is full (' + MAX + ' players)' }); return; }
          if (r && r.members.has(o.id)) return;
          send(o, { t: 'invited', from: c.id, name: c.name }); send(c, { t: 'note', text: 'Invite sent to ' + o.name }); break;
        }
        case 'accept': {
          const h = clients.get(+m.from); if (!h || !h.name) { send(c, { t: 'note', text: 'That player is not online any more' }); return; }
          let r = h.room && rooms.get(h.room);
          if (r && r.host !== h.id) { send(c, { t: 'note', text: h.name + ' has joined someone else' }); return; }
          if (r && r.members.size >= MAX) { send(c, { t: 'note', text: 'That world is full' }); return; }
          if (c.room) leave(c, true);
          if (!r) { r = { id: h.id, host: h.id, members: new Set([h.id]) }; rooms.set(r.id, r); h.room = r.id; }
          r.members.add(c.id); c.room = r.id; tellRoom(r); all(); break;
        }
        case 'decline': { const h = clients.get(+m.from); if (h) send(h, { t: 'note', text: c.name + ' said no thanks' }); break; }
        case 'leave': leave(c); send(c, { t: 'room', id: 0, host: 0, members: [] }); break;
        case 'relay': {
          const r = c.room && rooms.get(c.room); if (!r) return; const out = JSON.stringify({ t: 'relay', from: c.id, d: m.d });
          if (m.to) { if (r.members.has(+m.to)) { const x = clients.get(+m.to); if (x && x.open) x.send(out); } }
          else for (const id of r.members) if (id !== c.id) { const x = clients.get(id); if (x && x.open) x.send(out); }
          break;
        }
      }
    },
    stats() { return { players: clients.size, rooms: rooms.size }; },
  };
}
if (typeof module !== 'undefined') module.exports = { createLobby };
