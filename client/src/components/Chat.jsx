import { useEffect, useRef, useState } from 'react';

// Chat box used in the lobby. In-game chat is drawn as a lighter overlay inside GameView.
export default function Chat({ chat, onSend }) {
  const [draft, setDraft] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat]);

  const submit = (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft('');
  };

  return (
    <div className="chat">
      <div className="chat-list" ref={listRef}>
        {chat.length === 0 && <p className="muted small">Say hi to your pond mates.</p>}
        {chat.map((m) =>
          m.sys ? (
            <p key={m.id} className="chat-sys">{m.text}</p>
          ) : (
            <p key={m.id}>
              <b style={{ color: m.color }}>{m.name}</b> {m.text}
            </p>
          ),
        )}
      </div>
      <form onSubmit={submit} className="chat-form">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={140}
          placeholder="Type a message"
          aria-label="Chat message"
        />
        <button type="submit" className="btn small">Send</button>
      </form>
    </div>
  );
}
