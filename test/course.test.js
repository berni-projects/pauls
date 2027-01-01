// Los bots recorren los circuitos con la física real: prueba que se pueden completar.
import assert from 'node:assert/strict';
import { generateCourse } from '../shared/course.js';
import { createBody, createWorld, spawnOn, stepBody } from '../shared/physics.js';
import { createBrain, botInput, SKILLS } from '../shared/bot.js';
import { PHYS, LEVELS, WEIGHT } from '../shared/constants.js';

const perfect = { ...SKILLS.dificil, reaction: 0, mistake: 0 };

function runSegment(course, from, startT, weight) {
  const world = createWorld(course);
  const body = createBody();
  spawnOn(body, course, from, 0, startT);
  const src = course.platforms[from];
  if (src.spinner) {
    // Ya cruzada la barra: salimos desde la franja segura del extremo delantero.
    body.x -= Math.sin(src.yaw) * (src.l / 2 - 0.7);
    body.z -= Math.cos(src.yaw) * (src.l / 2 - 0.7);
  }
  const brain = createBrain(perfect);
  let t = startT;
  for (let n = 0; n < 120 * 10; n++) {
    t += PHYS.step;
    const events = [];
    stepBody(body, botInput(brain, body, world, t, PHYS.step, weight), world, t, PHYS.step, events);
    if (body.grounded && body.ground > from) return true;
    if (events.some((e) => e.type === 'bounce' && e.index > from)) return true;
    if (events.some((e) => e.type === 'fall')) return false;
  }
  return false;
}

// Una persona sin experiencia solo mantiene W: debe caer igualmente en la plataforma.
function holdForward(course, from, weight, jumps) {
  const world = createWorld(course);
  const body = createBody();
  spawnOn(body, course, from, 0, 0);
  const src = course.platforms[from];
  const land = course.platforms[from + 1];
  let t = 0;
  let jumped = false;
  for (let n = 0; n < 120 * 9; n++) {
    t += PHYS.step;
    const yaw = body.grounded ? src.yaw : Math.atan2(-(land.x - body.x), -(land.z - body.z));
    const nearEdge = Math.hypot(body.x - src.x, body.z - src.z) > src.l / 2 - 0.5;
    const jump = jumps && !jumped && body.grounded && nearEdge;
    if (jump) jumped = true;
    stepBody(body, { mx: 0, mz: 1, yaw, sprint: false, jumpPressed: jump, jumpHeld: jumped, weight }, world, t, PHYS.step, []);
    if (body.grounded && body.ground === from + 1) return true;
    if (body.y < land.y - 3) return false;
  }
  return false;
}

const seeds = +process.env.SEEDS || 8;
const failures = [];
let segments = 0;
for (const level of Object.keys(LEVELS)) {
  for (let s = 1; s <= seeds; s++) {
    const seed = s * 7919;
    const course = generateCourse(seed, level);
    assert.deepEqual(course, generateCourse(seed, level), 'el circuito debe ser determinista');
    assert.equal(course.platforms[course.finishIndex].type, 'finish');
    if (level === 'mixto') assert.ok(course.platforms.some((p) => p.type === 'dive'), 'faltan caídas libres');
    for (const weight of [WEIGHT.min, WEIGHT.base, WEIGHT.max]) {
      for (const p of course.platforms.filter((q) => q.type === 'dive')) {
        for (const jumps of [true, false]) {
          if (!holdForward(course, p.i, weight, jumps)) failures.push(`${level} semilla ${seed} peso ${weight} caída ${p.i} solo con W (salto ${jumps})`);
        }
      }
      // La caída libre no tiene saltos sueltos: se prueba con carreras enteras, más abajo.
      for (let i = 0; i < (course.freefall ? 0 : course.finishIndex); i++) {
        segments++;
        let ok = false;
        for (let k = 0; k < 14 && !ok; k++) ok = runSegment(course, i, k * 0.37, weight);
        if (!ok) failures.push(`${level} semilla ${seed} peso ${weight} salto ${i}->${i + 1} (${course.platforms[i].type} -> ${course.platforms[i + 1].type})`);
      }
    }
  }
}
// Carrera entera con la habilidad normal de juego: el bot debe llegar a la meta antes de 4 minutos.
for (const level of Object.keys(LEVELS)) {
  for (const [name, skill] of Object.entries(SKILLS)) {
    let k = 12345;
    const course = generateCourse(7919, level);
    const world = createWorld(course);
    const body = createBody();
    const brain = createBrain(skill, () => (k = (k * 16807) % 2147483647) / 2147483647);
    spawnOn(body, course, 0);
    let t = 0;
    let checkpoint = 0;
    let falls = 0;
    while (t < 240 && falls < 4 && body.lastIndex < course.finishIndex) {
      t += PHYS.step;
      const events = [];
      stepBody(body, botInput(brain, body, world, t, PHYS.step, WEIGHT.base), world, t, PHYS.step, events);
      if (course.checkpoints.includes(body.lastIndex)) checkpoint = Math.max(checkpoint, body.lastIndex);
      if (events.some((e) => e.type === 'fall')) {
        falls++;
        spawnOn(body, course, checkpoint, 0, t);
        brain.from = -1;
      }
    }
    if (body.lastIndex < course.finishIndex) failures.push(`carrera ${level} ${name}: se quedó en ${body.lastIndex} con ${falls} caídas`);
  }
}
// Caída libre con muchas semillas: un buen piloto llega a la meta sin quedar eliminado.
for (let s = 1; s <= seeds * 3; s++) {
  for (const weight of [WEIGHT.min, WEIGHT.base, WEIGHT.max]) {
    const course = generateCourse(s * 7919, 'caida');
    const world = createWorld(course);
    const body = createBody();
    const brain = createBrain(perfect);
    spawnOn(body, course, 0);
    let t = 0;
    let checkpoint = 0;
    const falls = [];
    while (t < 200 && falls.length < 4 && !(body.grounded && body.ground === course.finishIndex)) {
      t += PHYS.step;
      const events = [];
      stepBody(body, botInput(brain, body, world, t, PHYS.step, weight), world, t, PHYS.step, events);
      if (course.checkpoints.includes(body.lastIndex)) checkpoint = Math.max(checkpoint, body.lastIndex);
      const fall = events.find((e) => e.type === 'fall');
      if (fall) {
        falls.push(`${fall.why}@${Math.round(body.y)}`);
        spawnOn(body, course, checkpoint, 0, t);
      }
    }
    if (body.ground !== course.finishIndex) failures.push(`caida semilla ${s * 7919} peso ${weight}: llegó a ${body.lastIndex}, caídas ${falls}`);
  }
}
console.log(`Saltos probados: ${segments}, imposibles para el bot: ${failures.length}`);
if (failures.length) console.log(failures.slice(0, 30).join('\n'));
assert.equal(failures.length, 0);
console.log('OK circuito');
