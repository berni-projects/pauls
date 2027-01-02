// Física del kart como sólido rígido: masa, inercia, cuatro ruedas con suspensión y neumáticos, y el chasis
// que choca con el suelo. Nada lo pega a la pista: si no hay rueda apoyada, solo mandan la gravedad y el aire.
import { probe, nearest } from './kartrack.js';
import { kartStats } from './kartcfg.js';

export const KART = {
  respawnSpeed: 18, // carrerilla con la que se vuelve a la pista
  step: 1 / 120,
  mass: 180,
  inertia: [70, 92, 34], // cabeceo (X), guiñada (Y), balanceo (Z)
  rest: 0.22,
  radius: 0.22,
  mountY: -0.05,
  spring: 7000,
  damper: 800,
  wheels: [[-0.62, -0.72], [0.62, -0.72], [-0.62, 0.72], [0.62, 0.72]], // delanteras, traseras
  boostForce: 1500,
};
// Puntos del chasis que pueden tocar el suelo: la bandeja y, arriba, el arco antivuelco.
const CORNERS = [
  [-0.66, -0.12, -1], [0.66, -0.12, -1], [-0.66, -0.12, 1], [0.66, -0.12, 1],
  [-0.3, 0.85, 0.35], [0.3, 0.85, 0.35], [-0.5, 0.18, -0.95], [0.5, 0.18, -0.95],
];
const RIDE = KART.rest + KART.radius;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Gira un vector con un cuaternión [x, y, z, w].
export function rotate(q, x, y, z, out = [0, 0, 0]) {
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  out[0] = x + qw * tx + qy * tz - qz * ty;
  out[1] = y + qw * ty + qz * tx - qx * tz;
  out[2] = z + qw * tz + qx * ty - qy * tx;
  return out;
}
const unrotate = (q, x, y, z, out) => rotate([-q[0], -q[1], -q[2], q[3]], x, y, z, out);

// Orientación a partir de los ejes derecha, arriba y adelante (el kart mira hacia -Z).
export function quatFromAxes(r, u, f) {
  const m = [r[0], u[0], -f[0], r[1], u[1], -f[1], r[2], u[2], -f[2]];
  const trace = m[0] + m[4] + m[8];
  let q;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4];
  } else if (m[0] > m[4] && m[0] > m[8]) {
    const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2;
    q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s];
  } else if (m[4] > m[8]) {
    const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2;
    q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s];
  } else {
    const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2;
    q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s];
  }
  return q;
}

export function createKartBody(look) {
  return {
    stats: kartStats(look),
    p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0], w: [0, 0, 0],
    comp: [0, 0, 0, 0], steer: 0, spin: 0, hint: -1,
    grounded: 4, airTime: 0, back: 0, still: 0, drift: 0, nitro: 0.35, boosting: false, pad: 0, stuck: 0, upsideDown: 0,
  };
}

// Deja el kart parado (o con algo de carrerilla) sobre la muestra `i`, a `side` metros del centro.
export function placeKart(body, track, i, side = 0, speed = 0) {
  const s = track.samples[i];
  const height = RIDE - 0.06 - KART.mountY;
  body.p = [0, 1, 2].map((k) => s.p[k] + s.r[k] * side + s.n[k] * height);
  body.q = quatFromAxes(s.r, s.n, s.t);
  body.v = s.t.map((k) => k * speed);
  body.w = [0, 0, 0];
  body.comp = [0, 0, 0, 0];
  body.steer = 0;
  body.hint = i;
  body.grounded = 4;
  body.airTime = body.still = body.back = body.drift = body.pad = body.stuck = body.upsideDown = 0;
}

// Velocidad de un punto del sólido situado a `r` del centro de masas.
const velocityAt = (b, r) => [
  b.v[0] + b.w[1] * r[2] - b.w[2] * r[1],
  b.v[1] + b.w[2] * r[0] - b.w[0] * r[2],
  b.v[2] + b.w[0] * r[1] - b.w[1] * r[0],
];
// Inversa del tensor de inercia aplicada a un vector del mundo.
function inertiaInv(b, t) {
  const k = b.stats.mass / KART.mass;
  const local = unrotate(b.q, t[0], t[1], t[2], [0, 0, 0]);
  return rotate(b.q, local[0] / (KART.inertia[0] * k), local[1] / (KART.inertia[1] * k), local[2] / (KART.inertia[2] * k));
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Impulso en el punto `r` en la dirección `n`, suficiente para anular la velocidad de aproximación.
function collide(b, r, n, bounce, friction) {
  const vp = velocityAt(b, r);
  const vn = dot(vp, n);
  if (vn >= 0) return 0;
  const mass = b.stats.mass;
  const give = (axis) => {
    const rn = cross(r, axis);
    return 1 / mass + dot(axis, cross(inertiaInv(b, rn), r));
  };
  const apply = (axis, j) => {
    for (let k = 0; k < 3; k++) b.v[k] += (axis[k] * j) / mass;
    const dw = inertiaInv(b, cross(r, axis));
    for (let k = 0; k < 3; k++) b.w[k] += dw[k] * j;
  };
  const j = (-(1 + (vn < -1.5 ? bounce : 0)) * vn) / give(n);
  apply(n, j);
  const slide = velocityAt(b, r);
  const along = dot(slide, n);
  const tangent = [slide[0] - n[0] * along, slide[1] - n[1] * along, slide[2] - n[2] * along];
  const speed = Math.hypot(...tangent);
  if (speed > 0.01) {
    const axis = tangent.map((k) => -k / speed);
    apply(axis, Math.min(friction * j, speed / give(axis)));
  }
  return -vn;
}

const frame = {};

// Un paso de simulación. input: throttle y brake (0..1), steer (-1 izquierda, 1 derecha), hand y boost.
export function stepKart(b, input, track, dt = KART.step, events = null) {
  const st = b.stats;
  const { mass } = st;
  const heft = mass / KART.mass; // los muelles van a juego con el peso
  const force = [0, -mass * track.gravity, 0];
  const torque = [0, 0, 0];
  const apply = (f, r) => {
    const t = cross(r, f);
    for (let k = 0; k < 3; k++) { force[k] += f[k]; torque[k] += t[k]; }
  };
  const up = rotate(b.q, 0, 1, 0);
  const forward = rotate(b.q, 0, 0, -1);
  const right = rotate(b.q, 1, 0, 0);
  const speed = Math.hypot(...b.v);
  const vForward = dot(b.v, forward);

  // El volante tarda en girar y a mucha velocidad gira menos.
  const lock = 0.52 / (1 + Math.max(0, vForward) / 24);
  const wanted = clamp(input.steer, -1, 1) * lock;
  b.steer += clamp(wanted - b.steer, -2.6 * dt, 2.6 * dt);

  b.boosting = (input.boost && b.nitro > 0.02) || b.pad > 0;
  if (input.boost && b.nitro > 0.02 && b.pad <= 0) b.nitro = Math.max(0, b.nitro - dt * 0.38);
  b.pad = Math.max(0, b.pad - dt);

  const reversing = input.brake > 0 && input.throttle === 0 && vForward < 1;
  let grounded = 0;
  let slip = 0;
  for (let w = 0; w < 4; w++) {
    const [x, z] = KART.wheels[w];
    const rear = w > 1;
    const r = rotate(b.q, x, KART.mountY, z);
    const mx = b.p[0] + r[0];
    const my = b.p[1] + r[1];
    const mz = b.p[2] + r[2];
    probe(track, mx, my, mz, b.hint, frame);
    const n = frame.n;
    const facing = dot(up, n);
    // El rayo de la suspensión baja por el eje del propio kart: volcado o en el aire no toca nada.
    const length = facing > 0.35 ? frame.d / facing : Infinity;
    if (frame.gap || Math.abs(frame.lat) > frame.w + 0.15 || length > RIDE || frame.d < -0.5) {
      b.comp[w] = 0;
      continue;
    }
    grounded++;
    if (frame.boost && b.pad < 0.9) {
      if (b.pad <= 0) events?.push({ type: 'pad' });
      b.pad = 1.1;
    }
    const comp = Math.min(RIDE, RIDE - length);
    b.comp[w] = comp;
    const contact = [r[0] - up[0] * length, r[1] - up[1] * length, r[2] - up[2] * length];
    const vp = velocityAt(b, contact);
    const vn = dot(vp, n);
    const bump = comp > KART.rest ? (comp - KART.rest) * KART.spring * heft * 5 : 0;
    const load = clamp(KART.spring * heft * comp + bump - KART.damper * heft * vn, 0, mass * 60);
    apply([n[0] * load, n[1] * load, n[2] * load], contact);

    // Ejes de la rueda sobre el plano del suelo.
    const angle = rear ? 0 : -b.steer;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const heading = rotate(b.q, -s, 0, -c);
    const lift = dot(heading, n);
    const fwd = [heading[0] - n[0] * lift, heading[1] - n[1] * lift, heading[2] - n[2] * lift];
    const fl = Math.hypot(...fwd) || 1;
    fwd[0] /= fl; fwd[1] /= fl; fwd[2] /= fl;
    const side = cross(fwd, n);
    const vLong = dot(vp, fwd);
    const vLat = dot(vp, side);

    let mu = rear ? st.rear : st.front;
    if (rear && input.hand && speed > 3) mu *= st.slide;
    mu *= track.grip;
    const grip = mu * load;
    // Curva del neumático: agarra más al empezar a deslizar y luego cede un poco.
    const alpha = Math.atan2(vLat, Math.abs(vLong) + 1.2);
    let fy = -grip * Math.sin(1.35 * Math.atan(7.5 * alpha));
    const stop = (Math.abs(vLat) * (mass / 4)) / dt * 0.45;
    fy = clamp(fy, -stop, stop);

    let fx = 0;
    if (rear && input.throttle > 0 && !input.hand) fx += input.throttle * Math.min(st.force, st.power / Math.max(1, Math.abs(vLong))) * 0.5;
    else if (rear && input.throttle > 0) fx += input.throttle * st.force * 0.22;
    if (reversing) {
      if (rear && vLong > -8) fx -= input.brake * 520;
    } else if (input.brake > 0) fx -= Math.sign(vLong) * Math.min(input.brake * load * 1.25, Math.abs(vLong) * mass * 10);
    if (rear && input.hand) fx -= Math.sign(vLong) * Math.min(260, Math.abs(vLong) * mass);
    fx -= clamp(vLong * 12, -25, 25) * heft; // rodadura
    // Parado y sin acelerar, no se va cuesta abajo.
    if (!input.throttle && !input.brake && Math.abs(vLong) < 0.6) fx -= vLong * mass * 2;

    // Círculo de fricción: la goma no puede frenar y girar al máximo a la vez.
    const total = Math.hypot(fx, fy);
    const limit = grip * 1.05;
    if (total > limit && total > 0) {
      fx *= limit / total;
      fy *= limit / total;
    }
    if (rear) slip += Math.abs(alpha) * 0.5;
    apply([fwd[0] * fx, fwd[1] * fx, fwd[2] * fx], [contact[0] + up[0] * 0.18, contact[1] + up[1] * 0.18, contact[2] + up[2] * 0.18]);
    // La fuerza lateral entra algo por debajo del centro de masas: balancea sin volcar en cada curva.
    const height = -dot(contact, up) * 0.72;
    apply([side[0] * fy, side[1] * fy, side[2] * fy], [contact[0] + up[0] * height, contact[1] + up[1] * height, contact[2] + up[2] * height]);
  }

  // Turbo, resistencia del aire y un poco de carga aerodinámica.
  if (b.boosting) for (let k = 0; k < 3; k++) force[k] += forward[k] * KART.boostForce * (speed < 44 ? 1 : 0);
  for (let k = 0; k < 3; k++) force[k] -= b.v[k] * speed * st.drag;
  if (grounded) for (let k = 0; k < 3; k++) force[k] -= up[k] * Math.min(700, speed * speed * 0.55);

  if (grounded === 0) {
    // En el aire el piloto solo puede mover su peso: cabeceo con acelerador/freno y giro con el volante.
    const pitch = (input.brake - input.throttle) * 130;
    const yaw = -input.steer * 70;
    const local = unrotate(b.q, b.w[0], b.w[1], b.w[2], [0, 0, 0]);
    // El peso bajo del kart tiende a ponerlo de pie poco a poco.
    const level = cross(up, [0, 1, 0]);
    for (let k = 0; k < 3; k++) torque[k] += right[k] * (pitch - local[0] * 110) + up[k] * (yaw - local[1] * 45) - forward[k] * local[2] * 45 + level[k] * 140;
    for (let k = 0; k < 3; k++) torque[k] *= heft;
    b.airTime += dt;
  } else {
    if (b.airTime > 0.45 && up[1] > 0.6) {
      b.nitro = Math.min(1, b.nitro + Math.min(0.3, b.airTime * 0.18));
      events?.push({ type: 'land', air: b.airTime });
    }
    b.airTime = 0;
  }

  b.grounded = grounded;
  b.drift = grounded >= 2 && speed > 7 && slip / 2 > 0.07 ? slip : 0;
  if (b.drift) b.nitro = Math.min(1, b.nitro + dt * Math.min(0.3, b.drift * 0.55) * st.charge);

  for (let k = 0; k < 3; k++) b.v[k] += (force[k] / mass) * dt;
  const dw = inertiaInv(b, torque);
  for (let k = 0; k < 3; k++) b.w[k] = (b.w[k] + dw[k] * dt) * (1 - 0.25 * dt);

  // El chasis es sólido: rebota, raspa y puede volcar.
  let impact = 0;
  for (const corner of CORNERS) {
    const r = rotate(b.q, corner[0], corner[1], corner[2]);
    probe(track, b.p[0] + r[0], b.p[1] + r[1], b.p[2] + r[2], b.hint, frame);
    if (frame.gap) continue;
    const out = Math.abs(frame.lat) - frame.w;
    if (frame.wall && out > 0 && out < 1.2 && frame.d > -0.4 && frame.d < 1.3) {
      const side = Math.sign(frame.lat);
      const n = [-frame.r[0] * side, -frame.r[1] * side, -frame.r[2] * side];
      impact = Math.max(impact, collide(b, r, n, 0.35, 0.15));
      for (let k = 0; k < 3; k++) b.p[k] += n[k] * out * 0.25;
    } else if (out <= 0.15 && frame.d < 0 && frame.d > -0.7) {
      impact = Math.max(impact, collide(b, r, frame.n, 0.2, 0.45));
      for (let k = 0; k < 3; k++) b.p[k] += frame.n[k] * -frame.d * 0.22;
    }
  }
  if (impact > 3) events?.push({ type: 'hit', force: impact });

  for (let k = 0; k < 3; k++) b.p[k] += b.v[k] * dt;
  const [qx, qy, qz, qw] = b.q;
  const [wx, wy, wz] = b.w;
  const h = dt / 2;
  const q = [
    qx + h * (wx * qw + wy * qz - wz * qy),
    qy + h * (wy * qw + wz * qx - wx * qz),
    qz + h * (wz * qw + wx * qy - wy * qx),
    qw - h * (wx * qx + wy * qy + wz * qz),
  ];
  const len = Math.hypot(...q);
  b.q = q.map((k) => k / len);
  b.hint = nearest(track, b.p[0], b.p[1], b.p[2], b.hint);
  b.spin += (vForward / KART.radius) * dt;

  b.upsideDown = up[1] < 0.35 && speed < 3 ? b.upsideDown + dt : 0;
  b.stuck = input.throttle > 0 && speed < 1.2 ? b.stuck + dt : 0;
  b.still = speed < 1.5 ? b.still + dt : 0;
}

// Caído al vacío o volcado sin remedio: toca reaparecer.
export function kartLost(b, track) {
  const s = track.samples[b.hint];
  const below = b.p[1] < s.p[1] - 14 || b.p[1] < track.minY - 10;
  const away = Math.hypot(b.p[0] - s.p[0], b.p[2] - s.p[2]) > 45;
  return below || away || b.upsideDown > 2.5;
}

// Dos karts que chocan se empujan. Devuelve la fuerza del golpe (solo se mueve `b`).
export const bumpShare = (mine, other) => other / (mine + other);
export function bumpKart(b, p, v, share = 0.5) {
  const d = [b.p[0] - p[0], b.p[1] - p[1], b.p[2] - p[2]];
  const dist = Math.hypot(...d);
  const min = 1.55;
  if (dist >= min || dist < 0.001) return 0;
  // El golpe va en el plano del kart: un roce no lo lanza por los aires.
  const up = rotate(b.q, 0, 1, 0);
  const lift = dot(d, up) * 0.8;
  const flat = [d[0] - up[0] * lift, d[1] - up[1] * lift, d[2] - up[2] * lift];
  const size = Math.hypot(...flat) || 1;
  const n = flat.map((k) => k / size);
  const closing = dot([b.v[0] - v[0], b.v[1] - v[1], b.v[2] - v[2]], n);
  for (let k = 0; k < 3; k++) {
    b.p[k] += n[k] * (min - dist) * share;
    if (closing < 0) b.v[k] -= n[k] * closing * share * 1.4;
  }
  if (closing < -2) b.w[1] += (Math.random() - 0.5) * closing * 0.08;
  return closing < 0 ? -closing : 0;
}

// ---------- Vueltas ----------
// `passed` cuenta controles cruzados en orden. La salida es el control 0.
export function nextGate(track, passed) {
  return track.gates[(passed + 1) % track.gates.length];
}
export function crossedGate(track, body, passed) {
  const n = track.samples.length;
  const ahead = (body.hint - nextGate(track, passed) + n) % n;
  if (ahead > 45) return false;
  const s = track.samples[body.hint];
  return Math.hypot(body.p[0] - s.p[0], body.p[1] - s.p[1], body.p[2] - s.p[2]) < 14;
}
// Avance continuo para ordenar la carrera: controles más la fracción hasta el siguiente.
export function raceScore(track, passed, hint) {
  const n = track.samples.length;
  const from = track.gates[passed % track.gates.length];
  const span = (nextGate(track, passed) - from + n) % n || n;
  let done = (hint - from + n) % n;
  if (done > n / 2) done -= n;
  return passed + clamp(done / span, -0.5, 0.99);
}

// ---------- Piloto bot ----------
export const KART_SKILLS = {
  facil: { corner: 9, top: 24, boost: false, wobble: 0.16 },
  normal: { corner: 12, top: 31, boost: true, wobble: 0.08 },
  dificil: { corner: 14.5, top: 45, boost: true, wobble: 0.02 },
};

// `others` son las posiciones de los demás karts: si hay uno delante, lo rodea.
export function botDrive(body, track, skill, lane, t, others = []) {
  const { samples } = track;
  const n = samples.length;
  const speed = Math.hypot(...body.v);
  const look = Math.round(5 + speed * 0.32);
  const target = samples[(body.hint + look) % n];
  for (const p of others) {
    const ahead = unrotate(body.q, p[0] - body.p[0], p[1] - body.p[1], p[2] - body.p[2], [0, 0, 0]);
    if (ahead[2] < -0.5 && ahead[2] > -9 && Math.abs(ahead[0]) < 2 && Math.abs(ahead[1]) < 2) lane = ahead[0] > 0 ? -2.2 : 2.2;
  }
  const side = clamp(lane + Math.sin(t * 0.7 + lane * 3) * skill.wobble * 6, -2.2, 2.2) * (target.w < 4.5 || target.gap || target.loop ? 0 : 1);
  const local = unrotate(body.q, target.p[0] + target.r[0] * side - body.p[0], target.p[1] + target.r[1] * side - body.p[1], target.p[2] + target.r[2] * side - body.p[2], [0, 0, 0]);
  const angle = Math.atan2(local[0], -local[2]);

  // Con poco agarre (hielo) o poca gravedad (luna) hay menos goma para girar y frenar.
  const hold = track.grip * Math.min(1, track.gravity / 9.81 + 0.15);
  // Mira las curvas que vienen y la velocidad a la que caben.
  let limit = skill.top;
  let flying = false;
  for (let k = 0; k < 50; k += 5) {
    const a = samples[(body.hint + k) % n];
    const b = samples[(body.hint + k + 8) % n];
    if (a.gap || a.loop) { flying = true; continue; }
    const turn = Math.acos(clamp((a.t[0] * b.t[0] + a.t[2] * b.t[2]) / (Math.hypot(a.t[0], a.t[2]) * Math.hypot(b.t[0], b.t[2]) || 1), -1, 1));
    if (turn < 0.04) continue;
    const grip = skill.corner * hold * (1 + Math.abs(a.bank) * 0.45);
    const corner = Math.sqrt((grip * 8) / turn);
    limit = Math.min(limit, Math.sqrt(corner * corner + 2 * 8 * hold * k));
  }
  // Antes de un salto o un rizo hace falta velocidad, no prudencia.
  if (flying) limit = Math.max(limit, 27);
  const over = speed - limit;
  // Morro contra una valla: marcha atrás girando al revés.
  if (body.stuck > 0.8) body.back = 1.1;
  if (body.back > 0) {
    body.back -= KART.step;
    return { steer: angle > 0 ? -1 : 1, throttle: 0, brake: 1, hand: false, boost: false };
  }
  if (!body.grounded) {
    // En el aire corrige el cabeceo para caer sobre las cuatro ruedas.
    const nose = rotate(body.q, 0, 0, -1)[1] - clamp(body.v[1] / 60, -0.2, 0.1);
    return { steer: clamp(angle, -0.5, 0.5), throttle: nose > 0.06 ? 1 : 0, brake: nose < -0.06 ? 1 : 0, hand: false, boost: false };
  }
  return {
    // Si patina, contravolante: frena el giro que ya lleva.
    steer: clamp(angle * 2.4 + dot(body.w, rotate(body.q, 0, 1, 0)) * (1 - track.grip) * 0.9, -1, 1),
    throttle: over > 0.5 ? 0 : hold < 0.8 && Math.abs(angle) > 0.35 ? 0.45 : 1,
    brake: over > 3 ? Math.min(1, over / 8) : 0,
    hand: false,
    boost: (skill.boost || flying) && Math.abs(angle) < 0.12 && over < -3 && (flying || body.nitro > 0.45),
  };
}
