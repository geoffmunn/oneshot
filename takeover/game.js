/* TAKEOVER — browser remake of the Commodore 64 BASIC game by Walwyn.
   Game rules follow the original listing; line numbers in comments refer to it. */
'use strict';
(() => {

// ───────────────────────── helpers ─────────────────────────
const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = n => Math.floor(Math.random() * n);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, p) => a + (b - a) * p;
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
}

// ───────────────────────── game data (lines 14-18, 61-75) ─────────────────────────
const GOV = 1, REB = -1;
const TYPES = ['Communist', 'Socialist', 'Liberal', 'Rightwing', 'Fascist'];
const TYPE_BLURB = ['Far left', 'Left', 'Centre', 'Right', 'Far right'];
const TYPE_CHIP = ['#c62828', '#e0655a', '#8d8d8d', '#5a8be0', '#1f4fb3'];
const MOODS = ['will', 'probably will', 'might', "probably won't", 'will not'];
const STRENGTH = ['Very weak and about to fall', 'Weak and unpopular', 'Reasonably secure',
  'Stable and strong', 'Very secure and highly popular'];
// name, L = political leaning (1-5), G = pro-government bias (-2..+6), S = points
const BUILDINGS = [
  { name: 'Government Building', L: 3, G: 2, S: 3 },
  { name: 'Radio Station', L: 3, G: 0, S: 3 },
  { name: 'Newspaper Office', L: 3, G: 0, S: 2 },
  { name: 'Police Station', L: 4, G: 2, S: 5 },
  { name: 'Military HQ', L: 5, G: 1, S: 8 },
  { name: 'Trades Union', L: 1, G: 0, S: 5 },
  { name: 'Xerxes Palace', L: 3, G: 6, S: 9 },
  { name: 'University', L: 1, G: -2, S: 4 },
  { name: 'Airport', L: 4, G: 1, S: 3 },
  { name: 'Hospital', L: 3, G: 0, S: 2 },
  { name: 'Bank', L: 3, G: 3, S: 1 },
  { name: 'Shopping Centre', L: 4, G: 2, S: 1 },
  { name: 'Cathedral', L: 3, G: -1, S: 2 },
  { name: 'Factory', L: 2, G: 1, S: 3 },
  { name: 'Jail', L: 3, G: -2, S: 1 },
];
// news roll 1-10 → building index (line 3060): radio x3, newspaper x2, airport, cathedral, hospital, palace, bank
const NEWS_TABLE = [1, 1, 1, 2, 2, 8, 12, 9, 6, 10];
const WIN_POINTS = 35;

const RED = { name: 'red', main: '#d8362f', dark: '#7f1813', light: '#ff8076' };
const BLUE = { name: 'blue', main: '#2f74e0', dark: '#153a80', light: '#86b6ff' };
const GREY = { name: 'grey', main: '#9aa0a6', dark: '#555b61', light: '#d0d4d8' };
const WHITE = { name: 'white', main: '#f4f4f4', dark: '#b9b9b9', light: '#ffffff' };

const COLS = 11, ROWS = 7;
const isB = (x, y) => x % 2 === 0 && y % 2 === 0;
const sq = (x, y) => String.fromCharCode(64 + x) + y;

let S = null;                 // current game state
const sel = { g: 0, p: 0, d: 0 };
class GameOver { constructor(win) { this.win = win; } }
const colOf = o => o > 0 ? S.cGov : o < 0 ? S.cReb : GREY;

// ───────────────────────── sound (WebAudio, all synthesised) ─────────────────────────
const Snd = (() => {
  let ac = null, out = null, nbuf = null, muted = false;
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    out = ac.createGain(); out.gain.value = muted ? 0 : 0.6; out.connect(ac.destination);
    nbuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = nbuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function tone(f, dur, { type = 'square', vol = 0.14, at = 0, to = null } = {}) {
    if (!ac) return;
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(dur, { vol = 0.3, type = 'lowpass', f = 1000, q = 1, at = 0, to = null } = {}) {
    if (!ac) return;
    const t = ac.currentTime + at, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = nbuf; s.loop = true;
    fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
    if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(out); s.start(t, Math.random() * 0.9); s.stop(t + dur + 0.03);
  }
  const seq = (notes, opt = {}) => { let at = 0; notes.forEach(([f, d]) => { if (f) tone(f, d * 0.95, { ...opt, at }); at += d; }); };
  return {
    init,
    toggle() { muted = !muted; if (out) out.gain.value = muted ? 0 : 0.6; return !muted; },
    click() { tone(700, 0.05, { vol: 0.07 }); },
    blip() { tone(980, 0.07, { vol: 0.08, type: 'triangle' }); },
    tick() { noise(0.03, { vol: 0.14, type: 'highpass', f: 3200 }); },
    shot() { noise(0.09, { vol: 0.28, type: 'bandpass', f: 1300 + Math.random() * 900, q: 0.8 }); },
    cannon() { noise(0.35, { vol: 0.7, f: 1700, to: 180 }); tone(160, 0.25, { type: 'sine', vol: 0.5, to: 50 }); },
    boom() { noise(0.9, { vol: 0.9, f: 900, to: 60 }); tone(110, 0.6, { type: 'sine', vol: 0.6, to: 35 }); },
    rumble(d) { noise(d, { vol: 0.2, f: 110 }); },
    march() { for (let i = 0; i < 6; i++) noise(0.06, { vol: 0.2, type: 'bandpass', f: 280, at: i * 0.15 }); },
    take() { seq([[440, 0.09], [660, 0.14]], { vol: 0.1 }); },
    fail() { tone(220, 0.3, { type: 'sawtooth', to: 105, vol: 0.12 }); },
    neutral() { seq([[392, 0.22], [392, 0.3]], { type: 'triangle', vol: 0.16 }); },
    good() { seq([[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.3]], { vol: 0.1 }); },
    bad() { seq([[392, 0.16], [330, 0.16], [262, 0.4]], { type: 'sawtooth', vol: 0.1 }); },
    jingle() { seq([[880, 0.1], [660, 0.1], [880, 0.1], [1109, 0.25]], { type: 'triangle', vol: 0.14 }); },
    fanfare() {
      const n = [[392, 0.16], [523, 0.16], [659, 0.16], [784, 0.5], [659, 0.16], [784, 0.16], [1047, 0.9]];
      seq(n, { vol: 0.1 }); seq(n.map(([f, d]) => [f / 2, d]), { type: 'triangle', vol: 0.16 });
    },
    dirge() {
      seq([[220, 0.6], [220, 0.45], [220, 0.15], [220, 0.6], [262, 0.45], [247, 0.15], [247, 0.45], [220, 0.15], [220, 0.45], [208, 0.15], [220, 1.1]],
        { type: 'triangle', vol: 0.2 });
    },
    drumroll(d) { for (let t = 0; t < d; t += 0.055) noise(0.05, { vol: 0.08 + 0.14 * t / d, type: 'bandpass', f: 320, at: t }); },
    volley() { for (let i = 0; i < 5; i++) noise(0.16, { vol: 0.5, type: 'bandpass', f: 1200 + i * 150, q: 0.7, at: i * 0.025 }); noise(0.8, { vol: 0.4, f: 500, to: 80, at: 0.05 }); },
    firework() { noise(0.45, { vol: 0.22, type: 'bandpass', f: 2600, to: 500 }); tone(140, 0.2, { type: 'sine', vol: 0.25, to: 60 }); },
  };
})();

// ───────────────────────── animation loop ─────────────────────────
const anims = new Set();
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  anims.forEach(f => f(now, dt));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ───────────────────────── shared drawing ─────────────────────────
function makeSkyline(w, seed, minH, maxH) {
  let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out = [];
  let x = -10;
  while (x < w) {
    const bw = 24 + r() * 50, bh = minH + r() * (maxH - minH), wins = [];
    for (let wy = 8; wy < bh - 6; wy += 12) for (let wx = 5; wx < bw - 7; wx += 10) if (r() < 0.3) wins.push([wx, wy]);
    out.push({ x, w: bw, h: bh, wins });
    x += bw + 2;
  }
  return out;
}
function drawSkyline(c, sk, baseY, fill, winFill) {
  for (const b of sk) {
    c.fillStyle = fill; c.fillRect(b.x, baseY - b.h, b.w, b.h);
    if (winFill) { c.fillStyle = winFill; for (const w of b.wins) c.fillRect(b.x + w[0], baseY - b.h + w[1], 4, 5); }
  }
}
// waving flag; dir = 1 flies right of the pole, -1 flies left
function waveFlag(c, x, y, w, h, col, t, dir = 1) {
  for (let i = 0; i < w; i += 2) {
    const yo = Math.sin(t * 4 + i * 0.16) * (h * 0.14) * (i / w);
    c.fillStyle = i % 8 < 4 ? col.main : (col.light || col.main);
    c.fillStyle = col.main;
    c.fillRect(x + dir * i - (dir < 0 ? 2.5 : 0), y + yo, 2.6, h);
    c.fillStyle = 'rgba(0,0,0,' + (0.12 + 0.1 * Math.sin(t * 4 + i * 0.16)) + ')';
    c.fillRect(x + dir * i - (dir < 0 ? 2.5 : 0), y + yo, 2.6, h);
  }
}
function soldier(c, x, y, col, dir, o = {}) {
  const s = o.scale || 1.5;
  c.save(); c.translate(x, y); c.scale(dir * s, s);
  if (o.fall) c.rotate(-Math.PI / 2 * Math.min(1, o.fall));
  const sw = o.walk != null ? Math.sin(o.walk) * 4 : 0;
  c.strokeStyle = '#22252a'; c.lineWidth = 2.4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-1, -9); c.lineTo(-1 + sw, 0); c.moveTo(1, -9); c.lineTo(1 - sw, 0); c.stroke();
  c.fillStyle = col.main; c.fillRect(-3.5, -21, 7, 13);
  c.fillStyle = '#e8b98c'; c.beginPath(); c.arc(0, -24.5, 3.4, 0, 7); c.fill();
  c.fillStyle = col.dark; c.beginPath(); c.arc(0, -25.2, 3.9, Math.PI, 0); c.fill();
  if (o.blind) { c.fillStyle = '#fff'; c.fillRect(-3.5, -25.6, 7, 2); }
  if (o.arms) {
    c.strokeStyle = col.main; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-3, -19); c.lineTo(-7, -29); c.moveTo(3, -19); c.lineTo(7, -29); c.stroke();
  } else if (o.rifle !== false) {
    const a = o.aim == null ? 1 : o.aim;
    c.strokeStyle = '#111'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-1, -16 + (1 - a) * 3); c.lineTo(11, -18 + (1 - a) * 10); c.stroke();
  }
  c.restore();
}
function tank(c, x, y, col, recoil, dead) {
  c.save(); c.translate(x, y);
  c.fillStyle = '#1d1f22'; rr(c, -46, -16, 92, 16, 8); c.fill();
  c.fillStyle = '#5b5f66';
  for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(-36 + i * 14.4, -8, 5, 0, 7); c.fill(); }
  c.fillStyle = dead ? '#2a2a2a' : col.main;
  c.beginPath(); c.moveTo(-44, -16); c.lineTo(-36, -30); c.lineTo(34, -30); c.lineTo(48, -16); c.closePath(); c.fill();
  c.fillStyle = dead ? '#1c1c1c' : col.dark;
  rr(c, -18, -45, 36, 16, 5); c.fill();
  c.save(); c.translate(14, -37); if (dead) c.rotate(0.35);
  c.fillRect(-recoil, -2.5, 46, 5); c.restore();
  if (!dead) { c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(-22, -23, 3.5, 0, 7); c.fill(); }
  c.restore();
}
function armouredCar(c, x, y, col) {
  c.save(); c.translate(x, y);
  c.fillStyle = col.main;
  c.beginPath(); c.moveTo(-34, -10); c.lineTo(-34, -27); c.lineTo(-12, -36); c.lineTo(18, -36); c.lineTo(34, -24); c.lineTo(34, -10); c.closePath(); c.fill();
  c.fillStyle = col.dark; c.fillRect(-8, -45, 18, 10); c.fillRect(8, -42, 22, 3);
  c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(12, -32, 12, 6);
  c.fillStyle = '#1d1f22';
  for (const wx of [-21, 21]) { c.beginPath(); c.arc(wx, -8, 9, 0, 7); c.fill(); }
  c.fillStyle = '#6a6e75';
  for (const wx of [-21, 21]) { c.beginPath(); c.arc(wx, -8, 3.5, 0, 7); c.fill(); }
  c.restore();
}
function stepParticles(c, parts, dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
    const a = p.life / p.max;
    c.globalAlpha = p.smoke ? a * 0.55 : a;
    c.fillStyle = p.col;
    c.beginPath(); c.arc(p.x, p.y, p.smoke ? p.r * (2 - a) : p.r, 0, 7); c.fill();
  }
  c.globalAlpha = 1;
}

// ───────────────────────── building artwork (drawn in a 100×100 box) ─────────────────────────
function art(c, j) {
  const R = (x, y, w, h, f) => { c.fillStyle = f; c.fillRect(x, y, w, h); };
  const P = (p, f) => { c.fillStyle = f; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
  const C = (x, y, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  const D = (x, y, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, Math.PI, 0); c.closePath(); c.fill(); };
  const L = (x1, y1, x2, y2, s, w = 1.5) => { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  const wins = (x, y, cols, rows, w, h, gx, gy, f = '#ffe9a6') => { for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) R(x + i * (w + gx), y + k * (h + gy), w, h, f); };
  const txt = (s, x, y, size, f) => { c.fillStyle = f; c.font = `bold ${size}px Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, x, y); };
  c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(50, 91, 45, 5, 0, 0, 7); c.fill();
  switch (j) {
    case 0: // Government Building
      R(10, 50, 80, 38, '#d9cfb8'); R(6, 86, 88, 5, '#b3a88e');
      D(50, 30, 12, '#8fb5a8'); L(50, 18, 50, 10, '#555');
      P([6, 50, 50, 28, 94, 50], '#ece3cf'); P([18, 47, 50, 32, 82, 47], '#cfc4a8');
      for (let i = 0; i < 6; i++) R(14 + i * 13.3, 52, 6, 34, '#f6f0df');
      R(44, 66, 12, 20, '#5a4632');
      break;
    case 1: // Radio Station
      R(20, 62, 60, 28, '#8fa3b5'); R(16, 58, 68, 6, '#5f7386');
      wins(25, 68, 2, 1, 9, 9, 4, 0); wins(57, 68, 2, 1, 9, 9, 4, 0); R(45, 72, 10, 18, '#3c4b5a');
      L(42, 58, 50, 12, '#333'); L(58, 58, 50, 12, '#333'); L(50, 58, 50, 10, '#333', 2);
      L(44, 46, 56, 46, '#333'); L(46, 34, 54, 34, '#333'); L(48, 22, 52, 22, '#333');
      C(50, 9, 3, '#ff3b30');
      c.strokeStyle = '#ffd54f'; c.lineWidth = 2;
      for (const r of [9, 15, 21]) {
        c.beginPath(); c.arc(50, 9, r, -0.6, 0.6); c.stroke();
        c.beginPath(); c.arc(50, 9, r, Math.PI - 0.6, Math.PI + 0.6); c.stroke();
      }
      break;
    case 2: // Newspaper Office
      R(16, 32, 68, 58, '#a8543a'); R(12, 28, 76, 6, '#6e3423');
      for (let y = 40; y < 90; y += 6) L(16, y, 84, y, 'rgba(0,0,0,.12)', 0.6);
      R(22, 37, 56, 13, '#f5f0e0'); txt('NEWS', 50, 44, 10, '#222');
      wins(22, 55, 4, 1, 10, 10, 5.3, 0); R(22, 72, 10, 10, '#ffe9a6'); R(68, 72, 10, 10, '#ffe9a6');
      R(42, 72, 16, 18, '#3a2a1e');
      break;
    case 3: // Police Station
      R(18, 44, 64, 46, '#3d5a80'); R(14, 40, 72, 6, '#22344d');
      R(28, 48, 44, 11, '#fff'); txt('POLICE', 50, 54, 8.5, '#1c2f4a');
      wins(23, 65, 1, 1, 12, 12, 0, 0, '#bfe3ff'); wins(65, 65, 1, 1, 12, 12, 0, 0, '#bfe3ff');
      R(43, 66, 14, 24, '#1c2f4a');
      R(48, 30, 4, 10, '#8a8f96'); C(50, 27, 6, 'rgba(60,170,255,.35)'); C(50, 27, 4, '#39a7ff');
      break;
    case 4: // Military HQ
      R(8, 34, 13, 56, '#4f5c31'); R(79, 34, 13, 56, '#4f5c31'); R(5, 30, 19, 6, '#3c4725'); R(76, 30, 19, 6, '#3c4725');
      R(18, 50, 64, 40, '#5d6b3a');
      for (let i = 0; i < 6; i++) R(21 + i * 10.4, 44, 6, 6, '#5d6b3a');
      C(30, 70, 6, '#4a5530'); C(68, 62, 7, '#4a5530'); C(72, 80, 5, '#6e7d45'); C(28, 58, 4, '#6e7d45');
      R(39, 66, 22, 24, '#2b331c'); L(50, 66, 50, 90, '#1a2010', 1);
      R(11, 44, 7, 3, '#1a2010'); R(82, 44, 7, 3, '#1a2010');
      c.fillStyle = '#f2c94c'; c.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 2.6 : 6; c.lineTo(50 + Math.cos(a) * r, 58 + Math.sin(a) * r); }
      c.closePath(); c.fill();
      break;
    case 5: // Trades Union
      R(18, 40, 64, 50, '#9c3d2e'); P([13, 41, 50, 18, 87, 41], '#742a1e');
      for (let i = 0; i < 8; i++) { c.save(); c.translate(50, 56); c.rotate(i * Math.PI / 4); R(-2.5, -14, 5, 6, '#f2c94c'); c.restore(); }
      C(50, 56, 10, '#f2c94c'); C(50, 56, 4.5, '#9c3d2e');
      R(24, 66, 10, 15, '#ffe9a6'); R(66, 66, 10, 15, '#ffe9a6'); R(43, 73, 14, 17, '#3b1a12');
      break;
    case 6: // Xerxes Palace
      R(6, 40, 13, 50, '#e6d498'); R(81, 40, 13, 50, '#e6d498');
      D(12.5, 40, 7.5, '#d4a017'); D(87.5, 40, 7.5, '#d4a017'); L(12.5, 33, 12.5, 26, '#d4a017'); L(87.5, 33, 87.5, 26, '#d4a017');
      R(16, 58, 68, 32, '#f1e3b0'); R(33, 42, 34, 48, '#f8eecb');
      D(50, 42, 17, '#d4a017'); D(50, 42, 11, '#e9bb3a'); L(50, 26, 50, 13, '#d4a017', 2); C(50, 11, 2.8, '#ffd54f');
      for (const x of [21, 71]) { R(x, 68, 8, 12, '#7a5a1c'); C(x + 4, 68, 4, '#7a5a1c'); }
      R(44, 70, 12, 20, '#6b4a1a'); C(50, 70, 6, '#6b4a1a');
      R(33, 56, 34, 3, '#d4a017'); R(6, 87, 88, 4, '#c9b87a');
      break;
    case 7: // University
      R(10, 56, 80, 34, '#c9b28a'); P([6, 57, 50, 44, 94, 57], '#7a5a3a');
      R(40, 22, 20, 68, '#d8c39a'); P([36, 23, 50, 6, 64, 23], '#5d4a7a');
      C(50, 35, 7, '#3b3050'); C(50, 35, 5.6, '#fff'); L(50, 35, 50, 31, '#222', 1); L(50, 35, 53, 36, '#222', 1);
      wins(15, 64, 2, 1, 8, 13, 5, 0); wins(64, 64, 2, 1, 8, 13, 5, 0);
      R(45, 72, 10, 18, '#4a3520'); C(50, 72, 5, '#4a3520'); R(44, 48, 12, 14, '#ffe9a6');
      break;
    case 8: // Airport
      R(6, 66, 62, 24, '#cfd8dc'); R(4, 62, 66, 5, '#90a4ae'); R(10, 71, 54, 9, '#7ec8e3');
      for (let x = 19; x < 64; x += 9) L(x, 71, x, 80, '#cfd8dc', 1);
      R(75, 36, 8, 54, '#b0bec5'); P([68, 37, 90, 37, 93, 24, 65, 24], '#4fb3d9'); R(63, 20, 32, 5, '#607d8b'); L(79, 20, 79, 9, '#444');
      C(79, 8, 2, '#ff3b30');
      c.save(); c.translate(34, 36); c.rotate(-0.22);
      c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0, 0, 24, 5, 0, 0, 7); c.fill();
      P([-6, 0, 6, 0, -4, 15, -10, 15], '#dfe6ea'); P([-18, -1, -24, -13, -18, -13, -11, -2], '#e53935');
      for (let x = -4; x < 16; x += 5) R(x, -2, 2.4, 2, '#4fb3d9');
      c.restore();
      break;
    case 9: // Hospital
      R(18, 32, 64, 58, '#f4f6f7'); R(14, 28, 72, 6, '#b0bec5');
      wins(23, 40, 1, 3, 11, 10, 0, 6, '#9fd3f0'); wins(66, 40, 1, 3, 11, 10, 0, 6, '#9fd3f0');
      R(45, 36, 10, 26, '#e53935'); R(37, 44, 26, 10, '#e53935');
      R(40, 70, 20, 20, '#78909c'); L(50, 70, 50, 90, '#f4f6f7', 1);
      break;
    case 10: // Bank
      R(14, 50, 72, 38, '#e6e0cf'); P([9, 51, 50, 28, 91, 51], '#c9b458'); C(50, 42, 7, '#f2d870'); txt('$', 50, 42.5, 11, '#5a4a10');
      for (let i = 0; i < 4; i++) R(19 + i * 18, 54, 8, 32, '#fffbe8');
      R(45.5, 66, 9, 20, '#6d5c1e'); R(9, 86, 82, 5, '#b5ab8c');
      break;
    case 11: // Shopping Centre
      R(10, 44, 80, 46, '#d98bb0'); R(8, 40, 84, 5, '#a45682');
      R(26, 30, 48, 13, '#ffd54f'); txt('SHOP', 50, 37, 9.5, '#6a1b4d');
      R(14, 66, 72, 24, '#8fd3f4'); for (let x = 26; x < 86; x += 12) L(x, 66, x, 90, '#d98bb0', 1.2);
      for (let i = 0; i < 8; i++) R(10 + i * 10, 56, 10, 9, i % 2 ? '#fff' : '#e53935');
      R(44, 72, 12, 18, '#3b6f8c');
      break;
    case 12: // Cathedral
      R(16, 34, 16, 56, '#a9a397'); R(68, 34, 16, 56, '#a9a397');
      P([13, 35, 24, 8, 35, 35], '#55606e'); P([65, 35, 76, 8, 87, 35], '#55606e');
      L(24, 9, 24, 1, '#f2c94c'); L(21, 4, 27, 4, '#f2c94c'); L(76, 9, 76, 1, '#f2c94c'); L(73, 4, 79, 4, '#f2c94c');
      R(30, 48, 40, 42, '#b9b3a7'); P([30, 49, 50, 28, 70, 49], '#8f897d');
      C(50, 58, 8, '#4a3a7a'); C(50, 58, 6.5, '#7b4fc9'); C(50, 58, 2.8, '#f2c94c');
      P([44, 90, 44, 76, 50, 69, 56, 76, 56, 90], '#4a3a2a');
      R(21, 46, 6, 12, '#3b3050'); R(73, 46, 6, 12, '#3b3050');
      break;
    case 13: // Factory
      R(76, 20, 9, 70, '#795548'); R(76, 25, 9, 4, '#e0e0e0'); R(63, 34, 8, 30, '#6d4c41');
      C(81, 14, 6, 'rgba(210,210,210,.85)'); C(88, 7, 5, 'rgba(210,210,210,.7)'); C(67, 28, 4.5, 'rgba(210,210,210,.8)');
      R(10, 58, 68, 32, '#8d6e63');
      for (let i = 0; i < 4; i++) P([10 + i * 16, 59, 10 + i * 16, 45, 26 + i * 16, 59], '#5d4037');
      wins(15, 65, 4, 1, 9, 8, 5, 0, '#ffcc66'); R(15, 78, 22, 12, '#4e342e'); R(46, 78, 22, 4, '#6d4c41');
      break;
    case 14: // Jail
      R(81, 26, 9, 64, '#6f757b'); R(77, 18, 17, 10, '#4b5056'); P([75, 18, 85.5, 10, 96, 18], '#33373c'); R(80, 21, 11, 4, '#ffe9a6');
      R(8, 56, 72, 34, '#7e848a');
      c.strokeStyle = '#2b2b2b'; c.lineWidth = 1; c.beginPath();
      for (let x = 8; x < 80; x += 6) { c.moveTo(x, 56); c.lineTo(x + 3, 51); c.lineTo(x + 6, 56); } c.stroke();
      R(20, 34, 50, 56, '#9da3a8'); R(17, 31, 56, 5, '#6f757b');
      for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) {
        const x = 25 + i * 15, y = 41 + k * 15;
        R(x, y, 10, 9, '#22262b'); for (let b = 2.5; b < 10; b += 2.5) L(x + b, y, x + b, y + 9, '#b9bfc5', 0.9);
      }
      R(41, 73, 9, 17, '#2b2f34'); for (let b = 2; b < 9; b += 2.3) L(41 + b, 73, 41 + b, 90, '#888', 0.8);
      break;
  }
}
const spriteCache = {};
function sprite(j, size) {
  const k = j + '_' + size;
  if (!spriteCache[k]) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const c = cv.getContext('2d'); c.scale(size / 100, size / 100); art(c, j);
    spriteCache[k] = cv;
  }
  return spriteCache[k];
}
const spriteURL = j => sprite(j, 240).toDataURL();

// ───────────────────────── pre-game backdrop ─────────────────────────
const bcv = $('#backdrop'), bctx = bcv.getContext('2d');
let bsky = [];
function sizeBackdrop() { bcv.width = innerWidth; bcv.height = innerHeight; bsky = makeSkyline(bcv.width, 7, bcv.height * 0.08, bcv.height * 0.3); }
addEventListener('resize', sizeBackdrop); sizeBackdrop();
function drawBackdrop(now) {
  const c = bctx, w = bcv.width, h = bcv.height, t = now / 1000, R = Math.hypot(w, h);
  const g = c.createRadialGradient(w / 2, h * 0.98, 10, w / 2, h * 0.98, R * 0.8);
  g.addColorStop(0, '#8a1a13'); g.addColorStop(0.45, '#3c0e0c'); g.addColorStop(1, '#0e0b0c');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.save(); c.translate(w / 2, h * 0.98); c.rotate(t * 0.03);
  c.fillStyle = 'rgba(255,190,110,.055)';
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * R, Math.sin(a) * R); c.lineTo(Math.cos(a + 0.2) * R, Math.sin(a + 0.2) * R); c.closePath(); c.fill();
  }
  c.restore();
  for (const [px, ph] of [[0.18, 0], [0.82, 2.1], [0.5, 4]]) {
    const a = -Math.PI / 2 + Math.sin(t * 0.45 + ph) * 0.55, len = h * 1.2, x = w * px;
    const gr = c.createLinearGradient(x, h, x + Math.cos(a) * len, h + Math.sin(a) * len);
    gr.addColorStop(0, 'rgba(255,240,200,.28)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
    c.fillStyle = gr; c.beginPath(); c.moveTo(x, h);
    c.lineTo(x + Math.cos(a - 0.07) * len, h + Math.sin(a - 0.07) * len);
    c.lineTo(x + Math.cos(a + 0.07) * len, h + Math.sin(a + 0.07) * len); c.closePath(); c.fill();
  }
  drawSkyline(c, bsky, h, '#0a0708', 'rgba(255,205,120,.5)');
}
anims.add(drawBackdrop);

// ───────────────────────── screens ─────────────────────────
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  const ingame = id === 'game';
  document.body.classList.toggle('ingame', ingame);
  if (ingame) anims.delete(drawBackdrop); else anims.add(drawBackdrop);
  scrollTo(0, 0);
}
let keyBtn = null;
function waitBtn(btn) {
  return new Promise(res => {
    btn.hidden = false; keyBtn = btn;
    btn.onclick = () => { btn.onclick = null; if (keyBtn === btn) keyBtn = null; Snd.click(); res(); };
  });
}
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && keyBtn) { e.preventDefault(); keyBtn.click(); }
});

// ── setup screen (lines 6500-6795) ──
function buildSetup() {
  const mk = (host, items, key, sub) => {
    host.innerHTML = '';
    items.forEach((label, i) => {
      const b = document.createElement('button');
      b.className = 'opt'; b.dataset.v = i + 1;
      b.style.setProperty('--chip', key === 'd' ? `hsl(${120 - i * 28},55%,42%)` : TYPE_CHIP[i]);
      b.innerHTML = `<b>${key === 'd' ? i + 1 : label}</b><small>${sub(i)}</small>`;
      b.onclick = () => { Snd.init(); Snd.click(); sel[key] = i + 1; if (key === 'g' && sel.p === sel.g) sel.p = 0; refreshSetup(); };
      host.appendChild(b);
    });
  };
  mk($('#optGov'), TYPES, 'g', i => TYPE_BLURB[i] + ' regime');
  mk($('#optReb'), TYPES, 'p', i => TYPE_BLURB[i] + ' rebels');
  mk($('#optDiff'), STRENGTH, 'd', i => STRENGTH[i] + '.');
}
function sideColours(g, p) {            // lines 6730-6749
  return g > p ? { gov: BLUE, reb: RED } : { gov: RED, reb: BLUE };
}
function refreshSetup() {
  for (const [id, key] of [['#optGov', 'g'], ['#optReb', 'p'], ['#optDiff', 'd']]) {
    document.querySelectorAll(id + ' .opt').forEach(b => {
      b.classList.toggle('sel', +b.dataset.v === sel[key]);
      if (key === 'p') {
        b.disabled = +b.dataset.v === sel.g;
        b.title = b.disabled ? `You can't both be ${TYPES[sel.g - 1]}! There wouldn't be any point in having any sort of takeover.` : '';
      }
    });
  }
  const sm = $('#summary');
  if (sel.g && sel.p) {
    const c = sideColours(sel.g, sel.p), left = sel.g < sel.p;
    sm.innerHTML = `So, you represent a <b>${TYPES[sel.p - 1].toUpperCase()}</b> group attempting to overthrow a ` +
      `<b>${TYPES[sel.g - 1].toUpperCase()}</b> government headed by President Xerxes.<br>` +
      `Since the government is more to the ${left ? 'left' : 'right'} than your takeover bid, the government forces will be ` +
      `<span class="chip" style="background:${c.gov.main}">${c.gov.name.toUpperCase()}</span> while your forces will be ` +
      `<span class="chip" style="background:${c.reb.main}">${c.reb.name.toUpperCase()}</span>.` +
      (sel.d ? `<br>Xerxes' government is <b>${STRENGTH[sel.d - 1].toLowerCase()}</b>.` : '');
  } else if (sel.g) {
    sm.innerHTML = `Your group is attempting to overthrow a <b>${TYPES[sel.g - 1].toUpperCase()}</b> government… what kind of takeover bid is it?`;
  } else sm.textContent = 'Make your three choices above.';
  $('#btnConfirm').disabled = !(sel.g && sel.p && sel.d);
}

// ── new game state + briefing (lines 20-58, 6790-6795) ──
function newState() {
  const c = sideColours(sel.g, sel.p);
  S = {
    g1: sel.g, p1: sel.p, diff: sel.d,
    g2: (sel.d - 1) / 2 + 1.5 + Math.abs(3 - sel.g) / 2,     // government popularity
    p2: 2.5 + Math.abs(3 - sel.p) / 2,                        // rebel popularity
    g3: 0, p3: 0,                                             // points
    cGov: c.gov, cReb: c.reb,
    m5: [], b5: [], pos: [], loy: [],
    fx: [], hover: null, awaiting: null, turn: { who: 'reb', q: 1 }, rounds: 0,
  };
  // B(J): base loyalty to Xerxes
  S.loy = BUILDINGS.map(b => 3 - Math.abs(b.L - S.g1) + Math.abs(b.L - S.p1) + b.G);
  for (let y = 0; y <= ROWS + 1; y++) { S.m5.push(new Array(COLS + 2).fill(0)); S.b5.push(new Array(COLS + 2).fill(0)); }
  // scatter the 15 buildings over the 15 even/even plots (lines 87-89)
  const slots = [];
  for (let x = 2; x <= 10; x += 2) for (let y = 2; y <= 6; y += 2) slots.push({ x, y });
  for (let i = slots.length - 1; i > 0; i--) { const k = rnd(i + 1); [slots[i], slots[k]] = [slots[k], slots[i]]; }
  slots.forEach((s, j) => { S.b5[s.y][s.x] = j + 1; S.pos[j] = s; });
  const rs = document.documentElement.style;
  rs.setProperty('--gov', S.cGov.main); rs.setProperty('--reb', S.cReb.main);
}
function showBriefing() {
  const grid = $('#briefGrid'); grid.innerHTML = '';
  BUILDINGS.forEach((b, j) => {
    const v = clamp(Math.floor(S.loy[j] + S.g2 - S.p2), 1, 5);
    const col = v >= 5 ? S.cGov.main : v <= 1 ? S.cReb.main : '#3f7d3a';
    const d = document.createElement('div');
    d.className = 'bcard'; d.style.borderBottomColor = col;
    d.innerHTML = `<img src="${spriteURL(j)}" alt=""><div class="nm">${b.name} <i>${b.S}pt</i></div>` +
      `<div class="vd" style="color:${col}">${MOODS[v - 1]}</div>`;
    grid.appendChild(d);
  });
  show('briefing');
}

// ───────────────────────── the map ─────────────────────────
const T = 80, MG = 28, PAD = 8, SC = 2;
const MW = MG + COLS * T + PAD, MH = MG + ROWS * T + PAD;
const tx = x => MG + (x - 1) * T, ty = y => MG + (y - 1) * T;
const mapCv = $('#map'), mctx = mapCv.getContext('2d');
mapCv.width = MW * SC; mapCv.height = MH * SC;
let staticLayer = null;

function buildStatic() {
  const cv = document.createElement('canvas'); cv.width = MW * SC; cv.height = MH * SC;
  const c = cv.getContext('2d'); c.scale(SC, SC);
  c.fillStyle = '#1b1e23'; c.fillRect(0, 0, MW, MH);
  c.fillStyle = '#8f9aa6'; c.font = 'bold 14px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let x = 1; x <= COLS; x++) c.fillText(String.fromCharCode(64 + x), tx(x) + T / 2, MG / 2);
  for (let y = 1; y <= ROWS; y++) c.fillText(y, MG / 2, ty(y) + T / 2);
  c.fillStyle = '#b3ae9f'; c.fillRect(MG, MG, COLS * T, ROWS * T);          // pavement
  const RW = 44, r0 = (T - RW) / 2, ASPH = '#3a3e44', LINE = '#e3d37f';
  const tree = (x, y) => {
    c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.arc(x + 1.5, y + 2, 6.5, 0, 7); c.fill();
    c.fillStyle = '#4b7a37'; c.beginPath(); c.arc(x, y, 6.5, 0, 7); c.fill();
    c.fillStyle = '#6da04f'; c.beginPath(); c.arc(x - 1.5, y - 1.5, 3.5, 0, 7); c.fill();
  };
  for (let y = 1; y <= ROWS; y++) for (let x = 1; x <= COLS; x++) {
    const ox = tx(x), oy = ty(y);
    if (isB(x, y)) {                                   // building plot
      c.fillStyle = '#c9c4b4'; rr(c, ox + 3, oy + 3, T - 6, T - 6, 8); c.fill();
      c.fillStyle = '#86a364'; rr(c, ox + 7, oy + 7, T - 14, T - 14, 6); c.fill();
      continue;
    }
    c.fillStyle = ASPH;
    if (y % 2 === 0) {                                 // road running north-south
      c.fillRect(ox + r0, oy, RW, T);
      c.fillStyle = LINE; for (let k = 0; k < 4; k++) c.fillRect(ox + T / 2 - 1.5, oy + 5 + k * 20, 3, 10);
      tree(ox + r0 / 2, oy + T / 2); tree(ox + T - r0 / 2, oy + T / 2);
    } else if (x % 2 === 0) {                          // road running east-west
      c.fillRect(ox, oy + r0, T, RW);
      c.fillStyle = LINE; for (let k = 0; k < 4; k++) c.fillRect(ox + 5 + k * 20, oy + T / 2 - 1.5, 10, 3);
      tree(ox + T / 2, oy + r0 / 2); tree(ox + T / 2, oy + T - r0 / 2);
    } else {                                           // intersection
      c.fillRect(ox + r0, oy + r0, RW, RW);
      const up = y > 1, dn = y < ROWS, lf = x > 1, rt = x < COLS;
      if (up) c.fillRect(ox + r0, oy, RW, r0);
      if (dn) c.fillRect(ox + r0, oy + r0 + RW, RW, r0);
      if (lf) c.fillRect(ox, oy + r0, r0, RW);
      if (rt) c.fillRect(ox + r0 + RW, oy + r0, r0, RW);
      c.fillStyle = '#e9e9e4';                          // zebra crossings
      for (let k = 0; k < 5; k++) {
        if (up) c.fillRect(ox + r0 + 4 + k * 8, oy + r0 - 11, 4, 9);
        if (dn) c.fillRect(ox + r0 + 4 + k * 8, oy + r0 + RW + 2, 4, 9);
        if (lf) c.fillRect(ox + r0 - 11, oy + r0 + 4 + k * 8, 9, 4);
        if (rt) c.fillRect(ox + r0 + RW + 2, oy + r0 + 4 + k * 8, 9, 4);
      }
    }
  }
  staticLayer = cv;
}
function smallFlag(c, x, y, col, t, seed) {
  const w = Math.sin(t / 240 + seed) * 2;
  c.strokeStyle = '#1b1b1b'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 20); c.stroke();
  c.fillStyle = col.main; c.beginPath(); c.moveTo(x, y);
  c.quadraticCurveTo(x + 7, y - 2 + w, x + 15, y + 1 + w); c.lineTo(x + 15, y + 10 + w);
  c.quadraticCurveTo(x + 7, y + 7 + w, x, y + 10); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 0.8; c.stroke();
}
function drawMap(now) {
  if (!S || !staticLayer) return;
  const c = mctx;
  c.setTransform(SC, 0, 0, SC, 0, 0);
  c.drawImage(staticLayer, 0, 0, MW, MH);
  for (let y = 1; y <= ROWS; y++) for (let x = 1; x <= COLS; x++) {
    const o = S.m5[y][x], ox = tx(x), oy = ty(y), col = colOf(o);
    if (isB(x, y)) {
      const j = S.b5[y][x] - 1;
      if (o) {
        c.fillStyle = rgba(col.main, 0.55); rr(c, ox + 3, oy + 3, T - 6, T - 6, 8); c.fill();
        c.strokeStyle = col.main; c.lineWidth = 3; c.stroke();
      }
      c.drawImage(sprite(j, 160), ox + 9, oy + 1, T - 18, T - 18);
      if (o) smallFlag(c, ox + 9, oy + 6, col, now, x * 3 + y);
      const label = BUILDINGS[j].name[0], pts = String(BUILDINGS[j].S);
      c.fillStyle = o ? col.dark : 'rgba(20,22,26,.88)'; rr(c, ox + T / 2 - 19, oy + T - 20, 38, 16, 8); c.fill();
      c.font = 'bold 12px system-ui, sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'center';
      c.fillStyle = '#fff'; c.fillText(label, ox + T / 2 - 8, oy + T - 11.5);
      c.fillStyle = '#f2c94c'; c.fillText(pts, ox + T / 2 + 9, oy + T - 11.5);
    } else if (o) {
      c.fillStyle = rgba(col.main, 0.45); c.fillRect(ox + 1, oy + 1, T - 2, T - 2);
      c.strokeStyle = rgba(col.light, 0.8); c.lineWidth = 1.5; c.strokeRect(ox + 1.5, oy + 1.5, T - 3, T - 3);
      const cx = ox + T / 2, cy = oy + T / 2;
      if (x % 2 && y % 2) {                             // intersection: infantry squad + flag
        for (const [dx, dy] of [[-10, 6], [1, -8], [11, 7]]) {
          c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(cx + dx + 1, cy + dy + 1.5, 5.5, 0, 7); c.fill();
          c.fillStyle = col.main; c.beginPath(); c.arc(cx + dx, cy + dy, 5.5, 0, 7); c.fill();
          c.fillStyle = col.dark; c.beginPath(); c.arc(cx + dx, cy + dy, 3.4, 0, 7); c.fill();
        }
        smallFlag(c, cx - 2, cy - 14, col, now, x + y * 5);
      } else {                                          // road: armoured unit seen from above
        c.save(); c.translate(cx, cy); if (y % 2 === 0) c.rotate(o > 0 ? Math.PI / 2 : -Math.PI / 2); else if (o > 0) c.rotate(Math.PI);
        c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(-13, -9, 28, 21);
        c.fillStyle = '#1b1d20'; c.fillRect(-14, -11, 28, 5); c.fillRect(-14, 6, 28, 5);
        c.fillStyle = col.main; c.fillRect(-12, -8, 24, 16);
        c.fillStyle = col.dark; c.beginPath(); c.arc(-1, 0, 5.5, 0, 7); c.fill(); c.fillRect(2, -1.6, 16, 3.2);
        c.restore();
      }
    }
  }
  if (S.awaiting && S.hover) {
    const { x, y } = S.hover;
    c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.setLineDash([6, 4]); c.lineDashOffset = -now / 40;
    c.strokeRect(tx(x) + 2, ty(y) + 2, T - 4, T - 4); c.setLineDash([]);
  }
  for (let i = S.fx.length - 1; i >= 0; i--) {
    const f = S.fx[i], p = (now - f.t0) / f.dur;
    if (p >= 1) { S.fx.splice(i, 1); continue; }
    if (p < 0) continue;
    const ox = tx(f.x), oy = ty(f.y);
    if (f.kind === 'ring') {
      c.strokeStyle = rgba(f.col, 1 - p); c.lineWidth = 5 * (1 - p) + 1;
      c.beginPath(); c.arc(ox + T / 2, oy + T / 2, 8 + p * T * 0.75, 0, 7); c.stroke();
    } else {
      c.fillStyle = `rgba(255,255,255,${0.75 * Math.abs(Math.sin(p * Math.PI * (f.n || 3)))})`;
      c.fillRect(ox, oy, T, T);
    }
  }
}
function flashTile(x, y, ms, n) { S.fx.push({ kind: 'flash', x, y, t0: performance.now(), dur: ms, n }); Snd.blip(); return sleep(ms); }
function ring(x, y, col) { S.fx.push({ kind: 'ring', x, y, t0: performance.now(), dur: 700, col: col.light }); }

// neighbours (lines 235-237): sum of the eight surrounding squares, +1 govt / -1 rebel
function nb(x, y) {
  let b = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) b += S.m5[y + dy][x + dx];
  return b;
}
function nbCount(x, y) {
  let r = 0, g = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) { const o = S.m5[y + dy][x + dx]; if (o > 0) g++; else if (o < 0) r++; }
  return { r, g };
}
// current loyalty of a building to Xerxes, 1 (will join rebels) .. 5 (will not) — line 448
function loyalty(j) {
  const { x, y } = S.pos[j];
  return clamp(Math.floor(S.loy[j] + nb(x, y) / 2 + S.g2 - S.p2), 1, 5);
}

// ── map input ──
function tileAt(e) {
  const r = mapCv.getBoundingClientRect();
  const x = Math.floor(((e.clientX - r.left) * MW / r.width - MG) / T) + 1;
  const y = Math.floor(((e.clientY - r.top) * MH / r.height - MG) / T) + 1;
  return x >= 1 && x <= COLS && y >= 1 && y <= ROWS ? { x, y } : null;
}
const ownerName = o => o > 0 ? 'government-held' : o < 0 ? 'rebel-held' : 'neutral';
mapCv.addEventListener('mousemove', e => {
  if (!S) return;
  const t = tileAt(e); S.hover = t;
  const el = $('#hoverInfo');
  if (!t) { el.innerHTML = '&nbsp;'; return; }
  const o = S.m5[t.y][t.x], n = nbCount(t.x, t.y);
  const around = `Surrounding squares: ${n.r} rebel, ${n.g} government.`;
  if (isB(t.x, t.y)) {
    const b = BUILDINGS[S.b5[t.y][t.x] - 1];
    el.textContent = `${sq(t.x, t.y)} · ${b.name} (${b.S} points), ${ownerName(o)}. ${around}`;
  } else el.textContent = `${sq(t.x, t.y)} · ${ownerName(o)} street. ${around}`;
});
mapCv.addEventListener('mouseleave', () => { if (S) S.hover = null; $('#hoverInfo').innerHTML = '&nbsp;'; });
mapCv.addEventListener('click', e => {
  if (!S || !S.awaiting) return;
  const t = tileAt(e); if (!t) return;
  Snd.click();
  if (isB(t.x, t.y)) openBuilding(S.b5[t.y][t.x] - 1);
  else act({ type: 'street', x: t.x, y: t.y });
});
function waitAction() { $('#btnPass').disabled = false; return new Promise(res => { S.awaiting = res; }); }
function act(a) { if (!S || !S.awaiting) return; const r = S.awaiting; S.awaiting = null; $('#btnPass').disabled = true; r(a); }
$('#btnPass').onclick = () => { Snd.click(); act({ type: 'pass' }); };

// building panel: the free intelligence report (F3) plus the activate option (F1)
let panelJ = -1;
function openBuilding(j) {
  panelJ = j;
  const b = BUILDINGS[j], { x, y } = S.pos[j], o = S.m5[y][x], lv = loyalty(j), n = nbCount(x, y);
  $('#bpImg').src = spriteURL(j);
  $('#bpName').textContent = 'The ' + b.name;
  $('#bpMeta').textContent = `Square ${sq(x, y)} · worth ${b.S} point${b.S > 1 ? 's' : ''} · currently ${ownerName(o)}`;
  const intel = $('#bpIntel');
  if (o < 0) { intel.textContent = 'Is already on your side!'; intel.className = 'good'; }
  else { intel.textContent = `${MOODS[lv - 1].toUpperCase()} join the rebels.`; intel.className = lv <= 2 ? 'good' : lv === 3 ? 'mid' : 'bad'; }
  $('#bpAround').textContent = `Surrounding squares: ${n.r} rebel, ${n.g} government.`;
  $('#bpAct').hidden = o < 0;
  $('#bpanel').hidden = false;
}
$('#bpClose').onclick = () => { Snd.click(); $('#bpanel').hidden = true; };
$('#bpAct').onclick = () => { Snd.click(); $('#bpanel').hidden = true; act({ type: 'activate', j: panelJ }); };
$('#bpanel').addEventListener('click', e => { if (e.target.id === 'bpanel') $('#bpanel').hidden = true; });

// ───────────────────────── HUD ─────────────────────────
async function say(html, { wait = false, ms = 0, cls = '' } = {}) {
  $('#msgText').innerHTML = html;
  $('#msg').className = cls;
  const btn = $('#msgBtn');
  if (wait) { await waitBtn(btn); btn.hidden = true; }
  else { btn.hidden = true; if (ms) await sleep(ms); }
}
function log(html, cls = '') {
  const li = document.createElement('li'); li.className = cls; li.innerHTML = html;
  const ul = $('#log'); ul.prepend(li);
  while (ul.children.length > 40) ul.lastChild.remove();
}
function setTurn(who, q) {
  S.turn = { who, q };
  $('#turnPanel').className = 'panel ' + who;
  $('#turnWho').textContent = who === 'reb' ? `Your move ${q} of 4` : `Government move ${q} of 4`;
  document.querySelectorAll('#pips i').forEach((el, i) => el.classList.toggle('on', i < q));
}
// redraw the charts and check for victory (line 8350-8399). Throws GameOver.
function refresh() {
  S.g2 = clamp(S.g2, 1, 5); S.p2 = clamp(S.p2, 1, 5);
  if (S.g3 < 0) S.g3 = 0;
  $('#ptsGov').textContent = S.g3; $('#ptsReb').textContent = S.p3;
  $('#barGov').style.width = clamp(S.g3 / WIN_POINTS * 100, 0, 100) + '%';
  $('#barReb').style.width = clamp(S.p3 / WIN_POINTS * 100, 0, 100) + '%';
  $('#popGov').style.height = (4 + (S.g2 - 1) / 4 * 96) + '%';
  $('#popReb').style.height = (4 + (S.p2 - 1) / 4 * 96) + '%';
  if (S.g3 >= WIN_POINTS) throw new GameOver(false);
  if (S.p3 >= WIN_POINTS) throw new GameOver(true);
}

// ───────────────────────── battle cut-scene ─────────────────────────
const Battle = (() => {
  const cv = $('#battleCanvas'), c = cv.getContext('2d'), BW = 900, BH = 420, GY = 345;
  const sky = makeSkyline(BW, 31, 40, 150);
  const A = 1.7, F = 4.4, E = 6.1;            // arrive / cease-fire / end (seconds)
  let st = null;

  function boom(x, y, k = 1) {
    Snd.boom(); st.shake = Math.max(st.shake, 0.35 * k); st.flash = 0.5 * k;
    for (let i = 0; i < 28 * k; i++) {
      const life = 0.4 + Math.random() * 0.6;
      st.parts.push({ x, y, vx: (Math.random() - 0.5) * 320 * k, vy: -Math.random() * 280 * k, g: 420, life, max: life, r: 2 + Math.random() * 4, col: ['#ffd35a', '#ff8a2b', '#fff3c4', '#4a4a4a'][rnd(4)] });
    }
    for (let i = 0; i < 7 * k; i++) {
      const life = 1.2 + Math.random();
      st.parts.push({ x: x + (Math.random() - 0.5) * 30, y, vx: (Math.random() - 0.5) * 30, vy: -30 - Math.random() * 40, g: -8, life, max: life, r: 8 + Math.random() * 8, col: '#3c3c3c', smoke: true });
    }
  }
  const alive = arr => arr.filter(s => s.alive);
  const pick = arr => arr.length ? arr[rnd(arr.length)] : null;
  function tracer(x1, y1, x2, y2, extra = {}) {
    st.tracers.push({ x1, y1, x2, y2, t0: st.t, dur: 0.1, w: 2, ...extra });
    if (!extra.silent && st.t - st.lastShot > 0.07) { Snd.shot(); st.lastShot = st.t; }
  }

  function play(o) {
    return new Promise(resolve => {
      const b = BUILDINGS[o.j], who = o.attacker === REB ? 'Rebel' : 'Government';
      const outcome = o.result === o.attacker ? 'win' : o.result === 0 ? 'neutral' : 'lose';
      st = {
        o, outcome, resolve, t: 0, speed: 1, ended: false, shake: 0, flash: 0, lastShot: 0,
        aCol: colOf(o.attacker), dCol: o.prev === -o.attacker ? colOf(o.prev) : GREY,
        parts: [], tracers: [], ev: [], att: [], def: [],
        tank: { x: 250 - 380, tx: 250, sp: 225, alive: true, recoil: 0 },
        car: { x: 130 - 380, tx: 130, sp: 225 },
      };
      [40, 85, 330, 368, 404, 440].forEach((x, i) => st.att.push({ x: x - 380, tx: x, y: GY + 4 + (i * 7) % 13, alive: true, fall: 0, ph: i, dir: 1, sp: 225 }));
      [548, 580, 612, 644].forEach((x, i) => st.def.push({ x, tx: x, y: GY + 3 + (i * 5) % 9, alive: true, fall: 0, ph: i, dir: -1, sp: 0 }));
      const at = (t, fn) => st.ev.push({ t, fn });
      const kill = arr => () => { const s = pick(alive(arr)); if (s) s.alive = false; };
      const shell = () => {
        if (!st.tank.alive) return;
        st.tank.recoil = 9; Snd.cannon();
        const x = 590 + Math.random() * 100, y = GY - 20 - Math.random() * 80;
        tracer(st.tank.x + 60, GY - 37, x, y, { dur: 0.13, w: 4, silent: true, hit: () => boom(x, y, 1) });
      };
      [1.9, 2.8, 3.7].forEach(t => at(t, shell));
      if (outcome === 'win') { [2.3, 2.9, 3.5, 4.1].forEach(t => at(t, kill(st.def))); at(3.1, kill(st.att)); }
      else if (outcome === 'lose') {
        [2.2, 2.7, 3.2, 3.9].forEach(t => at(t, kill(st.att))); at(3.0, kill(st.def));
        at(3.3, () => tracer(545, GY - 30, st.tank.x, GY - 26, { dur: 0.16, w: 4, silent: true, hit: () => { st.tank.alive = false; boom(st.tank.x, GY - 26, 1.8); } }));
      } else { at(2.5, kill(st.att)); at(3.4, kill(st.att)); at(2.8, kill(st.def)); at(3.6, kill(st.def)); }
      at(F, () => {
        if (outcome === 'win') { st.att.forEach(s => { s.tx += 130; s.sp = 120; }); st.tank.tx += 110; st.tank.sp = 80; st.car.tx += 110; st.car.sp = 80; }
        else if (outcome === 'lose') { st.att.forEach(s => { s.tx = -90; s.dir = -1; s.sp = 170; }); st.car.tx = -170; st.car.sp = 150; }
      });
      at(E, finish);

      $('#battleTitle').textContent = `${who} forces move on the ${b.name}`;
      $('#battleIntel').textContent = o.intel;
      const r = $('#battleResult'); r.className = 'wait'; r.textContent = 'Click the battlefield to fast-forward';
      $('#battleBtn').hidden = true;
      $('#battle').hidden = false;
      cv.onclick = () => { if (st && !st.ended) st.speed = 7; };
      Snd.rumble(A); Snd.march();
      anims.add(update);
    });
  }
  async function finish() {
    st.ended = true; st.speed = 1;
    const o = st.o, name = BUILDINGS[o.j].name, r = $('#battleResult');
    if (o.result === REB) { r.textContent = `The ${name} votes to join the rebels!`; r.className = 'reb'; Snd.good(); }
    else if (o.result === GOV) { r.textContent = `The ${name} sides with the government forces.`; r.className = 'gov'; Snd.bad(); }
    else { r.textContent = `The ${name} wishes to be neutral for the moment.`; r.className = 'neu'; Snd.neutral(); }
    await waitBtn($('#battleBtn'));
    anims.delete(update);
    $('#battle').hidden = true;
    const res = st.resolve; st = null; res();
  }
  function move(e, dt) {
    const d = e.tx - e.x; e.moving = Math.abs(d) > 1;
    if (e.moving) { e.x += Math.sign(d) * Math.min(e.sp * dt, Math.abs(d)); e.ph += dt * 13; }
  }
  function update(now, rdt) {
    if (!st) return;
    const dt = rdt * st.speed, t = (st.t += dt);
    for (const e of st.ev) if (!e.done && t >= e.t) { e.done = true; e.fn(); if (!st) return; }
    for (const s of st.att.concat(st.def)) { if (s.alive) move(s, dt); else s.fall = Math.min(1, s.fall + dt * 4); }
    if (st.tank.alive) move(st.tank, dt);
    st.tank.recoil *= 0.86; move(st.car, dt);
    st.shake = Math.max(0, st.shake - dt * 1.6); st.flash = Math.max(0, st.flash - dt * 2.5);
    if (t > A && t < F) {
      const aa = alive(st.att), dd = alive(st.def);
      if (Math.random() < dt * 10 && aa.length) { const s = pick(aa); tracer(s.x + 17, s.y - 27, 535 + Math.random() * 130, GY - 6 - Math.random() * 46); }
      if (Math.random() < dt * 8 && dd.length) {
        const s = pick(dd), g = Math.random() < 0.25 ? { x: st.tank.x, y: GY - 6 } : (pick(aa) || st.car);
        tracer(s.x - 17, s.y - 27, g.x + Math.random() * 24 - 12, (g.y || GY) - Math.random() * 34);
      }
      if (Math.random() < dt * 7) tracer(st.car.x + 30, GY - 41, 540 + Math.random() * 120, GY - 10 - Math.random() * 40);
    }
    if (!st.tank.alive && Math.random() < dt * 14) {
      const life = 1 + Math.random();
      st.parts.push({ x: st.tank.x + (Math.random() - 0.5) * 40, y: GY - 36, vx: 10, vy: -40 - Math.random() * 30, g: -6, life, max: life, r: 7 + Math.random() * 7, col: '#2e2e2e', smoke: true });
    }
    draw(now / 1000, dt);
  }
  function draw(time, dt) {
    const t = st.t, o = st.o;
    c.save();
    if (st.shake > 0) c.translate((Math.random() - 0.5) * st.shake * 16, (Math.random() - 0.5) * st.shake * 16);
    const g = c.createLinearGradient(0, 0, 0, GY);
    g.addColorStop(0, '#1b2140'); g.addColorStop(0.6, '#a14f3a'); g.addColorStop(1, '#f0a55c');
    c.fillStyle = g; c.fillRect(-20, -20, BW + 40, GY + 20);
    c.fillStyle = 'rgba(255,225,160,.6)'; c.beginPath(); c.arc(170, GY - 50, 44, 0, 7); c.fill();
    drawSkyline(c, sky, GY - 4, '#2a2233', 'rgba(255,214,130,.5)');
    c.fillStyle = '#3d3c40'; c.fillRect(-20, GY - 6, BW + 40, BH - GY + 30);
    c.fillStyle = '#4a494e'; c.fillRect(-20, GY - 6, BW + 40, 5);
    c.fillStyle = '#d8c97a'; for (let x = 10; x < BW; x += 70) c.fillRect(x, GY + 42, 36, 4);
    // building + flagpole
    c.drawImage(sprite(o.j, 400), 630, GY + 10 - 234, 260, 260);
    const top = GY - 240, px = 626;
    c.strokeStyle = '#ddd'; c.lineWidth = 3; c.beginPath(); c.moveTo(px, GY + 4); c.lineTo(px, top - 6); c.stroke();
    const changes = o.result !== o.prev;
    if (!changes || t < F) { if (o.prev) waveFlag(c, px, top, 40, 26, colOf(o.prev), time, -1); }
    else waveFlag(c, px, lerp(GY - 40, top, clamp((t - F) / 1.3, 0, 1)), 40, 26, o.result ? colOf(o.result) : WHITE, time, -1);
    // defenders behind sandbags
    for (const s of st.def) soldier(c, s.x, s.y, st.dCol, s.dir, { fall: s.fall, walk: s.moving ? s.ph : null, arms: st.ended && s.alive && st.outcome === 'lose' });
    for (const [bx, by] of [[505, 0], [528, 0], [551, 0], [516, -11], [540, -11]]) {
      c.fillStyle = '#b8a67a'; c.strokeStyle = '#7d6f4c'; c.lineWidth = 1.2;
      c.beginPath(); c.ellipse(bx, GY + 6 + by, 13, 6.5, 0, 0, 7); c.fill(); c.stroke();
    }
    armouredCar(c, st.car.x, GY + 6, st.aCol);
    tank(c, st.tank.x, GY + 8, st.aCol, st.tank.recoil, !st.tank.alive);
    for (const s of st.att) soldier(c, s.x, s.y + 6, st.aCol, s.dir, { fall: s.fall, walk: s.moving ? s.ph : null, arms: st.ended && s.alive && st.outcome === 'win' });
    // tracers
    for (let i = st.tracers.length - 1; i >= 0; i--) {
      const tr = st.tracers[i], p = (t - tr.t0) / tr.dur;
      if (p >= 1) { st.tracers.splice(i, 1); if (tr.hit) tr.hit(); continue; }
      const p2 = Math.max(0, p - 0.25);
      c.strokeStyle = tr.w > 2 ? '#fff1b0' : '#ffe27a'; c.lineWidth = tr.w;
      c.beginPath(); c.moveTo(lerp(tr.x1, tr.x2, p2), lerp(tr.y1, tr.y2, p2)); c.lineTo(lerp(tr.x1, tr.x2, p), lerp(tr.y1, tr.y2, p)); c.stroke();
      if (p < 0.3) { c.fillStyle = 'rgba(255,240,170,.9)'; c.beginPath(); c.arc(tr.x1, tr.y1, tr.w * 2.2, 0, 7); c.fill(); }
    }
    stepParticles(c, st.parts, dt);
    if (st.flash > 0) { c.fillStyle = `rgba(255,240,200,${st.flash * 0.5})`; c.fillRect(-20, -20, BW + 40, BH + 40); }
    c.restore();
  }
  return { play };
})();

// ───────────────────────── activating a building ─────────────────────────
// Player: lines 443-496. Government: lines 2200-2288. Returns the resulting owner.
async function activate(j, who) {
  const b = BUILDINGS[j], { x, y } = S.pos[j], prev = S.m5[y][x];
  const lv = loyalty(j), k = 2 + rnd(3);
  const result = lv < k ? REB : lv > k ? GOV : 0;
  const intel = who === REB
    ? `Intelligence: the ${b.name} ${MOODS[lv - 1]} join the rebels.`
    : `The government thinks the ${b.name} ${MOODS[5 - lv]} join the government.`;
  await flashTile(x, y, 500);
  await Battle.play({ j, attacker: who, prev, result, intel });
  if (result === REB) {
    S.p3 += b.S; if (prev > 0) S.g3 -= b.S;
    S.p2 += 0.125; S.g2 -= 0.125;
    log(`The <b>${b.name}</b> votes to join the rebels! (+${b.S})`, 'reb');
  } else if (result === GOV) {
    S.g3 += b.S; if (prev < 0) S.p3 -= b.S;
    S.g2 += 0.125; S.p2 -= 0.125;
    log(`The <b>${b.name}</b> sides with the government. (+${b.S})`, 'gov');
  } else {
    if (who === REB && prev > 0) { S.g3 -= b.S; S.g2 -= 0.15; }
    if (who === GOV && prev < 0) { S.p3 -= b.S; S.p2 -= 0.15; }
    log(`The <b>${b.name}</b> wishes to be neutral for the moment.`);
  }
  S.m5[y][x] = result;
  ring(x, y, result ? colOf(result) : WHITE);
  refresh();
  return result;
}

// ───────────────────────── player turn (lines 98-320) ─────────────────────────
async function playerTurn() {
  let q = 1;
  while (q <= 4) {
    setTurn('reb', q);
    say(`<b>Move ${q} of 4.</b> Click a street square to seize it, or a building for intelligence and to activate it.`);
    const a = await waitAction();
    if (a.type === 'pass') { log('The rebels hold their positions.', 'reb'); return; }
    if (a.type === 'street') {
      const { x, y } = a;
      if (S.m5[y][x] < 0) { await say(`You already hold square ${sq(x, y)}.`, { ms: 1100 }); continue; }
      await flashTile(x, y, 450, 2);
      if (nb(x, y) < 0) {
        S.m5[y][x] = REB; ring(x, y, S.cReb); Snd.take();
        log(`Rebels seize square ${sq(x, y)}.`, 'reb');
        await say(`Square ${sq(x, y)} joins the revolution!`, { ms: 550, cls: 'good' });
        q++; continue;
      }
      Snd.fail();
      log(`Square ${sq(x, y)} does not join the revolution.`, 'reb');
      await say(`Square ${sq(x, y)} does not join the revolution. Your turn ends.`, { wait: true, cls: 'bad' });
      return;
    }
    if (a.type === 'activate') {
      const r = await activate(a.j, REB);
      if (r !== REB) return;
      q++;
    }
  }
}

// ───────────────────────── government turn (lines 2002-2130, 2600-2630) ─────────────────────────
async function govTurn() {
  for (let q = 1; q <= 4; q++) {
    setTurn('gov', q);
    await say(`Government move no. ${q}…`, { ms: 800, cls: 'bad' });
    // up to 15 random looks at buildings it doesn't hold; later moves accept longer odds
    const cands = BUILDINGS.map((_, j) => j).filter(j => S.m5[S.pos[j].y][S.pos[j].x] <= 0);
    let target = -1;
    for (let l = 0; l < 15 && cands.length; l++) {
      const j = cands[rnd(cands.length)];
      if (loyalty(j) >= 5 - q / 2) { target = j; break; }
    }
    if (target >= 0) {
      await say(`Government move no. ${q} is to activate the <b>${BUILDINGS[target].name}</b>.`, { ms: 900, cls: 'bad' });
      const r = await activate(target, GOV);
      if (r !== GOV) return;
      continue;
    }
    // otherwise try for a street: 100 random looks at squares it doesn't hold
    const open = [];
    for (let y = 1; y <= ROWS; y++) for (let x = 1; x <= COLS; x++) if (!isB(x, y) && S.m5[y][x] <= 0) open.push({ x, y });
    let got = null;
    for (let l = 0; l < 100 && open.length; l++) { const s = open[rnd(open.length)]; if (nb(s.x, s.y) > 0) { got = s; break; } }
    if (got) {
      await flashTile(got.x, got.y, 450, 2);
      S.m5[got.y][got.x] = GOV; ring(got.x, got.y, S.cGov); Snd.take();
      log(`Government forces seize square ${sq(got.x, got.y)}.`, 'gov');
      await say(`Government forces seize square ${sq(got.x, got.y)}.`, { ms: 850, cls: 'bad' });
    } else {
      await say(`Government move no. ${q}: its forces hold their positions.`, { ms: 650, cls: 'bad' });
    }
  }
}

// ───────────────────────── the news (lines 3000-4460) ─────────────────────────
async function showNews(j, html) {
  const intro = $('#newsIntro'), head = $('#newsHead'), img = $('#newsImg');
  intro.textContent = ''; head.innerHTML = ''; img.style.visibility = 'hidden'; img.src = spriteURL(j);
  $('#newsBtn').hidden = true; $('#news').hidden = false;
  Snd.jingle();
  const txt = 'AND NOW HERE IS THE NEWS…';
  for (let i = 1; i <= txt.length; i++) { intro.textContent = txt.slice(0, i); if (txt[i - 1] !== ' ') Snd.tick(); await sleep(32); }
  await sleep(250);
  img.style.visibility = 'visible'; head.innerHTML = html;
  await waitBtn($('#newsBtn'));
  $('#news').hidden = true;
}
// street forces switch sides: mode REB = govt→rebel, GOV = rebel→govt, 0 = either side deserts
async function defect(n, mode) {
  const text = mode === REB ? 'Some government forces may change sides…' : mode === GOV ? 'Some rebel forces may change sides…' : 'Some forces from either side may desert…';
  const cls = mode === REB ? 'good' : mode === GOV ? 'bad' : '';
  say(text, { cls });
  await sleep(500);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const x = 1 + rnd(COLS), y = 1 + rnd(ROWS), o = S.m5[y][x];
    if (isB(x, y)) continue;
    if (mode === REB ? o <= 0 : mode === GOV ? o >= 0 : o === 0) continue;
    S.m5[y][x] = mode; count++;
    S.fx.push({ kind: 'flash', x, y, t0: performance.now(), dur: 500, n: 2 });
    ring(x, y, mode ? colOf(mode) : WHITE); Snd.blip();
    await sleep(260);
  }
  const what = mode === REB ? 'defect to the rebels' : mode === GOV ? 'go over to the government' : 'desert their posts';
  const sum = count ? `${count} street unit${count > 1 ? 's' : ''} ${what}.` : 'No one moves.';
  log(sum, 'news');
  await say(`${text} ${sum}`, { wait: true, cls });
}
async function popularity(mode) {            // lines 4000-4120
  if (mode === REB) { S.g2 -= 0.2; S.p2 += 0.2; } else { S.p2 -= 0.2; S.g2 += 0.2; }
  refresh();
  const text = mode === REB ? 'Government popularity falls…' : 'Rebel popularity falls…';
  log(text, 'news');
  if (mode === REB) Snd.good(); else Snd.bad();
  await say(text, { wait: true, cls: mode === REB ? 'good' : 'bad' });
}
async function news() {
  const j = NEWS_TABLE[rnd(10)], b = BUILDINGS[j], { x, y } = S.pos[j], o = S.m5[y][x];
  const side = o > 0 ? GOV : REB, pro = side === GOV ? 'pro-government' : 'pro-rebel', cls = side === GOV ? 'gov' : 'reb';
  const who = side === GOV ? 'the government' : 'the rebels';
  let line, effect = null, calm = false;
  if (o === 0 && j !== 12) { line = 'reports that all remains calm.'; calm = true; }
  else switch (j) {
    case 1: line = `makes a ${pro} broadcast`; effect = () => defect(20, side); break;
    case 2: line = `releases a ${pro} newsflash`; effect = () => defect(12, side); break;
    case 8: line = `flies supplies in to ${who}`; effect = () => popularity(side); break;
    case 12:
      if (o === 0) { line = 'makes a plea for an end to hostilities'; effect = () => defect(20, 0); }
      else { line = `preaches a ${pro} sermon`; effect = () => defect(10, side); }
      break;
    case 9: line = `gives help to ${side === GOV ? 'the government forces' : 'the rebel forces'}`; effect = () => popularity(side); break;
    case 6: line = `receives ${side === GOV ? 'government' : 'rebel'} reinforcements`; effect = () => defect(12, side); break;
    case 10: line = `freezes ${side === GOV ? 'rebel' : 'government'} assets`; effect = () => popularity(side); break;
  }
  const neutralCls = calm || o === 0 ? '' : cls;
  await showNews(j, `The ${b.name} <span class="${neutralCls}">${line}</span>`);
  log(`News: the ${b.name} ${line}`, 'news');
  if (effect) { await flashTile(x, y, 600, 3); await effect(); }
}

// ───────────────────────── main loop ─────────────────────────
async function run() {
  try {
    for (;;) {
      S.rounds++;
      await playerTurn();
      await news();
      await govTurn();
      await news();
    }
  } catch (e) {
    if (e instanceof GameOver) endGame(e.win); else throw e;
  }
}
function startGame() {
  buildStatic();
  $('#log').innerHTML = '';
  $('#scenarioLine').innerHTML =
    `<span class="chip" style="background:${S.cReb.main}">${TYPES[S.p1 - 1]} rebels</span> vs ` +
    `<span class="chip" style="background:${S.cGov.main}">${TYPES[S.g1 - 1]} government</span> — ${STRENGTH[S.diff - 1].toLowerCase()}`;
  show('game');
  anims.add(drawMap);
  refresh();
  log('The uprising begins. All squares are neutral — activate a building first.');
  run();
}

// ───────────────────────── victory / defeat ─────────────────────────
let endAnim = null;
function endGame(win) {
  S.awaiting = null; $('#btnPass').disabled = true;
  ['#bpanel', '#news', '#battle'].forEach(id => { $(id).hidden = true; });
  const cv = $('#endCanvas'), c = cv.getContext('2d'), EW = 900, EH = 460, GY = 392;
  const sky = makeSkyline(EW, 77, 50, 190), parts = [], t0 = performance.now();
  const stars = Array.from({ length: 70 }, () => [Math.random() * EW, Math.random() * 220, Math.random() * 1.4 + 0.4]);
  let nextFw = 0.6, shown = false, fired = false, flash = 0;
  const txt = $('#endText'); txt.classList.add('hide');
  $('#endTitle').textContent = win ? 'Victory!' : 'Defeat';
  $('#endTitle').className = win ? 'win' : 'lose';
  $('#endMsg').textContent = win
    ? 'Well done. You have reached 35 points and the government has surrendered.'
    : 'End of game. The government has reached 35 points and you will now be shot!';
  let bR = 0, bG = 0, sR = 0, sG = 0;
  for (let y = 1; y <= ROWS; y++) for (let x = 1; x <= COLS; x++) {
    const o = S.m5[y][x]; if (!o) continue;
    if (isB(x, y)) { if (o < 0) bR++; else bG++; } else if (o < 0) sR++; else sG++;
  }
  $('#endStats').innerHTML =
    `<div><b>${S.p3} – ${S.g3}</b><span>Rebels – Govt points</span></div>` +
    `<div><b>${bR} – ${bG}</b><span>Buildings held</span></div>` +
    `<div><b>${sR} – ${sG}</b><span>Streets held</span></div>` +
    `<div><b>${S.rounds}</b><span>Rounds played</span></div>`;
  $('#end').hidden = false;
  if (win) Snd.fanfare(); else { Snd.drumroll(3.4); }

  function reveal() { if (!shown) { shown = true; txt.classList.remove('hide'); keyBtn = $('#btnAgain'); } }
  function drawWin(t, dt) {
    const g = c.createLinearGradient(0, 0, 0, GY);
    g.addColorStop(0, '#080c26'); g.addColorStop(1, '#43204f');
    c.fillStyle = g; c.fillRect(0, 0, EW, EH);
    c.fillStyle = '#fff'; for (const s of stars) { c.globalAlpha = 0.4 + 0.5 * Math.abs(Math.sin(t * s[2] + s[0])); c.fillRect(s[0], s[1], s[2], s[2]); }
    c.globalAlpha = 1;
    drawSkyline(c, sky, GY, '#141024', 'rgba(255,214,130,.6)');
    c.fillStyle = '#1e1b26'; c.fillRect(0, GY - 2, EW, EH - GY + 2);
    c.drawImage(sprite(6, 400), 310, GY + 12 - 252, 280, 280);
    const top = GY - 300, px = 450;
    c.strokeStyle = '#ddd'; c.lineWidth = 3; c.beginPath(); c.moveTo(px, GY - 218); c.lineTo(px, top - 6); c.stroke();
    waveFlag(c, px, lerp(GY - 240, top, clamp((t - 0.4) / 2.2, 0, 1)), 58, 36, S.cReb, t, 1);
    if (t > nextFw) {
      nextFw = t + 0.3 + Math.random() * 0.55; Snd.firework();
      const x = 60 + Math.random() * 780, y = 40 + Math.random() * 170, hue = rnd(360);
      for (let i = 0; i < 46; i++) {
        const a = Math.random() * 6.283, v = 60 + Math.random() * 150, life = 0.8 + Math.random() * 0.7;
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 70, life, max: life, r: 2.2, col: `hsl(${hue + rnd(40)},95%,${60 + rnd(25)}%)` });
      }
    }
    c.globalCompositeOperation = 'lighter'; stepParticles(c, parts, dt); c.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 17; i++) {
      const jump = Math.abs(Math.sin(t * 6 + i * 1.7)) * 12;
      soldier(c, 30 + i * 52.5, GY + 34 + (i % 2) * 16 - jump, S.cReb, i % 2 ? 1 : -1, { scale: 1.8, arms: i % 3 !== 0, walk: t * 8 + i });
      if (i % 4 === 1) { const fx = 30 + i * 52.5 + 12, fy = GY - 8 + (i % 2) * 16 - jump; c.strokeStyle = '#ddd'; c.lineWidth = 2; c.beginPath(); c.moveTo(fx, fy + 30); c.lineTo(fx, fy); c.stroke(); waveFlag(c, fx, fy, 24, 14, S.cReb, t + i, 1); }
    }
    if (t > 1.6) reveal();
  }
  function drawLose(t, dt) {
    const g = c.createLinearGradient(0, 0, 0, GY);
    g.addColorStop(0, '#22252c'); g.addColorStop(1, '#75615a');
    c.fillStyle = g; c.fillRect(0, 0, EW, EH);
    drawSkyline(c, sky, GY, '#1b1a1f', null);
    c.fillStyle = '#6a3a30'; c.fillRect(540, 130, 360, GY - 130);                 // the wall
    c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = 1;
    for (let y = 130, r = 0; y < GY; y += 14, r++) {
      c.beginPath(); c.moveTo(540, y); c.lineTo(900, y); c.stroke();
      for (let x = 540 + (r % 2) * 16; x < 900; x += 32) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 14); c.stroke(); }
    }
    c.fillStyle = '#4b2a23'; c.fillRect(534, 122, 372, 10);
    c.fillStyle = '#2b2927'; c.fillRect(0, GY - 2, EW, EH - GY + 2);
    const aim = clamp((t - 2.2) / 0.6, 0, 1);
    soldier(c, 730, GY + 22, S.cReb, -1, { scale: 2.4, rifle: false, blind: true });
    for (let i = 0; i < 5; i++) soldier(c, 150 + i * 52, GY + 14 + (i % 2) * 14, S.cGov, 1, { scale: 2.4, aim });
    soldier(c, 90, GY + 26, S.cGov, 1, { scale: 2.4, rifle: false, arms: t > 2.9 && t < 3.6 });
    if (t >= 3.5 && !fired) { fired = true; flash = 1; Snd.volley(); setTimeout(() => Snd.dirge(), 1100); }
    if (fired && t < 3.62) {
      c.strokeStyle = '#fff1b0'; c.lineWidth = 3;
      for (let i = 0; i < 5; i++) { const sx = 150 + i * 52 + 28, sy = GY + 14 + (i % 2) * 14 - 43; c.beginPath(); c.moveTo(sx, sy); c.lineTo(700, GY - 30); c.stroke(); }
    }
    if (flash > 0) { c.fillStyle = `rgba(255,255,255,${flash})`; c.fillRect(0, 0, EW, EH); flash = Math.max(0, flash - dt * 2.2); }
    if (t > 3.6) {
      const a = clamp((t - 3.6) / 1.3, 0, 1);
      c.fillStyle = `rgba(14,2,2,${a})`; c.fillRect(0, 0, EW, EH);
      if (a >= 1) {                                                              // the regime's flag flies on
        const b = clamp((t - 4.9) / 1.5, 0, 1); c.globalAlpha = b;
        drawSkyline(c, sky, EH, '#1d0a0a', 'rgba(255,150,110,.25)');
        c.strokeStyle = '#999'; c.lineWidth = 5; c.beginPath(); c.moveTo(380, EH); c.lineTo(380, 70); c.stroke();
        waveFlag(c, 382, 76, 190, 110, S.cGov, t, 1);
        c.globalAlpha = 1;
      }
    }
    if (t > 5.2) reveal();
  }
  endAnim = (now, dt) => { const t = (now - t0) / 1000; (win ? drawWin : drawLose)(t, dt); };
  anims.add(endAnim);
}
$('#btnAgain').onclick = () => {
  Snd.click(); keyBtn = null;
  if (endAnim) anims.delete(endAnim); endAnim = null;
  anims.delete(drawMap);
  $('#end').hidden = true; S = null;
  show('setup'); refreshSetup();
};

// ───────────────────────── wiring ─────────────────────────
buildSetup(); refreshSetup();
$('#btnBegin').onclick = () => { Snd.init(); Snd.jingle(); show('setup'); };
$('#btnHow').onclick = () => { Snd.init(); Snd.click(); $('#help').hidden = false; };
$('#btnHelp').onclick = () => { Snd.click(); $('#help').hidden = false; };
$('#helpClose').onclick = () => { Snd.click(); $('#help').hidden = true; };
$('#btnBack').onclick = () => { Snd.click(); show('title'); };
$('#btnConfirm').onclick = () => { Snd.init(); Snd.march(); newState(); showBriefing(); };
$('#btnDeploy').onclick = () => { Snd.init(); Snd.good(); startGame(); };
$('#btnSound').onclick = e => { Snd.init(); e.target.textContent = 'Sound: ' + (Snd.toggle() ? 'on' : 'off'); };
$('#btnQuit').onclick = () => { if (confirm('Abandon this takeover and start a new game?')) location.reload(); };

// developer shortcuts: index.html?auto  |  ?auto=battle  |  ?auto=win  |  ?auto=lose
const auto = new URLSearchParams(location.search).get('auto');
if (auto !== null) {
  sel.g = 5; sel.p = 2; sel.d = 3; newState(); startGame();
  if (auto === 'battle') act({ type: 'activate', j: 7 });
  if (auto === 'win') endGame(true);
  if (auto === 'lose') endGame(false);
}

})();
