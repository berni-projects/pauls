// Modo Guerra: una arena en el cielo cuyo tamaño depende de cuántos pelean y que se va encogiendo.
export const SHRINK_AFTER = 40; // segundos
export const SHRINK_SECONDS = 100;
export const MIN_SCALE = 0.35;

export const arenaSide = (players) => Math.max(12, Math.min(27, 9 + players * 1.5));
export const arenaScale = (t) => Math.max(MIN_SCALE, 1 - (Math.max(0, t - SHRINK_AFTER) / SHRINK_SECONDS) * (1 - MIN_SCALE));

// La plataforma principal, cuatro bloques a los que subirse y un trampolín en el centro.
export function generateArena(seed, players = 2) {
  const side = arenaSide(players);
  const section = seed % 6;
  const make = (i, type, x, y, z, w, l, h) => ({ i, type, x, y, z, w, l, h, yaw: 0, section, base: { x, z, w, l } });
  const offset = side * 0.3;
  const platforms = [make(0, 'arena', 0, 0, 0, side, side, 2.2)];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) platforms.push(make(platforms.length, 'block', sx * offset, 0.95, sz * offset, 1.9, 1.9, 0.95));
  platforms.push(make(5, 'bounce', 0, 0.08, 0, 2.2, 2.2, 0.4));
  return { seed, level: 'guerra', arena: players, side, platforms, checkpoints: [0], hazards: [], finishIndex: 0 };
}

// Encoge la arena para el instante `t`. Los bloques y el trampolín no cambian de tamaño salvo al final.
export function setArena(course, t) {
  const scale = arenaScale(t);
  for (const p of course.platforms) {
    p.x = p.base.x * scale;
    p.z = p.base.z * scale;
    const size = p.i === 0 ? scale : Math.min(1, scale * 1.6);
    p.w = p.base.w * size;
    p.l = p.base.l * size;
  }
  return scale;
}

// Sitio de salida (y de regreso): en círculo, mirando al centro.
export function arenaSpawn(course, slot, count = course.arena, t = 0) {
  const angle = (slot / Math.max(2, count)) * Math.PI * 2 + 0.01;
  const radius = course.side * arenaScale(t) * 0.27;
  const x = Math.sin(angle) * radius;
  const z = Math.cos(angle) * radius;
  return { x, z, yaw: Math.atan2(x, z) };
}
