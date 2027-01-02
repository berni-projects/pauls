// Reglas y física compartidas entre cliente, servidor y pruebas.
import { sanitizeKart, randomKart } from './kartcfg.js';

export const RULES = {
  matchSeconds: 240,
  maxFalls: 4,
  countdownSeconds: 4,
  maxPlayers: 12,
  resultsSeconds: 25,
};

export const PHYS = {
  gravity: 28,
  jumpVelocity: 10.5,
  doubleJumpVelocity: 9.6,
  walkSpeed: 6,
  sprintSpeed: 9,
  groundAccel: 14,
  airAccel: 6,
  radius: 0.35,
  height: 1.75,
  eyeHeight: 1.62,
  coyoteTime: 0.12,
  jumpBuffer: 0.13,
  bounceVelocity: 16,
  boostMultiplier: 1.55,
  boostSeconds: 1.3,
  killDepth: 14,
  step: 1 / 120,
  // Caída libre
  diveSpeed: 11,
  diveFall: 24,
  diveFallFast: 34,
  // Patadas
  kickRange: 2.3,
  kickForce: 10.5,
  botKickGap: 0.3, // los bots patean, como mucho, al ritmo de alguien haciendo clic rápido
};

export const WEIGHT = { min: 50, max: 130, base: 78 };

// El peso cambia cómo se juega: el ligero corre más; el pesado resiste y golpea más fuerte.
export function weightStats(weight = WEIGHT.base) {
  const d = (weight - WEIGHT.base) / WEIGHT.base;
  return { speed: 1 - d * 0.09, jump: 1 - d * 0.02, crumble: Math.sqrt(WEIGHT.base / weight) };
}
export const knockback = (from, to) => PHYS.kickForce * (from / to) ** 0.6;

export const LEVELS = { mixto: 'Mixto', parkour: 'Parkour', caida: 'Caída libre' };
export const DIFFICULTIES = { facil: 'Fácil', normal: 'Normal', dificil: 'Difícil' };

// Opciones del PM (Paul Maker). El Paul base es solo cuerpo, cabeza y ojos; lo demás lo añade el jugador.
export const LOOKS = {
  style: ['calvo', 'corto', 'rapado', 'cresta', 'coleta', 'melena'],
  beard: ['ninguna', 'barba', 'bigote', 'perilla'],
  glasses: ['ninguna', 'sol', 'deportivas'],
  hat: ['ninguno', 'gorra', 'casco', 'gorro', 'auriculares'],
  extra: ['ninguno', 'mochila', 'paracaidas', 'chaleco'],
  skin: ['ninguna', 'fasta', 'noel', 'duque', 'zombi', 'messi', 'ronaldo', 'retro2016'], // ropa secreta, se desbloquea con un código
};
// Estos admiten cualquier color (#rrggbb).
export const COLORS = { color: '#ff8a3d', eyes: '#2f7de0', hair: '#4a2b1a', accent: '#4a7dff' };

export const DEFAULT_LOOK = {
  ...COLORS,
  style: 'calvo',
  beard: 'ninguna',
  glasses: 'ninguna',
  hat: 'ninguno',
  extra: 'ninguno',
  skin: 'ninguna',
  weight: WEIGHT.base,
  kart: sanitizeKart(),
};

export function sanitizeLook(look) {
  const out = {};
  for (const key of Object.keys(COLORS)) {
    out[key] = /^#[0-9a-f]{6}$/i.test(look?.[key]) ? look[key].toLowerCase() : DEFAULT_LOOK[key];
  }
  for (const key of Object.keys(LOOKS)) {
    out[key] = look && LOOKS[key].includes(look[key]) ? look[key] : DEFAULT_LOOK[key];
  }
  const w = Number(look?.weight);
  out.kart = sanitizeKart(look?.kart);
  out.weight = Number.isFinite(w) ? Math.round(Math.min(WEIGHT.max, Math.max(WEIGHT.min, w))) : WEIGHT.base;
  return out;
}

export function hsvToHex(h, s, v) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0');
  };
  return '#' + f(5) + f(3) + f(1);
}

// Paul al azar: colores vivos de toda la rueda y algún accesorio.
export function randomLook(random = Math.random) {
  const color = () => hsvToHex(random() * 360, 0.55 + random() * 0.4, 0.7 + random() * 0.3);
  const look = Object.fromEntries(Object.keys(COLORS).map((key) => [key, color()]));
  for (const [key, list] of Object.entries(LOOKS)) look[key] = random() < 0.5 ? list[0] : list[Math.floor(random() * list.length)];
  look.skin = 'ninguna'; // las secretas no salen al azar
  look.kart = randomKart(random);
  look.weight = WEIGHT.min + 10 + Math.floor(random() * 60);
  return look;
}

export function sanitizeName(name) {
  const clean = String(name ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [...clean].slice(0, 14).join('') || 'Paul';
}
