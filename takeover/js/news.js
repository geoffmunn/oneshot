/* Takeover — the nightly news-flash: a television cutscene before every turn. */
(function () {
  'use strict';
  window.TK = window.TK || {};
  const A = TK.art, P = A.PAL, W = 320, H = 180;
  const N = TK.news = {};
  let cv, g, el, raf = 0, running = false, resolveFn = null, S = null;
  const STATIONS = { rebel: 'RNN · REBEL NEWS NETWORK', govt: 'GBC · GOVERNMENT BROADCASTING CORP.', neutral: 'CVC · CITYVISION' };

  /* studio backdrop and the anchor are static; cache them per building */
  const cache = {};
  function studio(building) {
    if (cache[building]) return cache[building];
    cache[building] = A.make(W, H, (p, c, g0) => {
      for (let y = 0; y < H; y += 6) p.r(0, y, W, 6, A.mix([14, 30, 70], [52, 104, 180], y / H));
      p.disc(62, 72, 34, '#2f6fd6'); p.ring(62, 72, 34, 1, 'rgba(255,255,255,0.35)');
      const R = A.rng(4); for (let i = 0; i < 9; i++) p.disc(40 + R() * 44, 52 + R() * 40, 3 + R() * 6, '#3f8f5a');
      for (let k = -2; k <= 2; k++) p.r(30, 72 + k * 13, 64, 1, 'rgba(255,255,255,0.25)');
      for (let k = -1; k <= 1; k++) p.ring(62, 72, Math.abs(k) * 14 + 24, 1, 'rgba(255,255,255,0.18)');
      p.r(0, 150, W, 30, '#1f2230'); p.r(0, 150, W, 2, '#3a3f55');
      // desk and anchor
      p.r(120, 140, 80, 40, '#5a3a22'); p.r(120, 140, 80, 3, '#8a5a33'); p.r(118, 142, 2, 38, '#3d2516'); p.r(200, 142, 2, 38, '#3d2516');
      p.r(132, 128, 56, 6, P.white); p.r(132, 128, 56, 1, P.mist);
      const x = 148, y = 70;
      p.r(x - 8, y + 24, 36, 40, '#2a2f3a'); p.r(x + 4, y + 24, 12, 7, P.white); p.r(x + 9, y + 25, 2, 16, '#c8322b');
      p.r(x + 7, y + 20, 6, 4, P.skinDk); p.r(x + 1, y + 6, 18, 14, P.skin); p.r(x + 1, y + 18, 18, 2, P.skinDk);
      p.r(x, y, 20, 6, '#2b1d14'); p.r(x - 1, y + 2, 2, 9, '#2b1d14'); p.r(x + 19, y + 2, 2, 9, '#2b1d14');
      p.r(x + 5, y + 10, 2, 2, P.ink); p.r(x + 13, y + 10, 2, 2, P.ink); p.r(x + 4, y + 8, 4, 1, '#2b1d14'); p.r(x + 12, y + 8, 4, 1, '#2b1d14'); p.r(x + 8, y + 17, 4, 1, '#7d2a2a');
      // picture-in-picture: the building in the news
      p.r(214, 34, 92, 80, '#0f1118'); p.frame(214, 34, 92, 80, '#c8322b'); p.frame(215, 35, 90, 78, '#e8695f');
      p.text('IN FOCUS', 230, 38, P.white, 7);
      g0.imageSmoothingEnabled = false; g0.drawImage(A.buildings[TK.BUILDINGS[building].key], 222, 48, 76, 76);
      p.r(222, 104, 76, 8, 'rgba(0,0,0,0.6)');
      for (let k = 0; k < 4; k++) p.r(100, 24 + k * 4, 60 - k * 10, 1, 'rgba(255,255,255,0.12)');
    });
    return cache[building];
  }
  const noiseFrame = () => A.make(80, 45, p => { const R = Math.random; for (let y = 0; y < 45; y++) for (let x = 0; x < 80; x++) { const v = (R() * 255) | 0; p.px(x, y, `rgb(${v},${v},${v})`); } });

  N.init = function (overlay, canvas) { el = overlay; cv = canvas; g = cv.getContext('2d'); el.addEventListener('click', skip); };
  function skip() { if (running) finish(); }
  function finish() { running = false; cancelAnimationFrame(raf); el.classList.add('hidden'); TK.audio.duck(false); const r = resolveFn; resolveFn = null; S = null; if (r) r(); }

  N.isRunning = () => running;
  N.stop = () => { if (running) finish(); };

  /* o: { building, owner: 'rebel'|'govt'|'neutral', headline, effect } */
  N.run = function (o) {
    return new Promise(res => {
      resolveFn = res;
      S = { o, now: 0, last: 0, typed: 0, fxShown: false };
      S.startFx = 0.8 + o.headline.length * 0.035 + 0.5; S.end = S.startFx + 2.6;
      el.querySelector('.tv-station').textContent = STATIONS[o.owner];
      el.querySelector('.tv-lower').className = 'tv-lower owner-' + o.owner;
      el.querySelector('.tv-head').textContent = ''; el.querySelector('.tv-effect').textContent = ''; el.querySelector('.tv-effect').classList.add('hidden');
      el.classList.remove('hidden');
      fit(); TK.audio.static(0.7); TK.audio.duck(true);
      running = true; S.last = performance.now();
      raf = requestAnimationFrame(loop);
    });
  };

  function fit() {
    const box = el.querySelector('.tv-screen'), r = box.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  }

  const loop = now => {
    if (!running) return;
    const dt = Math.min(0.05, (now - S.last) / 1000); S.last = now; S.now += dt;
    const sc = cv.width / W;
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false;
    if (S.now < 0.7) g.drawImage(noiseFrame(), 0, 0, cv.width, cv.height);
    else {
      g.setTransform(sc, 0, 0, sc, 0, 0);
      g.drawImage(studio(S.o.building), Math.round(Math.sin(S.now * 1.3) * 1.5), Math.round(Math.cos(S.now * 0.9) * 1), W, H);
      if (Math.floor(S.now * 8) % 2 === 0 && S.now < S.startFx) { g.fillStyle = '#7d2a2a'; g.fillRect(156, 87, 4, 2); } // talking
      g.fillStyle = 'rgba(255,255,255,' + (0.02 + 0.02 * Math.sin(S.now * 9)).toFixed(3) + ')'; g.fillRect(0, 0, W, H);
    }
    // typewriter headline
    const head = el.querySelector('.tv-head');
    const n = Math.min(S.o.headline.length, Math.max(0, Math.floor((S.now - 0.8) / 0.035)));
    if (n > S.typed) { S.typed = n; head.textContent = S.o.headline.slice(0, n); if (n % 2 === 0) TK.audio.tick(); }
    if (!S.fxShown && S.now >= S.startFx) { S.fxShown = true; const fx = el.querySelector('.tv-effect'); fx.textContent = S.o.effect; fx.classList.remove('hidden'); TK.audio.stamp(); }
    if (S.now >= S.end) finish(); else raf = requestAnimationFrame(loop);
  };
})();
