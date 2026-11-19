// PEACH TREES — Judgement: Anderson
// First-person shooter engine. Rendering: three.js. Everything else (levels, textures, models, audio) is generated at runtime.
(() => {
'use strict';

const $ = id => document.getElementById(id);
const TEST = /[?&]test/.test(location.search);
const SAVE_KEY = 'peachtrees.save.v1';
const CELL = 3, WALL_H = 3.4, COVER_H = 1.25, EYE = 1.62, PR = 0.36;
const T_WALL = 0, T_FLOOR = 1, T_VOID = 2, T_CRATE = 3, T_BARREL = 4, T_EXIT = 5;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);
const hyp = Math.hypot;

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// =====================================================================================
//  LEVEL GENERATION — deterministic per floor so checkpoints can rebuild the exact layout
// =====================================================================================
function unlockedAt(idx) { const u = ['std', 'stun']; for (let i = 0; i <= idx; i++) (LEVELS[i].unlock || []).forEach(m => u.push(m)); return u; }

function genLevel(idx, diffKey) {
  const def = LEVELS[idx], diff = DIFFS[diffKey], rnd = mulberry32(idx * 7919 + 4242), N = def.size, c = N >> 1;
  const grid = new Uint8Array(N * N), I = (x, z) => z * N + x, ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  // central atrium void + ring walkway
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) grid[I(c + dx, c + dz)] = Math.max(Math.abs(dx), Math.abs(dz)) <= 2 ? T_VOID : T_FLOOR;
  const rooms = [];
  function place(w, h) {
    for (let k = 0; k < 250; k++) {
      const x = ri(1, N - 1 - w), z = ri(1, N - 1 - h);
      if (x <= c + 5 && x + w - 1 >= c - 5 && z <= c + 5 && z + h - 1 >= c - 5) continue;
      if (rooms.some(r => x <= r.x + r.w && x + w >= r.x && z <= r.z + r.h && z + h >= r.z)) continue;
      const r = { x, z, w, h, cx: x + (w >> 1), cz: z + (h >> 1) }; rooms.push(r); return r;
    }
    return null;
  }
  place(def.arena, def.arena);
  for (let g = 0; rooms.length < def.rooms + 1 && g < 60; g++) place(ri(def.rmin, def.rmax), ri(def.rmin, def.rmax));
  rooms.forEach(r => { for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) grid[I(x, z)] = T_FLOOR; });
  const carve = (x, z) => { if (grid[I(x, z)] === T_WALL) grid[I(x, z)] = T_FLOOR; };
  rooms.forEach(r => {
    const tx = clamp(r.cx, c - 4, c + 4), tz = clamp(r.cz, c - 4, c + 4); let x = r.cx, z = r.cz;
    r.tx = tx; r.tz = tz;
    while (x !== tx) { x += Math.sign(tx - x); carve(x, z); }
    while (z !== tz) { z += Math.sign(tz - z); carve(x, z); }
  });
  const walk = (x, z) => { const t = grid[I(x, z)]; return t === T_FLOOR || t === T_EXIT; };
  function bfs(sx, sz) {
    const d = new Int16Array(N * N).fill(32767), q = [I(sx, sz)]; d[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % N, z = (i / N) | 0;
      for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + ax, nz = z + az; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue; const j = I(nx, nz); if (d[j] === 32767 && walk(nx, nz)) { d[j] = d[i] + 1; q.push(j); } }
    }
    return d;
  }
  const arena = rooms[0];
  let dA = bfs(arena.cx, arena.cz), startRoom = rooms[1];
  rooms.forEach((r, i) => { if (i && dA[I(r.cx, r.cz)] > dA[I(startRoom.cx, startRoom.cz)]) startRoom = r; });
  // cover + volatile drums
  rooms.forEach(r => {
    if (r === startRoom) return;
    for (let z = r.z + 1; z < r.z + r.h - 1; z++) for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
      if (grid[I(x, z)] !== T_FLOOR || (x === r.cx && z === r.cz)) continue;
      const p = rnd();
      if (p < 0.13) grid[I(x, z)] = T_CRATE; else if (p < 0.13 + 0.035 * (def.barrels === undefined ? 1 : def.barrels)) grid[I(x, z)] = T_BARREL;
    }
  });
  let dS = bfs(startRoom.cx, startRoom.cz), ex = arena.cx, ez = arena.cz;
  for (let z = arena.z; z < arena.z + arena.h; z++) for (let x = arena.x; x < arena.x + arena.w; x++) { const d = dS[I(x, z)]; if (d !== 32767 && grid[I(x, z)] === T_FLOOR && d > dS[I(ex, ez)]) { ex = x; ez = z; } }
  grid[I(ex, ez)] = T_EXIT;

  const used = new Set([I(startRoom.cx, startRoom.cz), I(ex, ez)]);
  function pick(r) {
    for (let k = 0; k < 60; k++) { const x = ri(r.x, r.x + r.w - 1), z = ri(r.z, r.z + r.h - 1), i = I(x, z); if (grid[i] === T_FLOOR && dS[i] !== 32767 && !used.has(i)) { used.add(i); return { x, z }; } }
    for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) { const i = I(x, z); if (grid[i] === T_FLOOR && dS[i] !== 32767 && !used.has(i)) { used.add(i); return { x, z }; } }
    return null;
  }
  const W = cc => (cc + 0.5) * CELL;
  const others = rooms.filter(r => r !== startRoom), areaSum = others.reduce((s, r) => s + r.w * r.h, 0);
  const roomPick = () => { let a = rnd() * areaSum; for (const r of others) { a -= r.w * r.h; if (a <= 0) return r; } return others[0]; };
  const ringCells = [];
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) { const m = Math.max(Math.abs(dx), Math.abs(dz)); if (m >= 3 && dS[I(c + dx, c + dz)] > 9 && dS[I(c + dx, c + dz)] !== 32767) ringCells.push({ x: c + dx, z: c + dz, corner: Math.abs(dx) === 4 && Math.abs(dz) === 4 }); }
  const ringPick = corner => { const l = ringCells.filter(q => !used.has(I(q.x, q.z)) && (!corner || q.corner)); if (!l.length) return null; const q = l[ri(0, l.length - 1)]; used.add(I(q.x, q.z)); return q; };

  const enemies = []; let eid = 0;
  const countMul = diffKey === 'law' ? 1.2 : diffKey === 'senior' ? 1.1 : diffKey === 'rookie' ? 0.85 : 1;
  for (const type in def.enemies) {
    const n = Math.max(1, Math.round(def.enemies[type] * countMul));
    for (let i = 0; i < n; i++) {
      let cell = null;
      if (type === 'turret') cell = ringPick(true) || pick(roomPick());
      else if (type === 'judge') cell = pick(arena);
      else if (rnd() < 0.22) cell = ringPick(false);
      if (!cell) cell = pick(roomPick()) || pick(arena);
      if (cell) enemies.push({ id: eid++, type, x: W(cell.x), z: W(cell.z) });
    }
  }
  (def.boss || []).forEach((type, i) => {
    let cell = i === 0 && grid[I(arena.cx, arena.cz)] === T_FLOOR && !used.has(I(arena.cx, arena.cz)) ? { x: arena.cx, z: arena.cz } : pick(arena);
    if (cell) { used.add(I(cell.x, cell.z)); enemies.push({ id: eid++, type, x: W(cell.x), z: W(cell.z) }); }
  });

  const pickups = []; let pid = 0;
  const addPick = (kind, r) => { const cell = pick(r || rooms[ri(0, rooms.length - 1)]); if (cell) pickups.push({ id: pid++, kind, x: W(cell.x), z: W(cell.z) }); };
  const unl = unlockedAt(idx), ammoBag = [];
  unl.forEach(m => { const w = m === 'std' ? 6 : m === 'stun' ? 1 : 2; for (let i = 0; i < w; i++) ammoBag.push(m); });
  const lo = def.loot, sc = v => Math.max(1, Math.round(v * diff.loot));
  addPick('ammo_std', startRoom);
  for (let i = 0; i < sc(lo.health); i++) addPick('health');
  for (let i = 0; i < sc(lo.armor); i++) addPick('armor');
  for (let i = 0; i < sc(lo.ammo); i++) addPick('ammo_' + ammoBag[ri(0, ammoBag.length - 1)]);
  for (let i = 0; i < lo.slomo; i++) addPick('slomo');
  const side = rooms.filter(r => r !== startRoom && r !== arena);
  (lo.upg || []).forEach(u => addPick(u, side[ri(0, side.length - 1)]));

  const lamps = [];
  rooms.forEach(r => {
    const big = r.w >= 7;
    if (big) { lamps.push({ x: (r.x + r.w * 0.28) * CELL, z: (r.z + r.h * 0.5) * CELL, col: def.theme.light, fl: false }); lamps.push({ x: (r.x + r.w * 0.72) * CELL, z: (r.z + r.h * 0.5) * CELL, col: def.theme.light, fl: false }); }
    else lamps.push({ x: (r.x + r.w / 2) * CELL, z: (r.z + r.h / 2) * CELL, col: def.theme.light, fl: rnd() < 0.25 });
  });
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4], [0, -4], [0, 4], [-4, 0], [4, 0]]) lamps.push({ x: W(c + dx * 0.85), z: W(c + dz * 0.85), col: def.theme.alt, fl: rnd() < 0.3 });

  let npc = null;
  if (def.npc) { const cell = pick(def.npc.where === 'arena' ? arena : startRoom); if (cell) npc = { type: def.npc.type, x: W(cell.x), z: W(cell.z) }; }
  const sdx = startRoom.tx - startRoom.cx, sdz = startRoom.tz - startRoom.cz;
  return { def, idx, N, c, grid, rooms, arena, startRoom, start: { x: W(startRoom.cx), z: W(startRoom.cz), yaw: sdx !== 0 ? Math.atan2(-sdx, 0) : Math.atan2(0, -sdz) }, exit: { x: ex, z: ez }, enemies, pickups, lamps, npc };
}

// =====================================================================================
//  RENDERER
// =====================================================================================
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
renderer.autoClear = false;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let HQ = true; try { HQ = localStorage.getItem('peachtrees.gfx') !== 'low'; } catch (e) {}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, 1, 0.05, 140); camera.rotation.order = 'YXZ'; scene.add(camera);
const hemi = new THREE.HemisphereLight(0x8fa0b8, 0x2a2018, 0.42); scene.add(hemi);
// soft image-based lighting so armour, visors and gun metal pick up real specular highlights
try { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new THREE.RoomEnvironment(), 0.04).texture; pm.dispose(); } catch (e) { console.warn(e); }
const flash = new THREE.SpotLight(0xe6e2d4, 40, 42, 0.62, 0.8, 1.5); camera.add(flash); flash.position.set(0.25, -0.15, 0); camera.add(flash.target); flash.target.position.set(0, -0.04, -1);
flash.shadow.mapSize.set(1024, 1024); flash.shadow.camera.near = 0.25; flash.shadow.camera.far = 42; flash.shadow.bias = -0.0008; flash.shadow.normalBias = 0.03;
// The two lamps nearest the player are shadow-casting downlights; the rest are cheap fill lights.
const LIGHTS = []; for (let i = 0; i < 7; i++) {
  let l; if (i < 2) { l = new THREE.SpotLight(0xffffff, 0, 26, 1.28, 0.55, 1.8); scene.add(l.target); l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = 0.3; l.shadow.camera.far = 26; l.shadow.bias = -0.001; l.shadow.normalBias = 0.03; }
  else l = new THREE.PointLight(0xffffff, 0, 22, 1.8);
  scene.add(l); LIGHTS.push(l);
}
let composer = null;
function initPost() {
  try {
    composer = new THREE.EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new THREE.RenderPass(scene, camera));
    const vp = new THREE.RenderPass(vmScene, vmCam); vp.clear = false; vp.clearDepth = true; composer.addPass(vp);
    composer.addPass(new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.6, 0.82)); composer.addPass(new THREE.OutputPass());
  } catch (e) { console.warn('post-processing unavailable', e); composer = null; }
}
function setQuality(hq) { HQ = hq; flash.castShadow = hq; LIGHTS[0].castShadow = LIGHTS[1].castShadow = hq; try { localStorage.setItem('peachtrees.gfx', hq ? 'high' : 'low'); } catch (e) {} const b = $('btn-gfx'); if (b) b.textContent = 'GRAPHICS: ' + (hq ? 'HIGH' : 'LOW'); }
const muzzleLight = new THREE.PointLight(0xffc070, 0, 14, 1.8); camera.add(muzzleLight); muzzleLight.position.set(0.3, -0.1, -1);
const fxLight = new THREE.PointLight(0xff8040, 0, 30, 1.6); scene.add(fxLight);
let world = new THREE.Group(); scene.add(world);
const fxGroup = new THREE.Group(); scene.add(fxGroup);

// viewmodel pass (drawn over the world so the Lawgiver never clips into walls)
const vmScene = new THREE.Scene(), vmCam = new THREE.PerspectiveCamera(55, 1, 0.01, 10);
vmScene.add(new THREE.AmbientLight(0xffffff, 0.9)); const vmDir = new THREE.DirectionalLight(0xffffff, 1.6); vmDir.position.set(-1, 2, 1); vmScene.add(vmDir);

const GEO = { box: new THREE.BoxGeometry(1, 1, 1), sph: new THREE.SphereGeometry(1, 16, 12), dome: new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), cyl: new THREE.CylinderGeometry(1, 1, 1, 14), oct: new THREE.OctahedronGeometry(1), plane: new THREE.PlaneGeometry(1, 1) };
const matCache = {};
const lam = c => matCache['l' + c] || (matCache['l' + c] = new THREE.MeshLambertMaterial({ color: c }));
const bas = c => matCache['b' + c] || (matCache['b' + c] = new THREE.MeshBasicMaterial({ color: c }));
const glow = c => matCache['g' + c] || (matCache['g' + c] = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
const auraMat = new THREE.MeshBasicMaterial({ color: 0xff2a7a, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false, fog: false });
function part(parent, geo, mat, sx, sy, sz, x, y, z) { const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); parent.add(m); return m; }

// ---------- procedural textures ----------
function canvasTex(w, h, draw) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
function speck(g, w, h, n, a) { for (let i = 0; i < n; i++) { g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.7})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5); } }
const IMG = {}, PBR = {}, MODELS = {}, RIGS = [];
function photoTex(img, srgb) { const t = new THREE.Texture(img); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.needsUpdate = true; return t; }
// physically-based material when the scanned texture set is available, otherwise the old flat one
function pbr(base, map, color) { const s = PBR[base]; return s ? new THREE.MeshStandardMaterial({ map: map || s.diff, color, normalMap: s.nor, roughnessMap: s.rough, roughness: 1, metalness: 0, envMapIntensity: 0.1 }) : new THREE.MeshLambertMaterial({ map, color }); }
async function loadAssets() {
  const A = window.ASSETS; if (!A) return;
  await Promise.all(Object.keys(A.tex).map(n => new Promise(res => { const im = new Image(); im.onload = () => { IMG[n] = im; res(); }; im.onerror = res; im.src = A.tex[n]; })));
  ['wall', 'dirty', 'floor', 'ceil', 'metal'].forEach(b => { if (IMG[b + '_diff'] && IMG[b + '_nor'] && IMG[b + '_rough']) PBR[b] = { diff: photoTex(IMG[b + '_diff'], true), nor: photoTex(IMG[b + '_nor']), rough: photoTex(IMG[b + '_rough']) }; });
  const loader = new THREE.GLTFLoader();
  for (const n in A.models) { try { const bin = atob(A.models[n]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); MODELS[n] = await new Promise((res, rej) => loader.parse(u8.buffer, '', res, rej)); } catch (e) { console.warn('model failed: ' + n, e); } }
}
function photoWall(g, w, h, heavy) {
  g.drawImage(heavy ? IMG.dirty_diff : IMG.wall_diff, 0, 0, w, h);
  for (let i = 0; i < (heavy ? 16 : 7); i++) { const x = Math.random() * w, len = h * (0.2 + Math.random() * 0.6), gr = g.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, `rgba(20,16,12,${heavy ? 0.42 : 0.28})`); gr.addColorStop(1, 'rgba(20,16,12,0)'); g.fillStyle = gr; g.fillRect(x, 0, 3 + Math.random() * 12, len); }
  let gr = g.createLinearGradient(0, h * 0.78, 0, h); gr.addColorStop(0, 'rgba(15,12,10,0)'); gr.addColorStop(1, 'rgba(15,12,10,.6)'); g.fillStyle = gr; g.fillRect(0, h * 0.78, w, h * 0.22);
  gr = g.createLinearGradient(0, 0, 0, h * 0.14); gr.addColorStop(0, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.14);
}
function concrete(g, w, h, heavy) {
  if (IMG.wall_diff && IMG.dirty_diff) return photoWall(g, w, h, heavy);
  g.fillStyle = '#9a9c9e'; g.fillRect(0, 0, w, h); speck(g, w, h, 9000, 0.07);
  for (let i = 0; i < 26; i++) { const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 70, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(30,26,22,${0.05 + Math.random() * 0.12})`); gr.addColorStop(1, 'rgba(30,26,22,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < (heavy ? 22 : 9); i++) { const x = Math.random() * w, len = h * (0.2 + Math.random() * 0.7), gr = g.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, `rgba(25,20,15,${heavy ? 0.5 : 0.3})`); gr.addColorStop(1, 'rgba(25,20,15,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + Math.random() * 7, len); }
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h * 0.5 - 1, w, 3); g.fillRect(w * 0.5 - 1, 0, 3, h); g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h);
  g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, h * 0.5 + 2, w, 1);
  let gr = g.createLinearGradient(0, h * 0.72, 0, h); gr.addColorStop(0, 'rgba(15,12,10,0)'); gr.addColorStop(1, 'rgba(15,12,10,.7)'); g.fillStyle = gr; g.fillRect(0, h * 0.72, w, h * 0.28);
  gr = g.createLinearGradient(0, 0, 0, h * 0.2); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.2);
}
function graffiti(g, w, h, words, cols) {
  words.forEach((t, i) => {
    g.save(); g.translate(w * (0.12 + Math.random() * 0.2), h * (0.3 + i * 0.26 + Math.random() * 0.08)); g.rotate((Math.random() - 0.5) * 0.3);
    const col = cols[i % cols.length]; g.font = `bold ${Math.floor(h * (0.11 + Math.random() * 0.06))}px Impact, "Arial Black", sans-serif`;
    g.globalAlpha = 0.25; g.fillStyle = col; for (let k = 0; k < 60; k++) g.fillRect(Math.random() * w * 0.7, -h * 0.12 + Math.random() * h * 0.16, 2, 2);
    g.globalAlpha = 0.85; g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(t, 0, 0); g.fillStyle = col; g.fillText(t, 0, 0);
    g.globalAlpha = 0.6; for (let k = 0; k < 4; k++) g.fillRect(20 + Math.random() * w * 0.5, 0, 3, 20 + Math.random() * 70);
    g.restore();
  });
}
const TEX = {};
function initTextures() {
  TEX.wall = [canvasTex(1024, 1024, (g, w, h) => concrete(g, w, h, false)), canvasTex(1024, 1024, (g, w, h) => concrete(g, w, h, true)),
    canvasTex(1024, 1024, (g, w, h) => { concrete(g, w, h, true); graffiti(g, w, h, ['MA-MA', 'OWNS U'], ['#c2185b', '#e8e2d0']); }),
    canvasTex(1024, 1024, (g, w, h) => { concrete(g, w, h, false); graffiti(g, w, h, ['SLO-MO', 'NO LAW'], ['#27b0a5', '#e0a020']); }),
    canvasTex(1024, 1024, (g, w, h) => { concrete(g, w, h, true); graffiti(g, w, h, ['JUDGED', 'RED DRAGONZ'], ['#d7d2c2', '#c72a2a']); g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 9; g.beginPath(); g.moveTo(60, h * 0.5); g.lineTo(w - 60, h * 0.62); g.stroke(); })];
  TEX.floor = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#5a5c5f'; g.fillRect(0, 0, w, h); speck(g, w, h, 12000, 0.08);
    for (let i = 0; i < 30; i++) { const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 80, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(10,8,6,${0.1 + Math.random() * 0.25})`); gr.addColorStop(1, 'rgba(10,8,6,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 3; for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * w / 2, 0); g.lineTo(i * w / 2, h); g.moveTo(0, i * h / 2); g.lineTo(w, i * h / 2); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1; for (let i = 0; i < 40; i++) { const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 60); g.stroke(); }
  });
  TEX.ceil = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#3d3f42'; g.fillRect(0, 0, w, h); speck(g, w, h, 4000, 0.08);
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 0, w, 4); g.fillRect(0, 0, 4, h);
    g.fillStyle = '#26282b'; g.fillRect(w * 0.2, 0, 14, h); g.fillRect(w * 0.27, 0, 6, h); g.fillStyle = '#4a3a2c'; g.fillRect(0, h * 0.7, w, 9);
  });
  TEX.crate = canvasTex(256, 256, (g, w, h) => {
    if (IMG.metal_diff) { g.drawImage(IMG.metal_diff, 0, 0, w, h); g.fillStyle = 'rgba(60,70,40,.45)'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(230,220,180,.7)'; g.font = 'bold 34px Impact, sans-serif'; g.fillText('SECTOR 13', 40, 140); return; }
    g.fillStyle = '#5c6048'; g.fillRect(0, 0, w, h); speck(g, w, h, 5000, 0.1);
    g.strokeStyle = '#23251c'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14); g.lineWidth = 6; g.beginPath(); g.moveTo(14, 14); g.lineTo(w - 14, h - 14); g.stroke();
    g.fillStyle = 'rgba(230,220,180,.75)'; g.font = 'bold 30px Impact, sans-serif'; g.fillText('SECTOR 13', 46, 132);
  });
  TEX.shaft = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#07080a'; g.fillRect(0, 0, w, h);
    const cols = 16, rows = 12, cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) {
      g.fillStyle = '#16181c'; g.fillRect(0, r * ch, w, 5); g.fillStyle = '#0d0e11'; g.fillRect(0, r * ch + 5, w, 9);
      for (let cc = 0; cc < cols; cc++) { const p = Math.random(); if (p < 0.62) continue; g.fillStyle = p < 0.8 ? '#e9a54a' : p < 0.92 ? '#9fc4e8' : '#d83c6a'; g.globalAlpha = 0.5 + Math.random() * 0.5; g.fillRect(cc * cw + 6, r * ch + 20, cw - 12, ch - 28); g.globalAlpha = 1; }
    }
  });
}
function stencilTex(floor) {
  return canvasTex(1024, 1024, (g, w, h) => {
    concrete(g, w, h, false); g.scale(w / 512, h / 512); w = h = 512;
    g.fillStyle = 'rgba(240,235,220,.82)'; g.font = 'bold 150px Impact, "Arial Black", sans-serif'; g.textAlign = 'center'; g.fillText(String(floor).padStart(3, '0'), w / 2, 300);
    g.font = 'bold 44px Impact, sans-serif'; g.fillText('PEACH TREES · LEVEL', w / 2, 150);
    for (let i = -1; i < 14; i++) { g.fillStyle = i % 2 ? '#d9a514' : '#151515'; g.beginPath(); g.moveTo(i * 44, 400); g.lineTo(i * 44 + 44, 400); g.lineTo(i * 44 + 22, 440); g.lineTo(i * 44 - 22, 440); g.fill(); }
    speck(g, w, h, 5000, 0.12);
  });
}

// ---------- models ----------
// Characters are sculpted from smooth primitives (ellipsoids, limb segments with ball joints) and merged into a
// handful of vertex-coloured meshes per figure, so they are rounder AND cheaper to draw than separate boxes.
const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _E = new THREE.Euler(), _S = new THREE.Vector3(), _T = new THREE.Vector3(), _V = new THREE.Vector3(), _NM = new THREE.Matrix3(), _C = new THREE.Color(), _UP = new THREE.Vector3(0, 1, 0), _D = new THREE.Vector3();
class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  put(geo, color, quat) {
    _M.compose(_T, quat, _S); _NM.getNormalMatrix(_M); _C.setHex(color);
    const pa = geo.attributes.position, na = geo.attributes.normal, ix = geo.index, base = this.p.length / 3;
    for (let k = 0; k < pa.count; k++) { _V.fromBufferAttribute(pa, k).applyMatrix4(_M); this.p.push(_V.x, _V.y, _V.z); _V.fromBufferAttribute(na, k).applyMatrix3(_NM).normalize(); this.n.push(_V.x, _V.y, _V.z); this.c.push(_C.r, _C.g, _C.b); }
    for (let k = 0; k < ix.count; k++) this.i.push(ix.getX(k) + base);
    return this;
  }
  add(geo, color, sx, sy, sz, x, y, z, rx, ry, rz) { _S.set(sx, sy, sz); _T.set(x, y, z); _Q.setFromEuler(_E.set(rx || 0, ry || 0, rz || 0)); return this.put(geo, color, _Q); }
  seg(color, r, ax, ay, az, bx, by, bz) {
    _D.set(bx - ax, by - ay, bz - az); const len = _D.length(); _D.normalize(); _Q.setFromUnitVectors(_UP, _D); _S.set(r, len, r); _T.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); this.put(GEO.cyl, color, _Q);
    this.add(GEO.sph, color, r, r, r, ax, ay, az); return this.add(GEO.sph, color, r, r, r, bx, by, bz);
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
const figMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const shadowTex = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
function addShadow(g, r) { const s = new THREE.Mesh(GEO.plane, shadowMat); s.rotation.x = -Math.PI / 2; s.scale.set(r, r, 1); s.position.y = 0.025; g.add(s); return s; }
const shade = (c, k) => { _C.setHex(c).multiplyScalar(k); return _C.getHex(); };

function buildGun(b, len, x, y, z0) {
  const dk = 0x15161a, md = 0x2b2e34, mz = z0 + len;
  if (len >= 0.9) { // rotary cannon carried at the hip
    b.add(GEO.box, md, 0.13, 0.15, 0.3, x, y, z0 + 0.12); b.add(GEO.cyl, dk, 0.06, len * 0.75, 0.06, x, y, z0 + len * 0.6, Math.PI / 2);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; b.add(GEO.cyl, 0x0b0b0d, 0.014, len * 0.8, 0.014, x + Math.cos(a) * 0.045, y + Math.sin(a) * 0.045, z0 + len * 0.6, Math.PI / 2); }
    b.add(GEO.cyl, md, 0.07, 0.03, 0.07, x, y, mz - 0.04, Math.PI / 2); b.add(GEO.box, 0x4a3d18, 0.16, 0.2, 0.14, x - 0.14, y - 0.1, z0 + 0.1);
  } else if (len >= 0.5) { // rifle / shotgun
    b.add(GEO.box, md, 0.05, 0.085, len * 0.55, x, y, z0 + len * 0.3); b.add(GEO.cyl, dk, 0.016, len * 0.5, 0.016, x, y + 0.012, z0 + len * 0.75, Math.PI / 2);
    b.add(GEO.cyl, md, 0.024, len * 0.28, 0.024, x, y - 0.025, z0 + len * 0.62, Math.PI / 2); b.add(GEO.box, dk, 0.04, 0.15, 0.06, x, y - 0.1, z0 + len * 0.32, -0.2);
    b.add(GEO.box, dk, 0.04, 0.1, 0.05, x, y - 0.08, z0 + 0.04, 0.3); b.add(GEO.box, md, 0.045, 0.075, 0.2, x, y - 0.015, z0 - 0.12); b.add(GEO.box, dk, 0.02, 0.025, 0.1, x, y + 0.055, z0 + len * 0.3);
  } else { // pistol / Lawgiver
    b.add(GEO.box, md, 0.045, 0.07, len, x, y + 0.01, z0 + len / 2); b.add(GEO.box, dk, 0.04, 0.045, len * 0.6, x, y - 0.04, z0 + len * 0.6); b.add(GEO.box, dk, 0.04, 0.12, 0.055, x, y - 0.07, z0 + 0.03, 0.25);
    b.add(GEO.cyl, 0x0b0b0d, 0.013, 0.05, 0.013, x, y + 0.012, mz, Math.PI / 2);
  }
}
const figCache = new Map();
function buildFigure(k) {
  const b = new Builder(), top = k.top, skin = k.skin, legs = k.legs, armoured = k.helmet !== undefined, boots = 0x0d0d0f, glove = armoured ? 0x16181b : skin;
  // torso
  b.add(GEO.sph, legs, 0.19, 0.14, 0.145, 0, 0.95, 0);
  b.add(GEO.sph, top, 0.195, 0.2, 0.14, 0, 1.12, 0); b.add(GEO.sph, top, 0.245, 0.19, 0.16, 0, 1.33, 0.005);
  b.add(GEO.cyl, k.belt || 0x101012, 0.2, 0.05, 0.15, 0, 1.0, 0);
  b.add(GEO.sph, top, 0.09, 0.085, 0.09, 0.26, 1.43, 0); b.add(GEO.sph, top, 0.09, 0.085, 0.09, -0.26, 1.43, 0);
  if (armoured) { const v = shade(top, 1.9) || 0x2c3038; b.add(GEO.sph, v, 0.22, 0.17, 0.1, 0, 1.33, 0.085); b.add(GEO.sph, v, 0.17, 0.11, 0.07, 0, 1.12, 0.085); b.add(GEO.sph, v, 0.21, 0.2, 0.08, 0, 1.3, -0.1); b.add(GEO.box, 0x1a1c20, 0.07, 0.07, 0.05, 0.13, 1.02, 0.13); b.add(GEO.box, 0x1a1c20, 0.07, 0.07, 0.05, -0.13, 1.02, 0.13); }
  else { b.add(GEO.sph, shade(top, 0.7), 0.1, 0.05, 0.1, 0, 1.47, 0.02); }
  if (armoured && k.padL !== undefined && k.visor) { b.add(GEO.sph, 0xc9a531, 0.045, 0.05, 0.02, -0.1, 1.37, 0.16); b.add(GEO.cyl, 0xc9a531, 0.012, 0.3, 0.012, 0.06, 1.25, 0.165, 0, 0, 0.5); }
  // head
  b.seg(skin, 0.05, 0, 1.45, 0, 0, 1.56, 0.005);
  b.add(GEO.sph, skin, 0.105, 0.125, 0.118, 0, 1.655, 0.01); b.add(GEO.sph, skin, 0.085, 0.07, 0.09, 0, 1.59, 0.03);
  b.add(GEO.sph, skin, 0.02, 0.026, 0.024, 0, 1.635, 0.125); b.add(GEO.sph, skin, 0.02, 0.035, 0.012, 0.105, 1.65, 0.01); b.add(GEO.sph, skin, 0.02, 0.035, 0.012, -0.105, 1.65, 0.01);
  b.add(GEO.box, shade(skin, 0.35), 0.06, 0.008, 0.01, 0, 1.585, 0.112);
  if (armoured) {
    b.add(GEO.dome, k.helmet, 0.128, 0.14, 0.14, 0, 1.665, 0.005, -0.12); b.add(GEO.box, k.helmet, 0.03, 0.12, 0.13, 0.112, 1.63, 0.0); b.add(GEO.box, k.helmet, 0.03, 0.12, 0.13, -0.112, 1.63, 0.0);
    b.add(GEO.box, k.visor || 0x1c1c20, 0.19, 0.04, 0.03, 0, 1.665, 0.115); b.add(GEO.box, k.helmet, 0.035, 0.1, 0.03, 0, 1.72, 0.125); b.add(GEO.box, k.helmet, 0.21, 0.025, 0.05, 0, 1.69, 0.12);
  } else {
    b.add(GEO.sph, 0xe8e4dc, 0.017, 0.012, 0.01, 0.04, 1.672, 0.108); b.add(GEO.sph, 0xe8e4dc, 0.017, 0.012, 0.01, -0.04, 1.672, 0.108);
    b.add(GEO.sph, 0x0a0a0a, 0.009, 0.01, 0.008, 0.04, 1.672, 0.115); b.add(GEO.sph, 0x0a0a0a, 0.009, 0.01, 0.008, -0.04, 1.672, 0.115);
    const hair = k.hair === undefined ? 0x1a1a1a : k.hair;
    b.add(GEO.box, shade(hair, 0.8), 0.035, 0.008, 0.01, 0.04, 1.692, 0.108, 0, 0, -0.12); b.add(GEO.box, shade(hair, 0.8), 0.035, 0.008, 0.01, -0.04, 1.692, 0.108, 0, 0, 0.12);
    b.add(GEO.dome, hair, 0.112, 0.133, 0.126, 0, 1.662, 0.0, -0.32);
    if (k.long) { b.add(GEO.sph, hair, 0.1, 0.17, 0.06, 0, 1.56, -0.08); b.add(GEO.sph, hair, 0.035, 0.14, 0.06, 0.1, 1.58, -0.01); b.add(GEO.sph, hair, 0.035, 0.14, 0.06, -0.1, 1.58, -0.01); b.add(GEO.box, 0x7a1a22, 0.012, 0.1, 0.01, 0.05, 1.63, 0.105, 0, 0, 0.25); }
  }
  if (k.padL !== undefined) { b.add(GEO.sph, k.padL, 0.125, 0.07, 0.14, -0.285, 1.49, 0, 0, 0, 0.25); b.add(GEO.sph, shade(k.padL, 0.6), 0.13, 0.03, 0.145, -0.29, 1.465, 0, 0, 0, 0.25); }
  if (k.padR !== undefined) { b.add(GEO.sph, k.padR, 0.125, 0.07, 0.14, 0.285, 1.49, 0, 0, 0, -0.25); b.add(GEO.sph, shade(k.padR, 0.6), 0.13, 0.03, 0.145, 0.29, 1.465, 0, 0, 0, -0.25); }
  // arms
  let muzzle = 0;
  const arm = (sx, ex, ey, ez, hx, hy, hz) => { b.seg(top, 0.058, sx, 1.42, 0, ex, ey, ez); b.seg(armoured ? top : skin, 0.047, ex, ey, ez, hx, hy, hz); b.add(GEO.sph, glove, 0.05, 0.055, 0.06, hx, hy, hz); if (armoured) b.seg(shade(top, 1.9), 0.056, (ex + hx) / 2, (ey + hy) / 2, (ez + hz) / 2, hx, hy, hz); };
  if (k.gun) {
    const big = k.gun >= 0.9, gy = big ? 1.08 : 1.31, gx = big ? 0.2 : 0.15, z0 = big ? 0.22 : 0.4;
    if (big) { arm(0.27, 0.31, 1.2, -0.02, 0.24, 1.06, 0.2); arm(-0.27, -0.24, 1.2, 0.12, 0.06, 1.1, 0.42); }
    else if (k.gun >= 0.5) { arm(0.27, 0.29, 1.2, 0.1, 0.16, 1.24, 0.38); arm(-0.27, -0.22, 1.19, 0.2, 0.1, 1.26, 0.4 + k.gun * 0.55); }
    else { arm(0.27, 0.28, 1.24, 0.16, 0.16, 1.3, 0.42); arm(-0.27, -0.2, 1.2, 0.2, 0.1, 1.27, 0.41); }
    buildGun(b, k.gun, gx, gy, z0); muzzle = { x: gx, y: gy + 0.01, z: z0 + k.gun + 0.08 };
  } else { arm(0.27, 0.32, 1.16, -0.02, 0.3, 0.92, 0.06); arm(-0.27, -0.32, 1.16, -0.02, -0.3, 0.92, 0.06); }
  // legs (hip-local and knee-local so they can swing)
  const th = new Builder().seg(legs, 0.088, 0, 0, 0, 0, -0.42, 0.01);
  const sh = new Builder().seg(legs, 0.068, 0, 0, 0.01, 0, -0.38, 0); sh.add(GEO.sph, boots, 0.075, 0.06, 0.14, 0, -0.44, 0.05); sh.add(GEO.cyl, boots, 0.075, 0.14, 0.08, 0, -0.36, 0.0);
  if (armoured) { sh.add(GEO.sph, shade(top, 1.9), 0.075, 0.08, 0.06, 0, 0, 0.05); sh.add(GEO.sph, shade(top, 1.9), 0.07, 0.16, 0.04, 0, -0.2, 0.05); }
  return { body: b.build(), thigh: th.build(), shin: sh.build(), muzzle };
}
// ---- high-detail skinned characters (Mixamo rigs) ----
const RIGDEF = { thug: { paint: 0x6e5a44 }, gunner: { paint: 0x4f5c3e }, shotgun: { paint: 0x6a2f29 }, heavy: { paint: 0x4c535e, visor: 0x101216, metal: 0.32 }, elite: { paint: 0x1f1f24, visor: 0xff2040, glow: 1, metal: 0.35 }, judge: { paint: 0x16181d, visor: 0xff1020, glow: 1, metal: 0.3 }, bigjoe: { paint: 0x5c452a }, lex: { paint: 0x16181d, visor: 0xff1020, glow: 1, metal: 0.3 }, kaplan: { paint: 0x1c1f26, visor: 0xff1020, glow: 1, metal: 0.3 }, caleb: { paint: 0x261c1f, visor: 0xff6020, glow: 1, metal: 0.3 }, mama: { model: 'michelle', tint: 0x7c444c } };
let soldierPix = null;
function repaint(k) {   // returns { map, orm } : armour plates repainted, cloth left alone, wear and grime kept from the source texture
  if (!soldierPix) { const body = []; MODELS.soldier.scene.traverse(o => { if (o.isMesh && !/visor/i.test(o.material.name)) body.push(o); }); const img = body[0] && body[0].material.map && body[0].material.map.image; if (!img) return null; const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, 1024, 1024); soldierPix = g.getImageData(0, 0, 1024, 1024); }
  const W = 1024, src = soldierPix.data, c1 = document.createElement('canvas'), c2 = document.createElement('canvas'); c1.width = c1.height = c2.width = c2.height = W;
  const g1 = c1.getContext('2d'), g2 = c2.getContext('2d'), d1 = g1.createImageData(W, W), d2 = g2.createImageData(W, W), o1 = d1.data, o2 = d2.data;
  const pr = (k.paint >> 16 & 255), pg = (k.paint >> 8 & 255), pb = (k.paint & 255), metal = k.metal === undefined ? 0.12 : k.metal, rnd = mulberry32(k.paint + 7);
  for (let i = 0; i < src.length; i += 4) {
    const r = src[i], g = src[i + 1], b = src[i + 2], lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
    let a = clamp((lum - 0.3) / 0.22, 0, 1); a = a * a * (3 - 2 * a);                       // armour-plate mask from brightness
    const detail = Math.min(1.22, lum / 0.8), chip = rnd() < 0.012 ? 0.5 : 1, m = a * 0.92 * chip;
    o1[i] = (r * (1 - m) + pr * detail * m) * 0.92; o1[i + 1] = (g * (1 - m) + pg * detail * m) * 0.92; o1[i + 2] = (b * (1 - m) + pb * detail * m) * 0.92; o1[i + 3] = 255;
    const rough = 0.95 - a * 0.33 + (1 - chip) * 0.2 + (rnd() - 0.5) * 0.08;
    o2[i] = 255; o2[i + 1] = clamp(rough, 0.2, 1) * 255; o2[i + 2] = a * metal * 255 * (chip < 1 ? 2.2 : 1); o2[i + 3] = 255;
  }
  g1.putImageData(d1, 0, 0); g2.putImageData(d2, 0, 0);
  const mk = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  return { map: mk(c1, true), orm: mk(c2, false) };
}
for (const k in RIGDEF) Object.assign(ETYPES[k].look, RIGDEF[k]);
const rigMats = new Map(), gearCache = new Map(), gearMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.75, envMapIntensity: 0.7 });
function rigMat(k, orig) {
  const key = orig.uuid; let m = rigMats.get(k); if (!m) rigMats.set(k, m = {}); if (m[key]) return m[key];
  const mm = orig.clone();
  if (/visor/i.test(orig.name)) { if (k.visor !== undefined) { mm.color.setHex(k.visor); if (k.glow) { mm.map = null; mm.emissive.setHex(k.visor); mm.emissiveIntensity = 1.4; } } }
  else if (k.paint !== undefined && orig.map) { const t = repaint(k); if (t) { mm.map = t.map; mm.roughnessMap = mm.metalnessMap = t.orm; mm.roughness = 1; mm.metalness = 1; mm.color.setHex(0xffffff); } }
  else if (k.tint !== undefined) mm.color.multiply(_C.setHex(k.tint));
  mm.envMapIntensity = 0.3; if (mm.normalScale) mm.normalScale.set(1.3, 1.3);
  return m[key] = mm;
}
function gunPose(k) { const big = k.gun >= 0.9; return big ? { gx: 0.2, gy: 1.02, z0: 0.2, R: [0.22, 1.0, 0.16], L: [0.08, 1.04, 0.42] } : k.gun >= 0.5 ? { gx: 0.12, gy: 1.33, z0: 0.36, R: [0.13, 1.25, 0.36], L: [0.1, 1.3, 0.36 + k.gun * 0.42] } : { gx: 0.1, gy: 1.36, z0: 0.46, R: [0.1, 1.31, 0.47], L: [0.06, 1.29, 0.46] }; }
function makeRigged(k) {
  const src = MODELS[k.model || 'soldier'] || MODELS.soldier, g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const m = THREE.SkeletonUtils.clone(src.scene), B = {}; body.add(m);
  m.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.material = rigMat(k, o.material); } else if (o.isBone) B[o.name.replace(/^mixamorig:?/, '')] = o; });
  let gear = gearCache.get(k), gp = k.gun ? gunPose(k) : null;
  if (gear === undefined) {
    const b = new Builder(); let any = false;
    if (k.gun) { buildGun(b, k.gun, gp.gx, gp.gy, gp.z0); any = true; }
    if (k.padL !== undefined) { b.add(GEO.sph, k.padL, 0.115, 0.06, 0.13, -0.215, 1.5, -0.02, 0, 0, 0.3); b.add(GEO.sph, shade(k.padL, 0.55), 0.12, 0.025, 0.135, -0.22, 1.48, -0.02, 0, 0, 0.3); any = true; }
    if (k.padR !== undefined) { b.add(GEO.sph, k.padR, 0.115, 0.06, 0.13, 0.215, 1.5, -0.02, 0, 0, -0.3); b.add(GEO.sph, shade(k.padR, 0.55), 0.12, 0.025, 0.135, 0.22, 1.48, -0.02, 0, 0, -0.3); any = true; }
    gear = any ? b.build() : null; gearCache.set(k, gear);
  }
  if (gear) { const gm = new THREE.Mesh(gear, gearMat); gm.castShadow = true; body.add(gm); }
  const mixer = new THREE.AnimationMixer(m), act = {};
  const foreign = src !== MODELS.soldier;
  ['Idle', 'Walk', 'Run'].forEach(n => { const c = rigClip(n, foreign); if (c) act[n.toLowerCase()] = mixer.clipAction(c); });
  act.idle.play(); mixer.update(Math.random() * 1.9);
  let fl = null; if (gp) { fl = part(body, GEO.sph, glow(0xffd080), 0.11, 0.11, 0.3, gp.gx, gp.gy + 0.01, gp.z0 + k.gun + 0.18); fl.visible = false; }
  const aura = part(g, GEO.sph, auraMat, 0.5, 0.95, 0.5, 0, 0.95, 0); aura.visible = false; aura.renderOrder = 999;
  addShadow(g, 1.1); g.scale.setScalar(k.scale || 1);
  const rig = { mixer, act, cur: 'idle', B, body, g, gun: k.gun || 0, dead: false, tR: gp ? new THREE.Vector3(...gp.R) : null, tL: gp ? new THREE.Vector3(...gp.L) : null };
  RIGS.push(rig); g.userData = { body, flash: fl, aura, rig };
  return g;
}
const clipCache = {};
// Animations come from the soldier. Other Mixamo rigs share its bone names, but their armature is oriented
// differently, so for those the root (hips) tracks are dropped and only limb rotations are borrowed.
function rigClip(n, foreign) {
  const key = n + (foreign ? '_f' : ''); if (clipCache[key] !== undefined) return clipCache[key];
  let c = THREE.AnimationClip.findByName(MODELS.soldier.animations, n) || null;
  if (c && foreign) { c = c.clone(); c.tracks = c.tracks.filter(t => !/Hips\./.test(t.name)); }
  return clipCache[key] = c;
}
function setAnim(r, name, ts) { const a = r.act[name]; if (!a) return; a.timeScale = ts || 1; if (r.cur === name) return; r.act[r.cur].fadeOut(0.2); a.reset().fadeIn(0.2).play(); r.cur = name; }
const _ia = new THREE.Vector3(), _ib = new THREE.Vector3(), _ic = new THREE.Vector3(), _it = new THREE.Vector3(), _ip = new THREE.Vector3(), _ie = new THREE.Vector3(), _iq = new THREE.Quaternion(), _iw = new THREE.Quaternion(), _iz = new THREE.Quaternion();
function aimBone(bone, child, dir) {   // swing `bone` so the bone->child direction matches world-space `dir`
  bone.getWorldPosition(_ia); child.getWorldPosition(_ib); _ib.sub(_ia).normalize();
  _iq.setFromUnitVectors(_ib, dir); bone.getWorldQuaternion(_iw).premultiply(_iq); bone.parent.getWorldQuaternion(_iz).invert(); bone.quaternion.copy(_iz.multiply(_iw));
}
function ikArm(r, side, tLocal, poleX) {  // analytic two-bone IK: put the hand on the weapon
  const up = r.B[side + 'Arm'], fo = r.B[side + 'ForeArm'], ha = r.B[side + 'Hand']; if (!up || !fo || !ha) return;
  _it.copy(tLocal).applyMatrix4(r.body.matrixWorld); _ip.set(poleX, -1, -0.35).transformDirection(r.body.matrixWorld);
  const S = up.getWorldPosition(_ic).clone(), l1 = S.distanceTo(fo.getWorldPosition(_ia)), l2 = fo.getWorldPosition(_ia).distanceTo(ha.getWorldPosition(_ib));
  const dir = _it.sub(S), d = clamp(dir.length(), 0.05, (l1 + l2) * 0.985); dir.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _ip.addScaledVector(dir, -_ip.dot(dir)).normalize();
  _ie.copy(dir).multiplyScalar(a).addScaledVector(_ip, h);                 // elbow, relative to shoulder
  const T = dir.clone().multiplyScalar(d).sub(_ie).normalize();             // elbow -> hand
  aimBone(up, fo, _ie.normalize()); aimBone(fo, ha, T);
}
function updateRigs(dt) {
  for (const r of RIGS) {
    if (r.dead) continue; const p = r.g.position; if (hyp(p.x - P.x, p.z - P.z) > 50) continue;
    r.mixer.update(dt);
    if (r.gun) { r.body.updateWorldMatrix(true, false); ikArm(r, 'Right', r.tR, 0.7); ikArm(r, 'Left', r.tL, -0.7); }
  }
}
function makeHumanoid(k) {
  if (MODELS.soldier) return makeRigged(k);
  let f = figCache.get(k); if (!f) { f = buildFigure(k); figCache.set(k, f); }
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  body.add(new THREE.Mesh(f.body, figMat));
  const mk = x => { const hip = new THREE.Group(); hip.position.set(x, 0.92, 0); hip.add(new THREE.Mesh(f.thigh, figMat)); const knee = new THREE.Group(); knee.position.set(0, -0.42, 0.01); knee.add(new THREE.Mesh(f.shin, figMat)); hip.add(knee); body.add(hip); return [hip, knee]; };
  const [legL, kneeL] = mk(-0.1), [legR, kneeR] = mk(0.1);
  let fl = null;
  if (f.muzzle) { fl = part(body, GEO.sph, glow(0xffd080), 0.11, 0.11, 0.3, f.muzzle.x, f.muzzle.y, f.muzzle.z + 0.1); fl.visible = false; }
  if (k.eyes) { part(body, GEO.sph, bas(k.eyes), 0.022, 0.016, 0.012, 0.04, 1.672, 0.112); part(body, GEO.sph, bas(k.eyes), 0.022, 0.016, 0.012, -0.04, 1.672, 0.112); }
  const aura = part(g, GEO.sph, auraMat, 0.5, 0.95, 0.5, 0, 0.95, 0); aura.visible = false; aura.renderOrder = 999;
  addShadow(g, 1.1);
  g.scale.setScalar(k.scale || 1);
  g.userData = { body, legL, legR, kneeL, kneeR, flash: fl, aura };
  return g;
}
function legAnim(u, s, spd) { if (u.rig) { spd = spd || 3; if (spd > 3.1) setAnim(u.rig, 'run', spd / 4.4); else setAnim(u.rig, 'walk', spd / 1.75); return; } u.legL.rotation.x = s; u.legR.rotation.x = -s; u.kneeL.rotation.x = 0.15 + Math.max(0, -s) * 1.3; u.kneeR.rotation.x = 0.15 + Math.max(0, s) * 1.3; u.body.position.y = -Math.abs(s) * 0.035; }
function legRest(u) { if (u.rig) { setAnim(u.rig, 'idle', 1); return; } u.legL.rotation.x *= 0.8; u.legR.rotation.x *= 0.8; u.kneeL.rotation.x *= 0.8; u.kneeR.rotation.x *= 0.8; u.body.position.y *= 0.8; }
let turretGeo = null;
function makeTurret() {
  if (!turretGeo) {
    const dk = 0x141518, md = 0x30343a, base = new Builder(), bd = new Builder(), br = new Builder();
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 0.5; base.seg(dk, 0.035, 0, 0.88, 0, Math.sin(a) * 0.62, 0.03, Math.cos(a) * 0.62); base.add(GEO.cyl, md, 0.07, 0.03, 0.07, Math.sin(a) * 0.62, 0.015, Math.cos(a) * 0.62); }
    base.add(GEO.cyl, md, 0.08, 0.16, 0.08, 0, 0.9, 0);
    bd.add(GEO.box, md, 0.2, 0.2, 0.46, 0, 1.05, -0.05); bd.add(GEO.cyl, dk, 0.12, 0.16, 0.12, 0, 1.05, 0.22, Math.PI / 2); bd.add(GEO.box, 0x4d4018, 0.26, 0.26, 0.3, -0.26, 0.98, -0.05); bd.add(GEO.box, 0x6a5a22, 0.07, 0.03, 0.2, -0.12, 1.1, 0.02, 0, 0, 0.5);
    bd.seg(dk, 0.02, 0.06, 1.1, -0.28, 0.14, 1.16, -0.46); bd.seg(dk, 0.02, -0.06, 1.1, -0.28, -0.14, 1.16, -0.46); bd.add(GEO.box, md, 0.3, 0.3, 0.03, 0, 1.12, 0.28);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; br.add(GEO.cyl, 0x0c0c0e, 0.02, 1.0, 0.02, Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06); }
    br.add(GEO.cyl, md, 0.09, 0.04, 0.09, 0, 0.45, 0); br.add(GEO.cyl, md, 0.09, 0.04, 0.09, 0, 0.1, 0); br.add(GEO.cyl, dk, 0.03, 1.0, 0.03, 0, 0, 0);
    turretGeo = { base: base.build(), body: bd.build(), barrel: br.build() };
  }
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body); g.add(new THREE.Mesh(turretGeo.base, figMat)); body.add(new THREE.Mesh(turretGeo.body, figMat));
  const b = new THREE.Mesh(turretGeo.barrel, figMat); b.position.set(0, 1.05, 0.8); b.rotation.x = Math.PI / 2; body.add(b);
  const fl = part(body, GEO.sph, glow(0xffd080), 0.2, 0.2, 0.45, 0, 1.05, 1.45); fl.visible = false;
  const aura = part(g, GEO.sph, auraMat, 0.6, 0.7, 0.6, 0, 0.8, 0); aura.visible = false; aura.renderOrder = 999;
  addShadow(g, 1.6);
  g.userData = { body, flash: fl, aura, barrel: b };
  return g;
}
ETYPES.mama.look.long = true;
const AWARE = 20;   // passive psychic awareness radius (metres)
const NPC_LOOK = {
  dredd: { paint: 0x14161b, metal: 0.3, visor: 0xc01018, glow: 1, skin: 0xb08c70, top: 0x14161b, legs: 0x14161b, helmet: 0x0b0c0f, visor: 0xa0101a, padL: 0xc9a531, padR: 0x2f7a38, gun: 0.4, scale: 1.12 },
  kay: { paint: 0x7a4a26, skin: 0xa07a5c, top: 0x5a3020, legs: 0x1c1c1c, hair: 0x101010, scale: 1 },
  medic: { paint: 0xb9c4bc, visor: 0x2a8a5a, skin: 0xc8a888, top: 0xd8e2dc, legs: 0x3d6a58, hair: 0x4a3a2a, scale: 1 },
  techie: { paint: 0x3c4a5c, visor: 0x39e6ff, glow: 1, skin: 0xb8a090, top: 0x3a4250, legs: 0x22252c, hair: 0x15151a, eyes: 0x39e6ff, scale: 0.96 }
};

// viewmodel: Lawgiver MK II in Anderson's gauntlet
const vm = new THREE.Group(); vmScene.add(vm);
const vmGun = new THREE.Group(); vm.add(vmGun); vmGun.scale.setScalar(0.8);
{
  const b = new Builder(), dk = 0x14161a, md = 0x2a2d33, lt = 0x3a3e46;
  b.add(GEO.box, md, 0.058, 0.062, 0.4, 0, 0.04, 0); b.add(GEO.box, lt, 0.05, 0.012, 0.36, 0, 0.076, 0);
  b.add(GEO.box, dk, 0.052, 0.05, 0.3, 0, -0.012, 0.03); b.add(GEO.box, dk, 0.06, 0.07, 0.13, 0, -0.035, -0.135);
  b.add(GEO.cyl, 0x08080a, 0.02, 0.06, 0.02, 0, 0.04, -0.22, Math.PI / 2); b.add(GEO.cyl, 0x08080a, 0.013, 0.05, 0.013, 0, -0.03, -0.215, Math.PI / 2);
  b.add(GEO.box, lt, 0.064, 0.03, 0.05, 0, 0.04, -0.15); b.add(GEO.box, lt, 0.064, 0.03, 0.03, 0, 0.04, 0.16);
  b.add(GEO.box, md, 0.042, 0.13, 0.06, 0, -0.09, -0.03, -0.12); b.add(GEO.box, dk, 0.046, 0.02, 0.066, 0, -0.155, -0.04, -0.12);
  b.add(GEO.box, dk, 0.014, 0.01, 0.1, 0, -0.075, 0.07); b.add(GEO.box, dk, 0.014, 0.05, 0.01, 0, -0.055, 0.025);
  b.add(GEO.box, dk, 0.05, 0.17, 0.07, 0, -0.11, 0.155, 0.3); b.add(GEO.box, lt, 0.016, 0.014, 0.02, 0, 0.088, 0.175); b.add(GEO.box, lt, 0.01, 0.016, 0.02, 0, 0.088, -0.18);
  // gloved hand, cuff and sleeve
  const gl = 0x191b1f;
  b.add(GEO.sph, gl, 0.05, 0.065, 0.055, 0.005, -0.105, 0.165); 
  for (let i = 0; i < 3; i++) b.seg(gl, 0.017, 0.03, -0.085 - i * 0.034, 0.15, -0.012, -0.08 - i * 0.034, 0.105);
  b.seg(gl, 0.017, 0.03, -0.055, 0.14, -0.005, -0.06, 0.06); b.seg(gl, 0.02, -0.03, -0.05, 0.19, -0.034, -0.03, 0.11);
  b.seg(0x2f7a38, 0.06, 0.02, -0.16, 0.23, 0.045, -0.21, 0.34); b.seg(0x1f5527, 0.064, 0.045, -0.21, 0.34, 0.05, -0.22, 0.36);
  b.seg(0x15171c, 0.055, 0.05, -0.22, 0.36, 0.12, -0.36, 0.75);
  vmGun.add(new THREE.Mesh(b.build(), figMat));
}
const vmStrip = part(vmGun, GEO.box, new THREE.MeshBasicMaterial({ color: 0xffd27a }), 0.062, 0.018, 0.13, 0, 0.04, 0.03);
const vmFlash = part(vmGun, GEO.sph, new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }), 0.06, 0.06, 0.12, 0, 0.03, -0.31); vmFlash.visible = false;

// =====================================================================================
//  STATE
// =====================================================================================
const G = { state: 'menu', li: 0, diffKey: 'street', diff: DIFFS.street, L: null, enemies: [], pickups: [], projs: [], timers: [], inds: [], flags: {}, barrelsGone: [], exitOpen: false, time: 0, shake: 0, subs: [], subT: 0, bossList: [], stats: { kills: 0, shots: 0, hits: 0, time: 0, deaths: 0 }, lvl: { kills: 0, shots: 0, hits: 0, time: 0 }, npc: null, dredd: null, summonId: 1000, introDone: false };
const P = { x: 0, z: 0, y: 0, vy: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, hp: 100, armor: 25, maxArmor: 100, psi: 100, ammo: {}, mag: 24, unlocked: ['std', 'stun'], mode: 'std', dmgMul: 1, capMul: 1, slomo: 0, fireT: 0, reloadT: 0, bob: 0, recoil: 0, senseT: 0, slowT: 0, hurtT: 0, flashT: 0, lastHurt: 0 };
const keys = {}; let mouseDown = false, firePressed = false;
let grid = null, N = 0, flow = null, lastCell = -1, seen = null, lampMeshes = [], barrelMeshes = {}, exitPad = null, exitBeam = null;
const modeById = {}; MODES.forEach(m => modeById[m.id] = m);
const magSize = () => Math.round(24 * P.capMul), maxAmmo = id => Math.round(modeById[id].max * P.capMul);
function resetPlayer() { Object.assign(P, { hp: 100, armor: 25, maxArmor: 100, psi: 100, ammo: { std: 96, stun: 8 }, mag: 24, unlocked: ['std', 'stun'], mode: 'std', dmgMul: 1, capMul: 1, slomo: 1 }); }

const cellAt = (x, z) => (x < 0 || z < 0 || x >= N || z >= N) ? T_WALL : grid[z * N + x];
const walkable = (x, z) => { const t = cellAt(x, z); return t === T_FLOOR || t === T_EXIT; };
const cellOf = v => Math.floor(v / CELL);
function blockedAt(wx, wz, r) { const x0 = cellOf(wx - r), x1 = cellOf(wx + r), z0 = cellOf(wz - r), z1 = cellOf(wz + r); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (!walkable(x, z)) return true; return false; }
function moveEnt(o, dx, dz, r) { if (!blockedAt(o.x + dx, o.z, r)) o.x += dx; if (!blockedAt(o.x, o.z + dz, r)) o.z += dz; }

// 3D ray against the cell grid. Returns distance to first solid thing.
function rayGrid(ox, oy, oz, dx, dy, dz, maxT) {
  let cx = cellOf(ox), cz = cellOf(oz), t = 0;
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, tdx = dx !== 0 ? Math.abs(CELL / dx) : 1e9, tdz = dz !== 0 ? Math.abs(CELL / dz) : 1e9;
  let tmx = dx !== 0 ? (dx > 0 ? (cx + 1) * CELL - ox : ox - cx * CELL) / Math.abs(dx) : 1e9, tmz = dz !== 0 ? (dz > 0 ? (cz + 1) * CELL - oz : oz - cz * CELL) / Math.abs(dz) : 1e9;
  for (let i = 0; i < 160; i++) {
    const tNext = Math.min(tmx, tmz), type = cellAt(cx, cz);
    // floor / ceiling inside this cell
    if (type !== T_VOID && dy !== 0) { const tp = dy < 0 ? (0 - oy) / dy : (WALL_H - oy) / dy; if (tp >= t && tp <= tNext && tp <= maxT) return { t: tp, hit: 'plane', cx, cz }; }
    if (tmx < tmz) { t = tmx; tmx += tdx; cx += sx; } else { t = tmz; tmz += tdz; cz += sz; }
    if (t > maxT) break;
    const c2 = cellAt(cx, cz);
    if (c2 === T_WALL) return { t, hit: T_WALL, cx, cz };
    if (c2 === T_CRATE || c2 === T_BARREL) { const y0 = oy + dy * t, y1 = oy + dy * Math.min(tmx, tmz); if (Math.min(y0, y1) < COVER_H && Math.max(y0, y1) > 0) return { t: t + 0.25, hit: c2, cx, cz }; }
  }
  return { t: maxT, hit: null };
}
function los(ax, az, bx, bz) {
  let dx = bx - ax, dz = bz - az; const d = hyp(dx, dz); if (d < 0.01) return true; dx /= d; dz /= d;
  let cx = cellOf(ax), cz = cellOf(az); const ex = cellOf(bx), ez = cellOf(bz);
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, tdx = dx !== 0 ? Math.abs(CELL / dx) : 1e9, tdz = dz !== 0 ? Math.abs(CELL / dz) : 1e9;
  let tmx = dx !== 0 ? (dx > 0 ? (cx + 1) * CELL - ax : ax - cx * CELL) / Math.abs(dx) : 1e9, tmz = dz !== 0 ? (dz > 0 ? (cz + 1) * CELL - az : az - cz * CELL) / Math.abs(dz) : 1e9;
  for (let i = 0; i < 120; i++) {
    if (cx === ex && cz === ez) return true;
    if (tmx < tmz) { if (tmx > d) return true; tmx += tdx; cx += sx; } else { if (tmz > d) return true; tmz += tdz; cz += sz; }
    if (cellAt(cx, cz) === T_WALL) return false;
  }
  return true;
}
function computeFlow() {
  if (!flow || flow.length !== N * N) flow = new Int16Array(N * N);
  flow.fill(32767); const sx = cellOf(P.x), sz = cellOf(P.z); if (!walkable(sx, sz)) return;
  const q = [sz * N + sx]; flow[q[0]] = 0;
  for (let h = 0; h < q.length; h++) { const i = q[h], x = i % N, z = (i / N) | 0, d = flow[i] + 1; if (walkable(x + 1, z) && flow[i + 1] > d) { flow[i + 1] = d; q.push(i + 1); } if (walkable(x - 1, z) && flow[i - 1] > d) { flow[i - 1] = d; q.push(i - 1); } if (walkable(x, z + 1) && flow[i + N] > d) { flow[i + N] = d; q.push(i + N); } if (walkable(x, z - 1) && flow[i - N] > d) { flow[i - N] = d; q.push(i - N); } }
}
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function flowDir(x, z, out) {
  const cx = cellOf(x), cz = cellOf(z); if (!walkable(cx, cz)) return false;
  let best = flow[cz * N + cx], bx = 0, bz = 0;
  for (const [ax, az] of DIRS8) { const nx = cx + ax, nz = cz + az; if (!walkable(nx, nz)) continue; if (ax && az && (!walkable(cx + ax, cz) || !walkable(cx, cz + az))) continue; const d = flow[nz * N + nx]; if (d < best) { best = d; bx = ax; bz = az; } }
  if (!bx && !bz) return false;
  const tx = (cx + bx + 0.5) * CELL - x, tz = (cz + bz + 0.5) * CELL - z, l = hyp(tx, tz) || 1; out.x = tx / l; out.z = tz / l; return true;
}

// =====================================================================================
//  WORLD BUILD
// =====================================================================================
function inst(geo, mat, list, fn) {
  if (!list.length) return null; const m = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D();
  list.forEach((it, i) => { d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); fn(d, it); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
  m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; world.add(m); return m;
}
let levelTex = null;
function buildWorld(L) {
  RIGS.length = 0; scene.remove(world); world.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); world = new THREE.Group(); scene.add(world);
  if (levelTex) levelTex.dispose();
  grid = L.grid; N = L.N; seen = new Uint8Array(N * N); lastCell = -1; lampMeshes = []; barrelMeshes = {};
  const th = L.def.theme;
  scene.fog = new THREE.FogExp2(th.fog, th.fogD); scene.background = new THREE.Color(th.fog);
  const walls = [[], [], [], [], [], []], floors = [], ceils = [], crates = [], rails = [];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const t = grid[z * N + x];
    if (t === T_WALL) { let open = false; for (let a = -1; a <= 1 && !open; a++) for (let b = -1; b <= 1; b++) if (cellAt(x + a, z + b) !== T_WALL) { open = true; break; } if (!open) continue; const h = (x * 31 + z * 17 + L.idx * 7) % 13; walls[h === 0 ? 2 : h === 1 ? 3 : h === 2 ? 4 : h === 3 ? 5 : h < 8 ? 1 : 0].push([x, z]); }
    else if (t === T_VOID) { [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => { if (cellAt(x + a, z + b) !== T_VOID) rails.push([x, z, a, b]); }); }
    else { floors.push([x, z]); ceils.push([x, z]); if (t === T_CRATE) crates.push([x, z]); }
  }
  levelTex = stencilTex(L.def.floor);
  const boxG = new THREE.BoxGeometry(CELL, WALL_H, CELL);
  walls.forEach((list, i) => inst(boxG, pbr(i === 1 || i === 2 || i === 4 ? 'dirty' : 'wall', i === 5 ? levelTex : TEX.wall[i], th.wall), list, (d, [x, z]) => d.position.set((x + 0.5) * CELL, WALL_H / 2, (z + 0.5) * CELL)));
  const planeG = new THREE.PlaneGeometry(CELL, CELL);
  inst(planeG, pbr('floor', PBR.floor ? null : TEX.floor, PBR.floor ? shade(th.wall, 1.25) : th.wall), floors, (d, [x, z]) => { d.position.set((x + 0.5) * CELL, 0, (z + 0.5) * CELL); d.rotation.x = -Math.PI / 2; });
  inst(planeG, pbr('ceil', PBR.ceil ? null : TEX.ceil, PBR.ceil ? 0x8a8a8a : 0xaaaaaa), ceils, (d, [x, z]) => { d.position.set((x + 0.5) * CELL, WALL_H, (z + 0.5) * CELL); d.rotation.x = Math.PI / 2; });
  inst(new THREE.BoxGeometry(CELL * 0.86, COVER_H, CELL * 0.86), pbr('metal', TEX.crate, 0xffffff), crates, (d, [x, z]) => { d.position.set((x + 0.5) * CELL, COVER_H / 2, (z + 0.5) * CELL); d.rotation.y = ((x * 7 + z * 3) % 5 - 2) * 0.06; });
  inst(new THREE.BoxGeometry(CELL, 1.05, 0.22), pbr('wall', PBR.wall ? null : undefined, 0x70757c), rails, (d, [x, z, a, b]) => { d.position.set((x + 0.5 + a * 0.46) * CELL, 0.525, (z + 0.5 + b * 0.46) * CELL); if (a) d.rotation.y = Math.PI / 2; });
  inst(new THREE.BoxGeometry(CELL, 0.5, 0.3), lam(0x2a2d31), rails, (d, [x, z, a, b]) => { d.position.set((x + 0.5 + a * 0.46) * CELL, WALL_H - 0.25, (z + 0.5 + b * 0.46) * CELL); if (a) d.rotation.y = Math.PI / 2; });
  // atrium shaft
  const sh = TEX.shaft.clone(); sh.needsUpdate = true; sh.repeat.set(1, 12);
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(5 * CELL, 200, 5 * CELL), new THREE.MeshBasicMaterial({ map: sh, side: THREE.BackSide }));
  shaft.position.set((L.c + 0.5) * CELL, 0, (L.c + 0.5) * CELL); world.add(shaft);
  // barrels
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (grid[z * N + x] === T_BARREL) addBarrelMesh(x, z);
  // lamps
  L.lamps.forEach(l => { l.y = WALL_H - 0.5; l.ph = Math.random() * 100; const m = part(world, GEO.box, bas(l.col), 1.1, 0.07, 0.34, l.x, WALL_H - 0.04, l.z); lampMeshes.push(m); });
  // exit elevator
  exitPad = part(world, GEO.box, new THREE.MeshBasicMaterial({ color: 0xc01828 }), CELL * 0.9, 0.06, CELL * 0.9, (L.exit.x + 0.5) * CELL, 0.03, (L.exit.z + 0.5) * CELL);
  exitBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, WALL_H, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xc01828, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  exitBeam.position.set((L.exit.x + 0.5) * CELL, WALL_H / 2, (L.exit.z + 0.5) * CELL); world.add(exitBeam);
}
function addBarrelMesh(x, z) {
  const g = new THREE.Group(); g.position.set((x + 0.5) * CELL, 0, (z + 0.5) * CELL);
  part(g, GEO.cyl, lam(0x8a2418), 0.55, 1.3, 0.55, 0, 0.65, 0); part(g, GEO.cyl, lam(0xd9a514), 0.565, 0.16, 0.565, 0, 0.9, 0); part(g, GEO.cyl, lam(0x1a1a1a), 0.57, 0.05, 0.57, 0, 0.3, 0);
  g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); world.add(g); barrelMeshes[z * N + x] = g;
}
function setExit(open) { G.exitOpen = open; const c = open ? 0x2cff7a : 0xc01828; if (exitPad) { exitPad.material.color.setHex(c); exitBeam.material.color.setHex(c); } }

// =====================================================================================
//  FX: particles, tracers, explosions
// =====================================================================================
const parts = [], tracers = [], booms = [];
function spawnPart(x, y, z, vx, vy, vz, color, life, size, grav) {
  let p = null; for (const q of parts) if (q.life <= 0) { p = q; break; }
  if (!p) { if (parts.length > 260) return; p = { mesh: new THREE.Mesh(GEO.box, bas(color)), life: 0 }; fxGroup.add(p.mesh); parts.push(p); }
  p.mesh.material = bas(color); p.mesh.visible = true; p.mesh.position.set(x, y, z); p.mesh.scale.setScalar(size);
  p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = life; p.size = size; p.grav = grav === undefined ? 9 : grav;
}
function burst(x, y, z, n, color, speed, life, size, grav) { for (let i = 0; i < n; i++) spawnPart(x, y, z, rand(-1, 1) * speed, rand(-0.3, 1) * speed, rand(-1, 1) * speed, color, life * rand(0.5, 1), size * rand(0.6, 1.3), grav); }
const _v1 = new THREE.Vector3();
function tracer(ax, ay, az, bx, by, bz, color) {
  let t = null; for (const q of tracers) if (q.life <= 0) { t = q; break; }
  if (!t) { if (tracers.length > 60) return; t = { mesh: new THREE.Mesh(GEO.box, glow(color)), life: 0 }; fxGroup.add(t.mesh); tracers.push(t); }
  const len = hyp(bx - ax, by - ay, bz - az); t.mesh.material = glow(color); t.mesh.visible = true;
  t.mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); t.mesh.scale.set(0.03, 0.03, len); t.mesh.lookAt(_v1.set(bx, by, bz)); t.life = 0.07;
}
function boomFx(x, y, z, r, color) {
  let b = null; for (const q of booms) if (q.life <= 0) { b = q; break; }
  if (!b) { if (booms.length > 10) return; b = { mesh: new THREE.Mesh(GEO.sph, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })), life: 0 }; fxGroup.add(b.mesh); booms.push(b); }
  b.mesh.material.color.setHex(color); b.mesh.visible = true; b.mesh.position.set(x, y, z); b.r = r; b.life = b.max = 0.38;
  fxLight.position.set(x, Math.max(0.8, y), z); fxLight.color.setHex(color); fxLight.intensity = 500;
}
function updateFx(dt) {
  for (const p of parts) if (p.life > 0) { p.life -= dt; if (p.life <= 0) { p.mesh.visible = false; continue; } p.vy -= p.grav * dt; const m = p.mesh.position; m.x += p.vx * dt; m.y += p.vy * dt; m.z += p.vz * dt; if (m.y < 0.03 && p.grav > 0) { m.y = 0.03; p.vx *= 0.5; p.vz *= 0.5; p.vy = 0; } p.mesh.scale.setScalar(p.size * Math.min(1, p.life / p.max * 2)); }
  for (const t of tracers) if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.mesh.visible = false; }
  for (const b of booms) if (b.life > 0) { b.life -= dt; const k = 1 - Math.max(0, b.life) / b.max; b.mesh.scale.setScalar(b.r * (0.25 + 0.75 * Math.sqrt(k))); b.mesh.material.opacity = 0.85 * (1 - k); if (b.life <= 0) b.mesh.visible = false; }
  if (fxLight.intensity > 0) fxLight.intensity = Math.max(0, fxLight.intensity - dt * 1600);
}
function sndAt(name, x, z, vol) { const dx = x - P.x, dz = z - P.z, d = hyp(dx, dz) || 1; AudioSys.play(name, (vol || 1) * Math.min(1, 1.6 / (1 + d * 0.13)), (dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw)) / d * 0.8); }

function explosion(x, y, z, r, eDmg, pDmg, color) {
  boomFx(x, y, z, r * 0.7, color || 0xff9040); burst(x, y, z, 26, 0xffb040, 9, 0.7, 0.14); burst(x, y, z, 14, 0x2a2a2a, 5, 1.2, 0.22, 2);
  sndAt('explode', x, z, 1.2); const pd = hyp(P.x - x, P.z - z); G.shake = Math.max(G.shake, clamp(1.2 - pd / 18, 0, 1));
  if (eDmg > 0) for (const e of G.enemies) { if (e.dead) continue; const d = hyp(e.x - x, e.z - z); if (d < r && los(x, z, e.x, e.z)) damageEnemy(e, eDmg * (1 - 0.7 * d / r), 'hex'); }
  if (pDmg > 0 && pd < r && los(x, z, P.x, P.z)) hurtPlayer(pDmg * (1 - 0.7 * pd / r), x, z);
  const cx = cellOf(x), cz = cellOf(z), cr = Math.ceil(r / CELL);
  for (let a = -cr; a <= cr; a++) for (let b = -cr; b <= cr; b++) if (cellAt(cx + a, cz + b) === T_BARREL && hyp((cx + a + 0.5) * CELL - x, (cz + b + 0.5) * CELL - z) < r) { const bx = cx + a, bz = cz + b; G.timers.push({ t: 0.12 + Math.random() * 0.15, fn: () => explodeBarrel(bx, bz) }); }
}
function explodeBarrel(cx, cz) {
  if (cellAt(cx, cz) !== T_BARREL) return; grid[cz * N + cx] = T_FLOOR; G.barrelsGone.push(cz * N + cx);
  const m = barrelMeshes[cz * N + cx]; if (m) { world.remove(m); delete barrelMeshes[cz * N + cx]; }
  lastCell = -1; explosion((cx + 0.5) * CELL, 0.8, (cz + 0.5) * CELL, 5.2, 120, 45, 0x9dff70);
}

// =====================================================================================
//  ENEMIES
// =====================================================================================
function spawnEnemy(rec, awake) {
  const t = ETYPES[rec.type], mesh = t.turret ? makeTurret() : makeHumanoid(t.look), s = t.turret ? 1 : (t.look.scale || 1);
  mesh.position.set(rec.x, 0, rec.z); world.add(mesh);
  const hp = t.hp * G.diff.eHp * (t.boss ? 1 : 1);
  const e = { id: rec.id, type: rec.type, t, x: rec.x, z: rec.z, hp, maxHp: hp, s, state: 'idle', cool: rand(0.3, 1), aim: 0, burstLeft: 0, shotT: 0, stun: 0, burn: 0, burnT: 0, strafe: 1, strafeT: 0, gcool: rand(3, 6), dead: false, deathT: 0, walk: 0, rot: Math.random() * 6.28, mesh, u: mesh.userData, shout: 0, moving: false, phase: 0, flashT: 0 };
  mesh.rotation.y = e.rot; G.enemies.push(e); if (t.boss) G.bossList.push(e);
  if (awake) e.state = 'combat';
  return e;
}
function alertEnemy(e) {
  if (e.state !== 'idle' || e.dead) return;
  if (e.t.boss && !G.flags.boss) { triggerBoss(); return; }
  e.state = 'combat'; e.cool = rand(0.25, 0.8) * G.diff.react; e.shout = 0.35;
}
function triggerBoss() {
  if (G.flags.boss) return; saveCheckpoint(true); G.flags.boss = true;
  AudioSys.play('stinger', 1, 0, 0.6); G.shake = 0.5; (G.L.def.bossIntro || []).forEach(l => say(l[0], l[1]));
  G.bossList.forEach(b => { if (!b.dead) { b.state = 'combat'; b.cool = 2.2; } });
}
function noiseAlert(radiusCells) { for (const e of G.enemies) { if (e.dead || e.state !== 'idle') continue; const d = flow[cellOf(e.z) * N + cellOf(e.x)]; if (d <= radiusCells || (hyp(e.x - P.x, e.z - P.z) < 30 && los(e.x, e.z, P.x, P.z))) alertEnemy(e); } }
function damageEnemy(e, amt, kind, head) {
  if (e.dead) return;
  if (e.t.armor && kind !== 'ap' && kind !== 'hex' && kind !== 'burn') { amt *= 0.3; if (kind !== 'npc') { sndAt('armor', e.x, e.z, 0.8); burst(e.x, 1.2 * e.s, e.z, 3, 0xfff0a0, 4, 0.25, 0.05); } }
  else if (kind !== 'burn') { burst(e.x, (head ? 1.6 : 1.15) * e.s, e.z, head ? 9 : 5, e.t.turret ? 0xffd070 : 0x8a0a12, 3.5, 0.6, 0.07); if (kind !== 'npc') sndAt('hit', e.x, e.z, 0.7); }
  if (head) amt *= 2;
  e.hp -= amt; e.stag = 0.12;
  if (e.t.boss && !G.flags.boss) triggerBoss(); else alertEnemy(e);
  if (e.hp <= 0) killEnemy(e, kind);
}
function killEnemy(e, kind) {
  e.dead = true; e.deathT = 0; e.u.aura.visible = false; if (e.u.rig) e.u.rig.dead = true; if (e.u.flash) e.u.flash.visible = false;
  G.stats.kills++; G.lvl.kills++;
  sndAt(e.t.turret ? 'explode' : 'edie', e.x, e.z, e.t.turret ? 0.6 : 1);
  if (e.t.turret) { burst(e.x, 1, e.z, 16, 0xffb040, 6, 0.6, 0.1); boomFx(e.x, 1, e.z, 1.6, 0xffa040); }
  // loot
  const r = Math.random(), lm = G.diff.loot;
  if (e.t.boss) { dropPickup('health', e.x + 0.6, e.z); dropPickup('armor', e.x - 0.6, e.z); dropPickup('ammo_std', e.x, e.z + 0.6); }
  else if (r < 0.3 * lm) dropPickup('ammo_std', e.x, e.z);
  else if (r < 0.4 * lm) dropPickup('health', e.x, e.z);
  else if (r < 0.47 * lm && P.unlocked.length > 2) dropPickup('ammo_' + P.unlocked[2 + Math.floor(Math.random() * (P.unlocked.length - 2))], e.x, e.z);
  if (e.type === 'mama') { P.slowT = Math.max(P.slowT, 6); setSlow(true); say('ANDERSON', 'Judgement time.'); say('DREDD', 'Sentence carried out.'); G.shake = 1; }
  else if (e.t.boss) G.shake = 0.6;
  else if (G.dredd && kind === 'npc' && Math.random() < 0.18) say('DREDD', ['Hostile down.', 'Target neutralised.', 'One less.', 'Keep moving, rookie.'][Math.floor(Math.random() * 4)]);
  refreshObjective();
}
const _fd = { x: 0, z: 0 };
function enemyFire(e, see, d) {
  const t = e.t, fx = Math.sin(e.rot), fz = Math.cos(e.rot), mx = e.x + fx * 0.8 * e.s, my = (t.turret ? 1.05 : 1.34) * e.s, mz = e.z + fz * 0.8 * e.s;
  sndAt(t.snd, e.x, e.z, 0.9); if (e.u.flash) { e.u.flash.visible = true; e.flashT = 0.05; }
  const n = t.pellets || 1; let hits = 0;
  for (let i = 0; i < n; i++) {
    let p = 0;
    if (see) { p = t.acc * G.diff.eAcc * clamp(1.15 - d / (t.range * 1.5), 0.25, 1) * (hyp(P.vx, P.vz) > 3 ? 0.78 : 1) * (P.slowT > 0 ? 0.45 : 1) * (P.y > 0.2 ? 0.8 : 1); p = Math.min(p, 0.93); }
    if (Math.random() < p) { hits++; tracer(mx, my, mz, P.x + rand(-0.1, 0.1), EYE - 0.3 + P.y, P.z + rand(-0.1, 0.1), 0xffc060); }
    else { const a = e.rot + rand(-0.13, 0.13), dx = Math.sin(a), dz = Math.cos(a), dy = rand(-0.06, 0.06), r = rayGrid(mx, my, mz, dx, dy, dz, 40); tracer(mx, my, mz, mx + dx * r.t, my + dy * r.t, mz + dz * r.t, 0xffc060); if (r.hit !== null && Math.random() < 0.5) burst(mx + dx * r.t, my + dy * r.t, mz + dz * r.t, 2, 0xffe0a0, 3, 0.2, 0.04); }
  }
  if (hits) hurtPlayer(hits * t.dmg * G.diff.eDmg, e.x, e.z);
}
function throwGrenade(e, d) {
  const T = clamp(d / 14, 0.7, 1.4), g = 12, y0 = 1.4;
  spawnProj({ kind: 'gren', x: e.x, y: y0, z: e.z, vx: (P.x - e.x) / T, vz: (P.z - e.z) / T, vy: (0.1 - y0 + 0.5 * g * T * T) / T, life: T + 0.5, color: 0xff3020, size: 0.13, beep: 0 });
  sndAt('jump', e.x, e.z, 1);
}
function updateEnemy(e, dt) {
  const t = e.t, u = e.u, m = e.mesh;
  if (e.dead) {
    if (e.deathT < 1) { e.deathT = Math.min(1, e.deathT + dt * 2.6); const k = e.deathT * e.deathT; if (t.turret) { u.body.rotation.x = 0.7 * k; } else { u.body.rotation.x = -Math.PI / 2 * k; u.body.position.y = 0.16 * k; } }
    return;
  }
  u.aura.visible = P.senseT > 0;
  if (e.flashT > 0) { e.flashT -= dt; if (e.flashT <= 0 && u.flash) u.flash.visible = false; }
  if (e.burn > 0) { e.burn -= dt; e.burnT -= dt; if (e.burnT <= 0) { e.burnT = 0.25; damageEnemy(e, 4 * P.dmgMul, 'burn'); if (e.dead) return; spawnPart(e.x + rand(-0.25, 0.25), rand(0.4, 1.7) * e.s, e.z + rand(-0.25, 0.25), 0, rand(1, 2.5), 0, Math.random() < 0.5 ? 0xff8a20 : 0xffd040, 0.5, 0.14, -1); if (Math.random() < 0.15) sndAt('burn', e.x, e.z, 0.6); } }
  if (e.stun > 0) { e.stun -= dt; u.body.rotation.z = Math.sin(G.time * 14) * 0.12; u.body.rotation.x = 0.35; e.aim = 0; e.burstLeft = 0; return; }
  u.body.rotation.z = 0; u.body.rotation.x = e.stag > 0 ? -0.2 : 0; if (e.stag > 0) e.stag -= dt;
  const dx = P.x - e.x, dz = P.z - e.z, d = hyp(dx, dz) || 0.001;
  const see = d < 34 && los(e.x, e.z, P.x, P.z);
  if (e.state === 'idle') {
    if (see && d < (t.boss ? 0 : 24)) alertEnemy(e);
    if (e.state === 'idle') { if (!t.static && !t.boss) { e.rot += Math.sin(G.time * 0.4 + e.id) * dt * 0.3; m.rotation.y = e.rot; } return; }
  }
  if (e.shout > 0) { e.shout -= dt; if (e.shout <= 0) for (const o of G.enemies) if (o !== e && !o.dead && o.state === 'idle' && !o.t.boss) { const od = hyp(o.x - e.x, o.z - e.z); if (od < 5 || (od < 11 && los(e.x, e.z, o.x, o.z))) alertEnemy(o); } }
  // face
  if (see || d < 4) { let want = Math.atan2(dx, dz), df = want - e.rot; while (df > Math.PI) df -= 6.2832; while (df < -Math.PI) df += 6.2832; e.rot += df * Math.min(1, dt * (t.static ? 3.5 : 9)); }
  // boss phases
  if (e.type === 'mama') {
    const f = e.hp / e.maxHp, want = f < 0.33 ? 2 : f < 0.66 ? 1 : 0;
    if (want > e.phase) { e.phase = want; say('MA-MA', want === 1 ? "Everybody! Top floor! NOW!" : "You want my block? You can BLEED for it!"); summon(want === 1 ? 4 : 5); AudioSys.play('alarm', 0.6); }
  }
  // attack state machine
  let busy = false;
  if (e.burstLeft > 0) {
    busy = true; e.shotT -= dt; if (t.spin && u.barrel) u.barrel.rotation.y += dt * 30;
    while (e.shotT <= 0 && e.burstLeft > 0) { enemyFire(e, see, d); e.burstLeft--; e.shotT += t.gap; }
    if (e.burstLeft <= 0) e.cool = t.rate * rand(0.7, 1.3) * G.diff.react;
  } else if (e.aim > 0) {
    busy = true; e.aim -= dt;
    if (e.aim <= 0) { if (see) { e.burstLeft = t.burst; e.shotT = 0; } else e.cool = 0.3; }
  } else {
    e.cool -= dt; e.gcool -= dt;
    if (see && d < t.range) {
      if (t.grenade && e.gcool <= 0 && d > 6 && d < 22) { e.gcool = rand(4.5, 8); throwGrenade(e, d); e.cool = Math.max(e.cool, 0.6); }
      else if (e.cool <= 0) { e.aim = t.aim * G.diff.react; G.inds.push({ x: e.x, z: e.z, life: e.aim + 0.15, max: e.aim + 0.15, kind: 0 }); if (t.spin) sndAt('spinup', e.x, e.z, 0.9); }
    }
  }
  // movement
  e.moving = false;
  if (!t.static && (!busy || t.boss)) {
    let mx = 0, mz = 0, sp = t.speed * (busy ? 0.45 : 1);
    if (!see || d > t.pref) { if (d < CELL * 1.2 && see) { mx = dx / d; mz = dz / d; } else if (flowDir(e.x, e.z, _fd)) { mx = _fd.x; mz = _fd.z; } }
    else { e.strafeT -= dt; if (e.strafeT <= 0) { e.strafeT = rand(0.8, 2.2); e.strafe = Math.random() < 0.25 ? 0 : Math.random() < 0.5 ? -1 : 1; } mx = -dz / d * e.strafe; mz = dx / d * e.strafe; sp *= 0.6; if (d < t.pref * 0.45) { mx -= dx / d * 0.8; mz -= dz / d * 0.8; } }
    if (mx || mz) { const ox = e.x, oz = e.z; moveEnt(e, mx * sp * dt, mz * sp * dt, 0.34); e.moving = hyp(e.x - ox, e.z - oz) > sp * dt * 0.3; if (!e.moving && see) e.strafe = -e.strafe; if (!see && !busy) { const want = Math.atan2(mx, mz); let df = want - e.rot; while (df > Math.PI) df -= 6.2832; while (df < -Math.PI) df += 6.2832; e.rot += df * Math.min(1, dt * 8); } }
  }
  if (!t.turret) { if (e.moving) { e.walk += dt * t.speed * 2.6; legAnim(u, Math.sin(e.walk) * 0.6, t.speed); } else legRest(u); }
  m.position.set(e.x, 0, e.z); if (t.turret) u.body.rotation.y = e.rot; else m.rotation.y = e.rot;
}
function summon(n) {
  const a = G.L.arena, W = c => (c + 0.5) * CELL; let made = 0;
  for (let k = 0; k < 200 && made < n; k++) { const x = a.x + Math.floor(Math.random() * a.w), z = a.z + Math.floor(Math.random() * a.h); if (cellAt(x, z) !== T_FLOOR || hyp(W(x) - P.x, W(z) - P.z) < 8) continue; const e = spawnEnemy({ id: G.summonId++, type: made % 3 === 2 ? 'heavy' : 'elite', x: W(x), z: W(z) }, true); boomFx(e.x, 1, e.z, 1.2, 0xff5ab8); made++; }
  refreshObjective();
}
function separate() { const L = G.enemies; for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.dead || a.t.static) continue; { const dx = a.x - P.x, dz = a.z - P.z, d = hyp(dx, dz), min = 0.95 * a.s; if (d < min && d > 0.001) moveEnt(a, dx / d * (min - d), dz / d * (min - d), 0.34); } for (let j = i + 1; j < L.length; j++) { const b = L[j]; if (b.dead) continue; const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz); if (d < 0.85 && d > 0.001) { const p = (0.85 - d) * 0.5, nx = dx / d, nz = dz / d; moveEnt(a, -nx * p, -nz * p, 0.34); if (!b.t.static) moveEnt(b, nx * p, nz * p, 0.34); } } } }

// =====================================================================================
//  NPCs
// =====================================================================================
function spawnDredd() {
  const mesh = makeHumanoid(NPC_LOOK.dredd); world.add(mesh);
  G.dredd = { x: P.x + 1.2, z: P.z + 1.2, mesh, u: mesh.userData, cool: 1, rot: 0, walk: 0 };
  if (blockedAt(G.dredd.x, G.dredd.z, 0.34)) { G.dredd.x = P.x; G.dredd.z = P.z; }
}
function updateDredd(dt) {
  const D = G.dredd; if (!D) return; const u = D.u;
  let tgt = null, best = 28;
  for (const e of G.enemies) { if (e.dead || (e.state === 'idle' && !e.t.turret)) continue; const d = hyp(e.x - D.x, e.z - D.z); if (d < best && los(D.x, D.z, e.x, e.z)) { best = d; tgt = e; } }
  const pd = hyp(P.x - D.x, P.z - D.z); let moving = false, want = D.rot;
  if (pd > 34 || (pd > 12 && flow[cellOf(D.z) * N + cellOf(D.x)] === 32767)) { const bx = P.x + Math.sin(P.yaw) * 1.6, bz = P.z + Math.cos(P.yaw) * 1.6; if (!blockedAt(bx, bz, 0.34)) { D.x = bx; D.z = bz; } else { D.x = P.x; D.z = P.z; } }
  else if (pd > (tgt ? 9 : 3.6) && flowDir(D.x, D.z, _fd)) { const sp = pd > 9 ? 7 : 4.6; moveEnt(D, _fd.x * sp * dt, _fd.z * sp * dt, 0.34); moving = true; want = Math.atan2(_fd.x, _fd.z); }
  if (tgt) {
    want = Math.atan2(tgt.x - D.x, tgt.z - D.z); D.cool -= dt;
    if (D.cool <= 0) {
      D.cool = rand(0.32, 0.6); sndAt('shot_std', D.x, D.z, 0.75); u.flash.visible = true; D.flashT = 0.05;
      const hit = Math.random() < 0.72, my = 1.5; tracer(D.x + Math.sin(D.rot) * 0.8, my, D.z + Math.cos(D.rot) * 0.8, tgt.x + (hit ? 0 : rand(-0.8, 0.8)), 1.2, tgt.z + (hit ? 0 : rand(-0.8, 0.8)), 0xffe0a0);
      if (hit) damageEnemy(tgt, tgt.t.armor ? 70 : 24, 'npc');
    }
  }
  if (D.flashT > 0) { D.flashT -= dt; if (D.flashT <= 0) u.flash.visible = false; }
  let df = want - D.rot; while (df > Math.PI) df -= 6.2832; while (df < -Math.PI) df += 6.2832; D.rot += df * Math.min(1, dt * 9);
  if (moving) { D.walk += dt * 11; legAnim(u, Math.sin(D.walk) * 0.6, 5); } else legRest(u);
  D.mesh.position.set(D.x, 0, D.z); D.mesh.rotation.y = D.rot;
}
function spawnNpc(rec) {
  const mesh = makeHumanoid(NPC_LOOK[rec.type]); mesh.position.set(rec.x, 0, rec.z); world.add(mesh);
  if (rec.type === 'kay' && !mesh.userData.rig) { const u = mesh.userData; mesh.position.y = -0.4; u.kneeL.rotation.x = u.kneeR.rotation.x = 1.6; u.body.rotation.x = 0.12; }
  const mark = part(mesh, GEO.oct, glow(0xf2b632), 0.14, 0.2, 0.14, 0, 2.25, 0);
  G.npc = { type: rec.type, x: rec.x, z: rec.z, mesh, mark, done: !!G.flags[rec.type] }; mark.visible = !G.npc.done;
}
function interactNpc() {
  const n = G.npc; if (!n || n.done || hyp(n.x - P.x, n.z - P.z) > 2.8) return;
  n.done = true; n.mark.visible = false; G.flags[n.type] = true;
  (G.L.def.npcLines || []).forEach(l => say(l[0], l[1]));
  if (n.type === 'kay') { AudioSys.play('sense', 1, 0, 0.8); psiFlash(1.6); toast('MIND READ COMPLETE', true); }
  if (n.type === 'medic') { P.hp = 100; P.armor = Math.min(P.maxArmor, P.armor + 50); AudioSys.play('heal'); toast('WOUNDS TREATED — HEALTH RESTORED · ARMOUR +50', true); }
  if (n.type === 'techie') { AudioSys.play('sense', 1, 0, 0.8); psiFlash(1.2); let k = 0; G.enemies.forEach(e => { if (!e.dead && e.t.turret) { killEnemy(e, 'npc'); k++; } }); toast(k ? 'ROTARY CANNONS OFFLINE' : 'PENTHOUSE CODE ACQUIRED', true); }
  refreshObjective(); saveCheckpoint(true);
}

// =====================================================================================
//  PICKUPS
// =====================================================================================
const PICK = {
  health: { col: 0xff3048, label: '+35 HEALTH' }, armor: { col: 0x58b8ff, label: '+40 ARMOUR' }, slomo: { col: 0x7dffe8, label: 'SLO-MO INHALER' },
  u_dmg: { col: 0xffc830, label: 'LAWGIVER UPGRADE — DAMAGE +20%', up: true }, u_armor: { col: 0xffc830, label: 'ARMOUR UPGRADE — CAPACITY +50', up: true }, u_ammo: { col: 0xffc830, label: 'AMMO UPGRADE — MAGAZINE & RESERVES +25%', up: true }
};
MODES.forEach(m => PICK['ammo_' + m.id] = { col: m.color, label: `+${m.give} ${m.name}`, ammo: m.id });
function makePickupMesh(kind) {
  const k = PICK[kind], g = new THREE.Group();
  if (k.up) { part(g, GEO.oct, bas(k.col), 0.22, 0.3, 0.22, 0, 0, 0); part(g, GEO.oct, glow(k.col), 0.36, 0.46, 0.36, 0, 0, 0); }
  else if (kind === 'health') { part(g, GEO.box, bas(0xeeeeee), 0.34, 0.26, 0.2, 0, 0, 0); part(g, GEO.box, bas(k.col), 0.22, 0.07, 0.21, 0, 0, 0); part(g, GEO.box, bas(k.col), 0.07, 0.2, 0.21, 0, 0, 0); }
  else if (kind === 'armor') { part(g, GEO.box, bas(0x1f3a52), 0.34, 0.3, 0.1, 0, 0, 0); part(g, GEO.box, bas(k.col), 0.24, 0.2, 0.12, 0, 0, 0); }
  else if (kind === 'slomo') { part(g, GEO.cyl, bas(k.col), 0.06, 0.26, 0.06, 0, 0, 0); part(g, GEO.box, bas(0xeeeeee), 0.1, 0.08, 0.16, 0, 0.14, 0.04); part(g, GEO.sph, glow(k.col), 0.22, 0.22, 0.22, 0, 0, 0); }
  else { part(g, GEO.box, bas(0x23262b), 0.3, 0.2, 0.2, 0, 0, 0); part(g, GEO.box, bas(k.col), 0.31, 0.06, 0.21, 0, 0.03, 0); }
  return g;
}
function addPickup(rec) { const mesh = makePickupMesh(rec.kind); mesh.position.set(rec.x, 0.6, rec.z); world.add(mesh); G.pickups.push({ id: rec.id, kind: rec.kind, x: rec.x, z: rec.z, mesh, taken: false, ph: Math.random() * 6 }); }
function dropPickup(kind, x, z) { if (blockedAt(x, z, 0.2)) return; addPickup({ id: -1, kind, x, z }); }
function applyUpgrade(kind) {
  if (kind === 'u_dmg') P.dmgMul += 0.2;
  if (kind === 'u_armor') { P.maxArmor += 50; P.armor = Math.min(P.maxArmor, P.armor + 50); }
  if (kind === 'u_ammo') { P.capMul += 0.25; P.ammo.std = Math.min(maxAmmo('std'), (P.ammo.std || 0) + 48); }
}
function tryPickup(p) {
  const k = PICK[p.kind];
  if (p.kind === 'health') { if (P.hp >= 100) return false; P.hp = Math.min(100, P.hp + 35); }
  else if (p.kind === 'armor') { if (P.armor >= P.maxArmor) return false; P.armor = Math.min(P.maxArmor, P.armor + 40); }
  else if (p.kind === 'slomo') { if (P.slomo >= 3) return false; P.slomo++; }
  else if (k.up) applyUpgrade(p.kind);
  else { const id = k.ammo; if (!P.unlocked.includes(id)) return false; if ((P.ammo[id] || 0) >= maxAmmo(id)) return false; P.ammo[id] = Math.min(maxAmmo(id), (P.ammo[id] || 0) + modeById[id].give); }
  toast(k.label, k.up); AudioSys.play(k.up ? 'upgrade' : 'pickup', 0.9, 0, 0.1); return true;
}

// =====================================================================================
//  PROJECTILES
// =====================================================================================
function spawnProj(p) { p.mesh = part(fxGroup, GEO.sph, glow(p.color), p.size, p.size, p.size, p.x, p.y, p.z); p.seek = 0; G.projs.push(p); }
function updateProjs(dt) {
  for (let i = G.projs.length - 1; i >= 0; i--) {
    const p = G.projs[i]; let done = false, hitE = null;
    p.life -= dt;
    if (p.kind === 'gren') { p.vy -= 12 * dt; p.beep -= dt; if (p.beep <= 0) { p.beep = 0.18; sndAt('beep', p.x, p.z, 0.6); } }
    if (p.kind === 'hot') {
      p.seek -= dt; if (p.seek <= 0) { p.seek = 0.08; let best = 40; p.tgt = null; for (const e of G.enemies) { if (e.dead) continue; const d = hyp(e.x - p.x, e.z - p.z); if (d < best && los(p.x, p.z, e.x, e.z)) { best = d; p.tgt = e; } } }
      if (p.tgt && !p.tgt.dead) { const tx = p.tgt.x - p.x, ty = 1.1 * p.tgt.s - p.y, tz = p.tgt.z - p.z, l = hyp(tx, ty, tz) || 1, sp = 27, k = Math.min(1, dt * 9); p.vx += (tx / l * sp - p.vx) * k; p.vy += (ty / l * sp - p.vy) * k; p.vz += (tz / l * sp - p.vz) * k; }
      spawnPart(p.x, p.y, p.z, 0, 0, 0, 0xff3df0, 0.25, 0.07, 0);
    }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const c = cellAt(cellOf(p.x), cellOf(p.z));
    if (c === T_WALL || ((c === T_CRATE || c === T_BARREL) && p.y < COVER_H) || (c !== T_VOID && (p.y < 0.08 || p.y > WALL_H - 0.05)) || p.life <= 0 || p.y < -8) done = true;
    if (!done && p.kind !== 'gren') for (const e of G.enemies) { if (e.dead) continue; if (hyp(e.x - p.x, e.z - p.z) < 0.6 * e.s && p.y > 0 && p.y < 1.9 * e.s) { hitE = e; done = true; break; } }
    if (done) {
      const bx = p.x - p.vx * dt * 0.6, by = clamp(p.y - p.vy * dt * 0.6, 0.2, WALL_H - 0.2), bz = p.z - p.vz * dt * 0.6;
      if (p.kind === 'hex') { G.stats.hits += hitE ? 1 : 0; explosion(bx, by, bz, 5.5, p.dmg, p.dmg * 0.3, 0xff8a40); if (c === T_BARREL) explodeBarrel(cellOf(p.x), cellOf(p.z)); }
      else if (p.kind === 'hot') { if (hitE) { damageEnemy(hitE, p.dmg, 'ap'); G.stats.hits++; G.lvl.hits++; hitMark(); } boomFx(bx, by, bz, 1.3, 0xff3df0); sndAt('explode', bx, bz, 0.45); if (c === T_BARREL) explodeBarrel(cellOf(p.x), cellOf(p.z)); }
      else if (p.kind === 'gren') explosion(bx, Math.max(0.4, by), bz, 4.4, 0, 34 * G.diff.eDmg, 0xff5030);
      fxGroup.remove(p.mesh); G.projs.splice(i, 1);
    } else p.mesh.position.set(p.x, p.y, p.z);
  }
}

// =====================================================================================
//  PLAYER
// =====================================================================================
function hitMark(kill) { P.hitT = kill ? 0.28 : 0.14; $('hitmark').classList.toggle('kill', !!kill); }
function hurtPlayer(dmg, sx, sz) {
  if (G.state !== 'play' || P.hp <= 0) return;
  let a = 0; if (P.armor > 0) { a = Math.min(P.armor, dmg * 0.6); P.armor -= a; }
  P.hp -= dmg - a; P.hurtT = Math.min(1, P.hurtT + 0.35 + dmg / 60); P.lastHurt = G.time; G.shake = Math.max(G.shake, 0.25);
  G.inds.push({ x: sx, z: sz, life: 0.9, max: 0.9, kind: 1 }); AudioSys.play('hurt', 0.8, 0, 0.1);
  if (P.hp <= 0) die();
}
function die() {
  P.hp = 0; G.state = 'dead'; canvas.classList.add('dead'); AudioSys.play('die', 1, 0, 0.6); AudioSys.setIntensity(0.05); setSlow(false);
  G.stats.deaths++; try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s) { s.stats.deaths = G.stats.deaths; localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } } catch (e) {}
  $('dead-text').textContent = ['"Rookie\'s down." — Ma-Ma\'s voice echoes across two hundred floors.', 'Marginal pass. Final assessment: fail.', 'Peach Trees keeps what it kills.', '"Get up, Anderson." Dredd\'s voice, a long way off.'][Math.floor(Math.random() * 4)];
  setTimeout(() => { if (G.state === 'dead') { unlock(); show('screen-dead'); } }, 1400);
}
function setMode(id) { if (!P.unlocked.includes(id) || P.mode === id) return; P.mode = id; P.fireT = Math.max(P.fireT, 0.18); AudioSys.play('mode', 1, 0, 0); vmStrip.material.color.setHex(modeById[id].color); P.reloadT = 0; hudModes(); }
function cycleMode(dir) { const i = P.unlocked.indexOf(P.mode); setMode(P.unlocked[(i + dir + P.unlocked.length) % P.unlocked.length]); }
function reload() { if (P.mode !== 'std' || P.reloadT > 0 || P.mag >= magSize() || (P.ammo.std || 0) <= 0) return; P.reloadT = 1.15; AudioSys.play('reload', 0.9, 0, 0.1); }
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), upv = new THREE.Vector3();
function fire() {
  const m = modeById[P.mode];
  if (P.mode === 'std') { if (P.mag <= 0) { if ((P.ammo.std || 0) > 0) reload(); else if (firePressed) AudioSys.play('empty'); return; } P.mag--; }
  else { if ((P.ammo[m.id] || 0) <= 0) { if (firePressed) { AudioSys.play('empty'); toast(m.name + ' DEPLETED'); setMode('std'); } return; } P.ammo[m.id]--; }
  P.fireT = m.rate; P.recoil = Math.min(1.4, P.recoil + (m.id === 'std' ? 0.35 : 0.9)); P.flashT = 0.045;
  G.stats.shots++; G.lvl.shots++;
  AudioSys.play(m.snd, 0.9, 0, 0.3); noiseAlert(8);
  P.pitch = Math.min(1.45, P.pitch + (m.id === 'std' ? 0.004 : 0.014));
  camera.getWorldDirection(fwd); right.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)); upv.crossVectors(right, fwd);
  const sp = m.spread * (1 + P.recoil * 0.8) + (hyp(P.vx, P.vz) > 6.5 ? 0.012 : 0);
  const dx = fwd.x + right.x * rand(-sp, sp) + upv.x * rand(-sp, sp), dy = fwd.y + upv.y * rand(-sp, sp), dz = fwd.z + right.z * rand(-sp, sp) + upv.z * rand(-sp, sp);
  const ox = P.x, oy = EYE + P.y, oz = P.z, mx = ox + right.x * 0.2 + fwd.x * 0.6, my = oy - 0.16 + fwd.y * 0.6, mz = oz + right.z * 0.2 + fwd.z * 0.6;
  if (m.proj) { const sp2 = m.proj === 'hex' ? 36 : 27; spawnProj({ kind: m.proj, x: mx, y: my, z: mz, vx: dx * sp2, vy: dy * sp2, vz: dz * sp2, life: 3, color: m.color, size: 0.1, dmg: m.dmg * P.dmgMul }); return; }
  const r = rayGrid(ox, oy, oz, dx, dy, dz, 90); let end = r.t, any = false;
  const hits = [], kb = G.stats.kills;
  for (const e of G.enemies) {
    if (e.dead) continue; const rad = (e.t.turret ? 0.5 : 0.4) * e.s, hgt = (e.t.turret ? 1.35 : 1.86) * e.s;
    const px = ox - e.x, pz = oz - e.z, a = dx * dx + dz * dz; if (a < 1e-6) continue; const b = px * dx + pz * dz, c = px * px + pz * pz - rad * rad, disc = b * b - a * c; if (disc < 0) continue;
    const sq = Math.sqrt(disc); let t0 = (-b - sq) / a; const t1 = (-b + sq) / a; if (t1 < 0) continue; if (t0 < 0) t0 = 0; if (t0 > r.t) continue;
    const y0 = oy + dy * t0, y1 = oy + dy * Math.min(t1, r.t); if (Math.max(y0, y1) < 0 || Math.min(y0, y1) > hgt) continue;
    const ym = (y0 + y1) / 2; hits.push({ e, t: t0, head: !e.t.turret && ym > 1.5 * e.s });
  }
  hits.sort((a, b) => a.t - b.t);
  for (const h of hits) {
    any = true; damageEnemy(h.e, m.dmg * P.dmgMul, m.id, h.head && (m.id === 'std' || m.id === 'ap'));
    if (m.stun && !h.e.dead) h.e.stun = h.e.t.boss ? 1.2 : m.stun;
    if (m.burn && !h.e.dead) { h.e.burn = m.burn; sndAt('burn', h.e.x, h.e.z, 1); }
    if (!m.pierce) { end = h.t; break; }
  }
  if (any) { G.stats.hits++; G.lvl.hits++; hitMark(G.stats.kills > kb); }
  const ex = ox + dx * end, ey = oy + dy * end, ez = oz + dz * end;
  tracer(mx, my, mz, ex, ey, ez, m.color);
  if (!any || m.pierce) { if (r.hit === T_BARREL) explodeBarrel(r.cx, r.cz); else if (r.hit !== null) { burst(ox + dx * (r.t - 0.1), oy + dy * (r.t - 0.1), oz + dz * (r.t - 0.1), m.id === 'inc' ? 6 : 3, m.id === 'inc' ? 0xff8a20 : 0xffe0a0, 3, 0.3, 0.05); if (Math.random() < 0.3) sndAt('ricochet', ex, ez, 0.8); } }
}
function psiFlash(t) { P.psiFx = Math.max(P.psiFx || 0, t); }
function psiSense() {
  if (P.psi < 25) { toast('PSI DEPLETED'); return; } if (P.senseT > 1) return;
  P.psi -= 25; P.senseT = 9; AudioSys.play('sense', 1, 0, 0.7); psiFlash(0.8);
  const alive = G.enemies.filter(e => !e.dead && !e.t.turret); if (alive.length && Math.random() < 0.8) G.subs.push({ html: `<i>${THOUGHTS[Math.floor(Math.random() * THOUGHTS.length)]}</i>`, dur: 3.2, quiet: true });
}
function psiBlast() {
  if (P.psi < 45) { toast('PSI DEPLETED'); return; }
  P.psi -= 45; AudioSys.play('blast', 1, 0, 0.8); psiFlash(1); G.shake = 0.5; boomFx(P.x, 1.2, P.z, 9, 0xc86bff); fxLight.intensity = 200;
  let n = 0; for (const e of G.enemies) { if (e.dead || e.t.turret) continue; const d = hyp(e.x - P.x, e.z - P.z); if (d < 12 && los(P.x, P.z, e.x, e.z)) { n++; damageEnemy(e, 22, 'burn'); if (!e.dead) e.stun = e.t.boss ? 1.5 : 4.5; } }
  if (n) toast(`PSI SHOCK — ${n} MIND${n > 1 ? 'S' : ''} BROKEN`);
}
function setSlow(on) { canvas.classList.toggle('slow', on); $('slowfx').style.opacity = on ? 1 : 0; AudioSys.setSlow(on); }
function useSlomo() { if (P.slomo <= 0 || P.slowT > 0) return; P.slomo--; P.slowT = 6.5; setSlow(true); AudioSys.play('slomo', 1, 0, 0.8); toast('SLO-MO', true); }

function updatePlayer(dt) {
  // look handled in mousemove
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const sprint = keys.ShiftLeft || keys.ShiftRight, sp = sprint ? 8.2 : 5.6;
  let wx = -Math.sin(P.yaw) * f + Math.cos(P.yaw) * s, wz = -Math.cos(P.yaw) * f - Math.sin(P.yaw) * s; const wl = hyp(wx, wz); if (wl > 0) { wx = wx / wl * sp; wz = wz / wl * sp; }
  const acc = Math.min(1, dt * (P.y > 0 ? 3 : 12)); P.vx += (wx - P.vx) * acc; P.vz += (wz - P.vz) * acc;
  moveEnt(P, P.vx * dt, P.vz * dt, PR);
  if (keys.Space && P.y <= 0) { P.vy = 5.2; AudioSys.play('jump', 0.6, 0, 0.1); }
  P.vy -= 15 * dt; P.y += P.vy * dt; if (P.y <= 0) { if (P.vy < -4) AudioSys.play('step', 1, 0, 0.1); P.y = 0; P.vy = 0; }
  const v = hyp(P.vx, P.vz); if (v > 0.5 && P.y <= 0) { const ob = P.bob; P.bob += dt * v * 1.55; if (Math.floor(P.bob / Math.PI) !== Math.floor(ob / Math.PI)) AudioSys.play('step', sprint ? 0.8 : 0.55, Math.sin(P.bob) > 0 ? 0.2 : -0.2, 0.15); }
  // weapon
  P.fireT -= dt; P.recoil = Math.max(0, P.recoil - dt * 5);
  if (P.reloadT > 0) { P.reloadT -= dt; if (P.reloadT <= 0) { const need = magSize() - P.mag, take = Math.min(need, P.ammo.std || 0); P.mag += take; P.ammo.std -= take; } }
  else if (mouseDown && P.fireT <= 0) { fire(); firePressed = false; }
  if ((P.ammo.std || 0) <= 0 && P.mag <= 0) { P.fab = (P.fab || 0) + dt; if (P.fab > 0.8) { P.fab = 0; P.ammo.std = 1; } }  // emergency fabrication: never fully dry
  // psi & slo-mo
  P.psi = Math.min(100, P.psi + dt * 2.8); if (P.senseT > 0) P.senseT -= dt;
  if (P.slowT > 0) { P.slowT -= dt; if (P.slowT <= 0) setSlow(false); }
  if (P.hurtT > 0) P.hurtT = Math.max(0, P.hurtT - dt * 1.2); if (P.psiFx > 0) P.psiFx -= dt;
  if (P.hitT > 0) P.hitT -= dt;
  // pickups
  for (const p of G.pickups) { if (p.taken) continue; p.mesh.rotation.y += dt * 2; p.mesh.position.y = 0.6 + Math.sin(G.time * 2.5 + p.ph) * 0.08; if (hyp(p.x - P.x, p.z - P.z) < 1.25 && tryPickup(p)) { p.taken = true; world.remove(p.mesh); } }
  // cell change -> pathing + map reveal
  const cx = cellOf(P.x), cz = cellOf(P.z), ci = cz * N + cx;
  if (ci !== lastCell) { lastCell = ci; computeFlow(); for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) { const x = cx + a, z = cz + b; if (x >= 0 && z >= 0 && x < N && z < N && a * a + b * b <= 27) seen[z * N + x] = 1; } }
  // boss room trigger
  const A = G.L.arena; if (G.bossList.length && !G.flags.boss && cx >= A.x && cx < A.x + A.w && cz >= A.z && cz < A.z + A.h) triggerBoss();
  // exit
  if (G.exitOpen && cellAt(cx, cz) === T_EXIT) levelComplete();
}

// =====================================================================================
//  HUD / UI
// =====================================================================================
const SPK = { DREDD: '#e8c35a', ANDERSON: '#8fd3ff', 'MA-MA': '#ff4d6d', PA: '#ff4d6d', KAY: '#d98a5a', MEDIC: '#9be8c0', TECHIE: '#7de8ff', LEX: '#ff7a5a', KAPLAN: '#ff7a5a', CALEB: '#ff5a3a', 'BIG JOE': '#ff8a3a' };
function say(who, text) { G.subs.push({ html: `<b style="color:${SPK[who] || '#fff'}">${who === 'PA' ? 'MA-MA · BLOCK PA' : who}</b>${text}`, dur: clamp(1.6 + text.length * 0.052, 2.4, 7) }); }
function updateSubs(dt) {
  const el = $('subs'); if (G.subT > 0) { G.subT -= dt; if (G.subT <= 0) el.innerHTML = ''; }
  if (G.subT <= 0 && G.subs.length) { const s = G.subs.shift(); el.innerHTML = `<div>${s.html}</div>`; G.subT = s.dur; if (!s.quiet) AudioSys.play('radio', 1, 0, 0); }
}
function toast(text, big) { const el = $('toast'), d = document.createElement('div'); d.textContent = text; if (big) d.className = 'big'; el.appendChild(d); while (el.children.length > 4) el.removeChild(el.firstChild); setTimeout(() => d.remove(), 2700); }
function setT(el, v) { if (el._v !== v) { el._v = v; el.textContent = v; } }
function setW(el, v) { v = Math.round(v); if (el._w !== v) { el._w = v; el.style.width = v + '%'; } }
function hudModes() {
  const el = $('modes'); el.innerHTML = '';
  MODES.forEach((m, i) => { const d = document.createElement('div'), un = P.unlocked.includes(m.id); d.className = (m.id === P.mode ? 'on ' : '') + (un ? '' : 'locked'); d.innerHTML = `${i + 1} ${m.short}<small>${un ? (m.id === 'std' ? (P.ammo.std || 0) + P.mag : (P.ammo[m.id] || 0)) : '—'}</small>`; el.appendChild(d); });
  el._k = hudKey();
}
const hudKey = () => P.mode + '|' + P.unlocked.length + '|' + MODES.map(m => P.ammo[m.id] || 0).join(',') + '|' + P.mag;
function remaining() { let n = 0; for (const e of G.enemies) if (!e.dead) n++; return n; }
const NEED_TEXT = { kay: 'Find Kay and read his mind', techie: 'Reach the Clan Techie in the control room' };
function refreshObjective() {
  if (!G.L) return; const def = G.L.def, r = remaining(), need = def.need && !G.flags[def.need], el = $('objective');
  setT($('hostiles').firstElementChild, r);
  if (r > 0) { el.textContent = `Eliminate all hostiles — ${r} remaining` + (need ? ` · ${NEED_TEXT[def.need]}` : ''); el.classList.remove('done'); }
  else if (need) { el.textContent = NEED_TEXT[def.need]; el.classList.remove('done'); }
  else { el.textContent = 'Floor secured — reach the elevator (green beacon)'; el.classList.add('done'); }
  if (r === 0 && !G.flags.clearSaid && (def.need !== 'techie' || !need)) { G.flags.clearSaid = true; (def.clear || []).forEach(l => say(l[0], l[1])); }
  if (r === 0 && !need && !G.exitOpen) { setExit(true); AudioSys.play('door', 1, 0, 0.6); toast('ELEVATOR UNLOCKED', true); }
  if (r > 0 && r <= 3) for (const e of G.enemies) if (!e.dead && e.state === 'idle' && (!e.t.boss || G.flags.boss)) e.state = 'combat';
  if (r > 0 && !G.flags.half && G.lvl.kills >= Math.ceil(G.L.enemies.length / 2)) { G.flags.half = true; G.timers.push({ t: 1.5, fn: () => saveCheckpoint(true) }); }
}
const mm = $('minimap').getContext('2d'), ind = $('indicators'), ictx = ind.getContext('2d');
let mmT = 0;
function drawMinimap() {
  const S = 170, k = S / N; mm.clearRect(0, 0, S, S);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { if (!seen[z * N + x]) continue; const t = grid[z * N + x]; if (t === T_WALL) continue; mm.fillStyle = t === T_VOID ? 'rgba(10,20,40,.9)' : t === T_EXIT ? (G.exitOpen ? '#2cff7a' : '#c01828') : t === T_FLOOR ? 'rgba(170,175,180,.42)' : 'rgba(110,100,70,.7)'; mm.fillRect(x * k, z * k, k + 0.5, k + 0.5); }
  const showE = P.senseT > 0 || remaining() <= 3;
  for (const p of G.pickups) if (!p.taken && seen[cellOf(p.z) * N + cellOf(p.x)]) { mm.fillStyle = PICK[p.kind].up ? '#ffc830' : p.kind === 'health' ? '#ff5a6a' : 'rgba(255,255,255,.55)'; mm.fillRect(p.x / CELL * k - 1, p.z / CELL * k - 1, 2.5, 2.5); }
  for (const e of G.enemies) { if (e.dead) continue; if (!(showE || (!e.t.turret && hyp(e.x - P.x, e.z - P.z) < AWARE))) continue; mm.fillStyle = e.t.boss ? '#ff2a7a' : '#ff4040'; const r = e.t.boss ? 3 : 2; mm.fillRect(e.x / CELL * k - r, e.z / CELL * k - r, r * 2, r * 2); }
  if (G.npc && !G.npc.done) { mm.fillStyle = '#f2b632'; mm.fillRect(G.npc.x / CELL * k - 2.5, G.npc.z / CELL * k - 2.5, 5, 5); }
  if (G.dredd) { mm.fillStyle = '#e8c35a'; mm.beginPath(); mm.arc(G.dredd.x / CELL * k, G.dredd.z / CELL * k, 2.5, 0, 6.3); mm.fill(); }
  mm.save(); mm.translate(P.x / CELL * k, P.z / CELL * k); mm.rotate(-P.yaw); mm.fillStyle = '#8fd3ff'; mm.beginPath(); mm.moveTo(0, -6); mm.lineTo(4, 5); mm.lineTo(0, 3); mm.lineTo(-4, 5); mm.fill(); mm.restore();
}
function drawIndicators(dt) {
  const w = ind.width, h = ind.height; ictx.clearRect(0, 0, w, h); const R = Math.min(w, h) * 0.2, cx = w / 2, cy = h / 2;
  for (let i = G.inds.length - 1; i >= 0; i--) {
    const q = G.inds[i]; q.life -= dt; if (q.life <= 0) { G.inds.splice(i, 1); continue; }
    const dx = q.x - P.x, dz = q.z - P.z, a = Math.atan2(dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw), -dx * Math.sin(P.yaw) - dz * Math.cos(P.yaw)) - Math.PI / 2;
    const k = q.life / q.max; ictx.beginPath(); ictx.arc(cx, cy, q.kind ? R : R * 1.18, a - (q.kind ? 0.3 : 0.16), a + (q.kind ? 0.3 : 0.16));
    ictx.strokeStyle = q.kind ? `rgba(230,30,50,${k * 0.9})` : `rgba(242,182,50,${0.25 + 0.6 * (1 - k)})`; ictx.lineWidth = q.kind ? 9 : 4; ictx.stroke();
  }
  // passive psychic awareness: a pip for every mind within range, walls or not
  let minds = 0; const r0 = R * 0.52;
  for (const e of G.enemies) {
    if (e.dead || e.t.turret) continue; const dx = e.x - P.x, dz = e.z - P.z, d = hyp(dx, dz); if (d > AWARE) continue; minds++;
    const a = Math.atan2(dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw), -dx * Math.sin(P.yaw) - dz * Math.cos(P.yaw)), near = 1 - d / AWARE, sz = 5 + near * 7 + (e.t.boss ? 4 : 0);
    ictx.save(); ictx.translate(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0); ictx.rotate(a); ictx.beginPath(); ictx.moveTo(0, -sz); ictx.lineTo(sz * 0.7, sz * 0.5); ictx.lineTo(0, sz * 0.15); ictx.lineTo(-sz * 0.7, sz * 0.5); ictx.closePath();
    const al = 0.3 + 0.6 * near; if (e.state === 'combat') { ictx.fillStyle = e.t.boss ? `rgba(255,60,130,${al})` : `rgba(210,120,255,${al})`; ictx.fill(); } else { ictx.strokeStyle = `rgba(200,150,255,${al})`; ictx.lineWidth = 1.5; ictx.stroke(); }
    ictx.restore();
  }
  setT($('minds').firstElementChild, minds); $('minds').classList.toggle('on', minds > 0);
}
function updateHud(dt) {
  setW($('hpfill'), P.hp); setT($('hpnum'), Math.max(0, Math.ceil(P.hp)));
  setW($('arfill'), P.armor / P.maxArmor * 100); setT($('arnum'), Math.ceil(P.armor));
  setW($('psfill'), P.psi); setT($('psnum'), Math.floor(P.psi));
  setT($('slocount').children[0], P.slomo); $('vitals').classList.toggle('low', P.hp < 30);
  const m = modeById[P.mode]; setT($('modename'), P.reloadT > 0 ? 'RELOADING' : m.name);
  if (P.mode === 'std') { setT($('ammomain'), P.mag); setT($('ammores'), '/ ' + (P.ammo.std || 0)); $('ammo').classList.toggle('low', P.mag <= 5); }
  else { setT($('ammomain'), P.ammo[m.id] || 0); setT($('ammores'), ''); $('ammo').classList.toggle('low', (P.ammo[m.id] || 0) <= 2); }
  if ($('modes')._k !== hudKey()) hudModes();
  $('dmgfx').style.opacity = Math.min(0.95, P.hurtT + (P.hp < 30 ? 0.25 + 0.1 * Math.sin(G.time * 6) : 0));
  $('psifx').style.opacity = (P.psiFx > 0 ? Math.min(1, P.psiFx) : 0) + (P.senseT > 0 ? 0.45 : 0);
  $('hitmark').style.opacity = P.hitT > 0 ? 1 : 0;
  // boss bar
  const bb = $('bossbar'); if (G.flags.boss && G.bossList.some(b => !b.dead)) { bb.classList.remove('hidden'); let hp = 0, mx = 0; G.bossList.forEach(b => { hp += Math.max(0, b.hp); mx += b.maxHp; }); setT($('bossname'), G.bossList.filter(b => !b.dead).map(b => b.t.name).join(' · ')); setW($('bossfill'), hp / mx * 100); } else bb.classList.add('hidden');
  // prompt
  const n = G.npc, pr = $('prompt'); if (n && !n.done && hyp(n.x - P.x, n.z - P.z) < 2.8) { pr.classList.remove('hidden'); if (pr._t !== n.type) { pr._t = n.type; pr.innerHTML = `<kbd>E</kbd> ${{ kay: 'READ KAY\'S MIND', medic: 'ASK THE MEDIC FOR TREATMENT', techie: 'CONFRONT THE TECHIE' }[n.type]}`; } } else pr.classList.add('hidden');
  mmT -= dt; if (mmT <= 0) { mmT = 0.1; drawMinimap(); }
  drawIndicators(dt);
}
const SCREENS = ['screen-title', 'screen-diff', 'screen-help', 'screen-brief', 'screen-pause', 'screen-dead', 'screen-end', 'screen-win'];
function show(id) { SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id)); $('hud').classList.toggle('hidden', !(G.state === 'play' || G.state === 'pause' || G.state === 'dead') || id === 'screen-title'); }
function lock() { if (TEST) return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
function unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

// =====================================================================================
//  SAVE / LOAD
// =====================================================================================
function snapPlayer() { return { hp: P.hp, armor: P.armor, maxArmor: P.maxArmor, psi: P.psi, ammo: Object.assign({}, P.ammo), mag: P.mag, unlocked: P.unlocked.slice(), mode: P.mode, dmgMul: P.dmgMul, capMul: P.capMul, slomo: P.slomo }; }
function saveCheckpoint(mid) {
  if (P.hp <= 0) return;
  const s = { v: 1, diff: G.diffKey, level: G.li, player: snapPlayer(), stats: G.stats, lvl: G.lvl, mid: null, when: Date.now() };
  if (mid) s.mid = { dead: G.enemies.filter(e => e.dead && e.id < 1000).map(e => e.id), taken: G.pickups.filter(p => p.taken && p.id >= 0).map(p => p.id), flags: Object.assign({}, G.flags), barrels: G.barrelsGone.slice(), pos: [P.x, P.z, P.yaw] };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); if (mid) { toast('◆ CHECKPOINT SAVED'); AudioSys.play('checkpoint', 1, 0, 0); } } catch (e) {}
}
function readSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); return s && s.v === 1 && LEVELS[s.level] && DIFFS[s.diff] ? s : null; } catch (e) { return null; } }
function loadSave() {
  const s = readSave(); if (!s) return false;
  G.diffKey = s.diff; G.diff = DIFFS[s.diff]; resetPlayer(); Object.assign(P, s.player); P.ammo = Object.assign({}, s.player.ammo); P.unlocked = s.player.unlocked.slice();
  G.stats = Object.assign({ kills: 0, shots: 0, hits: 0, time: 0, deaths: 0 }, s.stats);
  startLevel(s.level, s.mid, s.lvl); return true;
}

// =====================================================================================
//  GAME FLOW
// =====================================================================================
function startLevel(li, mid, lvlStats) {
  G.li = li; const L = G.L = genLevel(li, G.diffKey), def = L.def;
  G.enemies = []; G.pickups = []; G.bossList = []; G.timers = []; G.inds = []; G.subs = []; G.subT = 0; $('subs').innerHTML = ''; $('toast').innerHTML = '';
  G.projs.forEach(p => fxGroup.remove(p.mesh)); G.projs = []; parts.forEach(p => { p.life = 0; p.mesh.visible = false; }); tracers.forEach(p => { p.life = 0; p.mesh.visible = false; }); booms.forEach(p => { p.life = 0; p.mesh.visible = false; });
  G.flags = mid ? Object.assign({}, mid.flags) : {}; G.barrelsGone = []; G.npc = null; G.dredd = null; G.summonId = 1000; G.shake = 0; G.time = 0;
  G.lvl = mid && lvlStats ? Object.assign({}, lvlStats) : { kills: 0, shots: 0, hits: 0, time: 0 };
  buildWorld(L); canvas.classList.remove('dead'); setSlow(false);
  Object.assign(P, { x: L.start.x, z: L.start.z, yaw: L.start.yaw, pitch: 0, y: 0, vy: 0, vx: 0, vz: 0, fireT: 0.3, reloadT: 0, recoil: 0, senseT: 0, slowT: 0, hurtT: 0, psiFx: 0, hitT: 0 });
  let newModes = [];
  if (mid) {
    P.x = mid.pos[0]; P.z = mid.pos[1]; P.yaw = mid.pos[2]; P.hp = Math.max(P.hp, 60);
    mid.barrels.forEach(i => { if (grid[i] === T_BARREL) { grid[i] = T_FLOOR; const m = barrelMeshes[i]; if (m) world.remove(m); G.barrelsGone.push(i); } });
  } else {
    (def.unlock || []).forEach(m => { if (!P.unlocked.includes(m)) { P.unlocked.push(m); P.ammo[m] = START_AMMO[m]; newModes.push(m); } });
    P.unlocked.sort((a, b) => MODES.indexOf(modeById[a]) - MODES.indexOf(modeById[b]));
    P.hp = Math.max(P.hp, 50);
  }
  const dead = new Set(mid ? mid.dead : []), taken = new Set(mid ? mid.taken : []);
  L.enemies.forEach(r => { if (!dead.has(r.id)) spawnEnemy(r); });
  if (mid && G.flags.boss) G.bossList.forEach(b => b.state = 'combat');
  L.pickups.forEach(r => { if (!taken.has(r.id)) addPickup(r); });
  if (L.npc) spawnNpc(L.npc);
  if (def.dredd) spawnDredd();
  setExit(false); computeFlow(); vmStrip.material.color.setHex(modeById[P.mode].color);
  setT($('floorlabel'), 'LEVEL ' + String(def.floor).padStart(3, '0')); setT($('floorname'), def.title);
  G.exitOpen = false; refreshObjective(); hudModes();
  if (!mid) saveCheckpoint(false);
  G.introDone = !!mid;
  if (mid) beginPlay();
  else {
    G.state = 'brief'; unlock();
    $('brief-eyebrow').textContent = `PEACH TREES · ${G.diff.name} · FLOOR ${li + 1} OF ${LEVELS.length}`; $('brief-floor').textContent = String(def.floor).padStart(3, '0'); $('brief-title').textContent = def.title; $('brief-sub').textContent = def.sub;
    $('brief-text').innerHTML = def.brief.replace(/\n\n/g, '<br><br>');
    $('brief-unlock').innerHTML = newModes.map(m => `▸ LAWGIVER: <b>${modeById[m].name}</b> — ${modeById[m].desc}`).join('<br>');
    show('screen-brief');
  }
}
function beginPlay() {
  G.state = 'play'; show(null); lock(); AudioSys.init(); AudioSys.startMusic(G.L.def.music); document.body.classList.add('cine'); setTimeout(() => document.body.classList.remove('cine'), 3500);
  if (!G.introDone) { G.introDone = true; if (G.li === 0) { AudioSys.play('alarm', 0.7, 0, 0.6); AudioSys.play('shutter', 1, 0, 0.8); G.shake = 0.6; } (G.L.def.intro || []).forEach(l => say(l[0], l[1])); toast(`LEVEL ${G.L.def.floor} — ${G.L.def.title}`, true); }
}
function pause() { if (G.state !== 'play') return; G.state = 'pause'; $('pause-info').textContent = `${G.diff.name} · LEVEL ${G.L.def.floor} · ${G.stats.kills} JUDGED`; show('screen-pause'); unlock(); }
function resume() { if (G.state !== 'pause') return; G.state = 'play'; show(null); lock(); }
function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + String(s).padStart(2, '0'); }
function statsHtml(o) { const acc = o.shots ? Math.round(o.hits / o.shots * 100) : 0; return `<div>Hostiles judged <b>${o.kills}</b></div><div>Accuracy <b>${acc}%</b></div><div>Time <b>${fmtTime(o.time)}</b></div><div>Grade <b>${G.diff.name}</b></div>`; }
function levelComplete() {
  if (G.state !== 'play') return; const def = G.L.def; setSlow(false); P.slowT = 0; unlock(); AudioSys.setIntensity(0.1); AudioSys.play('door', 1, 0, 0.6);
  if (def.reward) applyUpgrade(def.reward);
  if (G.li >= LEVELS.length - 1) { G.state = 'win'; try { localStorage.removeItem(SAVE_KEY); } catch (e) {} $('win-stats').innerHTML = statsHtml(G.stats) + `<div>Times downed <b>${G.stats.deaths}</b></div><div>Assessment <b>PASS</b></div>`; AudioSys.stopMusic(); show('screen-win'); return; }
  G.state = 'levelend'; $('end-eyebrow').textContent = `LEVEL ${String(def.floor).padStart(3, '0')} SECURED`; $('end-title').textContent = def.title + ' — CLEAR';
  $('end-stats').innerHTML = statsHtml(G.lvl) + (def.reward ? `<div style="grid-column:1/3;color:#ffc830">Recovered: ${PICK[def.reward].label}</div>` : '');
  $('btn-next').textContent = `ELEVATOR TO LEVEL ${LEVELS[G.li + 1].floor}`; show('screen-end');
}
function toTitle() { G.state = 'menu'; unlock(); AudioSys.stopMusic(); setSlow(false); canvas.classList.remove('dead'); refreshTitle(); show('screen-title'); }
function refreshTitle() { const s = readSave(), b = $('btn-continue'); b.classList.toggle('hidden', !s); if (s) $('continue-info').textContent = `LEVEL ${String(LEVELS[s.level].floor).padStart(3, '0')} · ${DIFFS[s.diff].name}`; }

// =====================================================================================
//  MAIN LOOP
// =====================================================================================
function updateLights(dt) {
  const L = G.L.lamps; for (const l of L) l.d = hyp(l.x - P.x, l.z - P.z); const sorted = L.slice().sort((a, b) => a.d - b.d);
  for (let i = 0; i < LIGHTS.length; i++) { const li = LIGHTS[i], l = sorted[i]; if (!l) { li.intensity = 0; continue; } let k = clamp(1 - (l.d - 22) / 12, 0, 1); if (l.fl) { const n = Math.sin(G.time * 23 + l.ph) + Math.sin(G.time * 7.3 + l.ph * 2); if (n > 1.1) k *= 0.15; } li.position.set(l.x, l.y, l.z); li.color.setHex(l.col); if (li.isSpotLight) { li.position.y = WALL_H - 0.12; li.target.position.set(l.x, 0, l.z); li.intensity = 70 * k; } else li.intensity = 46 * k; }
}
function update(dt) {
  const slow = P.slowT > 0, wdt = dt * (slow ? 0.28 : 1), pdt = dt * (slow ? 0.8 : 1);
  G.time += dt; G.stats.time += dt; G.lvl.time += dt;
  updatePlayer(pdt); if (G.state !== 'play') return;
  if (!G.freeze) { for (const e of G.enemies) updateEnemy(e, wdt); separate(); updateDredd(wdt); }
  updateRigs(wdt); updateProjs(wdt);
  for (let i = G.timers.length - 1; i >= 0; i--) { const t = G.timers[i]; t.t -= wdt; if (t.t <= 0) { G.timers.splice(i, 1); t.fn(); } }
  updateFx(wdt); updateSubs(dt); updateLights(dt);
  if (G.npc) G.npc.mark.rotation.y += dt * 2;
  // exit beacon pulse
  if (exitBeam) exitBeam.material.opacity = 0.16 + 0.1 * Math.sin(G.time * 3);
  let awake = 0; for (const e of G.enemies) if (!e.dead && e.state === 'combat') awake++;
  AudioSys.setIntensity(G.flags.boss && G.bossList.some(b => !b.dead) ? 1 : awake ? Math.min(0.95, 0.5 + awake * 0.08) : 0.12);
  updateHud(dt);
}
let menuA = 0;
function render(dt) {
  if (!G.L) return;
  if (G.state === 'menu' || G.state === 'brief') {
    menuA += dt * 0.06; const L = G.L, cc = (L.c + 0.5) * CELL, r = 3.5 * CELL;
    if (G.state === 'menu') { camera.position.set(cc, 2.1 + Math.sin(menuA * 2) * 0.5, cc); camera.rotation.set(-0.12, menuA * 2, 0); P.x = cc; P.z = cc; G.time += dt; updateLights(dt); }
    else { camera.position.set(P.x, EYE, P.z); camera.rotation.set(0, P.yaw + Math.sin(menuA * 3) * 0.15, 0); updateLights(dt); }
    vm.visible = false;
  } else {
    const bobY = Math.sin(P.bob * 2) * 0.035 * Math.min(1, hyp(P.vx, P.vz) / 5), sh = G.shake;
    camera.position.set(P.x + rand(-1, 1) * sh * 0.06, EYE + P.y + bobY + rand(-1, 1) * sh * 0.06, P.z);
    camera.rotation.set(P.pitch + rand(-1, 1) * sh * 0.02, P.yaw + rand(-1, 1) * sh * 0.02, G.state === 'dead' ? 0.5 : rand(-1, 1) * sh * 0.02);
    if (G.state === 'dead') camera.position.y = 0.5;
    G.shake = Math.max(0, G.shake - dt * 2.2);
    vm.visible = G.state !== 'dead';
    const rl = P.reloadT > 0 ? Math.sin(Math.min(1, P.reloadT / 1.15) * Math.PI) : 0;
    vmGun.position.set(0.23 + Math.cos(P.bob) * 0.008, -0.2 + Math.abs(Math.sin(P.bob)) * 0.01 - rl * 0.16, -0.66 + P.recoil * 0.05);
    vmGun.rotation.set(P.recoil * 0.12 - rl * 0.7, 0.04, rl * 0.3);
    if (P.flashT > 0) { P.flashT -= dt; vmFlash.visible = true; vmFlash.rotation.z = Math.random() * 6; muzzleLight.intensity = 90; } else { vmFlash.visible = false; muzzleLight.intensity = 0; }
  }
  if (HQ && composer) { composer.render(dt); return; }
  renderer.setRenderTarget(null); renderer.clear(); renderer.render(scene, camera);
  if (vm.visible) { renderer.clearDepth(); renderer.render(vmScene, vmCam); }
}
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (G.state === 'play') update(dt);
  render(dt);
}
function resize() { const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); } camera.aspect = vmCam.aspect = w / h; camera.updateProjectionMatrix(); vmCam.updateProjectionMatrix(); ind.width = w; ind.height = h; }

// =====================================================================================
//  INPUT & BOOT
// =====================================================================================
addEventListener('resize', resize);
addEventListener('keydown', e => {
  if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
  if (e.repeat) return; keys[e.code] = true;
  if (G.state === 'pause' && e.code === 'KeyP') return resume();
  if (G.state !== 'play') return;
  if (e.code.startsWith('Digit')) { const m = MODES[+e.code[5] - 1]; if (m) { if (P.unlocked.includes(m.id)) setMode(m.id); else toast(m.name + ' — NOT YET AUTHORISED'); } }
  else if (e.code === 'KeyR') reload(); else if (e.code === 'KeyQ') psiSense(); else if (e.code === 'KeyF') psiBlast(); else if (e.code === 'KeyX') useSlomo(); else if (e.code === 'KeyE') interactNpc();
  else if (e.code === 'KeyP' || (TEST && e.code === 'Escape')) pause();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseDown = false; });
canvas.addEventListener('mousedown', e => { if (G.state !== 'play') return; if (!TEST && document.pointerLockElement !== canvas) { lock(); return; } if (e.button === 0) { mouseDown = true; firePressed = true; } else if (e.button === 2) psiBlast(); });
addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (G.state !== 'play' || (!TEST && document.pointerLockElement !== canvas)) return; const s = 0.0022 * (P.slowT > 0 ? 0.85 : 1); P.yaw -= e.movementX * s; P.pitch = clamp(P.pitch - e.movementY * s, -1.45, 1.45); });
addEventListener('wheel', e => { if (G.state === 'play') cycleMode(e.deltaY > 0 ? 1 : -1); }, { passive: true });
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas) { mouseDown = false; if (G.state === 'play' && !TEST) pause(); } });

async function boot() {
  initPost(); setQuality(HQ); resize(); requestAnimationFrame(frame);
  try { await loadAssets(); } catch (e) { console.warn('asset load failed, using built-in graphics', e); }
  initTextures(); $('loading').classList.add('hidden'); $('title-menu').classList.remove('hidden');
  // difficulty buttons
  const dl = $('diff-list'); Object.keys(DIFFS).forEach(k => { const b = document.createElement('button'); b.innerHTML = `${DIFFS[k].name}<span class="d">${DIFFS[k].desc}</span>`; b.onclick = () => { AudioSys.init(); AudioSys.play('ui'); G.diffKey = k; G.diff = DIFFS[k]; resetPlayer(); G.stats = { kills: 0, shots: 0, hits: 0, time: 0, deaths: 0 }; startLevel(0, null); }; dl.appendChild(b); });
  $('btn-new').onclick = () => { AudioSys.init(); AudioSys.play('ui'); show('screen-diff'); };
  $('btn-help').onclick = () => { AudioSys.init(); AudioSys.play('ui'); show('screen-help'); };
  document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => show('screen-title'));
  $('btn-continue').onclick = () => { AudioSys.init(); AudioSys.play('ui'); loadSave(); };
  $('btn-deploy').onclick = () => { AudioSys.init(); beginPlay(); };
  $('btn-resume').onclick = resume;
  $('btn-restart-cp').onclick = () => { if (!loadSave()) resume(); };
  $('btn-retry').onclick = () => { if (!loadSave()) toTitle(); };
  $('btn-vol').onclick = () => { $('btn-vol').textContent = 'MUSIC: ' + (AudioSys.toggleMusic() ? 'ON' : 'OFF'); };
  $('btn-gfx').onclick = () => setQuality(!HQ);
  $('btn-quit').onclick = toTitle; $('btn-dead-quit').onclick = toTitle; $('btn-win-title').onclick = toTitle;
  $('btn-next').onclick = () => { AudioSys.play('ui'); startLevel(G.li + 1, null); };
  // title backdrop: the atrium of the ground floor
  G.L = genLevel(0, 'street'); buildWorld(G.L); refreshTitle(); show('screen-title');
  if (TEST) window.__pt = { G, P, LEVELS, genLevel, startLevel, loadSave, saveCheckpoint, levelComplete, damageEnemy, update, beginPlay, cellAt, walkable };
}
boot();
})();
