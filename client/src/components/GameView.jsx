import { useEffect, useRef, useState } from 'react';
import { createView, draw } from '../render.js';
import { isMuted, setMuted } from '../audio.js';

const isTouch = () => 'ontouchstart' in window || navigator.maxTouchPoints > 0;

function Joystick({ touch }) {
  const base = useRef(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef(false);
  const RADIUS = 52;

  const update = (e) => {
    const rect = base.current.getBoundingClientRect();
    let x = (e.clientX - (rect.left + rect.width / 2)) / RADIUS;
    let y = (e.clientY - (rect.top + rect.height / 2)) / RADIUS;
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    touch.current.dx = Math.abs(x) < 0.12 ? 0 : x;
    touch.current.dy = Math.abs(y) < 0.12 ? 0 : y;
    setKnob({ x: x * RADIUS, y: y * RADIUS });
  };
  const end = () => {
    active.current = false;
    touch.current.dx = 0;
    touch.current.dy = 0;
    setKnob({ x: 0, y: 0 });
  };

  return (
    <div
      ref={base}
      className="stick"
      onPointerDown={(e) => {
        active.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e);
      }}
      onPointerMove={(e) => active.current && update(e)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div className="knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}

export default function GameView({ room, ctrl, feed, chat, onLeave }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const keys = useRef(new Set());
  const touch = useRef({ dx: 0, dy: 0, boost: false });
  const chatInput = useRef(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [muted, setMutedState] = useState(isMuted());
  const [clock, setClock] = useState(Date.now());
  const [portrait, setPortrait] = useState(false);
  const touchUi = useRef(isTouch()).current;
  const canChat = !!ctrl.chat;

  // Canvas size and render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const ctx = canvas.getContext('2d');
    const view = createView();
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(wrap.clientWidth * dpr);
      canvas.height = Math.floor(wrap.clientHeight * dpr);
      setPortrait(wrap.clientHeight > wrap.clientWidth * 1.1 && wrap.clientWidth < 700);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const loop = () => {
      draw(ctx, canvas.width, canvas.height, feed, view);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [feed]);

  // Keyboard
  useEffect(() => {
    const typing = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    const down = (e) => {
      if (typing(e)) return;
      if (e.code === 'Enter' && canChat) {
        e.preventDefault();
        setChatOpen(true);
        setTimeout(() => chatInput.current && chatInput.current.focus(), 0);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) ctrl.bump();
        return;
      }
      keys.current.add(e.code);
      if (e.code.startsWith('Arrow')) e.preventDefault();
    };
    const up = (e) => keys.current.delete(e.code);
    const clear = () => keys.current.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', clear);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', clear);
    };
  }, [ctrl, canChat]);

  // Send input about 30 times a second, only when it changes (plus a heartbeat)
  useEffect(() => {
    let last = { dx: 0, dy: 0, boost: false };
    let lastSent = 0;
    const id = setInterval(() => {
      const k = keys.current;
      let dx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      let dy = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
      const m = Math.hypot(dx, dy);
      if (m > 1) {
        dx /= m;
        dy /= m;
      }
      let boost = k.has('ShiftLeft') || k.has('ShiftRight');
      const t = touch.current;
      if (Math.hypot(t.dx, t.dy) > 0.1) {
        dx = t.dx;
        dy = t.dy;
      }
      boost = boost || t.boost;
      const next = { dx: Math.round(dx * 100) / 100, dy: Math.round(dy * 100) / 100, boost };
      const now = performance.now();
      if (next.dx !== last.dx || next.dy !== last.dy || next.boost !== last.boost || now - lastSent > 150) {
        ctrl.input(next);
        last = next;
        lastSent = now;
      }
    }, 33);
    return () => {
      clearInterval(id);
      ctrl.input({ dx: 0, dy: 0, boost: false });
    };
  }, [ctrl]);

  // lets old chat lines fade out
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const sendChat = (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (text) ctrl.chat(text);
    setDraft('');
    setChatOpen(false);
  };

  const me = room.players.find((p) => p.id === room.you);
  const isHost = room.hostId === room.you;
  const byId = Object.fromEntries(room.players.map((p) => [p.id, p]));
  const recent = chat.filter((m) => clock - m.t < 12000).slice(-5);
  const standings = [...room.players].sort((a, b) => b.wins - a.wins);
  const limit = room.settings.rounds;

  return (
    <div className="game" ref={wrapRef}>
      <canvas ref={canvasRef} className="canvas" />

      <div className="hud-left">
        <div className="round-pill">Round {room.round}{limit > 0 ? ` of ${limit}` : ''}</div>
        <ul className="score">
          {[...room.players].sort((a, b) => b.wins - a.wins).map((p) => (
            <li key={p.id} className={p.alive ? '' : 'out'}>
              <span className="dot" style={{ background: p.color }} />
              <span className="pname">{p.name}</span>
              <b>{p.wins}</b>
            </li>
          ))}
        </ul>
      </div>

      <div className="hud-right">
        <button className="icon" aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => { setMuted(!muted); setMutedState(!muted); }}>
          {muted ? 'Sound off' : 'Sound on'}
        </button>
        {isHost && limit === 0 && room.phase !== 'matchover' && (
          <button className="icon" onClick={() => ctrl.end()}>End match</button>
        )}
        <button className="icon" onClick={onLeave}>Leave</button>
      </div>

      {canChat && (
        <div className="chat-over">
          {recent.map((m) => (
            <p key={m.id} className={m.sys ? 'sys' : ''}>
              {!m.sys && <b style={{ color: m.color }}>{m.name} </b>}
              {m.text}
            </p>
          ))}
          {chatOpen ? (
            <form onSubmit={sendChat}>
              <input
                ref={chatInput}
                value={draft}
                maxLength={140}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && (setChatOpen(false), setDraft(''))}
                onBlur={() => !draft && setChatOpen(false)}
                placeholder="Message, then Enter"
                aria-label="Chat message"
              />
            </form>
          ) : (
            <button
              className="icon chat-btn"
              onClick={() => {
                setChatOpen(true);
                setTimeout(() => chatInput.current && chatInput.current.focus(), 0);
              }}
            >
              Chat
            </button>
          )}
        </div>
      )}

      {room.phase === 'countdown' && (
        <div className="overlay pass-through">
          <div className="big" key={Math.max(1, Math.ceil(room.timer))}>{Math.max(1, Math.ceil(room.timer))}</div>
          <p>Round {room.round}. Get ready.</p>
        </div>
      )}

      {room.phase === 'playing' && me && !me.alive && (
        <div className="overlay pass-through top">
          <p className="pill">You are out. Watching the rest.</p>
        </div>
      )}

      {room.phase === 'roundover' && (
        <div className="overlay pass-through">
          <h2 key={room.round}>{room.roundWinner ? `${byId[room.roundWinner]?.name || 'Someone'} wins the round!` : 'Nobody survived!'}</h2>
        </div>
      )}

      {room.phase === 'matchover' && (
        <div className="overlay">
          <div className="card results">
            <h2>
              {room.matchWinners.length === 0
                ? 'No winner this time'
                : room.matchWinners.length === 1
                  ? `${byId[room.matchWinners[0]]?.name} wins the match!`
                  : `Tie: ${room.matchWinners.map((id) => byId[id]?.name).join(' and ')}`}
            </h2>
            <ol className="board">
              {standings.map((p, i) => (
                <li key={p.id}>
                  <span className="rank">{i + 1}</span>
                  <span className="dot" style={{ background: p.color }} />
                  <span className="who">{p.name}{p.id === room.you ? ' (you)' : ''}</span>
                  <b>{p.wins} {p.wins === 1 ? 'round' : 'rounds'}</b>
                </li>
              ))}
            </ol>
            <div className="row">
              {isHost ? (
                <button className="btn" onClick={() => ctrl.again()}>Play again</button>
              ) : (
                <p className="muted">Waiting for the host...</p>
              )}
              <button className="btn ghost" onClick={onLeave}>Leave</button>
            </div>
          </div>
        </div>
      )}

      {touchUi && (room.phase === 'playing' || room.phase === 'countdown') && (
        <>
          <Joystick touch={touch} />
          <div className="actions">
            <button
              className="act boost"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); touch.current.boost = true; }}
              onPointerUp={() => { touch.current.boost = false; }}
              onPointerCancel={() => { touch.current.boost = false; }}
            >
              Boost
            </button>
            <button
              className="act bump"
              onPointerDown={() => { ctrl.bump(); if (navigator.vibrate) navigator.vibrate(15); }}
            >
              Bump
            </button>
          </div>
        </>
      )}

      {portrait && <div className="rotate-hint">Turn your phone sideways for a bigger pond</div>}
    </div>
  );
}
