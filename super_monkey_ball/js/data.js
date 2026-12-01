/* Sundart — round layouts, scoring zones and weather cards. Pure data + seeded generation. */
(function (root) {
  'use strict';

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const DECK = 2.4; // deck height above the sea

  function rings(list) {
    // list: [[outerRadius, pts], ...] from the centre outward
    const z = [];
    let r0 = 0;
    for (const [r1, pts] of list) {
      z.push(r0 === 0 ? { type: 'circle', x: 0, z: 0, r: r1, pts } : { type: 'ring', r0, r1, pts });
      r0 = r1;
    }
    return z;
  }

  function wedges(r0, r1, count, ptsA, ptsB, offset) {
    const z = [];
    const step = (Math.PI * 2) / count;
    for (let i = 0; i < count; i++) {
      z.push({ type: 'sector', r0, r1, a0: (offset || 0) + i * step, a1: (offset || 0) + (i + 1) * step, pts: i % 2 ? ptsB : ptsA });
    }
    return z;
  }

  const ROUNDS = [
    {
      name: 'First Light', blurb: 'One wide deck. Find your wings.',
      wind: 1.5,
      platforms: [
        { x: 0, z: -520, R: 52, zones: rings([[4, 300], [10, 150], [18, 100], [28, 60], [40, 30], [52, 10]]) }
      ]
    },
    {
      name: 'Twin Decks', blurb: 'Play it safe up close, or stretch for the far deck.',
      wind: 3,
      platforms: [
        { x: -45, z: -430, R: 40, zones: rings([[5, 120], [12, 80], [22, 50], [40, 20]]) },
        { x: 70, z: -770, R: 24, zones: rings([[3, 400], [9, 250], [16, 150], [24, 100]]) }
      ]
    },
    {
      name: 'The Halo', blurb: 'A ring of safe water around a very small prize.',
      wind: 4,
      platforms: [
        { x: 0, z: -640, R: 58, hole: 26, zones: wedges(26, 40, 8, 150, 80, 0).concat(wedges(40, 58, 8, 40, 60, 0)) },
        { x: 0, z: -640, R: 10, zones: rings([[2.5, 500], [6, 350], [10, 250]]) }
      ]
    },
    {
      name: 'Stepping Stones', blurb: 'Five small decks. The further, the richer.',
      wind: 4.5,
      platforms: [
        { x: -90, z: -420, R: 20, zones: rings([[6, 100], [20, 60]]) },
        { x: 60, z: -530, R: 18, zones: rings([[5, 150], [18, 90]]) },
        { x: -40, z: -690, R: 16, zones: rings([[5, 220], [16, 140]]) },
        { x: 80, z: -840, R: 14, zones: rings([[4, 300], [14, 200]]) },
        { x: 0, z: -960, R: 12, zones: rings([[2.5, 750], [6, 500], [12, 300]]) }
      ]
    },
    {
      name: 'Long Shot', blurb: 'Every metre of glide counts. Double or nothing on the wedges.',
      wind: 4.5,
      platforms: [
        { x: 0, z: -1080, R: 46, zones: rings([[2, 1000], [6, 600], [14, 400]]).concat(wedges(14, 46, 12, 100, 250, Math.PI / 12)) }
      ]
    }
  ];

  const WEATHER = [
    { id: 'clear', name: 'Clear Skies', desc: 'Nothing but air.', icon: '☀' },
    { id: 'gusts', name: 'Squall', desc: 'Gusting, shifting wind.', icon: '≋' },
    { id: 'thermals', name: 'Thermals', desc: 'Rising columns of warm air.', icon: '⇈' },
    { id: 'mines', name: 'Storm Mines', desc: 'Touch one and your wings fold.', icon: '✸' },
    { id: 'fog', name: 'Sea Fog', desc: 'The decks hide until late.', icon: '☁' },
    { id: 'golden', name: 'Golden Hour', desc: 'Landing scores ×1.5.', icon: '★' },
    { id: 'calm', name: 'Dead Calm', desc: 'No wind at all.', icon: '○' },
    { id: 'shower', name: 'Orb Shower', desc: 'Orbs are worth double.', icon: '◉' }
  ];

  /** Score at a point on a platform (world coords). First matching zone wins. */
  function zoneAt(pl, wx, wz) {
    const x = wx - pl.x, z = wz - pl.z;
    const d = Math.hypot(x, z);
    let a = Math.atan2(z, x); if (a < 0) a += Math.PI * 2;
    for (const zn of pl.zones) {
      if (zn.type === 'circle') {
        if (Math.hypot(x - zn.x, z - zn.z) <= zn.r) return zn.pts;
      } else if (zn.type === 'ring') {
        if (d >= zn.r0 && d <= zn.r1) return zn.pts;
      } else if (zn.type === 'sector') {
        if (d >= zn.r0 && d <= zn.r1) {
          let t = a - zn.a0; t = ((t % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          if (t <= zn.a1 - zn.a0) return zn.pts;
        }
      }
    }
    return 0;
  }

  /** Build the full, deterministic layout for one round. */
  function makeRound(index, seed) {
    const def = ROUNDS[index];
    const rnd = rng(seed * 7919 + index * 104729 + 17);
    const platforms = def.platforms.map(p => Object.assign({ top: DECK, hole: 0 }, p));
    const main = platforms.reduce((a, b) => (b.z < a.z ? b : a));

    const windDir = rnd() * Math.PI * 2;
    const windSpeed = def.wind * (0.6 + 0.4 * rnd());

    // ramp boost pads
    const pads = [22, 46, 70].map(s => ({ s, x: (rnd() * 2 - 1) * 4.2, w: 3.6 }));

    // orbs: a weaving line down the natural corridor, plus a wide, high arc
    const orbs = [];
    const zEnd = main.z + main.R + 60;
    const n1 = 9 + Math.floor(Math.abs(zEnd) / 160);
    const ph = rnd() * 6.28, amp = 26 + rnd() * 22;
    for (let i = 0; i < n1; i++) {
      const t = i / (n1 - 1);
      orbs.push({ x: Math.sin(t * Math.PI * 2.2 + ph) * amp + main.x * t, y: 132 - 86 * t + Math.sin(t * 9 + ph) * 6, z: -110 + (zEnd + 110) * t });
    }
    const side = rnd() < 0.5 ? -1 : 1;
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      orbs.push({ x: side * (70 + 45 * Math.sin(t * Math.PI)), y: 150 - 35 * t, z: -200 - 260 * t });
    }
    // a tight cluster right over the richest deck
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + ph;
      orbs.push({ x: main.x + Math.cos(a) * 9, y: 26, z: main.z + main.R * 0.6 + 30 + Math.sin(a) * 9 });
    }

    // ring gates: thread all three for a x2 landing multiplier
    const gates = [];
    const gSide = -side;
    for (let i = 0; i < 3; i++) {
      const t = (i + 1) / 4;
      gates.push({
        x: gSide * (38 + 22 * Math.sin(t * Math.PI)) + main.x * t,
        y: 112 - 62 * t,
        z: -130 + (zEnd + 130) * t * 0.92
      });
    }

    // hazards (only shown / active when the weather card calls for them)
    const mines = [];
    for (let i = 0; i < 9; i++) {
      const t = 0.12 + 0.8 * rnd();
      const m = { x: (rnd() * 2 - 1) * 70 + main.x * t, y: 124 - 84 * t + (rnd() * 2 - 1) * 14, z: -110 + (zEnd + 110) * t };
      let ok = true;
      for (const o of orbs.concat(gates)) if (Math.hypot(o.x - m.x, o.y - m.y, o.z - m.z) < 16) ok = false;
      if (ok) mines.push(m);
    }
    const thermals = [];
    for (let i = 0; i < 3; i++) {
      thermals.push({ x: (rnd() * 2 - 1) * 120, z: -180 - (Math.abs(main.z) - 260) * (i / 2.4 + rnd() * 0.15), r: 30, top: 230, lift: 8 });
    }

    return {
      index, name: def.name, blurb: def.blurb,
      platforms, main, pads, orbs, gates, mines, thermals,
      wind: { x: Math.sin(windDir) * windSpeed, y: 0, z: Math.cos(windDir) * windSpeed, speed: windSpeed, dir: windDir }
    };
  }

  root.SD = root.SD || {};
  root.SD.data = { ROUNDS, WEATHER, DECK, rng, zoneAt, makeRound };
})(typeof window !== 'undefined' ? window : globalThis);
