/* Sundart — the visual world: sky, ocean, islands, launch ramp, landing decks, glider. */
(function () {
  'use strict';
  const T = window.THREE;
  const P = SD.physics, D = SD.data;

  const SUN_DIR = new T.Vector3(0.55, 0.40, -0.73).normalize();
  const FOG_COLOR = new T.Color(0.52, 0.66, 0.80);

  /* ------------------------------------------------------------------ GLSL */
  const GLSL_NOISE = `
    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p){
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float fbm(vec2 p){
      float a = 0.5, s = 0.0;
      for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; }
      return s;
    }`;

  const GLSL_SKY = `
    uniform vec3 uSunDir;
    uniform float uHaze;
    vec3 skyBase(vec3 d){
      float h = clamp(d.y, 0.0, 1.0);
      float sd = max(dot(d, uSunDir), 0.0);
      vec3 zen = vec3(0.035, 0.13, 0.42);
      vec3 mid = vec3(0.13, 0.33, 0.68);
      vec3 hor = vec3(0.52, 0.66, 0.80);
      vec3 col = mix(hor, mid, smoothstep(0.0, 0.24, h));
      col = mix(col, zen, smoothstep(0.16, 0.95, h));
      vec3 warm = vec3(1.0, 0.70, 0.40);
      col = mix(col, warm, pow(sd, 7.0) * 0.42 * (1.0 - smoothstep(0.0, 0.45, h)));
      col += vec3(1.0, 0.82, 0.58) * pow(sd, 60.0) * 0.45;
      col = mix(col, hor, uHaze * (1.0 - smoothstep(0.0, 0.5, h)));
      return col;
    }`;

  /* ------------------------------------------------------------------ sky */
  function makeSky() {
    const mat = new T.ShaderMaterial({
      uniforms: { uSunDir: { value: SUN_DIR }, uTime: { value: 0 }, uHaze: { value: 0 }, uDisc: { value: 1 } },
      side: T.BackSide, depthWrite: false, depthTest: false, fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `
        varying vec3 vDir; uniform float uTime; uniform float uDisc;
        ${GLSL_NOISE}
        ${GLSL_SKY}
        void main(){
          vec3 d = normalize(vDir);
          vec3 col = skyBase(d);
          float sd = max(dot(d, uSunDir), 0.0);
          col += vec3(1.0, 0.86, 0.62) * smoothstep(0.99935, 0.99975, sd) * 30.0 * uDisc * (1.0 - uHaze * 0.8);
          if (d.y > 0.005) {
            vec2 uv = d.xz / (d.y + 0.14) * 1.25 + uTime * vec2(0.006, 0.002);
            float c = fbm(uv);
            float c2 = fbm(uv + uSunDir.xz * 0.22);
            float dens = smoothstep(0.56, 0.84, c) * smoothstep(0.015, 0.2, d.y);
            float shade = clamp((c - c2) * 2.4 + 0.62, 0.0, 1.0);
            vec3 cc = mix(vec3(0.36, 0.43, 0.56), vec3(0.95, 0.90, 0.84), shade);
            cc += vec3(1.0, 0.6, 0.3) * pow(sd, 6.0) * 0.5;
            // wispy high layer
            float w = fbm(uv * vec2(0.35, 1.3) + 40.0);
            col = mix(col, vec3(0.85, 0.89, 0.96), smoothstep(0.58, 0.92, w) * 0.16 * smoothstep(0.05, 0.4, d.y));
            col = mix(col, cc, dens * 0.92);
          }
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    const mesh = new T.Mesh(new T.SphereGeometry(1, 48, 24), mat);
    mesh.scale.setScalar(9000);
    mesh.renderOrder = -10;
    mesh.frustumCulled = false;
    return mesh;
  }

  /* ------------------------------------------------------------------ ocean */
  const MAX_ISL = 10;
  function makeOcean() {
    const rings = 150, segs = 200;
    const pos = new Float32Array((rings * segs + 1) * 3);
    const idx = [];
    pos[0] = 0; pos[1] = 0; pos[2] = 0;
    for (let i = 0; i < rings; i++) {
      const r = 2.5 * Math.pow(1.062, i);
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2, k = 1 + i * segs + j;
        pos[k * 3] = Math.cos(a) * r; pos[k * 3 + 1] = 0; pos[k * 3 + 2] = Math.sin(a) * r;
      }
    }
    for (let j = 0; j < segs; j++) idx.push(0, 1 + (j + 1) % segs, 1 + j);
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < segs; j++) {
        const a = 1 + i * segs + j, b = 1 + i * segs + (j + 1) % segs, c = a + segs, d = b + segs;
        idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setIndex(idx);

    const isl = [];
    for (let i = 0; i < MAX_ISL; i++) isl.push(new T.Vector4(0, 0, 0, 0));
    const WAVES = `
      const int NW = 5;
      vec2 wDir(int i){ if(i==0) return normalize(vec2(0.8,0.6)); if(i==1) return normalize(vec2(-0.4,0.9)); if(i==2) return normalize(vec2(0.95,-0.3)); if(i==3) return normalize(vec2(0.2,1.0)); return normalize(vec2(-0.7,-0.7)); }
      vec2 wPar(int i){ if(i==0) return vec2(70.0,0.55); if(i==1) return vec2(43.0,0.34); if(i==2) return vec2(27.0,0.22); if(i==3) return vec2(15.0,0.13); return vec2(9.0,0.07); }
      float wavePhase(int i, vec2 p, float t, out float k){ vec2 pr = wPar(i); k = 6.28318 / pr.x; return dot(wDir(i), p) * k - t * sqrt(9.81 * k); }`;
    const mat = new T.ShaderMaterial({
      uniforms: {
        uSunDir: { value: SUN_DIR }, uTime: { value: 0 }, uHaze: { value: 0 },
        uCenter: { value: new T.Vector3() },
        uIsl: { value: isl }, uIslCount: { value: 0 },
        uFogColor: { value: FOG_COLOR }, uFogDensity: { value: 0.00022 }
      },
      fog: false,
      vertexShader: `
        uniform float uTime; uniform vec3 uCenter;
        varying vec3 vWorld;
        ${WAVES}
        void main(){
          vec3 w = position + vec3(uCenter.x, 0.0, uCenter.z);
          float r = length(position.xz);
          float fade = 1.0 - smoothstep(50.0, 240.0, r);
          float h = 0.0, k;
          for (int i = 0; i < 3; i++) { float ph = wavePhase(i, w.xz, uTime, k); h += wPar(i).y * sin(ph); }
          w.y = h * fade;
          vWorld = w;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec4 uIsl[${MAX_ISL}]; uniform int uIslCount;
        uniform vec3 uFogColor; uniform float uFogDensity;
        varying vec3 vWorld;
        ${GLSL_NOISE}
        ${GLSL_SKY}
        ${WAVES}
        vec2 ngrad(vec2 p){ float e = 0.35; float n = vnoise(p); return vec2(vnoise(p + vec2(e, 0.0)) - n, vnoise(p + vec2(0.0, e)) - n) / e; }
        void main(){
          vec2 p = vWorld.xz;
          vec3 toCam = cameraPosition - vWorld;
          float dist = length(toCam);
          vec3 V = toCam / dist;
          float t = uTime;
          // analytic swell normal + height
          float h = 0.0, k; vec2 g = vec2(0.0);
          for (int i = 0; i < NW; i++) {
            float ph = wavePhase(i, p, t, k);
            float a = wPar(i).y;
            h += a * sin(ph);
            g += wDir(i) * (a * k * cos(ph));
          }
          // small-scale chop
          vec2 d1 = ngrad(p * 0.22 + t * vec2(0.35, 0.22));
          vec2 d2 = ngrad(p * 0.71 - t * vec2(0.42, -0.31));
          vec2 d3 = ngrad(p * 2.3 + t * vec2(-0.6, 0.8));
          float nearF = 1.0 / (1.0 + dist * 0.0035);
          g += d1 * 0.30 + d2 * 0.16 * mix(0.35, 1.0, nearF) + d3 * 0.07 * nearF;
          float flat_ = mix(1.0, 0.42, smoothstep(150.0, 2600.0, dist));
          vec3 N = normalize(vec3(-g.x * flat_, 1.0, -g.y * flat_));

          float ndv = max(dot(N, V), 0.0);
          float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          vec3 refl = skyBase(R);

          // shallows + foam around decks and islands
          float sh = 0.0, foam = 0.0;
          float fn = fbm(p * 0.35 + t * 0.08);
          for (int i = 0; i < ${MAX_ISL}; i++) {
            if (i >= uIslCount) break;
            float d = length(p - uIsl[i].xy);
            float R0 = uIsl[i].z, H0 = uIsl[i].w;
            sh = max(sh, (1.0 - smoothstep(R0 * 0.9, R0 * 1.7 + 26.0, d)) * smoothstep(H0 * 0.35, H0 + 4.0, d + step(H0, 0.5) * 100.0));
            float e = d - R0;
            foam = max(foam, (1.0 - smoothstep(0.0, 3.6, abs(e - 0.9 + (fn - 0.5) * 3.0))) * (0.55 + 0.45 * sin(e * 1.4 - t * 1.6 + fn * 6.0)));
            if (H0 > 0.5) { float e2 = H0 - d; foam = max(foam, (1.0 - smoothstep(0.0, 2.6, abs(e2 - 0.6 + (fn - 0.5) * 2.0))) * 0.8); }
          }
          vec3 deep = vec3(0.004, 0.040, 0.095);
          vec3 shallow = vec3(0.01, 0.30, 0.36);
          vec3 body = mix(deep, shallow, sh * 0.85);
          // light scattering through crests
          body += vec3(0.0, 0.085, 0.09) * smoothstep(-0.2, 1.1, h) * (0.4 + 0.6 * pow(max(dot(V, -normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0), 2.0));

          vec3 col = mix(body, refl, fres);
          // sun glitter
          float sp = max(dot(R, uSunDir), 0.0);
          float farF = smoothstep(100.0, 2500.0, dist);
          col += vec3(1.0, 0.82, 0.58) * (pow(sp, mix(700.0, 90.0, farF)) * mix(26.0, 3.2, farF)) * (1.0 - uHaze * 0.85);
          // whitecaps + shore foam
          float cap = smoothstep(0.95, 1.25, h + (fn - 0.5) * 0.5) * 0.12 * nearF;
          col = mix(col, vec3(0.92, 0.96, 0.98), clamp(foam * (0.6 + 0.4 * fn) + cap, 0.0, 1.0));

          float fd = dist * uFogDensity; float fog = 1.0 - exp(-fd * fd);
          fog = max(fog, smoothstep(5000.0, 16000.0, dist));
          vec3 fc = mix(uFogColor, skyBase(normalize(vec3(-V.x, 0.02, -V.z))), 0.6);
          col = mix(col, fc, fog);
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;
    return mesh;
  }

  /* ------------------------------------------------------------------ JS noise */
  function h3(x, y, z) { let n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); }
  function n3(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let fx = x - ix, fy = y - iy, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(h3(ix, iy, iz), h3(ix + 1, iy, iz), fx), l(h3(ix, iy + 1, iz), h3(ix + 1, iy + 1, iz), fx), fy),
      l(l(h3(ix, iy, iz + 1), h3(ix + 1, iy, iz + 1), fx), l(h3(ix, iy + 1, iz + 1), h3(ix + 1, iy + 1, iz + 1), fx), fy), fz);
  }
  function fbm3(x, y, z, oct) { let a = 0.5, s = 0; for (let i = 0; i < oct; i++) { s += a * n3(x, y, z); x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; z = z * 2.03 + 8.1; a *= 0.5; } return s; }

  function noiseTexture(size, scale, contrast) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), im = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      // tileable by blending wrapped samples
      const u = x / size, v = y / size;
      const f = (a, b) => fbm3(a * scale, b * scale, 3.7, 5);
      const n = (f(u, v) * (1 - u) * (1 - v) + f(u - 1, v) * u * (1 - v) + f(u, v - 1) * (1 - u) * v + f(u - 1, v - 1) * u * v);
      const val = Math.max(0, Math.min(255, ((n - 0.5) * contrast + 0.5) * 255));
      const i = (y * size + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = val; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
  }

  /* ------------------------------------------------------------------ rock islands */
  let rockBump = null, rockMap = null;
  function makeRock(radius, height, seed, opts) {
    opts = opts || {};
    const geo = new T.SphereGeometry(1, 180, 130);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    const cav = new Float32Array(pos.count);
    const flatTop = opts.flatTop;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const n = fbm3(x * 2.1 + seed, y * 2.6 + seed * 1.7, z * 2.1 - seed, 5);
      const r1 = 1 - Math.abs(fbm3(x * 3.4 - seed, y * 1.6 + seed, z * 3.4 + seed, 4) * 2 - 1);
      const r2 = 1 - Math.abs(fbm3(x * 9.5 + seed, y * 5.0, z * 9.5 - seed, 3) * 2 - 1);
      const fine = fbm3(x * 26 + seed, y * 14, z * 26, 3);
      const up = Math.max(0, y);
      const detail = 0.30 * (r1 * r1 - 0.45) + 0.10 * (r2 - 0.5) + 0.035 * (fine - 0.5);
      const prof = Math.pow(1 - up * up, opts.sharp || 0.62) * (0.74 + 0.45 * n) * (1 + detail * (1 - up * 0.6));
      let py = y * height * (0.9 + 0.22 * n + 0.05 * (r2 - 0.5));
      if (flatTop && py > flatTop) py = flatTop + (py - flatTop) * 0.05;
      if (y < 0) py = y * 14;
      pos.setXYZ(i, x * radius * prof, py, z * radius * prof);
      cav[i] = Math.max(0, Math.min(1, 0.5 + detail * 2.4));
    }
    geo.computeVertexNormals();
    const nor = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nor.getY(i);
      const n = fbm3(x * 0.09 + seed, y * 0.09, z * 0.09, 4);
      const strata = 0.5 + 0.5 * Math.sin(y * 0.42 + n * 9);
      const shade = 0.5 + 0.75 * cav[i];
      let r = (0.150 + 0.085 * strata + 0.06 * n) * shade, g = (0.125 + 0.070 * strata + 0.05 * n) * shade, b = (0.105 + 0.055 * strata + 0.045 * n) * shade;
      const grass = Math.max(0, Math.min(1, (ny - 0.58) * 4.5)) * Math.max(0, Math.min(1, (y - 7) / 7));
      const gn = 0.7 + 0.6 * n;
      r += (0.060 * gn - r) * grass; g += (0.135 * gn - g) * grass; b += (0.028 * gn - b) * grass;
      const wet = Math.max(0, Math.min(1, (5 - y) / 5));
      r *= 1 - wet * 0.55; g *= 1 - wet * 0.5; b *= 1 - wet * 0.45;
      col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
    }
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    if (!rockBump) {
      rockBump = noiseTexture(512, 9, 2.6); rockBump.repeat.set(30, 34); rockBump.anisotropy = 8;
      rockMap = noiseTexture(512, 12, 1.5); rockMap.repeat.set(46, 52); rockMap.anisotropy = 8;
    }
    // the albedo map is grey noise that modulates the vertex colours (boosted to compensate for its ~0.5 mean)
    const mat = new T.MeshStandardMaterial({ color: new T.Color(2.0, 2.0, 2.0), map: rockMap, vertexColors: true, roughness: 0.95, metalness: 0, bumpMap: rockBump, bumpScale: 2.5, envMapIntensity: 0.55 });
    const m = new T.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  /* ------------------------------------------------------------------ launch ramp */
  function sweep(section, uvSeg) {
    // sweep a 2D cross-section (x, offset along ramp normal) down the ramp profile
    const N = Math.ceil(P.RAMP_LEN / 1.0);
    const pos = [], nor = [], uv = [], idx = [];
    for (let sgm = 0; sgm < section.length - 1; sgm++) {
      const a = section[sgm], b = section[sgm + 1];
      const base = pos.length / 3;
      // 2D normal of this segment in (x, n) space
      let dx = b[0] - a[0], dn = b[1] - a[1]; const dl = Math.hypot(dx, dn); dx /= dl; dn /= dl;
      const nx2 = -dn, nn2 = dx;
      for (let i = 0; i <= N; i++) {
        const s = (i / N) * P.RAMP_LEN, q = P.rampPoint(s);
        const ny = Math.cos(q.gamma), nz = Math.sin(q.gamma);
        for (const pt of [a, b]) {
          pos.push(pt[0], q.y + ny * pt[1], q.z + nz * pt[1]);
          nor.push(nx2, ny * nn2, nz * nn2);
          uv.push(uvSeg ? (pt[0] / P.CFG.rampWidth + 0.5) : 0, s / P.RAMP_LEN);
        }
        if (i < N) { const k = base + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }

  function rampTexture() {
    const W = 512, H = 4096, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#27323d'; g.fillRect(0, 0, W, H);
    // brushed panel look
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.05})`;
      g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2, 6 + Math.random() * 40);
    }
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
    for (let y = 0; y < H; y += 128) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    // edge lines
    g.fillStyle = '#f4f1e8'; g.fillRect(26, 0, 10, H); g.fillRect(W - 36, 0, 10, H);
    g.fillStyle = '#ff8a3d'; g.fillRect(8, 0, 12, H); g.fillRect(W - 20, 0, 12, H);
    // centre dashes
    g.fillStyle = 'rgba(244,241,232,0.8)';
    for (let y = 0; y < H; y += 96) g.fillRect(W / 2 - 4, y, 8, 48);
    // chevrons pointing down the ramp (canvas up == further along)
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 14; g.lineJoin = 'miter';
    for (let y = 300; y < H; y += 420) {
      g.beginPath(); g.moveTo(110, y + 70); g.lineTo(W / 2, y); g.lineTo(W - 110, y + 70); g.stroke();
    }
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    return tex;
  }

  function padTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#062a33'; g.fillRect(0, 0, 128, 256);
    g.strokeStyle = '#7ffcff'; g.lineWidth = 16; g.lineJoin = 'miter';
    for (let y = 30; y < 290; y += 64) { g.beginPath(); g.moveTo(14, y + 34); g.lineTo(64, y - 10); g.lineTo(114, y + 34); g.stroke(); }
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace; tex.wrapT = T.RepeatWrapping;
    return tex;
  }

  function makeLaunch() {
    const grp = new T.Group();
    const W2 = P.CFG.rampWidth / 2;
    const steel = new T.MeshStandardMaterial({ color: 0x3a4652, roughness: 0.55, metalness: 0.75 });
    const deckMat = new T.MeshStandardMaterial({ map: rampTexture(), roughness: 0.5, metalness: 0.35 });
    const deck = new T.Mesh(sweep([[-W2, 0], [W2, 0]], true), deckMat);
    deck.receiveShadow = true;
    grp.add(deck);
    const frame = new T.Mesh(sweep([[W2, 0], [W2, 0.9], [W2 + 0.5, 0.9], [W2 + 0.5, -1.2], [-W2 - 0.5, -1.2], [-W2 - 0.5, 0.9], [-W2, 0.9], [-W2, 0]], false), steel);
    frame.castShadow = true; frame.receiveShadow = true;
    grp.add(frame);
    // glowing kerb strips
    const glow = new T.MeshBasicMaterial({ color: new T.Color(2.2, 1.1, 0.35) });
    grp.add(new T.Mesh(sweep([[-W2 - 0.42, 0.93], [-W2 - 0.08, 0.93]], false), glow));
    grp.add(new T.Mesh(sweep([[W2 + 0.08, 0.93], [W2 + 0.42, 0.93]], false), glow));

    // support legs
    const legGeo = new T.BoxGeometry(1.3, 1, 1.3);
    for (let s = 14; s < P.RAMP_LEN - 4; s += 19) {
      const q = P.rampPoint(s);
      const yTop = q.y - 1.2;
      for (const sx of [-1, 1]) {
        const leg = new T.Mesh(legGeo, steel);
        leg.scale.y = yTop + 6; leg.position.set(sx * (W2 - 1), (yTop - 6) / 2, q.z);
        leg.castShadow = true; grp.add(leg);
      }
      const bars = Math.floor(yTop / 22);
      for (let b = 0; b <= bars; b++) {
        const bar = new T.Mesh(new T.BoxGeometry(W2 * 2 - 1, 0.7, 0.7), steel);
        bar.position.set(0, yTop - 2 - b * 22, q.z); grp.add(bar);
        if (b < bars) {
          const diag = new T.Mesh(new T.BoxGeometry(0.45, Math.hypot(W2 * 2 - 2, 22), 0.45), steel);
          diag.position.set(0, yTop - 13 - b * 22, q.z);
          diag.rotation.z = Math.atan2(W2 * 2 - 2, 22) * (b % 2 ? 1 : -1);
          grp.add(diag);
        }
      }
    }
    // start gate
    const top = P.rampPoint(0);
    const gate = new T.Group();
    const postG = new T.BoxGeometry(0.9, 7, 0.9);
    const barMat = new T.MeshBasicMaterial({ color: new T.Color(0.3, 1.9, 2.1) });
    for (const sx of [-1, 1]) {
      const p = new T.Mesh(postG, steel); p.position.set(sx * (W2 + 0.2), 3.5, 0); p.castShadow = true; gate.add(p);
      const bar = new T.Mesh(new T.BoxGeometry(0.22, 5.2, 0.22), barMat); bar.position.set(sx * (W2 - 0.32), 3.9, 0); gate.add(bar);
      const cap = new T.Mesh(new T.SphereGeometry(0.5, 12, 8), barMat); cap.position.set(sx * (W2 + 0.2), 7.3, 0); gate.add(cap);
    }
    gate.position.set(0, top.y - 0.5, top.z - 3);
    gate.rotation.x = -top.gamma * 0.0;
    grp.add(gate);
    // back platform on the rock
    const pad = new T.Mesh(new T.BoxGeometry(W2 * 2 + 6, 1.6, 20), steel);
    pad.position.set(0, top.y - 0.9, top.z + 9.6); pad.receiveShadow = true; pad.castShadow = true; grp.add(pad);
    // lip beacons
    for (const sx of [-1, 1]) {
      const b = new T.Mesh(new T.SphereGeometry(0.45, 12, 8), new T.MeshBasicMaterial({ color: new T.Color(3, 0.5, 0.2) }));
      const lp = P.rampPoint(P.RAMP_LEN); b.position.set(sx * (W2 + 0.25), lp.y + 1.5, lp.z + 0.3); grp.add(b);
    }

    // the sea stack it all stands on
    const rock = makeRock(62, 196, 3.1, { flatTop: top.y - 2.2, sharp: 0.5 });
    rock.position.set(6, 0, top.z + 26);
    grp.add(rock);

    // boost pads (repositioned per round)
    const padTex = padTexture();
    const pads = [];
    for (let i = 0; i < 3; i++) {
      const m = new T.Mesh(new T.PlaneGeometry(1, 6.5), new T.MeshBasicMaterial({ map: padTex.clone(), transparent: true, opacity: 0.95, color: new T.Color(1.7, 1.7, 1.7) }));
      m.material.map.needsUpdate = true;
      grp.add(m); pads.push(m);
    }
    function setPads(list) {
      list.forEach((pd, i) => {
        const q = P.rampPoint(pd.s), m = pads[i];
        m.visible = true; m.material.opacity = 0.95;
        m.scale.x = pd.w;
        m.position.set(pd.x, q.y + Math.cos(q.gamma) * 0.06, q.z + Math.sin(q.gamma) * 0.06);
        m.rotation.set(-Math.PI / 2 + q.gamma, 0, 0);
      });
    }
    function update(time) { pads.forEach(m => { m.material.map.offset.y = 1 - (time * 1.6) % 1; }); }
    return { group: grp, setPads, pads, update, rockPos: rock.position, top };
  }

  /* ------------------------------------------------------------------ landing decks */
  const PALETTE = ['#dfe7ec', '#8fd6e4', '#3fb8a6', '#f3c44f', '#f08a45', '#e2552f', '#c7245e', '#7c2fc0'];

  function luminance(hex) {
    const n = parseInt(hex.slice(1), 16);
    return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  }

  function zonePath(g, zn, cx, cy, sc) {
    g.beginPath();
    if (zn.type === 'circle') g.arc(cx + zn.x * sc, cy + zn.z * sc, zn.r * sc, 0, Math.PI * 2);
    else if (zn.type === 'ring') { g.arc(cx, cy, zn.r1 * sc, 0, Math.PI * 2); g.arc(cx, cy, zn.r0 * sc, 0, Math.PI * 2, true); }
    else { g.arc(cx, cy, zn.r1 * sc, zn.a0, zn.a1); g.arc(cx, cy, zn.r0 * sc, zn.a1, zn.a0, true); g.closePath(); }
  }

  function deckTexture(pl, colorFor) {
    const S = pl.R > 30 ? 2048 : 1024;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), cx = S / 2, cy = S / 2, sc = (S / 2) / pl.R;
    g.fillStyle = '#1b232c'; g.fillRect(0, 0, S, S);
    const zs = pl.zones.slice().reverse();
    for (const zn of zs) { zonePath(g, zn, cx, cy, sc); g.fillStyle = colorFor(zn.pts); g.fill('evenodd'); }
    g.lineWidth = Math.max(2, 0.22 * sc); g.strokeStyle = 'rgba(255,255,255,0.9)';
    for (const zn of zs) { zonePath(g, zn, cx, cy, sc); g.stroke(); }
    // numbers
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const label = (txt, x, z, size, fill) => {
      g.font = `800 ${Math.round(size)}px "Avenir Next", "Futura", "Helvetica Neue", Arial, sans-serif`;
      g.fillStyle = luminance(fill) > 0.55 ? 'rgba(16,24,32,0.82)' : 'rgba(255,255,255,0.92)';
      g.fillText(txt, cx + x * sc, cy + z * sc);
    };
    for (const zn of pl.zones) {
      const fill = colorFor(zn.pts);
      if (zn.type === 'circle') { if (zn.r * sc > 30) label(String(zn.pts), zn.x, zn.z, Math.min(zn.r * sc * 0.75, 150), fill); }
      else if (zn.type === 'ring') {
        const rm = (zn.r0 + zn.r1) / 2, size = Math.min((zn.r1 - zn.r0) * sc * 0.6, 130);
        if (size > 13) for (let k = 0; k < 4; k++) { const a = Math.PI / 2 + k * Math.PI / 2; label(String(zn.pts), Math.cos(a) * rm, Math.sin(a) * rm, size, fill); }
      } else {
        const rm = (zn.r0 + zn.r1) / 2, am = (zn.a0 + zn.a1) / 2;
        const size = Math.min((zn.r1 - zn.r0) * sc * 0.42, rm * (zn.a1 - zn.a0) * sc * 0.36, 130);
        label(String(zn.pts), Math.cos(am) * rm, Math.sin(am) * rm, size, fill);
      }
    }
    // wear: speckle and scuffs
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.06})`;
      const r = Math.random() * 3; g.fillRect(Math.random() * S, Math.random() * S, r, r);
    }
    g.lineCap = 'round';
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(10,14,18,${0.04 + Math.random() * 0.07})`; g.lineWidth = 2 + Math.random() * 5;
      const a = Math.random() * 6.28, r = Math.random() * S * 0.45, l = 30 + Math.random() * 160, da = -Math.PI / 2 + (Math.random() - 0.5);
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * r + Math.cos(da) * l, cy + Math.sin(a) * r + Math.sin(da) * l); g.stroke();
    }
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 16;
    return tex;
  }

  let beamTex = null;
  function beamTexture() {
    if (beamTex) return beamTex;
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0.9)');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    beamTex = new T.CanvasTexture(c);
    return beamTex;
  }

  function makeDecks(round) {
    const grp = new T.Group();
    const all = [];
    round.platforms.forEach(pl => pl.zones.forEach(z => { if (all.indexOf(z.pts) < 0) all.push(z.pts); }));
    all.sort((a, b) => a - b);
    const colorFor = pts => {
      const i = all.indexOf(pts);
      if (all.length <= 1) return PALETTE[3];
      return PALETTE[Math.round((i / (all.length - 1)) * (PALETTE.length - 1))];
    };
    const hullMat = new T.MeshStandardMaterial({ color: 0x1d2a38, roughness: 0.5, metalness: 0.6 });
    const rimMat = new T.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.45, metalness: 0.2 });
    const lampMat = new T.MeshBasicMaterial({ color: new T.Color(2.6, 1.5, 0.5) });
    const disposables = [hullMat, rimMat, lampMat];
    round.platforms.forEach(pl => {
      const g = new T.Group();
      g.position.set(pl.x, 0, pl.z);
      const shape = new T.Shape(); shape.absarc(0, 0, pl.R + 0.6, 0, Math.PI * 2, false);
      if (pl.hole) { const h = new T.Path(); h.absarc(0, 0, pl.hole - 0.6, 0, Math.PI * 2, true); shape.holes.push(h); }
      const hullGeo = new T.ExtrudeGeometry(shape, { depth: 4.2, bevelEnabled: false, curveSegments: 72 });
      hullGeo.rotateX(-Math.PI / 2);
      const hull = new T.Mesh(hullGeo, hullMat);
      hull.position.y = pl.top - 4.8; hull.castShadow = true; hull.receiveShadow = true;
      g.add(hull);
      const topGeo = pl.hole ? new T.RingGeometry(pl.hole, pl.R, 128, 1) : new T.CircleGeometry(pl.R, 128);
      topGeo.rotateX(-Math.PI / 2);
      const tex = deckTexture(pl, colorFor);
      const topMat = new T.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.08 });
      const top = new T.Mesh(topGeo, topMat);
      top.position.y = pl.top + 0.02; top.receiveShadow = true;
      g.add(top);
      const rim = new T.Mesh(new T.TorusGeometry(pl.R + 0.45, 0.5, 10, 120), rimMat);
      rim.rotation.x = Math.PI / 2; rim.position.y = pl.top - 0.25; g.add(rim);
      if (pl.hole) { const r2 = new T.Mesh(new T.TorusGeometry(pl.hole - 0.45, 0.5, 10, 96), rimMat); r2.rotation.x = Math.PI / 2; r2.position.y = pl.top - 0.25; g.add(r2); }
      // rim lamps
      const nl = Math.max(8, Math.round(pl.R / 3.2));
      const lampGeo = new T.SphereGeometry(0.34, 10, 8);
      for (let i = 0; i < nl; i++) {
        const a = (i / nl) * Math.PI * 2, l = new T.Mesh(lampGeo, lampMat);
        l.position.set(Math.cos(a) * (pl.R + 0.45), pl.top + 0.42, Math.sin(a) * (pl.R + 0.45)); g.add(l);
      }
      // guide beam
      if (!pl.hole) {
        const best = Math.max.apply(null, pl.zones.map(z => z.pts));
        const bm = new T.Mesh(new T.CylinderGeometry(1.1, 1.1, 260, 16, 1, true),
          new T.MeshBasicMaterial({ map: beamTexture(), color: new T.Color(colorFor(best)).multiplyScalar(1.4), transparent: true, opacity: 0.32, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
        bm.position.y = pl.top + 130; g.add(bm);
        disposables.push(bm.material, bm.geometry);
      }
      disposables.push(hullGeo, topGeo, tex, topMat);
      grp.add(g);
    });
    return { group: grp, lampMat, dispose() { disposables.forEach(d => d.dispose()); } };
  }

  /* ------------------------------------------------------------------ clouds */
  function puffTexture() {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    for (let i = 0; i < 26; i++) {
      const x = S / 2 + (Math.random() - 0.5) * S * 0.5, y = S / 2 + (Math.random() - 0.5) * S * 0.34, r = S * (0.10 + Math.random() * 0.16);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.30)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
    }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  function makeClouds() {
    const grp = new T.Group(), tex = puffTexture();
    const rnd = D.rng(99);
    const mats = [0, 1, 2].map(i => new T.SpriteMaterial({ map: tex, color: new T.Color().setRGB(1.0 - i * 0.07, 0.95 - i * 0.08, 0.90 - i * 0.05), transparent: true, opacity: 0.85, depthWrite: false, fog: true }));
    for (let i = 0; i < 26; i++) {
      const side = rnd() < 0.5 ? -1 : 1;
      const cx = side * (160 + rnd() * 900), cy = 150 + rnd() * 330, cz = 300 - rnd() * 2600;
      const n = 7 + Math.floor(rnd() * 8), sz = 70 + rnd() * 110;
      for (let k = 0; k < n; k++) {
        const s = new T.Sprite(mats[k % 3 === 0 ? 0 : (rnd() < 0.5 ? 1 : 2)]);
        const w = sz * (0.7 + rnd() * 0.8);
        s.scale.set(w * 1.5, w, 1);
        s.position.set(cx + (rnd() - 0.5) * sz * 2.4, cy + (rnd() - 0.5) * sz * 0.5, cz + (rnd() - 0.5) * sz * 1.6);
        grp.add(s);
      }
    }
    return grp;
  }

  /* ------------------------------------------------------------------ the glider */
  function makeCraft(colorHex) {
    const root = new T.Group();           // positioned / oriented by the game
    const model = new T.Group(); model.position.y = -0.38; root.add(model);
    const col = new T.Color(colorHex);
    const paint = new T.MeshPhysicalMaterial({ color: col, roughness: 0.28, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
    const white = new T.MeshPhysicalMaterial({ color: 0xf3f1ea, roughness: 0.35, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const glass = new T.MeshPhysicalMaterial({ color: 0x0a1622, roughness: 0.04, metalness: 0.9, clearcoat: 1, envMapIntensity: 1.6 });
    const dark = new T.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.5, metalness: 0.7 });
    const glow = new T.MeshBasicMaterial({ color: col.clone().multiplyScalar(2.6).addScalar(0.25) });

    const prof = [[0, 1.75], [0.10, 1.66], [0.27, 1.36], [0.43, 0.85], [0.50, 0.25], [0.49, -0.35], [0.40, -0.95], [0.25, -1.42], [0.11, -1.60], [0, -1.63]]
      .map(p => new T.Vector2(p[0], p[1]));
    const bodyGeo = new T.LatheGeometry(prof, 40); bodyGeo.rotateX(-Math.PI / 2); bodyGeo.scale(1, 0.84, 1);
    const body = new T.Mesh(bodyGeo, paint); model.add(body);
    // belly panel
    const bellyGeo = new T.LatheGeometry(prof, 40, Math.PI * 0.72, Math.PI * 0.56); bellyGeo.rotateX(-Math.PI / 2); bellyGeo.scale(1.012, 0.85, 1.004);
    model.add(new T.Mesh(bellyGeo, white));
    const canopy = new T.Mesh(new T.SphereGeometry(1, 28, 18), glass);
    canopy.scale.set(0.33, 0.27, 0.78); canopy.position.set(0, 0.25, -0.5); model.add(canopy);
    const spine = new T.Mesh(new T.BoxGeometry(0.07, 0.05, 1.5), glow); spine.position.set(0, 0.405, 0.55); spine.rotation.x = 0.105; model.add(spine);
    // skids
    for (const sx of [-1, 1]) {
      const sk = new T.Mesh(new T.CapsuleGeometry(0.06, 1.7, 4, 8), dark);
      sk.rotation.x = Math.PI / 2; sk.position.set(sx * 0.3, -0.56, 0); model.add(sk);
      for (const sz of [-0.55, 0.55]) { const st = new T.Mesh(new T.BoxGeometry(0.05, 0.22, 0.12), dark); st.position.set(sx * 0.3, -0.46, sz); model.add(st); }
    }
    // wings
    const ws = new T.Shape();
    ws.moveTo(0, 0.62); ws.lineTo(2.2, 0.22); ws.quadraticCurveTo(3.25, 0.02, 3.3, -0.22); ws.lineTo(3.15, -0.36); ws.lineTo(0, -0.60); ws.closePath();
    const wingGeo = new T.ExtrudeGeometry(ws, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.05, bevelSegments: 3, curveSegments: 12 });
    wingGeo.rotateX(-Math.PI / 2);
    const stripeS = new T.Shape();
    stripeS.moveTo(2.3, 0.2); stripeS.quadraticCurveTo(3.25, 0.02, 3.3, -0.22); stripeS.lineTo(3.15, -0.36); stripeS.lineTo(2.3, -0.42); stripeS.closePath();
    const stripeGeo = new T.ExtrudeGeometry(stripeS, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.052, bevelSegments: 2 });
    stripeGeo.rotateX(-Math.PI / 2);
    const wings = [], tips = [];
    for (const sx of [1, -1]) {
      const pivot = new T.Group(); pivot.position.set(sx * 0.3, 0.06, -0.05);
      const inner = new T.Group(); inner.scale.x = sx; pivot.add(inner);
      const w = new T.Mesh(wingGeo, white); inner.add(w);
      const s = new T.Mesh(stripeGeo, paint); s.position.y = -0.01; inner.add(s);
      const tipLight = new T.Mesh(new T.SphereGeometry(0.07, 8, 6), glow); tipLight.position.set(3.28, 0.03, -0.25); inner.add(tipLight);
      const tip = new T.Object3D(); tip.position.set(3.28, 0.03, -0.2); inner.add(tip);
      model.add(pivot); wings.push({ pivot, sx }); tips.push(tip);
    }
    // V-tail
    const ts = new T.Shape(); ts.moveTo(0, 0.42); ts.lineTo(0.95, 0.05); ts.lineTo(1.0, -0.2); ts.lineTo(0, -0.3); ts.closePath();
    const tailGeo = new T.ExtrudeGeometry(ts, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.03, bevelSegments: 2 });
    tailGeo.rotateX(-Math.PI / 2);
    for (const sx of [1, -1]) {
      const t = new T.Group(); t.position.set(sx * 0.1, 0.12, 1.25); t.rotation.z = sx * 0.72;
      const inner = new T.Group(); inner.scale.x = sx; t.add(inner);
      inner.add(new T.Mesh(tailGeo, paint)); model.add(t);
    }
    root.traverse(o => { if (o.isMesh && o.material !== glow) { o.castShadow = true; } });

    let fold = 1;
    function setFold(f) {
      fold = f;
      for (const w of wings) {
        w.pivot.rotation.y = -w.sx * 1.32 * f;
        w.pivot.rotation.z = w.sx * (0.07 * (1 - f));
        w.pivot.scale.setScalar(1 - 0.12 * f);
      }
    }
    setFold(1);
    return { root, model, tips, setFold, get fold() { return fold; }, paint, glow, setColor(hex) { const c = new T.Color(hex); paint.color.copy(c); glow.color.copy(c).multiplyScalar(2.6).addScalar(0.25); } };
  }

  /* ------------------------------------------------------------------ distant islands */
  function makeScenery() {
    const grp = new T.Group();
    const spots = [
      [-520, -700, 90, 120, 7], [640, -360, 70, 170, 12], [-900, -1700, 200, 150, 21], [820, -1500, 120, 240, 33],
      [-300, -2300, 150, 110, 41], [420, -2500, 220, 190, 52], [-1500, -600, 260, 220, 63], [1600, -900, 240, 160, 74],
      [-420, 420, 110, 130, 85], [520, 560, 150, 100, 96]
    ];
    for (const s of spots) {
      const r = makeRock(s[2], s[3], s[4], { sharp: 0.55 + (s[4] % 3) * 0.12 });
      r.position.set(s[0], 0, s[1]); r.castShadow = false;
      grp.add(r);
    }
    return { group: grp, spots };
  }

  SD.world = { SUN_DIR, FOG_COLOR, MAX_ISL, makeSky, makeOcean, makeLaunch, makeDecks, makeClouds, makeCraft, makeScenery, makeRock };
})();
