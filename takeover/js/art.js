/* Takeover — procedural pixel art. Every image is drawn in code at load time; no image files. */
(function () {
  'use strict';
  window.TK = window.TK || {};
  const A = TK.art = {};

  const P = A.PAL = {
    ink: '#1a1a1f', coal: '#26292e', dark: '#2a2d33', slate: '#3b3f46', steel: '#555a63', grey: '#8a8f98', mist: '#a9adb5', ash: '#c4c9ce', white: '#f2efe6',
    brick: '#8a4a32', brickDk: '#5e2f1f', brickLt: '#b0684a',
    stone: '#b9b2a3', stoneDk: '#857f72', stoneLt: '#d9d3c5',
    gold: '#e3b341', goldDk: '#a67c1e', goldLt: '#f7dd8a',
    red: '#c8322b', redDk: '#7d1d19', redLt: '#e8695f',
    navy: '#1f3b73', blue: '#2f6fd6', blueDk: '#1c4a99', blueLt: '#6aa3f2', sky: '#5fb3d9', skyDk: '#2b6f8f', skyLt: '#bfe9f7',
    green: '#3f7d3a', greenDk: '#285224', grass: '#4f8f3f', grassDk: '#35662a', olive: '#6b7a3e', oliveDk: '#4a5529',
    tan: '#d6c08a', tanDk: '#a8915c', skin: '#e8b58a', skinDk: '#c48d62', wood: '#7a4b26', woodDk: '#4f2f17',
    asphalt: '#4a4d55', asphaltDk: '#34363c', asphaltLt: '#5c6068', lane: '#e8d27a', walk: '#a9a396', walkDk: '#7d7769', walkLt: '#c9c3b4',
  };

  A.rng = function (seed) {
    let s = (seed >>> 0) || 1;
    return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };

  function make(w, h, fn) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    fn(new Painter(g), c, g);
    return c;
  }
  A.make = make;

  class Painter {
    constructor(g) { this.g = g; }
    r(x, y, w, h, c) { this.g.fillStyle = c; this.g.fillRect(x | 0, y | 0, w | 0, h | 0); return this; }
    px(x, y, c) { return this.r(x, y, 1, 1, c); }
    frame(x, y, w, h, c) { this.r(x, y, w, 1, c).r(x, y + h - 1, w, 1, c).r(x, y, 1, h, c).r(x + w - 1, y, 1, h, c); return this; }
    box(x, y, w, h, c, dark, light) {
      this.r(x, y, w, h, c);
      if (dark) { this.r(x, y + h - 1, w, 1, dark); this.r(x + w - 1, y, 1, h, dark); }
      if (light) { this.r(x, y, w, 1, light); this.r(x, y, 1, h, light); }
      return this;
    }
    disc(cx, cy, rad, c) {
      for (let y = -rad; y <= rad; y++) { const w = Math.floor(Math.sqrt(rad * rad - y * y)); this.r(cx - w, cy + y, 2 * w + 1, 1, c); }
      return this;
    }
    ring(cx, cy, rad, t, c) {
      for (let y = -rad; y <= rad; y++) {
        const wo = Math.floor(Math.sqrt(rad * rad - y * y)), ri = rad - t, wi = ri * ri > y * y ? Math.floor(Math.sqrt(ri * ri - y * y)) : -1;
        this.r(cx - wo, cy + y, wo - wi, 1, c); if (wi >= 0) this.r(cx + wi + 1, cy + y, wo - wi, 1, c);
      }
      return this;
    }
    line(x0, y0, x1, y1, c) {
      x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy;
      for (;;) { this.px(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
      return this;
    }
    thick(x0, y0, x1, y1, t, c) {
      const n = Math.max(1, Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2);
      for (let i = 0; i <= n; i++) this.disc(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, t / 2, c);
      return this;
    }
    /* right-angled triangle; corner = where the right angle sits */
    tri(x, y, w, h, c, corner) {
      for (let j = 0; j < h; j++) {
        const k = (j + 1) / h;
        if (corner === 'bl') this.r(x, y + j, w * k, 1, c);
        else if (corner === 'br') this.r(x + w - w * k, y + j, w * k, 1, c);
        else if (corner === 'tl') this.r(x, y + j, w * (h - j) / h, 1, c);
        else this.r(x + w * j / h, y + j, w * (h - j) / h, 1, c);
      }
      return this;
    }
    poly(pts, c) {
      const g = this.g; g.fillStyle = c; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.closePath(); g.fill(); return this;
    }
    windows(x, y, cols, rows, w, h, gx, gy, lit, unlit, seed, prob) {
      const R = A.rng(seed || 1);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++)
        this.r(x + i * (w + gx), y + j * (h + gy), w, h, R() < (prob == null ? 0.6 : prob) ? lit : unlit);
      return this;
    }
    bricks(x, y, w, h, base, mortar, light) {
      this.r(x, y, w, h, base);
      for (let j = y; j < y + h; j += 3) {
        this.r(x, j + 2, w, 1, mortar);
        const off = ((j - y) / 3) % 2 ? 4 : 0;
        for (let i = x + off; i < x + w; i += 8) this.r(i, j, 1, 2, mortar);
      }
      if (light) this.r(x, y, w, 1, light);
      return this;
    }
    text(str, x, y, col, size, weight, family) {
      const g = this.g; g.fillStyle = col; g.font = `${weight || 'bold'} ${size}px ${family || 'Arial, Helvetica, sans-serif'}`;
      g.textBaseline = 'top'; g.fillText(str, x, y); return this;
    }
  }
  A.Painter = Painter;

  function mix(a, b, k) {
    const r = a.map((v, i) => Math.round(v + (b[i] - v) * k));
    return `rgb(${r[0]},${r[1]},${r[2]})`;
  }
  A.mix = mix;

  /* ------------------------------------------------------------------ buildings (64×64) */
  const DRAW = {
    GOV(p) {
      p.r(2, 58, 60, 4, P.walk).r(6, 56, 52, 2, P.walkLt).r(9, 54, 46, 2, P.stoneLt).r(11, 52, 42, 2, P.stone);
      p.disc(32, 13, 8, P.stoneLt); p.r(30, 2, 4, 3, P.stone); p.r(31, 0, 2, 2, P.gold);
      p.box(8, 22, 48, 30, P.stone, P.stoneDk, P.stoneLt);
      for (let k = 0; k < 11; k++) p.r(7 + k * 2.4, 22 - k, 50 - k * 4.8, 1, P.stoneDk);
      for (let k = 0; k < 10; k++) p.r(8 + k * 2.4, 21 - k, 48 - k * 4.8, 1, k % 2 ? P.stoneLt : P.stone);
      p.disc(32, 17, 3, P.gold); p.px(32, 16, P.goldLt);
      [11, 19, 27, 35, 43, 51].forEach(x => { p.r(x, 24, 4, 26, P.stoneLt); p.r(x + 3, 24, 1, 26, P.stoneDk); p.r(x - 1, 22, 6, 2, P.stone); p.r(x - 1, 50, 6, 2, P.stoneDk); });
      [16, 32, 48].forEach(x => p.r(x, 36, 3, 14, P.dark));
      [24, 40].forEach(x => p.r(x, 30, 3, 6, P.skyDk));
    },
    RAD(p) {
      p.r(2, 58, 60, 4, P.walk);
      p.r(51, 6, 3, 36, P.ash); p.r(50, 40, 5, 4, P.stoneDk);
      for (let y = 10; y < 38; y += 7) { p.line(46, y, 56, y + 6, P.mist); p.line(56, y, 46, y + 6, P.mist); }
      p.r(52, 2, 1, 4, P.ash); p.disc(52, 2, 1, P.red);
      p.px(56, 1, P.redLt); p.px(57, 2, P.redLt); p.px(56, 3, P.redLt); p.px(58, 0, P.redLt); p.px(59, 2, P.redLt); p.px(58, 4, P.redLt);
      p.box(6, 38, 38, 20, P.steel, P.dark, P.grey);
      p.r(6, 36, 38, 3, P.dark);
      p.windows(10, 44, 5, 2, 4, 4, 3, 3, P.skyLt, P.skyDk, 7, 0.6);
      p.r(8, 28, 22, 7, P.ink); p.frame(8, 28, 22, 7, P.redDk); p.text('ON AIR', 10, 29, P.redLt, 6);
      p.r(33, 30, 2, 6, P.stoneDk); p.disc(34, 27, 5, P.white); p.disc(35, 27, 3, P.grey); p.px(34, 27, P.ink);
    },
    NEWS(p) {
      p.r(2, 58, 60, 4, P.walk);
      p.bricks(8, 20, 48, 38, P.brick, P.brickDk);
      p.r(6, 18, 52, 3, P.stone); p.r(6, 21, 52, 1, P.stoneDk);
      p.windows(12, 26, 6, 2, 4, 6, 3, 5, P.goldLt, P.dark, 3, 0.75);
      p.r(18, 18, 2, 4, P.ink); p.r(44, 18, 2, 4, P.ink);
      p.r(12, 3, 40, 15, P.white); p.frame(12, 3, 40, 15, P.ink);
      p.text('THE DAILY', 15, 5, P.ink, 6); p.text('HERALD', 16, 11, P.red, 8);
      p.r(27, 44, 10, 14, P.woodDk); p.r(29, 46, 6, 5, P.skyDk); p.px(35, 52, P.gold);
      p.disc(52, 53, 4, P.white); p.disc(52, 53, 1, P.grey); p.r(47, 53, 2, 5, P.ash);
      p.r(10, 52, 12, 6, P.white); p.r(10, 54, 12, 1, P.grey); p.r(10, 57, 12, 1, P.stoneDk);
    },
    POL(p) {
      p.r(0, 56, 64, 6, P.asphalt); p.r(0, 55, 64, 1, P.walkLt);
      p.box(8, 20, 48, 36, '#6f8fb0', '#4a627f', '#9ab6d2');
      p.r(8, 20, 48, 3, P.navy);
      p.r(20, 25, 24, 7, P.navy); p.frame(20, 25, 24, 7, P.white); p.text('POLICE', 23, 26, P.white, 6);
      p.windows(12, 36, 4, 2, 6, 5, 3, 5, P.skyLt, P.skyDk, 11, 0.5);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const x = 12 + i * 9, y = 36 + j * 10; p.r(x + 2, y, 1, 5, P.dark); p.r(x + 4, y, 1, 5, P.dark); }
      p.r(28, 34, 8, 6, P.gold); p.r(29, 40, 6, 1, P.gold); p.r(30, 41, 4, 1, P.goldDk); p.r(28, 34, 8, 2, P.navy);
      p.r(27, 44, 10, 12, P.dark); p.r(29, 46, 2, 8, P.skyDk); p.r(33, 46, 2, 8, P.skyDk);
      p.r(4, 50, 22, 6, P.white); p.r(7, 47, 14, 4, P.white); p.r(9, 48, 4, 3, P.skyDk); p.r(16, 48, 4, 3, P.skyDk);
      p.r(4, 53, 22, 2, P.navy); p.r(12, 46, 2, 1, P.red); p.r(15, 46, 2, 1, P.blue);
      p.disc(8, 57, 2, P.ink); p.disc(21, 57, 2, P.ink); p.disc(8, 57, 1, P.grey); p.disc(21, 57, 1, P.grey);
    },
    MIL(p) {
      p.r(0, 56, 64, 6, P.asphalt);
      p.box(4, 30, 56, 28, P.olive, P.oliveDk, '#8a9a5a');
      const R = A.rng(5); for (let i = 0; i < 14; i++) p.disc(6 + R() * 52, 32 + R() * 24, 2 + R() * 3, R() < 0.5 ? '#55622f' : '#7d8b4f');
      p.r(4, 28, 56, 3, P.dark);
      for (let x = 6; x < 58; x += 6) { p.disc(x + 2, 26, 3, P.tan); p.r(x, 27, 6, 2, P.tan); p.px(x + 1, 25, P.tanDk); }
      p.r(8, 34, 12, 3, P.ink); p.r(38, 34, 14, 3, P.ink);
      p.disc(32, 36, 4, P.red); p.px(32, 33, P.gold); p.r(31, 34, 3, 1, P.gold); p.r(30, 35, 5, 1, P.gold); p.r(31, 36, 3, 1, P.gold); p.px(30, 37, P.gold); p.px(34, 37, P.gold);
      p.r(27, 44, 10, 14, P.dark); p.r(31, 46, 2, 10, P.steel);
      for (let row = 0; row < 2; row++) for (let x = 4; x < 26; x += 6) { p.disc(x + 2 + row * 3, 55 - row * 3, 3, P.tan); p.px(x + 1 + row * 3, 54 - row * 3, P.tanDk); }
      for (let x = 40; x <= 60; x += 10) p.r(x, 46, 1, 10, P.woodDk);
      p.line(40, 48, 60, 52, P.grey); p.line(40, 52, 60, 48, P.grey);
      p.r(42, 52, 20, 7, P.ink); [45, 50, 55, 60].forEach(x => p.disc(x, 56, 2, P.steel));
      p.box(43, 48, 18, 5, P.green, P.greenDk, '#5a9a52'); p.box(48, 44, 8, 5, P.green, P.greenDk, '#5a9a52'); p.r(56, 46, 8, 2, P.dark);
      p.r(8, 12, 1, 16, P.ash); p.line(8, 14, 14, 20, P.ash); p.line(8, 14, 2, 20, P.ash); p.px(8, 11, P.red);
    },
    UNION(p) {
      p.r(2, 58, 60, 4, P.walk);
      p.bricks(8, 24, 48, 34, '#9a5a3c', '#6a3a24');
      p.r(6, 22, 52, 3, P.stone); p.r(6, 25, 52, 1, P.stoneDk);
      p.r(10, 28, 44, 7, P.red); p.frame(10, 28, 44, 7, P.redDk); p.text('UNION', 24, 29, P.white, 6);
      [16, 48].forEach(x => { p.disc(x, 44, 4, P.sky); p.r(x - 4, 44, 8, 8, P.sky); p.r(x, 40, 1, 12, P.dark); p.r(x - 4, 46, 8, 1, P.dark); p.r(x - 5, 52, 10, 1, P.stoneDk); });
      p.r(28, 44, 8, 14, P.woodDk); p.disc(32, 44, 4, P.woodDk); p.r(31, 48, 2, 10, P.wood); p.px(35, 51, P.gold);
      p.r(26, 56, 12, 2, P.stoneLt); p.r(24, 58, 16, 2, P.stone);
    },
    PAL(p) {
      p.r(0, 58, 64, 5, P.walk); p.r(28, 56, 8, 7, P.red);
      [2, 56].forEach(x => { p.box(x, 16, 6, 42, P.white, P.stone, P.stoneLt); p.disc(x + 3, 15, 4, P.gold); p.r(x + 2, 6, 2, 5, P.stone); p.px(x + 2, 5, P.gold); });
      p.box(8, 28, 48, 30, P.white, P.stone, P.stoneLt);
      p.r(8, 26, 48, 3, P.gold);
      p.r(24, 20, 16, 8, P.stoneLt); p.disc(32, 19, 9, P.gold); p.r(31, 6, 2, 5, P.gold); p.px(31, 5, P.goldLt);
      [14, 46].forEach(x => { p.r(x - 5, 22, 10, 6, P.stoneLt); p.disc(x, 21, 6, P.gold); p.r(x, 12, 1, 3, P.gold); });
      p.r(25, 36, 14, 22, P.goldDk); p.disc(32, 36, 7, P.goldDk); p.r(27, 36, 10, 22, P.dark); p.disc(32, 36, 5, P.dark); p.r(31, 38, 2, 20, P.gold); p.r(27, 38, 10, 1, P.gold);
      [12, 18, 44, 50].forEach(x => { p.r(x, 36, 3, 7, P.skyDk); p.px(x + 1, 35, P.skyDk); });
      p.r(14, 50, 7, 6, P.stone); p.disc(20, 50, 2, P.stone); p.r(20, 54, 3, 2, P.stone);
      p.r(43, 50, 7, 6, P.stone); p.disc(43, 50, 2, P.stone); p.r(41, 54, 3, 2, P.stone);
      p.r(8, 54, 6, 4, P.green); p.r(50, 54, 6, 4, P.green);
    },
    UNI(p) {
      p.r(2, 58, 60, 4, P.walk);
      p.bricks(6, 32, 52, 26, '#7a4a32', '#52301e');
      p.r(4, 30, 56, 3, P.stone);
      p.box(26, 8, 12, 24, P.stone, P.stoneDk, P.stoneLt);
      for (let k = 0; k < 8; k++) p.r(27 + k, 8 - k, 10 - 2 * k, 1, P.dark);
      p.px(32, 0, P.gold);
      p.disc(32, 16, 4, P.white); p.r(32, 13, 1, 3, P.ink); p.r(32, 16, 2, 1, P.ink);
      p.r(31, 22, 2, 6, P.dark);
      [12, 20, 40, 48].forEach(x => { p.disc(x + 2, 38, 2, P.goldLt); p.r(x, 38, 5, 8, P.goldLt); p.r(x + 2, 38, 1, 8, P.woodDk); });
      p.r(29, 44, 6, 14, P.woodDk); p.r(31, 46, 2, 12, P.wood);
      const R = A.rng(9); for (let i = 0; i < 30; i++) p.px(6 + (R() * 4 | 0), 32 + (R() * 24 | 0), R() < .5 ? P.green : P.grass);
      p.r(3, 52, 2, 8, P.woodDk); p.disc(4, 48, 4, P.green); p.px(3, 46, P.grass);
    },
    AIR(p) {
      p.r(0, 54, 64, 10, P.asphalt); for (let x = 2; x < 64; x += 10) p.r(x, 61, 5, 1, P.white);
      p.box(6, 38, 36, 16, P.stoneLt, P.stone, P.white); p.r(6, 36, 36, 3, P.steel);
      p.windows(9, 42, 7, 2, 3, 3, 2, 3, P.skyLt, P.skyDk, 21, 0.7);
      p.box(48, 16, 6, 22, P.stoneLt, P.stone, P.white); p.r(45, 10, 12, 7, P.sky); p.frame(45, 10, 12, 7, P.dark); p.r(45, 8, 12, 2, P.dark); p.r(50, 2, 1, 6, P.ash); p.px(50, 1, P.red);
      p.r(10, 57, 24, 4, P.white); p.disc(10, 58, 2, P.white); p.r(32, 56, 3, 2, P.grey); p.r(10, 51, 2, 7, P.red); p.r(10, 51, 6, 2, P.red);
      p.r(18, 56, 8, 2, P.ash); for (let x = 14; x < 28; x += 3) p.px(x, 58, P.skyDk);
      p.r(12, 30, 1, 6, P.ash); p.disc(12, 29, 3, P.ash); p.r(11, 26, 1, 3, P.white);
      p.r(61, 40, 1, 14, P.stoneDk); p.r(57, 41, 4, 2, P.red); p.r(59, 41, 2, 2, P.white);
    },
    HOSP(p) {
      p.r(0, 56, 64, 6, P.walk);
      p.box(8, 22, 48, 34, P.white, P.stone, '#ffffff'); p.r(8, 22, 48, 2, P.red);
      p.r(30, 26, 4, 10, P.red); p.r(27, 29, 10, 4, P.red);
      p.windows(12, 27, 2, 3, 4, 4, 4, 5, P.skyLt, P.skyDk, 31, 0.8); p.windows(40, 27, 2, 3, 4, 4, 4, 5, P.skyLt, P.skyDk, 32, 0.8);
      p.r(24, 46, 16, 3, P.dark); p.r(27, 49, 10, 7, P.skyDk); p.r(32, 49, 1, 7, P.white);
      p.r(40, 48, 20, 8, P.white); p.r(40, 46, 12, 3, P.white); p.r(42, 47, 3, 2, P.skyDk); p.r(40, 52, 20, 1, P.red); p.r(48, 48, 1, 3, P.red); p.r(47, 49, 3, 1, P.red); p.r(52, 45, 2, 1, P.blue);
      p.disc(44, 57, 2, P.ink); p.disc(56, 57, 2, P.ink);
    },
    BANK(p) {
      p.r(2, 58, 60, 4, P.walk); p.r(6, 56, 52, 2, P.stoneLt);
      p.r(4, 14, 56, 10, P.stone); p.frame(4, 14, 56, 10, P.stoneDk); p.r(20, 16, 24, 6, P.ink); p.text('BANK', 23, 16, P.gold, 6);
      p.box(8, 24, 48, 32, P.stoneLt, P.stone, P.white);
      [12, 24, 36, 48].forEach(x => { p.r(x, 24, 4, 30, P.white); p.r(x + 3, 24, 1, 30, P.stone); p.r(x - 1, 24, 6, 2, P.stone); p.r(x - 1, 52, 6, 2, P.stone); });
      p.r(28, 36, 8, 20, P.dark); p.frame(28, 36, 8, 20, P.gold); p.r(32, 38, 1, 18, P.gold);
      p.disc(20, 54, 2, P.gold); p.disc(23, 54, 2, P.gold); p.disc(21, 51, 2, P.gold); p.disc(44, 54, 2, P.gold); p.disc(42, 51, 2, P.gold);
    },
    SHOP(p) {
      p.r(0, 54, 64, 10, P.asphalt); for (let x = 6; x < 64; x += 12) p.r(x, 56, 1, 7, P.white);
      p.box(4, 34, 56, 20, P.sky, P.skyDk, P.skyLt); for (let x = 9; x < 60; x += 6) p.r(x, 34, 1, 20, P.grey);
      p.r(4, 30, 56, 4, P.dark);
      p.r(16, 22, 32, 8, P.red); p.frame(16, 22, 32, 8, P.redDk); p.text('MALL', 23, 23, P.white, 7);
      const cols = [P.red, P.white, P.blue, P.white, P.gold, P.white]; for (let i = 0; i < 6; i++) p.r(6 + i * 9, 50, 8, 3, cols[i]);
      p.r(8, 58, 12, 4, P.red); p.r(10, 56, 6, 2, P.skyDk); p.disc(10, 62, 1, P.ink); p.disc(18, 62, 1, P.ink);
      p.r(38, 58, 12, 4, P.gold); p.r(40, 56, 6, 2, P.skyDk); p.disc(40, 62, 1, P.ink); p.disc(48, 62, 1, P.ink);
    },
    CATH(p) {
      p.r(2, 58, 60, 4, P.walk);
      [8, 44].forEach(x => {
        p.box(x, 14, 12, 44, P.stone, P.stoneDk, P.stoneLt);
        for (let k = 0; k < 12; k++) p.r(x + k * 0.5, 14 - k, 12 - k, 1, P.dark);
        p.px(x + 6, 0, P.gold); p.r(x + 4, 22, 4, 10, P.navy); p.px(x + 5, 21, P.navy); p.r(x + 4, 38, 4, 10, P.redDk); p.px(x + 5, 37, P.redDk);
      });
      p.box(20, 30, 24, 28, P.stone, P.stoneDk, P.stoneLt);
      for (let k = 0; k < 8; k++) p.r(20 + k * 1.5, 30 - k, 24 - 3 * k, 1, P.dark);
      p.disc(32, 38, 5, P.skyDk); p.disc(32, 38, 3, P.red); p.disc(32, 38, 1, P.gold);
      p.disc(32, 48, 5, P.woodDk); p.r(27, 48, 10, 10, P.woodDk); p.r(32, 48, 1, 10, P.wood);
      [22, 40].forEach(x => p.r(x, 44, 2, 14, P.stoneDk));
    },
    FACT(p) {
      p.r(0, 58, 64, 6, P.asphalt);
      p.bricks(4, 34, 40, 24, '#7a4a32', '#52301e');
      for (let i = 0; i < 4; i++) { const x = 4 + i * 10; for (let k = 0; k < 8; k++) p.r(x, 34 - k, 10 - k, 1, P.stoneDk); p.line(x + 9, 27, x + 2, 33, P.skyLt); }
      [48, 57].forEach((x, i) => { p.bricks(x, 8 + i * 4, 5, 26 - i * 4, P.brick, P.brickDk); p.r(x - 1, 8 + i * 4, 7, 3, P.brickDk); });
      p.disc(50, 4, 3, P.mist); p.disc(54, 2, 2, P.ash); p.disc(59, 9, 2, P.mist);
      p.r(8, 44, 10, 14, P.dark); for (let x = 10; x < 18; x += 2) p.r(x, 44, 1, 14, P.steel);
      p.windows(22, 40, 4, 2, 4, 4, 3, 4, P.goldLt, P.dark, 17, 0.6);
      p.box(44, 50, 8, 8, P.wood, P.woodDk, '#9a6a3a'); p.r(47, 50, 1, 8, P.woodDk); p.r(44, 54, 8, 1, P.woodDk);
      p.box(53, 52, 7, 6, P.wood, P.woodDk, '#9a6a3a');
    },
    JAIL(p) {
      p.r(0, 58, 64, 6, P.asphalt);
      p.box(6, 32, 52, 26, P.grey, '#5f636b', P.mist);
      p.r(6, 30, 52, 2, P.dark); for (let x = 8; x < 58; x += 6) p.px(x, 28, P.ash); p.line(6, 29, 58, 29, P.ash);
      p.r(8, 10, 12, 22, P.stoneDk); p.r(6, 6, 16, 6, P.dark); p.frame(6, 6, 16, 6, P.ink); p.r(8, 8, 3, 2, P.skyDk); p.r(15, 8, 3, 2, P.skyDk); p.r(4, 2, 20, 4, P.dark);
      p.poly([[20, 10], [52, 58], [62, 58], [24, 10]], 'rgba(255,240,180,0.16)');
      [26, 38, 50].forEach(x => { p.r(x, 38, 6, 7, P.ink); p.r(x + 2, 38, 1, 7, P.grey); p.r(x + 4, 38, 1, 7, P.grey); });
      p.r(26, 30, 24, 6, P.ink); p.text('JAIL', 31, 31, P.white, 5);
      p.r(27, 46, 10, 12, P.dark); for (let x = 29; x < 37; x += 2) p.r(x, 46, 1, 12, P.steel);
    },
  };

  /* flag-pole base for each building, in sprite coordinates */
  const ANCHOR = { GOV: [3, 57], RAD: [3, 59], NEWS: [3, 59], POL: [61, 59], MIL: [39, 59], UNION: [3, 59], PAL: [48, 59], UNI: [60, 59],
    AIR: [2, 53], HOSP: [3, 59], BANK: [1, 59], SHOP: [1, 53], CATH: [3, 59], FACT: [1, 57], JAIL: [61, 59] };
  A.anchor = key => ANCHOR[key];

  A.buildings = {};
  A.building = key => A.buildings[key];

  /* ------------------------------------------------------------------ soldiers */
  const TORSO = [
    '...HHHH.....', '..HHHHHH....', '..HhHHHH....', '...FFFF.....', '...FFFF.....', '..UUUUUU....', '.UUUUUUUU...',
    '.UUUUUUUUB..', '.UUUUUUUUBB.', '.UUUUUUUU...', '..UUUUUU....', '..DDDDDD....',
  ];
  const TORSO_FIRE = [
    '...HHHH.....', '..HHHHHH....', '..HhHHHH....', '...FFFF.....', '...FFFF.....', '..UUUUUU....', '.UUUUUUUUBB.',
    '.UUUUUUUUBB.', '.UUUUUUUU...', '.UUUUUUUU...', '..UUUUUU....', '..DDDDDD....',
  ];
  const LEGS = {
    stand: ['..DD..DD....', '..DD..DD....', '..DD..DD....', '.BBB..BBB...'],
    walkA: ['..DD...DD...', '..DD...DD...', '.DDD...DDD..', '.BBB...BBB..'],
    walkB: ['....DDDD....', '....DDDD....', '...DDDD.....', '...BBBB.....'],
  };
  const FALLEN = ['................', '....HHHH........', '...HHHHHH.......', '....FFFF.UUUUUU.', '.DDDUUUUUUUUUUBB', '..DDDDDD........'];

  A.SKINS = ['#e8b58a', '#c48d62', '#8d5a3b'];
  const soldierCache = new Map();
  /* pose: stand | walkA | walkB | fire | fallen.  facing: 1 right, -1 left */
  A.soldier = function (c, skin, facing, pose) {
    const key = `${c.main}|${skin}|${facing}|${pose}`;
    let s = soldierCache.get(key);
    if (s) return s;
    const pal = { H: c.deep, h: c.light, U: c.main, D: c.dark, F: skin, B: P.ink };
    const rows = pose === 'fallen' ? FALLEN : (pose === 'fire' ? TORSO_FIRE : TORSO).concat(LEGS[pose] || LEGS.stand);
    const w = rows[0].length, h = rows.length;
    s = make(w, h, p => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const ch = rows[y][facing === 1 ? x : w - 1 - x];
        if (ch !== '.' && pal[ch]) p.px(x, y, pal[ch]);
      }
    });
    soldierCache.set(key, s);
    return s;
  };

  /* ------------------------------------------------------------------ vehicles (facing right; caller mirrors) */
  const vehCache = new Map();
  A.tank = function (c) {
    const key = 'tank' + c.main; if (vehCache.has(key)) return vehCache.get(key);
    const cv = make(36, 22, p => {
      p.r(0, 14, 36, 8, P.ink); [4, 10, 16, 22, 28, 32].forEach(x => p.disc(x, 18, 2, P.steel));
      p.box(2, 9, 32, 6, c.dark, c.deep, c.main);
      p.box(12, 3, 12, 7, c.dark, c.deep, c.main);
      p.r(24, 5, 12, 2, P.ink); p.px(35, 4, P.ink); p.px(35, 7, P.ink);
      p.r(14, 1, 6, 2, c.main); p.px(6, 11, c.light); p.px(7, 12, c.light);
    });
    vehCache.set(key, cv); return cv;
  };
  A.apc = function (c) {
    const key = 'apc' + c.main; if (vehCache.has(key)) return vehCache.get(key);
    const cv = make(32, 18, p => {
      [5, 15, 26].forEach(x => p.disc(x, 14, 3, P.ink));
      p.r(0, 6, 32, 7, c.dark); p.r(0, 6, 32, 1, c.main); p.r(26, 3, 6, 3, c.dark);
      p.r(10, 1, 8, 5, c.main); p.r(10, 1, 8, 1, c.light); p.r(18, 2, 10, 1, P.ink);
      p.r(4, 8, 4, 2, P.skyDk); p.r(22, 8, 6, 1, c.deep);
    });
    vehCache.set(key, cv); return cv;
  };

  /* ------------------------------------------------------------------ flags */
  const flagCache = new Map();
  /* 16×10 waving flag; emblem: 'star' (rebels) or 'sun' (government) */
  A.flag = function (c, frame, emblem) {
    const key = `${c.main}|${frame}|${emblem || ''}`;
    if (flagCache.has(key)) return flagCache.get(key);
    const cv = make(16, 12, p => {
      for (let x = 0; x < 16; x++) {
        const off = [0, 1, 0, -1][((x + frame * 2) >> 1) % 4];
        p.r(x, 2 + off, 1, 6, c.main); p.px(x, 2 + off, c.light); p.px(x, 7 + off, c.deep);
      }
      if (emblem === 'star') { p.r(6, 4, 4, 2, P.white); p.r(7, 3, 2, 4, P.white); }
      else if (emblem === 'sun') { p.disc(8, 5, 2, P.gold); p.px(8, 5, P.goldLt); }
      else if (emblem === 'white') { for (let x = 0; x < 16; x++) { const off = [0, 1, 0, -1][((x + frame * 2) >> 1) % 4]; p.r(x, 2 + off, 1, 6, P.white); p.px(x, 7 + off, P.mist); } }
    });
    flagCache.set(key, cv); return cv;
  };
  /* tiny 8×6 marker flag for street squares */
  A.mapFlag = function (c) {
    const key = 'map' + c.main; if (flagCache.has(key)) return flagCache.get(key);
    const cv = make(10, 10, p => { p.r(0, 0, 1, 10, P.ink); p.r(1, 1, 8, 5, c.main); p.r(1, 1, 8, 1, c.light); p.r(1, 5, 8, 1, c.deep); p.r(4, 2, 2, 2, P.white); });
    flagCache.set(key, cv); return cv;
  };

  /* ------------------------------------------------------------------ posters */
  function sunburst(p, w, h, c1, c2, n) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = Math.atan2(y - h * 1.1, x - w / 2), k = Math.floor((a + Math.PI) / (2 * Math.PI) * n);
      p.px(x, y, k % 2 ? c1 : c2);
    }
  }
  const EM = [p => { // communist: hammer and sickle
    const fg = '#f2d23a';
    p.disc(22, 23, 13, fg); p.disc(27, 18, 12, TK.IDEOLOGIES[0].bg2);
    p.thick(12, 34, 20, 26, 3, fg); p.thick(13, 35, 31, 17, 4, fg); p.thick(27, 10, 37, 20, 7, fg);
  }, p => { // socialist: rose
    p.disc(24, 19, 8, '#e0474a'); p.disc(24, 19, 4, '#f08a8c'); p.r(16, 19, 16, 1, '#b8302f'); p.r(24, 11, 1, 16, '#b8302f');
    p.thick(24, 27, 22, 40, 2, '#8fc17a'); p.disc(29, 33, 3, '#8fc17a'); p.disc(18, 36, 3, '#8fc17a');
  }, p => { // liberal: dove
    const fg = '#f4f1e8';
    p.poly([[22, 22], [10, 8], [27, 17]], fg); p.disc(22, 26, 7, fg); p.disc(30, 20, 3, fg); p.px(33, 20, '#e8a13a'); p.px(31, 19, P.ink);
    p.thick(15, 28, 7, 31, 2, fg);
  }, p => { // right wing: crown
    const fg = '#e3b341';
    p.r(10, 27, 28, 7, fg); p.r(10, 27, 28, 1, '#f7dd8a'); p.r(10, 17, 5, 10, fg); p.r(21, 13, 6, 14, fg); p.r(33, 17, 5, 10, fg);
    p.thick(14, 20, 22, 15, 2, fg); p.thick(32, 20, 26, 15, 2, fg);
    p.disc(12, 15, 2, fg); p.disc(24, 11, 2, fg); p.disc(35, 15, 2, fg); p.px(24, 30, '#c8322b');
  }, p => { // fascist: bolt
    p.poly([[27, 6], [13, 26], [22, 26], [17, 42], [35, 20], [26, 20], [33, 6]], '#e0e0e4');
  }];

  A.emblems = [];
  A.emblem = i => A.emblems[i];

  function xerxes(p) {
    p.r(0, 0, 48, 48, '#b3202a');
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const a = Math.atan2(y - 48, x - 24), k = Math.floor((a + Math.PI) / (2 * Math.PI) * 14); if (k % 2) p.px(x, y, '#a01b24'); }
    p.r(12, 6, 24, 8, P.navy); p.r(10, 12, 28, 3, P.navy); p.r(14, 13, 20, 2, P.ink); p.r(12, 11, 24, 1, P.gold); p.r(23, 8, 2, 2, P.gold);
    p.r(14, 14, 20, 16, P.skin); p.r(16, 30, 16, 3, P.skin); p.r(14, 14, 1, 16, P.skinDk); p.r(33, 14, 1, 16, P.skinDk);
    p.r(15, 18, 7, 2, P.ink); p.r(26, 18, 7, 2, P.ink);
    p.r(15, 20, 7, 4, P.ink); p.r(26, 20, 7, 4, P.ink); p.r(22, 21, 4, 1, P.ink); p.px(16, 21, P.mist); p.px(27, 21, P.mist);
    p.r(23, 24, 2, 3, P.skinDk); p.r(20, 28, 8, 1, P.ink); p.r(19, 29, 1, 1, P.ink); p.r(28, 29, 1, 1, P.ink);
    p.r(8, 33, 32, 15, P.navy); p.r(18, 33, 12, 4, P.white); p.r(23, 35, 2, 8, P.red);
    p.r(8, 34, 6, 3, P.gold); p.r(34, 34, 6, 3, P.gold); p.r(12, 40, 3, 3, P.gold); p.r(17, 40, 2, 2, P.white); p.r(30, 40, 3, 3, P.goldLt);
  }
  function fist(p) {
    p.r(0, 0, 48, 48, '#b3202a');
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const a = Math.atan2(y - 48, x - 24), k = Math.floor((a + Math.PI) / (2 * Math.PI) * 14); if (k % 2) p.px(x, y, '#a01b24'); }
    const f = P.white;
    p.r(16, 11, 16, 13, f); p.r(16, 8, 4, 3, f); p.r(20, 7, 4, 4, f); p.r(24, 7, 4, 4, f); p.r(28, 8, 4, 3, f);
    p.r(13, 16, 3, 6, f); p.r(20, 9, 1, 5, '#b9b2a3'); p.r(24, 9, 1, 5, '#b9b2a3'); p.r(28, 10, 1, 4, '#b9b2a3');
    p.r(18, 24, 12, 7, f); p.r(15, 30, 18, 4, P.ink);
  }

  /* ------------------------------------------------------------------ skylines */
  A.cityscape = function (w, h, seed, o) {
    o = o || {};
    return make(w, h, p => {
      const R = A.rng(seed);
      const top = o.top || [26, 28, 56], bot = o.bot || [190, 80, 56];
      const horizon = Math.floor(h * (o.horizon || 0.72));
      const sky = y => mix(top, bot, Math.pow(Math.min(1, y / horizon), 1.3));
      for (let y = 0; y < horizon; y += 3) p.r(0, y, w, 3, sky(y));
      for (let i = 0; i < (o.stars == null ? 60 : o.stars); i++) p.px(R() * w | 0, R() * horizon * 0.5 | 0, `rgba(255,255,255,${(0.3 + R() * 0.6).toFixed(2)})`);
      if (o.sun !== false) {
        const sx = w * (o.sunX || 0.5) | 0, sy = horizon - 10, sr = o.sunR || Math.round(h * 0.22);
        p.disc(sx, sy, sr, o.sun || '#f4b54c'); p.disc(sx, sy, sr - 6, '#f9d27a');
        for (let y = sy - sr + 8, k = 0; y < sy; y += 7 + k * 2, k++) p.r(sx - sr, y, sr * 2, 2 + k, sky(y));
      }
      const layers = o.layers || 3;
      for (let l = 0; l < layers; l++) {
        const k = l / Math.max(1, layers - 1);
        const col = mix(o.far || [150, 70, 70], o.near || [18, 18, 28], k);
        const base = horizon + l * 2, maxH = (30 + k * 120) * (h / 360) * (o.scale || 1);
        let x = -10;
        while (x < w) {
          const bw = 18 + R() * (40 + k * 30), bh = 14 + R() * maxH;
          p.r(x, base - bh, bw, bh + 4, col);
          if (R() < 0.25) p.r(x + bw / 2 - 1, base - bh - 8 - R() * 14, 2, 20, col);
          if (R() < 0.3) p.r(x + 3, base - bh - 4, bw * 0.4, 4, col);
          if (l >= layers - 2 && R() < 0.8) for (let wy = base - bh + 4; wy < base - 4; wy += 6) for (let wx = x + 3; wx < x + bw - 3; wx += 5) if (R() < (o.lit || 0.35)) p.r(wx, wy, 2, 3, R() < 0.8 ? '#f7d27a' : '#bfe9f7');
          x += bw + R() * 6;
        }
      }
      p.r(0, horizon + layers * 2, w, h, o.ground || mix(o.near || [18, 18, 28], [0, 0, 0], 0.3));
      for (let i = 0; i < (o.smoke == null ? 4 : o.smoke); i++) {
        const sx2 = R() * w, sh = 40 + R() * 90;
        for (let k = 0; k < 10; k++) p.disc(sx2 + Math.sin(k) * 6 + k * 1.5, horizon - sh - k * 9, 3 + k * 1.4, `rgba(40,40,48,${(0.5 - k * 0.04).toFixed(2)})`);
      }
    });
  };

  A.init = function () {
    if (A.ready) return;
    TK.BUILDINGS.forEach(b => { A.buildings[b.key] = make(64, 64, DRAW[b.key]); });
    A.emblems = EM.map((fn, i) => make(96, 96, (p, c, g) => { g.scale(2, 2); const id = TK.IDEOLOGIES[i]; sunburst(p, 48, 48, id.bg1, id.bg2, 16); p.disc(24, 24, 17, id.bg2); p.ring(24, 24, 17, 1, 'rgba(255,255,255,0.25)'); fn(p); }));
    A.portrait = make(96, 96, (p, c, g) => { g.scale(2, 2); xerxes(p); });
    A.fist = make(96, 96, (p, c, g) => { g.scale(2, 2); fist(p); });
    A.ready = true;
  };
})();
