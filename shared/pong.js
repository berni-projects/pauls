// PinPaung: medidas, trayectorias de la pelota y juicio del golpe (estilo Wii: manda el momento del golpe).
// Lo comparten la sala (que decide) y el cliente (que dibuja la misma pelota).

export const PP = {
  halfW: 1.1, halfL: 1.9, top: 0.8, // mesa
  standZ: 2.6, // dónde se planta cada Paul
  hitZ: 2.15, // plano en el que se golpea
  hitY: 1.08,
  limitX: 1.7,
  speed: 3.2, turbo: 6.2, // m/s
  turboSeconds: 1.2, turboCost: 0.5,
  reach: 0.78,
  early: -0.24, late: 0.2, // ventana del golpe (s respecto a la llegada)
  outEarly: -0.19, outLate: 0.15, // en los bordes la pelota se va fuera
  perfect: 0.045,
  flight: 1.2,
  swingCooldown: 0.35,
};

// El jugador 0 juega en +Z y el 1 en -Z. `side` convierte izquierda/derecha propias en X del mundo.
export const sideOf = (seat) => (seat === 0 ? 1 : -1);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const point = (t, x, y, z, h = 0) => ({ t, x, y, z, h });

// Posición en el instante `at` (ms). Entre dos puntos hay un arco de altura `h`.
export function ballAt(shot, at) {
  const p = shot.points;
  const first = p[0];
  const last = p[p.length - 1];
  if (at <= first.t) return { x: first.x, y: first.y, z: first.z };
  if (at >= last.t) {
    // Pasado el final sigue su camino y cae.
    const a = p[p.length - 2];
    const span = (last.t - a.t) / 1000 || 0.001;
    const dt = Math.min(2, (at - last.t) / 1000);
    return {
      x: last.x + ((last.x - a.x) / span) * dt,
      y: Math.max(-6, last.y + ((last.y - a.y - 4 * last.h) / span) * dt - 4.9 * dt * dt),
      z: last.z + ((last.z - a.z) / span) * dt,
    };
  }
  let i = 1;
  while (p[i].t < at) i++;
  const a = p[i - 1];
  const b = p[i];
  const u = (at - a.t) / (b.t - a.t || 1);
  const whole = (at - first.t) / (last.t - first.t || 1);
  return {
    x: lerp(a.x, b.x, u) + (shot.curve || 0) * Math.sin(Math.PI * whole),
    y: lerp(a.y, b.y, u) + b.h * 4 * u * (1 - u),
    z: lerp(a.z, b.z, u),
  };
}

export const arrival = (shot) => shot.points[shot.points.length - 1].t;

// Botes sobre la mesa (para el sonido y la marca).
export const bounces = (shot) => shot.points.filter((p) => p.y === PP.top);

// Dónde cae en el campo contrario y por dónde llega, según hacia dónde se apunte (-1..1, del que golpea).
function landing(seat, from, aim) {
  const s = sideOf(seat);
  const bx = s * aim * 0.82;
  const bz = -s * 1.15;
  const after = (PP.hitZ - 1.15) / (Math.abs(from.z) + 1.15);
  return { bx, bz, ax: clamp(bx + (bx - from.x) * after, -1.45, 1.45), az: -s * PP.hitZ };
}

// El saque: lanza la pelota, la golpea, bota en su campo y luego en el rival.
export function serveShot(seat, x, held, at) {
  const s = sideOf(seat);
  const from = { x: clamp(x + s * 0.3, -1.2, 1.2), y: 1.15, z: s * PP.hitZ };
  const aim = clamp(held * 0.75, -1, 1);
  const bx = s * aim * 0.75;
  const bz = -s * 1.15;
  const own = { x: lerp(from.x, bx, 0.25), z: s * 0.85 };
  return {
    seat,
    serve: true,
    curve: 0,
    points: [
      point(at, from.x, from.y, from.z),
      point(at + 620, from.x, from.y, from.z, 0.9),
      point(at + 900, own.x, PP.top, own.z, 0.08),
      point(at + 1420, bx, PP.top, bz, 0.42),
      point(at + 1800, clamp(bx + (bx - own.x) * 0.45, -1.45, 1.45), PP.hitY, -s * PP.hitZ, 0.14),
    ],
  };
}

// ¿Qué pasa con un golpe? `offset`: segundos respecto a la llegada; `dx`: distancia lateral a la pelota.
// Cuanto más larga la jugada, menos margen antes de que la pelota se vaya fuera.
export function judge(offset, dx, rally = 0) {
  const margin = Math.max(0.55, 1 - Math.max(0, rally - 6) * 0.025);
  if (offset < PP.early || offset > PP.late || Math.abs(dx) > PP.reach) return null;
  return {
    perfect: Math.abs(offset) <= PP.perfect,
    out: offset < PP.outEarly * margin || offset > PP.outLate * margin,
    timing: offset < -PP.perfect ? 'pronto' : offset > PP.perfect ? 'tarde' : 'justo',
  };
}

// La devolución. Pronto cruza a la izquierda, tarde a la derecha; A/D añade dirección y efecto.
export function returnShot(seat, from, offset, held, at, { rally = 0, smash = false, perfect = false, out = false } = {}) {
  const s = sideOf(seat);
  let time = PP.flight / Math.min(1.7, 1 + rally * 0.045);
  if (perfect) time *= 0.86;
  if (smash) time *= 0.68;
  if (out) {
    const way = offset < 0 ? -1 : 1;
    return {
      seat,
      out: true,
      curve: 0,
      points: [point(at, from.x, from.y, from.z), point(at + time * 800, s * way * 2.3, 0.6, -s * 1.5, 0.6)],
    };
  }
  const aim = clamp((offset / 0.13) * 0.62 + held * 0.45, -1, 1);
  const { bx, bz, ax, az } = landing(seat, from, aim);
  return {
    seat,
    smash,
    perfect,
    curve: s * held * (smash ? 0.18 : 0.34),
    points: [
      point(at, from.x, from.y, from.z),
      point(at + time * 660, bx, PP.top, bz, smash ? 0.1 : 0.46),
      point(at + time * 1000, ax, PP.hitY, az, smash ? 0.06 : 0.16),
    ],
  };
}

// Marcador: a `target` puntos con dos de ventaja; el saque cambia cada dos (cada uno en el empate final).
export function matchWinner(score, target) {
  const [a, b] = score;
  if (Math.max(a, b) < target || Math.abs(a - b) < 2) return null;
  return a > b ? 0 : 1;
}

export function servingSeat(score, target, first = 0) {
  const total = score[0] + score[1];
  const deuce = Math.min(...score) >= target - 1;
  const turn = deuce ? total : Math.floor(total / 2);
  return (turn + first) % 2;
}
