/* Sundart — procedural audio (WebAudio). No samples; everything is synthesised. */
(function () {
  'use strict';
  let ctx = null, master = null, musicBus = null, sfxBus = null, muted = false;
  let wind = null, rumble = null, skid = null, stallOsc = null;
  let musicTimer = null, musicStep = 0;

  function noiseBuffer(seconds) {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = w * 0.5 + last * 6; }
    return b;
  }
  function loopNoise(type, freq, q) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuffer(3); src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(sfxBus); src.start();
    return { f, g };
  }

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.5;
    // simple feedback delay gives the music some air
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.42;
    const fb = ctx.createGain(); fb.gain.value = 0.36;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    musicBus.connect(master); musicBus.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(master);
    wind = loopNoise('bandpass', 500, 0.7);
    rumble = loopNoise('lowpass', 140, 0.5);
    skid = loopNoise('bandpass', 1800, 1.6);
    stallOsc = ctx.createOscillator(); stallOsc.type = 'square'; stallOsc.frequency.value = 620;
    const sg = ctx.createGain(); sg.gain.value = 0; stallOsc.connect(sg); sg.connect(sfxBus); stallOsc.start(); stallOsc.g = sg;
    startMusic();
  }

  function tone(freq, dur, opts) {
    if (!ctx) return;
    opts = opts || {};
    const t0 = ctx.currentTime + (opts.delay || 0);
    const o = ctx.createOscillator(); o.type = opts.type || 'sine'; o.frequency.setValueAtTime(freq, t0);
    if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * opts.slide), t0 + dur);
    const g = ctx.createGain(); const v = opts.vol === undefined ? 0.2 : opts.vol;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + (opts.attack || 0.008)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(opts.bus || sfxBus); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function noiseHit(dur, freq, vol, type, slide) {
    if (!ctx) return;
    const t0 = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = noiseBuffer(Math.max(0.2, dur));
    const f = ctx.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.setValueAtTime(freq, t0);
    if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t0 + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(sfxBus); src.start(t0); src.stop(t0 + dur + 0.05);
  }

  /* ---- gentle generative score: slow pad chords with a pentatonic arpeggio ---- */
  const CHORDS = [[57, 64, 69, 72], [53, 60, 65, 69], [60, 64, 67, 72], [55, 62, 67, 71]];
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  function startMusic() {
    if (musicTimer) return;
    const beat = 0.36;
    musicTimer = setInterval(() => {
      if (!ctx || ctx.state !== 'running') return;
      const bar = Math.floor(musicStep / 16) % CHORDS.length, ch = CHORDS[bar], s = musicStep % 16;
      if (s === 0) {
        ch.forEach((n, i) => { tone(midi(n - 12), beat * 16.5, { type: 'triangle', vol: 0.05, attack: 1.4, bus: musicBus, delay: i * 0.02 }); });
        tone(midi(ch[0] - 24), beat * 15, { type: 'sine', vol: 0.11, attack: 0.5, bus: musicBus });
      }
      const pat = [0, 2, 1, 3, 2, 1, 3, 2, 0, 3, 1, 2, 3, 1, 2, 0];
      if (s % 2 === 0 || (bar % 2 === 1 && s % 4 === 3)) {
        const n = ch[pat[s]] + (s % 8 === 6 ? 12 : 0);
        tone(midi(n + 12), beat * 2.2, { type: 'sine', vol: 0.045, attack: 0.01, bus: musicBus });
      }
      musicStep++;
    }, beat * 1000);
  }

  const api = {
    init,
    toggleMute() { muted = !muted; if (master) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.05); return muted; },
    get muted() { return muted; },
    /** continuous layers, called every frame */
    flight(speed, onRamp, skidding, stalled) {
      if (!ctx) return;
      const t = ctx.currentTime, k = Math.min(1, speed / 60);
      wind.g.gain.setTargetAtTime(onRamp ? 0.05 + k * 0.1 : 0.03 + k * k * 0.5, t, 0.1);
      wind.f.frequency.setTargetAtTime(300 + k * 1500, t, 0.1);
      rumble.g.gain.setTargetAtTime(onRamp ? 0.25 + k * 0.7 : 0, t, 0.06);
      rumble.f.frequency.setTargetAtTime(90 + k * 260, t, 0.1);
      skid.g.gain.setTargetAtTime(skidding ? Math.min(0.35, 0.05 + speed * 0.014) : 0, t, 0.04);
      skid.f.frequency.setTargetAtTime(900 + speed * 60, t, 0.05);
      const beep = stalled && (Math.floor(t * 7) % 2 === 0);
      stallOsc.g.gain.setTargetAtTime(beep ? 0.05 : 0, t, 0.01);
    },
    quiet() { if (ctx) this.flight(0, false, false, false); },
    launch() { noiseHit(0.9, 2400, 0.4, 'bandpass', 0.2); tone(180, 0.5, { type: 'sawtooth', slide: 3, vol: 0.08 }); },
    boost() { tone(520, 0.22, { type: 'sawtooth', slide: 2.4, vol: 0.12 }); tone(1040, 0.3, { type: 'sine', slide: 1.6, vol: 0.1, delay: 0.04 }); noiseHit(0.3, 3000, 0.2, 'highpass'); },
    open() { noiseHit(0.45, 600, 0.45, 'bandpass', 5); tone(330, 0.25, { type: 'triangle', slide: 1.5, vol: 0.12 }); },
    close() { noiseHit(0.3, 2600, 0.4, 'bandpass', 0.2); tone(280, 0.2, { type: 'triangle', slide: 0.5, vol: 0.14 }); },
    orb(n) { const f = 660 * Math.pow(2, (Math.min(n, 12) * 2) / 12); tone(f, 0.28, { vol: 0.16 }); tone(f * 1.5, 0.4, { vol: 0.09, delay: 0.05 }); },
    gate(n) { [0, 4, 7].forEach((s, i) => tone(midi(72 + s + n * 2), 0.5, { type: 'triangle', vol: 0.13, delay: i * 0.06 })); },
    gatesAll() { [0, 4, 7, 12, 16].forEach((s, i) => tone(midi(76 + s), 0.6, { type: 'triangle', vol: 0.14, delay: i * 0.07 })); },
    bounce(strength) { const v = Math.min(0.7, 0.12 + strength * 0.03); noiseHit(0.25, 320, v, 'lowpass', 0.4); tone(90, 0.22, { type: 'sine', slide: 0.5, vol: v * 0.8 }); },
    splash() { noiseHit(1.3, 1800, 0.6, 'lowpass', 0.15); noiseHit(0.5, 5000, 0.25, 'highpass'); },
    mine() { noiseHit(0.9, 900, 0.8, 'lowpass', 0.1); tone(70, 0.6, { type: 'sawtooth', slide: 0.4, vol: 0.3 }); },
    tick() { tone(1500, 0.04, { type: 'square', vol: 0.05 }); },
    select() { tone(700, 0.09, { type: 'triangle', vol: 0.12 }); tone(1050, 0.14, { type: 'triangle', vol: 0.1, delay: 0.06 }); },
    score(pts) {
      if (pts <= 0) { tone(220, 0.5, { type: 'sawtooth', slide: 0.5, vol: 0.1 }); return; }
      const n = pts >= 500 ? 6 : pts >= 200 ? 5 : pts >= 80 ? 4 : 3;
      const scale = [0, 4, 7, 12, 16, 19];
      for (let i = 0; i < n; i++) tone(midi(67 + scale[i]), 0.5, { type: 'triangle', vol: 0.15, delay: i * 0.09 });
    },
    fanfare() { [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => tone(midi(64 + s), i === 6 ? 1.4 : 0.35, { type: 'triangle', vol: 0.16, delay: i * 0.16 })); }
  };
  SD.audio = api;
})();
