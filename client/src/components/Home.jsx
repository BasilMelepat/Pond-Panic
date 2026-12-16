import { useEffect, useState } from 'react';
import * as api from '../api.js';
import Logo from './Logo.jsx';

function Leaderboard({ net }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let live = true;
    api
      .leaderboard()
      .then((d) => live && setRows(d.players))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [net]);
  return (
    <section className="card">
      <h2>Top ducks</h2>
      {rows === null && <p className="muted">Loading...</p>}
      {rows && rows.length === 0 && <p className="muted">No ranked matches yet. Sign in and win one.</p>}
      {rows && rows.length > 0 && (
        <ol className="board">
          {rows.map((r, i) => (
            <li key={r.username}>
              <span className="rank">{i + 1}</span>
              <span className="who">{r.username}</span>
              <span className="muted small">{r.games} played</span>
              <b>{r.wins} wins</b>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function AuthForm({ onAuth, say }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const fn = mode === 'login' ? api.login : api.register;
      const res = await fn(username.trim(), password);
      onAuth(res, mode === 'register');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack">
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Sign in</button>
        <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>Make account</button>
      </div>
      <p className="muted small">Your wins and stats follow this account on any device.</p>
      <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" autoComplete="username" autoCapitalize="none" maxLength={16} required />
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
    </form>
  );
}

export default function Home({ session, net, install, onGuest, onAuth, onSignOut, onHost, onJoin, onPractice, say }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');

  const join = (e) => {
    e.preventDefault();
    if (code.trim().length >= 4) onJoin(code.trim());
  };

  const stats = session && session.stats;

  return (
    <main className="home">
      <header className="hero">
        <Logo />
        <h1>Pond Panic</h1>
        <p className="tag">Hold the duck. Bump it onto a friend. Do not be holding it when it blows.</p>
        <span className={`chip ${net}`}>{net === 'online' ? 'Connected' : session ? 'Offline: practice still works' : 'Ready'}</span>
      </header>

      <div className="grid">
        <section className="card">
          {!session ? (
            <div className="stack">
              <h2>Jump in</h2>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your duck name" maxLength={14} aria-label="Your duck name" />
              <button className="btn" onClick={() => onGuest(name)}>Play as guest</button>
              <div className="or"><span>or use your account</span></div>
              <AuthForm onAuth={onAuth} say={say} />
            </div>
          ) : (
            <div className="stack">
              <h2>Hi, {session.name}</h2>
              {session.guest ? (
                <p className="muted small">Playing as a guest. Sign out to make an account and keep your wins.</p>
              ) : (
                stats && (
                  <p className="muted small">
                    {stats.games} matches played, {stats.wins} won, {stats.roundsWon} rounds won
                  </p>
                )
              )}
              <button className="btn" onClick={onHost} disabled={net !== 'online'}>Host a room</button>
              <form onSubmit={join} className="row">
                <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Room code" maxLength={4} aria-label="Room code" autoCapitalize="characters" />
                <button className="btn secondary" disabled={net !== 'online' || code.trim().length < 4}>Join</button>
              </form>
              <button className="btn ghost" onClick={onPractice}>Practice vs bots (works offline)</button>
              <button className="link" onClick={onSignOut}>Sign out</button>
            </div>
          )}
        </section>

        <section className="card">
          <h2>How to play</h2>
          <ul className="how">
            <li><kbd>WASD</kbd> or <kbd>arrows</kbd> run around the pond</li>
            <li><kbd>Space</kbd> bumps the duck onto a nearby player</li>
            <li><kbd>Shift</kbd> boosts while you run</li>
            <li>Still holding it when the fuse ends? You are out.</li>
            <li>Last duck standing wins the round.</li>
            <li>On a phone: use the on-screen stick and buttons.</li>
          </ul>
          {install.canInstall && <button className="btn secondary" onClick={install.install}>Install the app</button>}
          {install.iosHint && !install.canInstall && (
            <p className="muted small">To install on iPhone or iPad: tap Share, then Add to Home Screen.</p>
          )}
        </section>

        <Leaderboard net={net} />
      </div>
    </main>
  );
}
