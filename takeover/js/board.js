/* Takeover — the city map: roads, intersections, buildings, ownership and skirmish animations. */
(function () {
  'use strict';
  window.TK = window.TK || {};
  const A = TK.art, P = A.PAL;
  const T = 80, COLS = 11, ROWS = 7, M = 18;
  const W = COLS * T + M * 2, H = ROWS * T + M * 2;
  const WALK = 6, CORNER = 9;
  const rgba = A.rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function sidewalk(p, px, py, w, h, curbSide) {
    p.r(px, py, w, h, P.walk);
    if (curbSide === 'top') p.r(px, py, w, 1, P.walkDk);
    if (curbSide === 'bottom') p.r(px, py + h - 1, w, 1, P.walkDk);
    if (curbSide === 'left') p.r(px, py, 1, h, P.walkDk);
    if (curbSide === 'right') p.r(px + w - 1, py, 1, h, P.walkDk);
    if (w > h) for (let i = 10; i < w; i += 10) p.r(px + i, py, 1, h, P.walkDk);
    else for (let i = 10; i < h; i += 10) p.r(px, py + i, w, 1, P.walkDk);
  }
  function verge(p, px, py, w, h) {
    p.r(px, py, w, h, P.grass); p.r(px, py, w, h, 'rgba(0,0,0,0.08)');
    if (w > h) p.r(px, py + h - 1, w, 1, P.grassDk); else p.r(px + w - 1, py, 1, h, P.grassDk);
  }
  function corner(p, cx, cy, q) {
    for (let j = 0; j < CORNER; j++) for (let i = 0; i < CORNER; i++) {
      const di = (q & 1) ? (CORNER - 1 - i) : i, dj = (q & 2) ? (CORNER - 1 - j) : j;
      const d = Math.hypot(di - 3.5, dj - 3.5);
      if (d <= 4.6) p.px(cx + i, cy + j, d > 3.8 ? P.walkDk : P.walk);
    }
  }

  class Board {
    constructor(canvas, opts) {
      this.cv = canvas; this.g = canvas.getContext('2d');
      this.opts = opts || {};
      this.grid = null; this.bld = null; this.sides = null;
      this.base = null; this.scale = 1; this.hover = null; this.sel = null;
      this.flashes = []; this.anims = []; this.pops = []; this.particles = []; this.tracers = [];
      this.time = 0; this.last = 0; this.raf = 0; this.running = false; this.lastShot = 0;
      canvas.addEventListener('mousemove', e => this.onMove(e));
      canvas.addEventListener('mouseleave', () => { this.hover = null; if (this.opts.onHover) this.opts.onHover(null); });
      canvas.addEventListener('click', e => { const t = this.pick(e); if (t && this.opts.onPick) this.opts.onPick(t.x, t.y, e); });
      canvas.addEventListener('pointerdown', e => { this.pointerType = e.pointerType; });
      canvas.addEventListener('pointermove', e => { this.pointerType = e.pointerType; });
    }

    setData(grid, bld, sides) { this.grid = grid; this.bld = bld; this.sides = sides; this.renderBase(); }

    resize() {
      const parent = this.cv.parentElement, r = parent.getBoundingClientRect();
      const s = Math.max(0.2, Math.min((r.width - 4) / W, (r.height - 4) / H));
      const cssW = Math.floor(W * s), cssH = Math.floor(H * s), dpr = Math.min(2, window.devicePixelRatio || 1);
      this.cv.style.width = cssW + 'px'; this.cv.style.height = cssH + 'px';
      this.cv.width = Math.round(cssW * dpr); this.cv.height = Math.round(cssH * dpr);
      this.scale = this.cv.width / W;
      this.render();
    }
    start() {
      if (this.running) return; this.running = true; this.last = performance.now();
      const loop = now => { if (!this.running) return; const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.time += dt; this.update(dt); this.render(); this.raf = requestAnimationFrame(loop); };
      this.raf = requestAnimationFrame(loop);
    }
    stop() { this.running = false; cancelAnimationFrame(this.raf); TK.audio.marchStop(); }

    col(v) { return v > 0 ? this.sides.govt : v < 0 ? this.sides.rebel : this.sides.neutral; }
    sideName(v) { return v > 0 ? 'govt' : v < 0 ? 'rebel' : 'neutral'; }
    tileX(x) { return M + (x - 1) * T; } tileY(y) { return M + (y - 1) * T; }
    cx(x) { return this.tileX(x) + T / 2; } cy(y) { return this.tileY(y) + T / 2; }
    coord(x, y) { return String.fromCharCode(64 + x) + y; }
    neighbours(x, y) {
      const out = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const nx = x + dx, ny = y + dy;
        if (nx >= 1 && nx <= COLS && ny >= 1 && ny <= ROWS) out.push({ x: nx, y: ny });
      }
      return out;
    }
    pick(e) {
      const r = this.cv.getBoundingClientRect();
      const x = (e.clientX - r.left) * (this.cv.width / r.width) / this.scale, y = (e.clientY - r.top) * (this.cv.height / r.height) / this.scale;
      const cx = Math.floor((x - M) / T), cy = Math.floor((y - M) / T);
      if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS) return null;
      return { x: cx + 1, y: cy + 1 };
    }
    onMove(e) {
      const t = this.pick(e); this.hover = t;
      if (this.opts.onHover) this.opts.onHover(t, e.clientX, e.clientY, e.pointerType);
    }

    /* ------------------------------------------------------------------ static map */
    renderBase() {
      const self = this;
      this.base = A.make(W, H, (p, cv, g) => {
        p.r(0, 0, W, H, '#1f2026');
        p.r(M - 3, M - 3, COLS * T + 6, ROWS * T + 6, P.walkDk);
        p.r(M, M, COLS * T, ROWS * T, P.asphalt);
        for (let y = 1; y <= ROWS; y++) for (let x = 1; x <= COLS; x++) {
          const px = self.tileX(x), py = self.tileY(y);
          if (self.bld[y][x] > 0) self.drawLot(p, px, py); else self.drawRoad(p, px, py, x, y);
        }
        for (let y = 1; y <= ROWS; y++) for (let x = 1; x <= COLS; x++) {
          const j = self.bld[y][x];
          if (j > 0) g.drawImage(A.buildings[TK.BUILDINGS[j - 1].key], self.tileX(x) + 8, self.tileY(y) + 10);
        }
      });
    }
    drawLot(p, px, py) {
      p.r(px, py, T, T, P.walk);
      for (let i = 10; i < T; i += 10) { p.r(px + i, py, 1, T, P.walkDk); p.r(px, py + i, T, 1, P.walkDk); }
      const R = A.rng(px * 7 + py);
      for (let i = 0; i < 12; i++) p.px(px + (R() * T | 0), py + (R() * T | 0), P.walkLt);
      p.r(px + 5, py + 5, T - 10, T - 10, P.grassDk);
      p.r(px + 6, py + 6, T - 12, T - 12, P.grass);
      for (let i = 0; i < 70; i++) p.px(px + 6 + (R() * (T - 12) | 0), py + 6 + (R() * (T - 12) | 0), R() < 0.5 ? '#5aa348' : '#447f35');
    }
    drawRoad(p, px, py, x, y) {
      const isH = y % 2 === 1, isV = x % 2 === 1, R = A.rng(x * 131 + y * 17);
      p.r(px, py, T, T, P.asphalt);
      for (let i = 0; i < 16; i++) p.px(px + (R() * T | 0), py + (R() * T | 0), R() < 0.5 ? P.asphaltDk : P.asphaltLt);
      const top = y > 1 && this.bld[y - 1][x] > 0, bot = y < ROWS && this.bld[y + 1][x] > 0;
      const left = x > 1 && this.bld[y][x - 1] > 0, right = x < COLS && this.bld[y][x + 1] > 0;
      if (top) sidewalk(p, px, py, T, WALK, 'bottom'); else if (y === 1) verge(p, px, py, T, 5);
      if (bot) sidewalk(p, px, py + T - WALK, T, WALK, 'top'); else if (y === ROWS) verge(p, px, py + T - 5, T, 5);
      if (left) sidewalk(p, px, py, WALK, T, 'right'); else if (x === 1) verge(p, px, py, 5, T);
      if (right) sidewalk(p, px + T - WALK, py, WALK, T, 'left'); else if (x === COLS) verge(p, px + T - 5, py, 5, T);
      if (isH && isV) {
        corner(p, px, py, 0); corner(p, px + T - CORNER, py, 1); corner(p, px, py + T - CORNER, 2); corner(p, px + T - CORNER, py + T - CORNER, 3);
        for (let lx = px + CORNER + 2; lx < px + T - CORNER - 3; lx += 8) { p.r(lx, py + 10, 4, 11, P.walkLt); p.r(lx, py + T - 21, 4, 11, P.walkLt); }
        for (let ly = py + CORNER + 2; ly < py + T - CORNER - 3; ly += 8) { p.r(px + 10, ly, 11, 4, P.walkLt); p.r(px + T - 21, ly, 11, 4, P.walkLt); }
        if (R() < 0.45) { p.disc(px + T / 2, py + T / 2, 4, P.asphaltDk); p.ring(px + T / 2, py + T / 2, 4, 1, P.asphaltLt); }
      } else if (isH) { for (let lx = px + 4; lx < px + T; lx += 20) p.r(lx, py + T / 2 - 1, 12, 2, P.lane); }
      else { for (let ly = py + 4; ly < py + T; ly += 20) p.r(px + T / 2 - 1, ly, 2, 12, P.lane); }
    }

    /* ------------------------------------------------------------------ dynamic layer */
    render() {
      const g = this.g; if (!this.base || !this.grid) return;
      g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false;
      g.drawImage(this.base, 0, 0, W, H, 0, 0, this.cv.width, this.cv.height);
      g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      const frame = Math.floor(this.time * 6) % 3;
      g.font = 'bold 10px Arial'; g.textBaseline = 'top'; g.fillStyle = '#8a8f98'; g.textAlign = 'center';
      for (let x = 1; x <= COLS; x++) g.fillText(String.fromCharCode(64 + x), this.tileX(x) + T / 2, 3);
      for (let y = 1; y <= ROWS; y++) g.fillText(String(y), 5, this.tileY(y) + T / 2 - 5);
      g.textAlign = 'left';

      for (let y = 1; y <= ROWS; y++) for (let x = 1; x <= COLS; x++) {
        const px = this.tileX(x), py = this.tileY(y), v = this.grid[y][x], j = this.bld[y][x];
        if (j > 0) {
          const b = TK.BUILDINGS[j - 1], c = this.col(v), pop = this.pops.find(o => o.x === x && o.y === y);
          if (v !== 0) { g.strokeStyle = c.main; g.lineWidth = 2; g.strokeRect(px + 5, py + 5, T - 10, T - 10); }
          // plaque: identification letter and points, in the owner's colour
          g.fillStyle = c.main; g.fillRect(px + 4, py + 1, 36, 13); g.fillStyle = c.deep; g.fillRect(px + 4, py + 12, 36, 2);
          g.fillStyle = '#fff'; g.font = 'bold 10px Arial'; g.fillText(b.name[0], px + 8, py + 2);
          g.font = 'bold 8px Arial'; g.fillStyle = c.light; g.fillText(b.pts, px + 21, py + 4);
          // flag
          const an = A.anchor(b.key), bx = px + 8 + an[0], by = py + 10 + an[1];
          g.fillStyle = P.ink; g.fillRect(bx, by - 26, 1, 26); g.fillStyle = P.stoneDk; g.fillRect(bx - 1, by, 3, 1);
          if (v !== 0) {
            const sc = pop ? this.popScale(this.time - pop.t0) : 1, f = A.flag(c, frame, v > 0 ? 'sun' : 'star');
            const dir = an[0] < 32 ? 1 : -1;
            g.save(); g.translate(bx + (dir > 0 ? 1 : -1), by - 25); g.scale(dir * sc, sc); g.drawImage(f, 0, 0); g.restore();
          }
          if (pop) this.drawSparks(g, pop, px + 8 + an[0], py + 10 + an[1] - 20);
        } else if (v !== 0) {
          const c = this.col(v), pop = this.pops.find(o => o.x === x && o.y === y);
          g.fillStyle = rgba(c.main, 0.3); g.fillRect(px, py, T, T);
          const sc = pop ? this.popScale(this.time - pop.t0) : 1;
          g.save(); g.translate(px + 8, py + 8 + 10 * (1 - sc)); g.scale(sc, sc); g.drawImage(A.mapFlag(c), 0, 0); g.restore();
          if (pop) this.drawSparks(g, pop, px + 12, py + 12);
        }
      }
      // flashes
      for (const f of this.flashes) {
        if (Math.floor(this.time / f.period) % 2 === 0) { g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(this.tileX(f.x), this.tileY(f.y), T, T); }
      }
      // effects
      for (const t of this.tracers) {
        const k = Math.min(1, (this.time - t.t0) / 0.07), hx = t.x0 + (t.x1 - t.x0) * k, hy = t.y0 + (t.y1 - t.y0) * k;
        g.strokeStyle = 'rgba(255,230,120,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(t.x0, t.y0); g.lineTo(hx, hy); g.stroke();
        g.strokeStyle = '#fff4c2'; g.beginPath(); g.moveTo(hx - (t.x1 - t.x0) * 0.08, hy - (t.y1 - t.y0) * 0.08); g.lineTo(hx, hy); g.stroke();
      }
      const list = this.anims.slice().sort((a, b) => a.y - b.y);
      for (const s of list) this.drawSoldier(g, s);
      for (const p of this.particles) { g.fillStyle = p.col; g.globalAlpha = Math.max(0, p.life / p.max); g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
      g.globalAlpha = 1;
      // hover / selection
      const hl = this.sel || this.hover;
      if (hl && this.opts.interactive && this.opts.interactive()) {
        const px = this.tileX(hl.x), py = this.tileY(hl.y);
        g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(px, py, T, T);
        g.strokeStyle = this.sel ? '#f7dd8a' : '#fff'; g.lineWidth = 2; g.strokeRect(px + 1, py + 1, T - 2, T - 2);
      }
    }
    popScale(age) { const k = Math.min(1, age / 0.35); return k < 1 ? 0.3 + 0.7 * (1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2)) * k + 0.25 * Math.sin(k * Math.PI) : 1; }
    drawSparks(g, pop, x, y) {
      const age = this.time - pop.t0; if (age > 0.5) return;
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, r = age * 50; g.fillStyle = i % 2 ? '#f7dd8a' : '#fff'; g.fillRect(x + Math.cos(a) * r - 1, y + Math.sin(a) * r - 1, 2, 2); }
    }
    drawSoldier(g, s) {
      let pose = 'stand';
      if (s.state === 'walk') pose = ['walkA', 'stand', 'walkB', 'stand'][Math.floor(s.t * 9) % 4];
      if (s.fire > 0) pose = 'fire';
      if (s.state === 'fall') pose = 'fallen';
      const spr = A.soldier(s.c, s.skin, s.facing, pose);
      if (s.state === 'fall') g.drawImage(spr, Math.round(s.x - 8), Math.round(s.y - 6));
      else g.drawImage(spr, Math.round(s.x - 6), Math.round(s.y - 16));
      if (s.fire > 0) {
        const mx = s.x + s.facing * 13, my = s.y - 9;
        g.fillStyle = '#fff'; g.fillRect(mx - 1, my - 1, 3, 3); g.fillStyle = '#f7dd8a'; g.fillRect(mx - 3, my, 7, 1); g.fillRect(mx, my - 3, 1, 7);
      }
    }

    update(dt) {
      for (const s of this.anims) {
        s.t += dt;
        if (s.fire > 0) s.fire -= dt;
        if (s.state === 'walk') {
          const dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy), step = s.speed * dt;
          if (d <= step) { s.x = s.tx; s.y = s.ty; s.state = s.arrive || 'stand'; if (s.exit) s.dead = true; }
          else { s.x += dx / d * step; s.y += dy / d * step; s.facing = dx < 0 ? -1 : 1; }
        }
        if (s.fireAt && s.fireAt.length && s.t >= s.fireAt[0] && s.state !== 'fall') {
          s.fireAt.shift(); s.fire = 0.12;
          const tgt = s.target && !s.target.dead && s.target.state !== 'fall' ? s.target : null;
          const ex = tgt ? tgt.x : s.x + s.facing * 60, ey = tgt ? tgt.y - 8 : s.y - 10 + (Math.random() - 0.5) * 20;
          this.tracers.push({ x0: s.x + s.facing * 13, y0: s.y - 9, x1: ex, y1: ey, t0: this.time });
          if (tgt && Math.random() < 0.35 && tgt.fallAt == null) tgt.fallAt = s.t + 0.05;
          if (this.time - this.lastShot > 0.06) { this.lastShot = this.time; TK.audio.rifle(); }
        }
        if (s.fallAt != null && s.t >= s.fallAt && s.state !== 'fall') {
          s.state = 'fall'; s.fireAt = null;
          for (let k = 0; k < 5; k++) this.particles.push({ x: s.x, y: s.y - 6, vx: (Math.random() - 0.5) * 50, vy: -Math.random() * 40, life: 0.5, max: 0.5, col: '#c4c9ce', size: 2 });
        }
        if (s.leaveAt != null && s.t >= s.leaveAt && s.state !== 'walk' && s.state !== 'fall') { s.state = 'walk'; s.tx = s.home.x; s.ty = s.home.y; s.exit = true; s.fireAt = null; }
      }
      this.anims = this.anims.filter(s => !s.dead);
      for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 40 * dt; p.life -= dt; }
      this.particles = this.particles.filter(p => p.life > 0);
      this.tracers = this.tracers.filter(t => this.time - t.t0 < 0.1);
      this.flashes = this.flashes.filter(f => this.time < f.until);
      this.pops = this.pops.filter(p => this.time - p.t0 < 0.7);
    }

    /* ------------------------------------------------------------------ scripted animations */
    flash(x, y, times) {
      this.flashes.push({ x, y, until: this.time + times * 0.24, period: 0.12 });
      return sleep(times * 240);
    }
    pop(x, y) { this.pops.push({ x, y, t0: this.time }); }

    /* a short firefight for a street square; resolves when the dust settles. onCapture applies the change of hands mid-fight */
    skirmish(x, y, side, success, prevOwner, onCapture) {
      const cx = this.cx(x), cy = this.cy(y) + 12, key = x + ',' + y, R = Math.random;
      const c = this.sides[side], me = side === 'rebel' ? -1 : 1, hasDef = prevOwner !== 0 && prevOwner !== me;
      const from = this.neighbours(x, y).filter(n => !this.bld[n.y][n.x] && this.grid[n.y][n.x] === me);
      const src = from.length ? from : [{ x: x - 1, y }];
      const defenders = [];
      for (let i = 0; i < 4; i++) {
        const s = src[i % src.length], ox = this.cx(s.x) + (i - 1.5) * 8, oy = this.cy(s.y) + 6 + (i % 2) * 8;
        const a = { key, c, skin: A.SKINS[i % 3], x: ox, y: oy, tx: cx - 24 + i * 11 + R() * 4, ty: cy - 10 + (i % 2) * 11 + R() * 4, state: 'walk', t: 0, speed: 60 + R() * 12, fireAt: [], fallAt: null, home: { x: ox, y: oy } };
        a.facing = a.tx > a.x ? 1 : -1;
        const n = 2 + (R() * 2 | 0); for (let k = 0; k < n; k++) a.fireAt.push(0.95 + R() * 0.6);
        if (!success) { if (R() < 0.5) a.fallAt = 1.15 + R() * 0.35; else a.leaveAt = 1.35; }
        this.anims.push(a);
      }
      if (hasDef) for (let i = 0; i < 2; i++) {
        const d = { key, c: this.sides[side === 'rebel' ? 'govt' : 'rebel'], skin: A.SKINS[(i + 1) % 3], x: cx + 12 + i * 10, y: cy - 2 + i * 10, state: 'stand', t: 0, speed: 40, fireAt: [0.95 + R() * 0.3, 1.35 + R() * 0.3], fallAt: success ? 1.05 + i * 0.2 + R() * 0.2 : null, facing: -1 };
        defenders.push(d); this.anims.push(d);
      }
      this.anims.filter(a => a.key === key && a.state === 'walk').forEach((a, i) => { a.target = defenders[i % Math.max(1, defenders.length)]; });
      TK.audio.marchStart(); setTimeout(() => TK.audio.marchStop(), 900);
      setTimeout(() => { if (success) { if (onCapture) onCapture(); this.pop(x, y); TK.audio.flagUp(); } else TK.audio.back(); }, 1550);
      return sleep(2100).then(() => { this.anims.forEach(a => { if (a.key === key) a.dead = true; }); });
    }

    /* several squares change hands at once (news effects) */
    defect(list) {
      list.forEach((t, i) => setTimeout(() => {
        this.pop(t.x, t.y); this.flashes.push({ x: t.x, y: t.y, until: this.time + 0.5, period: 0.1 });
        for (let k = 0; k < 8; k++) this.particles.push({ x: this.cx(t.x), y: this.cy(t.y), vx: (Math.random() - 0.5) * 70, vy: -Math.random() * 50, life: 0.6, max: 0.6, col: '#d8d4c8', size: 2 });
        TK.audio.rifle();
      }, i * 130));
      return sleep(list.length * 130 + 750);
    }
    clearEffects() { this.anims = []; this.particles = []; this.tracers = []; this.flashes = []; this.pops = []; }
  }

  TK.Board = Board;
  TK.BOARD_SIZE = { W, H, T, COLS, ROWS };
})();
