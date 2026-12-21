import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../components/ui';
import { IconBack, IconSend } from '../components/icons';
import { useApp } from '../data/AppContext';
import { NoLeague } from './League';

function when(ms: number | null): string {
  if (!ms) return 'sending…';
  const d = new Date(ms);
  const sameDay = new Date().toDateString() === d.toDateString();
  return d.toLocaleString('en-US', sameDay ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function Chat() {
  const { state, actions } = useApp();
  const nav = useNavigate();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const count = state.messages.length;

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: count > 0 ? 'smooth' : 'auto' });
  }, [count]);

  if (!state.league) return <NoLeague />;
  const uid = state.authUser?.uid;
  const byId = new Map(state.members.map((m) => [m.uid, m]));

  const send = () => {
    if (!text.trim()) return;
    actions.sendMessage(text);
    setText('');
  };

  return (
    <div className="chat">
      <div className="chat-head">
        <button className="icon-btn" aria-label="Back" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/matchup'))}>
          <IconBack size={20} />
        </button>
        <div>
          <div style={{ fontWeight: 800, fontSize: 17 }}>{state.league.name}</div>
          <div className="label">League chat · {state.league.memberUids.length} players</div>
        </div>
      </div>
      <div className="chat-list">
        {count === 0 && <div className="hint" style={{ textAlign: 'center', marginTop: 40 }}>No messages yet. Start the trash talk.</div>}
        {state.messages.map((m, i) => {
          const mine = m.uid === uid;
          const member = byId.get(m.uid);
          const showWho = !mine && state.messages[i - 1]?.uid !== m.uid;
          return (
            <div key={m.id} className={`msg ${mine ? 'mine' : ''}`}>
              {!mine && (
                <span style={{ width: 30, flex: 'none' }}>
                  {showWho && <Avatar name={member?.name ?? '?'} photo={member?.photoURL} size={30} seed={m.uid} />}
                </span>
              )}
              <div className="bubble">
                {showWho && <div className="who">{member?.name ?? 'Former player'}</div>}
                {m.text}
                <div className="when">{when(m.createdAt)}</div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input className="input" value={text} maxLength={500} placeholder="Message" onChange={(e) => setText(e.target.value)} enterKeyHint="send" />
        <button className="btn btn-primary" style={{ width: 52, padding: 0, borderRadius: 99 }} aria-label="Send" disabled={!text.trim()}>
          <IconSend size={20} />
        </button>
      </form>
    </div>
  );
}
