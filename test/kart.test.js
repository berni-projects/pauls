// Kartings: el kart es un sólido (vuela, cae y puede volcar) y los bots completan todas las pistas.
import assert from 'node:assert/strict';
import { buildTrack, TRACKS } from '../shared/kartrack.js';
import { KART, createKartBody, placeKart, stepKart, rotate, kartLost, bumpShare } from '../shared/kart.js';
import { KartRoom } from '../server/kart.js';
import { rng } from '../shared/course.js';

Math.random = rng(12);

// Ninguna pista se pliega sobre sí misma.
for (const id of Object.keys(TRACKS)) {
  const { samples } = buildTrack(id);
  samples.forEach((s, i) => {
    const next = samples[(i + 1) % samples.length];
    assert.ok(s.t[0] * next.t[0] + s.t[1] * next.t[1] + s.t[2] * next.t[2] > 0.7, `${id}: pliegue en la muestra ${i}`);
  });
}

const idle = { throttle: 0, brake: 0, steer: 0, hand: false, boost: false };
const run = (body, track, input, seconds) => {
  for (let t = 0; t < seconds; t += KART.step) stepKart(body, { ...idle, ...input }, track);
};
const speed = (b) => Math.hypot(...b.v);
const track = buildTrack('islas');
const start = () => {
  const b = createKartBody({});
  placeKart(b, track, 5);
  run(b, track, {}, 1.5);
  return b;
};

// Reposa sobre sus cuatro ruedas, sin hundirse ni deslizarse.
let b = start();
assert.equal(b.grounded, 4);
assert.ok(speed(b) < 0.1, `quieto (${speed(b)})`);
assert.ok(b.p[1] > 0.3 && b.p[1] < 0.55, `altura de reposo ${b.p[1]}`);

// Acelera y frena.
run(b, track, { throttle: 1 }, 2);
const fast = speed(b);
assert.ok(fast > 10, `acelera (${fast})`);
run(b, track, { brake: 1 }, 1);
assert.ok(speed(b) < fast - 7, 'frena');

// El freno de mano derrapa: la velocidad deja de ir hacia donde apunta el morro.
const slide = (hand) => {
  const k = start();
  run(k, track, { throttle: 1 }, 1.6);
  run(k, track, { throttle: 1, steer: 1, hand }, 0.9);
  const f = rotate(k.q, 0, 0, -1);
  return Math.acos(Math.min(1, (f[0] * k.v[0] + f[2] * k.v[2]) / Math.hypot(k.v[0], k.v[2])));
};
assert.ok(slide(true) > slide(false) + 0.12, `derrape: ${slide(true)} frente a ${slide(false)}`);

// El turbo empuja de verdad.
const a = start();
const c = start();
run(a, track, { throttle: 1 }, 1.5);
run(c, track, { throttle: 1, boost: true }, 1.5);
assert.ok(speed(c) > speed(a) + 2, 'boost');

// El peso cambia la conducción: el ligero acelera más y el pesado empuja más; los dos reposan igual.
const weighing = (weight) => {
  const k = createKartBody({ weight });
  placeKart(k, track, 5);
  run(k, track, {}, 1.5);
  const height = k.p[1];
  run(k, track, { throttle: 1 }, 2);
  return { height, speed: speed(k) };
};
const light = weighing(130);
const heavy = weighing(260);
assert.ok(light.speed > heavy.speed + 2, `el ligero acelera más (${light.speed} / ${heavy.speed})`);
assert.ok(Math.abs(light.height - heavy.height) < 0.03, 'misma altura de reposo');
assert.ok(bumpShare(130, 260) > bumpShare(260, 130), 'en un choque se mueve más el ligero');

// No está pegado al suelo: lanzado hacia arriba vuela, y fuera de la pista cae.
b = start();
b.v[1] = 6;
run(b, track, {}, 0.4);
assert.equal(b.grounded, 0, 'en el aire');
b = start();
b.p[0] += 30;
run(b, track, {}, 2.5);
assert.ok(b.p[1] < -10 && kartLost(b, track), 'cae al vacío');

// Dejado boca abajo se queda volcado sobre su arco.
b = start();
b.q = [0, 0, 1, 0];
b.p[1] = 1.5;
run(b, track, {}, 2);
assert.ok(rotate(b.q, 0, 1, 0)[1] < -0.5 && b.p[1] > 0.5, 'volcado y apoyado');

// Carreras completas de bots en cada pista y dificultad.
let clock = 1_000_000;
Date.now = () => clock;
for (const id of Object.keys(TRACKS)) {
  for (const difficulty of ['facil', 'normal', 'dificil']) {
    const room = new KartRoom('BOTS', false, () => {}, {}, { set: () => 0, clear() {} });
    const sent = [];
    room.add(1, { readyState: 1, send: (raw) => sent.push(JSON.parse(raw)) }, 'Yo', {});
    room.configure({ level: id, difficulty, bots: 5, points: 1 });
    sent.length = 0;
    room.startCountdown();
    assert.ok(sent.find((m) => m.t === 'room').players.every((p) => p.grid), 'la primera noticia de la salida ya trae la parrilla');
    while (room.phase !== 'results') {
      clock += 66;
      room.tick();
    }
    const done = room.results.filter((r) => r.time !== null);
    const falls = room.results.reduce((n, r) => n + r.falls, 0);
    console.log(`${id} (${difficulty}): llegan ${done.length}/5, gana en ${done[0]?.time.toFixed(1)} s, ${falls} reapariciones`);
    assert.ok(done.length >= 4, 'los bots terminan la carrera');
    assert.equal(room.results.at(-1).id, 1, 'quien no se mueve queda último');
  }
}
console.log('OK kartings');
