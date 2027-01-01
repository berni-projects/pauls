// Generador determinista del circuito: misma semilla y nivel => mismo recorrido en todos.
import { generateFreefall } from './freefall.js';

export const SECTIONS = ['Pradera', 'Bosque de Caramelo', 'Cumbres Heladas', 'Atardecer', 'Volcán Celeste', 'Reino Estelar', 'La Meta'];

const LAYOUTS = {
  mixto: { count: 72, every: 12, dives: [17, 41, 65] },
  parkour: { count: 84, every: 12, dives: [] },
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function generateCourse(seed, level = 'mixto') {
  if (level === 'caida') return generateFreefall(seed, rng(seed));
  const layout = LAYOUTS[level] || LAYOUTS.mixto;
  const count = layout.count;
  const rand = rng(seed);
  const range = (a, b) => a + rand() * (b - a);
  const platforms = [];
  const checkpoints = [0];
  const hazards = [];

  let heading = 0;
  // Borde de salida de la plataforma anterior y altura de referencia del tramo.
  let edge = { x: 0, y: 0, z: -7 };
  let base = 0;
  let prevType = 'start';

  platforms.push({ i: 0, type: 'start', x: 0, y: 0, z: 0, w: 16, l: 14, h: 2.2, yaw: 0, section: 0 });

  for (let i = 1; i < count; i++) {
    const d = i / (count - 1);
    const section = Math.min(5, Math.floor(((i - 1) / (count - 2)) * 6));
    const isFinish = i === count - 1;
    const isDive = layout.dives.includes(i);
    const isLanding = prevType === 'dive';
    const isCheckpoint = !isFinish && !isDive && (isLanding || (layout.every > 0 && i % layout.every === 0));

    let type = 'normal';
    if (isFinish) type = 'finish';
    else if (isDive) type = 'dive';
    else if (isCheckpoint) type = 'checkpoint';
    else if (i > 3 && !['bounce', 'boost'].includes(prevType) && !layout.dives.includes(i + 1)) {
      const r = rand();
      if (r < 0.14) type = 'run';
      else if (r < 0.28 && i > 8) type = 'moving';
      else if (r < 0.4 && i > 14) type = 'crumble';
      else if (r < 0.48) type = 'bounce';
      else if (r < 0.55) type = 'boost';
      else if (r < 0.64 && i > 18) type = 'spinner';
    }

    let w = lerp(5, 3, d) + range(-0.3, 0.5);
    let l = lerp(5, 3.2, d) + range(-0.3, 0.5);
    let h = 1.1;
    if (type === 'run') { w = lerp(3.2, 2.2, d); l = range(13, 17); }
    if (type === 'boost') { w = 3.4; l = 11; }
    if (type === 'spinner') { w = 7; l = 10; }
    if (type === 'bounce') { w = 3.4; l = 3.4; }
    if (type === 'dive') { w = 4.5; l = 8; }
    if (type === 'checkpoint') { w = 8; l = 8; h = 1.8; }
    if (isLanding && !isFinish) { w = 16; l = 26; h = 2; }
    if (type === 'finish') { w = 14; l = 14; h = 2.4; }

    // Separación entre plataformas: crece con la dificultad.
    let gap = lerp(2.3, 4.3, d) + range(0, 0.6);
    let dy = range(-1.2, 1.1);
    if (isLanding) { gap = range(8, 11); dy = -range(45, 65); }
    else if (prevType === 'bounce') { gap = range(5.2, 6.2); dy = range(2.2, 3.2); }
    else if (prevType === 'boost') { gap = range(6.2, 7.4); dy = range(-1.0, 0.4); }
    else if (type === 'moving') gap = Math.min(gap, 3.4);
    if (!isLanding) {
      if (edge.y - base > 26) dy = -Math.abs(dy) - 0.6;
      if (edge.y - base < -2 && prevType !== 'bounce') dy = Math.abs(dy) * 0.8;
    }

    // El camino serpentea pero siempre avanza hacia -Z.
    if (!isLanding) heading = clamp(heading + range(-0.45, 0.45), -0.85, 0.85);
    const dx = -Math.sin(heading);
    const dz = -Math.cos(heading);

    const p = {
      i,
      type,
      x: edge.x + dx * (gap + l / 2),
      y: edge.y + dy,
      z: edge.z + dz * (gap + l / 2),
      w,
      l,
      h,
      yaw: heading,
      section: isFinish ? 6 : section,
    };

    if (type === 'moving') {
      const vertical = rand() < 0.3;
      p.move = {
        ax: vertical ? 0 : Math.cos(heading),
        ay: vertical ? 1 : 0,
        az: vertical ? 0 : -Math.sin(heading),
        amp: vertical ? range(0.6, 1.0) : range(1.6, 2.6),
        period: range(3.8, 5.4),
        phase: range(0, Math.PI * 2),
      };
    }
    if (type === 'spinner') {
      p.spinner = { speed: (rand() < 0.5 ? -1 : 1) * lerp(1.2, 2.1, d), phase: range(0, Math.PI), len: w / 2 - 0.2 };
    }

    if (isLanding) {
      base += dy;
      // Drones que hay que esquivar en el aire.
      const drop = -dy;
      for (let k = 0; k < 6; k++) {
        const f = 0.2 + (k / 6) * 0.6;
        const side = k % 2 ? 1 : -1;
        const off = side * range(2.5, 6.5);
        const along = gap * f + 3;
        hazards.push({
          x: edge.x + dx * along + Math.cos(heading) * off,
          y: edge.y - drop * f,
          z: edge.z + dz * along - Math.sin(heading) * off,
          r: 1.1,
          ax: Math.cos(heading),
          az: -Math.sin(heading),
          amp: range(1, 3),
          period: range(2.5, 4.5),
          phase: range(0, Math.PI * 2),
        });
      }
    }

    platforms.push(p);
    if (isCheckpoint) checkpoints.push(i);
    edge = { x: p.x + dx * (l / 2), y: p.y, z: p.z + dz * (l / 2) };
    prevType = type;
  }

  return { seed, level, platforms, checkpoints, hazards, finishIndex: count - 1 };
}

export function platformPose(p, t) {
  if (!p.move) return { x: p.x, y: p.y, z: p.z };
  const m = p.move;
  const s = Math.sin((t * Math.PI * 2) / m.period + m.phase) * m.amp;
  return { x: p.x + m.ax * s, y: p.y + m.ay * s, z: p.z + m.az * s };
}

export function hazardPose(h, t) {
  const s = Math.sin((t * Math.PI * 2) / h.period + h.phase) * h.amp;
  return { x: h.x + h.ax * s, y: h.y, z: h.z + h.az * s };
}

// Posición de salida de cada jugador en la isla inicial.
export function startOffset(slot) {
  return { side: ((slot % 6) - 2.5) * 1.5, back: 2 + Math.floor(slot / 6) * 2 };
}
