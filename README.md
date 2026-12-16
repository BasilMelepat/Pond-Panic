# Pond Panic

A multiplayer hot potato duck game that installs as a PWA. Run around a pond, hold the duck, bump it onto someone else, and do not be holding it when the fuse runs out. Last duck standing wins the round.

Built on the MERN stack:

| Layer | What it uses |
| --- | --- |
| MongoDB | Accounts, win stats and the leaderboard (Mongoose) |
| Express | REST API for sign up, sign in and leaderboard, and serves the built client |
| React | Vite app, canvas renderer, keyboard and touch controls |
| Node | Socket.IO game server running the authoritative 30 Hz simulation |

## Features

- Host a room with a 4 letter code, share an invite link, or join with a code
- Match rules chosen by the host: speed, duck time (auto, 3, 5, 8, 12 seconds) and rounds (3, 5, 10, unlimited)
- Up to 8 players per room, with bots to fill empty seats
- Guest play, or accounts with JWT login so wins follow you across devices
- In-room chat, sound effects (synthesized, no audio files), screen shake and particles
- Keyboard controls and an on-screen joystick with Bump and Boost buttons on phones
- Practice mode against bots that runs fully offline in the browser, using the same game rules file as the server
- PWA: web manifest, maskable icons, service worker with offline app shell, install button

Controls: WASD or arrow keys to move, Space to bump, Shift to boost, Enter to chat.

## Project layout

```
shared/game.js        Game rules. Used by the server and by offline practice in the browser
shared/game.test.js   Fast rules test, no dependencies
server/src/index.js   Express, Socket.IO, static hosting
server/src/rooms.js   Rooms, chat, 30 Hz tick loop, stats recording
server/src/auth.js    Register, login, me (bcrypt and JWT)
server/src/db.js      MongoDB store, plus an in-memory fallback for local dev
server/test/smoke.mjs Plays a whole bot match over real sockets
client/src/           React app (Home, Lobby, GameView, canvas renderer)
client/public/        manifest, service worker, icons, offline page
```

## Run it locally

Needs Node 18 or newer.

```bash
npm run install:all
cp .env.example .env      # optional for dev
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies the API and sockets to the game server on port 3001.

Without `MONGODB_URI` the server keeps accounts in memory so you can try everything straight away (they reset on restart). To use MongoDB locally, run `docker run -p 27017:27017 mongo:7` and set `MONGODB_URI=mongodb://127.0.0.1:27017/pondpanic` in `.env`.

To test with friends on the same Wi-Fi, open `http://<your-computer-ip>:5173` on their phones.

## Production

```bash
npm run install:all
npm run build
NODE_ENV=production MONGODB_URI=... JWT_SECRET=... npm start
```

In production the server refuses to start without `MONGODB_URI` and `JWT_SECRET`. Express serves `client/dist`, so one process hosts the site, API and game sockets on one origin.

Or with Docker: edit the secret in `docker-compose.yml`, then `docker compose up --build`.

Notes for deploying:

- PWAs and service workers need HTTPS in production (localhost is exempt). Any host that gives you HTTPS works: Render, Railway, Fly.io, or a VPS behind Caddy or Nginx.
- The reverse proxy must pass WebSocket upgrades on `/socket.io`.
- Rooms live in the memory of one server process. Run a single instance. To scale to several, add the Socket.IO Redis adapter and sticky sessions.
- If you host the client on a different origin than the server, set `VITE_API_URL` when building the client and `CLIENT_ORIGIN` on the server.

## Tests

```bash
npm test
```

Runs the rules test, then boots the real server and plays a complete 3 round match over sockets with bots, checking auth, host only controls, chat, stats recording and room cleanup.

## How the game works

The server owns the truth. Clients send only their input (a direction, boost on or off, and bump presses) and the server sends back snapshots 30 times a second. The client blends the last two snapshots so motion stays smooth. Because the rules live in `shared/game.js`, offline practice mode runs the exact same simulation locally.

Rules in short: one player holds the duck and a fuse counts down. The holder presses Bump near another player to pass the duck and knock them back. The fuse does not reset on a pass. When it ends, the holder is out and a random survivor gets the duck with a fresh fuse. A player who just received the duck cannot bump it straight back for about half a second.

## Ideas for next steps

- Power-ups, more pond maps, player skins
- Client side prediction for even snappier movement on slow connections
- Redis adapter for running several servers
- Push notifications for room invites
