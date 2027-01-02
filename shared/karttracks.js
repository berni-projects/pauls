// Trazados de las pistas. Cada punto es [x, y, z, opciones]; `w`, `wall`, `grip` y `gravity` de la pista valen para toda ella.

// Curva (ángulos en grados sobre el plano XZ) con peralte.
export function arc(cx, cz, r, from, to, y0, y1 = y0, opts = {}) {
  const steps = Math.max(2, Math.round(Math.abs(to - from) / 30));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const a = ((from + (to - from) * t) * Math.PI) / 180;
    // El peralte entra y sale suavemente.
    const bank = (opts.bank ?? 0) * (i === 0 || i === steps ? 0.35 : 1);
    return [cx + r * Math.cos(a), y0 + (y1 - y0) * t, cz + r * Math.sin(a), { wall: true, ...opts, bank }];
  });
}

// Figura cerrada descrita por una función de t (0..1).
const shape = (count, fn) => Array.from({ length: count }, (_, i) => fn(i / count));
// Lista compacta: [x, z] o [x, z, altura, opciones].
const path = (list) => list.map(([x, z, y = 0, opts = {}]) => [x, y, z, opts]);

const GAP = { gap: true };
const BOOST = { boost: true };

export const EXTRA_TRACKS = {
  anillo: {
    name: 'Anillo relámpago',
    note: 'Óvalo ancho y muy peraltado, sin saltos: pura velocidad y rebufo.',
    theme: { road: '#3c465c', edge: '#ff4f86', under: '#5b6278', sky: 2 },
    w: 7,
    wall: true,
    points: () => [
      [0, 0, -4, BOOST], [0, 0, -60, {}], [0, 0, -130, BOOST],
      ...arc(55, -190, 55, 180, 270, 0, 0, { bank: -32 }), ...arc(55, -190, 55, 270, 360, 0, 0, { bank: -32 }),
      [110, 0, -130, BOOST], [110, 0, -70, {}], [110, 0, -50, BOOST],
      ...arc(55, 10, 55, 0, 90, 0, 0, { bank: -32 }), ...arc(55, 10, 55, 90, 180, 0, 0, { bank: -32 }),
    ],
  },
  ocho: {
    name: 'El ocho volador',
    note: 'Un ocho con puente: la pista se cruza por encima de sí misma.',
    theme: { road: '#44506a', edge: '#43d17a', under: '#3d6b57', sky: 6 },
    wall: true,
    points: () => shape(40, (t) => {
      const u = Math.PI / 2 + t * Math.PI * 2;
      return [55 * Math.sin(2 * u), 3.8 * (1 + Math.cos(u)), 130 * Math.sin(u), t === 0.25 || t === 0.75 ? BOOST : {}];
    }),
  },
  serpiente: {
    name: 'La serpiente',
    note: 'Muy técnica: estrecha y llena de horquillas. Aquí se gana derrapando.',
    theme: { road: '#3f4a3c', edge: '#ffd43b', under: '#4d6a35', sky: 0 },
    w: 4.4,
    wall: true,
    points: () => path([
      [0, 0], [0, -30], [5, -48], [-2, -68], [0, -90],
      [4, -102], [14, -108], [24, -102], [28, -90], [28, -45], [28, 0],
      [32, 12], [42, 18], [52, 12], [56, 0], [56, -30], [51, -48], [58, -68], [56, -90],
      [60, -102], [70, -108], [80, -102], [84, -90], [84, -45], [84, 0], [84, 30],
      [74, 46], [42, 52], [10, 48], [0, 30],
    ]),
  },
  puerto: {
    name: 'Puerto de montaña',
    note: 'Sube en zigzag hasta 24 metros y baja a toda velocidad con un salto.',
    theme: { road: '#4d4a52', edge: '#ffffff', under: '#6d5140', sky: 3 },
    w: 5,
    wall: true,
    points: () => path([
      [0, 0], [0, -30], [0, -55], [12, -72, 1], [45, -75, 3], [88, -76, 6],
      [104, -90, 7], [90, -104, 8], [50, -105, 10.5], [10, -106, 13],
      [-4, -120, 14], [10, -135, 15], [50, -135, 17.5], [90, -136, 20],
      [104, -150, 21], [90, -165, 22], [50, -166, 23], [10, -167, 24],
      [-26, -160, 24], [-44, -135, 22], [-45, -95, 17], [-45, -62, 12, BOOST], [-45, -34, 9.5], [-45, -18, 10.5, GAP],
      [-45, 6, 3], [-45, 28, 0], [-34, 48], [-12, 50], [0, 30],
    ]),
  },
  estrella: {
    name: 'Estrella fugaz',
    note: 'Cinco puntas: curvas rápidas a un lado y a otro, con lomas sin barandilla en el centro.',
    theme: { road: '#3b3566', edge: '#ffe66d', under: '#2f2a58', sky: 5 },
    points: () => shape(60, (t) => {
      const a = -t * Math.PI * 2 - Math.PI / 10;
      const tip = Math.cos(5 * a);
      const r = 95 + 17 * tip;
      return [r * Math.cos(a), 1.4 * (1 - tip), r * Math.sin(a), { wall: tip > -0.4 || t < 0.06 || t > 0.9 }];
    }),
  },
  espiral: {
    name: 'Espiral al cielo',
    note: 'Dos vueltas en espiral hacia arriba y una bajada larga hasta la salida.',
    theme: { road: '#46546e', edge: '#2fc6d6', under: '#38506e', sky: 1 },
    w: 5,
    wall: true,
    points: () => [
      [45, 0, 62, {}], [45, 0, 32, {}],
      // Casi dos vueltas alrededor del centro, ganando altura.
      ...Array.from({ length: 15 }, (_, i) => {
        const a = (-i * 45 * Math.PI) / 180;
        return [45 * Math.cos(a), i * 1.5, 45 * Math.sin(a), { bank: -18 }];
      }),
      [36, 20, 48, {}], [72, 15, 58, {}], [96, 9, 82, { bank: -22, w: 6.5 }], [82, 4, 108, { bank: -22, w: 6.5 }], [56, 1, 102, { bank: -10 }],
    ],
  },
  hielo: {
    name: 'Glaciar',
    note: 'Suelo de hielo: el kart patina. Hay que frenar antes y contravolantear.',
    theme: { road: '#a9d8ee', edge: '#4a7dff', under: '#7fb2d6', sky: 2 },
    w: 7,
    wall: true,
    grip: 0.62,
    points: () => shape(32, (t) => {
      const a = -t * Math.PI * 2;
      return [66 * Math.cos(a) + 15 * Math.cos(2 * a), 0, 115 * Math.sin(a), {}];
    }),
  },
  luna: {
    name: 'Base lunar',
    note: 'Poca gravedad: los saltos son enormes y el kart flota. Cuida el aterrizaje.',
    theme: { road: '#6d6f7c', edge: '#c9c0ff', under: '#4a4c58', sky: 5 },
    w: 7,
    wall: true,
    gravity: 4.5,
    points: () => path([
      [0, 20], [0, -10], [0, -34], [0, -50, 1.1, GAP], [0, -66, 0.2], [0, -100], [0, -145], [0, -175],
      [10, -196], [34, -202], [58, -188], [76, -170], [88, -157, 1.1, GAP], [99, -145, 0.2], [122, -119], [142, -98],
      [152, -76], [150, -50], [132, -24], [104, 2], [70, 30], [42, 52], [20, 60], [4, 46],
    ]),
  },
  rayuela: {
    name: 'Rayuela',
    note: 'Cinco saltos cortos seguidos: ritmo, velocidad justa y caer recto.',
    theme: { road: '#5b3f66', edge: '#ff8a3d', under: '#7a4a63', sky: 4 },
    points: () => [
      ...path([
        [0, -6, 0, { wall: true }], [0, -28], [0, -40, 1.6, GAP], [0, -51, 0.6], [0, -72], [0, -86, 1.6, GAP], [0, -97, 0.6], [0, -118],
        [0, -132, 1.6, GAP], [0, -143, 0.6], [0, -168], [0, -190],
      ]),
      ...arc(40, -205, 40, 180, 270, 0, 0, { bank: -26 }), ...arc(40, -205, 40, 270, 360, 0, 0, { bank: -26 }),
      ...path([
        [80, -180], [80, -160], [80, -146, 1.8, GAP], [80, -134, 0.6], [80, -110], [80, -88], [80, -74, 1.8, GAP], [80, -62, 0.6], [80, -36],
      ]),
      ...arc(40, -6, 40, 0, 90, 0, 0, { bank: -26 }), ...arc(40, -6, 40, 90, 180, 0, 0, { bank: -26 }),
    ],
  },
  ratonera: {
    name: 'La ratonera',
    note: 'La más técnica: ángulos rectos, chicanes, horquillas y tramos sin barandilla.',
    theme: { road: '#3a3a44', edge: '#ff4763', under: '#5a3038', sky: 3 },
    w: 4.2,
    wall: true,
    points: () => path([
      [0, 0], [0, -35], [0, -70], [5, -86], [20, -92], [45, -92], [60, -84], [75, -93], [90, -92],
      [104, -98], [108, -111], [98, -121], [78, -122, 0, { wall: false }], [62, -128], [56, -142], [68, -156], [90, -158, 0, { wall: false }],
      [118, -158], [135, -150], [141, -132], [140, -105], [140, -90], [130, -72], [116, -60], [116, -42], [130, -30],
      [140, -12], [136, 14], [118, 28], [92, 30], [78, 18], [76, -8], [66, -22], [52, -16], [47, 6], [40, 32], [20, 40], [4, 28],
    ]),
  },
};
