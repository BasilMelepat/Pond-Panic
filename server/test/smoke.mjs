// End to end check: boots the real server (in-memory DB), registers an account,
// plays a whole bot match over Socket.IO, and verifies stats and the leaderboard.
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';

process.env.PORT = '0';
delete process.env.MONGODB_URI;
const { createApp } = await import('../src/index.js');
const { server, rooms } = await createApp();
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

const json = async (path, opts) => {
  const res = await fetch(base + path, { headers: { 'Content-Type': 'application/json', ...(opts?.headers || {}) }, ...opts });
  return { status: res.status, body: await res.json() };
};
const emit = (socket, ev, payload) =>
  new Promise((resolve) => (payload === undefined ? socket.emit(ev, resolve) : socket.emit(ev, payload, resolve)));
const connectSock = (auth) =>
  new Promise((resolve, reject) => {
    const s = io(base, { auth, transports: ['websocket'] });
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });

// ---- auth ----
let r = await json('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'x', password: '123456' }) });
assert.equal(r.status, 400, 'short username rejected');
r = await json('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'Duckling', password: 'secret1' }) });
assert.equal(r.status, 201);
const token = r.body.token;
r = await json('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'duckling', password: 'secret1' }) });
assert.equal(r.status, 409, 'usernames are unique ignoring case');
r = await json('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'Duckling', password: 'nope-nope' }) });
assert.equal(r.status, 401, 'wrong password rejected');
r = await json('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'Duckling', password: 'secret1' }) });
assert.equal(r.status, 200);
r = await json('/api/auth/me', { headers: { Authorization: `Bearer ${r.body.token}` } });
assert.equal(r.body.user.username, 'Duckling');
await assert.rejects(connectSock({ token: 'garbage' }), /Invalid token/, 'bad token cannot connect');

// ---- sockets ----
const host = await connectSock({ token });
const guest = await connectSock({ name: 'Visitor<script>' });

const latest = { host: null, guest: null };
host.on('state', (s) => (latest.host = s));
guest.on('state', (s) => (latest.guest = s));
const chats = [];
guest.on('chat', (m) => chats.push(m));

let res = await emit(guest, 'room:join', { code: 'ZZZZ' });
assert.equal(res.ok, false, 'unknown room code is refused');

res = await emit(host, 'room:create', { settings: {} });
assert.ok(res.ok && /^[A-Z2-9]{4}$/.test(res.code), 'room created with a 4 char code');
const code = res.code;
res = await emit(guest, 'room:join', { code: code.toLowerCase() });
assert.ok(res.ok, 'codes are case insensitive');
await new Promise((r) => setTimeout(r, 150));
assert.equal(latest.host.players.length, 2);
assert.equal(latest.host.players.find((p) => p.id === guest.id).name, 'VisitorSCRIPT'.slice(0, 14).replace('SCRIPT', 'script'), 'guest name sanitized');

// only the host controls the room
guest.emit('room:settings', { rounds: 10 });
guest.emit('room:addBot');
await new Promise((r) => setTimeout(r, 100));
assert.equal(latest.host.settings.rounds, 5, 'non-host cannot change settings');
assert.equal(latest.host.players.length, 2, 'non-host cannot add bots');
res = await emit(guest, 'room:start');
assert.equal(res.ok, false, 'non-host cannot start');

host.emit('room:settings', { speed: 1.2, fuse: 3, rounds: 3, evil: 'x' });
host.emit('room:addBot');
await new Promise((r) => setTimeout(r, 100));
assert.deepEqual(latest.host.settings, { speed: 1.2, fuse: 3, rounds: 3 });
assert.equal(latest.host.players.length, 3);

host.emit('chat', 'hello pond');
await new Promise((r) => setTimeout(r, 100));
assert.ok(chats.some((m) => m.text === 'hello pond'), 'chat reaches other players');

res = await emit(host, 'room:start');
assert.ok(res.ok, 'host starts the match');
const late = await connectSock({ name: 'Late' });
res = await emit(late, 'room:join', { code });
assert.equal(res.ok, false, 'cannot join a match in progress');
late.close();

// Play: both humans run around and spam bump so the duck gets passed
const seen = new Set();
host.on('state', (s) => s.ev.forEach((e) => seen.add(e.type)));
const mover = setInterval(() => {
  const a = Date.now() / 700;
  host.emit('input', { dx: Math.cos(a), dy: Math.sin(a), boost: false });
  guest.emit('input', { dx: Math.sin(a * 1.3), dy: Math.cos(a * 0.8), boost: true });
  host.emit('bump');
  guest.emit('bump');
}, 100);

const started = Date.now();
while (!latest.host || latest.host.phase !== 'matchover') {
  if (Date.now() - started > 120000) throw new Error('match did not finish in time');
  assert.ok(!latest.host || latest.host.players.every((p) => Number.isFinite(p.x)), 'state stays valid');
  await new Promise((r) => setTimeout(r, 250));
}
clearInterval(mover);
const end = latest.host;
console.log(`match finished in ${((Date.now() - started) / 1000).toFixed(1)}s, rounds played: ${end.round}, winners: ${end.matchWinners.length}`);
for (const t of ['round', 'go', 'boom', 'roundend', 'match']) assert.ok(seen.has(t), `server sent ${t} event`);
assert.equal(end.round, 3);

// stats were recorded for the signed in player only
await new Promise((r) => setTimeout(r, 200));
const board = await json('/api/leaderboard');
assert.equal(board.body.players.length, 1, 'guests are not ranked');
assert.equal(board.body.players[0].username, 'Duckling');
assert.equal(board.body.players[0].games, 1);
const youWon = end.matchWinners.includes(host.id);
assert.equal(board.body.players[0].wins, youWon ? 1 : 0);

// back to lobby, then everyone leaves and the room disappears
host.emit('room:again');
await new Promise((r) => setTimeout(r, 150));
assert.equal(latest.host.phase, 'lobby');
assert.ok(latest.host.players.every((p) => p.wins === 0));
guest.close();
await new Promise((r) => setTimeout(r, 200));
assert.equal(latest.host.players.length, 2, 'leaving player is removed');
host.close();
await new Promise((r) => setTimeout(r, 200));
assert.equal(rooms.rooms.size, 0, 'empty rooms are cleaned up');

console.log('server/test/smoke.mjs: all checks passed');
rooms.stop();
server.close();
process.exit(0);
