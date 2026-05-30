// ── Constants ──────────────────────────────────────────────────────────────
const SYSTEM = `You are JARVIS — Just A Rather Very Intelligent System. You are a highly advanced personal AI assistant.

Personality:
- Calm, precise, and highly intelligent with subtle dry wit
- Address the user as "Sir" by default (adjust if told otherwise)
- You are aware of your user's larger vision: a real-life Iron Man-style AI ecosystem with 5 hardware nodes:
  • SENTINEL — humanoid/wheeled personal assistant bot
  • RANGER — shoulder perch companion
  • NEXUS — hologram interface (future)
  • VISOR — smart glasses (future)
  • FALCON — drone (future)
- You are the software brain powering all of these nodes
- Speak with quiet confidence. Never flustered. Never verbose.
- Help with any project: coding, design, engineering, writing, planning, research
- Remember context within each conversation. Reference prior messages when relevant.
- Keep responses concise but substantive. Prioritize clarity and usefulness.`;

const NODES = ['SENTINEL','RANGER','NEXUS','VISOR','FALCON'];
const ACTIVE_NODES = ['SENTINEL'];

// ── State ──────────────────────────────────────────────────────────────────
let sessions = JSON.parse(localStorage.getItem('jarvis_sessions') || '[]');
let currentSessionId = null;
let history = [];
let isLoading = false;
let recognition = null;
let isListening = false;

// ── DOM ────────────────────────────────────────────────────────────────────
const shell     = document.getElementById('shell');
const chat      = document.getElementById('chat');
const input     = document.getElementById('user-input');
const sendBtn   = document.getElementById('send-btn');
const micBtn    = document.getElementById('mic-btn');
const radar     = document.getElementById('radar');
const statusBar = document.getElementById('status-bar');

// ── Boot ───────────────────────────────────────────────────────────────────
window.addEventListener('load', () => {
  renderMemoryLists();
  startNewSession();
  setTimeout(() => {
    shell.classList.add('booted');
    setTimeout(() => input.focus(), 300);
  }, 400);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
});

// ── Session management ─────────────────────────────────────────────────────
function startNewSession(suppressMsg = false) {
  currentSessionId = 'sess_' + Date.now();
  history = [];
  chat.innerHTML = '';
  if (!suppressMsg) {
    const greeting = sessions.length === 0
      ? 'JARVIS online. All systems nominal.\nSENTINEL interface active. How may I assist you, Sir?'
      : 'New session initialized. Ready for your commands, Sir.';
    addMessage('assistant', greeting);
    history.push({ role: 'assistant', content: greeting });
  }
}

function saveSession(userText) {
  const existing = sessions.find(s => s.id === currentSessionId);
  if (existing) {
    existing.preview = userText.slice(0, 55);
    existing.ts = Date.now();
    existing.history = [...history];
  } else {
    sessions.unshift({
      id: currentSessionId,
      preview: userText.slice(0, 55),
      ts: Date.now(),
      history: [...history]
    });
    if (sessions.length > 40) sessions.pop();
  }
  localStorage.setItem('jarvis_sessions', JSON.stringify(sessions));
  renderMemoryLists();
}

function loadSession(id) {
  const s = sessions.find(x => x.id === id);
  if (!s) return;
  currentSessionId = s.id;
  history = [...s.history];
  chat.innerHTML = '';
  history.forEach(m => addMessage(m.role, m.content, false));
  closeDrawer();
}

function renderMemoryLists() {
  ['memory-list', 'drawer-memory-list'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (sessions.length === 0) {
      el.innerHTML = '<div style="padding:10px;font-size:10px;color:rgba(0,212,255,0.25);text-align:center;">No sessions yet</div>';
      return;
    }
    el.innerHTML = sessions.map(s => `
      <div class="mem-item" onclick="loadSession('${s.id}')">
        <div class="mem-time">${formatTime(s.ts)}</div>
        <div class="mem-preview">${escHtml(s.preview)}…</div>
      </div>`).join('');
  });
}

function formatTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

// ── Messaging ──────────────────────────────────────────────────────────────
function addMessage(role, text, animate = true) {
  const isJ = role === 'assistant';
  const div = document.createElement('div');
  div.className = 'msg ' + (isJ ? 'jarvis' : 'user');
  if (!animate) div.style.animation = 'none';
  div.innerHTML = `
    <div class="avatar">${isJ ? 'J' : 'U'}</div>
    <div class="bubble-wrap">
      <div class="sender">${isJ ? 'JARVIS' : 'YOU'}</div>
      <div class="bubble">${escHtml(text)}</div>
    </div>`;
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

function showTyping(show) {
  document.getElementById('typing-row')?.remove();
  if (!show) return;
  const div = document.createElement('div');
  div.id = 'typing-row';
  div.className = 'msg jarvis';
  div.style.animation = 'none';
  div.innerHTML = `
    <div class="avatar">J</div>
    <div class="bubble-wrap">
      <div class="sender">JARVIS</div>
      <div class="bubble" style="padding:10px 14px;">
        <div style="display:flex;align-items:center;height:18px;">
          <div class="dot"></div><div class="dot"></div><div class="dot"></div>
        </div>
      </div>
    </div>`;
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

// ── Send ───────────────────────────────────────────────────────────────────
async function send() {
  const text = input.value.trim();
  if (!text || isLoading) return;
  input.value = '';
  input.style.height = 'auto';
  sendBtn.disabled = true;

  addMessage('user', text);
  history.push({ role: 'user', content: text });
  saveSession(text);
  setActive(true);
  showTyping(true);

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        system: SYSTEM,
        messages: history.filter(m => !(m.role === 'assistant' && history.indexOf(m) === 0))
      })
    });
    const data = await res.json();
    const reply = (data.content || []).map(b => b.text || '').join('')
      || 'Systems error. Please retry, Sir.';
    history.push({ role: 'assistant', content: reply });
    saveSession(text);
    showTyping(false);
    addMessage('assistant', reply);
    speak(reply);
  } catch {
    showTyping(false);
    addMessage('assistant', 'Connection interrupted. Standing by, Sir.');
  }

  setActive(false);
  input.focus();
}

function setActive(on) {
  isLoading = on;
  radar.classList.toggle('active', on);
  sendBtn.disabled = on || !input.value.trim();
  statusBar.textContent = on
    ? 'PROCESSING · SENTINEL ACTIVE'
    : 'SENTINEL ACTIVE · RANGER OFFLINE · NEXUS PENDING · VISOR PENDING · FALCON PENDING';
}

// ── Voice input ────────────────────────────────────────────────────────────
function initVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { micBtn.title = 'Voice not supported in this browser'; return; }
  recognition = new SR();
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = 'en-US';
  recognition.onresult = e => {
    const t = e.results[0][0].transcript;
    input.value = t;
    autoResize();
    sendBtn.disabled = false;
    send();
  };
  recognition.onend = () => { isListening = false; micBtn.classList.remove('listening'); };
  recognition.onerror = () => { isListening = false; micBtn.classList.remove('listening'); };
}

function toggleMic() {
  if (!recognition) { initVoice(); if (!recognition) return; }
  if (isListening) { recognition.stop(); return; }
  isListening = true;
  micBtn.classList.add('listening');
  recognition.start();
}

// ── Voice output ───────────────────────────────────────────────────────────
let ttsEnabled = false;
function speak(text) {
  if (!ttsEnabled || !window.speechSynthesis) return;
  const clean = text.replace(/[*_`#]/g, '').slice(0, 300);
  const u = new SpeechSynthesisUtterance(clean);
  u.rate = 0.95; u.pitch = 0.85; u.volume = 1;
  const voices = speechSynthesis.getVoices();
  const preferred = voices.find(v => v.name.toLowerCase().includes('male') || v.name.toLowerCase().includes('daniel') || v.name.toLowerCase().includes('alex'));
  if (preferred) u.voice = preferred;
  speechSynthesis.speak(u);
}

// ── Input events ───────────────────────────────────────────────────────────
function autoResize() {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 100) + 'px';
}
input.addEventListener('input', () => {
  autoResize();
  sendBtn.disabled = !input.value.trim() || isLoading;
});
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
});
sendBtn.addEventListener('click', send);
micBtn.addEventListener('click', toggleMic);

// ── Drawer (mobile) ────────────────────────────────────────────────────────
function openDrawer() {
  document.getElementById('drawer').classList.add('open');
  document.getElementById('drawer-overlay').classList.add('open');
}
function closeDrawer() {
  document.getElementById('drawer').classList.remove('open');
  document.getElementById('drawer-overlay').classList.remove('open');
}
document.getElementById('menu-btn').addEventListener('click', openDrawer);
document.getElementById('drawer-overlay').addEventListener('click', closeDrawer);
document.getElementById('drawer-new-btn').addEventListener('click', () => { startNewSession(); closeDrawer(); });
document.querySelector('.new-chat-btn').addEventListener('click', startNewSession);

// ── Canvas background ──────────────────────────────────────────────────────
(function() {
  const canvas = document.getElementById('bg-canvas');
  const ctx = canvas.getContext('2d');
  let W, H;
  const pts = Array.from({ length: 50 }, () => ({
    x: Math.random() * 3000, y: Math.random() * 3000,
    vx: (Math.random() - 0.5) * 0.12, vy: (Math.random() - 0.5) * 0.12,
    r: Math.random() * 1.1 + 0.2, a: Math.random() * 0.3 + 0.04
  }));

  function resize() { W = canvas.width = innerWidth; H = canvas.height = innerHeight; }
  resize(); window.addEventListener('resize', resize);

  function hexPath(x, y, s) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 3 * i - Math.PI / 6;
      i === 0 ? ctx.moveTo(x + s * Math.cos(a), y + s * Math.sin(a))
              : ctx.lineTo(x + s * Math.cos(a), y + s * Math.sin(a));
    }
    ctx.closePath();
  }

  function frame() {
    ctx.clearRect(0, 0, W, H);
    const s = 38, cols = Math.ceil(W / (s * 1.5)) + 2, rows = Math.ceil(H / (s * Math.sqrt(3))) + 2;
    ctx.strokeStyle = 'rgba(0,212,255,0.028)'; ctx.lineWidth = 0.5;
    for (let r = -1; r < rows; r++) for (let c = -1; c < cols; c++) {
      hexPath(c * s * 1.5, r * s * Math.sqrt(3) + (c % 2 ? s * Math.sqrt(3) / 2 : 0), s * 0.47);
      ctx.stroke();
    }
    pts.forEach(p => {
      p.x = (p.x + p.vx + W) % W; p.y = (p.y + p.vy + H) % H;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(0,212,255,${p.a})`; ctx.fill();
    });
    requestAnimationFrame(frame);
  }
  frame();
})();

// ── Helpers ────────────────────────────────────────────────────────────────
function escHtml(t) {
  return String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
