import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';

const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

export function publicUser(u) {
  return { id: u.id, username: u.username, games: u.games, wins: u.wins, roundsWon: u.roundsWon };
}

export function signToken(user, secret) {
  return jwt.sign({ sub: user.id }, secret, { expiresIn: '30d' });
}

export function authRouter(store, secret) {
  const router = Router();

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in a few minutes.' },
  });

  const validate = (body) => {
    const username = String(body?.username ?? '').trim();
    const password = String(body?.password ?? '');
    if (!USERNAME_RE.test(username)) {
      return { error: 'Username must be 3 to 16 letters, numbers or underscores.' };
    }
    if (password.length < 6 || password.length > 72) {
      return { error: 'Password must be 6 to 72 characters.' };
    }
    return { username, password };
  };

  router.post('/register', limiter, async (req, res) => {
    const v = validate(req.body);
    if (v.error) return res.status(400).json({ error: v.error });
    try {
      const passwordHash = await bcrypt.hash(v.password, 10);
      const user = await store.createUser({ username: v.username, passwordHash });
      res.status(201).json({ token: signToken(user, secret), user: publicUser(user) });
    } catch (err) {
      if (err.code === 'EXISTS') return res.status(409).json({ error: 'That username is taken.' });
      console.error(err);
      res.status(500).json({ error: 'Could not create account.' });
    }
  });

  router.post('/login', limiter, async (req, res) => {
    const v = validate(req.body);
    if (v.error) return res.status(400).json({ error: 'Wrong username or password.' });
    try {
      const user = await store.findByUsername(v.username);
      const ok = user && (await bcrypt.compare(v.password, user.passwordHash));
      if (!ok) return res.status(401).json({ error: 'Wrong username or password.' });
      res.json({ token: signToken(user, secret), user: publicUser(user) });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Could not sign in.' });
    }
  });

  router.get('/me', async (req, res) => {
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : '';
      const payload = jwt.verify(token, secret);
      const user = await store.findById(payload.sub);
      if (!user) return res.status(401).json({ error: 'Session expired.' });
      res.json({ user: publicUser(user) });
    } catch {
      res.status(401).json({ error: 'Session expired.' });
    }
  });

  return router;
}
