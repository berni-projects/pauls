// Física del jugador (sin dependencias de Three.js para poder probarla en Node).
import { PHYS, WEIGHT, weightStats } from './constants.js';
import { platformPose, hazardPose } from './course.js';

export const CRUMBLE_DELAY = 0.85;
export const CRUMBLE_RESPAWN = 4;

export function createBody() {
  return {
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    grounded: false,
    ground: -1,
    lastIndex: 0,
    lastGroundY: 0,
    coyote: 0,
    buffer: 0,
    jumps: 0,
    boost: 0,
    stun: 0,
    frozen: 0,
    hitCooldown: 0,
  };
}

export function spawnOn(body, course, index, offset = 0, t = 0) {
  const p = course.platforms[index];
  const pose = platformPose(p, t);
  const air = p.type === 'gate'; // en las puertas de la caída libre se reaparece en el aire
  Object.assign(body, createBody(), {
    x: pose.x + Math.cos(p.yaw) * offset,
    y: pose.y,
    z: pose.z - Math.sin(p.yaw) * offset,
    lastGroundY: pose.y,
    lastIndex: index,
    grounded: !air,
    ground: air ? -1 : index,
  });
}

export function crumbleState(world, i, t) {
  const at = world.crumble.get(i);
  if (at === undefined) return 'solid';
  const dt = t - at;
  if (dt < CRUMBLE_DELAY) return 'shaking';
  if (dt < CRUMBLE_RESPAWN) return 'gone';
  world.crumble.delete(i);
  return 'solid';
}

export function createWorld(course) {
  return { course, crumble: new Map() };
}

function toLocal(p, pose, x, z) {
  const dx = x - pose.x;
  const dz = z - pose.z;
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}

function toWorldDir(p, lx, lz) {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  return { x: lx * c + lz * s, z: -lx * s + lz * c };
}

export const isDiving = (body, course) => !body.grounded && (course.freefall ? body.y < -1.5 : course.platforms[body.lastIndex]?.type === 'dive');

// En plena caída un golpe aparta y frena, en vez de levantar como en el suelo.
export function strikeVelocity(course, body, v) {
  return course.freefall && isDiving(body, course) ? [v[0], body.vy * 0.45, v[2]] : v;
}

// Empuje de una patada o de un golpe.
export function launch(body, vx, vy, vz, stun = 0.45) {
  body.vx = vx;
  body.vy = vy;
  body.vz = vz;
  body.stun = stun;
  body.frozen = 0; // un golpe rompe el hielo
  body.grounded = false;
  body.ground = -1;
  body.jumps = 1;
}

// En la guerra, a quien golpean no le queda salto para volver hasta que pise suelo.
export function disarm(body) {
  body.jumps = 2;
  body.coyote = 0;
  body.buffer = 0;
}

// input: { mx, mz, yaw, sprint, jumpPressed, jumpHeld, weight }
export function stepBody(body, input, world, t, dt, events) {
  const { course } = world;
  const platforms = course.platforms;

  body.stun = Math.max(0, body.stun - dt);
  body.frozen = Math.max(0, body.frozen - dt);
  // Congelado no se puede mover ni saltar.
  if (body.frozen > 0) input = { ...input, mx: 0, mz: 0, jumpPressed: false };
  body.boost = Math.max(0, body.boost - dt);
  body.hitCooldown = Math.max(0, body.hitCooldown - dt);

  // Arrastre de plataformas móviles.
  if (body.grounded && body.ground >= 0 && platforms[body.ground].move) {
    const p = platforms[body.ground];
    const a = platformPose(p, t - dt);
    const b = platformPose(p, t);
    body.x += b.x - a.x;
    body.y += b.y - a.y;
    body.z += b.z - a.z;
  }

  // Movimiento horizontal.
  let mx = input.mx || 0;
  let mz = input.mz || 0;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const weight = input.weight || WEIGHT.base;
  const stats = weightStats(weight);
  const diving = isDiving(body, course);
  let speed = input.sprint ? PHYS.sprintSpeed : PHYS.walkSpeed;
  if (body.boost > 0) speed = PHYS.sprintSpeed * PHYS.boostMultiplier;
  speed *= stats.speed;
  if (diving) speed = PHYS.diveSpeed;
  const sin = Math.sin(input.yaw);
  const cos = Math.cos(input.yaw);
  const tx = (-sin * mz + cos * mx) * speed;
  const tz = (-cos * mz - sin * mx) * speed;
  if (body.stun <= 0) {
    let accel = body.grounded ? PHYS.groundAccel : PHYS.airAccel;
    // En el aire sin teclas se conserva el impulso.
    if (!body.grounded && len === 0) accel = 1.2;
    if (diving) accel = len === 0 ? 0.8 : 4;
    const k = 1 - Math.exp(-accel * dt);
    body.vx += (tx - body.vx) * k;
    body.vz += (tz - body.vz) * k;
  }

  // Salto con margen de gracia, memoria de pulsación y doble salto.
  body.coyote = body.grounded ? PHYS.coyoteTime : Math.max(0, body.coyote - dt);
  body.buffer = input.jumpPressed ? PHYS.jumpBuffer : Math.max(0, body.buffer - dt);
  if (body.buffer > 0) {
    if (body.coyote > 0) {
      body.vy = PHYS.jumpVelocity * stats.jump;
      body.jumps = 1;
      body.coyote = 0;
      body.buffer = 0;
      body.grounded = false;
      body.ground = -1;
      events.push({ type: 'jump' });
    } else if (body.jumps < 2 && input.jumpPressed && !diving) {
      body.vy = PHYS.doubleJumpVelocity * stats.jump;
      body.jumps = 2;
      body.buffer = 0;
      events.push({ type: 'djump' });
    }
  }

  let g = PHYS.gravity;
  if (body.vy > 0 && !input.jumpHeld && body.jumps > 0) g *= 1.35;
  body.vy = Math.max(-40, body.vy - g * dt);
  // En caída libre el aire frena; con Shift se cae en picado.
  if (diving) {
    const air = course.freefall;
    let limit = input.sprint ? (air?.fast ?? PHYS.diveFallFast) : (air?.slow ?? PHYS.diveFall);
    if (air && body.boost > 0) limit *= 1.4; // turbo de los aros
    body.vy = Math.max(body.vy, -limit);
  }

  const prevY = body.y;
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.z += body.vz * dt;
  if (course.freefall) stepShaft(body, course, prevY, t, dt, events);

  const wasGrounded = body.grounded;
  const fallSpeed = -body.vy;
  body.grounded = false;
  let landedOn = -1;

  for (const p of platforms) {
    if (p.type === 'gate') continue;
    // Descarte rápido (el margen cubre la amplitud de las móviles).
    const reach = (p.w + p.l) / 2 + 2;
    if (Math.abs(body.z - p.z) > reach + 3 || Math.abs(body.x - p.x) > reach + 3) continue;
    const pose = platformPose(p, t);
    if (p.type === 'crumble' && crumbleState(world, p.i, t) === 'gone') continue;

    const { lx, lz } = toLocal(p, pose, body.x, body.z);
    const hw = p.w / 2;
    const hl = p.l / 2;
    const cx = Math.max(-hw, Math.min(hw, lx));
    const cz = Math.max(-hl, Math.min(hl, lz));
    const ox = lx - cx;
    const oz = lz - cz;
    const dist2 = ox * ox + oz * oz;
    // Se puede apoyar con parte del cuerpo fuera del borde.
    const foot = PHYS.radius * 0.75;
    const top = pose.y;
    const bottom = pose.y - p.h;
    const rise = p.move ? Math.abs(p.move.ay * p.move.amp) * 0.1 : 0;

    if (dist2 <= foot * foot && body.vy <= 0.5 + rise && prevY >= top - 0.12 - rise && body.y <= top + 0.001) {
      body.y = top;
      body.vy = 0;
      body.grounded = true;
      body.ground = p.i;
      landedOn = p.i;
      continue;
    }

    const r = PHYS.radius;
    if (dist2 < r * r && body.y < top - 0.02 && body.y + PHYS.height > bottom) {
      if (prevY + PHYS.height <= bottom + 0.15 && body.vy > 0) {
        body.y = bottom - PHYS.height;
        body.vy = 0;
      } else if (top - body.y < 0.35 && body.vy <= 0) {
        // Escalón pequeño: subir al borde.
        body.y = top;
        body.vy = 0;
        body.grounded = true;
        body.ground = p.i;
        landedOn = p.i;
      } else {
        // Choque lateral: empujar hacia fuera.
        let nx, nz, push;
        if (dist2 > 1e-8) {
          const dist = Math.sqrt(dist2);
          nx = ox / dist; nz = oz / dist; push = r - dist;
        } else if (hw - Math.abs(lx) < hl - Math.abs(lz)) {
          nx = Math.sign(lx) || 1; nz = 0; push = hw - Math.abs(lx) + r;
        } else {
          nx = 0; nz = Math.sign(lz) || 1; push = hl - Math.abs(lz) + r;
        }
        const n = toWorldDir(p, nx, nz);
        body.x += n.x * push;
        body.z += n.z * push;
        const into = body.vx * n.x + body.vz * n.z;
        if (into < 0) { body.vx -= n.x * into; body.vz -= n.z * into; }
      }
    }
  }

  if (body.grounded) {
    const p = platforms[body.ground];
    body.lastGroundY = body.y;
    body.lastIndex = body.ground;
    body.jumps = 0;
    if (!wasGrounded) events.push({ type: 'land', impact: fallSpeed, index: landedOn });
    events.push({ type: 'platform', index: body.ground });
    if (p.type === 'bounce') {
      body.vy = PHYS.bounceVelocity;
      body.grounded = false;
      body.ground = -1;
      body.jumps = 1;
      events.push({ type: 'bounce', index: p.i });
    } else if (p.type === 'boost') {
      if (body.boost <= 0) events.push({ type: 'boost' });
      body.boost = PHYS.boostSeconds;
    } else if (p.type === 'crumble' && !world.crumble.has(p.i)) {
      // Cuanto más peso, antes se rompe.
      world.crumble.set(p.i, t - CRUMBLE_DELAY * (1 - stats.crumble));
      events.push({ type: 'crumble', index: p.i });
    }
  } else {
    body.ground = -1;
    if (wasGrounded && body.jumps === 0) body.jumps = 1;
  }

  // Barras giratorias.
  if (body.hitCooldown <= 0) {
    for (const p of platforms) {
      if (!p.spinner) continue;
      if (body.y > p.y + 0.72 || body.y + PHYS.height < p.y + 0.4) continue;
      const a = p.spinner.speed * t + p.spinner.phase;
      const ux = Math.cos(a);
      const uz = -Math.sin(a);
      const dx = body.x - p.x;
      const dz = body.z - p.z;
      const along = Math.max(-p.spinner.len, Math.min(p.spinner.len, dx * ux + dz * uz));
      const ex = dx - ux * along;
      const ez = dz - uz * along;
      if (Math.hypot(ex, ez) > PHYS.radius + 0.18) continue;
      // Empuje en la dirección en la que gira la barra.
      const dir = Math.sign(p.spinner.speed) * (Math.sign(along) || 1);
      body.vx = -Math.sin(a) * dir * 11;
      body.vz = -Math.cos(a) * dir * 11;
      body.vy = 7;
      body.stun = 0.4;
      body.hitCooldown = 0.7;
      body.grounded = false;
      body.ground = -1;
      body.jumps = 1;
      events.push({ type: 'hit' });
    }
  }

  // Drones de la caída libre.
  if (body.hitCooldown <= 0 && diving) {
    for (const h of course.hazards) {
      if (Math.abs(body.y - h.y) > 3) continue;
      const q = hazardPose(h, t);
      const dx = body.x - q.x;
      const dy = body.y + 0.9 - q.y;
      const dz = body.z - q.z;
      if (Math.hypot(dx, dy, dz) > h.r + 0.5) continue;
      const d = Math.hypot(dx, dz) || 1;
      body.vx = (dx / d) * 11;
      body.vz = (dz / d) * 11;
      body.vy = -6;
      body.stun = 0.35;
      body.hitCooldown = 0.6;
      events.push({ type: 'hit' });
    }
  }

  const next = platforms[body.lastIndex + 1];
  const floor = Math.min(body.lastGroundY, next ? next.y : body.lastGroundY);
  if (body.y < floor - PHYS.killDepth) events.push({ type: 'fall' });
}

// El pozo de la caída libre: puertas de avance, paredes invisibles, aros y obstáculos.
function stepShaft(body, course, prevY, t, dt, events) {
  if (body.y > -3) return; // todavía en la isla de salida
  const shaft = course.freefall;

  // No se puede salir del pozo.
  const ox = body.x - shaft.x;
  const oz = body.z - shaft.z;
  const out = Math.hypot(ox, oz);
  if (out > shaft.r) {
    const nx = ox / out;
    const nz = oz / out;
    const back = Math.min(out - shaft.r, 14 * dt);
    body.x -= nx * back;
    body.z -= nz * back;
    const away = body.vx * nx + body.vz * nz;
    if (away > 0) { body.vx -= nx * away; body.vz -= nz * away; }
  }

  let next = course.platforms[body.lastIndex + 1];
  while (next?.type === 'gate' && body.y < next.y) {
    body.lastIndex = next.i;
    body.lastGroundY = next.y;
    events.push({ type: 'platform', index: next.i });
    next = course.platforms[next.i + 1];
  }

  for (let k = 0; k < course.items.length; k++) {
    const item = course.items[k];
    // Van ordenados de arriba abajo.
    if (item.y > body.y + 30) continue;
    if (item.y < body.y - 8) break;
    const dx = body.x - item.x;
    const dz = body.z - item.z;
    const crossed = prevY > item.y && body.y <= item.y;
    if (item.kind === 'ring') {
      if (crossed && Math.hypot(dx, dz) < item.r) {
        body.boost = PHYS.boostSeconds;
        events.push({ type: 'ring', index: k });
      }
    } else if (item.kind === 'wall') {
      if (crossed && Math.hypot(dx, dz) > item.r - 0.15) events.push({ type: 'fall', why: 'wall' });
    } else if (item.kind === 'mine') {
      if (Math.hypot(dx, body.y + 0.9 - item.y, dz) < item.r + 0.4) events.push({ type: 'fall', why: 'mine' });
    } else if (item.kind === 'wind') {
      if (Math.abs(body.y - item.y) < item.h / 2 && Math.hypot(dx, dz) < item.r) {
        body.vx += item.ax * item.force * dt;
        body.vz += item.az * item.force * dt;
      }
    } else if (body.hitCooldown <= 0 && body.y < item.y + 0.4 && body.y + PHYS.height > item.y - 0.4) {
      // Aspa giratoria: distancia a la barra, que cruza el pozo entero.
      const a = item.speed * t + item.phase;
      const side = dx * Math.sin(a) + dz * Math.cos(a);
      if (Math.abs(side) > PHYS.radius + 0.4) continue;
      const push = side < 0 ? -11 : 11;
      body.vx = Math.sin(a) * push;
      body.vz = Math.cos(a) * push;
      body.vy = -5;
      body.stun = 0.45;
      body.hitCooldown = 0.7;
      events.push({ type: 'hit' });
    }
  }
}
