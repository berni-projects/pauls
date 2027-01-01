// El estadio flotante de FutPaul y el balón.
import * as THREE from 'three';
import { FUT, TEAMS } from '/shared/fut.js';
import { toon } from './paul.js';
import { createClouds, createBalloon } from './sky.js';

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createStadium(scene) {
  const { halfW: W, halfL: L, goalW: G, goalH: H, goalD: D, margin: M } = FUT;
  const add = (geometry, material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const box = (w, h, d, color, x, y, z) => add(new THREE.BoxGeometry(w, h, d), toon(color), x, y, z);

  // Césped a franjas sobre una isla de tierra.
  const stripes = 12;
  const length = (L + M + 1) * 2;
  for (let i = 0; i < stripes; i++) {
    box((W + M + 1) * 2, 0.4, length / stripes, i % 2 ? '#4cb84a' : '#58c955', 0, -0.2, -length / 2 + (length / stripes) * (i + 0.5));
  }
  box((W + M) * 2, 3, length - 3, '#8a5a43', 0, -1.9, 0);
  box((W - 3) * 2, 3, length - 14, '#6d4534', 0, -4.8, 0);

  // Líneas.
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const line = (w, d, x, z) => add(new THREE.BoxGeometry(w, 0.012, d), white, x, 0.008, z);
  for (const s of [-1, 1]) {
    line(0.18, L * 2, s * W, 0);
    line(W * 2, 0.18, 0, s * L);
    line(FUT.boxW * 2, 0.18, 0, s * (L - FUT.boxL));
    for (const x of [-FUT.boxW, FUT.boxW]) line(0.18, FUT.boxL, x, s * (L - FUT.boxL / 2));
    line(0.45, 0.45, 0, s * (L - FUT.spot));
  }
  line(W * 2, 0.18, 0, 0);
  line(0.5, 0.5, 0, 0);
  add(new THREE.RingGeometry(FUT.circle - 0.09, FUT.circle + 0.09, 64), white, 0, 0.012, 0).rotation.x = -Math.PI / 2;

  // Porterías con red.
  const post = toon('#ffffff');
  for (const s of [-1, 1]) {
    for (const x of [-G, G]) {
      add(new THREE.CylinderGeometry(0.14, 0.14, H, 12), post, x, H / 2, s * L).castShadow = true;
      add(new THREE.CylinderGeometry(0.07, 0.07, H, 8), post, x, H / 2, s * (L + D));
      add(new THREE.CylinderGeometry(0.07, 0.07, D, 8), post, x, H, s * (L + D / 2)).rotation.x = Math.PI / 2;
    }
    add(new THREE.CylinderGeometry(0.14, 0.14, G * 2 + 0.28, 12), post, 0, H, s * L).rotation.z = Math.PI / 2;
    const points = [];
    const seg = (a, b) => points.push(new THREE.Vector3(...a), new THREE.Vector3(...b));
    for (let x = -G; x <= G + 0.01; x += 0.42) {
      seg([x, 0, s * (L + D)], [x, H, s * (L + D)]);
      seg([x, H, s * (L + D)], [x, H, s * L]);
    }
    for (let y = 0; y <= H + 0.01; y += 0.4) {
      seg([-G, y, s * (L + D)], [G, y, s * (L + D)]);
      for (const x of [-G, G]) seg([x, y, s * L], [x, y, s * (L + D)]);
    }
    for (let z = 0; z <= D; z += 0.44) {
      seg([-G, H, s * (L + z)], [G, H, s * (L + z)]);
      for (const x of [-G, G]) seg([x, 0, s * (L + z)], [x, H, s * (L + z)]);
    }
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 })));
    // Banderines.
    for (const x of [-W, W]) {
      add(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8), post, x, 0.7, s * L);
      box(0.5, 0.32, 0.03, '#ffd43b', x - Math.sign(x) * 0.27, 1.24, s * L);
    }
  }

  // Vallas publicitarias.
  const ad = canvasTexture(1024, 96, (ctx, w, h) => {
    ctx.fillStyle = '#2b1d52';
    ctx.fillRect(0, 0, w, h);
    ctx.font = '700 58px Fredoka, "Trebuchet MS", sans-serif';
    ctx.textBaseline = 'middle';
    [['SKY PAULS', '#ffd43b'], ['FUTPAUL', '#ff4f86'], ['PINPAUNG', '#5ad1ff']].forEach(([text, color], i) => {
      ctx.fillStyle = color;
      ctx.fillText(text, 24 + i * 345, h / 2 + 3);
    });
  });
  const board = new THREE.MeshBasicMaterial({ map: ad });
  // La cámara está en el lado +x: ahí no hay vallas ni grada que tapen.
  for (const s of [-1]) {
    for (let k = -1; k <= 1; k += 2) add(new THREE.BoxGeometry(0.25, 0.9, L - 1), board, s * (W + M + 0.3), 0.45, k * (L / 2));
  }

  // Gradas con público a los dos lados.
  const colors = ['#ff5a6e', '#ffd43b', '#43d17a', '#5ad1ff', '#9b5cff', '#ff8a3d', '#ffffff'];
  const fans = [];
  for (const s of [-1]) {
    for (let row = 0; row < 4; row++) {
      const x = s * (W + M + 2 + row * 1.6);
      box(1.6, 0.9 + row * 0.9, L * 2, row % 2 ? '#7b6cff' : '#6a5ae0', x, (0.9 + row * 0.9) / 2 - 0.4, 0);
      for (let z = -L + 1; z < L - 0.5; z += 1.5) {
        const color = Math.abs(z) > L * 0.7 ? TEAMS[z > 0 ? 0 : 1].color : colors[(fans.length * 5 + row) % colors.length];
        fans.push({ x, y: 0.9 + row * 0.9 - 0.4, z: z + (row % 2) * 0.6, color, phase: fans.length * 1.7 });
      }
    }
  }
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.3, 0.4, 4, 10), new THREE.MeshLambertMaterial(), fans.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshLambertMaterial({ color: '#ffd9b3' }), fans.length);
  const m = new THREE.Matrix4();
  const color = new THREE.Color();
  fans.forEach((f, i) => bodies.setColorAt(i, color.set(f.color)));
  for (const mesh of [bodies, heads]) {
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  const clouds = createClouds(500, 220);
  clouds.position.z = 220;
  clouds.position.y = -6;
  scene.add(clouds);
  [['#ff5a6e', -48, 12, -30], ['#4a7dff', 50, 18, 10], ['#43d17a', -44, 22, 34], ['#9b5cff', 20, 16, -62]].forEach(([c, x, y, z]) => {
    const b = createBalloon(c, '#ffffff');
    b.position.set(x, y, z);
    scene.add(b);
  });

  let time = 0;
  let party = 0;
  return {
    celebrate() { party = 5; },
    update(dt) {
      time += dt;
      party = Math.max(0, party - dt);
      fans.forEach((f, i) => {
        const jump = Math.max(0, Math.sin(time * (party ? 11 : 2.2) + f.phase)) * (party ? 0.7 : 0.08);
        bodies.setMatrixAt(i, m.makeTranslation(f.x, f.y + 0.5 + jump, f.z));
        heads.setMatrixAt(i, m.makeTranslation(f.x, f.y + 1.15 + jump, f.z));
      });
      bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createBallMesh() {
  const skin = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#23202e';
    for (const [x, y] of [[0, 128], [512, 128], [128, 70], [256, 150], [384, 70], [64, 200], [192, 210], [320, 215], [448, 190], [200, 40], [330, 40]]) {
      ctx.beginPath();
      ctx.ellipse(x, y, 30, 26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(FUT.ball, 32, 20), new THREE.MeshStandardMaterial({ map: skin, roughness: 0.45 }));
  ball.castShadow = true;
  return ball;
}
