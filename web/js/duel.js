// The Duel: opening animation for Compass. WebGL2, no dependencies.
//
//   import { createDuel } from './duel.js';
//   const duel = await createDuel(canvas, { assets: './assets/', wordmark: true });
//   duel.play({ variant: 'full', onReveal() { ... }, onDone() { ... } });
//
// With { outro: true } the blades then cut the screen and the halves slide away. The canvas turns
// see-through as they part, so whatever sits behind it is revealed. onReveal fires just before that.
//
// Two endings, chosen with createDuel(canvas, { ending }):
//   'meet'      the blades burst apart, sweep up opposite sides and meet at north (default)
//   'together'  the blades lock into one needle at south, and it swings round to north
//
// Everything is a pure function of time, so any moment can be drawn with duel.seek(seconds).
// Units are the logo's own 1024 x 1024 space. Angles are degrees, clockwise from straight up.

const K = 3.25;                       // logo unit -> world unit
const CX = 512, CY = 521;             // ring centre
const NORTH = 30;                     // where the needle rests
const RAD = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (x, a, b) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const smoother = (x, a, b) => { x = clamp((x - a) / (b - a)); return x * x * x * (x * (6 * x - 15) + 10); };
const dir = a => [Math.sin(a * RAD), -Math.cos(a * RAD)];
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/* ------------------------------------------------------------------ choreography */

// Beats, in choreography seconds. Slow motion is added on top (see SPEED).
const BEATS = { guard: 0.66, wind: 0.94, s1: 1.16, back: 1.40, s2: 1.65, s2b: 1.90, apex: 2.30, s3: 2.64 };
const B = BEATS;
const C1 = [512, 668], C2 = [506, 632], C2B = [524, 598], C3 = [399.5, 715.9];   // where the blades meet; C3 is the ring's bottom gap

// a blade whose contact point sits s logo-units up from its centre
const touch = (c, a, s) => { const u = dir(a); return [c[0] - s * K * u[0], c[1] - s * K * u[1]]; };
const H3 = 57, S3 = 40, SLOCK = 69;

// Key poses: t, x, y, angle, roll, optional velocity in / out as [x, y, angle, roll] per second.
const hit = (t, c, a, s, roll, vin, vout) => { const [x, y] = touch(c, a, s); return { t, p: [x, y, a, roll], vin, vout }; };
const LIGHT = [
  { t: 0.00, p: [-10, 985, 62, 82] },
  { t: B.guard, p: [262, 712, 24, 22] },
  { t: B.wind, p: [226, 716, 2, -34] },
  hit(B.s1, C1, 66, 54, 0, [420, 60, 560, 160], [-330, -60, -260, -420]),
  { t: B.back, p: [262, 560, 38, -58] },
  hit(B.s2, C2, 112, 47, 6, [620, 160, 600, 420], [420, -420, 170, 260]),
  hit(B.s2b, C2B, 192, 50, -10, [780, -420, 470, -300], [760, 260, 60, 460]),
  { t: B.apex, p: [752, 540, 214, 50] },
  hit(B.s3, C3, 210 + H3, S3, 0, [-1250, 560, 420, -260], [0, 0, 0, 0]),
];
const DARK = [
  { t: 0.00, p: [1040, 1000, -62, -82] },
  { t: B.guard, p: [766, 720, -22, -26] },
  { t: B.wind, p: [806, 716, 0, 36] },
  hit(B.s1, C1, -66, 54, 0, [-420, 60, -560, -160], [330, 40, 240, 420]),
  { t: B.back, p: [742, 806, -52, 62] },
  hit(B.s2, C2, -2, 47, -6, [-1000, -120, 420, -420], [-360, -240, 180, -260]),
  hit(B.s2b, C2B, 64, 50, 10, [-640, -470, 420, 300], [-620, -420, -40, -460]),
  { t: B.apex, p: [226, 548, 76, -52] },
  hit(B.s3, C3, 210 - H3, S3, 0, [330, 620, 620, 260], [0, 0, 0, 0]),
];
for (const keys of [LIGHT, DARK]) keys.forEach((k, i) => {
  if (k.vin) return;
  const a = keys[i - 1], b = keys[i + 1];
  k.vin = k.vout = k.p.map((v, j) => !a ? (b.p[j] - v) / (b.t - k.t) * 1.5 : mix((v - a.p[j]) / (k.t - a.t), (b.p[j] - v) / (b.t - k.t), (k.t - a.t) / (b.t - a.t)) * (i === 1 ? 0.35 : i === 2 ? 0.25 : 0.9));
});
function pose(keys, t) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1], d = b.t - a.t, x = clamp((t - a.t) / d), x2 = x * x, x3 = x2 * x;
  return a.p.map((v, j) => (2 * x3 - 3 * x2 + 1) * v + (x3 - 2 * x2 + x) * d * a.vout[j] + (3 * x2 - 2 * x3) * b.p[j] + (x3 - x2) * d * b.vin[j]);
}

// The needle is a real compass needle: torque ~ sin(angle from north), plus drag.
// It starts almost exactly south, which is why it hesitates and then swings.
function swing(from, w0, k, c, len, n = 1200) {
  const out = new Float32Array(n + 1), h = len / n; let a = (from - 390) * RAD, w = w0 * RAD;
  const f = (a, w) => -k * Math.sin(a) - c * w;
  for (let i = 0; i <= n; i++) {
    const x = i / n; out[i] = a / RAD * (1 - smooth(x, 0.80, 1)) + 390;
    const k1 = f(a, w), k2 = f(a + w * h / 2, w + k1 * h / 2), a2 = w + k1 * h / 2, k3 = f(a + a2 * h / 2, w + k2 * h / 2), a3 = w + k2 * h / 2, k4 = f(a + a3 * h, w + k3 * h), a4 = w + k3 * h;
    a += h * (w + 2 * a2 + 2 * a3 + a4) / 6; w += h * (k1 + 2 * k2 + 2 * k3 + k4) / 6;
  }
  return t => { const x = clamp(t / len) * n, i = Math.min(n - 1, x | 0); return mix(out[i], out[i + 1], x - i); };
}

/* ---- the two endings. Each gives: blades(t), contact(t), axis(t), ring(t), lift(t) and its own beats. ---- */

const PLANS = {};
function plan(kind) { return PLANS[kind] ||= kind === 'together' ? together() : meet(); }

function together() {
  const B = { ...BEATS, lock: 3.22, end: 5.12 }, len = B.end - B.s3, SHORT = 1.25;
  const axis0 = swing(210 + 1.3, 5, 50, 6.6, len), axis = t => axis0(t - B.s3), one = swing(390 - 64, 0, 62, 7.4, SHORT);
  // first moment the needle stays within the ring's top gap: the ring closes then
  let close = B.end; while (close > B.lock && Math.abs(axis(close) - 390) < 7) close -= 0.005; close += 0.06;
  const N = 600, far = new Float32Array(N + 1), wall = new Float32Array(N + 1); let m = 0;
  for (let i = 0; i <= N; i++) far[i] = m = Math.max(m, axis(B.s3 + len * i / N) - 210);
  m = 0; for (let i = N; i >= 0; i--) { const t = B.s3 + len * i / N; if (t > B.lock) m = Math.max(m, axis(t) - 390); wall[i] = m; }
  const look = (a, t) => { const x = clamp((t - B.s3) / len) * N, i = Math.min(N - 1, x | 0); return mix(a[i], a[i + 1], x - i); };
  const ease = t => { const x = clamp((t - B.s3) / (B.lock - B.s3)); return x * x * (3 - 2 * x) * 0.55 + smoother(x, 0, 1) * 0.45; };
  return {
    B, close, short: SHORT, pull: B.lock + 1.1, veinOut: B.lock + 0.62, swingAt: B.lock, axis,
    contact: t => mix(S3, SLOCK, ease(t)),
    blades(t, short) {
      if (short) { const a = one(t); return [[CX, CY, a, 0], [CX, CY, a, 0]]; }
      if (t <= B.s3) return [pose(LIGHT, t), pose(DARK, t)];
      // the grind: contact slides from mid-blade to the tips while the scissor closes, then both are one needle
      const e = ease(t), a = axis(t), h = H3 * (1 - e), s = mix(S3, SLOCK, e), u = dir(a), x = clamp((t - B.s3) / (B.lock - B.s3));
      const c = [mix(C3[0], CX + s * K * u[0], e), mix(C3[1], CY + s * K * u[1], e)], press = Math.sin(x * Math.PI) * 13 * (1 + 0.25 * Math.sin(t * 95));
      return [[...touch(c, a + h, s), a + h, press], [...touch(c, a - h, s), a - h, -press]];
    },
    // the left half of the ring follows the needle's tip; the right half meets it at the top
    ring(t) {
      if (t < B.lock - 0.16) return [0, 0];
      const rise = smooth(t, B.lock - 0.16, B.lock + 0.30), l = Math.max(0, (look(far, t) - 5) * RAD) * rise + 0.16 * rise;
      const x = clamp((t - B.lock + 0.14) / (close - B.lock + 0.14)), g = look(wall, t), want = (Math.PI + 0.05) * (0.45 * x + 0.55 * x * x * (3 - 2 * x)) * smooth(x, 0, 0.12);
      return [l > 2.98 ? 9 : l, t >= close ? 9 : g > 3.6 ? Math.min(want, Math.PI - (g + 9.5) * RAD) : want];
    },
    foe: (t, short) => short ? 0 : 1 - smooth(t, B.lock - 0.1, B.lock + 0.75),
    lift: (t, short) => short ? 0.35 * (1 - smooth(t, 0.4, SHORT)) : 1 - 0.55 * smooth(t, B.s3, B.lock) - 0.45 * smooth(t, B.lock + 0.35, B.end - 0.25),
  };
}

function meet() {
  // the blades press until they almost close, then spring apart. lock = the release
  const B = { ...BEATS, lock: 3.14 }, H0 = 15, SREL = 62;
  // each blade is its own compass needle, pulled to north from its own side, cushioned as it arrives
  const fall = (from, k, push, cushion, reach, pull) => { const h = 1 / 960, out = [from]; let a = from, w = 0; while (a > 0 && out.length < 4000) { const near = 1 - smooth(a, 4, reach); w += h * (-k * Math.sin(a * RAD) / RAD - push * Math.exp(-(from - a) / 16) - pull - (2.3 + cushion * near) * w); a += h * w; out.push(Math.max(0, a)); } return { len: out.length / 960, at: t => { const x = clamp(t * 960, 0, out.length - 1), i = Math.min(out.length - 2, x | 0); return mix(out[i], out[i + 1], x - i); } }; };
  const rise = fall(180 - H0, 14, 1700, 7, 80, 120), one = plan('together');      // the short version is always one needle: no fight, so nothing to reunite
  B.meet = B.lock + rise.len; B.end = B.meet + 1.15;
  // together at last: the needle trembles like a compass, then rests
  const tremble = x => x <= 0 ? 0 : 9.6 * Math.exp(-x / 0.30) * Math.sin(x * 7.4) * (1 - smooth(x, 0.75, 1.12));
  const ease = t => smooth(t, B.s3 + 0.01, B.lock), half = t => t <= B.lock ? mix(H3, H0, ease(t)) : 180 - rise.at(t - B.lock);
  const rel = [touch(C3, 210 + H0, SREL), touch(C3, 210 - H0, SREL)];
  return {
    B, close: B.meet, short: one.short, pull: B.meet + 0.2, veinOut: B.meet + 0.05, swingAt: B.lock, axis: () => 210,
    contact: t => mix(S3, SREL, ease(t)),
    blades(t, short) {
      if (short) return one.blades(t, true);
      if (t <= B.s3) return [pose(LIGHT, t), pose(DARK, t)];
      const h = half(t);
      if (t <= B.lock) {
        const x = (t - B.s3) / (B.lock - B.s3), s = mix(S3, SREL, ease(t)), shake = smooth(x, 0.35, 1) * (1 - smooth(x, 0.93, 1)) * 0.4 * Math.sin(t * 140);
        const press = Math.sin(x * Math.PI) * 13 * (1 + 0.25 * Math.sin(t * 95));
        return [[...touch(C3, 210 + h + shake, s), 210 + h + shake, press], [...touch(C3, 210 - h + shake, s), 210 - h + shake, -press]];
      }
      const x = clamp((t - B.lock) / rise.len), e = smoother(t, B.lock, B.lock + rise.len * 0.62), w = tremble(t - B.meet), roll = Math.sin(smooth(x, 0, 1) * Math.PI) * 38;
      return [[mix(rel[0][0], CX, e), mix(rel[0][1], CY, e), 210 + h + w, -roll], [mix(rel[1][0], CX, e), mix(rel[1][1], CY, e), 210 - h + w, roll]];
    },
    // each blade draws its own half of the ring
    ring(t) { if (t < B.lock) return [0, 0]; const a = Math.max(0, (half(t) - 6) * RAD) * smooth(t, B.lock, B.lock + 0.16); return a > 2.96 || t >= B.meet ? [9, 9] : [a, a]; },
    foe: (t, short) => short ? 0 : 1 - smooth(t, B.meet - 0.10, B.meet + 0.50),
    lift: (t, short) => short ? one.lift(t, true) : 1 - 0.25 * smooth(t, B.s3, B.lock) - 0.75 * smooth(t, B.meet - 0.28, B.meet + 0.42),
  };
}

// Real time -> choreography time. Slows for a breath at each hit; nearly stops at the third.
const bump = (t, c, w) => Math.exp(-(((t - c) / w) ** 2));
function clock(pl) {
  const B = pl.B, speed = t => 1 - 0.60 * bump(t, B.s1 + 0.006, 0.022) - 0.45 * bump(t, B.s2 + 0.005, 0.018) - 0.60 * bump(t, B.s2b + 0.006, 0.022) - 0.90 * bump(t, B.s3 + 0.014, 0.026) - (B.meet ? 0.62 * bump(t, B.lock + 0.012, 0.024) : 0);
  const T = [0], h = 1 / 960; let u = 0; while (u < B.end + 0.6) { u += h * speed(u); T.push(u); }
  return { at: s => { const x = Math.max(0, s) * 960, i = Math.min(T.length - 2, x | 0); return mix(T[i], T[i + 1], Math.min(1, x - i)); }, inv: u => { let i = 0; while (T[i] < u) i++; return i / 960; } };
}
const CLOCKS = {}, warp = kind => CLOCKS[kind] ||= clock(plan(kind));
export const durationOf = (ending = 'meet', short = false) => short ? plan(ending).short + 0.15 : warp(ending).inv(plan(ending).B.end) + 0.30;
/* ---- the outro: the blades shoot apart along the needle's own line, cut the slab, and the halves slide away ---- */
const HOLD = 0.42, OUT = { shoot: 0.20, cut: 0.74, open: 0.56, end: 1.66 };
export const OUTRO = { hold: HOLD, ...OUT };
const holdOf = short => short ? 0.13 : HOLD, paceOf = short => short ? 1.7 : 1;      // the short version leaves sooner and faster
const AX = dir(NORTH), NX = [-AX[1], AX[0]];                    // along the cut, and across it (towards the right half)
const travel = x => -12 * smooth(x, 0, 0.20) + 2700 * Math.pow(clamp((x - OUT.shoot + 0.06) / 0.66, 0, 2), 2.0);
const outBlades = x => { const p = travel(x); return [[CX + AX[0] * p, CY + AX[1] * p, NORTH, 0], [CX - AX[0] * p, CY - AX[1] * p, NORTH, 0]]; };
const opening = x => { const y = clamp((x - OUT.open) / (OUT.end - OUT.open)); return 0.45 * y * y + 0.55 * y * y * (3 - 2 * y); };      // one long glide: no pause, no snap
export const beatAt = (name, ending = 'meet') => warp(ending).inv(plan(ending).B[name] ?? plan(ending).B.end);

/* ------------------------------------------------------------------ sparks */

const G = 1050;
function makeSparks(pl) {
  const B = pl.B, blades = pl.blades;
  const r = rng(20261225), list = [], gauss = () => Math.sqrt(-2 * Math.log(1 - r() * 0.9999)) * Math.cos(6.2832 * r());
  const add = (t0, p, a, v, life, size, temp, k = mix(2.6, 5.5, r()), fork = true) => {
    const flat = Math.sqrt(1 - (r() * 0.92) ** 2), d = dir(a);        // some fly towards the viewer, so they look shorter
    const s = { t0, x: p[0], y: p[1], vx: d[0] * v * flat, vy: d[1] * v * flat, k, life, size, temp, ph: r() * 6.28, wob: gauss() * 26 };
    list.push(s);
    if (fork && r() < 0.17 && life > 0.28) {                          // steel sparks burst: one streak splits into a few
      const tf = life * mix(0.35, 0.7, r()), q = at(s, tf), n = 2 + (r() * 4 | 0), va = Math.atan2(q[2], -q[3]) / RAD, sp = Math.hypot(q[2], q[3]);
      s.life = tf + 0.03;
      for (let i = 0; i < n; i++) add(t0 + tf, q, va + gauss() * 34, sp * mix(0.35, 0.95, r()) + 90, mix(0.10, 0.30, r()), size * 0.62, temp * mix(0.8, 1.0, r()), 6, false);
    }
  };
  const burst = (t0, c, n, a1, a2, speed, spread, life) => { for (let i = 0; i < n; i++) {
    const m = r(), a = m < 0.50 ? a1 + gauss() * spread : m < 0.86 ? a2 + gauss() * spread : r() * 360, q = r();
    add(t0 + r() * 0.014, [c[0] + gauss() * 4, c[1] + gauss() * 4], a, speed * (0.18 + 1.25 * q * q + 0.3 * r()), life * mix(0.35, 1.25, r() ** 1.4), mix(0.55, 1.9, r() ** 3.2), mix(0.70, 1.06, r()));
  } };
  burst(B.s1, C1, 64, 18, -34, 1700, 26, 0.42);
  burst(B.s2, C2, 60, 84, 262, 1800, 22, 0.40);
  burst(B.s2b, C2B, 120, 108, 318, 2300, 26, 0.52);
  burst(B.s3, C3, 430, 232, 96, 3300, 34, 0.74);
  burst(B.s3 + 0.02, C3, 90, 0, 200, 1000, 60, 0.95);
  // grinding: a tight stream thrown off along the closing blades
  const g0 = B.s3 + 0.05, g1 = B.lock - 0.03, pressed = !!B.meet;
  for (let i = 0; i < 330; i++) {
    const x = (i + r()) / 330, t = mix(g0, g1, pressed ? x ** 0.85 : x), [L] = blades(t), s = pl.contact(t), u = dir(L[2]), axis = pl.axis(t);
    const p = [L[0] + s * K * u[0], L[1] + s * K * u[1]], side = r() < (pressed ? 0.58 : 0.72);
    add(t, p, (side ? axis + 6 : axis - 34) + gauss() * mix(17, 9, x), mix(700, 2300, r()) * mix(0.75, 1.1, x), mix(0.16, 0.50, r()), mix(0.6, 1.5, r() ** 2), mix(0.70, 1.0, r()));
  }
  if (pressed) {
    // the release: a second, wider burst, then both hot tips shed sparks as they climb their own side
    burst(B.lock, C3, 210, 268, 152, 2500, 30, 0.60);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 105; i++) {
      const x = r() ** 1.5, t = B.lock + 0.02 + x * 0.66, q = blades(t)[j], q2 = blades(t + 0.004)[j], u = dir(q[2]), u2 = dir(q2[2]), l = mix(60, 90, r()) * K, p = [q[0] + u[0] * l, q[1] + u[1] * l];
      const v = [(q2[0] + u2[0] * l - p[0]) / 0.004, (q2[1] + u2[1] * l - p[1]) / 0.004], sp = Math.hypot(...v);
      add(t, p, Math.atan2(v[0], -v[1]) / RAD + gauss() * 14 + (j ? -9 : 9), sp * mix(0.25, 0.8, r()) + 60, mix(0.22, 0.70, r()), mix(0.5, 1.25, r() ** 2), mix(0.62, 0.96, r()) * (1 - 0.25 * x), mix(3, 5, r()), r() < 0.5);
    }
    // north: a small, quiet shower where the blades close
    const n = dir(390), tip = [CX + 84 * K * n[0], CY + 84 * K * n[1]];
    for (let i = 0; i < 44; i++) { const l = r() * 60 * K; add(B.meet - 0.01 + r() * 0.05, [tip[0] - n[0] * l, tip[1] - n[1] * l], r() < 0.6 ? 30 + gauss() * 34 : r() * 360, mix(90, 760, r() ** 2), mix(0.25, 0.85, r()), mix(0.45, 1.0, r()), mix(0.58, 0.88, r()), mix(3.5, 6, r()), false); }
  } else {
    const Lk = blades(B.lock)[0], ul = dir(Lk[2]);
    burst(B.lock - 0.02, [Lk[0] + 74 * K * ul[0], Lk[1] + 74 * K * ul[1]], 34, 214, 150, 1150, 40, 0.38);
  }
  // embers: slow, small, they drift and die late
  for (let i = 0; i < 46; i++) add(B.s3 + r() * 0.5, [C3[0] + gauss() * 26, C3[1] + gauss() * 20], r() * 360, mix(60, 420, r()), mix(0.8, 1.7, r()), mix(0.5, 0.95, r()), mix(0.55, 0.72, r()), mix(2.2, 3.4, r()), false);
  return list.sort((a, b) => a.t0 - b.t0);
}
function makeOutroSparks() {
  const r = rng(77), out = [], gauss = () => Math.sqrt(-2 * Math.log(1 - r() * 0.9999)) * Math.cos(6.2832 * r());
  const add = (t0, p, a, v, life, size, temp) => { const e = dir(a), f = Math.sqrt(1 - (r() * 0.9) ** 2); out.push({ t0, x: p[0], y: p[1], vx: e[0] * v * f, vy: e[1] * v * f, k: mix(3, 6, r()), life, size, temp, ph: r() * 6.28, wob: gauss() * 24 }); };
  const on = l => [CX + AX[0] * l, CY + AX[1] * l];
  for (const s of [1, -1]) for (let i = 0; i < 64; i++) {        // thrown back from each point as it cuts
    const x = mix(OUT.shoot, OUT.cut - 0.03, r()), l = s * (travel(x) + (s > 0 ? 92 : 46) * K), back = s > 0 ? NORTH + 180 : NORTH;
    add(x, on(l), back + gauss() * 38, mix(160, 1100, r() ** 1.6), mix(0.18, 0.75, r()), mix(0.5, 1.7, r() ** 3), mix(0.60, 0.90, r()));
  }
  for (let i = 0; i < 14; i++) add(mix(0.02, OUT.shoot, r()), on(mix(-140, 280, r())), (r() < 0.5 ? NORTH : NORTH + 180) + gauss() * 22, mix(120, 700, r()), mix(0.12, 0.4, r()), mix(0.45, 0.9, r()), mix(0.6, 0.85, r()));
  for (let i = 0; i < 70; i++) add(OUT.open + r() * 0.35, on(mix(-900, 900, r())), r() * 360, mix(25, 260, r() ** 2), mix(0.4, 1.0, r()), mix(0.45, 1.1, r()), mix(0.55, 0.85, r()));   // the slab lets go
  return out.sort((a, b) => a.t0 - b.t0);
}
function at(s, t) {
  const e = Math.exp(-s.k * t), vt = G / s.k * 0.55, m = (1 - e) / s.k;
  return [s.x + s.vx * m + s.wob * Math.sin(t * 7 + s.ph) * t * t, s.y + vt * t + (s.vy - vt) * m, s.vx * e, vt + (s.vy - vt) * e];
}

/* ------------------------------------------------------------------ shaders */

const VS = `#version 300 es
in vec2 a; out vec2 uv; void main(){ uv=a*.5+.5; gl_Position=vec4(a,0.,1.); }`;

const SCENE = `#version 300 es
precision highp float; precision highp int;
in vec2 uv; out vec4 o;
uniform vec2 uRes; uniform vec4 uCam;            // centre x,y  units-per-pixel  pixels-per-unit
uniform sampler2D tMarble,tVeins,tIgnite,tBrush,tNoise,tWord;
uniform float uFoe,uLamp,uVeinT,uVeinFade,uLift,uGlint,uWord,uSmoke,uTime,uRingL,uRingR,uRingHeat;
uniform vec4 uLights[4]; uniform vec3 uLightCol[4];
uniform vec4 uL[13],uD[13]; uniform vec2 uLr[13],uDr[13]; uniform vec4 uLbox,uDbox; uniform int uN;
uniform vec4 uHot[2];                            // position along edge, trail length, temperature, spot temperature
uniform vec4 uWordBox;
uniform vec4 uCut;                               // outro: reach up, reach down, heat, on
uniform vec2 uSplit;                             // how far the halves have moved: across, along
const float K=${K.toFixed(2)};
const vec2 C=vec2(${CX}.,${CY}.);
float sat(float x){return clamp(x,0.,1.);}
float cdf(float x){return 1./(1.+exp(-1.75*x));}
vec3 heat(float t){ t=max(t,0.); return vec3(1.,.36,.055)*t*t*2.2+vec3(1.,.62,.22)*pow(t,5.)*7.+vec3(1.,.9,.72)*pow(t,10.)*10.; }

// brass, lit by the same lamp as the still logo
vec3 brass(vec3 n,vec2 X,float k,float br,float env){
  vec3 l=normalize(vec3(-430.-X.x,-560.-X.y,560.)),v=normalize(vec3(-X,2600.));
  vec3 r=2.*dot(n,v)*n-v; float rl=dot(r,l);
  float e=.13+.95*exp(-(1.-rl)*k)+.10*sat(r.z)+.10*exp(-(1.-(r.x*.6+r.y*.65+r.z*.46))*5.)+.22*sat(dot(n,l));
  // moving metal also mirrors a dark room with two tall warm windows
  float w1=smoothstep(.16,.05,abs(r.x*.8+r.y*.35+.46)),w2=smoothstep(.10,.02,abs(r.x*.9-r.y*.25-.55));
  e=mix(e,e*.72+1.25*w1+.75*w2,env);
  e*=1.+.055*br; float t=sat((e-.55)/.9);
  return e*mix(vec3(.72,.455,.150),vec3(1.,.79,.40),t)*.98;
}
vec3 sparkLit(vec3 n,vec2 p,float h,vec3 tint,float gloss){
  vec3 s=vec3(0.),v=vec3(0.,0.,1.);
  for(int i=0;i<4;i++){ if(uLights[i].w<=0.)continue;
    vec3 L=vec3(uLights[i].xy-p,uLights[i].z-h); float d2=dot(L,L); L/=sqrt(d2);
    float a=uLights[i].w*4000./(d2+900.); vec3 H=normalize(L+v);
    s+=uLightCol[i]*a*(sat(dot(n,L))*.35+gloss*pow(sat(dot(n,H)),26.)*2.2); }
  return s*tint;
}
// what polished steel sees: a dark room, one warm window high on the left, a tall strip behind it, a faint cool fill from below
float room(vec3 r,float soft){
  float key=exp(-pow(length(vec2(r.x+.40,r.y+.50))/(.30+soft),2.));
  float strip=smoothstep(.13+soft*.6,.02,abs(r.x*.75-r.y*.55-.30))*smoothstep(-.9,.2,r.z);
  float sky=smoothstep(.55,-.85,r.y);
  float e=.05+.34*sky*sky+.98*key+.50*strip; return e/(1.+.24*e);
}
// the blades as rivals: ground, hollowed and worn. m=-1 pale polished steel, +1 blackened steel
vec3 steel(vec3 n,vec2 q,vec2 X,float m,float d,float br,float ridge){
  float f=dot(n,normalize(vec3(-.62,-.70,.42))),facing=.34+1.25*smoothstep(-.05,.80,f);   // the face turned to the lamp is clearly the bright one
  vec3 v=normalize(vec3(-X,1500.)),r=2.*dot(n,v)*n-v;
  vec2 w=q*K/190.; float cl=texture(tNoise,w*vec2(1.,.55)+.31).g,fine=texture(tNoise,w*vec2(2.7,1.3)+.7).g,gr=texture(tNoise,w*3.1).r-.5;
  // long polishing scratches, a few deeper than the rest
  float sc=smoothstep(.70,.93,texture(tBrush,vec2(q.y*K*.6,q.x*K*1.7+q.y*1.1)/310.+.37).r);
  float edge=exp(-d/1.5),chip=smoothstep(.47,.62,fine+gr*.10);
  if(m<0.){
    float e=(room(r,.12+.12*cl)+.10)*facing;
    e=1.04*(1.-exp(-pow(e,1.25)/.80))*(1.+.045*br)*(.93+.14*cl)+.05*sc*room(r,.45);   // deep shadows, bright faces, nothing burns out
    vec3 tint=mix(vec3(.92,.76,.54),vec3(1.,.93,.79),smoothstep(.05,.70,e));   // pale gold in shadow, near ivory in the light
    return tint*e*1.20+vec3(1.,.90,.68)*ridge*(.10+.55*e)+vec3(1.,.92,.74)*edge*(.25+.75*chip)*room(r,.6)*.8;
  }
  float e=.95*(1.-exp(-pow(room(r,.05+.08*cl)*facing,1.2)/.75))*(1.+.05*br),worn=edge*chip*(uN>1?.35:1.);
  vec3 oxide=mix(vec3(.060,.062,.070),vec3(.105,.088,.074),smoothstep(.42,.66,cl));      // black oxide, browned in patches
  vec3 c=oxide*(e*.95+.10)*(1.+.03*br)+vec3(.92,.86,.80)*pow(e,2.6)*.42;                 // tight, oily highlight on top
  c+=vec3(1.,.72,.42)*(ridge*(.05+.25*e)+worn*.85+sc*.035+.14*edge)*room(r,.5);                            // bare metal where it has been hit
  return c;
}
// one blade, in its own space. m=-1 light, +1 dark. returns inside distance; e = outward edge direction
float tri(vec2 q,out vec2 e){
  float d1=q.x-2.; vec2 n2=normalize(vec2(106.,-18.)),n3=normalize(vec2(32.,18.));
  float d2=-dot(q-vec2(2.,-92.),n2),d3=-dot(q-vec2(2.,46.),n3);
  float d=min(d1,min(d2,d3)); e=d==d1?vec2(-1.,0.):d==d2?n2:n3; return d;
}
vec2 toBlade(vec2 p,vec4 b,vec2 r,float m){
  vec2 q=(p-b.xy)/K; q=vec2(q.x*b.w+q.y*b.z,-q.x*b.z+q.y*b.w); q.x*=m;
  float c=max(abs(r.x),.05); q.x=2.+(q.x-2.)/c; return q;
}
vec4 blade(vec2 p,vec4 b,vec2 r,float m,vec4 hot,float glint){
  vec2 e,q=toBlade(p,b,r,m); float d=tri(q,e)*K; float c=max(abs(r.x),.05);
  float cov=sat(d*uCam.w*c+.5); if(cov<=0.) return vec4(0.);
  float bv=sat((2.6-d)*1.4+.5)*.55;
  // as rivals the flat facet becomes a ground blade: hollow cutting face, a hard ridge, a narrower back
  float w1=q.x-2.,w2=max(-dot(q-vec2(2.,-92.),normalize(vec2(106.,-18.))),0.),w3=max(-dot(q-vec2(2.,46.),normalize(vec2(32.,18.))),0.);
  float u=w1/max(w1+min(w2,w3),1e-3),face=smoothstep(.40,.40+.9/max((w1+min(w2,w3))*K*uCam.w,1.5),u);
  vec2 gd=vec2(mix(-.34+.30*u/.40,.26+.22*(u-.40)/.60,face),.0040*(q.y+30.));
  float bf=sat((3.4-d)*1.1+.5)*.62; vec2 bas=mix(vec2(.30,0.),gd,uFoe); float bb=mix(bv,bf,uFoe);
  vec3 n=normalize(vec3(m*(bas.x+e.x*bb),bas.y+e.y*bb,1.));
  n=vec3(n.x*r.x+n.z*r.y,n.y,-n.x*r.y+n.z*r.x); if(n.z<0.)n=-n;
  n=vec3(n.x*b.w-n.y*b.z,n.x*b.z+n.y*b.w,n.z);
  vec2 X=p-512.; float br=(texture(tBrush,vec2(q.y*K,q.x*K)/310.).r-.5)*6.;
  float env=smoothstep(.05,.6,abs(r.y));
  vec3 col=brass(n,X,3.2,br,env)*(m<0.?.95:.66)*uLamp;
  if(uFoe>0.) col=mix(col,steel(normalize(n+vec3(br*.006,br*.006,0.)),q,X,m,d,br,exp(-pow((u-.40)*(w1+min(w2,w3))*K/1.1,2.)))*uLamp,uFoe);
  if(glint>-200.){ float g=(q.y-glint)/9.; col+=vec3(1.,.86,.58)*exp(-g*g)*1.5*(m<0.?1.:.28); }
  col+=sparkLit(n,p,14.*uLift,vec3(1.,.78,.42),1.);
  // hot steel where the edges met
  float s=-q.y,edge=exp(-max(q.x-2.,0.)/3.2),behind=hot.x-s;
  float T=hot.w*exp(-behind*behind/34.)+hot.z*step(0.,behind)*exp(-behind/max(hot.y,.1))*step(38.,s);
  col+=heat(T*edge)*1.4;
  return vec4(col*cov,cov);
}
float bladeShade(vec2 p,vec4 b,vec2 r,float m,float sg){ vec2 e,q=toBlade(p,b,r,m); return cdf(tri(q,e)*K*max(abs(r.x),.2)/sg); }
bool inBox(vec2 p,vec4 b,float g){ return p.x>b.x-g&&p.y>b.y-g&&p.x<b.z+g&&p.y<b.w+g; }
float castBlades(vec2 p){
  float z=uLift,s=1.; vec2 o1=vec2(4.,6.)*(1.+3.2*z),o2=vec2(9.,13.)*(1.+2.6*z);
  float g1=4.5+9.*z,g2=12.+16.*z; int st=uN>1?6:12,lo=uN>1?0:6;
  for(int i=lo;i<=12;i+=st){ float a=1.;
    for(int j=0;j<2;j++){ vec4 bx=j==0?uLbox:uDbox; if(!inBox(p,bx,80.))continue; vec4 b=j==0?uL[i]:uD[i]; vec2 r=j==0?uLr[i]:uDr[i]; float m=j==0?-1.:1.;
      a*=1.-.80*(1.-.45*z)*bladeShade(p-o1,b,r,m,g1); a*=1.-.50*(1.-.25*z)*bladeShade(p-o2,b,r,m,g2); a*=1.-.55*(1.-z)*bladeShade(p-vec2(1.,1.5),b,r,m,1.6); }
    s=i==lo?a:s+a; }
  return uN>1?s/3.:s;
}
// ring in needle space
vec2 ringSpace(vec2 p){ vec2 q=(p-C)/K; return vec2(q.x*.8660254+q.y*.5,-q.x*.5+q.y*.8660254); }
float ringOpen(vec2 q){ float a=acos(clamp(q.y/max(length(q),1e-3),-1.,1.)),h=q.x<0.?uRingL:uRingR; return h-a; }
float ringCast(vec2 p,float sg){ vec2 q=ringSpace(p); float r=length(q)*K,g=q.y<0.?17.:7.;
  return (cdf((74.*K-r)/sg)-cdf((64.5*K-r)/sg))*cdf((abs(q.x)-g)*K/sg)*smoothstep(0.,.10,ringOpen(q)); }

void main(){
  vec2 p=uCam.xy+vec2(uv.x-.5,.5-uv.y)*uRes*uCam.z;
  // outro: each half of the slab carries its own marble, ring and lettering away with it
  const vec2 ax=vec2(.5,-.8660254),nx=vec2(.8660254,.5); vec2 p0=p; float A=1.,side=1.,gapR=0.,gapL=0.; bool cutOn=uCut.w>.5,hole=false;
  if(cutOn){ vec2 off=nx*uSplit.x-ax*uSplit.y; gapR=dot(p-off-C,nx); gapL=-dot(p+off-C,nx);
    if(gapR>=0.){ p-=off; } else if(gapL>=0.){ p+=off; side=-1.; } else { hole=true; p-=off; } }
  vec2 X=p-512.;
  vec2 mu=(p-512.)/1800.+.5; float px=1./2048.;
  float lum=pow(texture(tMarble,mu).r,2.2)/.36;
  float hx=texture(tMarble,mu+vec2(px,0.)).r-texture(tMarble,mu-vec2(px,0.)).r,hy=texture(tMarble,mu+vec2(0.,px)).r-texture(tMarble,mu-vec2(0.,px)).r;
  float gr=texture(tNoise,p/150.).r-.5; lum*=1.+.34*gr;
  float wide=exp(-(pow((X.x+420.)/950.,2.)+pow((X.y+470.)/950.,2.)));
  float glow=exp(-.9*(pow((X.x+560.)/560.,2.)+pow((X.y+600.)/520.,2.)));
  vec3 base=vec3(.0066,.0074,.0080)*lum;
  vec3 col=(base*(.62+.75*wide)+glow*vec3(.039,.0306,.0187)*mix(1.,lum,.35))*uLamp;
  float V=texture(tVeins,mu).r; col+=V*(.75+.5*wide)*vec3(.36,.245,.105)*uLamp;
  vec3 mn=normalize(vec3(-hx*2.6-gr*.10,-hy*2.6+gr*.08,1.));
  vec3 fl=sparkLit(mn,p,0.,vec3(1.),.10); col+=fl*(base*11.+V*vec3(.30,.20,.09));

  // light running through the veins
  if(uVeinT>0.){ vec2 ig=texture(tIgnite,mu).rg; float g=ig.r*ig.r, a=uVeinT-ig.g*1.12;
    if(a>0.){ float core=smoothstep(.22,.9,g),front=mix(smoothstep(0.,.16,a),smoothstep(0.,.018,a),core);
      float fr=exp(-a/.060)*3.4+exp(-a/.50)*1.15+.34;
      vec3 vc=mix(vec3(1.,.47,.11),vec3(1.,.74,.36),sat(exp(-a/.10)*.8+core*.30));
      col+=vc*g*fr*uVeinFade*front*(.78+.44*lum*.5); } }

  // warm haze thrown up by the hit
  if(uSmoke>0.){ vec2 d=p-vec2(399.5,690.); float n=texture(tNoise,(d*vec2(1.,1.15)+vec2(9.,46.)*uTime)/1500.).g*.62+texture(tNoise,(d-vec2(-14.,70.)*uTime)/640.).g*.38;
    float m=exp(-dot(d,d)/(26000.+52000.*uTime)); col+=vec3(.30,.175,.085)*m*smoothstep(.40,.80,n)*uSmoke; }

  float shade=castBlades(p);
  float rs=1.; if(uRingL>0.){ rs=(1.-.80*ringCast(p-vec2(4.,6.),4.5))*(1.-.50*ringCast(p-vec2(9.,13.),12.))*(1.-.55*ringCast(p-vec2(1.,1.5),1.6)); }
  float dark=1.-rs*shade; col*=1.-.93*dark;

  // ring
  if(uRingL>0.){ vec2 q=ringSpace(p); float r=length(q);
    if(r>60.&&r<78.){ float g=q.y<0.?17.:7., dO=74.-r,dI=r-64.5,dE=abs(q.x)-g,d=min(min(dO,dI),dE)*K, open=ringOpen(q);
      float cov=sat(d*uCam.w+.5)*smoothstep(0.,.012,open);
      if(cov>0.){ vec2 rd=q/r,e=dE<min(dO,dI)?vec2(-sign(q.x),0.):dO<dI?rd:-rd; e=vec2(e.x*.8660254-e.y*.5,e.x*.5+e.y*.8660254);
        float b=sat((4.2-d)*1.4+.5)*.8; vec3 n=normalize(vec3(e*b,1.)); float br=(texture(tBrush,X/310.).r-.5)*6.;
        float sheen=.76+.52*exp(-pow((X.x*.35+X.y*.94+20.)/95.,2.))+.16*exp(-pow((X.y+230.)/70.,2.));
        vec3 rc=brass(n,X,2.6,br,0.)*mix(sheen,1.05,sat(b/.8))*uLamp;
        rc=rc*mix(1.,shade,.85)+sparkLit(n,p,6.,vec3(1.,.78,.42),1.);
        float T=uRingHeat*(.52*exp(-open/.045)+.40*exp(-open/.16)+.30*exp(-open/.65))*(1.+.10*br*.2); rc=rc*(1.-.45*sat(T))+heat(min(T,1.02))*.85;
        col=mix(col,rc,cov); } } }

  if(cutOn){
    float l=dot(p0-C,ax),reach=l>0.?uCut.x:uCut.y,al=abs(l),in1=smoothstep(0.,60.,reach-al),e=side>0.?gapR:gapL,T=uCut.z*in1;
    if(hole){ // between the halves: the slab's lit cut face on the right, its shadow on what lies beneath
      float th=min(15.,uSplit.x*.9),face=smoothstep(-th-.8,-th+.8,gapR);
      float sh=.62*exp(-max(-gapL,0.)/70.)+.38*exp(-max(-gapR-th,0.)/38.);
      vec3 fc=(base*7.+vec3(.05,.036,.022))*uLamp*(.7+.3*gr)+heat(T*(.50+.34*exp(gapR/4.)))*.62;
      col=fc*face; A=mix(min(sh,.85),1.,face); }
    else { float hot=exp(-e/1.1)*T*.98+.34*T*exp(-e/4.5); col+=heat(min(hot,1.))*.72; col+=vec3(1.,.50,.16)*T*T*.10*exp(-e/60.)*lum;
      float cv=side>0.||uSplit.x<.6?1.:sat(e*uCam.w); col*=cv; A=mix(.62,1.,cv); }
  }
  vec2 pw=p; p=p0;

  // blades, with real motion blur
  float j=texture(tNoise,gl_FragCoord.xy/256.).b;
  if(inBox(p,uDbox,6.)){ vec4 s=vec4(0.); int n=uN;
    if(n==1)s=blade(p,uD[6],uDr[6],1.,uHot[1],uGlint);
    else{ for(int i=0;i<24;i++){ float f=(float(i&1)+j)*.5; s+=blade(p,mix(uD[i/2],uD[i/2+1],f),mix(uDr[i/2],uDr[i/2+1],f),1.,uHot[1],uGlint); } s/=24.; }
    if(s.a>0.&&uLift>.02&&inBox(p,uLbox,40.)) s.rgb*=1.-.62*uLift*bladeShade(p-vec2(5.,8.)*(.5+uLift),uL[6],uLr[6],-1.,4.+5.*uLift);
    col=col*(1.-s.a)+s.rgb; A+=(1.-A)*s.a; }
  if(inBox(p,uLbox,6.)){ vec4 s=vec4(0.);
    if(uN==1)s=blade(p,uL[6],uLr[6],-1.,uHot[0],uGlint);
    else{ for(int i=0;i<24;i++){ float f=(float(i&1)+j)*.5; s+=blade(p,mix(uL[i/2],uL[i/2+1],f),mix(uLr[i/2],uLr[i/2+1],f),-1.,uHot[0],uGlint); } s/=24.; }
    col=col*(1.-s.a)+s.rgb; A+=(1.-A)*s.a; }

  if(uWord>0.&&!hole){ vec2 w=(pw-uWordBox.xy)/uWordBox.zw; if(w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.){ float a=texture(tWord,w).a,f=smoothstep(0.,.34,uWord*1.34-w.x);
    float sw=exp(-pow((uWord*1.5-.12-w.x)/.09,2.)); col=mix(col,vec3(.847,.806,.723)*(1.+.8*sw),a*f); } }
  o=vec4(max(col,0.),A);
}`;

const SPARK_VS = `#version 300 es
in vec2 a; in vec4 i0; in vec3 i1; uniform vec2 uRes; uniform vec4 uCam; out vec2 q; flat out float len; flat out vec2 k;
void main(){ vec2 p0=(i0.xy-uCam.xy)*uCam.w,p1=(i0.zw-uCam.xy)*uCam.w; vec2 d=p1-p0; float l=length(d); vec2 u=l>1e-3?d/l:vec2(1.,0.),n=vec2(-u.y,u.x);
  float w=max(i1.x*uCam.w,.62); float pad=w*3.2+1.; k=vec2(w,i1.y*min(1.,i1.x*uCam.w/.62)); len=l;
  q=vec2(a.x<0.?-pad:l+pad,a.y*pad); vec2 s=p0+u*q.x+n*q.y; gl_Position=vec4(s/uRes*2.*vec2(1.,-1.),0.,1.); k.y*=1.; gl_PointSize=1.; }`;
const SPARK_FS = `#version 300 es
precision highp float; in vec2 q; flat in float len; flat in vec2 k; out vec4 o;
vec3 heat(float t){ return vec3(1.,.36,.055)*t*t*2.2+vec3(1.,.62,.22)*pow(t,5.)*7.+vec3(1.,.9,.72)*pow(t,10.)*10.; }
void main(){ float x=clamp(q.x,0.,len),h=len>0.?x/len:1.; float w=k.x*mix(.45,1.,h); vec2 d=vec2(q.x-x,q.y); float g=exp(-dot(d,d)/(w*w));
  o=vec4(heat(k.y*mix(.62,1.,h))*g*mix(.25,1.,h*h),0.); }`;

const DOWN = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 d){ vec3 c=min(texture(t,uv+d*px).rgb,vec3(40.)); if(first>.5){ float m=max(c.r,max(c.g,c.b)); c*=smoothstep(.85,2.2,m); c/=1.+m*.06; } return c; }
void main(){ o=vec4((s(vec2(0.))*4.+s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.))+(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.5)/10.,1.); }`;
const UP = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float g;
void main(){ vec3 c=texture(t,uv).rgb*4.; for(int i=0;i<4;i++){ vec2 d=vec2(i<2?1.:-1.,(i&1)==0?1.:-1.); c+=texture(t,uv+d*px).rgb; c+=texture(t,uv+vec2(i==0?1.:i==1?-1.:0.,i==2?1.:i==3?-1.:0.)*px).rgb*2.; } o=vec4(c/16.*g,1.); }`;
const FINAL = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t,b,n; uniform float bloom,fade; uniform vec2 px;
vec3 roll(vec3 c){ return mix(c,.74+.26*(1.-exp(-(c-.74)/.26)),step(.74,c)); }
void main(){ vec4 s=texture(t,uv); vec3 c=s.rgb; vec3 g=texture(b,uv).rgb; c+=g*bloom; vec2 d=uv-.5; c*=1.-.30*smoothstep(.28,.85,length(d)); c=roll(c)*fade;
  c=mix(12.92*c,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c)); c+=(texture(n,gl_FragCoord.xy/256.).rgb-.5)/255.*step(.999,s.a); o=vec4(max(c,0.),clamp(s.a,0.,1.)); }`;

/* ------------------------------------------------------------------ engine */

const WORD = 'M5.9 20Q5.9 14.9 8.1 11Q10.2 7.1 13.9 4.9Q17.5 2.7 22.1 2.7Q24.9 2.7 27.2 3.3Q29.5 3.9 31.5 5.2Q33.4 6.4 34.9 8.1V3.9Q32.4 1.7 29.4 0.6Q26.5 -0.5 22.1 -0.5Q17.9 -0.5 14.3 1Q10.7 2.5 8.1 5.3Q5.5 8 4 11.8Q2.5 15.5 2.5 20Q2.5 24.5 4 28.2Q5.5 32 8.1 34.7Q10.7 37.5 14.3 39Q17.9 40.5 22.1 40.5Q26.5 40.5 29.4 39.4Q32.4 38.3 34.9 36.1V31.8Q33.4 33.5 31.5 34.8Q29.6 36.1 27.3 36.7Q24.9 37.3 22.1 37.3Q17.5 37.3 13.9 35.1Q10.2 32.9 8.1 29Q5.9 25.1 5.9 20ZM63 20Q63 15 65.1 11.1Q67.3 7.1 71 4.9Q74.7 2.6 79.5 2.6Q84.3 2.6 88.1 4.9Q91.8 7.1 93.9 11.1Q96.1 15 96.1 20Q96.1 25 93.9 28.9Q91.8 32.9 88.1 35.1Q84.3 37.4 79.5 37.4Q74.7 37.4 71 35.1Q67.3 32.9 65.1 28.9Q63 25 63 20ZM59.7 20Q59.7 24.4 61.1 28.1Q62.6 31.9 65.3 34.7Q68 37.4 71.6 39Q75.3 40.5 79.5 40.5Q83.8 40.5 87.5 39Q91.1 37.4 93.8 34.7Q96.5 31.9 97.9 28.1Q99.4 24.4 99.4 20Q99.4 15.6 97.9 11.9Q96.5 8.1 93.8 5.3Q91.1 2.6 87.5 1Q83.8 -0.5 79.5 -0.5Q75.3 -0.5 71.6 1Q68 2.6 65.3 5.3Q62.6 8.1 61.1 11.9Q59.7 15.6 59.7 20ZM129.3 8.3 143.3 35.4 157.4 8.3 160.8 40H163.9L159.3 -1.5L143.3 29.2L127.3 -1.5L122.7 40H125.8ZM189.5 0V40H192.6V0ZM191.3 3H198.9Q203.3 3 206 5.2Q208.7 7.5 208.7 11.8Q208.7 16.1 206 18.4Q203.3 20.7 198.9 20.7H191.3V23.7H198.9Q202.6 23.7 205.6 22.3Q208.5 20.9 210.2 18.2Q211.9 15.5 211.9 11.8Q211.9 8.1 210.2 5.5Q208.5 2.9 205.6 1.4Q202.6 0 198.9 0H191.3ZM240.5 26.6H261L259.9 23.6H241.5ZM250.6 5.7 258.5 24.8 258.8 25.5 264.7 40H268.3L250.6 -1.5L233 40H236.5L242.5 25.3L242.9 24.6ZM291.9 28.5 289.3 30.1Q290.3 32.9 292.1 35.3Q293.8 37.7 296.5 39.1Q299.1 40.5 302.6 40.5Q305 40.5 307.1 39.7Q309.3 39 310.8 37.5Q312.4 36.1 313.3 34.1Q314.2 32.1 314.2 29.6Q314.2 27 313.3 25.1Q312.3 23.1 310.9 21.8Q309.4 20.4 307.7 19.5Q305.9 18.6 304.2 17.9Q301 16.8 298.9 15.5Q296.7 14.2 295.6 12.6Q294.5 11 294.5 8.8Q294.5 6.1 296.4 4.3Q298.3 2.5 301.8 2.5Q304.4 2.5 306.2 3.5Q307.9 4.5 309.1 6Q310.3 7.5 310.9 9L313.7 7.5Q312.9 5.5 311.3 3.7Q309.8 1.9 307.5 0.7Q305.1 -0.5 301.9 -0.5Q298.9 -0.5 296.4 0.7Q293.9 1.9 292.6 4.1Q291.2 6.3 291.2 9.2Q291.2 11.8 292.2 13.6Q293.2 15.4 294.8 16.7Q296.4 18 298.3 18.9Q300.1 19.8 301.8 20.4Q304.1 21.3 306.2 22.4Q308.3 23.5 309.6 25.3Q310.9 27 310.9 29.9Q310.9 33.3 308.7 35.4Q306.5 37.5 302.6 37.5Q299.8 37.5 297.7 36.3Q295.7 35.1 294.3 33Q292.9 31 291.9 28.5Z';
const S2 = WORD.slice(WORD.indexOf('M291.9'));   // the final S is the same glyph, 47.9 units on

const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => (i.decode ? i.decode().then(() => ok(i), () => ok(i)) : ok(i)); i.onerror = () => no(new Error('Could not load ' + src)); i.src = src; });

export async function createDuel(canvas, opts = {}) {
  const o = { assets: './assets/', wordmark: true, maxPixelRatio: 2, ending: 'meet', ...opts };
  const MAXSPARKS = 2600, outSparks = makeOutroSparks(); let pl, B, WARP, sparks; const lists = {};
  const choose = kind => { o.ending = kind; pl = plan(kind); B = pl.B; WARP = warp(kind); sparks = lists[kind] ||= makeSparks(pl); };
  choose(o.ending);
  const url = typeof o.assets === 'string' ? n => o.assets + n + '.webp' : n => o.assets[n];
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!o.preserve });
  if (!gl) throw new Error('WebGL2 is not available');
  const hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const imgs = await Promise.all(['marble', 'veins', 'ignite'].map(n => load(url(n))));

  const shader = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const program = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, v)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f)); gl.bindAttribLocation(p, 0, 'a'); gl.bindAttribLocation(p, 1, 'i0'); gl.bindAttribLocation(p, 2, 'i1'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); } return { p, u }; };
  const P = { scene: program(VS, SCENE), spark: program(SPARK_VS, SPARK_FS), down: program(VS, DOWN), up: program(VS, UP), final: program(VS, FINAL) };

  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const inst = new Float32Array(MAXSPARKS * 7), ibuf = gl.createBuffer(), svao = gl.createVertexArray();
  gl.bindVertexArray(svao); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 0); gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 28, 16); gl.vertexAttribDivisor(2, 1);

  const texture = (src, w, h, wrap, mips, linear = true) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src); if (mips) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : linear ? gl.LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); if (mips && aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t; };
  const T = { marble: texture(imgs[0], 0, 0, gl.MIRRORED_REPEAT, true), veins: texture(imgs[1], 0, 0, gl.CLAMP_TO_EDGE, true), ignite: texture(imgs[2], 0, 0, gl.CLAMP_TO_EDGE, false) };
  { // brushed-metal streaks, and a noise tile: r = fine grain, g = soft clouds, b = dither
    const n = 512, r = rng(7), a = new Float32Array(n * n), b = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) a[i] = r() - 0.5;
    for (let y = 0; y < n; y++) { let s = 0; const w = 48; for (let x = 0; x < w; x++) s += a[y * n + x]; for (let x = 0; x < n; x++) { b.set([clamp(0.5 + s / Math.sqrt(w) * 0.58) * 255, 0, 0, 255], (y * n + x) * 4); s += a[y * n + (x + w) % n] - a[y * n + x]; } }
    T.brush = texture(b, n, n, gl.REPEAT, true);
    const m = 256, c = new Uint8Array(m * m * 4), oct = [4, 8, 16, 32].map(k => { const g = Array.from({ length: k * k }, r); return (x, y) => { const X = x * k / m, Y = y * k / m, i = X | 0, j = Y | 0, f = X - i, q = Y - j, F = f * f * (3 - 2 * f), Q = q * q * (3 - 2 * q), at = (i, j) => g[(j % k) * k + i % k]; return mix(mix(at(i, j), at(i + 1, j), F), mix(at(i, j + 1), at(i + 1, j + 1), F), Q); }; });
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) c.set([r() * 255, (oct[0](x, y) * 0.5 + oct[1](x, y) * 0.27 + oct[2](x, y) * 0.15 + oct[3](x, y) * 0.08) * 255, r() * 255, 255], (y * m + x) * 4);
    T.noise = texture(c, m, m, gl.REPEAT, true);
  }
  T.word = gl.createTexture();

  let W = 0, H = 0, scale = 1, target, chain = [], cam = [CX, 548, 1, 1], quality = 1, dead = false, withOutro = !!o.outro;
  const makeTarget = (w, h) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
  const drop = x => { if (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); } };
  function resize() {
    const dpr = Math.min(o.maxPixelRatio, self.devicePixelRatio || 1) * quality, w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (w === W && h === H) return; W = canvas.width = w; H = canvas.height = h;
    scale = Math.min(H / 1000, W / 716);                                   // the ring always fits, from phones to wide screens
    drop(target); chain.forEach(drop); target = makeTarget(W, H); chain = []; let a = W, b = H; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); chain.push(makeTarget(a, b)); }
    const cw = Math.min(2048, Math.ceil(300 * scale * 1.05)), c = document.createElement('canvas'); c.width = cw; c.height = Math.ceil(cw * 46 / 369); const x = c.getContext('2d'); x.scale(cw / 369, cw / 369); x.translate(2, 3); x.fillStyle = '#fff'; x.fill(new Path2D(WORD)); x.translate(47.9, 0); x.fill(new Path2D(S2));
    gl.bindTexture(gl.TEXTURE_2D, T.word); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  const bind = (unit, tex, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); };

  const bl = [new Float32Array(52), new Float32Array(52)], br = [new Float32Array(26), new Float32Array(26)], box = [new Float32Array(4), new Float32Array(4)];
  const lights = new Float32Array(16), lcol = new Float32Array([1, .72, .40, 1, .60, .27, 1, .62, .28, 1, .40, .11]), hot = new Float32Array(8);

  function draw(clock, short) {
    resize(); const base = durationOf(o.ending, short), real = Math.min(clock, base), ox = (clock - base - holdOf(short)) * paceOf(short), out = withOutro && ox > 0;
    const SHORT_LEN = pl.short, blades = pl.blades, at0 = short ? s => s : WARP.at, t = Math.min(at0(real), short ? SHORT_LEN : B.end + 0.6), end = short ? SHORT_LEN : B.end;
    // shutter: the blur a film camera would give at this speed, shorter in slow motion
    const dt = out ? paceOf(short) / 58 : Math.max(1e-4, at0(real) - at0(real - 1 / 58)); let move = 0;
    for (let j = 0; j < 2; j++) box[j].set([1e9, 1e9, -1e9, -1e9]);
    for (let i = 0; i <= 12; i++) { const q = out ? outBlades(Math.max(0, ox - dt * (1 - i / 6) * 0.5)) : blades(clamp(t - dt * (1 - i / 6) * 0.5, 0, end + 1), short); for (let j = 0; j < 2; j++) {
      const [x, y, a, r] = q[j], s = Math.sin(a * RAD), c = Math.cos(a * RAD), m = j ? 1 : -1; bl[j].set([x, y, s, c], i * 4); br[j].set([Math.cos(r * RAD), Math.sin(r * RAD)], i * 2);
      for (const [px, py] of [[0, -92], [0, 46], [m * 21, 14]]) { const wx = x + K * (px * c - py * s), wy = y + K * (px * s + py * c), b = box[j]; b[0] = Math.min(b[0], wx); b[1] = Math.min(b[1], wy); b[2] = Math.max(b[2], wx); b[3] = Math.max(b[3], wy); }
      if (i === 12) { const d = bl[j]; move = Math.max(move, Math.hypot(d[48] - d[0], d[49] - d[1]) + Math.abs(d[50] - d[2]) * 300 + Math.abs(d[51] - d[3]) * 300); } } }

    // camera: starts closer and lower, eases back as the needle finds north; each hit nudges it
    const pull = short ? 1 : smoother(t, 0.2, pl.pull), kick = short ? 0 : [[B.s1, 2.2, 1], [B.s2, 2, -1], [B.s2b, 3.2, 1], [B.s3, 9, 1], ...(B.meet ? [[B.lock, 6, -1], [B.meet, 1.6, 1]] : [])].reduce((s, [h, a, d]) => { const x = t - h; return x > 0 ? s + d * a * Math.exp(-x / 0.075) * Math.sin(x * 62) : s; }, 0);
    const tall = H / W > 1.05, z = scale * mix(tall ? 1.0 : 1.13, 1, pull);
    cam[0] = CX + kick * 0.8; cam[1] = mix(612, 548, pull) + kick; cam[2] = 1 / z; cam[3] = z;

    // lights
    const flash = (h, a) => { const x = t - h; return x < 0 ? 0 : a * (Math.exp(-x / 0.030) + 0.34 * Math.exp(-x / 0.17)); };
    lights.fill(0); let vein = 0, vf = 1, rl = 0, rr = 0, rh = 0, smoke = 0, word = 0, glint = -999, lamp = 1; hot.fill(0);
    if (short) { rl = rr = 9; glint = mix(66, -120, smooth(t, SHORT_LEN - 0.46, SHORT_LEN)); word = smooth(real, SHORT_LEN - 0.55, SHORT_LEN + 0.1); if (t >= SHORT_LEN) glint = -999; }
    else {
      lamp = mix(0.0, 0.80, smooth(t, -0.05, 0.75)) + 0.20 * smooth(t, B.lock, B.end - 0.3);
      const g = clamp((t - B.s3) / (B.lock - B.s3)), sc = pl.contact(Math.min(t, B.lock));
      const f = t < B.s2 ? [C1, flash(B.s1, 5)] : t < B.s2b ? [C2, flash(B.s2, 5)] : t < B.s3 ? [C2B, flash(B.s2b, 8)] : B.meet && t >= B.lock ? [C3, flash(B.lock, 17)] : [C3, flash(B.s3, 26)];
      lights.set([f[0][0], f[0][1], 46, f[1]], 0);
      if (t > B.s3 && t < B.lock + 0.25) { const [q] = blades(Math.min(t, B.lock)), u = dir(q[2]), fl = 0.72 + 0.28 * Math.sin(t * 211) * Math.sin(t * 87 + 1); lights.set([q[0] + sc * K * u[0], q[1] + sc * K * u[1], 34, 5.2 * smooth(g, 0.02, 0.2) * (1 - smooth(t, B.lock - 0.03, B.lock + 0.12)) * fl], 4); }
      if (t > B.s3 && t < B.lock + 1.2) { const cool = Math.exp(-Math.max(0, t - B.lock) / (B.meet ? 0.24 : 0.13)), late = 0.66 * Math.exp(-Math.max(0, t - B.lock) / 0.34) * smooth(t, B.lock, B.lock + 0.1), on = smooth(g, 0, 0.12); hot.set([sc, 16, Math.max(0.86 * on * cool, late), 1.02 * cool, sc, 16, Math.max(0.82 * on * cool, late), 0.98 * cool], 0); }
      if (t > B.s1 && t < B.back + 0.1) { const c = 0.95 * Math.exp(-(t - B.s1) / 0.10); hot.set([54, 1, 0, c, 54, 1, 0, c * 0.9], 0); }
      if (t > B.s2 && t < B.s2b) { const c = 0.95 * Math.exp(-(t - B.s2) / 0.10); hot.set([47, 1, 0, c, 47, 1, 0, c * 0.9], 0); }
      if (t > B.s2b && t < B.apex + 0.1) { const c = 1.0 * Math.exp(-(t - B.s2b) / 0.12); hot.set([50, 1, 0, c, 50, 1, 0, c * 0.9], 0); }
      vein = t - B.s3 - 0.012; vf = 1 - 0.94 * smooth(t, pl.veinOut, B.end - 0.1); if (t > B.end) vf *= 1 - smooth(t, B.end, B.end + 0.28);
      [rl, rr] = pl.ring(t); const CLOSE = pl.close;
      rh = 1 - smooth(t, CLOSE - 0.05, CLOSE + 0.55);
      const head = (a, side) => { const w = (210 + side * a / RAD); const u = dir(w); return [CX + 69 * K * u[0], CY + 69 * K * u[1]]; };
      if (rl > 0 && t < CLOSE + 0.4) { const fd = smooth(t, B.lock - 0.1, B.lock + 0.2), a = head(Math.min(rl, 2.9), 1), b = head(Math.min(rr, 2.9), -1); lights.set([a[0], a[1], 26, 0.9 * fd * (1 - smooth(t, CLOSE - 0.35, CLOSE + 0.1))], 8); lights.set([b[0], b[1], 26, 0.9 * fd * (1 - smooth(t, CLOSE - 0.02, CLOSE + 0.3))], 12); }
      if (B.meet && t > B.meet - 0.02) { const n = dir(390); lights.set([CX + 60 * K * n[0], CY + 60 * K * n[1], 40, flash(B.meet, 5.5) + 1.1 * Math.exp(-Math.max(0, t - B.meet) / 0.4)], 0); }
      smoke = t > B.s3 ? 0.30 * smooth(t, B.s3, B.s3 + 0.22) * Math.exp(-(t - B.s3) / 0.85) : 0;
      const gt = (t - (B.end - 0.50)) / 0.46; if (gt > 0 && gt < 1) glint = mix(66, -118, gt * gt * (3 - 2 * gt)); word = clamp((real - WARP.inv(B.end - 0.72)) / 0.86);
    }

    // outro: how far the cut has run, how hot it is, how far the halves have slid
    const cut = [0, 0, 0, 0], split = [0, 0];
    if (out) {
      const p = travel(ox), warm = smooth(ox, 0, 0.24), far = 0.5 * (W * 0.866 + H * 0.5) * cam[2] + 90, g = opening(ox);
      cut[0] = Math.max(300 * warm, ox > OUT.shoot ? p + 92 * K : 0); cut[1] = Math.max(150 * warm, ox > OUT.shoot ? p + 46 * K : 0);
      cut[2] = warm * mix(0.48, 0.70, smooth(ox, OUT.shoot - 0.02, OUT.shoot + 0.2)) * (1 - 0.72 * smooth(ox, OUT.open, OUT.end - 0.25)); cut[3] = 1;
      split[0] = far * g; split[1] = far * 0.34 * g; lights.fill(0);
      const fl = smooth(ox, OUT.shoot - 0.03, OUT.shoot + 0.06) * (1 - smooth(ox, OUT.open, OUT.cut)), a = p + 80 * K, b = p + 40 * K;
      lights.set([CX, CY, 40, 0.9 * warm * (1 - smooth(ox, OUT.open, OUT.open + 0.4)), CX + AX[0] * a, CY + AX[1] * a, 46, 3.4 * fl, CX - AX[0] * b, CY - AX[1] * b, 46, 3.4 * fl], 0);
    }
    gl.disable(gl.BLEND); gl.bindVertexArray(vao); gl.bindFramebuffer(gl.FRAMEBUFFER, target.f); gl.viewport(0, 0, W, H);
    let { p, u } = P.scene; gl.useProgram(p);
    [['tMarble', T.marble], ['tVeins', T.veins], ['tIgnite', T.ignite], ['tBrush', T.brush], ['tNoise', T.noise], ['tWord', T.word]].forEach(([n, x], i) => bind(i, x, u[n]));
    gl.uniform2f(u.uRes, W, H); gl.uniform4fv(u.uCam, cam);
    const f1 = { uLamp: lamp, uVeinT: vein, uVeinFade: vf, uLift: out ? 0.45 * smooth(ox, 0, 0.3) : pl.lift(t, short), uFoe: pl.foe(t, short), uGlint: glint, uWord: o.wordmark ? word : 0, uSmoke: smoke, uTime: Math.max(0, t - B.s3), uRingL: rl, uRingR: rr, uRingHeat: rh }; for (const k in f1) gl.uniform1f(u[k], f1[k]);
    gl.uniform4fv(u.uCut, cut); gl.uniform2fv(u.uSplit, split); gl.uniform4fv(u.uLights, lights); gl.uniform3fv(u.uLightCol, lcol); gl.uniform4fv(u.uL, bl[0]); gl.uniform4fv(u.uD, bl[1]); gl.uniform2fv(u.uLr, br[0]); gl.uniform2fv(u.uDr, br[1]); gl.uniform4fv(u.uLbox, box[0]); gl.uniform4fv(u.uDbox, box[1]); gl.uniform4fv(u.uHot, hot);
    gl.uniform1i(u.uN, move * z > 1.2 ? 12 : 1); gl.uniform4f(u.uWordBox, CX - 151.6, 868, 303.2, 303.2 * 46 / 369);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    let n = 0; if (out || !short) for (const s of out ? outSparks : sparks) { const a = (out ? ox : t) - s.t0; if (a < 0) break; if (a > s.life) continue;
      const sh = Math.min(a, Math.max(dt, 0.004) * mix(2.1, 1.1, smooth(a / s.life, 0.05, 0.5))), q = SPARKAT(s, a), r = SPARKAT(s, a - sh), x = a / s.life, tp = s.temp * (1 - 0.62 * x ** 1.3) * (0.93 + 0.07 * Math.sin(a * 140 + s.ph)) * (1 - smooth(x, 0.86, 1)) * (out ? 1 - smooth(ox, OUT.end - 0.30, OUT.end) : 1);
      inst.set([r[0], r[1], q[0], q[1], s.size * (1 - 0.35 * x), tp, 0], n++ * 7); }
    if (n) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); ({ p, u } = P.spark); gl.useProgram(p); gl.bindVertexArray(svao); gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, n * 7); gl.uniform2f(u.uRes, W, H); gl.uniform4fv(u.uCam, cam); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.disable(gl.BLEND); gl.bindVertexArray(vao); }

    ({ p, u } = P.down); gl.useProgram(p); let src = target;
    chain.forEach((c, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, c.f); gl.viewport(0, 0, c.w, c.h); bind(0, src.t, u.t); gl.uniform2f(u.px, 1 / src.w, 1 / src.h); gl.uniform1f(u.first, i ? 0 : 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); src = c; });
    ({ p, u } = P.up); gl.useProgram(p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = chain.length - 1; i > 0; i--) { const a = chain[i], b = chain[i - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h); bind(0, a.t, u.t); gl.uniform2f(u.px, 1 / a.w, 1 / a.h); gl.uniform1f(u.g, 0.82); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); ({ p, u } = P.final); gl.useProgram(p); bind(0, target.t, u.t); bind(1, chain[0].t, u.b); bind(2, T.noise, u.n); gl.uniform1f(u.bloom, hdr ? 0.30 : 0.5); gl.uniform1f(u.fade, short ? 1 : smooth(real, 0, 0.22)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (dead) return; dead = true; cancelAnimationFrame(raf); const f = done; done = null; f?.(); });

  /* ---- playback ---- */
  let raf = 0, now = 0, reveal = null, short = false, rate = 1, done = null, playing = false;
  const length = () => durationOf(o.ending, short) + (withOutro ? holdOf(short) + OUT.end / paceOf(short) : 0), openAt = () => length() - (OUT.end - OUT.open) / paceOf(short);
  const stop = () => { cancelAnimationFrame(raf); playing = false; };
  function run() {
    let last = 0, slow = 0, n = 0; playing = true;
    const tick = ms => {
      if (dead || !playing) return; const d = last ? Math.min(0.05, (ms - last) / 1000) : 0; last = ms; now += d * rate;
      if (d && now < beatAt('s1', o.ending)) { n++; if (d > 0.024) slow++; if (n === 12) { if (slow > 6 && quality > 0.55) quality *= 0.72; n = slow = 0; } }   // slower machines: lower the resolution before the fight, never during it
      if (withOutro && reveal && now >= openAt() - 0.12) { const f = reveal; reveal = null; f(); }
      if (now >= length()) { now = length(); draw(now, short); playing = false; o.onFrame?.(now); const f = done; done = null; f?.(); return; }
      draw(now, short); o.onFrame?.(now); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  const redraw = () => { if (!playing && !dead) draw(now, short); }, ro = new ResizeObserver(redraw); ro.observe(canvas);
  return {
    get time() { return now; }, get duration() { return length(); }, get playing() { return playing; },
    set rate(r) { rate = r; }, get rate() { return rate; },
    play({ variant = 'full', from = 0, onReveal, onDone } = {}) { stop(); reveal = onReveal || null; short = variant === 'short'; now = from; done = onDone || null; run(); },
    pause: stop, resume() { if (!playing && now < length()) run(); },
    seek(s, variant) { stop(); if (variant) short = variant === 'short'; now = clamp(s, 0, length()); draw(now, short); o.onFrame?.(now); },
    still() { stop(); short = false; now = durationOf(o.ending); draw(now, false); },
    get outro() { return withOutro; }, set outro(v) { withOutro = !!v; }, get outroStart() { return durationOf(o.ending, short) + holdOf(short); },
    // leave now: cut the screen from wherever the logo is resting
    leave({ onReveal, onDone } = {}) { stop(); withOutro = true; reveal = onReveal || null; done = onDone || null; now = durationOf(o.ending, short) + holdOf(short); run(); },
    get ending() { return o.ending; }, set ending(kind) { choose(kind); redraw(); },
    skip() { stop(); now = length(); draw(now, short); const v = reveal; reveal = null; v?.(); const f = done; done = null; f?.(); },
    destroy() { dead = true; stop(); done = null; ro.disconnect(); drop(target); chain.forEach(drop); Object.values(T).forEach(t => gl.deleteTexture(t)); Object.values(P).forEach(x => gl.deleteProgram(x.p)); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
const SPARKAT = at;
