// Pistas de kartings: una línea central cerrada en 3D (con rampas, huecos, peraltes y rizos) muestreada metro a metro.
import { arc, EXTRA_TRACKS } from './karttracks.js';

// Cada punto de control es [x, y, z, opciones] y las opciones valen para el tramo que EMPIEZA en él:
//   gap (no hay suelo), wall (barandillas), boost (placa de turbo), w (semiancho), bank (peralte en grados), up (normal).

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix = (a, b, t) => add(a, mul(sub(b, a), t));

// Rizo vertical avanzando hacia -Z; se desplaza `shift` metros en X para que entrada y salida no se pisen.
function loop(x, y, z, r, shift) {
  return Array.from({ length: 13 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return [x + shift * (i / 12), y + r * (1 - Math.cos(a)), z - r * Math.sin(a), { up: [0, Math.cos(a), Math.sin(a)], w: 4, wall: true, loop: true }];
  });
}

const DEFINITIONS = {
  islas: {
    name: 'Islas voladoras',
    note: 'Saltos entre islas y curvas peraltadas.',
    theme: { road: '#4a4f6a', edge: '#ffd43b', under: '#7b5a48', sky: 0 },
    points: () => [
      [0, 0, -6, { wall: true }], [0, 0, -20, { boost: true, wall: true }], [0, 0, -50, {}], [0, 1.2, -68, {}], [0, 4.6, -84, { gap: true }],
      [0, 2.6, -104, {}], [0, 0.6, -128, {}], [0, 0, -152, {}],
      ...arc(35, -185, 35, 180, 270, 0, 0, { bank: -22 }),
      [48, 0, -220, {}], [60, 2.2, -220, {}], [72, 0, -220, {}],
      ...arc(85, -185, 35, 270, 360, 0, 2, { bank: -22 }),
      [120, 4, -160, { boost: true }], [120, 8, -135, {}], [120, 11, -112, {}], [120, 14.5, -94, { gap: true }],
      [120, 8, -66, {}], [120, 4, -45, {}], [120, 1, -20, {}], [120, 0, 5, {}],
      ...arc(85, 5, 35, 0, 90, 0, 0, { bank: -24 }),
      [60, 0, 40, { w: 3.2 }],
      ...arc(35, 5, 35, 90, 180, 0, 0, { bank: -24 }),
    ],
  },
  rizo: {
    name: 'El rizo mortal',
    note: 'Un rizo vertical completo, un salto y una chicane estrecha.',
    theme: { road: '#3d3358', edge: '#2fc6d6', under: '#4c3a7a', sky: 5 },
    points: () => [
      [0, 0, 24, { wall: true }], [0, 0, 10, { boost: true, wall: true }], [0, 0, -12, { boost: true, wall: true }], [0, 0, -34, { wall: true }],
      ...loop(0, 0, -52, 8, 9),
      [9, 0, -72, {}], [6, 0, -95, {}], [0, 0, -125, {}], [0, 0, -150, {}],
      ...arc(35, -175, 35, 180, 270, 0, 4, { bank: -38 }),
      [55, 5, -210, { boost: true }], [75, 6.5, -210, {}], [92, 9, -210, { gap: true }], [112, 6.5, -210, {}], [132, 5, -210, {}],
      ...arc(140, -170, 40, 270, 360, 5, 8, { bank: -45 }),
      [180, 9, -140, {}], [180, 7, -110, { w: 4.4 }], [173, 5, -86, { w: 4.4 }], [180, 3, -60, { w: 4.4 }], [180, 1, -30, {}], [180, 0, 5, {}],
      ...arc(140, 25, 40, 0, 90, 0, 0, { bank: -36 }),
      [100, 0, 65, { boost: true }], [86, 1.4, 65, {}], [73, 3.2, 65, { gap: true }], [57, 1.8, 65, {}], [42, 1.2, 65, {}],
      ...arc(30, 35, 30, 90, 180, 1, 0, { bank: -26 }),
    ],
  },
  caida: {
    name: 'La gran caída',
    note: 'Subida larga y tres saltos hacia abajo.',
    theme: { road: '#5a4038', edge: '#ff6a2a', under: '#2a1d2c', sky: 4 },
    points: () => [
      [0, 0, 20, { wall: true }], [0, 1, -20, { wall: true }], [0, 6, -60, { boost: true }], [0, 13, -100, {}], [0, 20, -140, {}], [0, 25, -180, {}],
      ...arc(30, -200, 30, 180, 270, 27, 30, { bank: -30 }),
      ...arc(60, -200, 30, 270, 360, 31, 32, { bank: -30 }),
      [90, 32, -175, { boost: true }], [90, 32.5, -155, {}], [90, 35, -138, { gap: true }],
      [90, 24, -106, {}], [90, 20, -80, {}], [90, 20, -62, {}], [90, 22, -48, { gap: true }],
      [90, 14, -25, {}], [90, 10, 2, {}], [90, 10, 18, {}], [90, 12, 32, { gap: true }],
      [90, 4, 56, {}], [90, 0, 84, {}], [90, 0, 104, {}],
      ...arc(60, 120, 30, 0, 90, 0, 0, { bank: -28 }),
      ...arc(30, 120, 30, 90, 180, 0, 0, { bank: -28 }),
      [0, 0, 90, {}], [0, 0, 55, {}],
    ],
  },
  ...EXTRA_TRACKS,
};

export const TRACK_NOTES = Object.fromEntries(Object.entries(DEFINITIONS).map(([id, t]) => [id, t.note]));
export const TRACKS = Object.fromEntries(Object.entries(DEFINITIONS).map(([id, t]) => [id, t.name]));

const cache = new Map();

export function buildTrack(id) {
  const key = Object.hasOwn(DEFINITIONS, id) ? id : 'islas';
  if (cache.has(key)) return cache.get(key);
  const def = DEFINITIONS[key];
  // Los puntos repetidos (donde se juntan dos curvas) se funden.
  const points = def.points().filter((p, i, list) => i === 0 || Math.hypot(p[0] - list[i - 1][0], p[1] - list[i - 1][1], p[2] - list[i - 1][2]) > 1);
  const count = points.length;
  const at = (i) => points[((i % count) + count) % count];
  const pos = (i) => at(i).slice(0, 3);

  // Tangente de cada punto. Junto a un hueco se mira solo hacia el lado con suelo: así el labio de la rampa lanza.
  const tangent = (i, segment) => {
    const before = at(i - 1)[3].gap;
    const here = at(i)[3].gap;
    let dir;
    if (here && !before) dir = sub(pos(i), pos(i - 1));
    else if (before && !here) dir = sub(pos(i + 1), pos(i));
    else dir = mul(sub(pos(i + 1), pos(i - 1)), 0.5);
    const chord = Math.hypot(...sub(pos(segment + 1), pos(segment)));
    return mul(norm(dir), chord);
  };

  const samples = [];
  for (let i = 0; i < count; i++) {
    const p0 = pos(i);
    const p1 = pos(i + 1);
    const m0 = tangent(i, i);
    const m1 = tangent(i + 1, i);
    const a = at(i)[3];
    const b = at(i + 1)[3];
    const steps = Math.max(1, Math.round(Math.hypot(...sub(p1, p0))));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const p = add(add(mul(p0, 2 * t3 - 3 * t2 + 1), mul(m0, t3 - 2 * t2 + t)), add(mul(p1, -2 * t3 + 3 * t2), mul(m1, t3 - t2)));
      const up = mix(a.up ?? [0, 1, 0], b.up ?? [0, 1, 0], t);
      samples.push({
        p,
        up,
        bank: ((a.bank ?? 0) + ((b.bank ?? 0) - (a.bank ?? 0)) * t) * (Math.PI / 180),
        w: (a.w ?? def.w ?? 5.5) + ((b.w ?? def.w ?? 5.5) - (a.w ?? def.w ?? 5.5)) * t,
        gap: !!a.gap,
        wall: !!(a.wall ?? def.wall),
        boost: !!a.boost && t < 0.4,
        loop: !!a.loop,
      });
    }
  }

  const n = samples.length;
  let length = 0;
  for (let i = 0; i < n; i++) {
    const s = samples[i];
    const next = samples[(i + 1) % n];
    const prev = samples[(i - 1 + n) % n];
    s.t = norm(sub(next.p, prev.p));
    let up = norm(sub(s.up, mul(s.t, dot(s.up, s.t))));
    let right = norm(cross(s.t, up));
    // Peralte positivo: inclina el suelo hacia la izquierda.
    const c = Math.cos(s.bank);
    const k = Math.sin(s.bank);
    up = norm(sub(mul(up, c), mul(right, k)));
    right = norm(cross(s.t, up));
    s.n = up;
    s.r = right;
    s.s = length;
    length += Math.hypot(...sub(next.p, s.p));
  }

  const track = { id: key, name: def.name, theme: def.theme, grip: def.grip ?? 1, gravity: def.gravity ?? 9.81, samples, length, minY: Math.min(...samples.map((s) => s.p[1])) };
  track.gates = makeGates(track);
  cache.set(key, track);
  return track;
}

// Controles de paso cada ~80 m, siempre donde se pueda reaparecer con carrerilla.
function makeGates(track) {
  const { samples } = track;
  const n = samples.length;
  const safe = (i) => {
    for (let k = -4; k < 46; k++) {
      const s = samples[(i + k + n) % n];
      if (s.gap || s.loop) return false;
    }
    return true;
  };
  const total = Math.round(n / 80);
  const gates = [];
  for (let g = 0; g < total; g++) {
    let i = Math.round((g * n) / total) + 2;
    for (let tries = 0; tries < 90 && !safe(i); tries++) i = (i - 1 + n) % n;
    if (!gates.includes(i)) gates.push(i);
  }
  return gates.sort((a, b) => a - b);
}

// Muestra más cercana a un punto. Con `hint` solo busca alrededor: así un cruce o un rizo no confunden.
export function nearest(track, x, y, z, hint = -1) {
  const { samples } = track;
  const n = samples.length;
  let best = 0;
  let bestD = Infinity;
  const test = (i) => {
    const p = samples[i].p;
    const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  };
  if (hint >= 0) for (let k = -22; k <= 22; k++) test((hint + k + n) % n);
  else for (let i = 0; i < n; i++) test(i);
  return best;
}

// Sistema de referencia de la pista bajo un punto, interpolado entre dos muestras.
export function probe(track, x, y, z, hint, out = {}) {
  const { samples } = track;
  const n = samples.length;
  const i = nearest(track, x, y, z, hint);
  const a = samples[i];
  let along = (x - a.p[0]) * a.t[0] + (y - a.p[1]) * a.t[1] + (z - a.p[2]) * a.t[2];
  const b = samples[(i + (along >= 0 ? 1 : n - 1)) % n];
  const span = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]) || 1;
  const k = Math.min(1, Math.abs(along) / span);
  const lerp = (u, v) => [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k, u[2] + (v[2] - u[2]) * k];
  const c = lerp(a.p, b.p);
  const up = norm(lerp(a.n, b.n));
  const right = norm(lerp(a.r, b.r));
  const dx = x - c[0];
  const dy = y - c[1];
  const dz = z - c[2];
  along = dx * a.t[0] + dy * a.t[1] + dz * a.t[2];
  out.i = i;
  out.n = up;
  out.r = right;
  out.t = a.t;
  out.d = dx * up[0] + dy * up[1] + dz * up[2];
  out.lat = dx * right[0] + dy * right[1] + dz * right[2];
  out.w = a.w + (b.w - a.w) * k;
  // Justo en el borde de un hueco manda la muestra sobre la que se está.
  out.gap = a.gap && (b.gap || along >= 0);
  out.wall = a.wall;
  out.boost = a.boost;
  return out;
}
