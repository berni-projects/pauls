// Poderes contra otros Pauls. Los comparten servidor (decide), cliente (HUD) y bots.
import { PHYS, knockback } from './constants.js';

export const POWERS = {
  onda: { key: 'KeyQ', letter: 'Q', name: 'Onda', icon: '💥', cooldown: 12, range: 5.5, past: 'una onda' },
  gancho: { key: 'KeyE', letter: 'E', name: 'Gancho', icon: '🪝', cooldown: 10, range: 18, cone: 0.93, height: 7, past: 'el gancho' },
  hielo: { key: 'KeyR', letter: 'R', name: 'Hielo', icon: '❄️', cooldown: 14, range: 24, cone: 0.93, height: 8, freeze: 1.6, past: 'el hielo' },
};

// Tras sufrir un poder hay un respiro, para que nadie quede atrapado en una cadena.
export const GUARD_SECONDS = 5;

// A quién afecta un poder lanzado desde `pos` mirando a `yaw`. `others`: [{ pos: [x, y, z] }].
// `tall` amplía el alcance vertical: en la caída libre todos van a alturas distintas.
export function powerTargets(kind, pos, yaw, others, tall = 1) {
  const power = POWERS[kind];
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  if (kind === 'onda') {
    return others.filter((o) => Math.abs(o.pos[1] - pos[1]) < 3 * tall && Math.hypot(o.pos[0] - pos[0], o.pos[2] - pos[2]) <= power.range);
  }
  // Los dirigidos van al que esté más centrado en la mira.
  let best = null;
  let score = power.cone;
  for (const o of others) {
    const dx = o.pos[0] - pos[0];
    const dz = o.pos[2] - pos[2];
    const dist = Math.hypot(dx, dz);
    if (dist < 0.6 || dist > power.range || Math.abs(o.pos[1] - pos[1]) > power.height * tall) continue;
    const dot = (dx * fx + dz * fz) / dist;
    if (dot > score) {
      score = dot;
      best = o;
    }
  }
  return best ? [best] : [];
}

// Lo que le pasa a cada afectado: velocidad, aturdimiento y congelación.
export function powerEffect(kind, from, fromWeight, to, toWeight) {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const dist = Math.hypot(dx, dz) || 0.001;
  if (kind === 'onda') {
    const force = knockback(fromWeight, toWeight) * 0.85;
    return { v: [(dx / dist) * force, 7, (dz / dist) * force], stun: 0.5, freeze: 0 };
  }
  if (kind === 'gancho') {
    // Un arco que deja a la víctima justo delante de quien tira.
    const time = Math.max(0.4, Math.min(0.85, dist / 18));
    const speed = Math.max(0, dist - 1.4) / time;
    const up = (from[1] - to[1]) / time + PHYS.gravity * 1.3 * time * 0.5;
    return { v: [(-dx / dist) * speed, up, (-dz / dist) * speed], stun: time, freeze: 0 };
  }
  return { v: null, stun: 0, freeze: POWERS.hielo.freeze };
}
