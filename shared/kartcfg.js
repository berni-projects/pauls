// Opciones del PM de kartings. Lo que se ve y cómo se conduce (cliente, servidor y bots).
export const KART_PARTS = {
  chassis: { title: 'Chasis', names: { clasico: 'Clásico', formula: 'Fórmula', buggy: 'Buggy', bala: 'Bala' } },
  wheels: { title: 'Llantas', names: { lisas: 'Lisas', tacos: 'De tacos', anchas: 'Anchas' } },
  spoiler: { title: 'Alerón', names: { ninguno: 'Nada', deportivo: 'Deportivo', gigante: 'Gigante' } },
  motor: { title: 'Motor', names: { equilibrado: 'Equilibrado', punta: 'Velocidad punta', salida: 'Aceleración' } },
  gomas: { title: 'Gomas', names: { agarre: 'Agarre', mixtas: 'Mixtas', derrape: 'Derrape' } },
};
export const KART_COLORS = { paint: 'Carrocería', trim: 'Detalles', rim: 'Aros' };
export const KART_WEIGHT = { min: 130, max: 260, base: 180, step: 5 };
export const weightHint = (kg) => (kg < 165 ? 'Ligero: sale disparado y se agarra más, pero los demás te empujan.'
  : kg > 205 ? 'Pesado: aparta a los demás, pero acelera menos y le cuesta más girar.'
    : 'Equilibrado.');
const DEFAULTS = { chassis: 'clasico', wheels: 'lisas', spoiler: 'deportivo', motor: 'equilibrado', gomas: 'mixtas', paint: '#ff4f5e', trim: '#ffffff', rim: '#ffd43b', number: 7, weight: KART_WEIGHT.base };

export const KART_HINTS = {
  motor: { equilibrado: 'Un poco de todo.', punta: 'Corre más en las rectas, pero sale más despacio.', salida: 'Sale disparado, pero tiene menos velocidad punta.' },
  gomas: { agarre: 'Se pega en las curvas; cuesta más derrapar.', mixtas: 'Derrapa cuando se lo pides.', derrape: 'Se va de cola con facilidad y carga el boost más rápido.' },
};

export function sanitizeKart(kart) {
  const out = {};
  for (const [key, { names }] of Object.entries(KART_PARTS)) out[key] = kart && Object.hasOwn(names, kart[key]) ? kart[key] : DEFAULTS[key];
  for (const key of Object.keys(KART_COLORS)) out[key] = /^#[0-9a-f]{6}$/i.test(kart?.[key]) ? kart[key].toLowerCase() : DEFAULTS[key];
  const n = Number(kart?.number);
  out.number = Number.isInteger(n) && n >= 1 && n <= 99 ? n : DEFAULTS.number;
  const kg = Number(kart?.weight);
  out.weight = Number.isFinite(kg) ? Math.round(Math.min(KART_WEIGHT.max, Math.max(KART_WEIGHT.min, kg))) : KART_WEIGHT.base;
  return out;
}

export function randomKart(random = Math.random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const color = () => pick(['#ff4f5e', '#ff8a3d', '#ffd43b', '#43d17a', '#2fc6d6', '#4a7dff', '#9b5cff', '#ff6fc4', '#ffffff', '#23202e']);
  const kart = Object.fromEntries(Object.entries(KART_PARTS).map(([key, { names }]) => [key, pick(Object.keys(names))]));
  for (const key of Object.keys(KART_COLORS)) kart[key] = color();
  kart.number = 1 + Math.floor(random() * 99);
  kart.weight = 150 + Math.floor(random() * 15) * KART_WEIGHT.step;
  return kart;
}

// Fuerza del motor (N), potencia (W), resistencia del aire y agarre de cada eje.
export function kartStats(kart) {
  const k = sanitizeKart(kart);
  const motor = {
    equilibrado: { force: 1750, power: 34000, drag: 0.92 },
    punta: { force: 1550, power: 36000, drag: 0.82 },
    salida: { force: 2100, power: 33000, drag: 1.04 },
  }[k.motor];
  const tyres = {
    agarre: { front: 1.62, rear: 1.82, slide: 0.62, charge: 0.8 },
    mixtas: { front: 1.6, rear: 1.72, slide: 0.52, charge: 1 },
    derrape: { front: 1.6, rear: 1.56, slide: 0.46, charge: 1.35 },
  }[k.gomas];
  // Una goma muy cargada agarra un poco menos por cada kilo.
  const load = (KART_WEIGHT.base / k.weight) ** 0.15;
  return { ...motor, ...tyres, front: tyres.front * load, rear: tyres.rear * load, mass: k.weight };
}
