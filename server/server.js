'use strict';
// ---------------------------------------------------------------------------
// KINETIC LAB online server (for Render or any Node host).
// - serves the game from ../game
// - /ws: the lobby (who is online, invites, shared worlds)
// Start: npm install, then npm start. Port from the PORT variable (Render sets it).
// ---------------------------------------------------------------------------
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { WebSocketServer } = require('ws');
const { createLobby } = require('./lobby');

const ROOT = path.resolve(__dirname, '..', 'game'), PORT = process.env.PORT || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const cache = new Map(); // file -> { raw, gz, type }

function file(p) {
  let c = cache.get(p); if (c) return c;
  const raw = fs.readFileSync(p), type = TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream';
  c = { raw, type, gz: /text|javascript|json|svg/.test(type) && raw.length > 1024 ? zlib.gzipSync(raw, { level: 6 }) : null }; cache.set(p, c); return c;
}

const lobby = createLobby();
const server = http.createServer((req, res) => {
  let u; try { u = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); res.end(); return; }
  if (u === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(lobby.stats())); return; }
  if (u.endsWith('/')) u += 'index.html';
  const p = path.resolve(ROOT, '.' + u);
  if (!p.startsWith(ROOT + path.sep) || !fs.existsSync(p) || !fs.statSync(p).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
  try {
    const c = file(p), gz = c.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    // the browser always asks whether a file changed, so an update reaches everyone at once
    if (!c.etag) c.etag = '"' + require('crypto').createHash('sha1').update(c.raw).digest('hex').slice(0, 16) + '"';
    if (req.headers['if-none-match'] === c.etag) { res.writeHead(304, { ETag: c.etag, 'Cache-Control': 'no-cache' }); res.end(); return; }
    res.writeHead(200, { 'Content-Type': c.type, 'Cache-Control': 'no-cache', ETag: c.etag, Vary: 'Accept-Encoding', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) });
    res.end(gz ? c.gz : c.raw);
  } catch (e) { res.writeHead(500); res.end(); }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2 * 1024 * 1024 });
wss.on('connection', ws => {
  const conn = { send: t => ws.send(t), get open() { return ws.readyState === 1; } }, c = lobby.connect(conn);
  ws.alive = true; ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (data, bin) => { if (!bin) lobby.message(c, data.toString()); });
  ws.on('close', () => lobby.disconnect(c)); ws.on('error', () => lobby.disconnect(c));
});
// drop connections that stopped answering
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch (e) { /* closed */ } } }, 25000);

server.listen(PORT, () => console.log('KINETIC LAB server on port ' + PORT));
