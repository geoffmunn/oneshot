/* Sundart — flight, ramp and landing physics.
   Pure logic with no rendering dependencies, so it can be run headlessly for tuning. */
(function (root) {
  'use strict';

  const G = 9.81;
  const DEG = Math.PI / 180;

  const CFG = {
    // ramp profile
    lipY: 110,
    rampSlope: -38 * DEG,
    rampLip: 18 * DEG,
    rampStraight: 90,
    rampRadius: 45,
    rampWidth: 14,
    rampFriction: 0.25,
    boost: 3.6,
    // glider
    K: 0.0181,
    CL0: 0.3,
    CLa: 4.2,
    stall: 0.25,
    CD0: 0.045,
    CDk: 0.08,
    KS: 0.06,
    pitchRate: 62 * DEG,
    maxRoll: 58 * DEG,
    rollResponse: 4.2,
    // folded / ground
    KD: 0.002,
    radius: 1.0,
    restitution: 0.32,
    mu: 0.55,
    muBrake: 1.9,
    brakeBurn: 4.5,
    maxCharge: 10
  };

  /* ---------- ramp profile ---------- */
  const arcLen = CFG.rampRadius * (CFG.rampLip - CFG.rampSlope);
  const RAMP_LEN = CFG.rampStraight + arcLen;

  function rampRaw(s) {
    const g0 = CFG.rampSlope, R = CFG.rampRadius, L1 = CFG.rampStraight;
    if (s <= L1) {
      return { z: -Math.cos(g0) * s, y: Math.sin(g0) * s, gamma: g0 };
    }
    const zA = -Math.cos(g0) * L1, yA = Math.sin(g0) * L1;
    const gamma = g0 + (Math.min(s, RAMP_LEN) - L1) / R;
    return {
      z: zA - R * (Math.sin(gamma) - Math.sin(g0)),
      y: yA - R * (Math.cos(gamma) - Math.cos(g0)),
      gamma: gamma
    };
  }
  const lipRaw = rampRaw(RAMP_LEN);

  /** Point on the ramp centreline at arc length s (lip sits at y = lipY, z = 0). */
  function rampPoint(s) {
    const r = rampRaw(s);
    return { z: r.z - lipRaw.z, y: r.y - lipRaw.y + CFG.lipY, gamma: r.gamma };
  }

  /* ---------- state ---------- */
  function createState() {
    const top = rampPoint(0);
    return {
      phase: 'ready',            // ready | ramp | air | glide | drop | done
      t: 0,
      p: { x: 0, y: top.y + CFG.radius, z: top.z },
      v: { x: 0, y: 0, z: 0 },
      yaw: 0, pitch: top.gamma, roll: 0, spin: 0,
      s: 0, rx: 0, rv: 4, rvx: 0,
      canOpen: true,
      grounded: false,
      contact: false,
      alpha: 0, stalled: false, airspeed: 0,
      charge: 0, braking: false,
      padsHit: 0,
      result: null
    };
  }

  /* ---------- wind ---------- */
  function windAt(env, p, t, out) {
    let wx = env.wind.x, wz = env.wind.z, wy = 0;
    if (env.gusts) {
      const f = 1 + 0.5 * Math.sin(t * 0.7) + 0.25 * Math.sin(t * 1.9 + 1.3);
      const a = 0.4 * Math.sin(t * 0.43 + 0.5);
      const c = Math.cos(a), s = Math.sin(a);
      const x = wx * c - wz * s, z = wx * s + wz * c;
      wx = x * f; wz = z * f;
    }
    const th = env.thermals;
    if (th) {
      for (let i = 0; i < th.length; i++) {
        const dx = p.x - th[i].x, dz = p.z - th[i].z;
        const d2 = (dx * dx + dz * dz) / (th[i].r * th[i].r);
        if (d2 < 1 && p.y < th[i].top) {
          const fade = Math.min(1, (th[i].top - p.y) / 30);
          wy += th[i].lift * (1 - d2) * fade;
        }
      }
    }
    out.x = wx; out.y = wy; out.z = wz;
    return out;
  }

  /* ---------- helpers ---------- */
  const _w = { x: 0, y: 0, z: 0 };
  const _ax = { f: { x: 0, y: 0, z: 0 }, r: { x: 0, y: 0, z: 0 }, u: { x: 0, y: 0, z: 0 } };

  /** Body axes from yaw (left +), pitch (nose up +), roll (right wing down +). Heading 0 looks down -Z. */
  function axes(yaw, pitch, roll, out) {
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const sr = Math.sin(roll), cr = Math.cos(roll);
    const fx = -sy * cp, fy = sp, fz = -cy * cp;
    const rx = cy, rz = -sy;                       // level right (ry = 0)
    const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy; // r0 x f
    out.f.x = fx; out.f.y = fy; out.f.z = fz;
    out.r.x = rx * cr - ux * sr; out.r.y = -uy * sr; out.r.z = rz * cr - uz * sr;
    out.u.x = ux * cr + rx * sr; out.u.y = uy * cr; out.u.z = uz * cr + rz * sr;
    return out;
  }

  function onPlatform(pl, x, z) {
    const dx = x - pl.x, dz = z - pl.z;
    const d2 = dx * dx + dz * dz;
    return d2 <= pl.R * pl.R && d2 >= (pl.hole || 0) * (pl.hole || 0);
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- phases ---------- */
  function stepRamp(st, input, env, dt, ev) {
    const pt = rampPoint(st.s);
    st.rv += (-G * Math.sin(pt.gamma) - CFG.rampFriction) * dt;
    const targetVx = input.roll * 9;
    st.rvx += (targetVx - st.rvx) * Math.min(1, 6 * dt);
    st.rx += st.rvx * dt;
    const lim = CFG.rampWidth / 2 - 1.3;
    if (st.rx > lim) { st.rx = lim; if (st.rvx > 0) st.rvx = 0; }
    if (st.rx < -lim) { st.rx = -lim; if (st.rvx < 0) st.rvx = 0; }
    const s0 = st.s;
    st.s += st.rv * dt;
    const pads = env.pads || [];
    for (let i = 0; i < pads.length; i++) {
      const pd = pads[i];
      if (s0 < pd.s && st.s >= pd.s && Math.abs(st.rx - pd.x) < pd.w / 2 + 0.6) {
        st.rv += CFG.boost; st.padsHit++;
        ev.push({ type: 'boost', index: i });
      }
    }
    const q = rampPoint(st.s);
    const r = CFG.radius * 0.75;
    st.p.x = st.rx;
    st.p.y = q.y + Math.cos(q.gamma) * r;
    st.p.z = q.z + Math.sin(q.gamma) * r;
    st.pitch = q.gamma; st.yaw = -st.rvx * 0.012; st.roll = st.rvx * 0.02;
    st.v.x = st.rvx; st.v.y = Math.sin(q.gamma) * st.rv; st.v.z = -Math.cos(q.gamma) * st.rv;
    st.airspeed = st.rv;
    if (st.s >= RAMP_LEN) {
      st.phase = 'air';
      st.v.x = st.rvx * 0.6;
      ev.push({ type: 'launch', speed: st.rv });
    }
  }

  function openWings(st, ev) {
    if (st.phase !== 'air' || !st.canOpen) return;
    const hs = Math.hypot(st.v.x, st.v.z);
    st.yaw = Math.atan2(-st.v.x, -st.v.z);
    st.pitch = clamp(Math.atan2(st.v.y, hs) + 3 * DEG, -70 * DEG, 50 * DEG);
    st.roll = 0;
    st.phase = 'glide';
    st.canOpen = false;
    ev.push({ type: 'open' });
  }

  function closeWings(st, ev, forced) {
    if (st.phase !== 'glide') return;
    st.phase = 'drop';
    st.spin = st.roll * 2;
    ev.push({ type: 'close', forced: !!forced });
  }

  function stepGlide(st, input, env, dt, ev) {
    const w = windAt(env, st.p, st.t, _w);
    const A = axes(st.yaw, st.pitch, st.roll, _ax);
    const vax = st.v.x - w.x, vay = st.v.y - w.y, vaz = st.v.z - w.z;
    const V = Math.hypot(vax, vay, vaz) || 1e-6;
    const nx = vax / V, ny = vay / V, nz = vaz / V;
    const vf = vax * A.f.x + vay * A.f.y + vaz * A.f.z;
    const vu = vax * A.u.x + vay * A.u.y + vaz * A.u.z;
    const vr = vax * A.r.x + vay * A.r.y + vaz * A.r.z;
    const alpha = Math.atan2(-vu, vf);
    let CL, CD;
    const wasStalled = st.stalled;
    if (alpha > CFG.stall) {
      const over = alpha - CFG.stall;
      CL = Math.max(0.45, CFG.CL0 + CFG.CLa * CFG.stall - 3.2 * over);
      CD = CFG.CD0 + CFG.CDk * CL * CL + 1.6 * over;
      st.stalled = true;
    } else {
      CL = Math.max(-0.45, CFG.CL0 + CFG.CLa * alpha);
      CD = CFG.CD0 + CFG.CDk * CL * CL;
      st.stalled = alpha > CFG.stall - 0.035 && V < 26;
    }
    if (st.stalled && !wasStalled) ev.push({ type: 'stall' });
    // lift direction: body-up made perpendicular to the airflow
    const ud = A.u.x * nx + A.u.y * ny + A.u.z * nz;
    let lx = A.u.x - ud * nx, ly = A.u.y - ud * ny, lz = A.u.z - ud * nz;
    const ll = Math.hypot(lx, ly, lz) || 1;
    lx /= ll; ly /= ll; lz /= ll;
    const q = CFG.K * V * V;
    const side = -CFG.KS * vr * V;
    const ax = q * (CL * lx - CD * nx) + side * A.r.x;
    const ay = q * (CL * ly - CD * ny) + side * A.r.y - G;
    const az = q * (CL * lz - CD * nz) + side * A.r.z;
    st.v.x += ax * dt; st.v.y += ay * dt; st.v.z += az * dt;
    st.p.x += st.v.x * dt; st.p.y += st.v.y * dt; st.p.z += st.v.z * dt;

    // attitude
    const auth = clamp(V / 26, 0.35, 1);
    st.pitch += input.pitch * CFG.pitchRate * auth * dt;
    if (alpha > CFG.stall) st.pitch -= 0.75 * dt;            // nose falls through in a stall
    if (V < 13) st.pitch -= 0.6 * dt;
    st.pitch = clamp(st.pitch, -80 * DEG, 62 * DEG);
    const rollTarget = input.roll * CFG.maxRoll;
    st.roll += (rollTarget - st.roll) * Math.min(1, CFG.rollResponse * auth * dt);
    st.yaw -= (G * Math.tan(st.roll) / Math.max(V, 15)) * dt;

    st.alpha = alpha; st.airspeed = V;

    // touching things while still winged
    const pls = env.platforms;
    for (let i = 0; i < pls.length; i++) {
      const pl = pls[i];
      if (st.p.y - CFG.radius <= pl.top && st.p.y > pl.top - 1.5 && onPlatform(pl, st.p.x, st.p.z)) {
        closeWings(st, ev, true);
        return;
      }
    }
    if (st.p.y < 0.7) splash(st, ev);
  }

  function splash(st, ev) {
    st.phase = 'done';
    st.result = { landed: false, x: st.p.x, z: st.p.z };
    ev.push({ type: 'splash', x: st.p.x, z: st.p.z, speed: Math.hypot(st.v.x, st.v.y, st.v.z) });
  }

  function stepBall(st, input, env, dt, ev) {
    const w = windAt(env, st.p, st.t, _w);
    const vax = st.v.x - w.x, vay = st.v.y - w.y, vaz = st.v.z - w.z;
    const V = Math.hypot(vax, vay, vaz);
    const kd = CFG.KD * V;
    st.v.x -= kd * vax * dt;
    st.v.y -= (kd * vay + G) * dt;
    st.v.z -= kd * vaz * dt;
    st.p.x += st.v.x * dt; st.p.y += st.v.y * dt; st.p.z += st.v.z * dt;
    st.airspeed = V;

    let contact = false, plIndex = -1;
    const pls = env.platforms, r = CFG.radius;
    for (let i = 0; i < pls.length; i++) {
      const pl = pls[i];
      const bottom = st.p.y - r;
      if (bottom <= pl.top && bottom > pl.top - 1.6 && st.v.y <= 0 && onPlatform(pl, st.p.x, st.p.z)) {
        st.p.y = pl.top + r;
        contact = true; plIndex = i;
        const hs = Math.hypot(st.v.x, st.v.z);
        const vy = -st.v.y;
        if (vy > 1.6) {
          // bounce, with a Coulomb friction impulse
          const mu = (st.braking && st.charge > 0) ? CFG.muBrake : CFG.mu;
          const dv = Math.min(hs, mu * (1 + CFG.restitution) * vy * 0.7);
          if (hs > 1e-4) { const k = (hs - dv) / hs; st.v.x *= k; st.v.z *= k; }
          st.v.y = vy * CFG.restitution;
          st.spin += (Math.random() - 0.5) * vy * 0.25;
          ev.push({ type: 'bounce', strength: vy, x: st.p.x, y: pl.top, z: st.p.z });
          contact = false;
        } else {
          st.v.y = 0;
        }
        break;
      }
    }
    st.contact = contact;
    st.braking = false;
    if (contact) {
      st.grounded = true;
      st.canOpen = false;
      const hs = Math.hypot(st.v.x, st.v.z);
      let mu = CFG.mu;
      if (input.brake && st.charge > 0 && hs > 0.5) {
        mu = CFG.muBrake;
        st.charge = Math.max(0, st.charge - CFG.brakeBurn * dt);
        st.braking = true;
      }
      const dv = mu * G * dt;
      if (hs <= dv || hs < 0.22) {
        st.v.x = 0; st.v.z = 0;
        st.phase = 'done';
        st.result = { landed: true, platform: plIndex, x: st.p.x, z: st.p.z };
        ev.push({ type: 'stop', platform: plIndex, x: st.p.x, z: st.p.z });
      } else {
        const k = (hs - dv) / hs;
        st.v.x *= k; st.v.z *= k;
      }
      st.spin *= Math.max(0, 1 - 1.2 * dt);
    }
    // visual attitude
    const hs2 = Math.hypot(st.v.x, st.v.z);
    if (st.grounded && contact) {
      st.pitch += (0 - st.pitch) * Math.min(1, 10 * dt);
      st.roll += (0 - st.roll) * Math.min(1, 10 * dt);
      st.yaw += st.spin * dt;
    } else {
      if (hs2 > 2) {
        let d = Math.atan2(-st.v.x, -st.v.z) - st.yaw;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        st.yaw += d * Math.min(1, 3 * dt);
      }
      const tp = clamp(Math.atan2(st.v.y, hs2), -85 * DEG, 60 * DEG);
      st.pitch += (tp - st.pitch) * Math.min(1, 4 * dt);
      st.roll += st.spin * dt;
    }
    if (st.phase !== 'done' && st.p.y < 0.5) splash(st, ev);
  }

  /** Advance one fixed step. input = { pitch, roll, action (edge), brake (held) }. */
  function step(st, input, env, dt, ev) {
    if (st.phase === 'done' || st.phase === 'ready') return;
    st.t += dt;
    switch (st.phase) {
      case 'ramp': stepRamp(st, input, env, dt, ev); break;
      case 'air':
        if (input.action) { openWings(st, ev); if (st.phase === 'glide') { stepGlide(st, input, env, dt, ev); break; } }
        stepBall(st, input, env, dt, ev); break;
      case 'glide':
        if (input.action) { closeWings(st, ev, false); stepBall(st, input, env, dt, ev); break; }
        stepGlide(st, input, env, dt, ev); break;
      case 'drop': stepBall(st, input, env, dt, ev); break;
    }
    if (st.t > 240 && st.phase !== 'done') splash(st, ev);
  }

  function start(st) { if (st.phase === 'ready') st.phase = 'ramp'; }

  /** Where would we come down if the wings were folded right now? */
  function predictDrop(st, env, out) {
    let px = st.p.x, py = st.p.y, pz = st.p.z, vx = st.v.x, vy = st.v.y, vz = st.v.z;
    const dt = 1 / 30, pls = env.platforms, r = CFG.radius, p = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 600; i++) {
      p.x = px; p.y = py; p.z = pz;
      const w = windAt(env, p, st.t + i * dt, _w);
      const ax = vx - w.x, ay = vy - w.y, az = vz - w.z;
      const kd = CFG.KD * Math.hypot(ax, ay, az);
      vx -= kd * ax * dt; vy -= (kd * ay + G) * dt; vz -= kd * az * dt;
      px += vx * dt; py += vy * dt; pz += vz * dt;
      for (let j = 0; j < pls.length; j++) {
        if (py - r <= pls[j].top && vy < 0 && py - r > pls[j].top - 3 && onPlatform(pls[j], px, pz)) {
          out.x = px; out.y = pls[j].top; out.z = pz; out.platform = j; return out;
        }
      }
      if (py <= 0) break;
    }
    out.x = px; out.y = 0; out.z = pz; out.platform = -1;
    return out;
  }

  root.SD = root.SD || {};
  root.SD.physics = {
    G: G, CFG: CFG, RAMP_LEN: RAMP_LEN,
    rampPoint: rampPoint, createState: createState, start: start, step: step,
    axes: axes, windAt: windAt, predictDrop: predictDrop, closeWings: closeWings, onPlatform: onPlatform
  };
})(typeof window !== 'undefined' ? window : globalThis);
