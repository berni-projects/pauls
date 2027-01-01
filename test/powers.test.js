// Poderes en la sala, sin red ni esperas, y partidas de bots usándolos entre sí.
import assert from 'node:assert/strict';
import { Room } from '../server/room.js';
import { POWERS } from '../shared/powers.js';

let clock = 1_000_000;
Date.now = () => clock;
const noTimers = { set: () => 0, clear() {} };
const fake = () => {
  const log = [];
  return { readyState: 1, log, send: (raw) => log.push(JSON.parse(raw)) };
};

const room = new Room('TEST', false, () => {}, {}, noTimers);
const a = room.add(1, fake(), 'A', {});
const b = room.add(2, fake(), 'B', {});
room.startCountdown();
room.phase = 'playing';
const place = (z, yaw = 0) => {
  a.pos = [0, 0, 0];
  a.yaw = yaw;
  b.pos = [0, 0, z];
};
const last = (p, t) => p.ws.log.filter((m) => m.t === t).at(-1);
const use = (kind) => {
  a.ws.log.length = b.ws.log.length = 0;
  room.onPower(a, kind);
  return last(b, 'kicked');
};

place(-10);
assert.equal(use('hielo'), undefined, 'en la salida no hay poderes');
a.progress = b.progress = 1;
place(-10, Math.PI);
assert.equal(use('hielo'), undefined);
assert.equal(last(a, 'miss').k, 'hielo', 'mirando al otro lado no se gasta');
place(-10);
assert.ok(use('hielo').freeze > 1);
assert.equal(use('gancho'), undefined, 'recién golpeado, está protegido');
clock += 5100;
place(-10);
assert.ok(use('gancho').v[2] > 8, 'el gancho atrae');
clock += 5100;
place(-3);
assert.ok(use('onda').v[2] < -8, 'la onda empuja hacia fuera');
clock += 5100;
assert.equal(use('onda'), undefined, 'la onda sigue recargando');
clock += POWERS.onda.cooldown * 1000;
assert.ok(use('onda'));

// Bots con sus poderes: deben usar los tres y seguir llegando a la meta.
for (const difficulty of ['facil', 'normal', 'dificil']) {
  const used = { onda: 0, gancho: 0, hielo: 0 };
  let finished = 0;
  let eliminated = 0;
  let total = 0;
  for (let game = 0; game < 3; game++) {
    const match = new Room('BOTS', false, () => {}, {}, noTimers);
    match.add(1, fake(), 'Yo', {});
    match.difficulty = difficulty;
    match.setBots(11);
    const onPower = match.onPower.bind(match);
    match.onPower = (player, kind) => {
      const before = player.powers[kind];
      onPower(player, kind);
      if (player.powers[kind] !== before) used[kind]++;
    };
    match.startCountdown();
    while (match.phase !== 'results' && match.elapsed() < 241) {
      clock += 66;
      match.tick();
      // La persona se queda quieta en la salida: no debe acabar la ronda.
    }
    for (const bot of match.bots) {
      total++;
      if (bot.finishedAt !== null) finished++;
      if (bot.eliminatedAt !== null) eliminated++;
    }
  }
  console.log(`${difficulty}: meta ${finished}/${total}, eliminados ${eliminated}, poderes`, used);
  assert.ok(Object.values(used).every((n) => n > 0), 'los bots usan los tres');
  assert.ok(finished >= total * 0.5, 'los poderes no bloquean la carrera');
}
console.log('OK poderes');
