/* Takeover — the attack cutscene: infantry, armour, gunfire, explosions and the flag. */
(function () {
  'use strict';
  window.TK = window.TK || {};
  const A = TK.art, P = A.PAL;
  const W = 640, H = 360, GY = 300; // GY = plaza line where the building stands
  const B = TK.battle = {};
  let cv, g, el, titleEl, subEl, resEl, raf = 0, running = false, resolveFn = null, S = null, bg = null;

  function background() {
    if (bg) return bg;
    bg = A.make(W, H, (p, c, g0) => {
      g0.drawImage(A.cityscape(W, GY, 77, { horizon: 0.8, sunX: 0.22, sunR: 64, layers: 3, smoke: 5, stars: 40, lit: 0.3 }), 0, 0);
      p.r(0, GY, W, 14, P.walk); p.r(0, GY, W, 1, P.walkLt); for (let x = 0; x < W; x += 16) p.r(x, GY, 1, 14, P.walkDk);
      p.r(0, GY + 14, W, H - GY - 14, P.asphalt); p.r(0, GY + 14, W, 2, P.asphaltDk);
      for (let x = 10; x < W; x += 60) p.r(x, GY + 36, 30, 2, P.lane);
      const R = A.rng(11); for (let i = 0; i < 40; i++) p.px(R() * W | 0, GY + 16 + (R() * 44 | 0), R() < 0.5 ? P.asphaltDk : P.asphaltLt);
      [[300, GY + 20], [440, GY + 20]].forEach(([x, y]) => { // sandbag emplacements
        for (let i = 0; i < 5; i++) p.disc(x + i * 9, y, 5, P.tan);
        for (let i = 0; i < 4; i++) p.disc(x + 4 + i * 9, y - 6, 5, P.tanDk);
        p.r(x - 6, y + 4, 48, 2, P.tanDk);
      });
      for (let i = 0; i < 12; i++) p.disc(80 + R() * 500, GY + 44 + R() * 10, 1 + R() * 2, R() < 0.5 ? P.stoneDk : P.grey);
    });
    return bg;
  }

  B.init = function (overlay, canvas) {
    el = overlay; cv = canvas; g = cv.getContext('2d');
    titleEl = el.querySelector('.bt-title'); subEl = el.querySelector('.bt-sub'); resEl = el.querySelector('.bt-result');
    el.addEventListener('click', skip);
    window.addEventListener('resize', () => { if (running) fit(); });
  };

  function skip() { if (running && S && !S.skip) { S.skip = true; finish(); } }
  B.isRunning = () => running;
  B.stop = skip;
  function finish() {
    running = false; cancelAnimationFrame(raf);
    TK.audio.engineStop(); TK.audio.marchStop(); TK.audio.duck(false);
    TK.audio.playTrack('menu');
    el.classList.add('hidden');
    const r = resolveFn; resolveFn = null; S = null;
    if (r) r();
  }
  function fit() {
    const s = Math.min(window.innerWidth / W, window.innerHeight / H), cssW = Math.floor(W * s), cssH = Math.floor(H * s), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
    S.scale = cv.width / W;
  }

  /* o: { building, attacker, defender, outcome: 'attacker'|'defender'|'neutral', resistance, sides, fast, title, sub, result } */
  B.run = function (o) {
    return new Promise(res => {
      resolveFn = res;
      S = build(o);
      titleEl.textContent = o.title; subEl.textContent = o.sub; subEl.style.color = o.sides[o.attacker].light;
      resEl.textContent = o.result;
      resEl.className = 'bt-result hidden ' + (o.outcome === 'neutral' ? 'res-neutral' : 'res-' + (o.outcome === 'attacker' ? o.attacker : o.defender));
      el.classList.remove('hidden');
      fit();
      TK.audio.duck(true); TK.audio.playTrack('battle');
      running = true; S.last = performance.now();
      raf = requestAnimationFrame(loop);
    });
  };

  function build(o) {
    const sides = o.sides, R = Math.random, atkC = sides[o.attacker], defC = sides[o.defender];
    const s = { now: 0, k: o.fast ? 1.5 : 1, o, soldiers: [], vehicles: [], shells: [], booms: [], particles: [], tracers: [], cues: [], shake: 0, lastShot: 0, lastSmoke: 0, skip: false, scale: 1, last: 0,
      flag: { c: defC, emblem: o.defender === 'govt' ? 'sun' : o.defender === 'rebel' ? 'star' : 'white', y: 172, pop: 0, swapped: false, popped: false },
      smokes: [], resDone: false, resultShown: false, boomDone: false, withdrew: false };
    s.dmg = A.make(192, 192, () => {}); s.dmgG = s.dmg.getContext('2d');
    const mk = (side, c, x, y, tx, delay) => ({ side, c, skin: A.SKINS[(R() * 3) | 0], x, y, tx, ty: y, facing: side === 'atk' ? 1 : -1, state: delay > 0.3 ? 'wait' : 'walk', delay, speed: 115 + R() * 30, nextFire: 0, fire: 0, fallAt: null, exit: false, ordered: false });
    for (let i = 0; i < 12; i++) s.soldiers.push(mk('atk', atkC, -30 - i * 14 - R() * 10, GY + 24 + (i % 2) * 18, 150 + (i % 3) * 60 + R() * 50, R() * 0.3));
    const nDef = o.defender === 'neutral' ? 8 : 10;
    for (let i = 0; i < nDef; i++) s.soldiers.push(mk('def', defC, 480 + R() * 20, GY + 18 + (i % 2) * 16, 380 + R() * 150, 0.5 + i * 0.1));
    s.vehicles.push({ side: 'atk', kind: 'tank', c: atkC, x: -110, y: GY + 58, facing: 1, tx: 20, state: 'drive', speed: 160, fireAt: [2.6, 4.6], flash: 0, target: 'building' });
    s.vehicles.push({ side: 'atk', kind: 'apc', c: atkC, x: -140, y: GY + 56, facing: 1, tx: 112, state: 'drive', speed: 150, fireAt: [3.4, 5.2], flash: 0, target: 'def' });
    if (o.defender !== 'neutral') s.vehicles.push({ side: 'def', kind: 'tank', c: defC, x: W + 110, y: GY + 58, facing: -1, tx: 504, state: 'drive', speed: 130, fireAt: [3.2, 5.0], flash: 0, target: 'atk' });
    // casualties follow the outcome; the firefight runs from T0 to T1
    const T = s.T = { T0: 2.2, T1: 6.2, RES: 6.5, END: 9.6, flagDown: 7.3, flagUp: 8.0, caption: 7.9, cease: 6.5 };
    const frac = { atk: o.outcome === 'attacker' ? 0.35 : o.outcome === 'defender' ? 0.75 : 0.5, def: o.outcome === 'attacker' ? 0.8 : o.outcome === 'defender' ? 0.25 : 0.5 };
    if ((o.resistance <= 2 && o.attacker === 'rebel') || (o.resistance >= 4 && o.attacker === 'govt')) frac.atk *= 0.7;
    ['atk', 'def'].forEach(side => {
      const list = s.soldiers.filter(x => x.side === side).sort(() => R() - 0.5), n = Math.round(list.length * frac[side]);
      for (let i = 0; i < n; i++) list[i].fallAt = T.T0 + 0.1 + Math.pow(R(), 0.8) * (T.T1 - T.T0);
    });
    if (o.outcome === 'defender') Object.assign(T, { caption: 7.3, pop: 7.6, boom: 7.0, END: 9.2 });
    if (o.outcome === 'neutral') Object.assign(T, { flagDown: 7.1, flagUp: 7.6, caption: 7.5, END: 9.4 });
    s.cues.push({ t: 0, fn: () => TK.audio.engineStart() }, { t: 0.5, fn: () => TK.audio.marchStart() }, { t: 2.5, fn: () => { TK.audio.marchStop(); TK.audio.engineStop(); } });
    if (o.outcome === 'attacker') s.cues.push({ t: T.flagUp, fn: () => TK.audio.flagUp() }, { t: T.flagUp + 1.0, fn: () => (o.attacker === 'rebel' ? TK.audio.cheer() : TK.audio.sting()) });
    else if (o.outcome === 'defender') s.cues.push({ t: T.pop, fn: () => TK.audio.flagUp() }, { t: T.caption, fn: () => (o.attacker === 'rebel' ? TK.audio.sting() : TK.audio.cheer()) });
    else s.cues.push({ t: T.flagUp, fn: () => TK.audio.flagUp() }, { t: T.caption, fn: () => TK.audio.snare() });
    return s;
  }

  const loop = now => {
    if (!running) return;
    const dt = Math.min(0.05, (now - S.last) / 1000); S.last = now;
    update(dt * S.k); draw();
    if (S && S.now >= S.T.END) finish(); else if (running) raf = requestAnimationFrame(loop);
  };

  function alive(s, side) { return s.soldiers.filter(x => x.side === side && x.state === 'stand'); }
  function muzzle(x) { return { x: x.x + x.facing * 12, y: x.y - 18 }; }
  function tracer(s, x0, y0, x1, y1) { s.tracers.push({ x0, y0, x1, y1, t: s.now }); }
  function puff(s, x, y, n, cols, spd, grav) {
    for (let i = 0; i < n; i++) s.particles.push({ x: x + (Math.random() - 0.5) * 8, y: y + (Math.random() - 0.5) * 6, vx: (Math.random() - 0.5) * spd, vy: -Math.random() * spd * 0.8, life: 0.5 + Math.random() * 0.6, max: 1.1, col: cols[i % cols.length], size: 2 + (i % 2), grav });
  }
  function boom(s, x, y, onBuilding) {
    s.booms.push({ x, y, t: s.now }); s.shake = Math.min(9, s.shake + 7);
    TK.audio.explosion();
    for (let i = 0; i < 18; i++) s.particles.push({ x, y, vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 140, life: 0.6 + Math.random() * 0.5, max: 1.1, col: ['#fff', '#f7dd8a', '#e8695f', '#a67c1e'][i % 4], size: 2 + (i % 2), grav: 220 });
    for (let i = 0; i < 14; i++) s.particles.push({ x: x + (Math.random() - 0.5) * 20, y: y + (Math.random() - 0.5) * 10, vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 30, life: 1.2 + Math.random() * 0.8, max: 2, col: i % 3 ? '#3a3a42' : '#6b6b75', size: 4 + (i % 3) * 2, grav: -6 });
    if (onBuilding) { s.dmgG.fillStyle = 'rgba(20,18,16,0.85)'; s.dmgG.beginPath(); s.dmgG.arc((x - 396) / 3, (y - 120) / 3, 5, 0, Math.PI * 2); s.dmgG.fill(); s.smokes.push({ x, y }); }
  }

  function update(dt) {
    const s = S, T = s.T, R = Math.random; s.now += dt;
    for (const c of s.cues) if (!c.done && s.now >= c.t) { c.done = true; c.fn(); }
    if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 14);
    const active = x => x.state === 'stand' || x.state === 'walk';

    // ---- resolution orders
    if (!s.resDone && s.now >= T.RES) {
      s.resDone = true;
      if (s.o.outcome === 'attacker') {
        s.soldiers.forEach(x => { if (x.side === 'def' && active(x)) { x.state = 'walk'; x.tx = 500 + R() * 20; x.ty = GY + 16; x.exit = true; x.speed = 150; } });
        s.soldiers.forEach(x => { if (x.side === 'atk' && active(x)) { x.state = 'walk'; x.tx = 360 + R() * 50; x.speed = 120; } });
        s.vehicles.forEach(v => { if (v.side === 'atk') { v.state = 'drive'; v.speed = 70; v.tx += 90; } else { boom(s, v.x + 36, v.y - 24, false); v.state = 'drive'; v.speed = 120; v.tx = W + 140; } });
      } else if (s.o.outcome === 'defender') {
        s.soldiers.forEach(x => { if (x.side === 'atk' && active(x)) { x.state = 'walk'; x.tx = -80; x.exit = true; x.speed = 170 + R() * 40; } });
        s.vehicles.forEach(v => { if (v.side === 'atk') { v.state = 'drive'; v.speed = 130; v.tx = -160; } });
      }
    }
    if (s.o.outcome === 'neutral' && !s.withdrew && s.now >= T.flagUp + 0.5) {
      s.withdrew = true;
      s.soldiers.forEach(x => { if (x.state === 'stand') { x.state = 'walk'; x.exit = true; if (x.side === 'atk') { x.tx = -80; x.speed = 150; } else { x.tx = 500; x.ty = GY + 16; x.speed = 140; } } });
    }
    if (T.boom && !s.boomDone && s.now >= T.boom) { s.boomDone = true; boom(s, 180 + R() * 120, GY + 34, false); }

    // ---- soldiers
    for (const x of s.soldiers) {
      if (x.fire > 0) x.fire -= dt;
      if (x.state === 'wait' && s.now >= x.delay) x.state = 'walk';
      if (x.state === 'walk') {
        const dx = x.tx - x.x, dy = x.ty - x.y, d = Math.hypot(dx, dy), step = x.speed * dt;
        if (d <= step) { x.x = x.tx; x.y = x.ty; x.state = x.exit ? 'gone' : 'stand'; if (!x.exit) x.nextFire = s.now + 0.2 + R() * 0.5; }
        else { x.x += dx / d * step; x.y += dy / d * step; x.facing = dx < 0 ? -1 : 1; }
      }
      if (x.fallAt != null && s.now >= x.fallAt && x.state === 'stand') {
        x.state = 'fall'; x.fallAt = null;
        const enemies = alive(s, x.side === 'atk' ? 'def' : 'atk');
        if (enemies.length) { const e = enemies[(R() * enemies.length) | 0], m = muzzle(e); tracer(s, m.x, m.y, x.x, x.y - 16); if (s.now - s.lastShot > 0.05) { s.lastShot = s.now; TK.audio.rifle(); } }
        puff(s, x.x, x.y - 10, 4, ['#c4c9ce'], 40, 80);
      }
      if (x.state === 'stand' && s.now < T.cease && s.now >= x.nextFire && s.now >= T.T0) {
        x.nextFire = s.now + 0.45 + R() * 0.8; x.fire = 0.08;
        const enemies = alive(s, x.side === 'atk' ? 'def' : 'atk'), m = muzzle(x);
        const tgt = enemies.length ? enemies[(R() * enemies.length) | 0] : null;
        const ex = tgt ? tgt.x + (R() - 0.5) * 16 : x.x + x.facing * 200, ey = tgt ? tgt.y - 18 + (R() - 0.5) * 12 : x.y - 20;
        tracer(s, m.x, m.y, ex, ey);
        if (s.now - s.lastShot > 0.07) { s.lastShot = s.now; TK.audio.rifle(); }
      }
    }
    // ---- vehicles
    for (const v of s.vehicles) {
      if (v.flash > 0) v.flash -= dt;
      if (v.state === 'drive') {
        const dx = v.tx - v.x, step = v.speed * dt;
        if (Math.abs(dx) <= step) { v.x = v.tx; v.state = (v.tx < -50 || v.tx > W) ? 'gone' : 'stop'; }
        else {
          v.x += Math.sign(dx) * step;
          if (R() < 0.6) s.particles.push({ x: v.x + (v.facing > 0 ? 0 : (v.kind === 'tank' ? 72 : 64)), y: v.y - 2, vx: -v.facing * 20, vy: -10 - R() * 10, life: 0.6, max: 0.6, col: '#8a8f98', size: 3, grav: -10 });
        }
      }
      if (v.state === 'stop' && v.fireAt.length && s.now >= v.fireAt[0] && s.now < T.cease) {
        v.fireAt.shift(); v.flash = 0.18; TK.audio.cannon(); s.shake = Math.min(9, s.shake + 3);
        const x0 = v.facing > 0 ? v.x + (v.kind === 'tank' ? 72 : 64) : v.x, y0 = v.y - (v.kind === 'tank' ? 32 : 32);
        let tx, ty, onB = false;
        if (v.target === 'building') { tx = 436 + R() * 120; ty = GY - 140 + R() * 90; onB = true; }
        else if (v.target === 'def') { tx = 440 + R() * 80; ty = GY + 30; }
        else { tx = 150 + R() * 200; ty = GY + 30; }
        s.shells.push({ x0, y0, tx, ty, t: s.now, dur: 0.38, onB });
      }
    }
    // ---- shells
    for (const sh of s.shells) {
      if ((s.now - sh.t) / sh.dur >= 1) {
        sh.hit = true; boom(s, sh.tx, sh.ty, sh.onB);
        if (!sh.onB) s.soldiers.forEach(x => { if (x.state === 'stand' && x.side === (sh.tx < 400 ? 'atk' : 'def') && Math.abs(x.x - sh.tx) < 34 && x.fallAt == null && R() < 0.6) x.fallAt = s.now + 0.05; });
      }
    }
    s.shells = s.shells.filter(sh => !sh.hit);
    // ---- flag
    const f = s.flag;
    if (s.now >= T.flagDown && s.now < T.flagUp) f.y = 172 + 90 * Math.min(1, (s.now - T.flagDown) / 0.6);
    if (s.now >= T.flagUp) {
      if (!f.swapped) {
        f.swapped = true;
        const winner = s.o.outcome === 'neutral' ? null : s.o.outcome === 'attacker' ? s.o.attacker : s.o.defender;
        f.c = winner ? s.o.sides[winner] : TK.COLOR.grey;
        f.emblem = winner ? (winner === 'govt' ? 'sun' : 'star') : 'white';
      }
      f.y = 262 - 90 * Math.min(1, (s.now - T.flagUp) / 0.7);
    }
    if (T.pop && s.now >= T.pop && !f.popped) { f.popped = true; f.pop = s.now; }
    if (!s.resultShown && s.now >= T.caption) { s.resultShown = true; resEl.classList.remove('hidden'); }
    // ---- smoke from damaged parts of the building, then all particles
    if (s.now - s.lastSmoke > 0.12 && s.smokes.length) {
      s.lastSmoke = s.now;
      for (const sm of s.smokes) s.particles.push({ x: sm.x + (R() - 0.5) * 10, y: sm.y, vx: (R() - 0.5) * 10, vy: -18 - R() * 14, life: 1.6, max: 1.6, col: R() < 0.5 ? '#2a2a32' : '#4a4a54', size: 5, grav: -8 });
    }
    for (const p of s.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.grav || 0) * dt; p.life -= dt; }
    s.particles = s.particles.filter(p => p.life > 0);
    s.tracers = s.tracers.filter(t => s.now - t.t < 0.09);
  }

  function drawSoldier(g0, x) {
    let pose = 'stand';
    if (x.state === 'walk') pose = ['walkA', 'stand', 'walkB', 'stand'][Math.floor(performance.now() / 110) % 4];
    if (x.fire > 0) pose = 'fire';
    if (x.state === 'fall') pose = 'fallen';
    const spr = A.soldier(x.c, x.skin, x.facing, pose);
    if (x.state === 'fall') g0.drawImage(spr, Math.round(x.x - 16), Math.round(x.y - 6), 32, 12);
    else g0.drawImage(spr, Math.round(x.x - 12), Math.round(x.y - 32), 24, 32);
    if (x.fire > 0) { const m = muzzle(x); g0.fillStyle = '#fff'; g0.fillRect(m.x - 2, m.y - 2, 5, 5); g0.fillStyle = '#f7dd8a'; g0.fillRect(m.x - 6, m.y - 1, 13, 2); g0.fillRect(m.x - 1, m.y - 6, 2, 13); }
  }
  function drawVehicle(g0, v) {
    const spr = v.kind === 'tank' ? A.tank(v.c) : A.apc(v.c), w = spr.width * 2, h = spr.height * 2;
    g0.save(); g0.translate(Math.round(v.x) + (v.facing < 0 ? w : 0), Math.round(v.y - h)); g0.scale(v.facing * 2, 2); g0.drawImage(spr, 0, 0); g0.restore();
    if (v.flash > 0) {
      const x = v.facing > 0 ? v.x + w : v.x, y = v.y - 32;
      g0.fillStyle = '#fff'; g0.fillRect(x - 3, y - 3, 7, 7); g0.fillStyle = '#f7dd8a'; g0.fillRect(x - 10, y - 2, 21, 4); g0.fillRect(x - 2, y - 10, 4, 21);
    }
  }
  function disc(g0, cx, cy, r, col) { g0.fillStyle = col; g0.beginPath(); g0.arc(cx, cy, r, 0, Math.PI * 2); g0.fill(); }

  function draw() {
    const s = S, g0 = g, sc = s.scale;
    g0.setTransform(1, 0, 0, 1, 0, 0); g0.imageSmoothingEnabled = false;
    g0.drawImage(background(), 0, 0, W, H, 0, 0, cv.width, cv.height);
    g0.setTransform(sc, 0, 0, sc, (Math.random() - 0.5) * s.shake * sc, (Math.random() - 0.5) * s.shake * sc);
    g0.drawImage(A.buildings[TK.BUILDINGS[s.o.building].key], 396, 120, 192, 192);
    g0.drawImage(s.dmg, 396, 120, 192, 192);
    g0.fillStyle = P.ink; g0.fillRect(596, 170, 2, GY - 168); g0.fillStyle = P.stoneDk; g0.fillRect(593, GY, 8, 3); g0.fillRect(596, 166, 2, 4);
    const f = s.flag, fs = f.pop && s.now - f.pop < 0.5 ? 1 + 0.35 * Math.sin((s.now - f.pop) / 0.5 * Math.PI) : 1;
    g0.save(); g0.translate(598, f.y); g0.scale(2 * fs, 2 * fs); g0.drawImage(A.flag(f.c, Math.floor(s.now * 7) % 3, f.emblem), 0, 0); g0.restore();
    const ents = s.vehicles.filter(v => v.state !== 'gone').map(v => ({ y: v.y, d: () => drawVehicle(g0, v) }))
      .concat(s.soldiers.filter(x => x.state !== 'gone' && x.state !== 'wait').map(x => ({ y: x.y, d: () => drawSoldier(g0, x) })));
    ents.sort((a, b) => a.y - b.y).forEach(e => e.d());
    for (const sh of s.shells) { const k = Math.min(1, (s.now - sh.t) / sh.dur); g0.fillStyle = '#ffe28a'; g0.fillRect(sh.x0 + (sh.tx - sh.x0) * k - 1, sh.y0 + (sh.ty - sh.y0) * k - Math.sin(k * Math.PI) * 30, 3, 3); }
    for (const b of s.booms) {
      const a = s.now - b.t, r = 8 + a * 70;
      if (a < 0.1) disc(g0, b.x, b.y, r, '#fff');
      else if (a < 0.3) { disc(g0, b.x, b.y, r, a < 0.2 ? '#f7dd8a' : '#e8695f'); disc(g0, b.x, b.y, r * 0.5, '#fff'); }
      else disc(g0, b.x, b.y, r, 'rgba(40,40,48,' + Math.max(0, 0.6 - a).toFixed(2) + ')');
    }
    s.booms = s.booms.filter(b => s.now - b.t < 0.6);
    for (const p of s.particles) { g0.globalAlpha = Math.max(0, Math.min(1, p.life / p.max)); g0.fillStyle = p.col; g0.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
    g0.globalAlpha = 1;
    for (const t of s.tracers) {
      const k = Math.min(1, (s.now - t.t) / 0.08), hx = t.x0 + (t.x1 - t.x0) * k, hy = t.y0 + (t.y1 - t.y0) * k;
      g0.strokeStyle = 'rgba(255,230,120,0.35)'; g0.lineWidth = 1; g0.beginPath(); g0.moveTo(t.x0, t.y0); g0.lineTo(hx, hy); g0.stroke();
      g0.strokeStyle = '#fff4c2'; g0.beginPath(); g0.moveTo(hx - (t.x1 - t.x0) * 0.08, hy - (t.y1 - t.y0) * 0.08); g0.lineTo(hx, hy); g0.stroke();
    }
  }
})();
