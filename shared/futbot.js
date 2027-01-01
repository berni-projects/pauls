// Cerebro de los futbolistas bot: dónde correr y qué hacer con el balón.
import { FUT, attackDir, inBox } from './fut.js';

export const FUT_SKILLS = {
  facil: { error: 0.3, think: 0.5, tackle: 0.15, catchSpeed: 14, keeperSpeed: 0.6, shoot: 15 },
  normal: { error: 0.15, think: 0.28, tackle: 0.3, catchSpeed: 19, keeperSpeed: 0.85, shoot: 19 },
  dificil: { error: 0.05, think: 0.1, tackle: 0.5, catchSpeed: 23, keeperSpeed: 1, shoot: 22 },
};

// Sitio de cada puesto: [ancho, avance] en fracciones del medio campo.
const FORMATION = [[0, -0.93], [-0.45, -0.5], [0.45, -0.5], [-0.3, 0.1], [0.25, 0.45]];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

export function homeSpot(role, dir, ball) {
  const [w, f] = FORMATION[role];
  const push = ((ball.z * dir) / FUT.halfL) * 0.45;
  return {
    x: w * FUT.halfW + ball.x * 0.25,
    z: dir * clamp(f + push, -0.8, 0.8) * FUT.halfL,
  };
}

// Devuelve las teclas y, si toca, una acción: { shoot } o { tackle }.
// view: { ball, half, players: [{ id, team, role, x, z }], set, holder, skill }
export function futThink(bot, view, dt) {
  const { ball, half, players, set, holder, skill } = view;
  const me = bot.body;
  const brain = bot.brain;
  const dir = attackDir(bot.team, half);
  const goalZ = dir * FUT.halfL;
  brain.wait = Math.max(0, (brain.wait ?? 0) - dt);

  const mates = players.filter((p) => p.team === bot.team);
  const rivals = players.filter((p) => p.team !== bot.team);
  const distBall = (p) => Math.hypot(p.x - ball.x, p.z - ball.z);
  const chaser = mates.filter((p) => p.role !== 0).sort((a, b) => distBall(a) - distBall(b))[0];
  const dist = Math.hypot(ball.x - me.x, ball.z - me.z);
  let goal;
  let sprint = false;
  let action = null;

  if (holder === bot.id) {
    // Portero con el balón: esperar un momento y sacar hacia un compañero.
    brain.held = (brain.held ?? 0) + dt;
    goal = { x: me.x, z: me.z };
    if (brain.held > 1.6) action = { shoot: passTarget(bot, me, mates, rivals, dir) ?? { x: 0, z: 0 }, power: 0.6, loft: 0.45 };
    return finish(bot, goal, sprint, action, yawTo(-me.x, goalZ - me.z));
  }
  brain.held = 0;

  if (bot.role === 0) {
    const own = -goalZ;
    // En un penalti no hay tiempo de reaccionar: elige un lado y se lanza al salir el tiro.
    if (set?.type === 'penalty' && set.team !== bot.team) {
      brain.guess ??= [-1, 0, 1][Math.floor(brain.random() * 3)];
      const shot = Math.hypot(ball.vx, ball.vz) > 5;
      goal = shot ? { x: brain.guess * 3, z: own + dir * 0.4 } : { x: 0, z: own + dir * 0.4 };
      return finish(bot, goal, true, shot && brain.guess ? { tackle: true, toward: goal } : null, yawTo(0, dir));
    }
    brain.guess = undefined;
    const coming = ball.vz * -dir > 3;
    let x = ball.x * 0.35;
    if (coming) {
      const t = clamp((own - ball.z) / (ball.vz || 1e-6), 0, 1.5);
      x = ball.x + ball.vx * t;
    }
    goal = { x: clamp(x, -FUT.goalW + 0.5, FUT.goalW - 0.5), z: own + dir * 1.1 };
    const close = inBox(ball.x, ball.z, -dir) && !holder && Math.hypot(ball.vx, ball.vz) < 8 && dist < 6;
    if (close) goal = { x: ball.x, z: ball.z };
    sprint = skill.keeperSpeed > 0.8 || close;
    // Estirada ante un tiro que pasa lejos.
    if (coming && Math.abs(ball.z - own) < 9 && Math.abs(goal.x - me.x) > 1.1 && Math.hypot(ball.vx, ball.vz) > 9) action = { tackle: true, toward: goal };
    if (dist < 2 && !holder) action = { shoot: passTarget(bot, me, mates, rivals, dir) ?? { x: 0, z: 0 }, power: 0.6, loft: 0.4 };
    return finish(bot, goal, sprint, action);
  }

  const mine = set ? set.team === bot.team : true;
  const takes = set ? mine && set.taker === bot.id : chaser?.id === bot.id;
  if (takes && !holder) {
    // Colocarse detrás del balón, mirando a la portería rival.
    const aim = { x: clamp(me.x * 0.2, -2.5, 2.5), z: goalZ };
    const ax = aim.x - ball.x, az = aim.z - ball.z;
    const al = Math.hypot(ax, az) || 1;
    const behind = dist > 1.6 ? 1 : 0;
    goal = { x: ball.x - (ax / al) * behind, z: ball.z - (az / al) * behind };
    sprint = dist > 3;
    const pressed = rivals.some((r) => Math.hypot(r.x - me.x, r.z - me.z) < 3);
    const toGoal = Math.hypot(ball.x, goalZ - ball.z);
    if (dist < 1.6 && ball.y < 1.9 && !brain.wait) {
      const mate = passTarget(bot, me, mates, rivals, dir);
      if (set?.type === 'penalty' || toGoal < skill.shoot) {
        const corner = (brain.random() < 0.5 ? -1 : 1) * (FUT.goalW - 0.9);
        action = { shoot: { x: corner, z: goalZ }, power: set?.type === 'penalty' ? 0.75 : clamp(toGoal / 22, 0.5, 1), loft: 0.12 + brain.random() * 0.12, curve: (brain.random() - 0.5) * 5 };
      } else if (set?.type === 'corner') {
        action = { shoot: { x: 0, z: goalZ - dir * 6 }, power: 0.62, loft: 0.55 };
      } else if (set || pressed) {
        const to = mate ?? { x: 0, z: ball.z + dir * 15 };
        action = { shoot: to, power: clamp(Math.hypot(to.x - ball.x, to.z - ball.z) / 30, 0.3, 0.85), loft: 0.08 };
      }
      if (action) brain.wait = skill.think + 0.25;
    }
  } else {
    goal = homeSpot(bot.role, dir, ball);
    sprint = Math.hypot(goal.x - me.x, goal.z - me.z) > 8;
  }

  // Barrida al rival que lleva el balón.
  if (!set && !holder && !action && dist > 1.6 && dist < 3.4 && ball.y < 1 && brain.random() < skill.tackle * dt
    && rivals.some((r) => distBall(r) < 1.4)) action = { tackle: true, toward: ball };

  return finish(bot, goal, sprint, action);
}

// El compañero más adelantado que esté libre.
export function passTarget(bot, from, mates, rivals, dir) {
  let best = null;
  let score = -Infinity;
  for (const m of mates) {
    if (m.id === bot.id || m.role === 0) continue;
    const d = Math.hypot(m.x - from.x, m.z - from.z);
    if (d < 4 || d > 28) continue;
    const free = Math.min(8, ...rivals.map((r) => Math.hypot(r.x - m.x, r.z - m.z)));
    const value = (m.z - from.z) * dir + free * 2 - d * 0.2;
    if (value > score) {
      score = value;
      best = m;
    }
  }
  return best && { x: best.x, z: best.z };
}

function finish(bot, goal, sprint, action, face) {
  const dx = goal.x - bot.body.x;
  const dz = goal.z - bot.body.z;
  const d = Math.hypot(dx, dz);
  const yaw = d > 0.35 ? yawTo(dx, dz) : (face ?? bot.yaw);
  return { input: { mx: 0, mz: d > 0.35 ? Math.min(1, d) : 0, yaw, sprint, jumpPressed: false, jumpHeld: false }, action };
}
