// Vista de la arena de guerra: se encoge a la vez que la física.
import * as THREE from 'three';
import { buildPlatform } from './world.js';
import { createClouds, createBalloon } from './sky.js';
import { toon } from './paul.js';

export function createArenaView(course) {
  const root = new THREE.Group();
  const nodes = course.platforms.map((p) => {
    const type = p.type === 'arena' ? 'checkpoint' : p.type === 'block' ? 'moving' : p.type;
    const node = buildPlatform({ ...p, ...p.base, type }, course.seed);
    root.add(node);
    return node;
  });
  const pad = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.12, 10, 32), toon('#ffd43b', { emissive: '#7a5200' }));
  pad.rotation.x = Math.PI / 2;
  pad.position.y = 0.04;
  nodes[5].add(pad);
  // Borde rojo que marca el final del suelo.
  const edge = new THREE.Group();
  const red = new THREE.MeshBasicMaterial({ color: '#ff3d6e' });
  const bars = [0, 1, 2, 3].map(() => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 0.16), red);
    edge.add(bar);
    return bar;
  });
  root.add(edge);
  const balloons = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const b = createBalloon(['#ff5a6e', '#4a7dff', '#9b5cff', '#2fc6d6'][k % 4], '#ffffff');
    b.position.set(Math.sin(a) * 45, 4 + (k % 3) * 6, Math.cos(a) * 45);
    root.add(b);
    balloons.push(b);
  }
  root.add(createClouds(400, 200, 0, course.platforms, 0));
  root.children.at(-1).position.z = 200;
  let bounceTime = 9;

  return {
    root,
    reachCheckpoint: () => false,
    bounce() { bounceTime = 0; },
    update(dt, t) {
      course.platforms.forEach((p, i) => {
        nodes[i].position.set(p.x, p.y, p.z);
        nodes[i].scale.set(p.w / p.base.w, 1, p.l / p.base.l);
      });
      const half = course.platforms[0].w / 2;
      bars.forEach((bar, i) => {
        const side = i < 2 ? (i ? 1 : -1) : 0;
        const front = i < 2 ? 0 : i === 2 ? -1 : 1;
        bar.position.set(side * half, 0.04, front * half);
        bar.rotation.y = side ? Math.PI / 2 : 0;
        bar.scale.x = half * 2;
      });
      red.color.setHSL(0.95, 1, 0.55 + Math.sin(t * 6) * 0.12);
      bounceTime += dt;
      pad.scale.z = 1 + Math.sin(bounceTime * 30) * Math.exp(-bounceTime * 7) * 4;
      balloons.forEach((b, i) => { b.position.y += Math.sin(t * 0.6 + i) * dt * 0.5; });
    },
    dispose() {
      root.traverse((o) => {
        o.geometry?.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
    },
  };
}
