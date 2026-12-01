/* Sundart — main game: loop, state machine, camera, HUD, scoring. */
(function () {
  'use strict';
  const T = window.THREE, P = SD.physics, D = SD.data, W = SD.world, FX = SD.fx, A = SD.audio;
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const DEG = Math.PI / 180;
  const H = 1 / 120;                         // fixed physics step
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));

  const PILOTS = [
    { name: 'Kestrel', color: '#ff5a36' },
    { name: 'Heron', color: '#2aa9ff' },
    { name: 'Oriole', color: '#ffc02e' },
    { name: 'Swift', color: '#9a63ff' }
  ];

  /* ------------------------------------------------------------ renderer */
  const canvas = $('view');
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is not available in this browser.');
  } catch (e) {
    $('title').classList.add('hidden'); $('fatal').classList.remove('hidden'); $('fatalMsg').textContent = String(e.message || e);
    return;
  }
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);   // MSAA covers the rest; keeps frame times low on retina panels
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.outputColorSpace = T.SRGBColorSpace;

  const scene = new T.Scene();
  scene.fog = new T.FogExp2(W.FOG_COLOR.getHex(), 0.00022);
  const camera = new T.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.6, 30000);

  const sky = W.makeSky(); scene.add(sky);
  const ocean = W.makeOcean(); scene.add(ocean);
  const launch = W.makeLaunch(); scene.add(launch.group);
  const scenery = W.makeScenery(); scene.add(scenery.group);
  scene.add(W.makeClouds());

  const hemi = new T.HemisphereLight(0xbcd8ff, 0x1c3a44, 0.45); scene.add(hemi);
  const sun = new T.DirectionalLight(0xffeedd, 3.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 520;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
  scene.add(sun); scene.add(sun.target);

  // image-based lighting from the sky itself
  (function () {
    const pm = new T.PMREMGenerator(renderer), es = new T.Scene(), s2 = W.makeSky();
    s2.material.uniforms.uDisc.value = 0.12; s2.scale.setScalar(100); es.add(s2);
    scene.environment = pm.fromScene(es, 0, 1, 1000).texture;
    pm.dispose(); s2.geometry.dispose(); s2.material.dispose();
  })();

  const craft = W.makeCraft(PILOTS[0].color); scene.add(craft.root);
  const particles = FX.makeParticles(1600, false); scene.add(particles.points);
  const sparks = FX.makeParticles(1600, true); scene.add(sparks.points);
  const ribbons = [FX.makeRibbon(80, PILOTS[0].color), FX.makeRibbon(80, PILOTS[0].color)];
  ribbons.forEach(r => scene.add(r.mesh));
  const streaks = FX.makeStreaks(170); scene.add(streaks.lines);
  const reticle = FX.makeReticle(); scene.add(reticle);
  const splashRings = FX.makeSplashRings(4); scene.add(splashRings.group);

  // post-processing: MSAA HDR target -> bloom -> tone map
  const size = new T.Vector2();
  renderer.getDrawingBufferSize(size);
  const composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(size.x, size.y, { type: T.HalfFloatType, samples: 4 }));
  composer.addPass(new T.RenderPass(scene, camera));
  const bloom = new T.UnrealBloomPass(new T.Vector2(size.x, size.y), 0.28, 0.6, 1.0);
  composer.addPass(bloom);
  composer.addPass(new T.OutputPass());

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(pixelRatio); renderer.setSize(w, h);
    composer.setPixelRatio(pixelRatio); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  /* ------------------------------------------------------------ game state */
  const G = {
    mode: 'title', paused: false, freeze: false, time: 0,
    players: [], nPlayers: 1, roundIdx: 0, turn: 0, seed: (Math.random() * 1e9) | 0,
    round: null, weather: D.WEATHER[0], env: null, decks: null, pickups: null,
    st: P.createState(), acc: 0,
    flight: { orbs: 0, gates: 0, mult: 1 },
    timer: 0, phaseTime: 0, lastPhase: '', invert: false,
    reel: null, introT: 0
  };
  const prev = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  const cur = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };   // interpolated render state
  const input = { pitch: 0, roll: 0, action: false, brake: false };
  const events = [];

  /* ------------------------------------------------------------ input */
  const keys = Object.create(null);
  let actionEdge = false, padAction = false;
  window.addEventListener('keydown', e => {
    if (e.repeat) { if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); return; }
    keys[e.code] = true;
    A.init();
    if (e.code === 'Space' || e.code === 'Enter') { actionEdge = true; e.preventDefault(); }
    if (e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'KeyM') A.toggleMute();
    if (e.code === 'KeyI') { G.invert = !G.invert; banner('', G.invert ? 'Pitch inverted' : 'Pitch normal', G.invert ? '↑ climbs · ↓ dives' : '↑ dives · ↓ climbs', 1.4, true); }
    if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
    if (e.code === 'KeyR' && G.paused) { togglePause(); toTitle(); }
    if (G.mode === 'title' && /^Digit[1-4]$/.test(e.code)) pickPlayers(+e.code.slice(5));
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  canvas.addEventListener('pointerdown', () => A.init());

  let rawPitch = 0, rawRoll = 0, holdAction = false;
  function pollInput(dt) {
    let p = 0, r = 0;
    if (keys.ArrowUp || keys.KeyW) p -= 1;
    if (keys.ArrowDown || keys.KeyS) p += 1;
    if (keys.ArrowLeft || keys.KeyA) r -= 1;
    if (keys.ArrowRight || keys.KeyD) r += 1;
    holdAction = !!(keys.Space || keys.Enter);
    const gp = navigator.getGamepads ? navigator.getGamepads()[0] : null;
    if (gp) {
      const dz = v => (Math.abs(v) < 0.14 ? 0 : v);
      p += dz(gp.axes[1] || 0); r += dz(gp.axes[0] || 0);
      const b = !!(gp.buttons[0] && gp.buttons[0].pressed);
      if (b && !padAction) { actionEdge = true; A.init(); }
      padAction = b; holdAction = holdAction || b;
    }
    if (G.invert) p = -p;
    rawPitch = clamp(p, -1, 1); rawRoll = clamp(r, -1, 1);
    // ease digital keys into analogue-feeling deflection
    input.pitch = damp(input.pitch, rawPitch, 11, dt);
    input.roll = damp(input.roll, rawRoll, 11, dt);
    input.brake = holdAction;
  }

  /* ------------------------------------------------------------ UI helpers */
  const ui = {
    hud: $('hud'), prompt: $('prompt'), stall: $('stall'), alt: $('alt'), spd: $('spd'), dist: $('dist'),
    windArrow: $('windArrow'), windSpeed: $('windSpeed'), weatherChip: $('weatherChip'),
    roundLabel: $('roundLabel'), turnLabel: $('turnLabel'), scoreboard: $('scoreboard'),
    orbCount: $('orbCount'), gatePips: $('gatePips').children, multLabel: $('multLabel'), brakeFill: $('brakeFill'),
    banner: $('banner')
  };
  const show = (id, on) => $(id).classList.toggle('hidden', !on);
  let bannerTimer = 0;
  function banner(kicker, title, sub, seconds, small) {
    $('bannerKicker').textContent = kicker; $('bannerTitle').textContent = title; $('bannerSub').textContent = sub || '';
    $('bannerTitle').style.fontSize = small ? '40px' : '';
    ui.banner.classList.remove('hidden');
    ui.banner.style.animation = 'none'; void ui.banner.offsetWidth; ui.banner.style.animation = '';
    bannerTimer = seconds;
  }
  let lastPrompt = null;
  function setPrompt(html) { if (html !== lastPrompt) { ui.prompt.innerHTML = html; lastPrompt = html; } }
  function renderScoreboard() {
    ui.scoreboard.innerHTML = G.players.map((p, i) =>
      `<div class="sb-row${i === G.turn ? ' cur' : ''}"><span class="dot" style="background:${p.color};color:${p.color}"></span><span class="nm">${p.name}</span><span class="sc">${p.total}</span></div>`).join('');
  }
  function bestScore() { try { return +(localStorage.getItem('sundart.best') || 0); } catch (e) { return 0; } }
  function saveBest(v) { try { if (v > bestScore()) { localStorage.setItem('sundart.best', String(v)); return true; } } catch (e) { /* storage unavailable */ } return false; }

  function pickPlayers(n) {
    G.nPlayers = n;
    document.querySelectorAll('#playerPick button').forEach(b => b.classList.toggle('sel', +b.dataset.n === n));
    A.tick();
  }
  document.querySelectorAll('#playerPick button').forEach(b => b.addEventListener('click', () => { A.init(); pickPlayers(+b.dataset.n); }));
  $('startBtn').addEventListener('click', () => { A.init(); startGame(); });
  $('againBtn').addEventListener('click', () => { A.init(); toTitle(); });

  function togglePause() {
    if (G.mode === 'title' || G.mode === 'final') return;
    G.paused = !G.paused; show('pause', G.paused);
    if (G.paused) A.quiet();
  }

  /* ------------------------------------------------------------ round / turn setup */
  function setIslands() {
    const u = ocean.material.uniforms, list = u.uIsl.value;
    let n = 0;
    for (const pl of G.round.platforms) { if (n < W.MAX_ISL) list[n++].set(pl.x, pl.z, pl.R + 0.6, pl.hole ? pl.hole - 0.6 : 0); }
    if (n < W.MAX_ISL) list[n++].set(launch.rockPos.x, launch.rockPos.z, 50, 0);
    const sp = scenery.spots.slice().sort((a, b) => Math.hypot(a[0], a[1] + 500) - Math.hypot(b[0], b[1] + 500));
    for (const s of sp) { if (n < W.MAX_ISL) list[n++].set(s[0], s[1], s[2] * 0.78, 0); }
    u.uIslCount.value = n;
  }

  function buildRound(idx) {
    if (G.decks) { scene.remove(G.decks.group); G.decks.dispose(); }
    G.round = D.makeRound(idx, G.seed);
    G.decks = W.makeDecks(G.round); scene.add(G.decks.group);
    launch.setPads(G.round.pads);
    setIslands();
  }

  function applyWeather(w) {
    G.weather = w;
    if (G.pickups) { scene.remove(G.pickups.group); G.pickups.dispose(); }
    G.pickups = FX.makePickups(G.round, w.id); scene.add(G.pickups.group);
    const rw = G.round.wind;
    const k = w.id === 'calm' ? 0 : w.id === 'gusts' ? 1.35 : 1;
    G.env = {
      wind: { x: rw.x * k, y: 0, z: rw.z * k }, gusts: w.id === 'gusts',
      thermals: w.id === 'thermals' ? G.round.thermals : null,
      platforms: G.round.platforms, pads: G.round.pads
    };
    const fog = w.id === 'fog';
    scene.fog.density = fog ? 0.0018 : 0.00022;
    ocean.material.uniforms.uFogDensity.value = scene.fog.density;
    sky.material.uniforms.uHaze.value = fog ? 0.85 : 0; ocean.material.uniforms.uHaze.value = fog ? 0.85 : 0;
    ui.weatherChip.textContent = w.id === 'clear' ? '' : `${w.icon}  ${w.name}`;
  }

  function startGame() {
    G.players = PILOTS.slice(0, G.nPlayers).map(p => ({ name: p.name, color: p.color, total: 0, scores: [] }));
    G.seed = (Math.random() * 1e9) | 0;
    G.roundIdx = 0; G.turn = 0;
    show('title', false); show('final', false);
    A.select();
    startRound(0);
  }

  function toTitle() {
    G.mode = 'title';
    show('title', true); show('final', false); show('result', false); show('weather', false);
    ui.hud.classList.add('hidden'); ui.banner.classList.add('hidden');
    buildRound(0); applyWeather(D.WEATHER[0]);
    resetCraft(PILOTS[0].color);
    const b = bestScore(); $('bestLine').textContent = b ? `Best solo run: ${b} pts` : '';
    camSnap = true;
  }

  function startRound(idx) {
    G.roundIdx = idx; G.turn = 0;
    buildRound(idx); applyWeather(D.WEATHER[0]);
    resetCraft(G.players[0].color);
    ui.hud.classList.add('hidden');
    // weather draw
    G.mode = 'weather';
    $('weatherKicker').textContent = `Round ${idx + 1} of ${D.ROUNDS.length} · ${G.round.name}`;
    $('weatherHint').innerHTML = 'Press <kbd>Space</kbd> to stop the draw';
    const reel = $('reel');
    reel.innerHTML = D.WEATHER.map(w => `<div class="card"><div class="ic">${w.icon}</div><div class="nm">${w.name}</div><div class="ds">${w.desc}</div></div>`).join('');
    G.reel = { idx: (Math.random() * D.WEATHER.length) | 0, t: 0, interval: 0.085, left: -1, done: false, wait: 0, age: 0 };
    show('weather', true);
    camSnap = true;
  }

  function reelUpdate(dt) {
    const R = G.reel, cards = $('reel').children;
    R.age += dt;
    if (R.done) {
      R.wait -= dt;
      if (R.wait <= 0) { show('weather', false); applyWeather(D.WEATHER[R.idx]); beginIntro(); }
      return;
    }
    if (R.left < 0 && (actionEdge || R.age > 7 || params.has('w'))) { R.left = 5 + ((Math.random() * D.WEATHER.length) | 0); actionEdge = false; }
    R.t += dt;
    if (R.t >= R.interval) {
      R.t = 0;
      R.idx = (R.idx + 1) % D.WEATHER.length;
      A.tick();
      if (R.left > 0) { R.left--; R.interval *= 1.28; }
      if (R.left === 0) {
        if (params.has('w')) { const f = D.WEATHER.findIndex(w => w.id === params.get('w')); if (f >= 0) R.idx = f; }
        R.done = true; R.wait = 1.5; A.select();
        $('weatherHint').textContent = D.WEATHER[R.idx].desc;
      }
    }
    for (let i = 0; i < cards.length; i++) {
      cards[i].className = 'card' + (R.done ? (i === R.idx ? ' chosen' : ' dim') : (i === R.idx ? ' lit' : ''));
    }
  }

  function beginIntro() {
    G.mode = 'intro'; G.introT = 0;
    const w = G.round.wind, calm = G.weather.id === 'calm';
    banner(`Round ${G.roundIdx + 1}`, G.round.name, G.round.blurb + (calm ? '' : `  ·  Wind ${w.speed.toFixed(1)} m/s`), 5.2);
    setPrompt('');
  }

  function resetCraft(color) {
    G.st = P.createState();
    G.acc = 0;
    snapshot(prev); snapshot(cur);
    craft.setColor(color); craft.root.visible = true; craft.setFold(1);
    ribbons.forEach(r => { r.reset(); r.setColor(color); });
    G.flight = { orbs: 0, gates: 0, mult: 1 };
    if (G.pickups) G.pickups.reset();
    launch.pads.forEach(m => { m.material.opacity = 0.95; });
    reticle.visible = false;
    G.lastPhase = ''; G.phaseTime = 0;
    sinkT = 0;
  }

  function startTurn() {
    const p = G.players[G.turn];
    resetCraft(p.color);
    G.mode = 'ready';
    ui.hud.classList.remove('hidden');
    ui.roundLabel.textContent = `Round ${G.roundIdx + 1} / ${D.ROUNDS.length} · ${G.round.name}`;
    ui.turnLabel.textContent = p.name; ui.turnLabel.style.color = p.color;
    renderScoreboard();
    camSnap = true;
  }

  function snapshot(o) {
    const s = G.st;
    o.x = s.p.x; o.y = s.p.y; o.z = s.p.z; o.yaw = s.yaw; o.pitch = s.pitch; o.roll = s.roll;
  }

  /* ------------------------------------------------------------ flight step + pickups */
  const tmpV = new T.Vector3();
  function checkPickups() {
    const s = G.st, pk = G.pickups;
    if (s.phase === 'ramp' || s.phase === 'done') return;
    for (let i = 0; i < pk.orbs.length; i++) {
      const o = pk.orbs[i]; if (o.taken) continue;
      const p = o.g.position;
      const dx = p.x - s.p.x, dy = p.y - s.p.y, dz = p.z - s.p.z;
      if (dx * dx + dy * dy + dz * dz < 36) {
        pk.takeOrb(i); G.flight.orbs++;
        s.charge = Math.min(P.CFG.maxCharge, s.charge + 1);
        A.orb(G.flight.orbs);
        sparks.burst(18, { x: p.x, y: p.y, z: p.z, vx: s.v.x * 0.6, vy: s.v.y * 0.6, vz: s.v.z * 0.6, r: 1.6, g: 0.9, b: 0.2, size: 0.3, life: 0.6, gravity: 0, drag: 2.5 }, { speed: 9, up: 0.5 });
      }
    }
    for (let i = 0; i < pk.gates.length; i++) {
      const g = pk.gates[i]; if (g.taken) continue;
      const p = g.m.position;
      const dx = p.x - s.p.x, dy = p.y - s.p.y, dz = p.z - s.p.z;
      if (dx * dx + dy * dy + dz * dz < 72) {
        pk.takeGate(i); G.flight.gates++;
        if (G.flight.gates === pk.gates.length) { G.flight.mult = 2; A.gatesAll(); banner('', 'Landing ×2', 'All three gates threaded', 1.6, true); }
        else A.gate(G.flight.gates);
        sparks.burst(40, { x: p.x, y: p.y, z: p.z, vx: s.v.x * 0.5, vy: s.v.y * 0.5, vz: s.v.z * 0.5, r: 0.25, g: 1.4, b: 1.6, size: 0.32, life: 0.8, gravity: 0, drag: 2 }, { speed: 14, up: 0.5 });
      }
    }
    for (let i = 0; i < pk.mines.length; i++) {
      const m = pk.mines[i]; if (!m.alive) continue;
      const p = m.g.position;
      const dx = p.x - s.p.x, dy = p.y - s.p.y, dz = p.z - s.p.z;
      if (dx * dx + dy * dy + dz * dz < 30) {
        pk.killMine(i);
        if (s.phase === 'glide') P.closeWings(s, events, true);
        s.canOpen = false;
        s.v.x *= 0.45; s.v.z *= 0.45; s.v.y = Math.min(s.v.y, 0) * 0.5;
        s.spin = 7;
        A.mine(); shake = 1.6;
        sparks.burst(90, { x: p.x, y: p.y, z: p.z, r: 1.8, g: 0.6, b: 0.12, size: 0.7, life: 0.9, gravity: 3, drag: 1.5 }, { speed: 26, up: 0.5 });
        particles.burst(30, { x: p.x, y: p.y, z: p.z, r: 0.08, g: 0.08, b: 0.09, size: 4, life: 1.8, gravity: -1.5, drag: 1.8, alpha: 0.6 }, { speed: 9, up: 0.4 });
        banner('', 'Wings folded!', 'Storm mine', 1.4, true);
      }
    }
  }

  function handleEvents() {
    const s = G.st;
    for (const e of events) {
      switch (e.type) {
        case 'boost':
          A.boost(); fovKick = 9; launch.pads[e.index].material.opacity = 0.25;
          sparks.burst(26, { x: s.p.x, y: s.p.y - 0.5, z: s.p.z, vx: 0, vy: s.v.y * 0.4, vz: s.v.z * 0.4, r: 0.3, g: 1.6, b: 1.8, size: 0.14, life: 0.45, gravity: 0, drag: 2 }, { speed: 7, up: 0.5 });
          break;
        case 'launch': A.launch(); break;
        case 'open': A.open(); ribbons.forEach(r => r.reset()); break;
        case 'close': A.close(); break;
        case 'bounce': {
          const k = clamp(e.strength / 18, 0.2, 1);
          A.bounce(e.strength); shake = Math.max(shake, k * 1.2);
          sparks.burst(10 + (k * 34) | 0, { x: e.x, y: e.y + 0.15, z: e.z, vx: s.v.x * 0.4, vz: s.v.z * 0.4, r: 1.8, g: 1.0, b: 0.3, size: 0.16, life: 0.55, gravity: 14 }, { speed: 5 + k * 9, up: 0.7 });
          particles.burst(8 + (k * 10) | 0, { x: e.x, y: e.y + 0.3, z: e.z, vx: s.v.x * 0.25, vz: s.v.z * 0.25, r: 0.85, g: 0.85, b: 0.82, size: 2.2, life: 1.0, gravity: -0.6, drag: 2.2, alpha: 0.3 }, { speed: 5, up: 0.2, radius: 1.5 });
          break;
        }
        case 'splash':
          A.splash(); shake = Math.max(shake, 0.7);
          particles.burst(170, { x: e.x, y: 0.4, z: e.z, vx: s.v.x * 0.2, vz: s.v.z * 0.2, r: 0.88, g: 0.96, b: 1.0, size: 1.0, life: 1.5, gravity: 15, alpha: 0.9 }, { speed: 9 + Math.min(14, e.speed * 0.35), up: 1.25, radius: 2.5 });
          particles.burst(40, { x: e.x, y: 0.6, z: e.z, r: 1, g: 1, b: 1, size: 4.5, life: 1.3, gravity: 1, drag: 2.5, alpha: 0.4 }, { speed: 7, up: 0.3, radius: 3 });
          splashRings.spawn(e.x, e.z, 0); splashRings.spawn(e.x, e.z, 0.35); splashRings.spawn(e.x, e.z, 0.75);
          break;
        case 'stop': break;
      }
    }
    events.length = 0;
  }

  function finishFlight() {
    const s = G.st, f = G.flight, p = G.players[G.turn];
    const res = { landed: false, zone: 0, land: 0, orbPts: 0, total: 0 };
    if (s.result && s.result.landed) {
      res.landed = true;
      res.zone = D.zoneAt(G.round.platforms[s.result.platform], s.result.x, s.result.z);
      res.land = Math.round(res.zone * f.mult * (G.weather.id === 'golden' ? 1.5 : 1));
      res.orbPts = f.orbs * (G.weather.id === 'shower' ? 20 : 10);
      res.total = res.land + res.orbPts;
    }
    p.scores.push(res.total); p.total += res.total;
    G.lastResult = res;
    G.mode = 'settle'; G.timer = res.landed ? 1.2 : 2.0;
    setPrompt('');
  }

  function showResult() {
    const r = G.lastResult, f = G.flight;
    const verdict = !r.landed ? 'Splashdown' : r.zone >= 500 ? 'Bullseye!' : r.zone >= 250 ? 'Superb landing' : r.zone >= 100 ? 'Sweet landing' : r.zone > 0 ? 'On the deck' : 'Off the paint';
    $('resVerdict').textContent = verdict;
    const lines = [];
    if (r.landed) {
      lines.push(`<div><span>Landing zone</span><b>${r.zone}</b></div>`);
      if (f.mult > 1) lines.push(`<div><span>Ring gates</span><b>×${f.mult}</b></div>`);
      if (G.weather.id === 'golden') lines.push('<div><span>Golden Hour</span><b>×1.5</b></div>');
      lines.push(`<div><span>Orbs × ${f.orbs}</span><b>+${r.orbPts}</b></div>`);
    } else {
      lines.push('<div><span>Missed the deck</span><b>no score</b></div>');
      if (f.orbs) lines.push(`<div><span>${f.orbs} orbs lost to the sea</span><b>0</b></div>`);
    }
    $('resLines').innerHTML = lines.join('');
    $('resTotal').textContent = r.total;
    show('result', true);
    renderScoreboard();
    A.score(r.landed ? r.zone * f.mult + r.orbPts : 0);
    G.mode = 'result';
  }

  function nextTurn() {
    show('result', false);
    G.turn++;
    if (G.turn >= G.nPlayers) {
      if (G.roundIdx + 1 >= D.ROUNDS.length) return showFinal();
      return startRound(G.roundIdx + 1);
    }
    startTurn();
  }

  function showFinal() {
    G.mode = 'final';
    ui.hud.classList.add('hidden');
    const order = G.players.slice().sort((a, b) => b.total - a.total);
    const tie = order.length > 1 && order[0].total === order[1].total;
    $('finalWinner').innerHTML = G.nPlayers === 1 ? `${order[0].total} points` : tie ? 'A dead heat!' : `<span style="color:${order[0].color}">${order[0].name}</span> takes it`;
    const head = '<tr><th>Pilot</th>' + D.ROUNDS.map((r, i) => `<th>R${i + 1}</th>`).join('') + '<th>Total</th></tr>';
    $('finalTable').innerHTML = head + order.map(p => `<tr><td><span class="dot" style="background:${p.color}"></span>${p.name}</td>${p.scores.map(s => `<td>${s}</td>`).join('')}<td class="tot">${p.total}</td></tr>`).join('');
    let msg = '';
    if (G.nPlayers === 1) { const was = bestScore(); msg = saveBest(order[0].total) ? 'New personal best!' : `Personal best: ${was}`; }
    $('finalBest').textContent = msg;
    show('final', true);
    A.fanfare(); A.quiet();
    camSnap = false;
  }

  /* ------------------------------------------------------------ debug autopilot (?auto / ?shot) */
  const auto = params.has('auto') || params.has('shot');
  const autoPred = { x: 0, y: 0, z: 0, platform: -1 };
  function autopilot() {
    const s = G.st, ai = { pitch: 0, roll: 0, action: false, brake: true };
    if (s.phase === 'ramp') { const pd = G.round.pads.find(p => p.s > s.s); if (pd) ai.roll = clamp((pd.x - s.rx) * 0.8, -1, 1); }
    if (s.phase === 'air' && s.canOpen && G.phaseTime > 0.45) ai.action = true;
    if (s.phase === 'glide') {
      const tg = G.round.platforms[0];
      const want = Math.atan2(-(tg.x - s.p.x), -(tg.z - s.p.z));
      let d = want - s.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      ai.roll = clamp(-d * 2.5, -1, 1);
      const dist = Math.hypot(tg.x - s.p.x, tg.z - s.p.z);
      const slope = Math.atan2(-(s.p.y - 30), dist);
      ai.pitch = clamp((clamp(slope * 0.8, -0.5, 0.02) - s.pitch) * 5, -1, 1);
      P.predictDrop(s, G.env, autoPred);
      const pd = Math.hypot(autoPred.x - tg.x, autoPred.z - tg.z);
      if (autoPred.platform === 0 && pd < tg.R * 0.75 && (autoPred.z - tg.z) > tg.R * 0.25) ai.action = true;
    }
    return ai;
  }

  /* ------------------------------------------------------------ update */
  let shake = 0, fovKick = 0, sinkT = 0, hudTick = 0;
  const predicted = { x: 0, y: 0, z: 0, platform: -1 };
  const wv = { x: 0, y: 0, z: 0 };

  function update(dt) {
    G.time += dt;
    pollInput(dt);
    if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) ui.banner.classList.add('hidden'); }

    switch (G.mode) {
      case 'title':
        if (actionEdge) startGame();
        break;
      case 'weather': reelUpdate(dt); break;
      case 'intro':
        G.introT += dt;
        if (actionEdge || G.introT > 6.2 || auto) { ui.banner.classList.add('hidden'); bannerTimer = 0; startTurn(); }
        break;
      case 'ready':
        setPrompt(`<b style="color:${G.players[G.turn].color}">${G.players[G.turn].name}</b> — press <kbd>Space</kbd> to launch`);
        if (actionEdge || auto) { P.start(G.st); G.mode = 'flying'; A.select(); }
        break;
      case 'flying': flyingUpdate(dt); break;
      case 'settle':
        flyingUpdate(dt);
        G.timer -= dt; if (G.timer <= 0) showResult();
        break;
      case 'result':
        if (actionEdge) nextTurn();
        break;
      case 'final':
        if (actionEdge) toTitle();
        break;
    }
    actionEdge = false;

    // ambient animation
    const t = G.time;
    sky.material.uniforms.uTime.value = t;
    ocean.material.uniforms.uTime.value = t;
    launch.update(t);
    if (G.pickups) G.pickups.update(dt, t);
    if (G.decks) G.decks.lampMat.color.setRGB(2.6, 1.5, 0.5).multiplyScalar(0.75 + 0.35 * Math.sin(t * 3));
    particles.update(dt, renderer.domElement.height); sparks.update(dt, renderer.domElement.height);
    splashRings.update(dt);
    updateHud(dt);
  }

  function flyingUpdate(dt) {
    const s = G.st;
    const flying = s.phase !== 'done';
    if (flying) {
      const src = auto ? autopilot() : null;
      G.acc += dt;
      let first = true;
      while (G.acc >= H) {
        snapshot(prev);
        if (src) { input.pitch = src.pitch; input.roll = src.roll; input.brake = src.brake; input.action = first && src.action; }
        else input.action = first && actionEdge;
        P.step(s, input, G.env, H, events);
        checkPickups();
        if (first && !src) actionEdge = false;
        first = false; G.acc -= H;
        if (s.phase === 'done') { G.acc = 0; snapshot(prev); break; }
      }
      handleEvents();
      if (s.phase !== G.lastPhase) { G.lastPhase = s.phase; G.phaseTime = 0; } else G.phaseTime += dt;

      // skid sparks
      if (s.contact) {
        const hs = Math.hypot(s.v.x, s.v.z);
        if (hs > 2.5 && Math.random() < dt * (s.braking ? 90 : 34)) {
          sparks.emit({ x: s.p.x + (Math.random() - 0.5) * 0.6, y: s.p.y - 0.9, z: s.p.z + (Math.random() - 0.5) * 0.6, vx: s.v.x * 0.5 + (Math.random() - 0.5) * 4, vy: 1.5 + Math.random() * 3.5, vz: s.v.z * 0.5 + (Math.random() - 0.5) * 4,
            r: s.braking ? 0.3 : 1.8, g: s.braking ? 1.6 : 1.0, b: s.braking ? 1.9 : 0.3, size: 0.13, life: 0.4, gravity: 12 });
        }
      }
      A.flight(s.phase === 'ramp' ? s.rv : s.airspeed, s.phase === 'ramp', s.contact && Math.hypot(s.v.x, s.v.z) > 1.5, s.phase === 'glide' && s.stalled);

      // prompts
      let pr = '';
      if (s.phase === 'ramp') pr = 'Steer <kbd>←</kbd><kbd>→</kbd> through the boost pads';
      else if (s.phase === 'air' && s.canOpen) pr = '<kbd>Space</kbd> open wings';
      else if (s.phase === 'glide' && G.phaseTime < 6) pr = '<kbd>↑</kbd> dive · <kbd>↓</kbd> climb · <kbd>Space</kbd> fold wings and drop';
      else if (s.phase === 'drop' && s.charge > 0.2) pr = 'Hold <kbd>Space</kbd> on the deck to brake';
      setPrompt(pr);

      if (s.phase === 'done') { A.quiet(); finishFlight(); }
    } else {
      snapshot(prev);
      if (s.result && !s.result.landed) sinkT += dt;
    }
  }

  /* ------------------------------------------------------------ HUD */
  function updateHud(dt) {
    if (ui.hud.classList.contains('hidden')) return;
    const s = G.st;
    // wind arrow relative to heading
    P.windAt(G.env, s.p, s.t, wv);
    const ws = Math.hypot(wv.x, wv.z);
    const yaw = cur.yaw;
    const wf = -Math.sin(yaw) * wv.x - Math.cos(yaw) * wv.z, wr = Math.cos(yaw) * wv.x - Math.sin(yaw) * wv.z;
    ui.windArrow.style.transform = `rotate(${Math.atan2(wr, wf)}rad) scale(${ws < 0.05 ? 0 : 1})`;
    hudTick += dt;
    if (hudTick < 0.08) return;
    hudTick = 0;
    ui.windSpeed.textContent = ws.toFixed(1);
    ui.alt.textContent = Math.max(0, Math.round(s.p.y - 1));
    ui.spd.textContent = Math.round(s.phase === 'ramp' ? s.rv : Math.hypot(s.v.x, s.v.y, s.v.z));
    let dmin = 1e9;
    for (const pl of G.round.platforms) dmin = Math.min(dmin, Math.max(0, Math.hypot(pl.x - s.p.x, pl.z - s.p.z) - pl.R));
    ui.dist.textContent = Math.round(dmin);
    ui.orbCount.textContent = G.flight.orbs;
    for (let i = 0; i < 3; i++) ui.gatePips[i].className = i < G.flight.gates ? 'on' : '';
    ui.multLabel.textContent = '×' + G.flight.mult; ui.multLabel.className = 'mult' + (G.flight.mult > 1 ? ' on' : '');
    ui.brakeFill.style.width = (s.charge / P.CFG.maxCharge * 100).toFixed(0) + '%';
    ui.stall.classList.toggle('hidden', !(s.phase === 'glide' && s.stalled));
  }

  /* ------------------------------------------------------------ camera + render */
  const camPos = new T.Vector3(0, 200, 200), camLook = new T.Vector3(), wantPos = new T.Vector3(), wantLook = new T.Vector3();
  let camSnap = true, camRoll = 0, orbitA = 0, fov = 60;
  const hd = new T.Vector3(0, 0, -1);
  const m4 = new T.Matrix4(), vx = new T.Vector3(), vy = new T.Vector3(), vz = new T.Vector3();
  const ax = { f: { x: 0, y: 0, z: 0 }, r: { x: 0, y: 0, z: 0 }, u: { x: 0, y: 0, z: 0 } };
  const tipW = new T.Vector3(), rel = new T.Vector3(), camUp = new T.Vector3();

  function cameraTargets(dt) {
    const s = G.st;
    let lp = 6, ll = 9, wantRoll = 0, wantFov = 60;
    const cx = cur.x, cy = cur.y, cz = cur.z;
    const mode = G.mode;
    if (mode === 'title') {
      const a = G.time * 0.05 + 0.6;
      wantPos.set(-205 + Math.sin(a) * 30, 128 + Math.sin(G.time * 0.11) * 8, -150 + Math.cos(a) * 30);
      wantLook.set(120, 96, -40); lp = 1.2; ll = 1.2; wantFov = 50;
    } else if (mode === 'weather') {
      const m = G.round.main, a = G.time * 0.12;
      wantPos.set(m.x + Math.sin(a) * (m.R * 2 + 70), 70, m.z + Math.cos(a) * (m.R * 2 + 70));
      wantLook.set(m.x, 4, m.z); lp = 1.5; ll = 2; wantFov = 55;
    } else if (mode === 'intro') {
      const m = G.round.main, u = clamp(G.introT / 6, 0, 1);
      const a = 0.6 + u * 1.5, k = u < 0.5 ? 0 : (u - 0.5) * 2, e = k * k * (3 - 2 * k);
      const ox = m.x + Math.sin(a) * (m.R * 1.6 + 55), oy = 34 + m.R * 0.5, oz = m.z + Math.cos(a) * (m.R * 1.6 + 55);
      const top = launch.top;
      wantPos.set(ox + (0 - ox) * e, oy + (top.y + 9 - oy) * e, oz + (top.z + 16 - oz) * e);
      wantLook.set(m.x * (1 - e), 4 + (top.y - 14 - 4) * e, m.z + (top.z - 30 - m.z) * e);
      lp = 2.2; ll = 2.6; wantFov = 55;
    } else if (s.phase === 'ready' || s.phase === 'ramp') {
      const g = s.pitch, fy = Math.sin(g), fz = -Math.cos(g), ny = Math.cos(g), nz = Math.sin(g);
      wantPos.set(cx * 0.82, cy - fy * 10.5 + ny * 3.9, cz - fz * 10.5 + nz * 3.9);
      wantLook.set(cx, cy + fy * 22 + ny * 0.5, cz + fz * 22);
      lp = 9; ll = 12; wantFov = 60 + clamp((s.rv - 12) * 0.5, 0, 16);
    } else if (s.phase === 'air' || s.phase === 'glide') {
      hd.set(-Math.sin(cur.yaw), 0, -Math.cos(cur.yaw));
      const sp = Math.sin(cur.pitch);
      wantPos.set(cx - hd.x * 9.5, cy + 3.3 + Math.max(0, -sp) * 5.5, cz - hd.z * 9.5);
      wantLook.set(cx + hd.x * 20, cy + 1.6 + sp * 10, cz + hd.z * 20);
      wantRoll = cur.roll * 0.3;
      lp = 6.5; ll = 9; wantFov = 60 + clamp((s.airspeed - 24) * 0.5, 0, 22);
    } else if (s.phase === 'drop') {
      const hs = Math.hypot(s.v.x, s.v.z);
      if (hs > 2) hd.set(s.v.x / hs, 0, s.v.z / hs);
      if (s.grounded && s.contact) { wantPos.set(cx - hd.x * 10, cy + 5.2, cz - hd.z * 10); wantLook.set(cx + hd.x * 2, cy + 0.3, cz + hd.z * 2); lp = 5; }
      else { wantPos.set(cx - hd.x * 8.5, cy + 10.5, cz - hd.z * 8.5); wantLook.set(cx + hd.x * 5, cy - 3.5, cz + hd.z * 5); lp = 4.5; }
      wantFov = 60 + clamp((s.airspeed - 30) * 0.3, 0, 12);
    } else { // done
      if (s.result && s.result.landed) {
        orbitA += dt * 0.35;
        const a = orbitA;
        wantPos.set(cx + Math.sin(a) * 13, cy + 5.5, cz + Math.cos(a) * 13); wantLook.set(cx, cy, cz); lp = 2.2; ll = 5;
      } else {
        wantPos.copy(camPos); wantPos.y = Math.max(7, camPos.y);
        wantLook.set(cx, 0, cz); lp = 2; ll = 5;
      }
      wantFov = 55;
    }
    if (mode !== 'title' && mode !== 'weather' && mode !== 'intro' && s.phase !== 'done') orbitA = Math.atan2(camPos.x - cx, camPos.z - cz);
    wantPos.y = Math.max(wantPos.y, 2.2);
    if (camSnap) { camPos.copy(wantPos); camLook.copy(wantLook); camRoll = wantRoll; fov = wantFov; camSnap = false; }
    else {
      const kp = 1 - Math.exp(-lp * dt), kl = 1 - Math.exp(-ll * dt);
      camPos.lerp(wantPos, kp); camLook.lerp(wantLook, kl);
      camRoll = damp(camRoll, wantRoll, 4, dt);
      fov = damp(fov, wantFov + fovKick, 5, dt);
    }
    fovKick = damp(fovKick, 0, 3, dt);
  }

  function interpolate() {
    const cs = G.st;
    const a = cs.phase === 'done' || cs.phase === 'ready' ? 1 : clamp(G.acc / H, 0, 1);
    cur.x = prev.x + (cs.p.x - prev.x) * a; cur.y = prev.y + (cs.p.y - prev.y) * a; cur.z = prev.z + (cs.p.z - prev.z) * a;
    cur.yaw = prev.yaw + (cs.yaw - prev.yaw) * a; cur.pitch = prev.pitch + (cs.pitch - prev.pitch) * a; cur.roll = prev.roll + (cs.roll - prev.roll) * a;
  }

  function render(dt) {
    const s = G.st;
    // interpolate the physics state for display
    interpolate();

    // craft transform
    P.axes(cur.yaw, cur.pitch, cur.roll, ax);
    vx.set(ax.r.x, ax.r.y, ax.r.z); vy.set(ax.u.x, ax.u.y, ax.u.z); vz.set(-ax.f.x, -ax.f.y, -ax.f.z);
    m4.makeBasis(vx, vy, vz);
    craft.root.quaternion.setFromRotationMatrix(m4);
    craft.root.position.set(cur.x, cur.y - Math.min(3, sinkT * 1.6), cur.z);
    craft.setFold(damp(craft.fold, s.phase === 'glide' ? 0 : 1, 11, dt));

    cameraTargets(dt);
    camera.position.copy(camPos);
    if (shake > 0.001) {
      camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; camera.position.z += (Math.random() - 0.5) * shake;
      shake = damp(shake, 0, 7, dt);
    }
    // roll the horizon about the view direction
    tmpV.subVectors(camLook, camera.position).normalize();
    vx.crossVectors(tmpV, T.Object3D.DEFAULT_UP).normalize();
    camUp.copy(T.Object3D.DEFAULT_UP).multiplyScalar(Math.cos(camRoll)).addScaledVector(vx, Math.sin(camRoll));
    camera.up.copy(camUp);
    camera.lookAt(camLook);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

    sky.position.copy(camera.position);
    ocean.material.uniforms.uCenter.value.copy(camera.position);

    // sun + shadow frustum ride along with the craft
    sun.target.position.set(cur.x, Math.min(cur.y, 200), cur.z);
    sun.position.copy(sun.target.position).addScaledVector(W.SUN_DIR, 260);

    // wing-tip ribbons
    const gliding = s.phase === 'glide' && G.mode !== 'title';
    craft.root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      if (gliding && !G.freeze) {
        craft.tips[i].getWorldPosition(tipW);
        ribbons[i].push(tipW, clamp((s.airspeed - 16) / 26, 0.12, 0.85) + clamp(s.alpha * 2, 0, 0.5));
      } else ribbons[i].fade(dt);
      ribbons[i].update(camera.position);
    }

    // speed streaks
    const airborne = (s.phase === 'air' || s.phase === 'glide' || (s.phase === 'drop' && !s.contact)) && (G.mode === 'flying');
    P.windAt(G.env, s.p, s.t, wv);
    rel.set(wv.x - s.v.x, wv.y - s.v.y, wv.z - s.v.z);
    streaks.update(dt, camera.position, wv, rel, airborne ? clamp((rel.length() - 20) / 30, 0, 1) : 0);

    // landing reticle: where folding the wings now would first touch down
    if ((s.phase === 'glide' || (s.phase === 'air' && s.t > 0.5)) && G.mode === 'flying') {
      P.predictDrop(s, G.env, predicted);
      reticle.visible = true;
      reticle.position.set(predicted.x, predicted.y + 0.2, predicted.z);
      const d = camera.position.distanceTo(reticle.position);
      const sz = clamp(d * 0.045, 5, 40);
      reticle.scale.set(sz, sz, 1);
      reticle.rotation.z = G.time * 0.6;
      if (predicted.platform >= 0) reticle.material.color.setRGB(2.4, 1.9, 0.5); else reticle.material.color.setRGB(1.5, 0.55, 0.45);
    } else reticle.visible = false;

    composer.render(dt);
  }

  /* ------------------------------------------------------------ main loop */
  let last = performance.now(), slow = 0, ema = 16;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.1) dt = 1 / 60;                 // tab was hidden / hitch: don't lurch
    if (!G.paused && !G.freeze) update(dt);
    render(G.paused || G.freeze ? 0 : dt);
    // drop the internal resolution a notch if the GPU cannot hold the frame rate
    ema += (dt * 1000 - ema) * 0.05;
    if (ema > 22 && pixelRatio > 1 && !G.freeze) { if (++slow > 120) { pixelRatio = Math.max(1, pixelRatio - 0.25); resize(); slow = 0; ema = 16; } } else slow = 0;
  }

  /* ------------------------------------------------------------ boot */
  toTitle();
  if (params.has('shot')) {
    // deterministic fast-forward for visual checks: ?shot=ready|ramp|glide|drop|landed|weather|intro|title&t=seconds&w=weatherId&round=n&players=n
    const what = params.get('shot'), tWant = +(params.get('t') || 8);
    G.nPlayers = +(params.get('players') || 1);
    const stopAt = () => {
      const s = G.st;
      if (what === 'title') return G.time > 1;
      if (what === 'weather') return G.mode === 'weather' && G.reel.age > 0.5;
      if (what === 'ready') return G.mode === 'ready';
      if (what === 'ramp') return s.phase === 'ramp' && s.s > tWant * 10;
      if (what === 'air') return s.phase === 'air' && G.phaseTime > 0.3;
      if (what === 'glide') return s.phase === 'glide' && G.phaseTime > tWant;
      if (what === 'drop') return s.phase === 'drop' && G.phaseTime > 0.5;
      if (what === 'landed') return G.mode === 'result';
      if (what === 'final') return G.mode === 'final';
      return true;
    };
    if (what !== 'title') {
      startGame();
      const r = +(params.get('round') || 0);
      if (r) startRound(r);
      if (what !== 'weather' && !params.has('w')) params.set('w', 'clear');
    }
    let guard = 0;
    while (!stopAt() && guard++ < 60 * 400) {
      if (what === 'final' && G.mode === 'result') actionEdge = true;
      update(1 / 60); interpolate(); cameraTargets(1 / 60);
    }
    render(1 / 60);
    G.freeze = true;
    document.title = 'shot-ready';
  }
  requestAnimationFrame(frame);
  window.SD_GAME = G;
})();
