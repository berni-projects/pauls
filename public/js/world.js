// Modelos 3D de las plataformas y del recorrido.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, platformPose, hazardPose } from '/shared/course.js';
import { crumbleState, CRUMBLE_DELAY } from '/shared/physics.js';
import { toon, makeLabel } from './paul.js';
import { createClouds, createBalloon } from './sky.js';

const THEMES = [
  { top: '#6fd655', trim: '#4fbf4a', side: '#b0764a', rock: '#8a5a43', decor: 'meadow' },
  { top: '#ff9fcf', trim: '#fff0f8', side: '#f2c58c', rock: '#c2815e', decor: 'candy' },
  { top: '#f2fbff', trim: '#cdefff', side: '#7fb9e0', rock: '#4f7fb5', decor: 'ice' },
  { top: '#f7b94a', trim: '#e88b35', side: '#a85b4a', rock: '#75405a', decor: 'autumn' },
  { top: '#5a4a63', trim: '#ff7043', side: '#40303f', rock: '#2c2030', decor: 'volcano' },
  { top: '#7b6cff', trim: '#b9a8ff', side: '#3b3280', rock: '#262058', decor: 'stars' },
  { top: '#ffe27a', trim: '#ffffff', side: '#e2a93b', rock: '#a9742e', decor: 'goal' },
];

const vertexMat = new THREE.MeshLambertMaterial({ vertexColors: true });

// Junta piezas coloreadas en una sola geometría (una llamada de dibujo por plataforma).
class Kit {
  parts = [];
  add(geometry, color, x = 0, y = 0, z = 0, { s, r } = {}) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.deleteAttribute('uv');
    if (s) g.scale(...s);
    if (r) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...r)));
    g.translate(x, y, z);
    const c = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
  }
  mesh() {
    const merged = mergeGeometries(this.parts);
    for (const p of this.parts) p.dispose();
    const m = new THREE.Mesh(merged, vertexMat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}

const G = {
  blob: new THREE.IcosahedronGeometry(1, 1),
  ball: new THREE.SphereGeometry(1, 10, 8),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 8),
  gem: new THREE.OctahedronGeometry(1),
};

function rockUnder(rand, w, l, depth) {
  const g = new THREE.CylinderGeometry(1, 0.12, 1, 12, 4);
  const p = g.attributes.position;
  const jitter = new Map();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
    if (!jitter.has(key)) jitter.set(key, y > 0.45 ? 1 : 0.72 + rand() * 0.45);
    const k = jitter.get(key);
    p.setXYZ(i, x * k * w, y * depth, z * k * l);
  }
  const flatShaded = g.toNonIndexed();
  flatShaded.computeVertexNormals();
  g.dispose();
  return flatShaded;
}

function decorate(kit, rand, theme, x, z, big) {
  const s = big ? 1 : 0.55;
  const pick = rand();
  const box = (w, h, d, color, bx, by, bz, opts) => kit.add(new THREE.BoxGeometry(w, h, d), color, bx, by, bz, opts);
  switch (theme.decor) {
    case 'meadow':
      if (big && pick < 0.6) {
        kit.add(G.cyl, '#8b5a36', x, 0.7, z, { s: [0.18, 1.4, 0.18] });
        kit.add(G.blob, '#3fae4d', x, 1.85, z, { s: [0.9, 0.85, 0.9] });
        kit.add(G.blob, '#58c85a', x + 0.35, 2.35, z, { s: [0.55, 0.5, 0.55] });
        for (let i = 0; i < 5; i++) kit.add(G.ball, '#ff4d5e', x + Math.sin(i * 1.9) * 0.82, 1.7 + Math.cos(i) * 0.35, z + Math.cos(i * 1.9) * 0.82, { s: [0.1, 0.1, 0.1] });
      } else {
        const petal = ['#ffffff', '#ff7ab8', '#ffd84a'][Math.floor(rand() * 3)];
        kit.add(G.cyl, '#3f9e44', x, 0.12, z, { s: [0.025, 0.24, 0.025] });
        for (let i = 0; i < 5; i++) kit.add(G.ball, petal, x + Math.sin(i * 1.256) * 0.08, 0.26, z + Math.cos(i * 1.256) * 0.08, { s: [0.065, 0.03, 0.065] });
        kit.add(G.ball, '#ffb52e', x, 0.28, z, { s: [0.05, 0.04, 0.05] });
      }
      break;
    case 'candy': {
      const colors = ['#ff5a8a', '#5ad1ff', '#ffd43b', '#8dea6b'];
      const c = colors[Math.floor(rand() * 4)];
      kit.add(G.cyl, '#ffffff', x, 0.7 * s, z, { s: [0.07 * s, 1.4 * s, 0.07 * s] });
      kit.add(G.cyl, c, x, 1.6 * s, z, { s: [0.55 * s, 0.18 * s, 0.55 * s], r: [Math.PI / 2, 0, 0] });
      kit.add(G.cyl, '#ffffff', x, 1.6 * s, z, { s: [0.33 * s, 0.2 * s, 0.33 * s], r: [Math.PI / 2, 0, 0] });
      kit.add(G.cyl, c, x, 1.6 * s, z, { s: [0.15 * s, 0.22 * s, 0.15 * s], r: [Math.PI / 2, 0, 0] });
      break;
    }
    case 'ice':
      if (big && pick < 0.5) {
        kit.add(G.cyl, '#7a5236', x, 0.3, z, { s: [0.16, 0.6, 0.16] });
        [0.9, 0.72, 0.52].forEach((r, i) => {
          kit.add(G.cone, '#2f8f76', x, 1 + i * 0.55, z, { s: [r, 0.9, r] });
          kit.add(G.cone, '#f5fdff', x, 1.25 + i * 0.55, z, { s: [r * 0.55, 0.45, r * 0.55] });
        });
      } else {
        kit.add(G.gem, '#8fdcff', x, 0.35 * s * 1.6, z, { s: [0.2 * s, 0.65 * s, 0.2 * s], r: [0, rand() * 3, 0.15] });
        kit.add(G.gem, '#d5f5ff', x + 0.18 * s, 0.2 * s, z, { s: [0.13 * s, 0.4 * s, 0.13 * s], r: [0, 0, -0.45] });
      }
      break;
    case 'autumn':
      if (big && pick < 0.6) {
        kit.add(G.cyl, '#6d4230', x, 0.8, z, { s: [0.16, 1.6, 0.16] });
        kit.add(G.blob, '#f26b3a', x, 2, z, { s: [0.95, 0.75, 0.95] });
        kit.add(G.blob, '#ffb13b', x - 0.3, 2.45, z + 0.2, { s: [0.55, 0.5, 0.55] });
      } else {
        kit.add(G.ball, '#ff8a2a', x, 0.2 * s, z, { s: [0.28 * s, 0.22 * s, 0.28 * s] });
        kit.add(G.cyl, '#4d7a34', x, 0.44 * s, z, { s: [0.035 * s, 0.14 * s, 0.035 * s] });
      }
      break;
    case 'volcano':
      kit.add(G.cone, '#2a1d2c', x, 0.45 * s * 1.4, z, { s: [0.35 * s, 1.3 * s, 0.35 * s] });
      kit.add(G.gem, '#ff6a2a', x + 0.3 * s, 0.2, z, { s: [0.14, 0.24, 0.14], r: [0, 0, -0.3] });
      kit.add(G.gem, '#ffc43d', x - 0.22 * s, 0.14, z + 0.1, { s: [0.1, 0.17, 0.1], r: [0.2, 0, 0.3] });
      break;
    default:
      kit.add(G.cyl, '#8c7cf0', x, 0.45 * s, z, { s: [0.06, 0.9 * s, 0.06] });
      kit.add(G.gem, '#ffe66d', x, 1.15 * s, z, { s: [0.24 * s, 0.34 * s, 0.24 * s] });
      kit.add(G.gem, '#ffffff', x, 1.15 * s, z, { s: [0.34 * s, 0.1 * s, 0.1 * s] });
  }
}

function buildPlatform(p, seed) {
  const rand = rng(seed + p.i * 131);
  const theme = THEMES[p.section];
  const kit = new Kit();
  const { w, l, h } = p;
  let top = theme.top;
  let trim = theme.trim;
  let side = theme.side;
  if (p.type === 'moving') { top = '#d99a57'; trim = '#ffd43b'; side = '#8a5a36'; }
  if (p.type === 'dive') { top = '#5ad1ff'; trim = '#ffd43b'; side = '#2b8fd0'; }
  if (p.type === 'crumble') { top = '#c9bba8'; trim = '#a5957f'; side = '#8d7d6b'; }
  if (p.type === 'boost') { top = '#2c3560'; trim = '#3df0ff'; side = '#1d2344'; }
  if (p.type === 'bounce') { top = '#e8435a'; trim = '#ffffff'; side = '#b8304a'; }

  if (p.type === 'crumble') {
    // Losas separadas y agrietadas.
    const nx = 2, nz = Math.max(2, Math.round(l / 1.8));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x = -w / 2 + (w / nx) * (i + 0.5);
        const z = -l / 2 + (l / nz) * (j + 0.5);
        const shadeColor = rand() < 0.5 ? top : '#bcae9a';
        kit.add(new RoundedBoxGeometry(w / nx - 0.07, 0.5, l / nz - 0.07, 2, 0.08), shadeColor, x, -0.25, z);
        kit.add(G.cyl, '#5d5044', x + (rand() - 0.5) * 0.5, -0.002, z, { s: [0.018, 0.012, 0.45], r: [0, rand() * 3, 0] });
        kit.add(G.gem, side, x, -0.75, z, { s: [0.35, 0.45, 0.35] });
      }
    }
  } else {
    kit.add(new RoundedBoxGeometry(w, 0.36, l, 3, 0.14), top, 0, -0.18, 0);
    kit.add(new RoundedBoxGeometry(w * 0.93, h - 0.2, l * 0.93, 2, 0.12), side, 0, -0.26 - (h - 0.2) / 2, 0);
    const depth = Math.min(w, l) * (0.55 + rand() * 0.3) + 0.6;
    const under = rockUnder(rand, w * 0.45, l * 0.45, depth);
    kit.add(under, theme.rock, 0, -h - depth / 2 + 0.1, 0);
    under.dispose();
    // Borde orgánico.
    const perimeter = 2 * (w + l);
    for (let d = 0; d < perimeter; d += 0.55) {
      let x, z;
      if (d < w) { x = d - w / 2; z = -l / 2; }
      else if (d < w + l) { x = w / 2; z = d - w - l / 2; }
      else if (d < 2 * w + l) { x = w / 2 - (d - w - l); z = l / 2; }
      else { x = -w / 2; z = l / 2 - (d - 2 * w - l); }
      const r = 0.13 + rand() * 0.11;
      kit.add(G.blob, trim, x * (1 - 0.14 / w), -0.27, z * (1 - 0.14 / l), { s: [r, r * (0.7 + rand()), r] });
    }
    for (let i = 0; i < 4; i++) {
      kit.add(G.gem, theme.rock, (rand() - 0.5) * w, -h - depth - rand() * 1.5, (rand() - 0.5) * l, { s: [0.15 + rand() * 0.25, 0.2 + rand() * 0.3, 0.15 + rand() * 0.2] });
    }
  }

  if (['normal', 'checkpoint', 'start', 'finish', 'run', 'spinner'].includes(p.type)) {
    const big = p.type === 'start' || p.type === 'checkpoint' || p.type === 'finish';
    if (big) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) decorate(kit, rand, theme, sx * (w / 2 - 0.9), sz * (l / 2 - 0.9), true);
    }
    const n = p.type === 'start' ? 22 : big ? 8 : p.type === 'run' ? 6 : 3;
    for (let i = 0; i < n; i++) {
      const sx = rand() < 0.5 ? -1 : 1;
      decorate(kit, rand, theme, sx * (w / 2 - 0.25), (rand() - 0.5) * (l - 0.8), false);
    }
    if (theme.decor === 'meadow' || theme.decor === 'autumn') {
      const n2 = Math.round(w * l * 0.5);
      for (let i = 0; i < n2; i++) kit.add(G.cone, trim, (rand() - 0.5) * (w - 0.5), 0.05, (rand() - 0.5) * (l - 0.5), { s: [0.03, 0.09, 0.03] });
    }
  }

  if (p.type === 'dive') {
    // Franjas de peligro hacia el borde.
    for (let k = 0; k < 6; k++) {
      const z = -l / 2 + 0.35 + k * 0.75;
      for (const sx of [-1, 1]) kit.add(new THREE.BoxGeometry(w * 0.42, 0.012, 0.3), k < 3 ? '#ffd43b' : '#ffffff', sx * w * 0.19, 0.008, z, { r: [0, sx * 0.5, 0] });
    }
  }
  if (p.type === 'run') {
    for (let z = -l / 2 + 1; z < l / 2 - 0.5; z += 1.4) kit.add(new THREE.BoxGeometry(w * 0.55, 0.012, 0.6), '#ead9b0', 0, 0.006, z);
  }
  if (p.type === 'moving') {
    for (let z = -l / 2 + 0.5; z < l / 2; z += 0.55) kit.add(new THREE.BoxGeometry(w - 0.3, 0.012, 0.045), '#8a5a36', 0, 0.006, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.add(G.cyl, '#ffd43b', sx * (w / 2 - 0.18), 0.04, sz * (l / 2 - 0.18), { s: [0.11, 0.08, 0.11] });
  }

  const node = new THREE.Group();
  const base = kit.mesh();
  node.add(base);
  node.rotation.y = p.yaw;
  node.position.set(p.x, p.y, p.z);
  return node;
}

function boardTexture(draw, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

export function createCourseView(course) {
  const root = new THREE.Group();
  const rand = rng(course.seed + 5);
  const nodes = [];
  const animated = [];
  const flags = new Map();
  const springs = new Map();

  for (const p of course.platforms) {
    // Las puertas de la caída libre no tienen suelo.
    const node = p.type === 'gate' ? new THREE.Group() : buildPlatform(p, course.seed);
    nodes.push(node);
    root.add(node);

    if (p.type === 'bounce') {
      const pad = new THREE.Group();
      node.add(pad);
      add(pad, new THREE.TorusGeometry(p.w * 0.38, 0.16, 12, 32), toon('#ffffff'), 0, 0.08, 0).rotation.x = Math.PI / 2;
      add(pad, new THREE.CylinderGeometry(p.w * 0.36, p.w * 0.36, 0.1, 32), toon('#ffd43b', { emissive: '#7a5200' }), 0, 0.01, 0);
      add(pad, new THREE.TorusGeometry(p.w * 0.19, 0.035, 8, 32), toon('#ff7a1a'), 0, 0.075, 0).rotation.x = Math.PI / 2;
      springs.set(p.i, { pad, t: 9 });
    }
    if (p.type === 'boost') {
      const shape = new THREE.Shape();
      [[-1, -0.25], [0, 0.45], [1, -0.25], [1, -0.65], [0, 0.05], [-1, -0.65]].forEach(([x, y], i) => shape[i ? 'lineTo' : 'moveTo'](x, y));
      const chevron = new THREE.ShapeGeometry(shape);
      for (let k = 0; k < 5; k++) {
        const m = new THREE.Mesh(chevron, new THREE.MeshBasicMaterial({ color: '#3df0ff', transparent: true }));
        m.rotation.x = -Math.PI / 2;
        m.position.set(0, 0.015, p.l / 2 - 1.4 - k * 2);
        node.add(m);
        animated.push((t) => { m.material.opacity = 0.3 + 0.7 * Math.max(0, Math.sin(t * 7 - k * 1.1)); });
      }
    }
    if (p.type === 'spinner') {
      add(node, new THREE.CylinderGeometry(0.3, 0.42, 0.75, 16), toon('#4b4f73'), 0, 0.37, 0);
      add(node, new THREE.SphereGeometry(0.28, 16, 12), toon('#ffd43b'), 0, 0.82, 0);
      const bar = new THREE.Group();
      bar.position.y = 0.55;
      node.add(bar);
      const len = p.spinner.len;
      const seg = (len * 2) / 10;
      for (let k = 0; k < 10; k++) {
        const c = add(bar, new THREE.CylinderGeometry(0.17, 0.17, seg, 12), toon(k % 2 ? '#ffffff' : '#ff4763'), -len + seg * (k + 0.5), 0, 0);
        c.rotation.z = Math.PI / 2;
      }
      for (const s of [-1, 1]) add(bar, new THREE.SphereGeometry(0.24, 16, 12), toon('#ff4763'), s * len, 0, 0);
      // El ángulo de la física es en coordenadas del mundo.
      animated.push((t) => { bar.rotation.y = p.spinner.speed * t + p.spinner.phase - p.yaw; });
    }
    if (p.type === 'moving') {
      const glow = new THREE.Mesh(new THREE.TorusGeometry(Math.min(p.w, p.l) * 0.33, 0.07, 8, 32), new THREE.MeshBasicMaterial({ color: '#7df9ff', transparent: true, opacity: 0.8 }));
      glow.rotation.x = Math.PI / 2;
      glow.position.y = -p.h - 0.5;
      node.add(glow);
      animated.push((t) => glow.scale.setScalar(1 + Math.sin(t * 6) * 0.1));
    }
    if (p.type === 'checkpoint') {
      const number = course.checkpoints.indexOf(p.i);
      const x = -p.w / 2 + 0.5;
      add(node, new THREE.CylinderGeometry(0.08, 0.1, 3.4, 10), toon('#eef0ff'), x, 1.7, 0);
      add(node, new THREE.SphereGeometry(0.17, 12, 10), toon('#ffd43b'), x, 3.48, 0);
      const geometry = new THREE.PlaneGeometry(1.5, 0.95, 12, 4);
      geometry.translate(0.75, 0, 0);
      const flag = add(node, geometry, toon('#ff5a6e', { side: THREE.DoubleSide }).clone(), x + 0.05, 2.85, 0);
      const base = geometry.attributes.position.array.slice();
      animated.push((t) => {
        const pos = geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(base[i * 3] * 4 - t * 6) * 0.14 * base[i * 3]);
        pos.needsUpdate = true;
        geometry.computeVertexNormals();
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.07, 8, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.05;
      node.add(ring);
      const label = makeLabel(`CONTROL ${number}`, '#ffffff', 2);
      label.position.set(0, 3.9, 0);
      node.add(label);
      flags.set(p.i, { flag, ring });
    }
    if (p.type === 'finish') buildFinish(node, p, animated);
  }

  if (course.freefall) buildShaft(root, course, flags, animated);

  // Arco de salida.
  const start = nodes[0];
  const sp = course.platforms[0];
  buildArch(start, -sp.l / 2 + 0.6, 'SKY PAULS', '#4a7dff', '#ffffff');

  // Caída libre: diana de aterrizaje, aros que marcan la trayectoria y drones.
  course.platforms.forEach((p, i) => {
    if (p.type !== 'dive') return;
    const land = course.platforms[i + 1];
    [[5.4, '#ff4f86'], [3.6, '#ffffff'], [1.8, '#ffd43b']].forEach(([r, color], k) => {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }));
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.02 + k * 0.006;
      nodes[land.i].add(disc);
    });
    for (let k = 1; k <= 3; k++) {
      const f = k / 4;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.14, 8, 48), new THREE.MeshBasicMaterial({ color: '#ffd43b', transparent: true, opacity: 0.8 }));
      ring.rotation.x = Math.PI / 2;
      // La altura cae más rápido que el avance al principio y luego se estabiliza.
      ring.position.set(p.x + (land.x - p.x) * (0.2 + f * 0.7), p.y + (land.y - p.y) * f, p.z + (land.z - p.z) * (0.2 + f * 0.7));
      root.add(ring);
      animated.push((t) => ring.scale.setScalar(1 + Math.sin(t * 4 - k) * 0.05));
    }
  });
  for (const h of course.hazards) {
    const drone = new THREE.Group();
    add(drone, new THREE.SphereGeometry(0.55, 20, 14), toon('#9b5cff', { roughness: 0.4 }));
    add(drone, new THREE.SphereGeometry(0.2, 12, 10), new THREE.MeshBasicMaterial({ color: '#ff3b30' }), 0, 0, 0.45);
    const rotors = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => {
      add(drone, new THREE.BoxGeometry(1.1, 0.07, 0.07), toon('#ffffff'), sx * 0.42, 0.1, sz * 0.42).rotation.y = -sx * sz * Math.PI / 4;
      return add(drone, new THREE.BoxGeometry(0.9, 0.025, 0.09), toon('#ffd43b'), sx * 0.82, 0.22, sz * 0.82);
    });
    root.add(drone);
    animated.push((t) => {
      const q = hazardPose(h, t);
      drone.position.set(q.x, q.y, q.z);
      for (const r of rotors) r.rotation.y = t * 30;
    });
  }

  // Islas lejanas decorativas, globos y cristales.
  const length = -course.platforms[course.finishIndex].z;
  const xs = course.platforms.map((p) => p.x);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const centerX = (minX + maxX) / 2;
  for (let k = 0; k < 46; k++) {
    const p = course.platforms[Math.floor(rand() * course.platforms.length)];
    const sideX = rand() < 0.5 ? -1 : 1;
    const x = p.x + sideX * (28 + rand() * 60);
    const z = p.z + (rand() - 0.5) * 40;
    if (course.platforms.some((q) => Math.hypot(q.x - x, q.z - z) < 24)) continue;
    const size = 5 + rand() * 9;
    const island = buildPlatform({ i: 900 + k, type: 'checkpoint', x, y: p.y - 14 + rand() * 24, z, w: size, l: size * (0.7 + rand() * 0.6), h: 1.8, yaw: rand() * 6, section: p.section }, course.seed);
    island.children[0].castShadow = false;
    island.updateMatrix();
    root.add(island);
  }
  const balloonColors = [['#ff5a6e', '#ffffff'], ['#4a7dff', '#ffd43b'], ['#9b5cff', '#ff9fcf'], ['#2fc6d6', '#ffffff']];
  for (let k = 0; k < 10; k++) {
    const b = createBalloon(...balloonColors[k % 4]);
    const p = course.platforms[Math.floor((k + 0.5) * course.platforms.length / 10)];
    const y = p.y + 8 + rand() * 14;
    b.position.set(p.x + (k % 2 ? 1 : -1) * (20 + rand() * 25), y, p.z);
    root.add(b);
    animated.push((t) => { b.position.y = y + Math.sin(t * 0.5 + k) * 2; b.rotation.y = t * 0.1 + k; });
  }
  const minY = Math.min(...course.platforms.map((p) => p.y));
  root.add(createClouds(length + 250, Math.max(260, (maxX - minX) / 2 + 180), centerX, course.platforms, minY));

  const reached = new Set();
  return {
    root,
    reachCheckpoint(i) {
      const f = flags.get(i);
      if (!f || reached.has(i)) return false;
      reached.add(i);
      f.flag.material.color.set('#43e06f');
      f.ring.material.color.set('#43e06f');
      return true;
    },
    bounce(i) {
      const s = springs.get(i);
      if (s) s.t = 0;
    },
    update(dt, t, world) {
      for (const p of course.platforms) {
        const node = nodes[p.i];
        if (p.move) {
          const pose = platformPose(p, t);
          node.position.set(pose.x, pose.y, pose.z);
        }
        if (p.type === 'crumble') {
          const state = crumbleState(world, p.i, t);
          node.visible = true;
          node.position.set(p.x, p.y, p.z);
          if (state === 'shaking') {
            node.position.x += Math.sin(t * 70) * 0.05;
            node.position.z += Math.cos(t * 83) * 0.05;
          } else if (state === 'gone') {
            const fall = t - world.crumble.get(p.i) - CRUMBLE_DELAY;
            node.position.y -= fall * fall * 16;
            node.visible = fall < 1.1;
          }
        }
      }
      for (const s of springs.values()) {
        s.t += dt;
        s.pad.scale.y = 1 + Math.sin(s.t * 30) * Math.exp(-s.t * 7) * 4;
      }
      for (const fn of animated) fn(t);
    },
    dispose() {
      root.traverse((o) => {
        if (o.isSprite) o.userData.dispose?.();
        else if (o.geometry && !Object.values(G).includes(o.geometry)) o.geometry.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
    },
  };
}

// Todo lo que hay dentro del pozo de la caída libre.
function buildShaft(root, course, flags, animated) {
  const shaft = course.freefall;
  const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide, depthWrite: opacity >= 1 });
  const torus = (radius, tube, material, x, y, z) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 64), material);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    root.add(m);
    return m;
  };

  // Borde del pozo y controles.
  for (const p of course.platforms) {
    if (p.type !== 'gate') continue;
    const ring = torus(shaft.r + 0.6, p.cp ? 0.3 : 0.07, flat('#ffffff', p.cp ? 0.9 : 0.35), p.x, p.y, p.z);
    if (!p.cp) continue;
    const label = makeLabel(`CONTROL ${course.checkpoints.indexOf(p.i)}`, '#ffffff', 5);
    label.position.set(p.x, p.y + 1, p.z - shaft.r);
    root.add(label);
    flags.set(p.i, { flag: ring, ring });
  }

  const spikes = new THREE.ConeGeometry(0.2, 0.7, 6);
  const mineSkin = toon('#e8243c', { emissive: '#5a0010' });
  for (const item of course.items) {
    const { x, y, z, r } = item;
    if (item.kind === 'ring') {
      const ring = torus(r, 0.28, flat('#ffd43b'), x, y, z);
      torus(r * 0.82, 0.07, flat('#ffffff', 0.8), x, y, z);
      animated.push((t) => ring.scale.setScalar(1 + Math.sin(t * 5 + y) * 0.04));
    } else if (item.kind === 'mine') {
      const mine = new THREE.Group();
      mine.position.set(x, y, z);
      add(mine, new THREE.SphereGeometry(r * 0.75, 16, 12), mineSkin);
      for (const [ax, ay, az] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const spike = add(mine, spikes, mineSkin, ax * r, ay * r, az * r);
        spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(ax, ay, az));
      }
      root.add(mine);
      animated.push((t) => { mine.rotation.set(t * 0.7, t, 0); });
    } else if (item.kind === 'wall') {
      // Disco que tapa el pozo, con un agujero. El eje Y de la forma es -Z del mundo.
      const shape = new THREE.Shape().absarc(0, 0, shaft.r + 1, 0, Math.PI * 2);
      shape.holes.push(new THREE.Path().absarc(x - shaft.x, shaft.z - z, r, 0, Math.PI * 2, true));
      const disc = new THREE.Mesh(new THREE.ShapeGeometry(shape, 48), flat('#ff4763', 0.72));
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(shaft.x, y, shaft.z);
      root.add(disc);
      torus(r, 0.22, flat('#43e06f'), x, y, z);
      torus(shaft.r + 1, 0.22, flat('#ffffff'), shaft.x, y, shaft.z);
    } else if (item.kind === 'bar') {
      const bar = new THREE.Group();
      bar.position.set(x, y, z);
      const seg = (r * 2) / 14;
      for (let k = 0; k < 14; k++) {
        add(bar, new THREE.CylinderGeometry(0.4, 0.4, seg, 10), toon(k % 2 ? '#ffffff' : '#ff4763'), -r + seg * (k + 0.5), 0, 0).rotation.z = Math.PI / 2;
      }
      add(bar, new THREE.SphereGeometry(0.8, 16, 12), toon('#ffd43b'));
      root.add(bar);
      animated.push((t) => { bar.rotation.y = item.speed * t + item.phase; });
    } else {
      // Viento: rayas que corren en la dirección del empuje.
      const zone = new THREE.Group();
      zone.position.set(x, y, z);
      zone.rotation.y = Math.atan2(-item.az, item.ax);
      torus(r, 0.05, flat('#9ff3ff', 0.6), x, y + item.h / 2, z);
      torus(r, 0.05, flat('#9ff3ff', 0.6), x, y - item.h / 2, z);
      const streak = new THREE.BoxGeometry(1.8, 0.07, 0.07);
      const paint = flat('#d6fbff', 0.75);
      const streaks = Array.from({ length: 24 }, (_, k) => add(zone, streak, paint, 0, ((k * 7) % 24 / 24 - 0.5) * item.h, ((k * 11) % 24 / 24 - 0.5) * r * 1.5));
      root.add(zone);
      animated.push((t) => streaks.forEach((s, k) => { s.position.x = (((t * 9 + k * 1.7) % (r * 2)) - r); }));
    }
  }

  // Nubecillas alrededor del pozo para que se note la velocidad.
  const rand = rng(course.seed + 11);
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#8890b8', emissiveIntensity: 0.55, transparent: true, opacity: 0.6, depthWrite: false }), 320);
  const m = new THREE.Matrix4();
  const depth = -course.platforms[course.finishIndex].y;
  for (let i = 0; i < 320; i++) {
    const a = rand() * Math.PI * 2;
    const d = shaft.r + 6 + rand() * 18;
    const s = 0.5 + rand() * 1.5;
    puffs.setMatrixAt(i, m.makeScale(s * 1.4, s * 0.6, s).setPosition(shaft.x + Math.cos(a) * d, -rand() * depth, shaft.z + Math.sin(a) * d));
  }
  puffs.frustumCulled = false;
  root.add(puffs);
}

function buildArch(node, z, text, color, textColor) {
  const post = toon(color);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 6; k++) add(node, new THREE.CylinderGeometry(0.32, 0.32, 0.8, 16), k % 2 ? toon('#ffffff') : post, s * 4.4, 0.4 + k * 0.8, z);
    add(node, new THREE.SphereGeometry(0.48, 16, 12), toon('#ffd43b'), s * 4.4, 5.15, z);
  }
  const texture = boardTexture((ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 14;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = textColor;
    ctx.font = '700 120px Fredoka, "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 8);
  }, 1024, 192);
  const sign = new THREE.MeshBasicMaterial({ map: texture });
  const edge = toon(color);
  add(node, new THREE.BoxGeometry(8.4, 1.55, 0.25), [edge, edge, edge, edge, sign, sign], 0, 4.3, z);
}

function buildFinish(node, p, animated) {
  buildArch(node, p.l / 2 - 1.6, '★  META  ★', '#ff4763', '#ffffff');
  const checker = boardTexture((ctx, w, h) => {
    for (let x = 0; x < 8; x++) {
      for (let y = 0; y < 8; y++) {
        ctx.fillStyle = (x + y) % 2 ? '#222540' : '#ffffff';
        ctx.fillRect(x * (w / 8), y * (h / 8), w / 8, h / 8);
      }
    }
  }, 256, 256);
  const floor = add(node, new THREE.PlaneGeometry(7, 7), new THREE.MeshLambertMaterial({ map: checker }), 0, 0.02, 1);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  floor.receiveShadow = true;

  // Trofeo gigante giratorio.
  const trophy = new THREE.Group();
  trophy.position.set(0, 0, -3.5);
  node.add(trophy);
  const gold = toon('#ffcc33', { emissive: '#6b4600', side: THREE.DoubleSide });
  add(trophy, new THREE.BoxGeometry(2, 0.8, 2), toon('#5b3f8c'), 0, 0.4, 0);
  add(trophy, new THREE.CylinderGeometry(0.18, 0.4, 1, 16), gold, 0, 1.3, 0);
  const cup = new THREE.LatheGeometry([[0.1, 0], [0.45, 0.15], [0.75, 0.55], [0.85, 1.3], [0.95, 1.38]].map(([x, y]) => new THREE.Vector2(x, y)), 32);
  add(trophy, cup, gold, 0, 1.75, 0);
  for (const s of [-1, 1]) add(trophy, new THREE.TorusGeometry(0.34, 0.08, 10, 24), gold, s * 0.92, 2.55, 0);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 40, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe78a', transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.set(0, 20, -3.5);
  node.add(beam);
  animated.push((t) => { trophy.rotation.y = t * 0.8; beam.material.opacity = 0.12 + Math.sin(t * 2.5) * 0.04; });
}

export { buildPlatform };
