// Procedural audio: every sound effect and the whole score are synthesised with WebAudio.
const AudioSys = (() => {
  'use strict';
  let ctx = null, master, sfx, mus, rev, lp, noiseBuf;
  let musicEnabled = true, playing = false, timer = null, step = 0, nextT = 0;
  let cfg = { root: 38, bpm: 100, pat: 0 }, intensity = 0.1, targetInt = 0.1, slow = false, drone = null;

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.85;
    lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
    master.connect(lp); lp.connect(comp); comp.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
    mus = ctx.createGain(); mus.gain.value = 0.55; mus.connect(master);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // cavernous concrete atrium reverb
    const len = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    rev = ctx.createConvolver(); rev.buffer = ir;
    const rg = ctx.createGain(); rg.gain.value = 0.32; rev.connect(rg); rg.connect(master);
  }

  function out(pan, wet, dest) {
    const g = ctx.createGain();
    let node = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0)); g.connect(p); node = p; }
    node.connect(dest || sfx);
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; node.connect(w); w.connect(rev); }
    return g;
  }

  // filtered noise burst
  function noise(t, dur, o) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    src.playbackRate.value = o.rate || 1;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.8;
    f.frequency.setValueAtTime(o.f || 1200, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.vol || 1, t + (o.att || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(o.dest);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }
  function tone(t, dur, o) {
    const osc = ctx.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f2), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.vol || 1, t + (o.att || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); if (o.lp2) f.frequency.exponentialRampToValueAtTime(o.lp2, t + dur); osc.connect(f); node = f; }
    node.connect(g); g.connect(o.dest);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  const S = {
    shot_std(t, d) { noise(t, .13, { f: 3800, f2: 500, vol: .8, dest: d }); tone(t, .11, { f: 190, f2: 48, vol: .9, dest: d }); noise(t, .03, { type: 'highpass', f: 5000, vol: .35, dest: d }); },
    shot_ap(t, d) { noise(t, .22, { f: 2600, f2: 240, vol: 1, dest: d }); tone(t, .22, { f: 130, f2: 30, vol: 1.1, dest: d }); tone(t, .08, { type: 'square', f: 900, f2: 200, vol: .2, dest: d }); },
    shot_inc(t, d) { noise(t, .16, { f: 3000, f2: 400, vol: .8, dest: d }); tone(t, .12, { f: 170, f2: 50, vol: .8, dest: d }); noise(t + .02, .45, { type: 'bandpass', f: 700, f2: 2400, q: 1.5, vol: .35, dest: d }); },
    shot_hex(t, d) { tone(t, .2, { f: 110, f2: 34, vol: 1.2, dest: d }); noise(t, .16, { f: 1400, f2: 200, vol: .9, dest: d }); tone(t, .25, { type: 'sawtooth', f: 320, f2: 90, vol: .16, lp: 900, dest: d }); },
    shot_hot(t, d) { noise(t, .12, { f: 3000, f2: 600, vol: .7, dest: d }); tone(t, .5, { type: 'sawtooth', f: 500, f2: 1900, vol: .14, lp: 2600, dest: d }); tone(t, .1, { f: 160, f2: 50, vol: .8, dest: d }); },
    shot_stun(t, d) { tone(t, .22, { type: 'square', f: 1500, f2: 180, vol: .25, lp: 3200, dest: d }); noise(t, .08, { type: 'bandpass', f: 2600, q: 3, vol: .45, dest: d }); },
    eshot(t, d) { noise(t, .1, { f: 2600, f2: 500, vol: .7, dest: d }); tone(t, .08, { f: 230, f2: 70, vol: .5, dest: d }); },
    eshotgun(t, d) { noise(t, .26, { f: 1900, f2: 200, vol: 1, dest: d }); tone(t, .2, { f: 120, f2: 36, vol: .9, dest: d }); },
    minigun(t, d) { noise(t, .06, { f: 3200, f2: 800, vol: .65, dest: d }); tone(t, .05, { f: 260, f2: 90, vol: .5, dest: d }); },
    spinup(t, d) { tone(t, .8, { type: 'sawtooth', f: 60, f2: 520, vol: .22, lp: 1500, dest: d }); },
    explode(t, d) { noise(t, 1.3, { f: 1800, f2: 60, vol: 1.3, dest: d }); tone(t, .9, { f: 95, f2: 22, vol: 1.4, dest: d }); noise(t, .12, { type: 'highpass', f: 3000, vol: .5, dest: d }); },
    hit(t, d) { noise(t, .07, { type: 'bandpass', f: 900, q: 1.2, vol: .55, dest: d }); tone(t, .06, { f: 140, f2: 70, vol: .4, dest: d }); },
    armor(t, d) { tone(t, .12, { type: 'triangle', f: 2300 + Math.random() * 900, f2: 1500, vol: .28, dest: d }); noise(t, .04, { type: 'highpass', f: 4000, vol: .3, dest: d }); },
    ricochet(t, d) { noise(t, .05, { type: 'bandpass', f: 3000, q: 4, vol: .3, dest: d }); },
    hurt(t, d) { noise(t, .2, { f: 700, f2: 120, vol: .9, dest: d }); tone(t, .22, { f: 90, f2: 40, vol: .9, dest: d }); },
    die(t, d) { tone(t, 1.6, { type: 'sawtooth', f: 180, f2: 28, vol: .5, lp: 700, lp2: 80, dest: d }); noise(t, 1.2, { f: 500, f2: 50, vol: .6, dest: d }); },
    edie(t, d) { noise(t, .16, { type: 'bandpass', f: 500, f2: 200, q: 2, vol: .5, dest: d }); tone(t, .2, { type: 'sawtooth', f: 150 + Math.random() * 60, f2: 70, vol: .22, lp: 800, dest: d }); },
    pickup(t, d) { tone(t, .08, { type: 'square', f: 660, vol: .16, lp: 2500, dest: d }); tone(t + .07, .14, { type: 'square', f: 990, vol: .16, lp: 2500, dest: d }); },
    upgrade(t, d) { [0, 4, 7, 12].forEach((n, i) => tone(t + i * .08, .3, { type: 'triangle', f: mtof(64 + n), vol: .25, dest: d })); },
    reload(t, d) { noise(t, .04, { type: 'bandpass', f: 2200, q: 3, vol: .4, dest: d }); noise(t + .28, .05, { type: 'bandpass', f: 1500, q: 3, vol: .5, dest: d }); tone(t + .5, .06, { type: 'square', f: 1200, vol: .1, dest: d }); },
    empty(t, d) { noise(t, .03, { type: 'bandpass', f: 2800, q: 5, vol: .35, dest: d }); },
    mode(t, d) { tone(t, .05, { type: 'square', f: 1400, vol: .1, dest: d }); tone(t + .05, .07, { type: 'square', f: 1900, vol: .1, dest: d }); },
    step(t, d) { noise(t, .07, { f: 300 + Math.random() * 150, f2: 90, vol: .28, dest: d }); },
    jump(t, d) { noise(t, .1, { f: 500, f2: 100, vol: .3, dest: d }); },
    sense(t, d) { tone(t, 1.4, { f: 220, f2: 880, vol: .16, att: .5, dest: d }); tone(t, 1.4, { f: 331, f2: 1320, vol: .1, att: .6, dest: d }); noise(t, 1.2, { type: 'bandpass', f: 400, f2: 4000, q: 6, vol: .12, att: .6, dest: d }); },
    blast(t, d) { tone(t, .9, { f: 60, f2: 24, vol: 1.2, dest: d }); tone(t, .7, { type: 'sawtooth', f: 1400, f2: 90, vol: .2, lp: 3000, lp2: 200, dest: d }); noise(t, .6, { type: 'bandpass', f: 3000, f2: 200, q: 3, vol: .4, dest: d }); },
    slomo(t, d) { tone(t, 2.2, { type: 'sawtooth', f: 600, f2: 50, vol: .25, lp: 4000, lp2: 150, dest: d }); tone(t, 2.5, { f: 1760, f2: 440, vol: .08, att: .2, dest: d }); },
    radio(t, d) { noise(t, .05, { type: 'bandpass', f: 2400, q: 4, vol: .16, dest: d }); tone(t + .04, .04, { type: 'square', f: 1750, vol: .05, dest: d }); },
    alarm(t, d) { for (let i = 0; i < 4; i++) { tone(t + i * .7, .34, { type: 'sawtooth', f: 440, f2: 620, vol: .16, lp: 1800, dest: d }); tone(t + i * .7 + .35, .34, { type: 'sawtooth', f: 620, f2: 440, vol: .16, lp: 1800, dest: d }); } },
    shutter(t, d) { noise(t, 2.2, { f: 240, f2: 60, vol: 1, att: .3, dest: d }); tone(t + 2.1, .7, { f: 70, f2: 24, vol: 1.3, dest: d }); noise(t + 2.1, .5, { f: 900, f2: 100, vol: .8, dest: d }); },
    door(t, d) { tone(t, .5, { type: 'triangle', f: 660, vol: .2, dest: d }); tone(t + .25, .7, { type: 'triangle', f: 880, vol: .2, dest: d }); noise(t, .9, { f: 400, f2: 1200, vol: .15, att: .3, dest: d }); },
    checkpoint(t, d) { tone(t, .1, { type: 'square', f: 880, vol: .08, lp: 2000, dest: d }); tone(t + .1, .1, { type: 'square', f: 880, vol: .08, lp: 2000, dest: d }); tone(t + .2, .25, { type: 'square', f: 1320, vol: .08, lp: 2000, dest: d }); },
    ui(t, d) { tone(t, .05, { type: 'square', f: 500, vol: .1, lp: 1800, dest: d }); },
    stinger(t, d) { tone(t, 2.6, { type: 'sawtooth', f: 55, f2: 27, vol: .9, lp: 900, lp2: 70, dest: d }); tone(t, 2.2, { type: 'sawtooth', f: 58.3, f2: 29, vol: .7, lp: 700, lp2: 70, dest: d }); noise(t, 1.6, { f: 1500, f2: 60, vol: .7, dest: d }); },
    beep(t, d) { tone(t, .06, { type: 'square', f: 2100, vol: .12, dest: d }); },
    burn(t, d) { noise(t, .35, { type: 'bandpass', f: 900, f2: 2600, q: 1.2, vol: .22, dest: d }); },
    heal(t, d) { tone(t, .5, { f: 520, f2: 1040, vol: .2, att: .1, dest: d }); tone(t + .1, .5, { f: 780, f2: 1560, vol: .12, att: .1, dest: d }); }
  };

  function play(name, vol, pan, wet) {
    if (!ctx || !S[name]) return;
    const d = out(pan || 0, wet === undefined ? 0.35 : wet);
    d.gain.value = vol === undefined ? 1 : vol;
    S[name](ctx.currentTime + 0.001, d);
  }

  // ---------------- music ----------------
  const PATS = [
    [0, -1, 0, -1, 0, -1, 0, 0, 3, -1, 0, -1, 0, -1, -2, -1],
    [0, 0, -1, 0, -1, 0, 0, -1, 1, 1, -1, 0, -1, 0, -2, 0],
    [0, -1, 12, 0, -1, 0, 12, -1, 0, -1, 10, 0, 8, -1, 7, 0],
    [0, 0, 0, -1, 3, 3, 0, -1, 0, 0, 0, -1, 6, 5, 3, -1]
  ];
  function schedule() {
    if (!ctx || !playing) return;
    intensity += (targetInt - intensity) * 0.08;
    const spb = 60 / (cfg.bpm * (slow ? 0.5 : 1)) / 4;
    while (nextT < ctx.currentTime + 0.18) {
      const t = nextT, s = step % 16, I = intensity, pat = PATS[cfg.pat % PATS.length];
      if (musicEnabled) {
        const n = pat[s];
        if (n >= -2 && n !== -1 && (I > 0.3 || s % 4 === 0)) {
          const f = mtof(cfg.root + n), v = 0.1 + 0.2 * I;
          tone(t, spb * 1.6, { type: 'sawtooth', f, vol: v, lp: 300 + 1500 * I, lp2: 120, dest: mus });
          tone(t, spb * 1.6, { type: 'square', f: f / 2, vol: v * 0.7, lp: 400, lp2: 90, dest: mus });
        }
        if (I > 0.35 && (s === 0 || s === 8 || (I > 0.75 && (s === 6 || s === 11)))) {
          tone(t, 0.22, { f: 130, f2: 36, vol: 0.9 * Math.min(1, I + 0.2), dest: mus });
          noise(t, 0.03, { f: 2500, vol: 0.25, dest: mus });
        }
        if (I > 0.55 && (s === 4 || s === 12)) {
          noise(t, 0.2, { type: 'bandpass', f: 1700, q: 0.9, vol: 0.5 * I, dest: mus });
          tone(t, 0.1, { f: 210, f2: 120, vol: 0.25 * I, dest: mus });
        }
        if (I > 0.7 && s % 2 === 1) noise(t, 0.035, { type: 'highpass', f: 7500, vol: 0.12 * I, dest: mus });
        if (I > 0.85 && s === 14) tone(t, spb * 2, { type: 'sawtooth', f: mtof(cfg.root + 24 + 1), vol: 0.08, lp: 2400, dest: mus });
        if (step % 64 === 0 && I < 0.6) {
          const pn = cfg.root + 24 + [0, 1, 7, 8, 3][Math.floor(Math.random() * 5)];
          const g = ctx.createGain(); g.gain.value = 1; g.connect(mus); const w = ctx.createGain(); w.gain.value = 0.9; g.connect(w); w.connect(rev);
          tone(t, 5.5, { f: mtof(pn), vol: 0.05, att: 1.8, dest: g });
          tone(t, 5.5, { f: mtof(pn) * 1.004, vol: 0.04, att: 2.2, dest: g });
        }
      }
      nextT += spb; step++;
    }
  }
  function startDrone() {
    stopDrone();
    if (!ctx || !musicEnabled) return;
    const g = ctx.createGain(); g.gain.value = 0.0001; g.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 3);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 150; f.Q.value = 4;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 60; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    const oscs = [-7, 6, 0].map((det, i) => { const o = ctx.createOscillator(); o.type = i === 2 ? 'square' : 'sawtooth'; o.frequency.value = mtof(cfg.root - 12) * (i === 2 ? 0.5 : 1); o.detune.value = det; o.connect(f); o.start(); return o; });
    f.connect(g); g.connect(mus);
    drone = { g, oscs, lfo };
  }
  function stopDrone() {
    if (!drone) return;
    const d = drone; drone = null;
    try { d.g.gain.cancelScheduledValues(ctx.currentTime); d.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3); } catch (e) {}
    setTimeout(() => { d.oscs.forEach(o => { try { o.stop(); } catch (e) {} }); try { d.lfo.stop(); } catch (e) {} }, 1500);
  }
  function startMusic(c) {
    if (!ctx) return;
    cfg = Object.assign({ root: 38, bpm: 100, pat: 0 }, c || {});
    step = 0; nextT = ctx.currentTime + 0.1; playing = true;
    startDrone();
    if (!timer) timer = setInterval(schedule, 45);
  }
  function stopMusic() { playing = false; stopDrone(); }

  return {
    init, play, startMusic, stopMusic,
    setIntensity(v) { targetInt = Math.max(0.05, Math.min(1, v)); },
    setSlow(b) {
      slow = b; if (!ctx) return;
      lp.frequency.cancelScheduledValues(ctx.currentTime);
      lp.frequency.setTargetAtTime(b ? 650 : 20000, ctx.currentTime, b ? 0.25 : 0.4);
    },
    toggleMusic() { musicEnabled = !musicEnabled; if (musicEnabled && playing) startDrone(); else stopDrone(); return musicEnabled; },
    get musicEnabled() { return musicEnabled; },
    get ready() { return !!ctx; }
  };
})();
