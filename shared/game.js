// Shared game rules for Pond Panic.
// This file has no browser or server dependencies. The Node server runs it as the
// authoritative simulation, and the browser runs the very same code for offline
// practice mode against bots.

export const WORLD = { w: 1200, h: 720 };
export const ROCKS = [
  { x: 300, y: 210, r: 46 },
  { x: 900, y: 510, r: 56 },
  { x: 600, y: 360, r: 34 },
];
export const PLAYER_R = 22;
export const MAX_PLAYERS = 8;
export const BUMP_RANGE = 84;
export const COLORS = [
  '#ff6b6b', '#4dabf7', '#69db7c', '#da77f2',
  '#ffa94d', '#38d9a9', '#f783ac', '#a9e34b',
];
export const OPTIONS = {
  speed: [0.85, 1, 1.2],
  fuse: ['auto', 3, 5, 8, 12],
  rounds: [3, 5, 10, 0], // 0 means unlimited
};
export const DEFAULT_SETTINGS = { speed: 1, fuse: 'auto', rounds: 5 };

const BOT_NAMES = ['Quackers', 'Waddles', 'Puddles', 'Beaky', 'Splash', 'Feathers', 'Nugget', 'Mallard'];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const r1 = (v) => Math.round(v * 10) / 10;
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

export function sanitizeSettings(s = {}, base = DEFAULT_SETTINGS) {
  const out = { ...base };
  const speed = Number(s.speed);
  if (OPTIONS.speed.includes(speed)) out.speed = speed;
  const fuse = s.fuse === 'auto' ? 'auto' : Number(s.fuse);
  if (OPTIONS.fuse.includes(fuse)) out.fuse = fuse;
  const rounds = Number(s.rounds);
  if (OPTIONS.rounds.includes(rounds)) out.rounds = rounds;
  return out;
}

export class Game {
  constructor({ hostId = null, settings = {} } = {}) {
    this.hostId = hostId;
    this.settings = sanitizeSettings(settings);
    this.players = new Map();
    this.botSeq = 0;
    this.reset();
  }

  // ---------- lobby management ----------

  reset() {
    this.phase = 'lobby'; // lobby | countdown | playing | roundover | matchover
    this.round = 0;
    this.timer = 0;
    this.fuse = 0;
    this.fuseMax = 1;
    this.holder = null;
    this.roundWinner = null;
    this.matchWinners = [];
    this.events = [];
    this.clock = 0;
    for (const p of this.players.values()) {
      p.wins = 0;
      p.alive = true;
      p.vx = 0;
      p.vy = 0;
      p.stamina = 1;
    }
  }

  addPlayer(id, name, { bot = false } = {}) {
    if (this.phase !== 'lobby' || this.players.size >= MAX_PLAYERS) return null;
    const used = new Set([...this.players.values()].map((p) => p.color));
    const color = COLORS.find((c) => !used.has(c)) || COLORS[0];
    const p = {
      id,
      name,
      bot,
      color,
      x: WORLD.w / 2,
      y: WORLD.h / 2,
      vx: 0,
      vy: 0,
      face: 0,
      alive: true,
      stamina: 1,
      wins: 0,
      bumpCd: 0,
      noBumpUntil: 0,
      wantBump: false,
      input: { dx: 0, dy: 0, boost: false },
      ai: { react: -1, seed: Math.random() * 10, wx: WORLD.w / 2, wy: WORLD.h / 2, next: 0 },
    };
    this.players.set(id, p);
    if (!this.hostId && !bot) this.hostId = id;
    return p;
  }

  addBot() {
    if (this.phase !== 'lobby' || this.players.size >= MAX_PLAYERS) return null;
    const name = BOT_NAMES[this.botSeq % BOT_NAMES.length];
    this.botSeq += 1;
    return this.addPlayer(`bot${this.botSeq}`, name, { bot: true });
  }

  removePlayer(id) {
    if (!this.players.has(id)) return;
    this.players.delete(id);
    if (this.hostId === id) {
      const next = [...this.players.values()].find((p) => !p.bot);
      this.hostId = next ? next.id : null;
    }
    if (this.phase === 'countdown' || this.phase === 'playing') {
      const alive = this.alivePlayers();
      if (alive.length <= 1) {
        this.endRound(alive[0] || null);
      } else if (this.holder === id) {
        this.holder = alive[Math.floor(Math.random() * alive.length)].id;
        this.fuse = this.nextFuse(alive.length);
        this.fuseMax = this.fuse;
      }
    }
  }

  updateSettings(s) {
    if (this.phase !== 'lobby') return;
    this.settings = sanitizeSettings(s, this.settings);
  }

  setInput(id, i = {}) {
    const p = this.players.get(id);
    if (!p) return;
    p.input = {
      dx: clamp(num(i.dx), -1, 1),
      dy: clamp(num(i.dy), -1, 1),
      boost: !!i.boost,
    };
  }

  bump(id) {
    const p = this.players.get(id);
    if (p) p.wantBump = true;
  }

  start() {
    if (this.phase !== 'lobby' || this.players.size < 2) return false;
    for (const p of this.players.values()) p.wins = 0;
    this.round = 0;
    this.matchWinners = [];
    this.beginRound();
    return true;
  }

  endMatch() {
    if (this.phase === 'countdown' || this.phase === 'playing' || this.phase === 'roundover') {
      this.finishMatch();
    }
  }

  // ---------- round flow ----------

  alivePlayers() {
    return [...this.players.values()].filter((p) => p.alive);
  }

  nextFuse(aliveCount) {
    if (this.settings.fuse === 'auto') {
      return clamp(3.2 + aliveCount * 0.9 + rand(-0.8, 0.8), 4.5, 9.5);
    }
    return this.settings.fuse;
  }

  beginRound() {
    const all = [...this.players.values()];
    if (all.length < 2) {
      this.finishMatch();
      return;
    }
    this.round += 1;
    const n = all.length;
    const offset = Math.random() * Math.PI * 2;
    all.forEach((p, i) => {
      const a = offset + (i / n) * Math.PI * 2;
      p.x = WORLD.w / 2 + Math.cos(a) * 250;
      p.y = WORLD.h / 2 + Math.sin(a) * 250;
      p.vx = 0;
      p.vy = 0;
      p.face = a + Math.PI;
      p.alive = true;
      p.stamina = 1;
      p.bumpCd = 0;
      p.noBumpUntil = 0;
      p.wantBump = false;
      p.ai.react = -1;
    });
    this.holder = all[Math.floor(Math.random() * n)].id;
    this.fuse = this.nextFuse(n);
    this.fuseMax = this.fuse;
    this.roundWinner = null;
    this.phase = 'countdown';
    this.timer = 3;
    this.events.push({ type: 'round', round: this.round });
  }

  endRound(winner) {
    this.phase = 'roundover';
    this.timer = 3.6;
    this.holder = null;
    this.roundWinner = winner ? winner.id : null;
    if (winner) winner.wins += 1;
    this.events.push({ type: 'roundend', winner: this.roundWinner });
  }

  finishMatch() {
    this.phase = 'matchover';
    this.holder = null;
    let max = 0;
    for (const p of this.players.values()) max = Math.max(max, p.wins);
    this.matchWinners = max > 0 ? [...this.players.values()].filter((p) => p.wins === max).map((p) => p.id) : [];
    this.events.push({ type: 'match' });
  }

  explode() {
    const h = this.players.get(this.holder);
    if (h) {
      h.alive = false;
      this.events.push({ type: 'boom', id: h.id, x: r1(h.x), y: r1(h.y), color: h.color });
    }
    const alive = this.alivePlayers();
    if (alive.length <= 1) {
      this.endRound(alive[0] || null);
      return;
    }
    const next = alive[Math.floor(Math.random() * alive.length)];
    this.holder = next.id;
    next.noBumpUntil = this.clock + 0.6;
    this.fuse = this.nextFuse(alive.length);
    this.fuseMax = this.fuse;
    this.events.push({ type: 'duck', id: next.id });
  }

  // ---------- simulation ----------

  tick(dt) {
    this.clock += dt;
    if (this.phase === 'countdown') {
      for (const p of this.players.values()) p.wantBump = false;
      this.timer -= dt;
      if (this.timer <= 0) {
        this.phase = 'playing';
        this.events.push({ type: 'go' });
      }
    } else if (this.phase === 'playing') {
      this.simulate(dt);
    } else if (this.phase === 'roundover') {
      this.timer -= dt;
      if (this.timer <= 0) {
        const limit = this.settings.rounds;
        if ((limit > 0 && this.round >= limit) || this.players.size < 2) this.finishMatch();
        else this.beginRound();
      }
    }
  }

  simulate(dt) {
    const alive = this.alivePlayers();
    const speedMul = this.settings.speed;

    for (const p of alive) {
      const inp = p.bot ? this.botInput(p, alive, dt) : p.input;
      let dx = inp.dx;
      let dy = inp.dy;
      let len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
        len = 1;
      }
      const moving = len > 0.15;
      const boosting = inp.boost && moving && p.stamina > 0.04;
      let sp = 235 * speedMul * (this.holder === p.id ? 1.06 : 1);
      if (boosting) {
        sp *= 1.55;
        p.stamina = Math.max(0, p.stamina - dt * 0.85);
      } else {
        p.stamina = Math.min(1, p.stamina + dt * (moving ? 0.28 : 0.45));
      }
      const k = Math.min(1, 9 * dt);
      p.vx += (dx * sp - p.vx) * k;
      p.vy += (dy * sp - p.vy) * k;
      if (moving) p.face = Math.atan2(dy, dx);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.bumpCd = Math.max(0, p.bumpCd - dt);

      if (p.wantBump) {
        p.wantBump = false;
        if (this.holder === p.id && p.bumpCd <= 0 && this.clock >= p.noBumpUntil) {
          this.doBump(p, alive);
        }
      }
    }

    // player vs player
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER_R * 2;
        if (d < min && d > 0.001) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }

    // rocks and walls
    for (const p of alive) {
      for (const rock of ROCKS) {
        const dx = p.x - rock.x;
        const dy = p.y - rock.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const min = PLAYER_R + rock.r;
        if (d < min) {
          const nx = dx / d;
          const ny = dy / d;
          p.x = rock.x + nx * min;
          p.y = rock.y + ny * min;
          const vn = p.vx * nx + p.vy * ny;
          if (vn < 0) {
            p.vx -= vn * nx * 1.3;
            p.vy -= vn * ny * 1.3;
          }
        }
      }
      if (p.x < PLAYER_R) { p.x = PLAYER_R; p.vx = Math.abs(p.vx) * 0.3; }
      if (p.x > WORLD.w - PLAYER_R) { p.x = WORLD.w - PLAYER_R; p.vx = -Math.abs(p.vx) * 0.3; }
      if (p.y < PLAYER_R) { p.y = PLAYER_R; p.vy = Math.abs(p.vy) * 0.3; }
      if (p.y > WORLD.h - PLAYER_R) { p.y = WORLD.h - PLAYER_R; p.vy = -Math.abs(p.vy) * 0.3; }
    }

    this.fuse -= dt;
    if (this.fuse <= 0) this.explode();
  }

  doBump(p, alive) {
    let target = null;
    let best = BUMP_RANGE;
    for (const o of alive) {
      if (o === p) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d < best) {
        best = d;
        target = o;
      }
    }
    p.bumpCd = 0.4;
    if (target) {
      const nx = (target.x - p.x) / (best || 1);
      const ny = (target.y - p.y) / (best || 1);
      target.vx += nx * 640;
      target.vy += ny * 640;
      p.vx -= nx * 140;
      p.vy -= ny * 140;
      this.holder = target.id;
      target.noBumpUntil = this.clock + 0.55;
      this.events.push({ type: 'pass', from: p.id, to: target.id, x: r1(target.x), y: r1(target.y) });
    } else {
      p.vx += Math.cos(p.face) * 300;
      p.vy += Math.sin(p.face) * 300;
      this.events.push({ type: 'whiff', id: p.id });
    }
  }

  botInput(p, alive, dt) {
    const ai = p.ai;
    const inp = { dx: 0, dy: 0, boost: false };
    const others = alive.filter((o) => o !== p);
    if (!others.length) return inp;

    if (this.holder === p.id) {
      let t = others[0];
      let bd = Infinity;
      for (const o of others) {
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (d < bd) {
          bd = d;
          t = o;
        }
      }
      const d = bd || 1;
      inp.dx = (t.x - p.x) / d;
      inp.dy = (t.y - p.y) / d;
      inp.boost = d > 150 && p.stamina > 0.5;
      if (d < BUMP_RANGE - 12) {
        if (ai.react < 0) ai.react = rand(0.1, 0.38);
        ai.react -= dt;
        if (ai.react <= 0) {
          p.wantBump = true;
          ai.react = -1;
        }
      } else {
        ai.react = -1;
      }
      return inp;
    }

    const h = this.players.get(this.holder);
    if (h && h.alive) {
      const dx = p.x - h.x;
      const dy = p.y - h.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 360) {
        let fx = dx / d;
        let fy = dy / d;
        const cx = WORLD.w / 2 - p.x;
        const cy = WORLD.h / 2 - p.y;
        const cd = Math.hypot(cx, cy) || 1;
        const edge = Math.min(p.x, WORLD.w - p.x, p.y, WORLD.h - p.y);
        const pull = clamp(1 - edge / 170, 0, 1) * 1.4;
        fx += (cx / cd) * pull;
        fy += (cy / cd) * pull;
        const side = Math.sin(this.clock * 1.7 + ai.seed) * 0.5;
        const sx = fx - fy * side;
        const sy = fy + fx * side;
        const sl = Math.hypot(sx, sy) || 1;
        inp.dx = sx / sl;
        inp.dy = sy / sl;
        inp.boost = d < 190 && p.stamina > 0.3;
        return inp;
      }
    }
    // wander
    if (this.clock >= ai.next || Math.hypot(ai.wx - p.x, ai.wy - p.y) < 40) {
      ai.wx = rand(140, WORLD.w - 140);
      ai.wy = rand(120, WORLD.h - 120);
      ai.next = this.clock + rand(1.5, 3.5);
    }
    const wx = ai.wx - p.x;
    const wy = ai.wy - p.y;
    const wd = Math.hypot(wx, wy) || 1;
    inp.dx = (wx / wd) * 0.6;
    inp.dy = (wy / wd) * 0.6;
    return inp;
  }

  // ---------- output ----------

  snapshot() {
    const events = this.events;
    this.events = [];
    return {
      phase: this.phase,
      round: this.round,
      timer: r1(Math.max(0, this.timer)),
      fuse: r1(Math.max(0, this.fuse)),
      fuseMax: r1(this.fuseMax),
      holder: this.holder,
      hostId: this.hostId,
      settings: this.settings,
      roundWinner: this.roundWinner,
      matchWinners: this.matchWinners,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        bot: p.bot,
        color: p.color,
        x: r1(p.x),
        y: r1(p.y),
        face: Math.round(p.face * 100) / 100,
        alive: p.alive,
        stamina: Math.round(p.stamina * 100) / 100,
        wins: p.wins,
      })),
      ev: events,
    };
  }
}
