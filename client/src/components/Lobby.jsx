import { useState } from 'react';
import Chat from './Chat.jsx';

const LABELS = {
  speed: { 0.85: 'Slow', 1: 'Normal', 1.2: 'Fast' },
  fuse: { auto: 'Auto', 3: '3s', 5: '5s', 8: '8s', 12: '12s' },
  rounds: { 3: '3', 5: '5', 10: '10', 0: 'Unlimited' },
};
const CHOICES = {
  speed: [0.85, 1, 1.2],
  fuse: ['auto', 3, 5, 8, 12],
  rounds: [3, 5, 10, 0],
};
const TITLES = { speed: 'Speed', fuse: 'Duck time', rounds: 'Rounds' };

function Segment({ field, value, editable, onPick }) {
  return (
    <div className="setting">
      <span>{TITLES[field]}</span>
      <div className="seg" role="group" aria-label={TITLES[field]}>
        {CHOICES[field].map((c) => (
          <button
            key={String(c)}
            type="button"
            className={c === value ? 'on' : ''}
            disabled={!editable}
            aria-pressed={c === value}
            onClick={() => onPick(c)}
          >
            {LABELS[field][c]}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Lobby({ room, ctrl, chat, onLeave, say }) {
  const [busy, setBusy] = useState(false);
  const isHost = room.hostId === room.you;
  const local = ctrl.kind === 'local';
  const link = `${window.location.origin}/?room=${room.code}`;

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Pond Panic', text: `Join my Pond Panic room ${room.code}`, url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      say('Invite link copied');
    } catch {
      say(`Room code: ${room.code}`);
    }
  };

  const start = async () => {
    setBusy(true);
    const res = await ctrl.start();
    setBusy(false);
    if (res && !res.ok) say(res.error || 'Could not start.');
  };

  return (
    <main className="lobby">
      <header className="lobby-head">
        <div className="ticket">
          {!local ? (
            <div>
              <span className="eyebrow">Room code</span>
              <div className="code" aria-label={`Room code ${room.code.split('').join(' ')}`}>{room.code}</div>
            </div>
          ) : (
            <div>
              <span className="eyebrow">Offline</span>
              <div className="code small-code">Practice</div>
            </div>
          )}
          <div className="row ticket-actions">
            {!local && <button className="btn secondary" onClick={share}>Invite friends</button>}
            <button className="btn ghost" onClick={onLeave}>Leave</button>
          </div>
        </div>
      </header>

      <div className="grid lobby-grid">
        <section className="card">
          <p className="eyebrow">Roster</p>
          <h2>Players ({room.players.length}/8)</h2>
          <ul className="players">
            {room.players.map((p) => (
              <li key={p.id}>
                <span className="dot" style={{ background: p.color }} />
                <span className="pname">{p.name}{p.id === room.you ? ' (you)' : ''}</span>
                {p.id === room.hostId && <span className="badge">Host</span>}
                {p.bot && <span className="badge bot">Bot</span>}
                {isHost && p.bot && (
                  <button className="x" aria-label={`Remove ${p.name}`} onClick={() => ctrl.removeBot(p.id)}>x</button>
                )}
              </li>
            ))}
          </ul>
          {isHost && room.players.length < 8 && (
            <button className="btn secondary" onClick={() => ctrl.addBot()}>Add a bot</button>
          )}
        </section>

        <section className="card">
          <p className="eyebrow">Settings</p>
          <h2>Match rules</h2>
          {['speed', 'fuse', 'rounds'].map((f) => (
            <Segment key={f} field={f} value={room.settings[f]} editable={isHost} onPick={(v) => ctrl.settings({ [f]: v })} />
          ))}
          {!isHost && <p className="muted small">Only the host can change the rules.</p>}
          {isHost ? (
            <button className="btn" onClick={start} disabled={busy || room.players.length < 2}>
              {room.players.length < 2 ? 'Add a friend or bot' : 'Start the match'}
            </button>
          ) : (
            <p className="muted">Waiting for the host to start...</p>
          )}
        </section>

        {!local && (
          <section className="card chat-card">
            <p className="eyebrow">Talk</p>
            <h2>Chat</h2>
            <Chat chat={chat} onSend={(t) => ctrl.chat(t)} />
          </section>
        )}
      </div>
    </main>
  );
}
