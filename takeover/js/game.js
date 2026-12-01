/* Takeover — game flow, rules port, screens and HUD. */
(function () {
  'use strict';
  window.TK = window.TK || {};
  const A = TK.art, aud = TK.audio;
  const COLS = 11, ROWS = 7, TARGET = 35;
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ownerName = v => v > 0 ? 'govt' : v < 0 ? 'rebel' : 'neutral';
  const sign = s => s === 'govt' ? 1 : s === 'rebel' ? -1 : 0;
  const ODDS = ['Rebels certain', 'Rebels 2 in 3 · neutral 1 in 3', 'Rebels 1 in 3 · neutral 1 in 3 · government 1 in 3', 'Government 2 in 3 · neutral 1 in 3', 'Government certain'];

  const S = TK.state = {
    screen: 'title', setup: { govt: 0, rebels: 0, strength: 0 }, step: 0,
    sides: { govt: TK.COLOR.blue, rebel: TK.COLOR.red, neutral: TK.COLOR.grey },
    grid: [], bld: [], pos: [], loyalty: [], govPop: 0, rebPop: 0, govPts: 0, rebPts: 0,
    turn: 1, move: 1, phase: 'idle', stats: null, resolver: null, pending: null, keyCol: 0,
    running: false, fastBattles: false, mode: null, selJ: 0
  };
  let board = null;
  const urlCache = {};
  const url = (key, c) => { if (!urlCache[key]) { urlCache[key] = c.toDataURL(); } return urlCache[key]; };
  const emblemURL = i => url('em' + i, A.emblem(i));
  const bldURL = key => url('b' + key, A.buildings[key]);
  const flagURL = (col, emb) => url('f' + col + emb, A.flag(TK.COLOR[col], 0, emb));

  /* ------------------------------------------------------------------ rules (a faithful port of the BASIC) */
  function nbSum(x, y) { let s = 0; for (const n of board.neighbours(x, y)) s += S.grid[n.y][n.x]; return s; }
  function splitNb(x, y) { let g = 0, r = 0; for (const n of board.neighbours(x, y)) { const v = S.grid[n.y][n.x]; if (v > 0) g++; else if (v < 0) r++; } return { g, r }; }
  function resistance(j) { const { x, y } = S.pos[j]; return clamp(Math.floor(S.loyalty[j] + nbSum(x, y) / 2 + S.govPop - S.rebPop), 1, 5); }
  function initialOdds(j) { return clamp(Math.floor(S.loyalty[j] + S.govPop - S.rebPop), 1, 5); }
  const rollK = () => 2 + Math.floor(Math.random() * 3);            // INT(RND(1)*3+2)
  function rollBuilding(j) { const R = resistance(j), K = rollK(); return { R, K, result: K > R ? 'rebel' : K < R ? 'govt' : 'neutral', prev: S.grid[S.pos[j].y][S.pos[j].x] }; }
  function clampAll() { S.govPop = clamp(S.govPop, 1, 5); S.rebPop = clamp(S.rebPop, 1, 5); S.govPts = Math.max(0, S.govPts); S.rebPts = Math.max(0, S.rebPts); }
  const gameOver = () => S.govPts >= TARGET || S.rebPts >= TARGET;
  const held = (kind, side) => { let n = 0; for (let y = 1; y <= ROWS; y++) for (let x = 1; x <= COLS; x++) { const isB = S.bld[y][x] > 0; if ((kind === 'bld') === isB && ownerName(S.grid[y][x]) === side) n++; } return n; };

  function newGame() {
    const { govt: G1, rebels: P1, strength: ST } = S.setup, govtRed = G1 < P1;
    S.sides = { govt: govtRed ? TK.COLOR.red : TK.COLOR.blue, rebel: govtRed ? TK.COLOR.blue : TK.COLOR.red, neutral: TK.COLOR.grey };
    document.documentElement.style.setProperty('--govt', S.sides.govt.main);
    document.documentElement.style.setProperty('--rebel', S.sides.rebel.main);
    S.loyalty = [null].concat(TK.BUILDINGS.map(b => 3 - Math.abs(b.lean - G1) + Math.abs(b.lean - P1) + b.bias)); // 1-indexed like the other building arrays
    S.govPop = (ST - 1) / 2 + 1.5 + Math.abs(3 - G1) / 2;
    S.rebPop = 2.5 + Math.abs(3 - P1) / 2;
    S.grid = Array.from({ length: ROWS + 2 }, () => Array(COLS + 2).fill(0));
    S.bld = Array.from({ length: ROWS + 2 }, () => Array(COLS + 2).fill(0));
    S.pos = [null];
    const slots = []; for (const y of [2, 4, 6]) for (const x of [2, 4, 6, 8, 10]) slots.push({ x, y });
    for (let i = slots.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [slots[i], slots[k]] = [slots[k], slots[i]]; }
    TK.BUILDINGS.forEach((b, i) => { const s = slots[i]; S.bld[s.y][s.x] = i + 1; S.pos.push(s); });
    S.govPts = 0; S.rebPts = 0; S.turn = 1; S.move = 1; S.phase = 'idle'; S.pending = null; S.keyCol = 0; S.mode = null; S.selJ = 0;
    S.stats = { turns: 0, attacks: 0, wins: 0, losses: 0, streets: 0, buildings: 0, lost: 0, news: 0 };
    $('#log').innerHTML = '';
    board.clearEffects(); board.sel = null; board.setData(S.grid, S.bld, S.sides);
  }

  /* ------------------------------------------------------------------ flow */
  async function runGame() {
    S.running = true;
    aud.playTrack('menu');
    log(`THE UPRISING BEGINS. FIRST TO ${TARGET} POINTS WINS.`, 'neutral');
    await banner('YOUR TURN', `Turn 1 · four moves`, 'rebel');
    for (;;) {
      S.stats.turns++;
      const r = await playerTurn(); if (r !== 'done') { if (r === 'over') await endGame(); return; }
      if (!S.running) return;
      if (await newsBreak()) { await endGame(); return; }
      if (!S.running) return;
      await banner('GOVERNMENT TURN', `Turn ${S.turn} · Xerxes' forces move`, 'govt');
      if (!S.running) return;
      const r2 = await govtTurn(); if (r2 !== 'done') { if (r2 === 'over') await endGame(); return; }
      if (!S.running) return;
      if (await newsBreak()) { await endGame(); return; }
      if (!S.running) return;
      S.turn++;
      await banner('YOUR TURN', `Turn ${S.turn} · four moves`, 'rebel');
    }
  }

  async function playerTurn() {
    S.phase = 'player'; S.move = 1; updateHUD(); commandPanel();
    prompt('Click a street square to attack it, or a building to storm it. S = storm · R = intelligence report · N = no move');
    while (S.move <= 4) {
      updateHUD();
      const a = await new Promise(res => { S.resolver = res; });
      S.resolver = null;
      if (!S.running || a.type === 'quit') return 'quit';
      let ok;
      if (a.type === 'street') ok = await playerStreet(a.x, a.y);
      else if (a.type === 'activate') ok = await playerActivate(a.j);
      else if (a.type === 'pass') { log('YOU HOLD YOUR POSITION AND PASS.', 'neutral'); return 'done'; }
      if (gameOver()) return 'over';
      if (ok === 'free') { S.move--; commandPanel(); }
      else if (!ok) return 'done';            // an unsuccessful move ends the turn
      else { commandPanel(); prompt('Choose your next move.'); }
      S.move++;
    }
    return 'done';
  }

  async function playerStreet(x, y) {
    if (S.bld[y][x] > 0) { log(`THERE'S A BUILDING ON SQUARE ${board.coord(x, y)}`); aud.back(); return 'free'; }
    if (S.grid[y][x] < 0) { log(`YOU ALREADY HOLD SQUARE ${board.coord(x, y)}`); aud.back(); return 'free'; }
    S.phase = 'anim'; updateHUD(); closeCard();
    await board.flash(x, y, 2);
    const ok = nbSum(x, y) < 0, prev = S.grid[y][x];
    await board.skirmish(x, y, 'rebel', ok, prev, () => { S.grid[y][x] = -1; S.stats.streets++; });
    if (ok) log(`SQUARE ${board.coord(x, y)} JOINS THE REVOLUTION!`, 'rebel');
    else log(`SQUARE ${board.coord(x, y)} DOES NOT JOIN THE REVOLUTION`, 'govt');
    S.phase = S.running ? 'player' : 'idle'; updateHUD();
    return ok;
  }

  async function playerActivate(j) {
    const b = TK.BUILDINGS[j - 1], { x, y } = S.pos[j];
    if (S.grid[y][x] < 0) { log(`THE ${b.name} IS ALREADY ON YOUR SIDE!`); aud.back(); return 'free'; }
    S.phase = 'anim'; updateHUD(); closeCard();
    await board.flash(x, y, 3);
    const roll = rollBuilding(j);
    await runBattle(j, 'rebel', roll, false);
    if (!S.running) return 'free';
    applyBuilding(j, 'rebel', roll);
    S.phase = 'player'; updateHUD();
    return roll.result === 'rebel';
  }

  async function runBattle(j, attacker, roll, fast) {
    const b = TK.BUILDINGS[j - 1], defender = ownerName(roll.prev);
    const outcome = roll.result === 'neutral' ? 'neutral' : roll.result === attacker ? 'attacker' : 'defender';
    const odds = attacker === 'rebel' ? `${TK.MOODS[roll.R - 1]} join the rebels` : `${TK.MOODS[5 - roll.R]} join the government`;
    const title = attacker === 'rebel' ? `REBEL FORCES STORM THE ${b.name}` : `GOVERNMENT FORCES STRIKE THE ${b.name}`;
    const result = roll.result === 'neutral' ? `THE ${b.name} WISHES TO BE NEUTRAL FOR THE MOMENT.`
      : roll.result === 'rebel' ? `THE ${b.name} VOTES TO JOIN THE REBELS!` : `THE ${b.name} SIDES WITH THE GOVERNMENT FORCES.`;
    await TK.battle.run({ building: j - 1, attacker, defender, outcome, resistance: roll.R, sides: S.sides, fast: fast || S.fastBattles, title, sub: `Intelligence: ${odds.toUpperCase()}`, result });
  }

  function applyBuilding(j, attacker, roll) {
    const b = TK.BUILDINGS[j - 1], { x, y } = S.pos[j], prev = roll.prev, r = roll.result;
    if (r === 'rebel') { S.rebPts += b.pts; if (prev > 0) S.govPts -= b.pts; S.rebPop += .125; S.govPop -= .125; log(`THE ${b.name} VOTES TO JOIN THE REBELS!`, 'rebel'); }
    else if (r === 'govt') { S.govPts += b.pts; if (prev < 0) S.rebPts -= b.pts; S.govPop += .125; S.rebPop -= .125; log(`THE ${b.name} SIDES WITH THE GOVERNMENT FORCES.`, 'govt'); }
    else {
      if (attacker === 'rebel') { if (prev > 0) { S.govPts -= b.pts; S.govPop -= .15; } }
      else if (prev < 0) { S.rebPts -= b.pts; S.rebPop -= .15; }
      log(`THE ${b.name} WISHES TO BE NEUTRAL FOR THE MOMENT.`, 'neutral');
    }
    S.grid[y][x] = sign(r); board.pop(x, y);
    if (attacker === 'rebel') { S.stats.attacks++; if (r === 'rebel') { S.stats.wins++; S.stats.buildings++; } else S.stats.losses++; }
    else if (r === 'govt' && prev < 0) S.stats.lost++;
    clampAll(); updateHUD();
  }

  async function govtTurn() {
    S.phase = 'govt'; S.move = 1; updateHUD(); govtPanel('XERXES\' FORCES ARE ON THE MOVE');
    for (let q = 1; q <= 4; q++) {
      if (!S.running) return 'quit';
      S.move = q; updateHUD(); await sleep(600);
      if (!S.running) return 'quit';
      // first choice: activate a loyal building (threshold falls as the turn goes on)
      let acted = false;
      for (let l = 0; l < 15; l++) {
        const x = 2 * (1 + Math.floor(Math.random() * 5)), y = 2 * (1 + Math.floor(Math.random() * 3)), j = S.bld[y][x];
        if (S.grid[y][x] > 0) continue;
        const roll = rollBuilding(j);
        if (roll.R < 5 - q / 2) continue;
        const b = TK.BUILDINGS[j - 1];
        log(`GOVERNMENT MOVE NO.${q}: XERXES' FORCES ATTACK THE ${b.name}, WHICH THEY THINK ${TK.MOODS[5 - roll.R]} JOIN THE GOVERNMENT.`, 'govt');
        govtPanel(`MOVE ${q}: ATTACKING THE ${b.name}`);
        await board.flash(x, y, 3);
        await runBattle(j, 'govt', roll, true);
        if (!S.running) return 'quit';
        applyBuilding(j, 'govt', roll);
        if (gameOver()) return 'over';
        if (roll.result !== 'govt') return 'done';   // unsuccessful → the government's turn ends
        acted = true; break;
      }
      if (acted) continue;
      // otherwise: probe for a street square with more government than rebel neighbours
      let taken = false;
      for (let l = 0; l < 100; l++) {
        const x = 1 + Math.floor(Math.random() * COLS), y = 1 + Math.floor(Math.random() * ROWS);
        if (S.grid[y][x] > 0 || S.bld[y][x] > 0 || nbSum(x, y) <= 0) continue;
        govtPanel(`MOVE ${q}: SEIZING SQUARE ${board.coord(x, y)}`);
        await board.flash(x, y, 2);
        await board.skirmish(x, y, 'govt', true, S.grid[y][x], () => { S.grid[y][x] = 1; });
        if (!S.running) return 'quit';
        log(`GOVERNMENT FORCES SEIZE SQUARE ${board.coord(x, y)}.`, 'govt');
        updateHUD(); taken = true; break;
      }
      if (!taken) { log(`GOVERNMENT MOVE NO.${q}: XERXES' TROOPS FIND NO OPENING.`, 'neutral'); await sleep(500); }
    }
    return 'done';
  }

  async function newsBreak() {
    if (!S.running) return false;
    const key = TK.NEWS_WEIGHTS[Math.floor(Math.random() * 10)], j0 = TK.BUILDINGS.findIndex(b => b.key === key), j = j0 + 1, b = TK.BUILDINGS[j0], { x, y } = S.pos[j];
    const owner = ownerName(S.grid[y][x]);
    S.phase = 'anim'; updateHUD(); govtPanel('AND NOW HERE IS THE NEWS................');
    await board.flash(x, y, 4);
    log('AND NOW HERE IS THE NEWS................', 'neutral');
    if (owner === 'neutral' && key !== 'CATH') {
      await TK.news.run({ building: j0, owner, headline: `THE ${b.name} REPORTS THAT`, effect: 'ALL REMAINS CALM.' });
      log(`THE ${b.name} REPORTS THAT ALL REMAINS CALM.`, 'neutral');
      if (!S.running) return false;
    } else {
      const N = TK.NEWS[key], copy = owner === 'neutral' ? N.neutral : N[owner];
      let effect, text;
      if (owner === 'neutral') { effect = 'desert'; text = TK.NEWS_EFFECT_TEXT.desert; }
      else if (N.effect === 'pop') { effect = owner === 'govt' ? 'popGovt' : 'popRebel'; text = TK.NEWS_EFFECT_TEXT[effect]; }
      else { effect = owner === 'govt' ? 'flipGovt' : 'flipRebel'; text = TK.NEWS_EFFECT_TEXT[effect]; }
      await TK.news.run({ building: j0, owner, headline: `THE ${b.name} ${copy}`, effect: text });
      if (!S.running) return false;
      log(`THE ${b.name} ${copy}.`, owner);
      const count = owner === 'neutral' ? N.neutralCount : N.count, flips = [];
      for (let i = 0; i < count; i++) {
        const x2 = 1 + Math.floor(Math.random() * COLS), y2 = 1 + Math.floor(Math.random() * ROWS);
        if (S.bld[y2][x2] > 0) continue;
        const v = S.grid[y2][x2];
        if (effect === 'flipRebel' && v > 0) { S.grid[y2][x2] = -1; flips.push({ x: x2, y: y2 }); }
        else if (effect === 'flipGovt' && v < 0) { S.grid[y2][x2] = 1; flips.push({ x: x2, y: y2 }); }
        else if (effect === 'desert' && v !== 0) { S.grid[y2][x2] = 0; flips.push({ x: x2, y: y2 }); }
      }
      if (flips.length) {
        await board.defect(flips);
        if (!S.running) return false;
        log(effect === 'desert' ? `${flips.length} SQUARE${flips.length > 1 ? 'S' : ''} DESERT TO NEUTRAL.` : `${flips.length} STREET SQUARE${flips.length > 1 ? 'S' : ''} CHANGE SIDES.`, effect === 'flipRebel' ? 'rebel' : effect === 'flipGovt' ? 'govt' : 'neutral');
        S.stats.news += flips.length;
      } else log('NO FORCES CHANGE SIDES.', 'neutral');
      if (effect === 'popGovt') { S.rebPop -= .2; S.govPop += .2; log('REBEL POPULARITY FALLS...........', 'govt'); flashPop('govt'); }
      if (effect === 'popRebel') { S.govPop -= .2; S.rebPop += .2; log('GOVERNMENT POPULARITY FALLS...........', 'rebel'); flashPop('rebel'); }
    }
    clampAll(); updateHUD();
    return false;
  }

  /* ------------------------------------------------------------------ end of game */
  async function endGame() {
    S.phase = 'over'; S.running = false; updateHUD();
    aud.playTrack('none'); aud.marchStop(); aud.engineStop();
    const win = S.rebPts >= TARGET;
    await sleep(500);
    show('end');
    await endAnimation(win);
    showCloseout(win);
  }

  function endAnimation(win) {
    return new Promise(res => {
      const cv = $('#endCanvas'), g = cv.getContext('2d'), W = 640, H = 360, sc = fitCover(cv, W, H);
      const rebel = S.sides.rebel, govt = S.sides.govt;
      const bg = win
        ? A.cityscape(W, H, 21, { horizon: 0.74, sun: false, stars: 140, layers: 3, smoke: 1, lit: 0.5, top: [10, 10, 32], bot: [110, 30, 44], ground: '#0e0e16' })
        : A.cityscape(W, H, 33, { horizon: 0.74, sunX: 0.3, sunR: 70, sun: '#c8322b', stars: 0, layers: 3, smoke: 6, lit: 0.15, top: [40, 8, 12], bot: [176, 48, 32], ground: '#140a0c' });
      const R = Math.random, parts = [], crowd = Array.from({ length: 30 }, (_, i) => ({ x: 10 + i * 21 + (i % 3) * 5, y: 332 + (i % 2) * 16, skin: A.SKINS[i % 3], ph: R() * 6, f: i % 2 ? 1 : -1 }));
      const st = { t: 0, last: performance.now(), raf: 0, flagY: 95, flagC: govt, emb: 'sun', done: false, fw: 0.5, caption: false };
      const caption = $('#endCaption');
      const finish = () => { if (st.done) return; st.done = true; cancelAnimationFrame(st.raf); aud.marchStop(); cv.onclick = null; res(); };
      cv.onclick = finish; st.finish = finish;
      if (win) { aud.fanfare(); aud.cheer(); } else { aud.marchStart(); aud.sting(); }
      const loop = now => {
        if (st.done) return;
        const dt = Math.min(0.05, (now - st.last) / 1000); st.last = now; st.t += dt;
        g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(bg, 0, 0, cv.width, cv.height);
        g.setTransform(sc, 0, 0, sc, 0, 0);
        if (win) {
          g.drawImage(A.buildings.PAL, 224, 120, 192, 192);
          g.fillStyle = A.PAL.ink; g.fillRect(319, 88, 3, 214); g.fillRect(315, 300, 11, 3);
          if (st.t > 1.2 && st.t < 2.2) st.flagY = 95 + 180 * Math.min(1, (st.t - 1.2) / 0.8);
          if (st.t >= 2.2) { if (st.flagC !== rebel) { st.flagC = rebel; st.emb = 'star'; aud.flagUp(); } st.flagY = 275 - 180 * Math.min(1, (st.t - 2.2) / 0.8); }
          g.save(); g.translate(322, st.flagY); g.scale(3, 3); g.drawImage(A.flag(st.flagC, Math.floor(st.t * 6) % 3, st.emb), 0, 0); g.restore();
          for (const c of crowd) { const jump = Math.abs(Math.sin(st.t * 6 + c.ph)) * 9; g.drawImage(A.soldier(rebel, c.skin, c.f, jump > 4 ? 'walkA' : 'stand'), c.x, c.y - jump - 16); }
          if (st.t > st.fw) { st.fw = st.t + 0.55; aud.fireworks(); const fx = 60 + R() * 520, fy = 40 + R() * 130, col = ['#f7dd8a', '#f0685c', '#74a8f5', '#fff', '#e8695f'][R() * 5 | 0]; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, v = 50 + R() * 40; parts.push({ x: fx, y: fy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.2, max: 1.2, col, size: 2, grav: 30 }); } }
          if (R() < 0.5) parts.push({ x: R() * W, y: -5, vx: (R() - 0.5) * 20, vy: 40 + R() * 30, life: 4, max: 4, col: ['#f7dd8a', rebel.light, '#fff', govt.light][R() * 4 | 0], size: 2, grav: 0 });
          if (!st.caption && st.t > 3) { st.caption = true; caption.innerHTML = '<small>35 POINTS REACHED</small>THE GOVERNMENT HAS SURRENDERED'; caption.className = 'end-cap win show'; }
          if (st.t > 7.5) finish();
        } else {
          g.drawImage(A.buildings.PAL, 440, 120, 192, 192);
          g.fillStyle = A.PAL.ink; g.fillRect(636, 170, 2, 132); g.save(); g.translate(638, 172); g.scale(2, 2); g.drawImage(A.flag(govt, Math.floor(st.t * 6) % 3, 'sun'), 0, 0); g.restore();
          for (let i = 0; i < 3; i++) { const x = ((st.t * 55 + i * 90) % 760) - 60; g.save(); g.translate(Math.round(x), 318); g.scale(2, 2); g.drawImage(A.tank(govt), 0, 0); g.restore(); }
          for (let i = 0; i < 18; i++) { const x = ((st.t * 55 + i * 26) % 760) - 60, y = 340 + (i % 2) * 14; g.drawImage(A.soldier(govt, A.SKINS[i % 3], 1, Math.floor(st.t * 8) % 2 ? 'walkA' : 'walkB'), x, y - 16); }
          for (let i = 0; i < 5; i++) { g.fillStyle = rebel.main; g.fillRect(40 + i * 120, 356, 18, 4); g.fillStyle = A.PAL.ink; g.fillRect(58 + i * 120, 357, 12, 2); }
          if (!st.caption && st.t > 2.2) { st.caption = true; caption.innerHTML = '<small>THE GOVERNMENT HAS 35 POINTS</small>THE REVOLUTION IS CRUSHED'; caption.className = 'end-cap lose show'; }
          if (st.t > 6.5) finish();
        }
        for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.grav * dt; p.life -= dt; g.globalAlpha = Math.max(0, p.life / p.max); g.fillStyle = p.col; g.fillRect(p.x, p.y, p.size, p.size); }
        g.globalAlpha = 1;
        for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
        st.raf = requestAnimationFrame(loop);
      };
      st.raf = requestAnimationFrame(loop);
    });
  }

  function showCloseout(win) {
    const st = S.stats;
    $('#closeTitle').textContent = win ? 'REVOLUTION VICTORIOUS' : 'REVOLUTION CRUSHED';
    $('#closeText').textContent = win
      ? 'WELL DONE. YOU HAVE REACHED 35 POINTS AND THE GOVERNMENT HAS SURRENDERED.'
      : 'END OF GAME. THE GOVERNMENT HAS REACHED 35 POINTS AND YOU WILL NOW BE SHOT!';
    const rows = [
      ['Scenario', `${TK.IDEOLOGIES[S.setup.rebels - 1].name} rising vs ${TK.IDEOLOGIES[S.setup.govt - 1].name} government (${TK.STRENGTH[S.setup.strength - 1].name.toLowerCase()})`],
      ['Turns taken', st.turns], ['Buildings stormed', `${st.attacks} · won ${st.wins} · lost ${st.losses}`],
      ['Buildings held', `${held('bld', 'rebel')} of 15 · government ${held('bld', 'govt')}`],
      ['Street squares held', `${held('st', 'rebel')} of 62 · government ${held('st', 'govt')}`],
      ['Squares won through the news', st.news],
      ['Final popularity', `rebels ${(+S.rebPop.toFixed(2))} · government ${(+S.govPop.toFixed(2))} (of 5)`],
      ['Final points', `rebels ${S.rebPts} · government ${S.govPts}`],
    ];
    $('#closeStats').innerHTML = rows.map(r => `<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');
    $('#closeout').className = 'closeout show ' + (win ? 'win' : 'lose');
    $('#endCaption').classList.remove('show');
  }

  /* ------------------------------------------------------------------ HUD & panels */
  function updateHUD() {
    document.documentElement.style.setProperty('--govt', S.sides.govt.main);
    document.documentElement.style.setProperty('--rebel', S.sides.rebel.main);
    document.documentElement.style.setProperty('--govtL', S.sides.govt.light);
    document.documentElement.style.setProperty('--rebelL', S.sides.rebel.light);
    const side = $('#hudSide');
    side.textContent = S.phase === 'player' ? 'YOUR TURN' : S.phase === 'govt' ? 'GOVERNMENT TURN' : S.phase === 'anim' ? (S.running ? 'ACTION' : '') : S.phase === 'over' ? 'GAME OVER' : '';
    side.className = 'hud-side ' + (S.phase === 'govt' ? 'govt' : 'rebel');
    const mv = clamp(S.move, 1, 4);
    $('#hudMove').innerHTML = `MOVE <b>${mv}</b> OF 4 <span class="pips">${'●'.repeat(mv)}${'○'.repeat(4 - mv)}</span>`;
    $('#popGovt').style.width = ((S.govPop - 1) / 4 * 100) + '%'; $('#popReb').style.width = ((S.rebPop - 1) / 4 * 100) + '%';
    $('#popGovtV').textContent = (+S.govPop.toFixed(2)); $('#popRebV').textContent = (+S.rebPop.toFixed(2));
    $('#ptsGovt').textContent = S.govPts; $('#ptsReb').textContent = S.rebPts;
    $('#ptsReb').classList.toggle('lead', S.rebPts > S.govPts); $('#ptsGovt').classList.toggle('lead', S.govPts > S.rebPts);
    $('#dirList') && ($('#dirList').innerHTML = directoryHTML());
  }
  function flashPop(side) { const el = side === 'govt' ? $('#popGovt') : $('#popReb'); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }

  function directoryHTML() {
    return TK.BUILDINGS.map((b, i) => {
      const j = i + 1, { x, y } = S.pos[j], v = S.grid[y][x], o = ownerName(v), R = resistance(j);
      const mood = o === 'rebel' ? 'OURS' : o === 'govt' ? 'GOVERNMENT' : TK.MOODS[R - 1];
      return `<div class="dir-row ${o}" data-j="${j}"><i class="dot"></i><b>${b.name[0]}</b><span>${b.name}</span><em>${b.pts}</em><i class="mood m${o === 'rebel' ? 1 : o === 'govt' ? 5 : R}">${mood}</i></div>`;
    }).join('');
  }
  function bindDir() { $$('#dirList .dir-row').forEach(r => { r.onclick = () => { const j = +r.dataset.j; if (S.phase === 'player' && S.resolver) openBuilding(j); else showBuildingCard(j); }; r.onmouseenter = () => { const p = S.pos[+r.dataset.j]; board.hover = p; }; r.onmouseleave = () => { board.hover = null; }; }); }

  function commandPanel() {
    $('#sideBody').innerHTML = `<div class="cmd-h">CITY DIRECTORY</div><p class="hint">Click a building for intelligence and the option to storm it. Click a street square to attack it.</p><div id="dirList">${directoryHTML()}</div>`;
    bindDir();
  }
  function govtPanel(msg) {
    $('#sideBody').innerHTML = `<div class="cmd-h gov">GOVERNMENT MOVE ${S.move} OF 4</div><p class="hint">${msg}</p><div id="dirList">${directoryHTML()}</div>`;
    bindDir();
    prompt('Xerxes\' forces are moving — watch the map and the log.');
  }
  function moodMeter(R) {
    const w = 6 - R; // willingness to join the rebels
    return `<div class="meter">${[1, 2, 3, 4, 5].map(k => `<i class="${k <= w ? 'on' : ''}"></i>`).join('')}</div>`;
  }
  function buildingHTML(j, interactive) {
    const b = TK.BUILDINGS[j - 1], { x, y } = S.pos[j], v = S.grid[y][x], o = ownerName(v), R = resistance(j), nb = splitNb(x, y);
    return `<div class="bld-card ${o}"><div class="bld-art"><img src="${bldURL(b.key)}" alt=""><div class="bld-owner">${o === 'rebel' ? 'REBEL-HELD' : o === 'govt' ? 'GOVERNMENT-HELD' : 'NEUTRAL'}</div></div>
      <h3>THE ${b.name}</h3><p class="blurb">${b.blurb}</p>
      <div class="bld-facts"><span><b>${b.pts}</b> pts</span><span>Square <b>${board.coord(x, y)}</b></span><span>Leaning <b>${'◀'.repeat(b.lean)}${'▶'.repeat(5 - b.lean)}</b></span></div>
      <div class="intel"><div class="intel-h">INTELLIGENCE REPORT</div>${moodMeter(R)}
        <p class="verdict">${v < 0 ? 'IS ALREADY ON YOUR SIDE!' : `${TK.MOODS[R - 1]} JOIN THE REBELS.`}</p>
        <p class="odds">${ODDS[R - 1]}</p>
        <p class="odds">Neighbours: ${nb.r} rebel · ${nb.g} government · ${8 - nb.r - nb.g} neutral</p></div>
      <div class="bld-btns">${interactive ? `<button class="cta" id="btnStorm">STORM THE BUILDING <kbd>↵</kbd></button>` : ''}<button class="ghost" id="btnCloseCard">CLOSE <kbd>ESC</kbd></button></div></div>`;
  }
  function openBuilding(j) {
    if (S.phase !== 'player' || !S.resolver) return;
    S.selJ = j; S.pending = null; S.mode = null;
    const { x, y } = S.pos[j]; board.sel = { x, y };
    $('#sideBody').innerHTML = buildingHTML(j, S.grid[y][x] >= 0);
    const storm = $('#btnStorm'); if (storm) storm.onclick = () => stormBuilding(j);
    $('#btnCloseCard').onclick = () => { aud.click(); closeCard(); commandPanel(); };
    prompt('Press ENTER to storm, or ESC to cancel.');
  }
  function showBuildingCard(j) { $('#sideBody').innerHTML = buildingHTML(j, false); $('#btnCloseCard').onclick = () => { S.phase === 'govt' ? govtPanel('XERXES\' FORCES ARE ON THE MOVE') : commandPanel(); }; }
  function stormBuilding(j) { if (S.phase !== 'player' || !S.resolver) return; aud.select(); closeCard(); act({ type: 'activate', j }); }
  function closeCard() { S.selJ = 0; board.sel = null; }
  function streetPanel(x, y) {
    const nb = splitNb(x, y), v = S.grid[y][x], ok = nb.r > nb.g;
    $('#sideBody').innerHTML = `<div class="bld-card street"><div class="street-art"><img src="${bldURL('SHOP')}" alt="" style="display:none"><canvas width="120" height="120" id="miniStreet"></canvas></div>
      <h3>SQUARE ${board.coord(x, y)}</h3><p class="blurb">${v > 0 ? 'Held by government forces.' : v < 0 ? 'Held by your forces.' : 'A neutral street square.'}</p>
      <div class="intel"><div class="intel-h">STREET INTELLIGENCE</div>
        <p class="verdict">${v < 0 ? 'YOU ALREADY HOLD THIS SQUARE.' : ok ? 'THE SQUARE WILL JOIN THE REVOLUTION.' : 'THE SQUARE WILL NOT JOIN THE REVOLUTION.'}</p>
        <p class="odds">Rebel neighbours ${nb.r} · Government neighbours ${nb.g} (neutral squares don't count)</p>
        <p class="odds">A street joins if you hold strictly more of the eight surrounding squares than the government. A failed attempt ends your turn.</p></div>
      <div class="bld-btns"><button class="cta" id="btnAttack">ATTACK THE SQUARE <kbd>↵</kbd></button><button class="ghost" id="btnCloseCard">CANCEL <kbd>ESC</kbd></button></div></div>`;
    $('#btnAttack').onclick = () => { if (S.phase !== 'player' || !S.resolver) return; aud.select(); const p = S.pending; S.pending = null; board.sel = null; act({ type: 'street', x: p.x, y: p.y }); };
    $('#btnCloseCard').onclick = () => { aud.click(); cancel(); };
    drawMiniStreet(x, y);
    prompt('Press ENTER to attack, or ESC to cancel.');
  }
  function drawMiniStreet(x, y) {
    const c = $('#miniStreet'); if (!c) return; const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    const t = 36; g.fillStyle = '#1f2026'; g.fillRect(0, 0, 120, 120);
    for (const n of board.neighbours(x, y).concat([{ x, y }])) {
      const px = 60 + (n.x - x) * t, py = 60 + (n.y - y) * t, v = S.grid[n.y][n.x], o = ownerName(v);
      g.fillStyle = S.bld[n.y][n.x] ? (o === 'neutral' ? '#4f8f3f' : A.rgba(S.sides[o].main, 0.85)) : o === 'neutral' ? '#4a4d55' : S.sides[o].main;
      g.fillRect(px - t / 2 + 1, py - t / 2 + 1, t - 2, t - 2);
      if (n.x === x && n.y === y) { g.strokeStyle = '#f7dd8a'; g.lineWidth = 3; g.strokeRect(px - t / 2 + 1, py - t / 2 + 1, t - 2, t - 2); }
    }
  }
  function act(a) { const r = S.resolver; S.resolver = null; $('#tip').classList.add('hidden'); if (r) r(a); }
  function cancel() { S.pending = null; board.sel = null; S.mode = null; closeCard(); commandPanel(); prompt('Click a street square to attack it, or a building to storm it.'); }
  function prompt(msg) { $('#prompt').textContent = msg; }
  function log(msg, side) {
    const el = $('#log'), d = document.createElement('div'); d.className = 'log-line ' + (side || 'neutral'); d.textContent = msg;
    el.appendChild(d); while (el.children.length > 40) el.removeChild(el.firstChild); el.scrollTop = el.scrollHeight;
  }
  function banner(title, sub, side) {
    const b = $('#banner'); $('#bannerTitle').textContent = title; $('#bannerSub').textContent = sub || '';
    b.className = 'banner show ' + side; aud.select();
    return sleep(1500).then(() => b.classList.remove('show'));
  }

  function onHover(t, cx, cy) {
    const tip = $('#tip');
    if (!t || S.phase !== 'player' || !S.resolver) { tip.classList.add('hidden'); return; }
    const j = S.bld[t.y][t.x]; let html;
    if (j > 0) { const b = TK.BUILDINGS[j - 1], v = S.grid[t.y][t.x], R = resistance(j); html = `<b>${b.name}</b> · ${b.pts} pts · ${v > 0 ? 'GOVERNMENT' : v < 0 ? 'REBELS' : 'NEUTRAL'}<br><em>${v < 0 ? 'ALREADY ON YOUR SIDE' : TK.MOODS[R - 1] + ' JOIN THE REBELS'}</em>`; }
    else { const nb = splitNb(t.x, t.y), v = S.grid[t.y][t.x]; html = `<b>SQUARE ${board.coord(t.x, t.y)}</b> · ${v > 0 ? 'GOVERNMENT' : v < 0 ? 'REBELS' : 'NEUTRAL'}<br>Rebels ${nb.r} · Government ${nb.g}<br><em>${v < 0 ? 'ALREADY HELD' : nb.r > nb.g ? 'WILL JOIN THE REVOLUTION' : 'WILL NOT JOIN'}</em>`; }
    tip.innerHTML = html; tip.classList.remove('hidden');
    const r = tip.getBoundingClientRect(), left = Math.min(innerWidth - r.width - 8, cx + 18), top = Math.min(innerHeight - r.height - 8, cy + 18);
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  }
  function onPick(x, y) {
    if (S.phase !== 'player' || !S.resolver) return;
    const j = S.bld[y][x];
    if (j > 0) { aud.click(); openBuilding(j); return; }
    if (board.pointerType === 'touch' && !(S.pending && S.pending.x === x && S.pending.y === y)) { S.pending = { x, y }; board.sel = { x, y }; streetPanel(x, y); return; }
    if (S.grid[y][x] < 0) { log(`YOU ALREADY HOLD SQUARE ${board.coord(x, y)}`); aud.back(); return; }
    aud.select(); S.pending = null; board.sel = null; $('#tip').classList.add('hidden');
    act({ type: 'street', x, y });
  }

  /* ------------------------------------------------------------------ screens */
  function show(name) {
    S.screen = name;
    $$('.screen').forEach(s => s.classList.add('hidden'));
    const el = $('#screen-' + name); el.classList.remove('hidden'); el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
    if (name === 'title') titleStart(); else titleStop();
    if (name === 'game') { board.resize(); board.start(); } else board.stop();
    if (name !== 'game') { $('#tip').classList.add('hidden'); $('#banner').classList.remove('show'); $('#modal').classList.add('hidden'); }
    if (name === 'setup') renderSetup();
    if (name === 'dossier') renderDossier();
    if (name === 'howto') renderHowto();
    if (name === 'end') { $('#endCaption').className = 'end-cap'; $('#closeout').className = 'closeout'; }
  }

  /* title backdrop: dusk over the capital, searchlights, embers, the flag and the President's poster */
  const title = { raf: 0, bg: null, embers: [], t: 0, last: 0, on: false };
  function fitCover(cv, W, H) {
    const s = Math.max(innerWidth / W, innerHeight / H), dpr = Math.min(2, devicePixelRatio || 1);
    cv.style.width = W * s + 'px'; cv.style.height = H * s + 'px';
    cv.width = Math.round(W * s * dpr); cv.height = Math.round(H * s * dpr);
    return cv.width / W;
  }
  function titleStart() {
    if (title.on) return; title.on = true;
    if (!title.bg) title.bg = A.cityscape(960, 540, 3, { horizon: 0.7, sunX: 0.5, sunR: 130, layers: 4, smoke: 6, stars: 80, lit: 0.3, top: [20, 18, 46], bot: [196, 72, 40], sun: '#f08a3a' });
    title.embers = Array.from({ length: 70 }, () => ({ x: Math.random() * 960, y: Math.random() * 540, v: 10 + Math.random() * 30, s: Math.random() < 0.5 ? 1 : 2, o: 0.3 + Math.random() * 0.6 }));
    title.t = 0; title.last = performance.now();
    const loop = now => { if (!title.on) return; const dt = Math.min(0.05, (now - title.last) / 1000); title.last = now; title.t += dt; titleDraw(dt); title.raf = requestAnimationFrame(loop); };
    title.raf = requestAnimationFrame(loop);
  }
  function titleStop() { title.on = false; cancelAnimationFrame(title.raf); }
  function titleDraw(dt) {
    const cv = $('#titleCanvas'), g = cv.getContext('2d'), W = 960, H = 540;
    if (!cv.width || cv.width !== Math.round(Math.max(innerWidth / W, innerHeight / H) * W * Math.min(2, devicePixelRatio || 1))) fitCover(cv, W, H);
    const sc = cv.width / W;
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(title.bg, 0, 0, cv.width, cv.height);
    g.setTransform(sc, 0, 0, sc, 0, 0);
    for (let i = 0; i < 2; i++) {
      const a = Math.PI / 2 + Math.sin(title.t * 0.3 + i * 2.1) * 0.6, ox = 220 + i * 520, oy = 430;
      g.fillStyle = 'rgba(255,240,200,0.08)'; g.beginPath(); g.moveTo(ox, oy);
      g.lineTo(ox + Math.cos(a - 0.07) * 700, oy - Math.sin(a - 0.07) * 700); g.lineTo(ox + Math.cos(a + 0.07) * 700, oy - Math.sin(a + 0.07) * 700); g.closePath(); g.fill();
    }
    for (const e of title.embers) { e.y -= e.v * dt; e.x += Math.sin(title.t + e.y / 40) * 10 * dt; if (e.y < -5) { e.y = 545; e.x = Math.random() * 960; } g.fillStyle = `rgba(255,${160 + Math.sin(title.t * 5 + e.x) * 40 | 0},80,${e.o})`; g.fillRect(e.x, e.y, e.s, e.s); }
    g.fillStyle = '#1a1a1f'; g.fillRect(826, 160, 3, 380);
    g.save(); g.translate(829, 165); g.scale(5, 5); g.drawImage(A.flag(TK.COLOR.red, Math.floor(title.t * 6) % 3, 'star'), 0, 0); g.restore();
    g.drawImage(A.portrait, 72, 300, 150, 150); g.fillStyle = '#efe6d0'; g.fillRect(46, 448, 202, 24); g.fillStyle = '#17181c'; g.font = 'bold 17px Impact, Arial Narrow, sans-serif'; g.textAlign = 'center'; g.fillText('XERXES IS WATCHING', 147, 452); g.textAlign = 'left';
  }

  /* how to play */
  const HOW_PAGES = [
    { h: 'THE BRIEFING', body: () => `<p>You lead the rebel forces in an attempt to take over the government headed by the evil <b>President Xerxes</b>. The game is played on a city map of streets and buildings; the government is played by the computer.</p><p>Points are gained by capturing key buildings. The first side to reach <b>35 points</b> is the winner.</p><div class="fig">${TK.BUILDINGS.slice(0, 5).map(b => `<img src="${bldURL(b.key)}" alt="${b.name}">`).join('')}</div>` },
    { h: 'TURNS AND MOVES', body: `<p>You and the government take <b>alternate turns</b>. Each turn consists of <b>four consecutive moves</b>. If either side is unsuccessful in any move, play reverts to the other.</p><p>At each move you may either:</p><ul><li><b>Storm a building square.</b> Every building has a traditional political leaning, a loyalty and a pro- or anti-government bias, but this changes as the game progresses according to your popularity. The more popular you are, the better the chance of a building coming over to your side.</li><li><b>Try to take over a street square.</b> This will help you take over buildings later, and stop government forces from advancing too far.</li></ul><p>You may also examine intelligence reports for free, or pass your remaining moves.</p>` },
    { h: 'STREETS AND NEIGHBOURS', body: `<p>Taking over a street square is only possible if you already occupy <b>more of the surrounding squares</b> (up to eight buildings or streets) than the opposing colour. Grey neutral squares do not count.</p><p>The more squares you occupy surrounding a building, the more chance you have of overcoming its resistance.</p><div class="fig fig-street"><canvas width="240" height="240" class="how-street"></canvas></div>` },
    { h: 'KEY BUILDINGS AND THE NEWS', body: `<p>Some buildings are particularly important since they can alter the course of the game if you hold them. Before each turn one of these may release a <b>news-flash</b> which can be damaging if it is held by enemy forces.</p><table class="news-table"><tr><th>Building</th><th>News effect for its holder</th></tr><tr><td>RADIO STATION</td><td>Broadcast: up to 20 street squares may change sides</td></tr><tr><td>NEWSPAPER OFFICE</td><td>News-flash: up to 12 squares may change sides</td></tr><tr><td>CATHEDRAL</td><td>Sermon: up to 10 squares may change sides. If neutral, a plea for peace: soldiers on both sides may desert</td></tr><tr><td>XERXES PALACE</td><td>Reinforcements: up to 12 squares may change sides</td></tr><tr><td>AIRPORT · HOSPITAL · BANK</td><td>Supplies, aid or frozen assets: enemy popularity falls</td></tr></table><p class="small">The radio station, newspaper office and cathedral are the most important buildings to hold — but you will probably never manage to capture Xerxes' palace.</p>` },
    { h: 'INTELLIGENCE AND CONTROLS', body: `<p>Hover over any building (or press <kbd>I</kbd>) to read a free <b>intelligence report</b> on whether it is ripe for capture. Points for capturing or successfully resisting an attack on a building are printed on its plaque.</p><p>Each time a building changes hands, the <b>popularity chart</b> is affected. Whether the government is red or blue depends on whether it sits to the left or the right of your movement.</p><div class="keys"><div><kbd>CLICK</kbd><span>Street: attack · Building: intelligence &amp; storm</span></div><div><kbd>A</kbd>–<kbd>K</kbd> then <kbd>1</kbd>–<kbd>7</kbd><span>Select a square by coordinate, <kbd>↵</kbd> to confirm</span></div><div><kbd>S</kbd><span>Storm a building (then its letter)</span></div><div><kbd>R</kbd><span>Intelligence report (then the building's letter)</span></div><div><kbd>N</kbd><span>No move — end your turn</span></div><div><kbd>SPACE</kbd><span>Skip a battle or news bulletin</span></div><div><kbd>M</kbd><span>Mute</span></div></div><p class="small">Watch out: the government will play a mean game. No one likes to suffer a takeover.</p>` },
  ];
  let howPage = 0;
  function renderHowto() {
    howPage = clamp(howPage, 0, HOW_PAGES.length - 1);
    const pg = HOW_PAGES[howPage];
    $('#howtoBody').innerHTML = `<div class="eyebrow">FIELD MANUAL · PAGE ${howPage + 1} OF ${HOW_PAGES.length}</div><h2>${pg.h}</h2>${typeof pg.body === 'function' ? pg.body() : pg.body}`;
    $('#howtoDots').innerHTML = HOW_PAGES.map((_, i) => `<i class="${i === howPage ? 'on' : ''}"></i>`).join('');
    $('#btnHowPrev').classList.toggle('hidden', howPage === 0);
    $('#btnHowNext').classList.toggle('hidden', howPage === HOW_PAGES.length - 1);
    $('#btnHowPlay').classList.toggle('hidden', howPage !== HOW_PAGES.length - 1);
    $('#btnHowPlay').textContent = 'DEFINE THE SCENARIO ▸';
    const c = $('#howtoBody .how-street');
    if (c) { const g = c.getContext('2d'), t = 40, cx = 120, cy = 120; g.imageSmoothingEnabled = false; g.fillStyle = '#4a4d55'; g.fillRect(0, 0, 240, 240); g.fillStyle = '#e8d27a'; for (let i = 0; i < 240; i += 40) { g.fillRect(i + 18, 0, 4, 240); g.fillRect(0, i + 18, 240, 4); }
      [[0, 0, 0], [-1, -1, 1], [0, -1, 0], [1, -1, -1], [-1, 0, 1], [1, 0, -1], [-1, 1, 0], [0, 1, -1], [1, 1, 0]].forEach(([dx, dy, o]) => { const px = cx + dx * t, py = cy + dy * t; g.fillStyle = o > 0 ? TK.COLOR.blue.main : o < 0 ? TK.COLOR.red.main : '#7d7769'; g.fillRect(px - 15, py - 15, 30, 30); if (o === 0 && dx === 0 && dy === 0) { g.strokeStyle = '#f7dd8a'; g.lineWidth = 3; g.strokeRect(px - 15, py - 15, 30, 30); } });
      g.fillStyle = '#efe6d0'; g.font = 'bold 12px Arial'; g.fillText('3 rebel', 40, 232); g.fillStyle = TK.COLOR.blue.light; g.fillText('2 government', 120, 232); g.fillStyle = '#efe6d0'; g.fillText('3 neutral → joins the rebels', 60, 20); }
  }

  /* scenario setup: a propaganda-poster wizard */
  const STEPS = ['govt', 'rebels', 'strength', 'confirm'];
  function renderSetup() {
    const step = STEPS[S.step], body = $('#setupBody'), sp = S.setup;
    $('#setupSteps').innerHTML = STEPS.map((s, i) => `<span class="${i < S.step ? 'done' : i === S.step ? 'cur' : ''}">${i + 1}</span>`).join('');
    $('#btnSetupBack').classList.toggle('hidden', S.step === 0);
    $('#btnSetupNext').classList.toggle('hidden', true);
    if (step === 'govt') {
      $('#setupTitle').textContent = 'WHICH GOVERNMENT WILL YOU OVERTHROW?';
      $('#setupSub').textContent = 'President Xerxes heads the state. Its political colour decides how the city\'s buildings lean.';
      body.innerHTML = `<div class="posters">${TK.IDEOLOGIES.map((id, i) => poster(i, sp.govt === i + 1)).join('')}</div>`;
    } else if (step === 'rebels') {
      $('#setupTitle').textContent = 'AND WHO ARE YOU?';
      $('#setupSub').textContent = 'Your movement\'s politics decide which buildings come over to your side.';
      body.innerHTML = `<div class="posters">${TK.IDEOLOGIES.map((id, i) => sp.govt === i + 1 ? `<div class="poster disabled"><small>YOU CAN'T BOTH BE</small><img src="${emblemURL(i)}" alt=""><b>${id.name}</b><span>There wouldn't be any point in having any sort of takeover.</span></div>` : poster(i, sp.rebels === i + 1)).join('')}</div>`;
    } else if (step === 'strength') {
      $('#setupTitle').textContent = 'HOW STRONG IS XERXES\' GOVERNMENT?';
      $('#setupSub').textContent = 'This sets the government\'s starting popularity. A popular regime keeps the buildings loyal.';
      body.innerHTML = `<div class="posters strength">${TK.STRENGTH.map((s, i) => `<div class="poster str ${sp.strength === i + 1 ? 'sel' : ''}" data-pick="${i + 1}"><img src="${url('portrait', A.portrait)}" alt=""><b>${i + 1}</b><span class="pips">${'★'.repeat(i + 1)}${'☆'.repeat(4 - i)}</span><span>${s.name}</span><small>${s.note}</small><i class="stamp">CHOSEN</i></div>`).join('')}</div>`;
    } else {
      $('#setupTitle').textContent = 'THE SCENARIO';
      $('#setupSub').textContent = 'Right? Every game is a different scenario: the map is re-drawn and allegiances depend on politics and strength.';
      const G = sp.govt, Rb = sp.rebels, govtRed = G < Rb;
      body.innerHTML = `<div class="confirm"><div class="vs">
          <div class="side rebel"><img src="${emblemURL(Rb - 1)}" alt=""><b>${TK.IDEOLOGIES[Rb - 1].name} REBELS</b><i class="flag"><img src="${flagURL(govtRed ? 'blue' : 'red', 'star')}" alt="">${govtRed ? 'BLUE' : 'RED'} FORCES</i></div>
          <div class="vs-mark">VS</div>
          <div class="side govt"><img src="${emblemURL(G - 1)}" alt=""><b>${TK.IDEOLOGIES[G - 1].name} GOVERNMENT</b><i class="flag"><img src="${flagURL(govtRed ? 'red' : 'blue', 'sun')}" alt="">${govtRed ? 'RED' : 'BLUE'} FORCES</i></div></div>
        <p class="typed">YOU REPRESENT A <b>${TK.IDEOLOGIES[Rb - 1].name}</b> GROUP ATTEMPTING TO OVERTHROW A <b>${TK.IDEOLOGIES[G - 1].name}</b> GOVERNMENT HEADED BY PRESIDENT XERXES.</p>
        <p class="typed">SINCE THE GOVERNMENT IS ${G < Rb ? 'MORE TO THE LEFT' : 'MORE TO THE RIGHT'} THAN YOUR TAKEOVER BID, <b class="c-govt">GOVERNMENT FORCES WILL BE ${govtRed ? 'RED' : 'BLUE'}</b> WHILE <b class="c-rebel">YOUR FORCES WILL BE ${govtRed ? 'BLUE' : 'RED'}</b>.</p>
        <p class="typed">XERXES' GOVERNMENT IS ${TK.STRENGTH[sp.strength - 1].name}.</p></div>`;
      $('#btnSetupNext').classList.remove('hidden');
    }
    $$('#setupBody .poster:not(.disabled)').forEach(p => { p.onclick = () => pick(+p.dataset.pick); });
    if (step === 'confirm') { $('#btnSetupNext').textContent = 'START THE UPRISING ▸'; $('#btnSetupNext').onclick = () => { aud.select(); newGame(); show('dossier'); }; }
    else if (step === 'strength') { $('#btnSetupNext').classList.remove('hidden'); $('#btnSetupNext').textContent = 'NEXT ▸'; $('#btnSetupNext').onclick = () => { if (sp.strength) { aud.select(); S.step++; renderSetup(); } }; }
  }
  function poster(i, sel) {
    const id = TK.IDEOLOGIES[i];
    return `<div class="poster ${sel ? 'sel' : ''}" data-pick="${i + 1}"><img src="${emblemURL(i)}" alt=""><b>${id.name}</b><span>${id.line}</span><i class="stamp">CHOSEN</i></div>`;
  }
  function pick(n) {
    aud.stamp();
    const step = STEPS[S.step];
    S.setup[step] = n;
    $$('#setupBody .poster').forEach(p => p.classList.toggle('sel', +p.dataset.pick === n));
    setTimeout(() => { if (S.screen !== 'setup') return; S.step = Math.min(STEPS.length - 1, S.step + 1); renderSetup(); }, 550);
  }

  function renderDossier() {
    const G = S.setup.govt, R = S.setup.rebels;
    $('#dossierHead').innerHTML = `SO, YOU REPRESENT A <b>${TK.IDEOLOGIES[R - 1].name}</b> GROUP ATTEMPTING TO OVERTHROW A <b>${TK.IDEOLOGIES[G - 1].name}</b> GOVERNMENT HEADED BY PRESIDENT XERXES.`;
    $('#dossierList').innerHTML = TK.BUILDINGS.map((b, i) => {
      const o = initialOdds(i + 1), cls = o <= 1 ? 'hot' : o >= 5 ? 'cold' : '';
      return `<div class="doss-row ${cls}"><img src="${bldURL(b.key)}" alt=""><div><b>${b.name}</b><span>${b.blurb}</span></div><em>${b.pts} pts</em><i class="mood">${o <= 1 ? 'WILL' : o >= 5 ? 'WILL NOT' : TK.MOODS[o - 1]} JOIN THE REBELS</i></div>`;
    }).join('');
  }

  function openMenu() {
    if (!S.running || S.phase === 'over') return;
    S.paused = true; board.stop();
    $('#modalBody').innerHTML = `<div class="eyebrow">THE REVOLUTION PAUSES</div><h2>ORDERS</h2>
      <div class="menu"><button id="mResume" class="cta">RESUME</button><button id="mBattles" class="ghost">BATTLES: ${S.fastBattles ? 'QUICK' : 'FULL'}</button><button id="mMute" class="ghost">SOUND: ${aud.muted ? 'OFF' : 'ON'}</button><button id="mRestart" class="ghost">RESTART THIS SCENARIO</button><button id="mQuit" class="ghost">QUIT TO TITLE</button></div>`;
    $('#modal').classList.remove('hidden');
    $('#mResume').onclick = () => { aud.click(); closeModal(); };
    $('#mBattles').onclick = e => { S.fastBattles = !S.fastBattles; e.target.textContent = `BATTLES: ${S.fastBattles ? 'QUICK' : 'FULL'}`; aud.click(); };
    $('#mMute').onclick = e => { toggleMute(); e.target.textContent = `SOUND: ${aud.muted ? 'OFF' : 'ON'}`; };
    $('#mRestart').onclick = () => { aud.select(); quitGame(); newGame(); show('game'); runGame(); };
    $('#mQuit').onclick = () => { aud.back(); quitGame(); show('title'); };
  }
  function closeModal() { $('#modal').classList.add('hidden'); S.paused = false; if (S.screen === 'game') board.start(); }
  function quitGame() {
    S.running = false; S.phase = 'idle';
    if (S.resolver) act({ type: 'quit' });
    TK.news.stop(); TK.battle.stop();
    if (S.screen === 'game') aud.playTrack('none');
    aud.marchStop(); aud.engineStop(); aud.sirenStop(); aud.duck(false);
    $('#modal').classList.add('hidden'); $('#banner').classList.remove('show');
  }
  function toggleMute() { const m = aud.toggleMute(); $('#btnMute').textContent = `SOUND: ${m ? 'OFF' : 'ON'}`; }

  /* ------------------------------------------------------------------ wiring */
  function wire() {
    $('#btnNew').onclick = () => { aud.select(); S.step = 0; S.setup = { govt: 0, rebels: 0, strength: 0 }; show('setup'); };
    $('#btnHow').onclick = () => { aud.click(); howPage = 0; show('howto'); };
    $('#btnMute').onclick = toggleMute;
    $('#btnHowBack').onclick = () => { aud.back(); show('title'); };
    $('#btnHowPrev').onclick = () => { aud.back(); howPage--; renderHowto(); };
    $('#btnHowNext').onclick = () => { aud.click(); howPage++; renderHowto(); };
    $('#btnHowPlay').onclick = () => { aud.select(); S.step = 0; S.setup = { govt: 0, rebels: 0, strength: 0 }; show('setup'); };
    $('#btnSetupBack').onclick = () => { aud.back(); if (S.step === 0) show('title'); else { S.step--; renderSetup(); } };
    $('#btnDossierGo').onclick = () => { aud.select(); show('game'); runGame(); };
    $('#btnIntel').onclick = () => { if (S.phase !== 'player' || !S.resolver) return; aud.click(); S.mode = 'intel'; prompt('INTELLIGENCE ABOUT WHICH BUILDING? TYPE ITS INITIAL LETTER (OR CLICK IT ON THE MAP)'); };
    $('#btnActivate').onclick = () => { if (S.phase !== 'player' || !S.resolver) return; aud.click(); S.mode = 'storm'; prompt('WHICH BUILDING DO YOU WISH TO STORM? TYPE ITS INITIAL LETTER (OR CLICK IT ON THE MAP)'); };
    $('#btnPass').onclick = () => { if (S.phase !== 'player' || !S.resolver) return; aud.click(); act({ type: 'pass' }); };
    $('#btnBattles').onclick = e => { S.fastBattles = !S.fastBattles; e.target.textContent = `BATTLES: ${S.fastBattles ? 'QUICK' : 'FULL'}`; aud.click(); };
    $('#btnMenu').onclick = openMenu;
    $('#btnAgain').onclick = () => { aud.select(); S.step = 0; S.setup = { govt: 0, rebels: 0, strength: 0 }; show('setup'); };
    $('#btnReplay').onclick = () => { aud.select(); newGame(); show('game'); runGame(); };
    $('#btnMenu2').onclick = () => { aud.back(); show('title'); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', () => { if (S.screen === 'game') board.resize(); });
    new ResizeObserver(() => { if (S.screen === 'game') board.resize(); }).observe($('#mapWrap'));
    $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  }

  function onKey(e) {
    const k = e.key;
    if ($('#battleOverlay') && !$('#battleOverlay').classList.contains('hidden')) { if (k === ' ' || k === 'Enter' || k === 'Escape') { e.preventDefault(); TK.battle.stop(); } return; }
    if ($('#newsOverlay') && !$('#newsOverlay').classList.contains('hidden')) { if (k === ' ' || k === 'Enter' || k === 'Escape') { e.preventDefault(); TK.news.stop(); } return; }
    if (S.screen === 'end' && !$('#closeout').classList.contains('show')) { if (k === ' ' || k === 'Enter' || k === 'Escape') { e.preventDefault(); const cv = $('#endCanvas'); cv.onclick && cv.onclick(); } }
    if (!$('#modal').classList.contains('hidden')) { if (k === 'Escape') closeModal(); return; }
    if (k === 'm' || k === 'M') { toggleMute(); return; }
    if (S.screen !== 'game' || S.phase !== 'player' || !S.resolver) return;
    const upper = k.toUpperCase();
    if (S.mode) {
      if (k === 'Escape') { cancel(); return; }
      const j = TK.BUILDINGS.findIndex(b => b.name[0] === upper) + 1;
      if (j) { aud.click(); S.mode = null; openBuilding(j); } else { aud.back(); prompt(`THERE IS NO SUCH BUILDING AS '${upper}'`); }
      return;
    }
    if (/^[a-k]$/i.test(k)) { S.keyCol = upper.charCodeAt(0) - 64; aud.click(); prompt(`COLUMN ${upper} — NOW TYPE A ROW NUMBER 1–7`); return; }
    if (/^[1-7]$/.test(k) && S.keyCol) { const x = S.keyCol, y = +k; S.keyCol = 0; aud.click(); const j = S.bld[y][x]; if (j > 0) openBuilding(j); else { S.pending = { x, y }; board.sel = { x, y }; streetPanel(x, y); } return; }
    if (k === 'Enter') { e.preventDefault(); if (S.pending) { const p = S.pending; S.pending = null; board.sel = null; aud.select(); act({ type: 'street', x: p.x, y: p.y }); } else if (S.selJ) stormBuilding(S.selJ); return; }
    if (k === 'Escape') { cancel(); return; }
    if (upper === 'S') { aud.click(); S.mode = 'storm'; prompt('WHICH BUILDING DO YOU WISH TO STORM? TYPE ITS INITIAL LETTER'); return; }
    if (upper === 'R') { aud.click(); S.mode = 'intel'; prompt('INTELLIGENCE ABOUT WHICH BUILDING? TYPE ITS INITIAL LETTER'); return; }
    if (upper === 'N') { aud.click(); act({ type: 'pass' }); }
  }

  function init() {
    A.init();
    board = new TK.Board($('#board'), { onPick, onHover, interactive: () => S.phase === 'player' && !!S.resolver });
    TK.battle.init($('#battleOverlay'), $('#battleCanvas'));
    TK.news.init($('#newsOverlay'), $('#newsCanvas'));
    wire();
    const gesture = () => { aud.init(); if (S.screen === 'title') aud.playTrack('menu'); };
    window.addEventListener('pointerdown', gesture); window.addEventListener('keydown', gesture);
    show('title');
  }
  function boot() {
    try { init(); } catch (e) {
      console.error(e);
      document.body.insertAdjacentHTML('beforeend', `<pre id="fatal">TAKEOVER failed to start:\n${String(e && e.stack || e)}</pre>`);
    }
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
})();
