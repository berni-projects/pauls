// Cielo, luces, nubes y decorado lejano (compartido entre el menú y la partida).
import * as THREE from 'three';
import { toon } from './paul.js';
import { rng } from '/shared/course.js';

// Paleta del cielo por sección: [cenit, horizonte, bruma].
export const SKIES = [
  ['#2f7de0', '#bfe9ff', '#cfeeff'],
  ['#6a5ae0', '#ffd0ec', '#f6d5f3'],
  ['#2b6cb8', '#e3f6ff', '#d6effa'],
  ['#4b3a99', '#ffb27a', '#f7b99a'],
  ['#2a2350', '#ff7a5c', '#c8788a'],
  ['#0d1038', '#6a58c8', '#4c4596'],
  ['#3560c9', '#ffe3a1', '#ffe6bb'],
];

export function createSky(scene) {
  const uniforms = {
    top: { value: new THREE.Color(SKIES[0][0]) },
    horizon: { value: new THREE.Color(SKIES[0][1]) },
    sunDir: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() },
    stars: { value: 0 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform float stars;
        varying vec3 vDir;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vDir);
          vec3 col = mix(horizon, top, pow(max(d.y, 0.0), 0.55));
          col = mix(col, horizon * 0.85 + top * 0.15, smoothstep(0.0, -0.6, d.y));
          float s = max(dot(d, sunDir), 0.0);
          col += vec3(1.0,0.86,0.55) * (pow(s, 900.0) * 1.6 + pow(s, 12.0) * 0.22);
          vec3 cell = floor(d * 190.0);
          col += vec3(step(0.9965, hash(cell)) * stars * smoothstep(0.0, 0.4, d.y));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);

  scene.fog = new THREE.Fog(SKIES[0][2], 55, 260);
  const hemi = new THREE.HemisphereLight('#e8f4ff', '#8d7bb0', 1.5);
  const sun = new THREE.DirectionalLight('#fff0d4', 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 100 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);

  const target = SKIES.map((s) => s.map((c) => new THREE.Color(c)));
  let section = 0;

  return {
    sun,
    setSection(i) { section = i; },
    update(dt, focus) {
      const [top, horizon, fog] = target[section];
      const k = Math.min(1, dt * 1.2);
      uniforms.top.value.lerp(top, k);
      uniforms.horizon.value.lerp(horizon, k);
      scene.fog.color.lerp(fog, k);
      uniforms.stars.value += ((section === 5 ? 1 : section === 4 ? 0.4 : 0) - uniforms.stars.value) * k;
      dome.position.copy(focus);
      sun.position.copy(focus).addScaledVector(uniforms.sunDir.value, 45);
      sun.target.position.copy(focus);
    },
  };
}

function puffGeometry(rand) {
  const g = new THREE.SphereGeometry(1, 20, 14);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    v.multiplyScalar(1 + Math.sin(v.x * 3.1 + rand()) * 0.04 + Math.sin(v.z * 4.3) * 0.05);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// Mar de nubes y nubes sueltas a lo largo de `length` unidades hacia -Z.
export function createClouds(length = 800, spread = 260, centerX = 0, avoid = [], floor = 0) {
  const rand = rng(99);
  const geometry = puffGeometry(rand);
  const material = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#8890b8', emissiveIntensity: 0.55 });
  const items = [];
  const cluster = (x, y, z, size, puffs) => {
    for (let i = 0; i < puffs; i++) {
      const s = size * (0.45 + rand() * 0.7);
      items.push([x + (rand() - 0.5) * size * 3.2, y + (rand() - 0.3) * size * 0.5, z + (rand() - 0.5) * size * 2, s * 1.3, s * 0.65, s]);
    }
  };
  for (let i = 0; i < 230; i++) cluster(centerX + (rand() - 0.5) * spread * 2.4, floor - 55 - rand() * 12, 80 - rand() * length, 10 + rand() * 9, 6);
  for (let i = 0; i < 55; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const x = centerX + side * (60 + rand() * spread);
    const y = floor - 10 + rand() * 90;
    const z = 60 - rand() * length;
    const size = 4 + rand() * 5;
    // Las nubes altas nunca tapan el recorrido.
    if (avoid.some((p) => Math.hypot(p.x - x, p.z - z) < 45)) continue;
    cluster(x, y, z, size, 7);
  }
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const m = new THREE.Matrix4();
  items.forEach(([x, y, z, sx, sy, sz], i) => mesh.setMatrixAt(i, m.makeScale(sx, sy, sz).setPosition(x, y, z)));
  mesh.frustumCulled = false;
  return mesh;
}

export function createBalloon(color, stripe) {
  const g = new THREE.Group();
  const envelope = new THREE.Mesh(new THREE.SphereGeometry(3, 24, 18), toon(color));
  envelope.scale.set(1, 1.15, 1);
  g.add(envelope);
  for (let i = 0; i < 4; i++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(3.01, 0.17, 6, 40), toon(stripe));
    band.rotation.y = (i / 4) * Math.PI;
    band.scale.y = 1.15;
    g.add(band);
  }
  const basket = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 1.2), toon('#a4713f'));
  basket.position.y = -5;
  g.add(basket);
  for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.1), toon('#5c4633'));
    rope.position.set(x, -3.6, z);
    g.add(rope);
  }
  return g;
}
