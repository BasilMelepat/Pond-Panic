import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import compression from 'compression';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';

import { createStore } from './db.js';
import { authRouter } from './auth.js';
import { RoomManager } from './rooms.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
dotenv.config({ path: path.join(root, '.env') });

const isProd = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3001;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || '';

let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  if (isProd) throw new Error('JWT_SECRET is required in production');
  JWT_SECRET = crypto.randomBytes(32).toString('hex');
  console.warn('[auth] JWT_SECRET not set. Using a temporary secret (logins reset on restart).');
}

const cleanName = (raw) => {
  const n = String(raw ?? '')
    .replace(/[^\p{L}\p{N} _.-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 14);
  return n || `Guest${Math.floor(100 + Math.random() * 900)}`;
};

export async function createApp() {
  const store = await createStore(process.env.MONGODB_URI, { requireDb: isProd });

  const app = express();
  if (isProd) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(compression());
  if (CLIENT_ORIGIN) app.use(cors({ origin: CLIENT_ORIGIN.split(','), credentials: false }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, db: store.kind }));
  app.use('/api/auth', authRouter(store, JWT_SECRET));
  app.get('/api/leaderboard', async (_req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json({ players: await store.topPlayers(10) });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Could not load leaderboard.' });
    }
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Serve the built React app (npm run build)
  const dist = path.join(root, 'client', 'dist');
  if (fs.existsSync(dist)) {
    app.use(
      express.static(dist, {
        index: false,
        setHeaders(res, file) {
          const base = path.basename(file);
          if (file.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (base === 'sw.js' || base.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
          if (base === 'sw.js') res.setHeader('Service-Worker-Allowed', '/');
        },
      }),
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/socket.io')) return next();
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) =>
      res.type('text/plain').send('Pond Panic server is running. Build the client with "npm run build" or run "npm run dev".'),
    );
  }

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: CLIENT_ORIGIN ? { origin: CLIENT_ORIGIN.split(',') } : undefined,
    pingInterval: 10000,
    pingTimeout: 8000,
    maxHttpBufferSize: 1e4,
  });

  io.use(async (socket, next) => {
    try {
      const { token, name } = socket.handshake.auth || {};
      if (token) {
        const payload = jwt.verify(token, JWT_SECRET);
        const user = await store.findById(payload.sub);
        if (!user) return next(new Error('Invalid token'));
        socket.data.user = { id: user.id, name: user.username };
      } else {
        socket.data.user = null;
        socket.data.guestName = cleanName(name);
      }
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  const rooms = new RoomManager(io, store);
  rooms.start();

  io.on('connection', (socket) => {
    const ack = (cb) => (typeof cb === 'function' ? cb : () => {});

    socket.on('room:create', (cfg, cb) => ack(cb)(rooms.create(socket, cfg?.settings)));
    socket.on('room:join', (cfg, cb) => ack(cb)(rooms.join(socket, cfg?.code)));
    socket.on('room:leave', () => rooms.leave(socket));
    socket.on('room:settings', (s) => rooms.settings(socket, s));
    socket.on('room:addBot', () => rooms.addBot(socket));
    socket.on('room:removeBot', (id) => rooms.removeBot(socket, id));
    socket.on('room:start', (cb) => ack(cb)(rooms.startMatch(socket)));
    socket.on('room:again', () => rooms.again(socket));
    socket.on('room:end', () => rooms.endMatch(socket));
    socket.on('input', (i) => rooms.input(socket, i));
    socket.on('bump', () => rooms.bump(socket));
    socket.on('chat', (text) => rooms.chat(socket, text));
    socket.on('disconnect', () => rooms.leave(socket));
  });

  return { app, server, io, rooms, store };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { server } = await createApp();
  server.listen(PORT, () => console.log(`Pond Panic listening on http://localhost:${PORT}`));
}
