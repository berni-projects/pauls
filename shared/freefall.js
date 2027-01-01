// Nivel "Caída libre": un solo salto enorme por un pozo de aire con aros y obstáculos.
// Las "puertas" (gate) son niveles invisibles que miden el avance; no tienen suelo.

export const SHAFT = { x: 0, z: -22, r: 14 };

const GATE_STEP = 45; // metros entre puertas
const GATES_PER_SECTION = 6;
const SECTION_COUNT = 6;
const SLOT = 27; // metros entre obstáculos
const CLEAR = 35; // hueco libre tras cada control, para reaparecer con calma

// Qué aparece en cada tramo; el orden se baraja con la semilla.
const MENUS = [
  ['ring', 'ring', 'ring', 'ring', 'drones', 'drones', 'bar', 'wind'],
  ['ring', 'ring', 'ring', 'drones', 'mines', 'wall', 'bar', 'wind'],
  ['ring', 'ring', 'mines', 'mines', 'drones', 'wall', 'bar', 'wind'],
  ['ring', 'ring', 'mines', 'drones', 'wall', 'wall', 'bar', 'wind'],
  ['ring', 'ring', 'mines', 'mines', 'drones', 'wall', 'wall', 'bar'],
  ['ring', 'mines', 'mines', 'drones', 'wall', 'wall', 'bar', 'bar'],
];

export function generateFreefall(seed, rand) {
  const range = (a, b) => a + rand() * (b - a);
  // Punto al azar del pozo, a como mucho `max` metros del centro.
  const spot = (max) => {
    const a = range(0, Math.PI * 2);
    const d = Math.sqrt(rand()) * max;
    return { x: SHAFT.x + Math.cos(a) * d, z: SHAFT.z + Math.sin(a) * d };
  };
  const platforms = [{ i: 0, type: 'start', x: 0, y: 0, z: 0, w: 16, l: 14, h: 2.2, yaw: 0, section: 0 }];
  const checkpoints = [0];
  const hazards = [];
  const items = [];

  const gates = GATES_PER_SECTION * SECTION_COUNT;
  for (let j = 0; j < gates; j++) {
    const i = j + 1;
    const cp = j > 0 && j % GATES_PER_SECTION === 0;
    platforms.push({ i, type: 'gate', cp, x: SHAFT.x, y: -15 - j * GATE_STEP, z: SHAFT.z, w: 30, l: 30, h: 0, yaw: 0, section: Math.floor(j / GATES_PER_SECTION) });
    if (cp) checkpoints.push(i);
  }
  const finishIndex = gates + 1;
  platforms.push({ i: finishIndex, type: 'finish', x: SHAFT.x, y: -15 - gates * GATE_STEP, z: SHAFT.z, w: 34, l: 34, h: 2.4, yaw: 0, section: 6 });

  for (let section = 0; section < SECTION_COUNT; section++) {
    const top = -15 - section * GATES_PER_SECTION * GATE_STEP;
    const menu = [...MENUS[section]];
    // Dos muros seguidos no darían tiempo a cambiar de agujero.
    do {
      for (let k = menu.length - 1; k > 0; k--) {
        const n = Math.floor(rand() * (k + 1));
        [menu[k], menu[n]] = [menu[n], menu[k]];
      }
    } while (menu.some((m, k) => m === 'wall' && menu[k + 1] === 'wall'));

    menu.forEach((kind, slot) => {
      const y = top - CLEAR - slot * SLOT;
      if (kind === 'ring') {
        items.push({ kind, y, r: 3, ...spot(8) });
      } else if (kind === 'wall') {
        items.push({ kind, y, r: 5.6 - section * 0.3, ...spot(6.5) });
      } else if (kind === 'mines') {
        const count = 3 + Math.floor(section / 2);
        for (let n = 0; n < count; n++) items.push({ kind: 'mine', y: y + range(-5, 5), r: 1.1, ...spot(SHAFT.r - 2) });
      } else if (kind === 'bar') {
        items.push({ kind, y, x: SHAFT.x, z: SHAFT.z, r: SHAFT.r, speed: (rand() < 0.5 ? -1 : 1) * range(0.7, 1.3), phase: range(0, Math.PI) });
      } else if (kind === 'wind') {
        const a = range(0, Math.PI * 2);
        items.push({ kind, y, r: 6, h: 20, ax: Math.cos(a), az: Math.sin(a), force: 16, ...spot(7) });
      } else {
        for (let n = 0; n < 3; n++) {
          const a = range(0, Math.PI);
          hazards.push({ y: y + range(-4, 4), r: 1.1, ax: Math.cos(a), az: Math.sin(a), amp: range(2, 5), period: range(2.5, 4.5), phase: range(0, Math.PI * 2), ...spot(8) });
        }
      }
    });
  }
  items.sort((a, b) => b.y - a.y);

  return { seed, level: 'caida', platforms, checkpoints, hazards, items, finishIndex, freefall: { ...SHAFT, slow: 19, fast: 30 } };
}
