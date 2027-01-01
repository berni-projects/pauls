// Partida completa con dos clientes reales por WebSocket.
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { startServer } from '../server/index.js';
import { generateCourse, platformPose } from '../shared/course.js';

const app = await startServer({ port: 0, rules: { countdownSeconds: 0.3, matchSeconds: 8 } });
const base = `http://localhost:${app.port}`;

function client() {
  const ws = new WebSocket(`ws://localhost:${app.port}/ws`);
  const log = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw);
    log.push(msg);
    for (const w of [...waiters]) {
      if (w.test(msg)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(msg);
      }
    }
  });
  return {
    ws,
    log,
    open: () => new Promise((r) => ws.once('open', r)),
    send: (m) => ws.send(JSON.stringify(m)),
    wait: (test, ms = 4000) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`sin respuesta: ${test}`)), ms);
        waiters.push({ test, resolve: (m) => { clearTimeout(timer); resolve(m); } });
      }),
  };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const room = (fn) => (m) => m.t === 'room' && fn(m);

try {
  // Archivos estáticos y protección de rutas.
  for (const url of ['/', '/js/main.js', '/css/style.css', '/shared/course.js', '/vendor/three/build/three.module.js', '/vendor/three/addons/geometries/RoundedBoxGeometry.js']) {
    assert.equal((await fetch(base + url)).status, 200, url);
  }
  for (const url of ['/package.json', '/shared/..%2fpackage.json', '/..%5cserver%5cindex.js', '/server/index.js']) {
    assert.notEqual((await fetch(base + url)).status, 200, url);
  }

  const a = client();
  const b = client();
  await Promise.all([a.open(), b.open()]);

  a.send({ t: 'join', mode: 'create', name: '  Ana\u0007  ', look: { hat: 'casco', skin: 'javascript:1', weight: 9999 } });
  const first = await a.wait(room(() => true));
  assert.equal(first.players[0].name, 'Ana');
  assert.equal(first.players[0].look.hat, 'casco');
  assert.equal(first.players[0].look.color, '#ff8a3d');
  assert.equal(first.players[0].look.weight, 130);

  b.send({ t: 'join', mode: 'code', code: 'ZZZZ9', name: 'Beto' });
  assert.match((await b.wait((m) => m.t === 'error')).message, /No existe/);
  b.send({ t: 'join', mode: 'code', code: first.code.toLowerCase(), name: 'Ana' });
  const two = await b.wait(room((m) => m.players.length === 2));
  assert.equal(two.players[1].name, 'Ana 2');

  // Solo el anfitrión puede empezar.
  b.send({ t: 'start' });
  await sleep(150);
  assert.equal(a.log.filter(room((m) => m.phase === 'countdown')).length, 0);
  const playing = a.wait(room((m) => m.phase === 'playing'));
  a.send({ t: 'start' });
  const state = await playing;
  const course = generateCourse(state.seed, state.level);
  const at = (i) => {
    const p = platformPose(course.platforms[i], (Date.now() - state.startAt) / 1000);
    return [p.x, p.y, p.z];
  };

  // Posiciones sincronizadas.
  a.send({ t: 'state', p: [1, 2, 3], yaw: 0.5, a: 1 });
  const snap = await b.wait((m) => m.t === 'snap' && m.players.length > 0);
  assert.deepEqual(snap.players[0].slice(1, 5), [1, 2, 3, 0.5]);

  // Avance válido e intentos de trampa.
  a.send({ t: 'progress', i: 40, p: at(40) });
  a.send({ t: 'progress', i: 2, p: [999, 0, 999] });
  await sleep(100);
  a.send({ t: 'progress', i: 2, p: at(2) });
  const progressed = await b.wait(room((m) => m.players[0].progress > 0));
  assert.equal(progressed.players[0].progress, 2);

  // Cuatro caídas eliminan.
  for (let n = 0; n < 4; n++) {
    b.send({ t: 'fall' });
    b.send({ t: 'fall' }); // repetida al instante: se ignora
    const falls = await b.wait((m) => m.t === 'falls');
    assert.equal(falls.falls, n + 1);
    await sleep(950);
  }
  assert.ok(a.log.some((m) => m.t === 'eliminated'));

  // Se acaba el tiempo: resultados con el superviviente primero.
  const end = await a.wait(room((m) => m.phase === 'results'), 10000);
  assert.equal(end.results[0].name, 'Ana');
  assert.equal(end.results[1].eliminated, true);

  // Partida hasta la meta.
  const again = a.wait(room((m) => m.phase === 'lobby'));
  a.send({ t: 'lobby' });
  await again;
  const second = a.wait(room((m) => m.phase === 'playing'));
  a.send({ t: 'start' });
  const s2 = await second;
  const course2 = generateCourse(s2.seed, s2.level);
  for (let i = 1; i <= course2.finishIndex; i++) {
    const p = platformPose(course2.platforms[i], (Date.now() - s2.startAt) / 1000);
    a.send({ t: 'progress', i, p: [p.x, p.y, p.z] });
  }
  const done = await a.wait((m) => m.t === 'finished');
  assert.ok(done.time > 0);

  b.ws.close();
  const solo = await a.wait(room((m) => m.phase === 'results' && m.players.length === 1));
  assert.equal(solo.results[0].progress, 1);
  // Patadas entre personas: fuera de la salida se empuja; en la salida no.
  const c = client();
  const d = client();
  await Promise.all([c.open(), d.open()]);
  c.send({ t: 'join', mode: 'create', name: 'Pateador', look: { weight: 120 } });
  const r3 = await c.wait(room(() => true));
  d.send({ t: 'join', mode: 'code', code: r3.code, name: 'Victima', look: { weight: 60 } });
  await d.wait(room((m) => m.players.length === 2));
  const third = c.wait(room((m) => m.phase === 'playing'));
  c.send({ t: 'start' });
  const s3 = await third;
  c.send({ t: 'state', p: [0, 0, 0], yaw: 0, a: 0 });
  d.send({ t: 'state', p: [0, 0, -1.2], yaw: 0, a: 0 });
  await sleep(100);
  c.send({ t: 'kick' });
  await sleep(200);
  assert.ok(!d.log.some((m) => m.t === 'kicked'), 'sin patadas en la salida');
  const course3 = generateCourse(s3.seed, s3.level);
  for (const who of [c, d]) {
    const p = platformPose(course3.platforms[1], (Date.now() - s3.startAt) / 1000);
    who.send({ t: 'progress', i: 1, p: [p.x, p.y, p.z] });
  }
  await sleep(900);
  c.send({ t: 'kick' });
  const hit = await d.wait((m) => m.t === 'kicked');
  assert.ok(hit.v[2] < -12, 'el pesado lanza lejos al ligero');
  c.ws.close();
  d.ws.close();
  a.ws.close();
  await sleep(200);
  assert.equal(app.rooms.size, 0, 'las salas vacías se eliminan');

  // Contra bots: corren solos, avanzan y la sala se borra al irse la persona.
  const solo2 = client();
  await solo2.open();
  solo2.send({ t: 'join', mode: 'bots', name: 'Yo' });
  const lobby = await solo2.wait(room((m) => m.players.length === 6));
  assert.equal(lobby.players.filter((p) => p.bot).length, 5);
  assert.ok(lobby.players.every((p) => p.look.weight === lobby.players[0].look.weight), 'los bots pesan como tú');
  solo2.send({ t: 'config', bots: 3, difficulty: 'dificil', level: 'parkour' });
  const configured = await solo2.wait(room((m) => m.players.length === 4));
  assert.equal(configured.level, 'parkour');
  const go = solo2.wait(room((m) => m.phase === 'playing'));
  solo2.send({ t: 'start' });
  await go;
  const moved = await solo2.wait(room((m) => m.players.some((p) => p.bot && p.progress >= 3)), 7000);
  assert.ok(moved);
  solo2.ws.close();
  await sleep(200);
  assert.equal(app.rooms.size, 0, 'una sala solo con bots se elimina');
  console.log('OK servidor');
} finally {
  await app.close();
}
