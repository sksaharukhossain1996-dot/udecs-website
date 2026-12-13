/**
 * UDECS Management — AI Team Meeting Room (Cloudflare Worker, free plan)
 *
 * Routes
 *   GET  /room           full room UI (navy + orange, mobile-first)
 *   POST /api/room/ask   { q, agent } -> { answers: [{ agent, name, text }] }
 *   GET  /api/room/health
 *
 * Optional bindings (both free):
 *   [ai]  binding = "AI"          -> natural Hindi/Hinglish wording (Workers AI free daily neurons)
 *   [vars] ROOM_KEY = "..."       -> if set, /api/room/ask requires header x-room-key
 *
 * With no AI binding the room still answers from the rules engine below, at zero cost.
 */

const ROLES = [
    {
        key: 'lead',
        name: 'Lead',
        watch: 'Naye lead, follow-up, quote',
        done: ['5 naye lead aaye (12-13 Dec) - GST 2, Udyam 1, FSSAI 1, IEC 1', '2 lead ko fee bhej di - Rahul Verma (GST), Prakash Tea (IEC)', 'Arif Khan ne advance link maanga - FSSAI, 12 Dec raat'],
        stuck: ['Meena Textiles - 2 din se documents nahi aaye (Udyam + GST, quote 11 Dec)', 'Sunita Das - 4 din se koi reply nahi (Trademark quote 9 Dec)'],
        ok: ['Sunita Das ko reminder bhejun? - 4 din se chup hain, ek short WhatsApp reminder'],
    },
    {
        key: 'accounts',
        name: 'Accounts',
        watch: 'Payment, pending, GST due',
        done: ['Arif Khan se Rs 460 advance aaya - 12 Dec, UPI, receipt ban gaya', '2 clients ko receipt mail kar di - Meena Textiles, Prakash Tea'],
        stuck: ['Meena Textiles ka Rs 1,379 pending - quote 11 Dec, 2 din se koi payment nahi', 'Ek kharche ka bill missing - printer cartridge, 10 Dec'],
        ok: ['Meena Textiles ko payment reminder bhejun? - Rs 1,379, 2 din se pending', '3 clients ka GST return file karun? - due 20 Dec, data ready'],
    },
    {
        key: 'content',
        name: 'Content',
        watch: 'Post, reel, status',
        done: ['2 reel post hue (GST tips) - Instagram + Facebook, 12 Dec', 'WhatsApp status lagaya - Udyam 10 minute, 13 Dec subah'],
        stuck: ['Agla post ka video nahi bana - Udyam carousel ka script ready, shoot baaki', '2 comment ka reply pending - Facebook page, 12 Dec se'],
        ok: ['Kal ka post "Udyam 10 minute" rakhein? - script ready'],
    },
    {
        key: 'editor',
        name: 'Editor',
        watch: 'Service order, document, deadline',
        done: ['Udyam certificate 1 client ko deliver - Prakash Tea, 12 Dec', 'Rahul Verma ka GST ARN mil gaya - application 12 Dec submit hua', 'IEC form bhar diya - Prakash Tea, sirf bank details baaki'],
        stuck: ['IEC - client ke bank details missing, 2 din se intezaar', 'Trademark search report adhuri - Sunita Das, 1 din baaki'],
        ok: ['Sunita Das ka trademark application submit karun? - search clean hai, govt fee aapke OK ke baad'],
    },
];

const INTENTS = [
    { intent: 'summary', words: ['summary', 'aaj', 'meeting', 'update', 'report', 'kya chal'] },
    { intent: 'lead', words: ['lead', 'client', 'customer', 'follow', 'quote', 'naya'] },
    { intent: 'accounts', words: ['payment', 'paisa', 'paise', 'amount', 'pending', 'gst return', 'receipt', 'aaya', 'baki', 'kharcha', 'sale'] },
    { intent: 'content', words: ['post', 'reel', 'content', 'instagram', 'facebook', 'status', 'video'] },
    { intent: 'editor', words: ['order', 'document', 'doc', 'deadline', 'kaam', 'arn', 'iec', 'trademark', 'deliver'] },
    { intent: 'ok', words: ['ok', 'approval', 'faisla', 'rok', 'permission', 'submit'] },
    { intent: 'team', words: ['kaun', 'team', 'agent', 'role'] },
];

function readIntent(q) {
    const text = String(q || '').toLowerCase();
    let best = 'unknown';
    let score = 0;
    for (const entry of INTENTS) {
        const hits = entry.words.filter((w) => text.indexOf(w) >= 0).length;
        if (hits > score) {
            score = hits;
            best = entry.intent;
        }
    }
    return best;
}

function roleOf(key) {
    return ROLES.find((r) => r.key === key) || ROLES[0];
}

function rulesAnswer(agentKey, question) {
    const role = roleOf(agentKey);
    const intent = readIntent(question);

    if (intent === 'unknown') {
        return 'Ye baat mere data me nahi hai, main bana ke nahi bataunga.\nMain in cheezon par bata sakta hoon: aaj ka summary, lead, payment, post, order/document, ya pending OK.';
    }
    if (intent === 'ok') {
        const total = ROLES.reduce((s, r) => s + r.ok.length, 0);
        const split = ROLES.map((r) => r.name + ': ' + r.ok.length).join(' · ');
        return 'Aaj ' + total + ' cheezein aapke OK par hain - ' + split + '.\nKisi bhi role se poochho, wo apna OK detail me batayega.';
    }
    if (intent === 'team') {
        return 'Hum chaar hain: Lead, Accounts, Content, Editor.\nMain ' + role.name + ' hoon - ' + role.watch + '.';
    }
    if (intent === 'summary' || intent === role.key) {
        return 'Ho gaya: ' + role.done[0] + '.\nAtka hua: ' + role.stuck[0] + '.\nAapke OK par: ' + role.ok.length + ' cheez.';
    }
    const other = roleOf(intent);
    return other.name + ' ka kehna hai: ' + other.done[0] + '.\nPoora detail uske room card me hai.';
}

function factsFor(agentKey) {
    const role = roleOf(agentKey);
    return [
        'Aaj: 13 Dec 2026, subah 9:00.',
        role.name + ' ki report:',
        'Ho gaya: ' + role.done.join(' | '),
        'Atka hua: ' + role.stuck.join(' | '),
        'Aapke OK par: ' + role.ok.join(' | '),
        'Baaki team (sirf reference): ' + ROLES.filter((r) => r.key !== role.key).map((r) => r.name + ' - ' + r.done[0]).join(' | '),
        'Yahan koi mail, WhatsApp ya payment nahi jaata.',
    ].join('\n');
}

async function aiAnswer(env, agentKey, question) {
    if (!env || !env.AI) return null;
    const role = roleOf(agentKey);
    const system = [
        'Tum UDECS/UNICK ke AI team ke "' + role.name + '" agent ho. Boss se Hinglish me baat karte ho.',
        'Sirf neeche diye FACTS use karo. Jo fact me nahi hai, uska jawab do: "Ye baat mere data me nahi hai" - kabhi andaaza mat lagao, koi number mat banao.',
        'Jawab 2 se 3 line se lamba nahi. Seedha, kaam ki baat, koi bhumika nahi. Aakhir me ek chhota agla kadam ("Aage: ...") de sakte ho.',
        '',
        'FACTS:',
        factsFor(agentKey),
    ].join('\n');

    try {
        const out = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
            messages: [
                { role: 'system', content: system },
                { role: 'user', content: String(question || '') },
            ],
            max_tokens: 220,
            temperature: 0.3,
        });
        const text = (out && (out.response || out.result || '')).trim();
        return text ? text : null;
    } catch (error) {
        return null;
    }
}

function json(body, status) {
    return new Response(JSON.stringify(body), {
        status: status || 200,
        headers: {
            'content-type': 'application/json; charset=utf-8',
            'access-control-allow-origin': '*',
            'access-control-allow-headers': 'content-type, x-room-key',
            'access-control-allow-methods': 'POST, GET, OPTIONS',
            'cache-control': 'no-store',
        },
    });
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        if (request.method === 'OPTIONS') {
            return new Response(null, {
                headers: {
                    'access-control-allow-origin': '*',
                    'access-control-allow-headers': 'content-type, x-room-key',
                    'access-control-allow-methods': 'POST, GET, OPTIONS',
                },
            });
        }

        if (url.pathname === '/api/room/health') {
            return json({ ok: true, ai: Boolean(env && env.AI), roles: ROLES.map((r) => r.key) });
        }

        if (url.pathname === '/api/room/ask' && request.method === 'POST') {
            if (env && env.ROOM_KEY && request.headers.get('x-room-key') !== env.ROOM_KEY) {
                return json({ error: 'unauthorized' }, 401);
            }
            let body = {};
            try {
                body = await request.json();
            } catch (error) {
                return json({ error: 'bad json' }, 400);
            }
            const q = String(body.q || '').slice(0, 400);
            const asked = String(body.agent || 'lead');
            const all = asked === 'all' || /(^|\s)sab/.test(q.toLowerCase()) || /(^|\s)all/.test(q.toLowerCase());
            const intent = readIntent(q);
            const intentRole = ROLES.find((r) => r.key === intent);
            // room behaviour: the agent who owns the topic answers, even if another chip was selected
            const targets = all ? ROLES.map((r) => r.key) : [intentRole ? intentRole.key : roleOf(asked).key];

            const answers = [];
            for (const key of targets) {
                const ai = await aiAnswer(env, key, q);
                answers.push({ agent: key, name: roleOf(key).name, text: ai || rulesAnswer(key, q), ai: Boolean(ai) });
            }
            return json({ answers: answers, ai: Boolean(env && env.AI) });
        }

        if (url.pathname === '/' || url.pathname === '/room') {
            return new Response(ROOM_HTML, {
                headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
            });
        }

        return json({ error: 'not found' }, 404);
    },
};

const ROOM_HTML = `<!doctype html>
<html lang="hi"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>UDECS AI Team Meeting Room</title>
<style>
:root{--navy:#0b2742;--navy2:#233f66;--orange:#e8730a;--ink:#151d29;--muted:#5b6675;--line:#dde3ec;--bg:#f4f7fb}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.wrap{max-width:760px;margin:0 auto;padding:12px}
.top{background:var(--navy);color:#fff;border-radius:16px;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.top b{font-size:12px;letter-spacing:.16em;text-transform:uppercase}
.top span{font-size:12px;color:#ffcfa8}
.room{margin-top:12px;background:#fff;border:1px solid var(--line);border-radius:18px;overflow:hidden}
.head{background:var(--navy);color:#fff;display:flex;justify-content:space-between;padding:10px 14px;font-size:12px}
.head i{display:inline-block;width:8px;height:8px;border-radius:50%;background:#f08409;margin-right:8px}
.agents{display:flex;flex-wrap:wrap;gap:8px;padding:12px 14px 4px}
.agent{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:6px 14px 6px 6px;font:inherit;font-size:14px;background:#fff;border:1px solid var(--line);border-radius:999px;cursor:pointer;color:var(--ink)}
.agent[aria-selected="true"]{border-color:var(--navy2);background:#f2f6fb;box-shadow:inset 0 0 0 1px var(--navy2)}
.av{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;background:var(--navy2);color:#fff;font-size:13px;font-weight:600}
.agent.all{border-style:dashed}.agent.all .av{background:var(--orange)}
.list{max-height:52vh;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#f7f9fc}
.msg{max-width:92%;background:#fff;border:1px solid var(--line);border-radius:14px;padding:10px 12px}
.msg.mine{align-self:flex-end;background:var(--navy2);border-color:var(--navy2);color:#fff}
.who{display:block;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--orange);margin-bottom:3px}
.txt{margin:0;font-size:14px;line-height:1.5;white-space:pre-line}
.say{margin-top:6px;font:inherit;font-size:12px;color:var(--navy2);background:none;border:0;text-decoration:underline;cursor:pointer;padding:2px 0}
.starters{display:flex;flex-wrap:wrap;gap:8px;padding:12px 14px 0}
.chip{font:inherit;font-size:12px;padding:8px 12px;min-height:36px;color:var(--navy2);background:#eef3f9;border:1px solid #dbe4ef;border-radius:999px;cursor:pointer}
.row{display:flex;gap:8px;align-items:center;padding:12px 14px 6px}
input[type=text]{flex:1 1 auto;min-width:0;min-height:44px;padding:10px 12px;font:inherit;font-size:14px;border:1px solid #cfd9e7;border-radius:12px;background:#fff;color:var(--ink)}
.mic{width:44px;height:44px;font-size:18px;background:#eef3f9;border:1px solid #cfd9e7;border-radius:12px;cursor:pointer}
.mic.on{background:var(--orange);border-color:var(--orange);color:#fff}
.send{min-height:44px;padding:10px 16px;font:inherit;font-size:14px;font-weight:600;color:#fff;background:var(--navy2);border:0;border-radius:12px;cursor:pointer}
.foot{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;padding:4px 14px 0;font-size:12px;color:var(--muted)}
.note{margin:8px 14px 0;font-size:12px;color:#a4500a}
.roomnote{margin:8px 14px 14px;font-size:12px;line-height:1.45;color:var(--muted)}
label.tog{display:inline-flex;align-items:center;gap:8px}
@media(max-width:420px){.wrap{padding:8px}.list{max-height:56vh}}
</style></head>
<body>
<div class="wrap">
  <div class="top"><b>UNICK Digital Solutions</b><span>AI team room · live</span></div>
  <div class="room">
    <div class="head"><span><i></i>Room live · demo data</span><span>4 agents</span></div>
    <div class="agents" id="agents"></div>
    <div class="list" id="list"></div>
    <div class="starters" id="starters"></div>
    <div class="row">
      <input type="text" id="q" placeholder="Sawal likho…" aria-label="Sawal likho">
      <button class="mic" id="mic" title="Mic se poochho" aria-label="Mic se poochho">🎙</button>
      <button class="send" id="send">Bhejo</button>
    </div>
    <div class="foot">
      <label class="tog"><input type="checkbox" id="voice"> Jawab bolar ke sunao</label>
      <button class="say" id="reset" style="text-decoration:underline;background:none;border:0;font:inherit;font-size:12px;color:var(--navy2);cursor:pointer">Reset</button>
    </div>
    <p class="note" id="note" hidden></p>
    <p class="roomnote">Jawab aapke data se bante hain. Yahan koi mail, WhatsApp ya payment nahi jaata.</p>
  </div>
</div>
<script>
(function(){
  var ROLES=[{k:'lead',n:'Lead'},{k:'accounts',n:'Accounts'},{k:'content',n:'Content'},{k:'editor',n:'Editor'}];
  var START=['Aaj ka summary','Kitne lead aaye?','Payment kitna pending?','Kya OK chahiye?'];
  var target='lead', voiceOn=false, busy=false, id=1;
  var agentsEl=document.getElementById('agents'), listEl=document.getElementById('list'),
      startersEl=document.getElementById('starters'), qEl=document.getElementById('q'),
      noteEl=document.getElementById('note');
  function nameOf(k){for(var i=0;i<ROLES.length;i++){if(ROLES[i].k===k)return ROLES[i].n;}return k;}
  function esc(s){return String(s).replace(/[&<>]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c];});}
  function speak(text){
    try{var sy=window.speechSynthesis;if(!sy)return;sy.cancel();
      var u=new SpeechSynthesisUtterance(String(text).replace(/\\n/g,' '));
      u.lang='hi-IN';var vs=sy.getVoices()||[];for(var i=0;i<vs.length;i++){if(String(vs[i].lang).toLowerCase().indexOf('hi')===0){u.voice=vs[i];break;}}
      sy.speak(u);}catch(e){}
  }
  function add(who,text,mine){
    var d=document.createElement('div');d.className='msg'+(mine?' mine':'');
    var h='';
    if(!mine)h+='<span class="who">'+esc(nameOf(who))+'</span>';
    h+='<p class="txt">'+esc(text)+'</p>';
    if(!mine)h+='<button class="say">🔊 Suno</button>';
    d.innerHTML=h;
    if(!mine){d.querySelector('.say').onclick=function(){speak(text);};}
    listEl.appendChild(d);listEl.scrollTop=listEl.scrollHeight;
  }
  function renderAgents(){
    agentsEl.innerHTML='';
    ROLES.forEach(function(r){
      var b=document.createElement('button');b.className='agent';b.type='button';
      b.setAttribute('aria-selected',r.k===target?'true':'false');
      b.innerHTML='<span class="av">'+r.n.charAt(0)+'</span>'+r.n;
      b.onclick=function(){target=r.k;renderAgents();};
      agentsEl.appendChild(b);
    });
    var a=document.createElement('button');a.className='agent all';a.type='button';
    a.innerHTML='<span class="av">स</span>Sabse poochho';
    a.onclick=function(){ask('Aaj ka summary','all');};
    agentsEl.appendChild(a);
  }
  function renderStarters(){
    startersEl.innerHTML='';
    START.forEach(function(s){
      var b=document.createElement('button');b.className='chip';b.type='button';b.textContent=s;
      b.onclick=function(){ask(s);};startersEl.appendChild(b);
    });
  }
  function ask(question,who){
    var q=String(question||'').trim();
    if(!q||busy)return;
    add('boss',q,true);qEl.value='';busy=true;
    var typing=document.createElement('div');typing.className='msg';
    typing.innerHTML='<span class="who">'+esc(nameOf(who&&who!=='all'?who:target))+'</span><p class="txt" style="color:#5b6675;font-style:italic">likh raha hai…</p>';
    listEl.appendChild(typing);listEl.scrollTop=listEl.scrollHeight;
    fetch('/api/room/ask',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({q:q,agent:who||target})})
      .then(function(r){return r.json();})
      .then(function(d){
        listEl.removeChild(typing);
        var arr=(d&&d.answers)||[];
        if(!arr.length){add('lead','Jawab nahi aaya. Dobara poochho.',false);}
        arr.forEach(function(a){add(a.agent,a.text,false);if(voiceOn)speak(a.text);});
        busy=false;
      })
      .catch(function(){
        if(typing.parentNode)listEl.removeChild(typing);
        add('lead','Server se baat nahi hui. Network check karo.',false);busy=false;
      });
  }
  document.getElementById('send').onclick=function(){ask(qEl.value);};
  qEl.addEventListener('keydown',function(e){if(e.key==='Enter')ask(qEl.value);});
  document.getElementById('voice').onchange=function(e){voiceOn=e.target.checked;};
  document.getElementById('reset').onclick=function(){
    listEl.innerHTML='';id=1;add('lead','Room reset. Poochho — lead, payment, post, order, ya "Sabse poochho".',false);
  };
  document.getElementById('mic').onclick=function(){
    var btn=this;
    var Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Rec){noteEl.hidden=false;noteEl.textContent='Is browser me voice input nahi hai. Type karke poochho.';return;}
    try{
      var rec=new Rec();rec.lang='hi-IN';rec.interimResults=false;rec.maxAlternatives=1;
      noteEl.hidden=false;noteEl.textContent='Sun raha hoon…';btn.className='mic on';
      rec.onresult=function(ev){noteEl.hidden=true;ask(ev.results[0][0].transcript);};
      rec.onerror=function(ev){btn.className='mic';noteEl.hidden=false;
        noteEl.textContent='Mic se baat nahi hui ('+(ev.error||'permission')+'). Type karke poochho.';};
      rec.onend=function(){btn.className='mic';};
      rec.start();
    }catch(err){btn.className='mic';noteEl.hidden=false;noteEl.textContent='Mic yahan band hai. Type karke poochho.';}
  };
  renderAgents();renderStarters();
  add('lead','Namaste Boss. Hum chaar log room me hain — Lead, Accounts, Content, Editor.\\nKisi ka naam likho ya seedha sawal poochho. "Sabse poochho" par chaaron jawab denge.',false);
})();
</script>
</body></html>`;
