/* Sundart — particles, trails, pickups and other moving dressing. */
(function () {
  'use strict';
  const T = window.THREE;

  /* ---------------- generic particle pool ---------------- */
  function makeParticles(max, additive) {
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max);
    const vel = new Float32Array(max * 3), life = new Float32Array(max), maxLife = new Float32Array(max);
    const grav = new Float32Array(max), drag = new Float32Array(max), size0 = new Float32Array(max), alpha0 = new Float32Array(max);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('color', new T.BufferAttribute(col, 4).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('size', new T.BufferAttribute(size, 1).setUsage(T.DynamicDrawUsage));
    const mat = new T.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending, fog: false,
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vCol; uniform float uScale;
        void main(){ vCol = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vCol; void main(){ vec2 d = gl_PointCoord - 0.5; float a = 1.0 - smoothstep(0.12, 0.5, length(d)); if (a * vCol.a < 0.004) discard; gl_FragColor = vec4(vCol.rgb, vCol.a * a); }`
    });
    const points = new T.Points(geo, mat);
    points.frustumCulled = false;
    let cursor = 0;
    for (let i = 0; i < max; i++) pos[i * 3 + 1] = -9999;

    function emit(o) {
      const i = cursor; cursor = (cursor + 1) % max;
      pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
      vel[i * 3] = o.vx || 0; vel[i * 3 + 1] = o.vy || 0; vel[i * 3 + 2] = o.vz || 0;
      life[i] = maxLife[i] = o.life || 1;
      grav[i] = o.gravity === undefined ? 9.8 : o.gravity; drag[i] = o.drag || 0;
      size0[i] = o.size || 0.5; alpha0[i] = o.alpha === undefined ? 1 : o.alpha;
      col[i * 4] = o.r; col[i * 4 + 1] = o.g; col[i * 4 + 2] = o.b; col[i * 4 + 3] = alpha0[i];
      size[i] = size0[i];
    }
    function burst(n, base, spread) {
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2, e = Math.random();
        const sp = spread.speed * (0.35 + 0.65 * Math.random());
        const up = spread.up === undefined ? 0.5 : spread.up;
        emit(Object.assign({}, base, {
          x: base.x + (Math.random() - 0.5) * (spread.radius || 0), y: base.y, z: base.z + (Math.random() - 0.5) * (spread.radius || 0),
          vx: Math.cos(a) * sp * (1 - up * e) + (base.vx || 0), vy: sp * up * (0.4 + e) + (base.vy || 0), vz: Math.sin(a) * sp * (1 - up * e) + (base.vz || 0),
          life: (base.life || 1) * (0.6 + 0.6 * Math.random()), size: (base.size || 0.5) * (0.6 + 0.8 * Math.random())
        }));
      }
    }
    function update(dt, h) {
      mat.uniforms.uScale.value = h * 0.9;
      for (let i = 0; i < max; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { pos[i * 3 + 1] = -9999; col[i * 4 + 3] = 0; continue; }
        const d = Math.max(0, 1 - drag[i] * dt);
        vel[i * 3] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - grav[i] * dt; vel[i * 3 + 2] *= d;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const k = life[i] / maxLife[i];
        col[i * 4 + 3] = alpha0[i] * Math.min(1, k * 2.2);
        size[i] = size0[i] * (1.5 - 0.5 * k);
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.attributes.size.needsUpdate = true;
    }
    return { points, emit, burst, update };
  }

  /* ---------------- wing-tip ribbon ---------------- */
  function makeRibbon(n, color) {
    const pos = new Float32Array(n * 2 * 3), col = new Float32Array(n * 2 * 4);
    const idx = [];
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('color', new T.BufferAttribute(col, 4).setUsage(T.DynamicDrawUsage));
    geo.setIndex(idx);
    const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }));
    mesh.frustumCulled = false;
    const pts = []; // newest first
    const c = new T.Color(color);
    const tmp = new T.Vector3(), dir = new T.Vector3(), side = new T.Vector3();
    let strength = 0;
    function reset() { pts.length = 0; geo.setDrawRange(0, 0); }
    function setColor(hex) { c.set(hex); }
    function push(p, s) {
      strength = s;
      pts.unshift({ x: p.x, y: p.y, z: p.z, s });
      if (pts.length > n) pts.pop();
    }
    function fade(dt) { for (const p of pts) p.s *= Math.max(0, 1 - dt * 1.5); }
    function update(camPos) {
      const m = pts.length;
      if (m < 2) { geo.setDrawRange(0, 0); return; }
      for (let i = 0; i < m; i++) {
        const p = pts[i], q = pts[Math.min(m - 1, i + 1)], o = pts[Math.max(0, i - 1)];
        dir.set(o.x - q.x, o.y - q.y, o.z - q.z);
        tmp.set(camPos.x - p.x, camPos.y - p.y, camPos.z - p.z);
        side.crossVectors(dir, tmp).normalize();
        const k = 1 - i / (m - 1), w = 0.05 + 0.20 * k;
        const a = i * 6;
        pos[a] = p.x + side.x * w; pos[a + 1] = p.y + side.y * w; pos[a + 2] = p.z + side.z * w;
        pos[a + 3] = p.x - side.x * w; pos[a + 4] = p.y - side.y * w; pos[a + 5] = p.z - side.z * w;
        const al = k * k * p.s;
        for (let j = 0; j < 2; j++) { const b = i * 8 + j * 4; col[b] = c.r * 1.2 + 0.35; col[b + 1] = c.g * 1.2 + 0.35; col[b + 2] = c.b * 1.2 + 0.35; col[b + 3] = al; }
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
      geo.setDrawRange(0, (m - 1) * 6);
    }
    return { mesh, push, update, reset, fade, setColor };
  }

  /* ---------------- speed streaks around the camera ---------------- */
  function makeStreaks(n) {
    const pos = new Float32Array(n * 6), col = new Float32Array(n * 8);
    const seeds = [];
    for (let i = 0; i < n; i++) seeds.push({ x: (Math.random() - 0.5) * 90, y: (Math.random() - 0.5) * 60, z: (Math.random() - 0.5) * 90 });
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('color', new T.BufferAttribute(col, 4).setUsage(T.DynamicDrawUsage));
    const lines = new T.LineSegments(geo, new T.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
    lines.frustumCulled = false;
    const wrap = (v, c, half) => { let d = v - c; d = ((d + half) % (2 * half) + 2 * half) % (2 * half) - half; return c + d; };
    /** rel = velocity of the air relative to the craft-ish (world units/s); the streaks drift with the wind. */
    function update(dt, cam, air, rel, strength) {
      const len = Math.min(7, Math.hypot(rel.x, rel.y, rel.z) * 0.09);
      const l = Math.hypot(rel.x, rel.y, rel.z) || 1;
      for (let i = 0; i < n; i++) {
        const s = seeds[i];
        s.x += air.x * dt; s.y += air.y * dt; s.z += air.z * dt;
        s.x = wrap(s.x, cam.x, 45); s.y = wrap(s.y, cam.y, 30); s.z = wrap(s.z, cam.z, 45);
        const a = i * 6;
        pos[a] = s.x; pos[a + 1] = s.y; pos[a + 2] = s.z;
        pos[a + 3] = s.x + rel.x / l * len; pos[a + 4] = s.y + rel.y / l * len; pos[a + 5] = s.z + rel.z / l * len;
        const d = Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z);
        const al = strength * Math.max(0, 1 - d / 45) * 0.5;
        const b = i * 8;
        col[b] = col[b + 1] = col[b + 2] = 1; col[b + 3] = al;
        col[b + 4] = col[b + 5] = col[b + 6] = 1; col[b + 7] = 0;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    }
    return { lines, update };
  }

  /* ---------------- glow sprite texture ---------------- */
  let glowTex = null;
  function glowTexture() {
    if (glowTex) return glowTex;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    glowTex = new T.CanvasTexture(c);
    return glowTex;
  }

  /* ---------------- pickups: orbs, ring gates, mines, thermals ---------------- */
  function makePickups(round, weather) {
    const grp = new T.Group();
    const disposables = [];
    // orbs
    const orbGeo = new T.IcosahedronGeometry(1.3, 0);
    const orbMat = new T.MeshStandardMaterial({ color: 0xffb21e, emissive: new T.Color(1.0, 0.42, 0.03), emissiveIntensity: 1.25, roughness: 0.18, metalness: 0.55, flatShading: true });
    const haloMat = new T.SpriteMaterial({ map: glowTexture(), color: new T.Color(1.0, 0.55, 0.12), transparent: true, opacity: 0.42, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const orbs = round.orbs.map((o, i) => {
      const g = new T.Group(); g.position.set(o.x, o.y, o.z);
      const m = new T.Mesh(orbGeo, orbMat); g.add(m);
      const h = new T.Sprite(haloMat); h.scale.setScalar(6.5); g.add(h);
      grp.add(g);
      return { g, m, base: o.y, taken: false, phase: i * 0.7 };
    });
    // gates
    const gateGeo = new T.TorusGeometry(8, 0.45, 10, 64);
    const gateMat = new T.MeshBasicMaterial({ color: new T.Color(0.15, 1.7, 1.9) });
    const gateDone = new T.MeshBasicMaterial({ color: new T.Color(0.2, 0.5, 0.55), transparent: true, opacity: 0.35 });
    const gates = round.gates.map((o, i) => {
      const m = new T.Mesh(gateGeo, gateMat); m.position.set(o.x, o.y, o.z);
      // face along the path to the next gate (or straight down-range)
      const nx = round.gates[i + 1] || { x: o.x, y: o.y - 10, z: o.z - 100 };
      const pv = round.gates[i - 1] || { x: 0, y: 150, z: -40 };
      m.lookAt(o.x + (nx.x - pv.x), o.y + (nx.y - pv.y), o.z + (nx.z - pv.z));
      grp.add(m);
      return { m, taken: false };
    });
    // mines
    const mines = [];
    if (weather === 'mines') {
      const coreGeo = new T.IcosahedronGeometry(2.6, 1), spikeGeo = new T.ConeGeometry(0.5, 2.4, 6);
      const coreMat = new T.MeshStandardMaterial({ color: 0x15181d, roughness: 0.35, metalness: 0.9 });
      const eyeMat = new T.MeshBasicMaterial({ color: new T.Color(3.2, 0.25, 0.12) });
      const haloR = new T.SpriteMaterial({ map: glowTexture(), color: new T.Color(1, 0.12, 0.05), transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false, fog: false });
      disposables.push(coreGeo, spikeGeo, coreMat, eyeMat, haloR);
      const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7], [0.7, -0.7, 0], [-0.7, -0.7, 0], [0, -0.7, 0.7], [0, -0.7, -0.7]];
      round.mines.forEach((o, i) => {
        const g = new T.Group(); g.position.set(o.x, o.y, o.z);
        g.add(new T.Mesh(coreGeo, coreMat));
        dirs.forEach(d => { const s = new T.Mesh(spikeGeo, coreMat); const v = new T.Vector3(d[0], d[1], d[2]).normalize(); s.position.copy(v).multiplyScalar(3.2); s.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v); g.add(s); });
        const eye = new T.Mesh(new T.SphereGeometry(0.9, 12, 8), eyeMat); eye.scale.set(1, 1, 0.5); eye.position.z = 2.3; g.add(eye);
        const eye2 = eye.clone(); eye2.position.z = -2.3; g.add(eye2);
        const h = new T.Sprite(haloR); h.scale.setScalar(16); g.add(h);
        grp.add(g);
        mines.push({ g, base: o.y, x: o.x, z: o.z, alive: true, phase: i * 1.3 });
      });
    }
    // thermals
    let thermal = null;
    if (weather === 'thermals') {
      const per = 260, n = per * round.thermals.length;
      const pos = new Float32Array(n * 3), seed = [];
      round.thermals.forEach((t, ti) => { for (let i = 0; i < per; i++) seed.push({ t, a: Math.random() * 6.28, r: Math.sqrt(Math.random()) * t.r, y: Math.random() * t.top, sp: 0.6 + Math.random() * 0.8 }); });
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage));
      const mat = new T.PointsMaterial({ map: glowTexture(), color: new T.Color(1.0, 0.85, 0.6), size: 2.6, transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true, fog: false });
      const pts = new T.Points(geo, mat); pts.frustumCulled = false; grp.add(pts);
      disposables.push(geo, mat);
      thermal = { pos, seed, geo };
    }
    disposables.push(orbGeo, orbMat, haloMat, gateGeo, gateMat, gateDone);

    function reset() {
      orbs.forEach(o => { o.taken = false; o.g.visible = true; o.g.scale.setScalar(1); });
      gates.forEach(g => { g.taken = false; g.m.material = gateMat; g.m.scale.setScalar(1); });
      mines.forEach(m => { m.alive = true; m.g.visible = true; });
    }
    function update(dt, time) {
      for (const o of orbs) {
        if (o.taken) { if (o.g.visible) { o.g.scale.multiplyScalar(Math.max(0, 1 - dt * 9)); if (o.g.scale.x < 0.05) o.g.visible = false; } continue; }
        o.g.position.y = o.base + Math.sin(time * 1.7 + o.phase) * 0.8;
        o.m.rotation.y = time * 1.5 + o.phase; o.m.rotation.x = time * 0.7 + o.phase;
        o.g.scale.setScalar(1 + 0.08 * Math.sin(time * 4 + o.phase));
      }
      for (const g of gates) { if (!g.taken) g.m.scale.setScalar(1 + 0.03 * Math.sin(time * 3)); else g.m.scale.setScalar(Math.min(1.25, g.m.scale.x + dt)); }
      for (const m of mines) { if (m.alive) { m.g.position.y = m.base + Math.sin(time * 0.9 + m.phase) * 2.2; m.g.rotation.y += dt * 0.5; m.g.rotation.x += dt * 0.23; } }
      if (thermal) {
        const { pos, seed } = thermal;
        for (let i = 0; i < seed.length; i++) {
          const s = seed[i];
          s.y += s.t.lift * s.sp * dt * 1.6; s.a += dt * 0.5 * s.sp;
          if (s.y > s.t.top) { s.y = 0; s.r = Math.sqrt(Math.random()) * s.t.r; }
          pos[i * 3] = s.t.x + Math.cos(s.a) * s.r; pos[i * 3 + 1] = s.y; pos[i * 3 + 2] = s.t.z + Math.sin(s.a) * s.r;
        }
        thermal.geo.attributes.position.needsUpdate = true;
      }
    }
    function takeOrb(i) { orbs[i].taken = true; }
    function takeGate(i) { gates[i].taken = true; gates[i].m.material = gateDone; }
    function killMine(i) { mines[i].alive = false; mines[i].g.visible = false; }
    return { group: grp, orbs, gates, mines, reset, update, takeOrb, takeGate, killMine, dispose() { disposables.forEach(d => d.dispose()); } };
  }

  /* ---------------- landing reticle + splash ring ---------------- */
  function makeReticle() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.strokeStyle = '#fff'; g.lineWidth = 10;
    g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 8;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.beginPath(); g.moveTo(128 + Math.cos(a) * 60, 128 + Math.sin(a) * 60); g.lineTo(128 + Math.cos(a) * 122, 128 + Math.sin(a) * 122); g.stroke(); }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 12, 0, Math.PI * 2); g.fill();
    const tex = new T.CanvasTexture(c);
    const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, fog: false, color: new T.Color(1.6, 1.6, 1.6) }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = 5; m.visible = false;
    return m;
  }
  function makeSplashRings(n) {
    const grp = new T.Group(), list = [];
    const geo = new T.RingGeometry(0.82, 1, 64); geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < n; i++) {
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      m.visible = false; grp.add(m); list.push({ m, t: 1, delay: 0 });
    }
    let cur = 0;
    function spawn(x, z, delay) { const r = list[cur]; cur = (cur + 1) % n; r.m.position.set(x, 0.5, z); r.t = 0; r.delay = delay || 0; r.m.visible = true; r.m.material.opacity = 0; }
    function update(dt) { for (const r of list) { if (!r.m.visible) continue; if (r.delay > 0) { r.delay -= dt; continue; } r.t += dt * 0.55; if (r.t >= 1) { r.m.visible = false; continue; } r.m.scale.setScalar(2 + r.t * 26); r.m.material.opacity = (1 - r.t) * 0.7; } }
    return { group: grp, spawn, update };
  }

  SD.fx = { makeParticles, makeRibbon, makeStreaks, makePickups, makeReticle, makeSplashRings, glowTexture };
})();
