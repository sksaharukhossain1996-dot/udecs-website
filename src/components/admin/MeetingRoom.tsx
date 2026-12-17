import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Video, MessagesSquare, Copy, Check, ExternalLink, Mic, Camera } from 'lucide-react';

/* UDECS Management > Meeting Room  (Boss, 13 Dec: "dashboard ke andar Meeting Room chahiye")
   Design: navy + orange, mobile + desktop. Store/customer side untouched.

   Do stage, dono free:
   - "AI team se baat": meeting-room agent ka room worker (Lead/Accounts/Content/Editor).
     Type ya mic se sawal, jawab usi room me. Camera nahi lagta - sirf mic.
   - "Video call": Jitsi public embed (koi API key nahi, Rs 0). Camera + mic, staff/clients ke liye.
     Room code udecs-<code> - wahi code team ko bhejna hai.
   Iframe tab kholne par hi load hota hai, isliye pehla load halka rehta hai. */

const AI_ROOM_URL = 'https://udecs-room.sksaharukhossain1996.workers.dev/room';
const JITSI_BASE = 'https://meet.jit.si/udecs-';
const CODE_KEY = 'udecs-meeting-video-code';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 0/O/1/I nahi - phone par bol kar bata sakein

function newCode(len: number): string {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = '';
  for (let i = 0; i < len; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

type Stage = 'ai' | 'video';

export const MeetingRoom: React.FC = () => {
  const [stage, setStage] = useState<Stage>('ai');
  const [videoCode, setVideoCode] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(CODE_KEY);
      if (saved && /^[A-Z0-9]{6}$/.test(saved)) setVideoCode(saved);
      else {
        const fresh = newCode(6);
        localStorage.setItem(CODE_KEY, fresh);
        setVideoCode(fresh);
      }
    } catch {
      setVideoCode(newCode(6));
    }
  }, []);

  const videoUrl = useMemo(
    () => (videoCode ? JITSI_BASE + videoCode + '#config.startWithAudioMuted=true&config.prejoinPageEnabled=false' : ''),
    [videoCode]
  );

  const copy = useCallback(async () => {
    if (!videoCode) return;
    try {
      await navigator.clipboard.writeText(videoCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { setCopied(false); }
  }, [videoCode]);

  const rotateCode = useCallback(() => {
    const fresh = newCode(6);
    try { localStorage.setItem(CODE_KEY, fresh); } catch { /* private mode */ }
    setVideoCode(fresh);
    setCopied(false);
  }, []);

  return (
    <div className="mr-wrap">
      <style>{`
        .mr-wrap{--mr-navy:#0f2740;--mr-navy-2:#17385b;--mr-orange:#f59625;--mr-orange-2:#ffab45;--mr-ink:#12283d;--mr-line:#d7e2ee;
          padding:18px;border-radius:18px;background:linear-gradient(160deg,#0f2740 0%,#17385b 58%,#1d456b 100%);color:#fff;min-height:100%;box-sizing:border-box}
        .mr-wrap *{box-sizing:border-box}
        .mr-top{display:flex;align-items:center;gap:12px;margin-bottom:14px}
        .mr-badge{width:44px;height:44px;border-radius:13px;display:grid;place-items:center;background:linear-gradient(150deg,var(--mr-orange),#e07f10);color:#2a1600;flex:0 0 auto}
        .mr-top h2{margin:0;font-size:19px;letter-spacing:.2px}
        .mr-top p{margin:3px 0 0;font-size:12px;color:#b9cee4}
        .mr-tabs{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap}
        .mr-tab{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:11px;border:1px solid #ffffff2e;background:#ffffff14;color:#dce8f4;font-size:13.5px;font-weight:700;cursor:pointer}
        .mr-tab[aria-selected="true"]{background:linear-gradient(150deg,var(--mr-orange-2),#e8860f);border-color:transparent;color:#2a1600}
        .mr-card{background:#fff;color:var(--mr-ink);border-radius:16px;padding:12px;box-shadow:0 14px 30px #04182c40}
        .mr-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:2px 4px 10px}
        .mr-code{display:inline-flex;align-items:center;gap:10px;font-size:15px;font-weight:900;letter-spacing:3px;color:var(--mr-navy-2)}
        .mr-code small{font-size:10px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:#5b7691}
        .mr-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:40px;padding:0 14px;border:0;border-radius:10px;font-size:12.5px;font-weight:800;cursor:pointer;background:#eef4fa;color:var(--mr-navy-2);border:1px solid var(--mr-line)}
        .mr-btn-orange{background:linear-gradient(150deg,var(--mr-orange-2),#e8860f);color:#2a1600;border-color:transparent}
        .mr-frame{width:100%;border:0;border-radius:12px;background:#f4f7fb;display:block;height:calc(100vh - 300px);min-height:480px}
        .mr-note{display:flex;gap:8px;align-items:flex-start;margin:10px 2px 0;font-size:11.5px;line-height:1.6;color:#5b7691}
        .mr-note b{color:var(--mr-ink)}
        @media (max-width:640px){
          .mr-wrap{padding:12px;border-radius:14px}
          .mr-top h2{font-size:16.5px}
          .mr-top p{font-size:11.5px}
          .mr-tab{flex:1 1 auto;justify-content:center;padding:0 10px;font-size:12.5px}
          .mr-card{padding:9px;border-radius:13px}
          .mr-frame{height:auto;min-height:74vh}
          .mr-bar{gap:8px}
          .mr-btn{flex:1 1 auto}
        }
      `}</style>

      <div className="mr-top">
        <span className="mr-badge"><Video size={22} /></span>
        <div>
          <h2>Meeting Room</h2>
          <p>AI team se baat karo, ya staff/clients ke saath video call.</p>
        </div>
      </div>

      <div className="mr-tabs" role="tablist" aria-label="Meeting Room">
        <button type="button" role="tab" className="btn btn-secondary mr-tab" aria-selected={stage === 'ai'}
          onClick={() => setStage('ai')}>
          <MessagesSquare size={17} /> AI team se baat
        </button>
        <button type="button" role="tab" className="btn btn-secondary mr-tab" aria-selected={stage === 'video'}
          onClick={() => setStage('video')}>
          <Video size={17} /> Video call
        </button>
      </div>

      <div className="mr-card">
        {stage === 'ai' ? (
          <>
            <div className="mr-bar">
              <span className="mr-code"><Mic size={15} /> Lead · Accounts · Content · Editor</span>
              <a className="mr-btn" href={AI_ROOM_URL} target="_blank" rel="noreferrer">
                <ExternalLink size={14} /> Naye tab me kholo
              </a>
            </div>
            <iframe className="mr-frame" src={AI_ROOM_URL} title="AI team meeting room"
              allow="microphone; autoplay; clipboard-write" loading="lazy" />
            <p className="mr-note">
              <Mic size={14} /> <span><b>AI room:</b> sawal type karke ya mic dabakar poochho. Jawab chaar AI agents dete hain - camera nahi lagta, sirf mic.</span>
            </p>
          </>
        ) : (
          <>
            <div className="mr-bar">
              <span className="mr-code">
                <Camera size={15} /> udecs-{videoCode || '……'} <small>room code</small>
              </span>
              <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="mr-btn mr-btn-orange" onClick={copy}>
                  {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copy ho gaya' : 'Copy code'}
                </button>
                <button type="button" className="mr-btn" onClick={rotateCode}>Naya code</button>
                {videoUrl && (
                  <a className="mr-btn" href={videoUrl} target="_blank" rel="noreferrer">
                    <ExternalLink size={14} /> Naye tab me kholo
                  </a>
                )}
              </span>
            </div>
            {videoUrl ? (
              <iframe className="mr-frame" src={videoUrl} title="Video call room"
                allow="camera; microphone; fullscreen; display-capture; autoplay" loading="lazy" />
            ) : null}
            <p className="mr-note">
              <Camera size={14} /> <span><b>Video call:</b> camera aur mic dono on hote hain. Code team ko bhejo - wahi log join karenge. Pehli baar browser permission maangega, "Allow" dabaiye.</span>
            </p>
          </>
        )}
      </div>
    </div>
  );
};
