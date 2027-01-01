// FutPaul: medidas del campo y física del balón (las comparten sala, bots, vista y pruebas).
export const FUT = {
  halfW: 19, // bandas en x = ±halfW
  halfL: 30, // líneas de fondo en z = ±halfL
  goalW: 4.2, // medio ancho de la portería
  goalH: 2.8,
  goalD: 2.2,
  boxW: 10, // medio ancho del área
  boxL: 10, // fondo del área
  spot: 8, // punto de penalti
  circle: 6, // círculo central
  ball: 0.36,
  team: 5,
  margin: 3, // lo que se puede pisar fuera de las líneas
};

export const TEAMS = [
  { name: 'Naranjas', color: '#ff7a1a', keeper: '#43d17a' },
  { name: 'Azules', color: '#3d6bff', keeper: '#ff4f86' },
];

export const HALF_MINUTES = [2, 3, 5];

// Sentido (en z) hacia el que ataca un equipo; en la segunda parte se cambia de campo.
export const attackDir = (team, half) => (team === 0 ? -1 : 1) * (half === 2 ? -1 : 1);

export const inBox = (x, z, side) => Math.abs(x) <= FUT.boxW && z * side >= FUT.halfL - FUT.boxL && z * side <= FUT.halfL + 1;

export function pitchCourse() {
  const w = (FUT.halfW + FUT.margin + 1) * 2;
  const l = (FUT.halfL + FUT.margin + 1) * 2;
  return {
    seed: 0,
    level: 'fut',
    platforms: [{ i: 0, type: 'arena', x: 0, y: 0, z: 0, w, l, h: 2.2, yaw: 0, section: 0 }],
    checkpoints: [0],
    hazards: [],
    finishIndex: 0,
  };
}

export const createBall = (x = 0, z = 0) => ({ x, y: FUT.ball, z, vx: 0, vy: 0, vz: 0, curve: 0, fire: 0 });

const GRAVITY = 20;
const POST = 0.14;

// Avanza el balón. Devuelve 'post' si ha dado en un palo.
export function stepBall(b, dt) {
  const R = FUT.ball;
  let hit = null;
  b.fire = Math.max(0, b.fire - dt);
  b.vy -= GRAVITY * dt;
  const speed = Math.hypot(b.vx, b.vz);
  // El efecto curva la trayectoria mientras va por el aire.
  if (b.curve && speed > 4) {
    const k = (b.curve * dt) / speed;
    const vx = b.vx;
    b.vx += -b.vz * k;
    b.vz += vx * k;
    b.curve *= Math.exp(-dt * 1.2);
  }
  const onGround = b.y <= R + 0.02;
  const drag = Math.exp(-dt * (onGround ? 0.85 : 0.12));
  b.vx *= drag;
  b.vz *= drag;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  if (b.y < R) {
    b.y = R;
    b.vy = b.vy < -2.5 ? -b.vy * 0.6 : 0;
    b.curve *= 0.5;
  }

  const side = Math.sign(b.z) || 1;
  const depth = b.z * side - FUT.halfL;
  if (Math.abs(depth) < 1) {
    // Palos.
    if (b.y < FUT.goalH) {
      for (const px of [-FUT.goalW, FUT.goalW]) {
        const dx = b.x - px;
        const dz = b.z - side * FUT.halfL;
        const d = Math.hypot(dx, dz);
        if (d >= R + POST || d < 1e-6) continue;
        const nx = dx / d, nz = dz / d;
        const into = b.vx * nx + b.vz * nz;
        if (into < 0) {
          b.vx -= 1.7 * into * nx;
          b.vz -= 1.7 * into * nz;
          hit = 'post';
        }
        b.x = px + nx * (R + POST);
        b.z = side * FUT.halfL + nz * (R + POST);
      }
    }
    // Larguero.
    if (Math.abs(b.x) < FUT.goalW) {
      const dz = b.z - side * FUT.halfL;
      const dy = b.y - FUT.goalH;
      const d = Math.hypot(dz, dy);
      if (d < R + POST && d > 1e-6) {
        const nz = dz / d, ny = dy / d;
        const into = b.vz * nz + b.vy * ny;
        if (into < 0) {
          b.vz -= 1.7 * into * nz;
          b.vy -= 1.7 * into * ny;
          hit = 'post';
        }
        b.z = side * FUT.halfL + nz * (R + POST);
        b.y = FUT.goalH + ny * (R + POST);
      }
    }
  }
  // La red frena el balón dentro de la portería.
  if (b.z * side > FUT.halfL + R && Math.abs(b.x) < FUT.goalW && b.y < FUT.goalH) {
    if (b.z * side > FUT.halfL + FUT.goalD - R) {
      b.z = side * (FUT.halfL + FUT.goalD - R);
      b.vz *= -0.15;
      b.vx *= 0.3;
    }
    if (Math.abs(b.x) > FUT.goalW - R) {
      b.x = Math.sign(b.x) * (FUT.goalW - R);
      b.vx *= -0.2;
    }
  }
  return hit;
}
