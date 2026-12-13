import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Video, Users, Copy, Check, ArrowLeft, PhoneOff, ShieldCheck } from 'lucide-react';

/* UDECS Management > Meeting Room
   Boss (13 Dec): "dashboard ke andar Meeting Room chahiye (live meeting kar sake)".
   Design: navy + orange, mobile + desktop. Store/customer side is untouched.

   Room engine: the room code + live audio/video part is delivered by the meeting-room
   agent. It slots into <RoomStage/> below and nothing else in this file changes.
   Until it is in place the stage shows the room code and a plain "engine not connected"
   line - no fake call, no fake participants. */

const CODE_LENGTH = 6;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I - code phone par bol kar bata sakte hain
const LAST_NAME_KEY = 'udecs-meeting-name';

function newRoomCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < CODE_LENGTH; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

/* ---- room engine slot -------------------------------------------------- */
/* The meeting-room agent's component goes here. Contract it receives:
     code     - the room code to join/create
     name     - the display name the owner typed
     onLeave  - call this when the meeting ends so the tab goes back to the entry screen */
export interface RoomStageProps {
  code: string;
  name: string;
  onLeave: () => void;
}

export const RoomStage: React.FC<RoomStageProps> = ({ code, name, onLeave }) => (
  <div className="mr-stage">
    <div className="mr-stage-head">
      <span className="mr-live"><i /> Room {code}</span>
      <button type="button" className="mr-btn mr-btn-ghost" onClick={onLeave}>
        <PhoneOff size={16} /> Leave
      </button>
    </div>
    <div className="mr-stage-body">
      <div className="mr-orb"><Video size={30} /></div>
      <p className="mr-stage-title">Room ready - {name}</p>
      <p className="mr-stage-note">
        Live meeting engine abhi juda nahi hai. Room code taiyar hai, isliye code kisi ko
        bhej sakte hain. Engine aate hi yahi jagah live camera/mic chalega.
      </p>
    </div>
  </div>
);
/* ------------------------------------------------------------------------ */

export const MeetingRoom: React.FC = () => {
  const [name, setName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [room, setRoom] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LAST_NAME_KEY);
      if (saved) setName(saved);
    } catch { /* private mode - name sirf isi page ke liye */ }
  }, []);

  const enter = useCallback((code: string) => {
    const clean = cleanCode(code);
    if (clean.length !== CODE_LENGTH) return;
    try { localStorage.setItem(LAST_NAME_KEY, name.trim()); } catch { /* ignore */ }
    setRoom(clean);
  }, [name]);

  const joinReady = useMemo(() => cleanCode(joinCode).length === CODE_LENGTH, [joinCode]);
  const nameReady = name.trim().length > 0;

  const copyCode = useCallback(async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { setCopied(false); }
  }, [room]);

  return (
    <div className="mr-wrap">
      <style>{`
        .mr-wrap{--mr-navy:#0f2740;--mr-navy-2:#17385b;--mr-orange:#f59625;--mr-orange-2:#ffab45;--mr-ink:#12283d;--mr-line:#d7e2ee;--mr-soft:#f3f7fc;
          padding:18px;border-radius:18px;background:linear-gradient(160deg,#0f2740 0%,#17385b 58%,#1d456b 100%);color:#fff;min-height:100%;box-sizing:border-box}
        .mr-wrap *{box-sizing:border-box}
        .mr-top{display:flex;align-items:center;gap:12px;margin-bottom:16px}
        .mr-badge{width:44px;height:44px;border-radius:13px;display:grid;place-items:center;background:linear-gradient(150deg,var(--mr-orange),#e07f10);color:#2a1600;flex:0 0 auto}
        .mr-top h2{margin:0;font-size:19px;letter-spacing:.2px}
        .mr-top p{margin:3px 0 0;font-size:12px;color:#b9cee4}
        .mr-card{background:#fff;color:var(--mr-ink);border-radius:16px;padding:16px;box-shadow:0 14px 30px #04182c40}
        .mr-label{display:block;font-size:11px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:#5b7691;margin:0 0 6px}
        .mr-input{width:100%;min-height:46px;padding:0 13px;border:1px solid var(--mr-line);border-radius:11px;font-size:15px;color:var(--mr-ink);background:#fff;outline:none}
        .mr-input:focus{border-color:var(--mr-orange);box-shadow:0 0 0 3px #f5962530}
        .mr-input-code{letter-spacing:6px;font-weight:800;text-transform:uppercase;font-size:20px;text-align:center}
        .mr-row{display:grid;gap:14px}
        .mr-split{display:grid;grid-template-columns:1fr auto;gap:10px;align-items:end}
        .mr-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:0 18px;border:0;border-radius:11px;font-size:14px;font-weight:800;cursor:pointer;background:linear-gradient(150deg,var(--mr-orange-2),#e8860f);color:#2a1600;white-space:nowrap}
        .mr-btn:disabled{opacity:.45;cursor:not-allowed}
        .mr-btn-navy{background:var(--mr-navy-2);color:#fff}
        .mr-btn-ghost{background:#ffffff1a;color:#fff;border:1px solid #ffffff33;min-height:38px;padding:0 13px;font-size:12px}
        .mr-hr{height:1px;background:var(--mr-line);margin:16px 0}
        .mr-hint{font-size:11.5px;line-height:1.6;color:#5b7691;margin:8px 0 0}
        .mr-code{font-size:34px;font-weight:900;letter-spacing:9px;text-align:center;color:var(--mr-navy-2);margin:2px 0 0}
        .mr-stage{background:#0b1f33;border:1px solid #ffffff1f;border-radius:16px;overflow:hidden}
        .mr-stage-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;background:#0a1a2b;border-bottom:1px solid #ffffff14}
        .mr-stage-head .mr-btn-ghost{width:auto;flex:0 0 auto}
        .mr-live{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:800;letter-spacing:1px;color:#ffd9ab;white-space:nowrap}
        .mr-live i{width:8px;height:8px;border-radius:50%;background:var(--mr-orange);display:inline-block}
        .mr-stage-body{padding:34px 18px;display:grid;place-items:center;text-align:center;gap:6px;min-height:280px}
        .mr-orb{width:74px;height:74px;border-radius:50%;display:grid;place-items:center;color:#2a1600;background:radial-gradient(circle at 35% 30%,#ffc078,var(--mr-orange));box-shadow:0 0 0 10px #f5962522}
        .mr-stage-title{margin:10px 0 0;font-size:16px;font-weight:800}
        .mr-stage-note{margin:0;max-width:420px;font-size:12.5px;line-height:1.7;color:#a9c2da}
        .mr-safe{display:flex;gap:8px;align-items:flex-start;margin-top:14px;padding:11px 12px;border-radius:11px;background:#fff7ea;border:1px solid #f6dfbe;color:#7a4a00;font-size:11.5px;line-height:1.6}
        @media (max-width:640px){
          .mr-wrap{padding:13px;border-radius:14px}
          .mr-top h2{font-size:16.5px}
          .mr-card{padding:13px;border-radius:13px}
          .mr-code{font-size:29px;letter-spacing:7px}
          .mr-btn{width:100%}
          .mr-stage-head .mr-btn-ghost{width:auto}
          .mr-split{grid-template-columns:1fr}
          .mr-stage-body{min-height:230px;padding:26px 14px}
        }
      `}</style>

      <div className="mr-top">
        <span className="mr-badge"><Video size={22} /></span>
        <div>
          <h2>Meeting Room</h2>
          <p>Naya room banao ya kisi ka code daal kar live meeting me aao.</p>
        </div>
      </div>

      {room ? (
        <RoomStage code={room} name={name.trim() || 'Owner'} onLeave={() => setRoom(null)} />
      ) : (
        <div className="mr-card">
          <div className="mr-row">
            <div>
              <label className="mr-label" htmlFor="mr-name">Aapka naam</label>
              <input id="mr-name" className="mr-input" value={name} maxLength={40}
                placeholder="Jaise: Saharuk (Owner)"
                onChange={(e) => setName(e.target.value)} />
            </div>

            <button type="button" className="mr-btn" disabled={!nameReady}
              onClick={() => enter(newRoomCode())}>
              <Video size={17} /> Naya meeting room banao
            </button>

            <div className="mr-hr" />

            <div>
              <label className="mr-label" htmlFor="mr-code">Room code se join karo</label>
              <div className="mr-split">
                <input id="mr-code" className="mr-input mr-input-code" value={joinCode}
                  placeholder="ABC123" inputMode="text" autoComplete="off" spellCheck={false}
                  onChange={(e) => setJoinCode(cleanCode(e.target.value))} />
                <button type="button" className="mr-btn mr-btn-navy"
                  disabled={!nameReady || !joinReady}
                  onClick={() => enter(joinCode)}>
                  <Users size={17} /> Join
                </button>
              </div>
              <p className="mr-hint">Code {CODE_LENGTH} akshar ka hota hai. Room banane par code screen par dikhega - wahi code team ko bhej dein.</p>
            </div>
          </div>

          <div className="mr-safe">
            <ShieldCheck size={16} />
            <span>Meeting sirf code jaanne wale log hi join kar sakte hain. Room band karne par meeting khatam.</span>
          </div>
        </div>
      )}

      {room && (
        <div className="mr-card" style={{ marginTop: 14 }}>
          <div className="mr-split">
            <div>
              <span className="mr-label">Room code - team ko bhejein</span>
              <p className="mr-code">{room}</p>
            </div>
            <button type="button" className="mr-btn mr-btn-navy" onClick={copyCode}>
              {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copy ho gaya' : 'Copy code'}
            </button>
          </div>
          <button type="button" className="mr-btn mr-btn-ghost" style={{ marginTop: 12, color: '#17385b', background: '#eef4fa', borderColor: '#d7e2ee' }}
            onClick={() => setRoom(null)}>
            <ArrowLeft size={15} /> Dusra room
          </button>
        </div>
      )}
    </div>
  );
};
