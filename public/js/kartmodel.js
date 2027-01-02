// Modelos 3D: el kart con su Paul al volante y la pista. El origen del kart es su centro de masas.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createPaul, toon } from './paul.js';
import { KART } from '/shared/kart.js';
import { sanitizeKart } from '/shared/kartcfg.js';

const geometries = new Map();
const geo = (key, make) => {
  if (!geometries.has(key)) geometries.set(key, make());
  return geometries.get(key);
};
const box = (w, h, d, r = 0.05) => geo(`b${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 2, r));
const cyl = (a, b, h, s = 20) => geo(`c${a},${b},${h},${s}`, () => new THREE.CylinderGeometry(a, b, h, s));

function part(parent, geometry, color, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geometry, typeof color === 'string' ? toon(color) : color);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

function numberPlate(number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b1d52';
  ctx.font = '700 78px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), 64, 69);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: texture, transparent: true });
}

export function buildKart(look) {
  const k = sanitizeKart(look.kart);
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const dark = '#23202e';
  const { paint, trim, rim } = k;

  // Bandeja, asiento y volante: comunes a todos los chasis.
  part(body, box(1.05, 0.09, 1.85), dark, 0, -0.1, 0);
  part(body, box(0.46, 0.46, 0.14), dark, 0, 0.17, 0.43, 0.22);
  part(body, cyl(0.025, 0.025, 0.42, 8), dark, 0, 0.12, -0.34, 0.9);
  const steering = part(body, geo('volante', () => new THREE.TorusGeometry(0.13, 0.028, 8, 24)), dark, 0, 0.28, -0.22, -0.55);
  part(body, cyl(0.075, 0.075, 1.15, 10), trim, 0, -0.04, -0.98, 0, 0, Math.PI / 2); // parachoques
  part(body, cyl(0.075, 0.075, 1.15, 10), trim, 0, -0.04, 0.98, 0, 0, Math.PI / 2);
  // Motor y escapes detrás.
  part(body, box(0.42, 0.24, 0.3), '#8d8f9e', 0.24, 0.06, 0.72);
  for (const x of [-0.18, -0.34]) part(body, cyl(0.055, 0.065, 0.34, 10), '#b9c2d0', x, 0.06, 0.9, Math.PI / 2);

  if (k.chassis === 'clasico') {
    part(body, box(0.62, 0.17, 0.62, 0.08), paint, 0, 0.02, -0.66);
    for (const side of [-1, 1]) part(body, box(0.26, 0.2, 0.86, 0.1), paint, side * 0.46, 0.03, 0.05);
  } else if (k.chassis === 'formula') {
    part(body, box(0.3, 0.16, 0.9, 0.07), paint, 0, 0.02, -0.68);
    part(body, box(1.2, 0.04, 0.24), trim, 0, -0.09, -1.08);
    for (const side of [-1, 1]) {
      part(body, box(0.3, 0.24, 0.72, 0.11), paint, side * 0.43, 0.05, 0.2);
      part(body, box(0.05, 0.16, 0.3), paint, side * 0.6, -0.04, -1.08);
    }
  } else if (k.chassis === 'buggy') {
    part(body, box(0.8, 0.2, 0.5, 0.06), paint, 0, 0.04, -0.68);
    for (const side of [-1, 1]) {
      part(body, cyl(0.035, 0.035, 0.75, 8), paint, side * 0.44, 0.42, 0.55, -0.12);
      part(body, cyl(0.035, 0.035, 0.95, 8), paint, side * 0.44, 0.44, 0.12, 1.05);
      part(body, cyl(0.035, 0.035, 1.1, 8), paint, side * 0.55, 0.06, 0, Math.PI / 2);
      part(body, box(0.12, 0.12, 0.06), '#fff4b0', side * 0.25, 0.1, -0.95);
    }
    part(body, cyl(0.035, 0.035, 0.92, 8), paint, 0, 0.79, 0.5, 0, 0, Math.PI / 2);
  } else {
    part(body, geo('bala', () => new THREE.SphereGeometry(0.4, 24, 16)), paint, 0, 0, -0.62).scale.set(0.95, 0.4, 1.35);
    for (const side of [-1, 1]) part(body, geo('flanco', () => new THREE.CapsuleGeometry(0.16, 0.9, 6, 14)), paint, side * 0.46, 0.04, 0.16, Math.PI / 2);
    part(body, box(0.14, 0.02, 0.7), trim, 0, 0.17, -0.66);
  }

  if (k.spoiler !== 'ninguno') {
    const big = k.spoiler === 'gigante';
    const height = big ? 0.72 : 0.4;
    for (const side of [-1, 1]) {
      part(body, box(0.05, height, 0.1, 0.02), dark, side * 0.34, height / 2 - 0.05, 0.92);
      part(body, box(0.05, big ? 0.26 : 0.14, big ? 0.4 : 0.24, 0.02), trim, side * (big ? 0.72 : 0.54), height - 0.04, 0.95);
    }
    part(body, box(big ? 1.44 : 1.08, 0.05, big ? 0.36 : 0.22, 0.02), paint, 0, height - 0.04, 0.95, -0.12);
  }

  const plate = numberPlate(k.number);
  part(body, geo('placa', () => new THREE.CircleGeometry(0.13, 24)), plate, 0, 0.13, -0.99, 0, Math.PI, 0).castShadow = false;
  part(body, geo('placa', () => new THREE.CircleGeometry(0.13, 24)), plate, 0, 0.08, 1.07).castShadow = false;

  // Ruedas: el soporte delantero gira con el volante y cada una rueda sobre su eje.
  const radius = KART.radius;
  const wide = { lisas: 0.2, tacos: 0.22, anchas: 0.3 }[k.wheels];
  const wheels = KART.wheels.map(([x, z], i) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, KART.mountY, z);
    const spin = new THREE.Group();
    pivot.add(spin);
    const width = wide * (i > 1 ? 1.15 : 1);
    part(spin, cyl(radius, radius, width, 24), '#1d1a24', 0, 0, 0, 0, 0, Math.PI / 2);
    part(spin, cyl(radius * 0.55, radius * 0.55, width + 0.02, 16), rim, 0, 0, 0, 0, 0, Math.PI / 2);
    part(spin, box(width + 0.04, radius * 0.9, 0.05, 0.01), dark, 0, 0, 0);
    if (k.wheels === 'tacos') for (let n = 0; n < 12; n++) {
      const a = (n / 12) * Math.PI * 2;
      part(spin, box(width, 0.05, 0.08, 0.01), '#2c2836', 0, Math.cos(a) * radius, Math.sin(a) * radius, a);
    }
    group.add(pivot);
    // Brazo de suspensión.
    part(body, cyl(0.025, 0.025, Math.abs(x) - 0.06, 6), '#8d8f9e', x / 2, -0.09, z, 0, 0, Math.PI / 2);
    return { pivot, spin, front: i < 2 };
  });

  // El Paul, sentado.
  const paul = createPaul(look);
  paul.group.scale.setScalar(0.82);
  paul.group.position.set(0, -0.48, 0.24);
  for (let i = 0; i < 2; i++) {
    paul.legs[i].rotation.set(1.45, 0, (i ? 1 : -1) * 0.12);
    paul.legs[i].userData.knee.rotation.x = -0.75;
    paul.arms[i].rotation.set(1.05, 0, (i ? -1 : 1) * 0.12);
    paul.arms[i].userData.elbow.rotation.x = 0.45;
  }
  paul.torso.rotation.x = 0.08;
  body.add(paul.group);

  const flame = new THREE.Group();
  const fire = new THREE.MeshBasicMaterial({ color: '#5ad1ff', transparent: true, opacity: 0.85, depthWrite: false });
  for (const x of [-0.18, -0.34]) part(flame, geo('llama', () => new THREE.ConeGeometry(0.09, 0.7, 12)), fire, x, 0.06, 1.42, Math.PI / 2).castShadow = false;
  flame.visible = false;
  group.add(flame);

  return {
    group,
    paul,
    // comp: compresión de cada muelle; steer: giro de las ruedas delanteras; spin: vuelta acumulada.
    pose(comp, steer, spin, boosting, time) {
      wheels.forEach((w, i) => {
        w.pivot.position.y = KART.mountY - (KART.rest - comp[i]);
        w.pivot.rotation.y = w.front ? -steer : 0;
        w.spin.rotation.x = -spin;
      });
      steering.rotation.z = -steer * 2.4;
      paul.head.rotation.y = -steer * 0.9;
      flame.visible = boosting;
      if (boosting) flame.scale.set(1, 1, 0.85 + Math.sin(time * 40) * 0.2), (flame.position.z = (1 - flame.scale.z) * 1.1);
    },
    dispose() {
      plate.map.dispose();
      plate.dispose();
      fire.dispose();
      paul.dispose();
    },
  };
}

// ---------- Pista ----------
const vec = (a) => new THREE.Vector3(...a);

// Tira de triángulos entre dos bordes calculados en cada muestra; salta los tramos sin suelo.
function ribbon(track, left, right, colorAt, when = (s) => !s.gap) {
  const { samples } = track;
  const positions = [];
  const colors = [];
  const color = new THREE.Color();
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    if (!when(a)) continue;
    const p = [left(a), right(a), left(b), right(b)];
    color.set(colorAt(i, a));
    for (const k of [0, 1, 2, 2, 1, 3]) {
      positions.push(p[k].x, p[k].y, p[k].z);
      colors.push(color.r, color.g, color.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

// Punto a `lat` metros del centro (en fracción del ancho si lat es ±1) y `h` por encima.
const offset = (s, lat, h, extra = 0) => vec(s.p).addScaledVector(vec(s.r), lat * s.w + extra).addScaledVector(vec(s.n), h);

export function buildTrackMesh(track) {
  const group = new THREE.Group();
  const { theme, samples } = track;
  const road = new THREE.Color(theme.road);
  const roadLight = road.clone().offsetHSL(0, 0, 0.04);
  group.add(ribbon(track, (s) => offset(s, -1, 0), (s) => offset(s, 1, 0), (i) => (Math.floor(i / 4) % 2 ? road : roadLight)));
  for (const side of [-1, 1]) {
    // Pianos a rayas, canto y barandillas.
    group.add(ribbon(track, (s) => offset(s, side, 0.015, -side * 0.7), (s) => offset(s, side, 0.015), (i) => (Math.floor(i / 2) % 2 ? theme.edge : '#ffffff')));
    group.add(ribbon(track, (s) => offset(s, side, 0), (s) => offset(s, side, -0.9, -side * 0.5), () => theme.under));
    group.add(ribbon(track, (s) => offset(s, side, 0.5, side * 0.15), (s) => offset(s, side, 0.85, side * 0.15), (i) => (Math.floor(i / 3) % 2 ? theme.edge : '#ff4f86'), (s) => s.wall && !s.gap));
  }
  group.add(ribbon(track, (s) => offset(s, -1, -0.9, 0.5), (s) => offset(s, 1, -0.9, -0.5), () => theme.under));
  // Línea central discontinua.
  group.add(ribbon(track, (s) => offset(s, 0, 0.012, -0.09), (s) => offset(s, 0, 0.012, 0.09), () => '#ffffff', (s) => !s.gap && Math.floor(s.s / 3) % 2 === 0));

  const posts = samples.filter((s, i) => s.wall && !s.gap && i % 4 === 0);
  const post = new THREE.InstancedMesh(cyl(0.07, 0.07, 0.8, 6), toon('#ffffff'), posts.length * 2);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  posts.forEach((s, i) => [-1, 1].forEach((side, j) => {
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec(s.n));
    post.setMatrixAt(i * 2 + j, m.compose(offset(s, side, 0.4, side * 0.15), q, one));
  }));
  post.frustumCulled = false;
  group.add(post);

  // Placas de turbo: flechas que brillan.
  const chevron = new THREE.Shape([[0, 1], [1.5, -0.2], [1.5, -0.9], [0, 0.3], [-1.5, -0.9], [-1.5, -0.2]].map(([x, y]) => new THREE.Vector2(x, y)));
  const glow = new THREE.MeshBasicMaterial({ color: '#4dfcff', side: THREE.DoubleSide });
  const basis = (s, object, h) => {
    object.position.copy(offset(s, 0, h));
    object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(vec(s.r), vec(s.n), vec(s.t).negate()));
  };
  samples.forEach((s, i) => {
    if (!s.boost || i % 3) return;
    const holder = new THREE.Group();
    basis(s, holder, 0.03);
    const arrow = new THREE.Mesh(geo('flecha', () => new THREE.ShapeGeometry(chevron)), glow);
    arrow.rotation.x = -Math.PI / 2;
    holder.add(arrow);
    group.add(holder);
  });

  // Arco de salida con bandera a cuadros, y arcos de control.
  track.gates.forEach((index, g) => {
    const s = samples[index];
    const arch = new THREE.Group();
    basis(s, arch, 0);
    const height = g ? 4.2 : 5;
    for (const side of [-1, 1]) part(arch, cyl(0.18, 0.18, height, 10), g ? theme.edge : '#ffffff', side * (s.w + 0.4), height / 2, 0);
    if (g) part(arch, box((s.w + 0.4) * 2, 0.22, 0.22), theme.edge, 0, height, 0);
    else {
      const count = 16;
      const cell = ((s.w + 0.4) * 2) / count;
      for (let x = 0; x < count; x++) for (let y = 0; y < 3; y++) {
        part(arch, box(cell, 0.4, 0.2, 0.01), (x + y) % 2 ? '#23202e' : '#ffffff', -s.w - 0.4 + cell * (x + 0.5), height - y * 0.4, 0);
      }
      const line = [];
      for (let x = 0; x < count; x++) for (let y = 0; y < 2; y++) line.push([x, y]);
      for (const [x, y] of line) part(arch, box((s.w * 2) / count, 0.02, 0.5, 0.005), (x + y) % 2 ? '#23202e' : '#ffffff', -s.w + ((s.w * 2) / count) * (x + 0.5), 0.015, y * 0.5);
    }
    group.add(arch);
  });
  return group;
}
