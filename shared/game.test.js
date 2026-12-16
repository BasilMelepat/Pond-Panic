// Fast, dependency-free checks of the game rules. Run with: node shared/game.test.js
import assert from 'node:assert/strict';
import { Game, MAX_PLAYERS, sanitizeSettings, WORLD } from './game.js';

// settings are sanitized
assert.deepEqual(sanitizeSettings({ speed: 99, fuse: 'x', rounds: 7 }), { speed: 1, fuse: 'auto', rounds: 5 });
assert.equal(sanitizeSettings({ fuse: '8' }).fuse, 8);

// lobby rules
const g = new Game({ settings: { fuse: 3, rounds: 3, speed: 1.2 } });
g.addPlayer('me', 'Me');
assert.equal(g.hostId, 'me');
assert.equal(g.start(), false, 'cannot start alone');
for (let i = 0; i < 10; i++) g.addBot();
assert.equal(g.players.size, MAX_PLAYERS, 'room caps at max players');
for (const p of [...g.players.values()].filter((p) => p.bot).slice(2)) g.removePlayer(p.id);
assert.equal(g.players.size, 3);

// full match with only bots playing (the human stands still), fixed timestep
assert.equal(g.start(), true);
assert.equal(g.phase, 'countdown');
const seen = new Set();
let ticks = 0;
while (g.phase !== 'matchover' && ticks < 30 * 600) {
  g.tick(1 / 30);
  ticks++;
  for (const p of g.players.values()) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), 'positions stay finite');
    assert.ok(p.x >= 0 && p.x <= WORLD.w && p.y >= 0 && p.y <= WORLD.h, 'players stay in the pond');
  }
  for (const e of g.events) seen.add(e.type);
  g.events = [];
  if (g.phase === 'playing') {
    assert.ok(g.alivePlayers().length >= 2, 'a round never runs with fewer than two players alive');
    assert.ok(g.players.get(g.holder)?.alive, 'duck is always held by someone alive');
  }
}
assert.equal(g.phase, 'matchover', 'match finishes');
assert.equal(g.round, 3, 'plays exactly the configured rounds');
for (const t of ['round', 'go', 'boom', 'roundend', 'match']) assert.ok(seen.has(t), `emits ${t}`);
const totalWins = [...g.players.values()].reduce((s, p) => s + p.wins, 0);
assert.ok(totalWins <= 3 && totalWins >= 1, 'round wins are tallied');
assert.ok(g.matchWinners.length >= 1, 'has a match winner');

// back to lobby keeps players, clears scores
g.reset();
assert.equal(g.phase, 'lobby');
assert.equal(g.players.size, 3);
assert.ok([...g.players.values()].every((p) => p.wins === 0 && p.alive));

// human bump passes the duck
const h = new Game({ settings: { fuse: 12, rounds: 3 } });
h.addPlayer('a', 'A');
h.addPlayer('b', 'B');
h.start();
while (h.phase === 'countdown') h.tick(1 / 30);
h.holder = 'a';
const A = h.players.get('a');
const B = h.players.get('b');
A.x = 500; A.y = 300; B.x = 540; B.y = 300;
A.noBumpUntil = 0;
h.bump('a');
h.tick(1 / 30);
assert.equal(h.holder, 'b', 'bump passes the duck to a nearby player');
// the new holder cannot instantly bounce it back
h.bump('b');
h.tick(1 / 30);
assert.equal(h.holder, 'b', 'bump-back is blocked for a moment');

// a bump with nobody near misses and keeps the duck
const m = new Game({ settings: { fuse: 12 } });
m.addPlayer('a', 'A');
m.addPlayer('b', 'B');
m.start();
while (m.phase === 'countdown') m.tick(1 / 30);
m.holder = 'a';
m.players.get('a').x = 100; m.players.get('a').y = 100;
m.players.get('b').x = 1000; m.players.get('b').y = 600;
m.bump('a');
m.tick(1 / 30);
assert.equal(m.holder, 'a', 'whiff keeps the duck');

// leaving mid match: holder leaves, duck moves on; last one standing ends the round
const l = new Game({ settings: { fuse: 12 } });
l.addPlayer('a', 'A');
l.addPlayer('b', 'B');
l.addPlayer('c', 'C');
l.start();
while (l.phase === 'countdown') l.tick(1 / 30);
l.holder = 'a';
l.removePlayer('a');
assert.ok(['b', 'c'].includes(l.holder), 'duck moves to a remaining player');
l.removePlayer('b');
assert.equal(l.phase, 'roundover');
assert.equal(l.roundWinner, 'c');
assert.equal(l.hostId, 'c', 'host passes to a remaining human');

// input is sanitized
const s = new Game();
s.addPlayer('a', 'A');
s.setInput('a', { dx: 99, dy: 'abc', boost: 1 });
assert.deepEqual(s.players.get('a').input, { dx: 1, dy: 0, boost: true });

console.log('shared/game.test.js: all checks passed');
