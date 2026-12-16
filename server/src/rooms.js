import { Game, MAX_PLAYERS } from '../../shared/game.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TICK_MS = 33;

export class RoomManager {
  constructor(io, store) {
    this.io = io;
    this.store = store;
    this.rooms = new Map();
    this.byPlayer = new Map(); // socket id -> room code
    this.last = Date.now();
    this.n = 0;
  }

  start() {
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stop() {
    clearInterval(this.timer);
  }

  newCode() {
    for (let tries = 0; tries < 50; tries++) {
      let code = '';
      for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('No free room codes');
  }

  roomOf(socket) {
    const code = this.byPlayer.get(socket.id);
    return code ? this.rooms.get(code) : null;
  }

  displayName(socket) {
    return socket.data.user ? socket.data.user.name : socket.data.guestName;
  }

  create(socket, settings) {
    this.leave(socket);
    const code = this.newCode();
    const game = new Game({ settings });
    const room = { code, game, members: new Map(), chat: [], recorded: false };
    this.rooms.set(code, room);
    game.addPlayer(socket.id, this.displayName(socket));
    game.hostId = socket.id;
    this.attach(room, socket);
    return { ok: true, code };
  }

  join(socket, rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'No room with that code.' };
    if (this.byPlayer.get(socket.id) === code) return { ok: true, code };
    if (room.game.phase !== 'lobby') return { ok: false, error: 'That match already started.' };
    if (room.game.players.size >= MAX_PLAYERS) return { ok: false, error: 'That room is full.' };
    this.leave(socket);
    room.game.addPlayer(socket.id, this.displayName(socket));
    this.attach(room, socket);
    this.say(room, `${this.displayName(socket)} joined`);
    return { ok: true, code };
  }

  attach(room, socket) {
    room.members.set(socket.id, { socket, userId: socket.data.user ? socket.data.user.id : null });
    this.byPlayer.set(socket.id, room.code);
    socket.join(room.code);
    socket.emit('chat:history', room.chat.slice(-30));
    this.broadcast(room);
  }

  leave(socket) {
    const room = this.roomOf(socket);
    this.byPlayer.delete(socket.id);
    if (!room) return;
    socket.leave(room.code);
    const name = room.game.players.get(socket.id)?.name;
    room.members.delete(socket.id);
    room.game.removePlayer(socket.id);
    if (name && room.members.size) this.say(room, `${name} left`);
    this.recordIfDone(room);
    this.cleanup(room);
    if (this.rooms.has(room.code)) this.broadcast(room);
  }

  cleanup(room) {
    if (room.members.size === 0) this.rooms.delete(room.code);
  }

  isHost(room, socket) {
    return room.game.hostId === socket.id;
  }

  settings(socket, s) {
    const room = this.roomOf(socket);
    if (!room || !this.isHost(room, socket)) return;
    room.game.updateSettings(s || {});
    this.broadcast(room);
  }

  addBot(socket) {
    const room = this.roomOf(socket);
    if (!room || !this.isHost(room, socket)) return;
    room.game.addBot();
    this.broadcast(room);
  }

  removeBot(socket, id) {
    const room = this.roomOf(socket);
    if (!room || !this.isHost(room, socket) || room.game.phase !== 'lobby') return;
    const p = room.game.players.get(String(id));
    if (p && p.bot) room.game.removePlayer(p.id);
    this.broadcast(room);
  }

  startMatch(socket) {
    const room = this.roomOf(socket);
    if (!room || !this.isHost(room, socket)) return { ok: false, error: 'Only the host can start.' };
    if (room.game.players.size < 2) return { ok: false, error: 'Add a friend or a bot first.' };
    room.recorded = false;
    const ok = room.game.start();
    this.broadcast(room);
    return { ok };
  }

  again(socket) {
    const room = this.roomOf(socket);
    if (!room || !this.isHost(room, socket) || room.game.phase !== 'matchover') return;
    room.game.reset();
    this.broadcast(room);
  }

  endMatch(socket) {
    const room = this.roomOf(socket);
    if (!room || !this.isHost(room, socket)) return;
    room.game.endMatch();
    this.broadcast(room);
  }

  input(socket, i) {
    const room = this.roomOf(socket);
    if (room) room.game.setInput(socket.id, i);
  }

  bump(socket) {
    const room = this.roomOf(socket);
    if (room) room.game.bump(socket.id);
  }

  chat(socket, text) {
    const room = this.roomOf(socket);
    if (!room) return;
    const now = Date.now();
    if (now - (socket.data.lastChat || 0) < 400) return;
    socket.data.lastChat = now;
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!clean) return;
    const player = room.game.players.get(socket.id);
    const msg = {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      name: player ? player.name : this.displayName(socket),
      color: player ? player.color : '#ffffff',
      text: clean,
      t: now,
    };
    this.push(room, msg);
  }

  say(room, text) {
    this.push(room, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, sys: true, text, t: Date.now() });
  }

  push(room, msg) {
    room.chat.push(msg);
    if (room.chat.length > 60) room.chat.shift();
    this.io.to(room.code).emit('chat', msg);
  }

  broadcast(room) {
    this.io.to(room.code).emit('state', { ...room.game.snapshot(), code: room.code });
  }

  recordIfDone(room) {
    const g = room.game;
    if (g.phase !== 'matchover' || room.recorded) return;
    room.recorded = true;
    if (g.round < 1) return;
    for (const [id, m] of room.members) {
      if (!m.userId) continue;
      const p = g.players.get(id);
      if (!p) continue;
      this.store
        .recordMatch(m.userId, { won: g.matchWinners.includes(id), roundsWon: p.wins })
        .catch((e) => console.error('recordMatch failed', e.message));
    }
  }

  tick() {
    const now = Date.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.n += 1;
    for (const room of [...this.rooms.values()]) {
      const g = room.game;
      g.tick(dt);
      this.recordIfDone(room);
      const humans = [...g.players.values()].some((p) => !p.bot);
      if (!humans) {
        this.rooms.delete(room.code);
        continue;
      }
      const busy = g.phase === 'countdown' || g.phase === 'playing' || g.phase === 'roundover';
      if (busy || g.events.length || this.n % 3 === 0) this.broadcast(room);
    }
  }
}
