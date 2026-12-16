import { WORLD, ROCKS, PLAYER_R } from '../../shared/game.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const PADS = [
  { x: 120, y: 120, r: 38, a: 0.6 }, { x: 1080, y: 150, r: 44, a: 2.1 },
  { x: 180, y: 590, r: 46, a: 4.0 }, { x: 1010, y: 640, r: 36, a: 1.2 },
  { x: 470, y: 90, r: 30, a: 5.1 }, { x: 760, y: 640, r: 34, a: 3.3 },
  { x: 90, y: 360, r: 28, a: 0.2 }, { x: 1130, y: 400, r: 30, a: 2.8 },
  { x: 640, y: 170, r: 26, a: 1.7 }, { x: 420, y: 560, r: 28, a: 4.6 },
];
const RIPPLES = [
  { x: 250, y: 400 }, { x: 560, y: 560 }, { x: 800, y: 220 },
  { x: 980, y: 350 }, { x: 420, y: 300 }, { x: 700, y: 470 },
];

export function createView() {
  return { particles: [], shake: 0, last: performance.now() };
}

// Blend the last two server snapshots so motion looks smooth between 30Hz updates.
export function sample(feed, now) {
  const snaps = feed.snaps;
  if (!snaps.length) return null;
  const latest = snaps[snaps.length - 1];
  const rt = now - 90;
  let players = latest.s.players;
  if (snaps.length > 1 && rt < latest.rt) {
    let a = snaps[0];
    let b = snaps[1];
    for (let i = snaps.length - 1; i > 0; i--) {
      if (snaps[i - 1].rt <= rt) {
        a = snaps[i - 1];
        b = snaps[i];
        break;
      }
    }
    const t = clamp((rt - a.rt) / (b.rt - a.rt || 1), 0, 1);
    const prev = new Map(a.s.players.map((p) => [p.id, p]));
    players = b.s.players.map((p) => {
      const q = prev.get(p.id);
      return q ? { ...p, x: q.x + (p.x - q.x) * t, y: q.y + (p.y - q.y) * t } : p;
    });
  }
  return { s: latest.s, rt: latest.rt, players };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPond(ctx, t) {
  ctx.save();
  roundRect(ctx, 0, 0, WORLD.w, WORLD.h, 36);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  g.addColorStop(0, '#13808a');
  g.addColorStop(1, '#0b5560');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);

  RIPPLES.forEach((rp, i) => {
    for (let k = 0; k < 2; k++) {
      const phase = (t * 0.18 + i * 0.17 + k * 0.5) % 1;
      ctx.strokeStyle = `rgba(190,245,240,${(1 - phase) * 0.16})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, 20 + phase * 110, 10 + phase * 55, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  });

  for (const p of PADS) {
    ctx.save();
    ctx.translate(p.x, p.y + Math.sin(t + p.a) * 2);
    ctx.rotate(p.a);
    ctx.fillStyle = '#2f9e5b';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, p.r, 0.25, Math.PI * 2 - 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#237a45';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  for (const r of ROCKS) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(r.x + 6, r.y + r.r * 0.75, r.r * 1.05, r.r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const rg = ctx.createRadialGradient(r.x - r.r * 0.3, r.y - r.r * 0.35, r.r * 0.1, r.x, r.y, r.r);
    rg.addColorStop(0, '#c7d0d4');
    rg.addColorStop(1, '#6d7b82');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#55636a';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();

  roundRect(ctx, 0, 0, WORLD.w, WORLD.h, 36);
  ctx.strokeStyle = '#2b6a52';
  ctx.lineWidth = 12;
  ctx.stroke();
  ctx.strokeStyle = '#8bd3a0';
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawDuck(ctx, x, y, s, t, hot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  if (hot > 0) {
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
    g.addColorStop(0, `rgba(255,90,70,${0.55 * hot})`);
    g.addColorStop(1, 'rgba(255,90,70,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffd23f';
  ctx.strokeStyle = '#c99700';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-2, 6, 17, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-16, 4);
  ctx.lineTo(-25, -2);
  ctx.lineTo(-15, 11);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(9, -7, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ff8a3d';
  ctx.beginPath();
  ctx.moveTo(16, -8);
  ctx.lineTo(26, -5);
  ctx.lineTo(16, -2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1b1b1b';
  ctx.beginPath();
  ctx.arc(11, -9, 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2b800';
  ctx.beginPath();
  ctx.ellipse(-4, 6, 9, 5, -0.3, 0, Math.PI * 2);
  ctx.fill();
  // fuse wire and spark
  ctx.strokeStyle = '#6b4a2b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(7, -15);
  ctx.quadraticCurveTo(2, -24, 8, -30);
  ctx.stroke();
  const flick = 0.7 + Math.sin(t * 40) * 0.3;
  ctx.fillStyle = `rgba(255,${150 + Math.sin(t * 31) * 60},40,${flick})`;
  ctx.beginPath();
  ctx.arc(8, -31, 4 + Math.sin(t * 37) * 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, p, o) {
  const R = PLAYER_R;
  const dx = Math.cos(p.face);
  const dy = Math.sin(p.face);
  const px = -dy;
  const py = dx;

  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + R * 0.8, R, R * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  if (o.isYou) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -o.t * 18;
    ctx.beginPath();
    ctx.arc(p.x, p.y, R + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // beak
  ctx.fillStyle = '#ff9a3d';
  ctx.beginPath();
  ctx.moveTo(p.x + dx * (R - 3) + px * 7, p.y + dy * (R - 3) + py * 7);
  ctx.lineTo(p.x + dx * (R + 11), p.y + dy * (R + 11));
  ctx.lineTo(p.x + dx * (R - 3) - px * 7, p.y + dy * (R - 3) - py * 7);
  ctx.closePath();
  ctx.fill();

  // body
  ctx.fillStyle = p.color;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.arc(p.x - dx * 6, p.y - dy * 6, R * 0.55, 0, Math.PI * 2);
  ctx.fill();

  // eyes
  for (const side of [-1, 1]) {
    const ex = p.x + dx * 8 + px * 7 * side;
    const ey = p.y + dy * 8 + py * 7 * side;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex, ey, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#152028';
    ctx.beginPath();
    ctx.arc(ex + dx * 1.8, ey + dy * 1.8, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // name
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.fillStyle = '#fff';
  const ly = p.y + R + (o.isHolder ? 34 : 20);
  ctx.strokeText(p.name, p.x, ly);
  ctx.fillText(p.name, p.x, ly);

  if (o.isYou) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(p.x - 20, ly + 6, 40, 5);
    ctx.fillStyle = p.stamina > 0.25 ? '#7be0ff' : '#ff9a7b';
    ctx.fillRect(p.x - 20, ly + 6, 40 * p.stamina, 5);
  }

  if (o.isHolder) {
    const urgency = o.fuseLeft < 3 ? 1 - o.fuseLeft / 3 : 0;
    const flash = o.fuseLeft < 2 ? (Math.sin(o.t * 22) > 0 ? 1 : 0.35) : 1;
    const frac = clamp(o.fuseLeft / o.fuseMax, 0, 1);
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, R + 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${255},${Math.round(210 - 130 * (1 - frac))},${Math.round(60 * frac)},${flash})`;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(p.x, p.y, R + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.stroke();
    ctx.lineCap = 'butt';
    drawDuck(ctx, p.x, p.y - R - 30 + Math.sin(o.t * 6) * 3, 1, o.t, urgency);
  }
}

function spawnBoom(view, e) {
  const colors = [e.color || '#ff6b6b', '#ffd23f', '#ff8a3d', '#ffffff'];
  for (let i = 0; i < 44; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 80 + Math.random() * 380;
    view.particles.push({
      x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0.6 + Math.random() * 0.6, max: 1.2,
      size: 3 + Math.random() * 6, color: colors[i % colors.length],
    });
  }
  view.particles.push({ x: e.x, y: e.y, vx: 0, vy: 0, life: 0.5, max: 0.5, ring: true, size: 10, color: '#ffd23f' });
  view.shake = 0.5;
}

function spawnFeathers(view, e) {
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 60 + Math.random() * 160;
    view.particles.push({
      x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
      life: 0.5 + Math.random() * 0.4, max: 0.9, size: 3 + Math.random() * 3, color: '#fff7c2',
    });
  }
}

function drawParticles(ctx, view, dt) {
  const next = [];
  for (const p of view.particles) {
    p.life -= dt;
    if (p.life <= 0) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
    const a = clamp(p.life / p.max, 0, 1);
    ctx.globalAlpha = a;
    if (p.ring) {
      const grow = 1 - p.life / p.max;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 8 * a;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 20 + grow * 150, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    next.push(p);
  }
  view.particles = next;
}

export function draw(ctx, cw, ch, feed, view) {
  const now = performance.now();
  const dt = Math.min(0.05, (now - view.last) / 1000);
  view.last = now;
  const t = now / 1000;

  for (const e of feed.events.splice(0)) {
    if (e.type === 'boom') spawnBoom(view, e);
    else if (e.type === 'pass') spawnFeathers(view, e);
  }
  view.shake = Math.max(0, view.shake - dt);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#062a31';
  ctx.fillRect(0, 0, cw, ch);

  const scale = Math.min(cw / WORLD.w, ch / WORLD.h);
  const ox = (cw - WORLD.w * scale) / 2;
  const oy = (ch - WORLD.h * scale) / 2;
  const sh = view.shake * 18;
  ctx.setTransform(scale, 0, 0, scale, ox + (Math.random() - 0.5) * sh * scale, oy + (Math.random() - 0.5) * sh * scale);

  drawPond(ctx, t);

  const smp = sample(feed, now);
  if (!smp) return;
  const { s, players } = smp;
  const fuseLeft = s.phase === 'playing' ? Math.max(0, s.fuse - (now - smp.rt) / 1000) : s.fuse;

  const live = players.filter((p) => p.alive).sort((a, b) => a.y - b.y);
  for (const p of live) {
    drawPlayer(ctx, p, {
      t,
      isYou: p.id === feed.you,
      isHolder: p.id === s.holder && (s.phase === 'playing' || s.phase === 'countdown'),
      fuseLeft,
      fuseMax: s.fuseMax,
    });
  }
  drawParticles(ctx, view, dt);

  // top banner: who has the duck and how long is left on the fuse
  if (s.phase === 'playing' && s.holder) {
    const holder = players.find((p) => p.id === s.holder);
    const youHold = s.holder === feed.you;
    const w = 380;
    const x = WORLD.w / 2 - w / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    roundRect(ctx, x, 22, w, 16, 8);
    ctx.fill();
    const frac = clamp(fuseLeft / s.fuseMax, 0, 1);
    ctx.fillStyle = frac > 0.4 ? '#ffd23f' : '#ff5a4f';
    roundRect(ctx, x, 22, Math.max(16, w * frac), 16, 8);
    ctx.fill();
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.fillStyle = youHold ? '#ffe27a' : '#ffffff';
    const label = youHold ? 'YOU HAVE THE DUCK! Bump someone!' : `${holder ? holder.name : '?'} has the duck`;
    ctx.strokeText(label, WORLD.w / 2, 68);
    ctx.fillText(label, WORLD.w / 2, 68);
  }
}
