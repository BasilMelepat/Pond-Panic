import mongoose from 'mongoose';

// Two interchangeable stores. MongoDB is used when MONGODB_URI is set and reachable.
// Without it the server falls back to an in-memory store so the game still runs in dev.

export async function createStore(uri, { requireDb = false } = {}) {
  if (!uri) {
    if (requireDb) throw new Error('MONGODB_URI is required in production');
    console.warn('[db] MONGODB_URI not set. Using in-memory store (accounts reset on restart).');
    return memoryStore();
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 6000 });
    console.log('[db] MongoDB connected');
    return mongoStore();
  } catch (err) {
    if (requireDb) throw err;
    console.warn(`[db] MongoDB unavailable (${err.message}). Using in-memory store instead.`);
    return memoryStore();
  }
}

const publicFields = (u) => ({
  id: u.id,
  username: u.username,
  passwordHash: u.passwordHash,
  games: u.games,
  wins: u.wins,
  roundsWon: u.roundsWon,
});

function memoryStore() {
  const byId = new Map();
  const byName = new Map();
  let seq = 0;
  return {
    kind: 'memory',
    async createUser({ username, passwordHash }) {
      const key = username.toLowerCase();
      if (byName.has(key)) {
        const e = new Error('Username taken');
        e.code = 'EXISTS';
        throw e;
      }
      const user = { id: String(++seq), username, passwordHash, games: 0, wins: 0, roundsWon: 0 };
      byId.set(user.id, user);
      byName.set(key, user);
      return { ...user };
    },
    async findByUsername(username) {
      const u = byName.get(username.toLowerCase());
      return u ? { ...u } : null;
    },
    async findById(id) {
      const u = byId.get(String(id));
      return u ? { ...u } : null;
    },
    async recordMatch(id, { won, roundsWon }) {
      const u = byId.get(String(id));
      if (!u) return;
      u.games += 1;
      if (won) u.wins += 1;
      u.roundsWon += roundsWon;
    },
    async topPlayers(limit = 10) {
      return [...byId.values()]
        .sort((a, b) => b.wins - a.wins || b.roundsWon - a.roundsWon)
        .slice(0, limit)
        .map(({ username, games, wins, roundsWon }) => ({ username, games, wins, roundsWon }));
    },
  };
}

function mongoStore() {
  const schema = new mongoose.Schema(
    {
      username: { type: String, required: true },
      usernameLower: { type: String, required: true, unique: true, index: true },
      passwordHash: { type: String, required: true },
      games: { type: Number, default: 0 },
      wins: { type: Number, default: 0 },
      roundsWon: { type: Number, default: 0 },
    },
    { timestamps: true },
  );
  schema.index({ wins: -1, roundsWon: -1 });
  const User = mongoose.models.User || mongoose.model('User', schema);

  const plain = (doc) => (doc ? publicFields({ ...doc.toObject(), id: doc.id }) : null);

  return {
    kind: 'mongo',
    async createUser({ username, passwordHash }) {
      try {
        const doc = await User.create({ username, usernameLower: username.toLowerCase(), passwordHash });
        return plain(doc);
      } catch (err) {
        if (err && err.code === 11000) {
          const e = new Error('Username taken');
          e.code = 'EXISTS';
          throw e;
        }
        throw err;
      }
    },
    async findByUsername(username) {
      return plain(await User.findOne({ usernameLower: username.toLowerCase() }));
    },
    async findById(id) {
      if (!mongoose.isValidObjectId(id)) return null;
      return plain(await User.findById(id));
    },
    async recordMatch(id, { won, roundsWon }) {
      if (!mongoose.isValidObjectId(id)) return;
      await User.updateOne(
        { _id: id },
        { $inc: { games: 1, wins: won ? 1 : 0, roundsWon } },
      );
    },
    async topPlayers(limit = 10) {
      const docs = await User.find({ games: { $gt: 0 } })
        .sort({ wins: -1, roundsWon: -1 })
        .limit(limit)
        .lean();
      return docs.map(({ username, games, wins, roundsWon }) => ({ username, games, wins, roundsWon }));
    },
  };
}
