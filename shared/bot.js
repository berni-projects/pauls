// Cerebro de los bots: decide las teclas a pulsar. Corren, saltan y patean con la misma física
// que una persona; antes de despegar ensayan el salto para no tirarse a ciegas.
import { PHYS } from './constants.js';
import { platformPose, hazardPose } from './course.js';
import { isDiving, stepBody, crumbleState } from './physics.js';

// La dificultad no cambia lo que pueden hacer ni su velocidad: solo reflejos, despistes y puntería.
export const SKILLS = {
  facil: { reaction: 0.3, mistake: 0.05, kickDelay: 0.6, powerDelay: 45 },
  normal: { reaction: 0.1, mistake: 0.012, kickDelay: 0.25, powerDelay: 28 },
  dificil: { reaction: 0, mistake: 0, kickDelay: 0.06, powerDelay: 16 },
};

// Formas de dar un salto: corriendo o andando, doble salto apurado o temprano y a qué
// distancia saltar una barra giratoria.
const PLANS = [1.1, 1.6, 0.75].flatMap((bar) => [
  { sprint: true, early: false, bar },
  { sprint: true, early: true, bar },
  { sprint: false, early: false, bar },
  { sprint: false, early: true, bar },
]);

export function createBrain(skill = SKILLS.normal, random = Math.random) {
  return { skill, random, from: -1, wait: 0, leaving: false, clumsy: false, held: false, stuck: 0, plan: PLANS[0], hold: 0, recover: false, aim: 0 };
}

const clamp = (v, max) => Math.max(-max, Math.min(max, v));

// Punto de la plataforma más cercano al cuerpo, un poco hacia dentro.
function nearest(p, pose, body) {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const dx = body.x - pose.x;
  const dz = body.z - pose.z;
  const lx = clamp(dx * c - dz * s, Math.max(0, p.w / 2 - 0.6));
  const lz = clamp(dx * s + dz * c, Math.max(0, p.l / 2 - 0.6));
  return { x: pose.x + lx * c + lz * s, y: pose.y, z: pose.z - lx * s + lz * c };
}

// Las teclas de este instante. `edge` indica que el salto es el de abandonar la plataforma.
function decide(brain, body, world, t, dt, weight) {
  const { course } = world;
  const from = body.lastIndex;
  const src = course.platforms[from];
  const to = course.platforms[Math.min(from + 1, course.finishIndex)];

  if (brain.from !== from) {
    brain.from = from;
    brain.leaving = src.type === 'spinner' || src.type === 'bounce';
    brain.wait = ['crumble', 'boost', 'spinner', 'bounce', 'start'].includes(src.type) ? 0 : brain.skill.reaction * (0.5 + brain.random());
    brain.clumsy = brain.random() < brain.skill.mistake;
    brain.held = false;
    brain.stuck = 0;
    brain.hold = 0;
    brain.plan = PLANS[0];
  }
  brain.stuck += dt;
  if (body.grounded) brain.recover = false;
  else if (body.stun > 0) brain.recover = true;

  let target = platformPose(to, t + 0.45);
  if (to.spinner) {
    target.x += Math.sin(to.yaw) * (to.l / 2 - 0.8);
    target.z += Math.cos(to.yaw) * (to.l / 2 - 0.8);
  }
  const here = platformPose(src, t);
  // Tras un golpe, volver a la plataforma que pille más cerca.
  if (brain.recover && !(src.type === 'crumble' && crumbleState(world, from, t) === 'gone')) {
    const back = nearest(src, here, body);
    const ahead = nearest(to, target, body);
    target = Math.hypot(back.x - body.x, back.z - body.z) < Math.hypot(ahead.x - body.x, ahead.z - body.z) ? back : ahead;
  }
  // Punto de salida: cerca del extremo delantero de la plataforma actual.
  const margin = Math.max(0, src.l / 2 - 1.3);
  const exitX = here.x - Math.sin(src.yaw) * margin;
  const exitZ = here.z - Math.cos(src.yaw) * margin;
  if (Math.hypot(exitX - body.x, exitZ - body.z) < 0.6 || !body.grounded || brain.stuck > 6) brain.leaving = true;
  let dx = (brain.leaving ? target.x : exitX) - body.x;
  let dz = (brain.leaving ? target.z : exitZ) - body.z;
  let dist = Math.hypot(dx, dz) || 0.001;
  const diving = isDiving(body, course);
  let sprint = brain.plan.sprint;

  if (diving) {
    // Picar (Shift) solo si sobra altura para llegar a la diana.
    sprint = (body.y - target.y) / PHYS.diveFallFast > dist / PHYS.diveSpeed + 0.5;
    // Apartarse de los drones que hay debajo.
    for (const h of course.hazards) {
      const below = body.y - h.y;
      if (below < -1 || below > 14) continue;
      const q = hazardPose(h, t + Math.max(0, below) / PHYS.diveFall);
      const ax = body.x - q.x;
      const az = body.z - q.z;
      const gap = Math.hypot(ax, az) || 0.001;
      if (gap > h.r + 2) continue;
      dx = ax / gap * 6 + dx / dist * 2;
      dz = az / gap * 6 + dz / dist * 2;
      dist = Math.hypot(dx, dz) || 0.001;
      sprint = false;
    }
  }
  const yaw = Math.atan2(-dx, -dz);

  let jump = false;
  let edge = false;
  if (body.grounded && src.type !== 'bounce') {
    // Saltar cuando el siguiente paso ya no tiene suelo.
    const rx = body.x + (dx / dist) * 0.45 - here.x;
    const rz = body.z + (dz / dist) * 0.45 - here.z;
    const lx = rx * Math.cos(src.yaw) - rz * Math.sin(src.yaw);
    const lz = rx * Math.sin(src.yaw) + rz * Math.cos(src.yaw);
    if (Math.abs(lx) > src.w / 2 || Math.abs(lz) > src.l / 2) jump = edge = true;
    if (src.spinner) {
      const a = src.spinner.speed * t + src.spinner.phase;
      const perp = Math.abs((body.x - src.x) * Math.sin(a) + (body.z - src.z) * Math.cos(a));
      if (perp < brain.plan.bar) jump = true;
      // Antes de meterse en el círculo de la barra se ensaya el cruce entero.
      const radius = Math.hypot(body.x - src.x, body.z - src.z);
      const behind = (body.x - src.x) * Math.sin(src.yaw) + (body.z - src.z) * Math.cos(src.yaw) > 0;
      if (behind && radius > src.spinner.len + 0.45 && radius < src.spinner.len + 1.2) edge = true;
    }
  } else if (!body.grounded && body.jumps < 2 && !diving && body.vy < (brain.plan.early ? 1 : 0)
    && (brain.recover || ((brain.plan.early || body.y < target.y + 1) && dist > 1))) {
    jump = !brain.clumsy;
  }
  if (jump) brain.held = true;

  // Frenar en el aire si vamos a pasarnos.
  let drive = 1;
  if (brain.leaving && !body.grounded) {
    const rise = body.y - target.y;
    const tLand = diving
      ? Math.max(0, rise) / (sprint ? PHYS.diveFallFast : PHYS.diveFall)
      : (body.vy + Math.sqrt(Math.max(0, body.vy * body.vy + 2 * PHYS.gravity * rise))) / PHYS.gravity;
    const toward = (body.vx * dx + body.vz * dz) / dist;
    if (tLand > 0.05) drive = toward * tLand > dist + 0.5 ? -1 : dist < 0.7 ? 0 : 1;
  }
  if (body.grounded && brain.wait > 0) {
    brain.wait -= dt;
    drive = 0;
    jump = edge = false;
  }

  return { mx: 0, mz: drive, yaw, sprint, jumpPressed: jump, jumpHeld: brain.held, weight, edge };
}

// ¿Aterriza más adelante si salta ahora con este plan?
function lands(brain, plan, body, world, t, weight) {
  const ghost = { ...body };
  const mind = { ...brain, plan, wait: 0, clumsy: false };
  const copy = { course: world.course, crumble: new Map(world.crumble) };
  const from = body.lastIndex;
  const floor = Math.min(body.y, world.course.platforms[Math.min(from + 1, world.course.finishIndex)].y) - 4;
  const events = [];
  for (let n = 1; n <= 480; n++) {
    const now = t + n * PHYS.step;
    events.length = 0;
    stepBody(ghost, decide(mind, ghost, copy, now, PHYS.step, weight), copy, now, PHYS.step, events);
    if (ghost.grounded && ghost.ground > from) return true;
    if (events.some((e) => e.type === 'hit')) return false;
    if (events.some((e) => e.type === 'bounce' && e.index > from)) return true;
    if (ghost.y < floor) return false;
  }
  return false;
}

// Caída libre: apunta al agujero del próximo muro o al próximo aro y se aparta de lo que mata.
function fallInput(brain, body, world, t, dt, weight) {
  const { course } = world;
  const shaft = course.freefall;
  if (body.grounded) {
    return { mx: 0, mz: 1, yaw: Math.atan2(body.x - shaft.x, body.z - shaft.z), sprint: true, jumpPressed: false, jumpHeld: false, weight };
  }
  let goal = null;
  let wall = false;
  const danger = [];
  for (const item of course.items) {
    const below = body.y - item.y;
    if (below < -1) continue;
    if (below > 70) break;
    if (item.kind === 'wall') {
      goal = item;
      wall = true;
      break; // lo primero es pasar el muro
    }
    if (item.kind === 'ring' && !goal && below < 45 && below > 6) goal = item;
    if (item.kind === 'mine' && below < 28) danger.push(item);
  }
  // Un despiste: mientras dura, no mira dónde cae.
  brain.wait -= dt;
  if (brain.wait <= 0) {
    brain.wait = 1;
    brain.clumsy = brain.random() < brain.skill.mistake * 6;
  }
  for (const h of course.hazards) {
    const below = body.y - h.y;
    if (below < -1 || below > 16) continue;
    danger.push({ ...hazardPose(h, t + Math.max(0, below) / shaft.slow), r: h.r });
  }

  let wx = goal ? goal.x - body.x : (shaft.x - body.x) * 0.3;
  let wz = goal ? goal.z - body.z : (shaft.z - body.z) * 0.3;
  wx = wx * 2.5 - body.vx * 0.5;
  wz = wz * 2.5 - body.vz * 0.5;
  let dodging = false;
  for (const d of danger) {
    const ax = body.x - d.x;
    const az = body.z - d.z;
    const gap = Math.hypot(ax, az) || 0.001;
    if (gap > d.r + 2.5) continue;
    dodging = true;
    const push = 20 * (1 - gap / (d.r + 2.5)) + 8;
    wx += (ax / gap) * push;
    wz += (az / gap) * push;
  }
  if (brain.clumsy) wx = wz = 0;
  return {
    mx: clamp(wx / PHYS.diveSpeed, 1),
    mz: clamp(-wz / PHYS.diveSpeed, 1),
    yaw: 0,
    sprint: !wall && !dodging && brain.skill.reaction < 0.2,
    jumpPressed: false,
    jumpHeld: false,
    weight,
  };
}

export function botInput(brain, body, world, t, dt, weight) {
  if (world.course.freefall) return fallInput(brain, body, world, t, dt, weight);
  brain.hold = Math.max(0, brain.hold - dt);
  let input = decide(brain, body, world, t, dt, weight);
  if (body.frozen > 0) return input;
  if (!input.edge || brain.clumsy) return input;
  // En una plataforma que se derrumba no se puede esperar.
  const src = world.course.platforms[body.lastIndex];
  const urgent = src.type === 'crumble' || brain.stuck > (src.spinner ? 20 : 8);
  if (!brain.hold) {
    const plan = [brain.plan, ...PLANS].find((p) => lands(brain, p, body, world, t, weight));
    if (plan) {
      brain.plan = plan;
      return { ...input, sprint: plan.sprint };
    }
    if (urgent) return input;
    brain.hold = 0.08;
  }
  // Aún no llega: se aparta del borde y espera su momento.
  const far = src.spinner && Math.hypot(body.x - src.x, body.z - src.z) > src.spinner.len + 1.1;
  return { ...input, mz: far ? 0 : -0.6, jumpPressed: false };
}
