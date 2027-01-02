// Bot de guerra: no se cae a propósito, se coloca entre el centro y su rival y lo empuja hacia fuera.
import { PHYS } from './constants.js';

const MARGIN = 1.5;

export function warInput(brain, body, world, rivals, dt, weight) {
  const floor = world.course.platforms[0];
  const half = floor.w / 2;
  brain.air = body.grounded ? 0 : (brain.air ?? 0) + dt;
  brain.held = body.grounded ? false : brain.held;

  let goalX = 0;
  let goalZ = 0;
  let sprint = true;
  let drive = 1;
  let jump = false;
  const outside = Math.abs(body.x) > half - 0.2 || Math.abs(body.z) > half - 0.2;
  const nearEdge = Math.abs(body.x) > half - MARGIN || Math.abs(body.z) > half - MARGIN;

  let target = null;
  let best = Infinity;
  for (const r of rivals) {
    // Prefiere a quien está cerca y, sobre todo, cerca del borde.
    const score = Math.hypot(r.x - body.x, r.z - body.z) - Math.max(Math.abs(r.x), Math.abs(r.z)) * 0.4;
    if (score < best) {
      best = score;
      target = r;
    }
  }

  if (outside) {
    // Recuperación: hacia dentro y doble salto cuando empieza a caer.
    if (!body.grounded && body.jumps < 2 && body.stun <= 0 && body.vy < 1 && brain.random() > brain.skill.mistake * 3) jump = true;
  } else if (!nearEdge && target) {
    const out = Math.hypot(target.x, target.z) || 1;
    const back = Math.min(1.3, Math.hypot(target.x - body.x, target.z - body.z) * 0.5);
    goalX = target.x - (target.x / out) * back;
    goalZ = target.z - (target.z / out) * back;
    // Contra quien ataca de frente, el rival de Superate entra por la espalda.
    const behindX = target.x + Math.sin(target.yaw) * 1.6;
    const behindZ = target.z + Math.cos(target.yaw) * 1.6;
    if (brain.plan_?.flank && Math.hypot(behindX - body.x, behindZ - body.z) > 1.2 && Math.max(Math.abs(behindX), Math.abs(behindZ)) < half - MARGIN) {
      goalX = behindX;
      goalZ = behindZ;
    }
    const dist = Math.hypot(target.x - body.x, target.z - body.z);
    sprint = dist > 3;
    if (dist < 1.3) {
      goalX = target.x;
      goalZ = target.z;
      drive = 0;
    }
    if (body.grounded && target.y > body.y + 0.6 && dist < 4) jump = true;
  }

  let dx = goalX - body.x;
  let dz = goalZ - body.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.3) drive = 0;
  // Si quiere avanzar y no se mueve, hay un bloque delante: salta.
  brain.stuck = drive && body.grounded && Math.hypot(body.vx, body.vz) < 1 ? brain.stuck + dt : 0;
  if (brain.stuck > 0.2) {
    jump = true;
    brain.stuck = 0;
  }
  if (!drive && target && !outside && !nearEdge) {
    dx = target.x - body.x;
    dz = target.z - body.z;
  }
  if (jump) brain.held = true;
  return { mx: 0, mz: drive, yaw: Math.atan2(-dx, -dz), sprint, jumpPressed: jump, jumpHeld: brain.held, weight };
}

export const KICK_REACH = PHYS.kickRange;
