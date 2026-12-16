import { io } from 'socket.io-client';

// Wraps the socket in the same small controller interface that local practice mode uses,
// so the screens do not care whether a match is online or offline.
export function connect(session, handlers) {
  const socket = io(import.meta.env.VITE_API_URL || undefined, {
    auth: { token: session.token, name: session.name },
    reconnectionAttempts: 6,
  });

  socket.on('connect', () => handlers.onStatus('online'));
  socket.on('disconnect', () => handlers.onStatus('offline'));
  socket.on('connect_error', (err) => {
    handlers.onStatus('offline');
    if (err && err.message === 'Invalid token') handlers.onBadToken();
  });
  socket.on('state', (s) => handlers.onState(s, socket.id));
  socket.on('chat', (m) => handlers.onChat(m));
  socket.on('chat:history', (list) => handlers.onHistory(list));

  const call = (event, payload) =>
    new Promise((resolve) => {
      if (!socket.connected) return resolve({ ok: false, error: 'You are offline.' });
      const done = (err, res) => resolve(err ? { ok: false, error: 'The server did not answer.' } : res);
      if (payload === undefined) socket.timeout(5000).emit(event, done);
      else socket.timeout(5000).emit(event, payload, done);
    });

  return {
    kind: 'online',
    socket,
    get you() {
      return socket.id;
    },
    create: () => call('room:create', { settings: {} }),
    join: (code) => call('room:join', { code }),
    input: (i) => socket.volatile.emit('input', i),
    bump: () => socket.emit('bump'),
    chat: (text) => socket.emit('chat', text),
    settings: (s) => socket.emit('room:settings', s),
    addBot: () => socket.emit('room:addBot'),
    removeBot: (id) => socket.emit('room:removeBot', id),
    start: () => call('room:start'),
    again: () => socket.emit('room:again'),
    end: () => socket.emit('room:end'),
    leave: () => socket.emit('room:leave'),
    close: () => socket.close(),
  };
}
