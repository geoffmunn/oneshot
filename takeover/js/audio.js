/* Takeover — procedural audio (WebAudio). No samples; every sound is synthesised. */
(function () {
  'use strict';
  window.TK = window.TK || {};
  let ctx = null, master = null, sfxBus = null, musicBus = null, noise = null, muted = false;
  let seq = null, wantTrack = null, engine = null, siren = null, marchTimer = null;

  const midi = n => 440 * Math.pow(2, (n - 69) / 12);

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.85;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.4; musicBus.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (wantTrack) { const t = wantTrack; wantTrack = null; playTrack(t); }
  }

  function tone(freq, dur, o) {
    if (!ctx) return; o = o || {};
    const t0 = ctx.currentTime + (o.delay || 0), a = o.attack || 0.005, v = o.vol == null ? 0.15 : o.vol;
    const osc = ctx.createOscillator(); osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * o.slide), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + a);
    g.gain.setValueAtTime(v, Math.max(t0 + a, t0 + dur - (o.release || 0.03)));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(o.bus || sfxBus); osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  function hiss(dur, freq, vol, o) {
    if (!ctx) return; o = o || {};
    const t0 = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true; src.playbackRate.value = o.rate || 1;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(freq, t0); f.Q.value = o.q || 0.7;
    if (o.slide) f.frequency.exponentialRampToValueAtTime(Math.max(30, freq * o.slide), t0 + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(o.bus || sfxBus); src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.05);
  }

  /* ---- music: two original chiptune loops, step-sequenced with a lookahead ---- */
  const TRACKS = {
    menu: {
      bpm: 92, steps: 64,
      bass: [[0,38],[4,38],[8,45],[12,45],[16,34],[20,34],[24,41],[28,41],[32,31],[36,31],[40,38],[44,38],[48,33],[52,33],[56,40],[60,45]],
      lead: [[0,62,3],[4,65,3],[8,69,5],[14,67,2],[16,65,3],[20,62,3],[24,58,5],[30,60,2],[32,67,3],[36,65,3],[40,62,3],[44,58,3],[48,61,3],[52,64,3],[56,57,7]],
      pad: [[0,[50,53,57]],[16,[46,50,53]],[32,[43,46,50]],[48,[45,49,52]]],
      kick: [0, 16, 32, 48], snare: [8, 24, 40, 56], hat: []
    },
    battle: {
      bpm: 150, steps: 32,
      bass: [[0,40],[2,40],[4,40],[6,43],[8,40],[10,40],[12,47],[14,45],[16,38],[18,38],[20,38],[22,42],[24,38],[26,38],[28,45],[30,43]],
      lead: [[0,64,2],[3,67,2],[6,71,3],[12,69,2],[16,67,2],[19,64,2],[22,62,3],[28,64,4]],
      pad: [], kick: [0,4,8,12,16,20,24,28], snare: [4,12,20,28], hat: [0,2,4,6,8,10,12,14,16,18,20,22,24,26,28,30]
    }
  };

  function playStep(tr, s, delay, dur) {
    for (const e of tr.bass) if (e[0] === s) tone(midi(e[1]), dur * 3.2, { type: 'square', vol: 0.09, attack: 0.01, bus: musicBus, delay });
    for (const e of tr.lead) if (e[0] === s) tone(midi(e[1]), dur * e[2] * 0.9, { type: 'triangle', vol: 0.16, attack: 0.02, release: 0.05, bus: musicBus, delay });
    for (const e of tr.pad) if (e[0] === s) e[1].forEach(n => tone(midi(n), dur * 15, { type: 'sawtooth', vol: 0.02, attack: 0.5, release: 0.6, bus: musicBus, delay }));
    if (tr.kick.indexOf(s) >= 0) tone(110, 0.18, { type: 'sine', slide: 0.35, vol: 0.3, bus: musicBus, delay });
    if (tr.snare.indexOf(s) >= 0) hiss(0.12, 1800, 0.16, { type: 'highpass', bus: musicBus, delay });
    if (tr.hat.indexOf(s) >= 0) hiss(0.035, 7000, 0.05, { type: 'highpass', bus: musicBus, delay });
  }

  function stopSeq() {
    if (seq) { clearInterval(seq.timer); seq = null; }
  }

  function playTrack(name) {
    if (!ctx) { wantTrack = name; return; }
    stopSeq();
    if (!name || name === 'none' || !TRACKS[name]) return;
    const tr = TRACKS[name];
    seq = { tr, name, step: 0, next: ctx.currentTime + 0.08, dur: 60 / tr.bpm / 4 };
    seq.timer = setInterval(() => {
      if (!seq || ctx.state !== 'running') return;
      while (seq.next < ctx.currentTime + 0.18) {
        playStep(seq.tr, seq.step, Math.max(0, seq.next - ctx.currentTime), seq.dur);
        seq.step = (seq.step + 1) % seq.tr.steps; seq.next += seq.dur;
      }
    }, 50);
  }

  const api = {
    init,
    get muted() { return muted; },
    get state() { return ctx ? ctx.state : 'none'; },
    toggleMute() { muted = !muted; if (master) master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.05); return muted; },
    playTrack,
    duck(on) { if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.14 : 0.4, ctx.currentTime, 0.25); },

    /* UI */
    click() { tone(900, 0.05, { type: 'square', vol: 0.05 }); },
    select() { tone(660, 0.06, { type: 'square', vol: 0.07 }); tone(990, 0.1, { type: 'square', vol: 0.07, delay: 0.06 }); },
    back() { tone(520, 0.07, { type: 'square', vol: 0.06 }); tone(390, 0.12, { type: 'square', vol: 0.06, delay: 0.06 }); },
    tick() { tone(1700 + Math.random() * 400, 0.025, { type: 'square', vol: 0.035 }); },
    stamp() { tone(140, 0.12, { type: 'sine', slide: 0.5, vol: 0.4 }); hiss(0.08, 900, 0.3); },
    type() { this.tick(); },

    /* weapons */
    rifle(d) { d = d || 0; hiss(0.13, 2600, 0.28, { type: 'bandpass', slide: 0.25, q: 0.8, delay: d }); tone(230, 0.09, { type: 'sawtooth', slide: 0.4, vol: 0.09, delay: d }); },
    mg(n) { for (let i = 0; i < (n || 5); i++) this.rifle(i * 0.075); },
    cannon(d) { d = d || 0; tone(75, 0.5, { type: 'sine', slide: 0.35, vol: 0.5, delay: d }); hiss(0.5, 600, 0.5, { slide: 0.15, delay: d }); },
    explosion(d) { d = d || 0; hiss(1.2, 900, 0.85, { slide: 0.06, delay: d }); tone(48, 1.0, { type: 'triangle', slide: 0.3, vol: 0.5, delay: d }); },

    /* vehicles */
    engineStart() {
      if (!ctx || engine) return;
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 48;
      const l = ctx.createOscillator(); l.type = 'sine'; l.frequency.value = 9;
      const lg = ctx.createGain(); lg.gain.value = 10; l.connect(lg); lg.connect(o.frequency);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(f); f.connect(g); g.connect(sfxBus); o.start(); l.start();
      g.gain.setTargetAtTime(0.2, ctx.currentTime, 0.3); engine = { o, l, g };
    },
    engineStop() {
      if (!engine) return; const e = engine; engine = null;
      e.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      setTimeout(() => { try { e.o.stop(); e.l.stop(); } catch (err) { /* already stopped */ } }, 900);
    },
    sirenStart() {
      if (!ctx || siren) return;
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 650;
      const l = ctx.createOscillator(); l.type = 'triangle'; l.frequency.value = 0.8;
      const lg = ctx.createGain(); lg.gain.value = 180; l.connect(lg); lg.connect(o.frequency);
      const g = ctx.createGain(); g.gain.value = 0; o.connect(g); g.connect(sfxBus); o.start(); l.start();
      g.gain.setTargetAtTime(0.07, ctx.currentTime, 0.3); siren = { o, l, g };
    },
    sirenStop() {
      if (!siren) return; const s = siren; siren = null;
      s.g.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      setTimeout(() => { try { s.o.stop(); s.l.stop(); } catch (err) { /* already stopped */ } }, 1200);
    },

    /* drums */
    snare(d) { d = d || 0; hiss(0.11, 1800, 0.26, { type: 'highpass', delay: d }); tone(190, 0.08, { type: 'triangle', slide: 0.5, vol: 0.16, delay: d }); },
    kick(d) { tone(120, 0.2, { type: 'sine', slide: 0.3, vol: 0.42, delay: d || 0 }); },
    marchStart() {
      if (marchTimer || !ctx) return; let i = 0;
      marchTimer = setInterval(() => { const s = i % 8; if (s === 0 || s === 4) api.kick(); if (s % 2 === 1) api.snare(s === 7 ? 0.09 : 0); i++; }, 150);
    },
    marchStop() { clearInterval(marchTimer); marchTimer = null; },
    drumRoll(dur) { const n = Math.floor((dur || 1.5) / 0.06); for (let i = 0; i < n; i++) hiss(0.05, 1800, 0.08 + 0.2 * i / n, { type: 'highpass', delay: i * 0.06 }); },

    /* stings */
    static(dur) { hiss(dur || 0.5, 3000, 0.28, { type: 'highpass' }); },
    jingle() { [72, 76, 79, 84].forEach((n, i) => tone(midi(n), 0.18, { type: 'square', vol: 0.08, delay: i * 0.11 })); tone(midi(88), 0.5, { type: 'square', vol: 0.08, delay: 0.44 }); },
    flagUp() { [60, 64, 67, 72, 76, 79].forEach((n, i) => tone(midi(n), 0.22, { type: 'triangle', vol: 0.16, delay: i * 0.08 })); },
    cheer() { hiss(1.8, 1200, 0.28, { type: 'bandpass', q: 0.4 }); hiss(1.4, 2400, 0.1, { type: 'bandpass', q: 0.5, delay: 0.2 }); },
    fanfare() {
      [[0, 67], [0.18, 72], [0.36, 76], [0.54, 79], [0.9, 76], [1.08, 79], [1.4, 84]].forEach(([d, n]) => {
        tone(midi(n), d > 1.3 ? 1.6 : 0.22, { type: 'square', vol: 0.1, delay: d });
        tone(midi(n - 12), d > 1.3 ? 1.6 : 0.22, { type: 'triangle', vol: 0.14, delay: d });
      });
    },
    sting() { [[0, 64], [0.25, 60], [0.5, 57], [0.9, 52]].forEach(([d, n]) => tone(midi(n), d > 0.8 ? 1.8 : 0.28, { type: 'sawtooth', vol: 0.11, delay: d })); },
    shot() { hiss(0.2, 2500, 0.55, { type: 'bandpass', slide: 0.2 }); tone(200, 0.15, { type: 'sawtooth', slide: 0.3, vol: 0.22 }); hiss(0.8, 700, 0.22, { delay: 0.15, slide: 0.1 }); },
    fireworks() { for (let i = 0; i < 6; i++) { const d = 0.3 + i * 0.45 + Math.random() * 0.2; tone(900, 0.5, { type: 'sine', slide: 0.2, vol: 0.03, delay: d - 0.3 }); this.explosion(d); } }
  };
  TK.audio = api;
})();
