// Partículas y marcador de aterrizaje.
import * as THREE from 'three';
import { platformPose } from '/shared/course.js';
import { crumbleState } from '/shared/physics.js';

const MAX = 500;

export function createParticles() {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), MAX);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const items = Array.from({ length: MAX }, () => ({ life: 0, v: new THREE.Vector3(), p: new THREE.Vector3(), size: 0.1, gravity: 10, max: 1 }));
  dummy.scale.setScalar(0);
  dummy.updateMatrix();
  for (let i = 0; i < MAX; i++) {
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.set('#ffffff'));
  }
  let cursor = 0;

  return {
    mesh,
    burst(x, y, z, colors, count, { speed = 3, up = 3, size = 0.12, life = 0.7, gravity = 10, spread = 0.3 } = {}) {
      for (let n = 0; n < count; n++) {
        const i = cursor++ % MAX;
        const it = items[i];
        const a = Math.random() * Math.PI * 2;
        const s = speed * (0.4 + Math.random() * 0.6);
        it.p.set(x + Math.cos(a) * spread * Math.random(), y, z + Math.sin(a) * spread * Math.random());
        it.v.set(Math.cos(a) * s, up * (0.3 + Math.random()), Math.sin(a) * s);
        it.size = size * (0.6 + Math.random() * 0.8);
        it.life = it.max = life * (0.7 + Math.random() * 0.6);
        it.gravity = gravity;
        mesh.setColorAt(i, color.set(colors[n % colors.length]));
      }
      mesh.instanceColor.needsUpdate = true;
    },
    update(dt) {
      for (let i = 0; i < MAX; i++) {
        const it = items[i];
        if (it.life <= 0) continue;
        it.life -= dt;
        it.v.y -= it.gravity * dt;
        it.p.addScaledVector(it.v, dt);
        dummy.position.copy(it.p);
        dummy.rotation.set(it.life * 9, it.life * 7, i);
        dummy.scale.setScalar(it.life > 0 ? it.size * Math.min(1, (it.life / it.max) * 2) : 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// Círculo bajo los pies: imprescindible para medir saltos en primera persona.
export function createLandingMarker() {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: '#1c1438', transparent: true, opacity: 0.42, depthWrite: false });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.3, 28), material);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.41, 32), ringMat);
  for (const m of [disc, ring]) {
    m.rotation.x = -Math.PI / 2;
    group.add(m);
  }
  group.visible = false;

  return {
    group,
    update(body, world, t) {
      let best = -Infinity;
      for (const p of world.course.platforms) {
        if (p.type === 'gate') continue;
        const reach = (p.w + p.l) / 2 + 3;
        if (Math.abs(body.z - p.z) > reach || Math.abs(body.x - p.x) > reach) continue;
        if (p.type === 'crumble' && crumbleState(world, p.i, t) === 'gone') continue;
        const pose = platformPose(p, t);
        const dx = body.x - pose.x, dz = body.z - pose.z;
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
        if (Math.abs(dx * c - dz * s) <= p.w / 2 && Math.abs(dx * s + dz * c) <= p.l / 2 && pose.y <= body.y + 0.05 && pose.y > best) best = pose.y;
      }
      const height = body.y - best;
      // Solo en el aire: en el suelo estorbaría a la vista de los pies.
      group.visible = best > -Infinity && height > 0.15;
      if (!group.visible) return;
      group.position.set(body.x, best + 0.03, body.z);
      group.scale.setScalar(1 + Math.min(height, 6) * 0.08);
    },
  };
}
