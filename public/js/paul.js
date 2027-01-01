// El Paul: muñeco de cabeza grande construido y animado por código. Admite peso, patadas y tambaleo.
import * as THREE from 'three';
import { TRICK_SECONDS, LAND_RATE, trickAngles } from '/shared/tricks.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const materials = new Map();
function mat(color, extra) {
  const key = color + JSON.stringify(extra || {});
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, ...extra }));
  return materials.get(key);
}
// Material mate para el escenario.
export const toon = mat;

const geos = new Map();
const geo = (key, make) => {
  if (!geos.has(key)) geos.set(key, make());
  return geos.get(key);
};
const sphere = (r, w = 20, h = 16) => geo(`s${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
const capsule = (r, l) => geo(`c${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 6, 14));
const cylinder = (a, b, h, s = 20) => geo(`y${a},${b},${h},${s}`, () => new THREE.CylinderGeometry(a, b, h, s));
const rbox = (w, h, d, r) => geo(`r${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r));
const cap = (r, frac) => geo(`d${r},${frac}`, () => new THREE.SphereGeometry(r, 26, 14, 0, Math.PI * 2, 0, Math.PI * frac));
// Perfil de revolución para torso y caderas.
const lathe = (key, points) => geo(key, () => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 24));

function mesh(parent, geometry, material, x = 0, y = 0, z = 0, opts = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  if (opts.s) m.scale.set(...opts.s);
  if (opts.r) m.rotation.set(...opts.r);
  m.castShadow = opts.shadow !== false;
  parent.add(m);
  return m;
}

const group = (parent, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent?.add(g);
  return g;
};

const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

// Cuánto ensancha el peso (1 = 78 kg).
export const girth = (weight = 78) => 0.84 + ((weight - 50) / 80) * 0.5;

const HEAD_Y = 1.4;
// Los accesorios de la cabeza se modelan a pequeña escala y se amplían con ella.
const HEAD_SCALE = 2.75;
// Un poco de luz propia para que el color se vea como el elegido, también a contraluz.
const skinMat = (color) => mat(color, { roughness: 0.55, emissive: color, emissiveIntensity: 0.3 });

// FASTA skin: chomba azul marino, jeans azules y boina negra.
const NAVY = '#14296b';
const DENIM = '#3f6fc4';
const BERET = '#141318';
const cloth = (color) => mat(color, { roughness: 0.85, emissive: color, emissiveIntensity: 0.12 });

// Skin de Papá Noel: rojo, ribetes blancos, botas y guantes negros.
const RED = '#d3182b';
const FUR = '#f7f5ff';
const LEATHER = '#1b181d';

// Skin Duque D: capa y capucha verdes, armadura con la D y la cara del Paul con perilla.
const ROYAL = '#1f8f43';
const steel = () => mat('#b9c2d0', { metalness: 0.75, roughness: 0.32, emissive: '#3a4152', emissiveIntensity: 0.35 });
const brass = () => mat('#ffc83a', { metalness: 0.6, roughness: 0.3, emissive: '#6a4600', emissiveIntensity: 0.4 });

// Skin Zombi: piel cadavérica, flaco, con costillas, tripas y sangre (de dibujos).
const ROT = '#93a283';
const BLOOD = '#8e0b12';
const GUTS = '#d4606c';
const BONE = '#e9e2c8';
const zombify = (look) => (look.skin === 'zombi' ? { ...look, color: ROT, hair: '#3b3a30' } : look);
const blood = () => mat(BLOOD, { roughness: 0.25, emissive: '#3a0004', emissiveIntensity: 0.4 });

// Mancha pegada a una superficie redonda: se aplasta mirando hacia fuera.
function splat(parent, x, y, z, r, material, out = [x, 0, z]) {
  const m = mesh(parent, sphere(r, 12, 10), material, x, y, z, { s: [1, 1, 0.28], shadow: false });
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...out).normalize());
  return m;
}

// Skin de Messi en el Mundial 2022: camiseta a rayas con el 10, pantalón negro y medias blancas.
const CELESTE = '#75c4f0';
const PLAYERS = {
  messi: {
    body: { color: '#dfa077', hair: '#5a3620', eyes: '#6b4423' }, name: 'MESSI', number: '10', ink: '#0d1530', edge: '#ffffff',
    sleeve: '#ffffff', trim: '#0d1530', shorts: '#15161d', socks: '#ffffff', band: CELESTE, boots: '#e9b63c', beard: 'barba',
  },
  ronaldo: {
    body: { color: '#cf9166', hair: '#241812', eyes: '#4a2c18' }, name: 'RONALDO', number: '7', ink: '#ffd86b', edge: '#4a0710',
    sleeve: '#c8102e', trim: '#0b6b3a', shorts: '#0b6b3a', socks: '#c8102e', band: '#0b6b3a', boots: '#f2f2f7', beard: 'ninguna',
  },
};
const footballer = (look) => (PLAYERS[look.skin] ? { ...look, ...PLAYERS[look.skin].body } : look);

function painted(key, width, height, draw, repeat = 1) {
  if (!materials.has(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d'));
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    map.wrapS = THREE.RepeatWrapping;
    map.repeat.x = repeat;
    materials.set(key, new THREE.MeshStandardMaterial({ map, roughness: 0.8, transparent: true, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.14 }));
  }
  return materials.get(key);
}
const stripes = (repeat) => painted(`rayas${repeat}`, 64, 8, (ctx) => {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 8);
  ctx.fillStyle = CELESTE;
  ctx.fillRect(16, 0, 32, 8);
}, repeat);
const backPrint = (kit) => painted(`dorsal${kit.number}`, 256, 256, (ctx) => {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = kit.ink;
  ctx.strokeStyle = kit.edge;
  ctx.lineWidth = 8;
  for (const [text, size, y] of [[kit.name, 52, 46], [kit.number, 170, 162]]) {
    ctx.font = `700 ${size}px "Trebuchet MS", sans-serif`;
    ctx.strokeText(text, 128, y);
    ctx.fillText(text, 128, y);
  }
});

// Skin 2016: blusa gris, jeans celestes, guantes de limpieza, mochila negra, lentes de sol y pelo para arriba.
const BLOUSE = '#a4a8b3';
const SKY_DENIM = '#8cc4ee';
const GLOVE = '#ffd91a';
const dress2016 = (look) => (look.skin === 'retro2016'
  ? { ...look, hair: '#d9c29a', accent: '#1f2026', glasses: 'sol', extra: 'mochila', hat: 'ninguno', beard: 'ninguna', style: 'calvo' }
  : look);

// Brazo con codo; el origen está en el hombro y cuelga hacia abajo.
export function createArm(look, side) {
  look = dress2016(footballer(zombify(look)));
  const arm = new THREE.Group();
  const skin = skinMat(look.color);
  mesh(arm, sphere(0.085), skin, 0, 0, 0);
  mesh(arm, cylinder(0.083, 0.07, 0.2), skin, 0, -0.1, 0);
  if (look.skin === 'fasta') {
    // Manga corta.
    mesh(arm, sphere(0.098), cloth(NAVY), 0, 0, 0);
    mesh(arm, cylinder(0.098, 0.087, 0.14), cloth(NAVY), 0, -0.07, 0);
    mesh(arm, cylinder(0.091, 0.091, 0.022), cloth('#0d1c4d'), 0, -0.14, 0);
  }
  const elbow = group(arm, 0, -0.2, 0);
  mesh(elbow, sphere(0.07), skin, 0, 0, 0);
  mesh(elbow, cylinder(0.07, 0.058, 0.18), skin, 0, -0.09, 0);
  mesh(elbow, sphere(0.082), skin, 0, -0.22, 0, { s: [0.95, 1.1, 0.85] });
  mesh(elbow, capsule(0.026, 0.035), skin, -side * 0.062, -0.205, -0.018, { r: [0, 0, side * 0.7] });
  if (look.skin === 'noel') {
    const red = cloth(RED);
    mesh(arm, sphere(0.1), red, 0, 0, 0);
    mesh(arm, cylinder(0.1, 0.087, 0.2), red, 0, -0.1, 0);
    mesh(elbow, sphere(0.087), red, 0, 0, 0);
    mesh(elbow, cylinder(0.087, 0.078, 0.16), red, 0, -0.08, 0);
    mesh(elbow, cylinder(0.092, 0.092, 0.045), cloth(FUR), 0, -0.165, 0);
    mesh(elbow, sphere(0.092), cloth(LEATHER), 0, -0.225, 0, { s: [0.95, 1.1, 0.88] });
    mesh(elbow, capsule(0.031, 0.035), cloth(LEATHER), -side * 0.064, -0.205, -0.018, { r: [0, 0, side * 0.7] });
  }
  if (look.skin === 'duque') {
    const purple = cloth(ROYAL);
    mesh(arm, sphere(0.108), steel(), 0, 0.012, 0, { s: [1, 0.85, 1] });
    mesh(arm, cylinder(0.094, 0.083, 0.2), purple, 0, -0.1, 0);
    mesh(elbow, sphere(0.083), purple, 0, 0, 0);
    mesh(elbow, cylinder(0.092, 0.07, 0.17), steel(), 0, -0.095, 0);
    mesh(elbow, sphere(0.09), steel(), 0, -0.225, 0, { s: [0.95, 1.1, 0.88] });
    mesh(elbow, capsule(0.03, 0.035), steel(), -side * 0.064, -0.205, -0.018, { r: [0, 0, side * 0.7] });
  }
  if (look.skin === 'zombi') {
    splat(arm, 0, -0.1, -0.075, 0.035, blood(), [0, 0, -1]);
    splat(elbow, side * 0.02, -0.215, -0.07, 0.045, blood(), [0, 0, -1]);
    if (side > 0) {
      // Antebrazo comido: asoma el hueso.
      splat(elbow, 0, -0.08, -0.062, 0.05, blood(), [0, 0, -1]).scale.set(0.8, 1.5, 0.28);
      mesh(elbow, capsule(0.014, 0.1), mat(BONE), 0, -0.085, -0.07, { shadow: false });
    }
  }
  const kit = PLAYERS[look.skin];
  if (kit) {
    mesh(arm, sphere(0.097), cloth(kit.sleeve), 0, 0, 0);
    mesh(arm, cylinder(0.097, 0.086, 0.14), look.skin === 'messi' ? stripes(4) : cloth(kit.sleeve), 0, -0.07, 0);
    mesh(arm, cylinder(0.09, 0.09, 0.022), cloth(kit.trim), 0, -0.145, 0);
    // Brazalete de capitán en el brazo izquierdo.
    if (side < 0) mesh(arm, cylinder(0.102, 0.098, 0.04), cloth('#ffd43b'), 0, -0.075, 0);
  }
  if (look.skin === 'retro2016') {
    const blouse = cloth(BLOUSE);
    const rubber = mat(GLOVE, { roughness: 0.3, emissive: '#7a6200', emissiveIntensity: 0.35 });
    mesh(arm, sphere(0.098), blouse, 0, 0, 0);
    mesh(arm, cylinder(0.098, 0.084, 0.2), blouse, 0, -0.1, 0);
    mesh(elbow, sphere(0.083), blouse, 0, 0, 0);
    // Guantes largos, con el puño abierto.
    mesh(elbow, cylinder(0.085, 0.07, 0.14), rubber, 0, -0.11, 0);
    mesh(elbow, cylinder(0.092, 0.088, 0.02), rubber, 0, -0.04, 0);
    mesh(elbow, sphere(0.091), rubber, 0, -0.222, 0, { s: [0.95, 1.12, 0.88] });
    mesh(elbow, capsule(0.031, 0.038), rubber, -side * 0.066, -0.205, -0.018, { r: [0, 0, side * 0.7] });
  }
  elbow.rotation.x = 0.15;
  arm.userData.elbow = elbow;
  return arm;
}

// Pierna con rodilla; el origen está en la cadera.
export function createLeg(look) {
  look = dress2016(footballer(zombify(look)));
  const leg = new THREE.Group();
  const skin = skinMat(look.color);
  mesh(leg, sphere(0.11), skin, 0, 0, 0);
  mesh(leg, cylinder(0.11, 0.09, 0.25), skin, 0, -0.125, 0);
  const knee = group(leg, 0, -0.25, 0);
  mesh(knee, sphere(0.09), skin, 0, 0, 0);
  mesh(knee, cylinder(0.09, 0.075, 0.24), skin, 0, -0.12, 0);
  mesh(knee, sphere(0.1), skin, 0, -0.235, -0.045, { s: [1, 0.65, 1.55] });
  if (look.skin === 'fasta') {
    const denim = cloth(DENIM);
    mesh(leg, sphere(0.122), denim, 0, 0, 0);
    mesh(leg, cylinder(0.122, 0.103, 0.25), denim, 0, -0.125, 0);
    mesh(knee, sphere(0.103), denim, 0, 0, 0);
    mesh(knee, cylinder(0.103, 0.092, 0.2), denim, 0, -0.1, 0);
    mesh(knee, cylinder(0.099, 0.099, 0.035), cloth('#6f98db'), 0, -0.19, 0); // dobladillo
  }
  if (look.skin === 'noel') {
    const red = cloth(RED);
    mesh(leg, sphere(0.125), red, 0, 0, 0);
    mesh(leg, cylinder(0.125, 0.106, 0.25), red, 0, -0.125, 0);
    mesh(knee, sphere(0.106), red, 0, 0, 0);
    mesh(knee, cylinder(0.106, 0.095, 0.12), red, 0, -0.06, 0);
    mesh(knee, cylinder(0.105, 0.105, 0.04), cloth(FUR), 0, -0.13, 0);
    mesh(knee, cylinder(0.098, 0.092, 0.11), cloth(LEATHER), 0, -0.19, 0);
    mesh(knee, sphere(0.112), cloth(LEATHER), 0, -0.235, -0.045, { s: [1, 0.68, 1.55] });
  }
  if (look.skin === 'duque') {
    const purple = cloth(ROYAL);
    mesh(leg, sphere(0.122), purple, 0, 0, 0);
    mesh(leg, cylinder(0.122, 0.102, 0.25), purple, 0, -0.125, 0);
    mesh(knee, sphere(0.108), steel(), 0, 0, -0.008);
    mesh(knee, cylinder(0.1, 0.108, 0.22), steel(), 0, -0.12, 0);
    mesh(knee, cylinder(0.114, 0.114, 0.03), brass(), 0, -0.04, 0);
    mesh(knee, sphere(0.115), steel(), 0, -0.235, -0.045, { s: [1, 0.68, 1.55] });
  }
  if (look.skin === 'zombi') {
    const rag = mat('#4a4438', { roughness: 1, side: THREE.DoubleSide });
    mesh(leg, geo('rag-leg', () => new THREE.CylinderGeometry(0.118, 0.106, 0.2, 10, 1, true)), rag, 0, -0.09, 0);
    for (let i = 0; i < 4; i++) mesh(leg, geo('rag-tip', () => new THREE.ConeGeometry(0.035, 0.09, 3)), rag, Math.sin(i * 1.7) * 0.095, -0.21, Math.cos(i * 1.7) * 0.095, { r: [Math.PI, i, 0] });
    splat(knee, 0, -0.01, -0.09, 0.045, blood(), [0, 0, -1]);
    splat(knee, 0.03, -0.14, -0.08, 0.025, blood(), [0, 0, -1]);
  }
  const kit = PLAYERS[look.skin];
  if (kit) {
    const black = cloth(kit.shorts);
    mesh(leg, sphere(0.124), black, 0, 0, 0);
    mesh(leg, cylinder(0.126, 0.11, 0.17), black, 0, -0.085, 0);
    mesh(knee, cylinder(0.095, 0.08, 0.19), cloth(kit.socks), 0, -0.135, 0);
    mesh(knee, cylinder(0.097, 0.097, 0.025), cloth(kit.band), 0, -0.065, 0);
    mesh(knee, sphere(0.108), cloth(kit.boots), 0, -0.235, -0.045, { s: [1, 0.68, 1.58] });
  }
  if (look.skin === 'retro2016') {
    const denim = cloth(SKY_DENIM);
    mesh(leg, sphere(0.122), denim, 0, 0, 0);
    mesh(leg, cylinder(0.122, 0.103, 0.25), denim, 0, -0.125, 0);
    mesh(knee, sphere(0.103), denim, 0, 0, 0);
    mesh(knee, cylinder(0.103, 0.092, 0.2), denim, 0, -0.1, 0);
    mesh(knee, cylinder(0.098, 0.098, 0.03), cloth('#b9defa'), 0, -0.19, 0);
  }
  leg.userData.knee = knee;
  return leg;
}

export function createPaul(look) {
  const zombi = look.skin === 'zombi';
  look = dress2016(footballer(zombify(look)));
  const kit = PLAYERS[look.skin];
  const root = new THREE.Group();
  const body = group(root);
  const wide = girth(look.weight);
  const skin = skinMat(look.color);
  const hairMat = mat(look.hair, { roughness: 0.9 });

  const legs = [-1, 1].map((side) => {
    const leg = createLeg(look);
    leg.position.set(side * 0.125 * wide, 0.56, 0);
    leg.scale.set(wide, 1, wide);
    body.add(leg);
    return leg;
  });

  // Tronco liso, en forma de muñeco.
  const torso = group(body, 0, 0.56, 0);
  const belly = 1 + Math.max(0, wide - 1) * 0.7;
  const trunk = group(torso);
  trunk.scale.set(wide, 1, wide * belly);
  mesh(trunk, lathe('trunk', [[0, -0.12], [0.12, -0.1], [0.21, 0], [0.225, 0.12], [0.2, 0.27], [0.19, 0.38], [0.14, 0.49], [0.07, 0.54], [0, 0.55]]), skin, 0, 0, 0, { s: [1, 1, 0.82] });

  const fasta = look.skin === 'fasta';
  if (fasta) {
    // Cintura del jean con cinturón y la chomba con cuello y botones.
    mesh(trunk, lathe('jeans', [[0, -0.135], [0.135, -0.115], [0.225, 0], [0.238, 0.1]]), cloth(DENIM), 0, 0, 0, { s: [1, 1, 0.83] });
    mesh(trunk, lathe('chomba', [[0.236, 0.085], [0.24, 0.12], [0.215, 0.27], [0.205, 0.38], [0.155, 0.495], [0.08, 0.552], [0, 0.565]]), cloth(NAVY), 0, 0, 0, { s: [1, 1, 0.84] });
    mesh(trunk, cylinder(0.239, 0.239, 0.028, 32), cloth('#3a2a1c'), 0, 0.092, 0, { s: [1, 1, 0.84] });
    mesh(trunk, rbox(0.045, 0.032, 0.012, 0.004), mat('#d9b44a', { metalness: 0.5, roughness: 0.35 }), 0, 0.092, -0.203);
    for (const side of [-1, 1]) mesh(torso, rbox(0.085, 0.022, 0.06, 0.008), cloth('#1d3a8f'), side * 0.052, 0.522, -0.095 * belly, { r: [-0.5, side * 0.35, side * -0.35] });
    for (const y of [0.47, 0.425]) mesh(torso, sphere(0.011, 10, 8), mat('#e9e6ff'), 0, y, -(0.158 + (0.47 - y) * 0.3) * belly);
  }

  const noel = look.skin === 'noel';
  if (noel) {
    mesh(trunk, lathe('noel-pants', [[0, -0.135], [0.135, -0.115], [0.228, 0], [0.24, 0.08]]), cloth(RED), 0, 0, 0, { s: [1, 1, 0.83] });
    mesh(trunk, lathe('noel-coat', [[0.252, 0.035], [0.248, 0.12], [0.22, 0.27], [0.21, 0.38], [0.16, 0.495], [0.08, 0.555], [0, 0.568]]), cloth(RED), 0, 0, 0, { s: [1, 1, 0.85] });
    // Ribetes de piel, cinturón con hebilla dorada y botones.
    mesh(trunk, cylinder(0.256, 0.258, 0.05, 32), cloth(FUR), 0, 0.045, 0, { s: [1, 1, 0.85] });
    mesh(trunk, cylinder(0.25, 0.252, 0.06, 32), cloth(LEATHER), 0, 0.13, 0, { s: [1, 1, 0.85] });
    const gold = mat('#ffcc33', { metalness: 0.5, roughness: 0.3 });
    mesh(trunk, rbox(0.085, 0.068, 0.014, 0.006), gold, 0, 0.13, -0.217);
    mesh(trunk, rbox(0.048, 0.034, 0.014, 0.004), cloth(LEATHER), 0, 0.13, -0.224);
    mesh(torso, rbox(0.042, 0.32, 0.02, 0.008), cloth(FUR), 0, 0.325, -0.185 * belly, { r: [-0.2, 0, 0] });
    mesh(trunk, geo('noel-collar', () => new THREE.TorusGeometry(0.11, 0.03, 10, 28)), cloth(FUR), 0, 0.525, 0, { r: [Math.PI / 2, 0, 0], s: [1.05, 0.95, 1] });
  }

  const duque = look.skin === 'duque';
  let cape = null;
  if (duque) {
    mesh(trunk, lathe('duque-pants', [[0, -0.135], [0.135, -0.115], [0.228, 0], [0.24, 0.1]]), cloth(ROYAL), 0, 0, 0, { s: [1, 1, 0.83] });
    mesh(trunk, lathe('duque-armor', [[0.238, 0.08], [0.248, 0.13], [0.232, 0.27], [0.22, 0.38], [0.17, 0.495], [0.08, 0.555], [0, 0.568]]), steel(), 0, 0, 0, { s: [1, 1, 0.87] });
    mesh(trunk, cylinder(0.246, 0.246, 0.05, 32), cloth('#0b2a15'), 0, 0.09, 0, { s: [1, 1, 0.87] });
    // La gran D de la pechera: un palo y medio aro.
    const front = -0.225;
    mesh(trunk, rbox(0.036, 0.19, 0.022, 0.008), brass(), -0.055, 0.29, front);
    mesh(trunk, geo('duque-d', () => new THREE.TorusGeometry(0.078, 0.019, 10, 28, Math.PI)), brass(), -0.048, 0.29, front, { r: [0, 0, -Math.PI / 2], s: [1, 1.2, 1] });
    // Capa: cuelga de los hombros y ondea al correr.
    cape = group(torso, 0, 0.47, 0.17 * wide * belly);
    const cloak = geo('cape', () => {
      const g = new THREE.CylinderGeometry(0.27, 0.43, 0.82, 28, 1, true, -1.25, 2.5);
      g.translate(0, -0.41, -0.25);
      return g;
    });
    mesh(cape, cloak, mat('#146b30', { side: THREE.DoubleSide, roughness: 0.8, emissive: '#063515', emissiveIntensity: 0.3 }), 0, 0, 0, { s: [wide, 1, 1] });
    for (const side of [-1, 1]) mesh(torso, sphere(0.034), brass(), side * 0.14 * wide, 0.47, -0.13 * belly);
  }

  if (zombi) {
    // Esquelético: tronco estrecho, costillas marcadas, un boquete y las tripas fuera.
    trunk.scale.set(wide * 0.82, 1, wide * belly * 0.78);
    const bone = mat(BONE, { roughness: 0.6 });
    const dark = mat('#3a0508', { roughness: 0.9 });
    splat(trunk, 0.055, 0.3, -0.158, 0.082, blood(), [0.2, 0, -1]);
    splat(trunk, 0.055, 0.3, -0.166, 0.062, dark, [0.2, 0, -1]);
    for (let i = 0; i < 3; i++) mesh(trunk, capsule(0.0085, 0.085), bone, 0.056, 0.34 - i * 0.04, -0.178 + i * 0.002, { r: [0, 0, Math.PI / 2 - 0.12], shadow: false });
    for (let i = 0; i < 4; i++) mesh(trunk, capsule(0.007, 0.07), mat('#6f7d63'), -0.075, 0.37 - i * 0.045, -0.155 - i * 0.004, { r: [0, 0, Math.PI / 2 + 0.2], shadow: false });
    splat(trunk, 0, 0.1, -0.175, 0.095, blood(), [0, 0, -1]);
    const coil = geo('guts', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      [-0.04, 0.15, -0.16], [0.06, 0.11, -0.23], [-0.07, 0.07, -0.21], [0.05, 0.03, -0.24], [-0.03, -0.01, -0.21],
      [0.07, -0.05, -0.19], [0.05, -0.17, -0.2], [0.09, -0.21, -0.18],
    ].map((p) => new THREE.Vector3(...p))), 80, 0.024, 8));
    mesh(trunk, coil, mat(GUTS, { roughness: 0.2, emissive: '#4a0c14', emissiveIntensity: 0.45 }), 0, 0, 0);
    mesh(trunk, sphere(0.026), blood(), 0.09, -0.215, -0.18);
    const rag = mat('#4a4438', { roughness: 1, side: THREE.DoubleSide });
    mesh(trunk, geo('rag-hip', () => new THREE.CylinderGeometry(0.226, 0.2, 0.13, 14, 1, true, 0.6, 5.1)), rag, 0, -0.01, 0, { s: [1, 1, 0.83] });
    splat(trunk, -0.13, 0.4, -0.12, 0.04, blood());
    splat(trunk, 0.03, 0.22, 0.165, 0.07, blood(), [0, 0, 1]);
  }

  if (kit) {
    mesh(trunk, lathe('shorts', [[0, -0.135], [0.135, -0.115], [0.228, 0], [0.24, 0.09]]), cloth(kit.shorts), 0, 0, 0, { s: [1, 1, 0.83] });
    mesh(trunk, lathe('jersey', [[0.242, 0.065], [0.24, 0.13], [0.214, 0.27], [0.204, 0.38], [0.155, 0.495], [0.08, 0.552], [0, 0.565]]), look.skin === 'messi' ? stripes(6) : cloth(kit.sleeve), 0, 0, 0, { s: [1, 1, 0.84] });
    mesh(trunk, geo('jersey-back', () => new THREE.CylinderGeometry(0.228, 0.248, 0.3, 24, 1, true, -0.8, 1.6)), backPrint(kit), 0, 0.27, 0, { s: [1, 1, 0.86], shadow: false });
    mesh(trunk, geo('neck', () => new THREE.TorusGeometry(0.085, 0.014, 8, 24)), cloth(kit.trim), 0, 0.548, 0, { r: [Math.PI / 2, 0, 0] });
  }

  if (look.skin === 'retro2016') {
    mesh(trunk, lathe('light-jeans', [[0, -0.135], [0.135, -0.115], [0.225, 0], [0.238, 0.1]]), cloth(SKY_DENIM), 0, 0, 0, { s: [1, 1, 0.83] });
    mesh(trunk, lathe('blouse', [[0.246, 0.055], [0.232, 0.13], [0.208, 0.27], [0.205, 0.38], [0.155, 0.495], [0.08, 0.552], [0, 0.565]]), cloth(BLOUSE), 0, 0, 0, { s: [1, 1, 0.84] });
    for (const side of [-1, 1]) mesh(torso, rbox(0.08, 0.02, 0.055, 0.008), cloth('#c3c7d1'), side * 0.048, 0.522, -0.095 * belly, { r: [-0.5, side * 0.35, side * -0.35] });
    for (const y of [0.46, 0.38, 0.3, 0.22]) mesh(torso, sphere(0.01, 10, 8), mat('#eef0f6'), 0, y, -(0.168 + (0.46 - y) * 0.09) * belly);
  }

  const arms = [-1, 1].map((side) => {
    const arm = createArm(look, side);
    arm.position.set(side * (0.19 * wide + 0.045), 0.38, 0);
    arm.scale.set(Math.sqrt(wide), 1, Math.sqrt(wide));
    torso.add(arm);
    return arm;
  });

  // Cabeza grande con ojos grandes, sin nada más.
  const head = group(body, 0, HEAD_Y, 0);
  head.scale.setScalar(HEAD_SCALE);
  mesh(head, sphere(0.128, 36, 28), skin, 0, 0, 0, { s: [1.02, 1, 1] });
  const eyes = [-1, 1].map((side) => {
    const eye = group(head, side * 0.049, 0.008, -0.11);
    eye.rotation.y = -side * 0.3;
    mesh(eye, sphere(0.041), mat('#ffffff', { roughness: 0.25 }), 0, 0, 0, { s: [0.92, 1.12, 0.62], shadow: false });
    mesh(eye, sphere(0.025), mat(look.eyes, { roughness: 0.3 }), 0, -0.002, -0.021, { s: [1, 1.12, 0.35], shadow: false });
    mesh(eye, sphere(0.0145), mat('#140d1c'), 0, -0.002, -0.029, { s: [1, 1.12, 0.3], shadow: false });
    mesh(eye, sphere(0.0065), mat('#ffffff', { emissive: '#ffffff' }), 0.009, 0.011, -0.033, { s: [1, 1, 0.4], shadow: false });
    return eye;
  });

  // Barba (la de Papá Noel es blanca y va siempre puesta; el yelmo la tapa).
  const beard = noel ? 'barba' : duque ? 'perilla' : zombi ? 'ninguna' : kit ? kit.beard : look.beard;
  const beardMat = noel ? cloth(FUR) : hairMat;
  if (noel) mesh(head, sphere(0.07), beardMat, 0, -0.15, -0.052, { s: [1.2, 0.95, 0.75] });
  if (beard === 'barba') {
    mesh(head, geo('beard', () => new THREE.SphereGeometry(0.133, 26, 16, 0, Math.PI * 2, Math.PI * 0.66, Math.PI * 0.34)), beardMat, 0, 0, -0.004, { s: [1, 1.14, 1.05] });
    mesh(head, sphere(0.062), beardMat, 0, -0.112, -0.062, { s: [1.15, 0.7, 0.9] });
  }
  if (beard === 'bigote' || beard === 'barba') {
    for (const side of [-1, 1]) mesh(head, capsule(0.0095, 0.032), beardMat, side * 0.021, -0.056, -0.128, { r: [0, -side * 0.25, Math.PI / 2 - side * 0.22] });
  }
  if (beard === 'perilla') {
    mesh(head, sphere(0.033), beardMat, 0, -0.115, -0.093, { s: [1, 1.05, 0.65] });
    mesh(head, capsule(0.008, 0.045), beardMat, 0, -0.056, -0.128, { r: [0, 0, Math.PI / 2] });
  }

  // Gafas.
  const glasses = zombi || kit ? 'ninguna' : look.glasses;
  if (glasses === 'sol') {
    const lens = mat('#14161c', { metalness: 0.6, roughness: 0.18 });
    const frame = mat(look.accent);
    for (const side of [-1, 1]) {
      mesh(head, rbox(0.092, 0.08, 0.012, 0.006), frame, side * 0.052, 0.008, -0.147, { r: [0, -side * 0.22, 0] });
      mesh(head, rbox(0.078, 0.066, 0.012, 0.006), lens, side * 0.052, 0.008, -0.151, { r: [0, -side * 0.22, 0] });
      mesh(head, rbox(0.007, 0.009, 0.15, 0.003), frame, side * 0.132, 0.018, -0.07);
    }
    mesh(head, rbox(0.03, 0.009, 0.009, 0.003), frame, 0, 0.024, -0.153);
  } else if (glasses === 'deportivas') {
    mesh(head, geo('visor', () => new THREE.CylinderGeometry(0.158, 0.158, 0.075, 32, 1, true, Math.PI - 0.95, 1.9)), mat(look.accent, { metalness: 0.6, roughness: 0.15, side: THREE.DoubleSide, transparent: true, opacity: 0.42 }), 0, 0.008, 0.002);
  }

  // Peinado (los sombreros cubren la parte de arriba).
  const covered = kit ? false : zombi || fasta || noel || duque || ['gorra', 'casco', 'gorro'].includes(look.hat);
  const sideHair = () => mesh(head, geo('nape', () => new THREE.SphereGeometry(0.134, 26, 16, 0.25, Math.PI - 0.5, Math.PI * 0.22, Math.PI * 0.44)), hairMat, 0, 0.004, 0.003, { s: [1.02, 1.12, 1.03] });
  switch (duque || zombi ? 'calvo' : kit ? 'corto' : look.style) {
    case 'rapado':
      if (!covered) mesh(head, cap(0.1305, 0.34), mat(shade(look.hair, 1.25), { roughness: 1 }), 0, 0.004, 0.004, { s: [1, 1.15, 1.04], r: [0.22, 0, 0] });
      break;
    case 'cresta':
      sideHair();
      if (!covered) for (let i = 0; i < 6; i++) {
        const a = -0.7 + i * 0.38;
        mesh(head, sphere(0.034), hairMat, 0, Math.cos(a) * 0.15, Math.sin(a) * 0.138, { s: [0.6, 1.25, 1], r: [a, 0, 0] });
      }
      break;
    case 'calvo':
      break;
    default:
      sideHair();
      if (!covered) {
        mesh(head, cap(0.138, 0.36), hairMat, 0, 0.006, 0.008, { s: [1.02, 1.13, 1.04], r: [0.24, 0, 0] });
        mesh(head, sphere(0.06), hairMat, 0.025, 0.122, -0.062, { s: [1.45, 0.55, 1], r: [0.3, 0, -0.18] });
      }
      if (look.style === 'melena') {
        mesh(head, capsule(0.085, 0.14), hairMat, 0, -0.1, 0.06, { s: [1.35, 1, 0.7] });
        for (const side of [-1, 1]) mesh(head, capsule(0.032, 0.16), hairMat, side * 0.115, -0.07, 0.015);
      }
      if (look.style === 'coleta') {
        mesh(head, sphere(0.05), hairMat, 0, 0.035, 0.15);
        mesh(head, capsule(0.033, 0.16), hairMat, 0, -0.07, 0.175, { r: [-0.2, 0, 0] });
      }
  }

  // Cabeza: protección y abrigo, del color de los accesorios.
  const accent = (k = 1) => mat(shade(look.accent, k));
  if (fasta) {
    // Boina caída hacia la derecha del Paul.
    const felt = cloth(BERET);
    mesh(head, cylinder(0.092, 0.1, 0.022, 32), felt, 0.006, 0.111, 0.004, { r: [0, 0, -0.14] });
    mesh(head, sphere(0.115, 32, 20), felt, 0.028, 0.129, 0.006, { s: [1.06, 0.3, 1.02], r: [0, 0, -0.3] });
  }
  if (noel) {
    // Gorro con la punta caída y pompón.
    mesh(head, cap(0.14, 0.34), cloth(RED), 0, 0.03, 0.006, { s: [1.03, 1.05, 1.05], r: [0.12, 0, 0] });
    mesh(head, geo('noel-brim', () => new THREE.TorusGeometry(0.122, 0.024, 10, 32)), cloth(FUR), 0, 0.096, 0.006, { r: [Math.PI / 2 + 0.12, 0, 0] });
    mesh(head, cylinder(0.05, 0.1, 0.1), cloth(RED), 0.018, 0.182, 0.012, { r: [0, 0, -0.3] });
    mesh(head, cylinder(0.016, 0.05, 0.12), cloth(RED), 0.085, 0.228, 0.02, { r: [0, 0, -1.2] });
    mesh(head, sphere(0.036), cloth(FUR), 0.148, 0.205, 0.022);
  }
  if (duque) {
    // Capucha: una esfera abierta por delante, con su ribete.
    const opening = 1.08;
    const radius = 0.162;
    const hood = group(head, 0, 0.006, 0.004);
    hood.rotation.x = 0.1;
    const shell = geo('hood', () => new THREE.SphereGeometry(radius, 40, 24, 0, Math.PI * 2, opening, Math.PI - opening).rotateX(-Math.PI / 2));
    mesh(hood, shell, mat('#146b30', { side: THREE.DoubleSide, roughness: 0.85, emissive: '#063515', emissiveIntensity: 0.3 }), 0, 0, 0);
    mesh(hood, geo('hood-rim', () => new THREE.TorusGeometry(radius * Math.sin(opening), 0.011, 10, 40)), cloth(ROYAL), 0, 0, -radius * Math.cos(opening));
  }
  if (zombi) {
    const bone = mat(BONE, { roughness: 0.6 });
    const hole = mat('#1c0306', { roughness: 1 });
    // Cuencas hundidas, ojos enfermos y uno más pequeño.
    eyes.forEach((eye, i) => {
      const side = i ? 1 : -1;
      mesh(head, geo('socket', () => new THREE.TorusGeometry(0.043, 0.012, 8, 22)), mat('#3f3350'), side * 0.049, 0.008, -0.112, { r: [0, -side * 0.3, 0], s: [0.95, 1.12, 1], shadow: false });
      eye.children[0].material = mat('#e6dd9a', { roughness: 0.2 });
      eye.children[1].material = mat(i ? '#b3161e' : '#c9d0c0', { emissive: i ? '#7a0008' : '#000000' });
      eye.children[2].scale.set(0.45, 0.5, 0.3);
    });
    eyes[0].scale.setScalar(0.82);
    // Boca abierta con dientes rotos y sangre chorreando.
    mesh(head, sphere(0.038), hole, 0.004, -0.068, -0.103, { s: [1.35, 0.8, 0.55], r: [0, 0, 0.14], shadow: false });
    for (const [x, y, h] of [[-0.028, -0.052, 0.022], [-0.006, -0.051, 0.012], [0.024, -0.049, 0.02], [-0.016, -0.087, 0.014], [0.018, -0.082, 0.02]]) {
      mesh(head, rbox(0.009, h, 0.008, 0.002), bone, x, y, -0.127, { shadow: false });
    }
    for (const [x, len] of [[0.028, 0.034], [-0.012, 0.018]]) mesh(head, capsule(0.0065, len), blood(), x, -0.095 - len / 2, -0.093, { r: [-0.45, 0, 0], shadow: false });
    // Trozo de cráneo al aire, pómulos chupados, heridas y cuatro pelos.
    splat(head, -0.064, 0.09, -0.066, 0.056, blood(), [-0.064, 0.09, -0.066]);
    splat(head, -0.068, 0.095, -0.07, 0.04, bone, [-0.068, 0.095, -0.07]);
    for (const side of [-1, 1]) splat(head, side * 0.089, -0.042, -0.084, 0.031, mat('#5f6b55'), [side * 0.089, -0.042, -0.084]).scale.set(0.75, 1.15, 0.2);
    splat(head, 0.085, 0.062, -0.075, 0.022, blood(), [0.085, 0.062, -0.075]);
    splat(head, 0.02, 0.03, 0.128, 0.05, blood(), [0.02, 0.03, 0.128]);
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7;
      mesh(head, capsule(0.0028, 0.05), hairMat, Math.sin(a) * 0.075, 0.125 - (i % 3) * 0.008, 0.02 + Math.cos(a) * 0.06, { r: [Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9], shadow: false });
    }
  }
  if (look.skin === 'retro2016') {
    // Peinado alto: los lados cortos y el pelo peinado hacia arriba.
    sideHair();
    mesh(head, cap(0.136, 0.3), hairMat, 0, 0.012, 0.006, { s: [1, 1.12, 1.03], r: [0.18, 0, 0] });
    // Una sola pieza: se estira hacia arriba y sube más por delante.
    const quiff = geo('quiff', () => {
      const g = new THREE.SphereGeometry(0.112, 36, 26);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y <= 0) continue;
        const k = y / 0.112;
        const front = Math.max(0, -p.getZ(i) / 0.112);
        p.setY(i, y * (1.05 + front * 0.75));
        p.setZ(i, p.getZ(i) - k * k * 0.018);
      }
      g.computeVertexNormals();
      return g;
    });
    mesh(head, quiff, hairMat, 0, 0.088, 0.004, { s: [1.06, 1, 1.08] });
  }
  if (look.skin === 'ronaldo') {
    mesh(head, sphere(0.058), hairMat, 0.012, 0.142, -0.058, { s: [1.3, 0.8, 1.15], r: [-0.45, 0, -0.15] });
    mesh(head, sphere(0.036), hairMat, 0.038, 0.168, -0.072, { s: [1.3, 0.8, 1], r: [-0.6, 0, -0.35] });
  }
  switch (fasta || noel || duque || zombi || kit ? 'ninguno' : look.hat) {
    case 'gorra':
      mesh(head, cap(0.14, 0.38), accent(), 0, 0.026, 0.005, { s: [1.03, 1.05, 1.05], r: [0.12, 0, 0] });
      mesh(head, rbox(0.13, 0.016, 0.1, 0.007), accent(0.7), 0, 0.082, -0.165, { r: [-0.1, 0, 0] });
      break;
    case 'casco':
      mesh(head, cap(0.152, 0.43), mat(look.accent, { roughness: 0.3, metalness: 0.2 }), 0, 0.028, 0.008, { s: [1.02, 1.05, 1.08], r: [0.16, 0, 0] });
      mesh(head, rbox(0.03, 0.02, 0.26, 0.008), mat('#ffffff'), 0, 0.185, 0.015);
      for (const side of [-1, 1]) mesh(head, capsule(0.006, 0.12), mat('#2a2440'), side * 0.128, -0.045, -0.02, { r: [0.3, 0, side * 0.12] });
      break;
    case 'gorro':
      mesh(head, cap(0.142, 0.4), accent(), 0, 0.028, 0.012, { s: [1.03, 1.2, 1.06], r: [0.2, 0, 0] });
      mesh(head, geo('fold', () => new THREE.TorusGeometry(0.131, 0.017, 10, 30)), accent(0.7), 0, 0.072, 0.01, { r: [Math.PI / 2 + 0.2, 0, 0], s: [1.02, 1.04, 1] });
      mesh(head, sphere(0.035), mat('#ffffff'), 0, 0.2, 0.05);
      break;
    case 'auriculares':
      mesh(head, geo('band', () => new THREE.TorusGeometry(0.152, 0.012, 8, 30, Math.PI)), mat('#2a2440'), 0, 0.01, 0.01);
      for (const side of [-1, 1]) mesh(head, cylinder(0.048, 0.048, 0.045), accent(), side * 0.147, -0.005, 0.01, { r: [0, 0, Math.PI / 2] });
      break;
  }

  // Equipo, sujeto con correas sobre el cuerpo.
  const back = 0.18 * wide * belly;
  const straps = () => {
    for (const side of [-1, 1]) mesh(torso, rbox(0.04, 0.3, 0.025, 0.008), accent(0.6), side * 0.1 * wide, 0.25, -back + 0.005, { r: [-0.14, 0, side * 0.08] });
  };
  const extra = duque || zombi || kit ? 'ninguno' : look.extra;
  if (extra === 'mochila') {
    mesh(torso, rbox(0.3, 0.32, 0.15, 0.06), accent(), 0, 0.22, back + 0.05);
    mesh(torso, rbox(0.2, 0.13, 0.05, 0.02), accent(0.7), 0, 0.15, back + 0.14);
    straps();
  } else if (extra === 'paracaidas') {
    mesh(torso, rbox(0.34, 0.37, 0.18, 0.08), accent(), 0, 0.23, back + 0.07);
    mesh(torso, rbox(0.26, 0.09, 0.04, 0.015), mat('#ffffff'), 0, 0.31, back + 0.165);
    straps();
    mesh(torso, rbox(0.24, 0.035, 0.025, 0.008), accent(0.6), 0, 0.24, -back - 0.004);
  } else if (extra === 'chaleco') {
    const vest = mat(look.accent, { side: THREE.DoubleSide, roughness: 0.6 });
    mesh(trunk, geo('vest', () => new THREE.CylinderGeometry(0.215, 0.238, 0.3, 32, 1, true)), vest, 0, 0.2, 0, { s: [1, 1, 0.84] });
    mesh(torso, rbox(0.022, 0.28, 0.012, 0.004), mat('#ffffff'), 0, 0.2, -back - 0.016);
  }

  if (zombi) for (const limb of [...arms, ...legs]) {
    limb.scale.x *= 0.74;
    limb.scale.z *= 0.74;
  }

  let phase = Math.random() * 10;
  let blinkIn = 1 + Math.random() * 3;
  let time = 0;
  let air = 0;
  let tumble = 0;
  let kickTime = 9;
  let trickKind = 0;
  let trickTime = 0;
  let landed = 0;
  let wasGrounded = true;
  // Muelle de inercia: el tronco y la cabeza se quedan atrás al acelerar o frenar.
  let lean = 0;
  let leanSpeed = 0;
  let lastSpeed = 0;

  function update(dt, { speed = 0, grounded = true, vy = 0, emote = 0, tumbling = false } = {}) {
    time += dt;
    air += ((grounded ? 0 : 1) - air) * Math.min(1, dt * 12);
    tumble += ((tumbling ? 1 : 0) - tumble) * Math.min(1, dt * (tumbling ? 18 : 5));
    kickTime += dt;
    if (grounded && !wasGrounded) landed = 1;
    wasGrounded = grounded;
    landed *= Math.exp(-dt * 7);
    const accel = (speed - lastSpeed) / Math.max(dt, 0.001);
    lastSpeed = speed;
    leanSpeed += (-lean * 90 - leanSpeed * 9 + Math.max(-40, Math.min(40, accel)) * 0.35) * dt;
    lean = Math.max(-0.35, Math.min(0.35, lean + leanSpeed * dt));

    const run = Math.min(1, speed / 6);
    const freefall = !grounded && vy < -13;
    phase += dt * (3 + speed * 1.15);
    const swing = Math.sin(phase) * run;

    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1;
      const side = i ? 1 : -1;
      const legAir = i ? -0.25 : 0.75;
      legs[i].rotation.set(swing * s * 0.75 * (1 - air) + air * legAir + landed * 0.5, 0, 0);
      legs[i].userData.knee.rotation.x = -(Math.max(0, -Math.sin(phase) * s) * run * 1.3 * (1 - air) + air * 0.9 + landed * 1.1);
      arms[i].rotation.set(-swing * s * 0.8 * (1 - air) - air * 0.5, 0, side * (0.09 + air * 0.6));
      arms[i].userData.elbow.rotation.x = 0.15 + run * 0.75 + air * 0.4;
    }
    body.position.set(0, Math.abs(Math.cos(phase)) * 0.045 * run * (1 - air) - landed * 0.09, 0);
    body.rotation.set(-run * 0.11 - lean * 0.6, 0, 0);
    torso.rotation.set(lean * 0.5, swing * 0.12, 0);
    torso.scale.y = 1 + Math.sin(time * 1.9) * 0.008;
    head.rotation.set(lean * 0.4 + Math.sin(time * 1.1) * 0.015, Math.sin(time * 0.6) * 0.1 * (1 - run), 0);
    head.position.y = HEAD_Y - landed * 0.025;

    if (zombi) {
      // Brazos al frente, cabeza ladeada y el cuerpo encorvado.
      for (let i = 0; i < 2; i++) {
        arms[i].rotation.x += (1.25 + Math.sin(time * 2.3 + i * 2) * 0.12) * (1 - air);
        arms[i].userData.elbow.rotation.x = 0.3;
      }
      head.rotation.z = 0.22 + Math.sin(time * 1.4) * 0.09;
      body.rotation.z = Math.sin(time * 1.7) * 0.045;
      torso.rotation.x -= 0.12;
    }

    if (freefall) {
      // Postura de caída libre: boca abajo, brazos y piernas abiertos.
      body.rotation.x = -1.15;
      body.position.set(0, 0.45, 0.6);
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        arms[i].rotation.set(0.2 + Math.sin(time * 14 + i) * 0.08, 0, side * 2);
        arms[i].userData.elbow.rotation.x = 0.7;
        legs[i].rotation.set(-0.15 + Math.sin(time * 12 + i * 2) * 0.08, 0, side * 0.3);
        legs[i].userData.knee.rotation.x = -0.6;
      }
      head.rotation.x = 0.8;
    } else if (emote === 1) {
      arms[1].rotation.set(0, 0, 2.5 + Math.sin(time * 9) * 0.3);
      arms[1].userData.elbow.rotation.x = 0.5;
    } else if (emote === 2) {
      const beat = time * 7;
      body.position.y = Math.abs(Math.sin(beat)) * 0.07;
      body.rotation.z = Math.sin(beat * 0.5) * 0.12;
      body.rotation.y = Math.sin(beat * 0.25) * 0.6;
      for (let i = 0; i < 2; i++) {
        arms[i].rotation.set(0.6 + Math.sin(beat + i * Math.PI) * 0.5, 0, (i ? 1 : -1) * 0.5);
        arms[i].userData.elbow.rotation.x = 1.5;
      }
    } else if (emote === 3) {
      arms[0].rotation.set(0, 0, -2.7 + Math.sin(time * 8) * 0.15);
      arms[1].rotation.set(0, 0, 2.7 - Math.sin(time * 8) * 0.15);
    }

    if (kickTime < 0.42) {
      const k = Math.sin((kickTime / 0.42) * Math.PI);
      legs[1].rotation.x = k * 1.7;
      legs[1].userData.knee.rotation.x = -(1 - k) * 0.9 * k;
      body.rotation.x += k * 0.22;
      arms[0].rotation.x = k * 0.8;
      arms[1].rotation.x = -k * 0.6;
    }

    if (tumble > 0.02) {
      // Pierde el equilibrio: gira sobre su centro y agita las extremidades.
      const spin = -tumble * (0.9 + Math.sin(time * 9) * 0.25);
      body.rotation.x += spin;
      body.rotation.z += Math.sin(time * 11) * 0.35 * tumble;
      body.position.z -= Math.sin(spin) * 0.75;
      body.position.y += (1 - Math.cos(spin)) * 0.75;
      for (let i = 0; i < 2; i++) {
        arms[i].rotation.x += Math.sin(time * 19 + i * 3) * 1.2 * tumble;
        arms[i].rotation.z += (i ? 1 : -1) * 1.1 * tumble;
        legs[i].rotation.x += Math.sin(time * 16 + i * 3) * 0.7 * tumble;
      }
    }

    if (trickKind) {
      trickTime += dt * (grounded ? LAND_RATE : 1);
      if (trickTime >= TRICK_SECONDS) trickKind = 0;
      else {
        // Gira sobre el centro del cuerpo: recogido en los mortales, abierto en el giro.
        const turn = trickAngles(trickKind, trickTime);
        const center = 0.85;
        const tuck = Math.sin((trickTime / TRICK_SECONDS) * Math.PI) ** 2;
        // Se pasa de la postura que traía a la del truco poco a poco, sin saltos.
        const to = (from, goal) => from + (goal - from) * tuck;
        body.rotation.x += turn.pitch;
        body.rotation.y += turn.yaw;
        body.rotation.z += turn.roll;
        body.position.z -= Math.sin(turn.pitch) * center;
        body.position.x += Math.sin(turn.roll) * center;
        body.position.y += (2 - Math.cos(turn.pitch) - Math.cos(turn.roll)) * center;
        for (let i = 0; i < 2; i++) {
          const side = i ? 1 : -1;
          const arm = arms[i].rotation;
          const leg = legs[i].rotation;
          if (trickKind === 5) {
            arm.set(to(arm.x, 0), 0, to(arm.z, side * 1.6));
            leg.set(to(leg.x, 0), 0, to(leg.z, side * 0.45));
          } else {
            const elbow = arms[i].userData.elbow.rotation;
            const knee = legs[i].userData.knee.rotation;
            arm.set(to(arm.x, 1.3), 0, to(arm.z, side * 0.15));
            elbow.x = to(elbow.x, 1.6);
            leg.x = to(leg.x, 1.7);
            knee.x = to(knee.x, -2);
          }
        }
      }
    }

    if (cape) cape.rotation.x = -(0.08 + run * 0.6 + air * 0.5 + Math.sin(time * (3 + run * 9)) * (0.03 + run * 0.09));

    blinkIn -= dt;
    const closed = blinkIn < 0.1;
    if (blinkIn < 0) blinkIn = 2 + Math.random() * 4;
    for (const eye of eyes) eye.scale.y = closed ? 0.1 : 1;
  }

  return { group: root, body, torso, head, arms, legs, update, kick: () => { kickTime = 0; }, trick: (kind) => { trickKind = kind; trickTime = 0; }, dispose: () => {} };
}

export function makeLabel(text, color = '#ffffff', scale = 1) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = '700 52px "Barlow Condensed", "Trebuchet MS", sans-serif';
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 60;
  canvas.height = 80;
  ctx.font = font;
  ctx.fillStyle = 'rgba(30,20,60,0.62)';
  ctx.beginPath();
  ctx.roundRect(2, 2, canvas.width - 4, 76, 38);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, 43);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set((canvas.width / 80) * 0.26 * scale, 0.26 * scale, 1);
  sprite.userData.dispose = () => {
    texture.dispose();
    sprite.material.dispose();
  };
  return sprite;
}

// Retratos para la interfaz (un renderizador pequeño aparte, con caché).
let studio = null;
const portraits = new Map();
export function portrait(look) {
  const key = JSON.stringify(look);
  if (portraits.has(key)) return portraits.get(key);
  if (!studio) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(128, 128);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x55505c, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(2, 3, -3);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
    camera.position.set(0.5, 1.52, -1.85);
    camera.lookAt(0, 1.39, 0);
    studio = { renderer, scene, camera };
  }
  const paul = createPaul(look);
  studio.scene.add(paul.group);
  studio.renderer.render(studio.scene, studio.camera);
  const url = studio.renderer.domElement.toDataURL();
  studio.scene.remove(paul.group);
  paul.dispose();
  portraits.set(key, url);
  return url;
}
