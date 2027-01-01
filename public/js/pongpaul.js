// El Paul de PinPaung: pala en la mano y animación por muelles (preparar, golpear, saltar, celebrar).
import * as THREE from 'three';
import { createPaul, toon } from './paul.js';

// Posturas: [brazo adelante, brazo afuera, codo, giro del tronco, altura].
const READY = [0.75, 0.38, 1.15, 0, 0];
const SWINGS = {
  derecha: [[-0.55, 1.35, 0.75, -0.85, -0.04], [1.15, 0.75, 0.3, 0.15, 0.02], [2.05, -0.45, 1.15, 0.95, 0.07]],
  reves: [[0.85, -0.75, 1.75, 0.8, -0.04], [1.25, 0.25, 0.45, 0, 0.02], [1.6, 1.3, 0.2, -0.75, 0.07]],
  smash: [[3.05, 0.45, 1.5, -0.7, 0.35], [2.0, 0.35, 0.2, 0.1, 0.55], [0.15, -0.35, 0.5, 0.8, 0.1]],
  saque: [[0.2, 0.9, 1.2, -0.5, -0.06], [1.2, 0.5, 0.5, 0.1, 0.05], [1.8, -0.1, 0.9, 0.5, 0.08]],
};
const SWING_TIME = 0.5;

function createPaddle() {
  const paddle = new THREE.Group();
  const add = (geometry, color, x, y, z) => {
    const m = new THREE.Mesh(geometry, toon(color));
    m.position.set(x, y, z);
    m.castShadow = true;
    paddle.add(m);
    return m;
  };
  add(new THREE.CylinderGeometry(0.028, 0.032, 0.14, 10), '#c98a4b', 0, -0.05, 0);
  const face = new THREE.CylinderGeometry(0.17, 0.17, 0.02, 28);
  face.rotateX(Math.PI / 2);
  add(face, '#e8364f', 0, -0.26, -0.012);
  add(face.clone(), '#23202e', 0, -0.26, 0.012);
  add(new THREE.TorusGeometry(0.17, 0.014, 8, 30), '#f2c27a', 0, -0.26, 0);
  paddle.rotation.x = -0.35;
  return paddle;
}

export function createPongPaul(look) {
  const paul = createPaul(look);
  const hand = paul.arms[1].userData.elbow;
  const paddle = createPaddle();
  paddle.position.set(0, -0.23, 0);
  hand.add(paddle);

  const pose = [...READY];
  const speed = READY.map(() => 0);
  let time = Math.random() * 5;
  let phase = 0;
  let swing = null;
  let mood = null;
  let squash = 0;
  let squashSpeed = 0;
  let lean = 0;

  // Muelle: llega con un pelín de rebote, que es lo que le da vida.
  function spring(i, goal, dt, stiffness, damping) {
    speed[i] += ((goal - pose[i]) * stiffness - speed[i] * damping) * dt;
    pose[i] += speed[i] * dt;
  }

  return {
    group: paul.group,
    paddle,
    swing(kind) {
      swing = { kind, t: 0 };
      mood = null;
      squashSpeed += kind === 'smash' ? 3.2 : 1.7;
    },
    cheer() { mood = { kind: 'cheer', t: 0 }; },
    sad() { mood = { kind: 'sad', t: 0 }; },
    calm() { mood = null; },
    // vx: velocidad lateral propia; prepare: 0..1 cuánto arma el golpe; side: lado por el que viene.
    update(dt, { vx = 0, prepare = 0, side = 'derecha', look: at = null, boost = false } = {}) {
      time += dt;
      paul.update(dt, {});
      const { body, torso, head, arms, legs } = paul;
      const run = Math.min(1, Math.abs(vx) / 3);
      phase += dt * (5 + Math.abs(vx) * 3.4);
      lean += (Math.max(-6, Math.min(6, vx)) - lean) * Math.min(1, dt * 12);

      let goal = READY;
      let stiffness = 190;
      if (swing) {
        swing.t += dt;
        const k = swing.t / SWING_TIME;
        const keys = SWINGS[swing.kind];
        // Impacto casi inmediato, seguimiento amplio y vuelta a la guardia.
        goal = k < 0.14 ? keys[1] : k < 0.62 ? keys[2] : READY;
        stiffness = k < 0.62 ? 620 : 150;
        if (k >= 1) swing = null;
      } else if (prepare > 0) {
        const wind = SWINGS[side][0];
        goal = READY.map((v, i) => v + (wind[i] - v) * prepare);
        stiffness = 260;
      }
      // Pasos pequeños: con pasos grandes los muelles rápidos se disparan.
      for (let left = dt; left > 0; left -= 1 / 240) {
        const h = Math.min(left, 1 / 240);
        for (let i = 0; i < pose.length; i++) spring(i, goal[i], h, stiffness, Math.sqrt(stiffness) * 1.45);
        squashSpeed += (-squash * 160 - squashSpeed * 11) * h;
        squash += squashSpeed * h;
      }

      const [armX, armZ, elbow, twist, rise] = pose;
      const bounce = Math.abs(Math.sin(time * 5.5)) * 0.03 * (1 - run);
      const hop = Math.abs(Math.sin(phase)) * 0.09 * run;
      body.position.set(0, -0.08 + bounce + hop + rise, 0);
      body.rotation.set(-0.16, 0, -lean * 0.055);
      body.scale.set(1 - squash * 0.1, 1 + squash * 0.16, 1 - squash * 0.1);
      torso.rotation.set(-0.05, twist, lean * 0.02);
      arms[1].rotation.set(armX, 0, armZ);
      arms[1].userData.elbow.rotation.x = elbow;
      // El brazo libre hace de contrapeso.
      arms[0].rotation.set(0.55 - twist * 0.5 + Math.sin(phase) * run * 0.3, 0, -0.55 - run * 0.4 - Math.abs(twist) * 0.35);
      arms[0].userData.elbow.rotation.x = 1.1;
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1;
        const step = Math.sin(phase + (i ? Math.PI : 0)) * run;
        const air = Math.max(0, rise);
        legs[i].rotation.set(0.42 - air + Math.max(0, step) * 0.5, 0, s * (0.2 + step * 0.22));
        legs[i].userData.knee.rotation.x = -0.75 - Math.max(0, step) * 0.8 - air * 1.4;
      }

      // La cabeza sigue la pelota.
      let turn = 0;
      let nod = 0;
      if (at) {
        const local = paul.group.worldToLocal(at.clone());
        turn = Math.max(-0.7, Math.min(0.7, Math.atan2(-local.x, -local.z)));
        nod = Math.max(-0.3, Math.min(0.4, Math.atan2(local.y - 1.4, Math.hypot(local.x, local.z))));
      }
      head.rotation.set(nod + 0.08, turn - twist * 0.7, -lean * 0.02);

      if (boost) body.rotation.x -= 0.18;

      if (mood) {
        mood.t += dt;
        const t = mood.t;
        if (mood.kind === 'cheer') {
          const jump = Math.abs(Math.sin(t * 7.5));
          body.position.y = jump * 0.38;
          body.scale.set(1 - (1 - jump) * 0.08, 0.9 + jump * 0.16, 1 - (1 - jump) * 0.08);
          body.rotation.set(0, t < 0.85 ? (t / 0.85) * Math.PI * 2 : 0, 0);
          arms[0].rotation.set(0, 0, -2.6 - Math.sin(t * 15) * 0.25);
          arms[1].rotation.set(0, 0, 2.6 + Math.sin(t * 15) * 0.25);
          for (const leg of legs) leg.userData.knee.rotation.x = -(1 - jump) * 1.1;
        } else {
          const k = Math.min(1, t * 5);
          body.position.y = -0.14 * k;
          body.rotation.set(-0.35 * k, 0, Math.sin(t * 2) * 0.05);
          head.rotation.set(-0.55 * k, Math.sin(t * 9) * 0.3 * Math.max(0, 1 - t / 1.4), 0);
          arms[0].rotation.set(0.25, 0, -0.08);
          arms[1].rotation.set(0.25, 0, 0.08);
          for (const arm of arms) arm.userData.elbow.rotation.x = 0.1;
        }
        if (t > 1.8) mood = null;
      }
    },
  };
}
