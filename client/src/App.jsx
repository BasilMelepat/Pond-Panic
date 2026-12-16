import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from './api.js';
import { connect } from './net.js';
import { startLocal } from './local.js';
import { sfx, unlockAudio } from './audio.js';
import Home from './components/Home.jsx';
import Lobby from './components/Lobby.jsx';
import GameView from './components/GameView.jsx';

const SESSION_KEY = 'pp-session';
const LIVE = ['playing', 'countdown', 'roundover'];

function loadSession() {
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY));
    return raw && raw.name ? raw : null;
  } catch {
    return null;
  }
}
function saveSession(s) {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage can be blocked */
  }
}

function useInstallPrompt() {
  const [evt, setEvt] = useState(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setEvt(e);
    };
    const onInstalled = () => {
      setInstalled(true);
      setEvt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone;
  return {
    canInstall: !!evt && !installed,
    iosHint: ios,
    install: async () => {
      if (!evt) return;
      evt.prompt();
      await evt.userChoice.catch(() => {});
      setEvt(null);
    },
  };
}

export default function App() {
  const [session, setSession] = useState(loadSession);
  const [net, setNet] = useState('offline');
  const [room, setRoom] = useState(null);
  const [chat, setChat] = useState([]);
  const [toast, setToast] = useState('');
  const [ctrl, setCtrl] = useState(null);
  const install = useInstallPrompt();

  const onlineRef = useRef(null);
  const activeRef = useRef(null);
  const feed = useRef({ snaps: [], events: [], you: null });
  const commit = useRef({ t: 0, phase: '', tick: -1, size: 0, host: null });
  const lastTick = useRef(-1);
  const toastTimer = useRef(0);

  const say = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 3200);
  }, []);

  // Every server (or local) snapshot lands here.
  const handleState = useCallback((s, you) => {
    const now = performance.now();
    const f = feed.current;
    f.you = you;
    f.snaps.push({ rt: now, s });
    if (f.snaps.length > 6) f.snaps.shift();

    for (const e of s.ev || []) {
      f.events.push(e);
      if (e.type === 'boom') sfx('boom');
      else if (e.type === 'pass') sfx('pass');
      else if (e.type === 'whiff' && e.id === you) sfx('whiff');
      else if (e.type === 'go') sfx('go');
      else if (e.type === 'round') sfx('round');
      else if (e.type === 'duck') sfx('duck');
      else if (e.type === 'match') sfx((s.matchWinners || []).includes(you) ? 'win' : 'round');
    }
    if (f.events.length > 40) f.events.splice(0, f.events.length - 40);

    if (s.phase === 'playing' && s.holder === you) {
      const whole = Math.ceil(s.fuse);
      if (s.fuse <= 3 && whole !== lastTick.current) sfx('tick');
      lastTick.current = whole;
    }

    // Only re-render React when something the screens show has changed.
    const c = commit.current;
    const tick = s.phase === 'countdown' || s.phase === 'roundover' ? Math.ceil(s.timer) : -1;
    const calm = !LIVE.includes(s.phase);
    if (
      calm ||
      s.phase !== c.phase ||
      tick !== c.tick ||
      s.players.length !== c.size ||
      s.hostId !== c.host ||
      now - c.t > 250
    ) {
      commit.current = { t: now, phase: s.phase, tick, size: s.players.length, host: s.hostId };
      if (s.phase === 'countdown' && tick !== c.tick) sfx('count');
      setRoom({ ...s, you });
    }
  }, []);

  const resetFeed = useCallback(() => {
    feed.current = { snaps: [], events: [], you: null };
    commit.current = { t: 0, phase: '', tick: -1, size: 0, host: null };
  }, []);

  // Online connection follows the session.
  useEffect(() => {
    if (!session) return undefined;
    const c = connect(session, {
      onStatus: (st) => {
        setNet(st);
        if (st === 'offline' && activeRef.current === onlineRef.current && activeRef.current) {
          activeRef.current = null;
          setCtrl(null);
          setRoom(null);
          say('Lost connection to the server.');
        }
      },
      onBadToken: () => {
        saveSession(null);
        setSession(null);
        say('Please sign in again.');
      },
      onState: handleState,
      onChat: (m) => setChat((list) => [...list.slice(-49), m]),
      onHistory: (list) => setChat(list),
    });
    onlineRef.current = c;
    return () => {
      c.close();
      onlineRef.current = null;
    };
  }, [session, handleState, say]);

  // Validate a saved login and refresh its stats.
  useEffect(() => {
    if (!session || !session.token) return;
    api
      .me(session.token)
      .then(({ user }) => setSession((s) => (s ? { ...s, stats: user } : s)))
      .catch((err) => {
        if (err.status === 401) {
          saveSession(null);
          setSession(null);
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enter = (next) => {
    unlockAudio();
    saveSession(next);
    setSession(next);
  };
  const signOut = () => {
    leaveRoom();
    saveSession(null);
    setSession(null);
  };

  const attach = (c) => {
    resetFeed();
    activeRef.current = c;
    setCtrl(c);
    setChat([]);
  };

  const hostRoom = async () => {
    unlockAudio();
    const c = onlineRef.current;
    if (!c) return say('Not connected yet.');
    attach(c);
    const res = await c.create();
    if (!res.ok) {
      activeRef.current = null;
      setCtrl(null);
      say(res.error || 'Could not create a room.');
    }
  };

  const joinRoom = async (code) => {
    unlockAudio();
    const c = onlineRef.current;
    if (!c) return say('Not connected yet.');
    attach(c);
    const res = await c.join(code);
    if (!res.ok) {
      activeRef.current = null;
      setCtrl(null);
      setRoom(null);
      say(res.error || 'Could not join that room.');
    }
  };

  const practice = () => {
    unlockAudio();
    resetFeed();
    const c = startLocal(session ? session.name : 'You', handleState);
    activeRef.current = c;
    setCtrl(c);
    setChat([]);
  };

  function leaveRoom() {
    const c = activeRef.current;
    if (c) {
      c.leave();
      if (c.kind === 'local') c.close();
    }
    activeRef.current = null;
    setCtrl(null);
    setRoom(null);
    resetFeed();
  }

  // Deep link: /?room=ABCD joins that room once connected.
  const deepLink = useRef(new URLSearchParams(window.location.search).get('room'));
  useEffect(() => {
    if (!deepLink.current || !session || net !== 'online' || ctrl) return;
    const code = deepLink.current;
    deepLink.current = null;
    window.history.replaceState({}, '', window.location.pathname);
    joinRoom(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, net, ctrl]);

  let screen;
  if (room && ctrl) {
    screen =
      room.phase === 'lobby' ? (
        <Lobby room={room} ctrl={ctrl} chat={chat} onLeave={leaveRoom} say={say} />
      ) : (
        <GameView room={room} ctrl={ctrl} feed={feed.current} chat={chat} onLeave={leaveRoom} />
      );
  } else {
    screen = (
      <Home
        session={session}
        net={net}
        install={install}
        onGuest={(name) => enter({ name: name.trim() || 'Guest', guest: true })}
        onAuth={(res, isNew) => enter({ token: res.token, name: res.user.username, guest: false, stats: res.user, isNew })}
        onSignOut={signOut}
        onHost={hostRoom}
        onJoin={joinRoom}
        onPractice={practice}
        say={say}
      />
    );
  }

  return (
    <>
      {screen}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
